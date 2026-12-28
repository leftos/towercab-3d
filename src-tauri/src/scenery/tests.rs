use std::collections::{BTreeMap, HashMap, HashSet};
use std::slice;
use std::sync::Mutex as SyncMutex;
use std::time::Duration;

use futures_util::stream;
use futures_util::StreamExt;
use minisign_verify::Signature;
use sha2::{Digest, Sha256};
use tokio::sync::{broadcast, oneshot};

use crate::conversion::test_support::TempDir;
use crate::scenery::commands::SceneryCommands;
use crate::scenery::fetch::{client_builder, file_url, list_url};
use crate::scenery::list::{parse_list, read_saved_list, signed_json, SceneryList};
use crate::scenery::*;

const LIST_URL: &str =
    "https://github.com/leftos/towercab-3d-scenery/releases/latest/download/scenery-1.txt";

enum Step {
    Bytes(Vec<u8>),
    Fail,
    /// Does what a test wants done at this point of the body.
    Do(Action),
    /// Tells the test the body got here, then waits for its signal.
    Park(oneshot::Sender<()>, oneshot::Receiver<()>),
}

type Action = Box<dyn FnOnce() + Send>;

/// What a test runs at one moment inside the store, once.
#[derive(Clone, Default)]
pub(super) struct Hook(Arc<SyncMutex<Option<Action>>>);

impl Hook {
    fn set(&self, action: impl FnOnce() + Send + 'static) {
        *self.0.lock().unwrap() = Some(Box::new(action));
    }

    pub(super) fn run(&self) {
        let action = self.0.lock().unwrap().take();
        if let Some(action) = action {
            action();
        }
    }
}

/// Answers each URL once, with the steps a test gave; any other fetch fails.
#[derive(Clone, Default)]
struct TestSource(Arc<SyncMutex<Answers>>);

