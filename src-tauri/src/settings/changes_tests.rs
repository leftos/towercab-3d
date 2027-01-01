//! What the host stores when pages that do not know of each other's saves each send their changes.

use std::sync::{Arc, Barrier};
use std::thread;

use serde_json::{json, Value};

use super::changes::{every_setting_of, with_changes, write_host_settings};
use super::tests::{collect_leaf_paths, populated, value_at, TempSettingsFile};
use super::*;

/// A whole camera view turned to `heading`.
fn view(heading: f64) -> Value {
    json!({
        "heading": heading, "pitch": -5.0, "fov": 60.0,
        "positionOffsetX": 0.0, "positionOffsetY": 0.0, "positionOffsetZ": 0.0,
    })
}

/// A whole bookmark turned to `heading`.
fn bookmark(heading: f64, name: &str) -> Value {
    let mut bookmark = view(heading);
    bookmark["viewMode"] = json!("3d");
    bookmark["topdownAltitude"] = json!(3000.0);
    bookmark["name"] = json!(name);
    bookmark
}

/// A bookmark nobody named, as the file holds it.
fn unnamed(heading: f64) -> Value {
    let mut bookmark = bookmark(heading, "");
    let fields = bookmark.as_object_mut().expect("a bookmark is an object");
    fields.remove("name");
    bookmark
}

/// The changes of a page that changed `part` of KOAK.
fn koak(part: Value) -> Value {
    json!({ "viewports": { "airportConfigs": { "KOAK": part } } })
}

fn bookmarks(changes: Value) -> Value {
    koak(json!({ "bookmarks": changes }))
}

/// A settings file with the two kinds of page that write it.
struct Host(TempSettingsFile);

impl Host {
    /// A host whose file holds `populated()`, and `config` for KOAK.
    fn with(name: &str, config: Value) -> Self {
        let mut settings = every_setting_of(&populated());
        settings["viewports"]["airportConfigs"]["KOAK"] = config;
        let settings = serde_json::from_value(settings).expect("parse the seeded settings");
        let file = TempSettingsFile::new(&format!("changes-{name}"));
        write_settings_file(&file.0, &settings).expect("seed the settings file");
        Host(file)
    }

    /// The desktop window's save. Its whole copy holds the defaults, so whatever is stored of it
    /// shows.
    fn desktop(&self, changes: Value) -> Result<(), String> {
        let flag = AtomicBool::new(false);
        let whole = GlobalSettings::default();
        write_host_settings(&self.0 .0, whole, changes, &flag, |_, _| {})
    }

    fn browser(&self, changes: Value) -> Result<(), String> {
        apply_remote_write(&self.0 .0, changes).map(|_| ())
    }

    fn text(&self) -> String {
        fs::read_to_string(&self.0 .0).expect("read the settings file")
    }

    fn stored(&self) -> Value {
        serde_json::from_str(&self.text()).expect("parse the settings file")
    }

    fn koak(&self) -> Value {
        self.stored()["viewports"]["airportConfigs"]["KOAK"].clone()
    }
}

/// KOAK as the file holds it after a browser saved `first`, and then the desktop, which has not
/// heard of it, saved `second`. The other order of the two must store the same.
fn koak_after(name: &str, config: Value, first: Value, second: Value) -> Value {
    let host = Host::with(name, config.clone());
    host.browser(first.clone()).expect("browser write");
    host.desktop(second.clone()).expect("desktop write");
    let other = Host::with(&format!("{name}-other"), config);
    other.desktop(first).expect("desktop write");
    other.browser(second).expect("browser write");
    assert_eq!(host.koak(), other.koak(), "the two writers merge alike");
    host.koak()
}

#[test]
fn a_desktop_save_keeps_a_bookmark_a_browser_saved_meanwhile() {
    let saved = bookmarks(json!({ "5": bookmark(50.0, "ramp") }));
    for (name, second) in [
        ("adds", bookmarks(json!({ "6": bookmark(60.0, "gate") }))),
        ("setting", json!({ "display": { "leaderDistance": 3 } })),
        (
            "airport",
            json!({ "airports": { "recentAirports": ["KOAK"] } }),
        ),
    ] {
        let config = json!({ "bookmarks": { "1": bookmark(10.0, "tower") } });
        let koak = koak_after(name, config, saved.clone(), second);
        assert_eq!(koak["bookmarks"]["1"], bookmark(10.0, "tower"), "{name}");
        assert_eq!(koak["bookmarks"]["5"], bookmark(50.0, "ramp"), "{name}");
        let added = koak["bookmarks"].get("6").is_some();
        assert_eq!(added, name == "adds", "{name}");
    }
}

