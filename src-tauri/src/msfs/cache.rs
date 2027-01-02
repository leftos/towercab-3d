//! The model index cache file and the fingerprints that say when a folder changed.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::msfs::fs_paths::sorted_aircraft_folders;
use crate::msfs::SourceModelInfo;
use crate::normalize_path_string;

// =============================================================================
// MODEL INDEX CACHING
// =============================================================================

/// Cached model index with the package it describes and a fingerprint per aircraft folder
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct ModelIndexCache {
    /// Version number for cache format - bump to invalidate old caches
    pub(super) version: u32,
    /// Canonical package path the index was built from; a cache for another package is not used
    #[serde(default)]
    pub(super) package_path: String,
    /// The package path as the listing was asked for it, which can differ from the canonical one:
    /// a mapped network drive's canonical path cannot be worked out while the drive is away. Empty
    /// in a file that lacks it
    #[serde(default)]
    pub(super) spelled_path: String,
    /// Airplanes folder modification time in nanoseconds since the Unix epoch; a version 11 cache
    /// has none and reads as 0, which differs from any real folder
    #[serde(default)]
    pub(super) airplanes_mtime_ns: u64,
    /// Fingerprints of the aircraft folders, keyed by folder name
    #[serde(default)]
    pub(super) folders: BTreeMap<String, FolderFingerprint>,
    /// The cached model list
    pub(super) models: Vec<SourceModelInfo>,
}

impl ModelIndexCache {
    /// Whether this is the index of the package the settings spell `spelled_path`: by the spelled
    /// path it was listed under, or by its canonical one in a file that lacks the spelled path
    pub(super) fn was_listed_as(&self, spelled_path: &str) -> bool {
        let known_as = if self.spelled_path.is_empty() {
            &self.package_path
        } else {
            &self.spelled_path
        };
        known_as == spelled_path
    }
}

/// What identifies the files of one aircraft folder that affect its indexed liveries
#[derive(Debug, Clone, Serialize, Deserialize)]
pub(super) struct FolderFingerprint {
    /// Folder modification time in nanoseconds since the Unix epoch
    pub(super) folder_mtime_ns: u64,
    /// aircraft.cfg modification time in nanoseconds since the Unix epoch, None without a cfg
    pub(super) cfg_mtime_ns: Option<u64>,
    /// aircraft.cfg size in bytes, None without a cfg
    pub(super) cfg_size: Option<u64>,
    /// Aircraft type read during the scan, recorded for type dirty checks and never compared
    pub(super) aircraft_type: String,
    /// Other aircraft folders the folder's cfg and model.cfg references name, for dirty checks
    pub(super) referenced_folders: BTreeSet<String>,
    /// Whether a part of the folder could not be read, so the next listing re-reads the folder
    pub(super) incomplete: bool,
    /// Texture folders that held no picture: lower-case name and modification time
    pub(super) empty_texture_folders: BTreeMap<String, u64>,
}

impl FolderFingerprint {
    /// Whether the folder's files are unchanged; the aircraft type is recorded only, never compared
    pub(super) fn matches(&self, other: &FolderFingerprint) -> bool {
        self.folder_mtime_ns == other.folder_mtime_ns
            && self.cfg_mtime_ns == other.cfg_mtime_ns
            && self.cfg_size == other.cfg_size
            && self.incomplete == other.incomplete
            && self.empty_texture_folders == other.empty_texture_folders
    }
}

/// Bump when the cache format or the indexed contents change.
/// v15: a livery without paint of its own is left out.
pub(super) const MODEL_CACHE_VERSION: u32 = 15;

/// Distinguishes the temp file of each save, so two saves in one process never share one
static CACHE_SAVE_COUNTER: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// A path's modification time in nanoseconds since the Unix epoch, logging a read failure
fn mtime_ns(metadata: &fs::Metadata, path: &Path) -> Option<u64> {
    let modified = match metadata.modified() {
        Ok(time) => time,
        Err(e) => {
            tracing::warn!(
                "[MSFSDetection] Cannot read modification time of {}: {}",
                path.display(),
                e
            );
            return None;
        }
    };
    match modified.duration_since(std::time::UNIX_EPOCH) {
        Ok(duration) => match u64::try_from(duration.as_nanos()) {
            Ok(nanos) => Some(nanos),
            Err(_) => {
                tracing::warn!(
                    "[MSFSDetection] Modification time of {} is out of range",
                    path.display()
                );
                None
            }
        },
        Err(e) => {
            tracing::warn!(
                "[MSFSDetection] Modification time of {} precedes the Unix epoch: {}",
                path.display(),
                e
            );
            None
        }
    }
}

