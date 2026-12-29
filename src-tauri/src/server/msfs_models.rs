//! Lists, serves and converts MSFS aircraft models for remote browsers.

use std::net::{IpAddr, SocketAddr};
use std::path::PathBuf;
use std::sync::Arc;

use axum::{
    body::Body,
    extract::{ConnectInfo, Path, State},
    http::{header, Response, StatusCode},
    response::IntoResponse,
    Json,
};
use tauri::Manager;

use crate::conversion::{Caller, ConversionError, ConversionOwner};
use crate::msfs::{
    find_index_entry, remote_index, IndexLookup, ModelIndexStore, RemoteCachedModel,
    RemoteModelIndex, SourceModelInfo,
};
use crate::settings::{get_global_settings_file, read_settings_file, MsfsModelSettings};

use super::paths::{resolve_within, ResolveError};
use super::static_files::serve_file;
use super::{run_blocking, ServerState};

/// GET /api/msfs/models - List converted MSFS models (FSLTL/AIG)
/// Returns flat list of cached GLB files with their model keys for remote browser clients
pub(super) async fn list_msfs_converted_models(
    State(state): State<Arc<ServerState>>,
) -> Result<Json<Vec<RemoteCachedModel>>, (StatusCode, String)> {
    // The detail names host paths, so it stays in the host log.
    let failed = |e: String| {
        tracing::error!("[Server] Listing converted MSFS models failed: {}", e);
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to list converted models".to_string(),
        )
    };

    // Get MSFS model cache directory from global settings
    let settings_file = get_global_settings_file(&state.app_handle).map_err(failed)?;

    let cache_dir = read_settings_file(&settings_file)
        .map_err(|e| failed(e.into()))?
        .msfs_models
        .cache_directory;

    let Some(cache_dir) = cache_dir else {
        return Ok(Json(Vec::new()));
    };

    // Use scan_cache_directory which correctly scans flat GLB files (same as host initialization)
    let models = crate::msfs::scan_cache_directory(cache_dir)
        .await
        .map_err(failed)?;

    Ok(Json(crate::msfs::remote_cached_models(models)))
}

/// GET /api/msfs/*path - Serve converted MSFS model file (FSLTL/AIG)
pub(super) async fn serve_msfs_model(
    State(state): State<Arc<ServerState>>,
    Path(path): Path<String>,
) -> impl IntoResponse {
    if !is_servable_model_name(&path) {
        return Err((StatusCode::NOT_FOUND, "File not found".to_string()));
    }

    // The detail names host paths, so it stays in the host log.
    let failed = |e: String| {
        tracing::error!(
            "[Server] Reading the MSFS model cache setting failed: {}",
            e
        );
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to read the MSFS model settings".to_string(),
        )
    };

    // Get MSFS model cache directory from global settings
    let settings_file = get_global_settings_file(&state.app_handle).map_err(failed)?;

    let cache_dir = read_settings_file(&settings_file)
        .map_err(|e| failed(e.into()))?
        .msfs_models
        .cache_directory;

    let Some(cache_dir) = cache_dir else {
        return Err((
            StatusCode::NOT_FOUND,
            "MSFS model cache directory not configured".to_string(),
        ));
    };

    let file_path = match resolve_within(std::path::Path::new(&cache_dir), &path) {
        Ok(file_path) => file_path,
        Err(ResolveError::Outside) => {
            tracing::warn!(
                "[Server] Refused MSFS model path outside the cache: {}",
                path
            );
            return Err((StatusCode::FORBIDDEN, "Access denied".to_string()));
        }
        Err(e) => {
            return Err(e.into_response(
                (StatusCode::FORBIDDEN, "Access denied".to_string()),
                "Checking the MSFS model path",
            ))
        }
    };

    if !file_path.is_file() {
        return Err((StatusCode::NOT_FOUND, "File not found".to_string()));
    }

    serve_file(&file_path).await
}

/// Whether `/api/msfs/{name}` may serve `name`: a top-level `.glb` (any case) not starting with
/// `.`, so a converter's `.{name}.{pid}.tmp` file or anything in a subfolder is never served.
fn is_servable_model_name(name: &str) -> bool {
    let name = name.strip_prefix('/').unwrap_or(name);
    !name.contains(['/', '\\'])
        && !name.starts_with('.')
        && name.len() > ".glb".len()
        && name.to_ascii_lowercase().ends_with(".glb")
}

