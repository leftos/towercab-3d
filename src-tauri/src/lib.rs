//! TowerCab 3D - Tauri backend
//!
//! This is the main entry point for the Tauri application.
//! Core functionality is organized into modules:
//!
//! - `mods`: Mod system (aircraft/tower models, tower positions)
//! - `scenery`: Official airport scenery store (signed list, checked downloads, install and remove)
//! - `settings`: Global settings persistence
//! - `realtraffic`: RealTraffic API integration
//! - `vmr`: VMR file parsing and caching
//! - `msfs`: MSFS model detection, listing, and conversion
//! - `files`: File utilities and dialogs
//! - `server`: HTTP server for remote browser access
//! - `vnas`: vNAS WebSocket/UDP integration

use std::fs;
use std::io::Write;
use std::path::Path;
use std::sync::Mutex;
#[cfg(windows)]
use std::time::Duration;

use serde::Serialize;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use tauri::Manager;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tokio::sync::broadcast;

// Module declarations
pub mod conversion;
pub mod files;
pub mod mods;
pub mod msfs;
pub mod adsb;
pub mod realtraffic;
pub mod scenery;
mod server;
pub mod settings;
pub mod vmr;
mod vnas;

// Re-export types used by other modules and server
pub use msfs::SourceModelInfo;
pub use settings::GlobalSettings;

// =============================================================================
// GLOBAL STATE
// =============================================================================

// Global storage for the HTTP server shutdown channel
static HTTP_SERVER_SHUTDOWN: Mutex<Option<broadcast::Sender<()>>> = Mutex::new(None);

// Global log file path (set from TOWERCAB_LOG_FILE env var)
static LOG_FILE_PATH: Mutex<Option<String>> = Mutex::new(None);

// Whether to minimize to system tray instead of quitting (when HTTP server is running)
static MINIMIZE_TO_TRAY: Mutex<bool> = Mutex::new(false);

// =============================================================================
// UNIFIED LOGGING (tracing-based)
// =============================================================================

use tracing_appender::non_blocking::WorkerGuard;
use tracing_subscriber::filter::{LevelFilter, Targets};
use tracing_subscriber::{fmt, layer::SubscriberExt, util::SubscriberInitExt, EnvFilter};

// Keep the non-blocking writer guard alive for the lifetime of the app
static LOG_GUARD: Mutex<Option<WorkerGuard>> = Mutex::new(None);

/// The two filters every log layer sits behind: `rust_log` (the `RUST_LOG` value, or the
/// default filter when it is unset or invalid), and a fixed filter keeping the vNAS crate's
/// `SECRET_LOG_TARGETS` off.
fn log_filters(rust_log: Option<&str>) -> (EnvFilter, Targets) {
    // In release builds, disable logs from the private vNAS crate to keep implementation private.
    // In debug builds, enable debug logging for both the main app and vNAS crate.
    #[cfg(debug_assertions)]
    let default_filter = "info,towercab_3d=debug,towercab_3d_vnas=debug";
    #[cfg(not(debug_assertions))]
    let default_filter = "info,towercab_3d=debug,towercab_3d_vnas=off";

    let env_filter = rust_log
        .and_then(|directives| EnvFilter::try_new(directives).ok())
        .unwrap_or_else(|| EnvFilter::new(default_filter));

    // A second, fixed filter beside RUST_LOG's: a record passes only if both filters let it
    // through, so no RUST_LOG directive (a field or span directive included, which EnvFilter
    // ranks ahead of a plain `target=off`) can turn these targets back on.
    let secret_filter = Targets::new().with_default(LevelFilter::TRACE);
    #[cfg(feature = "vnas")]
    let secret_filter = secret_filter.with_targets(
        towercab_3d_vnas::SECRET_LOG_TARGETS.map(|target| (target, LevelFilter::OFF)),
    );
    (env_filter, secret_filter)
}

#[cfg(all(test, feature = "vnas"))]
mod log_filter_tests {
    use super::log_filters;
    use tracing::callsite::{Callsite, Identifier};
    use tracing::field::FieldSet;
    use tracing::metadata::Kind;
    use tracing::subscriber::Interest;
    use tracing::{Level, Metadata, Subscriber};
    use tracing_subscriber::layer::SubscriberExt;

    /// The callsite of a `log` record bridged into tracing, whose one field is `message`.
    struct LogRecordCallsite(&'static Metadata<'static>);

    impl Callsite for LogRecordCallsite {
        fn set_interest(&self, _interest: Interest) {}

        fn metadata(&self) -> &Metadata<'_> {
            self.0
        }
    }

    static HANDSHAKE: LogRecordCallsite = LogRecordCallsite(&HANDSHAKE_META);
    static HANDSHAKE_META: Metadata<'static> = Metadata::new(
        "log event",
        "tungstenite::handshake::client",
        Level::TRACE,
        None,
        None,
        None,
        FieldSet::new(&["message"], Identifier(&HANDSHAKE)),
        Kind::EVENT,
    );
    static APP: LogRecordCallsite = LogRecordCallsite(&APP_META);
    static APP_META: Metadata<'static> = Metadata::new(
        "log event",
        "towercab_3d",
        Level::TRACE,
        None,
        None,
        None,
        FieldSet::new(&["message"], Identifier(&APP)),
        Kind::EVENT,
    );

    /// Whether the filters `init_logging` builds for `rust_log` let a record of `metadata`
    /// through. Builds the subscriber without installing it anywhere.
    fn enabled(rust_log: &str, metadata: &'static Metadata<'static>) -> bool {
        let (env_filter, secret_filter) = log_filters(Some(rust_log));
        let subscriber = tracing_subscriber::registry()
            .with(env_filter)
            .with(secret_filter);
        subscriber.register_callsite(metadata);
        subscriber.enabled(metadata)
    }

    #[test]
    fn secret_log_targets_stay_off_whatever_rust_log_says() {
        for rust_log in [
            "trace",
            "tungstenite=trace",
            "tungstenite::handshake::client=trace",
            "tungstenite::handshake::client[message]=trace",
        ] {
            assert!(
                !enabled(rust_log, &HANDSHAKE_META),
                "RUST_LOG={rust_log} let tungstenite's handshake trace through"
            );
        }
        assert!(
            enabled("trace", &APP_META),
            "the app's own trace logs should pass RUST_LOG=trace"
        );
    }
}

