//! Host writes of the settings that change the model cache folder, or leave it.

use std::sync::mpsc;
use std::time::Duration;

use super::changes::{every_setting_of, write_host_settings};
use super::*;
use crate::conversion::test_support::TempDir;

/// How long a thread is waited for before the test fails as hung.
const HANG_GUARD: Duration = Duration::from_secs(60);

fn with_folder(folder: Option<&Path>) -> GlobalSettings {
    let mut settings = GlobalSettings::default();
    settings.msfs_models.cache_directory = folder.map(|path| path.display().to_string());
    settings
}

/// A settings file beside the app data folder `data`, and the generation its writes raise.
struct Host {
    dir: TempDir,
    generation: CacheGeneration,
}

impl Host {
    /// A host whose settings name `folder`.
    fn with(folder: impl FnOnce(&Path) -> Option<PathBuf>) -> Self {
        let dir = TempDir::new("settings-folder");
        let host = Host {
            generation: CacheGeneration::starting_now(),
            dir,
        };
        let settings = with_folder(folder(&host.dir.0).as_deref());
        write_settings_file(&host.file(), &settings).expect("seed the settings file");
        host
    }

    fn file(&self) -> PathBuf {
        self.dir.0.join("global-settings.json")
    }

    fn app_data(&self) -> PathBuf {
        self.dir.0.join("data")
    }

    /// Saves `settings` as the host window does; the outcome and how often the number rose, which
    /// must be how often it was announced.
    fn save(&self, settings: GlobalSettings) -> (Result<(), String>, u64) {
        let before = self.generation.raised();
        let mut announced = Vec::new();
        let saved = self.generation.raise_on_folder_change(
            &self.app_data(),
            |number| announced.push(number),
            |compare| {
                let flag = AtomicBool::new(false);
                let changes = every_setting_of(&settings);
                write_host_settings(&self.file(), settings, changes, &flag, compare)
            },
        );
        let now = self.generation.raised();
        assert_eq!(announced, (before + 1..=now).collect::<Vec<_>>());
        (saved, now - before)
    }
}

#[test]
fn another_folder_raises_once() {
    let host = Host::with(|dir| Some(dir.to_path_buf()));
    let other = TempDir::new("settings-other");
    assert_eq!(host.save(with_folder(Some(&other.0))), (Ok(()), 1));
    assert_eq!(host.save(with_folder(Some(&other.0))), (Ok(()), 0));
}

#[test]
fn another_setting_raises_nothing() {
    let host = Host::with(|dir| Some(dir.to_path_buf()));
    let mut settings = with_folder(Some(&host.dir.0));
    settings.server.allow_non_local_clients = true;
    settings.msfs_models.texture_scale = "512".to_string();
    assert_eq!(host.save(settings), (Ok(()), 0));
}

#[test]
fn the_default_folder_by_any_of_its_names_raises_nothing() {
    let host = Host::with(|_| None);
    let default = host.app_data().join("msfs_cache");
    for folder in [Some(Path::new("")), Some(&default), None] {
        assert_eq!(host.save(with_folder(folder)), (Ok(()), 0), "{folder:?}");
    }
}

#[test]
fn the_same_folder_spelled_otherwise_raises_nothing() {
    let host = Host::with(|dir| Some(dir.join("cache")));
    for name in ["cache", "other"] {
        fs::create_dir(host.dir.0.join(name)).expect("create the folder");
    }
    let mut spellings = vec![host.dir.0.join("other").join("..").join("cache")];
    if cfg!(windows) {
        spellings.push(host.dir.0.join("CACHE"));
    }
    for folder in spellings {
        assert_eq!(
            host.save(with_folder(Some(&folder))),
            (Ok(()), 0),
            "{folder:?}"
        );
    }
}

#[test]
fn a_folder_after_one_that_no_longer_exists_raises_once() {
    let host = Host::with(|dir| Some(dir.join("gone")));
    assert_eq!(host.save(with_folder(Some(&host.dir.0))), (Ok(()), 1));
}

#[test]
fn a_write_that_fails_after_the_raise_is_announced() {
    let host = Host::with(|dir| Some(dir.to_path_buf()));
    let mut temp = host.file().into_os_string();
    temp.push(".tmp");
    fs::create_dir(&temp).expect("make the temp path a folder");

    let (saved, raised) = host.save(with_folder(Some(&host.dir.0.join("new"))));

    saved.expect_err("a write whose temp file cannot be written");
    assert_eq!(raised, 1);
}

#[test]
fn the_folders_are_compared_before_the_new_one_is_stored() {
    let host = Host::with(|dir| Some(dir.to_path_buf()));
    let settings = with_folder(Some(&host.dir.0.join("new")));
    let changes = every_setting_of(&settings);
    let mut compared = 0;
    write_host_settings(
        &host.file(),
        settings,
        changes,
        &AtomicBool::new(false),
        |old, new| {
            let stored = read_settings_file(&host.file()).expect("read the settings");
            let stored = stored.msfs_models.cache_directory;
            assert_eq!(stored, old.cache_directory);
            assert_ne!(stored, new.cache_directory);
            compared += 1;
        },
    )
    .expect("host write");
    assert_eq!(compared, 1);
}

#[test]
fn a_change_is_announced_with_the_settings_lock_free() {
    let host = Host::with(|dir| Some(dir.to_path_buf()));
    let other = with_folder(Some(&host.dir.0.join("new")));
    let (file, settings) = (host.file(), other.clone());
    let changes = every_setting_of(&other);
    let (wrote, written) = mpsc::channel();
    let saved = host.generation.raise_on_folder_change(
        &host.app_data(),
        |_| {
            std::thread::spawn(move || {
                let saved = write_host_settings_file(&file, settings, &AtomicBool::new(false));
                wrote.send(saved).expect("the test listens");
            });
            let saved = written.recv_timeout(HANG_GUARD);
            assert_eq!(saved.expect("hung: the lock is held"), Ok(()));
        },
        |compare| {
            let flag = AtomicBool::new(false);
            write_host_settings(&host.file(), other, changes, &flag, compare)
        },
    );
    assert_eq!(saved, Ok(()));
}
