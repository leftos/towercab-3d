//! Tests of a Community folder that cannot be reached.

use std::fs;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

use crate::conversion::CONVERTER_VERSION;
use crate::msfs::cache::get_cache_path;
use crate::msfs::listing::{list_package, ListingHost};
use crate::msfs::remote::remote_index;
use crate::msfs::source::{community_in_reach, saved_package_path};
use crate::msfs::store::{ModelIndexStore, SourceIndex};
use crate::msfs::tests::{livery_folder, read_cache, HostFolders, TempFolder};
use crate::msfs::{detect_in, MSFSDetectionResult, SourceModelInfo};
use crate::normalize_path_string;
use crate::settings::MsfsModelSettings;

#[test]
fn a_listing_writes_the_spelled_package_path() {
    let host = HostFolders::new();
    host.install_aig("T One");

    host.save_aig_index();

    let saved = read_cache(&host.cache_dir(), "aig");
    assert_eq!(
        saved.spelled_path,
        normalize_path_string(&host.aig_package())
    );
}

#[test]
fn a_listing_that_reuses_a_file_without_the_spelled_path_writes_it() {
    let host = HostFolders::new();
    host.install_aig("T One");
    host.save_aig_index();
    host.forget_spelled_path();
    let store = host.store();

    host.list_aig(&store);

    let saved = read_cache(&host.cache_dir(), "aig");
    assert_eq!(
        saved.spelled_path,
        normalize_path_string(&host.aig_package())
    );
}

/// A host with both sources listed, each with a converted livery and one that is not, whose
/// Community folder is then gone
fn host_without_its_community_folder() -> HostFolders {
    let host = listed_host();
    host.convert("fsltl", "T FSLTL Converted", CONVERTER_VERSION);
    host.convert("aig", "T AIG Converted", CONVERTER_VERSION);
    remove_community(&host);
    host
}

/// A host with both sources listed, two liveries each
fn listed_host() -> HostFolders {
    let host = HostFolders::new();
    host.install_fsltl("T FSLTL Converted");
    livery_folder(
        &host.fsltl_package(),
        "FSLTL_A320_T",
        "A320",
        "T FSLTL Source Only",
    );
    host.install_aig("T AIG Converted");
    livery_folder(
        &host.aig_package(),
        "AIGAIM_T_B738",
        "B738",
        "T AIG Source Only",
    );
    let store = host.store();
    for source in [&store.fsltl, &store.aig] {
        list(&host, &store, source, &host.settings());
    }
    host
}

fn remove_community(host: &HostFolders) {
    fs::remove_dir_all(host.community()).expect("remove Community folder");
}

/// The titles a listing command answers for the source's package under `settings`, in order
fn list(
    host: &HostFolders,
    store: &ModelIndexStore,
    source: &SourceIndex,
    settings: &MsfsModelSettings,
) -> Vec<String> {
    let aig = source.config.source == "aig";
    let package = if aig {
        host.aig_package()
    } else {
        host.fsltl_package()
    };
    let saved_package = || saved_package_path(settings, &source.config);
    let listing_host = ListingHost {
        app: None,
        saved_package: &saved_package,
        settings: &|| Ok(settings.clone()),
    };
    let models = list_package(store, source, &package, &listing_host).expect("list");
    titles(models)
}

fn titles(models: Vec<SourceModelInfo>) -> Vec<String> {
    let mut titles: Vec<String> = models.into_iter().map(|model| model.model_name).collect();
    titles.sort();
    titles
}

fn detect(host: &HostFolders, store: &ModelIndexStore) -> MSFSDetectionResult {
    detect_in(store, &host.community().display().to_string())
}

#[test]
fn only_a_folder_that_can_be_listed_is_in_reach() {
    let folder = TempFolder::new();
    let file = folder.path().join("file");
    fs::write(&file, "").expect("write file");

    assert!(community_in_reach(folder.path()));
    assert!(
        !community_in_reach(&folder.path().join("gone")),
        "a folder that is gone"
    );
    assert!(!community_in_reach(&file), "a path that cannot be listed");
}

