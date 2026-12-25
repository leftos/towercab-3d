use std::collections::{BTreeMap, HashMap, HashSet};
use std::slice;
use std::sync::Mutex as SyncMutex;

use futures_util::stream;
use futures_util::StreamExt;
use minisign_verify::Signature;
use sha2::{Digest, Sha256};
use tokio::sync::oneshot;

use crate::conversion::test_support::TempDir;
use crate::scenery::fetch::{client_builder, file_url, list_url};
use crate::scenery::list::{parse_list, read_saved_list, signed_json, SceneryList};
use crate::scenery::*;

const LIST_URL: &str =
    "https://github.com/leftos/towercab-3d-scenery/releases/latest/download/scenery-1.txt";

enum Step {
    Bytes(Vec<u8>),
    Fail,
    /// Tells the test the body got here, then waits for its signal.
    Park(oneshot::Sender<()>, oneshot::Receiver<()>),
}

/// Answers each URL once, with the steps a test gave; any other fetch fails.
#[derive(Clone, Default)]
struct TestSource(Arc<SyncMutex<Answers>>);

#[derive(Default)]
struct Answers {
    steps: HashMap<String, Vec<Step>>,
    hooks: HashMap<String, Box<dyn FnOnce() + Send>>,
    fetched: Vec<String>,
}

impl TestSource {
    fn answer(&self, url: impl Into<String>, steps: Vec<Step>) {
        self.0.lock().unwrap().steps.insert(url.into(), steps);
    }

    fn on_fetch(&self, url: impl Into<String>, hook: impl FnOnce() + Send + 'static) {
        self.0
            .lock()
            .unwrap()
            .hooks
            .insert(url.into(), Box::new(hook));
    }

    fn fetched(&self) -> Vec<String> {
        self.0.lock().unwrap().fetched.clone()
    }
}

impl ScenerySource for TestSource {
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

struct Signer(minisign::KeyPair);

impl Signer {
    fn new() -> Self {
        Self(
            minisign::KeyPair::generate_unencrypted_keypair(minisign::KeyAlgorithm::Ed25519)
                .expect("key pair"),
        )
    }

    fn key(&self) -> PublicKey {
        PublicKey::from_base64(&self.0.pk.to_base64()).expect("public key")
    }

    fn sign(&self, json: &str) -> Vec<u8> {
        let signature =
            minisign::sign(None, &self.0.sk, json.as_bytes(), None, None).expect("signature");
        [signature.to_string().as_bytes(), json.as_bytes()].concat()
    }
}

/// An airport as published: its files with their contents.
#[derive(Clone)]
struct Published {
    code: &'static str,
    release: u32,
    files: Vec<(&'static str, Vec<u8>)>,
}

fn published(code: &'static str, release: u32) -> Published {
    let content = |name: &str| format!("{code} {release} {name}").into_bytes();
    let names = ["manifest.json", "tower.glb", "gates.glb"];
    Published {
        code,
        release,
        files: names.map(|name| (name, content(name))).to_vec(),
    }
}

impl Published {
    fn url(&self, name: &str) -> String {
        let (release, code) = (self.release, self.code);
        format!("https://github.com/leftos/towercab-3d-scenery/releases/download/r{release}/{code}-{name}")
    }

    fn content(&self, name: &str) -> Vec<u8> {
        self.files
            .iter()
            .find(|(file, _)| *file == name)
            .expect("published file")
            .1
            .clone()
    }

    fn size(&self) -> u64 {
        self.files
            .iter()
            .map(|(_, content)| content.len() as u64)
            .sum()
    }

    fn json(&self) -> serde_json::Value {
        let files: Vec<_> = self
            .files
            .iter()
            .map(|(name, content)| file_json(name, content))
            .collect();
        serde_json::json!({
            "code": self.code, "name": format!("Name of {}", self.code), "release": self.release, "files": files,
        })
    }
}

fn file_json(name: &str, content: &[u8]) -> serde_json::Value {
    let sha256: String = Sha256::digest(content)
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    serde_json::json!({ "name": name, "size": content.len(), "sha256": sha256 })
}

fn list_json(release: u32, airports: &[Published]) -> serde_json::Value {
    let airports: Vec<_> = airports.iter().map(Published::json).collect();
    serde_json::json!({ "release": release, "airports": airports })
}

struct Fixture {
    dir: TempDir,
    signer: Signer,
    source: TestSource,
    store: Arc<SceneryStore<TestSource>>,
}

impl Fixture {
    fn new(label: &str) -> Self {
        let dir = TempDir::new(&format!("scenery-{label}"));
        let (signer, source) = (Signer::new(), TestSource::default());
        let store = Arc::new(SceneryStore::new(
            dir.0.join("store"),
            signer.key(),
            source.clone(),
        ));
        Self {
            dir,
            signer,
            source,
            store,
        }
    }

    fn root(&self) -> PathBuf {
        self.dir.0.join("store")
    }

    async fn refresh_with(&self, bytes: Vec<u8>) -> Result<(), SceneryError> {
        self.source.answer(LIST_URL, vec![Step::Bytes(bytes)]);
        self.store.refresh_list().await
    }

    /// Publishes and accepts a list, and makes every file of it available.
    async fn list(&self, release: u32, airports: &[Published]) -> Vec<u8> {
        let bytes = self.signer.sign(&list_json(release, airports).to_string());
        self.refresh_with(bytes.clone())
            .await
            .expect("list accepted");
        for airport in airports {
            self.offer(airport);
        }
        bytes
    }

    fn offer(&self, airport: &Published) {
        for (name, content) in &airport.files {
            // In two chunks, as a network would.
            let (head, tail) = content.split_at(content.len() / 2);
            let steps = vec![Step::Bytes(head.to_vec()), Step::Bytes(tail.to_vec())];
            self.source.answer(airport.url(name), steps);
        }
    }

    fn saved_list(&self) -> Option<Vec<u8>> {
        fs::read(self.root().join("list.txt")).ok()
    }

