//! Choosing the glTF file of a model folder, through its model.cfg and model XML.

use std::fs;
use std::path::{Path, PathBuf};

use crate::msfs::fs_paths::{join_reference, sorted_child_dirs};
use crate::normalize_path_string;

/// Find GLTF file in an aircraft directory
/// Returns the path to the best exterior GLTF file, or None if not found
/// Extract LOD number from a filename for priority sorting.
/// Handles both single-digit (LOD0) and double-digit (LOD00) patterns.
/// Returns the LOD number, or 100 for non-LOD files (lowest priority).
fn gltf_lod_priority(filename: &str) -> i32 {
    let lower = filename.to_lowercase();
    // Find "lod" followed by digits - extract the number
    if let Some(lod_pos) = lower.find("lod") {
        let after_lod = &lower[lod_pos + 3..];
        let digit_str: String = after_lod
            .chars()
            .take_while(|c| c.is_ascii_digit())
            .collect();
        if let Ok(n) = digit_str.parse::<i32>() {
            return n;
        }
    }
    100 // No LOD number found - lowest priority
}

/// Whether a glTF's file name marks it as the cockpit or the interior, never the main aircraft.
/// Other overlays (a cargo door) carry no LOD number, so they rank behind the main model instead.
fn is_attachment_gltf(filename: &str) -> bool {
    let lower = filename.to_lowercase();
    lower.contains("cockpit") || lower.contains("interior")
}

/// The best exterior glTF of the first `model*` folder (sorted by name, case-insensitive) that has one
pub(super) fn find_gltf_in_dir(aircraft_dir: &std::path::Path) -> Option<String> {
    sorted_child_dirs(aircraft_dir)
        .dirs
        .into_iter()
        .filter(|(name, _)| name.starts_with("model"))
        .find_map(|(_, model_dir)| find_gltf_in_model_dir(&model_dir))
}

/// Find GLTF file inside a model.XXX directory
/// Excludes cockpit and interior models, prefers lower LOD numbers; a name without one ranks last
pub(super) fn find_gltf_in_model_dir(model_dir: &std::path::Path) -> Option<String> {
    let gltf_files: Vec<_> = fs::read_dir(model_dir)
        .ok()
        .into_iter()
        .flatten()
        .filter_map(|e| e.ok())
        .filter(|e| {
            e.path()
                .extension()
                .map(|ext| ext.to_string_lossy().to_lowercase() == "gltf")
                .unwrap_or(false)
        })
        .collect();

    // Prefer exterior model: exclude attachments, prefer lower LOD numbers
    let exterior_gltf = gltf_files
        .iter()
        .filter(|e| {
            let fname = e.file_name();
            let name = fname.to_string_lossy();
            !is_attachment_gltf(&name)
        })
        .min_by_key(|e| {
            let fname = e.file_name();
            let name = fname.to_string_lossy();
            (gltf_lod_priority(&name), name.to_lowercase())
        });

    exterior_gltf.map(|e| normalize_path_string(&e.path()))
}

/// Parse an MSFS model XML file to find the GLTF filename.
///
/// MSFS model XMLs have a LODS section listing the model files:
/// ```xml
/// <LODS>
///   <LOD minSize="8" ModelFile="B772_PW_LOD0.gltf"/>
///   <LOD minSize="1" ModelFile="B772_PW_LOD1.gltf"/>
/// </LODS>
/// ```
///
/// Returns the path to the highest-quality LOD (highest minSize), or None.
fn parse_model_xml(xml_path: &std::path::Path) -> Option<String> {
    use quick_xml::events::Event;
    use quick_xml::Reader;

    let content = fs::read_to_string(xml_path).ok()?;
    let mut reader = Reader::from_str(&content);

    let mut best_lod: Option<(i32, String)> = None;

    loop {
        match reader.read_event() {
            Ok(Event::Empty(ref e)) | Ok(Event::Start(ref e)) if e.name().as_ref() == b"LOD" => {
                let mut min_size = 0i32;
                let mut model_file = String::new();

                for attr in e.attributes().filter_map(|a| a.ok()) {
                    match attr.key.as_ref() {
                        b"minSize" => {
                            if let Ok(s) = std::str::from_utf8(&attr.value) {
                                min_size = s.parse().unwrap_or(0);
                            }
                        }
                        b"ModelFile" => {
                            if let Ok(s) = std::str::from_utf8(&attr.value) {
                                model_file = s.to_string();
                            }
                        }
                        _ => {}
                    }
                }

                if !model_file.is_empty()
                    && (best_lod.is_none() || min_size > best_lod.as_ref().unwrap().0)
                {
                    best_lod = Some((min_size, model_file));
                }
            }
            Ok(Event::Eof) => break,
            Err(_) => break,
            _ => {}
        }
    }

    if let Some((_, model_file)) = best_lod {
        let gltf_path = xml_path.parent()?.join(&model_file);
        if gltf_path.exists() {
            return Some(normalize_path_string(&gltf_path));
        }
    }

    None
}

