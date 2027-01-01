//! Signing in to vNAS: stored tokens, OAuth, and the dev login of a local YAAT server.

use super::state::VnasState;
use crate::settings::{read_vnas_tokens, write_vnas_tokens};
use crate::vnas::status_rules::is_session_live;
use crate::vnas::types::Environment;
use crate::vnas::yaat_probe::url_without_query;
use std::sync::Arc;
use tauri::{AppHandle, State};
use towercab_3d_vnas::{
    SessionState as VnasSessionState, StoredTokens, VnasConfig, VnasError, VnasService,
};

/// Error for the OAuth commands when asked for YAAT Local, which has no OAuth.
const YAAT_LOCAL_NO_OAUTH: &str = "YAAT Local signs in with vnas_yaat_local_sign_in";

/// Error for `vnas_yaat_local_sign_in` when no CID was typed and no VATSIM login is
/// stored; the frontend matches this string exactly and asks the user for a CID.
const YAAT_LOCAL_CID_REQUIRED: &str = "yaat_local_cid_required";

/// Build the service config for an environment, with the YAAT Local base URL when given.
fn service_config(environment: Environment, yaat_local_url: Option<String>) -> VnasConfig {
    let config = VnasConfig::new(environment.into());
    match yaat_local_url {
        Some(url) => config.with_yaat_local_base_url(url),
        None => config,
    }
}

/// Whether a service is connected or on its way there, so a new one must not replace it.
async fn is_session_active(service: &VnasService) -> bool {
    matches!(
        service.state().await,
        VnasSessionState::Connected
            | VnasSessionState::Connecting
            | VnasSessionState::JoiningSession
            | VnasSessionState::Subscribing
            | VnasSessionState::WaitingForSession
    )
}

// =========================================================================
// TOKEN PERSISTENCE HELPERS (uses global settings)
// =========================================================================

/// Save tokens to global settings
fn save_tokens(app: &AppHandle, tokens: &StoredTokens) -> Result<(), String> {
    let json =
        serde_json::to_string(tokens).map_err(|e| format!("Failed to serialize tokens: {e}"))?;

    write_vnas_tokens(app, Some(json))?;

    tracing::debug!("vNAS tokens saved");
    Ok(())
}

/// Load tokens from global settings
fn load_tokens(app: &AppHandle) -> Result<Option<StoredTokens>, String> {
    let Some(json) = read_vnas_tokens(app)? else {
        return Ok(None);
    };

    let tokens: StoredTokens =
        serde_json::from_str(&json).map_err(|e| format!("Failed to parse stored tokens: {e}"))?;

    tracing::debug!("vNAS tokens loaded");
    Ok(Some(tokens))
}

/// Clear stored tokens from global settings
fn clear_tokens(app: &AppHandle) -> Result<(), String> {
    write_vnas_tokens(app, None)?;
    tracing::debug!("vNAS tokens cleared");
    Ok(())
}

/// Try to restore a vNAS session from stored tokens.
///
/// Returns true if session was restored successfully, false if user needs to re-authenticate.
/// Call this on app startup before showing the OAuth UI.
#[tauri::command]
pub async fn vnas_try_restore_session(
    app: AppHandle,
    state: State<'_, VnasState>,
    environment: Environment,
) -> Result<bool, String> {
    if environment == Environment::YaatLocal {
        return Err(YAAT_LOCAL_NO_OAUTH.to_string());
    }

    // If already connected or connecting, don't create a new service
    if let Some(service) = state.current_service().await {
        if is_session_active(&service).await {
            tracing::debug!("vNAS session already active, skipping restore");
            return Ok(true);
        }
    }

    // Load stored tokens
    let Some(tokens) = load_tokens(&app)? else {
        return Ok(false);
    };

    // Store app handle
    *state.app_handle.write() = Some(app.clone());

    let service = VnasService::new(service_config(environment, None));

    // Try to restore session
    match service.restore_session(tokens).await {
        Ok(true) => {
            tracing::info!("vNAS session restored");

            // Update status
            state.update_status(|status| {
                status.environment = environment;
                status.error = None;
            });

            // Store service
            let service = Arc::new(service);
            *state.service.write().await = Some(Arc::clone(&service));
            state.forget_session(&app);

            // Save potentially refreshed tokens
            if let Some(tokens) = service.get_stored_tokens().await {
                save_tokens(&app, &tokens)?;
            }

            Ok(true)
        }
        Ok(false) => {
            tracing::debug!("vNAS tokens expired, re-authentication required");
            clear_tokens(&app)?;
            Ok(false)
        }
        Err(e) => {
            tracing::warn!("vNAS session restore failed: {}", e);
            clear_tokens(&app)?;
            Err(e.to_string())
        }
    }
}

