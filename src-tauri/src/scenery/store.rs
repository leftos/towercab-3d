//! The versions on disk: find, install, remove and sweep.

use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use futures_util::StreamExt;
use minisign_verify::PublicKey;
use sha2::{Digest, Sha256};

use crate::scenery::fetch::{fetch_error, file_url, ScenerySource};
use crate::scenery::list::{
    is_airport_code, is_scenery_file_name, read_saved_list, ListedAirport, ListedFile, LIST_PART,
    MANIFEST,
};
use crate::scenery::{
    blocking, create_new_file, disk_error, is_missing_entry, remove_file_if_there, Held,
    SceneryError, SceneryStore,
};

const FILES_FOLDER: &str = "files";
const MANIFEST_PART: &str = "manifest.json.part";

/// An installed version of an airport.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InstalledScenery {
    /// The airport's own release.
    pub release: u32,
    /// The folder that holds its `manifest.json` and models.
    pub folder: PathBuf,
}

/// What is known of one airport from the disk and the saved list.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SceneryStatus {
    pub code: String,
    /// The listed name, or the code when the airport is not listed.
    pub name: String,
    pub installed_release: Option<u32>,
    pub listed_release: Option<u32>,
    /// Bytes of all listed files, when the airport is listed.
    pub listed_size: Option<u64>,
    pub update_available: bool,
}

/// What a request for a file of the store comes to.
#[derive(Debug, PartialEq, Eq)]
pub enum ServedFile {
    /// The path does not have the form `{ICAO}/{release}/{file}`.
    Malformed,
    /// The version is not complete, or the file is not in it.
    Missing,
    Found {
        /// The folder the file must stay inside.
        files: PathBuf,
        /// Its path under `files`, `/`-separated.
        relative: String,
    },
}

/// How far a download is.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct InstallProgress {
    pub done_bytes: u64,
    pub total_bytes: u64,
}

/// A version folder on disk.
#[derive(Debug)]
struct Version {
    release: u32,
    folder: PathBuf,
    /// It holds a `manifest.json`, so all its files were checked.
    complete: bool,
}

/// Whether `path` is a folder and not a link to one. Anything else in its place is logged.
fn is_own_folder(path: &Path) -> io::Result<bool> {
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.is_dir() => Ok(true),
        Ok(_) => {
            tracing::warn!("[Scenery] Leaving {path:?} alone: a link or a file, not a folder");
            Ok(false)
        }
        Err(e) if is_missing_entry(&e) => Ok(false),
        Err(e) => Err(e),
    }
}

fn is_own_file(path: &Path) -> io::Result<bool> {
    match fs::symlink_metadata(path) {
        Ok(metadata) => Ok(metadata.is_file()),
        Err(e) if is_missing_entry(&e) => Ok(false),
        Err(e) => Err(e),
    }
}

/// The names in a folder; none when it is missing. A name that is not Unicode is left out.
fn names_in(folder: &Path) -> io::Result<Vec<String>> {
    let entries = match fs::read_dir(folder) {
        Ok(entries) => entries,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(e),
    };
    let mut names = Vec::new();
    for entry in entries {
        names.extend(entry?.file_name().into_string().ok());
    }
    Ok(names)
}

/// The release a version folder's name stands for: a plain number from 1.
fn version_number(name: &str) -> Option<u32> {
    let number: u32 = name.parse().ok()?;
    (number > 0 && number.to_string() == name).then_some(number)
}

/// The folder of an airport, when it is there and no part of the way to it is a link.
fn airport_folder(root: &Path, code: &str) -> io::Result<Option<PathBuf>> {
    let files = root.join(FILES_FOLDER);
    if !is_airport_code(code) || !is_own_folder(&files)? {
        return Ok(None);
    }
    let folder = files.join(code);
    Ok(is_own_folder(&folder)?.then_some(folder))
}