/// Parse a model.cfg's decoded text to find the referenced base GLTF.
///
/// MSFS livery folders have a model.XXX/model.cfg that points to the base model:
/// ```ini
/// [models]
/// normal=..\..\FSLTL_A320\model.iae\FAIB_A320_IAE.xml
/// ```
///
/// Each `normal=` line naming an `.xml` is resolved lexically from the cfg's folder; the first
/// that resolves wins. Returns the resolved GLTF path, or None.
fn parse_model_cfg(model_cfg_path: &std::path::Path, content: &str) -> Option<String> {
    let parent_dir = model_cfg_path.parent()?;

    content.lines().find_map(|line| {
        let line = line.trim();
        if !line.to_lowercase().starts_with("normal=") {
            return None;
        }
        let reference = line.split_once('=')?.1.trim();
        if reference.is_empty() || !reference.to_lowercase().ends_with(".xml") {
            return None;
        }
        resolve_model_reference(parent_dir, reference)
    })
}

/// Resolve one model.cfg `normal=` XML reference from `parent_dir`: the glTF the XML names when
/// the XML exists, else a glTF found beside it by name
fn resolve_model_reference(parent_dir: &Path, reference: &str) -> Option<String> {
    let xml_path = join_reference(parent_dir, reference);
    if xml_path.exists() {
        if let Some(gltf_path) = parse_model_xml(&xml_path) {
            return Some(gltf_path);
        }
    }
    find_gltf_beside_xml(&xml_path)
}

/// Find a glTF beside `xml_path` named after it: `_LOD0` then `_LOD1`, else the first glTF whose
/// name starts with the XML's stem, ordered by lower-cased file name
fn find_gltf_beside_xml(xml_path: &Path) -> Option<String> {
    let gltf_dir = xml_path.parent()?;
    let file_name = xml_path.file_name()?.to_string_lossy();
    let gltf_stem = file_name.trim_end_matches(".xml").trim_end_matches(".XML");
    for suffix in ["_LOD0.gltf", "_LOD0.GLTF", "_LOD1.gltf", "_LOD1.GLTF"] {
        let candidate = gltf_dir.join(format!("{gltf_stem}{suffix}"));
        if candidate.exists() {
            return Some(normalize_path_string(&candidate));
        }
    }
    first_gltf_with_prefix(gltf_dir, gltf_stem)
}

/// The glTF in `dir` whose name starts with `stem`, ordered by lower-cased file name
fn first_gltf_with_prefix(dir: &Path, stem: &str) -> Option<String> {
    let entries = match fs::read_dir(dir) {
        Ok(entries) => entries,
        Err(e) => {
            tracing::warn!(
                "[MSFSDetection] Cannot list model folder {}: {}",
                dir.display(),
                e
            );
            return None;
        }
    };
    gltf_paths_with_prefix(entries, dir, stem)
        .into_iter()
        .min_by_key(|path| lowercased_file_name(path))
        .map(|path| normalize_path_string(&path))
}

/// The paths in `entries` whose file name is a glTF starting with `stem`, logging and skipping
/// entries that cannot be read
fn gltf_paths_with_prefix(entries: fs::ReadDir, dir: &Path, stem: &str) -> Vec<PathBuf> {
    let mut matches = Vec::new();
    for entry in entries {
        match entry {
            Ok(entry) => {
                let path = entry.path();
                if is_gltf_with_prefix(&path, stem) {
                    matches.push(path);
                }
            }
            Err(e) => tracing::warn!(
                "[MSFSDetection] Cannot list model folder {}: {}",
                dir.display(),
                e
            ),
        }
    }
    matches
}

/// Whether `path`'s file name starts with `stem` and ends with a `.gltf` extension in any case
fn is_gltf_with_prefix(path: &Path, stem: &str) -> bool {
    path.file_name()
        .map(|name| {
            let name = name.to_string_lossy();
            name.starts_with(stem) && name.to_lowercase().ends_with(".gltf")
        })
        .unwrap_or(false)
}

/// `path`'s file name in lower case, empty when it has none
fn lowercased_file_name(path: &Path) -> String {
    path.file_name()
        .map(|name| name.to_string_lossy().to_lowercase())
        .unwrap_or_default()
}

/// One model folder's model.cfg resolution, taken from the text read during the folder scan
pub(super) struct ModelCfgResolution {
    pub(super) gltf_path: String,
    /// The base model folder, two levels up from the GLTF file: model.xxx/file.gltf -> aircraft folder
    pub(super) base_dir: PathBuf,
}

/// Resolve a model.cfg's `normal=` XML to its glTF path and base model folder from its text
pub(super) fn resolve_model_cfg(model_cfg_path: &Path, content: &str) -> Option<ModelCfgResolution> {
    let gltf_path = parse_model_cfg(model_cfg_path, content)?;
    let base_dir = Path::new(&gltf_path).parent()?.parent()?.to_path_buf();
    Some(ModelCfgResolution {
        gltf_path,
        base_dir,
    })
}
