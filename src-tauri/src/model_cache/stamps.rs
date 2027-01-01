//! When each converted model was last used, across restarts.
//!
//! The times live in the index's entries. The saved file is written from them and read once, when the
//! index is built; a scan then gives each file it finds the time saved for its name. The file holds
//! file names only, never a path.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

use super::index::ModelCacheIndex;
use super::trim::Limit;

/// The saved file inside the app data folder.
const FILE_NAME: &str = "model-cache-use.json";

/// The layout of the saved file; a file of another one is not read.
const FILE_VERSION: u32 = 1;

/// The time of last use in ms by lower-case file name.
pub(super) type UseTimes = BTreeMap<String, u64>;

/// Gives the time now in ms.
pub(super) type Clock = Box<dyn Fn() -> u64 + Send + Sync>;

/// Saves the times in place of those saved before.
pub(super) type Writer = Box<dyn Fn(&UseTimes) -> Result<(), String> + Send + Sync>;

#[derive(Serialize, Deserialize)]
struct SavedFile {
    version: u32,
    used: UseTimes,
}

/// `time` in ms since 1970; a time before that is older than every other one, so it is 0.
fn ms_of(time: SystemTime) -> u64 {
    time.duration_since(UNIX_EPOCH)
        .map_or(0, |since| since.as_millis() as u64)
}

fn system_clock() -> Clock {
    Box::new(|| ms_of(SystemTime::now()))
}

fn file_in(app_data: &Path) -> PathBuf {
    app_data.join(FILE_NAME)
}

/// The times saved at `path`; none when there is no file, or one that cannot be used, which is logged.
fn read(path: &Path) -> UseTimes {
    let content = match fs::read(path) {
        Ok(content) => content,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return UseTimes::new(),
        Err(e) => {
            tracing::warn!("[ModelCache] Could not read {}: {e}", path.display());
            return UseTimes::new();
        }
    };
    match serde_json::from_slice::<SavedFile>(&content) {
        Ok(saved) if saved.version == FILE_VERSION => saved.used,
        Ok(saved) => {
            tracing::warn!(
                "[ModelCache] Ignored {}: it has version {}, not {FILE_VERSION}",
                path.display(),
                saved.version
            );
            UseTimes::new()
        }
        Err(e) => {
            tracing::warn!("[ModelCache] Ignored {}: {e}", path.display());
            UseTimes::new()
        }
    }
}

/// Writes `times` to `path` by a file beside it and a rename, so that no half-written file is ever read.
fn write(path: &Path, times: &UseTimes) -> Result<(), String> {
    let failed = |e: &dyn std::fmt::Display| format!("Failed to save {}: {e}", path.display());
    let saved = SavedFile {
        version: FILE_VERSION,
        used: times.clone(),
    };
    let content = serde_json::to_vec(&saved).map_err(|e| failed(&e))?;
    if let Some(folder) = path.parent() {
        fs::create_dir_all(folder).map_err(|e| failed(&e))?;
    }
    let temp = path.with_extension(format!("json.{}.tmp", std::process::id()));
    let written = fs::write(&temp, content).and_then(|()| fs::rename(&temp, path));
    written.map_err(|e| {
        if let Err(left) = fs::remove_file(&temp) {
            tracing::warn!("[ModelCache] Left {} behind: {left}", temp.display());
        }
        failed(&e)
    })
}

fn writer(path: PathBuf) -> Writer {
    Box::new(move |times| write(&path, times))
}

/// The use counter, and the times of the names that have no entry.
pub(super) struct Uses {
    clock: Clock,
    /// The highest time given out or met so far
    last: u64,
    /// The times of names with no entry, by key
    unlisted: UseTimes,
    /// The folder `unlisted` is of; None for the saved times until a folder is scanned
    folder: Option<PathBuf>,
    /// Whether a time was raised or dropped since the last save
    unsaved: bool,
}

impl Uses {
    pub(super) fn new(clock: Clock, saved: UseTimes) -> Self {
        Uses {
            clock,
            last: saved.values().copied().max().unwrap_or(0),
            unlisted: saved,
            folder: None,
            unsaved: false,
        }
    }

    /// The time of a use happening now, later than every other one.
    pub(super) fn next(&mut self) -> u64 {
        self.last = (self.clock)().max(self.last.saturating_add(1));
        self.unsaved = true;
        self.last
    }