#[test]
fn a_bookmark_saved_twice_in_one_slot_is_the_last_one() {
    let koak = koak_after(
        "same-slot",
        json!({}),
        bookmarks(json!({ "5": bookmark(50.0, "first") })),
        bookmarks(json!({ "5": bookmark(55.0, "second") })),
    );
    assert_eq!(
        koak,
        json!({ "bookmarks": { "5": bookmark(55.0, "second") } })
    );
}

#[test]
fn deleting_the_last_bookmark_stores_an_empty_list() {
    let host = Host::with(
        "last",
        json!({ "bookmarks": { "5": bookmark(50.0, "ramp") } }),
    );
    host.browser(bookmarks(json!({ "5": null })))
        .expect("browser write");
    assert_eq!(host.koak(), json!({ "bookmarks": {} }));

    host.desktop(json!({ "display": { "leaderDistance": 3 } }))
        .expect("desktop write");
    assert_eq!(host.koak(), json!({ "bookmarks": {} }), "another save");
    let view = read_remote_view(&host.0 .0).expect("remote read");
    let held = &view.viewports.airport_configs["KOAK"].bookmarks;
    assert!(held.as_ref().is_some_and(|held| held.is_empty()));
}

#[test]
fn an_airport_without_a_bookmark_list_stores_none() {
    let host = Host::with("no-list", json!({ "datablockPosition": 7 }));
    host.desktop(koak(json!({ "datablockPosition": 9 })))
        .expect("desktop write");
    assert_eq!(host.koak(), json!({ "datablockPosition": 9 }));
}

#[test]
fn a_new_name_keeps_the_view_saved_meanwhile() {
    let koak = koak_after(
        "rename",
        json!({ "bookmarks": { "5": bookmark(50.0, "ramp") } }),
        bookmarks(json!({ "5": bookmark(55.0, "ramp") })),
        bookmarks(json!({ "5": { "name": "Final 30" } })),
    );
    assert_eq!(
        koak,
        json!({ "bookmarks": { "5": bookmark(55.0, "Final 30") } })
    );
}

#[test]
fn a_bookmark_saved_again_takes_its_own_view_and_name() {
    let mut nameless = bookmark(55.0, "");
    nameless["name"] = Value::Null;
    for (name, saved, expected) in [
        ("named", bookmark(55.0, "gate"), bookmark(55.0, "gate")),
        ("nameless", nameless, unnamed(55.0)),
    ] {
        let koak = koak_after(
            name,
            json!({ "bookmarks": { "5": bookmark(50.0, "ramp") } }),
            bookmarks(json!({ "5": { "name": "Final 30" } })),
            bookmarks(json!({ "5": saved })),
        );
        assert_eq!(koak, json!({ "bookmarks": { "5": expected } }), "{name}");
    }
}

#[test]
fn a_bookmark_renamed_twice_has_the_last_name() {
    for (name, second, expected) in [
        ("other-name", json!("gate"), bookmark(50.0, "gate")),
        ("name-cleared", Value::Null, unnamed(50.0)),
    ] {
        let koak = koak_after(
            name,
            json!({ "bookmarks": { "5": bookmark(50.0, "ramp") } }),
            bookmarks(json!({ "5": { "name": "Final 30" } })),
            bookmarks(json!({ "5": { "name": second } })),
        );
        assert_eq!(koak, json!({ "bookmarks": { "5": expected } }), "{name}");
    }
}

#[test]
fn a_new_name_for_a_deleted_bookmark_stores_nothing() {
    let koak = koak_after(
        "rename-deleted",
        json!({ "bookmarks": { "5": bookmark(50.0, "ramp") } }),
        bookmarks(json!({ "5": null })),
        bookmarks(json!({ "5": { "name": "Final 30" } })),
    );
    assert_eq!(koak, json!({ "bookmarks": {} }));
}

#[test]
fn a_new_name_where_the_host_knows_no_bookmarks_starts_no_list() {
    let host = Host::with("rename-no-list", json!({ "datablockPosition": 7 }));
    host.desktop(bookmarks(json!({ "5": { "name": "Final 30" } })))
        .expect("desktop write");
    assert_eq!(host.koak(), json!({ "datablockPosition": 7 }));
}

