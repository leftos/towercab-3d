use std::io::Write as _;

use flate2::{write::GzEncoder, Compression};
use reqwest::StatusCode;
use serde_json::{json, Value};
use tokio::sync::oneshot;
use tokio::task::JoinHandle;

use crate::conversion::test_support::TempDir;
use crate::scenery::commands::{SceneryCommands, SceneryHost};
use crate::scenery::fetch::{is_partial, water_url};
use crate::scenery::list::{parse_list, SceneryList};
use crate::scenery::test_support::{
    link_folder, range_key, run_in_turn, settle, sha256, tree, until_parked, Signer, Step,
    TestSource, LIST_URL,
};
use crate::scenery::water::{unpack, ListedWater, ListedWaterFile};
use crate::scenery::*;

const ARCHIVE_URL: &str =
    "https://github.com/leftos/towercab-3d-scenery/releases/download/water-3/water.bin";

type Water = Result<Option<String>, SceneryError>;

fn gzip(text: &[u8]) -> Vec<u8> {
    let mut gzip = GzEncoder::new(Vec::new(), Compression::default());
    gzip.write_all(text).expect("gzip");
    gzip.finish().expect("gzip")
}

/// The file of an airport in the published archive.
#[derive(Clone)]
struct WaterFile {
    code: &'static str,
    offset: u64,
    json: String,
    bytes: Vec<u8>,
}

/// A file that lies at `offset`. Its text differs with `what`.
fn water_file(code: &'static str, offset: u64, what: &str) -> WaterFile {
    let json = json!({ "v": 1, "icao": code, "what": what }).to_string();
    let bytes = gzip(json.as_bytes());
    WaterFile {
        code,
        offset,
        json,
        bytes,
    }
}

impl WaterFile {
    /// What the source knows the fetch of this file by.
    fn key(&self) -> String {
        range_key(ARCHIVE_URL, self.offset, self.bytes.len() as u64)
    }

    fn entry(&self) -> Value {
        let size = self.bytes.len();
        json!({ "code": self.code, "offset": self.offset, "size": size, "sha256": sha256(&self.bytes) })
    }

    fn text(&self) -> Water {
        Ok(Some(self.json.clone()))
    }
}

/// The water section of release 3, whose archive has 100,000 bytes.
fn section(files: &[&WaterFile]) -> Value {
    let airports: Vec<_> = files.iter().map(|file| file.entry()).collect();
    json!({ "release": 3, "format": 1, "size": 100_000, "sha256": "a".repeat(64), "airports": airports })
}

/// A list with one airport, and with `water` when there is some.
fn list_json(release: u32, water: Option<Value>) -> Value {
    let file = |name| json!({ "name": name, "size": 5, "sha256": "b".repeat(64) });
    let mut list = json!({ "release": release, "airports": [{
        "code": "KSFO",
        "name": "San Francisco",
        "version": "1.0.0",
        "format": 1,
        "files": [file("manifest.json"), file("tower.glb")],
    }] });
    if let Some(water) = water {
        list["water"] = water;
    }
    list
}

