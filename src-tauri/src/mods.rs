//! Mod system for loading custom aircraft and tower models.
//!
//! This module handles:
//! - Finding and listing mod directories (supports recursive discovery for git repos)
//! - Reading mod manifests (manifest.json)
//! - Listing VMR files in the mods directory

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

pub mod tower_positions;

use crate::normalize_path_string;
use crate::scenery::{installed_all, store_root, InstalledScenery, OFFICIAL_FOLDER};

/// Why a `manifest.json` gives no mod. A code and no message, so that no host path leaves with it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ManifestProblem {
    /// It could not be read, or is not UTF-8 text
    Unreadable,
    ByteOrderMark,
    InvalidJson,
    /// Its `type` is none the app knows, or is not text
    UnknownType,
    /// It has no `type`, and fields that only a mod's manifest has
    MissingType,
}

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
    /// Detected mod type: "aircraft", "tower" or "scenery", or "unknown" with a `problem`
    pub mod_type: String,
    /// What is wrong with the manifest of a mod of an unknown type; `None` for every other mod
    pub problem: Option<ManifestProblem>,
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
fn discover_mods_in(mods_root: &Path, store_root: &Path) -> Result<Vec<DiscoveredMod>, String> {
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
    let manifest = read_manifest(&scenery.folder).map_err(|e| e.message)?;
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
        problem: None,
        is_git_repo: false,
        repo_name: None,
        official: true,
    })
}

/// The mods in the mods folder, by path; none when there is no such folder.
fn discover_user_mods(mods_root: &Path) -> Result<Vec<DiscoveredMod>, String> {
    let mut discovered = Vec::new();
    discover_mods_recursive(mods_root, mods_root, false, &mut discovered)?;

    // Sort by path for consistent ordering
    discovered.sort_by(|a, b| a.path.cmp(&b.path));

    Ok(discovered)
}

/// Recursively search for manifest.json files; `is_inside_mod` says that `dir` or a folder above it was listed
fn discover_mods_recursive(
    dir: &Path,
    mods_root: &Path,
    is_inside_mod: bool,
    discovered: &mut Vec<DiscoveredMod>,
) -> Result<(), String> {
    let entries = match fs::read_dir(dir) {
        Ok(e) => e,
        Err(_) => return Ok(()), // Skip directories we can't read
    };

    for entry in entries.flatten() {
        let path = entry.path();

        if is_skipped_folder(&path) || !path.is_dir() {
            continue;
        }
        let found = if path.join("manifest.json").exists() {
            discover_mod(&path, mods_root, is_inside_mod)
        } else {
            None
        };
        let is_listed = found.is_some();
        discovered.extend(found);
        discover_mods_recursive(&path, mods_root, is_inside_mod || is_listed, discovered)?;
    }

    Ok(())
}

/// Hidden folders (like .git), and tower-positions, which holds position files and no mod
fn is_skipped_folder(path: &Path) -> bool {
    path.file_name()
        .and_then(|name| name.to_str())
        .is_some_and(|name| name.starts_with('.') || name == "tower-positions")
}

/// A manifest that gives no mod: what is wrong with it, and the words for the log
#[derive(Debug)]
struct ManifestError {
    /// `None` when the file is not a mod's manifest at all, a web page's for example
    problem: Option<ManifestProblem>,
    message: String,
}

impl ManifestError {
    fn new(problem: ManifestProblem, message: String) -> Self {
        Self {
            problem: Some(problem),
            message,
        }
    }
}

/// Read the manifest.json of a mod folder as JSON
fn read_manifest(mod_dir: &Path) -> Result<serde_json::Value, ManifestError> {
    let content = fs::read_to_string(mod_dir.join("manifest.json")).map_err(|e| {
        ManifestError::new(
            ManifestProblem::Unreadable,
            format!("Failed to read manifest: {}", e),
        )
    })?;
    if content.starts_with('\u{feff}') {
        return Err(ManifestError::new(
            ManifestProblem::ByteOrderMark,
            "Failed to parse manifest: it starts with a byte order mark".to_string(),
        ));
    }
    serde_json::from_str(&content).map_err(|e| {
        ManifestError::new(
            ManifestProblem::InvalidJson,
            format!("Failed to parse manifest: {}", e),
        )
    })
}