#[test]
fn a_bookmark_changed_meanwhile_is_still_deleted() {
    for (name, first) in [
        ("renamed", json!({ "name": "Final 30" })),
        ("saved-again", bookmark(55.0, "gate")),
    ] {
        let koak = koak_after(
            name,
            json!({ "bookmarks": { "5": bookmark(50.0, "ramp") } }),
            bookmarks(json!({ "5": first })),
            bookmarks(json!({ "5": null })),
        );
        assert_eq!(koak, json!({ "bookmarks": {} }), "{name}");
    }
}

#[test]
fn a_bookmark_saved_again_after_its_deletion_is_a_new_one() {
    let koak = koak_after(
        "saved-after-delete",
        json!({ "bookmarks": { "5": bookmark(50.0, "ramp") } }),
        bookmarks(json!({ "5": null })),
        bookmarks(json!({ "5": bookmark(55.0, "gate") })),
    );
    assert_eq!(
        koak,
        json!({ "bookmarks": { "5": bookmark(55.0, "gate") } })
    );
}

#[test]
fn a_default_view_is_stored_whole() {
    let mut tall = view(10.0);
    tall["topdownAltitude"] = json!(3000.0);
    for part in ["default3d", "default2d"] {
        let koak = koak_after(
            part,
            json!({}),
            koak(json!({ part: tall })),
            koak(json!({ part: view(20.0) })),
        );
        assert_eq!(koak, json!({ part: view(20.0) }), "{part}");
    }
}

#[test]
fn a_default_view_and_another_part_of_the_airport_are_both_kept() {
    for (name, second) in [
        ("with-2d", json!({ "default2d": view(20.0) })),
        (
            "with-bookmark",
            json!({ "bookmarks": { "5": bookmark(50.0, "ramp") } }),
        ),
        ("with-label", json!({ "datablockPosition": 9 })),
    ] {
        let first = json!({ "default3d": view(10.0) });
        let stored = koak_after(name, json!({}), koak(first.clone()), koak(second.clone()));
        let mut expected = first;
        for (key, value) in second.as_object().expect("a part is an object") {
            expected[key] = value.clone();
        }
        assert_eq!(stored, expected, "{name}");
    }
}

#[test]
fn the_last_label_position_is_stored() {
    let koak = koak_after(
        "label",
        json!({ "datablockPosition": 7 }),
        koak(json!({ "datablockPosition": 9 })),
        koak(json!({ "datablockPosition": 3 })),
    );
    assert_eq!(koak, json!({ "datablockPosition": 3 }));
}

#[test]
fn an_import_keeps_the_bookmark_saved_meanwhile() {
    let held = json!({ "bookmarks": { "1": bookmark(10.0, "one"), "2": bookmark(20.0, "two") } });
    let added = bookmarks(json!({ "9": bookmark(90.0, "nine") }));
    let merged = koak_after(
        "import-merge",
        held.clone(),
        added.clone(),
        bookmarks(json!({ "2": bookmark(25.0, "file"), "3": bookmark(35.0, "file") })),
    );
    assert_eq!(
        merged["bookmarks"],
        json!({
            "1": bookmark(10.0, "one"), "2": bookmark(25.0, "file"),
            "3": bookmark(35.0, "file"), "9": bookmark(90.0, "nine"),
        })
    );

    let imported = json!({ "1": null, "2": bookmark(25.0, "file") });
    let replaced = koak_after(
        "import-replace",
        held.clone(),
        added.clone(),
        bookmarks(imported.clone()),
    );
    assert_eq!(
        replaced["bookmarks"],
        json!({ "2": bookmark(25.0, "file"), "9": bookmark(90.0, "nine") })
    );

    let mut heard = imported;
    heard["9"] = Value::Null;
    let replaced = koak_after("import-replace-heard", held, added, bookmarks(heard));
    assert_eq!(
        replaced["bookmarks"],
        json!({ "2": bookmark(25.0, "file") })
    );
}

