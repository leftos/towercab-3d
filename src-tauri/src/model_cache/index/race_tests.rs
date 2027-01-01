//! What the index keeps and saves when a file is published while a delete or a scan is under way.

use std::sync::Arc;

use super::*;
use crate::conversion::output_file_name;
use crate::conversion::test_support::{write_livery_glb, TempDir};

/// The time now in ms, later than the modified time of any file a test writes.
const NOW: u64 = 100_000_000_000_000;

type Saves = Arc<Mutex<Vec<UseTimes>>>;

/// An index whose clock stands at `NOW`, and everything it saves.
fn recorded() -> (ModelCacheIndex, Saves) {
    let saves = Saves::default();
    let seen = Arc::clone(&saves);
    let write = move |times: &UseTimes| {
        seen.lock().expect("the saves").push(times.clone());
        Ok(())
    };
    let index = ModelCacheIndex::new(
        Box::new(|| NOW),
        UseTimes::new(),
        Box::new(write),
        Box::new(|| None),
    );
    (index, saves)
}

fn write_own(folder: &Path, title: &str) -> String {
    let name = output_file_name("fsltl", title);
    write_livery_glb(&folder.join(&name), title);
    name
}

#[test]
fn a_file_published_just_after_the_old_one_was_deleted_keeps_its_entry_and_time() {
    let dir = TempDir::new("race-delete");
    let (index, saves) = recorded();
    let name = write_own(&dir.0, "A");
    let found = index.find(&dir.0, "fsltl", "A").expect("scan the folder");
    assert!(found.is_some());

    let publish_after = |folder: &Path, file_name: &str| {
        let removed = remove_own(folder, file_name);
        write_own(folder, "A");
        index.add(folder, file_name);
        removed
    };
    let removed = index.remove_by(&dir.0, &name, publish_after);
    removed.expect("an own file").expect("delete the file");
    index.save();

    let times = UseTimes::from([(key_of(&name), NOW + 1)]);
    assert_eq!(index.use_times(), times);
    assert_eq!(saves.lock().expect("the saves").last(), Some(&times));
}

#[test]
fn a_file_published_during_a_scan_is_in_the_index_after_it() {
    let dir = TempDir::new("index-publish");
    let early = write_own(&dir.0, "A");
    let index = ModelCacheIndex::default();
    let mut late = String::new();
    index
        .scanned_by(&dir.0, |folder| {
            let found = scan_folder(folder);
            assert!(index.is_state_free(), "the index is locked");
            late = write_own(folder, "B");
            index.add(folder, &late);
            found
        })
        .expect("scan the folder");
    assert_eq!(index.state().listed_names(), [early, late]);
}

#[test]
fn nothing_is_saved_while_a_scan_runs() {
    let dir = TempDir::new("race-scan");
    let (index, saves) = recorded();
    let scan = |folder: &Path| {
        let found = scan_folder(folder);
        let name = write_own(folder, "A");
        index.add(folder, &name);
        assert_eq!(index.use_times()[&key_of(&name)], NOW, "it was used");
        assert_eq!(saves.lock().expect("the saves").len(), 0, "saved mid-scan");
        found
    };
    index.scanned_by(&dir.0, scan).expect("scan the folder");
    assert_eq!(*saves.lock().expect("the saves"), [index.use_times()]);
}
