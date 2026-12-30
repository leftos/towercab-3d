//! Mod system for loading custom aircraft and tower models.
//!
//! This module handles:
//! - Finding and listing mod directories (supports recursive discovery for git repos)
//! - Reading mod manifests (manifest.json)
//! - Reading tower position files (mods/tower-positions/*.json)
//! - Listing VMR files in the mods directory

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

use crate::normalize_path_string;
use crate::scenery::{installed_all, store_root, InstalledScenery, OFFICIAL_FOLDER};

/// A discovered mod with its path and detected type
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredMod {
    /// How settings name the mod (`disabledMods`): `mods_path` lowercased, for official scenery
    /// without the version, so that an update keeps it
    pub id: String,
    /// Absolute path to the directory containing manifest.json
    pub path: String,
    /// `mods/` and the folder's path under the mods root, `/`-separated with its case kept, or
    /// `mods/.official/{ICAO}/{version}`; the path a remote client is sent in place of `path`
    #[serde(skip)]
    pub mods_path: String,
    /// Detected mod type: "aircraft", "tower" or "scenery"
    pub mod_type: String,
    /// Whether this is inside a git repository
    pub is_git_repo: bool,
    /// Name of the git repo folder (if applicable)
    pub repo_name: Option<String>,
    /// Whether this is official scenery from the store, not a folder the user put in the mods folder
    pub official: bool,
}

/// Find the mods root directory (user-modifiable content)
/// Returns the first path that exists, or the first candidate if none exist
pub fn find_mods_root(app: &tauri::AppHandle) -> PathBuf {
    use tauri::Manager;
    let resource_path = app.path().resource_dir().unwrap_or_default();
    let mods_path = resource_path.join("mods");

    if mods_path.exists() {
        mods_path
    } else {
        // Fallback to resource path (will be created if needed)
        mods_path
    }
}

/// Find the bundled resources directory (read-only, shipped with app)
/// Contains preset data like bundled tower positions
pub fn find_resources_root(app: &tauri::AppHandle) -> PathBuf {
    use tauri::Manager;
    let resource_path = app.path().resource_dir().unwrap_or_default();
    resource_path.join("resources")
}

/// Read a mod manifest JSON file
#[tauri::command]
pub fn read_mod_manifest(path: String) -> Result<serde_json::Value, String> {
    let manifest_path = PathBuf::from(&path).join("manifest.json");
    let content = fs::read_to_string(&manifest_path)
        .map_err(|e| format!("Failed to read manifest at {:?}: {}", manifest_path, e))?;
    serde_json::from_str(&content).map_err(|e| format!("Failed to parse manifest JSON: {}", e))
}

/// List all VMR (Visual Model Rules) files in the mods directory
/// Scans both mods/ root and mods/aircraft/ for .vmr files
#[tauri::command]
pub fn list_vmr_files(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let mods_root = find_mods_root(&app);

    let mut vmr_files = Vec::new();

    // Helper to scan a directory for .vmr files
    let scan_dir = |dir: &PathBuf, files: &mut Vec<String>| {
        if dir.exists() {
            if let Ok(entries) = fs::read_dir(dir) {
                for entry in entries.filter_map(|e| e.ok()) {
                    let path = entry.path();
                    if path.is_file() {
                        if let Some(ext) = path.extension() {
                            if ext.to_string_lossy().to_lowercase() == "vmr" {
                                files.push(path.to_string_lossy().to_string());
                            }
                        }
                    }
                }
            }
        }
    };

    // Scan mods/ root
    scan_dir(&mods_root, &mut vmr_files);

    // Scan mods/aircraft/
    let aircraft_path = mods_root.join("aircraft");
    scan_dir(&aircraft_path, &mut vmr_files);

    // Sort for consistent load order
    vmr_files.sort();

    Ok(vmr_files)
}

// =============================================================================
// TOWER POSITIONS
// =============================================================================

