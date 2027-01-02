//! What the main window can do with official scenery, by airport code.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::{Mutex as SyncMutex, MutexGuard, PoisonError};

use minisign_verify::PublicKey;
use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, State};
use tokio::sync::broadcast;

use crate::scenery::list::is_airport_code;
use crate::scenery::water::read_local_water;
use crate::scenery::{
    Cancel, HttpSource, InstallProgress, Publisher, SceneryError, ScenerySource, SceneryStatus,
    SceneryStore,
};

/// The minisign public key, in base64, that scenery lists are signed with. Without one no list can
/// be trusted, so refresh, install, card and water answer `NotAvailable`.
const PUBLIC_KEY: Option<&str> = Some("RWQhwkNo5IlFos00qH3RZ9MQt4eeAKSq/NFESoCxnYFN+GObA9FF0YOr");

/// Tells that the installed version of an airport is another one than before: `{code}`.
const CHANGED_EVENT: &str = "scenery-changed";
/// Tells how far a download is: `{code, progress, doneBytes, totalBytes}`.
const PROGRESS_EVENT: &str = "scenery-progress";
/// Tells how a registered install ended, once for each and before any `scenery-changed` of it:
/// `{code, error}`, where the error is null when the listed version or a newer one is installed.
const ENDED_EVENT: &str = "scenery-download-ended";
/// The least the percentage grows from one progress event to the next.
const PROGRESS_STEP: u64 = 5;

/// Sends an event, by name, with its payload.
type Emit<'a> = &'a (dyn Fn(&str, Value) + Send + Sync);

/// An install that is queued or running.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneryDownload {
    pub code: String,
    pub done_bytes: u64,
    /// Not known before the first bytes arrive.
    pub total_bytes: Option<u64>,
}

/// The status of the store, with the installs under way.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SceneryOverview {
    #[serde(flatten)]
    pub status: SceneryStatus,
    /// By code.
    pub downloads: Vec<SceneryDownload>,
}

struct Job {
    cancel: Cancel,
    progress: Option<InstallProgress>,
}

/// The queued and running installs, by code.
#[derive(Default)]
struct Jobs(SyncMutex<BTreeMap<String, Job>>);

impl Jobs {
    fn lock(&self) -> MutexGuard<'_, BTreeMap<String, Job>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Registers an install, until what it gives is dropped.
    fn start<'a>(&'a self, code: &'a str) -> Result<RunningJob<'a>, SceneryError> {
        let mut jobs = self.lock();
        if jobs.contains_key(code) {
            return Err(SceneryError::AlreadyDownloading);
        }
        let cancel = Cancel::default();
        let job = Job {
            cancel: cancel.clone(),
            progress: None,
        };
        jobs.insert(code.to_string(), job);
        Ok(RunningJob {
            jobs: self,
            code,
            cancel,
        })
    }

    fn cancel(&self, code: &str) {
        if let Some(job) = self.lock().get(code) {
            job.cancel.cancel();
        }
    }

    /// The installs that queue or run. A cancelled one is left out: it is about to end, and its
    /// ended event tells how.
    fn downloads(&self) -> Vec<SceneryDownload> {
        let jobs = self.lock();
        let wanted = jobs.iter().filter(|(_, job)| !job.cancel.is_cancelled());
        let downloads = wanted.map(|(code, job)| SceneryDownload {
            code: code.clone(),
            done_bytes: job.progress.map_or(0, |progress| progress.done_bytes),
            total_bytes: job.progress.map(|progress| progress.total_bytes),
        });
        downloads.collect()
    }
}

struct RunningJob<'a> {
    jobs: &'a Jobs,
    code: &'a str,
    cancel: Cancel,
}

impl RunningJob<'_> {
    fn record(&self, progress: InstallProgress) {
        if let Some(job) = self.jobs.lock().get_mut(self.code) {
            job.progress = Some(progress);
        }
    }
}

impl Drop for RunningJob<'_> {
    fn drop(&mut self) {
        self.jobs.lock().remove(self.code);
    }
}

/// Emits the progress of one download every few percent and at the end.
struct ProgressEvents<'a> {
    code: &'a str,
    emit: Emit<'a>,
    last_percent: u64,
}

