//! Saves a diagnostic export that a remote browser sends.

use std::fs;
use std::path::PathBuf;
use std::sync::Arc;

use axum::{extract::State, http::StatusCode, Json};
use serde::{Deserialize, Serialize};
use tauri::Manager;

use crate::normalize_path_string;

use super::paths::{resolve_within, ResolveError};
use super::{remote_error, ServerState, DIAGNOSTIC_ERROR};

#[derive(Deserialize)]
pub(super) struct DiagnosticSaveRequest {
    filename: String,
    content: String,
}

/// The `/api/diagnostic` reply: the saved file's name, never its host path.
#[derive(Serialize)]
pub(super) struct DiagnosticSaveResponse {
    filename: String,
}

/// The reply for a diagnostic saved at `file_path`.
fn diagnostic_response(file_path: &std::path::Path) -> DiagnosticSaveResponse {
    let filename = file_path
        .file_name()
        .map(|name| name.to_string_lossy().into_owned())
        .unwrap_or_default();
    DiagnosticSaveResponse { filename }
}

/// POST /api/diagnostic - Save diagnostic package to host filesystem
pub(super) async fn save_diagnostic_handler(
    State(state): State<Arc<ServerState>>,
    Json(req): Json<DiagnosticSaveRequest>,
) -> Result<Json<DiagnosticSaveResponse>, (StatusCode, String)> {
    let diag_dir = state
        .app_handle
        .path()
        .app_data_dir()
        .map_err(|e| {
            remote_error(
                DIAGNOSTIC_ERROR,
                format!("Failed to get app data directory: {}", e),
            )
        })?
        .join("diagnostics");

    fs::create_dir_all(&diag_dir).map_err(|e| {
        remote_error(
            DIAGNOSTIC_ERROR,
            format!("Failed to create diagnostics directory: {}", e),
        )
    })?;

    let file_path = diagnostic_file_path(&diag_dir, &req.filename).map_err(|e| {
        e.into_response(
            (
                StatusCode::BAD_REQUEST,
                format!(
                    "Invalid diagnostic filename {:?}: expected tc3d-diag-<name>.tc3d-diag.json, the name made of letters, digits, '-', '_' or '.'",
                    req.filename
                ),
            ),
            "Checking the diagnostic file path",
        )
    })?;
    fs::write(&file_path, &req.content).map_err(|e| {
        remote_error(
            DIAGNOSTIC_ERROR,
            format!("Failed to write diagnostic file: {}", e),
        )
    })?;

    tracing::info!(
        "[Diagnostic] Saved to {}",
        normalize_path_string(&file_path)
    );

    Ok(Json(diagnostic_response(&file_path)))
}

/// The start of every diagnostic file name the client builds (`DiagnosticService.buildFilename`).
const DIAGNOSTIC_FILE_PREFIX: &str = "tc3d-diag-";
/// The end of every diagnostic file name the client builds.
const DIAGNOSTIC_FILE_SUFFIX: &str = ".tc3d-diag.json";

/// Whether `filename` has the form the client builds: `tc3d-diag-<middle>.tc3d-diag.json`, the middle
/// non-empty and made of ASCII letters, digits, `-`, `_` and `.` only.
///
/// The fixed prefix and suffix rule out Windows device names (`COM1`, `NUL`) and a trailing dot or
/// space, which Windows strips and so would write over another file.
fn is_diagnostic_file_name(filename: &str) -> bool {
    let middle = filename
        .strip_prefix(DIAGNOSTIC_FILE_PREFIX)
        .and_then(|rest| rest.strip_suffix(DIAGNOSTIC_FILE_SUFFIX));
    middle.is_some_and(|middle| {
        !middle.is_empty()
            && middle
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    })
}

/// Resolves the file a diagnostic upload is written to inside the diagnostics folder.
///
/// The filename must have the form the client builds (see `is_diagnostic_file_name`).
fn diagnostic_file_path(
    diag_dir: &std::path::Path,
    filename: &str,
) -> Result<PathBuf, ResolveError> {
    if !is_diagnostic_file_name(filename) {
        return Err(ResolveError::Outside);
    }
    resolve_within(diag_dir, filename)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::server::test_support::{assert_refused, entry_keys, key_set, TempDir};
    use crate::settings::host_path_walk::{assert_holds_no_host_path, HOST_PATHS};

    #[test]
    fn diagnostic_reply_holds_only_the_file_name() {
        for host in HOST_PATHS {
            let file = PathBuf::from(host)
                .join("diagnostics")
                .join("tc3d-diag-KOAK.tc3d-diag.json");
            let reply = serde_json::to_value(diagnostic_response(&file)).expect("serialise");
            assert_holds_no_host_path(&reply);
            assert_eq!(
                entry_keys(&serde_json::json!([reply.clone()])),
                key_set(&["filename"])
            );
            assert_eq!(reply["filename"], "tc3d-diag-KOAK.tc3d-diag.json");
        }
    }

    #[test]
    fn diagnostic_filename_refuses_paths() {
        let dir = TempDir::new("diag-refuse");
        for bad in ["../x", "C:/x", "C:x", "a/b", "a\\b", "/x", ""] {
            assert_refused(diagnostic_file_path(&dir.0, bad), bad);
        }
    }

    #[test]
    fn diagnostic_filename_refuses_names_the_client_never_builds() {
        let dir = TempDir::new("diag-form");
        for bad in [
            "COM1",
            "AUX.json",
            "nul",
            "x.json.",
            "x.json ",
            "report.txt",
            "tc3d-diag-COM1.json",
            "tc3d-diag-.tc3d-diag.json",
            "tc3d-diag-a b.tc3d-diag.json",
            "tc3d-diag-KSFO.tc3d-diag.json.",
            "tc3d-diag-KSFO.tc3d-diag.json ",
        ] {
            assert_refused(diagnostic_file_path(&dir.0, bad), bad);
        }
    }

    #[test]
    fn diagnostic_filename_accepts_client_name() {
        let dir = TempDir::new("diag-accept");
        for good in [
            "tc3d-diag-KSFO-2026-10-21-1430.tc3d-diag.json",
            "tc3d-diag-unknown-2026-10-21-0905.tc3d-diag.json",
        ] {
            assert_eq!(
                diagnostic_file_path(&dir.0, good).expect("client name accepted"),
                dir.0.join(good)
            );
        }
    }
}