/// 3D view position settings for tower-positions
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct View3dPosition {
    pub lat: f64,
    pub lon: f64,
    pub agl_height: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub heading: Option<f64>,
    /// Fine-tuning offset in meters (north positive)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lat_offset_meters: Option<f64>,
    /// Fine-tuning offset in meters (east positive)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lon_offset_meters: Option<f64>,
}

/// 2D topdown view position settings for tower-positions
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct View2dPosition {
    /// Altitude above ground in meters (controls zoom level, 500-50000m)
    pub altitude: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub heading: Option<f64>,
    /// Fine-tuning offset in meters (north positive)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lat_offset_meters: Option<f64>,
    /// Fine-tuning offset in meters (east positive)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lon_offset_meters: Option<f64>,
}

/// Tower position entry with separate 3D and 2D view settings
/// Both views are optional - if only one is provided, the other uses defaults
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TowerPositionEntry {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub view_3d: Option<View3dPosition>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub view_2d: Option<View2dPosition>,
}

/// Helper to read tower position files from a directory
/// Returns a map of ICAO codes to position data
fn read_tower_positions_from_dir(dir: &PathBuf) -> serde_json::Map<String, serde_json::Value> {
    let mut positions = serde_json::Map::new();

    if dir.exists() && dir.is_dir() {
        if let Ok(entries) = fs::read_dir(dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path
                    .extension()
                    .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
                {
                    if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                        if let Ok(content) = fs::read_to_string(&path) {
                            if let Ok(pos) = serde_json::from_str::<serde_json::Value>(&content) {
                                positions.insert(stem.to_uppercase(), pos);
                            }
                        }
                    }
                }
            }
        }
    }

    positions
}

/// Read tower positions from multiple sources with layered priority:
/// 1. Bundled positions from resources/tower-positions/*.json (lowest priority)
/// 2. Legacy mods/tower-positions.json (backward compatibility)
/// 3. User positions from mods/tower-positions/*.json (highest priority, overwrites others)
///
/// Each file is named {ICAO}.json (case-insensitive)
/// Returns the merged JSON as a serde_json::Value
#[tauri::command]
pub fn read_tower_positions(app: tauri::AppHandle) -> Result<serde_json::Value, String> {
    let mods_root = find_mods_root(&app);
    let resources_root = find_resources_root(&app);
    let mut positions: serde_json::Map<String, serde_json::Value> = serde_json::Map::new();

    // 1. Read bundled tower positions from resources/ (lowest priority)
    let bundled_dir = resources_root.join("tower-positions");
    for (icao, pos) in read_tower_positions_from_dir(&bundled_dir) {
        positions.insert(icao, pos);
    }

    // 2. Read legacy tower-positions.json if it exists (overwrites bundled)
    let legacy_path = mods_root.join("tower-positions.json");
    if legacy_path.exists() {
        if let Ok(content) = fs::read_to_string(&legacy_path) {
            if let Ok(legacy_positions) =
                serde_json::from_str::<serde_json::Map<String, serde_json::Value>>(&content)
            {
                for (icao, pos) in legacy_positions {
                    positions.insert(icao.to_uppercase(), pos);
                }
            }
        }
    }

    // 3. Read user positions from mods/tower-positions/ (highest priority, overwrites all)
    let user_dir = mods_root.join("tower-positions");
    for (icao, pos) in read_tower_positions_from_dir(&user_dir) {
        positions.insert(icao, pos);
    }

    Ok(serde_json::Value::Object(positions))
}

/// Get list of user-custom tower position ICAOs (from mods/tower-positions/)
/// These are positions the user has added/modified, not bundled ones
#[tauri::command]
pub fn get_custom_tower_position_icaos(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let mods_root = find_mods_root(&app);
    let user_dir = mods_root.join("tower-positions");

    let mut icaos = Vec::new();

    if user_dir.exists() && user_dir.is_dir() {
        if let Ok(entries) = fs::read_dir(&user_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path
                    .extension()
                    .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
                {
                    if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                        icaos.push(stem.to_uppercase());
                    }
                }
            }
        }
    }

    icaos.sort();
    Ok(icaos)
}

