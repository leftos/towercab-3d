//! What the cache folder holds, remembered: each own file with the size and modified time it had when
//! it passed the proof.
//!
//! The first request for a folder scans it. After that an answer takes one look at the file's size
//! and time, and the file is read again only when they changed. A list goes by the names in the
//! folder, so it also finds what was put there by hand. `stamped_own_file` alone decides what is an
//! own file.
//!
//! Each entry also holds when its file was last used. A lookup, a browser's download, a publish and the
//! report of what is on screen are uses; a list is none. A scan is followed by a sweep of the outdated
//! and damaged files, then by a trim when the folder is over the size limit (`trim`).

use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use super::stamps::{Clock, UseTimes, Uses, Writer};
use super::trim::Limit;
use super::{
    converted_name, glb_names, glb_names_if_there, is_current, remove_own, stamped_own_file,
    OnScreenModel, OwnFile, Stamp,
};
use crate::msfs::CachedGlbInfo;
use crate::normalize_path_string;

/// The own files of the cache folder in use.
///
/// The gate is always taken before `writing`, and that before the state, never the other way round.
pub struct ModelCacheIndex {
    /// Held by a scan, a clear, a delete or a trim, one at a time
    gate: Mutex<()>,
    /// Held across at most one look at a file's size and time and its deletion, never while a folder or
    /// file is read
    state: parking_lot::Mutex<Indexed>,
    /// Held by a save, one at a time, so that the later state is the one that stays on disk
    writing: Mutex<()>,
    write: Writer,
    pub(super) limit: Limit,
}

/// How many own files there are and what their recorded sizes come to.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, serde::Serialize)]
pub struct Figures {
    pub count: usize,
    pub bytes: u64,
}

/// An own file and when it was last used.
pub(super) struct Entry {
    pub(super) file: OwnFile,
    pub(super) used: u64,
}

/// One folder's own files.
pub(super) struct Indexed {
    /// The folder scanned, or being scanned
    folder: Option<PathBuf>,
    /// Whether the scan of `folder` has ended
    complete: bool,
    /// The own files by `key_of` their names
    pub(super) entries: BTreeMap<String, Entry>,
    /// What the desktop window last reported to be on screen, by key; a name may have no entry yet
    pub(super) on_screen: BTreeSet<String>,
    pub(super) uses: Uses,
}

impl Indexed {
    fn new(uses: Uses) -> Self {
        Indexed {
            folder: None,
            complete: false,
            entries: BTreeMap::new(),
            on_screen: BTreeSet::new(),
            uses,
        }
    }

    fn is_of(&self, folder: &Path) -> bool {
        self.folder.as_deref() == Some(folder)
    }

    /// Whether the scan of `folder` has ended.
    pub(super) fn is_scanned(&self, folder: &Path) -> bool {
        self.complete && self.is_of(folder)
    }

    /// The recorded sizes of the entries together, which the size limit is compared with.
    pub(super) fn bytes(&self) -> u64 {
        let entries = self.entries.values();
        entries.map(|entry| entry.file.stamp.size).sum()
    }

    fn listed_names(&self) -> Vec<String> {
        let entries = self.entries.values();
        entries
            .map(|entry| entry.file.model.file_name.clone())
            .collect()
    }

    fn begin_scan(&mut self, folder: &Path) {
        self.leave();
        self.folder = Some(folder.to_path_buf());
    }

    /// Takes in what the scan of `folder` found; None when there is no folder.
    fn end_scan(&mut self, folder: &Path, found: Option<Vec<OwnFile>>) {
        let Some(files) = found else {
            self.leave();
            return;
        };
        for file in files {
            let key = key_of(&file.model.file_name);
            // One published during the scan is newer than what the scan saw.
            if !self.entries.contains_key(&key) {
                self.take_in(folder, key, file, false);
            }
        }
        self.uses.end_scan(folder);
        self.complete = true;
    }

    /// Forgets the folder and its entries, but not when they were used.
    fn leave(&mut self) {
        let entries = std::mem::take(&mut self.entries);
        if let Some(folder) = self.folder.take() {
            let times = entries.into_iter().map(|(key, entry)| (key, entry.used));
            self.uses.keep(&folder, times);
        }
        self.complete = false;
    }