#[test]
fn a_folder_out_of_reach_offers_the_converted_models_only() {
    let host = host_without_its_community_folder();
    let store = host.store();
    let settings = host.settings();

    let found = detect(&host, &store);

    assert!(!found.community_reachable);
    assert!(found.fsltl_found && found.aig_found);
    let fsltl = normalize_path_string(&host.fsltl_package());
    let aig = normalize_path_string(&host.aig_package());
    assert_eq!((found.fsltl_path, found.aig_path), (Some(fsltl), Some(aig)));
    assert_eq!(
        list(&host, &store, &store.fsltl, &settings),
        ["T FSLTL Converted"]
    );
    assert_eq!(
        list(&host, &store, &store.aig, &settings),
        ["T AIG Converted"]
    );
}

#[test]
fn a_folder_out_of_reach_with_nothing_converted_finds_nothing() {
    let host = listed_host();
    remove_community(&host);
    let store = host.store();
    let settings = host.settings();

    let found = detect(&host, &store);

    assert!(!found.community_reachable);
    assert!(!found.fsltl_found && !found.aig_found);
    assert_eq!((found.fsltl_path, found.aig_path), (None, None));
    assert!(list(&host, &store, &store.aig, &settings).is_empty());
}

#[test]
fn a_source_switched_off_is_detected_but_not_listed_out_of_reach() {
    let host = host_without_its_community_folder();
    let store = host.store();
    let mut settings = host.settings();
    settings.enable_aig = false;

    let found = detect(&host, &store);

    assert!(
        found.aig_found,
        "it can be switched on while the folder is out of reach"
    );
    let aig = normalize_path_string(&host.aig_package());
    assert_eq!(found.aig_path, Some(aig));
    assert!(list(&host, &store, &store.aig, &settings).is_empty());
    assert!(remote_index(&store, &settings).aig.is_empty());
}

#[test]
fn a_failed_converted_lookup_still_says_the_folder_is_out_of_reach() {
    let host = listed_host();
    remove_community(&host);
    let store = ModelIndexStore::new(host.cache_dir(), || Err("unreadable".to_string()));
    let settings = host.settings();

    let found = detect(&host, &store);

    assert!(!found.community_reachable);
    assert!(!found.fsltl_found && !found.aig_found);
    assert_eq!((found.fsltl_path, found.aig_path), (None, None));
    assert!(
        !remote_index(&store, &settings).complete,
        "a browser asks again"
    );
}

#[test]
fn the_converted_models_are_fetched_once_per_request() {
    let host = host_without_its_community_folder();
    let fetches = Arc::new(AtomicUsize::new(0));
    let counted = Arc::clone(&fetches);
    let store = ModelIndexStore::new(host.cache_dir(), move || {
        counted.fetch_add(1, Ordering::SeqCst);
        Ok(Vec::new())
    });
    let settings = host.settings();

    detect(&host, &store);
    assert_eq!(
        fetches.swap(0, Ordering::SeqCst),
        1,
        "fetches for a detection"
    );
    remote_index(&store, &settings);
    assert_eq!(
        fetches.swap(0, Ordering::SeqCst),
        1,
        "fetches for a browser's index"
    );
}

#[test]
fn a_model_of_an_older_converter_is_not_offered_out_of_reach() {
    let host = listed_host();
    host.convert("aig", "T AIG Converted", CONVERTER_VERSION - 1);
    host.convert("aig", "T AIG Source Only", CONVERTER_VERSION);
    remove_community(&host);
    let store = host.store();

    let offered = list(&host, &store, &store.aig, &host.settings());

    assert_eq!(offered, ["T AIG Source Only"]);
}

#[test]
fn a_listing_out_of_reach_leaves_the_saved_index_as_it_is() {
    let host = host_without_its_community_folder();
    let path = get_cache_path(&host.cache_dir(), "aig");
    let before = fs::read(&path).expect("read cache file");
    let store = host.store();

    detect(&host, &store);
    list(&host, &store, &store.aig, &host.settings());

    assert_eq!(fs::read(&path).expect("read cache file"), before);
}

#[test]
fn a_folder_back_in_reach_is_detected_and_listed_as_before() {
    let host = host_without_its_community_folder();
    let store = host.store();
    let settings = host.settings();
    assert_eq!(
        list(&host, &store, &store.aig, &settings),
        ["T AIG Converted"]
    );
    livery_folder(&host.aig_package(), "AIGAIM_T_A320", "A320", "T AIG Back");

    let found = detect(&host, &store);

    assert!(found.community_reachable);
    assert!(found.aig_found);
    assert!(!found.fsltl_found, "only the AIG package is back");
    assert_eq!(list(&host, &store, &store.aig, &settings), ["T AIG Back"]);
}