#[derive(Default)]
struct Answers {
    steps: HashMap<String, Vec<Step>>,
    hooks: HashMap<String, Action>,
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

/// The version `1.{n}.0`.
fn minor(n: u16) -> SceneryVersion {
    format!("1.{n}.0").parse().expect("version")
}

/// An airport as published: its files with their contents.
#[derive(Clone)]
struct Published {
    code: &'static str,
    version: SceneryVersion,
    format: u32,
    files: Vec<(&'static str, Vec<u8>)>,
    card: Option<Vec<u8>>,
}

/// An airport published as version `1.{n}.0`.
fn published(code: &'static str, n: u16) -> Published {
    let content = |name: &str| format!("{code} {n} {name}").into_bytes();
    let names = ["manifest.json", "tower.glb", "gates.glb"];
    Published {
        code,
        version: minor(n),
        format: 1,
        files: names.map(|name| (name, content(name))).to_vec(),
        card: None,
    }
}

/// `published`, with a picture for its card.
fn published_with_card(code: &'static str, n: u16, card: &str) -> Published {
    Published {
        card: Some(card.as_bytes().to_vec()),
        ..published(code, n)
    }
}

impl Published {
    fn url(&self, name: &str) -> String {
        let (code, version) = (self.code, self.version);
        format!("https://github.com/leftos/towercab-3d-scenery/releases/download/{code}-v{version}/{name}")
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
        let mut json = serde_json::json!({
            "code": self.code,
            "name": format!("Name of {}", self.code),
            "version": self.version.to_string(),
            "format": self.format,
            "files": files,
        });
        if let Some(card) = &self.card {
            json["card"] = serde_json::json!({ "size": card.len(), "sha256": sha256(card) });
        }
        json
    }
}

fn sha256(content: &[u8]) -> String {
    let digest = Sha256::digest(content);
    digest.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn file_json(name: &str, content: &[u8]) -> serde_json::Value {
    serde_json::json!({ "name": name, "size": content.len(), "sha256": sha256(content) })
}

fn list_json(release: u32, airports: &[Published]) -> serde_json::Value {
    let airports: Vec<_> = airports.iter().map(Published::json).collect();
    serde_json::json!({ "release": release, "airports": airports })
}

struct Fixture {
    dir: TempDir,
    signer: Signer,
    source: TestSource,
    store: Arc<SceneryStore>,
    publisher: Arc<Publisher<TestSource>>,
}

impl Fixture {
    fn new(label: &str) -> Self {
        let dir = TempDir::new(&format!("scenery-{label}"));
        let (signer, source) = (Signer::new(), TestSource::default());
        let store = Arc::new(SceneryStore::new(dir.0.join("store")));
        let publisher = Arc::new(Publisher::new(signer.key(), source.clone()));
        Self {
            dir,
            signer,
            source,
            store,
            publisher,
        }
    }

    fn root(&self) -> PathBuf {
        self.dir.0.join("store")
    }

    async fn refresh_with(&self, bytes: Vec<u8>) -> Result<(), SceneryError> {
        self.source.answer(LIST_URL, vec![Step::Bytes(bytes)]);
        self.refresh().await
    }

    async fn refresh(&self) -> Result<(), SceneryError> {
        self.store.refresh_list(&self.publisher).await
    }

    async fn status(&self) -> SceneryStatus {
        let key = Some(self.publisher.key());
        self.store.status(key).await.expect("status")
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
        let card = airport.card.iter().map(|content| ("card.webp", content));
        let files = airport.files.iter().map(|(name, content)| (*name, content));
        for (name, content) in files.chain(card) {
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
        file_url("KSFO", minor(1), "tower.glb"),
        "https://github.com/leftos/towercab-3d-scenery/releases/download/KSFO-v1.1.0/tower.glb"
    );
}

#[derive(serde::Deserialize)]
struct VersionCases {
    allowed: Vec<String>,
    refused: Vec<String>,
    /// Lowest first.
    ordered: Vec<String>,
}

/// The table is the one the publisher's tests read too.
#[test]
fn versions_are_read_and_ordered_as_the_publisher_does() {
    let cases: VersionCases =
        serde_json::from_str(include_str!("fixtures/versions.json")).expect("cases");
    assert!(!cases.allowed.is_empty() && !cases.refused.is_empty() && cases.ordered.len() > 1);
    let parse = |text: &String| text.parse::<SceneryVersion>();
    for text in &cases.allowed {
        let version = parse(text).expect(text);
        assert_eq!(version.to_string(), *text);
        let json = serde_json::to_value(version).expect("serialise");
        assert_eq!(json, serde_json::json!(text));
        assert_eq!(serde_json::from_value(json).ok(), Some(version));
    }
    for text in &cases.refused {
        assert!(parse(text).is_err(), "{text:?}");
        let read = serde_json::from_value::<SceneryVersion>(serde_json::json!(text));
        assert!(read.is_err(), "{text:?} in JSON");
    }
    let ordered: Vec<_> = cases
        .ordered
        .iter()
        .map(|text| parse(text).expect(text))
        .collect();
    for pair in ordered.windows(2) {
        assert!(pair[0] < pair[1], "{} is not below {}", pair[0], pair[1]);
    }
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
    assert_eq!(fixture.refresh().await, Err(SceneryError::Untrusted));
}

#[tokio::test]
async fn a_list_that_breaks_off_is_a_server_error() {
    let fixture = Fixture::new("list-offline");
    let saved = fixture.list(12, &[]).await;
    let newer = fixture.signer.sign(&list_json(13, &[]).to_string());
    fixture
        .source
        .answer(LIST_URL, vec![Step::Bytes(newer), Step::Fail]);
    assert_eq!(fixture.refresh().await, Err(SceneryError::Unavailable));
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
    for version in ["", "9", "1.9", "1.9.0.0", "v1.9.0", "01.9.0", "1.9.0-beta"] {
        let refused = parse_changed(|list| list["airports"][0]["version"] = version.into());
        assert!(
            refused.unwrap_err().contains("not a version"),
            "{version:?}"
        );
    }
    let twice = parse_changed(|list| {
        let airport = list["airports"][0].clone();
        list["airports"].as_array_mut().unwrap().push(airport);
    });
    assert!(twice.unwrap_err().contains("listed twice"));
}

#[test]
fn a_list_with_the_dev_copys_version_is_refused() {
    let refused = parse_changed(|list| list["airports"][0]["version"] = "0.0.0".into());
    assert!(refused.unwrap_err().contains("never published"));
}

#[test]
fn a_list_without_a_version_is_refused() {
    let refused = parse_changed(|list| {
        let airport = list["airports"][0].as_object_mut().unwrap();
        airport.remove("version");
    });
    assert!(refused.unwrap_err().contains("missing field `version`"));
}

#[tokio::test]
async fn a_malformed_version_refuses_the_whole_list_and_the_saved_one_stays() {
    let fixture = Fixture::new("list-bad-version");
    let (listed, other) = (published("KSFO", 9), published("KOAK", 8));
    let saved = fixture.list(12, &[listed.clone(), other.clone()]).await;
    let mut json = list_json(13, &[published("KSFO", 10), other]);
    json["airports"][1]["version"] = "1.8".into();
    let malformed = fixture.signer.sign(&json.to_string());
    assert_eq!(
        fixture.refresh_with(malformed).await,
        Err(SceneryError::Untrusted)
    );
    assert_eq!(fixture.saved_list(), Some(saved));
    let status = fixture.status().await.airports;
    assert_eq!(status[1].listed_version, Some(minor(9)));
    assert_eq!(fixture.install("KSFO").await, Ok(()));
    fixture.assert_whole(&listed);
    assert_eq!(fixture.remove("KSFO").await, Ok(()));
    assert_eq!(fixture.installed("KSFO"), None);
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
    for version in ["0.0.1", "13.0.0", "9999.9999.9999"] {
        assert!(
            parse_changed(|list| list["airports"][0]["version"] = version.into()).is_ok(),
            "{version}"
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

#[test]
fn a_list_with_format_zero_is_refused() {
    let refused = parse_changed(|list| list["airports"][0]["format"] = 0.into());
    assert!(refused.unwrap_err().contains("format 0"));
    let missing = parse_changed(|list| {
        list["airports"][0]
            .as_object_mut()
            .unwrap()
            .remove("format");
    });
    assert!(missing.unwrap_err().contains("missing field"));
}

#[test]
fn a_second_refresh_fetches_only_after_the_first_has_saved() {
    run_in_turn(async {
        let fixture = Fixture::new("list-two-refreshes");
        let list = |release| fixture.signer.sign(&list_json(release, &[]).to_string());
        let (reached, is_reached) = oneshot::channel();
        let (go_on, may_go_on) = oneshot::channel();
        let first_list = list(12);
        let steps = vec![
            Step::Park(reached, may_go_on),
            Step::Bytes(first_list.clone()),
        ];
        fixture.source.answer(LIST_URL, steps);
        let refresh = || {
            let (store, publisher) = (fixture.store.clone(), fixture.publisher.clone());
            tokio::spawn(async move { store.refresh_list(&publisher).await })
        };
        let mut first = refresh();
        until_parked(&mut first, is_reached).await;
        fixture.source.answer(LIST_URL, vec![Step::Bytes(list(13))]);
        let saved = Arc::new(SyncMutex::new(None));
        let (seen, saved_file) = (saved.clone(), fixture.root().join("list.txt"));
        fixture.source.on_fetch(LIST_URL, move || {
            *seen.lock().unwrap() = fs::read(saved_file).ok();
        });
        let second = refresh();
        settle().await;
        assert_eq!(fixture.source.fetched(), [LIST_URL], "it did not wait");
        go_on.send(()).expect("the first refresh waits");
        assert_eq!(first.await.expect("first task"), Ok(()));
        assert_eq!(second.await.expect("second task"), Ok(()));
        assert_eq!(*saved.lock().unwrap(), Some(first_list));
        assert_eq!(fixture.saved_release(), Some(13));
    });
}

/// Only the paused clock moves: it jumps ahead whenever everything waits.
#[tokio::test(start_paused = true)]
async fn the_list_fetch_ends_after_thirty_seconds() {
    let fixture = Fixture::new("list-slow");
    let (reached, _is_reached) = oneshot::channel();
    let (_go_on, may_go_on) = oneshot::channel();
    let steps = vec![Step::Bytes(vec![b'a']), Step::Park(reached, may_go_on)];
    fixture.source.answer(LIST_URL, steps);
    let mut refresh = std::pin::pin!(fixture.refresh());
    let early = tokio::time::timeout(Duration::from_secs(29), &mut refresh).await;
    assert!(early.is_err(), "the limit came early: {early:?}");
    let ended = tokio::time::timeout(Duration::from_secs(2), &mut refresh).await;
    assert_eq!(
        ended.expect("the fetch has a limit"),
        Err(SceneryError::Unavailable)
    );
    assert_eq!(fixture.saved_list(), None);
}

// ----- Cards -----

impl Fixture {
    async fn card(&self, code: &str) -> Result<PathBuf, SceneryError> {
        self.store.card(&self.publisher, code).await
    }

    fn card_path(&self, airport: &Published) -> PathBuf {
        let sha256 = sha256(airport.card.as_ref().expect("a published card"));
        let name = format!("{}-{sha256}.webp", airport.code);
        self.root().join("cards").join(name)
    }

    /// The sweep of an app start that knows the publisher's key.
    fn sweep_with_key(&self) {
        sweep(&self.root(), Some(self.publisher.key()));
    }

    /// Everything in the cards folder, by path.
    fn cards(&self) -> Vec<PathBuf> {
        tree(&self.root().join("cards")).into_keys().collect()
    }
}

#[tokio::test]
async fn a_card_is_fetched_once_and_then_read_from_disk() {
    let fixture = Fixture::new("card-once");
    let airport = published_with_card("KSFO", 9, "a picture");
    fixture.list(12, slice::from_ref(&airport)).await;
    assert!(fixture.status().await.airports[0].has_card);
    fixture.clear_fetched();
    let path = fixture.card_path(&airport);
    assert_eq!(fixture.card("KSFO").await, Ok(path.clone()));
    assert_eq!(fixture.source.fetched(), [airport.url("card.webp")]);
    assert_eq!(fs::read(&path).unwrap(), b"a picture");
    // The source answers each address once, so another fetch would fail.
    assert_eq!(fixture.card("KSFO").await, Ok(path.clone()));
    assert_eq!(fixture.source.fetched(), [airport.url("card.webp")]);
    assert_eq!(fixture.cards(), [path]);
}

#[tokio::test]
async fn a_card_that_differs_from_the_list_is_damaged_and_leaves_no_file() {
    let fixture = Fixture::new("card-damaged");
    let airport = published_with_card("KSFO", 9, "a picture");
    fixture.list(12, slice::from_ref(&airport)).await;
    let bodies = [
        ("another hash", vec![Step::Bytes(b"b picture".to_vec())]),
        ("too short", vec![Step::Bytes(b"a pictur".to_vec())]),
        // Reading on after the listed size would end in the failure instead.
        (
            "too long",
            vec![
                Step::Bytes(b"a picture".to_vec()),
                Step::Bytes(b"s".to_vec()),
                Step::Fail,
            ],
        ),
    ];
    for (what, body) in bodies {
        fixture.source.answer(airport.url("card.webp"), body);
        let refused = fixture.card("KSFO").await;
        assert_eq!(refused, Err(SceneryError::Damaged), "{what}");
        assert_eq!(fixture.cards(), Vec::<PathBuf>::new(), "{what}");
    }
    assert_eq!(fixture.card("KSFO").await, Err(SceneryError::Unavailable));
    fixture.offer(&airport);
    assert_eq!(fixture.card("KSFO").await, Ok(fixture.card_path(&airport)));
}

#[tokio::test]
async fn a_card_the_new_list_does_not_name_stays_until_the_next_start() {
    let fixture = Fixture::new("card-old");
    let old = published_with_card("KSFO", 9, "old picture");
    let kept = published_with_card("KOAK", 8, "kept picture");
    fixture.list(12, &[old.clone(), kept.clone()]).await;
    let old_path = fixture.card("KSFO").await.expect("old card");
    let kept_path = fixture.card("KOAK").await.expect("kept card");
    let new = published_with_card("KSFO", 10, "new picture");
    fixture.list(13, &[new.clone(), kept]).await;
    assert_eq!(fs::read(&old_path).unwrap(), b"old picture");
    let new_path = fixture.card("KSFO").await.expect("new card");
    assert_eq!(new_path, fixture.card_path(&new));
    assert!(old_path.exists(), "a new card replaced the old file");
    let part = fixture.root().join("cards").join("KSJC.webp.part");
    fs::write(&part, "half").unwrap();

    fixture.sweep_with_key();
    let mut listed = [kept_path, new_path];
    listed.sort();
    assert_eq!(fixture.cards(), listed);
}

#[tokio::test]
async fn a_start_without_a_list_it_can_read_and_trust_keeps_every_card() {
    let fixture = Fixture::new("card-no-list");
    let airport = published_with_card("KSFO", 9, "a picture");
    fixture.list(12, slice::from_ref(&airport)).await;
    let listed = fixture.card("KSFO").await.expect("card");
    let unlisted = fixture.root().join("cards").join("KOAK-old.webp");
    fs::write(&unlisted, "an old picture").unwrap();
    let both = [unlisted, listed];

    sweep(&fixture.root(), None);
    assert_eq!(fixture.cards(), both, "without a key");
    damage_saved_list(&fixture);
    fixture.sweep_with_key();
    assert_eq!(fixture.cards(), both, "with a damaged list");
    let list = fixture.root().join("list.txt");
    fs::remove_file(&list).unwrap();
    fixture.sweep_with_key();
    assert_eq!(fixture.cards(), both, "without a list");
    fs::create_dir(&list).unwrap();
    fixture.sweep_with_key();
    assert_eq!(fixture.cards(), both, "with an unreadable list");
}

#[tokio::test]
async fn a_card_that_cannot_be_deleted_does_not_stop_the_sweep() {
    let fixture = Fixture::new("card-held");
    fixture
        .list(12, &[published_with_card("KSFO", 9, "a picture")])
        .await;
    let listed = fixture.card("KSFO").await.expect("card");
    let cards = fixture.root().join("cards");
    let (held_card, free_card) = (cards.join("KDEN-old.webp"), cards.join("KOAK-old.webp"));
    for card in [&held_card, &free_card] {
        fs::write(card, "an old picture").unwrap();
    }
    let unfinished = fixture.place("KOAK", 8, false);
    let held = Undeletable::new(&held_card);
    fixture.sweep_with_key();
    assert!(held_card.exists() && listed.exists());
    // On Unix the whole folder is held.
    assert_eq!(free_card.exists(), cfg!(unix));
    assert!(!unfinished.exists(), "the sweep stopped at the card");
    drop(held);
    fixture.sweep_with_key();
    assert_eq!(fixture.cards(), [listed]);
}

#[test]
fn two_calls_at_once_for_a_card_both_answer_and_leave_one_file() {
    run_in_turn(async {
        let fixture = Fixture::new("card-two-calls");
        let airport = published_with_card("KSFO", 9, "a picture");
        fixture.list(12, slice::from_ref(&airport)).await;
        fixture.clear_fetched();
        let (reached, is_reached) = oneshot::channel();
        let (go_on, may_go_on) = oneshot::channel();
        let steps = vec![
            Step::Park(reached, may_go_on),
            Step::Bytes(b"a picture".to_vec()),
        ];
        fixture.source.answer(airport.url("card.webp"), steps);
        let call = || {
            let (store, publisher) = (fixture.store.clone(), fixture.publisher.clone());
            tokio::spawn(async move { store.card(&publisher, "KSFO").await })
        };
        let mut first = call();
        until_parked(&mut first, is_reached).await;
        let second = call();
        settle().await;
        go_on.send(()).expect("the first call waits");
        let path = fixture.card_path(&airport);
        assert_eq!(first.await.expect("first task"), Ok(path.clone()));
        assert_eq!(second.await.expect("second task"), Ok(path.clone()));
        assert_eq!(fixture.source.fetched(), [airport.url("card.webp")]);
        assert_eq!(fixture.cards(), [path]);
    });
}

#[tokio::test]
async fn a_card_of_what_is_no_airport_code_is_refused() {
    let fixture = Fixture::new("card-bad-code");
    fixture
        .list(12, &[published_with_card("KSFO", 9, "a picture")])
        .await;
    fixture.clear_fetched();
    let before = tree(&fixture.root());
    for code in ["", "ksfo", "KSFOX", "../K", "..", "K/O", "CON", "KOAK"] {
        let refused = fixture.card(code).await;
        assert_eq!(refused, Err(SceneryError::NotListed), "{code:?}");
    }
    assert_eq!(fixture.source.fetched(), Vec::<String>::new());
    assert_eq!(tree(&fixture.root()), before);
}

#[tokio::test]
async fn an_airport_without_a_good_card_has_none_and_the_list_is_read_as_before() {
    let sha256 = "a".repeat(64);
    let cards = [
        None,
        Some(serde_json::json!(null)),
        Some(serde_json::json!("card.webp")),
        Some(serde_json::json!({ "size": 5 })),
        Some(serde_json::json!({ "size": -5, "sha256": sha256 })),
        Some(serde_json::json!({ "size": 0, "sha256": sha256 })),
        Some(serde_json::json!({ "size": 150 * 1024 + 1, "sha256": sha256 })),
        Some(serde_json::json!({ "size": 5, "sha256": "../a" })),
        Some(serde_json::json!({ "size": 5, "sha256": "A".repeat(64) })),
    ];
    for card in cards {
        let fixture = Fixture::new("card-none");
        let airport = published("KSFO", 9);
        let mut json = list_json(12, slice::from_ref(&airport));
        if let Some(card) = &card {
            json["airports"][0]["card"] = card.clone();
        }
        let bytes = fixture.signer.sign(&json.to_string());
        assert_eq!(fixture.refresh_with(bytes).await, Ok(()), "{card:?}");
        let status = fixture.status().await.airports;
        assert!(!status[0].has_card, "{card:?}");
        assert_eq!(status[0].listed_size, Some(airport.size()));
        let refused = fixture.card("KSFO").await;
        assert_eq!(refused, Err(SceneryError::NotListed), "{card:?}");
        fixture.offer(&airport);
        assert_eq!(fixture.install("KSFO").await, Ok(()));
        fixture.assert_whole(&airport);
    }
    let at_the_limit = parse_changed(|list| {
        let card = serde_json::json!({ "size": 150 * 1024, "sha256": sha256 });
        list["airports"][0]["card"] = card;
    });
    assert!(at_the_limit.unwrap().airports[0].card.is_some());
}

#[tokio::test]
async fn an_airport_carries_the_cab_the_list_gives_it() {
    let sixty = "a".repeat(60);
    let cabs = [
        (None, serde_json::json!(null)),
        (Some(serde_json::json!(null)), serde_json::json!(null)),
        (
            Some(serde_json::json!({})),
            serde_json::json!({ "author": null }),
        ),
        (
            Some(serde_json::json!({ "author": "DN" })),
            serde_json::json!({ "author": "DN" }),
        ),
        (
            Some(serde_json::json!({ "author": " DN " })),
            serde_json::json!({ "author": "DN" }),
        ),
        (
            Some(serde_json::json!({ "author": sixty })),
            serde_json::json!({ "author": sixty }),
        ),
        (
            Some(serde_json::json!({ "author": "\u{FEFF}DN\u{FEFF}" })),
            serde_json::json!({ "author": "DN" }),
        ),
        (
            Some(serde_json::json!({ "author": "\u{85}DN" })),
            serde_json::json!({ "author": "\u{85}DN" }),
        ),
        (
            Some(serde_json::json!({ "author": "\u{FEFF}" })),
            serde_json::json!(null),
        ),
        (Some(serde_json::json!("DN")), serde_json::json!(null)),
        (Some(serde_json::json!(["DN"])), serde_json::json!(null)),
        (
            Some(serde_json::json!({ "author": null })),
            serde_json::json!(null),
        ),
        (
            Some(serde_json::json!({ "author": 5 })),
            serde_json::json!(null),
        ),
        (
            Some(serde_json::json!({ "author": "" })),
            serde_json::json!(null),
        ),
        (
            Some(serde_json::json!({ "author": "   " })),
            serde_json::json!(null),
        ),
        (
            Some(serde_json::json!({ "author": "a\nb" })),
            serde_json::json!(null),
        ),
        (
            Some(serde_json::json!({ "author": "a".repeat(61) })),
            serde_json::json!(null),
        ),
    ];
    for (cab, expected) in cabs {
        let fixture = Fixture::new("cab");
        let airport = published("KSFO", 9);
        let mut json = list_json(12, slice::from_ref(&airport));
        if let Some(cab) = &cab {
            json["airports"][0]["cab"] = cab.clone();
        }
        let bytes = fixture.signer.sign(&json.to_string());
        assert_eq!(fixture.refresh_with(bytes).await, Ok(()), "{cab:?}");
        let status = fixture.status().await.airports;
        assert_eq!(status[0].listed_size, Some(airport.size()), "{cab:?}");
        let row = serde_json::to_value(&status[0]).expect("status");
        assert_eq!(row.get("cab"), Some(&expected), "{cab:?}");
    }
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
        self.airport(airport.code).join(airport.version.to_string())
    }

    async fn install(&self, code: &str) -> Result<(), SceneryError> {
        let cancel = Cancel::default();
        let installed = self.store.install(&self.publisher, code, &cancel, |_| {});
        installed.await.map(|_| ())
    }

    async fn remove(&self, code: &str) -> Result<(), SceneryError> {
        self.store.remove(code).await.map(|_| ())
    }

    /// The installed version of an airport, as the app finds it: from the folder alone.
    fn installed(&self, code: &str) -> Option<InstalledScenery> {
        let installed = installed_all(&self.root()).expect("store is read");
        let mut of_airport = installed.into_iter().filter(|(found, _)| found == code);
        of_airport.next().map(|(_, installed)| installed)
    }

    fn installed_version(&self, code: &str) -> Option<SceneryVersion> {
        self.installed(code).map(|installed| installed.version)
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
        self.spawn_cancellable(code, &Cancel::default())
    }

    fn spawn_cancellable(
        &self,
        code: &'static str,
        cancel: &Cancel,
    ) -> tokio::task::JoinHandle<Result<(), SceneryError>> {
        let (store, publisher) = (self.store.clone(), self.publisher.clone());
        let cancel = cancel.clone();
        tokio::spawn(async move {
            let installed = store.install(&publisher, code, &cancel, |_| {});
            installed.await.map(|_| ())
        })
    }

    /// `park`, once half of the file has arrived.
    fn trickle(
        &self,
        airport: &Published,
        name: &str,
    ) -> (oneshot::Receiver<()>, oneshot::Sender<()>) {
        let (reached, is_reached) = oneshot::channel();
        let (go_on, may_go_on) = oneshot::channel();
        let content = airport.content(name);
        let (head, tail) = content.split_at(content.len() / 2);
        let steps = vec![
            Step::Bytes(head.to_vec()),
            Step::Park(reached, may_go_on),
            Step::Bytes(tail.to_vec()),
        ];
        self.source.answer(airport.url(name), steps);
        (is_reached, go_on)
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
        .enable_time()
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
        version: minor(9),
        folder: fixture.version(&airport),
    };
    assert_eq!(fixture.installed("KSFO"), Some(installed));
}

/// Writes a complete hand-placed version in folder `version` of `code`, with the dev store script's
/// marker beside the manifest.
fn place_dev_store_version(fixture: &Fixture, code: &str, version: &str) -> PathBuf {
    let folder = fixture.airport(code).join(version);
    std::fs::create_dir_all(&folder).expect("version folder");
    let manifest = format!(
        r#"{{"type":"scenery","airport":"{code}","models":[{{"id":"tower","modelFile":"tower.glb"}}]}}"#
    );
    std::fs::write(folder.join("manifest.json"), manifest).expect("manifest");
    std::fs::write(folder.join("tower.glb"), b"hand-placed tower").expect("model");
    let marker = format!(
        "placed here by scripts/scenery/dev-store.ts; remove it with: node scripts/scenery/dev-store.ts remove {code}\n"
    );
    std::fs::write(folder.join("placed-by-dev-store.txt"), marker).expect("marker");
    folder
}

#[tokio::test]
async fn dev_store_version_with_its_marker_is_read_as_installed() {
    let fixture = Fixture::new("dev-store-marker");
    let folder = place_dev_store_version(&fixture, "KSFO", "0.0.0");
    assert_eq!(
        fixture.installed("KSFO"),
        Some(InstalledScenery {
            version: SceneryVersion::DEV_COPY,
            folder,
        })
    );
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
    assert_eq!(fixture.installed_version("KSFO"), Some(minor(10)));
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
    assert_eq!(fixture.installed_version("KSFO"), Some(minor(9)));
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
    assert_eq!(fixture.installed_version("KSFO"), None);
    assert_eq!(fixture.install("KSFO").await, Ok(()));
    fixture.assert_whole(&airport);
}

#[tokio::test]
async fn install_keeps_a_version_newer_than_the_list() {
    let fixture = Fixture::new("install-newer");
    fixture.list(12, &[published("KSFO", 9)]).await;
    let folder = fixture.airport("KSFO").join("1.11.0");
    fs::create_dir_all(&folder).unwrap();
    fs::write(folder.join("manifest.json"), "{}").unwrap();
    let before = tree(&fixture.root());
    fixture.clear_fetched();
    assert_eq!(fixture.install("KSFO").await, Ok(()));
    assert_eq!(fixture.source.fetched(), Vec::<String>::new());
    assert_eq!(tree(&fixture.root()), before);
    assert_eq!(fixture.installed_version("KSFO"), Some(minor(11)));
}

#[tokio::test]
async fn a_lower_listed_version_is_no_update_and_fetches_nothing() {
    let fixture = Fixture::new("install-lower");
    fixture.list(12, &[published("KSFO", 9)]).await;
    let installed = fixture.place("KSFO", 10, true);
    let before = tree(&fixture.root());
    fixture.clear_fetched();
    let status = fixture.status().await.airports;
    assert_eq!(
        (status[0].installed_version, status[0].listed_version),
        (Some(minor(10)), Some(minor(9)))
    );
    assert!(!status[0].update_available);
    assert_eq!(fixture.install("KSFO").await, Ok(()));
    assert_eq!(fixture.source.fetched(), Vec::<String>::new());
    assert_eq!(tree(&fixture.root()), before);
    assert_eq!(
        fixture.installed("KSFO").map(|found| found.folder),
        Some(installed)
    );
}

#[tokio::test]
async fn after_a_removal_the_listed_version_can_be_installed() {
    for installed in [9, 10] {
        let fixture = Fixture::new("install-after-remove");
        let listed = published("KSFO", 9);
        fixture.list(12, slice::from_ref(&listed)).await;
        fixture.place("KSFO", installed, true);
        assert_eq!(fixture.remove("KSFO").await, Ok(()));
        assert_eq!(fixture.install("KSFO").await, Ok(()));
        assert_eq!(fixture.installed_version("KSFO"), Some(minor(9)));
        fixture.assert_whole(&listed);
    }
}

#[tokio::test]
async fn a_dev_copy_is_offered_the_listed_version() {
    let fixture = Fixture::new("dev-copy-update");
    let listed = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&listed)).await;
    let copy = place_dev_store_version(&fixture, "KSFO", "0.0.0");
    let status = fixture.status().await.airports;
    assert_eq!(status[0].installed_version, Some(SceneryVersion::DEV_COPY));
    assert!(status[0].update_available);
    assert_eq!(fixture.install("KSFO").await, Ok(()));
    assert_eq!(fixture.installed_version("KSFO"), Some(minor(9)));
    assert!(copy.exists(), "the copy went before the sweep");
    sweep(&fixture.root(), None);
    assert!(!copy.exists());
    fixture.assert_whole(&listed);
}

#[tokio::test]
async fn a_dev_copy_can_be_removed() {
    let fixture = Fixture::new("dev-copy-remove");
    place_dev_store_version(&fixture, "KSFO", "0.0.0");
    assert_eq!(fixture.store.remove("KSFO").await, Ok(true));
    assert!(!fixture.airport("KSFO").exists());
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
async fn an_airport_of_a_newer_format_is_not_installed() {
    let fixture = Fixture::new("install-newer-format");
    let mut newer = published("KSFO", 9);
    newer.format = 2;
    // A file type and a size this app knows nothing of.
    newer.files.push(("tower.ktx3", Vec::new()));
    let current = published("KOAK", 8);
    fixture.list(12, &[newer.clone(), current.clone()]).await;
    let before = tree(&fixture.root());
    fixture.clear_fetched();
    assert_eq!(
        fixture.install("KSFO").await,
        Err(SceneryError::NeedsNewerApp)
    );
    assert_eq!(fixture.source.fetched(), Vec::<String>::new());
    assert_eq!(tree(&fixture.root()), before);
    assert_eq!(fixture.install("KOAK").await, Ok(()));
    fixture.assert_whole(&current);
}

#[tokio::test]
async fn a_newer_format_with_other_file_entries_leaves_the_list_usable() {
    let mut newer = published("KSFO", 9);
    newer.format = 2;
    let current = published("KOAK", 8);
    // `1e999` is a number no Rust type holds.
    let entries = [
        Some(r#"["tower.ktx3"]"#),
        Some(r#"[{ "name": "tower.glb", "size": 5 }]"#),
        Some("1e999"),
        None,
    ];
    for files in entries {
        let fixture = Fixture::new("list-newer-files");
        let mut json = list_json(12, &[newer.clone(), current.clone()]);
        let airport = json["airports"][0].as_object_mut().unwrap();
        airport.remove("files");
        if files.is_some() {
            airport.insert("files".to_string(), "PLACE".into());
        }
        let json = json.to_string().replace(r#""PLACE""#, files.unwrap_or(""));
        let bytes = fixture.signer.sign(&json);
        assert_eq!(
            fixture.refresh_with(bytes.clone()).await,
            Ok(()),
            "{files:?}"
        );
        assert_eq!(fixture.saved_list(), Some(bytes));
        fixture.offer(&current);
        assert_eq!(fixture.install("KOAK").await, Ok(()));
        fixture.assert_whole(&current);
        assert_eq!(
            fixture.install("KSFO").await,
            Err(SceneryError::NeedsNewerApp)
        );
        let status = fixture.status().await.airports;
        assert_eq!(status[0].listed_size, Some(current.size()));
        assert_eq!(status[1].listed_version, Some(minor(9)));
        assert_eq!(status[1].listed_size, None, "a size nobody read");
    }
}

#[test]
fn what_the_app_needs_of_a_newer_format_stays_strict() {
    let refuse = |field: &str, value: serde_json::Value, reason: &str| {
        let refused = parse_changed(|list| {
            list["airports"][0]["format"] = 2.into();
            list["airports"][0][field] = value;
        });
        let refused = refused.expect_err(field);
        assert!(refused.contains(reason), "{refused}");
    };
    refuse("code", "ksfo".into(), "not an airport code");
    refuse("version", "1.9".into(), "not a version");
    refuse("version", "0.0.0".into(), "never published");
    refuse("version", 9.into(), "invalid type");
    refuse("name", 5.into(), "invalid type");
    refuse("format", 0.into(), "format 0");
    let strict = parse_changed(|list| list["airports"][0]["files"] = serde_json::json!(["x"]));
    assert!(strict.unwrap_err().contains("invalid type"));
}

#[tokio::test]
async fn a_newer_format_of_the_installed_version_is_refused() {
    let fixture = Fixture::new("install-newer-equal");
    let mut newer = published("KSFO", 9);
    newer.format = 2;
    fixture.list(12, slice::from_ref(&newer)).await;
    fixture.place("KSFO", 9, true);
    assert_eq!(
        fixture.install("KSFO").await,
        Err(SceneryError::NeedsNewerApp)
    );
}

#[tokio::test]
async fn a_newer_format_is_no_update() {
    let fixture = Fixture::new("status-newer-format");
    let mut newer = published("KSFO", 9);
    newer.format = 2;
    fixture.list(12, slice::from_ref(&newer)).await;
    fixture.place("KSFO", 8, true);
    let status = fixture.status().await.airports;
    assert_eq!(
        (status[0].installed_version, status[0].listed_version),
        (Some(minor(8)), Some(minor(9)))
    );
    assert!(status[0].needs_newer_app && !status[0].update_available);
}

#[tokio::test]
async fn an_airport_of_a_newer_format_can_be_removed() {
    let fixture = Fixture::new("remove-newer-format");
    let mut newer = published("KSFO", 9);
    newer.format = 2;
    fixture.list(12, slice::from_ref(&newer)).await;
    fixture.place("KSFO", 8, true);
    assert_eq!(fixture.remove("KSFO").await, Ok(()));
    assert!(!fixture.airport("KSFO").exists());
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
    assert_eq!(fixture.installed_version("KSFO"), None);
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
    assert_eq!(fixture.installed_version("KSFO"), None);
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
        assert_eq!(fixture.installed_version("KOAK"), Some(minor(13)));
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
    assert_eq!(fixture.installed_version("KSFO"), None);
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

/// Cancels an install that waits for something, and asserts that it ends without it.
async fn assert_cancelled(
    install: tokio::task::JoinHandle<Result<(), SceneryError>>,
    cancel: &Cancel,
) {
    cancel.cancel();
    settle().await;
    assert!(install.is_finished(), "the cancel was not heard");
    assert_eq!(
        install.await.expect("install task"),
        Err(SceneryError::Cancelled)
    );
}

#[test]
fn cancel_while_bytes_trickle_leaves_nothing() {
    run_in_turn(async {
        for name in ["tower.glb", "gates.glb", "manifest.json"] {
            let fixture = Fixture::new("cancel-trickle");
            let airport = published("KSFO", 9);
            fixture.list(12, slice::from_ref(&airport)).await;
            let (reached, _go_on) = fixture.trickle(&airport, name);
            let cancel = Cancel::default();
            let mut install = fixture.spawn_cancellable("KSFO", &cancel);
            until_parked(&mut install, reached).await;
            assert_cancelled(install, &cancel).await;
            assert!(!fixture.version(&airport).exists(), "{name}");
            assert_eq!(fixture.installed_version("KSFO"), None);
        }
    });
}

#[test]
fn cancel_while_queued_leaves_the_queue_at_once() {
    run_in_turn(async {
        let fixture = Fixture::new("cancel-queued");
        let (first, second) = (published("KSFO", 9), published("KOAK", 8));
        fixture.list(12, &[first.clone(), second.clone()]).await;
        let (reached, go_on) = fixture.park(&first, "tower.glb");
        let mut first_install = fixture.spawn_install("KSFO");
        until_parked(&mut first_install, reached).await;
        fixture.clear_fetched();
        let cancel = Cancel::default();
        let queued = fixture.spawn_cancellable("KOAK", &cancel);
        settle().await;
        assert_cancelled(queued, &cancel).await;
        assert_eq!(fixture.source.fetched(), Vec::<String>::new());
        assert!(!fixture.airport("KOAK").exists());
        go_on.send(()).expect("first install waits");
        assert_eq!(first_install.await.expect("first task"), Ok(()));
        fixture.assert_whole(&first);

        // The same for one that waits for its airport.
        let airport = Held::take(&fixture.store.airport_lock("KOAK")).await;
        let cancel = Cancel::default();
        let queued = fixture.spawn_cancellable("KOAK", &cancel);
        settle().await;
        assert_cancelled(queued, &cancel).await;
        drop(airport);
        assert_eq!(fixture.install("KOAK").await, Ok(()));
        fixture.assert_whole(&second);
    });
}

#[test]
fn cancel_keeps_the_version_that_was_installed() {
    run_in_turn(async {
        let fixture = Fixture::new("cancel-update");
        let (older, newer) = (published("KSFO", 9), published("KSFO", 10));
        fixture.list(12, slice::from_ref(&older)).await;
        fixture.install("KSFO").await.unwrap();
        fixture.list(13, slice::from_ref(&newer)).await;
        let (reached, _go_on) = fixture.trickle(&newer, "gates.glb");
        let cancel = Cancel::default();
        let mut install = fixture.spawn_cancellable("KSFO", &cancel);
        until_parked(&mut install, reached).await;
        assert_cancelled(install, &cancel).await;
        assert!(!fixture.version(&newer).exists());
        assert_eq!(fixture.installed_version("KSFO"), Some(minor(9)));
        fixture.assert_whole(&older);
    });
}

#[tokio::test]
async fn cancel_after_the_rename_reports_installed() {
    let fixture = Fixture::new("cancel-rename");
    let airport = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&airport)).await;
    // With all bytes there, only the check before the rename is left to hear it.
    let cancel = Cancel::default();
    let late = cancel.clone();
    let steps = vec![
        Step::Bytes(airport.content("manifest.json")),
        Step::Do(Box::new(move || late.cancel())),
    ];
    fixture.source.answer(airport.url("manifest.json"), steps);
    let install = fixture.spawn_cancellable("KSFO", &cancel);
    assert_eq!(
        install.await.expect("install task"),
        Err(SceneryError::Cancelled)
    );
    assert!(!fixture.version(&airport).exists());

    fixture.offer(&airport);
    let cancel = Cancel::default();
    let too_late = cancel.clone();
    fixture.store.after_rename.set(move || too_late.cancel());
    let install = fixture.spawn_cancellable("KSFO", &cancel);
    assert_eq!(install.await.expect("install task"), Ok(()));
    assert!(cancel.is_cancelled(), "the hook did not run");
    fixture.assert_whole(&airport);
}

#[tokio::test]
async fn progress_ends_at_the_total() {
    let fixture = Fixture::new("install-progress");
    let airport = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&airport)).await;
    let mut reports = Vec::new();
    fixture
        .store
        .install(&fixture.publisher, "KSFO", &Cancel::default(), |progress| {
            reports.push(progress)
        })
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
    fixture.clear_fetched();
    let store = SceneryStore::new(fixture.root());
    assert_eq!(
        fixture.installed("KSFO").map(|installed| installed.folder),
        Some(fixture.version(&airport))
    );
    let status = store.status(None).await.expect("status").airports;
    assert_eq!(status.len(), 1);
    assert_eq!(
        (status[0].name.as_str(), status[0].installed_version),
        ("KSFO", Some(minor(9)))
    );
    assert_eq!(fixture.source.fetched(), Vec::<String>::new());
}

#[tokio::test]
async fn only_airport_codes_and_versions_are_looked_up() {
    let fixture = Fixture::new("installed-names");
    for folder in [
        "files/KSFO/+1.9.0",
        "files/KSFO/1.09.0",
        "files/KSFO/9",
        "files/KSFO/1.9",
        "files/KSFO/1.9.0.0",
        "files/KSFO/10000.0.0",
        "files/KSFO/x",
        "KSFO/1.9.0",
    ] {
        let folder = fixture.root().join(folder);
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("manifest.json"), "{}").unwrap();
    }
    assert_eq!(fixture.installed("KSFO"), None);
    assert_eq!(fixture.installed("../KSFO"), None);
    let highest = fixture.airport("KSFO").join("9999.9999.9999");
    fs::create_dir_all(&highest).unwrap();
    fs::write(highest.join("manifest.json"), "{}").unwrap();
    let highest = "9999.9999.9999".parse().expect("version");
    assert_eq!(fixture.installed_version("KSFO"), Some(highest));
}

#[tokio::test]
async fn status_joins_the_list_and_the_disk() {
    let fixture = Fixture::new("status");
    let (update, current) = (published("KSFO", 10), published("KOAK", 8));
    fixture
        .list(12, &[update.clone(), current.clone(), published("KSJC", 1)])
        .await;
    fixture.install("KOAK").await.unwrap();
    for folder in ["KSFO/1.9.0", "KLAX/1.4.0"] {
        let folder = fixture.airport(folder);
        fs::create_dir_all(&folder).unwrap();
        fs::write(folder.join("manifest.json"), "{}").unwrap();
    }
    fs::create_dir_all(fixture.airport("KSEA/1.3.0")).unwrap();
    fs::create_dir_all(fixture.airport("notes")).unwrap();

    let status = fixture.status().await.airports;
    let rows: Vec<_> = status
        .iter()
        .map(|row| {
            (
                row.code.as_str(),
                row.name.as_str(),
                row.installed_version,
                row.listed_version,
                row.update_available,
            )
        })
        .collect();
    let expected = [
        ("KLAX", "KLAX", Some(minor(4)), None, false),
        (
            "KOAK",
            "Name of KOAK",
            Some(minor(8)),
            Some(minor(8)),
            false,
        ),
        (
            "KSFO",
            "Name of KSFO",
            Some(minor(9)),
            Some(minor(10)),
            true,
        ),
        ("KSJC", "Name of KSJC", None, Some(minor(1)), false),
    ];
    assert_eq!(rows, expected);
    assert_eq!(status[0].listed_size, None);
    assert_eq!(status[2].listed_size, Some(update.size()));
}

/// Damages the saved list, as a disk or a hand would.
fn damage_saved_list(fixture: &Fixture) {
    let mut bytes = fixture.saved_list().expect("saved list");
    *bytes.last_mut().expect("bytes") ^= 1;
    fs::write(fixture.root().join("list.txt"), bytes).unwrap();
}

#[tokio::test]
async fn a_damaged_list_reads_as_none() {
    let fixture = Fixture::new("status-damaged");
    let state = async |fixture: &Fixture| {
        let status = fixture.status().await;
        assert_eq!(status.airports.len(), 1);
        (status.store, status.list)
    };
    fixture.list(12, &[published("KSFO", 9)]).await;
    fixture.install("KSFO").await.unwrap();
    assert_eq!(state(&fixture).await, (ReadState::Ok, ReadState::Ok));
    let without_key = fixture.store.status(None).await.expect("status");
    assert_eq!(without_key.list, ReadState::None);
    damage_saved_list(&fixture);
    assert_eq!(state(&fixture).await, (ReadState::Ok, ReadState::None));
    fixture.list(12, &[published("KSFO", 9)]).await;
    assert_eq!(state(&fixture).await, (ReadState::Ok, ReadState::Ok));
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
    /// Puts version `1.{n}.0` on disk by hand; without a manifest it is an interrupted one.
    fn place(&self, code: &str, n: u16, complete: bool) -> PathBuf {
        let folder = self.airport(code).join(minor(n).to_string());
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
    assert_eq!(fixture.remove("KSFO").await, Ok(()));
    assert!(!fixture.airport("KSFO").exists());
    assert!(other.join("manifest.json").exists());
}

#[tokio::test]
async fn remove_leaves_a_folder_that_cannot_be_deleted_to_the_sweep() {
    let fixture = Fixture::new("remove-held");
    let older = fixture.place("KSFO", 9, true);
    let newer = fixture.place("KSFO", 10, true);
    let held = Undeletable::new(&older.join("sub").join("held.glb"));
    assert_eq!(fixture.remove("KSFO").await, Ok(()));
    assert_eq!(fixture.installed_version("KSFO"), None);
    assert!(older.exists() && !newer.exists());
    drop(held);
    sweep(&fixture.root(), None);
    assert!(!fixture.airport("KSFO").exists());
}

#[tokio::test]
async fn remove_stops_at_a_manifest_that_cannot_be_deleted() {
    let fixture = Fixture::new("remove-manifest");
    let oldest = fixture.place("KSFO", 8, true);
    let middle = fixture.place("KSFO", 9, true);
    let newest = fixture.place("KSFO", 10, true);
    let _held = Undeletable::new(&middle.join("manifest.json"));
    assert_eq!(fixture.remove("KSFO").await, Err(SceneryError::Disk));
    assert!(!oldest.join("manifest.json").exists());
    assert!(middle.join("manifest.json").exists());
    assert!(newest.join("manifest.json").exists() && newest.join("tower.glb").exists());
    assert_eq!(fixture.installed_version("KSFO"), Some(minor(10)));
}

#[tokio::test]
async fn remove_of_what_is_not_there_is_fine() {
    let fixture = Fixture::new("remove-none");
    assert_eq!(fixture.remove("KSFO").await, Ok(()));
    let outside = fixture.root().join("1.9.0");
    fs::create_dir_all(&outside).unwrap();
    fs::write(outside.join("manifest.json"), "{}").unwrap();
    fs::create_dir_all(fixture.root().join("files")).unwrap();
    for code in ["", "..", "../", "KSFO/.."] {
        assert_eq!(fixture.remove(code).await, Ok(()), "{code:?}");
    }
    assert!(outside.join("manifest.json").exists());
}

#[test]
fn a_remove_waits_for_an_install_at_its_own_airport() {
    run_in_turn(async {
        let fixture = Fixture::new("remove-race");
        let airport = published("KSFO", 9);
        fixture.list(12, slice::from_ref(&airport)).await;
        let (reached, go_on) = fixture.park(&airport, "tower.glb");
        let mut install = fixture.spawn_install("KSFO");
        until_parked(&mut install, reached).await;
        let store = fixture.store.clone();
        let remove = tokio::spawn(async move { store.remove("KSFO").await });
        settle().await;
        assert!(
            fixture.version(&airport).exists(),
            "the remove did not wait"
        );
        go_on.send(()).expect("install waits");
        assert_eq!(install.await.expect("install task"), Ok(()));
        assert_eq!(remove.await.expect("remove task"), Ok(true));
        assert!(!fixture.airport("KSFO").exists());
    });
}

#[test]
fn remove_does_not_wait_for_another_airport() {
    run_in_turn(async {
        let fixture = Fixture::new("remove-other");
        let airport = published("KSFO", 9);
        fixture.list(12, slice::from_ref(&airport)).await;
        fixture.place("KLAX", 3, true);
        let (reached, go_on) = fixture.park(&airport, "tower.glb");
        let mut install = fixture.spawn_install("KSFO");
        until_parked(&mut install, reached).await;
        let store = fixture.store.clone();
        let remove = tokio::spawn(async move { store.remove("KLAX").await });
        settle().await;
        assert!(remove.is_finished(), "the remove waited");
        assert_eq!(remove.await.expect("remove task"), Ok(true));
        assert!(!fixture.airport("KLAX").exists());
        go_on.send(()).expect("install waits");
        assert_eq!(install.await.expect("install task"), Ok(()));
        fixture.assert_whole(&airport);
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

    sweep(&fixture.root(), None);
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
    sweep(&fixture.root(), None);
    assert!(held_folder.exists());
    assert!(!next.exists() && !after.exists());
    assert_eq!(fixture.installed_version("KOAK"), Some(minor(8)));
}

#[tokio::test]
async fn sweep_of_a_store_that_is_not_there_is_fine() {
    let fixture = Fixture::new("sweep-none");
    sweep(&fixture.root(), None);
    assert!(!fixture.root().exists());
}

#[tokio::test]
async fn sweep_leaves_names_that_are_not_the_stores() {
    let fixture = Fixture::new("sweep-names");
    for folder in [
        "files/notes",
        "files/KSFOX/1.1.0",
        "files/KSFO/+1.1.0",
        "files/KSFO/1.01.0",
        "files/KSFO/10000.0.0",
        "other/1.1.0",
    ] {
        fs::create_dir_all(fixture.root().join(folder)).unwrap();
    }
    fs::write(fixture.root().join("files").join("KSJC"), "a file").unwrap();
    fs::write(fixture.airport("KSFO").join("1.5.0"), "a file").unwrap();
    let before = tree(&fixture.root());
    sweep(&fixture.root(), None);
    assert_eq!(fixture.remove("KSFO").await, Ok(()));
    assert_eq!(tree(&fixture.root()), before);
}

/// Each folder looks complete, and only its name is not exactly a version's text.
#[tokio::test]
async fn folders_not_named_as_a_version_are_ignored_and_left_alone() {
    let fixture = Fixture::new("sweep-near-versions");
    let listed = published("KSFO", 1);
    fixture.list(12, slice::from_ref(&listed)).await;
    for name in ["1", "1.0", "v1.0.0", "01.0.0"] {
        place_dev_store_version(&fixture, "KSFO", name);
    }
    let before = tree(&fixture.airport("KSFO"));
    assert_eq!(fixture.installed("KSFO"), None);
    let status = fixture.status().await.airports;
    assert_eq!(status[0].installed_version, None);
    assert!(!status[0].update_available);
    sweep(&fixture.root(), None);
    assert_eq!(tree(&fixture.airport("KSFO")), before);
    assert_eq!(fixture.install("KSFO").await, Ok(()));
    fixture.assert_whole(&listed);
    assert_eq!(fixture.store.remove("KSFO").await, Ok(true));
    assert_eq!(tree(&fixture.airport("KSFO")), before);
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

    assert_eq!(fixture.installed("KSFO"), None);
    let status = fixture.status().await.airports;
    assert_eq!(status[0].installed_version, None);
    assert_eq!(fixture.install("KSFO").await, Err(SceneryError::Disk));
    assert_eq!(fixture.remove("KSFO").await, Ok(()));
    sweep(&fixture.root(), None);
    assert_eq!(tree(&outside), before);
    assert!(fs::symlink_metadata(link)
        .expect("the link")
        .file_type()
        .is_symlink());
}

#[tokio::test]
async fn a_linked_version_folder_is_left_alone() {
    let fixture = Fixture::new("link-version");
    assert_link_left_alone(&fixture, &fixture.airport("KSFO").join("1.9.0"), "").await;
}

#[tokio::test]
async fn a_linked_airport_folder_is_left_alone() {
    let fixture = Fixture::new("link-airport");
    assert_link_left_alone(&fixture, &fixture.airport("KSFO"), "1.9.0").await;
}

#[tokio::test]
async fn a_linked_files_folder_is_left_alone() {
    let fixture = Fixture::new("link-files");
    assert_link_left_alone(&fixture, &fixture.root().join("files"), "KSFO/1.9.0").await;
}

#[tokio::test]
async fn deleting_a_version_does_not_follow_a_link_inside_it() {
    let fixture = Fixture::new("link-inside");
    let outside = fixture.dir.0.join("outside");
    fs::create_dir_all(&outside).unwrap();
    fs::write(outside.join("precious.glb"), "model").unwrap();
    for n in [9, 10] {
        link_folder(&fixture.place("KSFO", n, true).join("link"), &outside);
    }
    sweep(&fixture.root(), None);
    assert_eq!(fixture.remove("KSFO").await, Ok(()));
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
    let installed = |code: &str, n, folder| {
        let code = code.to_string();
        let version = minor(n);
        (code, InstalledScenery { version, folder })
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

#[tokio::test]
async fn status_tells_an_unreadable_store() {
    let fixture = Fixture::new("status-unreadable");
    let status = fixture.status().await;
    assert_eq!(
        (status.store, status.list),
        (ReadState::None, ReadState::None)
    );

    fixture.list(12, &[]).await;
    assert_eq!(fixture.status().await.store, ReadState::None);
    fixture.place("KOAK", 8, true);
    fixture.place("KSFO", 9, true);
    assert_eq!(fixture.status().await.store, ReadState::Ok);
    let locked = Unlistable::new(&fixture.airport("KOAK"));
    let status = fixture.status().await;
    assert_eq!(status.store, ReadState::Unreadable);
    assert_eq!(status.airports.len(), 1);
    assert_eq!(status.airports[0].installed_version, Some(minor(9)));
    drop(locked);
    let locked = Unlistable::new(&fixture.root().join("files"));
    assert_eq!(fixture.status().await.store, ReadState::Unreadable);
    drop(locked);
    assert_eq!(fixture.status().await.store, ReadState::Ok);
    fs::write(fixture.airport("KLAX"), "a file").unwrap();
    assert_eq!(fixture.status().await.store, ReadState::Unreadable);

    let file = Fixture::new("status-file");
    fs::create_dir_all(file.root().join("list.txt")).unwrap();
    fs::write(file.root().join("files"), "a file").unwrap();
    let status = file.status().await;
    assert_eq!(
        (status.store, status.list),
        (ReadState::Unreadable, ReadState::Unreadable)
    );

    let link = Fixture::new("status-link");
    let outside = link.dir.0.join("outside");
    fs::create_dir_all(&outside).unwrap();
    fs::create_dir_all(link.root()).unwrap();
    link_folder(&link.root().join("files"), &outside);
    assert_eq!(link.status().await.store, ReadState::Unreadable);

    let root = Fixture::new("status-root");
    fs::write(root.root(), "a file").unwrap();
    assert_eq!(root.status().await.store, ReadState::Unreadable);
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
    let path = "KSFO/1.9.0/tower.glb";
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
    sweep(&fixture.root(), None);
    assert!(kept.join("manifest.json").exists());
    assert!(!old.exists() && !unfinished.exists() && !part.exists());
}

// ----- Commands -----

type Commands = SceneryCommands<TestSource>;
type Task = tokio::task::JoinHandle<Result<(), SceneryError>>;

struct Emitted {
    name: String,
    payload: serde_json::Value,
    /// Whether the watched manifest stood when the event was emitted.
    manifest_stands: bool,
}

/// Records what a command emits, with a look at one version's manifest each time.
#[derive(Clone)]
struct Recorder {
    manifest: PathBuf,
    emitted: Arc<SyncMutex<Vec<Emitted>>>,
}

impl Recorder {
    fn emit(&self, name: &str, payload: serde_json::Value) {
        self.emitted.lock().unwrap().push(Emitted {
            name: name.to_string(),
            payload,
            manifest_stands: self.manifest.exists(),
        });
    }

    /// The changes announced so far, each with whether the manifest stood.
    fn changes(&self) -> Vec<(serde_json::Value, bool)> {
        let emitted = self.emitted.lock().unwrap();
        emitted
            .iter()
            .filter(|event| event.name == "scenery-changed")
            .map(|event| (event.payload.clone(), event.manifest_stands))
            .collect()
    }

    fn progress(&self) -> Vec<serde_json::Value> {
        let emitted = self.emitted.lock().unwrap();
        emitted
            .iter()
            .filter(|event| event.name == "scenery-progress")
            .map(|event| event.payload.clone())
            .collect()
    }

    /// Everything announced so far but progress, by name and payload.
    fn outcomes(&self) -> Vec<(String, serde_json::Value)> {
        let emitted = self.emitted.lock().unwrap();
        emitted
            .iter()
            .filter(|event| event.name != "scenery-progress")
            .map(|event| (event.name.clone(), event.payload.clone()))
            .collect()
    }

    fn spawn_install(&self, commands: &Arc<Commands>, code: &'static str) -> Task {
        let (recorder, commands) = (self.clone(), commands.clone());
        tokio::spawn(async move {
            commands
                .install(code, &|name, payload| recorder.emit(name, payload))
                .await
        })
    }

    fn spawn_remove(&self, commands: &Arc<Commands>, code: &'static str) -> Task {
        let (recorder, commands) = (self.clone(), commands.clone());
        tokio::spawn(async move {
            commands
                .remove(code, &|name, payload| recorder.emit(name, payload))
                .await
        })
    }

    async fn install(
        &self,
        commands: &Arc<Commands>,
        code: &'static str,
    ) -> Result<(), SceneryError> {
        self.spawn_install(commands, code)
            .await
            .expect("install task")
    }

    async fn remove(
        &self,
        commands: &Arc<Commands>,
        code: &'static str,
    ) -> Result<(), SceneryError> {
        self.spawn_remove(commands, code)
            .await
            .expect("remove task")
    }
}

impl Fixture {
    /// The commands on this fixture's folder, with a publisher of the same key and source.
    fn commands(&self) -> Arc<Commands> {
        let (changes, _) = broadcast::channel(16);
        self.commands_with(changes)
    }

    /// The commands on this fixture's folder, announcing changes on `changes`.
    fn commands_with(&self, changes: broadcast::Sender<String>) -> Arc<Commands> {
        let publisher = Publisher::new(self.signer.key(), self.source.clone());
        Arc::new(SceneryCommands::new(
            SceneryStore::new(self.root()),
            Some(publisher),
            changes,
        ))
    }

    fn recorder(&self, airport: &Published) -> Recorder {
        Recorder {
            manifest: self.version(airport).join("manifest.json"),
            emitted: Arc::default(),
        }
    }
}

#[tokio::test]
async fn without_a_key_refresh_and_install_are_not_available_and_status_works() {
    let fixture = Fixture::new("commands-no-key");
    let airport = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&airport)).await;
    fixture.install("KSFO").await.unwrap();
    fixture.clear_fetched();
    let (changes, _) = broadcast::channel(16);
    let commands: Arc<Commands> = Arc::new(SceneryCommands::new(
        SceneryStore::new(fixture.root()),
        None,
        changes,
    ));
    let recorder = fixture.recorder(&airport);

    assert_eq!(commands.refresh().await, Err(SceneryError::NotAvailable));
    assert_eq!(commands.card("KSFO").await, Err(SceneryError::NotAvailable));
    let refused = recorder.install(&commands, "KSFO").await;
    let refused = refused.expect_err("no key, no install");
    assert_eq!(
        serde_json::to_value(refused).unwrap(),
        serde_json::json!({
            "kind": "notAvailable",
            "message": "Scenery downloads are not available in this version",
        })
    );
    assert_eq!(fixture.source.fetched(), Vec::<String>::new());

    let overview = commands.status().await.expect("status");
    assert_eq!(overview.status.airports.len(), 1);
    assert_eq!(
        overview.status.airports[0].installed_version,
        Some(minor(9))
    );
    assert_eq!(
        (overview.status.store, overview.status.list),
        (ReadState::Ok, ReadState::None)
    );
    commands.cancel("KSFO");
    assert_eq!(recorder.remove(&commands, "KSFO").await, Ok(()));
    assert_eq!(fixture.installed_version("KSFO"), None);
}

#[tokio::test]
async fn a_change_is_announced_once_and_only_after_the_rename() {
    let fixture = Fixture::new("commands-change");
    let airport = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&airport)).await;
    let (commands, recorder) = (fixture.commands(), fixture.recorder(&airport));
    let change = |stands| (serde_json::json!({ "code": "KSFO" }), stands);

    assert_eq!(recorder.install(&commands, "KSFO").await, Ok(()));
    assert_eq!(recorder.changes(), [change(true)]);
    let last = recorder.progress().pop().expect("progress");
    let size = airport.size();
    assert_eq!(
        last,
        serde_json::json!({ "code": "KSFO", "progress": 100, "doneBytes": size, "totalBytes": size })
    );

    // A model that cannot be deleted keeps the folder, but the scenery is gone all the same.
    let held = Undeletable::new(&{
        let sub = fixture.version(&airport).join("sub");
        fs::create_dir(&sub).unwrap();
        fs::write(sub.join("held.glb"), "model").unwrap();
        sub.join("held.glb")
    });
    assert_eq!(recorder.remove(&commands, "KSFO").await, Ok(()));
    assert!(fixture.version(&airport).exists());
    assert_eq!(recorder.changes(), [change(true), change(false)]);
    drop(held);
}

#[tokio::test]
async fn a_subscriber_gets_ksfo_once_for_an_install_and_once_for_a_removal() {
    let fixture = Fixture::new("commands-subscriber");
    let airport = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&airport)).await;
    let (changes, mut receiver) = broadcast::channel(16);
    let ordering = Arc::new(SyncMutex::new(changes.subscribe()));
    let commands = fixture.commands_with(changes);
    let sent_before_event = Arc::new(SyncMutex::new(Vec::new()));
    let ordering_emitter = ordering.clone();
    let emit = |name: &str, _payload: serde_json::Value| {
        if name == "scenery-changed" {
            let sent = ordering_emitter.lock().unwrap().try_recv().is_ok();
            sent_before_event.lock().unwrap().push(sent);
        }
    };
    let guard = Duration::from_secs(15);
    let manifest = fixture.version(&airport).join("manifest.json");

    assert_eq!(commands.install("KSFO", &emit).await, Ok(()));
    let received = tokio::time::timeout(guard, receiver.recv())
        .await
        .expect("the install's change arrived")
        .expect("the receiver did not lag");
    assert_eq!(received, "KSFO");
    assert!(
        manifest.exists(),
        "the manifest stands when the change arrives"
    );
    assert!(receiver.try_recv().is_err(), "one change for one install");
    assert_eq!(ordering.lock().unwrap().try_recv(), Ok("KSFO".to_string()));

    assert_eq!(commands.remove("KSFO", &emit).await, Ok(()));
    let received = tokio::time::timeout(guard, receiver.recv())
        .await
        .expect("the removal's change arrived")
        .expect("the receiver did not lag");
    assert_eq!(received, "KSFO");
    assert!(
        !manifest.exists(),
        "the manifest is gone when the change arrives"
    );
    assert!(receiver.try_recv().is_err(), "one change for one removal");
    assert_eq!(ordering.lock().unwrap().try_recv(), Ok("KSFO".to_string()));
    assert_eq!(*sent_before_event.lock().unwrap(), [false, false]);
}

#[test]
fn nothing_is_sent_to_a_subscriber_when_nothing_changed() {
    run_in_turn(async {
        fn assert_no_change(receiver: &mut broadcast::Receiver<String>) {
            assert!(
                matches!(
                    receiver.try_recv(),
                    Err(broadcast::error::TryRecvError::Empty)
                ),
                "a change was sent when nothing changed"
            );
        }

        let fixture = Fixture::new("commands-subscriber-quiet");
        let (current, broken) = (published("KSFO", 9), published("KOAK", 8));
        fixture.list(12, &[current.clone(), broken.clone()]).await;
        fixture.install("KSFO").await.unwrap();
        let (changes, mut receiver) = broadcast::channel(16);
        let commands = fixture.commands_with(changes);
        let recorder = fixture.recorder(&current);

        assert_eq!(commands.refresh().await, Err(SceneryError::Unavailable));
        assert_eq!(recorder.install(&commands, "KSFO").await, Ok(()));
        assert_eq!(recorder.remove(&commands, "KLAX").await, Ok(()));
        assert_no_change(&mut receiver);

        fixture
            .source
            .answer(broken.url("gates.glb"), vec![Step::Fail]);
        assert_eq!(
            recorder.install(&commands, "KOAK").await,
            Err(SceneryError::Unavailable)
        );
        assert_no_change(&mut receiver);

        fixture.offer(&broken);
        let (reached, _go_on) = fixture.park(&broken, "gates.glb");
        let mut install = recorder.spawn_install(&commands, "KOAK");
        until_parked(&mut install, reached).await;
        commands.cancel("KOAK");
        settle().await;
        assert!(install.is_finished(), "the cancel was not heard");
        assert_eq!(
            install.await.expect("install task"),
            Err(SceneryError::Cancelled)
        );
        assert_no_change(&mut receiver);

        let _held = Undeletable::new(&recorder.manifest);
        assert_eq!(
            recorder.remove(&commands, "KSFO").await,
            Err(SceneryError::Disk)
        );
        assert_no_change(&mut receiver);
    });
}

#[tokio::test(flavor = "multi_thread")]
async fn a_finished_install_is_gone_from_the_status_when_its_change_is_announced() {
    let fixture = Fixture::new("commands-change-status");
    fixture.list(12, &[published("KSFO", 9)]).await;
    let commands = fixture.commands();
    let seen = SyncMutex::new(Vec::new());
    let emit = |name: &str, _payload| {
        let status = commands.status();
        let status =
            tokio::task::block_in_place(|| tokio::runtime::Handle::current().block_on(status));
        let downloads = status.expect("status").downloads.len();
        seen.lock().unwrap().push((name.to_string(), downloads));
    };
    assert_eq!(commands.install("KSFO", &emit).await, Ok(()));
    let seen = seen.into_inner().unwrap();
    assert!(seen.contains(&("scenery-progress".to_string(), 1)));
    assert_eq!(seen.last(), Some(&("scenery-changed".to_string(), 0)));
}

#[tokio::test]
async fn progress_is_announced_every_five_percent_and_at_the_end() {
    let fixture = Fixture::new("commands-progress");
    let mut airport = published("KSFO", 9);
    airport.files = vec![
        ("manifest.json", vec![b'm'; 50]),
        ("tower.glb", vec![b't'; 900]),
        ("gates.glb", vec![b'g'; 50]),
    ];
    fixture.list(12, slice::from_ref(&airport)).await;
    // 7 percent at first, so that the steps of 5 do not end at 100.
    let tower = airport.content("tower.glb");
    let (head, tail) = tower.split_at(70);
    let mut steps = vec![Step::Bytes(head.to_vec())];
    steps.extend(tail.chunks(10).map(|chunk| Step::Bytes(chunk.to_vec())));
    fixture.source.answer(airport.url("tower.glb"), steps);
    let (commands, recorder) = (fixture.commands(), fixture.recorder(&airport));
    assert_eq!(recorder.install(&commands, "KSFO").await, Ok(()));

    let progress = recorder.progress();
    let percents: Vec<_> = progress
        .iter()
        .map(|event| event["progress"].as_u64().expect("percent"))
        .collect();
    let (last, steps) = percents.split_last().expect("progress");
    assert_eq!(*last, 100, "{percents:?}");
    assert!(
        steps.windows(2).all(|pair| pair[1] >= pair[0] + 5),
        "{percents:?}"
    );
    assert_eq!(steps.first(), Some(&7));
    let end = progress.last().expect("progress");
    assert_eq!(end["doneBytes"], end["totalBytes"]);
}

#[test]
fn nothing_is_announced_when_nothing_changed() {
    run_in_turn(async {
        let fixture = Fixture::new("commands-no-change");
        let (current, broken) = (published("KSFO", 9), published("KOAK", 8));
        fixture.list(12, &[current.clone(), broken.clone()]).await;
        fixture.install("KSFO").await.unwrap();
        let (commands, recorder) = (fixture.commands(), fixture.recorder(&current));
        assert_eq!(commands.refresh().await, Err(SceneryError::Unavailable));
        assert_eq!(recorder.install(&commands, "KSFO").await, Ok(()));
        assert_eq!(recorder.remove(&commands, "KLAX").await, Ok(()));

        fixture
            .source
            .answer(broken.url("gates.glb"), vec![Step::Fail]);
        assert_eq!(
            recorder.install(&commands, "KOAK").await,
            Err(SceneryError::Unavailable)
        );

        fixture.offer(&broken);
        let (reached, _go_on) = fixture.park(&broken, "gates.glb");
        let mut install = recorder.spawn_install(&commands, "KOAK");
        until_parked(&mut install, reached).await;
        commands.cancel("KOAK");
        settle().await;
        assert!(install.is_finished(), "the cancel was not heard");
        assert_eq!(
            install.await.expect("install task"),
            Err(SceneryError::Cancelled)
        );

        let _held = Undeletable::new(&recorder.manifest);
        assert_eq!(
            recorder.remove(&commands, "KSFO").await,
            Err(SceneryError::Disk)
        );
        assert_eq!(recorder.changes(), []);
    });
}

#[test]
fn remove_cancels_the_airports_own_download() {
    run_in_turn(async {
        let fixture = Fixture::new("commands-remove");
        let airport = published("KSFO", 9);
        fixture.list(12, slice::from_ref(&airport)).await;
        fixture.place("KSFO", 8, true);
        let hook = Hook::default();
        let mut store = SceneryStore::new(fixture.root());
        store.after_rename = hook.clone();
        let publisher = Publisher::new(fixture.signer.key(), fixture.source.clone());
        let (changes, _) = broadcast::channel(16);
        let commands = Arc::new(SceneryCommands::new(store, Some(publisher), changes));
        let recorder = fixture.recorder(&airport);
        let (reached, _go_on) = fixture.trickle(&airport, "gates.glb");
        let mut install = recorder.spawn_install(&commands, "KSFO");
        until_parked(&mut install, reached).await;
        let remove = recorder.spawn_remove(&commands, "KSFO");
        settle().await;
        assert!(remove.is_finished(), "the remove waited for the download");
        assert_eq!(remove.await.expect("remove task"), Ok(()));
        assert_eq!(
            install.await.expect("install task"),
            Err(SceneryError::Cancelled)
        );
        assert!(!fixture.airport("KSFO").exists());
        assert_eq!(recorder.changes().len(), 1);

        // One that comes after the rename removes the version just installed, and says so last.
        fixture.offer(&airport);
        let (send, removal) = oneshot::channel();
        let runtime = tokio::runtime::Handle::current();
        let (late, late_commands) = (recorder.clone(), commands.clone());
        hook.set(move || {
            let _in_runtime = runtime.enter();
            let remove = late.spawn_remove(&late_commands, "KSFO");
            send.send(remove).expect("the test waits for the removal");
        });
        assert_eq!(recorder.install(&commands, "KSFO").await, Ok(()));
        let remove = removal.await.expect("the hook ran");
        assert_eq!(remove.await.expect("remove task"), Ok(()));
        assert!(!fixture.airport("KSFO").exists());
        let changes = recorder.changes();
        assert_eq!(changes.len(), 3, "one for the install, one for the removal");
        assert!(!changes[2].1);
    });
}

#[test]
fn a_second_install_of_an_airport_is_refused() {
    run_in_turn(async {
        let fixture = Fixture::new("commands-second");
        let airport = published("KSFO", 9);
        fixture.list(12, slice::from_ref(&airport)).await;
        let (commands, recorder) = (fixture.commands(), fixture.recorder(&airport));
        let (reached, _go_on) = fixture.park(&airport, "gates.glb");
        let mut first = recorder.spawn_install(&commands, "KSFO");
        until_parked(&mut first, reached).await;
        let second = recorder.spawn_install(&commands, "KSFO");
        settle().await;
        assert!(second.is_finished(), "the second install waits");
        assert_eq!(
            second.await.expect("second task"),
            Err(SceneryError::AlreadyDownloading)
        );
        commands.cancel("KSFO");
        assert_eq!(
            first.await.expect("first task"),
            Err(SceneryError::Cancelled)
        );
        // The next one has a signal of its own.
        fixture.offer(&airport);
        assert_eq!(recorder.install(&commands, "KSFO").await, Ok(()));
        fixture.assert_whole(&airport);
    });
}

#[test]
fn status_leaves_out_a_download_that_was_cancelled() {
    run_in_turn(async {
        let fixture = Fixture::new("commands-status-cancelled");
        let airport = published("KSFO", 9);
        fixture.list(12, slice::from_ref(&airport)).await;
        let (commands, recorder) = (fixture.commands(), fixture.recorder(&airport));
        let (reached, _go_on) = fixture.trickle(&airport, "tower.glb");
        let mut running = recorder.spawn_install(&commands, "KSFO");
        until_parked(&mut running, reached).await;

        // Nothing of the install runs between the cancel and the reading of the downloads.
        commands.cancel("KSFO");
        assert!(commands
            .status()
            .await
            .expect("status")
            .downloads
            .is_empty());
        assert_eq!(
            running.await.expect("install task"),
            Err(SceneryError::Cancelled)
        );
    });
}

#[test]
fn status_names_a_running_download() {
    run_in_turn(async {
        let fixture = Fixture::new("commands-status");
        let (first, second) = (published("KSFO", 9), published("KOAK", 8));
        fixture.list(12, &[first.clone(), second.clone()]).await;
        let (commands, recorder) = (fixture.commands(), fixture.recorder(&first));
        let (reached, go_on) = fixture.trickle(&first, "tower.glb");
        let mut running = recorder.spawn_install(&commands, "KSFO");
        until_parked(&mut running, reached).await;
        let queued = recorder.spawn_install(&commands, "KOAK");
        settle().await;
        let row = |airport: &Published| {
            serde_json::json!({
                "code": airport.code,
                "name": format!("Name of {}", airport.code),
                "installedVersion": null,
                "listedVersion": airport.version.to_string(),
                "listedSize": airport.size(),
                "updateAvailable": false,
                "needsNewerApp": false,
                "hasCard": false,
                "cab": null,
            })
        };
        let half = first.content("tower.glb").len() / 2;
        let overview = commands.status().await.expect("status");
        assert_eq!(
            serde_json::to_value(overview).unwrap(),
            serde_json::json!({
                "airports": [row(&second), row(&first)],
                "store": "ok",
                "list": "ok",
                "downloads": [
                    { "code": "KOAK", "doneBytes": 0, "totalBytes": null },
                    { "code": "KSFO", "doneBytes": half, "totalBytes": first.size() },
                ],
            })
        );
        go_on.send(()).expect("install waits");
        assert_eq!(running.await.expect("first task"), Ok(()));
        assert_eq!(queued.await.expect("second task"), Ok(()));
        let overview = commands.status().await.expect("status");
        let overview = serde_json::to_value(overview).unwrap();
        assert_eq!(overview["downloads"], serde_json::json!([]));
    });
}

fn ended(code: &str, error: Option<SceneryError>) -> (String, serde_json::Value) {
    let payload = serde_json::json!({ "code": code, "error": error });
    ("scenery-download-ended".to_string(), payload)
}

#[tokio::test(flavor = "multi_thread")]
async fn a_failed_download_ends_once_with_its_error_and_is_gone_from_the_status() {
    let fixture = Fixture::new("commands-ended-failed");
    let airport = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&airport)).await;
    fixture
        .source
        .answer(airport.url("gates.glb"), vec![Step::Fail]);
    let commands = fixture.commands();
    let seen = SyncMutex::new(Vec::new());
    let emit = |name: &str, payload| {
        if name == "scenery-progress" {
            return;
        }
        let status = commands.status();
        let status =
            tokio::task::block_in_place(|| tokio::runtime::Handle::current().block_on(status));
        let downloads = status.expect("status").downloads.len();
        seen.lock()
            .unwrap()
            .push((name.to_string(), payload, downloads));
    };
    assert_eq!(
        commands.install("KSFO", &emit).await,
        Err(SceneryError::Unavailable)
    );
    let error = serde_json::json!({
        "kind": "unavailable",
        "message": "The scenery server could not be reached or did not answer correctly",
    });
    let payload = serde_json::json!({ "code": "KSFO", "error": error });
    assert_eq!(
        seen.into_inner().unwrap(),
        [("scenery-download-ended".to_string(), payload, 0)]
    );
}

#[test]
fn a_cancelled_download_ends_once_as_cancelled_queued_or_running() {
    run_in_turn(async {
        let fixture = Fixture::new("commands-ended-cancelled");
        let (first, second) = (published("KSFO", 9), published("KOAK", 8));
        fixture.list(12, &[first.clone(), second]).await;
        let (commands, recorder) = (fixture.commands(), fixture.recorder(&first));
        let (reached, _go_on) = fixture.trickle(&first, "tower.glb");
        let mut running = recorder.spawn_install(&commands, "KSFO");
        until_parked(&mut running, reached).await;
        let queued = recorder.spawn_install(&commands, "KOAK");
        settle().await;
        assert_eq!(recorder.outcomes(), []);

        let cancelled = Some(SceneryError::Cancelled);
        commands.cancel("KOAK");
        assert_eq!(
            queued.await.expect("queued task"),
            Err(SceneryError::Cancelled)
        );
        assert_eq!(recorder.outcomes(), [ended("KOAK", cancelled)]);
        commands.cancel("KSFO");
        assert_eq!(
            running.await.expect("running task"),
            Err(SceneryError::Cancelled)
        );
        assert_eq!(
            recorder.outcomes(),
            [ended("KOAK", cancelled), ended("KSFO", cancelled)]
        );
    });
}

#[tokio::test]
async fn an_install_ends_without_error_before_its_change_also_with_nothing_to_do() {
    let fixture = Fixture::new("commands-ended-installed");
    let airport = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&airport)).await;
    let (commands, recorder) = (fixture.commands(), fixture.recorder(&airport));
    let changed = (
        "scenery-changed".to_string(),
        serde_json::json!({ "code": "KSFO" }),
    );

    assert_eq!(recorder.install(&commands, "KSFO").await, Ok(()));
    assert_eq!(recorder.outcomes(), [ended("KSFO", None), changed.clone()]);
    assert_eq!(recorder.install(&commands, "KSFO").await, Ok(()));
    assert_eq!(
        recorder.outcomes(),
        [ended("KSFO", None), changed, ended("KSFO", None)]
    );
}