/// Initialize tracing subscriber with optional file logging.
/// If TOWERCAB_LOG_FILE env var is set, logs go to both stdout and the file.
fn init_logging() {
    let (env_filter, secret_filter) = log_filters(std::env::var("RUST_LOG").ok().as_deref());

    if let Ok(path) = std::env::var("TOWERCAB_LOG_FILE") {
        // Create parent directories if needed
        if let Some(parent) = std::path::Path::new(&path).parent() {
            let _ = fs::create_dir_all(parent);
        }

        // Store path for frontend logging
        *LOG_FILE_PATH.lock().unwrap() = Some(path.clone());

        // Create file appender
        let file = fs::OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(true)
            .open(&path);

        match file {
            Ok(file) => {
                // Non-blocking writer for the file
                let (non_blocking, guard) = tracing_appender::non_blocking(file);
                *LOG_GUARD.lock().unwrap() = Some(guard);

                // Create layers for both stdout and file
                let stdout_layer = fmt::layer()
                    .with_target(true)
                    .with_thread_ids(false)
                    .with_file(false);

                let file_layer = fmt::layer()
                    .with_target(true)
                    .with_thread_ids(false)
                    .with_file(false)
                    .with_ansi(false)
                    .with_writer(non_blocking);

                tracing_subscriber::registry()
                    .with(env_filter)
                    .with(secret_filter)
                    .with(stdout_layer)
                    .with(file_layer)
                    .init();

                tracing::info!("Logging initialized to file: {}", path);
            }
            Err(e) => {
                // Fall back to stdout only
                tracing_subscriber::registry()
                    .with(env_filter)
                    .with(secret_filter)
                    .with(fmt::layer())
                    .init();
                tracing::warn!("Failed to open log file {}: {}", path, e);
            }
        }
    } else {
        // No log file configured, stdout only
        tracing_subscriber::registry()
            .with(env_filter)
            .with(secret_filter)
            .with(fmt::layer())
            .init();
    }
}

/// Tauri command for frontend to log messages to the unified log file.
/// Called by the frontend fileLogger instead of writing directly.
#[tauri::command]
fn log_from_frontend(level: String, message: String) {
    // Use tracing macros so it goes through the same subscriber
    match level.as_str() {
        "ERROR" => tracing::error!(target: "frontend", "{}", message),
        "WARN" => tracing::warn!(target: "frontend", "{}", message),
        "INFO" => tracing::info!(target: "frontend", "{}", message),
        "DEBUG" => tracing::debug!(target: "frontend", "{}", message),
        _ => tracing::info!(target: "frontend", "[{}] {}", level, message),
    }
}

// Global storage for the running server port
static HTTP_SERVER_PORT: Mutex<Option<u16>> = Mutex::new(None);

// Global storage for unified observations WebSocket broadcast channel
static OBSERVATIONS_TX: Mutex<Option<broadcast::Sender<server::ObservationMessage>>> =
    Mutex::new(None);

// =============================================================================
// UTILITY FUNCTIONS
// =============================================================================

/// Normalize path string by removing Windows extended path prefix (\\?\)
pub fn normalize_path_string(path: &Path) -> String {
    let s = path.to_string_lossy().to_string();
    if let Some(unc) = s.strip_prefix(r"\\?\UNC\") {
        format!(r"\\{unc}")
    } else if let Some(stripped) = s.strip_prefix(r"\\?\") {
        stripped.to_string()
    } else {
        s
    }
}

