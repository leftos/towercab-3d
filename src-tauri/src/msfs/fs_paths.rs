//! Listing folders and joining the paths config files write.

use std::fs;
use std::path::{Component, Path, PathBuf};

use crate::normalize_path_string;

/// Collect texture directories from a folder
/// Returns directories starting with "texture" or "oci" (case-insensitive), sorted by name case-insensitively
pub(super) fn collect_texture_dirs(dir: &std::path::Path) -> Vec<String> {
    sorted_child_dirs(dir)
        .dirs
        .into_iter()
        .filter(|(name, _)| name.starts_with("texture") || name.starts_with("oci"))
        .map(|(_, path)| normalize_path_string(&path))
        .collect()
}

/// The entry in `dir` named `file_name`, the name matched case-insensitively; NotFound means no
/// entry, any other listing error is returned
pub(super) fn find_child_entry(dir: &Path, file_name: &str) -> std::io::Result<Option<PathBuf>> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(e),
    };
    Ok(entries
        .filter_map(|e| e.ok())
        .find(|e| {
            e.file_name()
                .to_string_lossy()
                .eq_ignore_ascii_case(file_name)
        })
        .map(|e| e.path()))
}

/// The file in `dir` named `file_name`, the name matched case-insensitively
pub(super) fn find_child_file(dir: &Path, file_name: &str) -> Option<PathBuf> {
    find_child_entry(dir, file_name)
        .ok()
        .flatten()
        .filter(|path| path.is_file())
}

/// Join a cfg-relative path (backslash or slash separated) onto `base`, resolving `.` and `..` by name
pub(super) fn join_lexically(base: &Path, relative: &str) -> PathBuf {
    let mut joined = base.to_path_buf();
    for part in relative.split(['\\', '/']) {
        match part {
            "" | "." => {}
            ".." => {
                joined.pop();
            }
            name => joined.push(name),
        }
    }
    joined
}

/// Join a cfg reference onto `base`, resolving `.` and `..` by name and keeping an absolute,
/// rooted or network reference absolute; `..` never climbs past the root
pub(super) fn join_reference(base: &Path, reference: &str) -> PathBuf {
    let joined = base.join(reference.replace('\\', "/"));
    let mut resolved = PathBuf::new();
    for component in joined.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                resolved.pop();
            }
            other => resolved.push(other.as_os_str()),
        }
    }
    resolved
}

/// The child folders found in one listing of an aircraft folder
#[derive(Default)]
pub(super) struct ChildDirs {
    /// Child folders as (lower-case name, path), sorted by name
    pub(super) dirs: Vec<(String, PathBuf)>,
    /// Whether the folder or one of its entries could not be read, so `dirs` may lack some
    pub(super) incomplete: bool,
}

/// Child folders of the aircraft folder `dir`, logging and reporting a listing that failed
pub(super) fn sorted_child_dirs(dir: &Path) -> ChildDirs {
    let mut listing = ChildDirs::default();
    let mut failed = |e: std::io::Error| {
        tracing::warn!(
            "[MSFSDetection] Cannot list aircraft folder {}: {}",
            dir.display(),
            e
        );
        listing.incomplete = true;
    };
    match fs::read_dir(dir) {
        Ok(entries) => {
            for entry in entries {
                match entry {
                    Ok(e) if e.path().is_dir() => listing
                        .dirs
                        .push((e.file_name().to_string_lossy().to_lowercase(), e.path())),
                    Ok(_) => {}
                    Err(e) => failed(e),
                }
            }
        }
        Err(e) => failed(e),
    }
    listing.dirs.sort();
    listing
}

/// Append each of `more` not already in `dirs` (compared case-insensitively, as Windows paths are)
pub(super) fn push_unique(dirs: &mut Vec<String>, more: impl IntoIterator<Item = String>) {
    for dir in more {
        if !dirs.iter().any(|known| known.eq_ignore_ascii_case(&dir)) {
            dirs.push(dir);
        }
    }
}

/// The path the existing `target` resolves to once links are followed, None when that lies outside `root`,
/// which must be resolved itself
pub(super) fn canonical_inside(target: &Path, root: &Path) -> std::io::Result<Option<PathBuf>> {
    let canonical = target.canonicalize()?;
    Ok(canonical.starts_with(root).then_some(canonical))
}

/// Whether two paths name the same existing folder once junctions, symlinks and `..` are resolved.
/// A path that cannot be resolved (it does not exist) never matches.
pub(super) fn same_folder(a: &Path, b: &Path) -> bool {
    match (a.canonicalize(), b.canonicalize()) {
        (Ok(a), Ok(b)) => a == b,
        _ => false,
    }
}

/// Aircraft folders under `airplanes` whose name starts with `folder_prefix`, sorted case-insensitively;
/// a missing or unlistable `airplanes` folder is an error
pub(super) fn sorted_aircraft_folders(airplanes: &Path, folder_prefix: &str) -> std::io::Result<Vec<PathBuf>> {
    let entries = match fs::read_dir(airplanes) {
        Ok(entries) => entries,
        Err(e) => {
            tracing::warn!(
                "[MSFSDetection] Cannot read aircraft folder {}: {}",
                airplanes.display(),
                e
            );
            return Err(e);
        }
    };
    let mut folders: Vec<PathBuf> = entries
        .filter_map(|e| e.ok())
        .filter(|e| e.path().is_dir() && e.file_name().to_string_lossy().starts_with(folder_prefix))
        .map(|e| e.path())
        .collect();
    folders.sort_by_key(|path| path.file_name().map(|n| n.to_string_lossy().to_lowercase()));
    Ok(folders)
}