    fn saved_release(&self) -> Option<u32> {
        let saved = read_saved_list(&self.root(), &self.signer.key()).expect("readable list");
        saved.map(|list| list.release)
    }
}

// ----- The list -----

#[test]
fn addresses_are_those_of_the_scenery_releases() {
    assert_eq!(list_url(), LIST_URL);
    assert_eq!(
        file_url(9, "KSFO", "tower.glb"),
        "https://github.com/leftos/towercab-3d-scenery/releases/download/r9/KSFO-tower.glb"
    );
}

#[tokio::test]
async fn a_signed_list_is_saved_whole() {
    let fixture = Fixture::new("list-saved");
    let bytes = fixture.list(12, &[published("KSFO", 9)]).await;
    assert_eq!(fixture.saved_list(), Some(bytes));
    assert_eq!(fixture.saved_release(), Some(12));
    assert_eq!(
        fs::read_dir(fixture.root()).unwrap().count(),
        1,
        "a temporary file is left"
    );
}

#[tokio::test]
async fn a_list_with_any_json_byte_changed_is_refused() {
    let fixture = Fixture::new("list-json-byte");
    let saved = fixture.list(12, &[published("KSFO", 9)]).await;
    let newer = fixture
        .signer
        .sign(&list_json(13, &[published("KSFO", 9)]).to_string());
    let json_start = newer.len() - list_json(13, &[published("KSFO", 9)]).to_string().len();
    for at in json_start..newer.len() {
        let mut changed = newer.clone();
        changed[at] ^= 1;
        assert_eq!(
            fixture.refresh_with(changed).await,
            Err(SceneryError::Untrusted),
            "byte {at}"
        );
    }
    assert_eq!(fixture.saved_list(), Some(saved));
    assert_eq!(
        fixture.refresh_with(newer).await,
        Ok(()),
        "the unchanged list is good"
    );
}

#[tokio::test]
async fn a_list_with_any_signature_byte_changed_is_refused() {
    let fixture = Fixture::new("list-signature-byte");
    let saved = fixture.list(12, &[published("KSFO", 9)]).await;
    let json = list_json(13, &[published("KSFO", 9)]).to_string();
    let newer = fixture.signer.sign(&json);
    // The first line is minisign's untrusted comment, which no signature covers.
    let first = newer.iter().position(|byte| *byte == b'\n').unwrap() + 1;
    for at in first..newer.len() - json.len() {
        let mut changed = newer.clone();
        changed[at] ^= 1;
        assert_eq!(
            fixture.refresh_with(changed).await,
            Err(SceneryError::Untrusted),
            "byte {at}"
        );
    }
    assert_eq!(fixture.saved_list(), Some(saved));
}

#[tokio::test]
async fn a_list_signed_with_another_key_is_refused() {
    let fixture = Fixture::new("list-other-key");
    let saved = fixture.list(12, &[published("KSFO", 9)]).await;
    let foreign = Signer::new().sign(&list_json(13, &[]).to_string());
    assert_eq!(
        fixture.refresh_with(foreign).await,
        Err(SceneryError::Untrusted)
    );
    assert_eq!(fixture.saved_list(), Some(saved));
}

/// The `minisign` crate signs prehashed only, so this legacy signature is the one from the
/// tests of `minisign-verify`.
#[test]
fn a_legacy_signature_is_refused() {
    let key =
        PublicKey::from_base64("RWQf6LRCGA9i53mlYecO4IzT51TGPpvWucNSCh1CBM0QTaLn73Y7GFO3").unwrap();
    let signature = "untrusted comment: signature from minisign secret key\n\
        RWQf6LRCGA9i59SLOFxz6NxvASXDJeRtuZykwQepbDEGt87ig1BNpWaVWuNrm73YiIiJbq71Wi+dP9eKL8OC351vwIasSSbXxwA=\n\
        trusted comment: timestamp:1555779966\tfile:test\n\
        QtKMXWyYcwdpZAlPF7tE2ENJkRd1ujvKjlj1m9RtHTBnZPa5WKU5uWRs5GoP5M/VqE81QFuMKI5k/SfNQUaOAA==\n";
    let decoded = Signature::decode(signature).unwrap();
    key.verify(b"test", &decoded, true)
        .expect("good as a legacy signature");

    let list = format!("{signature}test");
    let refused = signed_json(list.as_bytes(), &key);
    assert_eq!(
        refused,
        Err(minisign_verify::Error::UnexpectedAlgorithm.to_string())
    );
}

#[tokio::test]
async fn a_list_without_a_whole_signature_is_refused() {
    let fixture = Fixture::new("list-no-signature");
    let json = list_json(1, &[]).to_string();
    for bytes in [String::new(), json.clone(), format!("a\nb\nc\nd\n{json}")] {
        assert_eq!(
            fixture.refresh_with(bytes.into_bytes()).await,
            Err(SceneryError::Untrusted)
        );
    }
    assert_eq!(fixture.saved_list(), None);
}

#[tokio::test]
async fn a_lower_release_is_refused() {
    let fixture = Fixture::new("list-lower");
    let saved = fixture.list(12, &[published("KSFO", 9)]).await;
    let older = fixture.signer.sign(&list_json(11, &[]).to_string());
    assert_eq!(
        fixture.refresh_with(older).await,
        Err(SceneryError::Untrusted)
    );
    assert_eq!(fixture.saved_list(), Some(saved));
}

#[tokio::test]
async fn an_equal_release_keeps_the_saved_list_and_a_higher_one_replaces_it() {
    let fixture = Fixture::new("list-equal");
    let saved = fixture.list(12, &[published("KSFO", 9)]).await;
    let equal = fixture.signer.sign(&list_json(12, &[]).to_string());
    assert_eq!(fixture.refresh_with(equal).await, Ok(()));
    assert_eq!(fixture.saved_list(), Some(saved));
    let higher = fixture.list(13, &[]).await;
    assert_eq!(fixture.saved_list(), Some(higher));
}

#[tokio::test]
async fn a_damaged_saved_list_counts_as_none() {
    let fixture = Fixture::new("list-damaged");
    let mut damaged = fixture.list(12, &[published("KSFO", 9)]).await;
    let name = b"Name of KSFO";
    let at = damaged
        .windows(name.len())
        .position(|window| window == name)
        .expect("the saved name");
    damaged[at] = b'n';
    let json = damaged
        .splitn(5, |byte| *byte == b'\n')
        .nth(4)
        .expect("the JSON after the signature");
    assert!(serde_json::from_slice::<serde_json::Value>(json).is_ok());
    fs::write(fixture.root().join("list.txt"), damaged).unwrap();
    assert_eq!(fixture.saved_release(), None);
    let lower = fixture.list(3, &[]).await;
    assert_eq!(fixture.saved_list(), Some(lower));
}

#[tokio::test]
async fn a_saved_list_signed_with_another_key_counts_as_none() {
    let fixture = Fixture::new("list-foreign");
    fs::create_dir_all(fixture.root()).unwrap();
    let foreign = Signer::new().sign(&list_json(12, &[published("KSFO", 9)]).to_string());
    fs::write(fixture.root().join("list.txt"), foreign).unwrap();
    assert_eq!(fixture.saved_release(), None);
    let lower = fixture.list(3, &[]).await;
    assert_eq!(fixture.saved_list(), Some(lower));
}

#[tokio::test]
async fn a_list_that_cannot_be_read_or_replaced_is_a_disk_error() {
    let fixture = Fixture::new("list-unreadable");
    fs::create_dir_all(fixture.root().join("list.txt")).unwrap();
    let bytes = fixture.signer.sign(&list_json(1, &[]).to_string());
    assert_eq!(fixture.refresh_with(bytes).await, Err(SceneryError::Disk));
}

#[tokio::test]
async fn reading_a_list_stops_at_four_megabytes() {
    let fixture = Fixture::new("list-too-long");
    let steps = vec![
        Step::Bytes(vec![b'a'; 4 * 1024 * 1024]),
        Step::Bytes(vec![b'a']),
        Step::Fail,
    ];
    fixture.source.answer(LIST_URL, steps);
    // Reading on would end in the failure instead.
    assert_eq!(
        fixture.store.refresh_list().await,
        Err(SceneryError::Untrusted)
    );
}

#[tokio::test]
async fn a_list_that_breaks_off_is_a_server_error() {
    let fixture = Fixture::new("list-offline");
    let saved = fixture.list(12, &[]).await;
    let newer = fixture.signer.sign(&list_json(13, &[]).to_string());
    fixture
        .source
        .answer(LIST_URL, vec![Step::Bytes(newer), Step::Fail]);
    assert_eq!(
        fixture.store.refresh_list().await,
        Err(SceneryError::Unavailable)
    );
    assert_eq!(fixture.saved_list(), Some(saved));
}

#[tokio::test]
async fn a_left_temporary_list_does_not_stop_a_save() {
    let fixture = Fixture::new("list-part");
    fs::create_dir_all(fixture.root()).unwrap();
    fs::write(fixture.root().join("list.txt.part"), "half a list").unwrap();
    let bytes = fixture.list(12, &[]).await;
    assert_eq!(fixture.saved_list(), Some(bytes));
}

#[test]
fn unknown_fields_are_ignored() {
    let signer = Signer::new();
    let mut json = list_json(12, &[published("KSFO", 9)]);
    json["later"] = serde_json::json!({ "a": 1 });
    json["airports"][0]["later"] = serde_json::json!([1]);
    json["airports"][0]["files"][0]["later"] = serde_json::json!("x");
    assert!(parse_list(&signer.sign(&json.to_string()), &signer.key()).is_ok());
}

/// Parses the list of one good airport after `change`, properly signed.
fn parse_changed(change: impl FnOnce(&mut serde_json::Value)) -> Result<SceneryList, String> {
    let signer = Signer::new();
    let mut json = list_json(12, &[published("KSFO", 9)]);
    change(&mut json);
    parse_list(&signer.sign(&json.to_string()), &signer.key())
}

#[test]
fn a_signed_list_with_a_bad_airport_is_refused_whole() {
    for code in [
        "", "KS", "KSFOX", "ksfo", "KSF-", "KSFO\n", "KSF\n", "../K", "KSÖ",
    ] {
        let refused = parse_changed(|list| list["airports"][0]["code"] = code.into());
        assert!(
            refused.unwrap_err().contains("not an airport code"),
            "{code:?}"
        );
    }
    for release in [0, 13] {
        let refused = parse_changed(|list| list["airports"][0]["release"] = release.into());
        assert!(refused.unwrap_err().contains("release"), "{release}");
    }
    let twice = parse_changed(|list| {
        let airport = list["airports"][0].clone();
        list["airports"].as_array_mut().unwrap().push(airport);
    });
    assert!(twice.unwrap_err().contains("listed twice"));
}

fn parse_code(code: &str) -> Result<SceneryList, String> {
    parse_changed(|list| list["airports"][0]["code"] = code.into())
}

fn parse_file_name(name: &str) -> Result<SceneryList, String> {
    parse_changed(|list| list["airports"][0]["files"][1]["name"] = name.into())
}

#[test]
fn a_code_named_con_is_refused() {
    let refused = parse_code("CON");
    assert!(refused.unwrap_err().contains("not an airport code"));
}

#[test]
fn a_code_named_nul_is_refused() {
    let refused = parse_code("NUL");
    assert!(refused.unwrap_err().contains("not an airport code"));
}

#[test]
fn a_code_named_aux_is_refused() {
    let refused = parse_code("AUX");
    assert!(refused.unwrap_err().contains("not an airport code"));
}

#[test]
fn a_code_named_prn_is_refused() {
    let refused = parse_code("PRN");
    assert!(refused.unwrap_err().contains("not an airport code"));
}

#[test]
fn a_code_named_com1_is_refused() {
    let refused = parse_code("COM1");
    assert!(refused.unwrap_err().contains("not an airport code"));
}

#[test]
fn a_code_named_lpt9_is_refused() {
    let refused = parse_code("LPT9");
    assert!(refused.unwrap_err().contains("not an airport code"));
}

#[test]
fn a_code_named_com0_is_refused() {
    let refused = parse_code("COM0");
    assert!(refused.unwrap_err().contains("not an airport code"));
}

#[test]
fn a_code_named_cona_is_accepted() {
    assert!(parse_code("CONA").is_ok());
}

#[test]
fn a_code_named_coma_is_accepted() {
    assert!(parse_code("COMA").is_ok());
}

#[test]
fn a_code_named_lpta_is_accepted() {
    assert!(parse_code("LPTA").is_ok());
}

#[test]
fn a_code_named_ksfo_is_accepted() {
    assert!(parse_code("KSFO").is_ok());
}

#[test]
fn a_file_named_con_glb_is_refused() {
    let refused = parse_file_name("con.glb");
    assert!(refused.unwrap_err().contains("not a scenery file name"));
}

#[test]
fn a_file_named_nul_glb_is_refused() {
    let refused = parse_file_name("nul.glb");
    assert!(refused.unwrap_err().contains("not a scenery file name"));
}

#[test]
fn a_file_named_com1_glb_is_refused() {
    let refused = parse_file_name("com1.glb");
    assert!(refused.unwrap_err().contains("not a scenery file name"));
}

#[test]
fn a_file_named_lpt0_glb_is_refused() {
    let refused = parse_file_name("lpt0.glb");
    assert!(refused.unwrap_err().contains("not a scenery file name"));
}

#[test]
fn a_file_named_concourse_glb_is_accepted() {
    assert!(parse_file_name("concourse.glb").is_ok());
}

#[test]
fn a_file_named_com10_glb_is_accepted() {
    assert!(parse_file_name("com10.glb").is_ok());
}

#[test]
fn a_file_named_con_a_glb_is_accepted() {
    assert!(parse_file_name("con-a.glb").is_ok());
}

#[test]
fn a_signed_list_with_a_bad_file_is_refused_whole() {
    let names = [
        "",
        ".glb",
        "Tower.glb",
        "tower.GLB",
        "tower.glb\n",
        "manifest.json\n",
        "a/b.glb",
        "..glb",
        "x.json",
    ];
    for name in names {
        let refused = parse_changed(|list| list["airports"][0]["files"][1]["name"] = name.into());
        assert!(
            refused.unwrap_err().contains("not a scenery file name"),
            "{name:?}"
        );
    }
    for size in [0, 100 * 1024 * 1024 + 1] {
        let refused = parse_changed(|list| list["airports"][0]["files"][1]["size"] = size.into());
        assert!(refused.unwrap_err().contains("has size"), "{size}");
    }
    for sha256 in [
        String::new(),
        "a".repeat(63),
        "A".repeat(64),
        "g".repeat(64),
        "a".repeat(65),
    ] {
        let refused =
            parse_changed(|list| list["airports"][0]["files"][1]["sha256"] = sha256.clone().into());
        assert!(refused.unwrap_err().contains("checksum"), "{sha256:?}");
    }
}

#[test]
fn a_signed_list_with_a_bad_set_of_files_is_refused_whole() {
    let files = |names: &[&str]| {
        let files: Vec<_> = names.iter().map(|name| file_json(name, b"x")).collect();
        parse_changed(|list| list["airports"][0]["files"] = files.into())
    };
    assert!(files(&["manifest.json", "a.glb"]).is_ok());
    assert!(files(&["a.glb"]).unwrap_err().contains("no manifest"));
    assert!(files(&["manifest.json"]).unwrap_err().contains("no model"));
    assert!(files(&[]).unwrap_err().contains("no manifest"));
    assert!(files(&["manifest.json", "a.glb", "a.glb"])
        .unwrap_err()
        .contains("listed twice"));
    assert!(files(&["manifest.json", "manifest.json", "a.glb"])
        .unwrap_err()
        .contains("listed twice"));
}

#[test]
fn a_list_at_the_limits_is_accepted() {
    for code in ["KSFO", "SFO", "1G4", "0000"] {
        assert!(
            parse_changed(|list| list["airports"][0]["code"] = code.into()).is_ok(),
            "{code}"
        );
    }
    for release in [1, 12] {
        assert!(
            parse_changed(|list| list["airports"][0]["release"] = release.into()).is_ok(),
            "{release}"
        );
    }
    for size in [1, 100 * 1024 * 1024] {
        assert!(
            parse_changed(|list| list["airports"][0]["files"][1]["size"] = size.into()).is_ok(),
            "{size}"
        );
    }
    assert!(parse_changed(|list| list["airports"] = serde_json::json!([])).is_ok());
}

// ----- Install -----

/// Everything below a folder: files with their contents, folders with none.
fn tree(folder: &Path) -> BTreeMap<PathBuf, Option<Vec<u8>>> {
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

impl Fixture {
    fn airport(&self, code: &str) -> PathBuf {
        self.root().join("files").join(code)
    }

    fn version(&self, airport: &Published) -> PathBuf {
        self.airport(airport.code).join(airport.release.to_string())
    }

    async fn install(&self, code: &str) -> Result<(), SceneryError> {
        self.store.install(code, |_| {}).await
    }

    fn installed_release(&self, code: &str) -> Option<u32> {
        self.store
            .installed(code)
            .map(|installed| installed.release)
    }

    /// Asserts that the folder of a version holds exactly its published files.
    fn assert_whole(&self, airport: &Published) {
        let folder = self.version(airport);
        let expected: BTreeMap<_, _> = airport
            .files
            .iter()
            .map(|(name, content)| (folder.join(name), Some(content.clone())))
            .collect();
        assert_eq!(tree(&folder), expected);
    }

    /// Forgets the fetches so far.
    fn clear_fetched(&self) {
        self.source.0.lock().unwrap().fetched.clear();
    }

    /// Makes the fetch of a file wait; gives the signal that it does, and the one to go on.
    fn park(
        &self,
        airport: &Published,
        name: &str,
    ) -> (oneshot::Receiver<()>, oneshot::Sender<()>) {
        let (reached, is_reached) = oneshot::channel();
        let (go_on, may_go_on) = oneshot::channel();
        let steps = vec![
            Step::Park(reached, may_go_on),
            Step::Bytes(airport.content(name)),
        ];
        self.source.answer(airport.url(name), steps);
        (is_reached, go_on)
    }

    fn spawn_install(
        &self,
        code: &'static str,
    ) -> tokio::task::JoinHandle<Result<(), SceneryError>> {
        let store = self.store.clone();
        tokio::spawn(async move { store.install(code, |_| {}).await })
    }
}

/// Waits until a running task is parked in a fetch.
async fn until_parked<T: fmt::Debug>(
    task: &mut tokio::task::JoinHandle<T>,
    reached: oneshot::Receiver<()>,
) {
    tokio::select! {
        reached = reached => reached.expect("the fetch is answered"),
        ended = task => panic!("ended before its fetch: {ended:?}"),
    }
}

/// Runs a test on one async thread and one file thread, which makes `settle` exact.
fn run_in_turn(test: impl std::future::Future<Output = ()>) {
    tokio::runtime::Builder::new_current_thread()
        .max_blocking_threads(1)
        .build()
        .expect("runtime")
        .block_on(test);
}

/// Lets every task go as far as it can: each round runs all tasks that are ready and all file
/// work they queued, and an install has far fewer steps than there are rounds.
async fn settle() {
    for _ in 0..200 {
        tokio::task::yield_now().await;
        tokio::task::spawn_blocking(|| ())
            .await
            .expect("file thread");
    }
}

#[tokio::test]
async fn install_into_an_empty_store() {
    let fixture = Fixture::new("install-empty");
    let airport = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&airport)).await;
    assert_eq!(fixture.install("KSFO").await, Ok(()));
    fixture.assert_whole(&airport);
    let installed = InstalledScenery {
        release: 9,
        folder: fixture.version(&airport),
    };
    assert_eq!(fixture.store.installed("KSFO"), Some(installed));
}

#[tokio::test]
async fn install_of_the_installed_version_fetches_nothing() {
    let fixture = Fixture::new("install-again");
    fixture.list(12, &[published("KSFO", 9)]).await;
    fixture.install("KSFO").await.unwrap();
    let before = tree(&fixture.root());
    fixture.clear_fetched();
    assert_eq!(fixture.install("KSFO").await, Ok(()));
    assert_eq!(fixture.source.fetched(), Vec::<String>::new());
    assert_eq!(tree(&fixture.root()), before);
}

#[tokio::test]
async fn install_of_an_update_leaves_the_older_version() {
    let fixture = Fixture::new("install-update");
    let (older, newer) = (published("KSFO", 9), published("KSFO", 10));
    fixture.list(12, slice::from_ref(&older)).await;
    fixture.install("KSFO").await.unwrap();
    fixture.list(13, slice::from_ref(&newer)).await;
    assert_eq!(fixture.install("KSFO").await, Ok(()));
    assert_eq!(fixture.installed_release("KSFO"), Some(10));
    fixture.assert_whole(&newer);
    fixture.assert_whole(&older);
}

/// An update whose second file goes wrong: the older version stays, the new folder goes.
async fn update_with_a_bad_second_file(
    label: &str,
    spoil: impl FnOnce(&Fixture, &Published),
    expected: SceneryError,
) {
    let fixture = Fixture::new(label);
    let older = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&older)).await;
    fixture.install("KSFO").await.unwrap();
    let newer = published("KSFO", 10);
    fixture.list(13, slice::from_ref(&newer)).await;
    fixture.clear_fetched();
    spoil(&fixture, &newer);
    assert_eq!(fixture.install("KSFO").await, Err(expected));
    assert!(!fixture.version(&newer).exists(), "the new folder is left");
    assert_eq!(fixture.installed_release("KSFO"), Some(9));
    fixture.assert_whole(&older);
    assert!(
        !fixture
            .source
            .fetched()
            .contains(&newer.url("manifest.json")),
        "went on after the error"
    );
}