/// Update a single tower position in mods/tower-positions/{ICAO}.json
/// Creates the directory and file if they don't exist
#[tauri::command]
pub fn update_tower_position(
    app: tauri::AppHandle,
    icao: String,
    position: TowerPositionEntry,
) -> Result<(), String> {
    let mods_root = find_mods_root(&app);
    let tower_positions_dir = mods_root.join("tower-positions");

    // Create tower-positions directory if it doesn't exist
    fs::create_dir_all(&tower_positions_dir)
        .map_err(|e| format!("Failed to create tower-positions directory: {}", e))?;

    // Write to individual file named {ICAO}.json
    let file_path = tower_positions_dir.join(format!("{}.json", icao.to_uppercase()));

    // If file exists, merge with existing data (preserve other view if only updating one)
    let mut entry = if file_path.exists() {
        let content = fs::read_to_string(&file_path)
            .map_err(|e| format!("Failed to read existing position file: {}", e))?;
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
        entry.view_3d = position.view_3d;
    }
    if position.view_2d.is_some() {
        entry.view_2d = position.view_2d;
    }

    // Write to file with pretty formatting
    let output = serde_json::to_string_pretty(&entry)
        .map_err(|e| format!("Failed to serialize position: {}", e))?;
    fs::write(&file_path, output).map_err(|e| format!("Failed to write position file: {}", e))?;

    Ok(())
}

/// List all VMR files in a specific directory (non-recursive)
/// Unlike list_vmr_files which scans the mods directory, this scans an arbitrary path
/// Returns absolute paths to all .vmr files found
#[tauri::command]
pub fn list_vmr_files_in_dir(directory: String) -> Result<Vec<String>, String> {
    let dir_path = PathBuf::from(&directory);
    if !dir_path.exists() {
        return Ok(vec![]);
    }

    let entries = fs::read_dir(&dir_path)
        .map_err(|e| format!("Failed to read directory {}: {}", directory, e))?;

    let mut vmr_files = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_file() {
            if let Some(ext) = path.extension() {
                if ext.eq_ignore_ascii_case("vmr") {
                    vmr_files.push(normalize_path_string(&path));
                }
            }
        }
    }

    // Sort for consistent ordering
    vmr_files.sort();
    Ok(vmr_files)
}

// =============================================================================
// RECURSIVE MOD DISCOVERY (for git repo support)
// =============================================================================

/// Recursively discover all mods in the mods directory
/// Finds manifest.json files at any depth and determines mod type from content
/// Supports git repos cloned directly into the mods folder
/// Installed official scenery follows the mods folder's own mods
#[tauri::command]
pub fn discover_all_mods(app: tauri::AppHandle) -> Result<Vec<DiscoveredMod>, String> {
    let mods_root = find_mods_root(&app);
    match store_root(&app) {
        Ok(store_root) => discover_mods_in(&mods_root, &store_root),
        Err(e) => {
            tracing::error!("[Mods] No folder for official scenery: {}", e);
            discover_user_mods(&mods_root)
        }
    }
}

/// The mods in the mods folder, then the official scenery in the store.
fn discover_mods_in(mods_root: &PathBuf, store_root: &Path) -> Result<Vec<DiscoveredMod>, String> {
    let mut discovered = discover_user_mods(mods_root)?;
    discovered.extend(discover_official_scenery(store_root));
    Ok(discovered)
}

/// One mod for each installed airport, by code. An unreadable store is logged and gives none, and
/// so does a version whose manifest is not that of scenery for its airport.
fn discover_official_scenery(store_root: &Path) -> Vec<DiscoveredMod> {
    let installed = installed_all(store_root).unwrap_or_else(|e| {
        tracing::error!(
            "[Mods] Failed to read official scenery in {:?}: {}",
            store_root,
            e
        );
        Vec::new()
    });
    installed
        .into_iter()
        .filter_map(|(code, scenery)| match official_mod(&code, &scenery) {
            Ok(found) => Some(found),
            Err(e) => {
                tracing::warn!("[Mods] Ignoring official scenery for {}: {}", code, e);
                None
            }
        })
        .collect()
}