/// Convert a path to Windows extended-length format (\\?\) to support paths > 260 chars.
/// Returns the original string if not on Windows or if already prefixed.
#[cfg(windows)]
pub fn to_extended_length_path(path: &str) -> String {
    // Already has prefix
    if path.starts_with(r"\\?\") {
        return path.to_string();
    }
    // UNC paths need different handling (\\server\share -> \\?\UNC\server\share)
    if let Some(stripped) = path.strip_prefix(r"\\") {
        return format!(r"\\?\UNC\{stripped}");
    }
    // Regular absolute paths (C:\... -> \\?\C:\...)
    if path.len() >= 2 && path.chars().nth(1) == Some(':') {
        // Ensure backslashes for extended-length paths
        let normalized = path.replace('/', r"\");
        return format!(r"\\?\{}", normalized);
    }
    // Relative paths can't use extended-length format
    path.to_string()
}

#[cfg(not(windows))]
pub fn to_extended_length_path(path: &str) -> String {
    path.to_string()
}

// =============================================================================
// HTTP SERVER
// =============================================================================

/// Server status info
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerStatus {
    pub running: bool,
    pub port: u16,
    pub local_url: Option<String>,
    pub lan_urls: Vec<String>,
}

/// Get all LAN IP addresses for display (filters out loopback and link-local)
fn get_lan_ips() -> Vec<String> {
    let mut ips = Vec::new();

    #[cfg(windows)]
    {
        use std::process::Command;
        // Use hostname command to get all IPs associated with the hostname
        if let Ok(output) = Command::new("hostname")
            .creation_flags(0x08000000) // CREATE_NO_WINDOW
            .output()
        {
            let hostname = String::from_utf8_lossy(&output.stdout).trim().to_string();
            // Try to resolve hostname to IPs
            use std::net::ToSocketAddrs;
            if let Ok(addrs) = format!("{}:0", hostname).to_socket_addrs() {
                for addr in addrs {
                    if let std::net::SocketAddr::V4(v4) = addr {
                        let ip = v4.ip().to_string();
                        // Skip loopback and link-local addresses
                        if !ip.starts_with("127.")
                            && !ip.starts_with("169.254.")
                            && !ips.contains(&ip)
                        {
                            ips.push(ip);
                        }
                    }
                }
            }
        }
    }

    // Fallback: try to connect to a public DNS and get the local address
    // This gets the "primary" outbound interface IP
    if ips.is_empty() {
        use std::net::UdpSocket;
        if let Ok(socket) = UdpSocket::bind("0.0.0.0:0") {
            if socket.connect("8.8.8.8:80").is_ok() {
                if let Ok(addr) = socket.local_addr() {
                    let ip = addr.ip().to_string();
                    if !ips.contains(&ip) {
                        ips.push(ip);
                    }
                }
            }
        }
    }

    ips
}

/// Start the HTTP server for remote browser access
#[tauri::command]
async fn start_http_server(app: tauri::AppHandle, port: u16) -> Result<ServerStatus, String> {
    // Check if server is already running
    {
        let guard = HTTP_SERVER_SHUTDOWN.lock().map_err(|e| e.to_string())?;
        if guard.is_some() {
            return Err("Server is already running".to_string());
        }
    }

    // Start the server
    let handles = server::start_server(app, port).await?;

    // Store the shutdown channel, observations sender, and port
    {
        let mut guard = HTTP_SERVER_SHUTDOWN.lock().map_err(|e| e.to_string())?;
        *guard = Some(handles.shutdown_tx);
    }
    {
        let mut obs_guard = OBSERVATIONS_TX.lock().map_err(|e| e.to_string())?;
        *obs_guard = Some(handles.observations_tx);
    }
    {
        let mut port_guard = HTTP_SERVER_PORT.lock().map_err(|e| e.to_string())?;
        *port_guard = Some(port);
    }

    let lan_ips = get_lan_ips();
    let lan_urls = lan_ips
        .into_iter()
        .map(|ip| format!("http://{}:{}", ip, port))
        .collect();
    Ok(ServerStatus {
        running: true,
        port,
        local_url: Some(format!("http://localhost:{}", port)),
        lan_urls,
    })
}

/// Broadcast observations to WebSocket clients (for remote browser access)
/// This is called from the frontend (host app) to relay observations to remote browsers
fn broadcast_observation_message(message: server::ObservationMessage) {
    if let Ok(guard) = OBSERVATIONS_TX.lock() {
        if let Some(ref tx) = *guard {
            let _ = tx.send(message);
        }
    }
}

/// Tauri command to broadcast a batch of observations to remote clients
#[tauri::command]
fn broadcast_observations(observations: Vec<server::ObservationData>) {
    if observations.is_empty() {
        return;
    }
    let message = server::ObservationMessage::Observations { data: observations };
    broadcast_observation_message(message);
}

/// Tauri command to broadcast aircraft removals to remote clients
#[tauri::command]
fn broadcast_aircraft_removals(callsigns: Vec<String>) {
    if callsigns.is_empty() {
        return;
    }
    let message = server::ObservationMessage::Removals { callsigns };
    broadcast_observation_message(message);
}

/// Tauri command to broadcast source drops to remote clients, each with the report its aircraft carries on from
#[tauri::command]
fn broadcast_source_drops(drops: Vec<server::SourceDropData>, sent_at: u64) {
    if drops.is_empty() {
        return;
    }
    let message = server::ObservationMessage::SourceDrops { drops, sent_at };
    broadcast_observation_message(message);
}

/// Tauri command to broadcast subscription changes to remote clients
#[tauri::command]
fn broadcast_subscriptions(facilities: Vec<String>) {
    let message = server::ObservationMessage::Subscriptions { facilities };
    broadcast_observation_message(message);
}

/// Tauri command to broadcast vNAS connection state to remote clients
/// Called by the host when vNAS state changes (e.g., connected, disconnected)
#[tauri::command]
fn broadcast_vnas_state(state: String) {
    let message = server::ObservationMessage::VnasState { state };
    broadcast_observation_message(message);
}

/// Tauri command to broadcast airport sync to remote clients
/// Called by the host when the airport changes in RealTraffic mode
#[tauri::command]
fn broadcast_airport_sync(icao: Option<String>, realtraffic_active: bool) {
    let message = server::ObservationMessage::AirportSync {
        icao,
        realtraffic_active,
    };
    broadcast_observation_message(message);
}

/// Stop the HTTP server
#[tauri::command]
fn stop_http_server() -> Result<(), String> {
    let mut guard = HTTP_SERVER_SHUTDOWN.lock().map_err(|e| e.to_string())?;

    if let Some(shutdown_tx) = guard.take() {
        let _ = shutdown_tx.send(());
        // Clear the stored port
        if let Ok(mut port_guard) = HTTP_SERVER_PORT.lock() {
            *port_guard = None;
        }
        tracing::info!("Server shutdown signal sent");
        Ok(())
    } else {
        Err("Server is not running".to_string())
    }
}

/// Get the current HTTP server status
#[tauri::command]
fn get_http_server_status() -> ServerStatus {
    let is_running = HTTP_SERVER_SHUTDOWN
        .lock()
        .map(|guard| guard.is_some())
        .unwrap_or(false);

    // Get the actual running port (or default if not stored)
    let port = HTTP_SERVER_PORT
        .lock()
        .ok()
        .and_then(|guard| *guard)
        .unwrap_or(8765);

    if is_running {
        let lan_ips = get_lan_ips();
        let lan_urls = lan_ips
            .into_iter()
            .map(|ip| format!("http://{}:{}", ip, port))
            .collect();
        ServerStatus {
            running: true,
            port,
            local_url: Some(format!("http://localhost:{}", port)),
            lan_urls,
        }
    } else {
        ServerStatus {
            running: false,
            port,
            local_url: None,
            lan_urls: Vec::new(),
        }
    }
}

/// Get the log file path from environment variable (if set via --log flag)
#[tauri::command]
fn get_log_file_path() -> Option<String> {
    std::env::var("TOWERCAB_LOG_FILE").ok()
}

/// Set whether the app should minimize to tray instead of quitting.
/// Called by the frontend when the HTTP server starts/stops.
/// Also shows/hides the tray icon accordingly.
#[tauri::command]
fn set_minimize_to_tray(app: tauri::AppHandle, enabled: bool) {
    if let Ok(mut guard) = MINIMIZE_TO_TRAY.lock() {
        *guard = enabled;
    }
    // Show/hide tray icon
    if let Some(tray) = app.tray_by_id("main-tray") {
        let _ = tray.set_visible(enabled);
    }
}

/// Create a fresh text file (overwrites if exists)
#[tauri::command]
fn create_text_file(path: String, content: String) -> Result<(), String> {
    // Create parent directories if needed
    if let Some(parent) = std::path::Path::new(&path).parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create directories: {}", e))?;
    }

    fs::write(&path, content).map_err(|e| format!("Failed to write file: {}", e))
}