/// Signs a list and reads it as the app does.
fn parse(list: &str) -> SceneryList {
    let signer = Signer::new();
    parse_list(&signer.sign(list), &signer.key()).expect("the list is read")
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
        let dir = TempDir::new(&format!("water-{label}"));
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

    fn signed(&self, release: u32, water: Option<Value>) -> Vec<u8> {
        self.signer.sign(&list_json(release, water).to_string())
    }

    /// Accepts a list, and forgets that it was fetched.
    async fn list(&self, release: u32, water: Option<Value>) {
        let steps = vec![Step::Bytes(self.signed(release, water))];
        self.source.answer(LIST_URL, steps);
        let refreshed = self.store.refresh_list(&self.publisher).await;
        refreshed.expect("list accepted");
        self.source.clear_fetched();
    }

    /// Makes a file available, in two chunks as a network would.
    fn offer(&self, file: &WaterFile) {
        let (head, tail) = file.bytes.split_at(file.bytes.len() / 2);
        let steps = vec![Step::Bytes(head.to_vec()), Step::Bytes(tail.to_vec())];
        self.source.answer(file.key(), steps);
    }

    /// Makes the fetch of a file wait; gives the signal that it does, and the one to go on.
    fn park(&self, file: &WaterFile) -> (oneshot::Receiver<()>, oneshot::Sender<()>) {
        let (reached, is_reached) = oneshot::channel();
        let (go_on, may_go_on) = oneshot::channel();
        let steps = vec![
            Step::Park(reached, may_go_on),
            Step::Bytes(file.bytes.clone()),
        ];
        self.source.answer(file.key(), steps);
        (is_reached, go_on)
    }

    async fn water(&self, code: &str) -> Water {
        self.store.water(&self.publisher, code).await
    }

    fn spawn_water(&self, code: &'static str) -> JoinHandle<Water> {
        let (store, publisher) = (self.store.clone(), self.publisher.clone());
        tokio::spawn(async move { store.water(&publisher, code).await })
    }

    fn kept_path(&self, code: &str) -> PathBuf {
        self.root().join("water").join(format!("{code}.json.gz"))
    }

    /// Puts bytes in the place of an airport's kept file.
    fn place(&self, code: &str, bytes: &[u8]) {
        fs::create_dir_all(self.root().join("water")).unwrap();
        fs::write(self.kept_path(code), bytes).unwrap();
    }

    /// Everything in the water folder, by file name.
    fn kept(&self) -> Vec<String> {
        let files = tree(&self.root().join("water")).into_keys();
        let name = |path: PathBuf| path.file_name().unwrap().to_string_lossy().into_owned();
        files.map(name).collect()
    }
}

// ----- The list -----

#[test]
fn the_water_section_is_read_with_the_publishers_keys() {
    let sha256 = "0123456789abcdef".repeat(4);
    let airports = list_json(12, None)["airports"].to_string();
    let list = format!(
        r#"{{
  "release": 12,
  "airports": {airports},
  "water": {{
    "release": 3,
    "format": 1,
    "size": 300,
    "sha256": "{sha256}",
    "airports": [
      {{ "code": "KNBG", "offset": 0, "size": 200, "sha256": "{sha256}" }},
      {{ "code": "KSFO", "offset": 200, "size": 100, "sha256": "{sha256}" }}
    ]
  }}
}}"#
    );
    let file = |code: &str, offset, size| ListedWaterFile {
        code: code.to_string(),
        offset,
        size,
        sha256: sha256.clone(),
    };
    let water = ListedWater {
        release: 3,
        airports: vec![file("KNBG", 0, 200), file("KSFO", 200, 100)],
    };
    assert_eq!(parse(&list).water, Some(water));
}

#[test]
fn a_bad_water_section_counts_as_none_and_leaves_the_airports() {
    let file = water_file("KSFO", 0, "a lake");
    let good = section(&[&file]);
    let changed = |key: &str, value: Value| {
        let mut section = good.clone();
        section[key] = value;
        section
    };
    assert!(parse(&list_json(1, Some(good.clone())).to_string())
        .water
        .is_some());
    let bad = [
        json!(null),
        json!("water.bin"),
        json!({}),
        changed("format", json!(2)),
        changed("format", json!(0)),
        changed("release", json!(0)),
        changed("release", json!(-1)),
        changed("size", json!("100")),
        changed("airports", json!({ "KSFO": file.entry() })),
    ];
    for section in bad {
        let list = parse(&list_json(1, Some(section.clone())).to_string());
        assert_eq!(list.water, None, "{section}");
        assert_eq!(list.airports.len(), 1, "{section}");
    }
}

