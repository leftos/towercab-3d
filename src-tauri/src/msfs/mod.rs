//! MSFS (Microsoft Flight Simulator) model handling.
//!
//! This module handles:
//! - Detecting MSFS model sources (FSLTL, AIG)
//! - Listing available models from each source
//! - Converting models on-demand (GLTF -> GLB)
//! - Model index caching for performance

mod aircraft_cfg;
mod cache;
mod folder;
mod fs_paths;
mod glb;
mod gltf;
mod listing;
mod plan;
mod remote;
mod resolve;
mod source;
mod store;
#[cfg(test)]
mod tests;
mod textures;

use std::future::Future;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::Manager;

use crate::conversion::{Caller, ConversionError, ConversionOwner, ConversionRequest, Converted};
use crate::normalize_path_string;

use listing::index_source;
use source::{read_saved_package, source_package, AIG_SOURCE, FSLTL_SOURCE};

pub(crate) use glb::{check_glb_length, is_accepted_glb, read_glb_extras, GlbDefect, GlbExtras};
pub use remote::{
    find_index_entry, remote_cached_models, remote_index, remote_model_index, IndexLookup,
    RemoteCachedModel, RemoteModelIndex, RemoteModelInfo,
};
pub use store::ModelIndexStore;

// =============================================================================
// TYPES
// =============================================================================

/// Result of detecting MSFS model installations
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MSFSDetectionResult {
    pub fsltl_found: bool,
    pub fsltl_path: Option<String>,
    pub fsltl_model_count: Option<u32>,
    pub aig_found: bool,
    pub aig_path: Option<String>,
    pub aig_model_count: Option<u32>,
}

/// Source model info for conversion
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceModelInfo {
    pub source: String,               // "fsltl" or "aig"
    pub model_name: String,           // Display name (from aircraft.cfg title)
    pub folder_name: String,          // Actual folder name (e.g., "FSLTL_A320_BAW_IAE")
    pub aircraft_folder_path: String, // Full path to the aircraft folder
    pub gltf_path: String,
    pub texture_dirs: Vec<String>,
    pub aircraft_type: String, // ICAO type designator (e.g., "CRJ2") - the only criterion for type matching
    pub airline_code: Option<String>, // ICAO airline code, "ZZZZ" for generic, None for private aircraft
    pub atc_id: Option<String>, // Aircraft registration (e.g., "N100VE") - for private aircraft matching
}

/// Result of a single model conversion
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MSFSConversionResult {
    pub success: bool,
    pub output_path: Option<String>,
    /// Size of the converted GLB in bytes
    pub file_size: Option<u64>,
    pub error: Option<String>,
    pub duration_ms: u64,
}

/// A file of TowerCab's own in the model cache (see `model_cache::own_file`)
#[derive(Debug, Serialize)]
pub struct CachedGlbInfo {
    /// Full path to the GLB file
    pub path: String,
    /// The app's cache key, `{source}_{liveryTitle}` from the GLB's embedded metadata
    /// (e.g. "fsltl_FSLTL_FAIB_B738_American"); None when the GLB
    /// does not embed both or is damaged
    pub model_key: Option<String>,
    /// The GLB's file name in the cache folder (e.g. "fsltl_FSLTL_FAIB_B738_American-3f9a1c2e.glb")
    pub file_name: String,
    /// File size in bytes
    pub file_size: u64,
    /// Converter version used to create this GLB (from asset.extras.towercab3d.converterVersion)
    pub converter_version: Option<u32>,
}

// =============================================================================
// TAURI COMMANDS - DETECTION
// =============================================================================

/// Detect FSLTL and AIG installations in Community folder
#[tauri::command]
pub fn detect_msfs_installations(community_path: String) -> Result<MSFSDetectionResult, String> {
    let base = PathBuf::from(&community_path);

    if !base.exists() {
        return Err(format!(
            "Community folder does not exist: {}",
            community_path
        ));
    }

    let mut result = MSFSDetectionResult {
        fsltl_found: false,
        fsltl_path: None,
        fsltl_model_count: None,
        aig_found: false,
        aig_path: None,
        aig_model_count: None,
    };

    // The model counts come from the listing commands, not from here
    if let Some(package) = source_package(&base, &FSLTL_SOURCE) {
        result.fsltl_found = true;
        result.fsltl_path = Some(normalize_path_string(&package));
    }
    if let Some(package) = source_package(&base, &AIG_SOURCE) {
        result.aig_found = true;
        result.aig_path = Some(normalize_path_string(&package));
    }

    tracing::info!(
        "[MSFSDetection] FSLTL: {} ({:?}), AIG: {} ({:?})",
        result.fsltl_found,
        result.fsltl_model_count,
        result.aig_found,
        result.aig_model_count
    );

    Ok(result)
}

// =============================================================================
// TAURI COMMANDS - SOURCE LISTING
// =============================================================================

/// List available FSLTL models from source
/// Uses unified listing logic that parses ALL FLTSIM sections from aircraft.cfg
#[tauri::command]
pub async fn list_fsltl_models(
    app: tauri::AppHandle,
    base_path: String,
) -> Result<Vec<SourceModelInfo>, String> {
    // Run on background thread to avoid blocking UI
    tokio::task::spawn_blocking(move || {
        let store = app.state::<ModelIndexStore>();
        let saved_package = || read_saved_package(&app, &FSLTL_SOURCE);
        index_source(&store.fsltl, Path::new(&base_path), Some(&app), &saved_package)
    })
    .await
    .map_err(|e| format!("Task join error: {}", e))
}