/// Append to a text file (creates if doesn't exist)
/// Uses append mode for efficiency - seeks to end and writes without reading entire file
#[tauri::command]
fn append_to_text_file(path: String, content: String) -> Result<(), String> {
    // Create parent directories if needed
    if let Some(parent) = std::path::Path::new(&path).parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create directories: {}", e))?;
    }

    // Open file in append mode (creates if doesn't exist, seeks to end)
    let mut file = fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(&path)
        .map_err(|e| format!("Failed to open file: {}", e))?;

    // Write content to end of file
    file.write_all(content.as_bytes())
        .map_err(|e| format!("Failed to write to file: {}", e))?;

    Ok(())
}

// =============================================================================
// URL FETCHING (CORS bypass)
// =============================================================================

/// Fetch a URL and return the response as text (bypasses CORS)
#[tauri::command]
async fn fetch_url(url: String) -> Result<String, String> {
    let client = reqwest::Client::new();
    let response = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Failed to fetch URL: {}", e))?;

    if !response.status().is_success() {
        return Err(format!("HTTP error: {}", response.status()));
    }

    response
        .text()
        .await
        .map_err(|e| format!("Failed to read response: {}", e))
}

// =============================================================================
// FSLTL BATCH CONVERSION
// =============================================================================

/// Filename of the bundled FSLTL model converter sidecar — `.exe` on Windows,
/// no extension on macOS/Linux (PyInstaller output naming).
#[cfg(windows)]
pub(crate) const CONVERTER_BIN: &str = "fsltl_converter.exe";
#[cfg(not(windows))]
pub(crate) const CONVERTER_BIN: &str = "fsltl_converter";

// =============================================================================
// BACKWARD-COMPATIBLE COMMAND ALIASES
// =============================================================================

// These aliases maintain backward compatibility with existing frontend code
// that uses the old command names. They simply delegate to the new names.

/// Alias for get_converted_models_path (backward compatibility)
#[tauri::command]
fn get_fsltl_output_path(app: tauri::AppHandle) -> Result<String, String> {
    files::get_converted_models_path(app)
}

/// Alias for get_converted_models_default_path (backward compatibility)
#[tauri::command]
fn get_fsltl_default_output_path(app: tauri::AppHandle) -> Result<(String, bool), String> {
    files::get_converted_models_default_path(app)
}

/// Alias for check_converted_model_exists (backward compatibility)
#[tauri::command]
fn check_fsltl_model_exists(output_path: String, model_name: String) -> Result<bool, String> {
    files::check_converted_model_exists(output_path, model_name)
}

// =============================================================================
// WEBVIEW CONFIGURATION
// =============================================================================

/// The browser arguments this app adds to WebView2 for GPU and rendering performance.
#[cfg(any(target_os = "windows", test))]
const WEBVIEW2_FIXED_ARGS: [&str; 7] = [
    "--enable-gpu-rasterization",
    "--enable-zero-copy",
    "--ignore-gpu-blocklist",
    "--enable-webgl2-compute-context",
    "--force_high_performance_gpu",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
];

/// Joins the app's WebView2 flags with the inherited ones, dropping inherited copies of the
/// app's own flags and any inherited `--use-angle` choice, so an earlier start's arguments do
/// not pile up.
#[cfg(any(target_os = "windows", test))]
fn joined_webview2_args(use_angle: Option<&str>, inherited: &str) -> String {
    let mut args: Vec<&str> = WEBVIEW2_FIXED_ARGS.to_vec();
    let angle_flag;
    if let Some(backend) = use_angle {
        angle_flag = format!("--use-angle={}", backend);
        args.push(&angle_flag);
    }
    let inherited_args = inherited
        .split_whitespace()
        .filter(|token| !WEBVIEW2_FIXED_ARGS.contains(token) && !token.starts_with("--use-angle="));
    args.extend(inherited_args);
    args.join(" ")
}

/// Set WebView2 browser arguments for GPU optimization.
///
/// `identifier` is the app bundle identifier, used to locate global-settings.json so the
/// user-selected ANGLE backend can be applied before the WebView2 process (and its GPU
/// context) is created.
fn set_webview2_args(identifier: &str) {
    #[cfg(target_os = "windows")]
    {
        // Keep flags from the launching environment (e.g. --remote-debugging-port for automation).
        let inherited = std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").unwrap_or_default();

        // ANGLE backend from the persisted global setting (restart-required). Defaults to D3D11,
        // the robust hardware path on Windows. Forcing OpenGL/Vulkan can drop to the WARP software
        // rasterizer (Microsoft Basic Render Driver) on GPUs with weak drivers — i.e. CPU rendering.
        let joined = joined_webview2_args(resolve_angle_backend(identifier), &inherited);
        tracing::info!("[WebView2] Additional browser args: {}", joined);
        std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", joined);
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = identifier;
    }
}

/// Resolve the ANGLE backend flag value from persisted global settings.
///
/// Returns `None` for "auto" (omit `--use-angle` entirely and let WebView2 decide). Defaults
/// to "d3d11" when the setting is missing or the file cannot be read, so a fresh install or a
/// corrupt settings file still gets hardware acceleration.
#[cfg(target_os = "windows")]
fn resolve_angle_backend(identifier: &str) -> Option<&'static str> {
    let backend = read_persisted_backend(identifier).unwrap_or_else(|| "d3d11".to_string());
    match backend.as_str() {
        "auto" => None,
        "d3d9" => Some("d3d9"),
        "gl" => Some("gl"),
        "vulkan" => Some("vulkan"),
        // "d3d11" and any unrecognized value use the safe hardware default.
        _ => Some("d3d11"),
    }
}