#[tokio::test]
async fn install_with_a_wrong_checksum_keeps_the_older_version() {
    let spoil = |fixture: &Fixture, newer: &Published| {
        let mut content = newer.content("gates.glb");
        content[0] ^= 1;
        fixture
            .source
            .answer(newer.url("gates.glb"), vec![Step::Bytes(content)]);
    };
    update_with_a_bad_second_file("install-hash", spoil, SceneryError::Damaged).await;
}

#[tokio::test]
async fn install_with_a_short_file_keeps_the_older_version() {
    let spoil = |fixture: &Fixture, newer: &Published| {
        let mut content = newer.content("gates.glb");
        content.pop();
        fixture
            .source
            .answer(newer.url("gates.glb"), vec![Step::Bytes(content)]);
    };
    update_with_a_bad_second_file("install-short", spoil, SceneryError::Damaged).await;
}

#[tokio::test]
async fn install_with_a_long_file_stops_reading_and_keeps_the_older_version() {
    let spoil = |fixture: &Fixture, newer: &Published| {
        // Reading on after the extra byte would end in the failure instead.
        let steps = vec![
            Step::Bytes(newer.content("gates.glb")),
            Step::Bytes(vec![0]),
            Step::Fail,
        ];
        fixture.source.answer(newer.url("gates.glb"), steps);
    };
    update_with_a_bad_second_file("install-long", spoil, SceneryError::Damaged).await;
}