    /// Makes `file`, in the indexed `folder`, the entry of `key` and answers with its time of use.
    /// Without a use it keeps the time known.
    fn take_in(&mut self, folder: &Path, key: String, file: OwnFile, is_use: bool) -> u64 {
        let before = self.entries.remove(&key).map(|entry| entry.used);
        let known = before.unwrap_or_else(|| self.uses.take(folder, &key, file.stamp.modified));
        let used = if is_use { self.uses.next() } else { known };
        self.entries.insert(key, Entry { file, used });
        used
    }

    /// Drops the entry of `key`, if `folder` is the indexed one, and keeps its time.
    pub(super) fn drop_entry(&mut self, folder: &Path, key: &str) {
        if !self.is_of(folder) {
            return;
        }
        if let Some((key, entry)) = self.entries.remove_entry(key) {
            self.uses.keep(folder, [(key, entry.used)]);
        }
    }

    /// Makes `now` the names on screen. Those that left are stamped with those that are there, since
    /// they were in use until now.
    fn show(&mut self, folder: &Path, now: BTreeSet<String>) {
        let left = self.on_screen.difference(&now);
        let used: Vec<String> = left.chain(&now).cloned().collect();
        self.on_screen = now;
        if !self.is_of(folder) {
            return;
        }
        for key in used {
            if let Some(entry) = self.entries.get_mut(&key) {
                entry.used = self.uses.next();
            }
        }
    }

    /// The times to save, when any changed. None during a scan, which has yet to tell whose times they
    /// are; it saves when it ends.
    fn times_to_save(&mut self) -> Option<UseTimes> {
        if self.folder.is_some() && !self.complete {
            return None;
        }
        let entries = self.entries.iter();
        self.uses
            .take_unsaved(entries.map(|(key, entry)| (key.clone(), entry.used)))
    }
}

/// What the index knows of a name.
enum Recalled {
    /// The file is as it was when it passed the proof
    Same(CachedGlbInfo),
    /// There is no entry for the name, or none any more because its file was gone or changed
    Unknown,
    /// The file could not be looked at; its entry stays
    Unreadable(std::io::Error),
}

/// The key of `file_name`, one for every case it can be written in.
fn key_of(file_name: &str) -> String {
    file_name.to_ascii_lowercase()
}

/// `model`, a file in `folder`, under the spelling `file_name` of its name.
fn spelled(model: &CachedGlbInfo, folder: &Path, file_name: &str) -> CachedGlbInfo {
    CachedGlbInfo {
        path: normalize_path_string(&folder.join(file_name)),
        model_key: model.model_key.clone(),
        file_name: file_name.to_string(),
        file_size: model.file_size,
        converter_version: model.converter_version,
    }
}

/// Every own file in `folder`, outdated and damaged ones included; None when there is no folder.
fn scan_folder(folder: &Path) -> Result<Option<Vec<OwnFile>>, String> {
    let Some(names) = glb_names_if_there(folder)? else {
        return Ok(None);
    };
    let own: Vec<_> = names
        .iter()
        .filter_map(|name| stamped_own_file(folder, name))
        .collect();
    if own.len() < names.len() {
        tracing::info!(
            "[ModelCache] Left alone {} GLB file(s) that TowerCab did not write",
            names.len() - own.len()
        );
    }
    Ok(Some(own))
}

impl ModelCacheIndex {
    /// An index that starts with the times `saved`, takes the time from `clock`, saves with `write` and
    /// keeps the files within `limit`.
    pub(super) fn new(clock: Clock, saved: UseTimes, write: Writer, limit: Limit) -> Self {
        ModelCacheIndex {
            gate: Mutex::default(),
            state: parking_lot::Mutex::new(Indexed::new(Uses::new(clock, saved))),
            writing: Mutex::default(),
            write,
            limit,
        }
    }