/// The mod an installed airport is, when its manifest is that of scenery for `code`.
fn official_mod(code: &str, scenery: &InstalledScenery) -> Result<DiscoveredMod, String> {
    let manifest = read_manifest(&scenery.folder)?;
    let text = |field: &str| manifest.get(field).and_then(|value| value.as_str());
    if text("type") != Some("scenery") {
        return Err("its manifest is not of type 'scenery'".to_string());
    }
    if text("airport") != Some(code) {
        return Err(format!("its manifest is for airport {:?}", text("airport")));
    }
    Ok(DiscoveredMod {
        id: format!("mods/{}/{}", OFFICIAL_FOLDER, code.to_lowercase()),
        path: normalize_path_string(&scenery.folder),
        mods_path: format!("mods/{}/{}/{}", OFFICIAL_FOLDER, code, scenery.version),
        mod_type: "scenery".to_string(),
        is_git_repo: false,
        repo_name: None,
        official: true,
    })
}

/// The mods in the mods folder, by path; none when there is no such folder.
fn discover_user_mods(mods_root: &PathBuf) -> Result<Vec<DiscoveredMod>, String> {
    let mut discovered = Vec::new();
    discover_mods_recursive(mods_root, mods_root, &mut discovered)?;

    // Sort by path for consistent ordering
    discovered.sort_by(|a, b| a.path.cmp(&b.path));

    Ok(discovered)
}

/// Recursively search for manifest.json files
fn discover_mods_recursive(
    dir: &PathBuf,
    mods_root: &PathBuf,
    discovered: &mut Vec<DiscoveredMod>,
) -> Result<(), String> {
    let entries = match fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return Ok(()), // Skip directories we can't read
    };

    for entry in entries.flatten() {
        let path = entry.path();

        // Skip hidden directories (like .git)
        if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
            if name.starts_with('.') {
                continue;
            }
        }

        // Skip tower-positions directory (not a mod, contains position JSON files)
        if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
            if name == "tower-positions" {
                continue;
            }
        }

        if path.is_dir() {
            // Check if this directory contains a manifest.json
            let manifest_path = path.join("manifest.json");
            if manifest_path.exists() {
                // Try to determine mod type from manifest content
                if let Ok(mod_info) = parse_manifest_for_discovery(&path, mods_root) {
                    discovered.push(mod_info);
                }
            }

            // Continue searching subdirectories
            discover_mods_recursive(&path, mods_root, discovered)?;
        }
    }

    Ok(())
}

/// Read the manifest.json of a mod folder as JSON
fn read_manifest(mod_dir: &Path) -> Result<serde_json::Value, String> {
    let content = fs::read_to_string(mod_dir.join("manifest.json"))
        .map_err(|e| format!("Failed to read manifest: {}", e))?;
    serde_json::from_str(&content).map_err(|e| format!("Failed to parse manifest: {}", e))
}