/// Read the `renderingBackend` field from global-settings.json without a Tauri AppHandle
/// (this runs before the app is built). Best-effort: any failure yields `None`.
#[cfg(target_os = "windows")]
fn read_persisted_backend(identifier: &str) -> Option<String> {
    let appdata = std::env::var("APPDATA").ok()?;
    let path = std::path::Path::new(&appdata)
        .join(identifier)
        .join("global-settings.json");
    let content = std::fs::read_to_string(path).ok()?;
    let json: serde_json::Value = serde_json::from_str(&content).ok()?;
    json.get("renderingBackend")?.as_str().map(str::to_string)
}

/// Build the window-state plugin.
///
/// A dev build launched with `TC3D_AGENT_RUN=1` (`pnpm run dev -- --agent`) leaves the main
/// window out of it, so the plugin neither shows nor focuses the hidden window and never saves
/// its state over the developer's own. Release builds always restore and save every window.
fn window_state_plugin<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    let builder = tauri_plugin_window_state::Builder::new();
    if cfg!(debug_assertions) && std::env::var("TC3D_AGENT_RUN").as_deref() == Ok("1") {
        tracing::info!("[Agent] TC3D_AGENT_RUN=1: main window state not restored or saved");
        return builder.with_denylist(&["main"]).build();
    }
    builder.build()
}

/// Whether a link a webview asks to open in a new window should go to the system browser.
///
/// Web addresses and mailto links are handed to the system; every other scheme is refused.
fn opens_in_system_browser(url: &tauri::Url) -> bool {
    matches!(url.scheme(), "http" | "https" | "mailto")
}

/// Opens a URL in the system browser through the shell plugin. Logs only the scheme, never the URL.
#[allow(deprecated)] // the app's other links use this plugin too, though its `open` is deprecated in favour of tauri-plugin-opener
fn open_in_system_browser<R: tauri::Runtime>(app: &tauri::AppHandle<R>, url: &tauri::Url) {
    use tauri_plugin_shell::ShellExt;

    if let Err(e) = app.shell().open(url.as_str(), None) {
        tracing::warn!(
            "Failed to open a new-window link ({}) in the system browser: {}",
            url.scheme(),
            e
        );
    }
}

/// Handles a webview's new-window request: opens an allowed link in the system browser on a
/// background thread and always denies the in-app window, so the window's main thread does not
/// wait for the browser to start. Without a handler, Tauri drops the request and nothing opens.
/// Logs only the scheme, never the URL.
fn handle_new_window<R: tauri::Runtime>(
    app: &tauri::AppHandle<R>,
    url: tauri::Url,
) -> tauri::webview::NewWindowResponse<R> {
    if opens_in_system_browser(&url) {
        let app = app.clone();
        std::thread::spawn(move || open_in_system_browser(&app, &url));
    } else {
        tracing::warn!(
            "Refused to open a new-window link with scheme {}",
            url.scheme()
        );
    }
    tauri::webview::NewWindowResponse::Deny
}

/// Builds every window in the app config with the new-window handler that sends links to the
/// system browser.
fn build_configured_windows<R: tauri::Runtime>(app: &tauri::App<R>) -> tauri::Result<()> {
    let windows = app.config().app.windows.clone();
    for window_config in &windows {
        let handle = app.handle().clone();
        tauri::WebviewWindowBuilder::from_config(app.handle(), window_config)?
            .on_new_window(move |url, _features| handle_new_window(&handle, url))
            .build()?;
    }
    Ok(())
}

// =============================================================================
// RESTART
// =============================================================================

/// Carries the process ID of the app that restarts itself to the app it starts.
#[cfg(windows)]
const PREVIOUS_APP_PID_VAR: &str = "TC3D_PREVIOUS_APP_PID";

/// How long a restarted app waits for the app that started it to end.
#[cfg(windows)]
const PREVIOUS_APP_WAIT: Duration = Duration::from_secs(10);

/// Restarts the app. On Windows the new app is told which process to wait for: Tauri starts it
/// before this one ends, and WebView2 refuses to create its window while this one still runs.
#[tauri::command]
fn restart_app(app: tauri::AppHandle) {
    #[cfg(windows)]
    std::env::set_var(PREVIOUS_APP_PID_VAR, std::process::id().to_string());
    // Not `restart()`: called on the main thread, as here, it skips `RunEvent::Exit`, on which the
    // window-state plugin saves the window's place and size
    app.request_restart();
}

/// The process ID in the value of [`PREVIOUS_APP_PID_VAR`]; none when it is unset or no number.
#[cfg(windows)]
fn previous_app_pid(value: Option<&std::ffi::OsStr>) -> Option<u32> {
    let text = value?.to_string_lossy();
    match text.parse() {
        Ok(pid) => Some(pid),
        Err(e) => {
            tracing::warn!("[Restart] {PREVIOUS_APP_PID_VAR} is no process ID, not waiting: {e}");
            None
        }
    }
}

