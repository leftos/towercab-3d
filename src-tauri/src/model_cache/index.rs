//! What the cache folder holds, remembered: each own file with the size and modified time it had when
//! it passed the proof.
//!
//! The first request for a folder scans it. After that an answer takes one look at the file's size
//! and time, and the file is read again only when they changed. A list goes by the names in the
//! folder, so it also finds what was put there by hand. `stamped_own_file` alone decides what is an
//! own file.
//!
//! Each entry also holds when its file was last used. A lookup, a browser's download, a publish and the
//! report of what is on screen are uses; a list is none.

use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, PoisonError};

use super::stamps::{Clock, UseTimes, Uses, Writer};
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
    /// Held by a scan, a clear or a delete, one at a time
    gate: Mutex<()>,
    /// Held across at most one look at a file's size and time, never while a folder or file is read
    state: Mutex<Indexed>,
    /// Held by a save, one at a time, so that the later state is the one that stays on disk
    writing: Mutex<()>,
    write: Writer,
}

/// An own file and when it was last used.
struct Entry {
    file: OwnFile,
    used: u64,
}

/// One folder's own files.
struct Indexed {
    /// The folder scanned, or being scanned
    folder: Option<PathBuf>,
    /// Whether the scan of `folder` has ended
    complete: bool,
    /// The own files by `key_of` their names
    entries: BTreeMap<String, Entry>,
    /// What the desktop window last reported to be on screen, by key; a name may have no entry yet
    on_screen: BTreeSet<String>,
    uses: Uses,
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
    fn is_scanned(&self, folder: &Path) -> bool {
        self.complete && self.is_of(folder)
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

    /// Makes `file`, in the indexed `folder`, the entry of `key`. Without a use it keeps the time known.
    fn take_in(&mut self, folder: &Path, key: String, file: OwnFile, is_use: bool) {
        let before = self.entries.remove(&key).map(|entry| entry.used);
        let known = before.unwrap_or_else(|| self.uses.take(folder, &key, file.stamp.modified));
        let used = if is_use { self.uses.next() } else { known };
        self.entries.insert(key, Entry { file, used });
    }

    /// Drops the entry of `key`, if `folder` is the indexed one, and keeps its time.
    fn drop_entry(&mut self, folder: &Path, key: &str) {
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
    /// An index that starts with the times `saved`, takes the time from `clock` and saves with `write`.
    pub(super) fn new(clock: Clock, saved: UseTimes, write: Writer) -> Self {
        ModelCacheIndex {
            gate: Mutex::default(),
            state: Mutex::new(Indexed::new(Uses::new(clock, saved))),
            writing: Mutex::default(),
            write,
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

    /// Deletes the own file `file_name` from `folder`; anything else is refused and left.
    pub(crate) fn delete(&self, folder: &Path, file_name: &str) -> Result<(), String> {
        let gate = self.gate();
        let removed = self.remove(folder, file_name);
        drop(gate);
        self.save();
        match removed {
            Some(removed) => removed.map_err(|e| format!("Failed to delete {file_name}: {e}")),
            None => Err(format!(
                "Not a model TowerCab converted, left alone: {file_name}"
            )),
        }
    }

    /// Deletes every own file in `folder`; one that cannot be deleted is logged and left. Answers with
    /// what `before_deletion` gives, called once the folder was read and before the first file goes.
    pub(crate) fn clear<T>(
        &self,
        folder: &Path,
        before_deletion: impl FnOnce() -> T,
    ) -> Result<T, String> {
        let gate = self.gate();
        let names = glb_names(folder)?;
        let answer = before_deletion();
        let mut left = 0;
        for name in names {
            match self.remove(folder, &name) {
                None => left += 1,
                Some(Ok(())) => {}
                Some(Err(e)) => tracing::warn!("[ModelCache] Failed to delete {name}: {e}"),
            }
        }
        drop(gate);
        self.save();
        tracing::info!(
            "[ModelCache] Cleared {}, left {left} GLB file(s) that TowerCab did not write",
            folder.display()
        );
        Ok(answer)
    }

    /// Takes in the file just published as `file_name`, unless `folder` is not the index's.
    pub(crate) fn add(&self, folder: &Path, file_name: &str) {
        let indexed = self.state().is_of(folder);
        if indexed {
            self.prove_and_add(folder, file_name, |_| true);
            self.save();
        }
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
    fn save(&self) {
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

    fn gate(&self) -> MutexGuard<'_, ()> {
        self.gate.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn state(&self) -> MutexGuard<'_, Indexed> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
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

    /// Scans `folder` unless it was scanned already.
    fn scanned(&self, folder: &Path) -> Result<(), String> {
        self.scanned_by(folder, scan_folder)
    }

    /// As `scanned`, reading the folder with `scan`.
    fn scanned_by(
        &self,
        folder: &Path,
        scan: impl FnOnce(&Path) -> Result<Option<Vec<OwnFile>>, String>,
    ) -> Result<(), String> {
        if self.state().is_scanned(folder) {
            return Ok(());
        }
        let _gate = self.gate();
        // Another request may have scanned the folder while this one waited for the gate.
        if self.state().is_scanned(folder) {
            return Ok(());
        }
        self.save();
        // Begun before the folder is read, so a file published from here on is taken in by `add`.
        self.state().begin_scan(folder);
        let scanned = match scan(folder) {
            Ok(found) => {
                self.state().end_scan(folder, found);
                Ok(())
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
            Recalled::Unknown => self.prove_and_add(folder, file_name, is_use),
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

    /// Proves `file_name` on disk and, when it is an own file, takes it in and answers with it.
    /// It counts as used when `is_use` says so of it.
    fn prove_and_add(
        &self,
        folder: &Path,
        file_name: &str,
        is_use: impl Fn(&CachedGlbInfo) -> bool,
    ) -> Option<CachedGlbInfo> {
        let file = stamped_own_file(folder, file_name)?;
        let model = spelled(&file.model, folder, file_name);
        let mut state = self.state();
        if state.is_of(folder) {
            state.take_in(folder, key_of(file_name), file, is_use(&model));
        }
        Some(model)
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
        self.state.try_lock().is_ok()
    }
}

#[cfg(test)]
mod race_tests;

#[cfg(test)]
mod tests {
    use std::fs;
    use std::sync::{mpsc, Arc};
    use std::time::Duration;

    use super::*;
    use crate::conversion::test_support::{
        any_folder, remote, request, settle, start, write_livery_glb, write_versioned_glb,
        FakeExit, FakeRunner, TempDir,
    };
    use crate::conversion::{output_file_name, Caller, ConversionOwner, CONVERTER_VERSION};
    use crate::model_cache::generation::CacheGeneration;

    /// How long a thread waits for another before the test fails as hung.
    const HANG_GUARD: Duration = Duration::from_secs(60);

    /// Writes the current FSLTL model `title` under its derived name and returns that name.
    fn write_own(folder: &Path, title: &str) -> String {
        let name = output_file_name("fsltl", title);
        write_livery_glb(&folder.join(&name), title);
        name
    }

    /// The bytes of the GLB at `path` as another program would mark them, of the same length.
    fn foreign_bytes(path: &Path) -> Vec<u8> {
        let mut glb = fs::read(path).expect("read the GLB");
        let (ours, theirs) = (b"towercab3d", b"otherTool1");
        let at = glb.windows(ours.len()).position(|bytes| bytes == ours);
        let at = at.expect("the GLB carries our mark");
        glb[at..at + theirs.len()].copy_from_slice(theirs);
        glb
    }

    fn listed(index: &ModelCacheIndex, folder: &Path) -> Vec<String> {
        let models = index.list(folder).expect("list the folder");
        let mut names: Vec<_> = models.into_iter().map(|model| model.file_name).collect();
        names.sort();
        names
    }

    fn find(index: &ModelCacheIndex, folder: &Path, title: &str) -> Option<CachedGlbInfo> {
        index
            .find(folder, "fsltl", title)
            .expect("the folder can be read")
    }

    fn served(index: &ModelCacheIndex, folder: &Path, name: &str) -> Option<PathBuf> {
        index
            .current_file(folder, name)
            .expect("the folder can be read")
    }

    fn entry_count(index: &ModelCacheIndex) -> usize {
        index.state().entries.len()
    }

    #[test]
    fn files_that_appear_with_a_missing_folder_are_listed() {
        let dir = TempDir::new("index-missing");
        let folder = dir.0.join("cache");
        let index = ModelCacheIndex::default();
        assert_eq!(listed(&index, &folder), Vec::<String>::new());
        assert!(!folder.exists(), "the folder was made");

        fs::create_dir(&folder).expect("create the folder");
        let name = write_own(&folder, "A");
        assert_eq!(listed(&index, &folder), [name]);
    }

    #[test]
    fn a_folder_that_cannot_be_read_is_an_error_until_it_can() {
        let dir = TempDir::new("index-unreadable");
        let folder = dir.0.join("cache");
        fs::write(&folder, b"a file").expect("write a file in the folder's place");
        let index = ModelCacheIndex::default();
        let name = output_file_name("fsltl", "A");
        index.list(&folder).expect_err("list");
        index.find(&folder, "fsltl", "A").expect_err("find");
        index.current_file(&folder, &name).expect_err("serve");

        fs::remove_file(&folder).expect("remove the file");
        fs::create_dir(&folder).expect("create the folder");
        write_own(&folder, "A");
        assert!(find(&index, &folder, "A").is_some());
    }

    #[test]
    fn a_request_during_a_scan_waits_for_it_and_does_not_scan() {
        let dir = TempDir::new("index-two");
        let name = write_own(&dir.0, "A");
        let index = ModelCacheIndex::default();
        let (index, folder) = (&index, dir.0.as_path());
        std::thread::scope(|scope| {
            let (entered, has_entered) = mpsc::channel();
            let (release, released) = mpsc::channel::<()>();
            let held_scan = move |folder: &Path| {
                entered.send(()).expect("the test listens");
                released.recv_timeout(HANG_GUARD).expect("hung: no release");
                scan_folder(folder)
            };
            let first = scope.spawn(move || index.scanned_by(folder, held_scan));
            has_entered
                .recv_timeout(HANG_GUARD)
                .expect("hung: no scan started");
            let (asking, asks) = mpsc::channel();
            let second = scope.spawn(move || {
                asking.send(()).expect("the test listens");
                index.scanned_by(folder, |_| panic!("the folder was scanned again"))
            });
            asks.recv_timeout(HANG_GUARD)
                .expect("hung: no second request");
            assert!(index.gate.try_lock().is_err(), "the scan holds the gate");
            release.send(()).expect("the scan waits");

            assert_eq!(first.join().expect("the first request"), Ok(()));
            assert_eq!(second.join().expect("the second request"), Ok(()));
            assert_eq!(index.state().listed_names(), [name]);
        });
    }

    #[test]
    fn a_file_deleted_by_hand_is_dropped() {
        let dir = TempDir::new("index-deleted");
        for title in ["Listed", "Found", "Served"] {
            let index = ModelCacheIndex::default();
            let name = write_own(&dir.0, title);
            assert_eq!(listed(&index, &dir.0), [name.as_str()]);
            assert_eq!(entry_count(&index), 1);
            fs::remove_file(dir.0.join(&name)).expect("delete the file");
            match title {
                "Listed" => assert_eq!(listed(&index, &dir.0), Vec::<String>::new()),
                "Found" => assert!(find(&index, &dir.0, title).is_none()),
                _ => assert_eq!(served(&index, &dir.0, &name), None),
            }
            assert_eq!(entry_count(&index), 0, "{title}");
        }
    }

    #[test]
    fn a_file_replaced_by_hand_is_proved_again() {
        let dir = TempDir::new("index-replaced");
        let name = write_own(&dir.0, "A");
        let path = dir.0.join(&name);
        let index = ModelCacheIndex::default();
        let before = find(&index, &dir.0, "A").expect("the first file");

        write_versioned_glb(&path, "A", None);
        let size = fs::metadata(&path).expect("the new file").len();
        assert_ne!(size, before.file_size, "the test needs another size");
        let after = find(&index, &dir.0, "A").expect("the new file");
        assert_eq!(after.file_size, size);

        let mut foreign = foreign_bytes(&path);
        foreign.extend_from_slice(b"another size");
        fs::write(&path, foreign).expect("write the foreign file");
        assert!(find(&index, &dir.0, "A").is_none());
        assert_eq!(served(&index, &dir.0, &name), None);
        assert_eq!(listed(&index, &dir.0), Vec::<String>::new());
        index.delete(&dir.0, &name).expect_err("it is not ours");
        index.clear(&dir.0, || ()).expect("clear the folder");
        assert!(path.is_file(), "the foreign file was deleted");
    }

    #[test]
    fn a_file_added_by_hand_is_found_and_served_then_listed() {
        let dir = TempDir::new("index-added");
        let index = ModelCacheIndex::default();
        assert_eq!(listed(&index, &dir.0), Vec::<String>::new());

        let found = write_own(&dir.0, "Found");
        let fetched = write_own(&dir.0, "Served");
        assert!(find(&index, &dir.0, "Found").is_some());
        let path = dir.0.join(&fetched);
        assert_eq!(served(&index, &dir.0, &fetched), Some(path));
        assert_eq!(listed(&index, &dir.0), [found, fetched]);
    }

    #[test]
    fn a_file_added_by_hand_is_listed_without_a_find() {
        let dir = TempDir::new("index-by-hand");
        let index = ModelCacheIndex::default();
        let first = write_own(&dir.0, "A");
        assert_eq!(listed(&index, &dir.0), [first.as_str()]);
        let second = write_own(&dir.0, "B");
        assert_eq!(listed(&index, &dir.0), [first, second]);
    }

    #[test]
    fn an_empty_folder_that_vanished_lists_the_files_it_is_back_with() {
        let dir = TempDir::new("index-empty");
        let folder = dir.0.join("cache");
        fs::create_dir(&folder).expect("create the folder");
        let index = ModelCacheIndex::default();
        assert_eq!(listed(&index, &folder), Vec::<String>::new());

        fs::remove_dir(&folder).expect("remove the folder");
        assert_eq!(listed(&index, &folder), Vec::<String>::new());
        fs::create_dir(&folder).expect("create the folder again");
        let name = write_own(&folder, "A");
        assert_eq!(listed(&index, &folder), [name]);
    }

    #[test]
    fn a_file_one_list_missed_is_listed_once_it_is_restored() {
        let dir = TempDir::new("index-restored");
        let name = write_own(&dir.0, "A");
        let (path, away) = (dir.0.join(&name), dir.0.join("away"));
        let index = ModelCacheIndex::default();
        assert_eq!(listed(&index, &dir.0), [name.as_str()]);

        fs::rename(&path, &away).expect("take the file away");
        assert_eq!(listed(&index, &dir.0), Vec::<String>::new());
        assert_eq!(entry_count(&index), 0);
        fs::rename(&away, &path).expect("put the file back");
        assert_eq!(listed(&index, &dir.0), [name]);
    }

    #[test]
    fn a_folder_replaced_by_another_lists_the_new_files_only() {
        let dir = TempDir::new("index-swapped");
        let (folder, other) = (dir.0.join("cache"), dir.0.join("other"));
        for path in [&folder, &other] {
            fs::create_dir(path).expect("create the folder");
        }
        let old = write_own(&folder, "A");
        let new = write_own(&other, "B");
        let index = ModelCacheIndex::default();
        assert_eq!(listed(&index, &folder), [old]);

        fs::rename(&folder, dir.0.join("away")).expect("move the folder away");
        fs::rename(&other, &folder).expect("put the other in its place");
        assert_eq!(listed(&index, &folder), [new]);
        assert_eq!(entry_count(&index), 1);
    }

    #[test]
    fn a_folder_that_cannot_be_read_after_its_scan_is_an_error_for_the_list() {
        let dir = TempDir::new("index-broken");
        let folder = dir.0.join("cache");
        fs::create_dir(&folder).expect("create the folder");
        let index = ModelCacheIndex::default();
        assert_eq!(listed(&index, &folder), Vec::<String>::new());

        fs::remove_dir(&folder).expect("remove the folder");
        fs::write(&folder, b"a file").expect("write a file in the folder's place");
        index.list(&folder).expect_err("list");
        index.find(&folder, "fsltl", "A").expect_err("find");
    }

    #[test]
    fn a_folder_that_vanished_is_scanned_again_when_it_is_back() {
        let dir = TempDir::new("index-vanished");
        let (folder, away) = (dir.0.join("cache"), dir.0.join("away"));
        fs::create_dir(&folder).expect("create the folder");
        let names = [write_own(&folder, "A"), write_own(&folder, "B")];
        let index = ModelCacheIndex::default();
        assert_eq!(listed(&index, &folder), names);

        fs::rename(&folder, &away).expect("move the folder away");
        assert!(find(&index, &folder, "A").is_none());
        fs::rename(&away, &folder).expect("move the folder back");
        assert_eq!(listed(&index, &folder), names);
    }

    #[test]
    fn another_folder_replaces_the_one_scanned() {
        let (first, second) = (TempDir::new("index-first"), TempDir::new("index-second"));
        let index = ModelCacheIndex::default();
        let old = write_own(&first.0, "A");
        let new = write_own(&second.0, "B");
        assert_eq!(listed(&index, &first.0), [old]);
        assert_eq!(listed(&index, &second.0), [new.as_str()]);

        let late = write_own(&first.0, "C");
        index.add(&first.0, &late);
        assert_eq!(index.state().listed_names(), [new]);
    }

    #[test]
    fn a_name_in_capitals_is_one_entry_under_either_case() {
        let dir = TempDir::new("index-capitals");
        let lower = output_file_name("fsltl", "A").to_ascii_lowercase();
        let capitals = lower.to_ascii_uppercase();
        write_livery_glb(&dir.0.join(&capitals), "A");
        let index = ModelCacheIndex::default();
        assert_eq!(listed(&index, &dir.0), [capitals.as_str()]);

        let disk_ignores_case = dir.0.join(&lower).exists();
        assert!(served(&index, &dir.0, &capitals).is_some());
        let under_lower = served(&index, &dir.0, &lower);
        assert_eq!(under_lower.is_some(), disk_ignores_case);
        index.add(&dir.0, &lower);
        assert_eq!(entry_count(&index), 1);
    }

    #[test]
    fn entries_are_kept_by_file_name() {
        let dir = TempDir::new("index-names");
        let current = write_own(&dir.0, "A");
        let outdated = output_file_name("fsltl", "B");
        let version = Some(CONVERTER_VERSION - 1);
        write_versioned_glb(&dir.0.join(&outdated), "B", version);
        let index = ModelCacheIndex::default();
        assert_eq!(listed(&index, &dir.0).len(), 2);
        let keys: Vec<_> = index.state().entries.keys().cloned().collect();
        assert_eq!(keys, [key_of(&current), key_of(&outdated)]);
    }

    #[test]
    fn a_clear_calls_back_under_the_gate_while_every_file_is_there() {
        for titles in [&["A", "B"][..], &[]] {
            let dir = TempDir::new("index-clear");
            let names: Vec<_> = titles
                .iter()
                .map(|title| write_own(&dir.0, title))
                .collect();
            let index = ModelCacheIndex::default();
            let there = index.clear(&dir.0, || {
                assert!(index.gate.try_lock().is_err(), "the gate is free");
                names
                    .iter()
                    .filter(|name| dir.0.join(name).is_file())
                    .count()
            });
            assert_eq!(there, Ok(names.len()));
            assert_eq!(listed(&index, &dir.0), Vec::<String>::new());
        }
    }

    #[test]
    fn a_clear_of_a_folder_that_cannot_be_read_does_not_call_back() {
        let dir = TempDir::new("index-clear-unreadable");
        let file = dir.0.join("cache");
        fs::write(&file, b"a file").expect("write a file in the folder's place");
        ModelCacheIndex::default()
            .clear(&file, || panic!("called back"))
            .expect_err("clearing a file");
    }

    #[test]
    fn a_clear_is_announced_with_the_gate_free() {
        let dir = TempDir::new("index-announce");
        write_own(&dir.0, "A");
        let index = ModelCacheIndex::default();
        let mut announced = 0;
        CacheGeneration::starting_at(0)
            .clear(&index, &dir.0, |_| {
                assert!(index.gate.try_lock().is_ok(), "the gate is held");
                announced += 1;
            })
            .expect("clear the folder");
        assert_eq!(announced, 1);
    }

    #[cfg(windows)]
    #[test]
    fn a_file_that_cannot_be_deleted_stays_listed() {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_SHARE_READ: u32 = 1;

        let dir = TempDir::new("index-held");
        let name = write_own(&dir.0, "A");
        let index = ModelCacheIndex::default();
        assert_eq!(listed(&index, &dir.0), [name.as_str()]);
        let held = fs::OpenOptions::new()
            .read(true)
            .share_mode(FILE_SHARE_READ)
            .open(dir.0.join(&name))
            .expect("hold the file open");

        index.delete(&dir.0, &name).expect_err("the file is held");
        assert_eq!(index.state().listed_names(), [name.as_str()]);
        index.clear(&dir.0, || ()).expect("clear the folder");
        assert_eq!(listed(&index, &dir.0), [name]);
        drop(held);
    }

    /// Converts livery A into a folder scanned before, for a `caller` that leaves once the converter
    /// has started when `leaves`; what the index holds afterwards, before any request could add to it.
    async fn indexed_after_a_conversion(caller: Caller, leaves: bool) -> Vec<String> {
        let dir = TempDir::new("index-converted");
        let index = Arc::new(ModelCacheIndex::default());
        assert_eq!(listed(&index, &dir.0), Vec::<String>::new());
        let (runner, mut control) = FakeRunner::new();
        let owner = ConversionOwner::new(runner, Arc::clone(&index), any_folder());
        let job = start(&owner, request(&dir.0, "A"), caller);
        let spawned = control.next_spawn().await;
        if leaves {
            job.abort();
        }
        let done = FakeExit {
            success: true,
            write_glb: true,
        };
        spawned.finish.send(done).expect("the converter runs");
        assert_eq!(job.await.is_err(), leaves);
        settle().await;
        let names = index.state().listed_names();
        names
    }

    #[tokio::test(start_paused = true)]
    async fn a_converted_model_is_listed_in_a_folder_scanned_before() {
        let names = indexed_after_a_conversion(Caller::Host, false).await;
        assert_eq!(names, [output_file_name("fsltl", "A")]);
    }

    #[tokio::test(start_paused = true)]
    async fn a_model_converted_for_a_remote_that_left_is_listed() {
        let names = indexed_after_a_conversion(remote(7), true).await;
        assert_eq!(names, [output_file_name("fsltl", "A")]);
    }

    #[test]
    fn a_file_of_the_same_size_and_time_is_not_read_again() {
        let dir = TempDir::new("index-unread");
        let name = write_own(&dir.0, "A");
        let path = dir.0.join(&name);
        let index = ModelCacheIndex::default();
        let before = find(&index, &dir.0, "A").expect("the file");

        let modified = fs::metadata(&path).and_then(|metadata| metadata.modified());
        fs::write(&path, foreign_bytes(&path)).expect("overwrite the file");
        fs::File::options()
            .write(true)
            .open(&path)
            .and_then(|file| file.set_modified(modified?))
            .expect("set the old time back");

        let after = find(&index, &dir.0, "A").expect("the recorded answer");
        assert_eq!(after.file_size, before.file_size);
        assert_eq!(after.model_key, before.model_key);
        assert_eq!(listed(&index, &dir.0), [name]);
    }
}