#[test]
fn a_bad_water_entry_is_dropped_alone() {
    let (bad, good) = (water_file("KOAK", 0, "a"), water_file("KSFO", 0, "b"));
    let changed = |key: &str, value: Value| {
        let mut entry = bad.entry();
        entry[key] = value;
        entry
    };
    let too_large = 8 * 1024 * 1024 + 1;
    let entries = [
        json!(null),
        json!({ "code": "KOAK" }),
        changed("code", json!("../K")),
        changed("code", json!("CON")),
        changed("size", json!(0)),
        changed("size", json!(too_large)),
        changed("size", json!(-5)),
        changed("sha256", json!("../a")),
        changed("sha256", json!("A".repeat(64))),
        changed("offset", json!(100_000)),
        changed("offset", json!(u64::MAX)),
        // The second of a code; the first stands.
        changed("code", json!("KSFO")),
    ];
    for entry in entries {
        let mut water = section(&[&good]);
        water["size"] = json!(if entry["size"] == too_large {
            2 * too_large
        } else {
            100_000
        });
        water["airports"]
            .as_array_mut()
            .unwrap()
            .push(entry.clone());
        let list = parse(&list_json(1, Some(water)).to_string());
        let files = list.water.expect("the section is read").airports;
        assert_eq!(files.len(), 1, "{entry}");
        assert_eq!(files[0].sha256, sha256(&good.bytes), "{entry}");
        assert_eq!(list.airports.len(), 1, "{entry}");
    }
    let largest = too_large - 1;
    let mut at_the_limits = section(&[&good]);
    at_the_limits["size"] = json!(largest + 7);
    at_the_limits["airports"][0]["offset"] = json!(7);
    at_the_limits["airports"][0]["size"] = json!(largest);
    let list = parse(&list_json(1, Some(at_the_limits)).to_string());
    assert_eq!(list.water.expect("the section is read").airports.len(), 1);
}

// ----- The fetch -----

#[test]
fn the_archive_is_an_asset_of_its_own_release() {
    assert_eq!(water_url(3), ARCHIVE_URL);
}

#[test]
fn only_a_part_answers_a_range_request() {
    assert!(is_partial(StatusCode::PARTIAL_CONTENT));
    for status in [200, 204, 301, 404, 416, 500] {
        let status = StatusCode::from_u16(status).unwrap();
        assert!(!is_partial(status), "{status}");
    }
}

// ----- The store -----

#[tokio::test]
async fn water_is_fetched_once_and_then_read_from_disk() {
    let fixture = Fixture::new("once");
    let (other, file) = (
        water_file("KOAK", 0, "a bay"),
        water_file("KSFO", 70, "a lake"),
    );
    fixture.list(1, Some(section(&[&other, &file]))).await;
    fixture.offer(&file);
    assert_eq!(fixture.water("KSFO").await, file.text());
    assert_eq!(fixture.source.fetched(), [file.key()]);
    assert_eq!(fs::read(fixture.kept_path("KSFO")).unwrap(), file.bytes);
    // The source answers each part once, so another fetch would fail.
    assert_eq!(fixture.water("KSFO").await, file.text());
    assert_eq!(fixture.source.fetched(), [file.key()]);
    assert_eq!(fixture.kept(), ["KSFO.json.gz"]);
}

