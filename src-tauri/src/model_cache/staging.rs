//! The staging folder inside the model cache folder, and the one way from it to a model's name.
//!
//! A converter writes only to the staged path it is given. `produce` publishes the finished file
//! with a rename inside the cache folder, never over a file that is not TowerCab's own.

use std::fs;
use std::future::Future;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime};

use super::{is_current, own_file};
use crate::conversion::ConversionError;

/// The staging folder's name inside the cache folder.
const FOLDER_NAME: &str = ".tc3d-staging";

/// A staged file older than this was left by a killed app or converter.
const STALE_AGE: Duration = Duration::from_secs(60 * 60);

/// Has `convert` write and prove a GLB at a staged path, then publishes it at `final_path`.
///
/// A current own file already there is the answer without converting. A file there that is not
/// TowerCab's own is an error, both before `convert` starts and when it has ended.
pub(crate) async fn produce<F>(
    final_path: &Path,
    convert: impl FnOnce(PathBuf) -> F,
) -> Result<(), ConversionError>
where
    F: Future<Output = Result<(), ConversionError>>,
{
    if let Place::Current = look_at(final_path).map_err(ConversionError::Failed)? {
        return Ok(());
    }
    let staged = StagedFile::new(split(final_path).map_err(ConversionError::Failed)?.0)
        .map_err(ConversionError::Failed)?;
    convert(staged.path.clone()).await?;
    staged.publish(final_path).map_err(ConversionError::Failed)
}

/// What a finished model finds at its final name, when it may be there at all.
enum Place {
    /// Nothing, or an outdated or damaged own file to replace
    Free,
    /// A current own file, which stays
    Current,
}

/// What is at `final_path`; an error naming it when that is not TowerCab's own file.
fn look_at(final_path: &Path) -> Result<Place, String> {
    match fs::symlink_metadata(final_path) {
        Ok(_) => {}
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(Place::Free),
        Err(e) => return Err(format!("Failed to look at {}: {e}", final_path.display())),
    }
    let (folder, file_name) = split(final_path)?;
    match own_file(folder, file_name) {
        Some(model) if is_current(&model) => Ok(Place::Current),
        Some(_) => Ok(Place::Free),
        None => Err(format!(
            "{} is not a model TowerCab converted, so it was left alone; \
             move it out of the model cache folder to convert this model",
            final_path.display()
        )),
    }
}

/// The folder and the file name of `final_path`.
fn split(final_path: &Path) -> Result<(&Path, &str), String> {
    let name = final_path.file_name().and_then(|name| name.to_str());
    final_path
        .parent()
        .zip(name)
        .ok_or_else(|| format!("{} names no file in a folder", final_path.display()))
}

/// A path in the staging folder for one job; what is there goes when this is dropped.
struct StagedFile {
    path: PathBuf,
}

impl StagedFile {
    /// A path nothing uses yet in the staging folder of `cache_folder`, which is made when
    /// missing and rid of its stale files.
    fn new(cache_folder: &Path) -> Result<Self, String> {
        let folder = cache_folder.join(FOLDER_NAME);
        make_folder(&folder)?;
        sweep(&folder, STALE_AGE);
        Ok(StagedFile {
            path: unused_path(&folder)?,
        })
    }

    /// Renames the staged file to `final_path`, or drops it when a current own file is there.
    fn publish(self, final_path: &Path) -> Result<(), String> {
        if let Place::Current = look_at(final_path)? {
            tracing::info!(
                "[ModelCache] Kept the current model already at {}",
                final_path.display()
            );
            return Ok(());
        }
        fs::rename(&self.path, final_path).map_err(|e| {
            format!(
                "Failed to move the converted model to {}: {e}",
                final_path.display()
            )
        })
    }
}

impl Drop for StagedFile {
    fn drop(&mut self) {
        remove_staged(&self.path);
    }
}

/// Deletes the staged file at `path`; one already gone is fine, any other failure is logged.
fn remove_staged(path: &Path) {
    match fs::remove_file(path) {
        Ok(()) => {}
        Err(e) if e.kind() == ErrorKind::NotFound => {}
        Err(e) => tracing::warn!(
            "[ModelCache] Could not remove staged file {}: {e}",
            path.display()
        ),
    }
}