impl ProgressEvents<'_> {
    fn report(&mut self, progress: InstallProgress) {
        let (done, total) = (progress.done_bytes, progress.total_bytes);
        let Some(percent) = (done * 100).checked_div(total) else {
            return;
        };
        if percent < self.last_percent + PROGRESS_STEP && done != total {
            return;
        }
        self.last_percent = percent;
        let payload = json!({
            "code": self.code,
            "progress": percent,
            "doneBytes": done,
            "totalBytes": total,
        });
        (self.emit)(PROGRESS_EVENT, payload);
    }
}

/// The commands on one store. The store and its locks need no publisher; refresh, install, card and
/// water do.
pub struct SceneryCommands<S> {
    store: SceneryStore,
    publisher: Option<Publisher<S>>,
    jobs: Jobs,
    /// The codes of airports whose installed official scenery changed, for the presence socket.
    changes: broadcast::Sender<String>,
}

impl<S: ScenerySource> SceneryCommands<S> {
    pub fn new(
        store: SceneryStore,
        publisher: Option<Publisher<S>>,
        changes: broadcast::Sender<String>,
    ) -> Self {
        Self {
            store,
            publisher,
            jobs: Jobs::default(),
            changes,
        }
    }

    fn publisher(&self) -> Result<&Publisher<S>, SceneryError> {
        self.publisher.as_ref().ok_or(SceneryError::NotAvailable)
    }

    /// Needs the disk alone. Without a key the saved list counts as none.
    pub async fn status(&self) -> Result<SceneryOverview, SceneryError> {
        // The installs first: one that ends in between then shows as installed.
        let downloads = self.jobs.downloads();
        let key = self.publisher.as_ref().map(Publisher::key);
        let status = self.store.status(key).await?;
        Ok(SceneryOverview { status, downloads })
    }

    pub async fn refresh(&self) -> Result<(), SceneryError> {
        self.store.refresh_list(self.publisher()?).await
    }

    /// The file of an airport's card picture, from disk or fetched.
    pub async fn card(&self, code: &str) -> Result<PathBuf, SceneryError> {
        self.store.card(self.publisher()?, code).await
    }

    /// The lakes and rivers of an airport as JSON text, from disk or fetched; none when there are none.
    pub async fn water(&self, code: &str) -> Result<Option<String>, SceneryError> {
        self.store.water(self.publisher()?, code).await
    }

    /// Installs or updates an airport. Refused while an install of that airport is under way.
    pub async fn install(&self, code: &str, emit: Emit<'_>) -> Result<(), SceneryError> {
        let publisher = self.publisher()?;
        if !is_airport_code(code) {
            return Err(SceneryError::NotListed);
        }
        let job = self.jobs.start(code)?;
        let mut events = ProgressEvents {
            code,
            emit,
            last_percent: 0,
        };
        let on_progress = |progress| {
            job.record(progress);
            events.report(progress);
        };
        let install = self
            .store
            .install(publisher, code, &job.cancel, on_progress);
        let result = match install.await {
            // Nothing was installed, so the user's cancel is the outcome.
            Err(_) if job.cancel.is_cancelled() => Err(SceneryError::Cancelled),
            result => result,
        };
        // A page that asks for the status on the event must not find the install still under way.
        drop(job);
        emit(
            ENDED_EVENT,
            json!({ "code": code, "error": result.as_ref().err() }),
        );
        if result? {
            self.emit_change(code, emit);
        }
        Ok(())
    }

    /// Tells the install of an airport to stop, when there is one. The install itself tells how it
    /// ended.
    pub fn cancel(&self, code: &str) {
        self.jobs.cancel(code);
    }

    /// Cancels the airport's own install, then removes every version of it.
    pub async fn remove(&self, code: &str, emit: Emit<'_>) -> Result<(), SceneryError> {
        self.cancel(code);
        if self.store.remove(code).await? {
            self.emit_change(code, emit);
        }
        Ok(())
    }

    /// Tells the desktop window, then every browser on the network.
    fn emit_change(&self, code: &str, emit: Emit<'_>) {
        emit(CHANGED_EVENT, json!({ "code": code }));
        // A send error only means no browser is connected
        let _ = self.changes.send(code.to_string());
    }
}

/// The scenery of this app, managed by Tauri. It is there whatever is missing: without a folder
/// every command but cancel answers `Disk`, without a publisher refresh, install, card and
/// water answer `NotAvailable`.
pub struct SceneryHost {
    commands: Option<SceneryCommands<HttpSource>>,
    changes: broadcast::Sender<String>,
    water_folder: Option<PathBuf>,
}

