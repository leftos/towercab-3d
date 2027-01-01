//! Keeps the cache folder within the size limit of the settings: the files used longest ago are deleted
//! until the rest fits.
//!
//! What is on screen and what was used or written anew since the trim began are spared, also when the
//! folder then stays over the limit. Each file is chosen and deleted in one hold of the index's state, so a use between two
//! deletions counts. Pages are told nothing: one that asks for a file that is gone asks the host again.
//!
//! The sweep of a scan deletes every outdated or damaged file the same way, whatever the limit.

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use parking_lot::MutexGuard;

use super::index::{Indexed, ModelCacheIndex};
use super::{is_current, Stamp};
use crate::settings::{read_settings_file, MsfsModelSettings};

/// Gives the size in bytes the own files may have together now; None for no limit.
pub(super) type Limit = Box<dyn Fn() -> Option<u64> + Send + Sync>;

/// The smallest limit in MB the settings offer; a lower one in the file counts as this.
const LEAST_LIMIT_MB: u32 = 500;

const MB: u64 = 1024 * 1024;

fn limit_of(settings: &MsfsModelSettings) -> Option<u64> {
    let limit_mb = settings.cache_limit_mb?;
    Some(u64::from(limit_mb.max(LEAST_LIMIT_MB)) * MB)
}

/// The limit in `settings_file`; None, so that nothing is deleted, when it cannot be read.
pub(super) fn limit_now(settings_file: Result<PathBuf, String>) -> Option<u64> {
    let settings = settings_file.and_then(|file| Ok(read_settings_file(&file)?.msfs_models));
    match settings {
        Ok(settings) => limit_of(&settings),
        Err(e) => {
            tracing::warn!("[ModelCache] Nothing is trimmed, the size limit is unknown: {e}");
            None
        }
    }
}

/// Whether `new` lets the models take less room than `old`.
pub(super) fn is_lowered(old: &MsfsModelSettings, new: &MsfsModelSettings) -> bool {
    match (limit_of(old), limit_of(new)) {
        (Some(old), Some(new)) => new < old,
        (None, Some(_)) => true,
        (_, None) => false,
    }
}

/// The file to delete next.
struct Victim {
    key: String,
    file_name: String,
    /// What the file looked like when it passed the proof
    stamp: Stamp,
}

/// How one turn of a trim ended.
enum Turn {
    /// The folder is within the limit, or nothing more may go
    Ended,
    Next,
    /// The file of this name is another than the one proved, and has no entry now
    Changed(String),
}

/// Which files a pass over the folder deletes.
#[derive(Clone, Copy)]
enum Goal {
    /// Every outdated or damaged one
    Outdated,
    /// Those used longest ago until the rest is within `limit`; one with the time of use `threshold` or
    /// a later one is spared, as is one on screen
    Within { limit: u64, threshold: u64 },
}

/// One pass of deletions over `folder`.
struct Trim<'a> {
    folder: &'a Path,
    goal: Goal,
    /// The keys of the files that are not looked at again
    passed_over: BTreeSet<String>,
    deleted: usize,
    freed: u64,
}

impl<'a> Trim<'a> {
    fn new(folder: &'a Path, goal: Goal) -> Self {
        Trim {
            folder,
            goal,
            passed_over: BTreeSet::new(),
            deleted: 0,
            freed: 0,
        }
    }

    /// The file to go first of those the goal takes: an outdated or damaged one, then the one used
    /// longest ago, then by name.
    fn victim(&self, state: &Indexed) -> Option<Victim> {
        let goes = state.entries.iter().filter(|(key, entry)| {
            !self.passed_over.contains(*key)
                && match self.goal {
                    Goal::Outdated => !is_current(&entry.file.model),
                    Goal::Within { threshold, .. } => {
                        entry.used < threshold && !state.on_screen.contains(*key)
                    }
                }
        });
        let first = goes.min_by_key(|&(key, entry)| {
            let current = is_current(&entry.file.model);
            (current, entry.used, key)
        });
        first.map(|(key, entry)| Victim {
            key: key.clone(),
            file_name: entry.file.model.file_name.clone(),
            stamp: entry.file.stamp,
        })
    }