/// Waits until a process has ended, at most `limit`.
///
/// Returns whether it has ended, which a process that does not exist has; a wait that times out
/// or fails is logged.
#[cfg(windows)]
fn wait_for_process_end(pid: u32, limit: Duration) -> bool {
    use windows_sys::Win32::Foundation::{
        CloseHandle, ERROR_INVALID_PARAMETER, WAIT_OBJECT_0, WAIT_TIMEOUT,
    };
    use windows_sys::Win32::System::Threading::{
        OpenProcess, WaitForSingleObject, INFINITE, PROCESS_SYNCHRONIZE,
    };

    // SAFETY: OpenProcess takes any process ID; a null handle is its failure.
    let process = unsafe { OpenProcess(PROCESS_SYNCHRONIZE, 0, pid) };
    if process.is_null() {
        let error = std::io::Error::last_os_error();
        // What Windows answers for an ID that no process has
        if error.raw_os_error() == Some(ERROR_INVALID_PARAMETER as i32) {
            return true;
        }
        tracing::warn!(
            "[Restart] Could not open the previous app (process {pid}), starting anyway: {error}"
        );
        return false;
    }
    let limit_ms = u32::try_from(limit.as_millis()).unwrap_or(INFINITE - 1);
    // SAFETY: the handle is open until the CloseHandle below.
    let outcome = unsafe { WaitForSingleObject(process, limit_ms) };
    let error = std::io::Error::last_os_error();
    // SAFETY: the handle is open and closed only here.
    unsafe { CloseHandle(process) };
    match outcome {
        WAIT_OBJECT_0 => return true,
        WAIT_TIMEOUT => tracing::warn!(
            "[Restart] The previous app (process {pid}) did not end within {} s, starting anyway",
            limit.as_secs()
        ),
        _ => tracing::warn!("[Restart] Could not wait for the previous app (process {pid}), starting anyway: {error}"),
    }
    false
}

/// Takes a variable out of this process's environment, so that no process it starts inherits it.
#[cfg(windows)]
fn take_env_var(name: &str) -> Option<std::ffi::OsString> {
    let value = std::env::var_os(name);
    std::env::remove_var(name);
    value
}

/// Waits for the app that restarted into this one to end. Any other start does not wait.
#[cfg(windows)]
fn wait_for_previous_app() {
    if let Some(pid) = previous_app_pid(take_env_var(PREVIOUS_APP_PID_VAR).as_deref()) {
        tracing::info!("[Restart] Waiting for the previous app (process {pid}) to end");
        wait_for_process_end(pid, PREVIOUS_APP_WAIT);
    }
}