/// GET /api/msfs/index - Get the MSFS model index for remote clients
pub(super) async fn get_msfs_model_index(
    State(state): State<Arc<ServerState>>,
) -> Result<Json<RemoteModelIndex>, (StatusCode, String)> {
    let (_, index) = with_model_index(state.app_handle.clone(), remote_index)
        .await
        .map_err(|e| {
            tracing::error!("[Server] Reading the MSFS model index failed: {}", e);
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                "Failed to get model index".to_string(),
            )
        })?;
    Ok(Json(index))
}

/// The host's MSFS settings and what `look` finds in the model index for them. A first load of the
/// index parses its whole cache file, so both run off the async workers.
async fn with_model_index<T: Send + 'static>(
    app: tauri::AppHandle,
    look: impl FnOnce(&ModelIndexStore, &MsfsModelSettings) -> T + Send + 'static,
) -> Result<(MsfsModelSettings, T), String> {
    run_blocking(move || {
        let settings = read_settings_file(&get_global_settings_file(&app)?)?.msfs_models;
        let found = look(&app.state::<ModelIndexStore>(), &settings);
        Ok((settings, found))
    })
    .await
}

/// Request body for model conversion
#[derive(Debug, serde::Deserialize)]
pub(super) struct ConversionRequest {
    /// Model name to convert (e.g., "FSLTL_B738_Southwest")
    model_name: String,
    /// Texture scale: "full", "2k", "1k", or "512"
    #[serde(default = "default_texture_scale")]
    texture_scale: String,
}

fn default_texture_scale() -> String {
    "1k".to_string()
}

/// The texture scales the converter offers, the only ones `POST /api/msfs/convert` passes on.
const TEXTURE_SCALES: [&str; 4] = ["full", "2k", "1k", "512"];

/// Refuses a texture scale the converter does not offer before it reaches the converter's arguments.
fn check_texture_scale(scale: &str) -> Result<(), (StatusCode, String)> {
    if TEXTURE_SCALES.contains(&scale) {
        Ok(())
    } else {
        Err((
            StatusCode::BAD_REQUEST,
            "Unknown texture scale: expected full, 2k, 1k or 512".to_string(),
        ))
    }
}

/// Conversion response
#[derive(Debug, serde::Serialize)]
struct ConversionResponse {
    success: bool,
    /// Path to the converted GLB file (relative to cache directory)
    output_path: Option<String>,
    error: Option<String>,
}

/// How long a refused remote conversion asks the browser to wait before it asks again, in seconds.
const CONVERSION_RETRY_AFTER_SECS: &str = "30";

/// POST /api/msfs/convert - Request conversion of an MSFS model. The model is looked up in the
/// host's index before anything waits, and converted at the host's texture scale.
pub(super) async fn request_msfs_conversion(
    State(state): State<Arc<ServerState>>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    Json(request): Json<ConversionRequest>,
) -> Result<Response<Body>, (StatusCode, String)> {
    check_texture_scale(&request.texture_scale)?;
    let model_name = request.model_name.as_str();

    let wanted = request.model_name.clone();
    let look = move |store: &ModelIndexStore, settings: &MsfsModelSettings| {
        find_index_entry(store, settings, &wanted)
    };
    let (settings, lookup) = match with_model_index(state.app_handle.clone(), look).await {
        Ok(found) => found,
        Err(e) => return Ok(conversion_failed(model_name, &e)),
    };
    let entry = match entry_or_reply(model_name, lookup) {
        Ok(entry) => entry,
        Err(reply) => return Ok(*reply),
    };
    let Some(cache_dir) = settings.cache_directory.clone() else {
        return Ok(conversion_failed(
            model_name,
            "MSFS model cache directory not configured",
        ));
    };

    let owner = state.app_handle.state::<ConversionOwner>();
    let result = convert_for_remote(
        &owner,
        &entry,
        PathBuf::from(cache_dir),
        &settings.texture_scale,
        addr.ip(),
    )
    .await;
    Ok(conversion_response(model_name, result))
}