#[tokio::test]
async fn install_with_a_broken_download_keeps_the_older_version() {
    let spoil = |fixture: &Fixture, newer: &Published| {
        let half = newer.content("gates.glb")[..5].to_vec();
        fixture
            .source
            .answer(newer.url("gates.glb"), vec![Step::Bytes(half), Step::Fail]);
    };
    update_with_a_bad_second_file("install-broken", spoil, SceneryError::Unavailable).await;
}

#[tokio::test]
async fn install_with_an_unwritable_file_keeps_the_older_version() {
    let spoil = |fixture: &Fixture, newer: &Published| {
        let in_the_way = fixture.version(newer).join("gates.glb");
        fixture.source.on_fetch(newer.url("tower.glb"), move || {
            fs::create_dir(in_the_way).expect("folder")
        });
    };
    update_with_a_bad_second_file("install-unwritable", spoil, SceneryError::Disk).await;
}

#[tokio::test]
async fn install_clears_what_an_interrupted_one_left() {
    let fixture = Fixture::new("install-stale");
    let airport = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&airport)).await;
    let folder = fixture.version(&airport);
    fs::create_dir_all(folder.join("old")).unwrap();
    for name in ["tower.glb", "stale.glb", "manifest.json.part", "old/a.glb"] {
        fs::write(folder.join(name), "stale").unwrap();
    }
    assert_eq!(fixture.installed_release("KSFO"), None);
    assert_eq!(fixture.install("KSFO").await, Ok(()));
    fixture.assert_whole(&airport);
}