// =============================================================================
// APP ENTRY POINT
// =============================================================================

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    // Initialize tracing subscriber (logs to file if --log flag was passed)
    init_logging();

    #[cfg(windows)]
    wait_for_previous_app();

    // Build the Tauri context up front so we can read the bundle identifier (used to locate
    // global-settings.json) before the WebView2 process — and its GPU backend — is created.
    let mut context = tauri::generate_context!();

    // Build the configured windows in `.setup` so each gets a new-window handler; Tauri must not
    // create them itself first.
    for window in context.config_mut().app.windows.iter_mut() {
        window.create = false;
    }

    // Set WebView2 GPU flags before creating the window
    set_webview2_args(&context.config().identifier);

    tauri::Builder::default()
        // IMPORTANT: Single-instance MUST be the first plugin registered.
        // See: https://v2.tauri.app/plugin/deep-linking/
        // With the deep-link feature, it intercepts CLI args containing tc3d:// URLs,
        // forwards them to the existing instance, and exits before other plugins initialize.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            // Focus the main window when another instance tries to launch
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_focus();
                let _ = window.unminimize();
            }
            tracing::info!(
                "Single instance triggered with args: {:?}",
                argv.iter()
                    .map(|arg| vnas::url_without_query(arg))
                    .collect::<Vec<_>>()
            );
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(window_state_plugin())
        .setup(|app| {
            // The one owner of every model conversion, for the host window and the HTTP server
            app.manage(conversion::ConversionOwner::new(std::sync::Arc::new(
                conversion::BundledConverter::new(app.handle().clone()),
            )));

            // The MSFS model index, held before any window or HTTP request can ask for it
            app.manage(msfs::ModelIndexStore::new(app.path().app_data_dir()?));

            // Old and unfinished official scenery goes before a window or an HTTP request can read it
            let scenery_root = match scenery::store_root(app.handle()) {
                Ok(root) => {
                    scenery::sweep(&root, scenery::commands::public_key().as_ref());
                    Some(root)
                }
                Err(e) => {
                    tracing::error!("[Scenery] No folder to clean up: {}", e);
                    None
                }
            };
            app.manage(scenery::commands::SceneryHost::new(scenery_root));

            // Register updater plugin (desktop only)
            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;

            // Build every configured window (their config sets `create = false`) with the
            // new-window handler that sends links to the system browser.
            build_configured_windows(app)?;

            // Set window title with version from config
            if let Some(window) = app.get_webview_window("main") {
                let version = app
                    .config()
                    .version
                    .clone()
                    .unwrap_or_else(|| "dev".to_string());
                let title = format!("TowerCab 3D v{}", version);
                let _ = window.set_title(&title);
            }

            // Register tc3d:// deep link protocol at runtime
            // On Windows, NSIS installer doesn't register deep links properly (tauri#10095)
            // On Linux, AppImage requires runtime registration
            // See: https://v2.tauri.app/plugin/deep-linking/
            #[cfg(any(windows, target_os = "linux"))]
            {
                use tauri_plugin_deep_link::DeepLinkExt;
                if let Err(e) = app.deep_link().register_all() {
                    tracing::warn!("Failed to register deep link protocol: {}", e);
                }
            }

            // Initialize vNAS state
            vnas::init_vnas_state(app.handle());

            // Create system tray icon (hidden initially, shown when server starts with minimize-to-tray)
            let show_item = MenuItem::with_id(app, "show", "Show TowerCab 3D", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_item, &quit_item])?;

            let tray = TrayIconBuilder::with_id("main-tray")
                .icon(app.default_window_icon().cloned().unwrap())
                .menu(&menu)
                .show_menu_on_left_click(false)
                .tooltip("TowerCab 3D")
                .on_menu_event(move |app, event| {
                    match event.id().as_ref() {
                        "show" => {
                            if let Some(window) = app.get_webview_window("main") {
                                let _ = window.show();
                                let _ = window.unminimize();
                                let _ = window.set_focus();
                            }
                        }
                        "quit" => {
                            app.exit(0);
                        }
                        _ => {}
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                })
                .build(app)?;

            // Hide tray icon initially - it will be shown when minimize-to-tray is enabled
            let _ = tray.set_visible(false);

            // Auto-start HTTP server if enabled in global settings or via env var
            let app_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                // Check for TOWERCAB_AUTO_SERVER env var (used by npm run dev:server)
                let force_start = std::env::var("TOWERCAB_AUTO_SERVER").is_ok();

                // Load settings to get port (and check enabled flag if not force-starting)
                let (should_start, port) =
                    if let Ok(settings_file) = settings::get_global_settings_file(&app_handle) {
                        if settings_file.exists() {
                            if let Ok(content) = std::fs::read_to_string(&settings_file) {
                                if let Ok(settings) =
                                    serde_json::from_str::<settings::GlobalSettings>(&content)
                                {
                                    (force_start || settings.server.enabled, settings.server.port)
                                } else {
                                    (force_start, 8765) // Default port
                                }
                            } else {
                                (force_start, 8765)
                            }
                        } else {
                            (force_start, 8765)
                        }
                    } else {
                        (force_start, 8765)
                    };

                if should_start {
                    tracing::info!(
                        "Auto-starting HTTP server on port {}{}",
                        port,
                        if force_start {
                            " (via TOWERCAB_AUTO_SERVER)"
                        } else {
                            ""
                        }
                    );
                    match server::start_server(app_handle.clone(), port).await {
                        Ok(handles) => {
                            if let Ok(mut guard) = HTTP_SERVER_SHUTDOWN.lock() {
                                *guard = Some(handles.shutdown_tx);
                            }
                            if let Ok(mut obs_guard) = OBSERVATIONS_TX.lock() {
                                *obs_guard = Some(handles.observations_tx);
                            }
                            tracing::info!("HTTP server auto-started successfully");
                        }
                        Err(e) => {
                            tracing::error!("HTTP server auto-start failed: {}", e);
                        }
                    }
                }
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                // Check if minimize-to-tray is active
                if let Ok(guard) = MINIMIZE_TO_TRAY.lock() {
                    if *guard {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            }
        })
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            // Mods commands
            mods::read_mod_manifest,
            mods::list_vmr_files,
            mods::list_vmr_files_in_dir,
            mods::read_tower_positions,
            mods::get_custom_tower_position_icaos,
            mods::update_tower_position,
            mods::discover_all_mods,
            mods::update_mod_repos,
            // Official scenery commands
            scenery::commands::scenery_status,
            scenery::commands::scenery_refresh,
            scenery::commands::scenery_install,
            scenery::commands::scenery_cancel,
            scenery::commands::scenery_remove,
            scenery::commands::scenery_card,
            // VMR parsing commands
            vmr::parse_vmr_files,
            // Global settings commands
            settings::get_global_settings_path,
            settings::read_global_settings,
            settings::write_global_settings,
            // HTTP server commands
            start_http_server,
            stop_http_server,
            get_http_server_status,
            get_log_file_path,
            set_minimize_to_tray,
            // Observation broadcast commands (for remote browser relay)
            broadcast_observations,
            broadcast_aircraft_removals,
            broadcast_source_drops,
            broadcast_subscriptions,
            broadcast_vnas_state,
            broadcast_airport_sync,
            // File commands
            create_text_file,
            append_to_text_file,
            fetch_url,
            // RealTraffic commands
            realtraffic::realtraffic_auth,
            realtraffic::realtraffic_traffic,
            realtraffic::realtraffic_parked_traffic,
            realtraffic::realtraffic_deauth,
            // ADS-B commands
            adsb::adsb_traffic,
            // File commands
            files::pick_folder,
            files::pick_files,
            files::read_text_file,
            files::write_text_file,
            files::load_model_manifest,
            files::file_exists,
            files::get_file_size,
            files::delete_file,
            files::delete_cache_file,
            files::clear_cache_directory,
            files::check_path_writable,
            files::save_diagnostic,
            files::validate_fsltl_source,
            files::list_fsltl_aircraft,
            // MSFS model commands
            msfs::detect_msfs_installations,
            msfs::list_fsltl_models,
            msfs::list_aig_models,
            msfs::convert_msfs_model,
            msfs::scan_cache_directory,
            msfs::find_cached_model,
            // Backward-compatible aliases (old names -> new implementations)
            get_fsltl_output_path,
            get_fsltl_default_output_path,
            check_fsltl_model_exists,
            // vNAS commands
            vnas::vnas_get_status,
            vnas::vnas_is_available,
            vnas::vnas_try_restore_session,
            vnas::vnas_start_auth,
            vnas::vnas_yaat_local_sign_in,
            vnas::vnas_probe_yaat_local,
            vnas::vnas_handle_oauth_callback,
            vnas::vnas_connect,
            vnas::vnas_subscribe_facility,
            vnas::vnas_unsubscribe_facility,
            vnas::vnas_get_subscribed_facilities,
            vnas::vnas_disconnect,
            vnas::vnas_is_connected,
            vnas::vnas_is_authenticated,
            vnas::vnas_get_session_artcc,
            vnas::vnas_get_session_airports,
            // Logging
            log_from_frontend,
            // App commands
            restart_app,
        ])
        .run(context)
        .expect("error while running tauri application");
}

#[cfg(test)]
mod webview2_args_tests {
    use super::joined_webview2_args;

    const FIXED: [&str; 7] = [
        "--enable-gpu-rasterization",
        "--enable-zero-copy",
        "--ignore-gpu-blocklist",
        "--enable-webgl2-compute-context",
        "--force_high_performance_gpu",
        "--disable-renderer-backgrounding",
        "--disable-backgrounding-occluded-windows",
    ];

    fn tokens(joined: &str) -> Vec<&str> {
        joined.split_whitespace().collect()
    }

    #[test]
    fn replaces_the_angle_of_an_earlier_start_and_keeps_fixed_flags_once() {
        let inherited = joined_webview2_args(Some("d3d11"), "");
        let joined = joined_webview2_args(Some("gl"), &inherited);
        let list = tokens(&joined);
        let angles: Vec<&str> = list
            .iter()
            .copied()
            .filter(|token| token.starts_with("--use-angle="))
            .collect();
        assert_eq!(angles, ["--use-angle=gl"]);
        for flag in FIXED {
            assert_eq!(
                list.iter().filter(|token| **token == flag).count(),
                1,
                "{flag}"
            );
        }
        assert_eq!(list.len(), FIXED.len() + 1);
    }

