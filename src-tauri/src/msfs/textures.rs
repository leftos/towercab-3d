//! The texture folders of a livery, with the fallbacks its texture.cfg names.

use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use crate::msfs::aircraft_cfg::{decode_cfg_bytes, extract_cfg_value_inline};
use crate::msfs::fs_paths::{canonical_inside, find_child_file, join_lexically};
use crate::normalize_path_string;

/// How many `texture.cfg` files deep a fallback chain is followed, the texture folder's own cfg being depth 1
const TEXTURE_CFG_MAX_DEPTH: usize = 4;

/// The fallback texture folders a texture folder's `texture.cfg` names, in search order.
///
/// Each `fallback.N` of the cfg's `[fltsim]` section is resolved relative to the folder holding
/// the cfg, in N order; a fallback folder's own `texture.cfg` is followed depth-first, up to
/// `TEXTURE_CFG_MAX_DEPTH` cfgs deep. A folder already listed (or the start folder) is skipped,
/// and a fallback that does not exist or lies outside the package is dropped with a warning.
///
/// Args:
///     texture_dir: The texture folder whose `texture.cfg` (any case) starts the chain.
///     package_root: The canonical MSFS package root, the folder holding `SimObjects/Airplanes`.
///
/// Returns:
///     The fallback folders as joined paths (`..` resolved lexically), the start folder excluded.
pub(super) fn texture_cfg_fallbacks(texture_dir: &Path, package_root: &Path) -> Vec<PathBuf> {
    let mut visited: HashSet<PathBuf> = texture_dir.canonicalize().into_iter().collect();
    let mut fallbacks = Vec::new();
    push_texture_cfg_fallbacks(texture_dir, package_root, 1, &mut visited, &mut fallbacks);
    fallbacks
}

/// Append the fallbacks of `dir`'s `texture.cfg`, each followed by its own fallbacks
fn push_texture_cfg_fallbacks(
    dir: &Path,
    root: &Path,
    depth: usize,
    visited: &mut HashSet<PathBuf>,
    fallbacks: &mut Vec<PathBuf>,
) {
    if depth > TEXTURE_CFG_MAX_DEPTH {
        return;
    }
    let Some(cfg_path) = find_child_file(dir, "texture.cfg") else {
        return;
    };
    let content = match fs::read(&cfg_path) {
        Ok(bytes) => decode_cfg_bytes(&bytes),
        Err(e) => {
            tracing::warn!("[MSFSDetection] Cannot read {}: {}", cfg_path.display(), e);
            return;
        }
    };
    for relative in parse_texture_cfg_fallbacks(&content) {
        let Some((target, canonical)) = resolve_fallback(dir, &relative, root, &cfg_path) else {
            continue;
        };
        if visited.insert(canonical) {
            fallbacks.push(target.clone());
            push_texture_cfg_fallbacks(&target, root, depth + 1, visited, fallbacks);
        }
    }
}

/// The `fallback.N` values of a `texture.cfg`'s `[fltsim]` section, ordered by N
fn parse_texture_cfg_fallbacks(content: &str) -> Vec<String> {
    let mut in_fltsim_section = false;
    let mut numbered: Vec<(u32, String)> = Vec::new();
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with('[') {
            in_fltsim_section = trimmed.eq_ignore_ascii_case("[fltsim]");
            continue;
        }
        let Some((key, _)) = trimmed.split_once('=') else {
            continue;
        };
        let key = key.trim().to_ascii_lowercase();
        let Some(index) = key
            .strip_prefix("fallback.")
            .and_then(|n| n.parse::<u32>().ok())
        else {
            continue;
        };
        if let (true, Some(value)) = (in_fltsim_section, extract_cfg_value_inline(trimmed)) {
            numbered.push((index, value));
        }
    }
    numbered.sort_by_key(|(index, _)| *index);
    numbered.into_iter().map(|(_, value)| value).collect()
}

/// Resolve one fallback of the cfg in `cfg_dir`: relative to `cfg_dir`, else (when that folder does
/// not exist) relative to its parent, the aircraft folder. Returns the joined and the canonical path,
/// or `None` after a warning when neither exists or the folder lies outside the package.
fn resolve_fallback(
    cfg_dir: &Path,
    relative: &str,
    root: &Path,
    cfg_path: &Path,
) -> Option<(PathBuf, PathBuf)> {
    let from_cfg_dir = join_lexically(cfg_dir, relative);
    let target = if from_cfg_dir.is_dir() {
        from_cfg_dir
    } else {
        match cfg_dir
            .parent()
            .map(|parent| join_lexically(parent, relative))
        {
            Some(from_parent) if from_parent.is_dir() => from_parent,
            _ => {
                tracing::warn!(
                    "[MSFSDetection] {} names fallback {} which is not a folder; skipping it",
                    cfg_path.display(),
                    from_cfg_dir.display()
                );
                return None;
            }
        }
    };
    let canonical = fallback_inside_package(&target, root, cfg_path)?;
    Some((target, canonical))
}

/// The canonical path of an existing fallback folder inside the package, else `None` after a warning
fn fallback_inside_package(target: &Path, root: &Path, cfg_path: &Path) -> Option<PathBuf> {
    match canonical_inside(target, root) {
        Ok(Some(canonical)) => Some(canonical),
        Ok(None) => {
            tracing::warn!(
                "[MSFSDetection] {} names fallback {} outside the package {}; skipping it",
                cfg_path.display(),
                target.display(),
                root.display()
            );
            None
        }
        Err(e) => {
            tracing::warn!(
                "[MSFSDetection] {} names fallback {} which cannot be resolved ({}); skipping it",
                cfg_path.display(),
                target.display(),
                e
            );
            None
        }
    }
}

/// The extensions, in any case, of the files that paint a texture folder
const PICTURE_EXTENSIONS: [&str; 6] = ["dds", "png", "jpg", "jpeg", "bmp", "tga"];

/// Whether the folder itself holds a picture file.
pub(super) fn holds_picture(dir: &Path) -> std::io::Result<bool> {
    for entry in fs::read_dir(dir)? {
        let path = entry?.path();
        let picture = path.extension().is_some_and(|extension| {
            PICTURE_EXTENSIONS
                .iter()
                .any(|known| extension.eq_ignore_ascii_case(known))
        });
        if picture && path.is_file() {
            return Ok(true);
        }
    }
    Ok(false)
}

/// A texture folder followed by its `texture.cfg` fallbacks, as index strings
pub(super) fn texture_dirs_with_fallbacks(texture_dir: &Path, package_root: &Path) -> Vec<String> {
    std::iter::once(texture_dir.to_path_buf())
        .chain(texture_cfg_fallbacks(texture_dir, package_root))
        .map(|dir| normalize_path_string(&dir))
        .collect()
}