/// Makes the staging folder `folder` when missing. A link in its place is refused: files would be
/// written and swept wherever it leads.
fn make_folder(folder: &Path) -> Result<(), String> {
    let failed = |e| format!("Failed to make staging folder {}: {e}", folder.display());
    fs::create_dir_all(folder).map_err(failed)?;
    if fs::symlink_metadata(folder).map_err(failed)?.is_dir() {
        return Ok(());
    }
    Err(format!(
        "The staging folder {} is a link, not a folder",
        folder.display()
    ))
}

/// The next `{process id}-{counter}.glb` in `folder` that nothing is at; an earlier process of the
/// same id may have left one.
fn unused_path(folder: &Path) -> Result<PathBuf, String> {
    static NEXT: AtomicU64 = AtomicU64::new(0);
    loop {
        let counter = NEXT.fetch_add(1, Ordering::SeqCst);
        let path = folder.join(format!("{}-{counter}.glb", std::process::id()));
        match fs::symlink_metadata(&path) {
            Ok(_) => {}
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(path),
            Err(e) => return Err(format!("Failed to look at {}: {e}", path.display())),
        }
    }
}

/// Deletes the regular files directly in the staging folder `folder` last modified more than
/// `max_age` ago; what cannot be read or deleted is logged and left.
fn sweep(folder: &Path, max_age: Duration) {
    let unread = |e: std::io::Error| {
        tracing::warn!(
            "[ModelCache] Could not read staging folder {}: {e}",
            folder.display()
        );
    };
    let entries = match fs::read_dir(folder) {
        Ok(entries) => entries,
        Err(e) => return unread(e),
    };
    let now = SystemTime::now();
    for entry in entries {
        match entry {
            Ok(entry) => remove_if_stale(&entry.path(), now, max_age),
            Err(e) => unread(e),
        }
    }
}

/// Deletes `path` when it is a regular file last modified more than `max_age` before `now`.
fn remove_if_stale(path: &Path, now: SystemTime, max_age: Duration) {
    match file_age(path, now) {
        Ok(Some(age)) if age > max_age => remove_staged(path),
        Ok(_) => {}
        // Another job's file, published or dropped since the folder was listed.
        Err(e) if e.kind() == ErrorKind::NotFound => {}
        Err(e) => tracing::warn!(
            "[ModelCache] Could not read the age of staged file {}: {e}",
            path.display()
        ),
    }
}

