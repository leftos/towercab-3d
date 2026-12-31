//! The model indexes held in memory for the session.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use parking_lot::Mutex;

use crate::msfs::cache::{get_cache_path, load_model_cache, ModelIndexCache};
use crate::msfs::source::{SavedPackage, SourceConfig, AIG_SOURCE, FSLTL_SOURCE};

/// The model index of every source
pub struct ModelIndexStore {
    pub(super) fsltl: SourceIndex,
    pub(super) aig: SourceIndex,
}

impl ModelIndexStore {
    /// `cache_dir` is the app data folder, which holds the cache files
    pub fn new(cache_dir: PathBuf) -> Self {
        ModelIndexStore {
            fsltl: SourceIndex::new(FSLTL_SOURCE, cache_dir.clone()),
            aig: SourceIndex::new(AIG_SOURCE, cache_dir),
        }
    }
}

/// One source's model index, with its cache file as the persistence
pub(super) struct SourceIndex {
    pub(super) config: SourceConfig,
    pub(super) cache_dir: PathBuf,
    /// Held for a whole listing, the save included, so one listing runs at a time. Taken before
    /// `held`, and never by a reader.
    pub(super) scan: Mutex<()>,
    /// Held only to read the cache file once or to copy or replace the index, never during a scan
    /// or a save
    pub(super) held: Mutex<HeldIndex>,
}

/// What a `SourceIndex` has in memory
#[derive(Default)]
pub(super) struct HeldIndex {
    /// Whether the cache file needs no more reading. A missing or unusable file is not read again:
    /// only this process writes it, and a listing puts its index here first.
    file_read: bool,
    index: Option<Arc<ModelIndexCache>>,
    /// Whether a listing of this session made or confirmed `index`. The file's index is last
    /// session's, so models may have been added since.
    listed: bool,
}

impl SourceIndex {
    pub(super) fn new(config: SourceConfig, cache_dir: PathBuf) -> Self {
        SourceIndex {
            config,
            cache_dir,
            scan: Mutex::new(()),
            held: Mutex::new(HeldIndex::default()),
        }
    }

    /// The index of the package at the canonical `package_path`, None when there is none for it
    pub(super) fn index_of(&self, package_path: &str) -> Option<Arc<ModelIndexCache>> {
        self.index_of_with(package_path, load_model_cache)
    }

    /// `index_of`, with `read` loading the cache file
    pub(super) fn index_of_with(
        &self,
        package_path: &str,
        read: impl FnOnce(&Path, &str) -> std::io::Result<Option<ModelIndexCache>>,
    ) -> Option<Arc<ModelIndexCache>> {
        self.held_index(package_path, read).map(|(index, _)| index)
    }

    /// Make a listing's index the one every reader gets. False, changing nothing, when the settings
    /// name another package: the index is of a folder the user has left.
    pub(super) fn publish(&self, index: Arc<ModelIndexCache>, saved_package: SavedPackage) -> bool {
        // Before the lock: this reads the settings file, and no reader may wait for that
        if saved_package().as_ref() != Some(&index.package_path) {
            return false;
        }
        let mut held = self.held.lock();
        held.index = Some(index);
        held.file_read = true;
        held.listed = true;
        true
    }

    /// Record that a listing found the index in memory still right. Called under `scan`, so it is
    /// the index the listing planned from.
    pub(super) fn confirm(&self) {
        self.held.lock().listed = true;
    }

    /// The index of the package at the canonical `package_path`, and whether it was listed in this
    /// session. The file is read under the lock, so two first requests read it once and a slow read
    /// never replaces a newer index.
    pub(super) fn held_index(
        &self,
        package_path: &str,
        read: impl FnOnce(&Path, &str) -> std::io::Result<Option<ModelIndexCache>>,
    ) -> Option<(Arc<ModelIndexCache>, bool)> {
        let mut held = self.held.lock();
        if !held.file_read {
            match read(&self.cache_dir, self.config.source) {
                Ok(index) => {
                    held.index = index.map(Arc::new);
                    held.file_read = true;
                }
                Err(e) => {
                    tracing::warn!(
                        "[MSFSDetection] Cannot read {} cache {}: {}",
                        self.config.source,
                        get_cache_path(&self.cache_dir, self.config.source).display(),
                        e
                    );
                }
            }
        }
        let index = held.index.as_ref()?;
        (index.package_path == package_path).then(|| (Arc::clone(index), held.listed))
    }
}
