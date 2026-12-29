//! Reads and saves tower positions.

use std::fs;
use std::path::PathBuf;
use std::sync::Arc;

use axum::{extract::{Path, State}, http::StatusCode, Json};

use crate::mods::{
    find_mods_root,
    get_custom_tower_position_icaos,
    read_tower_positions,
    TowerPositionEntry,
};

use super::{
    ServerState,
    remote_error,
    READ_TOWER_POSITIONS_ERROR,
    LIST_TOWER_POSITION_OVERRIDES_ERROR,
    SAVE_TOWER_POSITION_ERROR,
};
use super::paths::{ResolveError, resolve_within};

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

/// PUT /api/tower-positions/{icao} - Update a single tower position
pub(super) async fn update_tower_position(
    State(state): State<Arc<ServerState>>,
    Path(icao): Path<String>,
    Json(position): Json<TowerPositionEntry>,
) -> Result<Json<TowerPositionEntry>, (StatusCode, String)> {
    let mods_root = find_mods_root(&state.app_handle);
    let tower_positions_dir = mods_root.join("tower-positions");

    // Write to individual file named {ICAO}.json
    let file_path = tower_position_file_path(&tower_positions_dir, &icao).map_err(|e| {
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

    // Create tower-positions directory if it doesn't exist
    fs::create_dir_all(&tower_positions_dir).map_err(|e| {
        remote_error(
            SAVE_TOWER_POSITION_ERROR,
            format!("Failed to create tower-positions directory: {}", e),
        )
    })?;

    // If file exists, merge with existing data (preserve other view if only updating one)
    let mut entry = if file_path.exists() {
        let content = fs::read_to_string(&file_path).map_err(|e| {
            remote_error(
                SAVE_TOWER_POSITION_ERROR,
                format!("Failed to read existing position file: {}", e),
            )
        })?;
        serde_json::from_str::<TowerPositionEntry>(&content).unwrap_or(TowerPositionEntry {
            view_3d: None,
            view_2d: None,
        })
    } else {
        TowerPositionEntry {
            view_3d: None,
            view_2d: None,
        }
    };

    // Update only the views that are provided
    if position.view_3d.is_some() {
        entry.view_3d = position.view_3d.clone();
    }
    if position.view_2d.is_some() {
        entry.view_2d = position.view_2d.clone();
    }

    // Serialize and write
    let content = serde_json::to_string_pretty(&entry).map_err(|e| {
        remote_error(
            SAVE_TOWER_POSITION_ERROR,
            format!("Failed to serialize position: {}", e),
        )
    })?;

    fs::write(&file_path, content).map_err(|e| {
        remote_error(
            SAVE_TOWER_POSITION_ERROR,
            format!("Failed to write position file: {}", e),
        )
    })?;

    tracing::info!(
        "[Server] Updated tower position for {} via API",
        icao.to_uppercase()
    );
    Ok(Json(entry))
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
    use crate::server::test_support::{TempDir, assert_refused};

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