/// The mod type a folder's manifest.json gives: its `type`, else what its aircraftTypes or airports field tells
/// (never scenery)
fn parse_manifest_for_discovery(mod_dir: &Path) -> Result<&'static str, ManifestError> {
    let manifest = read_manifest(mod_dir)?;
    if let Some(type_field) = manifest.get("type") {
        return match type_field.as_str() {
            Some("aircraft") => Ok("aircraft"),
            // An old tower mod, which the app lists under Errors
            Some("tower") => Ok("tower"),
            Some("scenery") => Ok("scenery"),
            other => Err(ManifestError::new(
                ManifestProblem::UnknownType,
                format!(
                    "Invalid mod type: '{}'. Must be 'aircraft' or 'scenery'",
                    other.map_or_else(|| type_field.to_string(), str::to_string)
                ),
            )),
        };
    }
    if manifest.get("aircraftTypes").is_some() {
        return Ok("aircraft");
    }
    if manifest.get("airports").is_some() {
        return Ok("tower");
    }
    let has_mod_field = ["models", "airport", "modelFile"]
        .iter()
        .any(|field| manifest.get(field).is_some());
    Err(ManifestError {
        problem: has_mod_field.then_some(ManifestProblem::MissingType),
        message:
            "Unknown mod type: missing 'type' field and no aircraftTypes or airports field found"
                .to_string(),
    })
}