/// The version folders of an airport, lowest release first.
fn versions(root: &Path, code: &str) -> io::Result<Vec<Version>> {
    let Some(airport) = airport_folder(root, code)? else {
        return Ok(Vec::new());
    };
    let mut versions = Vec::new();
    for name in names_in(&airport)? {
        let Some(release) = version_number(&name) else {
            continue;
        };
        let folder = airport.join(name);
        if is_own_folder(&folder)? {
            let complete = is_own_file(&folder.join(MANIFEST))?;
            versions.push(Version {
                release,
                folder,
                complete,
            });
        }
    }
    versions.sort_by_key(|version| version.release);
    Ok(versions)
}

fn installed_version(root: &Path, code: &str) -> io::Result<Option<InstalledScenery>> {
    let newest = versions(root, code)?
        .into_iter()
        .rfind(|version| version.complete);
    Ok(newest.map(|version| InstalledScenery {
        release: version.release,
        folder: version.folder,
    }))
}

/// `installed_version` for a caller that goes on without an unreadable folder.
fn installed_or_log(root: &Path, code: &str) -> Option<InstalledScenery> {
    installed_version(root, code).unwrap_or_else(|e| {
        disk_error(
            "look for installed scenery in",
            &root.join(FILES_FOLDER).join(code),
            &e,
        );
        None
    })
}

/// The airports that have an entry in the store.
fn stored_codes(root: &Path) -> io::Result<Vec<String>> {
    let files = root.join(FILES_FOLDER);
    if !is_own_folder(&files)? {
        return Ok(Vec::new());
    }
    let mut names = names_in(&files)?;
    names.retain(|name| is_airport_code(name));
    Ok(names)
}

/// Every airport with a complete version, the highest one each, by code.
///
/// It needs the disk alone: no key, list or network. An airport whose folder cannot be read is
/// logged and left out; the error is that of a store that cannot be read at all.
pub fn installed_all(root: &Path) -> io::Result<Vec<(String, InstalledScenery)>> {
    let mut codes = stored_codes(root)?;
    codes.sort();
    Ok(codes
        .into_iter()
        .filter_map(|code| installed_or_log(root, &code).map(|installed| (code, installed)))
        .collect())
}

/// Finds the file a request names as `{ICAO}/{release}/{file}`, in any complete version.
///
/// Only a manifest or a model has a name that is accepted. A link on the way to the file, or in
/// its place, counts as missing.
pub fn served_file(root: &Path, path: &str) -> io::Result<ServedFile> {
    let parts: Vec<&str> = path.split('/').collect();
    let &[code, release, name] = parts.as_slice() else {
        return Ok(ServedFile::Malformed);
    };
    if !is_airport_code(code) || version_number(release).is_none() || !is_scenery_file_name(name) {
        return Ok(ServedFile::Malformed);
    }
    let Some(airport) = airport_folder(root, code)? else {
        return Ok(ServedFile::Missing);
    };
    let folder = airport.join(release);
    let is_there = is_own_folder(&folder)?
        && is_own_file(&folder.join(MANIFEST))?
        && is_own_file(&folder.join(name))?;
    if !is_there {
        return Ok(ServedFile::Missing);
    }
    Ok(ServedFile::Found {
        files: root.join(FILES_FOLDER),
        relative: path.to_string(),
    })
}

fn read_status(root: &Path, key: &PublicKey) -> Vec<SceneryStatus> {
    // Both failures are logged where they happen or here; the other half is still worth showing.
    let list = read_saved_list(root, key).ok().flatten();
    let stored = stored_codes(root).unwrap_or_else(|e| {
        disk_error("list", &root.join(FILES_FOLDER), &e);
        Vec::new()
    });
    let mut listed: BTreeMap<String, Option<ListedAirport>> =
        stored.into_iter().map(|code| (code, None)).collect();
    for airport in list.into_iter().flat_map(|list| list.airports) {
        listed.insert(airport.code.clone(), Some(airport));
    }
    listed
        .into_iter()
        .filter_map(|(code, airport)| airport_status(root, code, airport))
        .collect()
}