    fn may_be_of(&self, folder: &Path) -> bool {
        match &self.folder {
            Some(of) => of == folder,
            None => true,
        }
    }

    /// The time of a file in `folder` that gets an entry without being used: the one known for its
    /// name, else when it was `modified`.
    pub(super) fn take(&mut self, folder: &Path, key: &str, modified: SystemTime) -> u64 {
        let known = if self.may_be_of(folder) {
            self.unlisted.remove(key)
        } else {
            None
        };
        let used = known.unwrap_or_else(|| ms_of(modified));
        self.last = self.last.max(used);
        used
    }

    /// The first time that no use so far has: a use from now on has this one or a later one.
    pub(super) fn after_last(&self) -> u64 {
        self.last.saturating_add(1)
    }

    /// Keeps the times of entries of `folder` that are entries no more, unless the times kept are
    /// another folder's.
    pub(super) fn keep(&mut self, folder: &Path, times: impl IntoIterator<Item = (String, u64)>) {
        if self.may_be_of(folder) {
            self.folder = Some(folder.to_path_buf());
            self.unlisted.extend(times);
        }
    }

    /// Drops the time of a file deleted from `folder`.
    pub(super) fn drop_time(&mut self, folder: &Path, key: &str) {
        if self.may_be_of(folder) {
            self.unlisted.remove(key);
        }
        self.unsaved = true;
    }

    /// Ends the scan of `folder`: a time no file was found for is dropped, be it another folder's or
    /// that of a file that is gone.
    pub(super) fn end_scan(&mut self, folder: &Path) {
        self.folder = Some(folder.to_path_buf());
        if !self.unlisted.is_empty() {
            self.unlisted.clear();
            self.unsaved = true;
        }
    }

    /// The times to save, those of `entries` included, when any changed since this was last asked.
    pub(super) fn take_unsaved(
        &mut self,
        entries: impl Iterator<Item = (String, u64)>,
    ) -> Option<UseTimes> {
        if !std::mem::take(&mut self.unsaved) {
            return None;
        }
        let mut times = self.unlisted.clone();
        times.extend(entries);
        Some(times)
    }

    /// Has the next save write again, since the last one failed.
    pub(super) fn save_failed(&mut self) {
        self.unsaved = true;
    }
}

impl ModelCacheIndex {
    /// An index that saves when each model was last used in the folder `app_data` and keeps the files
    /// within `limit`.
    pub(super) fn saved_in(app_data: &Path, limit: Limit) -> Self {
        let path = file_in(app_data);
        let saved = read(&path);
        Self::new(system_clock(), saved, writer(path), limit)
    }
}