#[tokio::test]
async fn install_keeps_a_version_newer_than_the_list() {
    let fixture = Fixture::new("install-newer");
    fixture.list(12, &[published("KSFO", 9)]).await;
    let folder = fixture.airport("KSFO").join("11");
    fs::create_dir_all(&folder).unwrap();
    fs::write(folder.join("manifest.json"), "{}").unwrap();
    let before = tree(&fixture.root());
    fixture.clear_fetched();
    assert_eq!(fixture.install("KSFO").await, Ok(()));
    assert_eq!(fixture.source.fetched(), Vec::<String>::new());
    assert_eq!(tree(&fixture.root()), before);
    assert_eq!(fixture.installed_release("KSFO"), Some(11));
}

#[tokio::test]
async fn install_of_an_unlisted_airport_is_refused() {
    let fixture = Fixture::new("install-unlisted");
    fixture.list(12, &[published("KSFO", 9)]).await;
    let before = tree(&fixture.root());
    for code in ["KOAK", "ksfo", "../KSFO", ""] {
        assert_eq!(
            fixture.install(code).await,
            Err(SceneryError::NotListed),
            "{code:?}"
        );
    }
    assert_eq!(tree(&fixture.root()), before);
}

#[tokio::test]
async fn install_without_a_list_is_refused() {
    let fixture = Fixture::new("install-no-list");
    assert_eq!(fixture.install("KSFO").await, Err(SceneryError::NotListed));
    assert!(!fixture.root().exists());
    assert_eq!(fixture.source.fetched(), Vec::<String>::new());
}

#[tokio::test]
async fn a_version_is_installed_only_once_its_manifest_is_checked() {
    let fixture = Fixture::new("install-manifest-last");
    let airport = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&airport)).await;
    let (reached, go_on) = fixture.park(&airport, "manifest.json");
    let mut install = fixture.spawn_install("KSFO");
    until_parked(&mut install, reached).await;
    assert_eq!(fixture.installed_release("KSFO"), None);
    let folder = fixture.version(&airport);
    for name in ["tower.glb", "gates.glb"] {
        assert_eq!(
            fs::read(folder.join(name)).expect("model before manifest"),
            airport.content(name)
        );
    }
    assert!(!folder.join("manifest.json").exists());
    go_on.send(()).expect("install waits");
    assert_eq!(install.await.expect("install task"), Ok(()));
    fixture.assert_whole(&airport);
}

#[tokio::test]
async fn a_damaged_manifest_is_never_installed() {
    let fixture = Fixture::new("install-bad-manifest");
    let airport = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&airport)).await;
    let size = airport.content("manifest.json").len();
    fixture.source.answer(
        airport.url("manifest.json"),
        vec![Step::Bytes(vec![b'x'; size])],
    );
    assert_eq!(fixture.install("KSFO").await, Err(SceneryError::Damaged));
    assert_eq!(fixture.installed_release("KSFO"), None);
    assert!(!fixture.version(&airport).exists());
}

#[test]
fn a_second_install_waits_for_the_first() {
    run_in_turn(async {
        let fixture = Fixture::new("install-race");
        let (first, second) = (published("KSFO", 9), published("KOAK", 8));
        fixture.list(12, &[first.clone(), second.clone()]).await;
        fixture.clear_fetched();
        let (reached, go_on) = fixture.park(&first, "tower.glb");
        let mut first_install = fixture.spawn_install("KSFO");
        until_parked(&mut first_install, reached).await;
        let second_install = fixture.spawn_install("KOAK");
        settle().await;
        assert_eq!(
            fixture.source.fetched(),
            [first.url("tower.glb")],
            "the second did not wait"
        );

        go_on.send(()).expect("first install waits");
        assert_eq!(first_install.await.expect("first task"), Ok(()));
        assert_eq!(second_install.await.expect("second task"), Ok(()));
        fixture.assert_whole(&first);
        fixture.assert_whole(&second);
    });
}

#[test]
fn a_waiting_install_goes_by_the_list_saved_when_its_turn_comes() {
    run_in_turn(async {
        let fixture = Fixture::new("install-late-list");
        let (first, newer) = (published("KSFO", 9), published("KOAK", 13));
        fixture
            .list(12, &[first.clone(), published("KOAK", 8)])
            .await;
        let (reached, go_on) = fixture.park(&first, "tower.glb");
        let mut first_install = fixture.spawn_install("KSFO");
        until_parked(&mut first_install, reached).await;
        let second_install = fixture.spawn_install("KOAK");
        settle().await;
        // The parked answer is taken already, so only the new airport is offered here.
        fixture.list(13, slice::from_ref(&newer)).await;
        go_on.send(()).expect("first install waits");
        assert_eq!(first_install.await.expect("first task"), Ok(()));
        assert_eq!(second_install.await.expect("second task"), Ok(()));
        assert_eq!(fixture.installed_release("KOAK"), Some(13));
    });
}

#[tokio::test]
async fn an_install_after_a_dropped_one_starts_afresh() {
    let fixture = Fixture::new("install-dropped");
    let airport = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&airport)).await;
    let (reached, _go_on) = fixture.park(&airport, "gates.glb");
    let mut dropped = fixture.spawn_install("KSFO");
    until_parked(&mut dropped, reached).await;
    dropped.abort();
    assert!(dropped.await.expect_err("aborted").is_cancelled());
    assert_eq!(fixture.installed_release("KSFO"), None);
    fixture.offer(&airport);
    assert_eq!(fixture.install("KSFO").await, Ok(()));
    fixture.assert_whole(&airport);
}

#[test]
fn file_work_keeps_the_lock_when_its_caller_is_dropped() {
    run_in_turn(async {
        let lock = Arc::new(Mutex::new(()));
        let (started, is_started) = oneshot::channel();
        let (finish, may_finish) = std::sync::mpsc::channel::<()>();
        let held = Held::take(&lock).await;
        let caller = tokio::spawn(async move {
            held.run(move || {
                started.send(()).expect("the test waits");
                may_finish.recv().expect("the test ends the work");
                Ok(())
            })
            .await
        });
        is_started.await.expect("work started");
        caller.abort();
        assert!(caller.await.expect_err("aborted").is_cancelled());
        assert!(
            lock.try_lock().is_err(),
            "the lock was free while the work ran"
        );
        finish.send(()).expect("work waits");
        drop(lock.lock().await);
    });
}