/// The status of an airport; none when it is neither listed nor installed.
fn airport_status(
    root: &Path,
    code: String,
    listed: Option<ListedAirport>,
) -> Option<SceneryStatus> {
    let installed_release = installed_or_log(root, &code).map(|installed| installed.release);
    let listed_release = listed.as_ref().map(|airport| airport.release);
    if installed_release.is_none() && listed_release.is_none() {
        return None;
    }
    Some(SceneryStatus {
        installed_release,
        listed_release,
        listed_size: listed.as_ref().map(ListedAirport::total_bytes),
        update_available: installed_release
            .is_some_and(|installed| listed_release > Some(installed)),
        name: listed.map_or_else(|| code.clone(), |airport| airport.name),
        code,
    })
}

// =============================================================================
// Install
// =============================================================================

impl ListedAirport {
    fn total_bytes(&self) -> u64 {
        self.files.iter().map(|file| file.size).sum()
    }

    /// The files in the order they are fetched: the manifest last.
    fn files_manifest_last(&self) -> impl Iterator<Item = &ListedFile> {
        let models = self.files.iter().filter(|file| file.name != MANIFEST);
        models.chain(self.files.iter().filter(|file| file.name == MANIFEST))
    }
}

/// Makes `folder` a folder of the store. A link in its place is an error.
fn ensure_own_folder(folder: &Path) -> io::Result<()> {
    if is_own_folder(folder)? {
        return Ok(());
    }
    fs::create_dir(folder)
}

/// Gives a version an empty folder, clearing what an interrupted install left in it.
fn prepare_version_folder(root: &Path, airport: &ListedAirport) -> Result<PathBuf, SceneryError> {
    let files = root.join(FILES_FOLDER);
    let airport_folder = files.join(&airport.code);
    let folder = airport_folder.join(airport.release.to_string());
    let prepare = || -> io::Result<()> {
        fs::create_dir_all(root)?;
        ensure_own_folder(&files)?;
        ensure_own_folder(&airport_folder)?;
        if is_own_folder(&folder)? {
            fs::remove_dir_all(&folder)?;
        }
        fs::create_dir(&folder)
    };
    prepare().map_err(|e| disk_error("prepare", &folder, &e))?;
    Ok(folder)
}

/// A file being written, with the checksum of what is in it so far.
struct Download {
    path: PathBuf,
    file: File,
    hasher: Sha256,
    written: u64,
}

impl Download {
    fn create(path: PathBuf) -> Result<Self, SceneryError> {
        let file = create_new_file(&path).map_err(|e| disk_error("create", &path, &e))?;
        Ok(Self {
            path,
            file,
            hasher: Sha256::new(),
            written: 0,
        })
    }

    fn write(mut self, chunk: &[u8]) -> Result<Self, SceneryError> {
        self.file
            .write_all(chunk)
            .map_err(|e| disk_error("write", &self.path, &e))?;
        self.hasher.update(chunk);
        self.written += chunk.len() as u64;
        Ok(self)
    }

    /// Checks the file against the list and flushes it to disk.
    fn finish(self, size: u64, sha256: &str) -> Result<(), SceneryError> {
        let found: String = self
            .hasher
            .finalize()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        if self.written != size || found != sha256 {
            let (path, written) = (&self.path, self.written);
            tracing::warn!("[Scenery] Refusing {path:?}: {written} bytes of {size}, SHA-256 {found} for {sha256}");
            return Err(SceneryError::Damaged);
        }
        self.file
            .sync_all()
            .map_err(|e| disk_error("flush", &self.path, &e))
    }
}

/// One airport version on its way into an empty folder.
struct Install<'a, S> {
    source: &'a S,
    held: &'a Held,
    airport: &'a ListedAirport,
    folder: &'a Path,
}

