//! Listing and finding converted models in the cache folder.

use std::fs;
use std::path::Path;

use crate::msfs::CachedGlbInfo;
use crate::msfs::glb::{check_glb_length, is_accepted_glb, read_glb_extras, GlbDefect};
use crate::normalize_path_string;

/// List the cached GLBs in a folder, one entry per readable `*.glb` file
pub(crate) fn scan_cache_dir_sync(
    cache_dir: &std::path::Path,
) -> Result<Vec<CachedGlbInfo>, String> {
    let entries = fs::read_dir(cache_dir).map_err(|e| {
        format!(
            "Failed to read cache directory {}: {}",
            cache_dir.display(),
            e
        )
    })?;

    let mut cached_models = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(ext) = path.extension() else {
            continue;
        };
        if !ext.eq_ignore_ascii_case("glb") {
            continue;
        }
        let file_size = entry.metadata().map(|m| m.len()).unwrap_or(0);
        cached_models.push(cached_glb_info(&path, file_size));
    }

    Ok(cached_models)
}

/// What the scan lists for the GLB at `path`. A GLB that cannot be validated, or whose embedded
/// metadata lacks its source or livery title, is listed without a key or a version, which the app
/// treats as outdated when the file is the converter's: it deletes it and converts the model again.
fn cached_glb_info(path: &Path, file_size: u64) -> CachedGlbInfo {
    let written = read_glb_extras(path);
    let is_ours = written.is_some();
    let extras = match check_glb_length(path, file_size) {
        Err(GlbDefect::Unreadable) => {
            tracing::warn!(
                "[MSFSDetection] Could not read the GLB header, reconverting: {}",
                path.display()
            );
            None
        }
        Err(GlbDefect::LengthMismatch { declared }) => {
            tracing::warn!(
                "[MSFSDetection] GLB header length {} does not match file size {}, \
                 reconverting: {}",
                declared,
                file_size,
                path.display()
            );
            None
        }
        Ok(()) => written,
    };
    let keyed = extras.and_then(|extras| match (extras.source, extras.livery_title) {
        (Some(source), Some(title)) => {
            Some((format!("{source}_{title}"), extras.converter_version))
        }
        _ => {
            tracing::warn!(
                "[MSFSDetection] GLB embeds no source or livery title, reconverting: {}",
                path.display()
            );
            None
        }
    });
    let (model_key, converter_version) = match keyed {
        Some((key, version)) => (Some(key), version),
        None => (None, None),
    };
    CachedGlbInfo {
        path: normalize_path_string(path),
        model_key,
        file_name: path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default(),
        file_size,
        converter_version,
        is_ours,
    }
}

pub(super) fn find_cached_model_sync(
    cache_dir: &Path,
    source: &str,
    livery_title: &str,
) -> Option<CachedGlbInfo> {
    if !matches!(source, "fsltl" | "aig") {
        return None;
    }
    let path = cache_dir.join(crate::conversion::output_file_name(source, livery_title));
    if !is_accepted_glb(&path) {
        return None;
    }
    let file_size = fs::metadata(&path).ok()?.len();
    let info = cached_glb_info(&path, file_size);
    let wanted = format!("{source}_{livery_title}");
    (info.model_key.as_deref() == Some(wanted.as_str())).then_some(info)
}