#[cfg(test)]
impl Default for ModelCacheIndex {
    /// An index that saves nothing and has no limit.
    fn default() -> Self {
        Self::new(
            system_clock(),
            UseTimes::new(),
            Box::new(|_| Ok(())),
            Box::new(|| None),
        )
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::{mpsc, Arc, Mutex};
    use std::time::Duration;

    use super::*;
    use crate::conversion::output_file_name;
    use crate::conversion::test_support::{write_livery_glb, write_versioned_glb, TempDir};
    use crate::conversion::CONVERTER_VERSION;
    use crate::model_cache::OnScreenModel;

    /// How long a thread waits for another before the test fails as hung.
    const HANG_GUARD: Duration = Duration::from_secs(60);

    fn name_of(title: &str) -> String {
        output_file_name("fsltl", title)
    }

    fn key_of(title: &str) -> String {
        name_of(title).to_ascii_lowercase()
    }

    fn set_modified(path: &Path, ms: u64) {
        fs::File::options()
            .write(true)
            .open(path)
            .and_then(|file| file.set_modified(UNIX_EPOCH + Duration::from_millis(ms)))
            .expect("set the modified time");
    }

    /// Writes the current FSLTL model `title`, modified at `ms`.
    fn write_own(folder: &Path, title: &str, ms: u64) {
        let path = folder.join(name_of(title));
        write_livery_glb(&path, title);
        set_modified(&path, ms);
    }

    /// An app data folder and a cache folder, with a clock that stands until it is set.
    struct Host {
        dir: TempDir,
        clock: Arc<AtomicU64>,
    }

    impl Host {
        fn new(label: &str, now: u64) -> Self {
            let dir = TempDir::new(label);
            fs::create_dir(dir.0.join("cache")).expect("create the cache folder");
            let clock = Arc::new(AtomicU64::new(now));
            Host { dir, clock }
        }

        fn cache(&self) -> PathBuf {
            self.dir.0.join("cache")
        }

        fn saved_file(&self) -> PathBuf {
            file_in(&self.dir.0.join("data"))
        }

        fn clock(&self) -> Clock {
            let clock = Arc::clone(&self.clock);
            Box::new(move || clock.load(Ordering::SeqCst))
        }

        /// The index as the app builds it at a start, with this clock.
        fn start(&self) -> ModelCacheIndex {
            let path = self.saved_file();
            ModelCacheIndex::new(self.clock(), read(&path), writer(path), Box::new(|| None))
        }
    }

    fn list(index: &ModelCacheIndex, folder: &Path) {
        index.list(folder).expect("list the folder");
    }

    fn find(index: &ModelCacheIndex, folder: &Path, title: &str) -> bool {
        let found = index.find(folder, "fsltl", title);
        found.expect("the folder can be read").is_some()
    }

    fn used(index: &ModelCacheIndex, title: &str) -> u64 {
        index.use_times()[&key_of(title)]
    }

    /// The keys of the entries from the one used longest ago to the one used last, ties by key.
    fn in_order_of_use(index: &ModelCacheIndex) -> Vec<String> {
        let mut entries: Vec<_> = index.use_times().into_iter().collect();
        entries.sort_by_key(|(_, used)| *used);
        entries.into_iter().map(|(key, _)| key).collect()
    }

    fn keys<const N: usize>(titles: [&str; N]) -> Vec<String> {
        titles.map(key_of).to_vec()
    }

    fn on_screen(source: &str, title: &str) -> OnScreenModel {
        OnScreenModel {
            source: source.to_string(),
            title: title.to_string(),
        }
    }

    fn report(index: &ModelCacheIndex, folder: &Path, titles: &[&str]) {
        let models: Vec<_> = titles.iter().map(|t| on_screen("fsltl", t)).collect();
        index.report_on_screen(folder, &models);
    }

    #[test]
    fn a_first_scan_takes_the_files_own_times_and_ties_go_by_name() {
        let host = Host::new("use-seed", 10_000);
        for (title, ms) in [("C", 2000), ("A", 3000), ("B", 2000)] {
            write_own(&host.cache(), title, ms);
        }
        let index = host.start();
        list(&index, &host.cache());
        assert_eq!(in_order_of_use(&index), keys(["B", "C", "A"]));
        assert_eq!(used(&index, "A"), 3000);
    }

    #[test]
    fn a_lookup_a_download_and_a_publish_are_uses_and_a_list_is_none() {
        let host = Host::new("use-raise", 10_000);
        let folder = host.cache();
        for (title, ms) in [("A", 1000), ("B", 2000), ("C", 3000)] {
            write_own(&folder, title, ms);
        }
        let index = host.start();
        list(&index, &folder);
        index.list_current(&folder).expect("list for a browser");
        assert_eq!(in_order_of_use(&index), keys(["A", "B", "C"]));

        assert!(find(&index, &folder, "A"));
        assert_eq!(in_order_of_use(&index), keys(["B", "C", "A"]));
        let served = index.current_file(&folder, &name_of("B"));
        assert!(served.expect("the folder can be read").is_some());
        assert_eq!(in_order_of_use(&index), keys(["C", "A", "B"]));
        index.add(&folder, &name_of("C"));
        assert_eq!(in_order_of_use(&index), keys(["A", "B", "C"]));

        let before = index.use_times();
        list(&index, &folder);
        index.list_current(&folder).expect("list for a browser");
        assert_eq!(index.use_times(), before);
    }

    #[test]
    fn a_request_that_is_not_answered_with_the_file_is_no_use() {
        let host = Host::new("use-unanswered", 10_000);
        let folder = host.cache();
        let path = folder.join(name_of("A"));
        write_versioned_glb(&path, "A", Some(CONVERTER_VERSION - 1));
        set_modified(&path, 1000);
        let index = host.start();
        for _ in 0..2 {
            let served = index.current_file(&folder, &name_of("A"));
            assert_eq!(served, Ok(None), "an outdated file");
        }
        assert_eq!(used(&index, "A"), 1000);
    }

    #[test]
    fn uses_in_one_millisecond_or_after_the_clock_was_set_back_stay_in_order() {
        let host = Host::new("use-clock", 10_000);
        let folder = host.cache();
        write_own(&folder, "A", 1000);
        let index = host.start();
        let mut times = Vec::new();
        for now in [10_000, 10_000, 5_000, 20_000] {
            host.clock.store(now, Ordering::SeqCst);
            assert!(find(&index, &folder, "A"));
            times.push(used(&index, "A"));
        }
        assert_eq!(times, [10_000, 10_001, 10_002, 20_000]);
    }

    #[test]
    fn a_file_time_in_the_future_is_kept_and_the_next_use_is_later() {
        let host = Host::new("use-future", 10_000);
        let folder = host.cache();
        write_own(&folder, "A", 1000);
        write_own(&folder, "B", 90_000);
        let index = host.start();
        assert!(find(&index, &folder, "A"));
        assert_eq!(used(&index, "B"), 90_000);
        assert_eq!(used(&index, "A"), 90_001);
    }

    #[test]
    fn a_file_read_again_by_a_list_keeps_its_time() {
        let host = Host::new("use-reproved", 10_000);
        let folder = host.cache();
        write_own(&folder, "A", 1000);
        let index = host.start();
        assert!(find(&index, &folder, "A"));
        write_own(&folder, "A", 50_000);
        list(&index, &folder);
        assert_eq!(used(&index, "A"), 10_000);
    }

    #[test]
    fn the_order_of_use_is_kept_over_a_restart() {
        let host = Host::new("use-restart", 10_000);
        let folder = host.cache();
        for (title, ms) in [("A", 1000), ("B", 2000), ("C", 3000)] {
            write_own(&folder, title, ms);
        }
        let index = host.start();
        assert!(find(&index, &folder, "B"));
        assert!(find(&index, &folder, "A"));
        drop(index);

        write_own(&folder, "New", 2500);
        let index = host.start();
        list(&index, &folder);
        assert_eq!(in_order_of_use(&index), keys(["New", "C", "B", "A"]));
        assert_eq!(used(&index, "New"), 2500);
        host.clock.store(0, Ordering::SeqCst);
        assert!(find(&index, &folder, "New"));
        assert_eq!(used(&index, "New"), 10_002, "the counter goes on");
    }

    #[test]
    fn the_saved_file_holds_lower_case_names_and_times_only() {
        let host = Host::new("use-format", 10_000);
        write_own(&host.cache(), "Delta", 1000);
        assert!(find(&host.start(), &host.cache(), "Delta"));
        let content = fs::read(host.saved_file()).expect("the saved file");
        let saved: serde_json::Value = serde_json::from_slice(&content).expect("JSON");
        let used = serde_json::json!({ key_of("Delta"): 10_000 });
        assert_eq!(saved, serde_json::json!({ "version": 1, "used": used }));
        let beside = fs::read_dir(host.dir.0.join("data")).expect("the data folder");
        assert_eq!(beside.count(), 1, "a temporary file was left");
    }

    #[test]
    fn a_damaged_file_or_one_of_another_version_is_read_as_empty() {
        let host = Host::new("use-damaged", 10_000);
        write_own(&host.cache(), "A", 1000);
        fs::create_dir(host.dir.0.join("data")).expect("create the data folder");
        let saved = serde_json::json!({ key_of("A"): 7000 });
        let other = serde_json::json!({ "version": 2, "used": saved }).to_string();
        let ours = serde_json::json!({ "version": 1, "used": saved }).to_string();
        for (content, time) in [("{\"version\": 1, ", 1000), (&other, 1000), (&ours, 7000)] {
            fs::write(host.saved_file(), content).expect("write the saved file");
            let index = host.start();
            list(&index, &host.cache());
            assert_eq!(used(&index, "A"), time, "{content}");
        }
    }

    #[test]
    fn a_delete_and_a_clear_drop_the_saved_times() {
        let host = Host::new("use-delete", 10_000);
        let folder = host.cache();
        for title in ["A", "B"] {
            write_own(&folder, title, 1000);
        }
        let index = host.start();
        for title in ["A", "B"] {
            assert!(find(&index, &folder, title));
        }
        index.delete(&folder, &name_of("A")).expect("delete A");
        let saved: Vec<_> = read(&host.saved_file()).into_keys().collect();
        assert_eq!(saved, keys(["B"]));
        index.clear(&folder, || ()).expect("clear the folder");
        assert!(host.saved_file().is_file());
        assert_eq!(read(&host.saved_file()), UseTimes::new());
    }

    #[test]
    fn a_clear_before_any_scan_drops_the_saved_times() {
        let host = Host::new("use-clear-first", 10_000);
        write_own(&host.cache(), "A", 1000);
        assert!(find(&host.start(), &host.cache(), "A"));
        let index = host.start();
        index.clear(&host.cache(), || ()).expect("clear the folder");
        assert_eq!(read(&host.saved_file()), UseTimes::new());
    }

    #[cfg(windows)]
    #[test]
    fn a_file_that_cannot_be_deleted_keeps_its_time() {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_SHARE_READ: u32 = 1;

        let host = Host::new("use-held", 10_000);
        let folder = host.cache();
        write_own(&folder, "A", 1000);
        let index = host.start();
        assert!(find(&index, &folder, "A"));
        let held = fs::OpenOptions::new()
            .read(true)
            .share_mode(FILE_SHARE_READ)
            .open(folder.join(name_of("A")))
            .expect("hold the file open");
        index
            .delete(&folder, &name_of("A"))
            .expect_err("the file is held");
        assert_eq!(used(&index, "A"), 10_000);
        drop(held);
    }

    #[test]
    fn another_folder_takes_none_of_the_times_and_ends_them() {
        let host = Host::new("use-other", 10_000);
        let (first, second) = (host.cache(), host.dir.0.join("second"));
        fs::create_dir(&second).expect("create the second folder");
        write_own(&first, "A", 1000);
        write_own(&second, "A", 2000);
        let index = host.start();
        assert!(find(&index, &first, "A"));

        list(&index, &second);
        assert_eq!(used(&index, "A"), 2000);
        assert_eq!(read(&host.saved_file())[&key_of("A")], 2000);
        list(&index, &first);
        assert_eq!(used(&index, "A"), 1000, "the file's own time");
    }

    #[test]
    fn a_folder_back_after_one_that_was_missing_has_its_times() {
        let host = Host::new("use-back", 10_000);
        let (folder, away) = (host.cache(), host.dir.0.join("away"));
        write_own(&folder, "A", 1000);
        let index = host.start();
        assert!(find(&index, &folder, "A"));
        list(&index, &host.dir.0.join("missing"));
        assert_eq!(read(&host.saved_file())[&key_of("A")], 10_000);
        list(&index, &folder);
        assert_eq!(used(&index, "A"), 10_000);

        fs::rename(&folder, &away).expect("take the folder away");
        list(&index, &folder);
        fs::rename(&away, &folder).expect("put the folder back");
        list(&index, &folder);
        assert_eq!(used(&index, "A"), 10_000);
    }

    #[test]
    fn of_two_saves_in_flight_the_later_state_stays() {
        let host = Host::new("use-two", 10_000);
        let folder = host.cache();
        for title in ["A", "B"] {
            write_own(&folder, title, 1000);
        }
        let (raising, raised) = mpsc::channel();
        let now = host.clock();
        let clock = move || {
            raising.send(()).expect("the test listens");
            now()
        };
        let (entered, has_entered) = mpsc::channel();
        let (release, released) = mpsc::channel::<()>();
        let (first_waits, path) = (Mutex::new(Some(released)), host.saved_file());
        let held_write = move |times: &UseTimes| {
            let waits = first_waits.lock().expect("the first save").take();
            if let Some(released) = waits {
                entered.send(()).expect("the test listens");
                released.recv_timeout(HANG_GUARD).expect("hung: no release");
            }
            write(&path, times)
        };
        let index = ModelCacheIndex::new(
            Box::new(clock),
            UseTimes::new(),
            Box::new(held_write),
            Box::new(|| None),
        );
        std::thread::scope(|scope| {
            let first = scope.spawn(|| find(&index, &folder, "A"));
            has_entered.recv_timeout(HANG_GUARD).expect("hung: no save");
            let second = scope.spawn(|| find(&index, &folder, "B"));
            for _ in 0..2 {
                raised.recv_timeout(HANG_GUARD).expect("hung: no use");
            }
            release.send(()).expect("the first save waits");
            assert!(first.join().expect("the first lookup"));
            assert!(second.join().expect("the second lookup"));
        });
        assert_eq!(read(&host.saved_file()), index.use_times());
        assert_eq!(used(&index, "B"), 10_001);
    }

    #[test]
    fn a_failed_save_keeps_the_answer_and_the_next_use_saves() {
        let host = Host::new("use-failed", 10_000);
        let folder = host.cache();
        write_own(&folder, "A", 1000);
        let data = host.dir.0.join("data");
        fs::write(&data, b"a file").expect("write a file in the data folder's place");
        let index = host.start();
        assert!(find(&index, &folder, "A"));
        assert_eq!(used(&index, "A"), 10_000);

        fs::remove_file(&data).expect("remove the file");
        list(&index, &host.dir.0.join("missing"));
        assert_eq!(read(&host.saved_file())[&key_of("A")], 10_000);
    }

    #[test]
    fn the_index_is_free_while_the_times_are_written() {
        let host = Host::new("use-free", 10_000);
        write_own(&host.cache(), "A", 1000);
        let free = Arc::new(Mutex::new(Vec::new()));
        let seen = Arc::clone(&free);
        let index = Arc::new_cyclic(|index: &std::sync::Weak<ModelCacheIndex>| {
            let index = index.clone();
            let look = move |_: &UseTimes| {
                let index = index.upgrade().expect("the index is there");
                seen.lock().expect("the list").push(index.is_state_free());
                Ok(())
            };
            ModelCacheIndex::new(
                host.clock(),
                UseTimes::new(),
                Box::new(look),
                Box::new(|| None),
            )
        });
        assert!(find(&index, &host.cache(), "A"));
        report(&index, &host.cache(), &["A"]);
        index.clear(&host.cache(), || ()).expect("clear the folder");
        assert_eq!(*free.lock().expect("the list"), [true, true, true]);
    }

    #[test]
    fn a_report_stamps_what_left_the_screen_and_what_is_on_it() {
        let host = Host::new("use-screen", 10_000);
        let folder = host.cache();
        for (title, ms) in [("A", 1000), ("B", 2000), ("C", 3000)] {
            write_own(&folder, title, ms);
        }
        let index = host.start();
        list(&index, &folder);
        report(&index, &folder, &["A"]);
        assert_eq!(used(&index, "A"), 10_000);

        host.clock.store(20_000, Ordering::SeqCst);
        report(&index, &folder, &["B"]);
        assert_eq!(index.names_on_screen(), keys(["B"]));
        assert_eq!((used(&index, "A"), used(&index, "B")), (20_000, 20_001));
        assert_eq!(used(&index, "C"), 3000);
        assert_eq!(read(&host.saved_file()), index.use_times());
    }

    #[test]
    fn a_model_reported_before_its_file_is_there_stays_reported_and_stamps_nothing() {
        let host = Host::new("use-early", 10_000);
        let folder = host.cache();
        let index = host.start();
        list(&index, &folder);
        report(&index, &folder, &["A"]);
        assert_eq!(index.names_on_screen(), keys(["A"]));
        assert_eq!(index.use_times(), UseTimes::new());
        assert!(!host.saved_file().exists());

        write_own(&folder, "A", 1000);
        list(&index, &folder);
        assert_eq!(used(&index, "A"), 1000);
        report(&index, &folder, &[]);
        assert_eq!(used(&index, "A"), 10_000);
    }

    #[test]
    fn a_reported_title_or_source_is_never_a_path() {
        let host = Host::new("use-path", 10_000);
        let index = host.start();
        let title = "../../data/evil";
        let models = [on_screen("fsltl", title), on_screen("../up", "A")];
        index.report_on_screen(&host.cache(), &models);
        let names = index.names_on_screen();
        assert_eq!(names, keys([title]));
        assert!(!names[0].contains(['/', '\\']), "{}", names[0]);
    }
}
