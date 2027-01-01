//! The folder holding the converted aircraft models, and the files in it that are TowerCab's own.
//!
//! The host alone resolves the folder: no command or route takes it, or a file's path, from its
//! caller. `own_file` is the one proof that a file may be deleted or shown to a browser.

pub(crate) mod generation;
pub(crate) mod index;
pub(crate) mod staging;
mod stamps;
mod trim;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::SystemTime;

use serde::Deserialize;
use tauri::{AppHandle, Manager};
use tokio::task::JoinHandle;

use self::generation::{announce, CacheGeneration};
use self::index::ModelCacheIndex;
use crate::conversion::{output_file_name, BundledConverter, ConversionOwner, CONVERTER_VERSION};
use crate::msfs::{check_glb_length, read_glb_extras, CachedGlbInfo, GlbDefect, GlbExtras};
use crate::normalize_path_string;
use crate::settings::{get_global_settings_file, read_settings_file, MsfsModelSettings};

/// The cache folder inside the app data folder, used while no other folder is chosen.
const DEFAULT_FOLDER_NAME: &str = "msfs_cache";

/// The first converter version whose files bear the name `output_file_name` gives them.
const FIRST_DERIVED_NAME_VERSION: u32 = 9;

// =============================================================================
// THE FOLDER IN USE
// =============================================================================

/// `cache_directory` when it is set and not empty, else the default folder inside `app_data`.
fn folder_in(cache_directory: Option<&str>, app_data: &Path) -> PathBuf {
    match cache_directory {
        Some(chosen) if !chosen.is_empty() => PathBuf::from(chosen),
        _ => app_data.join(DEFAULT_FOLDER_NAME),
    }
}

/// As `folder_in`, for the folder chosen in `settings`.
fn folder_of(settings: &MsfsModelSettings, app_data: &Path) -> PathBuf {
    folder_in(settings.cache_directory.as_deref(), app_data)
}

/// The cache folder in use under `settings`; it may not exist yet.
pub(crate) fn folder_for(app: &AppHandle, settings: &MsfsModelSettings) -> Result<PathBuf, String> {
    Ok(folder_of(settings, &app_data(app)?))
}

pub(crate) fn app_data(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|e| format!("Failed to get app data directory: {e}"))
}

/// The cache folder the settings file names now.
fn folder_now(app: &AppHandle) -> Result<PathBuf, String> {
    let settings = read_settings_file(&get_global_settings_file(app)?)?.msfs_models;
    folder_for(app, &settings)
}

/// The converted models a browser may be shown in the cache folder in use now.
pub(crate) fn converted_now(app: &AppHandle) -> Result<Vec<CachedGlbInfo>, String> {
    let index = app.state::<Arc<ModelCacheIndex>>();
    index.list_current(&folder_now(app)?)
}

/// Whether `folder` is the cache folder in use now.
pub(crate) fn is_in_use(app: &AppHandle, folder: &Path) -> Result<bool, String> {
    Ok(same_folder(folder, &folder_now(app)?))
}

/// Whether `a` and `b` are one cache folder, however it is spelled. Two different paths of which one
/// cannot be resolved, such as that of a folder that is gone, are two folders.
pub(crate) fn same_folder(a: &Path, b: &Path) -> bool {
    a == b || matches!((a.canonicalize(), b.canonicalize()), (Ok(a), Ok(b)) if a == b)
}

/// Has `app` hold the converted models in the cache folder and the one owner of every model conversion,
/// both for the host window and the HTTP server. `app_data` is the app's data folder.
pub(crate) fn manage(app: &AppHandle, app_data: &Path) {
    let limit_app = app.clone();
    let limit = Box::new(move || trim::limit_now(get_global_settings_file(&limit_app)));
    let index = Arc::new(ModelCacheIndex::saved_in(app_data, limit));
    app.manage(Arc::clone(&index));
    app.manage(CacheGeneration::starting_now());
    let folder_app = app.clone();
    app.manage(ConversionOwner::new(
        Arc::new(BundledConverter::new(app.clone())),
        index,
        Arc::new(move |folder: &Path| is_in_use(&folder_app, folder)),
    ));
}

/// Runs `work` on the cache folder in use, off the async workers.
pub(crate) async fn with_folder<T: Send + 'static>(
    app: &AppHandle,
    work: impl FnOnce(&Path) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let app = app.clone();
    tokio::task::spawn_blocking(move || work(&folder_now(&app)?))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

