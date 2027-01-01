//! The folder holding the converted aircraft models, and the files in it that are TowerCab's own.
//!
//! The host alone resolves the folder: no command or route takes it, or a file's path, from its
//! caller. `own_file` is the one proof that a file may be deleted or shown to a browser.

use std::fs;
use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};

use crate::conversion::{output_file_name, CONVERTER_VERSION};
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

/// The cache folder in use under `settings`; it may not exist yet.
pub(crate) fn folder_for(app: &AppHandle, settings: &MsfsModelSettings) -> Result<PathBuf, String> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to get app data directory: {e}"))?;
    Ok(folder_in(settings.cache_directory.as_deref(), &app_data))
}

/// Runs `work` on the cache folder in use, off the async workers.
pub(crate) async fn with_folder<T: Send + 'static>(
    app: &AppHandle,
    work: impl FnOnce(&Path) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let app = app.clone();
    tokio::task::spawn_blocking(move || {
        let settings = read_settings_file(&get_global_settings_file(&app)?)?.msfs_models;
        work(&folder_for(&app, &settings)?)
    })
    .await
    .map_err(|e| format!("Task join error: {e}"))?
}

// =============================================================================
// OWN FILES
// =============================================================================

/// The file `file_name` directly in `folder` when it is TowerCab's own, else None.
///
/// An own file is a regular file that is no link, ends in `.glb` in any case, carries the
/// converter's extras and bears the name the host derives from them. Nothing in the folder may be
/// deleted or shown to a browser without passing here first.
pub(crate) fn own_file(folder: &Path, file_name: &str) -> Option<CachedGlbInfo> {
    if !is_plain_name(file_name) || !has_glb_extension(file_name) {
        return None;
    }
    let path = folder.join(file_name);
    let metadata = match fs::symlink_metadata(&path) {
        Ok(metadata) => metadata,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return None,
        Err(e) => {
            tracing::warn!("[ModelCache] Could not look at {}: {e}", path.display());
            return None;
        }
    };
    if !metadata.is_file() || is_reparse_point(&metadata) {
        return None;
    }
    let extras = read_glb_extras(&path)?;
    bears_derived_name(file_name, &extras)
        .then(|| model_info(&path, file_name, metadata.len(), extras))
}

/// Whether `name` names an entry of a folder itself: no separator, drive or stream, and no
/// character Windows refuses in a file name.
fn is_plain_name(name: &str) -> bool {
    !name.chars().any(|c| {
        c.is_ascii_control() || matches!(c, '/' | '\\' | ':' | '<' | '>' | '"' | '|' | '?' | '*')
    })
}

/// Whether `metadata` carries the reparse attribute, as links and junctions do.
#[cfg(windows)]
fn is_reparse_point(metadata: &fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;

    /// `FILE_ATTRIBUTE_REPARSE_POINT` of the Windows SDK
    const REPARSE_POINT: u32 = 0x400;
    metadata.file_attributes() & REPARSE_POINT != 0
}