/// Bodies that are not the listed file, with the error each gives.
fn bad_bodies(file: &WaterFile) -> [(&'static str, Vec<Step>, SceneryError); 4] {
    let bytes = &file.bytes;
    let mut wrong = bytes.clone();
    wrong[20] ^= 1;
    let short = bytes[1..].to_vec();
    [
        ("wrong", vec![Step::Bytes(wrong)], SceneryError::Damaged),
        ("short", vec![Step::Bytes(short)], SceneryError::Damaged),
        // Reading on after the listed size would end in the failure instead.
        (
            "long",
            vec![Step::Bytes(bytes.clone()), Step::Bytes(vec![0]), Step::Fail],
            SceneryError::Damaged,
        ),
        (
            "broken",
            vec![Step::Bytes(bytes[..9].to_vec()), Step::Fail],
            SceneryError::Unavailable,
        ),
    ]
}

#[tokio::test]
async fn water_that_differs_from_the_list_is_refused_and_leaves_no_file() {
    let fixture = Fixture::new("bad-body");
    let file = water_file("KSFO", 70, "a lake");
    fixture.list(1, Some(section(&[&file]))).await;
    for (what, body, error) in bad_bodies(&file) {
        fixture.source.answer(file.key(), body);
        assert_eq!(fixture.water("KSFO").await, Err(error), "{what}");
        assert_eq!(fixture.kept(), Vec::<String>::new(), "{what}");
    }
    fixture.offer(&file);
    assert_eq!(fixture.water("KSFO").await, file.text());
}

#[tokio::test]
async fn a_listed_change_is_fetched_and_the_older_file_served_while_that_fails() {
    let fixture = Fixture::new("changed");
    let (old, new) = (
        water_file("KSFO", 70, "a lake"),
        water_file("KSFO", 90, "two lakes"),
    );
    fixture.list(1, Some(section(&[&old]))).await;
    fixture.offer(&old);
    assert_eq!(fixture.water("KSFO").await, old.text());
    fixture.list(2, Some(section(&[&new]))).await;
    for (what, body, _) in bad_bodies(&new) {
        fixture.source.answer(new.key(), body);
        assert_eq!(fixture.water("KSFO").await, old.text(), "{what}");
        assert_eq!(
            fs::read(fixture.kept_path("KSFO")).unwrap(),
            old.bytes,
            "{what}"
        );
        assert_eq!(fixture.kept(), ["KSFO.json.gz"], "{what}");
    }
    fixture.offer(&new);
    assert_eq!(fixture.water("KSFO").await, new.text());
    assert_eq!(fs::read(fixture.kept_path("KSFO")).unwrap(), new.bytes);
    assert_eq!(fixture.water("KSFO").await, new.text());
}

#[tokio::test]
async fn a_kept_file_that_was_damaged_is_fetched_anew_and_never_served() {
    let fixture = Fixture::new("kept-damaged");
    let file = water_file("KSFO", 70, "a lake");
    fixture.list(1, Some(section(&[&file]))).await;
    fixture.place("KSFO", &file.bytes[..30]);
    assert_eq!(fixture.water("KSFO").await, Err(SceneryError::Unavailable));
    fixture.offer(&file);
    assert_eq!(fixture.water("KSFO").await, file.text());
    assert_eq!(fs::read(fixture.kept_path("KSFO")).unwrap(), file.bytes);
}

#[tokio::test]
async fn an_airport_the_list_gives_no_water_has_the_kept_file_or_none() {
    let fixture = Fixture::new("unlisted");
    let (other, kept) = (
        water_file("KOAK", 0, "a bay"),
        water_file("KSFO", 70, "a lake"),
    );
    let sections = [
        ("no list", None),
        ("no section", Some(None)),
        ("a bad section", Some(Some(json!("water.bin")))),
        ("another airport alone", Some(Some(section(&[&other])))),
    ];
    for (release, (what, water)) in (1..).zip(sections) {
        if let Some(water) = water {
            fixture.list(release, water).await;
        }
        assert_eq!(fixture.water("KSFO").await, Ok(None), "{what}");
        fixture.place("KSFO", &kept.bytes);
        assert_eq!(fixture.water("KSFO").await, kept.text(), "{what}");
        fixture.place("KSFO", b"no gzip");
        assert_eq!(fixture.water("KSFO").await, Ok(None), "{what}");
        fs::remove_file(fixture.kept_path("KSFO")).unwrap();
        assert_eq!(fixture.source.fetched(), Vec::<String>::new(), "{what}");
    }
}

#[tokio::test]
async fn water_of_what_is_no_airport_code_is_refused() {
    let fixture = Fixture::new("bad-code");
    let file = water_file("KSFO", 70, "a lake");
    fixture.list(1, Some(section(&[&file]))).await;
    // A file that the first code below would reach.
    fixture.place("KSFO", &file.bytes);
    fs::write(fixture.root().join("K.json.gz"), &file.bytes).unwrap();
    let before = tree(&fixture.root());
    for code in ["../K", "", "ksfo", "KSFOX", "..", "K/O", "CON"] {
        let refused = fixture.water(code).await;
        assert_eq!(refused, Err(SceneryError::NotListed), "{code:?}");
    }
    assert_eq!(fixture.source.fetched(), Vec::<String>::new());
    assert_eq!(tree(&fixture.root()), before);
}

#[test]
fn two_calls_at_once_for_water_fetch_once() {
    run_in_turn(async {
        let fixture = Fixture::new("two-calls");
        let file = water_file("KSFO", 70, "a lake");
        fixture.list(1, Some(section(&[&file]))).await;
        let (is_reached, go_on) = fixture.park(&file);
        let mut first = fixture.spawn_water("KSFO");
        until_parked(&mut first, is_reached).await;
        let second = fixture.spawn_water("KSFO");
        settle().await;
        go_on.send(()).expect("the first call waits");
        assert_eq!(first.await.expect("first task"), file.text());
        assert_eq!(second.await.expect("second task"), file.text());
        assert_eq!(fixture.source.fetched(), [file.key()]);
        assert_eq!(fixture.kept(), ["KSFO.json.gz"]);
    });
}

#[test]
fn a_running_water_fetch_holds_up_no_other_airport_and_no_refresh() {
    run_in_turn(async {
        let fixture = Fixture::new("two-airports");
        let (other, file) = (
            water_file("KOAK", 0, "a bay"),
            water_file("KSFO", 70, "a lake"),
        );
        let water = section(&[&other, &file]);
        fixture.list(1, Some(water.clone())).await;
        let (is_reached, go_on) = fixture.park(&file);
        let mut parked = fixture.spawn_water("KSFO");
        until_parked(&mut parked, is_reached).await;
        let list = vec![Step::Bytes(fixture.signed(2, Some(water)))];
        fixture.source.answer(LIST_URL, list);
        fixture.offer(&other);
        let (store, publisher) = (fixture.store.clone(), fixture.publisher.clone());
        let refresh = tokio::spawn(async move { store.refresh_list(&publisher).await });
        let free = fixture.spawn_water("KOAK");
        settle().await;
        assert!(refresh.is_finished(), "the refresh waits for the water");
        assert!(free.is_finished(), "another airport waits for the water");
        assert_eq!(refresh.await.expect("refresh task"), Ok(()));
        assert_eq!(free.await.expect("free task"), other.text());
        go_on.send(()).expect("the fetch waits");
        assert_eq!(parked.await.expect("parked task"), file.text());
    });
}

#[test]
fn water_asked_for_during_a_refresh_goes_by_the_new_list() {
    run_in_turn(async {
        let fixture = Fixture::new("refresh");
        let file = water_file("KSFO", 70, "a lake");
        let (reached, is_reached) = oneshot::channel();
        let (go_on, may_go_on) = oneshot::channel();
        let list = fixture.signed(1, Some(section(&[&file])));
        let steps = vec![Step::Park(reached, may_go_on), Step::Bytes(list)];
        fixture.source.answer(LIST_URL, steps);
        fixture.offer(&file);
        let (store, publisher) = (fixture.store.clone(), fixture.publisher.clone());
        let mut refresh = tokio::spawn(async move { store.refresh_list(&publisher).await });
        until_parked(&mut refresh, is_reached).await;
        let asked = fixture.spawn_water("KSFO");
        settle().await;
        assert!(!asked.is_finished(), "it did not wait for the list");
        go_on.send(()).expect("the refresh waits");
        assert_eq!(refresh.await.expect("refresh task"), Ok(()));
        assert_eq!(asked.await.expect("water task"), file.text());
    });
}

#[test]
fn a_caller_that_goes_away_leaves_no_file_and_no_lock() {
    run_in_turn(async {
        let fixture = Fixture::new("dropped");
        let file = water_file("KSFO", 70, "a lake");
        fixture.list(1, Some(section(&[&file]))).await;
        let (is_reached, _go_on) = fixture.park(&file);
        let mut dropped = fixture.spawn_water("KSFO");
        until_parked(&mut dropped, is_reached).await;
        dropped.abort();
        assert!(dropped.await.expect_err("aborted").is_cancelled());
        assert_eq!(fixture.kept(), Vec::<String>::new());
        fixture.offer(&file);
        assert_eq!(fixture.water("KSFO").await, file.text());
    });
}

#[tokio::test]
async fn a_linked_water_folder_is_neither_read_nor_written() {
    let fixture = Fixture::new("linked");
    let file = water_file("KSFO", 70, "a lake");
    fixture.list(1, None).await;
    let outside = fixture.dir.0.join("outside");
    fs::create_dir(&outside).unwrap();
    fs::write(outside.join("KSFO.json.gz"), &file.bytes).unwrap();
    fs::write(outside.join("KOAK.json.gz.part"), "half").unwrap();
    link_folder(&fixture.root().join("water"), &outside);
    let before = tree(&outside);
    assert_eq!(fixture.water("KSFO").await, Ok(None));
    let changed = water_file("KSFO", 70, "two lakes");
    fixture.list(2, Some(section(&[&changed]))).await;
    fixture.offer(&changed);
    assert_eq!(fixture.water("KSFO").await, Err(SceneryError::Disk));
    sweep(&fixture.root(), None);
    assert_eq!(tree(&outside), before);
}

#[tokio::test]
async fn the_sweep_deletes_only_half_written_water() {
    let fixture = Fixture::new("sweep");
    fixture.list(1, None).await;
    for name in ["KSFO", "KOAK"] {
        fixture.place(name, b"a kept file");
    }
    fs::write(fixture.kept_path("KSFO").with_extension("gz.part"), "half").unwrap();
    assert_eq!(fixture.kept().len(), 3);
    sweep(&fixture.root(), Some(fixture.publisher.key()));
    assert_eq!(fixture.kept(), ["KOAK.json.gz", "KSFO.json.gz"]);
}

#[test]
fn a_file_that_unpacks_to_more_than_the_limit_is_damaged() {
    let limit = 32 * 1024 * 1024;
    let most = unpack(&gzip(&vec![b' '; limit]));
    assert_eq!(most.expect("the most is unpacked").len(), limit);
    let more = unpack(&gzip(&vec![b' '; limit + 1]));
    // The length alone, since a failure would print the whole text.
    assert_eq!(more.map(|text| text.len()), Err(SceneryError::Damaged));
}

#[tokio::test]
async fn without_a_publisher_water_is_not_available() {
    let fixture = Fixture::new("no-publisher");
    let (changes, _) = tokio::sync::broadcast::channel(1);
    let store = SceneryStore::new(fixture.root());
    let commands = SceneryCommands::<TestSource>::new(store, None, changes);
    assert_eq!(
        commands.water("KSFO").await,
        Err(SceneryError::NotAvailable)
    );
}

// ----- The local folder -----

#[tokio::test]
async fn a_local_folder_gives_its_files_by_airport() {
    let dir = TempDir::new("water-local");
    let file = water_file("KSFO", 0, "a lake");
    fs::write(dir.0.join("water-KSFO.json.gz"), &file.bytes).unwrap();
    fs::write(dir.0.join("water-KOAK.json.gz"), "no gzip").unwrap();
    let host = SceneryHost::new(None, Some(dir.0.clone()));
    let read = |code| host.water(code);
    assert_eq!(read("KSFO").await, file.text());
    assert_eq!(read("KSJC").await, Ok(None));
    assert_eq!(read("KOAK").await, Err(SceneryError::Damaged));
    for code in ["ksfo", "CON", "", "/../water-KSFO"] {
        assert_eq!(read(code).await, Err(SceneryError::NotListed), "{code:?}");
    }
}
