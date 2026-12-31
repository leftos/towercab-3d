//! The two model sources, FSLTL and AIG, and where the settings keep their package folders.

use std::path::{Path, PathBuf};

use crate::msfs::cache::cache_package_path;

/// Configuration for listing models from an MSFS traffic source
pub(super) struct SourceConfig {
    /// Source identifier ("fsltl" or "aig")
    pub(super) source: &'static str,
    /// The package's folder name in the Community folder
    package_folder: &'static str,
    /// Folder prefix to filter (e.g., "FSLTL_" or "AIGAIM_")
    pub(super) folder_prefix: &'static str,
}

pub(super) const FSLTL_SOURCE: SourceConfig = SourceConfig {
    source: "fsltl",
    package_folder: "fsltl-traffic-base",
    folder_prefix: "FSLTL_",
};

pub(super) const AIG_SOURCE: SourceConfig = SourceConfig {
    source: "aig",
    package_folder: "aig-aitraffic-oci",
    folder_prefix: "AIGAIM_",
};

/// The source's package folder in the Community folder, None when the package is not installed:
/// it counts as installed when it holds SimObjects/Airplanes, which the models are read from
pub(super) fn source_package(community: &Path, config: &SourceConfig) -> Option<PathBuf> {
    let package = community.join(config.package_folder);
    package.join("SimObjects").join("Airplanes").is_dir().then_some(package)
}

/// Gives the canonical path of a source's package in the Community folder the settings name at the
/// time of the call, None when they name none or the package is not installed there
pub(super) type SavedPackage<'a> = &'a dyn Fn() -> Option<String>;

/// The canonical path of the source's package in the Community folder `settings` name
pub(super) fn saved_package_path(
    settings: &crate::settings::MsfsModelSettings,
    config: &SourceConfig,
) -> Option<String> {
    let community = settings.community_path.as_deref()?;
    source_package(Path::new(community), config).map(|package| cache_package_path(&package))
}

/// `saved_package_path` for the settings file as it is now. Settings that cannot be read name no
/// package, so a listing never replaces an index it cannot show to be outdated.
pub(super) fn read_saved_package(app: &tauri::AppHandle, config: &SourceConfig) -> Option<String> {
    let settings = crate::settings::get_global_settings_file(app)
        .and_then(|file| Ok(crate::settings::read_settings_file(&file)?));
    match settings {
        Ok(settings) => saved_package_path(&settings.msfs_models, config),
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