/// Runs `work` on the index and the cache folder in use, off the async workers.
pub(crate) async fn with_index<T: Send + 'static>(
    app: &AppHandle,
    work: impl FnOnce(&ModelCacheIndex, &Path) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let index = Arc::clone(&app.state::<Arc<ModelCacheIndex>>());
    with_folder(app, move |folder| work(&index, folder)).await
}

/// Takes the file just published as `file_name` in `folder` into the index, off the async workers, then
/// starts a trim that spares it. Answers with the trim, which nobody has to wait for; None when the index
/// did not take the file in.
pub(crate) async fn take_in_published(
    index: &Arc<ModelCacheIndex>,
    folder: &Path,
    file_name: &str,
) -> Option<JoinHandle<()>> {
    let (adding, trimming) = (Arc::clone(index), Arc::clone(index));
    let (target, folder) = (folder.to_path_buf(), folder.to_path_buf());
    let name = file_name.to_string();
    let added = tokio::task::spawn_blocking(move || adding.add(&target, &name)).await;
    let used = added.unwrap_or_else(|e| {
        tracing::error!("[ModelCache] Taking in {file_name} failed: {e}");
        None
    })?;
    Some(tokio::task::spawn_blocking(move || {
        trimming.trim_to_limit(&folder, Some(used));
    }))
}

/// Runs `write`, which stores new settings and, before it does, shows the function it is given the old
/// and the new ones. Another cache folder raises the generation, and a lowered size limit starts a trim of
/// the folder in use once the settings are stored.
pub(crate) fn follow_settings_write(
    app: &AppHandle,
    write: impl FnOnce(&mut dyn FnMut(&MsfsModelSettings, &MsfsModelSettings)) -> Result<(), String>,
) -> Result<(), String> {
    let mut lowered = false;
    app.state::<CacheGeneration>().raise_on_folder_change(
        &app_data(app)?,
        |generation| announce(app, generation),
        |compare| {
            write(&mut |old, new| {
                lowered = trim::is_lowered(old, new);
                compare(old, new);
            })
        },
    )?;
    if lowered {
        start_trim(app.clone());
    }
    Ok(())
}

/// Trims the cache folder in use, on a thread of its own.
fn start_trim(app: AppHandle) {
    tauri::async_runtime::spawn_blocking(move || match folder_now(&app) {
        Ok(folder) => {
            let index = app.state::<Arc<ModelCacheIndex>>();
            index.trim_to_limit(&folder, None);
        }
        Err(e) => tracing::warn!("[ModelCache] Not trimmed to the new limit: {e}"),
    });
}

// =============================================================================
// OWN FILES
// =============================================================================

/// The size and modified time a file had when it was looked at.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Stamp {
    size: u64,
    modified: SystemTime,
}

impl Stamp {
    /// The stamp of the regular file at `path`; None when nothing is there, or no such file.
    fn of(path: &Path) -> std::io::Result<Option<Self>> {
        let metadata = match fs::symlink_metadata(path) {
            Ok(metadata) => metadata,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(e),
        };
        // A link or a junction is no file here; a file on a deduplicated volume is one.
        if !metadata.is_file() {
            return Ok(None);
        }
        Ok(Some(Stamp {
            size: metadata.len(),
            modified: metadata.modified()?,
        }))
    }
}

/// An own file and the stamp it had just before its extras were read.
struct OwnFile {
    model: CachedGlbInfo,
    stamp: Stamp,
}

/// The file `file_name` directly in `folder` when it is TowerCab's own, else None.
///
/// An own file is a regular file that is no link, ends in `.glb` in any case, carries the
/// converter's extras and bears the name the host derives from them. Nothing in the folder may be
/// deleted or shown to a browser without passing here first.
pub(crate) fn own_file(folder: &Path, file_name: &str) -> Option<CachedGlbInfo> {
    stamped_own_file(folder, file_name).map(|file| file.model)
}

/// What `own_file` proves, with the stamp of the file it proved.
fn stamped_own_file(folder: &Path, file_name: &str) -> Option<OwnFile> {
    if !is_plain_name(file_name) || !has_glb_extension(file_name) {
        return None;
    }
    let path = folder.join(file_name);
    let stamp = match Stamp::of(&path) {
        Ok(stamp) => stamp?,
        Err(e) => {
            tracing::warn!("[ModelCache] Could not look at {}: {e}", path.display());
            return None;
        }
    };
    let extras = read_glb_extras(&path)?;
    bears_derived_name(file_name, &extras).then(|| OwnFile {
        model: model_info(&path, file_name, stamp.size, extras),
        stamp,
    })
}

