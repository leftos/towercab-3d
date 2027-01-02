//! Resolving each livery of a package to its glTF, texture folders, type and airline.

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};

use crate::msfs::aircraft_cfg::parse_aircraft_cfg_title;
use crate::msfs::cache::dir_mtime_ns;
use crate::msfs::folder::AircraftFolder;
use crate::msfs::fs_paths::{collect_texture_dirs, push_unique, same_folder};
use crate::msfs::gltf::{find_gltf_in_dir, find_gltf_in_model_dir};
use crate::msfs::source::SourceConfig;
use crate::msfs::textures::{holds_picture, texture_dirs_with_fallbacks};
use crate::msfs::SourceModelInfo;

/// Airline code from a texture folder suffix (`ASA-Alaska` -> `ASA`), if it looks like one
fn airline_from_texture_name(texture_name: &str) -> Option<String> {
    texture_name
        .split('-')
        .next()
        .map(|s| s.to_uppercase())
        .filter(|s| s.len() == 3 || s.len() == 4)
}

/// Shared prefix length of two folder names, compared case-insensitively
fn shared_prefix_len(a: &str, b: &str) -> usize {
    a.chars()
        .zip(b.chars())
        .take_while(|(x, y)| x.eq_ignore_ascii_case(y))
        .count()
}

/// A folder offering its model to liveries of other folders
pub(super) struct ModelCandidate {
    pub(super) folder_name: String,
    pub(super) gltf_path: String,
    /// Texture folders a borrowing livery falls back to (empty for AIG shared models)
    pub(super) texture_dirs: Vec<String>,
}

/// Pick the candidate whose folder name shares the longest prefix with `folder_name`, then the
/// smallest folder name (case-insensitive), so the choice never depends on directory order
pub(super) fn closest_candidate<'a>(
    candidates: &'a [ModelCandidate],
    folder_name: &str,
) -> Option<&'a ModelCandidate> {
    candidates.iter().max_by(|a, b| {
        shared_prefix_len(&a.folder_name, folder_name)
            .cmp(&shared_prefix_len(&b.folder_name, folder_name))
            .then_with(|| {
                b.folder_name
                    .to_lowercase()
                    .cmp(&a.folder_name.to_lowercase())
            })
    })
}

/// Models offered across folders, keeping every candidate folder per key
#[derive(Default)]
pub(super) struct ModelRegistry {
    /// AIG: (ICAO type, model suffix) -> folders owning `model.<suffix>`
    aig_shared: HashMap<(String, String), Vec<ModelCandidate>>,
    /// ICAO type -> base model folders
    base: HashMap<String, Vec<ModelCandidate>>,
    /// ICAO type -> (folder name, its sorted `oci*` folders) of every folder with any
    type_oci: HashMap<String, Vec<(String, Vec<String>)>>,
}

impl ModelRegistry {
    pub(super) fn register(
        &mut self,
        folder: &AircraftFolder,
        config: &SourceConfig,
        package_root: &Path,
    ) {
        self.register_type_oci(folder);
        let is_base_model = if config.folder_prefix == "FSLTL_" {
            let parts: Vec<&str> = folder.name.split('_').collect();
            parts.len() == 2 || (parts.len() >= 3 && parts[2] == "ZZZZ")
        } else {
            true // AIG folders are always potential base models
        };
        if !is_base_model {
            return;
        }
        if config.folder_prefix == "AIGAIM_" {
            self.register_aig_shared(folder);
        }
        if let Some(gltf_path) = find_gltf_in_dir(&folder.dir) {
            self.base
                .entry(folder.aircraft_type.clone())
                .or_default()
                .push(ModelCandidate {
                    folder_name: folder.name.clone(),
                    gltf_path,
                    texture_dirs: folder.base_texture_dirs(package_root),
                });
        }
    }

    /// Record the folder's `oci*` folders under its ICAO type, when it has a type and any oci folder
    fn register_type_oci(&mut self, folder: &AircraftFolder) {
        let oci_dirs = folder.oci_dirs();
        if !folder.aircraft_type.is_empty() && !oci_dirs.is_empty() {
            self.type_oci
                .entry(folder.aircraft_type.clone())
                .or_default()
                .push((folder.name.clone(), oci_dirs));
        }
    }

    fn register_aig_shared(&mut self, folder: &AircraftFolder) {
        for (name, path) in &folder.child_dirs {
            let Some(suffix) = name.strip_prefix("model.") else {
                continue;
            };
            if let Some(gltf_path) = find_gltf_in_model_dir(path) {
                let key = (folder.aircraft_type.clone(), suffix.to_string());
                self.aig_shared
                    .entry(key)
                    .or_default()
                    .push(ModelCandidate {
                        folder_name: folder.name.clone(),
                        gltf_path,
                        texture_dirs: Vec::new(),
                    });
            }
        }
    }

