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
use crate::model_cache::{self, index::ModelCacheIndex};
use crate::msfs::lights::{model_lights, ModelLights};
use crate::msfs::{
    find_index_entry, remote_index, IndexLookup, ModelIndexStore, RemoteCachedModel,
    RemoteModelIndex, SourceModelInfo,
};
use crate::settings::{get_global_settings_file, read_settings_file, MsfsModelSettings};

use super::static_files::serve_file;
use super::{remote_error, run_blocking, ServerState, MODEL_LIGHTS_ERROR};

/// The one 404 for every model without lights to send, whatever is missing.
const MODEL_LIGHTS_MISSING: &str = "No lights for this model";

/// GET /api/msfs/models - List converted MSFS models (FSLTL/AIG)
/// Returns flat list of cached GLB files with their model keys for remote browser clients
pub(super) async fn list_msfs_converted_models(
    State(state): State<Arc<ServerState>>,
) -> Result<Json<Vec<RemoteCachedModel>>, (StatusCode, String)> {
    let models = model_cache::with_index(&state.app_handle, ModelCacheIndex::list_current)
        .await
        .map_err(|e| {
            // The detail names host paths, so it stays in the host log.
            tracing::error!("[Server] Listing converted MSFS models failed: {}", e);
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                "Failed to list converted models".to_string(),
            )
        })?;
    Ok(Json(crate::msfs::remote_cached_models(models)))
}

/// GET /api/msfs/*path - Serve converted MSFS model file (FSLTL/AIG)
pub(super) async fn serve_msfs_model(
    State(state): State<Arc<ServerState>>,
    Path(name): Path<String>,
) -> Result<Response<Body>, (StatusCode, String)> {
    let found = model_cache::with_index(&state.app_handle, move |index, folder| {
        index.current_file(folder, &name)
    })
    .await
    .map_err(|e| {
        // The detail names host paths, so it stays in the host log.
        tracing::error!("[Server] Finding a converted MSFS model failed: {}", e);
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            "Failed to read the converted models".to_string(),
        )
    })?;
    serve_found(found).await
}

/// The model at `found`, or the one 404 for every name a browser may not fetch, so the answer never
/// tells whether the folder holds a file of that name.
async fn serve_found(found: Option<PathBuf>) -> Result<Response<Body>, (StatusCode, String)> {
    match found {
        Some(path) => serve_file(&path).await,
        None => Err((StatusCode::NOT_FOUND, "File not found".to_string())),
    }
}

/// GET /api/msfs/lights/:name - The light lines of a converted model's aircraft, as its package has them
pub(super) async fn get_msfs_model_lights(
    State(state): State<Arc<ServerState>>,
    Path(name): Path<String>,
) -> Result<Response<Body>, (StatusCode, String)> {
    lights_response(model_lights(&state.app_handle, name).await)
}

