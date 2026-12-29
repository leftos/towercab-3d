//! Writes a remote browser's log entries to the host log.

use axum::{http::StatusCode, Json};
use serde::Deserialize;

/// Log entry sent from remote clients
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct RemoteLogEntry {
    level: String,
    message: String,
    #[serde(default)]
    client_id: Option<String>,
}

/// Batch of log entries from remote client
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct RemoteLogBatch {
    entries: Vec<RemoteLogEntry>,
}

/// POST /api/log - Receive log entries from remote clients
pub(super) async fn remote_log(Json(batch): Json<RemoteLogBatch>) -> StatusCode {
    let client_prefix = batch
        .entries
        .first()
        .and_then(|e| e.client_id.as_ref())
        .map(|id| format!("Remote:{}", id))
        .unwrap_or_else(|| "Remote".to_string());

    for entry in batch.entries {
        match entry.level.as_str() {
            "ERROR" => tracing::error!(target: "frontend", "[{}] {}", client_prefix, entry.message),
            "WARN" => tracing::warn!(target: "frontend", "[{}] {}", client_prefix, entry.message),
            "INFO" => tracing::info!(target: "frontend", "[{}] {}", client_prefix, entry.message),
            "DEBUG" => tracing::debug!(target: "frontend", "[{}] {}", client_prefix, entry.message),
            _ => {
                tracing::info!(target: "frontend", "[{}] [{}] {}", client_prefix, entry.level, entry.message)
            }
        }
    }

    StatusCode::OK
}
