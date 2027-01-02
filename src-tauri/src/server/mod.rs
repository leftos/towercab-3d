//! HTTP server for remote browser access
//!
//! Serves the React app and REST APIs to remote browsers (e.g., iPad Safari)
//! when the server is enabled in global settings.

mod access;
mod bundled;
mod diagnostics;
mod global_settings;
mod mods;
mod msfs_models;
mod observations;
mod paths;
mod presence;
mod proxy;
pub(crate) mod relay_commands;
mod remote_log;
mod static_files;
#[cfg(test)]
pub(crate) mod test_logs;
#[cfg(test)]
mod test_support;
mod tower_positions;
mod vmr_rules;
mod water;

pub use observations::ObservationMessage;

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

use access::guard;
use axum::{
    http::StatusCode,
    routing::{get, post},
    Router,
};
use bundled::{get_aerodromes, get_airport_surfaces};
use diagnostics::save_diagnostic_handler;
use global_settings::{get_global_settings, settings_methods, update_global_settings};
use mods::{discover_mods, list_aircraft_mods, serve_aircraft_mod, serve_any_mod_file};
use msfs_models::{
    get_msfs_model_index, get_msfs_model_lights, list_msfs_converted_models,
    request_msfs_conversion, serve_msfs_model,
};
use observations::observations_websocket_handler;
use presence::presence_websocket_handler;
use proxy::proxy_request;
use remote_log::remote_log;
use static_files::serve_static;
use tauri::Manager;
use tokio::sync::{broadcast, watch};
use tower_positions::{
    get_tower_position_overrides, get_tower_positions, tower_position_route, update_tower_position,
};
use vmr_rules::get_vmr_rules;
use water::get_water;

use crate::scenery::commands::SceneryHost;
use crate::settings::{get_global_settings_file, read_settings_file, ALLOW_NON_LOCAL_CLIENTS};

/// Shared state for the HTTP server
pub struct ServerState {
    /// Tauri app handle for accessing app directories
    pub app_handle: tauri::AppHandle,
    /// Canonical path to the frontend dist folder, resolved once when the server starts
    pub dist_path: PathBuf,
    /// Broadcast channel for unified observations (all data sources)
    pub observations_tx: broadcast::Sender<ObservationMessage>,
    /// Count of currently connected remote clients (WebSocket connections)
    pub connected_clients: AtomicUsize,
    /// Count of open observations sockets
    pub observation_sockets: Arc<AtomicUsize>,
    /// Current synced airport ICAO for RealTraffic mode (None = not set)
    pub synced_airport: std::sync::RwLock<Option<String>>,
    /// Whether RealTraffic data source is currently active
    pub realtraffic_active: std::sync::RwLock<bool>,
    /// Airport codes whose installed official scenery changed, from the app's scenery host
    pub scenery_changes: broadcast::Sender<String>,
    /// Holds true once this server has stopped, so its sockets close
    pub stop_tx: watch::Sender<bool>,
}

/// Server handles returned from start_server
pub struct ServerHandles {
    /// Set to true to stop the server and close its sockets
    pub stop_tx: watch::Sender<bool>,
    /// Send unified observations to this channel for WebSocket relay
    pub observations_tx: broadcast::Sender<ObservationMessage>,
}

/// Waits until the server has stopped, and returns at once when it already has.
async fn server_stopped(stopped: &mut watch::Receiver<bool>) {
    // An error means the server's state is gone, which is a stop too
    let _ = stopped.wait_for(|stopped| *stopped).await;
}