    fn closest_base(&self, folder: &AircraftFolder) -> Option<&ModelCandidate> {
        let candidates = self.base.get(&folder.aircraft_type)?;
        closest_candidate(candidates, &folder.name)
    }

    /// The `oci*` folders of the other folders of `folder`'s ICAO type, closest folder name first
    /// (longest shared prefix, then lower-case name)
    fn same_type_oci_dirs(&self, folder: &AircraftFolder) -> Vec<String> {
        let Some(siblings) = self.type_oci.get(&folder.aircraft_type) else {
            return Vec::new();
        };
        let mut others: Vec<&(String, Vec<String>)> = siblings
            .iter()
            .filter(|(name, _)| *name != folder.name)
            .collect();
        others.sort_by_key(|(name, _)| {
            (
                std::cmp::Reverse(shared_prefix_len(name, &folder.name)),
                name.to_lowercase(),
            )
        });
        others
            .into_iter()
            .flat_map(|(_, dirs)| dirs.iter().cloned())
            .collect()
    }

    fn closest_aig_shared(
        &self,
        folder: &AircraftFolder,
        model_value: Option<&str>,
    ) -> Option<&ModelCandidate> {
        let key = (folder.aircraft_type.clone(), model_value?.to_string());
        closest_candidate(self.aig_shared.get(&key)?, &folder.name)
    }
}

/// The glTF a livery resolves to and the shared texture folders that come with it
struct ResolvedModel {
    gltf_path: String,
    shared_texture_dirs: Vec<String>,
}

/// What one aircraft folder offers
#[derive(Default)]
pub(super) struct FolderModels {
    pub(super) models: Vec<SourceModelInfo>,
    /// Texture folders found without a picture: lower-case name and modification time
    pub(super) empty_texture_folders: BTreeMap<String, u64>,
}

/// The texture folders of one aircraft folder already looked at for paint
#[derive(Default)]
struct PaintLook {
    painted: HashMap<PathBuf, bool>,
    empty: BTreeMap<String, u64>,
}

impl PaintLook {
    /// Whether a livery's texture folder holds paint, looking at each folder once
    fn has_paint(&mut self, dir: Option<&Path>) -> bool {
        let Some(dir) = dir else {
            return false;
        };
        if let Some(painted) = self.painted.get(dir) {
            return *painted;
        }
        let painted = self.look_at(dir);
        self.painted.insert(dir.to_path_buf(), painted);
        painted
    }

    fn look_at(&mut self, dir: &Path) -> bool {
        // Taken before the listing, so a picture that arrives in between changes the time
        let mtime_ns = dir_mtime_ns(dir);
        match holds_picture(dir) {
            Ok(true) => true,
            Ok(false) => {
                if let Some(name) = dir.file_name() {
                    let name = name.to_string_lossy().to_lowercase();
                    self.empty.insert(name, mtime_ns);
                }
                false
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => false,
            Err(e) => {
                tracing::warn!(
                    "[MSFSDetection] Cannot list {}, keeping its livery: {}",
                    dir.display(),
                    e
                );
                true
            }
        }
    }
}

/// What every folder of one listing run shares
pub(super) struct IndexContext<'a> {
    pub(super) registry: &'a ModelRegistry,
    pub(super) config: &'a SourceConfig,
    pub(super) package_root: &'a Path,
}