/// The mod a folder with a manifest.json is, or `None`. A bad manifest gives an entry with its problem, unless the
/// folder is inside that of another mod, where a manifest need not be a mod's.
fn discover_mod(mod_dir: &Path, mods_root: &Path, is_inside_mod: bool) -> Option<DiscoveredMod> {
    let (mod_type, problem) = match parse_manifest_for_discovery(mod_dir) {
        Ok(mod_type) => (mod_type, None),
        Err(_) if is_inside_mod => return None,
        Err(e) => {
            let problem = e.problem?;
            tracing::warn!("[Mods] Bad manifest in {:?}: {}", mod_dir, e.message);
            ("unknown", Some(problem))
        }
    };
    let Some(mods_path) = mods_relative_path(mod_dir, mods_root) else {
        tracing::warn!("[Mods] Ignoring {:?}: its name is not plain UTF-8", mod_dir);
        return None;
    };
    let (is_git_repo, repo_name) = find_git_repo_info(mod_dir, mods_root);

    Some(DiscoveredMod {
        id: mods_path.to_lowercase(),
        path: normalize_path_string(mod_dir),
        mods_path,
        mod_type: mod_type.to_string(),
        problem,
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

        let found = discover_mod(&dir, &root, false);
        if let Err(e) = fs::remove_dir_all(&root) {
            eprintln!("failed to remove temp dir {:?}: {}", root, e);
        }
        let found = found.expect("mod is discovered");
        assert_eq!(found.mods_path, "mods/Aircraft/B738");
        assert_eq!(found.id, "mods/aircraft/b738");
    }

    #[test]
    fn scenery_manifest_is_discovered_as_scenery() {
        let root = TempDir::new("mods-scenery");
        let dir = place_manifest(&root.0, "scenery-ksfo", KSFO_MANIFEST);
        let found = discover_mod(&dir, &root.0, false).expect("mod is discovered");
        assert_eq!(found.mod_type, "scenery");
        assert_eq!(found.id, "mods/scenery-ksfo");
    }

    #[test]
    fn unknown_mod_type_is_refused_naming_the_two_types() {
        let root = TempDir::new("mods-boat");
        let dir = place_manifest(&root.0, "boat", r#"{"type":"boat"}"#);
        let refused = parse_manifest_for_discovery(&dir);
        assert_eq!(
            refused.err().map(|e| e.message).as_deref(),
            Some("Invalid mod type: 'boat'. Must be 'aircraft' or 'scenery'")
        );
    }

    /// Writes `manifest` into a new folder at `parts` under `root`, and returns the folder.
    fn place_manifest(root: &Path, parts: &str, manifest: impl AsRef<[u8]>) -> PathBuf {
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

    /// The id, type and problem of every mod found with each of `manifests` in its folder.
    fn found_with(manifests: &[(&str, &[u8])]) -> Vec<(String, String, Option<ManifestProblem>)> {
        let dir = TempDir::new("mods-manifest-problem");
        let (mods, store) = (dir.0.join("mods"), dir.0.join("no-store"));
        for (parts, manifest) in manifests {
            place_manifest(&mods, parts, manifest);
        }
        discover_mods_in(&mods, &store)
            .expect("mods are discovered")
            .into_iter()
            .map(|found| (found.id, found.mod_type, found.problem))
            .collect()
    }

    fn assert_problem(manifest: &[u8], problem: ManifestProblem) {
        let expected = (
            "mods/ksfo".to_string(),
            "unknown".to_string(),
            Some(problem),
        );
        assert_eq!(found_with(&[("KSFO", manifest)]), [expected]);
    }

    fn assert_good(manifest: &[u8], mod_type: &str) {
        let expected = ("mods/koak".to_string(), mod_type.to_string(), None);
        assert_eq!(found_with(&[("KOAK", manifest)]), [expected]);
    }

    #[test]
    fn a_manifest_cut_short_is_invalid_json() {
        assert_problem(br#"{"type":"scenery","#, ManifestProblem::InvalidJson);
    }

    #[test]
    fn a_good_manifest_after_a_byte_order_mark_has_that_problem() {
        let manifest = format!("\u{feff}{KSFO_MANIFEST}");
        assert_problem(manifest.as_bytes(), ManifestProblem::ByteOrderMark);
    }

    #[test]
    fn a_manifest_that_is_not_utf8_is_unreadable() {
        assert_problem(b"{\"type\":\"\xff\"}", ManifestProblem::Unreadable);
    }

    #[test]
    fn a_type_the_app_does_not_know_is_unknown_also_when_it_is_no_text() {
        assert_problem(br#"{"type":"boat"}"#, ManifestProblem::UnknownType);
        assert_problem(br#"{"type":5,"models":[]}"#, ManifestProblem::UnknownType);
    }

    #[test]
    fn a_manifest_with_mod_fields_and_no_type_misses_its_type() {
        assert_problem(
            br#"{"airport":"KSFO","models":[]}"#,
            ManifestProblem::MissingType,
        );
    }

    #[test]
    fn json_that_is_no_mod_manifest_is_not_listed() {
        for manifest in [&br#"{"name":"x","icons":[]}"#[..], b"[]", br#""x""#] {
            assert_eq!(found_with(&[("page", manifest)]), []);
        }
    }

    #[test]
    fn a_bad_manifest_inside_a_mod_is_not_listed() {
        let found = found_with(&[("a", KSFO_MANIFEST.as_bytes()), ("a/b", b"not json")]);
        assert_eq!(found, [("mods/a".to_string(), "scenery".to_string(), None)]);
    }

    #[test]
    fn a_bad_manifest_below_one_that_is_no_mods_is_listed() {
        let page = br#"{"name":"x","icons":[]}"#;
        let found = found_with(&[("a", page), ("a/b", b"not json")]);
        let problem = Some(ManifestProblem::InvalidJson);
        assert_eq!(
            found,
            [("mods/a/b".to_string(), "unknown".to_string(), problem)]
        );
    }

    #[test]
    fn a_bad_manifest_below_another_bad_one_is_not_listed() {
        let found = found_with(&[("a", b"not json"), ("a/b", b"not json")]);
        let problem = Some(ManifestProblem::InvalidJson);
        assert_eq!(
            found,
            [("mods/a".to_string(), "unknown".to_string(), problem)]
        );
    }

    #[test]
    fn a_bad_manifest_in_a_repository_carries_its_name() {
        let dir = TempDir::new("mods-bad-in-repo");
        let (mods, store) = (dir.0.join("mods"), dir.0.join("no-store"));
        place_manifest(&mods, "repo/scenery/KSFO", "not json");
        fs::create_dir_all(mods.join("repo/.git")).expect("create git folder");
        let found = discover_mods_in(&mods, &store).expect("mods are discovered");
        assert_eq!(ids(&found), ["mods/repo/scenery/ksfo"]);
        assert_eq!(found[0].problem, Some(ManifestProblem::InvalidJson));
        assert_eq!(found[0].repo_name.as_deref(), Some("repo"));
    }

    #[test]
    fn a_manifest_without_a_type_goes_by_its_airports_or_aircraft_types() {
        assert_good(br#"{"airports":["KOAK"]}"#, "tower");
        assert_good(br#"{"aircraftTypes":["B738"]}"#, "aircraft");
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
