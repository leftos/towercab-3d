//! One aircraft folder as read from disk: its config files, model folders and texture folders.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use crate::msfs::SourceModelInfo;
use crate::msfs::aircraft_cfg::{parse_aircraft_cfg_unified, read_cfg_file, ParsedAircraftCfg};
use crate::msfs::fs_paths::{
    find_child_entry, join_lexically, join_reference, push_unique, sorted_child_dirs, ChildDirs,
};
use crate::msfs::gltf::{
    find_gltf_in_dir, find_gltf_in_model_dir, resolve_model_cfg, ModelCfgResolution,
};
use crate::msfs::textures::texture_dirs_with_fallbacks;
use crate::normalize_path_string;

/// Parse aircraft type from folder name
/// Handles both FSLTL (FSLTL_B738_AAL) and AIG (AIGAIM_TFS_B777-200ER_GE) patterns
fn parse_aircraft_type(folder_name: &str, prefix: &str) -> String {
    let without_prefix = folder_name.strip_prefix(prefix).unwrap_or(folder_name);
    let parts: Vec<&str> = without_prefix.split('_').collect();

    if prefix == "FSLTL_" {
        // FSLTL: FSLTL_{TYPE}_{AIRLINE} -> TYPE is first part
        parts.first().map(|s| s.to_string()).unwrap_or_default()
    } else {
        // AIG: AIGAIM_{SOURCE}_{TYPE} -> TYPE is second part, before any hyphen
        if parts.len() >= 2 {
            parts[1].split('-').next().unwrap_or(parts[1]).to_string()
        } else {
            without_prefix
                .split('-')
                .next()
                .unwrap_or(without_prefix)
                .to_string()
        }
    }
}

/// One `model*` folder's model.cfg as found and read during the folder scan
enum ModelCfgRead {
    Missing,
    Readable { path: PathBuf, content: String },
    Unreadable,
}

/// One model.cfg's path and decoded text, kept from the folder scan
struct ModelCfgText {
    path: PathBuf,
    content: String,
}

/// What the folder's model.cfg files contributed to its scan
#[derive(Default)]
struct ModelCfgScan {
    /// `normal=` reference paths from every model.cfg read
    reference_paths: Vec<PathBuf>,
    /// Each model* folder's model.cfg as read, keyed by its lower-case folder name
    texts: BTreeMap<String, ModelCfgText>,
    /// Whether a model.cfg or its model folder could not be read
    unreadable: bool,
}

/// Read one model folder's model.cfg as decoded text, logging and reporting an unreadable one
fn read_model_folder_cfg(model_dir: &Path) -> ModelCfgRead {
    let model_cfg = match find_child_entry(model_dir, "model.cfg") {
        Ok(Some(path)) => path,
        Ok(None) => return ModelCfgRead::Missing,
        Err(e) => {
            tracing::warn!(
                "[MSFSDetection] Cannot list model folder {}: {}",
                model_dir.display(),
                e
            );
            return ModelCfgRead::Unreadable;
        }
    };
    match read_cfg_file(&model_cfg) {
        Ok(Some(content)) => ModelCfgRead::Readable {
            path: model_cfg,
            content,
        },
        Ok(None) => ModelCfgRead::Missing,
        Err(e) => {
            tracing::warn!("[MSFSDetection] Cannot read {}: {}", model_cfg.display(), e);
            ModelCfgRead::Unreadable
        }
    }
}

/// Read each `model*` child folder's model.cfg once, taking its reference paths and keeping its
/// decoded text for the liveries that resolve it
fn scan_model_cfgs(child_dirs: &[(String, PathBuf)]) -> ModelCfgScan {
    let mut scan = ModelCfgScan::default();
    let model_dirs = child_dirs
        .iter()
        .filter(|(name, _)| name.starts_with("model"));
    for (name, model_dir) in model_dirs {
        match read_model_folder_cfg(model_dir) {
            ModelCfgRead::Missing => {}
            ModelCfgRead::Unreadable => scan.unreadable = true,
            ModelCfgRead::Readable { path, content } => {
                scan.reference_paths
                    .extend(model_cfg_reference_paths(&path, &content));
                scan.texts
                    .insert(name.clone(), ModelCfgText { path, content });
            }
        }
    }
    scan
}