/// Start the HTTP server on a background thread
/// Returns handles for its stop and vNAS broadcast
pub async fn start_server(
    app_handle: tauri::AppHandle,
    port: u16,
) -> Result<ServerHandles, String> {
    // Find the dist folder (frontend build output)
    let dist_path = find_dist_path(&app_handle)?;
    let dist_path = dist_path
        .canonicalize()
        .map_err(|e| format!("Failed to resolve dist folder {:?}: {}", dist_path, e))?;

    let allow_non_local_clients = {
        let settings_file = get_global_settings_file(&app_handle)?;
        read_settings_file(&settings_file)?
            .server
            .allow_non_local_clients
    };
    ALLOW_NON_LOCAL_CLIENTS.store(allow_non_local_clients, Ordering::SeqCst);

    tracing::info!(
        "[Server] Starting HTTP server on port {} (serving from {:?})",
        port,
        dist_path
    );
    if allow_non_local_clients {
        tracing::warn!("[Server] Clients outside the local network are allowed");
    } else {
        tracing::info!("[Server] Restricted to local network only");
    }

    // Create unified observations broadcast channel for all data sources
    let (observations_tx, _) = broadcast::channel::<ObservationMessage>(256);
    let observations_tx_return = observations_tx.clone();

    // Each start has a stop of its own; the state keeps a clone for the sockets
    let (stop_tx, mut stopped) = watch::channel(false);

    // The scenery channel lives with the app, so it survives a server restart
    let scenery_changes = app_handle.state::<SceneryHost>().changes();

    let state = Arc::new(ServerState {
        app_handle,
        dist_path,
        observations_tx,
        connected_clients: AtomicUsize::new(0),
        observation_sockets: Arc::default(),
        synced_airport: std::sync::RwLock::new(None),
        realtraffic_active: std::sync::RwLock::new(false),
        scenery_changes,
        stop_tx: stop_tx.clone(),
    });

    // Build the router
    let app = create_router(state);

    // Bind to the port
    let addr = SocketAddr::from(([0, 0, 0, 0], port));
    let listener = tokio::net::TcpListener::bind(addr).await.map_err(|e| {
        format!(
            "port {} cannot be used. Another program may hold it; choose another port. ({})",
            port, e
        )
    })?;

    tracing::info!("[Server] Listening on http://0.0.0.0:{}", port);

    // Spawn the server task
    tokio::spawn(async move {
        axum::serve(
            listener,
            app.into_make_service_with_connect_info::<SocketAddr>(),
        )
        .with_graceful_shutdown(async move {
            server_stopped(&mut stopped).await;
            tracing::info!("[Server] Shutting down...");
        })
        .await
        .unwrap_or_else(|e| tracing::error!("[Server] Error: {}", e));
    });

    Ok(ServerHandles {
        stop_tx,
        observations_tx: observations_tx_return,
    })
}

/// Find the frontend dist folder
fn find_dist_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    // In production, the dist folder should be next to the executable
    // In dev mode, it's relative to src-tauri (CARGO_MANIFEST_DIR)

    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|p| p.to_path_buf()));

    // Check if we're running in dev mode (exe is in target/debug or target/release)
    let is_dev_mode = exe_dir
        .as_ref()
        .map(|p| {
            let path_str = p.to_string_lossy();
            path_str.contains("target/debug")
                || path_str.contains("target\\debug")
                || path_str.contains("target/release")
                || path_str.contains("target\\release")
        })
        .unwrap_or(false);

    let mut candidates: Vec<PathBuf> = Vec::new();

    // In dev mode, prioritize project root dist folder (where Vite outputs)
    if is_dev_mode {
        // CARGO_MANIFEST_DIR is src-tauri, so ../dist is project root dist
        candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../dist"));
    }

    // Add exe-relative paths (for production builds)
    if let Some(ref exe) = exe_dir {
        candidates.push(exe.join("dist"));
        candidates.push(exe.join("_up_/dist")); // Tauri might nest resources
    }

    // Try resource directory
    if let Ok(resource_path) = app.path().resource_dir() {
        candidates.push(resource_path.join("dist"));
    }

    // Fallback: relative to CARGO_MANIFEST_DIR (if not already added)
    if !is_dev_mode {
        candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../dist"));
    }

    // Current working directory
    candidates.push(PathBuf::from("dist"));

    for candidate in &candidates {
        if candidate.exists() && candidate.join("index.html").exists() {
            tracing::info!("[Server] Found dist folder at: {:?}", candidate);
            return Ok(candidate.clone());
        }
    }

    Err(format!(
        "Frontend dist folder not found. The HTTP server requires the frontend to be built.\n\
         Run 'npm run vite:build' first.\n\
         Searched: {:?}",
        candidates
    ))
}

/// Create the axum router with all routes
fn create_router(state: Arc<ServerState>) -> Router {
    let routes = Router::new()
        // API routes
        .route("/api/airport-surfaces", get(get_airport_surfaces))
        .route("/api/aerodromes", get(get_aerodromes))
        .route(
            "/api/global-settings",
            settings_methods(get_global_settings, update_global_settings),
        )
        .route("/api/mods/discover", get(discover_mods))
        .route("/api/mods/aircraft", get(list_aircraft_mods))
        .route("/api/mods/aircraft/*path", get(serve_aircraft_mod))
        .route("/api/mods/file/*path", get(serve_any_mod_file))
        // MSFS model endpoints (for remote browser access to converted models)
        .route("/api/msfs/models", get(list_msfs_converted_models))
        .route("/api/msfs/index", get(get_msfs_model_index))
        .route("/api/msfs/convert", post(request_msfs_conversion))
        .route("/api/msfs/lights/:name", get(get_msfs_model_lights))
        .route("/api/msfs/*path", get(serve_msfs_model))
        .route("/api/tower-positions", get(get_tower_positions))
        .merge(tower_position_route(update_tower_position))
        .route(
            "/api/tower-position-overrides",
            get(get_tower_position_overrides),
        )
        .route("/api/vmr-rules", get(get_vmr_rules))
        .route("/api/water/:icao", get(get_water))
        .route("/api/proxy", get(proxy_request))
        // Unified observations WebSocket for all data sources (VATSIM, vNAS, RealTraffic)
        .route("/api/observations/ws", get(observations_websocket_handler))
        // Presence WebSocket for tracking connected remote clients
        .route("/api/presence", get(presence_websocket_handler))
        // Diagnostic export endpoint
        .route("/api/diagnostic", post(save_diagnostic_handler))
        // Remote client logging endpoint
        .route("/api/log", post(remote_log))
        // Static file serving (must be last - catches all other routes)
        .fallback(get(serve_static))
        .with_state(state);
    guard(routes, &ALLOW_NON_LOCAL_CLIENTS)
}