/// Parse a manifest.json to determine mod type and extract discovery info
fn parse_manifest_for_discovery(mod_dir: &Path, mods_root: &Path) -> Result<DiscoveredMod, String> {
    let manifest = read_manifest(mod_dir)?;

    // Determine mod type:
    // 1. Check explicit "type" field first (preferred)
    // 2. Fall back to heuristics based on aircraftTypes/airports fields (never for scenery)
    let mod_type = if let Some(type_field) = manifest.get("type").and_then(|v| v.as_str()) {
        match type_field {
            "aircraft" => "aircraft",
            // An old tower mod, which the app lists under Errors
            "tower" => "tower",
            "scenery" => "scenery",
            _ => {
                return Err(format!(
                    "Invalid mod type: '{}'. Must be 'aircraft' or 'scenery'",
                    type_field
                ))
            }
        }
    } else if manifest.get("aircraftTypes").is_some() {
        "aircraft"
    } else if manifest.get("airports").is_some() {
        "tower"
    } else {
        return Err(
            "Unknown mod type: missing 'type' field and no aircraftTypes or airports field found"
                .to_string(),
        );
    };

    // Check if this is inside a git repo by looking for .git in parent directories
    let (is_git_repo, repo_name) = find_git_repo_info(mod_dir, mods_root);

    let mods_path = mods_relative_path(mod_dir, mods_root)
        .ok_or_else(|| "Mod folder is not a plain path under the mods folder".to_string())?;

    Ok(DiscoveredMod {
        id: mods_path.to_lowercase(),
        path: normalize_path_string(mod_dir),
        mods_path,
        mod_type: mod_type.to_string(),
        is_git_repo,
        repo_name,
        official: false,
    })
}

/// `mods/` and `mod_dir`'s path under `mods_root`, joined with `/` and the folder names' case
/// kept, or `None` when `mod_dir` is not a folder strictly under `mods_root` named by plain
/// UTF-8 components.
pub(crate) fn mods_relative_path(mod_dir: &Path, mods_root: &Path) -> Option<String> {
    let relative = mod_dir.strip_prefix(mods_root).ok()?;
    let mut parts = vec!["mods"];
    for component in relative.components() {
        match component {
            std::path::Component::Normal(name) => parts.push(name.to_str()?),
            _ => return None,
        }
    }
    (parts.len() > 1).then(|| parts.join("/"))
}

/// Check if a directory is inside a git repo and get the repo folder name
fn find_git_repo_info(dir: &Path, mods_root: &Path) -> (bool, Option<String>) {
    let mut current = dir.to_path_buf();

    while current.starts_with(mods_root) && current != *mods_root {
        let git_dir = current.join(".git");
        if git_dir.exists() {
            let repo_name = current
                .file_name()
                .and_then(|n| n.to_str())
                .map(|s| s.to_string());
            return (true, repo_name);
        }
        if let Some(parent) = current.parent() {
            current = parent.to_path_buf();
        } else {
            break;
        }
    }

    (false, None)
}

// =============================================================================
// GIT REPO UPDATE
// =============================================================================

/// Result of updating a single git repository
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitUpdateResult {
    pub repo_name: String,
    pub path: String,
    pub success: bool,
    pub message: String,
    pub updated: bool,
}

/// Result of updating all git repositories
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitUpdateAllResult {
    pub results: Vec<GitUpdateResult>,
    pub total: usize,
    pub updated: usize,
    pub failed: usize,
}

/// Update all git repositories in the mods folder by running git pull
#[tauri::command]
pub fn update_mod_repos(app: tauri::AppHandle) -> Result<GitUpdateAllResult, String> {
    let mods_root = find_mods_root(&app);

    if !mods_root.exists() {
        return Ok(GitUpdateAllResult {
            results: vec![],
            total: 0,
            updated: 0,
            failed: 0,
        });
    }

    // Find all .git directories (indicating git repos)
    let mut git_repos: Vec<PathBuf> = Vec::new();
    find_git_repos_recursive(&mods_root, &mut git_repos);

    let mut results = Vec::new();
    let mut updated = 0;
    let mut failed = 0;

    for repo_path in &git_repos {
        let repo_name = repo_path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("unknown")
            .to_string();

        let result = update_single_repo(repo_path, &repo_name);

        if result.success && result.updated {
            updated += 1;
        } else if !result.success {
            failed += 1;
        }

        results.push(result);
    }

    Ok(GitUpdateAllResult {
        total: git_repos.len(),
        results,
        updated,
        failed,
    })
}

