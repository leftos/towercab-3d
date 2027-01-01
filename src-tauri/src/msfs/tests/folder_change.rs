//! A conversion for the host window during which the model cache folder changes.

use std::fs;
use std::future::ready;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use crate::conversion::test_support::{owner_following, request, FakeExit, TempDir};
use crate::msfs::convert_for_host;
use crate::normalize_path_string;

const DONE: FakeExit = FakeExit {
    success: true,
    write_glb: true,
};

/// The names of the models in `folder`.
fn models(folder: &TempDir) -> Vec<PathBuf> {
    fs::read_dir(&folder.0)
        .expect("list the folder")
        .map(|entry| entry.expect("an entry").path())
        .filter(|path| path.is_file())
        .collect()
}

#[tokio::test(start_paused = true)]
async fn a_conversion_whose_folder_changed_ends_in_the_new_one() {
    let (old, new) = (TempDir::new("host-old"), TempDir::new("host-new"));
    let in_use = Arc::new(Mutex::new(old.0.clone()));
    let (owner, mut control) = owner_following(&in_use);
    let wanted = request(&old.0, "A");
    let path = new.0.join(wanted.output_file_name());
    let finish = async {
        let first = control.next_spawn().await;
        *in_use.lock().expect("the folder in use") = new.0.clone();
        first.finish.send(DONE).expect("waiting");
        let second = control.next_spawn().await;
        second.finish.send(DONE).expect("waiting");
    };
    let look_up = || ready(Ok(in_use.lock().expect("the folder in use").clone()));

    let (result, ()) = tokio::join!(
        convert_for_host(&owner, wanted, "FSLTL_B738_ZZZZ", look_up),
        finish
    );

    assert!(result.success, "{:?}", result.error);
    assert_eq!(result.output_path, Some(normalize_path_string(&path)));
    assert_eq!(models(&new), [path]);
    assert_eq!(models(&old), Vec::<PathBuf>::new());
}

#[tokio::test(start_paused = true)]
async fn a_conversion_whose_folder_changes_each_time_ends_in_an_error_after_three() {
    let folders = [
        TempDir::new("host-first"),
        TempDir::new("host-second"),
        TempDir::new("host-third"),
        TempDir::new("host-fourth"),
    ];
    let in_use = Arc::new(Mutex::new(folders[0].0.clone()));
    let (owner, mut control) = owner_following(&in_use);
    let finish = async {
        for next in &folders[1..] {
            let spawned = control.next_spawn().await;
            *in_use.lock().expect("the folder in use") = next.0.clone();
            spawned.finish.send(DONE).expect("waiting");
        }
    };
    let look_up = || ready(Ok(in_use.lock().expect("the folder in use").clone()));

    let (result, ()) = tokio::join!(
        convert_for_host(
            &owner,
            request(&folders[0].0, "A"),
            "FSLTL_B738_ZZZZ",
            look_up
        ),
        finish
    );

    assert!(!result.success, "converted into {:?}", result.output_path);
    assert!(result.error.is_some());
    assert_eq!(control.spawn_count(), 3);
    for folder in &folders {
        assert_eq!(models(folder), Vec::<PathBuf>::new());
    }
}
