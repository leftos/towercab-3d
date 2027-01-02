//! The versions and the cards on disk: find, install, fetch, remove and sweep.

use std::collections::{BTreeMap, HashSet};
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use futures_util::StreamExt;
use minisign_verify::PublicKey;
use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::scenery::fetch::{fetch_error, file_url, ScenerySource};
use crate::scenery::list::{
    is_airport_code, is_scenery_file_name, read_list_file, read_saved_list, ListedAirport,
    ListedCab, ListedCard, ListedFile, CARD, LIST_PART, MANIFEST,
};
use crate::scenery::water::sweep_water;
use crate::scenery::{
    blocking, create_new_file, disk_error, is_missing_entry, remove_file_if_there, write_whole,
    Body, Cancel, Held, Publisher, SceneryError, SceneryStore, SceneryVersion,
};

const FILES_FOLDER: &str = "files";
const CARDS_FOLDER: &str = "cards";
/// What the name of a card ends with while it is written.
const CARD_PART_SUFFIX: &str = ".part";
const MANIFEST_PART: &str = "manifest.json.part";

/// An installed version of an airport.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct InstalledScenery {
    pub version: SceneryVersion,
    /// The folder that holds its `manifest.json` and models.
    pub folder: PathBuf,
}

/// How a part of the store could be read.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ReadState {
    /// It is there, and all of it was read.
    Ok,
    /// Nothing is there yet, or a list that a refresh replaces.
    None,
    /// Something is there that could not be read, or only in part.
    Unreadable,
}

/// What is known of all scenery from the disk alone.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneryStatus {
    /// Every airport that is listed or installed, by code.
    pub airports: Vec<AirportStatus>,
    /// The installed versions.
    pub store: ReadState,
    /// The saved list.
    pub list: ReadState,
}

/// What is known of one airport from the disk and the saved list.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AirportStatus {
    pub code: String,
    /// The listed name, or the code when the airport is not listed.
    pub name: String,
    pub installed_version: Option<SceneryVersion>,
    pub listed_version: Option<SceneryVersion>,
    /// Bytes of all listed files; none when the airport is not listed, or its files are of a format
    /// this app cannot read.
    pub listed_size: Option<u64>,
    pub update_available: bool,
    /// The listed version cannot be drawn, and so not installed, by this app.
    pub needs_newer_app: bool,
    /// The list gives a picture for the airport's card.
    pub has_card: bool,
    /// The tower cab the list gives the airport.
    pub cab: Option<ListedCab>,
}

/// What a request for a file of the store comes to.
#[derive(Debug, PartialEq, Eq)]
pub enum ServedFile {
    /// The path does not have the form `{ICAO}/{version}/{file}`.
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
struct VersionFolder {
    version: SceneryVersion,
    folder: PathBuf,
    /// It holds a `manifest.json`, so all its files were checked.
    complete: bool,
}

/// What stands where the store has a folder.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum FolderEntry {
    Folder,
    Missing,
    /// A link, also one to a folder, or a file.
    Other,
}

/// Looks at `path` without following a link. Anything but a folder in its place is logged.
fn folder_entry(path: &Path) -> io::Result<FolderEntry> {
    match fs::symlink_metadata(path) {
        Ok(metadata) if metadata.is_dir() => Ok(FolderEntry::Folder),
        Ok(_) => {
            tracing::warn!("[Scenery] Leaving {path:?} alone: a link or a file, not a folder");
            Ok(FolderEntry::Other)
        }
        Err(e) if is_missing_entry(&e) => Ok(FolderEntry::Missing),
        Err(e) => Err(e),
    }
}

pub(super) fn is_own_folder(path: &Path) -> io::Result<bool> {
    Ok(folder_entry(path)? == FolderEntry::Folder)
}