/// How long ago the file at `path` was modified, or None when it is no regular file or was
/// modified after `now`.
fn file_age(path: &Path, now: SystemTime) -> std::io::Result<Option<Duration>> {
    let metadata = fs::symlink_metadata(path)?;
    if !metadata.is_file() {
        return Ok(None);
    }
    Ok(now.duration_since(metadata.modified()?).ok())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::conversion::test_support::{
        request, start, write_livery_glb, write_versioned_glb, FakeControl, FakeExit, FakeRunner,
        TempDir,
    };
    use crate::conversion::{output_file_name, Caller, ConversionOwner, CONVERTER_VERSION};
    use crate::model_cache::{glb_names, index::ModelCacheIndex};

    /// The names directly in `folder`, sorted.
    fn entries(folder: &Path) -> Vec<String> {
        let mut names: Vec<_> = fs::read_dir(folder)
            .expect("list the folder")
            .map(|entry| entry.expect("entry").file_name())
            .map(|name| name.to_string_lossy().into_owned())
            .collect();
        names.sort();
        names
    }

    /// Asserts the cache folder `folder` holds `expected` beside an empty staging folder.
    fn assert_holds_only(folder: &Path, expected: &[&str]) {
        let staged = entries(&folder.join(FOLDER_NAME));
        assert_eq!(staged, Vec::<String>::new(), "left in the staging folder");
        let mut wanted = vec![FOLDER_NAME];
        wanted.extend(expected);
        assert_eq!(entries(folder), wanted);
    }

    /// The final path of FSLTL livery `title` in `folder`.
    fn final_path(folder: &Path, title: &str) -> PathBuf {
        folder.join(output_file_name("fsltl", title))
    }

    /// Writes a complete GLB at `path` that another program made.
    fn write_foreign_glb(path: &Path) {
        write_livery_glb(path, "A");
        let glb = fs::read(path).expect("read the GLB");
        let foreign = String::from_utf8_lossy(&glb).replace("towercab3d", "otherTool1");
        fs::write(path, foreign.into_bytes()).expect("write the foreign GLB");
    }

    /// Stages a current GLB of livery A in `folder` and publishes it under its name; its bytes.
    fn publish_a(folder: &Path) -> (Vec<u8>, Result<(), String>) {
        let staged = StagedFile::new(folder).expect("a staged path");
        write_livery_glb(&staged.path, "A");
        let bytes = fs::read(&staged.path).expect("read the staged GLB");
        (bytes, staged.publish(&final_path(folder, "A")))
    }

    /// Asserts a model is published over what `put` left at its name.
    fn assert_published_over(put: impl FnOnce(&Path)) {
        let dir = TempDir::new("staging-publish");
        let path = final_path(&dir.0, "A");
        put(&path);
        let (staged, published) = publish_a(&dir.0);
        assert_eq!(published, Ok(()));
        assert_eq!(fs::read(&path).expect("read the model"), staged);
        let name = output_file_name("fsltl", "A");
        assert_holds_only(&dir.0, &[name.as_str()]);
    }

    #[test]
    fn a_model_is_published_where_nothing_is() {
        assert_published_over(|_| {});
    }

    #[test]
    fn a_model_is_published_over_an_outdated_own_file() {
        assert_published_over(|path| write_versioned_glb(path, "A", Some(CONVERTER_VERSION - 1)));
    }

    #[test]
    fn a_model_is_published_over_a_damaged_own_file() {
        assert_published_over(write_damaged_glb);
    }

    /// Writes the current GLB of livery A with more bytes than its header declares.
    fn write_damaged_glb(path: &Path) {
        write_livery_glb(path, "A");
        let mut glb = fs::read(path).expect("read the GLB");
        glb.extend_from_slice(b"more");
        fs::write(path, glb).expect("write the damaged GLB");
    }

    #[test]
    fn a_current_own_file_is_kept_and_the_staged_one_goes() {
        let dir = TempDir::new("staging-current");
        let path = final_path(&dir.0, "A");
        write_livery_glb(&path, "A");
        let hour_ago = SystemTime::now() - STALE_AGE;
        set_modified(&path, hour_ago);
        let before = fs::metadata(&path).expect("metadata").modified().ok();

        assert_eq!(publish_a(&dir.0).1, Ok(()));

        let after = fs::metadata(&path).expect("metadata").modified().ok();
        assert_eq!(after, before, "the existing file was replaced");
        let name = output_file_name("fsltl", "A");
        assert_holds_only(&dir.0, &[name.as_str()]);
    }

    #[test]
    fn a_foreign_glb_at_the_name_fails_the_publish_and_stays() {
        let dir = TempDir::new("staging-foreign");
        let path = final_path(&dir.0, "A");
        write_foreign_glb(&path);
        let before = fs::read(&path).expect("read the foreign GLB");

        let name = output_file_name("fsltl", "A");
        let error = publish_a(&dir.0).1.expect_err("published over it");

        assert!(error.contains(&name), "{error}");
        assert_eq!(fs::read(&path).expect("read it again"), before);
        assert_holds_only(&dir.0, &[name.as_str()]);
    }

    #[test]
    fn a_folder_at_the_name_fails_the_publish_and_stays() {
        let dir = TempDir::new("staging-folder");
        let path = final_path(&dir.0, "A");
        fs::create_dir(&path).expect("create the folder");

        let name = output_file_name("fsltl", "A");
        let error = publish_a(&dir.0).1.expect_err("published over it");

        assert!(error.contains(&name), "{error}");
        assert!(path.is_dir());
        assert_holds_only(&dir.0, &[name.as_str()]);
    }

    #[test]
    fn a_rename_that_fails_names_the_system_error() {
        let dir = TempDir::new("staging-rename");
        let staged = StagedFile::new(&dir.0).expect("a staged path");
        let reason = fs::read(&staged.path).expect_err("nothing was written");
        let error = staged
            .publish(&final_path(&dir.0, "A"))
            .expect_err("there is nothing to publish");
        assert!(error.contains(&reason.to_string()), "{error}");
    }

    #[test]
    fn a_staged_file_is_neither_listed_nor_served_nor_cleared() {
        let dir = TempDir::new("staging-hidden");
        let staged = StagedFile::new(&dir.0).expect("a staged path");
        write_livery_glb(&staged.path, "A");
        let name = split(&staged.path).expect("a file name").1;

        assert_eq!(glb_names(&dir.0), Ok(Vec::new()));
        let index = ModelCacheIndex::default();
        assert_eq!(index.list(&dir.0).expect("list the folder").len(), 0);
        for asked in [name.to_string(), format!("{FOLDER_NAME}/{name}")] {
            let served = index.current_file(&dir.0, &asked);
            assert_eq!(served, Ok(None), "{asked} served");
        }
        index.clear(&dir.0, || ()).expect("clear the folder");
        assert!(staged.path.is_file(), "cleared");
    }

    /// Sets the modified time of the file, folder or link at `path` itself.
    fn set_modified(path: &Path, modified: SystemTime) {
        let mut options = fs::OpenOptions::new();
        #[cfg(windows)]
        {
            use std::os::windows::fs::OpenOptionsExt;
            const FILE_WRITE_ATTRIBUTES: u32 = 0x0100;
            const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
            const FILE_FLAG_OPEN_REPARSE_POINT: u32 = 0x0020_0000;
            options
                .access_mode(FILE_WRITE_ATTRIBUTES)
                .custom_flags(FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT);
        }
        #[cfg(not(windows))]
        options.read(true);
        options
            .open(path)
            .expect("open to set the time")
            .set_modified(modified)
            .expect("set the time");
    }

    /// Makes the junction `link` to the folder `target`, which needs no right a test may lack.
    #[cfg(windows)]
    fn make_junction(link: &Path, target: &Path) {
        let status = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(link)
            .arg(target)
            .status()
            .expect("run mklink");
        assert!(status.success(), "mklink /J failed: {status}");
    }

    #[test]
    fn a_new_job_sweeps_old_staged_files_and_nothing_else() {
        let dir = TempDir::new("staging-sweep");
        let elsewhere = TempDir::new("staging-sweep-target");
        let folder = dir.0.join(FOLDER_NAME);
        let sub = folder.join("sub");
        fs::create_dir_all(&sub).expect("create the folders");
        let outside = dir.0.join("outside.glb");
        let target = elsewhere.0.join("target.glb");
        let stale = [folder.join("1-0.glb"), folder.join(".1-1.glb.2.tmp")];
        let mut stay = vec![sub.join("old.glb"), outside, target.clone()];
        for path in stale.iter().chain(&stay) {
            fs::write(path, "x").expect("write a file");
        }
        let fresh = folder.join("1-2.glb");
        fs::write(&fresh, "x").expect("write the fresh file");
        #[cfg(windows)]
        {
            let junction = folder.join("junction");
            make_junction(&junction, &elsewhere.0);
            stay.push(junction);
            let link = folder.join("link.glb");
            match std::os::windows::fs::symlink_file(&target, &link) {
                Ok(()) => stay.push(link),
                Err(e) => eprintln!("no file link: this PC does not let the test make one ({e})"),
            }
        }
        stay.push(sub);
        let two_hours_ago = SystemTime::now() - 2 * STALE_AGE;
        for path in stale.iter().chain(&stay) {
            set_modified(path, two_hours_ago);
        }
        stay.push(fresh);

        let _staged = StagedFile::new(&dir.0).expect("a staged path");

        for path in &stale {
            assert!(!path.exists(), "{} is left", path.display());
        }
        for path in &stay {
            assert!(
                fs::symlink_metadata(path).is_ok(),
                "{} is gone",
                path.display()
            );
        }
    }

    #[cfg(windows)]
    #[test]
    fn a_link_in_the_staging_folders_place_is_refused() {
        let dir = TempDir::new("staging-link");
        let elsewhere = TempDir::new("staging-link-target");
        let old = elsewhere.0.join("old.glb");
        fs::write(&old, "x").expect("write a file");
        set_modified(&old, SystemTime::now() - 2 * STALE_AGE);
        make_junction(&dir.0.join(FOLDER_NAME), &elsewhere.0);

        assert!(StagedFile::new(&dir.0).is_err(), "staged through a link");
        assert!(old.is_file(), "swept through a link");
    }

    #[tokio::test]
    async fn a_dropped_job_leaves_no_staged_file() {
        let dir = TempDir::new("staging-dropped");
        let path = final_path(&dir.0, "A");
        let mut job = Box::pin(produce(&path, |staged| async move {
            write_livery_glb(&staged, "A");
            std::future::pending().await
        }));
        tokio::select! {
            biased;
            ended = &mut job => panic!("the job ended: {ended:?}"),
            () = std::future::ready(()) => {}
        }
        assert_eq!(entries(&dir.0.join(FOLDER_NAME)).len(), 1);
        drop(job);
        assert_holds_only(&dir.0, &[]);
    }

    /// A converter that writes its GLB and succeeds.
    const DONE: FakeExit = FakeExit {
        success: true,
        write_glb: true,
    };

    fn owner() -> (ConversionOwner, FakeControl) {
        let (runner, control) = FakeRunner::new();
        (
            ConversionOwner::new(
                runner,
                std::sync::Arc::default(),
                crate::conversion::test_support::any_folder(),
            ),
            control,
        )
    }

    #[tokio::test(start_paused = true)]
    async fn a_file_not_ours_at_the_name_fails_the_job_before_a_converter_starts() {
        let puts: [fn(&Path); 2] = [write_foreign_glb, |path| {
            fs::create_dir(path).expect("create the folder");
        }];
        for put in puts {
            let dir = TempDir::new("staging-job-refused");
            put(&final_path(&dir.0, "A"));
            let (owner, control) = owner();

            let result = owner.convert(request(&dir.0, "A"), Caller::Host).await;

            let name = output_file_name("fsltl", "A");
            match result {
                Err(ConversionError::Failed(message)) => {
                    assert!(message.contains(&name), "{message}")
                }
                other => panic!("not refused: {other:?}"),
            }
            assert_eq!(control.spawn_count(), 0);
            assert_eq!(entries(&dir.0), [name]);
        }
    }

    #[tokio::test(start_paused = true)]
    async fn a_current_model_at_the_name_is_answered_without_a_converter() {
        let dir = TempDir::new("staging-job-current");
        let path = final_path(&dir.0, "A");
        write_livery_glb(&path, "A");
        let (owner, control) = owner();

        let result = owner.convert(request(&dir.0, "A"), Caller::Host).await;

        assert_eq!(result.expect("converted").output_path, path);
        assert_eq!(control.spawn_count(), 0);
    }

    #[tokio::test(start_paused = true)]
    async fn a_foreign_file_put_at_the_name_during_the_job_fails_it_and_stays() {
        let dir = TempDir::new("staging-job-late-foreign");
        let (owner, mut control) = owner();
        let job = start(&owner, request(&dir.0, "A"), Caller::Host);
        let spawned = control.next_spawn().await;
        let path = final_path(&dir.0, "A");
        write_foreign_glb(&path);
        let before = fs::read(&path).expect("read the foreign GLB");
        spawned.finish.send(DONE).expect("waiting");

        let result = job.await.expect("task");

        assert!(
            matches!(result, Err(ConversionError::Failed(_))),
            "{result:?}"
        );
        assert_eq!(fs::read(&path).expect("read it again"), before);
        assert_holds_only(&dir.0, &[output_file_name("fsltl", "A").as_str()]);
    }

    #[tokio::test(start_paused = true)]
    async fn a_current_model_put_at_the_name_during_the_job_is_its_answer() {
        let dir = TempDir::new("staging-job-late-current");
        let (owner, mut control) = owner();
        let job = start(&owner, request(&dir.0, "A"), Caller::Host);
        let spawned = control.next_spawn().await;
        let path = final_path(&dir.0, "A");
        write_livery_glb(&path, "A");
        set_modified(&path, SystemTime::now() - STALE_AGE);
        let before = fs::metadata(&path).expect("metadata").modified().ok();
        spawned.finish.send(DONE).expect("waiting");

        let converted = job.await.expect("task").expect("converted");

        assert_eq!(converted.output_path, path);
        let after = fs::metadata(&path).expect("metadata").modified().ok();
        assert_eq!(after, before, "the existing file was replaced");
        assert_holds_only(&dir.0, &[output_file_name("fsltl", "A").as_str()]);
    }

    #[tokio::test(start_paused = true)]
    async fn only_the_staging_folder_shows_until_the_job_ends() {
        let dir = TempDir::new("staging-job-top");
        let (owner, mut control) = owner();
        let job = start(&owner, request(&dir.0, "A"), Caller::Host);
        let spawned = control.next_spawn().await;
        write_livery_glb(&spawned.output(), "A");
        assert_eq!(entries(&dir.0), [FOLDER_NAME]);

        spawned.finish.send(DONE).expect("waiting");
        job.await.expect("task").expect("converted");
        assert_holds_only(&dir.0, &[output_file_name("fsltl", "A").as_str()]);
    }

    #[tokio::test(start_paused = true)]
    async fn a_failure_a_refused_file_and_a_timeout_leave_no_file() {
        let exit = |success| FakeExit {
            success,
            write_glb: false,
        };
        // The livery in the file the converter leaves, and how it ends; None never ends.
        for (written, exit) in [
            ("A", Some(exit(false))),
            ("Other", Some(exit(true))),
            ("Other", None),
        ] {
            let dir = TempDir::new("staging-job-no-file");
            let (owner, mut control) = owner();
            let job = start(&owner, request(&dir.0, "A"), Caller::Host);
            let spawned = control.next_spawn().await;
            write_livery_glb(&spawned.output(), written);
            let _running = match exit {
                Some(exit) => {
                    spawned.finish.send(exit).expect("waiting");
                    None
                }
                None => Some(spawned.finish),
            };

            let result = job.await.expect("task");

            assert!(result.is_err(), "{written} {exit:?}: {result:?}");
            assert_holds_only(&dir.0, &[]);
        }
    }

    #[tokio::test(start_paused = true)]
    async fn a_timed_out_converter_that_had_finished_its_file_publishes_it() {
        let dir = TempDir::new("staging-job-timeout");
        let (owner, mut control) = owner();
        let job = start(&owner, request(&dir.0, "A"), Caller::Host);
        let spawned = control.next_spawn().await;
        write_livery_glb(&spawned.output(), "A");

        let converted = job.await.expect("task").expect("converted");

        spawned.killed.await.expect("the converter was killed");
        assert_eq!(converted.output_path, final_path(&dir.0, "A"));
        assert_holds_only(&dir.0, &[output_file_name("fsltl", "A").as_str()]);
    }

    #[tokio::test(start_paused = true)]
    async fn two_jobs_at_once_write_to_paths_of_their_own() {
        let dir = TempDir::new("staging-job-two");
        let (owner, mut control) = owner();
        let a = start(&owner, request(&dir.0, "A"), Caller::Host);
        let a_spawn = control.next_spawn().await;
        let b = start(&owner, request(&dir.0, "B"), Caller::Host);
        let b_spawn = control.next_spawn().await;
        assert_ne!(a_spawn.output(), b_spawn.output());
        for spawned in [a_spawn, b_spawn] {
            let folder = spawned
                .output()
                .parent()
                .and_then(Path::file_name)
                .map(PathBuf::from);
            assert_eq!(folder, Some(PathBuf::from(FOLDER_NAME)));
            spawned.finish.send(DONE).expect("waiting");
        }

        for (title, job) in [("A", a), ("B", b)] {
            job.await.expect("task").expect("converted");
            let extras = crate::msfs::read_glb_extras(&final_path(&dir.0, title));
            let held = extras.and_then(|extras| extras.livery_title);
            assert_eq!(held.as_deref(), Some(title));
        }
    }

    #[tokio::test(start_paused = true)]
    async fn a_staging_folder_that_cannot_be_made_fails_the_job_with_the_reason() {
        let dir = TempDir::new("staging-job-unmade");
        let blocked = dir.0.join(FOLDER_NAME);
        fs::write(&blocked, "x").expect("write a file in the folder's place");
        let reason = fs::create_dir_all(&blocked).expect_err("a file is there");
        let (owner, control) = owner();

        let result = owner.convert(request(&dir.0, "A"), Caller::Host).await;

        match result {
            Err(ConversionError::Failed(message)) => {
                assert!(message.contains(&reason.to_string()), "{message}")
            }
            other => panic!("converted without a staging folder: {other:?}"),
        }
        assert_eq!(control.spawn_count(), 0);
    }
}
