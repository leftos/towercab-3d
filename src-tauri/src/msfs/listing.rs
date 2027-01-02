//! Scanning a package into a model index, with progress events and the saved cache.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::sync::Arc;

use tauri::Emitter;

use crate::msfs::cache::{
    cache_package_path, dir_mtime_ns, fingerprint_folders, recheck_empty_texture_folders,
    save_model_cache, ModelIndexCache, MODEL_CACHE_VERSION,
};
use crate::msfs::folder::{referenced_folders, AircraftFolder};
use crate::msfs::fs_paths::sorted_aircraft_folders;
use crate::msfs::plan::{
    dirty_folders, plan_index, stored_folder_fingerprints, IndexPlan, PartialScan,
};
use crate::msfs::resolve::{FolderModels, IndexContext, ModelRegistry};
use crate::msfs::source::{community_in_reach, offered_models, SavedPackage, SourceConfig};
use crate::msfs::store::{ModelIndexStore, SourceIndex};
use crate::msfs::SourceModelInfo;
use crate::normalize_path_string;
use crate::settings::MsfsModelSettings;

// =============================================================================
// UNIFIED MODEL LISTING
// =============================================================================

/// Emit indexing progress every 5% (and at the end) so the events do not flood the frontend
fn report_index_progress(
    app: Option<&tauri::AppHandle>,
    event_name: &str,
    processed: usize,
    total: usize,
    last_reported_pct: &mut u32,
) {
    let Some(pct) = (processed * 100).checked_div(total).map(|p| p as u32) else {
        return;
    };
    if pct < *last_reported_pct + 5 && processed != total {
        return;
    }
    *last_reported_pct = pct;
    if let Some(app_handle) = app {
        let _ = app_handle.emit(
            event_name,
            serde_json::json!({
                "progress": pct,
                "processed": processed,
                "total": total
            }),
        );
    }
}

/// Each folder's aircraft type, the other aircraft folders it references, and the folders that
/// could not be read in full
#[derive(Default)]
pub(super) struct FolderScanRecords {
    pub(super) aircraft_types: BTreeMap<String, String>,
    pub(super) referenced_folders: BTreeMap<String, BTreeSet<String>>,
    pub(super) unreadable_cfgs: BTreeSet<String>,
    pub(super) missing_cfgs: BTreeSet<String>,
    /// Folders with a part other than aircraft.cfg that could not be read
    pub(super) incomplete_folders: BTreeSet<String>,
    /// Each folder's texture folders found without a picture, with their modification times
    pub(super) empty_texture_folders: BTreeMap<String, BTreeMap<String, u64>>,
}

/// What one scan of a package produced
#[derive(Default)]
struct ScanOutcome {
    /// Models in folder order, as a full scan lists them
    models: Vec<SourceModelInfo>,
    /// What each folder's scan recorded for the cache
    records: FolderScanRecords,
    /// How many folders had their liveries resolved in this run
    reindexed: usize,
}

/// Collect each folder's aircraft type, the other aircraft folders its cfg and model.cfg references
/// name, and the folders that could not be read in full
pub(super) fn folder_scan_records(folders: &[AircraftFolder]) -> FolderScanRecords {
    let present_names: BTreeSet<String> = folders.iter().map(|f| f.name.clone()).collect();
    let aircraft_types = folders
        .iter()
        .map(|folder| (folder.name.clone(), folder.aircraft_type.clone()))
        .collect();
    let referenced = folders
        .iter()
        .map(|folder| {
            (
                folder.name.clone(),
                referenced_folders(&folder.name, &folder.reference_paths, &present_names),
            )
        })
        .collect();
    let unreadable_cfgs = folders
        .iter()
        .filter(|folder| folder.cfg.unreadable)
        .map(|folder| folder.name.clone())
        .collect();
    let missing_cfgs = folders
        .iter()
        .filter(|folder| folder.cfg.missing)
        .map(|folder| folder.name.clone())
        .collect();
    let incomplete_folders = folders
        .iter()
        .filter(|folder| folder.incomplete)
        .map(|folder| folder.name.clone())
        .collect();
    FolderScanRecords {
        aircraft_types,
        referenced_folders: referenced,
        unreadable_cfgs,
        missing_cfgs,
        incomplete_folders,
        empty_texture_folders: BTreeMap::new(),
    }
}

/// Indexing progress event sent to the frontend
const INDEX_PROGRESS_EVENT: &str = "msfs-indexing-progress";

/// Where a scan sends progress and the callback it runs once after reading the folders
#[derive(Clone, Copy)]
struct ScanReport<'a> {
    app: Option<&'a tauri::AppHandle>,
    event_name: &'a str,
    after_folders: Option<&'a dyn Fn()>,
}

/// What the cached index holds of a folder a partial scan does not resolve again
fn reused_folder(partial: Option<&PartialScan>, name: &str) -> FolderModels {
    let Some(partial) = partial else {
        return FolderModels::default();
    };
    FolderModels {
        models: partial
            .stored_models
            .iter()
            .filter(|model| model.folder_name == name)
            .cloned()
            .collect(),
        empty_texture_folders: partial
            .cached_folders
            .get(name)
            .map(|record| record.empty_texture_folders.clone())
            .unwrap_or_default(),
    }
}

