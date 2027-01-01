//! The two model sources, FSLTL and AIG, and where the settings keep their package folders.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use crate::msfs::cache::cache_package_path;
use crate::msfs::store::SourceIndex;
use crate::msfs::{CachedGlbInfo, SourceModelInfo};
use crate::normalize_path_string;
use crate::settings::MsfsModelSettings;

/// Configuration for listing models from an MSFS traffic source
pub(super) struct SourceConfig {
    /// Source identifier ("fsltl" or "aig")
    pub(super) source: &'static str,
    /// The package's folder name in the Community folder
    package_folder: &'static str,
    /// Folder prefix to filter (e.g., "FSLTL_" or "AIGAIM_")
    pub(super) folder_prefix: &'static str,
    /// Whether the settings have the source switched on
    pub(super) enabled: fn(&MsfsModelSettings) -> bool,
}

pub(super) const FSLTL_SOURCE: SourceConfig = SourceConfig {
    source: "fsltl",
    package_folder: "fsltl-traffic-base",
    folder_prefix: "FSLTL_",
    enabled: |settings| settings.enable_fsltl,
};

pub(super) const AIG_SOURCE: SourceConfig = SourceConfig {
    source: "aig",
    package_folder: "aig-aitraffic-oci",
    folder_prefix: "AIGAIM_",
    enabled: |settings| settings.enable_aig,
};

/// Opens and lists the Community folder, which is what being in reach means
pub(super) fn community_reach(community: &Path) -> std::io::Result<()> {
    std::fs::read_dir(community).map(drop)
}

/// `community_reach` for the host's own requests, which logs why a folder is out of reach
pub(super) fn community_in_reach(community: &Path) -> bool {
    match community_reach(community) {
        Ok(()) => true,
        Err(e) => {
            tracing::info!(
                "[MSFSDetection] Cannot reach the Community folder {}: {}",
                community.display(),
                e
            );
            false
        }
    }
}

/// The models of `package` that can still be drawn while its Community folder is out of reach:
/// those of the saved index that are among the `converted` ones. The source's switch is the caller's
/// to check.
pub(super) fn offered_models(
    source: &SourceIndex,
    package: &Path,
    converted: &[CachedGlbInfo],
) -> Vec<SourceModelInfo> {
    let Some(index) = source.saved_for(&normalize_path_string(package)) else {
        return Vec::new();
    };
    let keys: HashSet<&str> = converted
        .iter()
        .filter_map(|model| model.model_key.as_deref())
        .collect();
    let is_converted = |model: &&SourceModelInfo| {
        keys.contains(format!("{}_{}", model.source, model.model_name).as_str())
    };
    index.models.iter().filter(is_converted).cloned().collect()
}

/// The source's package folder in a Community folder out of reach, None when it offers no model
pub(super) fn offered_package(
    source: &SourceIndex,
    community: &Path,
    converted: &[CachedGlbInfo],
) -> Option<PathBuf> {
    let package = source.config.package_in(community);
    let offers = !offered_models(source, &package, converted).is_empty();
    offers.then_some(package)
}

/// The MSFS settings in the settings file as it is now
pub(super) fn read_settings(app: &tauri::AppHandle) -> Result<MsfsModelSettings, String> {
    let file = crate::settings::get_global_settings_file(app)?;
    Ok(crate::settings::read_settings_file(&file)?.msfs_models)
}

impl SourceConfig {
    /// Where the source's package is in the Community folder, installed or not
    pub(super) fn package_in(&self, community: &Path) -> PathBuf {
        community.join(self.package_folder)
    }
}

/// The source's package folder in the Community folder, None when the package is not installed:
/// it counts as installed when it holds SimObjects/Airplanes, which the models are read from
pub(super) fn source_package(community: &Path, config: &SourceConfig) -> Option<PathBuf> {
    let package = config.package_in(community);
    package.join("SimObjects").join("Airplanes").is_dir().then_some(package)
}

/// Gives the canonical path of a source's package in the Community folder the settings name at the
/// time of the call, None when they name none or the package is not installed there
pub(super) type SavedPackage<'a> = &'a dyn Fn() -> Option<String>;

/// The canonical path of the source's package in the Community folder `settings` name
pub(super) fn saved_package_path(
    settings: &MsfsModelSettings,
    config: &SourceConfig,
) -> Option<String> {
    let community = settings.community_path.as_deref()?;
    source_package(Path::new(community), config).map(|package| cache_package_path(&package))
}

/// `saved_package_path` for the settings file as it is now. Settings that cannot be read name no
/// package, so a listing never replaces an index it cannot show to be outdated.
pub(super) fn read_saved_package(app: &tauri::AppHandle, config: &SourceConfig) -> Option<String> {
    match read_settings(app) {
        Ok(settings) => saved_package_path(&settings, config),
        Err(e) => {
            tracing::warn!(
                "[MSFSDetection] Cannot read the Community folder setting to keep the {} index: {}",
                config.source,
                e
            );
            None
        }
    }
}