/// Recursively find all git repositories in a directory
fn find_git_repos_recursive(dir: &PathBuf, repos: &mut Vec<PathBuf>) {
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                // Check if this is a git repo
                if path.join(".git").exists() {
                    repos.push(path.clone());
                    // Don't recurse into git repos (submodules would be separate)
                } else if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                    // Skip hidden directories and tower-positions
                    if !name.starts_with('.') && name != "tower-positions" {
                        find_git_repos_recursive(&path, repos);
                    }
                }
            }
        }
    }
}

/// Update a single git repository
fn update_single_repo(repo_path: &PathBuf, repo_name: &str) -> GitUpdateResult {
    use std::process::Command;

    let path_str = normalize_path_string(repo_path);

    // First, fetch to get remote state
    let fetch_result = Command::new("git")
        .args(["fetch"])
        .current_dir(repo_path)
        .output();

    let fetch_failure = match &fetch_result {
        Err(e) => Some(format!(
            "Git could not be started: {}. Check that Git is installed.",
            e
        )),
        Ok(output) if !output.status.success() => Some(format!(
            "Git could not reach the repository: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        )),
        Ok(_) => None,
    };
    if let Some(message) = fetch_failure {
        return GitUpdateResult {
            repo_name: repo_name.to_string(),
            path: path_str,
            success: false,
            message,
            updated: false,
        };
    }

    // Check if there are updates (compare local HEAD with remote tracking branch)
    let status_result = Command::new("git")
        .args(["status", "-uno"])
        .current_dir(repo_path)
        .output();

    let needs_update = match &status_result {
        Ok(output) => {
            let status = String::from_utf8_lossy(&output.stdout);
            status.contains("behind")
        }
        Err(_) => true, // Assume update needed if we can't check
    };

    if !needs_update {
        return GitUpdateResult {
            repo_name: repo_name.to_string(),
            path: path_str,
            success: true,
            message: "Already up to date".to_string(),
            updated: false,
        };
    }

    // Run git pull
    let pull_result = Command::new("git")
        .args(["pull"])
        .current_dir(repo_path)
        .output();

    match pull_result {
        Ok(output) => {
            if output.status.success() {
                GitUpdateResult {
                    repo_name: repo_name.to_string(),
                    path: path_str,
                    success: true,
                    message: "Updated".to_string(),
                    updated: true,
                }
            } else {
                let stderr = String::from_utf8_lossy(&output.stderr);
                GitUpdateResult {
                    repo_name: repo_name.to_string(),
                    path: path_str,
                    success: false,
                    message: format!("Git could not update this mod: {}", stderr.trim()),
                    updated: false,
                }
            }
        }
        Err(e) => GitUpdateResult {
            repo_name: repo_name.to_string(),
            path: path_str,
            success: false,
            message: format!(
                "Git could not be started: {}. Check that Git is installed.",
                e
            ),
            updated: false,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::conversion::test_support::TempDir;

    #[test]
    fn mods_path_keeps_case_and_joins_with_slashes() {
        let root = PathBuf::from("host").join("Mods");
        let dir = root.join("Towers").join("KOAK").join("KOAK");
        let mods_path = mods_relative_path(&dir, &root).expect("folder is under the root");
        assert_eq!(mods_path, "mods/Towers/KOAK/KOAK");
        assert_eq!(mods_path.to_lowercase(), "mods/towers/koak/koak");
    }

    #[test]
    fn a_repository_whose_fetch_fails_is_not_up_to_date() {
        let dir = TempDir::new("mods-fetch-fails");
        let repo = dir.0.join("repo");
        for folder in ["objects", "refs"] {
            fs::create_dir_all(repo.join(".git").join(folder)).expect("create git folder");
        }
        fs::write(repo.join(".git/HEAD"), "ref: refs/heads/main\n").expect("write HEAD");
        fs::write(
            repo.join(".git/config"),
            "[core]\n\trepositoryformatversion = 0\n[remote \"origin\"]\n\turl = ../no-such-repository\n\
             \tfetch = +refs/heads/*:refs/remotes/origin/*\n",
        )
        .expect("write git config");

        let result = update_single_repo(&repo, "repo");
        assert!(!result.success && !result.updated, "{}", result.message);
        assert!(
            result.message.contains("no-such-repository"),
            "the message carries git's own: {}",
            result.message
        );
    }

    #[cfg(windows)]
    #[test]
    fn mods_path_from_an_extended_length_root() {
        let root = Path::new(r"\\?\D:\TC3D-HOST\Mods");
        let dir = Path::new(r"\\?\D:\TC3D-HOST\Mods\Aircraft\B738");
        assert_eq!(
            mods_relative_path(dir, root).as_deref(),
            Some("mods/Aircraft/B738")
        );
    }

    #[test]
    fn discovered_mod_id_is_its_mods_path_lowercased() {
        let root = std::env::temp_dir().join(format!("tc3d-mods-id-{}", std::process::id()));
        let dir = root.join("Aircraft").join("B738");
        fs::create_dir_all(&dir).expect("create mod folder");
        fs::write(dir.join("manifest.json"), r#"{"type":"aircraft"}"#).expect("write manifest");

        let found = parse_manifest_for_discovery(&dir, &root);
        if let Err(e) = fs::remove_dir_all(&root) {
            eprintln!("failed to remove temp dir {:?}: {}", root, e);
        }
        let found = found.expect("mod is discovered");
        assert_eq!(found.mods_path, "mods/Aircraft/B738");
        assert_eq!(found.id, "mods/aircraft/b738");
    }

    /// What discovery makes of a mod folder named `name` holding `manifest`.
    fn discover_manifest(name: &str, manifest: &str) -> Result<DiscoveredMod, String> {
        let root = std::env::temp_dir().join(format!("tc3d-mods-{}-{}", name, std::process::id()));
        let dir = root.join(name);
        fs::create_dir_all(&dir).expect("create mod folder");
        fs::write(dir.join("manifest.json"), manifest).expect("write manifest");

        let found = parse_manifest_for_discovery(&dir, &root);
        if let Err(e) = fs::remove_dir_all(&root) {
            eprintln!("failed to remove temp dir {:?}: {}", root, e);
        }
        found
    }

    #[test]
    fn scenery_manifest_is_discovered_as_scenery() {
        let found = discover_manifest("scenery-ksfo", r#"{"type":"scenery","airport":"KSFO"}"#)
            .expect("mod is discovered");
        assert_eq!(found.mod_type, "scenery");
        assert_eq!(found.id, "mods/scenery-ksfo");
    }

    #[test]
    fn unknown_mod_type_is_refused_naming_the_two_types() {
        let refused = discover_manifest("boat", r#"{"type":"boat"}"#);
        assert_eq!(
            refused.err().as_deref(),
            Some("Invalid mod type: 'boat'. Must be 'aircraft' or 'scenery'")
        );
    }

    /// Writes `manifest` into a new folder at `parts` under `root`, and returns the folder.
    fn place_manifest(root: &Path, parts: &str, manifest: &str) -> PathBuf {
        let dir = parts
            .split('/')
            .fold(root.to_path_buf(), |dir, part| dir.join(part));
        fs::create_dir_all(&dir).expect("create folder");
        fs::write(dir.join("manifest.json"), manifest).expect("write manifest");
        dir
    }

    fn ids(found: &[DiscoveredMod]) -> Vec<&str> {
        found.iter().map(|found| found.id.as_str()).collect()
    }

    const KSFO_MANIFEST: &str = r#"{"type":"scenery","airport":"KSFO"}"#;
    const KOAK_MANIFEST: &str = r#"{"type":"scenery","airport":"KOAK"}"#;

    #[test]
    fn official_id_has_no_version_and_path_has_it() {
        let dir = TempDir::new("mods-official-id");
        let (mods, store) = (dir.0.join("no-mods"), dir.0.join("store"));
        for version in ["1.9.0", "1.10.0"] {
            let folder = place_manifest(&store, &format!("files/KSFO/{version}"), KSFO_MANIFEST);
            let found = discover_mods_in(&mods, &store).expect("mods are discovered");
            assert_eq!(ids(&found), ["mods/.official/ksfo"]);
            assert_eq!(found[0].mods_path, format!("mods/.official/KSFO/{version}"));
            assert_eq!(found[0].path, normalize_path_string(&folder));
            assert_eq!(found[0].mod_type, "scenery");
            assert!(!found[0].is_git_repo && found[0].repo_name.is_none());
        }
    }

    #[test]
    fn official_manifest_for_another_airport_is_no_mod() {
        let dir = TempDir::new("mods-official-other");
        let (mods, store) = (dir.0.join("mods"), dir.0.join("store"));
        place_manifest(&store, "files/KSFO/1.3.0", KSFO_MANIFEST);
        place_manifest(&store, "files/KLAX/1.3.0", KOAK_MANIFEST);
        place_manifest(
            &store,
            "files/KDEN/1.3.0",
            r#"{"type":"tower","airport":"KDEN"}"#,
        );
        place_manifest(&store, "files/KSJC/1.3.0", r#"{"airport":"KSJC"}"#);
        place_manifest(&store, "files/KSEA/1.3.0", r#"{"type":"scenery"}"#);
        place_manifest(&store, "files/KBOS/1.3.0", "not json");
        let found = discover_mods_in(&mods, &store).expect("mods are discovered");
        assert_eq!(ids(&found), ["mods/.official/ksfo"]);
    }

    #[test]
    fn an_unreadable_store_keeps_the_users_mods() {
        let dir = TempDir::new("mods-official-unreadable");
        let mods = dir.0.join("mods");
        place_manifest(&mods, "aircraft/B738", r#"{"type":"aircraft"}"#);
        // The OS takes no path with a NUL, so reading this store is an I/O error on every platform.
        let store = dir.0.join("bad\0store");
        let found = discover_mods_in(&mods, &store).expect("mods are discovered");
        assert_eq!(ids(&found), ["mods/aircraft/b738"]);
    }

    #[test]
    fn only_the_store_marks_a_mod_official() {
        let dir = TempDir::new("mods-official-mark");
        let (mods, store) = (dir.0.join("mods"), dir.0.join("store"));
        place_manifest(&mods, "tc3d-scenery/koak", KOAK_MANIFEST);
        place_manifest(&store, "files/KSFO/1.3.0", KSFO_MANIFEST);
        let found = discover_mods_in(&mods, &store).expect("mods are discovered");
        let marks: Vec<_> = found
            .iter()
            .map(|found| (found.id.as_str(), found.official))
            .collect();
        assert_eq!(
            marks,
            [
                ("mods/tc3d-scenery/koak", false),
                ("mods/.official/ksfo", true)
            ]
        );
        let json = serde_json::to_value(&found).expect("serialise");
        assert_eq!(json[0]["official"], false);
        assert_eq!(json[1]["official"], true);
    }

    #[test]
    fn official_folder_in_mods_is_not_discovered() {
        let dir = TempDir::new("mods-official-folder");
        let (mods, store) = (dir.0.join("mods"), dir.0.join("no-store"));
        place_manifest(&mods, ".official/KSFO/1.3.0", KSFO_MANIFEST);
        place_manifest(&mods, "own/koak", KOAK_MANIFEST);
        let found = discover_mods_in(&mods, &store).expect("mods are discovered");
        assert_eq!(ids(&found), ["mods/own/koak"]);
    }

    #[test]
    fn mods_path_refuses_the_root_and_folders_outside_it() {
        let root = PathBuf::from("host").join("mods");
        assert_eq!(mods_relative_path(&root, &root), None);
        let outside = PathBuf::from("elsewhere").join("aircraft").join("B738");
        assert_eq!(mods_relative_path(&outside, &root), None);
    }
}