/// Start the vNAS OAuth authentication flow.
/// Returns the URL to open in the user's browser.
#[tauri::command]
pub async fn vnas_start_auth(
    app: AppHandle,
    state: State<'_, VnasState>,
    environment: Environment,
) -> Result<String, String> {
    if environment == Environment::YaatLocal {
        return Err(YAAT_LOCAL_NO_OAUTH.to_string());
    }

    // A live session is never replaced, and the caller waits for a URL, so this is an error
    if let Some(service) = state.current_service().await {
        if is_session_active(&service).await {
            tracing::debug!("vNAS session already active, refusing to start OAuth");
            return Err(
                "Already connected to vNAS. Disconnect before signing in again.".to_string(),
            );
        }
    }

    // Built before anything is written, so a failure here changes nothing
    let service = VnasService::new(service_config(environment, None));
    let auth_url = service.start_oauth().await.map_err(|e| e.to_string())?;

    // Store app handle for later event emission
    *state.app_handle.write() = Some(app.clone());

    // One hold of the service lock for both writes, with no await between them: a
    // disconnect or another sign-in comes before both or after both
    {
        let mut stored = state.service.write().await;
        *stored = Some(Arc::new(service));
        state.begin_sign_in(&app, environment);
    }

    tracing::info!("vNAS OAuth flow started for {:?}", environment);
    Ok(auth_url)
}

/// The CID to sign in to YAAT Local as: the typed CID when there is one, otherwise the CID
/// of the stored VATSIM login, whose refreshed tokens are saved on the way.
async fn resolve_yaat_local_cid(app: &AppHandle, cid: Option<String>) -> Result<String, String> {
    if let Some(typed) = cid.map(|c| c.trim().to_string()).filter(|c| !c.is_empty()) {
        if !typed.chars().all(|c| c.is_ascii_digit()) {
            return Err("Invalid CID".to_string());
        }
        return Ok(typed);
    }

    if let Some(tokens) = load_tokens(app)? {
        match VnasService::resolve_vatsim_cid(tokens).await {
            Ok(Some(resolved)) => {
                save_tokens(app, &resolved.tokens)?;
                return Ok(resolved.cid);
            }
            Ok(None) => {
                tracing::debug!("Stored VATSIM login expired, YAAT Local needs a typed CID");
                clear_tokens(app)?;
            }
            Err(e) => return Err(e.to_string()),
        }
    }

    Err(YAAT_LOCAL_CID_REQUIRED.to_string())
}

/// Sign in to a local YAAT development server with its dev login.
///
/// The CID is the typed `cid` when given, otherwise the stored VATSIM login's CID; with
/// neither, returns `yaat_local_cid_required`. Call `vnas_connect` afterwards.
#[tauri::command]
pub async fn vnas_yaat_local_sign_in(
    app: AppHandle,
    state: State<'_, VnasState>,
    yaat_local_url: String,
    cid: Option<String>,
) -> Result<(), String> {
    if let Some(service) = state.current_service().await {
        if is_session_active(&service).await {
            tracing::debug!("vNAS session already active, skipping YAAT Local sign-in");
            return Ok(());
        }
    }

    // Read before the first network call: a sign-in, a connect or a disconnect that starts
    // during one owns the status from then on
    let epoch = state.connect_epoch();
    let cid = resolve_yaat_local_cid(&app, cid).await?;

    let service = VnasService::new(service_config(Environment::YaatLocal, Some(yaat_local_url)));
    if let Err(e) = service.dev_login(&cid).await {
        if !state.fail_sign_in(epoch, e.to_string()) {
            tracing::debug!("YAAT Local sign-in failed after it was overtaken; status kept");
        }
        return Err(e.to_string());
    }

    tracing::info!("YAAT Local dev login as CID {cid}");
    *state.app_handle.write() = Some(app.clone());
    *state.service.write().await = Some(Arc::new(service));
    state.forget_session(&app);

    state.update_status(|status| {
        status.environment = Environment::YaatLocal;
        status.error = None;
    });

    Ok(())
}

/// The value of the query parameter `name` of a callback link.
fn query_value(url: &url::Url, name: &str) -> Option<String> {
    url.query_pairs()
        .find(|(key, _)| key == name)
        .map(|(_, value)| value.to_string())
}