#[test]
fn null_outside_bookmarks_is_a_value() {
    let host = Host::with("null", json!({}));
    assert!(!host.stored()["msfsModels"]["cacheLimitMB"].is_null());
    host.desktop(json!({ "msfsModels": { "cacheLimitMB": null } }))
        .expect("desktop write");
    let stored = host.stored();
    assert_eq!(stored["msfsModels"].get("cacheLimitMB"), Some(&Value::Null));
    assert_eq!(stored["msfsModels"]["cacheDirectory"], json!("D:/cache"));
}

#[test]
fn an_unknown_key_is_ignored() {
    let host = Host::with("unknown", json!({}));
    let before = host.stored();
    host.desktop(json!({ "nobody": { "a": 1 }, "display": { "nobody": 2 } }))
        .expect("desktop write");
    assert_eq!(host.stored(), before);
}

#[test]
fn changes_of_a_wrong_type_leave_the_file_as_it_was() {
    let host = Host::with(
        "wrong-type",
        json!({ "bookmarks": { "5": bookmark(50.0, "ramp") } }),
    );
    let before = host.text();
    for changes in [
        json!({ "display": { "leaderDistance": "far" } }),
        json!({ "display": [1] }),
        json!({ "airports": { "recentAirports": { "0": "KOAK" } } }),
        json!({ "msfsModels": { "cacheDirectory": "D:/other", "textureScale": 5 } }),
        koak(Value::Null),
        koak(json!({ "default3d": [1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0] })),
        koak(json!({ "default3d": { "heading": 1.0 } })),
        bookmarks(json!({ "5": { "heading": 1.0 } })),
        bookmarks(json!({ "5": 7 })),
        bookmarks(json!({ "5": { "name": 7 } })),
        Value::Null,
    ] {
        let flag = AtomicBool::new(false);
        let mut shown = 0;
        let whole = GlobalSettings::default();
        write_host_settings(&host.0 .0, whole, changes.clone(), &flag, |_, _| shown += 1)
            .expect_err("a desktop change of a wrong type");
        assert_eq!(shown, 0, "a refused write compared its folders: {changes}");
        host.browser(changes.clone())
            .expect_err("a browser change of a wrong type");
        assert_eq!(host.text(), before, "{changes}");
    }
}

#[test]
fn the_merged_model_settings_are_compared_before_they_are_stored() {
    let host = Host::with("compared", json!({}));
    let mut compared = Vec::new();
    write_host_settings(
        &host.0 .0,
        GlobalSettings::default(),
        json!({ "msfsModels": { "cacheLimitMB": 600 } }),
        &AtomicBool::new(false),
        |old, new| {
            for models in [old, new] {
                compared.push((models.cache_directory.clone(), models.cache_limit_mb));
            }
        },
    )
    .expect("desktop write");
    let folder = populated().msfs_models.cache_directory;
    let limit = populated().msfs_models.cache_limit_mb;
    assert_eq!(compared, [(folder.clone(), limit), (folder, Some(600))]);
}

#[test]
fn a_change_over_a_damaged_file_stores_the_whole_settings() {
    for damaged in [Some("{ not json"), None] {
        let file = TempSettingsFile::new("changes-damaged");
        if let Some(text) = damaged {
            fs::write(&file.0, text).expect("seed a damaged file");
        }
        let mut whole = populated();
        whole.vnas_tokens = None;
        let changes = json!({ "display": { "leaderDistance": 2 } });
        let flag = AtomicBool::new(false);
        write_host_settings(&file.0, whole.clone(), changes, &flag, |_, _| {})
            .expect("desktop write");
        let stored = read_settings_file(&file.0).expect("read back");
        assert_eq!(
            every_setting_of(&stored),
            every_setting_of(&whole),
            "{damaged:?}"
        );
    }
}

/// A different value of the same JSON type.
fn changed(value: &Value) -> Value {
    match value {
        Value::String(text) => json!(format!("CHANGED-{text}")),
        Value::Bool(flag) => json!(!flag),
        Value::Array(_) => json!(["CHANGED"]),
        Value::Number(number) => match number.as_u64() {
            Some(whole) => json!(whole + 1),
            None => json!(number.as_f64().expect("a finite number") + 1.0),
        },
        other => panic!("no changed value for {other}"),
    }
}

/// The value at `path`, where `name[]` stands for the first entry of the list `name`.
fn leaf_mut<'a>(settings: &'a mut Value, path: &str) -> &'a mut Value {
    path.split('.')
        .fold(settings, |node, part| match part.strip_suffix("[]") {
            Some(list) => &mut node[list][0],
            None => &mut node[part],
        })
}