impl<S: ScenerySource> Install<'_, S> {
    /// Fetches and checks every file, then names the manifest, which makes the version installed.
    async fn run(
        &self,
        progress: &mut (dyn FnMut(InstallProgress) + Send),
    ) -> Result<(), SceneryError> {
        let total_bytes = self.airport.total_bytes();
        let mut done_bytes = 0;
        for file in self.airport.files_manifest_last() {
            let mut on_bytes = |bytes: u64| {
                done_bytes += bytes;
                progress(InstallProgress {
                    done_bytes,
                    total_bytes,
                });
            };
            self.download(file, &mut on_bytes).await?;
        }
        let (part, manifest) = (self.folder.join(MANIFEST_PART), self.folder.join(MANIFEST));
        self.held
            .run(move || fs::rename(&part, &manifest).map_err(|e| disk_error("rename", &part, &e)))
            .await
    }

    async fn download(
        &self,
        file: &ListedFile,
        on_bytes: &mut (dyn FnMut(u64) + Send),
    ) -> Result<(), SceneryError> {
        let url = file_url(self.airport.release, &self.airport.code, &file.name);
        let name = if file.name == MANIFEST {
            MANIFEST_PART
        } else {
            &file.name
        };
        let path = self.folder.join(name);
        let mut download = self.held.run(move || Download::create(path)).await?;
        let mut body = self.source.fetch(&url);
        while let Some(chunk) = body.next().await {
            let chunk = chunk.map_err(|e| fetch_error(&url, &e))?;
            let bytes = chunk.len() as u64;
            if download.written + bytes > file.size {
                tracing::warn!(
                    "[Scenery] Refusing {url}: more than the listed {} bytes",
                    file.size
                );
                return Err(SceneryError::Damaged);
            }
            download = self.held.run(move || download.write(&chunk)).await?;
            on_bytes(bytes);
        }
        let (size, sha256) = (file.size, file.sha256.clone());
        self.held.run(move || download.finish(size, &sha256)).await
    }
}

/// What an install has to do, decided from the saved list and the disk.
fn plan_install(
    root: &Path,
    key: &PublicKey,
    code: &str,
) -> Result<Option<(ListedAirport, PathBuf)>, SceneryError> {
    let airports = read_saved_list(root, key)?.map_or_else(Vec::new, |list| list.airports);
    let Some(airport) = airports.into_iter().find(|airport| airport.code == code) else {
        tracing::warn!("[Scenery] {code:?} is not in the saved list");
        return Err(SceneryError::NotListed);
    };
    let installed = installed_version(root, code).map_err(|e| {
        disk_error(
            "look for installed scenery in",
            &root.join(FILES_FOLDER).join(code),
            &e,
        )
    })?;
    if installed.is_some_and(|installed| installed.release >= airport.release) {
        return Ok(None);
    }
    let folder = prepare_version_folder(root, &airport)?;
    Ok(Some((airport, folder)))
}

impl<S: ScenerySource> SceneryStore<S> {
    /// The installed version of an airport, found on disk alone.
    pub fn installed(&self, code: &str) -> Option<InstalledScenery> {
        installed_or_log(&self.root, code)
    }

    /// Every airport that is listed or installed, by code.
    pub async fn status(&self) -> Result<Vec<SceneryStatus>, SceneryError> {
        let (root, key) = (self.root.clone(), self.key.clone());
        blocking(move || Ok(read_status(&root, &key))).await
    }

    /// Installs the listed version of an airport, unless that one or a newer one is installed.
    ///
    /// Waits for a running install or remove, then goes by the list as saved. `progress` is called
    /// as bytes arrive, and not at all when nothing has to be fetched. An older installed version
    /// stays, also when this one fails.
    pub async fn install(
        &self,
        code: &str,
        mut progress: impl FnMut(InstallProgress) + Send,
    ) -> Result<(), SceneryError> {
        let held = Held::take(&self.files_lock).await;
        let (root, key, wanted) = (self.root.clone(), self.key.clone(), code.to_string());
        let Some((airport, folder)) = held.run(move || plan_install(&root, &key, &wanted)).await?
        else {
            return Ok(());
        };
        let install = Install {
            source: &self.source,
            held: &held,
            airport: &airport,
            folder: &folder,
        };
        let result = install.run(&mut progress).await;
        match result {
            Ok(()) => tracing::info!("[Scenery] Installed {code} release {}", airport.release),
            Err(_) => {
                let discard = move || {
                    fs::remove_dir_all(&folder).map_err(|e| disk_error("delete", &folder, &e))
                };
                // The install's own error is the one to report; this one is logged.
                let _ = held.run(discard).await;
            }
        }
        result
    }
}