/// Complete the sign-in begun under `epoch` with the code of its callback link `url`.
/// Returns `Ok(false)`, with no status written, when the link belongs to another sign-in. An
/// exchange that failed after a newer sign-in or a disconnect overtook this one writes
/// nothing either, and returns whether a session is live.
async fn redeem_callback(
    state: &VnasState,
    service: &VnasService,
    url: &url::Url,
    epoch: u64,
) -> Result<bool, String> {
    let code = query_value(url, "code").ok_or("No authorization code in callback URL")?;
    let link_state = query_value(url, "state");
    let redeemed = service
        .complete_oauth_with_code(&code, link_state.as_deref())
        .await;
    match redeemed {
        Ok(()) => Ok(true),
        Err(VnasError::OAuthStateMismatch) => Ok(false),
        Err(e) if state.fail_sign_in(epoch, e.to_string()) => Err(e.to_string()),
        Err(e) => {
            tracing::info!("vNAS sign-in failed after it was overtaken; status kept: {e}");
            Ok(state.has_live_session())
        }
    }
}

/// Save the tokens of the sign-in begun under `epoch`, which `service` has just redeemed,
/// for future sessions. When a newer sign-in or a disconnect overtook it during the exchange,
/// saves nothing and returns whether a session is live.
async fn save_redeemed_tokens(
    app: &AppHandle,
    state: &VnasState,
    service: &VnasService,
    epoch: u64,
) -> Result<bool, String> {
    let tokens = service.get_stored_tokens().await;
    if !state.is_sign_in_pending(epoch) {
        tracing::info!("vNAS sign-in completed after it was overtaken; discarded");
        return Ok(state.has_live_session());
    }
    tracing::info!("vNAS OAuth completed via deep link");
    match tokens {
        Some(tokens) => save_tokens(app, &tokens)?,
        None => tracing::warn!("vNAS tokens not available after OAuth"),
    }
    Ok(true)
}

/// Handle OAuth callback from deep link (tc3d://oauth/callback?code=...&state=...).
/// This is called when the app receives the OAuth redirect. Returns `true` when the link
/// completed the sign-in that is still the pending one, or when a session is live already.
/// Returns `false` for any other link, and a sign-in in progress then stays pending.
#[tauri::command]
pub async fn vnas_handle_oauth_callback(
    app: AppHandle,
    state: State<'_, VnasState>,
    callback_url: String,
) -> Result<bool, String> {
    tracing::info!(
        "vNAS OAuth callback received: {}",
        url_without_query(&callback_url)
    );

    // Read before the service: if another sign-in replaces this one in between, the older
    // epoch writes nothing over it
    let (pending, current_state) = {
        let cell = state.status.read();
        (cell.pending_sign_in(), cell.status.state)
    };
    let Some(epoch) = pending else {
        tracing::info!("vNAS OAuth callback with no sign-in pending (state: {current_state:?})");
        return Ok(is_session_live(current_state));
    };

    let url = url::Url::parse(&callback_url).map_err(|e| format!("Invalid callback URL: {}", e))?;

    let Some(service) = state.current_service().await else {
        tracing::info!("vNAS OAuth callback refused: a disconnect ended its sign-in");
        return Ok(false);
    };

    // Looked at before the duplicate check and the code: a link of another sign-in
    // neither fails this one nor counts as its last link.
    let link_state = query_value(&url, "state");
    let checked = service.check_oauth_state(link_state.as_deref()).await;
    if matches!(checked, Err(VnasError::OAuthStateMismatch)) {
        tracing::warn!("vNAS OAuth callback refused: not of the sign-in in progress");
        return Ok(false);
    }

    // Deduplication: Check if we've already processed this callback URL.
    // With single-instance as the first plugin, duplicates should be rare,
    // but we keep this as a safety net.
    {
        let mut last_callback = state.last_oauth_callback.write();
        if last_callback.as_ref() == Some(&callback_url) {
            tracing::debug!("Ignoring duplicate OAuth callback");
            return Ok(true);
        }
        *last_callback = Some(callback_url);
    }

    if !redeem_callback(&state, &service, &url, epoch).await? {
        return Ok(false);
    }

    // Note: We don't set state to Connecting here - that's connect()'s job.
    // The state remains Authenticating until connect() is explicitly called.
    // This ensures the connect() guard doesn't skip the actual connection.
    save_redeemed_tokens(&app, &state, &service, epoch).await
}