pub(super) fn is_own_file(path: &Path) -> io::Result<bool> {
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

/// The folder of an airport, when it is there and no part of the way to it is a link.
fn airport_folder(root: &Path, code: &str) -> io::Result<Option<PathBuf>> {
    let files = root.join(FILES_FOLDER);
    if !is_airport_code(code) || !is_own_folder(&files)? {
        return Ok(None);
    }
    let folder = files.join(code);
    Ok(is_own_folder(&folder)?.then_some(folder))
}

/// The version folders of an airport, lowest version first. A folder whose name is not exactly a
/// version is not the store's, and is left out.
fn versions(root: &Path, code: &str) -> io::Result<Vec<VersionFolder>> {
    let Some(airport) = airport_folder(root, code)? else {
        return Ok(Vec::new());
    };
    let mut versions = Vec::new();
    for name in names_in(&airport)? {
        let Ok(version) = name.parse::<SceneryVersion>() else {
            continue;
        };
        let folder = airport.join(name);
        if is_own_folder(&folder)? {
            let complete = is_own_file(&folder.join(MANIFEST))?;
            versions.push(VersionFolder {
                version,
                folder,
                complete,
            });
        }
    }
    versions.sort_by_key(|found| found.version);
    Ok(versions)
}

fn installed_version(root: &Path, code: &str) -> io::Result<Option<InstalledScenery>> {
    let newest = versions(root, code)?
        .into_iter()
        .rfind(|found| found.complete);
    Ok(newest.map(|found| InstalledScenery {
        version: found.version,
        folder: found.folder,
    }))
}

/// `installed_version`, with its error logged.
fn read_installed(root: &Path, code: &str) -> Result<Option<InstalledScenery>, SceneryError> {
    installed_version(root, code).map_err(|e| {
        let folder = root.join(FILES_FOLDER).join(code);
        disk_error("look for installed scenery in", &folder, &e)
    })
}

/// The installed version, for a caller that goes on without an unreadable folder.
fn installed_or_log(root: &Path, code: &str) -> Option<InstalledScenery> {
    read_installed(root, code).unwrap_or(None)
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

/// Finds the file a request names as `{ICAO}/{version}/{file}`, in any complete version.
///
/// Only a manifest or a model has a name that is accepted. A link on the way to the file, or in
/// its place, counts as missing.
pub fn served_file(root: &Path, path: &str) -> io::Result<ServedFile> {
    let parts: Vec<&str> = path.split('/').collect();
    let &[code, version, name] = parts.as_slice() else {
        return Ok(ServedFile::Malformed);
    };
    let is_version = version.parse::<SceneryVersion>().is_ok();
    if !is_airport_code(code) || !is_version || !is_scenery_file_name(name) {
        return Ok(ServedFile::Malformed);
    }
    let Some(airport) = airport_folder(root, code)? else {
        return Ok(ServedFile::Missing);
    };
    let folder = airport.join(version);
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

fn read_status(root: &Path, key: Option<&PublicKey>) -> SceneryStatus {
    let (list, listed) = read_listed(root, key);
    let (mut store, stored) = read_stored(root);
    let mut rows: BTreeMap<String, Option<ListedAirport>> =
        stored.into_iter().map(|code| (code, None)).collect();
    for airport in listed {
        rows.insert(airport.code.clone(), Some(airport));
    }
    let mut airports = Vec::new();
    for (code, listed) in rows {
        let installed = read_installed(root, &code).unwrap_or_else(|_| {
            store = ReadState::Unreadable;
            None
        });
        airports.extend(airport_status(code, listed, installed));
    }
    SceneryStatus {
        airports,
        store,
        list,
    }
}

/// The airports of the saved list. Without a key no list can be verified, so none is used.
fn read_listed(root: &Path, key: Option<&PublicKey>) -> (ReadState, Vec<ListedAirport>) {
    let read = match key {
        Some(key) => read_saved_list(root, key),
        None => read_list_file(root).map(|_| None),
    };
    match read {
        Ok(Some(list)) => (ReadState::Ok, list.airports),
        Ok(None) => (ReadState::None, Vec::new()),
        Err(_) => (ReadState::Unreadable, Vec::new()),
    }
}

/// The airports that have an entry in the store.
fn read_stored(root: &Path) -> (ReadState, Vec<String>) {
    let read = || Ok((store_state(root)?, stored_codes(root)?));
    let (state, codes) = read().unwrap_or_else(|e: io::Error| {
        disk_error("list", &root.join(FILES_FOLDER), &e);
        (ReadState::Unreadable, Vec::new())
    });
    let files = root.join(FILES_FOLDER);
    let is_blocked =
        |code: &String| matches!(folder_entry(&files.join(code)), Ok(FolderEntry::Other));
    if codes.iter().any(is_blocked) {
        return (ReadState::Unreadable, codes);
    }
    (state, codes)
}

/// Whether there is a store in `root`. A link or a file in its place counts as unreadable, since
/// nothing can be installed there.
fn store_state(root: &Path) -> io::Result<ReadState> {
    Ok(match folder_entry(&root.join(FILES_FOLDER))? {
        FolderEntry::Folder => ReadState::Ok,
        FolderEntry::Other => ReadState::Unreadable,
        FolderEntry::Missing if fs::symlink_metadata(root).is_ok() && !root.is_dir() => {
            ReadState::Unreadable
        }
        FolderEntry::Missing => ReadState::None,
    })
}

/// The status of an airport; none when it is neither listed nor installed.
fn airport_status(
    code: String,
    listed: Option<ListedAirport>,
    installed: Option<InstalledScenery>,
) -> Option<AirportStatus> {
    let installed_version = installed.map(|installed| installed.version);
    let listed_version = listed.as_ref().map(|airport| airport.version);
    if installed_version.is_none() && listed_version.is_none() {
        return None;
    }
    let needs_newer_app = listed.as_ref().is_some_and(ListedAirport::needs_newer_app);
    let readable = listed.as_ref().filter(|_| !needs_newer_app);
    Some(AirportStatus {
        installed_version,
        listed_version,
        listed_size: readable.map(ListedAirport::total_bytes),
        update_available: !needs_newer_app
            && installed_version.is_some_and(|installed| listed_version > Some(installed)),
        needs_newer_app,
        has_card: listed
            .as_ref()
            .is_some_and(|airport| airport.card.is_some()),
        cab: listed.as_ref().and_then(|airport| airport.cab.clone()),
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

/// Makes `folder` a folder of the store, also when another task makes it at the same time. A link in
/// its place is an error.
pub(super) fn ensure_own_folder(folder: &Path) -> io::Result<()> {
    if is_own_folder(folder)? {
        return Ok(());
    }
    match fs::create_dir(folder) {
        Err(e) if e.kind() == io::ErrorKind::AlreadyExists && is_own_folder(folder)? => Ok(()),
        created => created,
    }
}

pub(super) fn hex(digest: &[u8]) -> String {
    digest.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// Gives a version an empty folder, clearing what an interrupted install left in it.
fn prepare_version_folder(root: &Path, airport: &ListedAirport) -> Result<PathBuf, SceneryError> {
    let files = root.join(FILES_FOLDER);
    let airport_folder = files.join(&airport.code);
    let folder = airport_folder.join(airport.version.to_string());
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
        let found = hex(&self.hasher.finalize());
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
    cancel: &'a Cancel,
    held: &'a Held,
    airport: &'a ListedAirport,
    folder: &'a Path,
    #[cfg(test)]
    after_rename: &'a crate::scenery::tests::Hook,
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
            if self.cancel.is_cancelled() {
                return Err(SceneryError::Cancelled);
            }
            let mut on_bytes = |bytes: u64| {
                done_bytes += bytes;
                progress(InstallProgress {
                    done_bytes,
                    total_bytes,
                });
            };
            self.download(file, &mut on_bytes).await?;
        }
        self.name_manifest().await
    }

    /// The last moment a cancel is heard is right before the rename, in the same file work: once
    /// the rename has started, the version is installed.
    async fn name_manifest(&self) -> Result<(), SceneryError> {
        let (part, manifest) = (self.folder.join(MANIFEST_PART), self.folder.join(MANIFEST));
        let cancel = self.cancel.clone();
        #[cfg(test)]
        let after_rename = self.after_rename.clone();
        let rename = move || {
            if cancel.is_cancelled() {
                return Err(SceneryError::Cancelled);
            }
            fs::rename(&part, &manifest).map_err(|e| disk_error("rename", &part, &e))?;
            #[cfg(test)]
            after_rename.run();
            Ok(())
        };
        self.held.run(rename).await
    }

    async fn download(
        &self,
        file: &ListedFile,
        on_bytes: &mut (dyn FnMut(u64) + Send),
    ) -> Result<(), SceneryError> {
        let url = file_url(&self.airport.code, self.airport.version, &file.name);
        let name = if file.name == MANIFEST {
            MANIFEST_PART
        } else {
            &file.name
        };
        let path = self.folder.join(name);
        let mut download = self.held.run(move || Download::create(path)).await?;
        let mut body = self.source.fetch(&url);
        while let Some(chunk) = self.cancel.or_cancelled(body.next()).await? {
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
    if airport.needs_newer_app() {
        tracing::warn!("[Scenery] {code} has format {}", airport.format);
        return Err(SceneryError::NeedsNewerApp);
    }
    let installed = read_installed(root, code)?;
    if installed.is_some_and(|installed| installed.version >= airport.version) {
        return Ok(None);
    }
    let folder = prepare_version_folder(root, &airport)?;
    Ok(Some((airport, folder)))
}

impl SceneryStore {
    /// What is installed and what is listed. Without a `key` the list counts as none.
    pub async fn status(&self, key: Option<&PublicKey>) -> Result<SceneryStatus, SceneryError> {
        let (root, key) = (self.root.clone(), key.cloned());
        blocking(move || Ok(read_status(&root, key.as_ref()))).await
    }

    /// Installs the listed version of an airport, unless that one or a newer one is installed.
    /// Gives whether it installed one.
    ///
    /// Waits for a running install, and for a removal at the same airport, then goes by the list as
    /// saved. `progress` is called as bytes arrive, and not at all when nothing has to be fetched.
    /// An older installed version stays, also when this one fails.
    ///
    /// `cancel` is heard until the last moment before the version counts as installed. After
    /// `Cancelled`, nothing of the new version is left.
    pub async fn install<S: ScenerySource>(
        &self,
        publisher: &Publisher<S>,
        code: &str,
        cancel: &Cancel,
        mut progress: impl FnMut(InstallProgress) + Send,
    ) -> Result<bool, SceneryError> {
        if !is_airport_code(code) {
            tracing::warn!("[Scenery] {code:?} is not an airport code");
            return Err(SceneryError::NotListed);
        }
        let held = self.queue(code, cancel).await?;
        let (root, key, wanted) = (self.root.clone(), publisher.key.clone(), code.to_string());
        let Some((airport, folder)) = held.run(move || plan_install(&root, &key, &wanted)).await?
        else {
            return Ok(false);
        };
        let install = Install {
            source: &publisher.source,
            cancel,
            held: &held,
            airport: &airport,
            folder: &folder,
            #[cfg(test)]
            after_rename: &self.after_rename,
        };
        let result = install.run(&mut progress).await;
        match result {
            Ok(()) => tracing::info!("[Scenery] Installed {code} version {}", airport.version),
            Err(_) => {
                let discard = move || {
                    fs::remove_dir_all(&folder).map_err(|e| disk_error("delete", &folder, &e))
                };
                // The install's own error is the one to report; this one is logged.
                let _ = held.run(discard).await;
            }
        }
        result.map(|()| true)
    }

    /// Waits for an install's turn: the one download, then the airport.
    async fn queue(&self, code: &str, cancel: &Cancel) -> Result<Held, SceneryError> {
        let download = self.download_lock.clone().lock_owned();
        let download = cancel.or_cancelled(download).await?;
        let airport = self.airport_lock(code).lock_owned();
        let airport = cancel.or_cancelled(airport).await?;
        Ok(Held::new(vec![download, airport]))
    }
}

// =============================================================================
// Cards
// =============================================================================

/// The name holds the checksum, so a file under it is the picture the list means.
fn card_name(code: &str, card: &ListedCard) -> String {
    format!("{code}-{}.webp", card.sha256)
}

/// The card that the saved list gives an airport.
struct WantedCard {
    listed: ListedCard,
    url: String,
    path: PathBuf,
    is_on_disk: bool,
}

fn find_card(root: &Path, key: &PublicKey, code: &str) -> Result<WantedCard, SceneryError> {
    let airports = read_saved_list(root, key)?.map_or_else(Vec::new, |list| list.airports);
    let airport = airports.into_iter().find(|airport| airport.code == code);
    let Some((version, listed)) =
        airport.and_then(|airport| Some((airport.version, airport.card?)))
    else {
        tracing::warn!("[Scenery] The saved list has no card for {code}");
        return Err(SceneryError::NotListed);
    };
    let folder = root.join(CARDS_FOLDER);
    let path = folder.join(card_name(code, &listed));
    let look = || Ok(is_own_folder(&folder)? && is_own_file(&path)?);
    let is_on_disk = look().map_err(|e| disk_error("look for", &path, &e))?;
    Ok(WantedCard {
        listed,
        url: file_url(code, version, CARD),
        path,
        is_on_disk,
    })
}

fn save_card(root: &Path, path: &Path, bytes: &[u8]) -> Result<(), SceneryError> {
    let mut part = path.as_os_str().to_owned();
    part.push(CARD_PART_SUFFIX);
    let part = PathBuf::from(part);
    let write = || {
        fs::create_dir_all(root)?;
        ensure_own_folder(&root.join(CARDS_FOLDER))?;
        write_whole(&part, path, bytes)
    };
    write().map_err(|e| disk_error("save a card through", &part, &e))
}

/// The file names of the cards the saved list names; none when no list can be read and trusted.
fn listed_cards(root: &Path, key: Option<&PublicKey>) -> Option<HashSet<String>> {
    let list = read_saved_list(root, key?).ok()??;
    let names = list
        .airports
        .iter()
        .filter_map(|airport| Some(card_name(&airport.code, airport.card.as_ref()?)));
    Some(names.collect())
}

/// The names in a folder of the store; none when it is missing or a link, or, logged, when it cannot
/// be read.
pub(super) fn names_to_sweep(folder: &Path) -> Vec<String> {
    let names = match is_own_folder(folder) {
        Ok(true) => names_in(folder),
        Ok(false) => Ok(Vec::new()),
        Err(e) => Err(e),
    };
    names.unwrap_or_else(|e| {
        log_leftover(folder, Err(e));
        Vec::new()
    })
}

/// Deletes half-written cards, and with a list to go by every card it does not name.
fn sweep_cards(root: &Path, key: Option<&PublicKey>) {
    let folder = root.join(CARDS_FOLDER);
    let names = names_to_sweep(&folder);
    let listed = listed_cards(root, key);
    let is_unlisted = |name: &String| listed.as_ref().is_some_and(|cards| !cards.contains(name));
    for name in names {
        if name.ends_with(CARD_PART_SUFFIX) || is_unlisted(&name) {
            let path = folder.join(name);
            log_leftover(&path, remove_file_if_there(&path));
        }
    }
}

/// Reads the body of `url` into memory, never more of it than the list says it has, and checks it
/// against the listed size and checksum.
pub(super) async fn read_checked(
    url: &str,
    mut body: Body,
    size: u64,
    sha256: &str,
) -> Result<Vec<u8>, SceneryError> {
    let mut bytes = Vec::new();
    while let Some(chunk) = body.next().await {
        let chunk = chunk.map_err(|e| fetch_error(url, &e))?;
        if (bytes.len() + chunk.len()) as u64 > size {
            tracing::warn!("[Scenery] Refusing {url}: more than the listed {size} bytes");
            return Err(SceneryError::Damaged);
        }
        bytes.extend_from_slice(&chunk);
    }
    let found = hex(&Sha256::digest(&bytes));
    if bytes.len() as u64 != size || found != sha256 {
        let read = bytes.len();
        tracing::warn!(
            "[Scenery] Refusing {url}: {read} bytes of {size}, SHA-256 {found} for {sha256}"
        );
        return Err(SceneryError::Damaged);
    }
    Ok(bytes)
}

impl SceneryStore {
    /// The file of an airport's card, fetched when the one the saved list names is not on disk.
    ///
    /// `NotListed` when the list has no such airport, or no card for it. Waits only for another call
    /// for the same airport's card, and nothing else waits for this one.
    pub async fn card<S: ScenerySource>(
        &self,
        publisher: &Publisher<S>,
        code: &str,
    ) -> Result<PathBuf, SceneryError> {
        if !is_airport_code(code) {
            tracing::warn!("[Scenery] {code:?} is not an airport code");
            return Err(SceneryError::NotListed);
        }
        let held = Held::take(&self.card_locks.of(code)).await;
        let (root, key, wanted) = (self.root.clone(), publisher.key.clone(), code.to_string());
        let card = held.run(move || find_card(&root, &key, &wanted)).await?;
        if card.is_on_disk {
            return Ok(card.path);
        }
        let body = publisher.source.fetch(&card.url);
        let bytes = read_checked(&card.url, body, card.listed.size, &card.listed.sha256).await?;
        let root = self.root.clone();
        let save = move || save_card(&root, &card.path, &bytes).map(|()| card.path);
        held.run(save).await
    }
}

// =============================================================================
// Remove and sweep
// =============================================================================

/// Logs a failed clean-up step, which the next sweep tries again.
pub(super) fn log_leftover(path: &Path, result: io::Result<()>) {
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

/// Gives whether a version was installed.
fn remove_airport(root: &Path, code: &str) -> Result<bool, SceneryError> {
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
    Ok(versions.iter().any(|version| version.complete))
}

/// Deletes a version, its manifest first, so that half a version never counts as installed.
fn delete_version(version: &VersionFolder) -> io::Result<()> {
    if version.complete {
        fs::remove_file(version.folder.join(MANIFEST))?;
    }
    fs::remove_dir_all(&version.folder)
}

fn sweep_airport(root: &Path, code: &str) -> io::Result<()> {
    let versions = versions(root, code)?;
    let kept = versions
        .iter()
        .rfind(|found| found.complete)
        .map(|found| found.version);
    for found in &versions {
        if Some(found.version) == kept {
            let part = found.folder.join(MANIFEST_PART);
            log_leftover(&part, remove_file_if_there(&part));
        } else {
            log_leftover(&found.folder, delete_version(found));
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

/// Deletes superseded and interrupted versions, empty airport folders and temporary files,
/// and the cards the saved list does not name. Of the water files only the temporary ones go.
///
/// Without a `key`, or a list that can be read and trusted, every whole card stays. This is the only
/// place that deletes one, so the path of a card stays good until the app ends. Nothing else may write to the store meanwhile. What cannot be deleted is logged and does not
/// stop the rest.
pub fn sweep(root: &Path, key: Option<&PublicKey>) {
    let part = root.join(LIST_PART);
    log_leftover(&part, remove_file_if_there(&part));
    sweep_cards(root, key);
    sweep_water(root);
    sweep_airports(root);
}

impl SceneryStore {
    /// Removes every version of an airport. Gives whether one was installed; removing what is not
    /// there is fine.
    ///
    /// Waits for an install at the same airport, and for no other. A folder that cannot be deleted
    /// is logged and left for the next sweep; without its manifest it no longer counts as
    /// installed. After an error the installed version is still the one it was.
    pub async fn remove(&self, code: &str) -> Result<bool, SceneryError> {
        if !is_airport_code(code) {
            return Ok(false);
        }
        let held = Held::take(&self.airport_lock(code)).await;
        let (root, code) = (self.root.clone(), code.to_string());
        held.run(move || remove_airport(&root, &code)).await
    }
}
