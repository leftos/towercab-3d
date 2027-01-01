//! Tests of the saved cache and the index sent to remote browsers.

use std::collections::{BTreeMap, BTreeSet};
use std::fs;

use crate::conversion::CONVERTER_VERSION;
use crate::msfs::cache::{
    cache_package_path, get_cache_path, load_model_cache, save_model_cache, ModelIndexCache,
    MODEL_CACHE_VERSION,
};
use crate::msfs::listing::{index_source_with_hooks, ListingHooks};
use crate::msfs::remote::{
    find_index_entry, remote_cached_models, remote_index, remote_model_index, IndexLookup,
};
use crate::msfs::source::AIG_SOURCE;
use crate::msfs::store::SourceIndex;
use crate::msfs::tests::{
    entry_keys, host_cached_models, host_model, key_set, livery_folder, model_named, read_cache,
    remote_names, settings_for, write_cache, write_fixture, HostFolders, TempFolder,
};
use crate::msfs::{detect_in, SourceModelInfo};
use crate::settings::host_path_walk::assert_holds_no_host_path;

#[test]
fn save_model_cache_replaces_existing_and_leaves_no_temp() {
    let folder = TempFolder::new();
    let cache_dir = folder.path().join("cache");
    let cache = |models: Vec<SourceModelInfo>| ModelIndexCache {
        version: MODEL_CACHE_VERSION,
        package_path: "C:\\package".to_string(),
        spelled_path: String::new(),
        airplanes_mtime_ns: 0,
        folders: BTreeMap::new(),
        models,
    };

    save_model_cache(&cache_dir, "fsltl", &cache(vec![host_model("fsltl")]));
    let cache_path = cache_dir.join("fsltl_model_cache.json");
    let first = fs::read_to_string(&cache_path).expect("read first cache");
    assert!(first.contains("FSLTL_B738_Southwest"));

    save_model_cache(&cache_dir, "fsltl", &cache(Vec::new()));
    let names: Vec<String> = fs::read_dir(&cache_dir)
        .expect("read cache folder")
        .flatten()
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .collect();
    assert_eq!(names, vec!["fsltl_model_cache.json".to_string()]);
    let second = fs::read_to_string(&cache_path).expect("read second cache");
    assert!(!second.contains("FSLTL_B738_Southwest"));
}

#[test]
fn msfs_index_response_holds_no_host_path() {
    let index = remote_model_index(&[host_model("fsltl")], &[host_model("aig")], true, true);
    assert_holds_no_host_path(&serde_json::to_value(index).expect("serialise index"));
}

#[test]
fn msfs_index_response_sends_only_the_remote_fields() {
    let index = serde_json::to_value(remote_model_index(
        &[host_model("fsltl")],
        &[host_model("aig")],
        false,
        true,
    ))
    .expect("serialise index");
    let top: BTreeSet<String> = index
        .as_object()
        .expect("index is an object")
        .keys()
        .cloned()
        .collect();
    assert_eq!(
        top,
        key_set(&[
            "aig",
            "communityReachable",
            "complete",
            "fsltl",
            "totalCount"
        ])
    );
    assert_eq!(index["totalCount"], 2);
    assert_eq!(index["complete"], false);
    let remote_fields = key_set(&[
        "source",
        "modelName",
        "aircraftType",
        "airlineCode",
        "atcId",
    ]);
    assert_eq!(entry_keys(&index["fsltl"]), remote_fields);
    assert_eq!(entry_keys(&index["aig"]), remote_fields);
}

#[test]
fn msfs_models_response_holds_no_host_path() {
    let models = remote_cached_models(host_cached_models());
    assert_holds_no_host_path(&serde_json::to_value(models).expect("serialise models"));
}

#[test]
fn msfs_models_response_sends_only_the_remote_fields() {
    let models = serde_json::to_value(remote_cached_models(host_cached_models()))
        .expect("serialise models");
    assert_eq!(
        entry_keys(&models),
        key_set(&["model_key", "file_name", "file_size", "converter_version"])
    );
}

#[test]
fn two_index_requests_read_the_cache_file_once() {
    let host = HostFolders::new();
    host.install_aig("T One");
    host.save_aig_index();
    let store = host.store();

    let first = remote_index(&store, &host.settings());
    assert_eq!(remote_names(&first.aig), ["T One"]);
    fs::remove_file(get_cache_path(&host.cache_dir(), "aig")).expect("remove cache file");
    let second = remote_index(&store, &host.settings());

    assert_eq!(
        remote_names(&second.aig),
        ["T One"],
        "the second request must be answered from memory"
    );
}

