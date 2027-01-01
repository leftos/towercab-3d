//! File utilities and operations.
//!
//! This module handles:
//! - File/folder pickers (native dialogs)
//! - Reading/writing text files
//! - File existence checks

use std::fs;
use std::path::{Path, PathBuf};
use tauri_plugin_dialog::DialogExt;

// =============================================================================
// DIALOG FUNCTIONS
// =============================================================================

/// Pick a folder using native dialog
#[tauri::command]
pub async fn pick_folder(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let folder = app.dialog().file().blocking_pick_folder();

    match folder {
        Some(file_path) => Ok(Some(file_path.to_string())),
        None => Ok(None),
    }
}

/// Pick one or more files with optional extension filter
#[tauri::command]
pub async fn pick_files(
    app: tauri::AppHandle,
    filter_name: Option<String>,
    extensions: Option<Vec<String>>,
) -> Result<Vec<String>, String> {
    let mut dialog = app.dialog().file();

    // Add file filter if provided
    if let (Some(name), Some(exts)) = (&filter_name, &extensions) {
        let ext_strs: Vec<&str> = exts.iter().map(|s| s.as_str()).collect();
        dialog = dialog.add_filter(name, &ext_strs);
    }

    let files = dialog.blocking_pick_files();

    match files {
        Some(paths) => Ok(paths.iter().map(|p| p.to_string()).collect()),
        None => Ok(vec![]),
    }
}

// =============================================================================
// TEXT FILE OPERATIONS
// =============================================================================

/// Read a text file from disk
#[tauri::command]
pub fn read_text_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| format!("Failed to read file {}: {}", path, e))
}

/// Write a text file to disk
#[tauri::command]
pub fn write_text_file(path: String, content: String) -> Result<(), String> {
    // Create parent directories if needed
    if let Some(parent) = PathBuf::from(&path).parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create directories: {}", e))?;
    }

    fs::write(&path, content).map_err(|e| format!("Failed to write file {}: {}", path, e))
}

/// Load and parse a model manifest.json file from a model directory
/// Returns the manifest JSON or null if file doesn't exist
#[tauri::command]
pub fn load_model_manifest(model_path: String) -> Result<Option<serde_json::Value>, String> {
    let manifest_file = PathBuf::from(&model_path).join("manifest.json");

    if !manifest_file.exists() {
        return Ok(None);
    }

    let content = fs::read_to_string(&manifest_file)
        .map_err(|e| format!("Failed to read manifest at {:?}: {}", manifest_file, e))?;

    serde_json::from_str(&content)
        .map(Some)
        .map_err(|e| format!("Failed to parse manifest JSON: {}", e))
}

// =============================================================================
// DIAGNOSTIC EXPORT
// =============================================================================

/// Save diagnostic JSON to the app data diagnostics directory.
/// Returns the full path of the saved file.
#[tauri::command]
pub fn save_diagnostic(
    app: tauri::AppHandle,
    filename: String,
    content: String,
) -> Result<String, String> {
    use tauri::Manager;

    let diag_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to get app data directory: {}", e))?
        .join("diagnostics");

    fs::create_dir_all(&diag_dir)
        .map_err(|e| format!("Failed to create diagnostics directory: {}", e))?;

    let file_path = diag_dir.join(&filename);
    fs::write(&file_path, &content)
        .map_err(|e| format!("Failed to write diagnostic file: {}", e))?;

    Ok(crate::normalize_path_string(&file_path))
}

// =============================================================================
// FILE UTILITIES
// =============================================================================

/// Check if a file exists
#[tauri::command]
pub fn file_exists(path: String) -> bool {
    PathBuf::from(&path).exists()
}

// =============================================================================
// PATH UTILITIES
// =============================================================================

/// Check if a directory path is writable
pub fn is_path_writable(path: &Path) -> bool {
    // Try to create a test file
    let test_file = path.join(".write_test");
    match fs::write(&test_file, "test") {
        Ok(_) => {
            let _ = fs::remove_file(&test_file);
            true
        }
        Err(_) => false,
    }
}

/// Check if a path is writable (Tauri command wrapper)
#[tauri::command]
pub fn check_path_writable(path: String) -> bool {
    is_path_writable(&PathBuf::from(&path))
}
