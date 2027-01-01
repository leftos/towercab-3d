//! Tests of the index held in memory and of listings that race.

use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{mpsc, Arc};
use std::time::Duration;

use crate::msfs::cache::{cache_package_path, get_cache_path, load_model_cache};
use crate::msfs::listing::{index_source, index_source_with_hooks, ListingHooks};
use crate::msfs::remote::remote_index;
use crate::msfs::source::{saved_package_path, AIG_SOURCE};
use crate::msfs::store::ModelIndexStore;
use crate::msfs::tests::{
    airplanes, livery_folder, marker_model, model_named, read_cache, remote_names, settings_for,
    write_cache, write_fixture, HostFolders,
};
use crate::server::test_logs::with_log_sink;

/// Bounds a wait that only a broken product reaches.
const HANG_GUARD: Duration = Duration::from_secs(300);

/// A log writer that records, at the warning of a failed save, whether a reader could have the
/// AIG index
#[derive(Clone)]
struct ProbeAtSaveWarning {
    store: Arc<ModelIndexStore>,
    index_free: Arc<std::sync::Mutex<Option<bool>>>,
}

impl std::io::Write for ProbeAtSaveWarning {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        if String::from_utf8_lossy(buf).contains("Failed to create cache directory") {
            let free = self.store.aig.held.try_lock().is_some();
            *self.index_free.lock().expect("lock probe result") = Some(free);
        }
        Ok(buf.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

#[test]
fn a_failed_save_still_answers_the_new_index() {
    let host = HostFolders::new();
    host.install_aig("T Unsaved");
    fs::write(host.cache_dir(), "a file where the cache folder belongs").expect("write file");
    let store = Arc::new(host.store());
    let writer = ProbeAtSaveWarning {
        store: Arc::clone(&store),
        index_free: Default::default(),
    };

    with_log_sink(writer.clone(), || {
        host.list_aig(&store);
    });

    let index = remote_index(&store, &host.settings());
    assert_eq!(remote_names(&index.aig), ["T Unsaved"]);
    assert!(index.complete);
    assert_eq!(
        *writer.index_free.lock().expect("lock probe result"),
        Some(true),
        "the save must fail, and must not hold the index while it runs"
    );
}

#[test]
fn a_second_listing_plans_from_memory() {
    let host = HostFolders::new();
    host.install_aig("T Clean");
    livery_folder(&host.aig_package(), "AIGAIM_T_B738", "B738", "T Dirty");
    let store = host.store();
    host.list_aig(&store);
    let mut marked = read_cache(&host.cache_dir(), "aig");
    marked.models.push(marker_model("AIGAIM_T_A320", "T Clean Marker"));
    marked.models.push(marker_model("AIGAIM_T_B738", "T Dirty Marker"));
    store.aig.publish(Arc::new(marked), &|| host.saved_aig());
    fs::remove_file(get_cache_path(&host.cache_dir(), "aig")).expect("remove cache file");
    write_fixture(
        &airplanes(&host.aig_package()).join("AIGAIM_T_B738").join("aircraft.cfg"),
        "[General]\nicao_type_designator=B738\n[fltsim.0]\ntitle=T Dirty Edited\ntexture=TX\n",
    );

    let models = host.list_aig(&store);

    let names: Vec<&str> = models.iter().map(|m| m.model_name.as_str()).collect();
    assert_eq!(
        names,
        ["T Clean", "T Clean Marker", "T Dirty Edited"],
        "the unchanged folder keeps its models from memory and the edited one is read again"
    );
}


// The race tests park one thread at a known point, see whether the lock that must cover that
// point is free, and pick the release order from that, so right and wrong code each run one way.
// The channels live inside the scope: a failed assertion drops the sender and frees the parked
// thread.

#[test]
fn two_listings_at_once_scan_once() {
    let host = HostFolders::new();
    host.install_aig("T One");
    let store = host.store();
    let source = &store.aig;
    let package = host.aig_package();
    let package = package.as_path();
    let scans = AtomicUsize::new(0);
    let scans = &scans;

    let (first, second) = std::thread::scope(|scope| {
        let (parked_tx, parked_rx) = mpsc::channel();
        let (release_tx, release_rx) = mpsc::channel::<()>();
        let (at_lock_tx, at_lock_rx) = mpsc::channel();
        let (scanned_tx, scanned_rx) = mpsc::channel();
        let first = scope.spawn(move || {
            let after_folders = || {
                scans.fetch_add(1, Ordering::SeqCst);
                parked_tx.send(()).expect("signal first scan");
                release_rx.recv().expect("wait for release");
            };
            let hooks = ListingHooks {
                after_folders: Some(&after_folders),
                ..Default::default()
            };
            index_source_with_hooks(source, package, None, &|| Some(cache_package_path(package)), hooks)
        });
        parked_rx.recv_timeout(HANG_GUARD).expect("first listing scans");
        let second = scope.spawn(move || {
            let before_scan_lock = || at_lock_tx.send(()).expect("signal second listing");
            let after_folders = || {
                scans.fetch_add(1, Ordering::SeqCst);
                scanned_tx.send(()).expect("signal second scan");
            };
            let hooks = ListingHooks {
                before_scan_lock: Some(&before_scan_lock),
                after_folders: Some(&after_folders),
            };
            index_source_with_hooks(source, package, None, &|| Some(cache_package_path(package)), hooks)
        });
        at_lock_rx.recv_timeout(HANG_GUARD).expect("second listing starts");
        let scan_free = source.scan.try_lock().is_some();
        if scan_free {
            scanned_rx.recv_timeout(HANG_GUARD).expect("second listing scans");
        }
        release_tx.send(()).expect("release first listing");
        (
            first.join().expect("first listing"),
            second.join().expect("second listing"),
        )
    });

    assert_eq!(scans.load(Ordering::SeqCst), 1, "scans of two listings at once");
    model_named(&first, "T One");
    model_named(&second, "T One");
}

#[test]
fn a_listing_of_an_older_folder_never_replaces_a_newer_one() {
    let host = HostFolders::new();
    host.install_aig("T Older");
    let older = host.aig_package();
    let older = older.as_path();
    let newer = host.0.path().join("Community-new").join("aig-aitraffic-oci");
    livery_folder(&newer, "AIGAIM_T_A320", "A320", "T Newer");
    let newer_settings = settings_for(&host.0.path().join("Community-new"));
    let saved_newer = || saved_package_path(&newer_settings, &AIG_SOURCE);
    let saved_newer = &saved_newer;
    let store = host.store();
    let source = &store.aig;

    let older_models = std::thread::scope(|scope| {
        let (asked_tx, asked_rx) = mpsc::channel();
        let (release_tx, release_rx) = mpsc::channel::<()>();
        let older_listing = scope.spawn(move || {
            let before_scan_lock = || {
                asked_tx.send(()).expect("signal older listing");
                release_rx.recv().expect("wait for release");
            };
            let hooks = ListingHooks {
                before_scan_lock: Some(&before_scan_lock),
                ..Default::default()
            };
            index_source_with_hooks(source, older, None, saved_newer, hooks)
        });
        asked_rx.recv_timeout(HANG_GUARD).expect("older listing asks");
        index_source(source, &newer, None, saved_newer);
        release_tx.send(()).expect("release older listing");
        older_listing.join().expect("older listing")
    });

    let newer_path = cache_package_path(&newer);
    let index = source.index_of(&newer_path).expect("the newer folder's index is kept");
    model_named(&index.models, "T Newer");
    assert_eq!(read_cache(&host.cache_dir(), "aig").package_path, newer_path);
    // The older listing still answers its own caller
    model_named(&older_models, "T Older");
}

/// An older Community folder's AIG package beside the one the settings name, each with a livery
fn older_and_saved_packages() -> (HostFolders, PathBuf) {
    let host = HostFolders::new();
    host.install_aig("T Saved Folder");
    let older = host.0.path().join("Community-older").join("aig-aitraffic-oci");
    livery_folder(&older, "AIGAIM_T_A320", "A320", "T Older Folder");
    (host, older)
}

/// Check that memory and the cache file hold the index of the folder the settings name
fn assert_saved_folder_kept(host: &HostFolders, store: &ModelIndexStore) {
    let index = remote_index(store, &host.settings());
    assert_eq!(remote_names(&index.aig), ["T Saved Folder"]);
    assert!(index.complete, "the saved folder stays listed");
    let file = read_cache(&host.cache_dir(), "aig");
    assert_eq!(Some(file.package_path), host.saved_aig());
    model_named(&file.models, "T Saved Folder");
}

#[test]
fn a_listing_of_an_older_folder_asked_for_last_is_not_kept() {
    let (host, older) = older_and_saved_packages();
    let store = host.store();
    host.list_aig(&store);

    let models = index_source(&store.aig, &older, None, &|| host.saved_aig());

    model_named(&models, "T Older Folder");
    assert_saved_folder_kept(&host, &store);
}

#[test]
fn an_older_folder_asked_for_during_a_scan_does_not_stop_its_publish() {
    let (host, older) = older_and_saved_packages();
    let store = host.store();
    let (host, store, older) = (&host, &store, older.as_path());
    let package = host.aig_package();
    let package = package.as_path();

    std::thread::scope(|scope| {
        let (parked_tx, parked_rx) = mpsc::channel();
        let (release_tx, release_rx) = mpsc::channel::<()>();
        let (asked_tx, asked_rx) = mpsc::channel();
        let saved_listing = scope.spawn(move || {
            let after_folders = || {
                parked_tx.send(()).expect("signal scan");
                release_rx.recv().expect("wait for release");
            };
            let hooks = ListingHooks {
                after_folders: Some(&after_folders),
                ..Default::default()
            };
            index_source_with_hooks(&store.aig, package, None, &|| host.saved_aig(), hooks)
        });
        parked_rx.recv_timeout(HANG_GUARD).expect("saved folder's listing scans");
        let older_listing = scope.spawn(move || {
            let before_scan_lock = || asked_tx.send(()).expect("signal older listing");
            let hooks = ListingHooks {
                before_scan_lock: Some(&before_scan_lock),
                ..Default::default()
            };
            index_source_with_hooks(&store.aig, older, None, &|| host.saved_aig(), hooks)
        });
        asked_rx.recv_timeout(HANG_GUARD).expect("older listing asks");
        release_tx.send(()).expect("release saved folder's listing");
        saved_listing.join().expect("saved folder's listing");
        older_listing.join().expect("older listing");
    });

    assert_saved_folder_kept(host, store);
}

#[test]
fn two_first_requests_parse_the_cache_file_once() {
    let host = HostFolders::new();
    host.install_aig("T One");
    host.save_aig_index();
    let store = host.store();
    let source = &store.aig;
    let package_path = cache_package_path(&host.aig_package());
    let package_path = package_path.as_str();
    let parses = AtomicUsize::new(0);
    let parses = &parses;

    let (first, second) = std::thread::scope(|scope| {
        let (first_tx, first_rx) = mpsc::channel();
        let (release_tx, release_rx) = mpsc::channel::<()>();
        let (second_tx, second_rx) = mpsc::channel();
        let first = scope.spawn(move || {
            source.index_of_with(package_path, |cache_dir, name| {
                parses.fetch_add(1, Ordering::SeqCst);
                first_tx.send(()).expect("signal first read");
                release_rx.recv().expect("wait for release");
                load_model_cache(cache_dir, name)
            })
        });
        first_rx.recv_timeout(HANG_GUARD).expect("first request reads");
        let index_free = source.held.try_lock().is_some();
        let second = scope.spawn(move || {
            source.index_of_with(package_path, |cache_dir, name| {
                parses.fetch_add(1, Ordering::SeqCst);
                second_tx.send(()).expect("signal second read");
                load_model_cache(cache_dir, name)
            })
        });
        if index_free {
            second_rx.recv_timeout(HANG_GUARD).expect("second request reads");
        }
        release_tx.send(()).expect("release first request");
        (
            first.join().expect("first request"),
            second.join().expect("second request"),
        )
    });

    assert_eq!(parses.load(Ordering::SeqCst), 1, "parses for two first requests");
    model_named(&first.expect("first request's index").models, "T One");
    model_named(&second.expect("second request's index").models, "T One");
}

#[test]
fn a_slow_first_load_does_not_replace_a_published_index() {
    let host = HostFolders::new();
    host.install_aig("T Stored");
    host.save_aig_index();
    let store = host.store();
    let source = &store.aig;
    let package_path = cache_package_path(&host.aig_package());
    let package_path = package_path.as_str();
    let mut published = read_cache(&host.cache_dir(), "aig");
    published.models = vec![marker_model("AIGAIM_T_A320", "T Published")];
    let published = Arc::new(published);

    std::thread::scope(|scope| {
        let (reading_tx, reading_rx) = mpsc::channel();
        let (release_tx, release_rx) = mpsc::channel::<()>();
        let (published_tx, published_rx) = mpsc::channel();
        scope.spawn(move || {
            source.index_of_with(package_path, |cache_dir, name| {
                reading_tx.send(()).expect("signal read");
                release_rx.recv().expect("wait for release");
                load_model_cache(cache_dir, name)
            })
        });
        reading_rx.recv_timeout(HANG_GUARD).expect("first request reads");
        let index_free = source.held.try_lock().is_some();
        let publisher = scope.spawn(move || {
            source.publish(published, &|| Some(package_path.to_string()));
            published_tx.send(()).expect("signal publish");
        });
        if index_free {
            published_rx.recv_timeout(HANG_GUARD).expect("index published");
        }
        release_tx.send(()).expect("release first request");
        // Joined here, while the channel the publisher signals on still exists
        publisher.join().expect("publisher");
    });

    let index = source.index_of(package_path).expect("an index in memory");
    let names: Vec<&str> = index.models.iter().map(|m| m.model_name.as_str()).collect();
    assert_eq!(names, ["T Published"]);
}

#[test]
fn an_index_request_during_a_scan_gets_the_previous_index() {
    let host = HostFolders::new();
    host.install_aig("T Before");
    let store = host.store();
    let source = &store.aig;
    let package = host.aig_package();
    let package = package.as_path();
    host.list_aig(&store);
    livery_folder(package, "AIGAIM_T_B738", "B738", "T Added");

    let during = std::thread::scope(|scope| {
        let (parked_tx, parked_rx) = mpsc::channel();
        let (release_tx, release_rx) = mpsc::channel::<()>();
        let listing = scope.spawn(move || {
            let after_folders = || {
                parked_tx.send(()).expect("signal scan");
                release_rx.recv().expect("wait for release");
            };
            let hooks = ListingHooks {
                after_folders: Some(&after_folders),
                ..Default::default()
            };
            index_source_with_hooks(source, package, None, &|| Some(cache_package_path(package)), hooks)
        });
        parked_rx.recv_timeout(HANG_GUARD).expect("listing scans");
        let index_free = source.held.try_lock().is_some();
        let during = index_free.then(|| remote_index(&store, &host.settings()));
        release_tx.send(()).expect("release listing");
        listing.join().expect("listing");
        during
    });

    let during = during.expect("a reader would wait for the scan");
    assert_eq!(remote_names(&during.aig), ["T Before"]);
    assert!(during.complete);
    let after = remote_index(&store, &host.settings());
    assert_eq!(remote_names(&after.aig), ["T Before", "T Added"]);
}

/// The host's saved AIG index, re-saved with these two package paths; an empty spelled one is
/// left out of the file
fn save_aig_paths(host: &HostFolders, package_path: &str, spelled_path: &str) {
    host.install_aig("T One");
    host.save_aig_index();
    let mut cache = read_cache(&host.cache_dir(), "aig");
    cache.package_path = package_path.to_string();
    cache.spelled_path = spelled_path.to_string();
    write_cache(&host.cache_dir(), "aig", &cache);
    if spelled_path.is_empty() {
        host.forget_spelled_path();
    }
}

#[test]
fn a_saved_index_is_found_by_its_spelled_path() {
    let host = HostFolders::new();
    save_aig_paths(&host, r"\\server\share\package", "Z:/package");

    let found = host.store().aig.saved_for("Z:/package");

    model_named(
        &found.expect("the index of the spelled path").models,
        "T One",
    );
}

#[test]
fn a_saved_index_without_a_spelled_path_is_found_by_its_canonical_one() {
    let host = HostFolders::new();
    save_aig_paths(&host, "Z:/package", "");

    let found = host.store().aig.saved_for("Z:/package");

    model_named(
        &found.expect("the index of the canonical path").models,
        "T One",
    );
}

#[test]
fn a_saved_index_of_another_folder_is_not_found() {
    let host = HostFolders::new();
    save_aig_paths(&host, "Z:/package", "Y:/other");

    assert!(
        host.store().aig.saved_for("Z:/package").is_none(),
        "spelled as another folder"
    );
    assert!(
        host.store().aig.saved_for("X:/third").is_none(),
        "neither path"
    );
}