/// The 500 a remote client gets when `/api/airport-surfaces` fails.
const AIRPORT_SURFACES_ERROR: &str = "Could not load airport surfaces";
/// The 500 a remote client gets when `/api/aerodromes` fails.
const AERODROMES_ERROR: &str = "Could not load aerodromes";
/// The 500 a remote client gets when `/api/mods/discover` or a mod list route fails.
const LIST_MODS_ERROR: &str = "Could not list mods";
/// The 500 a remote client gets when `GET /api/tower-positions` fails.
const READ_TOWER_POSITIONS_ERROR: &str = "Could not read tower positions";
/// The 500 a remote client gets when `/api/tower-position-overrides` fails.
const LIST_TOWER_POSITION_OVERRIDES_ERROR: &str = "Could not list tower position overrides";
/// The 500 a remote client gets when `PUT /api/tower-positions/:icao` fails.
const SAVE_TOWER_POSITION_ERROR: &str = "Could not save the tower position";
/// The 500 a remote client gets when `/api/vmr-rules` fails.
const VMR_RULES_ERROR: &str = "Could not read VMR rules";
/// The 500 a remote client gets when `/api/water/:icao` fails.
const WATER_ERROR: &str = "Could not load lakes and rivers";
/// The 500 a remote client gets when `/api/msfs/lights/:name` fails.
const MODEL_LIGHTS_ERROR: &str = "Could not read the lights of the model";
/// The 500 a remote client gets when `/api/diagnostic` fails.
const DIAGNOSTIC_ERROR: &str = "Could not save the diagnostic";
/// The 500 a remote client gets when a file it asked for could not be read or checked.
const READ_FILE_ERROR: &str = "Could not read the file";

/// The error a route sends a remote client: `message`, fixed text, with `detail`, which may name
/// a host path, kept in the host log.
fn remote_error(message: &'static str, detail: impl std::fmt::Display) -> (StatusCode, String) {
    tracing::error!("[Server] {}: {}", message, detail);
    (StatusCode::INTERNAL_SERVER_ERROR, message.to_string())
}

/// Run work that blocks on a lock or the disk, such as settings file I/O or a model index load, off
/// the async workers. The error is the detail for the route's error body.
async fn run_blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tokio::task::spawn_blocking(work)
        .await
        .map_err(|e| format!("Blocking task failed: {}", e))?
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::server::paths::ResolveError;

    use crate::settings::host_path_walk::{assert_holds_no_host_path, HOST_PATHS};

    #[test]
    fn remote_errors_send_fixed_text_holding_no_host_path() {
        let messages = [
            (AIRPORT_SURFACES_ERROR, "Could not load airport surfaces"),
            (AERODROMES_ERROR, "Could not load aerodromes"),
            (LIST_MODS_ERROR, "Could not list mods"),
            (READ_TOWER_POSITIONS_ERROR, "Could not read tower positions"),
            (
                LIST_TOWER_POSITION_OVERRIDES_ERROR,
                "Could not list tower position overrides",
            ),
            (
                SAVE_TOWER_POSITION_ERROR,
                "Could not save the tower position",
            ),
            (VMR_RULES_ERROR, "Could not read VMR rules"),
            (WATER_ERROR, "Could not load lakes and rivers"),
            (MODEL_LIGHTS_ERROR, "Could not read the lights of the model"),
            (DIAGNOSTIC_ERROR, "Could not save the diagnostic"),
            (READ_FILE_ERROR, "Could not read the file"),
        ];
        for path in HOST_PATHS {
            let detail = format!("Failed to read \"{path}\": access denied");
            for (message, expected) in messages {
                assert_eq!(message, expected, "a remote error text changed");
                let (status, body) = remote_error(message, &detail);
                assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
                assert_eq!(body, expected, "{expected:?} sent the error detail");
                assert_holds_no_host_path(&serde_json::Value::String(body));
            }

            let io = std::io::Error::other(format!("cannot open \"{path}\""));
            let (status, body) = ResolveError::Io(io).into_response(
                (StatusCode::FORBIDDEN, "Access denied".to_string()),
                "Checking the mod file path",
            );
            assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
            assert_eq!(body, "Could not read the file");
            assert_holds_no_host_path(&serde_json::Value::String(body));
        }
    }
}