impl SceneryHost {
    /// With a `water_folder`, water is read from it alone, in place of the list and the download.
    pub fn new(root: Option<PathBuf>, water_folder: Option<PathBuf>) -> Self {
        let (changes, _) = broadcast::channel(16);
        let commands = root.map(|root| {
            SceneryCommands::new(SceneryStore::new(root), publisher(), changes.clone())
        });
        Self {
            commands,
            changes,
            water_folder,
        }
    }

    /// The sender of scenery changes, which outlives any one server.
    pub fn changes(&self) -> broadcast::Sender<String> {
        self.changes.clone()
    }

    fn commands(&self) -> Result<&SceneryCommands<HttpSource>, SceneryError> {
        self.commands.as_ref().ok_or(SceneryError::Disk)
    }

    /// The lakes and rivers of an airport as JSON text, for the window and for browsers; none when
    /// there are none.
    pub async fn water(&self, code: &str) -> Result<Option<String>, SceneryError> {
        match &self.water_folder {
            Some(folder) => read_local_water(folder, code).await,
            None => self.commands()?.water(code).await,
        }
    }
}

/// The key this build trusts lists of; none, with the reason logged, when it has no good one.
pub fn public_key() -> Option<PublicKey> {
    let Some(key) = PUBLIC_KEY else {
        tracing::info!("[Scenery] No downloads: this build has no public key");
        return None;
    };
    PublicKey::from_base64(key)
        .inspect_err(|e| tracing::error!("[Scenery] No downloads: bad public key: {e}"))
        .ok()
}

/// Who publishes scenery for this build; none, with the reason logged, when that cannot be set up.
fn publisher() -> Option<Publisher<HttpSource>> {
    let key = public_key()?;
    let source = HttpSource::new()
        .inspect_err(|e| tracing::error!("[Scenery] No downloads: no HTTP client: {e:?}"))
        .ok()?;
    Some(Publisher::new(key, source))
}

fn emitter(app: &AppHandle) -> impl Fn(&str, Value) + Send + Sync + '_ {
    |name, payload| {
        if let Err(e) = app.emit(name, payload) {
            tracing::warn!("[Scenery] Failed to emit {name}: {e}");
        }
    }
}

#[tauri::command]
pub async fn scenery_status(host: State<'_, SceneryHost>) -> Result<SceneryOverview, SceneryError> {
    host.commands()?.status().await
}

#[tauri::command]
pub async fn scenery_refresh(host: State<'_, SceneryHost>) -> Result<(), SceneryError> {
    host.commands()?.refresh().await
}

#[tauri::command]
pub async fn scenery_install(
    app: AppHandle,
    host: State<'_, SceneryHost>,
    code: String,
) -> Result<(), SceneryError> {
    host.commands()?.install(&code, &emitter(&app)).await
}

#[tauri::command]
pub fn scenery_cancel(host: State<'_, SceneryHost>, code: String) {
    if let Ok(commands) = host.commands() {
        commands.cancel(&code);
    }
}

#[tauri::command]
pub async fn scenery_remove(
    app: AppHandle,
    host: State<'_, SceneryHost>,
    code: String,
) -> Result<(), SceneryError> {
    host.commands()?.remove(&code, &emitter(&app)).await
}

/// Answers the path of the picture, which the page turns into an address as it does for models.
#[tauri::command]
pub async fn scenery_card(
    host: State<'_, SceneryHost>,
    code: String,
) -> Result<PathBuf, SceneryError> {
    host.commands()?.card(&code).await
}

/// Answers the JSON text of the airport's lakes and rivers, or null when there are none.
#[tauri::command]
pub async fn scenery_water(
    host: State<'_, SceneryHost>,
    code: String,
) -> Result<Option<String>, SceneryError> {
    host.water(&code).await
}

#[cfg(test)]
mod public_key_tests {
    use super::PUBLIC_KEY;
    use minisign_verify::PublicKey;

    #[test]
    fn the_build_carries_a_public_key_that_parses() {
        let key = PUBLIC_KEY.expect("the build carries a public key");
        PublicKey::from_base64(key).expect("the public key parses");
    }
}
