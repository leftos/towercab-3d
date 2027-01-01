//! The generation of the model cache: one number that tells every page whether what it knows of the
//! converted models still holds.
//!
//! It rises once when the cache is cleared and once when its folder changes, and for nothing else:
//! `raise` is private, and only `clear` and `raise_on_folder_change` call it. A page compares it by
//! "is another", never by "is higher".

use std::path::Path;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use super::{folder_of, index::ModelCacheIndex, same_folder};
use crate::server::ObservationMessage;
use crate::settings::MsfsModelSettings;

/// How a clear ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Cleared {
    /// The cache's new generation
    pub generation: u64,
    /// The own files that could not be deleted
    pub not_deleted: usize,
}

/// The number itself, one for the whole run of the app.
///
/// A page that connects while a clear or a settings write is under way may still be shown what is
/// about to go. It is greeted with the number last announced, so that the announcement to come is
/// news to it.
pub struct CacheGeneration {
    raised: AtomicU64,
    announced: AtomicU64,
}

impl CacheGeneration {
    /// Starts at the time now in ms, so that no number of an earlier run comes again.
    pub(crate) fn starting_now() -> Self {
        let since_epoch = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_else(|e| {
                tracing::warn!("[ModelCache] The clock is before 1970, counting from 0: {e}");
                std::time::Duration::ZERO
            });
        Self::starting_at(since_epoch.as_millis() as u64)
    }

    pub(super) fn starting_at(number: u64) -> Self {
        CacheGeneration {
            raised: AtomicU64::new(number),
            announced: AtomicU64::new(number),
        }
    }

    /// The highest number announced, which a page is greeted with.
    pub(crate) fn announced(&self) -> u64 {
        self.announced.load(Ordering::SeqCst)
    }

    /// The number last raised, which may not be announced yet.
    #[cfg(test)]
    pub(crate) fn raised(&self) -> u64 {
        self.raised.load(Ordering::SeqCst)
    }

    /// The one way up; answers with the new number.
    fn raise(&self) -> u64 {
        self.raised.fetch_add(1, Ordering::SeqCst) + 1
    }

    /// Records `generation` as announced, then has `announce` send it. Of two announced in the wrong
    /// order the higher one stays.
    fn announce_by(&self, generation: u64, announce: impl FnOnce(u64)) {
        self.announced.fetch_max(generation, Ordering::SeqCst);
        announce(generation);
    }

    /// Clears `folder` through `index` and answers with how it ended; the new number is raised before
    /// the first deletion. `announce` gets it once the index is free again. A folder that cannot be read raises
    /// and announces nothing.
    pub(crate) fn clear(
        &self,
        index: &ModelCacheIndex,
        folder: &Path,
        announce: impl FnOnce(u64),
    ) -> Result<Cleared, String> {
        self.clear_by(|raise| index.clear(folder, raise), announce)
    }

    /// As `clear`, deleting with `delete`, which calls the function it is given before the first
    /// deletion and answers with its number.
    fn clear_by(
        &self,
        delete: impl FnOnce(&dyn Fn() -> u64) -> Result<(u64, usize), String>,
        announce: impl FnOnce(u64),
    ) -> Result<Cleared, String> {
        let (generation, not_deleted) = delete(&|| self.raise())?;
        self.announce_by(generation, announce);
        Ok(Cleared {
            generation,
            not_deleted,
        })
    }

    /// Runs `write`, which stores new settings and, before it does, shows the function it is given
    /// the old and the new ones. Another cache folder raises the number there; `announce` gets it
    /// once `write` has ended, also when it failed after that.
    pub(crate) fn raise_on_folder_change<T>(
        &self,
        app_data: &Path,
        announce: impl FnOnce(u64),
        write: impl FnOnce(&mut dyn FnMut(&MsfsModelSettings, &MsfsModelSettings)) -> T,
    ) -> T {
        let mut raised = None;
        let written = write(&mut |old, new| {
            if !same_folder(&folder_of(old, app_data), &folder_of(new, app_data)) {
                raised = Some(self.raise());
            }
        });
        if let Some(generation) = raised {
            self.announce_by(generation, announce);
        }
        written
    }
}