/// The modification time and size of an aircraft.cfg, or None fields when there is none
fn fingerprint_cfg(cfg_path: &Path) -> (Option<u64>, Option<u64>) {
    let metadata = match fs::metadata(cfg_path) {
        Ok(metadata) => metadata,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return (None, None),
        Err(e) => {
            tracing::warn!(
                "[MSFSDetection] Cannot read metadata of {}: {}",
                cfg_path.display(),
                e
            );
            return (None, None);
        }
    };
    (mtime_ns(&metadata, cfg_path), Some(metadata.len()))
}

/// A directory's modification time in nanoseconds since the Unix epoch, 0 with a warning when it
/// cannot be read
pub(super) fn dir_mtime_ns(dir: &Path) -> u64 {
    match fs::metadata(dir) {
        Ok(metadata) => mtime_ns(&metadata, dir).unwrap_or(0),
        Err(e) => {
            tracing::warn!(
                "[MSFSDetection] Cannot read metadata of {}: {}",
                dir.display(),
                e
            );
            0
        }
    }
}

/// One aircraft folder's fingerprint, with the aircraft type left for the scan to fill in
fn fingerprint_folder(dir: &Path) -> FolderFingerprint {
    let folder_mtime_ns = dir_mtime_ns(dir);
    let (cfg_mtime_ns, cfg_size) = fingerprint_cfg(&dir.join("aircraft.cfg"));
    FolderFingerprint {
        folder_mtime_ns,
        cfg_mtime_ns,
        cfg_size,
        aircraft_type: String::new(),
        referenced_folders: BTreeSet::new(),
        incomplete: false,
        empty_texture_folders: BTreeMap::new(),
    }
}

/// Fingerprints of the package's aircraft folders by name, taken before anything is read
pub(super) fn fingerprint_folders(
    package: &Path,
    folder_prefix: &str,
) -> std::io::Result<BTreeMap<String, FolderFingerprint>> {
    let airplanes = package.join("SimObjects").join("Airplanes");
    Ok(sorted_aircraft_folders(&airplanes, folder_prefix)?
        .into_iter()
        .map(|dir| {
            let name = dir
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            (name, fingerprint_folder(&dir))
        })
        .collect())
}

/// Look again at the times of the texture folders the cached records found without a picture, and
/// record them in the current fingerprints; a folder that is gone gets no entry
pub(super) fn recheck_empty_texture_folders(
    current: &mut BTreeMap<String, FolderFingerprint>,
    cached: &BTreeMap<String, FolderFingerprint>,
    airplanes: &Path,
) {
    for (folder, record) in cached {
        if record.empty_texture_folders.is_empty() {
            continue;
        }
        let Some(fingerprint) = current.get_mut(folder) else {
            continue;
        };
        fingerprint.empty_texture_folders =
            texture_folder_times(&airplanes.join(folder), &record.empty_texture_folders);
    }
}

/// The modification times of the aircraft folder's texture folders whose lower-case name is in
/// `names`
fn texture_folder_times(aircraft: &Path, names: &BTreeMap<String, u64>) -> BTreeMap<String, u64> {
    let entries = match fs::read_dir(aircraft) {
        Ok(entries) => entries,
        Err(e) => {
            tracing::warn!("[MSFSDetection] Cannot list {}: {}", aircraft.display(), e);
            return BTreeMap::new();
        }
    };
    let mut times = BTreeMap::new();
    for entry in entries {
        match entry {
            Ok(entry) => {
                let name = entry.file_name().to_string_lossy().to_lowercase();
                if names.contains_key(&name) {
                    times.insert(name, dir_mtime_ns(&entry.path()));
                }
            }
            Err(e) => {
                tracing::warn!("[MSFSDetection] Cannot list {}: {}", aircraft.display(), e);
            }
        }
    }
    times
}