impl IndexContext<'_> {
    /// Find the glTF for `model_value` in priority order: the folder's own model folder, a model.cfg
    /// reference, the FSLTL `base_container`, the AIG shared model by (ICAO type, model), the base
    /// model by ICAO type. Shared texture folders: own `oci*`, base_container's and the model.cfg
    /// base folder's texture folders, the base model's own texture folders, then the `oci*` folders
    /// of the other folders of the same ICAO type.
    fn resolve(&self, folder: &AircraftFolder, model_value: Option<&str>) -> Option<ResolvedModel> {
        let base_model = self.registry.closest_base(folder);
        let (gltf_path, model_cfg_base_dir) = folder
            .own_model_gltf(model_value)
            .or_else(|| {
                let gltf = folder
                    .base_container
                    .as_deref()
                    .and_then(find_gltf_in_dir)?;
                Some((gltf, None))
            })
            .or_else(|| {
                if self.config.folder_prefix != "AIGAIM_" {
                    return None;
                }
                self.registry
                    .closest_aig_shared(folder, model_value)
                    .map(|c| (c.gltf_path.clone(), None))
            })
            .or_else(|| base_model.map(|c| (c.gltf_path.clone(), None)))?;

        let mut shared_texture_dirs = folder.oci_dirs();
        if let Some(bc_path) = &folder.base_container {
            push_unique(&mut shared_texture_dirs, collect_texture_dirs(bc_path));
        }
        if let Some(cfg_base) = &model_cfg_base_dir {
            if same_folder(cfg_base, &folder.dir) {
                // The livery's own folder: its plain texture chain and oci, never the other liveries' folders
                push_unique(
                    &mut shared_texture_dirs,
                    folder.base_texture_dirs(self.package_root),
                );
            } else {
                push_unique(&mut shared_texture_dirs, collect_texture_dirs(cfg_base));
            }
        }
        if let Some(base) = base_model {
            push_unique(&mut shared_texture_dirs, base.texture_dirs.iter().cloned());
        }
        // Last resort: shared oci folders of same-type aircraft folders, never their livery folders
        push_unique(
            &mut shared_texture_dirs,
            self.registry.same_type_oci_dirs(folder),
        );
        Some(ResolvedModel {
            gltf_path,
            shared_texture_dirs,
        })
    }

    pub(super) fn folder_models(&self, folder: &AircraftFolder) -> FolderModels {
        if !folder.cfg.liveries.is_empty() {
            return self.livery_models(folder);
        }
        let models = if folder
            .child_dirs
            .iter()
            .any(|(name, _)| name.starts_with("texture."))
        {
            self.texture_folder_models(folder)
        } else {
            self.single_folder_model(folder).into_iter().collect()
        };
        FolderModels {
            models,
            ..FolderModels::default()
        }
    }

    /// One entry per [fltsim] livery: its own texture folder and fallbacks, then the shared folders.
    /// A livery that names a texture folder without paint gets none.
    fn livery_models(&self, folder: &AircraftFolder) -> FolderModels {
        let mut look = PaintLook::default();
        let mut resolved_by_model: HashMap<Option<&str>, Option<ResolvedModel>> = HashMap::new();
        let mut models = Vec::new();
        for livery in &folder.cfg.liveries {
            let model_value = livery
                .model_folder
                .as_deref()
                .or(folder.cfg.model_folder.as_deref());
            let resolved = resolved_by_model
                .entry(model_value)
                .or_insert_with(|| self.resolve(folder, model_value));
            let Some(resolved) = resolved else {
                continue;
            };
            let own_dir = folder.own_texture_dir(&livery.texture_folder);
            if !livery.texture_folder.is_empty() && !look.has_paint(own_dir) {
                continue;
            }
            let mut texture_dirs = own_dir
                .map(|dir| texture_dirs_with_fallbacks(dir, self.package_root))
                .unwrap_or_default();
            push_unique(
                &mut texture_dirs,
                resolved.shared_texture_dirs.iter().cloned(),
            );
            let mut info = folder.model_info(
                self.config.source,
                livery.title.clone(),
                resolved.gltf_path.clone(),
                texture_dirs,
            );
            info.airline_code = livery
                .icao_airline
                .clone()
                .or_else(|| airline_from_texture_name(&livery.texture_folder));
            info.atc_id = livery.atc_id.clone();
            models.push(info);
        }
        FolderModels {
            models,
            empty_texture_folders: look.empty,
        }
    }

    /// No [fltsim] liveries: one entry per `texture.*` folder, named folder + suffix
    fn texture_folder_models(&self, folder: &AircraftFolder) -> Vec<SourceModelInfo> {
        let Some(resolved) = self.resolve(folder, folder.cfg.model_folder.as_deref()) else {
            return Vec::new();
        };
        folder
            .child_dirs
            .iter()
            .filter(|(name, _)| name.starts_with("texture."))
            .map(|(_, dir)| {
                let dir_name = dir
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_default();
                let suffix = dir_name.get("texture.".len()..).unwrap_or(&dir_name);
                let mut texture_dirs = texture_dirs_with_fallbacks(dir, self.package_root);
                push_unique(
                    &mut texture_dirs,
                    resolved.shared_texture_dirs.iter().cloned(),
                );
                let model_name = format!("{}_{}", folder.name, suffix);
                let mut info = folder.model_info(
                    self.config.source,
                    model_name,
                    resolved.gltf_path.clone(),
                    texture_dirs,
                );
                info.airline_code = airline_from_texture_name(suffix);
                info
            })
            .collect()
    }

    /// No liveries and no `texture.*` folders: one entry with the folder's own texture folders
    fn single_folder_model(&self, folder: &AircraftFolder) -> Option<SourceModelInfo> {
        let resolved = self.resolve(folder, folder.cfg.model_folder.as_deref())?;
        // Try to get title from aircraft.cfg, fall back to folder name
        let model_name =
            parse_aircraft_cfg_title(&folder.dir).unwrap_or_else(|| folder.name.clone());
        let texture_dirs = folder.base_texture_dirs(self.package_root);
        let mut info = folder.model_info(
            self.config.source,
            model_name,
            resolved.gltf_path,
            texture_dirs,
        );
        // Try to extract airline from folder name (FSLTL_B738_AAL -> AAL)
        if self.config.folder_prefix == "FSLTL_" {
            let parts: Vec<&str> = folder.name.split('_').collect();
            if parts.len() > 2 && parts[2] != "ZZZZ" {
                info.airline_code = Some(parts[2].to_uppercase());
            }
        }
        Some(info)
    }
}