/// Tells the desktop window and every browser the new number. Rust listeners run inside `emit`, so
/// no lock may be held here.
pub(crate) fn announce(app: &AppHandle, generation: u64) {
    let (event, payload) = window_event(generation);
    if let Err(e) = app.emit(event, payload) {
        tracing::warn!("[ModelCache] Could not tell the window of generation {generation}: {e}");
    }
    tell_browsers(generation);
}

/// The name and the payload of the Tauri event that tells the desktop window `generation`.
fn window_event(generation: u64) -> (&'static str, serde_json::Value) {
    (
        "model-cache-generation",
        serde_json::json!({ "generation": generation }),
    )
}

fn tell_browsers(generation: u64) {
    crate::broadcast_observation_message(ObservationMessage::ModelCache { generation });
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;
    use crate::conversion::output_file_name;
    use crate::conversion::test_support::{write_livery_glb, TempDir};

    const START: u64 = 1_000;

    fn cleared(generation: u64, not_deleted: usize) -> Cleared {
        Cleared {
            generation,
            not_deleted,
        }
    }

    /// Writes the current FSLTL model `title` under its derived name and returns that name.
    fn write_own(folder: &Path, title: &str) -> String {
        let name = output_file_name("fsltl", title);
        write_livery_glb(&folder.join(&name), title);
        name
    }

    #[test]
    fn two_raises_in_the_millisecond_of_the_start_give_two_numbers() {
        let generation = CacheGeneration::starting_at(START);
        assert_eq!(generation.raised(), START);
        assert_eq!([generation.raise(), generation.raise()], [1_001, 1_002]);
        assert_eq!(generation.raised(), 1_002);
    }

    #[test]
    fn a_page_is_greeted_with_the_old_number_until_a_clear_is_announced() {
        let dir = TempDir::new("generation-greeted");
        write_own(&dir.0, "A");
        let generation = CacheGeneration::starting_at(START);
        let index = ModelCacheIndex::default();
        let (mut during, mut announcing) = (None, None);

        let answer = generation.clear_by(
            |raise| {
                index.clear(&dir.0, || {
                    let raised = raise();
                    during = Some(generation.announced());
                    raised
                })
            },
            |_| announcing = Some(generation.announced()),
        );

        assert_eq!(answer, Ok(cleared(START + 1, 0)));
        assert_eq!(during, Some(START));
        assert_eq!(announcing, Some(START + 1));
    }

    #[test]
    fn a_page_is_greeted_with_the_old_number_until_a_change_of_folder_is_announced() {
        let generation = CacheGeneration::starting_at(START);
        let old = MsfsModelSettings::default();
        let new = MsfsModelSettings {
            cache_directory: Some("another".to_string()),
            ..MsfsModelSettings::default()
        };
        let mut announcing = None;

        let during = generation.raise_on_folder_change(
            Path::new("data"),
            |_| announcing = Some(generation.announced()),
            |compare| {
                compare(&old, &new);
                (generation.raised(), generation.announced())
            },
        );

        assert_eq!(during, (START + 1, START));
        assert_eq!(announcing, Some(START + 1));
    }

    #[test]
    fn two_raises_announced_in_the_wrong_order_leave_the_higher_number() {
        let generation = CacheGeneration::starting_at(START);
        let (first, second) = (generation.raise(), generation.raise());
        let mut sent = Vec::new();
        for number in [second, first] {
            generation.announce_by(number, |n| sent.push(n));
        }
        assert_eq!(sent, [second, first]);
        assert_eq!(generation.announced(), second);
    }

    #[test]
    fn the_window_is_told_by_an_event_holding_the_number() {
        let told = window_event(7);
        let payload = serde_json::json!({ "generation": 7 });
        assert_eq!(told, ("model-cache-generation", payload));
    }

    #[test]
    fn browsers_are_told_by_a_model_cache_message_holding_the_number() {
        let (sender, mut messages) = tokio::sync::broadcast::channel(4);
        let channel = || crate::OBSERVATIONS_TX.lock().expect("the channel");
        let before = channel().replace(sender);
        tell_browsers(7);
        *channel() = before;

        let message = messages.try_recv().expect("a message");
        assert_eq!(
            serde_json::to_value(message).expect("serialise the message"),
            serde_json::json!({ "type": "model_cache", "generation": 7 })
        );
    }

    #[test]
    fn a_clear_raises_once_and_announces_what_it_answers() {
        for titles in [&["A", "B"][..], &[]] {
            let dir = TempDir::new("generation-clear");
            for title in titles {
                write_own(&dir.0, title);
            }
            let generation = CacheGeneration::starting_at(START);
            let mut announced = Vec::new();

            let answer = generation.clear(&ModelCacheIndex::default(), &dir.0, |n| {
                announced.push(n);
            });

            assert_eq!(answer, Ok(cleared(START + 1, 0)), "{titles:?}");
            assert_eq!(announced, [START + 1], "{titles:?}");
            assert_eq!(generation.raised(), START + 1, "{titles:?}");
            assert_eq!(fs::read_dir(&dir.0).expect("list the folder").count(), 0);
        }
    }

    #[test]
    fn a_clear_of_a_folder_that_cannot_be_read_raises_and_announces_nothing() {
        let dir = TempDir::new("generation-unreadable");
        let file = dir.0.join("cache");
        fs::write(&file, b"a file").expect("write a file in the folder's place");
        let generation = CacheGeneration::starting_at(START);

        generation
            .clear(&ModelCacheIndex::default(), &file, |n| {
                panic!("{n} announced")
            })
            .expect_err("clearing a file");

        assert_eq!(generation.raised(), START);
    }

    #[cfg(windows)]
    #[test]
    fn a_clear_that_cannot_delete_a_file_raises_once_and_announces_it() {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_SHARE_READ: u32 = 1;

        let dir = TempDir::new("generation-held");
        let (held_name, free_name) = (write_own(&dir.0, "A"), write_own(&dir.0, "B"));
        let held = fs::OpenOptions::new()
            .read(true)
            .share_mode(FILE_SHARE_READ)
            .open(dir.0.join(&held_name))
            .expect("hold the file open");
        let generation = CacheGeneration::starting_at(START);
        let mut announced = Vec::new();

        let answer = generation.clear(&ModelCacheIndex::default(), &dir.0, |n| announced.push(n));

        assert_eq!(answer, Ok(cleared(START + 1, 1)));
        assert_eq!(announced, [START + 1]);
        assert!(dir.0.join(&held_name).is_file(), "the held file went");
        assert!(!dir.0.join(&free_name).exists(), "the free file stayed");
        drop(held);
    }

    #[test]
    fn a_publish_a_delete_and_a_scan_leave_the_number_to_the_clear_after_them() {
        let dir = TempDir::new("generation-others");
        let index = ModelCacheIndex::default();
        let generation = CacheGeneration::starting_at(START);
        index.list(&dir.0).expect("scan the folder");
        for title in ["A", "B"] {
            index.add(&dir.0, &write_own(&dir.0, title));
        }
        let name = output_file_name("fsltl", "A");
        fs::remove_file(dir.0.join(&name)).expect("delete a model by hand");
        assert_eq!(index.list(&dir.0).expect("list the folder").len(), 1);
        assert_eq!(generation.raised(), START);

        let answer = generation.clear(&index, &dir.0, |_| {});
        assert_eq!(answer, Ok(cleared(START + 1, 0)));
    }
}