/// Get the cache file path for a model source
/// cache_dir should be the app data directory (e.g., %APPDATA%/com.towercab.viewer)
pub(super) fn get_cache_path(cache_dir: &std::path::Path, source: &str) -> PathBuf {
    cache_dir.join(format!("{}_model_cache.json", source))
}

/// The package path recorded in the cache, canonical so two spellings of one folder compare equal
pub(super) fn cache_package_path(package: &Path) -> String {
    match package.canonicalize() {
        Ok(canonical) => normalize_path_string(&canonical),
        Err(e) => {
            tracing::warn!(
                "[MSFSDetection] Cannot canonicalize package path {}, using it as given: {}",
                package.display(),
                e
            );
            normalize_path_string(package)
        }
    }
}

/// Parse a model index cache file of any version
fn parse_model_index_cache(content: &str) -> Result<ModelIndexCache, serde_json::Error> {
    serde_json::from_str(content)
}

/// Load a source's model index cache file: None when there is none, it cannot be parsed or it has
/// another version, an error when it could not be read
pub(super) fn load_model_cache(
    cache_dir: &Path,
    source: &str,
) -> std::io::Result<Option<ModelIndexCache>> {
    let cache_path = get_cache_path(cache_dir, source);
    let content = match fs::read_to_string(&cache_path) {
        Ok(content) => content,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        // A file that is not UTF-8 is corrupt, and reading it again gives the same answer
        Err(e) if e.kind() == std::io::ErrorKind::InvalidData => {
            tracing::warn!(
                "[MSFSDetection] {} cache {} is not text: {}",
                source,
                cache_path.display(),
                e
            );
            return Ok(None);
        }
        Err(e) => return Err(e),
    };
    match parse_model_index_cache(&content) {
        Ok(cache) if cache.version == MODEL_CACHE_VERSION => Ok(Some(cache)),
        Ok(cache) => {
            tracing::info!(
                "[MSFSDetection] {} cache version mismatch (have {}, need {}), will rebuild",
                source,
                cache.version,
                MODEL_CACHE_VERSION
            );
            Ok(None)
        }
        Err(e) => {
            tracing::warn!(
                "[MSFSDetection] Cannot parse {} cache {}: {}",
                source,
                cache_path.display(),
                e
            );
            Ok(None)
        }
    }
}

/// Save the model index cache, replacing any existing one atomically
pub(super) fn save_model_cache(cache_dir: &Path, source: &str, cache: &ModelIndexCache) {
    if let Err(e) = fs::create_dir_all(cache_dir) {
        tracing::warn!(
            "[MSFSDetection] Failed to create cache directory {}: {}",
            cache_dir.display(),
            e
        );
        return;
    }
    let cache_path = get_cache_path(cache_dir, source);
    let content = match serde_json::to_string(cache) {
        Ok(content) => content,
        Err(e) => {
            tracing::warn!(
                "[MSFSDetection] Failed to serialize {} cache {}: {}",
                source,
                cache_path.display(),
                e
            );
            return;
        }
    };
    // Write beside the cache file, then rename into place, so a reader never
    // sees a half-written index
    let serial = CACHE_SAVE_COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let temp_path = cache_dir.join(format!(
        "{}_model_cache.json.{}.{}.tmp",
        source,
        std::process::id(),
        serial
    ));
    if let Err(e) = fs::write(&temp_path, content) {
        tracing::warn!(
            "[MSFSDetection] Failed to write {} cache {}: {}",
            source,
            temp_path.display(),
            e
        );
        remove_temp_cache(&temp_path);
        return;
    }
    if let Err(e) = fs::rename(&temp_path, &cache_path) {
        tracing::warn!(
            "[MSFSDetection] Failed to replace {} cache {} with {}: {}",
            source,
            cache_path.display(),
            temp_path.display(),
            e
        );
        remove_temp_cache(&temp_path);
        return;
    }
    tracing::info!(
        "[MSFSDetection] Saved {} models to {} cache",
        cache.models.len(),
        source
    );
}

/// Remove a temp cache file after a failed save, logging a failure to remove it
fn remove_temp_cache(temp_path: &Path) {
    if let Err(e) = fs::remove_file(temp_path) {
        tracing::warn!(
            "[MSFSDetection] Failed to remove temp cache file {}: {}",
            temp_path.display(),
            e
        );
    }
}