/// A browser asks again each time, since the package can be installed or updated meanwhile.
fn lights_response(
    lights: Result<Option<ModelLights>, String>,
) -> Result<Response<Body>, (StatusCode, String)> {
    let lights = lights
        .map_err(|e| remote_error(MODEL_LIGHTS_ERROR, e))?
        .ok_or_else(|| (StatusCode::NOT_FOUND, MODEL_LIGHTS_MISSING.to_string()))?;
    Ok(([(header::CACHE_CONTROL, "no-cache")], Json(lights)).into_response())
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
    let cache_dir = match model_cache::folder_for(&state.app_handle, &settings) {
        Ok(cache_dir) => cache_dir,
        Err(e) => return Ok(conversion_failed(model_name, &e)),
    };

    let owner = state.app_handle.state::<ConversionOwner>();
    let index = state.app_handle.state::<Arc<ModelCacheIndex>>();
    let request = crate::conversion::ConversionRequest::from_index_entry(
        &entry,
        cache_dir,
        &settings.texture_scale,
    );
    let result = convert_for_remote(&owner, &index, request, addr.ip()).await;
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

/// Converts `request` for the remote client at `ip`, answering at once with the converted model
/// already there when a browser may fetch it; any other file is converted again. Returns the GLB's
/// file name.
async fn convert_for_remote(
    owner: &ConversionOwner,
    index: &Arc<ModelCacheIndex>,
    request: crate::conversion::ConversionRequest,
    ip: IpAddr,
) -> Result<String, ConversionError> {
    let (index, wanted) = (Arc::clone(index), request.clone());
    let cached =
        run_blocking(move || index.find(&wanted.output_dir, &wanted.source, &wanted.livery_title))
            .await
            .map_err(ConversionError::Failed)?;
    if let Some(model) = cached.filter(model_cache::is_current) {
        return Ok(model.file_name);
    }
    owner
        .convert(request, Caller::Remote(ip))
        .await
        .map(|converted| converted.file_name)
}

/// The reply to a remote conversion: the GLB's name, a 503 asking the client to come back after
/// `Retry-After` when the host refused for load or the cache folder changed, or a fixed failure.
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
        Err(ConversionError::FolderChanged) => {
            tracing::info!(
                "[Server] The model cache folder changed while MSFS model {:?} was converted; client asks again",
                model_name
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
    use crate::server::test_logs::capture_logs;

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

    /// The request converting livery `title` into `folder`.
    fn wanted(title: &str, folder: &std::path::Path) -> crate::conversion::ConversionRequest {
        let folder = folder.to_path_buf();
        crate::conversion::ConversionRequest::from_index_entry(&index_entry(title), folder, "1k")
    }

    #[tokio::test(start_paused = true)]
    async fn a_refused_remote_conversion_answers_503_with_retry_after() {
        use crate::conversion::test_support::{remote, request, start, FakeRunner, TempDir};

        let dir = TempDir::new("server-refused");
        let (runner, mut control) = FakeRunner::new();
        let owner = ConversionOwner::new(
            runner,
            Arc::default(),
            crate::conversion::test_support::any_folder(),
        );
        let _running = start(&owner, request(&dir.0, "Running"), remote(7));
        control.next_spawn().await;

        let ip = IpAddr::from([192, 168, 1, 7]);
        let refused =
            convert_for_remote(&owner, &Arc::default(), wanted("Second", &dir.0), ip).await;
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

    #[tokio::test(start_paused = true)]
    async fn a_conversion_whose_folder_changed_answers_503_with_retry_after() {
        use crate::conversion::test_support::{owner_following, FakeExit, TempDir};

        let (old, new) = (TempDir::new("server-old"), TempDir::new("server-new"));
        let in_use = Arc::new(std::sync::Mutex::new(old.0.clone()));
        let (owner, mut control) = owner_following(&in_use);
        let change = async {
            let spawned = control.next_spawn().await;
            *in_use.lock().expect("the folder in use") = new.0.clone();
            let exit = FakeExit {
                success: true,
                write_glb: true,
            };
            spawned.finish.send(exit).expect("waiting");
        };
        let index = Arc::default();
        let ip = IpAddr::from([192, 168, 1, 7]);

        let (result, ()) = tokio::join!(
            convert_for_remote(&owner, &index, wanted("A", &old.0), ip),
            change
        );
        let response = conversion_response("A", result);

        assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
        assert_eq!(response.headers()[header::RETRY_AFTER], "30");
        assert_eq!(
            json_body(response).await,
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

    #[tokio::test]
    async fn an_unknown_model_answers_a_failure_logged_as_model_not_found() {
        let (reply, logged) =
            capture_logs(|| entry_or_reply("Nowhere", IndexLookup::Unknown).expect_err("no entry"));

        assert_eq!(reply.status(), StatusCode::OK);
        assert!(!reply.headers().contains_key(header::RETRY_AFTER));
        let body = json_body(*reply).await;
        assert_eq!(body["success"], false);
        assert_eq!(body["error"], "Model conversion failed");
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
        let owner = ConversionOwner::new(
            runner,
            Arc::default(),
            crate::conversion::test_support::any_folder(),
        );

        let ip = IpAddr::from([192, 168, 1, 8]);
        let answer =
            convert_for_remote(&owner, &Arc::default(), wanted("Cached", &dir.0), ip).await;

        assert_eq!(answer, Ok(cached));
        assert_eq!(control.spawn_count(), 0, "the converter was started");
    }

    /// Asks for a livery whose cached GLB is of converter version `version`, and expects it to be
    /// converted again into a GLB of the current version.
    async fn assert_converted_again(version: Option<u32>) {
        use crate::conversion::test_support::{write_versioned_glb, FakeExit, FakeRunner, TempDir};

        let dir = TempDir::new("server-outdated");
        let name = wanted("Cached", &dir.0).output_file_name();
        write_versioned_glb(&dir.0.join(&name), "Cached", version);
        let (runner, mut control) = FakeRunner::new();
        let owner = ConversionOwner::new(
            runner,
            Arc::default(),
            crate::conversion::test_support::any_folder(),
        );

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
        let index = Arc::default();
        let (answer, ()) = tokio::join!(
            convert_for_remote(&owner, &index, wanted("Cached", &dir.0), ip),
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

    /// The status, headers and body a browser gets for `name` from the cache folder `folder`.
    async fn fetch(
        folder: &std::path::Path,
        name: &str,
    ) -> (StatusCode, header::HeaderMap, axum::body::Bytes) {
        let found = ModelCacheIndex::default().current_file(folder, name);
        let response = serve_found(found.expect("the folder can be read"))
            .await
            .into_response();
        let (parts, body) = response.into_parts();
        let body = axum::body::to_bytes(body, usize::MAX)
            .await
            .expect("read body");
        (parts.status, parts.headers, body)
    }

    #[tokio::test]
    async fn every_name_a_browser_may_not_fetch_gets_the_same_404() {
        use crate::conversion::test_support::{write_livery_glb, write_versioned_glb, TempDir};
        use crate::conversion::{output_file_name, CONVERTER_VERSION};

        let dir = TempDir::new("server-hidden");
        let outdated = output_file_name("fsltl", "Outdated");
        write_versioned_glb(
            &dir.0.join(&outdated),
            "Outdated",
            Some(CONVERTER_VERSION - 1),
        );
        write_livery_glb(&dir.0.join("renamed.glb"), "Renamed");
        std::fs::write(dir.0.join("notes.glb"), b"shopping list").expect("write the foreign file");
        let current = output_file_name("fsltl", "Current");
        std::fs::create_dir(dir.0.join("sub")).expect("create the subfolder");
        write_livery_glb(&dir.0.join("sub").join(&current), "Current");

        let missing = fetch(&dir.0, "missing.glb").await;
        assert_eq!(missing.0, StatusCode::NOT_FOUND);
        assert_eq!(missing.2, "File not found");
        let in_subfolder = format!("sub/{current}");
        for name in [
            outdated.as_str(),
            "renamed.glb",
            "notes.glb",
            in_subfolder.as_str(),
            "sub",
            "../x.glb",
            "fsltl_A.gltf",
            ".fsltl_A.glb.123.tmp",
            "",
        ] {
            assert_eq!(fetch(&dir.0, name).await, missing, "{name:?}");
        }
    }

    #[cfg(windows)]
    #[tokio::test]
    async fn a_link_in_the_cache_folder_gets_the_404_of_a_missing_name() {
        use crate::conversion::test_support::{write_livery_glb, TempDir};

        let dir = TempDir::new("server-link");
        let elsewhere = TempDir::new("server-link-target");
        let name = crate::conversion::output_file_name("fsltl", "Linked");
        write_livery_glb(&elsewhere.0.join(&name), "Linked");
        if let Err(e) =
            std::os::windows::fs::symlink_file(elsewhere.0.join(&name), dir.0.join(&name))
        {
            eprintln!("skipped: this PC does not let the test make a link ({e})");
            return;
        }
        assert_eq!(
            fetch(&dir.0, &name).await,
            fetch(&dir.0, "missing.glb").await
        );
    }

    #[tokio::test]
    async fn a_listed_converted_model_is_served_by_its_file_name() {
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

        let shown = ModelCacheIndex::default()
            .list_current(&dir.0)
            .expect("list the cache");
        let listed = serde_json::to_value(crate::msfs::remote_cached_models(shown))
            .expect("serialise models");

        assert_eq!(listed[0]["file_name"], name.as_str());
        assert_eq!(listed[0]["model_key"], "fsltl_Listed: A320 (D-AINA)");
        let (status, _, body) = fetch(&dir.0, &name).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(
            body,
            std::fs::read(dir.0.join(&name)).expect("read the GLB")
        );
    }

    #[tokio::test]
    async fn lights_are_sent_to_be_asked_for_anew() {
        let lights = ModelLights {
            lights: vec!["Type:1".to_string()],
            datum: None,
        };
        let response = lights_response(Ok(Some(lights))).expect("an answer");

        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.headers()[header::CACHE_CONTROL], "no-cache");
        assert_eq!(
            json_body(response).await,
            serde_json::json!({ "lights": ["Type:1"], "datum": null })
        );
    }

    #[test]
    fn missing_lights_are_a_404_and_failed_ones_a_500_without_a_host_path() {
        use crate::settings::host_path_walk::{assert_holds_no_host_path, HOST_PATHS};

        let missing = lights_response(Ok(None)).expect_err("no lights");
        assert_eq!(
            missing,
            (StatusCode::NOT_FOUND, MODEL_LIGHTS_MISSING.to_string())
        );
        for path in HOST_PATHS {
            let (status, body) = lights_response(Err(path.to_string())).expect_err("a failure");
            assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
            assert_eq!(body, MODEL_LIGHTS_ERROR);
            assert_holds_no_host_path(&serde_json::Value::String(body));
        }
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
