//! Serves the model matching rules of the installed VMR files.

use std::fs;
use std::sync::Arc;

use axum::{extract::State, http::StatusCode, Json};
use serde::Serialize;

use crate::mods::find_mods_root;

use super::{ServerState, remote_error, VMR_RULES_ERROR};

/// VMR rule entry for API response
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct VmrRule {
    type_code: String,
    model_name: String,
    callsign_prefix: Option<String>,
}

/// GET /api/vmr-rules - Parsed VMR rules as JSON
pub(super) async fn get_vmr_rules(
    State(state): State<Arc<ServerState>>,
) -> Result<Json<Vec<VmrRule>>, (StatusCode, String)> {
    let mods_root = find_mods_root(&state.app_handle);
    let mut rules = Vec::new();

    // Scan for .vmr files
    for dir in [&mods_root, &mods_root.join("aircraft")] {
        if !dir.exists() {
            continue;
        }

        let entries = fs::read_dir(dir)
            .map_err(|e| remote_error(VMR_RULES_ERROR, format!("Failed to read dir: {}", e)))?;

        for entry in entries.filter_map(|e| e.ok()) {
            let path = entry.path();
            if path
                .extension()
                .is_some_and(|ext| ext.eq_ignore_ascii_case("vmr"))
            {
                if let Ok(content) = fs::read_to_string(&path) {
                    // Simple VMR XML parsing (just extract ModelMatchRule entries)
                    parse_vmr_content(&content, &mut rules);
                }
            }
        }
    }

    Ok(Json(rules))
}

/// Parse VMR XML content and extract rules
fn parse_vmr_content(content: &str, rules: &mut Vec<VmrRule>) {
    // Simple regex-free parsing for ModelMatchRule entries
    // Format: <ModelMatchRule TypeCode="..." ModelName="..." CallsignPrefix="..." />
    for line in content.lines() {
        let line = line.trim();
        if !line.contains("ModelMatchRule") {
            continue;
        }

        let type_code = extract_attr(line, "TypeCode");
        let model_name = extract_attr(line, "ModelName");

        if let (Some(type_code), Some(model_name)) = (type_code, model_name) {
            let callsign_prefix = extract_attr(line, "CallsignPrefix");
            rules.push(VmrRule {
                type_code,
                model_name,
                callsign_prefix,
            });
        }
    }
}

/// Extract an attribute value from an XML element string
fn extract_attr(line: &str, attr: &str) -> Option<String> {
    let pattern = format!("{}=\"", attr);
    let start = line.find(&pattern)? + pattern.len();
    let end = line[start..].find('"')? + start;
    Some(line[start..end].to_string())
}