#[tokio::test]
async fn progress_ends_at_the_total() {
    let fixture = Fixture::new("install-progress");
    let airport = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&airport)).await;
    let mut reports = Vec::new();
    fixture
        .store
        .install("KSFO", |progress| reports.push(progress))
        .await
        .unwrap();
    let total = airport.size();
    assert!(reports
        .iter()
        .all(|report| report.total_bytes == total && report.done_bytes <= total));
    assert!(reports
        .windows(2)
        .all(|pair| pair[0].done_bytes < pair[1].done_bytes));
    assert_eq!(reports.last().map(|report| report.done_bytes), Some(total));
    assert_eq!(reports.len(), 6, "one report per chunk");
}

#[tokio::test]
async fn an_installed_airport_is_found_without_list_or_network() {
    let fixture = Fixture::new("installed-alone");
    let airport = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&airport)).await;
    fixture.install("KSFO").await.unwrap();
    fs::remove_file(fixture.root().join("list.txt")).unwrap();
    let source = TestSource::default();
    let store = SceneryStore::new(fixture.root(), Signer::new().key(), source.clone());
    assert_eq!(
        store.installed("KSFO").map(|installed| installed.folder),
        Some(fixture.version(&airport))
    );
    let status = store.status().await.expect("status");
    assert_eq!(status.len(), 1);
    assert_eq!(
        (status[0].name.as_str(), status[0].installed_release),
        ("KSFO", Some(9))
    );
    assert_eq!(source.fetched(), Vec::<String>::new());
}

#[tokio::test]
async fn only_airport_codes_and_plain_numbers_are_looked_up() {
    let fixture = Fixture::new("installed-names");
    for folder in [
        "files/KSFO/+9",
        "files/KSFO/09",
        "files/KSFO/0",
        "files/KSFO/4294967296",
        "files/KSFO/x",
        "KSFO/9",
    ] {
        let folder = fixture.root().join(folder);
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("manifest.json"), "{}").unwrap();
    }
    assert_eq!(fixture.store.installed("KSFO"), None);
    assert_eq!(fixture.store.installed("../KSFO"), None);
    let highest = fixture.airport("KSFO").join("4294967295");
    fs::create_dir_all(&highest).unwrap();
    fs::write(highest.join("manifest.json"), "{}").unwrap();
    assert_eq!(fixture.installed_release("KSFO"), Some(u32::MAX));
}

#[tokio::test]
async fn status_joins_the_list_and_the_disk() {
    let fixture = Fixture::new("status");
    let (update, current) = (published("KSFO", 10), published("KOAK", 8));
    fixture
        .list(12, &[update.clone(), current.clone(), published("KSJC", 1)])
        .await;
    fixture.install("KOAK").await.unwrap();
    for folder in ["KSFO/9", "KLAX/4"] {
        let folder = fixture.airport(folder);
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("manifest.json"), "{}").unwrap();
    }
    fs::create_dir_all(fixture.airport("KSEA/3")).unwrap();
    fs::create_dir_all(fixture.airport("notes")).unwrap();

    let status = fixture.store.status().await.expect("status");
    let rows: Vec<_> = status
        .iter()
        .map(|row| {
            (
                row.code.as_str(),
                row.name.as_str(),
                row.installed_release,
                row.listed_release,
                row.update_available,
            )
        })
        .collect();
    let expected = [
        ("KLAX", "KLAX", Some(4), None, false),
        ("KOAK", "Name of KOAK", Some(8), Some(8), false),
        ("KSFO", "Name of KSFO", Some(9), Some(10), true),
        ("KSJC", "Name of KSJC", None, Some(1), false),
    ];
    assert_eq!(rows, expected);
    assert_eq!(status[0].listed_size, None);
    assert_eq!(status[2].listed_size, Some(update.size()));
}

// ----- Remove, sweep, links -----

/// Keeps a file from being deleted until dropped.
struct Undeletable {
    #[cfg(windows)]
    _open: std::fs::File,
    #[cfg(unix)]
    folder: PathBuf,
}

impl Undeletable {
    /// Opens the file without allowing others to delete it.
    #[cfg(windows)]
    fn new(file: &Path) -> Self {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_SHARE_READ: u32 = 1;
        let open = std::fs::OpenOptions::new()
            .read(true)
            .share_mode(FILE_SHARE_READ)
            .open(file);
        Self {
            _open: open.expect("open file"),
        }
    }

    /// Takes the write permission off the folder of the file.
    #[cfg(unix)]
    fn new(file: &Path) -> Self {
        use std::os::unix::fs::PermissionsExt;
        let folder = file.parent().expect("folder").to_path_buf();
        fs::set_permissions(&folder, fs::Permissions::from_mode(0o555)).expect("read-only folder");
        Self { folder }
    }
}

#[cfg(unix)]
impl Drop for Undeletable {
    fn drop(&mut self) {
        use std::os::unix::fs::PermissionsExt;
        // The folder may be gone; the test's own assertions cover that.
        let _ = fs::set_permissions(&self.folder, fs::Permissions::from_mode(0o755));
    }
}

#[cfg(windows)]
fn link_folder(link: &Path, target: &Path) {
    let mklink = std::process::Command::new("cmd")
        .args(["/c", "mklink", "/J"])
        .arg(link)
        .arg(target)
        .output();
    let output = mklink.expect("run mklink");
    assert!(output.status.success(), "mklink /J failed: {output:?}");
}

#[cfg(unix)]
fn link_folder(link: &Path, target: &Path) {
    std::os::unix::fs::symlink(target, link).expect("symlink");
}

impl Fixture {
    /// Puts a version on disk by hand; without a manifest it is an interrupted one.
    fn place(&self, code: &str, release: u32, complete: bool) -> PathBuf {
        let folder = self.airport(code).join(release.to_string());
        fs::create_dir_all(folder.join("sub")).unwrap();
        fs::write(folder.join("tower.glb"), "model").unwrap();
        fs::write(folder.join("sub").join("held.glb"), "model").unwrap();
        if complete {
            fs::write(folder.join("manifest.json"), "{}").unwrap();
        }
        folder
    }
}

#[tokio::test]
async fn remove_deletes_every_version() {
    let fixture = Fixture::new("remove");
    fixture.place("KSFO", 9, true);
    fixture.place("KSFO", 10, true);
    fixture.place("KSFO", 11, false);
    let other = fixture.place("KOAK", 8, true);
    assert_eq!(fixture.store.remove("KSFO").await, Ok(()));
    assert!(!fixture.airport("KSFO").exists());
    assert!(other.join("manifest.json").exists());
}

#[tokio::test]
async fn remove_leaves_a_folder_that_cannot_be_deleted_to_the_sweep() {
    let fixture = Fixture::new("remove-held");
    let older = fixture.place("KSFO", 9, true);
    let newer = fixture.place("KSFO", 10, true);
    let held = Undeletable::new(&older.join("sub").join("held.glb"));
    assert_eq!(fixture.store.remove("KSFO").await, Ok(()));
    assert_eq!(fixture.installed_release("KSFO"), None);
    assert!(older.exists() && !newer.exists());
    drop(held);
    assert_eq!(fixture.store.sweep().await, Ok(()));
    assert!(!fixture.airport("KSFO").exists());
}