// =============================================================================
// Remove and sweep
// =============================================================================

/// Logs a failed clean-up step, which the next sweep tries again.
fn log_leftover(path: &Path, result: io::Result<()>) {
    if let Err(e) = result {
        tracing::warn!("[Scenery] Could not delete {path:?}, leaving it for the next sweep: {e}");
    }
}

/// Deletes the folder of an airport when nothing is left in it.
fn remove_airport_folder_if_empty(root: &Path, code: &str) -> io::Result<()> {
    let Some(folder) = airport_folder(root, code)? else {
        return Ok(());
    };
    if fs::read_dir(&folder)?.next().is_none() {
        fs::remove_dir(&folder)?;
    }
    Ok(())
}

fn remove_airport(root: &Path, code: &str) -> Result<(), SceneryError> {
    let airport = root.join(FILES_FOLDER).join(code);
    let versions = versions(root, code).map_err(|e| disk_error("read", &airport, &e))?;
    // Oldest first: when one fails, the newest is still the installed one.
    for version in versions.iter().filter(|version| version.complete) {
        let manifest = version.folder.join(MANIFEST);
        fs::remove_file(&manifest).map_err(|e| disk_error("delete", &manifest, &e))?;
    }
    for version in &versions {
        log_leftover(&version.folder, fs::remove_dir_all(&version.folder));
    }
    log_leftover(&airport, remove_airport_folder_if_empty(root, code));
    Ok(())
}

/// Deletes a version, its manifest first, so that half a version never counts as installed.
fn delete_version(version: &Version) -> io::Result<()> {
    if version.complete {
        fs::remove_file(version.folder.join(MANIFEST))?;
    }
    fs::remove_dir_all(&version.folder)
}

fn sweep_airport(root: &Path, code: &str) -> io::Result<()> {
    let versions = versions(root, code)?;
    let kept = versions
        .iter()
        .rfind(|version| version.complete)
        .map(|version| version.release);
    for version in &versions {
        if Some(version.release) == kept {
            let part = version.folder.join(MANIFEST_PART);
            log_leftover(&part, remove_file_if_there(&part));
        } else {
            log_leftover(&version.folder, delete_version(version));
        }
    }
    remove_airport_folder_if_empty(root, code)
}

fn sweep_airports(root: &Path) {
    let files = root.join(FILES_FOLDER);
    match stored_codes(root) {
        Ok(codes) => {
            for code in codes {
                log_leftover(&files.join(&code), sweep_airport(root, &code));
            }
        }
        Err(e) => log_leftover(&files, Err(e)),
    }
}

/// Deletes superseded and interrupted versions, empty airport folders and temporary files.
///
/// Nothing else may write to the store meanwhile. What cannot be deleted is logged and does not
/// stop the rest.
pub fn sweep(root: &Path) {
    let part = root.join(LIST_PART);
    log_leftover(&part, remove_file_if_there(&part));
    sweep_airports(root);
}

impl<S: ScenerySource> SceneryStore<S> {
    /// Removes every version of an airport. Removing what is not there is fine.
    ///
    /// Waits for a running install or remove. A folder that cannot be deleted is logged and left
    /// for the next sweep; without its manifest it no longer counts as installed.
    pub async fn remove(&self, code: &str) -> Result<(), SceneryError> {
        if !is_airport_code(code) {
            return Ok(());
        }
        let held = Held::take(&self.files_lock).await;
        let (root, code) = (self.root.clone(), code.to_string());
        held.run(move || remove_airport(&root, &code)).await
    }

    /// The free `sweep` of this store, once no install, remove or save of the list runs.
    pub async fn sweep(&self) -> Result<(), SceneryError> {
        // The files lock first: waiting for a long install must not hold up a refresh of the list.
        let files = Held::take(&self.files_lock).await;
        let list = Held::take(&self.list_lock).await;
        let root = self.root.clone();
        files
            .run(move || {
                sweep(&root);
                drop(list);
                Ok(())
            })
            .await
    }
}