/// The name of the file holding `source` livery `livery_title`; None for a source that is not converted.
fn converted_name(source: &str, livery_title: &str) -> Option<String> {
    matches!(source, "fsltl" | "aig").then(|| output_file_name(source, livery_title))
}

/// Whether `name` names an entry of a folder itself: no separator, drive or stream, and no
/// character Windows refuses in a file name.
fn is_plain_name(name: &str) -> bool {
    !name.chars().any(|c| {
        c.is_ascii_control() || matches!(c, '/' | '\\' | ':' | '<' | '>' | '"' | '|' | '?' | '*')
    })
}

/// Whether `file_name` is the name the host derives from `extras`, compared without case as
/// Windows does. Files of a converter before `FIRST_DERIVED_NAME_VERSION` had another name scheme,
/// so any name will do for them.
fn bears_derived_name(file_name: &str, extras: &GlbExtras) -> bool {
    if matches!(extras.converter_version, Some(version) if version < FIRST_DERIVED_NAME_VERSION) {
        return true;
    }
    match (&extras.source, &extras.livery_title) {
        (Some(source), Some(title)) => {
            output_file_name(source, title).eq_ignore_ascii_case(file_name)
        }
        _ => false,
    }
}

fn has_glb_extension(file_name: &str) -> bool {
    file_name.to_ascii_lowercase().ends_with(".glb")
}

/// What is known of the own file at `path`. A damaged file, or one whose extras lack its source or
/// livery title, has no key and no version, so it counts as outdated.
fn model_info(path: &Path, file_name: &str, file_size: u64, extras: GlbExtras) -> CachedGlbInfo {
    let identity = match (defect(path, file_size), extras.source, extras.livery_title) {
        (None, Some(source), Some(title)) => Ok(format!("{source}_{title}")),
        (None, _, _) => Err("it embeds no source or livery title".to_string()),
        (Some(defect), _, _) => Err(defect),
    };
    let (model_key, converter_version) = match identity {
        Ok(key) => (Some(key), extras.converter_version),
        Err(reason) => {
            tracing::warn!(
                "[ModelCache] Converted model is unusable, {reason}: {}",
                path.display()
            );
            (None, None)
        }
    };
    CachedGlbInfo {
        path: normalize_path_string(path),
        model_key,
        file_name: file_name.to_string(),
        file_size,
        converter_version,
    }
}

/// What is wrong with the length the GLB at `path` declares, or None when it is complete.
fn defect(path: &Path, file_size: u64) -> Option<String> {
    match check_glb_length(path, file_size) {
        Ok(()) => None,
        Err(GlbDefect::Unreadable) => Some("its header cannot be read".to_string()),
        Err(GlbDefect::LengthMismatch { declared }) => Some(format!(
            "its header declares {declared} bytes and the file has {file_size}"
        )),
    }
}

/// The names of the `.glb` entries directly in `folder`; none when the folder does not exist.
fn glb_names(folder: &Path) -> Result<Vec<String>, String> {
    Ok(glb_names_if_there(folder)?.unwrap_or_default())
}

/// As `glb_names`, but None when the folder does not exist.
fn glb_names_if_there(folder: &Path) -> Result<Option<Vec<String>>, String> {
    let failed = |e: std::io::Error| {
        format!(
            "Failed to read the model cache folder {}: {e}",
            folder.display()
        )
    };
    let entries = match fs::read_dir(folder) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(failed(e)),
    };
    let mut names = Vec::new();
    for entry in entries {
        let name = entry.map_err(failed)?.file_name();
        // The converter never writes a name that is not Unicode, so such a file is not ours.
        if let Some(name) = name.to_str().filter(|name| has_glb_extension(name)) {
            names.push(name.to_string());
        }
    }
    Ok(Some(names))
}

/// Whether browsers may be shown `model`: an undamaged file of the current converter version.
pub(crate) fn is_current(model: &CachedGlbInfo) -> bool {
    model.model_key.is_some() && model.converter_version == Some(CONVERTER_VERSION)
}

