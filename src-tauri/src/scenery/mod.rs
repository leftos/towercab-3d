//! Official airport scenery: the signed list, the downloads and the folder they are stored in.
//!
//! Scenery is published as releases of its own, apart from the app's. The host reads a signed list
//! of airports, downloads an airport's files when asked, and keeps a file only when its size and
//! SHA-256 match the list. Nothing here updates by itself.
//!
//! Under the store's root:
//! - `list.txt`: the last accepted list, whole, with its signature
//! - `files/{ICAO}/{release}/`: one version of an airport, installed once it holds `manifest.json`

mod fetch;
mod list;
mod store;
#[cfg(test)]
mod tests;

use std::fmt;
use std::fs::{self, File, OpenOptions};
use std::io;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use minisign_verify::PublicKey;
use tauri::Manager;
use tokio::sync::{Mutex, OwnedMutexGuard};

pub use fetch::{Body, FetchError, HttpSource, ScenerySource};
pub use store::{
    installed_all, served_file, sweep, InstallProgress, InstalledScenery, SceneryStatus, ServedFile,
};

/// The folder name official scenery has among the mods: `mods/.official/{ICAO}/{release}`. It
/// always means the store, also when the user's mods folder holds a folder of that name.
pub const OFFICIAL_FOLDER: &str = ".official";

/// The folder of this host's scenery store.
pub fn store_root(app: &tauri::AppHandle) -> tauri::Result<PathBuf> {
    Ok(app.path().app_local_data_dir()?.join("scenery"))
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
            Self::Disk => "The scenery folder could not be read or written",
        })
    }
}

impl std::error::Error for SceneryError {}

/// The scenery folder of this host.
pub struct SceneryStore<S> {
    root: PathBuf,
    key: PublicKey,
    source: S,
    /// Held while the saved list is replaced.
    list_lock: Arc<Mutex<()>>,
    /// Held by the one install, remove or sweep that runs.
    files_lock: Arc<Mutex<()>>,
}

impl<S: ScenerySource> SceneryStore<S> {
    /// A store in `root` (created when first written to) that trusts lists signed with `key`.
    pub fn new(root: PathBuf, key: PublicKey, source: S) -> Self {
        Self {
            root,
            key,
            source,
            list_lock: Arc::default(),
            files_lock: Arc::default(),
        }
    }
}

/// A held lock. Blocking work started through it keeps the lock until that work ends, also when
/// the caller is dropped in the meantime.
#[derive(Clone)]
struct Held {
    _guard: Arc<OwnedMutexGuard<()>>,
}

impl Held {
    async fn take(lock: &Arc<Mutex<()>>) -> Self {
        Self {
            _guard: Arc::new(lock.clone().lock_owned().await),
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