    /// Every own file in `folder` now, outdated and damaged ones included.
    pub(crate) fn list(&self, folder: &Path) -> Result<Vec<CachedGlbInfo>, String> {
        self.scanned(folder)?;
        let on_disk = glb_names_if_there(folder);
        if !matches!(on_disk, Ok(Some(_))) {
            self.forget(folder);
        }
        let mut names = on_disk?.unwrap_or_default();
        // Looking these up drops each whose file is gone and keeps one published just now.
        names.extend(self.entries_beyond(folder, &names));
        Ok(names
            .iter()
            .filter_map(|name| self.look_up(folder, name, |_| false))
            .collect())
    }

    /// The figures of the own files of `folder`; zeroes when there is no folder. Files deleted by hand
    /// are dropped first.
    pub(crate) fn figures(&self, folder: &Path) -> Result<Figures, String> {
        self.list(folder)?;
        let state = self.state();
        if !state.is_scanned(folder) {
            return Ok(Figures::default());
        }
        Ok(Figures {
            count: state.entries.len(),
            bytes: state.bytes(),
        })
    }

    /// The own files in `folder` a browser may be shown.
    pub(crate) fn list_current(&self, folder: &Path) -> Result<Vec<CachedGlbInfo>, String> {
        let mut models = self.list(folder)?;
        models.retain(is_current);
        Ok(models)
    }

    /// The own file in `folder` holding `source` livery `livery_title`, of any converter version.
    /// None when `source` is not `fsltl` or `aig`, or the file is missing or damaged.
    pub(crate) fn find(
        &self,
        folder: &Path,
        source: &str,
        livery_title: &str,
    ) -> Result<Option<CachedGlbInfo>, String> {
        self.scanned(folder)?;
        let Some(file_name) = converted_name(source, livery_title) else {
            return Ok(None);
        };
        let wanted = format!("{source}_{livery_title}");
        Ok(self.use_if(folder, &file_name, |model| {
            model.model_key.as_deref() == Some(wanted.as_str())
        }))
    }

    /// The path of `file_name` in `folder` when a browser may fetch it, else None.
    pub(crate) fn current_file(
        &self,
        folder: &Path,
        file_name: &str,
    ) -> Result<Option<PathBuf>, String> {
        self.scanned(folder)?;
        Ok(self
            .use_if(folder, file_name, is_current)
            .map(|_| folder.join(file_name)))
    }

    /// As `current_file`, for an ask that is no use of the file and so stamps and saves nothing.
    pub(crate) fn peek_current(
        &self,
        folder: &Path,
        file_name: &str,
    ) -> Result<Option<PathBuf>, String> {
        self.scanned(folder)?;
        Ok(self
            .look_up(folder, file_name, |_| false)
            .filter(is_current)
            .map(|_| folder.join(file_name)))
    }

    /// Deletes every own file in `folder`; one that cannot be deleted is logged and left. Answers with
    /// what `before_deletion` gives, called once the folder was read and before the first file goes, and
    /// with the number of own files that could not be deleted.
    pub(crate) fn clear<T>(
        &self,
        folder: &Path,
        before_deletion: impl FnOnce() -> T,
    ) -> Result<(T, usize), String> {
        let gate = self.gate();
        let names = glb_names(folder)?;
        let answer = before_deletion();
        let (mut left, mut not_deleted) = (0, 0);
        for name in names {
            match self.remove(folder, &name) {
                None => left += 1,
                Some(Ok(())) => {}
                Some(Err(e)) => {
                    not_deleted += 1;
                    tracing::warn!("[ModelCache] Failed to delete {name}: {e}");
                }
            }
        }
        drop(gate);
        self.save();
        tracing::info!(
            "[ModelCache] Cleared {}, left {left} GLB file(s) that TowerCab did not write",
            folder.display()
        );
        Ok((answer, not_deleted))
    }

    /// Takes in the file just published as `file_name` and answers with its time of use; None when it is
    /// not taken in, as when `folder` is not the index's.
    pub(crate) fn add(&self, folder: &Path, file_name: &str) -> Option<u64> {
        let indexed = self.state().is_of(folder);
        if !indexed {
            return None;
        }
        let added = self.prove_and_add(folder, file_name, |_| true);
        self.save();
        added.and_then(|(_, used)| used)
    }

