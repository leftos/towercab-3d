//! Reads and writes the global settings for remote browsers.

use std::sync::Arc;

use axum::{extract::State, http::StatusCode, Json};

use crate::settings::{
    apply_remote_write,
    get_global_settings_file,
    read_remote_view,
    GlobalSettings,
};

use super::{ServerState, remote_error, run_blocking};

/// Which settings route an error came from: `GET` reads the settings file, `POST` writes it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SettingsRoute {
    Read,
    Write,
}

/// The error a settings route sends a remote client: fixed text, with the detail, which names the
/// settings file, kept in the host log.
fn settings_error(route: SettingsRoute, detail: String) -> (StatusCode, String) {
    let message = match route {
        SettingsRoute::Read => "Could not read the settings",
        SettingsRoute::Write => "Could not save the settings",
    };
    remote_error(message, detail)
}

/// GET /api/global-settings - Return the remote view of the global settings
pub(super) async fn get_global_settings(
    State(state): State<Arc<ServerState>>,
) -> Result<Json<GlobalSettings>, (StatusCode, String)> {
    let failed = |e: String| settings_error(SettingsRoute::Read, e);
    let settings_file = get_global_settings_file(&state.app_handle).map_err(failed)?;
    let view = run_blocking(move || read_remote_view(&settings_file))
        .await
        .map_err(failed)?;
    Ok(Json(view))
}

/// POST /api/global-settings - Store a remote client's settings, keeping every host-owned
/// and secret field, and return the remote view of the result
pub(super) async fn update_global_settings(
    State(state): State<Arc<ServerState>>,
    Json(incoming): Json<GlobalSettings>,
) -> Result<Json<GlobalSettings>, (StatusCode, String)> {
    let failed = |e: String| settings_error(SettingsRoute::Write, e);
    let settings_file = get_global_settings_file(&state.app_handle).map_err(failed)?;

    let view = run_blocking(move || apply_remote_write(&settings_file, incoming))
        .await
        .map_err(failed)?;

    tracing::info!("[Server] Updated global settings via API");
    Ok(Json(view))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::host_path_walk::{assert_holds_no_host_path, HOST_PATHS};

    #[test]
    fn settings_errors_send_fixed_text_holding_no_host_path() {
        for path in HOST_PATHS {
            let detail = format!("Failed to read global settings \"{path}\": access denied");
            for (route, expected) in [
                (SettingsRoute::Read, "Could not read the settings"),
                (SettingsRoute::Write, "Could not save the settings"),
            ] {
                let (status, body) = settings_error(route, detail.clone());
                assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
                assert_eq!(
                    body, expected,
                    "{route:?} sent a body naming the settings file"
                );
                assert_holds_no_host_path(&serde_json::Value::String(body));
            }
        }
    }
}
