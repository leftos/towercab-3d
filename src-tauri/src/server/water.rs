//! Serves the lakes and rivers around an airport.

use std::sync::Arc;

use axum::{
    body::Body,
    extract::{Path, State},
    http::{header, Response, StatusCode},
    response::IntoResponse,
};
use tauri::Manager;

use crate::scenery::commands::SceneryHost;
use crate::scenery::SceneryError;

use super::{remote_error, ServerState, WATER_ERROR};

/// The 404 a remote client gets when `/api/water/:icao` has nothing for the airport.
const WATER_MISSING: &str = "No lakes and rivers for this airport";

/// GET /api/water/:icao - Return the lakes and rivers around an airport (decompressed JSON)
///
/// The same answer as the `scenery_water` command gives the desktop window, so the first ask for an
/// airport makes this host download its file.
pub(super) async fn get_water(
    State(state): State<Arc<ServerState>>,
    Path(icao): Path<String>,
) -> Result<Response<Body>, (StatusCode, String)> {
    let host = state.app_handle.state::<SceneryHost>();
    water_response(host.water(&icao).await)
}

/// A browser asks again each time, since a later list can name a newer file.
fn water_response(
    water: Result<Option<String>, SceneryError>,
) -> Result<Response<Body>, (StatusCode, String)> {
    let json = water
        .map_err(|e| remote_error(WATER_ERROR, e))?
        .ok_or_else(|| (StatusCode::NOT_FOUND, WATER_MISSING.to_string()))?;
    let headers = [
        (header::CONTENT_TYPE, "application/json"),
        (header::CACHE_CONTROL, "no-cache"),
    ];
    Ok((headers, json).into_response())
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::io::Write;

    use flate2::{write::GzEncoder, Compression};

    use super::super::test_support::TempDir;
    use super::*;
    use crate::settings::host_path_walk::assert_holds_no_host_path;

    /// The status and the text that the scenery of `host` gives for `code`.
    async fn answer(host: &SceneryHost, code: &str) -> (StatusCode, String) {
        match water_response(host.water(code).await) {
            Ok(response) => {
                assert_eq!(response.headers()[header::CONTENT_TYPE], "application/json");
                let status = response.status();
                let body = axum::body::to_bytes(response.into_body(), usize::MAX).await;
                let text = String::from_utf8(body.expect("body").to_vec()).expect("text");
                (status, text)
            }
            Err(refused) => refused,
        }
    }

    #[tokio::test]
    async fn water_is_sent_unpacked_and_an_airport_without_any_is_not_found() {
        let dir = TempDir::new("water-route");
        let folder = dir.0.join("water");
        fs::create_dir(&folder).unwrap();
        let mut gzip = GzEncoder::new(Vec::new(), Compression::default());
        gzip.write_all(br#"{"v":1,"icao":"KSFO"}"#).unwrap();
        fs::write(folder.join("KSFO.json.gz"), gzip.finish().unwrap()).unwrap();
        // Without a saved list nothing is fetched.
        let host = SceneryHost::new(Some(dir.0.clone()), None);
        assert_eq!(
            answer(&host, "KSFO").await,
            (StatusCode::OK, r#"{"v":1,"icao":"KSFO"}"#.to_string())
        );
        assert_eq!(
            answer(&host, "KOAK").await,
            (StatusCode::NOT_FOUND, WATER_MISSING.to_string())
        );
    }

    #[tokio::test]
    async fn a_water_error_is_a_fixed_text_without_a_host_path() {
        let dir = TempDir::new("water-route-errors");
        // A folder in the place of the saved list cannot be read as one.
        fs::create_dir(dir.0.join("list.txt")).unwrap();
        let unreadable = SceneryHost::new(Some(dir.0.clone()), None);
        let without_folder = SceneryHost::new(None, None);
        let asks = [
            (&unreadable, "KSFO"),
            (&unreadable, "../KSFO"),
            (&without_folder, "KSFO"),
        ];
        for (host, code) in asks {
            let (status, body) = answer(host, code).await;
            assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR, "{code}");
            assert_eq!(body, WATER_ERROR, "{code}");
            assert_holds_no_host_path(&serde_json::Value::String(body));
        }
    }
}