/// Read every aircraft folder, register the models each offers, and resolve the liveries of dirty
/// folders, or of every folder in a full scan
fn scan_package(
    base_path: &std::path::Path,
    config: &SourceConfig,
    report: ScanReport,
    partial: Option<&PartialScan>,
) -> std::io::Result<ScanOutcome> {
    let total_start = std::time::Instant::now();
    let airplanes = base_path.join("SimObjects").join("Airplanes");
    let package_root = base_path
        .canonicalize()
        .unwrap_or_else(|_| base_path.to_path_buf());

    let parse_start = std::time::Instant::now();
    let folders: Vec<AircraftFolder> = sorted_aircraft_folders(&airplanes, config.folder_prefix)?
        .iter()
        .map(|dir| AircraftFolder::scan(dir, config.folder_prefix))
        .collect();
    if let Some(after_folders) = report.after_folders {
        after_folders();
    }
    println!("[TIMING] Found {} folders to process", folders.len());
    let mut registry = ModelRegistry::default();
    for folder in &folders {
        registry.register(folder, config, &package_root);
    }
    let parse_duration = parse_start.elapsed();

    let mut records = folder_scan_records(&folders);
    let dirty: Option<BTreeSet<String>> = partial.map(|partial| {
        dirty_folders(
            partial.cached_folders,
            &records.aircraft_types,
            partial.changed,
            partial.stored_models,
        )
    });

    let livery_start = std::time::Instant::now();
    let context = IndexContext {
        registry: &registry,
        config,
        package_root: &package_root,
    };
    let mut models = Vec::new();
    let mut reindexed = 0;
    let mut last_reported_pct = 0;
    for (index, folder) in folders.iter().enumerate() {
        let fresh = match &dirty {
            Some(dirty) => dirty.contains(&folder.name),
            None => true,
        };
        let offered = if fresh {
            reindexed += 1;
            context.folder_models(folder)
        } else {
            reused_folder(partial, &folder.name)
        };
        models.extend(offered.models);
        records
            .empty_texture_folders
            .insert(folder.name.clone(), offered.empty_texture_folders);
        report_index_progress(
            report.app,
            report.event_name,
            index + 1,
            folders.len(),
            &mut last_reported_pct,
        );
    }

    println!(
        "[TIMING] list_models_unified: {} models in {:?} (parse={:?}, liveries={:?})",
        models.len(),
        total_start.elapsed(),
        parse_duration,
        livery_start.elapsed()
    );

    sorted_aircraft_folders(&airplanes, config.folder_prefix)?;
    Ok(ScanOutcome {
        models,
        records,
        reindexed,
    })
}

/// Unified model listing for MSFS traffic sources (FSLTL and AIG)
///
/// 1. Read every aircraft folder once (aircraft.cfg and child folders) and register the models
///    each offers to other folders (AIG shared models, base models)
/// 2. Create a SourceModelInfo per livery, each resolving its own glTF and texture folders
#[cfg(test)]
pub(super) fn list_models_unified(
    base_path: &std::path::Path,
    config: &SourceConfig,
    app: Option<&tauri::AppHandle>,
    event_name: &str,
) -> Vec<SourceModelInfo> {
    scan_package(
        base_path,
        config,
        ScanReport {
            app,
            event_name,
            after_folders: None,
        },
        None,
    )
    .expect("scan package aircraft folders")
    .models
}

/// Callbacks a listing runs at fixed points, so a test can act there
#[derive(Default)]
pub(super) struct ListingHooks<'a> {
    /// Runs right before the listing waits for the scan lock
    pub(super) before_scan_lock: Option<&'a dyn Fn()>,
    /// Runs once during the scan, after it reads the folders
    pub(super) after_folders: Option<&'a dyn Fn()>,
}

/// What a listing asks of the app around it
pub(super) struct ListingHost<'a> {
    pub(super) app: Option<&'a tauri::AppHandle>,
    pub(super) saved_package: SavedPackage<'a>,
    /// The settings now, read only for a Community folder out of reach
    pub(super) settings: &'a dyn Fn() -> Result<MsfsModelSettings, String>,
}

/// What a listing command answers for `package`: its index, or, while its Community folder is out
/// of reach, the converted models of the saved index, which is then left as it is
pub(super) fn list_package(
    store: &ModelIndexStore,
    source: &SourceIndex,
    package: &Path,
    host: &ListingHost,
) -> Result<Vec<SourceModelInfo>, String> {
    let community = package.parent().unwrap_or(package);
    if community_in_reach(community) {
        return Ok(index_source(source, package, host.app, host.saved_package));
    }
    if !(source.config.enabled)(&(host.settings)()?) {
        return Ok(Vec::new());
    }
    Ok(offered_models(source, package, &store.converted()?))
}