#[tokio::test]
async fn remove_stops_at_a_manifest_that_cannot_be_deleted() {
    let fixture = Fixture::new("remove-manifest");
    let oldest = fixture.place("KSFO", 8, true);
    let middle = fixture.place("KSFO", 9, true);
    let newest = fixture.place("KSFO", 10, true);
    let _held = Undeletable::new(&middle.join("manifest.json"));
    assert_eq!(fixture.store.remove("KSFO").await, Err(SceneryError::Disk));
    assert!(!oldest.join("manifest.json").exists());
    assert!(middle.join("manifest.json").exists());
    assert!(newest.join("manifest.json").exists() && newest.join("tower.glb").exists());
    assert_eq!(fixture.installed_release("KSFO"), Some(10));
}

#[tokio::test]
async fn remove_of_what_is_not_there_is_fine() {
    let fixture = Fixture::new("remove-none");
    assert_eq!(fixture.store.remove("KSFO").await, Ok(()));
    let outside = fixture.root().join("9");
    fs::create_dir_all(&outside).unwrap();
    fs::write(outside.join("manifest.json"), "{}").unwrap();
    fs::create_dir_all(fixture.root().join("files")).unwrap();
    for code in ["", "..", "../", "KSFO/.."] {
        assert_eq!(fixture.store.remove(code).await, Ok(()), "{code:?}");
    }
    assert!(outside.join("manifest.json").exists());
}

#[test]
fn a_remove_waits_for_a_running_install() {
    run_in_turn(async {
        let fixture = Fixture::new("remove-race");
        let airport = published("KSFO", 9);
        fixture.list(12, slice::from_ref(&airport)).await;
        let other = fixture.place("KOAK", 8, true);
        let (reached, go_on) = fixture.park(&airport, "tower.glb");
        let mut install = fixture.spawn_install("KSFO");
        until_parked(&mut install, reached).await;
        let store = fixture.store.clone();
        let remove = tokio::spawn(async move { store.remove("KOAK").await });
        settle().await;
        assert!(
            other.join("manifest.json").exists(),
            "the remove did not wait"
        );
        go_on.send(()).expect("install waits");
        assert_eq!(install.await.expect("install task"), Ok(()));
        assert_eq!(remove.await.expect("remove task"), Ok(()));
        assert!(!fixture.airport("KOAK").exists());
    });
}

#[test]
fn a_sweep_waits_for_a_running_install() {
    run_in_turn(async {
        let fixture = Fixture::new("sweep-race");
        let airport = published("KSFO", 9);
        fixture.list(12, slice::from_ref(&airport)).await;
        let old = fixture.place("KOAK", 8, true);
        fixture.place("KOAK", 9, true);
        let (reached, go_on) = fixture.park(&airport, "tower.glb");
        let mut install = fixture.spawn_install("KSFO");
        until_parked(&mut install, reached).await;
        let store = fixture.store.clone();
        let sweep = tokio::spawn(async move { store.sweep().await });
        settle().await;
        assert!(old.join("manifest.json").exists(), "the sweep did not wait");
        assert!(
            fixture.version(&airport).exists(),
            "the sweep deleted the install's folder"
        );
        go_on.send(()).expect("install waits");
        assert_eq!(install.await.expect("install task"), Ok(()));
        assert_eq!(sweep.await.expect("sweep task"), Ok(()));
        fixture.assert_whole(&airport);
        assert_eq!(fixture.installed_release("KSFO"), Some(9));
        assert!(!old.exists(), "the sweep did not run after the install");
    });
}

#[tokio::test]
async fn sweep_keeps_the_newest_installed_version_alone() {
    let fixture = Fixture::new("sweep");
    fixture.place("KSFO", 8, true);
    let kept = fixture.place("KSFO", 10, true);
    fixture.place("KSFO", 9, false);
    fixture.place("KSFO", 11, false);
    fs::write(kept.join("manifest.json.part"), "half").unwrap();
    fixture.place("KOAK", 8, false);
    fs::create_dir_all(fixture.airport("KSJC")).unwrap();
    let list = fixture.list(12, &[]).await;
    fs::write(fixture.root().join("list.txt.part"), "half").unwrap();

    assert_eq!(fixture.store.sweep().await, Ok(()));
    let folders: Vec<_> = tree(&fixture.root().join("files"))
        .into_iter()
        .filter_map(|(path, content)| content.is_none().then_some(path))
        .collect();
    assert_eq!(
        folders,
        [fixture.airport("KSFO"), kept.clone(), kept.join("sub")]
    );
    assert!(kept.join("manifest.json").exists() && kept.join("tower.glb").exists());
    assert!(!kept.join("manifest.json.part").exists());
    assert!(!fixture.root().join("list.txt.part").exists());
    assert_eq!(fixture.saved_list(), Some(list));
}

#[tokio::test]
async fn sweep_goes_on_after_a_folder_that_cannot_be_deleted() {
    let fixture = Fixture::new("sweep-held");
    let held_folder = fixture.place("KOAK", 7, true);
    fixture.place("KOAK", 8, true);
    let after = fixture.place("KSFO", 9, false);
    let next = fixture.place("KOAK", 6, false);
    let _held = Undeletable::new(&held_folder.join("sub").join("held.glb"));
    assert_eq!(fixture.store.sweep().await, Ok(()));
    assert!(held_folder.exists());
    assert!(!next.exists() && !after.exists());
    assert_eq!(fixture.installed_release("KOAK"), Some(8));
}

#[tokio::test]
async fn sweep_of_a_store_that_is_not_there_is_fine() {
    let fixture = Fixture::new("sweep-none");
    assert_eq!(fixture.store.sweep().await, Ok(()));
    assert!(!fixture.root().exists());
}

#[tokio::test]
async fn sweep_leaves_names_that_are_not_the_stores() {
    let fixture = Fixture::new("sweep-names");
    for folder in [
        "files/notes",
        "files/KSFOX/1",
        "files/KSFO/+1",
        "files/KSFO/01",
        "files/KSFO/4294967296",
        "other/1",
    ] {
        fs::create_dir_all(fixture.root().join(folder)).unwrap();
    }
    fs::write(fixture.root().join("files").join("KSJC"), "a file").unwrap();
    fs::write(fixture.airport("KSFO").join("5"), "a file").unwrap();
    let before = tree(&fixture.root());
    assert_eq!(fixture.store.sweep().await, Ok(()));
    assert_eq!(fixture.store.remove("KSFO").await, Ok(()));
    assert_eq!(tree(&fixture.root()), before);
}

/// Runs every operation on KSFO, one part of whose path is a link to a folder outside that
/// looks installed; neither the link nor anything behind it may change.
async fn assert_link_left_alone(fixture: &Fixture, link: &Path, behind_link: &str) {
    let outside = fixture.dir.0.join("outside");
    let version = outside.join(behind_link);
    fs::create_dir_all(&version).unwrap();
    fs::write(version.join("manifest.json"), "{}").unwrap();
    fs::write(version.join("manifest.json.part"), "half").unwrap();
    fs::create_dir_all(link.parent().unwrap()).unwrap();
    link_folder(link, &outside);
    let before = tree(&outside);
    let airport = published("KSFO", 9);
    fixture.list(12, &[airport]).await;

    assert_eq!(fixture.store.installed("KSFO"), None);
    let status = fixture.store.status().await.expect("status");
    assert_eq!(status[0].installed_release, None);
    assert_eq!(fixture.install("KSFO").await, Err(SceneryError::Disk));
    assert_eq!(fixture.store.remove("KSFO").await, Ok(()));
    assert_eq!(fixture.store.sweep().await, Ok(()));
    assert_eq!(tree(&outside), before);
    assert!(fs::symlink_metadata(link)
        .expect("the link")
        .file_type()
        .is_symlink());
}