/// Deletes `file_name` from `folder`, or returns None and leaves it when it is no own file.
fn remove_own(folder: &Path, file_name: &str) -> Option<std::io::Result<()>> {
    own_file(folder, file_name)?;
    Some(fs::remove_file(folder.join(file_name)))
}

// =============================================================================
// TAURI COMMANDS
// =============================================================================

/// Lists the converted models in the cache folder, outdated and damaged ones included
#[tauri::command]
pub async fn list_converted_models(app: AppHandle) -> Result<Vec<CachedGlbInfo>, String> {
    with_index(&app, ModelCacheIndex::list).await
}

/// Finds the converted model of `source` livery `livery_title`, of any converter version
#[tauri::command]
pub async fn find_converted_model(
    app: AppHandle,
    source: String,
    livery_title: String,
) -> Result<Option<CachedGlbInfo>, String> {
    with_index(&app, move |index, folder| {
        index.find(folder, &source, &livery_title)
    })
    .await
}

/// Deletes every converted model in the cache folder, leaving every other file, and answers with the
/// cache's new generation
#[tauri::command]
pub async fn clear_converted_models(app: AppHandle) -> Result<u64, String> {
    let told = app.clone();
    with_index(&app, move |index, folder| {
        let generation = told.state::<CacheGeneration>();
        generation.clear(index, folder, |number| announce(&told, number))
    })
    .await
}

/// Deletes one converted model from the cache folder by its file name
#[tauri::command]
pub async fn delete_converted_model(app: AppHandle, file_name: String) -> Result<(), String> {
    with_index(&app, move |index, folder| index.delete(folder, &file_name)).await
}

/// A converted model the desktop window has on screen.
#[derive(Deserialize)]
pub struct OnScreenModel {
    source: String,
    title: String,
}