/// Paths an aircraft folder's cfg `base_container` and the model.cfg references name, resolved
/// lexically from the folder so a missing target still names its folder
fn folder_reference_paths(
    dir: &Path,
    cfg: &ParsedAircraftCfg,
    mut model_reference_paths: Vec<PathBuf>,
) -> Vec<PathBuf> {
    if let Some(base_container) = &cfg.base_container {
        model_reference_paths.push(join_lexically(dir, base_container));
    }
    model_reference_paths
}

/// The `normal=` paths a model.cfg's decoded text names, resolved lexically from the cfg's folder
fn model_cfg_reference_paths(model_cfg_path: &Path, content: &str) -> Vec<PathBuf> {
    let Some(parent) = model_cfg_path.parent() else {
        return Vec::new();
    };
    content
        .lines()
        .filter_map(|line| {
            let (key, value) = line.trim().split_once('=')?;
            let value = value.trim();
            (key.trim().eq_ignore_ascii_case("normal") && !value.is_empty())
                .then(|| join_lexically(parent, value))
        })
        .collect()
}

/// Other present aircraft folders that the folder's reference paths name
pub(super) fn referenced_folders(
    folder_name: &str,
    reference_paths: &[PathBuf],
    present_names: &BTreeSet<String>,
) -> BTreeSet<String> {
    reference_paths
        .iter()
        .flat_map(|path| path.components())
        .filter_map(|component| component.as_os_str().to_str().map(str::to_string))
        .filter_map(|name| {
            let present = present_names
                .iter()
                .find(|present| present.eq_ignore_ascii_case(&name))?;
            (!present.eq_ignore_ascii_case(folder_name)).then(|| present.clone())
        })
        .collect()
}

/// One aircraft folder's cfg and child folders, read once and shared by its liveries
pub(super) struct AircraftFolder {
    pub(super) dir: PathBuf,
    pub(super) name: String,
    pub(super) aircraft_type: String,
    pub(super) cfg: ParsedAircraftCfg,
    /// Child folders as (lower-case name, path), sorted by name
    pub(super) child_dirs: Vec<(String, PathBuf)>,
    /// The `base_container` folder the cfg names, when it exists
    pub(super) base_container: Option<PathBuf>,
    /// Paths the folder's cfg and model.cfg references name, whether they exist or not
    pub(super) reference_paths: Vec<PathBuf>,
    /// Whether a part of the folder could not be read: its listing, a model folder or a model.cfg
    pub(super) incomplete: bool,
    /// Each model* folder's model.cfg as read, keyed by its lower-case folder name
    model_cfg_texts: BTreeMap<String, ModelCfgText>,
}

impl AircraftFolder {
    pub(super) fn scan(dir: &Path, folder_prefix: &str) -> Self {
        let name = dir
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        let cfg = parse_aircraft_cfg_unified(dir);
        let aircraft_type = cfg
            .icao_type
            .clone()
            .unwrap_or_else(|| parse_aircraft_type(&name, folder_prefix));
        // base_container is a relative path like "..\FSLTL_B77LF"
        let base_container = cfg.base_container.as_ref().and_then(|bc| {
            let resolved = join_reference(dir, bc);
            resolved.is_dir().then_some(resolved)
        });
        let ChildDirs {
            dirs: child_dirs,
            incomplete: listing_failed,
        } = sorted_child_dirs(dir);
        let ModelCfgScan {
            reference_paths,
            texts,
            unreadable,
        } = scan_model_cfgs(&child_dirs);
        let reference_paths = folder_reference_paths(dir, &cfg, reference_paths);
        Self {
            dir: dir.to_path_buf(),
            name,
            aircraft_type,
            cfg,
            child_dirs,
            base_container,
            reference_paths,
            incomplete: listing_failed || unreadable,
            model_cfg_texts: texts,
        }
    }