/// Links are the only such entries here, and `symlink_metadata` never calls one a file.
#[cfg(not(windows))]
fn is_reparse_point(_metadata: &fs::Metadata) -> bool {
    false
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
    let failed = |e: std::io::Error| {
        format!(
            "Failed to read the model cache folder {}: {e}",
            folder.display()
        )
    };
    let entries = match fs::read_dir(folder) {
        Ok(entries) => entries,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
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
    Ok(names)
}

/// Every own file in `folder`, outdated and damaged ones included.
pub(crate) fn list_own(folder: &Path) -> Result<Vec<CachedGlbInfo>, String> {
    let names = glb_names(folder)?;
    let own: Vec<_> = names
        .iter()
        .filter_map(|name| own_file(folder, name))
        .collect();
    if own.len() < names.len() {
        tracing::info!(
            "[ModelCache] Left alone {} GLB file(s) that TowerCab did not write",
            names.len() - own.len()
        );
    }
    Ok(own)
}

/// The own file in `folder` holding `source` livery `livery_title`, of any converter version.
/// None when `source` is not `fsltl` or `aig`, or the file is missing or damaged.
pub(crate) fn find_own(folder: &Path, source: &str, livery_title: &str) -> Option<CachedGlbInfo> {
    if !matches!(source, "fsltl" | "aig") {
        return None;
    }
    let wanted = format!("{source}_{livery_title}");
    own_file(folder, &output_file_name(source, livery_title))
        .filter(|model| model.model_key.as_deref() == Some(wanted.as_str()))
}

/// Whether browsers may be shown `model`: an undamaged file of the current converter version.
pub(crate) fn is_current(model: &CachedGlbInfo) -> bool {
    model.model_key.is_some() && model.converter_version == Some(CONVERTER_VERSION)
}

/// The own files in `folder` a browser may be shown.
pub(crate) fn list_current(folder: &Path) -> Result<Vec<CachedGlbInfo>, String> {
    let mut models = list_own(folder)?;
    models.retain(is_current);
    Ok(models)
}

/// The path of `file_name` in `folder` when a browser may fetch it, else None.
pub(crate) fn current_file(folder: &Path, file_name: &str) -> Option<PathBuf> {
    own_file(folder, file_name)
        .filter(is_current)
        .map(|_| folder.join(file_name))
}

/// Deletes `file_name` from `folder`, or returns None and leaves it when it is no own file.
fn remove_own(folder: &Path, file_name: &str) -> Option<std::io::Result<()>> {
    own_file(folder, file_name)?;
    Some(fs::remove_file(folder.join(file_name)))
}

/// Deletes the own file `file_name` from `folder`; anything else is refused and left.
pub(crate) fn delete_own(folder: &Path, file_name: &str) -> Result<(), String> {
    match remove_own(folder, file_name) {
        Some(removed) => removed.map_err(|e| format!("Failed to delete {file_name}: {e}")),
        None => Err(format!(
            "Not a model TowerCab converted, left alone: {file_name}"
        )),
    }
}

/// Deletes every own file in `folder`; one that cannot be deleted is logged and left.
pub(crate) fn clear_own(folder: &Path) -> Result<(), String> {
    let mut left = 0;
    for name in glb_names(folder)? {
        match remove_own(folder, &name) {
            None => left += 1,
            Some(Ok(())) => {}
            Some(Err(e)) => tracing::warn!("[ModelCache] Failed to delete {name}: {e}"),
        }
    }
    tracing::info!(
        "[ModelCache] Cleared {}, left {left} GLB file(s) that TowerCab did not write",
        folder.display()
    );
    Ok(())
}

// =============================================================================
// TAURI COMMANDS
// =============================================================================

/// Lists the converted models in the cache folder, outdated and damaged ones included
#[tauri::command]
pub async fn list_converted_models(app: AppHandle) -> Result<Vec<CachedGlbInfo>, String> {
    with_folder(&app, list_own).await
}

/// Finds the converted model of `source` livery `livery_title`, of any converter version
#[tauri::command]
pub async fn find_converted_model(
    app: AppHandle,
    source: String,
    livery_title: String,
) -> Result<Option<CachedGlbInfo>, String> {
    with_folder(&app, move |folder| {
        Ok(find_own(folder, &source, &livery_title))
    })
    .await
}

/// Deletes every converted model in the cache folder, leaving every other file
#[tauri::command]
pub async fn clear_converted_models(app: AppHandle) -> Result<(), String> {
    with_folder(&app, clear_own).await
}

/// Deletes one converted model from the cache folder by its file name
#[tauri::command]
pub async fn delete_converted_model(app: AppHandle, file_name: String) -> Result<(), String> {
    with_folder(&app, move |folder| delete_own(folder, &file_name)).await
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

    fn listed(folder: &Path) -> Vec<String> {
        let mut names: Vec<_> = list_own(folder)
            .expect("list the folder")
            .into_iter()
            .map(|model| model.file_name)
            .collect();
        names.sort();
        names
    }

    /// Asserts `name` is neither listed, served nor deletable, and survives a clear.
    fn assert_left_alone(folder: &Path, name: &str) {
        assert!(!listed(folder).contains(&name.to_string()), "{name} listed");
        assert_eq!(current_file(folder, name), None, "{name} served");
        delete_own(folder, name).expect_err("a file that is not ours is refused");
        clear_own(folder).expect("clear the folder");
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
    fn a_missing_folder_is_an_empty_cache_and_is_not_created() {
        let dir = TempDir::new("cache-missing");
        let missing = dir.0.join("msfs_cache");
        assert_eq!(listed(&missing), Vec::<String>::new());
        assert!(find_own(&missing, "fsltl", "A").is_none());
        clear_own(&missing).expect("nothing to clear");
        assert!(!missing.exists());
    }

    #[test]
    fn a_file_in_the_folders_place_is_an_error_and_stays() {
        let dir = TempDir::new("cache-file");
        let file = dir.0.join("msfs_cache");
        write_livery_glb(&file, "A");
        list_own(&file).expect_err("listing a file");
        list_current(&file).expect_err("listing a file for a browser");
        clear_own(&file).expect_err("clearing a file");
        delete_own(&file, "a.glb").expect_err("deleting inside a file");
        assert!(file.is_file());
    }

    #[test]
    fn an_own_file_is_listed_found_served_and_deleted() {
        let dir = TempDir::new("cache-own");
        let name = write_own(&dir.0, "Own: A320");
        assert_eq!(listed(&dir.0), [name.as_str()]);
        let found = find_own(&dir.0, "fsltl", "Own: A320").expect("find the model");
        assert!(is_current(&found));
        assert_eq!(found.model_key.as_deref(), Some("fsltl_Own: A320"));
        assert_eq!(current_file(&dir.0, &name), Some(dir.0.join(&name)));
        delete_own(&dir.0, &name).expect("delete the model");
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
        let dir = TempDir::new("cache-sub");
        let sub = dir.0.join("sub");
        fs::create_dir(&sub).expect("create the subfolder");
        let name = write_own(&sub, "A");
        assert_eq!(listed(&dir.0), Vec::<String>::new());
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
        let dir = TempDir::new("cache-path");
        let inner = dir.0.join("cache");
        fs::create_dir(&inner).expect("create the cache folder");
        let name = write_own(&dir.0, "A");
        let absolute = dir.0.join(&name);
        for path in [format!("../{name}"), absolute.display().to_string()] {
            delete_own(&inner, &path).expect_err("a path is refused");
            assert_eq!(current_file(&inner, &path), None, "{path} served");
        }
        assert!(absolute.is_file());
    }

    #[test]
    fn an_own_file_in_capitals_is_listed_served_and_cleared() {
        let dir = TempDir::new("cache-capitals");
        let name = output_file_name("fsltl", "A").to_ascii_uppercase();
        assert!(name.ends_with(".GLB"));
        write_livery_glb(&dir.0.join(&name), "A");
        assert_eq!(listed(&dir.0), [name.as_str()]);
        assert!(current_file(&dir.0, &name).is_some());
        clear_own(&dir.0).expect("clear the folder");
        assert!(!dir.0.join(&name).exists());
    }

    #[test]
    fn a_version_8_file_under_an_old_name_can_be_swept_and_is_not_served() {
        let dir = TempDir::new("cache-v8");
        let name = "fsltl_Old Title.glb";
        write_versioned_glb(&dir.0.join(name), "Old Title", Some(8));
        assert_eq!(listed(&dir.0), [name]);
        assert_eq!(current_file(&dir.0, name), None);
        delete_own(&dir.0, name).expect("sweep the old file");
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
        let dir = TempDir::new("cache-damaged");
        let name = write_own(&dir.0, "A");
        let path = dir.0.join(&name);
        let mut glb = fs::read(&path).expect("read the GLB");
        glb.extend_from_slice(b"more");
        fs::write(&path, glb).expect("write the damaged GLB");

        let models = list_own(&dir.0).expect("list the folder");
        assert_eq!(models.len(), 1);
        assert_eq!(
            (&models[0].model_key, models[0].converter_version),
            (&None, None)
        );
        assert!(find_own(&dir.0, "fsltl", "A").is_none());
        assert_eq!(current_file(&dir.0, &name), None);
        assert_eq!(list_current(&dir.0).expect("list for a browser").len(), 0);
        delete_own(&dir.0, &name).expect("sweep the damaged file");
        assert!(!path.exists());
    }

    #[test]
    fn a_browser_is_shown_only_files_of_the_current_version() {
        let dir = TempDir::new("cache-browser");
        let current = write_own(&dir.0, "A");
        let outdated = output_file_name("fsltl", "B");
        write_versioned_glb(&dir.0.join(&outdated), "B", Some(CONVERTER_VERSION - 1));
        let shown = list_current(&dir.0).expect("list for a browser");
        assert_eq!(shown.len(), 1);
        assert_eq!(shown[0].file_name, current);
        assert_eq!(current_file(&dir.0, &outdated), None);
    }
}
