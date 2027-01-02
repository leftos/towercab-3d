//! Helpers shared by the tests of the scenery store.

use std::collections::{BTreeMap, HashMap};
use std::sync::Mutex as SyncMutex;

use futures_util::stream;
use futures_util::StreamExt;
use sha2::{Digest, Sha256};
use tokio::sync::oneshot;

use crate::scenery::*;

pub(super) const LIST_URL: &str =
    "https://github.com/leftos/towercab-3d-scenery/releases/latest/download/scenery-1.txt";

pub(super) enum Step {
    Bytes(Vec<u8>),
    Fail,
    /// Does what a test wants done at this point of the body.
    Do(Action),
    /// Tells the test the body got here, then waits for its signal.
    Park(oneshot::Sender<()>, oneshot::Receiver<()>),
}

pub(super) type Action = Box<dyn FnOnce() + Send>;

/// Answers each URL once, with the steps a test gave; any other fetch fails.
#[derive(Clone, Default)]
pub(super) struct TestSource(Arc<SyncMutex<Answers>>);

#[derive(Default)]
struct Answers {
    steps: HashMap<String, Vec<Step>>,
    hooks: HashMap<String, Action>,
    fetched: Vec<String>,
}

impl TestSource {
    pub(super) fn answer(&self, url: impl Into<String>, steps: Vec<Step>) {
        self.0.lock().unwrap().steps.insert(url.into(), steps);
    }

    pub(super) fn on_fetch(&self, url: impl Into<String>, hook: impl FnOnce() + Send + 'static) {
        self.0
            .lock()
            .unwrap()
            .hooks
            .insert(url.into(), Box::new(hook));
    }

    pub(super) fn fetched(&self) -> Vec<String> {
        self.0.lock().unwrap().fetched.clone()
    }

    /// Forgets the fetches so far.
    pub(super) fn clear_fetched(&self) {
        self.0.lock().unwrap().fetched.clear();
    }
}

/// What `TestSource` knows a part of `url` by.
pub(super) fn range_key(url: &str, offset: u64, size: u64) -> String {
    format!("{url} from {offset} size {size}")
}

impl ScenerySource for TestSource {
    fn fetch_range(&self, url: &str, offset: u64, size: u64) -> Body {
        self.fetch(&range_key(url, offset, size))
    }

    fn fetch(&self, url: &str) -> Body {
        let mut answers = self.0.lock().unwrap();
        answers.fetched.push(url.to_string());
        if let Some(hook) = answers.hooks.remove(url) {
            hook();
        }
        let steps = answers
            .steps
            .remove(url)
            .unwrap_or_else(|| vec![Step::Fail]);
        stream::iter(steps)
            .filter_map(|step| async move {
                match step {
                    Step::Bytes(bytes) => Some(Ok(bytes)),
                    Step::Fail => Some(Err(FetchError("the test's failure".to_string()))),
                    Step::Do(action) => {
                        action();
                        None
                    }
                    Step::Park(reached, go_on) => {
                        reached.send(()).expect("the test waits for the park");
                        go_on.await.expect("the test releases the park");
                        None
                    }
                }
            })
            .boxed()
    }
}

pub(super) struct Signer(pub(super) minisign::KeyPair);

impl Signer {
    pub(super) fn new() -> Self {
        Self(
            minisign::KeyPair::generate_unencrypted_keypair(minisign::KeyAlgorithm::Ed25519)
                .expect("key pair"),
        )
    }

    pub(super) fn key(&self) -> PublicKey {
        PublicKey::from_base64(&self.0.pk.to_base64()).expect("public key")
    }

    pub(super) fn sign(&self, json: &str) -> Vec<u8> {
        let signature =
            minisign::sign(None, &self.0.sk, json.as_bytes(), None, None).expect("signature");
        [signature.to_string().as_bytes(), json.as_bytes()].concat()
    }
}

pub(super) fn sha256(content: &[u8]) -> String {
    let digest = Sha256::digest(content);
    digest.iter().map(|byte| format!("{byte:02x}")).collect()
}

/// Waits until a running task is parked in a fetch.
pub(super) async fn until_parked<T: fmt::Debug>(
    task: &mut tokio::task::JoinHandle<T>,
    reached: oneshot::Receiver<()>,
) {
    tokio::select! {
        reached = reached => reached.expect("the fetch is answered"),
        ended = task => panic!("ended before its fetch: {ended:?}"),
    }
}

/// Runs a test on one async thread and one file thread, which makes `settle` exact.
pub(super) fn run_in_turn(test: impl std::future::Future<Output = ()>) {
    tokio::runtime::Builder::new_current_thread()
        .max_blocking_threads(1)
        .enable_time()
        .build()
        .expect("runtime")
        .block_on(test);
}

/// Lets every task go as far as it can: each round runs all tasks that are ready and all file
/// work they queued, and an install has far fewer steps than there are rounds.
pub(super) async fn settle() {
    for _ in 0..200 {
        tokio::task::yield_now().await;
        tokio::task::spawn_blocking(|| ())
            .await
            .expect("file thread");
    }
}

/// Everything below a folder: files with their contents, folders with none.
pub(super) fn tree(folder: &Path) -> BTreeMap<PathBuf, Option<Vec<u8>>> {
    let mut found = BTreeMap::new();
    for entry in fs::read_dir(folder).into_iter().flatten() {
        let path = entry.expect("entry").path();
        if path.is_dir() {
            found.extend(tree(&path));
            found.insert(path, None);
        } else {
            let content = fs::read(&path).expect("file");
            found.insert(path, Some(content));
        }
    }
    found
}

#[cfg(windows)]
pub(super) fn link_folder(link: &Path, target: &Path) {
    let mklink = std::process::Command::new("cmd")
        .args(["/c", "mklink", "/J"])
        .arg(link)
        .arg(target)
        .output();
    let output = mklink.expect("run mklink");
    assert!(output.status.success(), "mklink /J failed: {output:?}");
}

#[cfg(unix)]
pub(super) fn link_folder(link: &Path, target: &Path) {
    std::os::unix::fs::symlink(target, link).expect("symlink");
}