#[test]
fn a_refused_cache_file_is_read_once() {
    let old_version = r#"{"version": 11, "models": []}"#;
    for content in [None, Some("{ not json"), Some(old_version)] {
        let host = HostFolders::new();
        fs::create_dir_all(host.cache_dir()).expect("create cache folder");
        if let Some(content) = content {
            fs::write(get_cache_path(&host.cache_dir(), "aig"), content).expect("write cache");
        }
        let source = SourceIndex::new(AIG_SOURCE, host.cache_dir());
        let reads = std::cell::Cell::new(0);
        for _ in 0..2 {
            let index = source.index_of_with("C:/package", |cache_dir, name| {
                reads.set(reads.get() + 1);
                load_model_cache(cache_dir, name)
            });
            assert!(index.is_none(), "{content:?} is no index");
        }
        assert_eq!(reads.get(), 1, "reads of a cache file holding {content:?}");
    }
}

#[test]
fn a_cache_file_that_could_not_be_read_is_read_again() {
    let host = HostFolders::new();
    host.install_aig("T One");
    host.save_aig_index();
    let source = SourceIndex::new(AIG_SOURCE, host.cache_dir());
    let package_path = cache_package_path(&host.aig_package());

    let failed = source.index_of_with(&package_path, |_, _| {
        Err(std::io::Error::from(std::io::ErrorKind::PermissionDenied))
    });
    assert!(failed.is_none());
    let index = source.index_of(&package_path);

    let index = index.expect("the file is read again after a read error");
    model_named(&index.models, "T One");
}


#[test]
fn a_changed_community_folder_gets_no_index_of_the_old_one() {
    let host = HostFolders::new();
    host.install_aig("T Old Folder");
    host.save_aig_index();
    let store = host.store();
    let before = remote_index(&store, &host.settings());
    assert_eq!(remote_names(&before.aig), ["T Old Folder"]);
    let new_community = host.0.path().join("Community-new");
    let new_package = new_community.join("aig-aitraffic-oci");
    livery_folder(&new_package, "AIGAIM_T_A320", "A320", "T New Folder");
    let settings = settings_for(&new_community);

    let after = remote_index(&store, &settings);

    assert_eq!(remote_names(&after.aig), Vec::<&str>::new());
    assert_eq!(after.total_count, 0);
    assert!(!after.complete, "the new folder is not listed yet");
    assert!(matches!(
        find_index_entry(&store, &settings, "T Old Folder"),
        IndexLookup::NotListed
    ));
}

#[test]
fn an_older_cache_version_is_never_answered() {
    let host = HostFolders::new();
    host.install_aig("T Old Version");
    host.save_aig_index();
    let mut old = read_cache(&host.cache_dir(), "aig");
    old.version = MODEL_CACHE_VERSION - 1;
    write_cache(&host.cache_dir(), "aig", &old);
    let store = host.store();

    let index = remote_index(&store, &host.settings());

    assert_eq!(remote_names(&index.aig), Vec::<&str>::new());
    assert!(!index.complete, "the package is not listed yet");
    assert!(matches!(
        find_index_entry(&store, &host.settings(), "T Old Version"),
        IndexLookup::NotListed
    ));
}

#[test]
fn a_disabled_source_is_not_sent() {
    let host = HostFolders::new();
    host.install_aig("T Disabled");
    host.save_aig_index();
    let store = host.store();
    let mut settings = host.settings();
    settings.enable_aig = false;

    let index = remote_index(&store, &settings);

    assert_eq!(remote_names(&index.aig), Vec::<&str>::new());
    assert_eq!(index.total_count, 0);
    assert!(index.complete, "a disabled source is not waited for");
    assert!(matches!(
        find_index_entry(&store, &settings, "T Disabled"),
        IndexLookup::Unknown
    ));
}

#[test]
fn a_source_not_listed_yet_makes_the_index_incomplete() {
    let host = HostFolders::new();
    host.install_fsltl("T Not Listed");
    host.install_aig("T Listed");
    let store = host.store();
    host.list_aig(&store);
    let settings = host.settings();

    let index = remote_index(&store, &settings);

    assert_eq!(remote_names(&index.aig), ["T Listed"]);
    assert!(!index.complete, "FSLTL is installed and not listed");
    assert!(matches!(
        find_index_entry(&store, &settings, "T Not Listed"),
        IndexLookup::NotListed
    ));
    let found = find_index_entry(&store, &settings, "T Listed");
    assert!(
        matches!(&found, IndexLookup::Found(model) if model.model_name == "T Listed"),
        "a model of the listed source is found while the other source is not listed"
    );
}

#[test]
fn a_source_without_its_package_does_not() {
    let host = HostFolders::new();
    host.install_aig("T Removed");
    // An FSLTL folder without SimObjects/Airplanes does not count as installed
    write_fixture(&host.fsltl_package().join("manifest.json"), "");
    let store = host.store();
    host.list_aig(&store);
    let listed = remote_index(&store, &host.settings());
    assert_eq!(remote_names(&listed.aig), ["T Removed"]);
    assert!(listed.complete, "FSLTL has nothing to list");
    fs::remove_dir_all(host.aig_package()).expect("remove AIG package");

    let index = remote_index(&store, &host.settings());

    assert_eq!(remote_names(&index.aig), Vec::<&str>::new());
    assert!(index.complete, "a removed package is not waited for");
    assert!(matches!(
        find_index_entry(&store, &host.settings(), "T Removed"),
        IndexLookup::Unknown
    ));
}