    /// Takes in which models the desktop window has on screen, in place of its last report. A model no
    /// file is there for is kept too, since its file may be published a moment later.
    pub(crate) fn report_on_screen(&self, folder: &Path, models: &[OnScreenModel]) {
        let names = models
            .iter()
            .filter_map(|model| converted_name(&model.source, &model.title));
        let now = names.map(|name| key_of(&name)).collect();
        self.state().show(folder, now);
        self.save();
    }

    /// Writes the times of use down when any changed. Neither the state nor the gate is needed for it,
    /// and the state must not be held.
    pub(super) fn save(&self) {
        let _writing = self.writing.lock().unwrap_or_else(PoisonError::into_inner);
        let times = self.state().times_to_save();
        let Some(times) = times else {
            return;
        };
        if let Err(e) = (self.write)(&times) {
            tracing::warn!("[ModelCache] The times of use will be saved after the next use: {e}");
            self.state().uses.save_failed();
        }
    }

    pub(super) fn gate(&self) -> MutexGuard<'_, ()> {
        self.gate.lock().unwrap_or_else(PoisonError::into_inner)
    }

    pub(super) fn state(&self) -> parking_lot::MutexGuard<'_, Indexed> {
        self.state.lock()
    }

    /// The names of the entries of `folder` that are not among `names`.
    fn entries_beyond(&self, folder: &Path, names: &[String]) -> Vec<String> {
        let keys: HashSet<_> = names.iter().map(|name| key_of(name)).collect();
        let state = self.state();
        if !state.is_of(folder) {
            return Vec::new();
        }
        let mut entries = state.listed_names();
        entries.retain(|name| !keys.contains(&key_of(name)));
        entries
    }

    /// Scans `folder` unless it was scanned already. After a scan it sweeps and then trims it.
    fn scanned(&self, folder: &Path) -> Result<(), String> {
        if self.scanned_by(folder, scan_folder)? {
            self.sweep_outdated(folder);
            self.trim_to_limit(folder, None);
        }
        Ok(())
    }

    /// Scans `folder` with `scan` unless it was scanned already; whether it did.
    fn scanned_by(
        &self,
        folder: &Path,
        scan: impl FnOnce(&Path) -> Result<Option<Vec<OwnFile>>, String>,
    ) -> Result<bool, String> {
        if self.state().is_scanned(folder) {
            return Ok(false);
        }
        let _gate = self.gate();
        // Another request may have scanned the folder while this one waited for the gate.
        if self.state().is_scanned(folder) {
            return Ok(false);
        }
        self.save();
        // Begun before the folder is read, so a file published from here on is taken in by `add`.
        self.state().begin_scan(folder);
        let scanned = match scan(folder) {
            Ok(found) => {
                self.state().end_scan(folder, found);
                Ok(true)
            }
            Err(e) => {
                self.state().leave();
                Err(e)
            }
        };
        self.save();
        scanned
    }

    /// The own file `file_name` in `folder` as it is now, used, when it `is_wanted`.
    fn use_if(
        &self,
        folder: &Path,
        file_name: &str,
        is_wanted: impl Fn(&CachedGlbInfo) -> bool,
    ) -> Option<CachedGlbInfo> {
        let model = self
            .look_up(folder, file_name, &is_wanted)
            .filter(is_wanted);
        self.save();
        model
    }

    /// The own file `file_name` in `folder` as it is now, read only when the index does not know it
    /// as it is. It counts as used when `is_use` says so of it.
    fn look_up(
        &self,
        folder: &Path,
        file_name: &str,
        is_use: impl Fn(&CachedGlbInfo) -> bool,
    ) -> Option<CachedGlbInfo> {
        match self.recall(folder, file_name, &is_use) {
            Recalled::Same(model) => Some(model),
            Recalled::Unknown => {
                let proved = self.prove_and_add(folder, file_name, is_use);
                proved.map(|(model, _)| model)
            }
            Recalled::Unreadable(e) => {
                let path = folder.join(file_name);
                tracing::warn!("[ModelCache] Could not look at {}: {e}", path.display());
                None
            }
        }
    }

    /// Compares the file with its entry and stamps the entry of a use, or drops it when they differ, in
    /// one hold.
    fn recall(
        &self,
        folder: &Path,
        file_name: &str,
        is_use: impl Fn(&CachedGlbInfo) -> bool,
    ) -> Recalled {
        let mut state = self.state();
        let state = &mut *state;
        if !state.is_of(folder) {
            return Recalled::Unknown;
        }
        let key = key_of(file_name);
        let Some(entry) = state.entries.get_mut(&key) else {
            return Recalled::Unknown;
        };
        match Stamp::of(&folder.join(file_name)) {
            Ok(Some(stamp)) if stamp == entry.file.stamp => {
                let model = spelled(&entry.file.model, folder, file_name);
                if is_use(&model) {
                    entry.used = state.uses.next();
                }
                Recalled::Same(model)
            }
            // A disk that tells cases apart may still hold the file under the entry's spelling.
            Ok(None) if entry.file.model.file_name != file_name => Recalled::Unknown,
            Ok(_) => {
                state.drop_entry(folder, &key);
                Recalled::Unknown
            }
            Err(e) => Recalled::Unreadable(e),
        }
    }

    /// Proves `file_name` on disk and, when it is an own file, takes it in and answers with it and its
    /// time of use, None when `folder` is not the index's. It counts as used when `is_use` says so of it.
    pub(super) fn prove_and_add(
        &self,
        folder: &Path,
        file_name: &str,
        is_use: impl Fn(&CachedGlbInfo) -> bool,
    ) -> Option<(CachedGlbInfo, Option<u64>)> {
        let file = stamped_own_file(folder, file_name)?;
        let model = spelled(&file.model, folder, file_name);
        let mut state = self.state();
        let used = state
            .is_of(folder)
            .then(|| state.take_in(folder, key_of(file_name), file, is_use(&model)));
        Some((model, used))
    }

    /// Forgets the scan of `folder`, so that the next request scans again. A scan still running
    /// keeps what was published meanwhile.
    fn forget(&self, folder: &Path) {
        self.save();
        let mut state = self.state();
        if state.is_scanned(folder) {
            state.leave();
        }
    }

    /// Deletes `file_name` from `folder`, or returns None and leaves it when it is no own file.
    /// The gate must be held.
    fn remove(&self, folder: &Path, file_name: &str) -> Option<std::io::Result<()>> {
        self.remove_by(folder, file_name, remove_own)
    }

    /// As `remove`, deleting the file with `unlink`.
    fn remove_by(
        &self,
        folder: &Path,
        file_name: &str,
        unlink: impl FnOnce(&Path, &str) -> Option<std::io::Result<()>>,
    ) -> Option<std::io::Result<()>> {
        let key = key_of(file_name);
        self.state().drop_entry(folder, &key);
        let removed = unlink(folder, file_name)?;
        if removed.is_err() {
            self.prove_and_add(folder, file_name, |_| false);
        } else {
            let mut state = self.state();
            // A lookup may have taken the file in again just before it went. A file there now was
            // published since, and keeps its entry and time.
            if matches!(Stamp::of(&folder.join(file_name)), Ok(None)) {
                state.drop_entry(folder, &key);
                state.uses.drop_time(folder, &key);
            }
        }
        Some(removed)
    }
}

#[cfg(test)]
impl ModelCacheIndex {
    /// The entries' times of use, by key.
    pub(super) fn use_times(&self) -> UseTimes {
        let state = self.state();
        let entries = state.entries.iter();
        entries
            .map(|(key, entry)| (key.clone(), entry.used))
            .collect()
    }

    pub(super) fn names_on_screen(&self) -> Vec<String> {
        self.state().on_screen.iter().cloned().collect()
    }

    pub(super) fn is_state_free(&self) -> bool {
        self.state.try_lock().is_some()
    }

    pub(super) fn is_gate_free(&self) -> bool {
        self.gate.try_lock().is_ok()
    }
}

#[cfg(test)]
mod race_tests;

#[cfg(test)]
mod tests;