    #[test]
    fn drops_the_angle_of_an_earlier_start_when_auto_is_chosen() {
        let inherited = joined_webview2_args(Some("d3d11"), "");
        let joined = joined_webview2_args(None, &inherited);
        let list = tokens(&joined);
        assert!(!list.iter().any(|token| token.starts_with("--use-angle=")));
        assert_eq!(list, FIXED);
    }

    #[test]
    fn keeps_a_user_flag_after_the_apps_own_and_takes_only_the_new_angle() {
        let joined =
            joined_webview2_args(Some("d3d11"), "--remote-debugging-port=9222 --use-angle=gl");
        assert_eq!(
            tokens(&joined),
            [
                "--enable-gpu-rasterization",
                "--enable-zero-copy",
                "--ignore-gpu-blocklist",
                "--enable-webgl2-compute-context",
                "--force_high_performance_gpu",
                "--disable-renderer-backgrounding",
                "--disable-backgrounding-occluded-windows",
                "--use-angle=d3d11",
                "--remote-debugging-port=9222",
            ]
        );
    }

    #[test]
    fn gives_the_fixed_flags_and_the_angle_when_nothing_is_inherited() {
        let joined = joined_webview2_args(Some("gl"), "");
        assert_eq!(
            tokens(&joined),
            [
                "--enable-gpu-rasterization",
                "--enable-zero-copy",
                "--ignore-gpu-blocklist",
                "--enable-webgl2-compute-context",
                "--force_high_performance_gpu",
                "--disable-renderer-backgrounding",
                "--disable-backgrounding-occluded-windows",
                "--use-angle=gl",
            ]
        );
    }
}

#[cfg(all(test, windows))]
mod restart_tests {
    use super::{previous_app_pid, take_env_var, wait_for_process_end};
    use std::ffi::{OsStr, OsString};
    use std::process::{Child, Command, Stdio};
    use std::time::Duration;

    /// Ends the wait of a test that hangs; no test measures it.
    const HANG_GUARD: Duration = Duration::from_secs(60);

    /// A process that runs until its standard input is closed.
    fn waiting_child() -> Child {
        Command::new("cmd")
            .args(["/c", "set /p x="])
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("cmd should start")
    }

    #[test]
    fn previous_app_pid_is_none_without_a_value() {
        assert_eq!(previous_app_pid(None), None);
    }

    #[test]
    fn previous_app_pid_reads_a_number() {
        assert_eq!(previous_app_pid(Some(OsStr::new("123"))), Some(123));
    }

    #[test]
    fn previous_app_pid_is_none_for_text_that_is_no_number() {
        assert_eq!(previous_app_pid(Some(OsStr::new("abc"))), None);
    }

    #[test]
    fn take_env_var_gives_the_value_and_removes_the_variable() {
        const NAME: &str = "TC3D_TEST_TAKE_ENV_VAR";
        std::env::set_var(NAME, "123");
        assert_eq!(take_env_var(NAME), Some(OsString::from("123")));
        assert_eq!(std::env::var_os(NAME), None);
    }

    #[test]
    fn wait_for_process_end_tells_a_running_process_from_an_ended_one() {
        let mut child = waiting_child();
        let ended_while_running = wait_for_process_end(child.id(), Duration::ZERO);
        drop(child.stdin.take());
        let ended_after_close = wait_for_process_end(child.id(), HANG_GUARD);
        child.wait().expect("cmd should be waited for");
        assert!(!ended_while_running);
        assert!(ended_after_close);
    }

    #[test]
    fn wait_for_process_end_counts_a_process_that_is_gone_as_ended() {
        let mut child = waiting_child();
        let pid = child.id();
        drop(child.stdin.take());
        child.wait().expect("cmd should be waited for");
        drop(child);
        assert!(wait_for_process_end(pid, HANG_GUARD));
    }
}

#[cfg(test)]
mod new_window_tests {
    use super::opens_in_system_browser;

    #[test]
    fn opens_in_system_browser_only_for_web_and_mailto_links() {
        let cases = [
            ("http://example.com/", true),
            ("https://example.com/", true),
            ("mailto:someone@example.com", true),
            ("javascript:alert(1)", false),
            ("file:///C:/temp/note.txt", false),
            ("data:text/plain,hello", false),
            ("about:blank", false),
            ("tc3d://airport/KJFK", false),
            ("tel:+15551234567", false),
        ];
        for (raw, expected) in cases {
            let url = tauri::Url::parse(raw).expect("test URL should parse");
            assert_eq!(opens_in_system_browser(&url), expected, "{raw}");
        }
    }
}

#[cfg(test)]
mod normalize_path_tests {
    use super::normalize_path_string;
    use std::path::Path;

    #[test]
    fn normalize_path_string_unc_prefix_restores_unc_path() {
        assert_eq!(
            normalize_path_string(Path::new(r"\\?\UNC\srv\share\a")),
            r"\\srv\share\a"
        );
    }

    #[test]
    fn normalize_path_string_drive_prefix_is_stripped() {
        assert_eq!(normalize_path_string(Path::new(r"\\?\C:\a")), r"C:\a");
    }

    #[test]
    fn normalize_path_string_without_prefix_is_unchanged() {
        for raw in [r"C:\a\b", r"\\srv\share\a", "relative/path"] {
            assert_eq!(normalize_path_string(Path::new(raw)), raw);
        }
    }

    #[cfg(windows)]
    #[test]
    fn normalize_path_string_unc_round_trips_through_extended_length_path() {
        use super::to_extended_length_path;
        let extended = to_extended_length_path(r"\\srv\share\a");
        assert_eq!(extended, r"\\?\UNC\srv\share\a");
        assert_eq!(normalize_path_string(Path::new(&extended)), r"\\srv\share\a");
    }
}