    /// Deletes one file when the goal is not reached yet. `state` is held all through it, so nobody
    /// can be answered with the file once it was chosen.
    fn turn(&mut self, state: &mut Indexed) -> Turn {
        if !state.is_scanned(self.folder) {
            return Turn::Ended;
        }
        if matches!(self.goal, Goal::Within { limit, .. } if state.bytes() <= limit) {
            return Turn::Ended;
        }
        let Some(victim) = self.victim(state) else {
            return Turn::Ended;
        };
        match Stamp::of(&self.folder.join(&victim.file_name)) {
            Ok(None) => self.forget(state, &victim),
            Ok(Some(stamp)) if stamp != victim.stamp => {
                state.drop_entry(self.folder, &victim.key);
                // A sweep has no time of use to spare it by, so it is left to the next scan.
                if matches!(self.goal, Goal::Outdated) {
                    self.passed_over.insert(victim.key);
                }
                return Turn::Changed(victim.file_name);
            }
            Ok(Some(_)) => self.delete(state, victim),
            Err(e) => self.pass_over(victim, &e),
        }
        Turn::Next
    }

    fn delete(&mut self, state: &mut Indexed, victim: Victim) {
        if let Err(e) = fs::remove_file(self.folder.join(&victim.file_name)) {
            self.pass_over(victim, &e);
            return;
        }
        self.forget(state, &victim);
        self.deleted += 1;
        self.freed += victim.stamp.size;
    }

    /// Drops the entry and the time of a file that is gone.
    fn forget(&self, state: &mut Indexed, victim: &Victim) {
        state.entries.remove(&victim.key);
        state.uses.drop_time(self.folder, &victim.key);
    }

    fn pass_over(&mut self, victim: Victim, e: &std::io::Error) {
        tracing::warn!("[ModelCache] Could not trim {}: {e}", victim.file_name);
        self.passed_over.insert(victim.key);
    }
}

impl ModelCacheIndex {
    /// Deletes the files of `folder` used longest ago until the rest is within the limit. A file with the
    /// time of use `threshold` or a later one is spared; None spares those used from now on. Does nothing
    /// without a limit, or when `folder` is not the folder scanned last.
    pub(super) fn trim_to_limit(&self, folder: &Path, threshold: Option<u64>) {
        self.trim_by(folder, threshold, || (), || ());
    }

    /// Deletes every outdated or damaged file of `folder`; one that cannot be deleted is logged and
    /// stays an entry. Does nothing when `folder` is not the folder scanned last.
    pub(super) fn sweep_outdated(&self, folder: &Path) {
        let pass = Trim::new(folder, Goal::Outdated);
        self.delete_by(self.gate(), pass, || (), || ());
    }

    /// As `trim_to_limit`, calling `in_turn` at the end of each turn while the state is still held, and
    /// `after_turn` with the state released after each file dealt with.
    fn trim_by(
        &self,
        folder: &Path,
        threshold: Option<u64>,
        in_turn: impl FnMut(),
        after_turn: impl FnMut(),
    ) {
        let Some(limit) = (self.limit)() else {
            return;
        };
        let gate = self.gate();
        let threshold = threshold.unwrap_or_else(|| self.state().uses.after_last());
        let pass = Trim::new(folder, Goal::Within { limit, threshold });
        self.delete_by(gate, pass, in_turn, after_turn);
    }