/// Index one MSFS source, re-indexing only the folders whose fingerprints changed
pub(super) fn index_source(
    source: &SourceIndex,
    package: &Path,
    app: Option<&tauri::AppHandle>,
    saved_package: SavedPackage,
) -> Vec<SourceModelInfo> {
    index_source_with_hooks(source, package, app, saved_package, ListingHooks::default())
}

/// `index_source`, running the hooks on the way
pub(super) fn index_source_with_hooks(
    source: &SourceIndex,
    package: &Path,
    app: Option<&tauri::AppHandle>,
    saved_package: SavedPackage,
    hooks: ListingHooks,
) -> Vec<SourceModelInfo> {
    let config = &source.config;
    let airplanes = package.join("SimObjects").join("Airplanes");
    if !airplanes.exists() {
        tracing::info!(
            "[MSFSDetection] {} package has no {}; leaving the model cache alone",
            config.source,
            airplanes.display()
        );
        return Vec::new();
    }
    let package_path = cache_package_path(package);
    if let Some(before_scan_lock) = hooks.before_scan_lock {
        before_scan_lock();
    }
    // Taken before the plan, so a second listing plans from the first one's index
    let _scan = source.scan.lock();
    let start_time = std::time::Instant::now();
    // Taken before anything is read, so a folder that changes during the scan differs next time
    let Ok(mut fingerprints) = fingerprint_folders(package, config.folder_prefix) else {
        return Vec::new();
    };
    let airplanes_mtime_ns = dir_mtime_ns(&airplanes);
    let cached = source.index_of(&package_path);
    if let Some(cache) = &cached {
        recheck_empty_texture_folders(&mut fingerprints, &cache.folders, &airplanes);
    }
    let plan = cached.as_ref().map_or(IndexPlan::Full, |cache| {
        plan_index(
            &cache.folders,
            cache.airplanes_mtime_ns,
            airplanes_mtime_ns,
            &fingerprints,
        )
    });
    if let (Some(cache), IndexPlan::Reuse) = (&cached, &plan) {
        tracing::info!(
            "[MSFSDetection] {} index unchanged: {} folders, reusing {} cached models",
            config.source,
            cache.folders.len(),
            cache.models.len()
        );
        source.confirm();
        respell(source, cache, normalize_path_string(package), saved_package);
        return cache.models.clone();
    }
    let report = ScanReport {
        app,
        event_name: INDEX_PROGRESS_EVENT,
        after_folders: hooks.after_folders,
    };
    let Some(outcome) = rescan(package, config, cached.as_deref(), &plan, report) else {
        return Vec::new();
    };
    let index = Arc::new(ModelIndexCache {
        version: MODEL_CACHE_VERSION,
        package_path,
        spelled_path: normalize_path_string(package),
        airplanes_mtime_ns,
        folders: stored_folder_fingerprints(fingerprints, &outcome.records),
        models: outcome.models,
    });
    // Memory first: a request during the save gets the new index, and a failed save keeps it
    if source.publish(Arc::clone(&index), saved_package) {
        save_model_cache(&source.cache_dir, config.source, &index);
    } else {
        tracing::info!(
            "[MSFSDetection] {} index of {} not kept: it is not in the Community folder the settings name",
            config.source,
            index.package_path
        );
    }
    tracing::info!(
        "[MSFSDetection] Indexed {} {} liveries in {:?}",
        index.models.len(),
        config.source.to_uppercase(),
        start_time.elapsed()
    );
    index.models.clone()
}

/// Write the spelled path into a saved index that has another one, or none
fn respell(
    source: &SourceIndex,
    cache: &ModelIndexCache,
    spelled_path: String,
    saved_package: SavedPackage,
) {
    if cache.spelled_path == spelled_path {
        return;
    }
    let index = Arc::new(ModelIndexCache {
        spelled_path,
        ..cache.clone()
    });
    if source.publish(Arc::clone(&index), saved_package) {
        save_model_cache(&source.cache_dir, source.config.source, &index);
    }
}

/// Scan the package as `plan` says, None when its Airplanes folder could not be listed
fn rescan(
    package: &Path,
    config: &SourceConfig,
    cached: Option<&ModelIndexCache>,
    plan: &IndexPlan,
    report: ScanReport,
) -> Option<ScanOutcome> {
    if let (Some(cache), IndexPlan::Partial { changed }) = (cached, plan) {
        let partial = PartialScan {
            cached_folders: &cache.folders,
            changed,
            stored_models: &cache.models,
        };
        let outcome = scan_package(package, config, report, Some(&partial)).ok()?;
        tracing::info!(
            "[MSFSDetection] {} partial re-index: {} of {} folders changed, {} folders re-indexed",
            config.source,
            changed.len(),
            cache.folders.len(),
            outcome.reindexed
        );
        return Some(outcome);
    }
    let outcome = scan_package(package, config, report, None).ok()?;
    tracing::info!(
        "[MSFSDetection] {} full re-index of {}: {} folders re-indexed",
        config.source,
        package.display(),
        outcome.reindexed
    );
    Some(outcome)
}