/// The index entry to convert, or the reply when there is none: a 503 asking the client to come back
/// while a source that may have the model is not listed yet, else a fixed failure.
fn entry_or_reply(
    model_name: &str,
    lookup: IndexLookup,
) -> Result<Box<SourceModelInfo>, Box<Response<Body>>> {
    match lookup {
        IndexLookup::Found(entry) => Ok(entry),
        IndexLookup::NotListed => {
            tracing::info!(
                "[Server] MSFS model {:?} asked for before its source is listed; client asks again",
                model_name
            );
            Err(Box::new(come_back_later()))
        }
        IndexLookup::Unknown => Err(Box::new(conversion_failed(
            model_name,
            &format!("Model not found: {}", model_name),
        ))),
    }
}

/// Converts `entry` into `cache_dir` for the remote client at `ip`, answering at once with the
/// GLB already there when it passes the cache scan's check and is of the current converter version;
/// any other file is converted again. Returns the GLB's file name.
async fn convert_for_remote(
    owner: &ConversionOwner,
    entry: &SourceModelInfo,
    cache_dir: PathBuf,
    texture_scale: &str,
    ip: IpAddr,
) -> Result<String, ConversionError> {
    let request =
        crate::conversion::ConversionRequest::from_index_entry(entry, cache_dir, texture_scale);
    let file_name = request.output_file_name();
    if is_current_glb(&request.output_dir.join(&file_name)) {
        return Ok(file_name);
    }
    owner
        .convert(request, Caller::Remote(ip))
        .await
        .map(|converted| converted.file_name)
}

/// Whether `glb_path` passes the cache scan's check and was written by the current converter version.
fn is_current_glb(glb_path: &std::path::Path) -> bool {
    crate::msfs::is_accepted_glb(glb_path)
        && crate::msfs::read_glb_extras(glb_path).is_some_and(|extras| {
            extras.converter_version == Some(crate::conversion::CONVERTER_VERSION)
        })
}

/// The reply to a remote conversion: the GLB's name, a 503 asking the client to come back after
/// `Retry-After` when the host refused for load, or a fixed failure.
fn conversion_response(
    model_name: &str,
    result: Result<String, ConversionError>,
) -> Response<Body> {
    match result {
        Ok(file_name) => Json(ConversionResponse {
            success: true,
            output_path: Some(file_name),
            error: None,
        })
        .into_response(),
        Err(ConversionError::Refused(refusal)) => {
            tracing::info!(
                "[Server] Refused converting MSFS model {:?}: {:?}",
                model_name,
                refusal
            );
            come_back_later()
        }
        Err(e) => conversion_failed(model_name, &e.to_string()),
    }
}

/// The 503 a browser answers by asking again after `Retry-After`, without marking the model failed.
fn come_back_later() -> Response<Body> {
    (
        StatusCode::SERVICE_UNAVAILABLE,
        [(header::RETRY_AFTER, CONVERSION_RETRY_AFTER_SECS)],
        Json(serde_json::json!({ "success": false, "error": "busy" })),
    )
        .into_response()
}