/// Takes in which converted models the desktop window has on screen, in place of its last report
#[tauri::command]
pub async fn report_models_on_screen(
    app: AppHandle,
    models: Vec<OnScreenModel>,
) -> Result<(), String> {
    with_index(&app, move |index, folder| {
        index.report_on_screen(folder, &models);
        Ok(())
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::conversion::test_support::{write_livery_glb, write_versioned_glb, TempDir};

    /// Writes the current FSLTL model `title` under its derived name and returns that name.
    fn write_own(folder: &Path, title: &str) -> String {
        let name = output_file_name("fsltl", title);
        write_livery_glb(&folder.join(&name), title);
        name
    }

    fn listed(index: &ModelCacheIndex, folder: &Path) -> Vec<String> {
        let mut names: Vec<_> = index
            .list(folder)
            .expect("list the folder")
            .into_iter()
            .map(|model| model.file_name)
            .collect();
        names.sort();
        names
    }

    /// Asserts `name` is neither listed, served nor deletable, and survives a clear.
    fn assert_left_alone(folder: &Path, name: &str) {
        let index = ModelCacheIndex::default();
        assert!(
            !listed(&index, folder).contains(&name.to_string()),
            "{name} listed"
        );
        assert_eq!(
            index
                .current_file(folder, name)
                .expect("the folder can be read"),
            None,
            "{name} served"
        );
        index
            .delete(folder, name)
            .expect_err("a file that is not ours is refused");
        index.clear(folder, || ()).expect("clear the folder");
        fs::symlink_metadata(folder.join(name)).expect("the file is still there");
    }

    #[test]
    fn without_a_chosen_folder_the_default_one_is_used() {
        let app_data = Path::new("C:/data/app");
        assert_eq!(folder_in(None, app_data), app_data.join("msfs_cache"));
    }

    #[test]
    fn a_chosen_folder_is_used() {
        let folder = folder_in(Some("D:/models"), Path::new("C:/data/app"));
        assert_eq!(folder, PathBuf::from("D:/models"));
    }

    #[test]
    fn a_folder_set_to_an_empty_text_is_the_default_one() {
        let app_data = Path::new("C:/data/app");
        assert_eq!(folder_in(Some(""), app_data), app_data.join("msfs_cache"));
    }

    #[test]
    fn one_path_is_one_folder_also_when_nothing_is_there() {
        let dir = TempDir::new("cache-same");
        let missing = dir.0.join("missing");
        assert!(same_folder(&missing, &missing.clone()));
        assert!(!same_folder(&missing, &dir.0));
        assert!(!same_folder(&missing, &dir.0.join("gone")));
    }

    #[test]
    fn an_existing_folder_is_the_same_by_any_spelling() {
        let dir = TempDir::new("cache-spelled");
        let (cache, other) = (dir.0.join("cache"), dir.0.join("other"));
        for folder in [&cache, &other] {
            fs::create_dir(folder).expect("create the folder");
        }
        assert!(same_folder(&cache, &other.join("..").join("cache")));
        #[cfg(windows)]
        assert!(same_folder(&cache, &dir.0.join("CACHE")));
        assert!(!same_folder(&cache, &other));
    }

    #[test]
    fn a_missing_folder_is_an_empty_cache_and_is_not_created() {
        let index = ModelCacheIndex::default();
        let dir = TempDir::new("cache-missing");
        let missing = dir.0.join("msfs_cache");
        assert_eq!(listed(&index, &missing), Vec::<String>::new());
        assert!(index
            .find(&missing, "fsltl", "A")
            .expect("the folder can be read")
            .is_none());
        index.clear(&missing, || ()).expect("nothing to clear");
        assert!(!missing.exists());
    }

    #[test]
    fn a_file_in_the_folders_place_is_an_error_and_stays() {
        let index = ModelCacheIndex::default();
        let dir = TempDir::new("cache-file");
        let file = dir.0.join("msfs_cache");
        write_livery_glb(&file, "A");
        index.list(&file).expect_err("listing a file");
        index
            .list_current(&file)
            .expect_err("listing a file for a browser");
        index.clear(&file, || ()).expect_err("clearing a file");
        index
            .delete(&file, "a.glb")
            .expect_err("deleting inside a file");
        assert!(file.is_file());
    }

    #[test]
    fn an_own_file_is_listed_found_served_and_deleted() {
        let index = ModelCacheIndex::default();
        let dir = TempDir::new("cache-own");
        let name = write_own(&dir.0, "Own: A320");
        assert_eq!(listed(&index, &dir.0), [name.as_str()]);
        let found = index
            .find(&dir.0, "fsltl", "Own: A320")
            .expect("the folder can be read")
            .expect("find the model");
        assert!(is_current(&found));
        assert_eq!(found.model_key.as_deref(), Some("fsltl_Own: A320"));
        assert_eq!(
            index
                .current_file(&dir.0, &name)
                .expect("the folder can be read"),
            Some(dir.0.join(&name))
        );
        index.delete(&dir.0, &name).expect("delete the model");
        assert!(!dir.0.join(&name).exists());
    }

    #[test]
    fn an_own_file_the_user_renamed_is_left_alone() {
        let dir = TempDir::new("cache-renamed");
        write_livery_glb(&dir.0.join("my favourite.glb"), "A");
        assert_left_alone(&dir.0, "my favourite.glb");
    }

    #[test]
    fn a_foreign_glb_is_left_alone_even_under_a_derived_name() {
        let dir = TempDir::new("cache-foreign");
        let name = write_own(&dir.0, "A");
        let path = dir.0.join(&name);
        let glb = fs::read(&path).expect("read the GLB");
        let foreign = String::from_utf8_lossy(&glb).replace("towercab3d", "otherTool1");
        fs::write(&path, foreign.into_bytes()).expect("write the foreign GLB");
        assert_left_alone(&dir.0, &name);
    }

    #[cfg(windows)]
    #[test]
    fn a_link_to_an_own_file_elsewhere_is_left_alone() {
        let dir = TempDir::new("cache-link");
        let elsewhere = TempDir::new("cache-link-target");
        let name = write_own(&elsewhere.0, "A");
        let link = dir.0.join(&name);
        if let Err(e) = std::os::windows::fs::symlink_file(elsewhere.0.join(&name), &link) {
            eprintln!("skipped: this PC does not let the test make a link ({e})");
            return;
        }
        assert_left_alone(&dir.0, &name);
        assert!(elsewhere.0.join(&name).is_file(), "the link's target");
    }

    #[test]
    fn own_files_in_a_subfolder_are_left_alone() {
        let index = ModelCacheIndex::default();
        let dir = TempDir::new("cache-sub");
        let sub = dir.0.join("sub");
        fs::create_dir(&sub).expect("create the subfolder");
        let name = write_own(&sub, "A");
        assert_eq!(listed(&index, &dir.0), Vec::<String>::new());
        assert_left_alone(&dir.0, &format!("sub/{name}"));
        assert_left_alone(&dir.0, &format!("sub\\{name}"));
    }

    #[test]
    fn a_folder_named_like_a_glb_is_left_alone() {
        let dir = TempDir::new("cache-dir");
        let name = output_file_name("fsltl", "A");
        fs::create_dir(dir.0.join(&name)).expect("create the folder");
        assert_left_alone(&dir.0, &name);
    }

    #[test]
    fn a_path_is_never_deleted_or_served() {
        let index = ModelCacheIndex::default();
        let dir = TempDir::new("cache-path");
        let inner = dir.0.join("cache");
        fs::create_dir(&inner).expect("create the cache folder");
        let name = write_own(&dir.0, "A");
        let absolute = dir.0.join(&name);
        for path in [format!("../{name}"), absolute.display().to_string()] {
            index.delete(&inner, &path).expect_err("a path is refused");
            assert_eq!(
                index
                    .current_file(&inner, &path)
                    .expect("the folder can be read"),
                None,
                "{path} served"
            );
        }
        assert!(absolute.is_file());
    }

    #[test]
    fn an_own_file_in_capitals_is_listed_served_and_cleared() {
        let index = ModelCacheIndex::default();
        let dir = TempDir::new("cache-capitals");
        let name = output_file_name("fsltl", "A").to_ascii_uppercase();
        assert!(name.ends_with(".GLB"));
        write_livery_glb(&dir.0.join(&name), "A");
        assert_eq!(listed(&index, &dir.0), [name.as_str()]);
        assert!(index
            .current_file(&dir.0, &name)
            .expect("the folder can be read")
            .is_some());
        index.clear(&dir.0, || ()).expect("clear the folder");
        assert!(!dir.0.join(&name).exists());
    }

    #[test]
    fn a_version_8_file_under_an_old_name_can_be_swept_and_is_not_served() {
        let index = ModelCacheIndex::default();
        let dir = TempDir::new("cache-v8");
        let name = "fsltl_Old Title.glb";
        write_versioned_glb(&dir.0.join(name), "Old Title", Some(8));
        assert_eq!(listed(&index, &dir.0), [name]);
        assert_eq!(
            index
                .current_file(&dir.0, name)
                .expect("the folder can be read"),
            None
        );
        index.delete(&dir.0, name).expect("sweep the old file");
        assert!(!dir.0.join(name).exists());
    }

    #[test]
    fn a_version_9_or_unversioned_file_under_an_old_name_is_left_alone() {
        for version in [Some(9), None] {
            let dir = TempDir::new("cache-v9");
            let name = "fsltl_Old Title.glb";
            write_versioned_glb(&dir.0.join(name), "Old Title", version);
            assert_left_alone(&dir.0, name);
        }
    }

    #[test]
    fn a_current_file_of_a_damaged_length_can_be_swept_and_is_not_served() {
        let index = ModelCacheIndex::default();
        let dir = TempDir::new("cache-damaged");
        let name = write_own(&dir.0, "A");
        let path = dir.0.join(&name);
        let mut glb = fs::read(&path).expect("read the GLB");
        glb.extend_from_slice(b"more");
        fs::write(&path, glb).expect("write the damaged GLB");

        let models = index.list(&dir.0).expect("list the folder");
        assert_eq!(models.len(), 1);
        assert_eq!(
            (&models[0].model_key, models[0].converter_version),
            (&None, None)
        );
        assert!(index
            .find(&dir.0, "fsltl", "A")
            .expect("the folder can be read")
            .is_none());
        assert_eq!(
            index
                .current_file(&dir.0, &name)
                .expect("the folder can be read"),
            None
        );
        assert_eq!(
            index
                .list_current(&dir.0)
                .expect("list for a browser")
                .len(),
            0
        );
        index.delete(&dir.0, &name).expect("sweep the damaged file");
        assert!(!path.exists());
    }

    #[test]
    fn a_browser_is_shown_only_files_of_the_current_version() {
        let index = ModelCacheIndex::default();
        let dir = TempDir::new("cache-browser");
        let current = write_own(&dir.0, "A");
        let outdated = output_file_name("fsltl", "B");
        write_versioned_glb(&dir.0.join(&outdated), "B", Some(CONVERTER_VERSION - 1));
        let shown = index.list_current(&dir.0).expect("list for a browser");
        assert_eq!(shown.len(), 1);
        assert_eq!(shown[0].file_name, current);
        assert_eq!(
            index
                .current_file(&dir.0, &outdated)
                .expect("the folder can be read"),
            None
        );
    }
}