#[test]
fn a_waiting_install_of_an_airport_the_list_dropped_ends_as_not_listed() {
    run_in_turn(async {
        let fixture = Fixture::new("commands-ended-dropped");
        let (first, second) = (published("KSFO", 9), published("KOAK", 8));
        fixture.list(12, &[first.clone(), second]).await;
        let (commands, recorder) = (fixture.commands(), fixture.recorder(&first));
        let (reached, go_on) = fixture.park(&first, "tower.glb");
        let mut running = recorder.spawn_install(&commands, "KSFO");
        until_parked(&mut running, reached).await;
        let queued = recorder.spawn_install(&commands, "KOAK");
        settle().await;
        fixture.list(13, slice::from_ref(&first)).await;
        go_on.send(()).expect("the first install waits");
        assert_eq!(running.await.expect("running task"), Ok(()));
        assert_eq!(
            queued.await.expect("queued task"),
            Err(SceneryError::NotListed)
        );
        assert_eq!(
            recorder.outcomes().last(),
            Some(&ended("KOAK", Some(SceneryError::NotListed)))
        );
    });
}

#[test]
fn a_refused_second_install_ends_nothing() {
    run_in_turn(async {
        let fixture = Fixture::new("commands-ended-second");
        let airport = published("KSFO", 9);
        fixture.list(12, slice::from_ref(&airport)).await;
        let (commands, recorder) = (fixture.commands(), fixture.recorder(&airport));
        let (reached, _go_on) = fixture.park(&airport, "gates.glb");
        let mut first = recorder.spawn_install(&commands, "KSFO");
        until_parked(&mut first, reached).await;
        assert_eq!(
            recorder.install(&commands, "KSFO").await,
            Err(SceneryError::AlreadyDownloading)
        );
        assert_eq!(recorder.outcomes(), []);
        commands.cancel("KSFO");
        assert_eq!(
            first.await.expect("first task"),
            Err(SceneryError::Cancelled)
        );
        assert_eq!(
            recorder.outcomes(),
            [ended("KSFO", Some(SceneryError::Cancelled))]
        );
    });
}

