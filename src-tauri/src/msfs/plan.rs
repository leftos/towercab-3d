//! Deciding which aircraft folders of a package must be scanned again.

use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::path::Path;

use crate::msfs::cache::FolderFingerprint;
use crate::msfs::listing::FolderScanRecords;
use crate::msfs::SourceModelInfo;

/// What a listing run must do with the cached index, decided from the folder fingerprints
pub(super) enum IndexPlan {
    /// No folder changed: the cached models are returned as they are
    Reuse,
    /// No usable cache, or a folder was added or removed: scan every folder
    Full,
    /// Only folders present in both changed: re-index the dirty set
    Partial { changed: BTreeSet<String> },
}

/// Decide what a listing run must do from the cached and current folder fingerprints and Airplanes
/// folder modification times
pub(super) fn plan_index(
    cached: &BTreeMap<String, FolderFingerprint>,
    cached_airplanes_mtime_ns: u64,
    current_airplanes_mtime_ns: u64,
    current: &BTreeMap<String, FolderFingerprint>,
) -> IndexPlan {
    if cached_airplanes_mtime_ns != current_airplanes_mtime_ns || cached.keys().ne(current.keys()) {
        return IndexPlan::Full;
    }
    let changed: BTreeSet<String> = current
        .iter()
        .filter(|(name, fingerprint)| {
            cached
                .get(name.as_str())
                .is_some_and(|stored| !stored.matches(fingerprint))
        })
        .map(|(name, _)| name.clone())
        .collect();
    if changed.is_empty() {
        IndexPlan::Reuse
    } else {
        IndexPlan::Partial { changed }
    }
}

/// The cached index a partial scan reuses, and which folders' fingerprints changed
pub(super) struct PartialScan<'a> {
    pub(super) cached_folders: &'a BTreeMap<String, FolderFingerprint>,
    pub(super) changed: &'a BTreeSet<String>,
    pub(super) stored_models: &'a [SourceModelInfo],
}

/// The folders a partial scan re-indexes: the changed ones, folders of a changed aircraft type,
/// folders whose stored models borrow a path from a changed folder, and folders that name one
pub(super) fn dirty_folders(
    cached_folders: &BTreeMap<String, FolderFingerprint>,
    present_types: &BTreeMap<String, String>,
    changed: &BTreeSet<String>,
    stored_models: &[SourceModelInfo],
) -> BTreeSet<String> {
    let changed_types = changed_types(cached_folders, present_types, changed);
    let mut dirty = changed.clone();
    for name in present_types.keys() {
        if folder_has_changed_type(cached_folders, present_types, name, &changed_types) {
            dirty.insert(name.clone());
        }
    }
    dirty.extend(borrowing_folders(stored_models, changed));
    dirty.extend(naming_folders(cached_folders, changed));
    dirty
}

/// Folders whose stored record names one of the changed folders
fn naming_folders(
    cached_folders: &BTreeMap<String, FolderFingerprint>,
    changed: &BTreeSet<String>,
) -> BTreeSet<String> {
    cached_folders
        .iter()
        .filter(|(_, fingerprint)| {
            fingerprint.referenced_folders.iter().any(|reference| {
                changed
                    .iter()
                    .any(|name| name.eq_ignore_ascii_case(reference))
            })
        })
        .map(|(name, _)| name.clone())
        .collect()
}

/// The stored and present aircraft types of the changed folders
fn changed_types(
    cached_folders: &BTreeMap<String, FolderFingerprint>,
    present_types: &BTreeMap<String, String>,
    changed: &BTreeSet<String>,
) -> HashSet<String> {
    let mut types = HashSet::new();
    for name in changed {
        if let Some(stored) = cached_folders.get(name) {
            types.insert(stored.aircraft_type.clone());
        }
        if let Some(present) = present_types.get(name) {
            types.insert(present.clone());
        }
    }
    types
}

/// Whether the folder's stored or present aircraft type is one of the changed types
fn folder_has_changed_type(
    cached_folders: &BTreeMap<String, FolderFingerprint>,
    present_types: &BTreeMap<String, String>,
    name: &str,
    changed_types: &HashSet<String>,
) -> bool {
    let stored_matches = cached_folders
        .get(name)
        .is_some_and(|fingerprint| changed_types.contains(&fingerprint.aircraft_type));
    let present_matches = present_types
        .get(name)
        .is_some_and(|aircraft_type| changed_types.contains(aircraft_type));
    stored_matches || present_matches
}

/// Folders with a stored model whose glTF or a texture directory names a changed folder
pub(super) fn borrowing_folders(
    stored_models: &[SourceModelInfo],
    changed: &BTreeSet<String>,
) -> BTreeSet<String> {
    stored_models
        .iter()
        .filter(|model| {
            path_mentions_folder(&model.gltf_path, changed)
                || model
                    .texture_dirs
                    .iter()
                    .any(|dir| path_mentions_folder(dir, changed))
        })
        .map(|model| model.folder_name.clone())
        .collect()
}

/// Whether any path component of `path` equals one of the folder names, ignoring case
fn path_mentions_folder(path: &str, folder_names: &BTreeSet<String>) -> bool {
    Path::new(path).components().any(|component| {
        let name = component.as_os_str().to_string_lossy();
        folder_names
            .iter()
            .any(|folder| name.eq_ignore_ascii_case(folder))
    })
}

/// Fill each stored folder record with its aircraft type and the folder names it references;
/// a folder whose aircraft.cfg could not be read is stored without a cfg fingerprint and one with
/// another part that could not be read is marked, so the next listing sees the folder as changed
pub(super) fn stored_folder_fingerprints(
    mut fingerprints: BTreeMap<String, FolderFingerprint>,
    records: &FolderScanRecords,
) -> BTreeMap<String, FolderFingerprint> {
    for (name, fingerprint) in fingerprints.iter_mut() {
        if let Some(aircraft_type) = records.aircraft_types.get(name) {
            fingerprint.aircraft_type = aircraft_type.clone();
        }
        if let Some(references) = records.referenced_folders.get(name) {
            fingerprint.referenced_folders = references.clone();
        }
        fingerprint.empty_texture_folders = records
            .empty_texture_folders
            .get(name)
            .cloned()
            .unwrap_or_default();
        let cfg_unreadable = records.unreadable_cfgs.contains(name)
            || (records.missing_cfgs.contains(name) && fingerprint.cfg_size.is_some());
        if cfg_unreadable {
            fingerprint.cfg_mtime_ns = None;
            fingerprint.cfg_size = None;
        }
        if records.incomplete_folders.contains(name) {
            fingerprint.incomplete = true;
        }
    }
    fingerprints
}