/// List available AIG models from source
/// Uses unified listing logic that parses ALL FLTSIM sections from aircraft.cfg
#[tauri::command]
pub async fn list_aig_models(
    app: tauri::AppHandle,
    base_path: String,
) -> Result<Vec<SourceModelInfo>, String> {
    // Run on background thread to avoid blocking UI
    tokio::task::spawn_blocking(move || {
        let store = app.state::<ModelIndexStore>();
        let saved_package = || read_saved_package(&app, &AIG_SOURCE);
        index_source(&store.aig, Path::new(&base_path), Some(&app), &saved_package)
    })
    .await
    .map_err(|e| format!("Task join error: {}", e))
}

// =============================================================================
// TAURI COMMANDS - CONVERSION
// =============================================================================

/// Convert one MSFS model livery to GLB through the ConversionOwner, into the model cache folder
/// This is used for on-the-fly conversion when an aircraft first appears
///
/// Arguments:
/// - source: The model index's source for the livery ("fsltl" or "aig")
/// - folder_name: Aircraft folder name (used for logging, e.g., "FSLTL_B738_AAL")
/// - texture_scale: Texture scaling ("full", "2k", "1k", "512")
/// - livery_title: Livery title from aircraft.cfg to convert (only this livery)
/// - gltf_path: The glTF the index resolved; a request without it (or without texture_dirs) is refused
/// - texture_dirs: Pre-computed texture directories from model indexing
// Each argument is part of the Tauri IPC contract deserialized from the
// frontend; grouping them into a struct would break that surface.
#[tauri::command]
pub async fn convert_msfs_model(
    app: tauri::AppHandle,
    source: String,
    folder_name: String,
    texture_scale: String,
    livery_title: String,
    gltf_path: Option<String>,
    texture_dirs: Option<Vec<String>>,
) -> Result<MSFSConversionResult, String> {
    let folder_in_use = || crate::model_cache::with_folder(&app, |folder| Ok(folder.to_path_buf()));
    let request = ConversionRequest {
        source,
        livery_title,
        gltf_path: gltf_path.unwrap_or_default(),
        texture_dirs: texture_dirs.unwrap_or_default(),
        texture_scale,
        output_dir: folder_in_use().await?,
    };
    Ok(convert_for_host(&app.state::<ConversionOwner>(), request, &folder_name, folder_in_use).await)
}

/// Converts `request` for the host window; `folder_name` names the aircraft in the log, and
/// `folder_in_use` looks the cache folder up again when it changed meanwhile.
async fn convert_for_host<F>(
    owner: &ConversionOwner,
    request: ConversionRequest,
    folder_name: &str,
    folder_in_use: impl Fn() -> F,
) -> MSFSConversionResult
where
    F: Future<Output = Result<PathBuf, String>>,
{
    let start_time = std::time::Instant::now();
    let measured = match convert_in_folder_in_use(owner, request, folder_in_use).await {
        Ok(converted) => path_and_size(converted).await,
        Err(e) => Err(e),
    };
    let duration_ms = start_time.elapsed().as_millis() as u64;

    match measured {
        Ok((output_path, file_size)) => {
            tracing::info!(
                "[MSFSConvert] Converted {} in {}ms -> {}",
                folder_name,
                duration_ms,
                output_path
            );
            MSFSConversionResult {
                success: true,
                output_path: Some(output_path),
                file_size: Some(file_size),
                error: None,
                duration_ms,
            }
        }
        Err(e) => {
            tracing::info!("[MSFSConvert] Failed to convert {}: {}", folder_name, e);
            MSFSConversionResult {
                success: false,
                output_path: None,
                file_size: None,
                error: Some(e),
                duration_ms,
            }
        }
    }
}

/// How many cache folders a conversion for the host window is tried in before it is given up.
const MAX_FOLDERS_TRIED: usize = 3;

/// Converts `request` into its folder and, while that turns out to be out of use, into the one
/// `folder_in_use` gives.
async fn convert_in_folder_in_use<F>(
    owner: &ConversionOwner,
    mut request: ConversionRequest,
    folder_in_use: impl Fn() -> F,
) -> Result<Converted, String>
where
    F: Future<Output = Result<PathBuf, String>>,
{
    let mut tried = 1;
    loop {
        match owner.convert(request.clone(), Caller::Host).await {
            Err(ConversionError::FolderChanged) if tried < MAX_FOLDERS_TRIED => {
                request.output_dir = folder_in_use().await?;
                tried += 1;
            }
            Err(ConversionError::FolderChanged) => {
                return Err("The model cache folder kept changing during the conversion".to_string());
            }
            ended => return ended.map_err(|e| e.to_string()),
        }
    }
}

/// The path of a converted GLB as the frontend takes it, and its size in bytes.
async fn path_and_size(converted: Converted) -> Result<(String, u64), String> {
    let path = normalize_path_string(&converted.output_path);
    let metadata = tokio::task::spawn_blocking(move || std::fs::metadata(converted.output_path))
        .await
        .map_err(|e| format!("Task join error: {}", e))?
        .map_err(|e| format!("Failed to read the size of {}: {}", path, e))?;
    Ok((path, metadata.len()))
}