#[tokio::test]
async fn a_download_that_fails_after_its_cancel_ends_as_cancelled() {
    let fixture = Fixture::new("commands-ended-cancel-fails");
    let airport = published("KSFO", 9);
    fixture.list(12, slice::from_ref(&airport)).await;
    let (commands, recorder) = (fixture.commands(), fixture.recorder(&airport));
    // Both in one look at the body, so the failure is what the download hears.
    let late = commands.clone();
    let steps = vec![Step::Do(Box::new(move || late.cancel("KSFO"))), Step::Fail];
    fixture.source.answer(airport.url("gates.glb"), steps);
    assert_eq!(
        recorder.install(&commands, "KSFO").await,
        Err(SceneryError::Cancelled)
    );
    assert_eq!(
        recorder.outcomes(),
        [ended("KSFO", Some(SceneryError::Cancelled))]
    );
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

#[test]
fn every_request_names_the_app() {
    let client = format!("{:?}", client_builder().build().expect("client"));
    let agent = format!(
        "\"user-agent\": \"TowerCab3D/{}\"",
        env!("CARGO_PKG_VERSION")
    );
    assert!(client.contains(&agent), "{client}");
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
    use SceneryError::{
        AlreadyDownloading, Cancelled, Damaged, Disk, NeedsNewerApp, NotAvailable, NotListed,
        Unavailable, Untrusted,
    };
    let texts = [
        Unavailable,
        Untrusted,
        Damaged,
        NotListed,
        NeedsNewerApp,
        AlreadyDownloading,
        NotAvailable,
        Cancelled,
        Disk,
    ]
    .map(|error| error.to_string());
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

/// The list `scripts/scenery/publish.ts` made from the four real folders is one the app reads.
#[test]
fn the_published_fixture_list_is_read_by_the_app() {
    fn decode_base64(text: &str) -> Vec<u8> {
        const ALPHABET: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let mut bytes = Vec::new();
        let (mut buffer, mut bits) = (0u32, 0u8);
        for byte in text
            .bytes()
            .filter(|b| !b.is_ascii_whitespace() && *b != b'=')
        {
            let value = ALPHABET.iter().position(|c| *c == byte).expect("base64") as u32;
            buffer = (buffer << 6) | value;
            bits += 6;
            if bits >= 8 {
                bits -= 8;
                bytes.push((buffer >> bits) as u8);
            }
        }
        bytes
    }
    let pub_text =
        String::from_utf8(decode_base64(include_str!("fixtures/published-list.pub"))).unwrap();
    let key_line = pub_text.lines().nth(1).expect("key line");
    let key = minisign_verify::PublicKey::from_base64(key_line).unwrap();
    let list = parse_list(include_bytes!("fixtures/published-list.txt"), &key).unwrap();
    assert_eq!(list.release, 1);
    let airports: Vec<_> = list
        .airports
        .iter()
        .map(|airport| {
            let version = airport.version.to_string();
            (airport.code.as_str(), version, airport.format)
        })
        .collect();
    assert_eq!(
        airports,
        ["KDEN", "KLAX", "KOAK", "KSFO"].map(|code| (code, "1.0.0".to_string(), 1))
    );
}