#[tokio::test]
async fn a_linked_version_folder_is_left_alone() {
    let fixture = Fixture::new("link-version");
    assert_link_left_alone(&fixture, &fixture.airport("KSFO").join("9"), "").await;
}

#[tokio::test]
async fn a_linked_airport_folder_is_left_alone() {
    let fixture = Fixture::new("link-airport");
    assert_link_left_alone(&fixture, &fixture.airport("KSFO"), "9").await;
}

#[tokio::test]
async fn a_linked_files_folder_is_left_alone() {
    let fixture = Fixture::new("link-files");
    assert_link_left_alone(&fixture, &fixture.root().join("files"), "KSFO/9").await;
}

#[tokio::test]
async fn deleting_a_version_does_not_follow_a_link_inside_it() {
    let fixture = Fixture::new("link-inside");
    let outside = fixture.dir.0.join("outside");
    fs::create_dir_all(&outside).unwrap();
    fs::write(outside.join("precious.glb"), "model").unwrap();
    for release in [9, 10] {
        link_folder(&fixture.place("KSFO", release, true).join("link"), &outside);
    }
    assert_eq!(fixture.store.sweep().await, Ok(()));
    assert_eq!(fixture.store.remove("KSFO").await, Ok(()));
    assert!(!fixture.airport("KSFO").exists());
    assert!(outside.join("precious.glb").exists());
}

// ----- Without a store -----

#[test]
fn installed_all_lists_the_highest_complete_version() {
    let fixture = Fixture::new("all");
    fixture.place("KSFO", 9, true);
    let highest = fixture.place("KSFO", 10, true);
    fixture.place("KSFO", 11, false);
    let other = fixture.place("KOAK", 8, true);
    let installed = |code: &str, release, folder| {
        let code = code.to_string();
        (code, InstalledScenery { release, folder })
    };
    assert_eq!(
        installed_all(&fixture.root()).expect("store is read"),
        [installed("KOAK", 8, other), installed("KSFO", 10, highest)]
    );
    let missing = fixture.root().join("none");
    assert_eq!(installed_all(&missing).expect("no store"), []);
    let unreadable = fixture.root().join("bad\0root");
    assert!(installed_all(&unreadable).is_err());
}

/// Keeps the names in a folder from being read until dropped; the folder itself is still seen.
struct Unlistable {
    #[cfg(windows)]
    _open: std::fs::File,
    #[cfg(unix)]
    folder: PathBuf,
}

impl Unlistable {
    /// Opens the folder for listing and shares that with nobody.
    #[cfg(windows)]
    fn new(folder: &Path) -> Self {
        use std::os::windows::fs::OpenOptionsExt;
        const FILE_LIST_DIRECTORY: u32 = 1;
        const FILE_FLAG_BACKUP_SEMANTICS: u32 = 0x0200_0000;
        let open = std::fs::OpenOptions::new()
            .access_mode(FILE_LIST_DIRECTORY)
            .share_mode(0)
            .custom_flags(FILE_FLAG_BACKUP_SEMANTICS)
            .open(folder);
        Self {
            _open: open.expect("open folder"),
        }
    }

    #[cfg(unix)]
    fn new(folder: &Path) -> Self {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(folder, fs::Permissions::from_mode(0o000)).expect("lock folder");
        Self {
            folder: folder.to_path_buf(),
        }
    }
}

#[cfg(unix)]
impl Drop for Unlistable {
    fn drop(&mut self) {
        use std::os::unix::fs::PermissionsExt;
        // Without this the fixture's folder cannot be removed.
        fs::set_permissions(&self.folder, fs::Permissions::from_mode(0o755))
            .expect("unlock folder");
    }
}

#[test]
fn installed_all_leaves_out_an_unreadable_airport_alone() {
    let fixture = Fixture::new("all-unreadable");
    fixture.place("KLAX", 7, true);
    fixture.place("KOAK", 8, true);
    fixture.place("KSFO", 9, true);
    let codes = || -> Vec<String> {
        let installed = installed_all(&fixture.root()).expect("store is read");
        installed.into_iter().map(|(code, _)| code).collect()
    };
    let locked = Unlistable::new(&fixture.airport("KOAK"));
    assert!(fs::read_dir(fixture.airport("KOAK")).is_err());
    assert_eq!(codes(), ["KLAX", "KSFO"]);
    drop(locked);
    assert_eq!(codes(), ["KLAX", "KOAK", "KSFO"]);
}

#[test]
fn unfinished_version_is_neither_found_nor_served() {
    let fixture = Fixture::new("unfinished");
    fixture.place("KSFO", 9, false);
    let path = "KSFO/9/tower.glb";
    assert_eq!(installed_all(&fixture.root()).expect("store is read"), []);
    assert_eq!(
        served_file(&fixture.root(), path).expect("store is read"),
        ServedFile::Missing
    );
    fixture.place("KSFO", 9, true);
    assert_eq!(installed_all(&fixture.root()).unwrap().len(), 1);
    assert_eq!(
        served_file(&fixture.root(), path).expect("store is read"),
        ServedFile::Found {
            files: fixture.root().join("files"),
            relative: path.to_string(),
        }
    );
}

#[test]
fn sweep_needs_no_key() {
    let fixture = Fixture::new("sweep-alone");
    let old = fixture.place("KSFO", 9, true);
    let kept = fixture.place("KSFO", 10, true);
    let unfinished = fixture.place("KOAK", 8, false);
    let part = fixture.root().join("list.txt.part");
    fs::write(&part, "half").unwrap();
    sweep(&fixture.root());
    assert!(kept.join("manifest.json").exists());
    assert!(!old.exists() && !unfinished.exists() && !part.exists());
}

// ----- GitHub -----

#[test]
fn the_client_limits_silence_but_not_the_whole_download() {
    let builder = format!("{:?}", client_builder());
    assert!(builder.contains("connect_timeout: 10s"), "{builder}");
    assert!(!builder.contains(" timeout:"), "{builder}");
    assert!(builder.contains("gzip: false"), "{builder}");
    let client = format!("{:?}", client_builder().build().expect("client"));
    assert!(client.contains("read_timeout: 30s"), "{client}");
}

/// The client refuses the address itself, before it opens a connection.
#[tokio::test]
async fn an_address_without_https_is_refused() {
    let source = HttpSource::new().expect("client");
    let mut body = source.fetch("http://127.0.0.1:9/list");
    let refused = body.next().await.expect("one item").expect_err("refused");
    assert!(refused.0.contains("BadScheme"), "{}", refused.0);
    assert!(
        body.next().await.is_none(),
        "the body went on after its error"
    );
}

#[test]
fn error_texts_name_no_path_or_address() {
    use SceneryError::{Damaged, Disk, NotListed, Unavailable, Untrusted};
    let texts = [Unavailable, Untrusted, Damaged, NotListed, Disk].map(|error| error.to_string());
    assert!(
        texts
            .iter()
            .all(|text| !text.contains(['/', '\\', '?', ':'])),
        "{texts:?}"
    );
    assert_eq!(
        texts.iter().collect::<HashSet<_>>().len(),
        texts.len(),
        "two errors read the same"
    );
}