/// A failed remote conversion's fixed reply; the detail (the converter's stderr included) names
/// host paths, so it stays in the host log.
fn conversion_failed(model_name: &str, detail: &str) -> Response<Body> {
    tracing::error!(
        "[Server] Converting MSFS model {:?} failed: {}",
        model_name,
        detail
    );
    Json(ConversionResponse {
        success: false,
        output_path: None,
        error: Some("Model conversion failed".to_string()),
    })
    .into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The index entry of livery `title` of the FSLTL Boeing 737 `conversion::test_support` uses.
    fn index_entry(title: &str) -> SourceModelInfo {
        let folder = "C:/Community/fsltl-traffic-base/SimObjects/Airplanes/FSLTL_B738_ZZZZ";
        SourceModelInfo {
            source: "fsltl".to_string(),
            model_name: title.to_string(),
            folder_name: "FSLTL_B738_ZZZZ".to_string(),
            aircraft_folder_path: folder.to_string(),
            gltf_path: format!("{folder}/model/B738.gltf"),
            texture_dirs: vec![format!("{folder}/texture.AAL")],
            aircraft_type: "B738".to_string(),
            airline_code: Some("AAL".to_string()),
            atc_id: None,
        }
    }

    #[tokio::test(start_paused = true)]
    async fn a_refused_remote_conversion_answers_503_with_retry_after() {
        use crate::conversion::test_support::{remote, request, start, FakeRunner, TempDir};

        let dir = TempDir::new("server-refused");
        let (runner, mut control) = FakeRunner::new();
        let owner = ConversionOwner::new(runner);
        let _running = start(&owner, request(&dir.0, "Running"), remote(7));
        control.next_spawn().await;

        let ip = IpAddr::from([192, 168, 1, 7]);
        let refused =
            convert_for_remote(&owner, &index_entry("Second"), dir.0.clone(), "1k", ip).await;
        let response = conversion_response("Second", refused);

        assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(response.headers()[header::RETRY_AFTER], "30");
        let body = axum::body::to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("read body");
        let body: serde_json::Value = serde_json::from_slice(&body).expect("JSON body");
        assert_eq!(
            body,
            serde_json::json!({ "success": false, "error": "busy" })
        );
    }

    /// The JSON body of a reply.
    async fn json_body(response: Response<Body>) -> serde_json::Value {
        let body = axum::body::to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("read body");
        serde_json::from_slice(&body).expect("JSON body")
    }

    #[tokio::test]
    async fn a_model_of_a_source_not_listed_yet_answers_503_with_retry_after() {
        let reply = entry_or_reply("Early", IndexLookup::NotListed).expect_err("no entry");

        assert_eq!(reply.status(), StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(reply.headers()[header::RETRY_AFTER], "30");
        assert_eq!(
            json_body(*reply).await,
            serde_json::json!({ "success": false, "error": "busy" })
        );
    }

    /// Collects the log lines written while it is the thread's subscriber.
    #[derive(Clone, Default)]
    struct CapturedLogs(Arc<std::sync::Mutex<Vec<u8>>>);

    impl std::io::Write for CapturedLogs {
        fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
            self.0.lock().expect("lock logs").extend_from_slice(buf);
            Ok(buf.len())
        }

        fn flush(&mut self) -> std::io::Result<()> {
            Ok(())
        }
    }

    #[tokio::test]
    async fn an_unknown_model_answers_a_failure_logged_as_model_not_found() {
        let logs = CapturedLogs::default();
        let writer = logs.clone();
        let subscriber = tracing_subscriber::fmt()
            .with_writer(move || writer.clone())
            .with_ansi(false)
            .finish();

        let reply = tracing::subscriber::with_default(subscriber, || {
            entry_or_reply("Nowhere", IndexLookup::Unknown).expect_err("no entry")
        });

        assert_eq!(reply.status(), StatusCode::OK);
        assert!(!reply.headers().contains_key(header::RETRY_AFTER));
        let body = json_body(*reply).await;
        assert_eq!(body["success"], false);
        assert_eq!(body["error"], "Model conversion failed");
        let logged = logs.0.lock().expect("lock logs").clone();
        let logged = String::from_utf8(logged).expect("UTF-8 log");
        assert!(
            logged.contains("Model not found: Nowhere"),
            "logged: {logged}"
        );
    }

    #[tokio::test(start_paused = true)]
    async fn an_accepted_glb_already_cached_is_answered_without_converting() {
        use crate::conversion::test_support::{write_livery_glb, FakeRunner, TempDir};

        let dir = TempDir::new("server-cached");
        let cached = crate::conversion::ConversionRequest::from_index_entry(
            &index_entry("Cached"),
            dir.0.clone(),
            "1k",
        )
        .output_file_name();
        write_livery_glb(&dir.0.join(&cached), "Cached");
        let (runner, control) = FakeRunner::new();
        let owner = ConversionOwner::new(runner);

        let ip = IpAddr::from([192, 168, 1, 8]);
        let answer =
            convert_for_remote(&owner, &index_entry("Cached"), dir.0.clone(), "1k", ip).await;

        assert_eq!(answer, Ok(cached));
        assert_eq!(control.spawn_count(), 0, "the converter was started");
    }

    /// Asks for a livery whose cached GLB is of converter version `version`, and expects it to be
    /// converted again into a GLB of the current version.
    async fn assert_converted_again(version: Option<u32>) {
        use crate::conversion::test_support::{write_versioned_glb, FakeExit, FakeRunner, TempDir};

        let dir = TempDir::new("server-outdated");
        let entry = index_entry("Cached");
        let name =
            crate::conversion::ConversionRequest::from_index_entry(&entry, dir.0.clone(), "1k")
                .output_file_name();
        write_versioned_glb(&dir.0.join(&name), "Cached", version);
        let (runner, mut control) = FakeRunner::new();
        let owner = ConversionOwner::new(runner);

        let ip = IpAddr::from([192, 168, 1, 8]);
        let convert = async {
            let exit = FakeExit {
                success: true,
                write_glb: true,
            };
            control
                .next_spawn()
                .await
                .finish
                .send(exit)
                .expect("waiting");
        };
        let (answer, ()) = tokio::join!(
            convert_for_remote(&owner, &entry, dir.0.clone(), "1k", ip),
            convert
        );

        assert_eq!(answer, Ok(name.clone()));
        let extras = crate::msfs::read_glb_extras(&dir.0.join(&name)).expect("GLB extras");
        assert_eq!(
            extras.converter_version,
            Some(crate::conversion::CONVERTER_VERSION)
        );
    }

    #[tokio::test(start_paused = true)]
    async fn a_cached_glb_of_an_older_converter_is_converted_again() {
        assert_converted_again(Some(crate::conversion::CONVERTER_VERSION - 1)).await;
    }

    #[tokio::test(start_paused = true)]
    async fn a_cached_glb_without_a_converter_version_is_converted_again() {
        assert_converted_again(None).await;
    }

    #[test]
    fn only_top_level_glb_files_are_served_from_the_model_cache() {
        for served in ["fsltl_A.glb", "/fsltl_A.glb", "aig_B C.GLB"] {
            assert!(is_servable_model_name(served), "{served:?} refused");
        }
        for refused in [
            ".x.123.tmp",
            ".fsltl_A.glb.123.tmp",
            ".hidden.glb",
            "sub/fsltl_A.glb",
            "sub\\fsltl_A.glb",
            "fsltl_A.gltf",
            ".glb",
            "",
        ] {
            assert!(!is_servable_model_name(refused), "{refused:?} served");
        }
    }

    #[test]
    fn a_listed_converted_model_is_served_by_its_file_name() {
        use crate::conversion::test_support::{write_livery_glb, TempDir};

        let dir = TempDir::new("server-listed");
        let title = "Listed: A320 (D-AINA)";
        let name = crate::conversion::ConversionRequest::from_index_entry(
            &index_entry(title),
            dir.0.clone(),
            "1k",
        )
        .output_file_name();
        write_livery_glb(&dir.0.join(&name), title);

        let scanned = crate::msfs::scan_cache_dir_sync(&dir.0).expect("scan the cache");
        let listed = serde_json::to_value(crate::msfs::remote_cached_models(scanned))
            .expect("serialise models");

        assert_eq!(listed[0]["file_name"], name.as_str());
        assert_eq!(listed[0]["model_key"], "fsltl_Listed: A320 (D-AINA)");
        assert!(is_servable_model_name(&name), "{name:?} refused");
        let served = resolve_within(&dir.0, &name).expect("resolve the listed name");
        assert!(
            served.is_file(),
            "{} is not the cached GLB",
            served.display()
        );
    }

    #[test]
    fn texture_scale_outside_the_allowed_values_is_refused() {
        for allowed in ["full", "2k", "1k", "512"] {
            assert!(
                check_texture_scale(allowed).is_ok(),
                "{allowed:?} should be accepted"
            );
        }
        for refused in [
            "",
            "4k",
            "FULL",
            "1K",
            " 1k",
            "1k ",
            "--output",
            "1k,--source",
            "512\0",
        ] {
            let (status, body) =
                check_texture_scale(refused).expect_err("an unknown texture scale is refused");
            assert_eq!(status, StatusCode::BAD_REQUEST, "{refused:?}");
            assert_eq!(body, "Unknown texture scale: expected full, 2k, 1k or 512");
        }
    }
}
