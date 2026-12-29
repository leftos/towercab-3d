//! Serves the bundled airport surfaces and aerodromes data.

use std::fs;
use std::io::Read;
use std::path::{Path as FsPath, PathBuf};
use std::sync::Arc;

use axum::{
    body::Body,
    extract::State,
    http::{header, HeaderValue, Response, StatusCode},
};
use flate2::read::GzDecoder;
use tauri::Manager;

use super::{remote_error, ServerState, AERODROMES_ERROR, AIRPORT_SURFACES_ERROR};

/// GET /api/airport-surfaces - Return airport pavement data (decompressed JSON)
///
/// This endpoint reads the compressed airport-surfaces.json.gz file from
/// bundled resources and serves the decompressed JSON. The data contains
/// taxiway and apron polygons from X-Plane apt.dat for terrain flattening.
pub(super) async fn get_airport_surfaces(
    State(state): State<Arc<ServerState>>,
) -> Result<Response<Body>, (StatusCode, String)> {
    let decompressed = read_bundled_gzip(
        &state,
        "airport-surfaces.json.gz",
        "airport surfaces",
        AIRPORT_SURFACES_MISSING,
        AIRPORT_SURFACES_ERROR,
    )?;
    Ok(cached_json_response(decompressed))
}

/// GET /api/aerodromes - Return the aerodrome boundary polygons (decompressed JSON)
///
/// This endpoint reads the compressed aerodromes.json.gz file from bundled
/// resources and serves the decompressed JSON: the OSM `aeroway=aerodrome`
/// polygons of the towered airports.
pub(super) async fn get_aerodromes(
    State(state): State<Arc<ServerState>>,
) -> Result<Response<Body>, (StatusCode, String)> {
    let decompressed = read_bundled_gzip(
        &state,
        "aerodromes.json.gz",
        "aerodromes",
        AERODROMES_MISSING,
        AERODROMES_ERROR,
    )?;
    Ok(cached_json_response(decompressed))
}

/// Where the installed app keeps the bundled resource `file_name`, under its resource directory.
fn bundled_resource_path(resource_dir: &FsPath, file_name: &str) -> PathBuf {
    resource_dir.join("resources").join(file_name)
}

/// The decompressed text of a bundled gzip resource: the dev path
/// (`CARGO_MANIFEST_DIR/resources/`) when it exists, else the production resource
/// directory.
///
/// `what` names the data in the host log, `missing` is the 404 body, and `error` is the
/// fixed 500 text a remote client gets, its detail kept in the host log.
fn read_bundled_gzip(
    state: &Arc<ServerState>,
    file_name: &str,
    what: &str,
    missing: &'static str,
    error: &'static str,
) -> Result<String, (StatusCode, String)> {
    let dev_path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("resources")
        .join(file_name);

    let resource_path = if dev_path.exists() {
        dev_path
    } else {
        let resource_dir = state
            .app_handle
            .path()
            .resource_dir()
            .map_err(|e| remote_error(error, format!("Failed to get resource dir: {}", e)))?;
        let prod_path = bundled_resource_path(&resource_dir, file_name);

        if !prod_path.exists() {
            return Err((StatusCode::NOT_FOUND, missing.to_string()));
        }
        prod_path
    };

    let compressed_data = fs::read(&resource_path)
        .map_err(|e| remote_error(error, format!("Failed to read {} file: {}", what, e)))?;

    let mut decoder = GzDecoder::new(&compressed_data[..]);
    let mut decompressed = String::new();
    decoder
        .read_to_string(&mut decompressed)
        .map_err(|e| remote_error(error, format!("Failed to decompress {}: {}", what, e)))?;

    Ok(decompressed)
}

/// A JSON reply cached for a day, since bundled data rarely changes.
fn cached_json_response(decompressed: String) -> Response<Body> {
    let mut resp = Response::builder()
        .status(StatusCode::OK)
        .body(Body::from(decompressed))
        .unwrap();

    resp.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/json"),
    );

    resp.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=86400"),
    );

    resp
}

/// The 404 a remote client gets when `/api/airport-surfaces` finds no bundled file.
const AIRPORT_SURFACES_MISSING: &str =
    "Airport surfaces data not found. The airport-surfaces.json.gz file is missing from resources.";

/// The 404 a remote client gets when `/api/aerodromes` finds no bundled file.
const AERODROMES_MISSING: &str =
    "Aerodromes data not found. The aerodromes.json.gz file is missing from resources.";

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundled_gzips_are_read_from_where_the_installer_puts_them() {
        for config in [
            include_str!("../../tauri.conf.json"),
            include_str!("../../tauri.macos.conf.json"),
        ] {
            let config: serde_json::Value = serde_json::from_str(config).expect("config is JSON");
            let bundled = config["bundle"]["resources"]
                .as_array()
                .expect("bundle.resources is an array");
            for file_name in ["airport-surfaces.json.gz", "aerodromes.json.gz"] {
                let path = bundled_resource_path(FsPath::new("root"), file_name);
                assert!(
                    bundled
                        .iter()
                        .any(|entry| FsPath::new("root").join(entry.as_str().unwrap()) == path),
                    "{path:?} is not a bundled resource"
                );
            }
        }
    }
}
