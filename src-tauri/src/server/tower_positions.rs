//! Reads and saves tower positions.

use std::path::PathBuf;
use std::sync::Arc;

use axum::{
    extract::{Path, State},
    handler::Handler,
    http::StatusCode,
    routing::put,
    Json, Router,
};
use serde_json::{Map, Value};

use crate::mods::find_mods_root;
use crate::mods::tower_positions::{
    get_custom_tower_position_icaos, read_tower_positions, save_position, SaveError,
    TowerPositionEntry,
};

use super::paths::{resolve_within, ResolveError};
use super::{
    remote_error, ServerState, LIST_TOWER_POSITION_OVERRIDES_ERROR, READ_TOWER_POSITIONS_ERROR,
    SAVE_TOWER_POSITION_ERROR,
};

/// GET /api/tower-positions - Custom tower positions JSON
pub(super) async fn get_tower_positions(
    State(state): State<Arc<ServerState>>,
) -> Result<Json<serde_json::Value>, (StatusCode, String)> {
    let positions = read_tower_positions(state.app_handle.clone())
        .map_err(|e| remote_error(READ_TOWER_POSITIONS_ERROR, e))?;

    Ok(Json(positions))
}

/// GET /api/tower-position-overrides - ICAO codes of the airports with a user tower position
pub(super) async fn get_tower_position_overrides(
    State(state): State<Arc<ServerState>>,
) -> Result<Json<Vec<String>>, (StatusCode, String)> {
    let icaos = get_custom_tower_position_icaos(state.app_handle.clone())
        .map_err(|e| remote_error(LIST_TOWER_POSITION_OVERRIDES_ERROR, e))?;

    Ok(Json(icaos))
}

/// The route of `/api/tower-positions/:icao`: `PUT` runs `write`, and any other method gets a 405.
pub(super) fn tower_position_route<S, Write, WriteArgs>(write: Write) -> Router<S>
where
    S: Clone + Send + Sync + 'static,
    Write: Handler<WriteArgs, S>,
    WriteArgs: 'static,
{
    Router::new().route("/api/tower-positions/:icao", put(write))
}

/// PUT /api/tower-positions/:icao - Update a single tower position
pub(super) async fn update_tower_position(
    State(state): State<Arc<ServerState>>,
    Path(icao): Path<String>,
    Json(position): Json<TowerPositionEntry>,
) -> Result<Json<Map<String, Value>>, (StatusCode, String)> {
    let dir = find_mods_root(&state.app_handle).join("tower-positions");
    save_into(&dir, &icao, &position)
}

/// Saves `position` into the `{ICAO}.json` of `dir` and answers with what the file then holds.
fn save_into(
    dir: &std::path::Path,
    icao: &str,
    position: &TowerPositionEntry,
) -> Result<Json<Map<String, Value>>, (StatusCode, String)> {
    let file_path = tower_position_file_path(dir, icao).map_err(|e| {
        e.into_response(
            (
                StatusCode::BAD_REQUEST,
                format!(
                    "Invalid ICAO code {:?}: expected 3-4 letters or digits",
                    icao
                ),
            ),
            "Checking the tower position path",
        )
    })?;

    let saved = save_position(&file_path, position).map_err(|e| match e {
        SaveError::Unreadable(text) => (StatusCode::CONFLICT, text),
        SaveError::Io(detail) => remote_error(SAVE_TOWER_POSITION_ERROR, detail),
    })?;

    tracing::info!(
        "[Server] Updated tower position for {} via API",
        icao.to_uppercase()
    );
    Ok(Json(saved))
}

/// Resolves the `{ICAO}.json` file a tower position update writes.
///
/// The code must be 3-4 ASCII letters, digits or `_` (the bundled airport list has `EK_2` and
/// `EK_4`); it is upper-cased for the file name.
fn tower_position_file_path(dir: &std::path::Path, icao: &str) -> Result<PathBuf, ResolveError> {
    let is_code_char = |c: char| c.is_ascii_alphanumeric() || c == '_';
    let is_icao = (3..=4).contains(&icao.len()) && icao.chars().all(is_code_char);
    if !is_icao {
        return Err(ResolveError::Outside);
    }
    resolve_within(dir, &format!("{}.json", icao.to_uppercase()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::server::test_support::{assert_refused, serve_on_loopback, TempDir};

    #[tokio::test]
    async fn a_put_saves_the_tower_position() {
        let dir = TempDir::new("tower-put");
        let folder = dir.0.clone();
        let save = move |Path(icao): Path<String>, Json(position): Json<TowerPositionEntry>| async move {
            save_into(&folder, &icao, &position)
        };
        let app = tower_position_route(save).fallback(|| async { "page" });
        let (addr, server) = serve_on_loopback(app).await;
        let client = reqwest::Client::builder()
            .no_proxy()
            .build()
            .expect("build a client");
        let url = format!("http://{addr}/api/tower-positions/KOAK");
        let body = r#"{"view3d":{"lat":37.5,"lon":-122.25,"aglHeight":68.5}}"#;
        let put = || {
            let request = client.put(&url).header("content-type", "application/json");
            request.body(body).send()
        };

        let saved = put().await.expect("an answer").status().as_u16();
        let file = dir.0.join("KOAK.json");
        let content = std::fs::read(&file).expect("read the saved file");
        std::fs::write(&file, "{").expect("damage the file");
        let refused = put().await.expect("an answer");
        let status = refused.status().as_u16();
        let text = refused.text().await.expect("a body");
        server.abort();

        assert_eq!((saved, status), (200, 409));
        let content: Value = serde_json::from_slice(&content).expect("valid JSON");
        let sent: Value = serde_json::from_str(body).expect("valid JSON");
        assert_eq!(content, sent);
        assert!(text.contains("KOAK.json"), "{text}");
        assert!(!text.contains(&*dir.0.to_string_lossy()), "{text}");
    }

    #[test]
    fn tower_position_refuses_non_icao() {
        let dir = TempDir::new("tower-refuse");
        let refused = [
            "../KSFO",
            "..%2FKSFO",
            "KS/FO",
            "KSFOX",
            "KS",
            "",
            "..",
            "E/K",
            "_..",
            "E\\K",
            "EK.2",
        ];
        for bad in refused {
            assert_refused(tower_position_file_path(&dir.0, bad), bad);
        }
    }

    #[test]
    fn tower_position_accepts_icao() {
        let dir = TempDir::new("tower-accept");
        assert_eq!(
            tower_position_file_path(&dir.0, "ksfo").expect("ICAO accepted"),
            dir.0.join("KSFO.json")
        );
        assert_eq!(
            tower_position_file_path(&dir.0, "0S9").expect("ICAO accepted"),
            dir.0.join("0S9.json")
        );
        for underscored in ["EK_2", "EK_4"] {
            assert_eq!(
                tower_position_file_path(&dir.0, underscored).expect("code with '_' accepted"),
                dir.0.join(format!("{}.json", underscored))
            );
        }
    }
}