    fn child_dir(&self, lower_name: &str) -> Option<&Path> {
        self.child_dirs
            .iter()
            .find(|(name, _)| name == lower_name)
            .map(|(_, path)| path.as_path())
    }

    /// A livery's own texture folder: `texture.<value>` (any case), or `texture` for an empty value
    pub(super) fn own_texture_dir(&self, texture_value: &str) -> Option<&Path> {
        if texture_value.is_empty() {
            self.child_dir("texture")
        } else {
            self.child_dir(&format!("texture.{}", texture_value.to_lowercase()))
        }
    }

    pub(super) fn oci_dirs(&self) -> Vec<String> {
        self.child_dirs
            .iter()
            .filter(|(name, _)| name.starts_with("oci"))
            .map(|(_, path)| normalize_path_string(path))
            .collect()
    }

    /// The folder's own `texture` folder with its fallbacks, then its `oci*` folders
    pub(super) fn base_texture_dirs(&self, package_root: &Path) -> Vec<String> {
        let mut dirs = self
            .own_texture_dir("")
            .map(|dir| texture_dirs_with_fallbacks(dir, package_root))
            .unwrap_or_default();
        push_unique(&mut dirs, self.oci_dirs());
        dirs
    }

    /// A livery's own model folder: `model.<value>` (any case), or `model` for an empty value
    fn own_model_dir(&self, model_value: Option<&str>) -> Option<&Path> {
        match model_value? {
            "" => self.child_dir("model"),
            model => self.child_dir(&format!("model.{model}")),
        }
    }

    /// Resolve one model* folder's model.cfg
    fn model_cfg_model(&self, model_dir: &Path) -> Option<ModelCfgResolution> {
        let name = model_dir.file_name()?.to_string_lossy().to_lowercase();
        let cfg = self.model_cfg_texts.get(&name)?;
        resolve_model_cfg(&cfg.path, &cfg.content)
    }

    /// Resolve the first model* folder's model.cfg that names a model, in folder name order
    fn first_model_cfg_model(&self) -> Option<ModelCfgResolution> {
        self.model_cfg_texts
            .values()
            .find_map(|cfg| resolve_model_cfg(&cfg.path, &cfg.content))
    }

    /// The glTF the folder itself supplies, with the base folder when a model.cfg referenced it.
    ///
    /// When the livery's own model folder exists, only it is searched: its direct glTF, then its
    /// model.cfg. Otherwise every `model*` folder is, in name order: direct glTFs, then model.cfgs.
    pub(super) fn own_model_gltf(&self, model_value: Option<&str>) -> Option<(String, Option<PathBuf>)> {
        let with_base =
            |resolution: ModelCfgResolution| (resolution.gltf_path, Some(resolution.base_dir));
        match self.own_model_dir(model_value) {
            Some(model_dir) => find_gltf_in_model_dir(model_dir)
                .map(|gltf| (gltf, None))
                .or_else(|| self.model_cfg_model(model_dir).map(with_base)),
            None => find_gltf_in_dir(&self.dir)
                .map(|gltf| (gltf, None))
                .or_else(|| self.first_model_cfg_model().map(with_base)),
        }
    }

    pub(super) fn model_info(
        &self,
        source: &str,
        model_name: String,
        gltf_path: String,
        texture_dirs: Vec<String>,
    ) -> SourceModelInfo {
        SourceModelInfo {
            source: source.to_string(),
            model_name,
            folder_name: self.name.clone(),
            aircraft_folder_path: normalize_path_string(&self.dir),
            gltf_path,
            texture_dirs,
            aircraft_type: self.aircraft_type.clone(),
            airline_code: None,
            atc_id: None,
        }
    }
}