/// The part of the settings a page sends when the value at `path` changes: that value, the list
/// it stands in, or the view it belongs to.
fn sent_path(path: &str) -> String {
    let parts: Vec<&str> = path
        .split('.')
        .map(|part| part.trim_end_matches("[]"))
        .collect();
    let length = match parts[..] {
        ["viewports", "airportConfigs", _, "bookmarks", _, "name"] => 6,
        ["viewports", "airportConfigs", _, "bookmarks", ..] => 5,
        ["viewports", "airportConfigs", ..] => 4,
        _ => parts.len(),
    };
    parts[..length].join(".")
}

/// The changes that give the part at `path` the value `value`.
fn changes_at(path: &str, value: Value) -> Value {
    path.rsplit('.')
        .fold(value, |inner, key| json!({ key: inner }))
}

#[test]
fn a_change_of_one_value_alters_that_value_alone() {
    let host = populated();
    let before = every_setting_of(&host);
    let mut paths = Vec::new();
    collect_leaf_paths(&before, "", &mut paths);
    assert!(!paths.is_empty(), "no settings to change");
    for path in paths {
        let mut expected = before.clone();
        let leaf = leaf_mut(&mut expected, &path);
        *leaf = changed(leaf);
        let sent = sent_path(&path);
        let value = value_at(&expected, &sent).expect("the sent part exists");
        let changes = changes_at(&sent, value.clone());

        let merged = with_changes(&host, changes).expect("merge the change");

        assert_eq!(every_setting_of(&merged), expected, "{path}");
    }
}

#[test]
fn remote_changes_keep_every_host_owned_field() {
    let host = Host::with("host-owned", json!({}));
    let before = host.stored();
    let kept: Vec<&str> = FIELD_CLASSES
        .iter()
        .filter(|(_, class)| *class != FieldClass::Public)
        .map(|(path, _)| *path)
        .collect();
    assert!(!kept.is_empty(), "no host-owned field");
    for path in kept {
        let held = value_at(&before, path).expect("a host-owned field is stored");
        host.browser(changes_at(path, changed(held)))
            .expect("browser write");
        assert_eq!(host.stored(), before, "a browser changed {path}");
    }
}

#[test]
fn two_pages_that_save_at_once_both_keep_their_bookmark() {
    let host = Arc::new(Host::with("at-once", json!({})));
    let start = Arc::new(Barrier::new(2));
    let writers = [("5", true), ("6", false)].map(|(slot, is_desktop)| {
        let (host, start) = (Arc::clone(&host), Arc::clone(&start));
        thread::spawn(move || {
            let changes = bookmarks(json!({ slot: bookmark(50.0, slot) }));
            start.wait();
            if is_desktop {
                host.desktop(changes)
            } else {
                host.browser(changes)
            }
        })
    });
    for writer in writers {
        writer.join().expect("writer thread").expect("write");
    }
    assert_eq!(
        host.koak(),
        json!({ "bookmarks": { "5": bookmark(50.0, "5"), "6": bookmark(50.0, "6") } })
    );
}

/// The cases the page's own merge (src/renderer/stores/settingsChanges.ts) is tested against too,
/// committed at the repo root. A case's settings hold only the sections it is about.
const CHANGES_FIXTURE: &str = concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../tests/fixtures/settings-changes.json"
);

/// The default settings with the sections a fixture case holds in the place of theirs.
fn with_sections(sections: &Value) -> GlobalSettings {
    let mut settings = every_setting_of(&GlobalSettings::default());
    for (name, section) in sections.as_object().expect("sections are an object") {
        settings[name] = section.clone();
    }
    serde_json::from_value(settings).expect("parse the settings of a fixture case")
}

#[test]
fn the_shared_cases_merge_as_written() {
    let text = fs::read_to_string(CHANGES_FIXTURE).expect("read the settings changes fixture");
    let cases: Vec<Value> = serde_json::from_str(&text).expect("parse the fixture");
    assert!(!cases.is_empty(), "no cases");
    for case in cases {
        let known = with_sections(&case["known"]);
        let merged = with_changes(&known, case["changes"].clone()).expect("merge a fixture case");
        assert_eq!(
            every_setting_of(&merged),
            every_setting_of(&with_sections(&case["expected"])),
            "{}",
            case["name"]
        );
    }
}
