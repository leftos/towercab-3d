//! Official airport scenery: the signed list, the downloads and the folder they are stored in.
//!
//! Scenery is published as GitHub releases of its own, apart from the app's. The host reads a signed list
//! of airports, downloads an airport's files when asked, and keeps a file only when its size and
//! SHA-256 match the list. Nothing here updates by itself.
//!
//! Under the store's root:
//! - `list.txt`: the last accepted list, whole, with its signature
//! - `files/{ICAO}/{version}/`: one version of an airport, installed once it holds `manifest.json`
//! - `cards/{ICAO}-{sha256}.webp`: the picture of a listed airport, whole, installed or not
//! - `water/{ICAO}.json.gz`: the lakes and rivers around an airport, the last that were fetched

pub mod commands;
mod fetch;
mod list;
mod store;
#[cfg(test)]
mod test_support;
#[cfg(test)]
mod tests;
mod version;
mod water;
#[cfg(test)]
mod water_tests;

use std::collections::HashMap;
use std::fmt;
use std::fs::{self, File, OpenOptions};
use std::future::Future;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex as SyncMutex, PoisonError};

use minisign_verify::PublicKey;
use serde::ser::{Serialize, SerializeStruct, Serializer};
use tauri::Manager;
use tokio::sync::{watch, Mutex, OwnedMutexGuard};

pub use fetch::{Body, FetchError, HttpSource, ScenerySource};
pub use store::{
    installed_all, served_file, sweep, AirportStatus, InstallProgress, InstalledScenery, ReadState,
    SceneryStatus, ServedFile,
};
pub use version::SceneryVersion;

/// The folder name official scenery has among the mods: `mods/.official/{ICAO}/{version}`. It
/// always means the store, also when the user's mods folder holds a folder of that name.
pub const OFFICIAL_FOLDER: &str = ".official";

/// The folder of this host's scenery store.
pub fn store_root(app: &tauri::AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().app_local_data_dir()?.join("scenery"))
}

/// The folder that stands in for the published water files: `TC3D_WATER_DIR`, in debug builds only.
pub fn water_folder() -> Option<PathBuf> {
    if !cfg!(debug_assertions) {
        return None;
    }
    let folder = std::env::var_os("TC3D_WATER_DIR")?;
    (!folder.is_empty()).then(|| PathBuf::from(folder))
}

/// Why a scenery operation failed. The text is fit for a user and names no path or address; the
/// log line written with it does.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SceneryError {
    /// The server could not be reached, answered with an error, or broke off.
    Unavailable,
    /// The list is not signed with the store's key, breaks a rule, or is older than the saved one.
    Untrusted,
    /// A downloaded file does not have the size or the checksum the list gives.
    Damaged,
    /// The saved list does not hold the airport, or there is no saved list.
    NotListed,
    /// The listed version has a format this app cannot draw.
    NeedsNewerApp,
    /// A download of the airport is queued or running already.
    AlreadyDownloading,
    /// This build cannot verify or fetch scenery.
    NotAvailable,
    /// The download was cancelled before the version was installed.
    Cancelled,
    /// A file or folder of the store could not be read, written or deleted.
    Disk,
}

impl fmt::Display for SceneryError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::Unavailable => {
                "The scenery server could not be reached or did not answer correctly"
            }
            Self::Untrusted => "The scenery list could not be trusted",
            Self::Damaged => "A downloaded scenery file is damaged",
            Self::NotListed => "The airport is not in the scenery list",
            Self::NeedsNewerApp => "This scenery needs a newer TowerCab 3D",
            Self::AlreadyDownloading => "This airport's scenery is already downloading",
            Self::NotAvailable => "Scenery downloads are not available in this version",
            Self::Cancelled => "The download was cancelled",
            Self::Disk => "The scenery folder could not be read or written",
        })
    }
}

impl std::error::Error for SceneryError {}

impl SceneryError {
    /// The name a page tells the errors apart by.
    fn kind(self) -> &'static str {
        match self {
            Self::Unavailable => "unavailable",
            Self::Untrusted => "untrusted",
            Self::Damaged => "damaged",
            Self::NotListed => "notListed",
            Self::NeedsNewerApp => "needsNewerApp",
            Self::AlreadyDownloading => "alreadyDownloading",
            Self::NotAvailable => "notAvailable",
            Self::Cancelled => "cancelled",
            Self::Disk => "disk",
        }
    }
}

/// An error reaches a page as `{kind, message}`.
impl Serialize for SceneryError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut error = serializer.serialize_struct("SceneryError", 2)?;
        error.serialize_field("kind", self.kind())?;
        error.serialize_field("message", &self.to_string())?;
        error.end()
    }
}

/// Tells an install to stop. Every clone is the same signal, and it cannot be taken back.
#[derive(Debug, Clone, Default)]
pub struct Cancel(Arc<watch::Sender<bool>>);

impl Cancel {
    pub fn cancel(&self) {
        self.0.send_replace(true);
    }

    fn is_cancelled(&self) -> bool {
        *self.0.borrow()
    }