#[test]
fn detection_goes_by_the_models_folder_not_a_rules_file() {
    let host = HostFolders::new();
    let community = host.community().display().to_string();
    let store = host.store();
    let detect = || detect_in(&store, &community);
    write_fixture(&host.fsltl_package().join("manifest.json"), "");
    assert!(!detect().fsltl_found, "a folder without SimObjects/Airplanes is no install");
    write_fixture(&host.fsltl_package().join("FSLTL_rules_Option1.vmr"), "");
    host.install_fsltl("T One");
    host.install_aig("T One");
    let found = detect();
    assert!(found.fsltl_found, "FSLTL is found under a renamed rules file");
    assert!(found.aig_found, "AIG is found");
}

#[test]
fn last_sessions_index_is_sent_as_incomplete() {
    let host = HostFolders::new();
    host.install_aig("T Last Session");
    host.save_aig_index();
    let store = host.store();

    let index = remote_index(&store, &host.settings());

    assert_eq!(remote_names(&index.aig), ["T Last Session"]);
    assert!(!index.complete, "the package is not listed in this session yet");
    let found = find_index_entry(&store, &host.settings(), "T Last Session");
    assert!(matches!(&found, IndexLookup::Found(model) if model.model_name == "T Last Session"));
    assert!(matches!(
        find_index_entry(&store, &host.settings(), "T Added Since"),
        IndexLookup::NotListed
    ));
}

#[test]
fn a_listing_that_reuses_last_sessions_index_makes_it_complete() {
    let host = HostFolders::new();
    host.install_aig("T Unchanged");
    host.save_aig_index();
    let store = host.store();
    assert!(!remote_index(&store, &host.settings()).complete, "not listed yet");
    let scanned = std::cell::Cell::new(false);
    let after_folders = || scanned.set(true);
    let hooks = ListingHooks { after_folders: Some(&after_folders), ..Default::default() };

    index_source_with_hooks(&store.aig, &host.aig_package(), None, &|| host.saved_aig(), hooks);

    assert!(!scanned.get(), "an unchanged package is not scanned");
    let index = remote_index(&store, &host.settings());
    assert_eq!(remote_names(&index.aig), ["T Unchanged"]);
    assert!(index.complete);
    assert!(matches!(
        find_index_entry(&store, &host.settings(), "T Nowhere"),
        IndexLookup::Unknown
    ));
}

#[test]
fn a_source_switched_off_is_no_longer_waited_for() {
    let host = HostFolders::new();
    host.install_fsltl("T Switched Off");
    host.install_aig("T Listed");
    let store = host.store();
    host.list_aig(&store);
    let mut settings = host.settings();
    assert!(!remote_index(&store, &settings).complete, "FSLTL is not listed yet");

    settings.enable_fsltl = false;

    assert!(remote_index(&store, &settings).complete);
}

#[test]
fn a_listing_replaces_the_index_requests_get() {
    let host = HostFolders::new();
    host.install_aig("T Before");
    host.save_aig_index();
    let store = host.store();
    let before = remote_index(&store, &host.settings());
    assert_eq!(remote_names(&before.aig), ["T Before"]);
    livery_folder(&host.aig_package(), "AIGAIM_T_B738", "B738", "T Added");

    host.list_aig(&store);

    let after = remote_index(&store, &host.settings());
    assert_eq!(remote_names(&after.aig), ["T Before", "T Added"]);
    assert!(after.complete);
}

#[test]
fn an_index_of_a_folder_out_of_reach_sends_the_converted_models_and_no_path() {
    let host = HostFolders::new();
    host.install_aig("T Converted");
    livery_folder(
        &host.aig_package(),
        "AIGAIM_T_B738",
        "B738",
        "T Source Only",
    );
    host.save_aig_index();
    host.convert("aig", "T Converted", CONVERTER_VERSION);
    fs::remove_dir_all(host.community()).expect("remove Community folder");
    let store = host.store();
    let settings = host.settings();

    let index = remote_index(&store, &settings);

    assert_eq!(remote_names(&index.aig), ["T Converted"]);
    assert_eq!(index.total_count, 1);
    assert!(index.complete, "there is nothing to wait for");
    let sent = serde_json::to_value(index).expect("serialise index");
    assert_eq!(sent["communityReachable"], false);
    assert_holds_no_host_path(&sent);
    let found = find_index_entry(&store, &settings, "T Converted");
    assert!(matches!(&found, IndexLookup::Found(model) if model.model_name == "T Converted"));
    assert!(matches!(
        find_index_entry(&store, &settings, "T Source Only"),
        IndexLookup::Unknown
    ));
}
