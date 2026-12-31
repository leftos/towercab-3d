//! MSFS (Microsoft Flight Simulator) model handling.
//!
//! This module handles:
//! - Detecting MSFS model sources (FSLTL, AIG)
//! - Listing available models from each source
//! - Converting models on-demand (GLTF -> GLB)
//! - Scanning converted models in output directories
//! - Model index caching for performance

mod aircraft_cfg;
mod cache;
mod cached;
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

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::Manager;

use crate::conversion::{Caller, ConversionOwner, ConversionRequest};
use crate::normalize_path_string;

use cached::find_cached_model_sync;
use listing::index_source;
use source::{read_saved_package, source_package, AIG_SOURCE, FSLTL_SOURCE};

pub(crate) use cached::scan_cache_dir_sync;
pub(crate) use glb::{is_accepted_glb, is_converted_glb, read_glb_extras};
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
    pub error: Option<String>,
    pub duration_ms: u64,
}

/// Info about a cached GLB model file
#[derive(Debug, Serialize)]
pub struct CachedGlbInfo {
    /// Full path to the GLB file
    pub path: String,
    /// The app's cache key, `{source}_{liveryTitle}` from the GLB's embedded metadata
    /// (e.g. "fsltl_FSLTL_FAIB_B738_American"); None when the GLB does not embed both
    pub model_key: Option<String>,
    /// The GLB's file name in the cache folder (e.g. "fsltl_FSLTL_FAIB_B738_American-3f9a1c2e.glb")
    pub file_name: String,
    /// File size in bytes
    pub file_size: u64,
    /// Converter version used to create this GLB (from asset.extras.towercab3d.converterVersion)
    pub converter_version: Option<u32>,
    /// Whether the converter wrote this file (`is_converted_glb`); only such a file may be deleted
    pub is_ours: bool,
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

/// Convert one MSFS model livery to GLB through the ConversionOwner
/// This is used for on-the-fly conversion when an aircraft first appears
///
/// Arguments:
/// - source: The model index's source for the livery ("fsltl" or "aig")
/// - folder_name: Aircraft folder name (used for logging, e.g., "FSLTL_B738_AAL")
/// - output_dir: Output directory for converted models (the conversion owner names the GLB; see `conversion::output_file_name`)
/// - texture_scale: Texture scaling ("full", "2k", "1k", "512")
/// - livery_title: Livery title from aircraft.cfg to convert (only this livery)
/// - gltf_path: The glTF the index resolved; a request without it (or without texture_dirs) is refused
/// - texture_dirs: Pre-computed texture directories from model indexing
// Each argument is part of the Tauri IPC contract deserialized from the
// frontend; grouping them into a struct would break that surface.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub async fn convert_msfs_model(
    owner: tauri::State<'_, ConversionOwner>,
    source: String,
    folder_name: String,
    output_dir: String,
    texture_scale: String,
    livery_title: String,
    gltf_path: Option<String>,
    texture_dirs: Option<Vec<String>>,
) -> Result<MSFSConversionResult, String> {
    let start_time = std::time::Instant::now();
    let request = ConversionRequest {
        source,
        livery_title,
        gltf_path: gltf_path.unwrap_or_default(),
        texture_dirs: texture_dirs.unwrap_or_default(),
        texture_scale,
        output_dir: PathBuf::from(output_dir),
    };
    let result = owner.convert(request, Caller::Host).await;
    let duration_ms = start_time.elapsed().as_millis() as u64;

    match result {
        Ok(converted) => {
            let output_path_str = normalize_path_string(&converted.output_path);
            tracing::info!(
                "[MSFSConvert] Converted {} in {}ms -> {}",
                folder_name,
                duration_ms,
                output_path_str
            );
            Ok(MSFSConversionResult {
                success: true,
                output_path: Some(output_path_str),
                error: None,
                duration_ms,
            })
        }
        Err(e) => {
            tracing::info!("[MSFSConvert] Failed to convert {}: {}", folder_name, e);
            Ok(MSFSConversionResult {
                success: false,
                output_path: None,
                error: Some(e.to_string()),
                duration_ms,
            })
        }
    }
}

// =============================================================================
// TAURI COMMANDS - SCANNING
// =============================================================================

/// Scan cache directory for existing GLB files
/// Returns info about each cached model for loading into memory cache
#[tauri::command]
pub async fn scan_cache_directory(cache_dir: String) -> Result<Vec<CachedGlbInfo>, String> {
    // Run on background thread to avoid blocking UI
    tokio::task::spawn_blocking(move || {
        let dir_path = PathBuf::from(&cache_dir);
        if !dir_path.exists() {
            return Ok(vec![]);
        }

        scan_cache_dir_sync(&dir_path)
    })
    .await
    .map_err(|e| format!("Task join error: {}", e))?
}

/// Find the cached GLB the converter wrote for `source` livery `livery_title` in `cache_dir`, by
/// the name the conversion owner gives it. Returns None when `source` is not `fsltl` or `aig`, no
/// such file exists, the scan would refuse it, or its embedded source or livery title is not the
/// one asked for.
#[tauri::command]
pub async fn find_cached_model(
    cache_dir: String,
    source: String,
    livery_title: String,
) -> Result<Option<CachedGlbInfo>, String> {
    tokio::task::spawn_blocking(move || {
        find_cached_model_sync(Path::new(&cache_dir), &source, &livery_title)
    })
    .await
    .map_err(|e| format!("Task join error: {}", e))
}