    /// Waits for `work`, or gives up on it as soon as the signal comes.
    async fn or_cancelled<T>(&self, work: impl Future<Output = T>) -> Result<T, SceneryError> {
        tokio::select! {
            biased;
            () = self.cancelled() => Err(SceneryError::Cancelled),
            done = work => Ok(done),
        }
    }

    async fn cancelled(&self) {
        let mut signal = self.0.subscribe();
        // It fails only once every sender is gone, and `self` is one.
        let _ = signal.wait_for(|cancelled| *cancelled).await;
    }
}

/// Who publishes scenery: the key its lists are signed with, and where its files come from.
pub struct Publisher<S> {
    key: PublicKey,
    source: S,
}

impl<S: ScenerySource> Publisher<S> {
    pub fn new(key: PublicKey, source: S) -> Self {
        Self { key, source }
    }

    pub fn key(&self) -> &PublicKey {
        &self.key
    }
}

/// Locks by airport code.
#[derive(Default)]
struct CodeLocks(SyncMutex<HashMap<String, Arc<Mutex<()>>>>);

impl CodeLocks {
    fn of(&self, code: &str) -> Arc<Mutex<()>> {
        let mut locks = self.0.lock().unwrap_or_else(PoisonError::into_inner);
        locks.entry(code.to_string()).or_default().clone()
    }
}

/// The scenery folder of this host, with the locks on it.
///
/// An install takes the download lock, then its airport's; a removal its airport's alone. The list
/// lock, a card's lock and a water file's are never held together with another.
pub struct SceneryStore {
    root: PathBuf,
    /// Held from before the list is fetched until it is saved.
    list_lock: Arc<Mutex<()>>,
    /// Held by the one install that runs.
    download_lock: Arc<Mutex<()>>,
    /// Held while the versions of an airport change.
    airport_locks: CodeLocks,
    /// Held while the card of an airport is looked for and fetched. No other work waits for one.
    card_locks: CodeLocks,
    /// Held while the water file of an airport is looked for and fetched. No other work waits for one.
    water_locks: CodeLocks,
    /// Runs once, right after a manifest got its name.
    #[cfg(test)]
    after_rename: tests::Hook,
}

impl SceneryStore {
    /// A store in `root`, which is created when first written to.
    pub fn new(root: PathBuf) -> Self {
        Self {
            root,
            list_lock: Arc::default(),
            download_lock: Arc::default(),
            airport_locks: CodeLocks::default(),
            card_locks: CodeLocks::default(),
            water_locks: CodeLocks::default(),
            #[cfg(test)]
            after_rename: tests::Hook::default(),
        }
    }

    fn airport_lock(&self, code: &str) -> Arc<Mutex<()>> {
        self.airport_locks.of(code)
    }
}

/// Locks that are held. Blocking work started through them keeps them until that work ends, also
/// when the caller is dropped in the meantime.
#[derive(Clone)]
struct Held {
    _guards: Arc<Vec<OwnedMutexGuard<()>>>,
}

impl Held {
    async fn take(lock: &Arc<Mutex<()>>) -> Self {
        Self::new(vec![lock.clone().lock_owned().await])
    }

    fn new(guards: Vec<OwnedMutexGuard<()>>) -> Self {
        Self {
            _guards: Arc::new(guards),
        }
    }

    async fn run<T, F>(&self, work: F) -> Result<T, SceneryError>
    where
        T: Send + 'static,
        F: FnOnce() -> Result<T, SceneryError> + Send + 'static,
    {
        let held = self.clone();
        blocking(move || {
            let result = work();
            drop(held);
            result
        })
        .await
    }
}

/// Runs file work off the async threads.
async fn blocking<T, F>(work: F) -> Result<T, SceneryError>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, SceneryError> + Send + 'static,
{
    tokio::task::spawn_blocking(work).await.unwrap_or_else(|e| {
        tracing::error!("[Scenery] File work did not finish: {e}");
        Err(SceneryError::Disk)
    })
}

/// Logs a failed file operation.
fn disk_error(action: &str, path: &Path, error: &io::Error) -> SceneryError {
    tracing::error!("[Scenery] Failed to {action} {path:?}: {error}");
    SceneryError::Disk
}

/// Whether a `symlink_metadata` error means no entry is at that path: none there, a file where a
/// folder was expected, or a name the file system cannot hold.
pub(crate) fn is_missing_entry(error: &io::Error) -> bool {
    matches!(
        error.kind(),
        io::ErrorKind::NotFound | io::ErrorKind::NotADirectory | io::ErrorKind::InvalidFilename
    )
}

/// Deletes a file, or the link in its place, when there is one.
fn remove_file_if_there(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e),
        _ => Ok(()),
    }
}

/// Creates a file that must not be there yet, so that no link is written through.
fn create_new_file(path: &Path) -> io::Result<File> {
    OpenOptions::new().write(true).create_new(true).open(path)
}

/// Writes `path` through the temporary file `part`, so that a reader never sees half of it.
fn write_whole(part: &Path, path: &Path, bytes: &[u8]) -> io::Result<()> {
    remove_file_if_there(part)?;
    let mut file = create_new_file(part)?;
    file.write_all(bytes)?;
    file.sync_all()?;
    drop(file);
    fs::rename(part, path)
}