    /// Runs `pass` to its end under `gate`, then saves the times of use.
    fn delete_by(
        &self,
        gate: std::sync::MutexGuard<'_, ()>,
        mut pass: Trim<'_>,
        mut in_turn: impl FnMut(),
        mut after_turn: impl FnMut(),
    ) {
        loop {
            let mut state = self.state();
            let turn = pass.turn(&mut state);
            in_turn();
            // Hands the state to a thread that waits for it. Dropped, this loop could take it again first,
            // and a lookup would wait for the whole pass.
            MutexGuard::unlock_fair(state);
            match turn {
                Turn::Ended => break,
                Turn::Next => {}
                Turn::Changed(file_name) => {
                    // Somebody wrote it since, such as a conversion yet to take it in. As a use it is
                    // spared, so a trim looks at it only once.
                    self.prove_and_add(pass.folder, &file_name, |_| true);
                }
            }
            after_turn();
        }
        drop(gate);
        self.save();
        if pass.deleted > 0 {
            let reason = match pass.goal {
                Goal::Outdated => "they were outdated or damaged",
                Goal::Within { .. } => "to keep the size limit",
            };
            tracing::info!(
                "[ModelCache] Deleted {} model(s), {} MB, {reason}",
                pass.deleted,
                pass.freed / MB
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
    use std::sync::{mpsc, Arc, Mutex};
    use std::time::{Duration, UNIX_EPOCH};

    use parking_lot::Condvar;

    use super::*;
    use crate::conversion::test_support::{write_livery_glb, write_versioned_glb, TempDir};
    use crate::conversion::{output_file_name, CONVERTER_VERSION};
    use crate::model_cache::stamps::UseTimes;
    use crate::model_cache::{glb_names, take_in_published, OnScreenModel};
    use crate::settings::GlobalSettings;

    /// How long a thread waits for another before the test fails as hung.
    const HANG_GUARD: Duration = Duration::from_secs(60);

    /// Where the clock of the index stands, in ms.
    const NOW: u64 = 10_000;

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

    /// A cache folder, an index whose limit can be changed, and the times it saved last.
    struct Host {
        dir: TempDir,
        limit: Arc<Mutex<Option<u64>>>,
        saved: Arc<Mutex<UseTimes>>,
        index: Arc<ModelCacheIndex>,
    }

    impl Host {
        /// A host without a limit whose folder holds the models `files`, each with its modified time.
        fn new(label: &str, files: &[(&str, u64)]) -> Self {
            let dir = TempDir::new(label);
            for (title, ms) in files {
                write_own(&dir.0, title, *ms);
            }
            let limit = Arc::new(Mutex::new(None));
            let saved = Arc::new(Mutex::new(UseTimes::new()));
            let (now, saving) = (Arc::clone(&limit), Arc::clone(&saved));
            let write = move |times: &UseTimes| {
                *saving.lock().expect("the saved times") = times.clone();
                Ok(())
            };
            let index = ModelCacheIndex::new(
                Box::new(|| NOW),
                UseTimes::new(),
                Box::new(write),
                Box::new(move || *now.lock().expect("the limit")),
            );
            let index = Arc::new(index);
            Host {
                dir,
                limit,
                saved,
                index,
            }
        }

        /// As `new`, with the folder scanned.
        fn scanned(label: &str, files: &[(&str, u64)]) -> Self {
            let host = Host::new(label, files);
            host.list();
            host
        }

        fn folder(&self) -> &Path {
            &self.dir.0
        }

        fn path(&self, title: &str) -> PathBuf {
            self.folder().join(name_of(title))
        }

        fn size(&self, title: &str) -> u64 {
            fs::metadata(self.path(title)).expect("the file").len()
        }

        /// Makes the limit the size the files of `titles` have together.
        fn allow(&self, titles: &[&str]) {
            let sizes = titles.iter().map(|title| self.size(title));
            *self.limit.lock().expect("the limit") = Some(sizes.sum());
        }

        fn list(&self) -> Vec<String> {
            let models = self.index.list(self.folder()).expect("list the folder");
            let mut names: Vec<_> = models.into_iter().map(|model| model.file_name).collect();
            names.sort();
            names
        }

        fn find(&self, title: &str) -> bool {
            let found = self.index.find(self.folder(), "fsltl", title);
            found.expect("the folder can be read").is_some()
        }

        fn report(&self, title: &str) {
            let model = OnScreenModel {
                source: "fsltl".to_string(),
                title: title.to_string(),
            };
            self.index.report_on_screen(self.folder(), &[model]);
        }

        fn trim(&self) {
            self.index.trim_to_limit(self.folder(), None);
        }

        /// As `trim`, calling `after_turn` after each file dealt with.
        fn trim_with(&self, after_turn: impl FnMut()) {
            self.index.trim_by(self.folder(), None, || (), after_turn);
        }

        /// The names of the GLB files on disk.
        fn left(&self) -> Vec<String> {
            let mut names = glb_names(self.folder()).expect("read the folder");
            names.sort();
            names
        }

        /// The keys of the entries.
        fn entries(&self) -> Vec<String> {
            self.index.use_times().into_keys().collect()
        }
    }

    fn names<const N: usize>(titles: [&str; N]) -> Vec<String> {
        titles.map(name_of).to_vec()
    }

    fn keys<const N: usize>(titles: [&str; N]) -> Vec<String> {
        titles.map(key_of).to_vec()
    }

    fn with_limit(limit_mb: Option<u32>) -> MsfsModelSettings {
        MsfsModelSettings {
            cache_limit_mb: limit_mb,
            ..MsfsModelSettings::default()
        }
    }

    #[test]
    fn the_files_used_longest_ago_go_until_the_rest_fits() {
        let host = Host::scanned(
            "trim-order",
            &[("A", 3000), ("B", 1000), ("C", 2000), ("D", 4000)],
        );
        host.allow(&["A", "D"]);
        host.trim();
        assert_eq!(host.left(), names(["A", "D"]));
        assert_eq!(host.entries(), keys(["A", "D"]));
    }

    #[test]
    fn what_is_on_screen_is_counted_and_stays_also_over_the_limit() {
        let host = Host::scanned("trim-screen", &[("A", 1000), ("B", 2000), ("C", 3000)]);
        host.report("A");
        assert!(host.find("B") && host.find("C"), "both are used after A");
        host.allow(&["A"]);
        host.trim();
        assert_eq!(host.left(), names(["A"]));
        host.allow(&[]);
        host.trim();
        assert_eq!(host.left(), names(["A"]));
    }

    #[test]
    fn a_file_looked_up_between_two_turns_is_spared() {
        let host = Host::scanned("trim-between", &[("A", 1000), ("B", 2000), ("C", 3000)]);
        host.allow(&["B"]);
        let mut turns = 0;
        host.trim_with(|| {
            turns += 1;
            if turns == 1 {
                assert_eq!(host.left(), names(["B", "C"]));
                assert!(host.find("B"));
            }
        });
        assert_eq!(host.left(), names(["B"]));
        assert_eq!(turns, 2);
    }

    #[test]
    fn a_file_used_after_the_trim_began_is_spared_with_the_counter_above_the_clock() {
        let files = [("A", 1000), ("B", 2000), ("Future", 9 * NOW)];
        let host = Host::scanned("trim-future", &files);
        host.allow(&[]);
        let mut used = false;
        host.trim_with(|| {
            if !used {
                used = host.find("B");
            }
        });
        assert_eq!(host.left(), names(["B"]));
    }

    #[test]
    fn of_files_used_at_one_time_the_first_by_lower_case_name_goes() {
        let host = Host::scanned("trim-ties", &[("b", 1000), ("C", 1000)]);
        host.allow(&["C"]);
        host.trim();
        assert_eq!(host.left(), names(["C"]));
    }

    #[test]
    fn outdated_and_damaged_files_go_before_a_current_one_used_longer_ago() {
        let host = Host::scanned("trim-outdated", &[("A", 1000)]);
        write_own(host.folder(), "Damaged", 3000);
        let mut glb = fs::read(host.path("Damaged")).expect("read the GLB");
        glb.extend_from_slice(b"more");
        fs::write(host.path("Damaged"), glb).expect("write the damaged GLB");
        write_versioned_glb(&host.path("Old"), "Old", Some(CONVERTER_VERSION - 1));
        host.list();
        host.allow(&["A"]);
        host.trim();
        assert_eq!(host.left(), names(["A"]));
    }

    #[test]
    fn without_a_limit_nothing_goes() {
        let host = Host::scanned("trim-unlimited", &[("A", 1000), ("B", 2000)]);
        host.trim();
        assert_eq!(host.left(), names(["A", "B"]));
        host.allow(&["B"]);
        host.trim();
        assert_eq!(host.left(), names(["B"]));
    }

    #[test]
    fn foreign_and_staged_files_are_neither_counted_nor_deleted() {
        let host = Host::new("trim-foreign", &[("A", 1000), ("B", 2000)]);
        let foreign = host.folder().join("foreign.glb");
        let staging = host.folder().join(".tc3d-staging");
        let staged = staging.join(name_of("Staged"));
        fs::write(&foreign, [0; 4096]).expect("write the foreign file");
        fs::create_dir(&staging).expect("create the staging folder");
        write_livery_glb(&staged, "Staged");
        host.list();
        host.allow(&["B"]);
        host.trim();
        assert_eq!(host.entries(), keys(["B"]));
        assert!(host.path("B").is_file() && !host.path("A").exists());
        assert!(foreign.is_file() && staged.is_file());
    }

    #[test]
    fn a_file_deleted_by_hand_leaves_the_sum_and_the_saved_times() {
        let host = Host::scanned("trim-missing", &[("A", 1000), ("B", 2000)]);
        assert!(host.find("A") && host.find("B"));
        fs::remove_file(host.path("A")).expect("delete the file");
        host.allow(&["B"]);
        host.trim();
        assert_eq!(host.left(), names(["B"]));
        assert_eq!(host.entries(), keys(["B"]));
        let saved = host.saved.lock().expect("the saved times");
        assert_eq!(*saved, host.index.use_times());
    }

    #[test]
    fn a_file_rewritten_since_its_proof_is_proved_again_and_stays() {
        let host = Host::scanned("trim-changed", &[("A", 1000), ("B", 2000)]);
        write_own(host.folder(), "A", 5000);
        host.allow(&["B"]);
        host.trim();
        assert_eq!(host.left(), names(["A"]));
        assert_eq!(host.index.use_times(), UseTimes::from([(key_of("A"), NOW)]));
        let proved = host.index.list(host.folder()).expect("list the folder");
        assert!(proved.iter().all(is_current), "A is the new file");
    }

    #[test]
    fn a_file_replaced_by_a_foreign_one_is_dropped_and_left() {
        let host = Host::scanned("trim-replaced", &[("A", 1000), ("B", 2000)]);
        fs::write(host.path("A"), b"foreign").expect("write the foreign file");
        host.allow(&["B"]);
        host.trim();
        assert_eq!(host.left(), names(["A", "B"]));
        assert_eq!(host.entries(), keys(["B"]));
    }

    #[test]
    fn a_trim_ends_when_a_file_is_rewritten_at_every_turn() {
        let host = Host::scanned("trim-restless", &[("A", 1000), ("B", 2000)]);
        set_modified(&host.path("A"), 5000);
        host.allow(&[]);
        let mut turns = 0;
        host.trim_with(|| {
            turns += 1;
            assert!(turns < 10, "the trim goes on and on");
            set_modified(&host.path("A"), 5000 + turns);
        });
        assert_eq!(turns, 2);
        assert_eq!(host.left(), names(["A"]));
        assert_eq!(host.entries(), keys(["A"]));
    }

    #[test]
    fn a_trim_holds_the_gate_from_turn_to_turn() {
        let host = Host::scanned("trim-holds", &[("A", 1000), ("B", 2000)]);
        host.allow(&[]);
        let mut free = Vec::new();
        host.trim_with(|| free.push(host.index.is_gate_free()));
        assert_eq!(free, [false, false]);
        assert!(host.index.is_gate_free());
    }

    /// Notified while the state is held, a thread in `Condvar::wait` goes straight to the queue of those
    /// that wait for the state, so every turn surely ends with one waiting. Dropped, the state goes to it
    /// only now and then, so a trim of many files shows the difference.
    #[test]
    fn a_thread_that_waits_for_the_state_has_it_before_the_next_turn() {
        const FILES: u64 = 50;
        let titles: Vec<_> = (0..FILES).map(|n| format!("M{n}")).collect();
        let files: Vec<_> = titles.iter().map(|title| (title.as_str(), 1000)).collect();
        let host = Host::scanned("trim-fair", &files);
        host.allow(&[]);
        let (index, notified) = (&host.index, Condvar::new());
        let (times_had, done) = (AtomicU64::new(0), AtomicBool::new(false));
        let mut had_by_turn = Vec::new();
        let (entered, has_entered) = mpsc::channel();
        std::thread::scope(|scope| {
            scope.spawn(|| {
                let mut state = index.state();
                entered.send(()).expect("the test listens");
                while !done.load(Ordering::SeqCst) {
                    notified.wait(&mut state);
                    times_had.fetch_add(1, Ordering::SeqCst);
                }
            });
            has_entered
                .recv_timeout(HANG_GUARD)
                .expect("hung: no waiter");
            let in_turn = || {
                had_by_turn.push(times_had.load(Ordering::SeqCst));
                notified.notify_one();
            };
            index.trim_by(host.folder(), None, in_turn, || ());
            let state = index.state();
            done.store(true, Ordering::SeqCst);
            notified.notify_one();
            drop(state);
        });
        assert_eq!(had_by_turn, (0..=FILES).collect::<Vec<_>>());
        assert_eq!(host.left(), Vec::<String>::new());
    }

    #[cfg(windows)]
    #[test]
    fn a_file_that_cannot_be_deleted_keeps_its_entry_and_time_and_the_next_one_goes() {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_SHARE_READ: u32 = 1;

        let host = Host::scanned("trim-held", &[("A", 1000), ("B", 2000), ("C", 3000)]);
        let held = fs::OpenOptions::new()
            .read(true)
            .share_mode(FILE_SHARE_READ)
            .open(host.path("A"))
            .expect("hold the file open");
        host.allow(&["A", "C"]);
        host.trim();
        assert_eq!(host.left(), names(["A", "C"]));
        let times = UseTimes::from([(key_of("A"), 1000), (key_of("C"), 3000)]);
        assert_eq!(host.index.use_times(), times);
        drop(held);
    }

    #[test]
    fn only_the_folder_scanned_last_is_trimmed() {
        let host = Host::scanned("trim-folder", &[("A", 1000)]);
        let other = TempDir::new("trim-other");
        write_own(&other.0, "B", 1000);
        host.allow(&[]);
        host.index.trim_to_limit(&other.0, None);
        host.index.trim_to_limit(&other.0.join("missing"), None);
        assert!(other.0.join(name_of("B")).is_file());
        assert_eq!(host.left(), names(["A"]));
        host.trim();
        assert_eq!(host.left(), Vec::<String>::new());
    }

    #[test]
    fn a_first_list_over_the_limit_lists_only_what_stays_in_each_folder() {
        let host = Host::new("trim-first", &[("A", 1000), ("B", 2000)]);
        host.allow(&["B"]);
        assert_eq!(host.list(), names(["B"]));
        assert_eq!(host.left(), names(["B"]));

        let other = TempDir::new("trim-second");
        write_own(&other.0, "C", 1000);
        write_own(&other.0, "D", 2000);
        let listed = host.index.list(&other.0).expect("list the other folder");
        let listed: Vec<_> = listed.into_iter().map(|model| model.file_name).collect();
        assert_eq!(listed, names(["D"]));
    }

    #[test]
    fn the_saved_times_no_longer_hold_a_trimmed_name() {
        let host = Host::scanned("trim-saved", &[("A", 1000), ("B", 2000)]);
        assert!(host.find("A") && host.find("B"));
        host.allow(&["B"]);
        host.trim();
        let saved = host.saved.lock().expect("the saved times");
        assert_eq!(*saved, UseTimes::from([(key_of("B"), NOW + 1)]));
    }

    /// Publishes `title` in the folder of `host` and waits for the trim that starts.
    async fn publish(host: &Host, title: &str) {
        write_own(host.folder(), title, 1000);
        let trim = take_in_published(&host.index, host.folder(), &name_of(title)).await;
        trim.expect("a trim").await.expect("the trim ends");
    }

    #[tokio::test]
    async fn a_publish_over_the_limit_deletes_the_oldest_and_keeps_the_new_file() {
        let host = Host::scanned("trim-publish", &[("A", 2000), ("B", 9 * NOW)]);
        host.allow(&["A", "B"]);
        publish(&host, "New").await;
        assert_eq!(host.left(), names(["B", "New"]));
        host.allow(&[]);
        publish(&host, "Newer").await;
        assert_eq!(host.left(), names(["Newer"]), "larger than the limit");
    }

    #[tokio::test]
    async fn a_publish_in_a_folder_that_was_not_scanned_starts_no_trim() {
        let host = Host::new("trim-unscanned", &[("A", 1000)]);
        let trim = take_in_published(&host.index, host.folder(), &name_of("A")).await;
        assert!(trim.is_none());
    }

    #[tokio::test]
    async fn a_publish_is_taken_in_while_the_gate_is_held_and_trimmed_once_it_is_free() {
        let host = Host::scanned("trim-gate", &[("A", 1000)]);
        host.allow(&["A"]);
        let (entered, has_entered) = mpsc::channel();
        let (release, released) = mpsc::channel::<()>();
        let index = Arc::clone(&host.index);
        let holder = std::thread::spawn(move || {
            let _gate = index.gate();
            entered.send(()).expect("the test listens");
            released.recv_timeout(HANG_GUARD).expect("hung: no release");
        });
        has_entered.recv_timeout(HANG_GUARD).expect("hung: no gate");

        write_own(host.folder(), "New", 1000);
        let trim = take_in_published(&host.index, host.folder(), &name_of("New")).await;
        let trim = trim.expect("a trim");
        assert!(!trim.is_finished(), "the trim did not wait for the gate");
        assert_eq!(host.left(), names(["A", "New"]));

        release.send(()).expect("the holder waits");
        holder.join().expect("the holder");
        trim.await.expect("the trim ends");
        assert_eq!(host.left(), names(["New"]));
    }

    #[test]
    fn a_limit_below_500_mb_counts_as_500_mb() {
        for (limit_mb, counted) in [(0, 500), (1, 500), (499, 500), (500, 500), (5120, 5120)] {
            let limit = limit_of(&with_limit(Some(limit_mb)));
            assert_eq!(limit, Some(counted * MB), "{limit_mb}");
        }
        assert_eq!(limit_of(&with_limit(None)), None);
    }

    #[test]
    fn settings_that_cannot_be_read_give_no_limit() {
        let dir = TempDir::new("trim-settings");
        let file = dir.0.join("global-settings.json");
        let settings = GlobalSettings {
            msfs_models: with_limit(Some(1024)),
            ..GlobalSettings::default()
        };
        let content = serde_json::to_vec(&settings).expect("serialise the settings");
        fs::write(&file, content).expect("write the settings");
        assert_eq!(limit_now(Ok(file.clone())), Some(1024 * MB));
        fs::write(&file, "{\"msfsModels\": ").expect("damage the settings");
        assert_eq!(limit_now(Ok(file)), None);
        assert_eq!(limit_now(Err("no data folder".to_string())), None);
    }

    #[test]
    fn a_smaller_limit_and_a_limit_after_none_are_lowered() {
        let cases = [
            (Some(5120), Some(1024), true),
            (None, Some(1024), true),
            (Some(1024), Some(5120), false),
            (Some(1024), Some(1024), false),
            (Some(1024), None, false),
            (None, None, false),
        ];
        for (old, new, lowered) in cases {
            let is = is_lowered(&with_limit(old), &with_limit(new));
            assert_eq!(is, lowered, "{old:?} to {new:?}");
        }
    }

    /// Writes the model `title` of the converter version before this one.
    fn write_outdated(folder: &Path, title: &str) {
        let path = folder.join(name_of(title));
        write_versioned_glb(&path, title, Some(CONVERTER_VERSION - 1));
    }

    fn write_damaged(folder: &Path, title: &str) {
        write_own(folder, title, 1000);
        let path = folder.join(name_of(title));
        let mut glb = fs::read(&path).expect("read the GLB");
        glb.extend_from_slice(b"more");
        fs::write(path, glb).expect("write the damaged GLB");
    }

    /// Asserts the figures of `host` are those of the models `titles`.
    fn assert_figures(host: &Host, titles: &[&str]) {
        let figures = host.index.figures(host.folder()).expect("the figures");
        let bytes = titles.iter().map(|title| host.size(title)).sum::<u64>();
        assert_eq!((figures.count, figures.bytes), (titles.len(), bytes));
    }

    #[tokio::test]
    async fn the_figures_are_those_of_the_entries_after_a_publish_a_trim_a_deletion_and_a_clear() {
        let host = Host::new("figures-sum", &[("A", 1000), ("B", 2000)]);
        let foreign = host.folder().join("foreign.glb");
        let staging = host.folder().join(".tc3d-staging");
        fs::write(&foreign, [0; 4096]).expect("write the foreign file");
        fs::create_dir(&staging).expect("create the staging folder");
        write_livery_glb(&staging.join(name_of("Staged")), "Staged");
        assert_figures(&host, &["A", "B"]);
        publish(&host, "New").await;
        assert_figures(&host, &["A", "B", "New"]);
        host.allow(&["B", "New"]);
        host.trim();
        assert_figures(&host, &["B", "New"]);
        fs::remove_file(host.path("B")).expect("delete by hand");
        assert_figures(&host, &["New"]);
        host.index.clear(host.folder(), || ()).expect("clear");
        assert_figures(&host, &[]);
        assert!(foreign.is_file());
    }

    #[test]
    fn the_figures_of_a_missing_folder_are_zero_and_of_a_file_in_its_place_an_error() {
        let host = Host::new("figures-missing", &[]);
        let missing = host.folder().join("missing");
        let figures = host.index.figures(&missing).expect("the figures");
        assert_eq!((figures.count, figures.bytes), (0, 0));
        let file = host.folder().join("a file");
        fs::write(&file, b"x").expect("write the file");
        host.index
            .figures(&file)
            .expect_err("the folder cannot be read");
    }

    #[cfg(windows)]
    #[test]
    fn a_held_outdated_file_stays_an_entry_is_not_listed_and_is_counted_by_a_clear() {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_SHARE_READ: u32 = 1;

        let host = Host::new("sweep-held", &[("A", 1000)]);
        write_outdated(host.folder(), "Old");
        let held = fs::OpenOptions::new()
            .read(true)
            .share_mode(FILE_SHARE_READ)
            .open(host.path("Old"))
            .expect("hold the file open");
        let shown = host.index.list_current(host.folder()).expect("list");
        let shown: Vec<_> = shown.into_iter().map(|model| model.file_name).collect();
        assert_eq!(shown, names(["A"]));
        assert_figures(&host, &["A", "Old"]);
        let cleared = host.index.clear(host.folder(), || ()).expect("clear");
        assert_eq!(cleared.1, 1);
        assert_figures(&host, &["Old"]);
        drop(held);
    }

    #[test]
    fn the_first_scan_of_each_folder_deletes_its_outdated_and_damaged_own_files() {
        let host = Host::new("sweep-first", &[("A", 1000)]);
        let other = TempDir::new("sweep-other");
        for folder in [host.folder(), &other.0] {
            write_outdated(folder, "Old");
            write_damaged(folder, "Damaged");
            fs::write(folder.join("foreign.glb"), b"foreign").expect("write the foreign file");
        }
        assert_eq!(host.list(), names(["A"]));
        let mut left = names(["A"]);
        left.push("foreign.glb".to_string());
        left.sort();
        assert_eq!(host.left(), left);
        host.index.list(&other.0).expect("list the other folder");
        assert_eq!(glb_names(&other.0).expect("read"), ["foreign.glb"]);
    }

    #[test]
    fn the_sweep_comes_before_the_trim_so_that_no_current_file_makes_room_for_an_outdated_one() {
        let host = Host::new("sweep-order", &[("A", 1000)]);
        write_outdated(host.folder(), "Old");
        host.report("Old");
        host.allow(&["A"]);
        assert_eq!(host.list(), names(["A"]));
        assert_eq!(host.left(), names(["A"]));
    }
}
