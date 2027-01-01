//! Conversions during which the model cache folder changes or is cleared.

use super::test_support::*;
use super::*;

const DONE: FakeExit = FakeExit {
    success: true,
    write_glb: true,
};

/// The folder where converters write, inside a cache folder.
const STAGING: &str = ".tc3d-staging";

fn in_use(folder: &Path) -> Arc<Mutex<PathBuf>> {
    Arc::new(Mutex::new(folder.to_path_buf()))
}

fn change_to(in_use: &Mutex<PathBuf>, folder: &Path) {
    *in_use.lock().expect("the folder in use") = folder.to_path_buf();
}

fn entries(folder: &Path) -> Vec<String> {
    let mut names: Vec<_> = std::fs::read_dir(folder)
        .expect("list the folder")
        .map(|entry| entry.expect("an entry").file_name())
        .map(|name| name.to_string_lossy().into_owned())
        .collect();
    names.sort();
    names
}

fn assert_nothing_published(folder: &Path) {
    assert_eq!(entries(folder), [STAGING]);
    assert_eq!(entries(&folder.join(STAGING)), Vec::<String>::new());
}

#[tokio::test(start_paused = true)]
async fn a_folder_changed_while_the_converter_ran_gets_nothing_however_the_converter_ends() {
    let failed = FakeExit {
        success: false,
        write_glb: true,
    };
    for exit in [DONE, failed] {
        let (old, new) = (TempDir::new("change-old"), TempDir::new("change-new"));
        let in_use = in_use(&old.0);
        let (owner, mut control) = owner_following(&in_use);
        let job = start(&owner, request(&old.0, "A"), Caller::Host);
        let spawned = control.next_spawn().await;
        change_to(&in_use, &new.0);
        spawned.finish.send(exit).expect("waiting");

        let result = job.await.expect("task");

        assert_eq!(result, Err(ConversionError::FolderChanged), "{exit:?}");
        assert_nothing_published(&old.0);
        assert_eq!(entries(&new.0), Vec::<String>::new());
    }
}

#[tokio::test(start_paused = true)]
async fn a_job_queued_when_the_folder_changed_starts_no_converter_and_makes_no_folder() {
    let (busy, root) = (TempDir::new("change-busy"), TempDir::new("change-queued"));
    let old = root.0.join("cache");
    let in_use = in_use(&busy.0);
    let (owner, mut control) = owner_following(&in_use);
    let mut running = Vec::new();
    for title in ["A", "B"] {
        let job = start(&owner, request(&busy.0, title), Caller::Host);
        running.push((job, control.next_spawn().await));
    }
    change_to(&in_use, &old);
    let queued = start(&owner, request(&old, "C"), Caller::Host);
    settle().await;
    assert!(old.is_dir(), "the job was not queued");

    change_to(&in_use, &busy.0);
    std::fs::remove_dir_all(&old).expect("remove the old folder");
    for (job, spawned) in running {
        spawned.finish.send(DONE).expect("waiting");
        job.await.expect("task").expect("converted");
    }

    let result = queued.await.expect("task");
    assert_eq!(result, Err(ConversionError::FolderChanged));
    assert_eq!(control.spawn_count(), 2);
    assert!(!old.exists(), "the old folder was made anew");
}

#[tokio::test(start_paused = true)]
async fn a_request_for_a_folder_out_of_use_does_not_make_it() {
    let (new, root) = (TempDir::new("change-now"), TempDir::new("change-gone"));
    let old = root.0.join("cache");
    let (owner, control) = owner_following(&in_use(&new.0));

    let result = owner.convert(request(&old, "A"), Caller::Host).await;

    assert_eq!(result, Err(ConversionError::FolderChanged));
    assert_eq!(control.spawn_count(), 0);
    assert!(!old.exists(), "the old folder was made anew");
}

#[tokio::test(start_paused = true)]
async fn a_folder_changed_and_changed_back_gets_the_model() {
    let (folder, other) = (TempDir::new("change-back"), TempDir::new("change-away"));
    let in_use = in_use(&folder.0);
    let (owner, mut control) = owner_following(&in_use);
    let job = start(&owner, request(&folder.0, "A"), Caller::Host);
    let spawned = control.next_spawn().await;
    change_to(&in_use, &other.0);
    settle().await;
    change_to(&in_use, &folder.0);
    spawned.finish.send(DONE).expect("waiting");

    let converted = job.await.expect("task").expect("converted");

    assert!(converted.output_path.is_file());
}

#[tokio::test(start_paused = true)]
async fn a_model_whose_converter_ran_during_a_clear_is_published() {
    let dir = TempDir::new("change-clear");
    let (owner, mut control) = owner_following(&in_use(&dir.0));
    let job = start(&owner, request(&dir.0, "A"), Caller::Host);
    let spawned = control.next_spawn().await;
    write_livery_glb(&spawned.output(), "A");
    let index = ModelCacheIndex::default();
    index.clear(&dir.0, || ()).expect("clear the folder");
    let done = FakeExit {
        success: true,
        write_glb: false,
    };
    spawned.finish.send(done).expect("waiting");

    let converted = job.await.expect("task").expect("converted");

    assert!(converted.output_path.is_file());
}

#[tokio::test(start_paused = true)]
async fn a_folder_that_cannot_be_told_fails_the_job_with_the_reason() {
    let dir = TempDir::new("change-untold");
    let (runner, mut control) = FakeRunner::new();
    let told = Arc::new(Mutex::new(Ok(true)));
    let asked = Arc::clone(&told);
    let folder_in_use: FolderInUse = Arc::new(move |_| asked.lock().expect("the answer").clone());
    let owner = ConversionOwner::new(runner, Arc::default(), folder_in_use);
    let job = start(&owner, request(&dir.0, "A"), Caller::Host);
    let spawned = control.next_spawn().await;
    *told.lock().expect("the answer") = Err("no settings".to_string());
    spawned.finish.send(DONE).expect("waiting");

    let result = job.await.expect("task");

    let reason = ConversionError::Failed("no settings".to_string());
    assert_eq!(result, Err(reason));
    assert_nothing_published(&dir.0);
}
