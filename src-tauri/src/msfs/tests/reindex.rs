//! Tests of which folders a changed package scans again.

use std::collections::BTreeSet;
use std::fs;

use crate::msfs::SourceModelInfo;
use crate::msfs::cache::{
    cache_package_path, dir_mtime_ns, fingerprint_folders, get_cache_path, MODEL_CACHE_VERSION,
};
use crate::msfs::listing::list_models_unified;
use crate::msfs::plan::{borrowing_folders, plan_index, IndexPlan};
use crate::msfs::tests::{
    add_marker, age_stored_folder_mtime, aig_config, airplanes, has_component, index_aig,
    index_aig_with_hook, livery_folder, marker_model, model_named, read_cache, write_cache,
    write_fixture, TempFolder,
};

fn model_with_paths(
    folder_name: &str,
    gltf_path: &str,
    texture_dirs: &[&str],
) -> SourceModelInfo {
    SourceModelInfo {
        source: "aig".to_string(),
        model_name: "T Model".to_string(),
        folder_name: folder_name.to_string(),
        aircraft_folder_path: String::new(),
        gltf_path: gltf_path.to_string(),
        texture_dirs: texture_dirs.iter().map(|dir| dir.to_string()).collect(),
        aircraft_type: String::new(),
        airline_code: None,
        atc_id: None,
    }
}

#[test]
fn a_livery_added_inside_an_indexed_folder_is_indexed_on_the_next_scan() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    livery_folder(&package, "AIGAIM_T_B738", "B738", "T One");
    let aircraft = airplanes(&package).join("AIGAIM_T_B738");

    let first = index_aig(&package, &cache_dir);
    model_named(&first, "T One");
    fs::create_dir_all(aircraft.join("texture.NEW")).expect("create new texture folder");
    write_fixture(
        &aircraft.join("aircraft.cfg"),
        "[General]\nicao_type_designator=B738\n[fltsim.0]\ntitle=T One\ntexture=TX\n\
         [fltsim.1]\ntitle=T New\ntexture=NEW\n",
    );

    let second = index_aig(&package, &cache_dir);
    model_named(&second, "T New");
}

#[test]
fn an_edited_aircraft_cfg_is_reindexed() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    livery_folder(&package, "AIGAIM_T_E190", "E190", "T Original");
    let first = index_aig(&package, &cache_dir);
    model_named(&first, "T Original");
    write_fixture(
        &airplanes(&package)
            .join("AIGAIM_T_E190")
            .join("aircraft.cfg"),
        "[General]\nicao_type_designator=E190\n[fltsim.0]\ntitle=T Renamed Livery\ntexture=TX\n",
    );

    let second = index_aig(&package, &cache_dir);

    model_named(&second, "T Renamed Livery");
    assert!(
        second.iter().all(|model| model.model_name != "T Original"),
        "old title should be gone, got {:?}",
        second.iter().map(|m| &m.model_name).collect::<Vec<_>>()
    );
}

#[test]
fn an_unchanged_package_is_not_scanned_again() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    livery_folder(&package, "AIGAIM_T_A320", "A320", "T Clean");
    index_aig(&package, &cache_dir);
    add_marker(&cache_dir, "AIGAIM_T_A320", "T Marker");
    let scanned = std::cell::Cell::new(false);
    let hook = || scanned.set(true);

    let models = index_aig_with_hook(&package, &cache_dir, Some(&hook));

    assert!(
        !scanned.get(),
        "an unchanged package must not run a scan, not even an empty partial"
    );
    model_named(&models, "T Marker");
}

#[test]
fn a_partial_scan_reindexes_only_the_dirty_folders() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    livery_folder(&package, "AIGAIM_T_A320", "A320", "T Clean");
    livery_folder(&package, "AIGAIM_T_B738", "B738", "T Dirty");
    index_aig(&package, &cache_dir);
    add_marker(&cache_dir, "AIGAIM_T_A320", "T Clean Marker");
    add_marker(&cache_dir, "AIGAIM_T_B738", "T Dirty Marker");
    write_fixture(
        &airplanes(&package)
            .join("AIGAIM_T_B738")
            .join("aircraft.cfg"),
        "[General]\nicao_type_designator=B738\n[fltsim.0]\ntitle=T Dirty Edited\ntexture=TX\n",
    );

    let models = index_aig(&package, &cache_dir);

    model_named(&models, "T Clean Marker");
    model_named(&models, "T Dirty Edited");
    assert!(
        models
            .iter()
            .all(|model| model.model_name != "T Dirty Marker"),
        "changed folder marker should be gone, got {:?}",
        models.iter().map(|m| &m.model_name).collect::<Vec<_>>()
    );
}

#[test]
fn a_change_reindexes_folders_of_the_same_type_and_its_borrowers() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    livery_folder(&package, "AIGAIM_T_B738", "B738", "T Changed");
    livery_folder(&package, "AIGAIM_T_B738S", "B738", "T Same");
    livery_folder(&package, "AIGAIM_T_C172", "C172", "T Unrelated");
    let borrower = airplanes(&package).join("AIGAIM_T_A320");
    write_fixture(
        &borrower.join("aircraft.cfg"),
        "[General]\nicao_type_designator=A320\n[fltsim.0]\ntitle=T Borrows\ntexture=BB\n",
    );
    write_fixture(&borrower.join("model").join("A320_LOD0.gltf"), "");
    write_fixture(
        &borrower.join("texture.BB").join("texture.cfg"),
        "[fltsim]\nfallback.1=..\\..\\AIGAIM_T_B738\\texture.TX\n",
    );
    let first = index_aig(&package, &cache_dir);
    assert!(
        model_named(&first, "T Borrows")
            .texture_dirs
            .iter()
            .any(|dir| has_component(dir, "AIGAIM_T_B738")),
        "borrower should store a texture dir in the changed folder"
    );
    add_marker(&cache_dir, "AIGAIM_T_B738S", "T Same Marker");
    add_marker(&cache_dir, "AIGAIM_T_A320", "T Borrows Marker");
    add_marker(&cache_dir, "AIGAIM_T_C172", "T Unrelated Marker");
    write_fixture(
        &airplanes(&package)
            .join("AIGAIM_T_B738")
            .join("aircraft.cfg"),
        "[General]\nicao_type_designator=B738\n[fltsim.0]\ntitle=T Changed Edited\ntexture=TX\n",
    );

    let models = index_aig(&package, &cache_dir);

    model_named(&models, "T Changed Edited");
    model_named(&models, "T Unrelated Marker");
    for marker in ["T Same Marker", "T Borrows Marker"] {
        assert!(
            models.iter().all(|model| model.model_name != marker),
            "{marker} should be gone, got {:?}",
            models.iter().map(|m| &m.model_name).collect::<Vec<_>>()
        );
    }
}

#[test]
fn a_changed_type_reindexes_both_the_old_and_the_new_type() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    livery_folder(&package, "AIGAIM_T_A320", "A320", "T Changes Type");
    livery_folder(&package, "AIGAIM_T_A320O", "A320", "T Old Type");
    livery_folder(&package, "AIGAIM_T_B738N", "B738", "T New Type");
    livery_folder(&package, "AIGAIM_T_C172", "C172", "T Other Type");
    index_aig(&package, &cache_dir);
    add_marker(&cache_dir, "AIGAIM_T_A320O", "T Old Type Marker");
    add_marker(&cache_dir, "AIGAIM_T_B738N", "T New Type Marker");
    add_marker(&cache_dir, "AIGAIM_T_C172", "T Other Type Marker");
    write_fixture(
        &airplanes(&package)
            .join("AIGAIM_T_A320")
            .join("aircraft.cfg"),
        "[General]\nicao_type_designator=B738\n[fltsim.0]\ntitle=T Changed Aircraft Type Now\n\
         texture=TX\n",
    );

    let models = index_aig(&package, &cache_dir);

    assert_eq!(
        model_named(&models, "T Changed Aircraft Type Now").aircraft_type,
        "B738"
    );
    model_named(&models, "T Other Type Marker");
    for marker in ["T Old Type Marker", "T New Type Marker"] {
        assert!(
            models.iter().all(|model| model.model_name != marker),
            "{marker} should be gone, got {:?}",
            models.iter().map(|m| &m.model_name).collect::<Vec<_>>()
        );
    }
}

#[test]
fn a_partial_index_equals_a_full_index() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    livery_folder(&package, "AIGAIM_T_A320", "A320", "T A320 One");
    livery_folder(&package, "AIGAIM_T_B738", "B738", "T B738 One");
    livery_folder(&package, "AIGAIM_T_B738X", "B738", "T B738 Two");
    index_aig(&package, &cache_dir);
    fs::create_dir_all(airplanes(&package).join("AIGAIM_T_A320").join("texture.TW"))
        .expect("create texture folder");
    write_fixture(
        &airplanes(&package)
            .join("AIGAIM_T_A320")
            .join("aircraft.cfg"),
        "[General]\nicao_type_designator=A320\n[fltsim.0]\ntitle=T A320 One\ntexture=TX\n\
         [fltsim.1]\ntitle=T A320 Two\ntexture=TW\n",
    );

    let partial = index_aig(&package, &cache_dir);
    let full = list_models_unified(&package, &aig_config(), None, "");

    model_named(&partial, "T A320 Two");
    assert_eq!(
        serde_json::to_value(&partial).expect("serialize partial"),
        serde_json::to_value(&full).expect("serialize full")
    );
}

#[test]
fn an_added_or_removed_folder_scans_everything() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    livery_folder(&package, "AIGAIM_T_A320", "A320", "T Kept");
    livery_folder(&package, "AIGAIM_T_B738", "B738", "T Also Kept");
    index_aig(&package, &cache_dir);
    add_marker(&cache_dir, "AIGAIM_T_A320", "T Marker Added");
    livery_folder(&package, "AIGAIM_T_C172", "C172", "T Added");

    let added = index_aig(&package, &cache_dir);

    model_named(&added, "T Added");
    assert!(
        added
            .iter()
            .all(|model| model.model_name != "T Marker Added"),
        "added folder should scan everything, got {:?}",
        added.iter().map(|m| &m.model_name).collect::<Vec<_>>()
    );
    add_marker(&cache_dir, "AIGAIM_T_A320", "T Marker Removed");
    fs::remove_dir_all(airplanes(&package).join("AIGAIM_T_C172")).expect("remove folder");

    let removed = index_aig(&package, &cache_dir);

    model_named(&removed, "T Kept");
    for gone in ["T Added", "T Marker Removed"] {
        assert!(
            removed.iter().all(|model| model.model_name != gone),
            "{gone} should be gone, got {:?}",
            removed.iter().map(|m| &m.model_name).collect::<Vec<_>>()
        );
    }
}

#[test]
fn plan_index_scans_everything_when_a_folder_is_added_or_removed() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    livery_folder(&package, "AIGAIM_T_A320", "A320", "T One");
    livery_folder(&package, "AIGAIM_T_B738", "B738", "T Two");
    let both = fingerprint_folders(&package, "AIGAIM_").expect("fingerprint folders");
    fs::remove_dir_all(airplanes(&package).join("AIGAIM_T_B738")).expect("remove folder");
    let only_a320 = fingerprint_folders(&package, "AIGAIM_").expect("fingerprint folders");
    let mtime = dir_mtime_ns(&airplanes(&package));

    assert!(
        matches!(plan_index(&only_a320, mtime, mtime, &both), IndexPlan::Full),
        "an added folder must scan everything with equal Airplanes times"
    );
    assert!(
        matches!(plan_index(&both, mtime, mtime, &only_a320), IndexPlan::Full),
        "a removed folder must scan everything with equal Airplanes times"
    );
}

#[test]
fn a_folder_changed_during_a_scan_is_seen_next_time() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    livery_folder(&package, "AIGAIM_T_A320", "A320", "T Before");
    let aircraft = airplanes(&package).join("AIGAIM_T_A320");
    let hook = || {
        fs::create_dir_all(aircraft.join("texture.NEW")).expect("create new texture folder");
        write_fixture(
            &aircraft.join("aircraft.cfg"),
            "[General]\nicao_type_designator=A320\n[fltsim.0]\ntitle=T Before\ntexture=TX\n\
             [fltsim.1]\ntitle=T Changed During Scan\ntexture=NEW\n",
        );
    };

    let first = index_aig_with_hook(&package, &cache_dir, Some(&hook));
    assert!(
        first
            .iter()
            .all(|model| model.model_name != "T Changed During Scan"),
        "the scan read the folder before the hook changed it"
    );
    let second = index_aig(&package, &cache_dir);

    model_named(&second, "T Changed During Scan");
}

#[test]
fn a_cache_of_another_package_or_version_is_not_used() {
    let tmp = TempFolder::new();
    let package_one = tmp.path().join("pkg-one");
    let package_two = tmp.path().join("pkg-two");
    let cache_dir = tmp.path().join("cache");
    livery_folder(&package_one, "AIGAIM_T_A320", "A320", "T Package One");
    livery_folder(&package_two, "AIGAIM_T_A320", "A320", "T Package Two");

    let first = index_aig(&package_one, &cache_dir);
    model_named(&first, "T Package One");
    let mut foreign = read_cache(&cache_dir, "aig");
    foreign.package_path = cache_package_path(&package_one);
    foreign.folders =
        fingerprint_folders(&package_two, "AIGAIM_").expect("fingerprint package folders");
    foreign.airplanes_mtime_ns = dir_mtime_ns(&airplanes(&package_two));
    foreign.models = vec![marker_model("AIGAIM_T_A320", "T Foreign Package Marker")];
    write_cache(&cache_dir, "aig", &foreign);

    let second = index_aig(&package_two, &cache_dir);

    model_named(&second, "T Package Two");
    assert!(
        second
            .iter()
            .all(|model| model.model_name != "T Foreign Package Marker"),
        "another package's cache should not be used, got {:?}",
        second.iter().map(|m| &m.model_name).collect::<Vec<_>>()
    );

    add_marker(&cache_dir, "AIGAIM_T_A320", "T Version Marker");
    let mut old = read_cache(&cache_dir, "aig");
    old.version = MODEL_CACHE_VERSION - 1;
    write_cache(&cache_dir, "aig", &old);
    let third = index_aig(&package_two, &cache_dir);
    model_named(&third, "T Package Two");
    assert!(
        third
            .iter()
            .all(|model| model.model_name != "T Version Marker"),
        "an old cache version should not be used, got {:?}",
        third.iter().map(|m| &m.model_name).collect::<Vec<_>>()
    );
}

#[test]
fn a_folder_mtime_change_alone_reindexes_the_folder() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    let aircraft = airplanes(&package).join("AIGAIM_T_E190");
    write_fixture(
        &aircraft.join("aircraft.cfg"),
        "[General]\nicao_type_designator=E190\n[fltsim.0]\ntitle=T Needs Texture\ntexture=NEW\n",
    );
    write_fixture(&aircraft.join("model").join("E190_LOD0.gltf"), "");
    let first = index_aig(&package, &cache_dir);
    assert!(
        model_named(&first, "T Needs Texture")
            .texture_dirs
            .is_empty(),
        "no texture folder exists yet"
    );
    fs::create_dir_all(aircraft.join("texture.NEW")).expect("create texture folder");
    age_stored_folder_mtime(&cache_dir, "AIGAIM_T_E190");

    let second = index_aig(&package, &cache_dir);

    assert!(
        model_named(&second, "T Needs Texture")
            .texture_dirs
            .iter()
            .any(|dir| dir.ends_with("texture.NEW")),
        "the new texture folder should be indexed"
    );
}

#[test]
fn borrowing_folders_follows_gltf_paths_of_stored_models() {
    let stored = [model_with_paths(
        "AIGAIM_T_A320",
        "/pkg/SimObjects/Airplanes/AIGAIM_T_B738/model/B738_LOD0.gltf",
        &[],
    )];
    let changed: BTreeSet<String> = ["AIGAIM_T_B738".to_string()].into_iter().collect();

    assert!(borrowing_folders(&stored, &changed).contains("AIGAIM_T_A320"));
}

#[test]
fn borrowing_folders_matches_whole_path_components_only() {
    let stored = [model_with_paths(
        "AIGAIM_T_A320",
        "/pkg/SimObjects/Airplanes/AIGAIM_T_B738S/model/B738_LOD0.gltf",
        &["/pkg/SimObjects/Airplanes/AIGAIM_T_B738S/texture.TX"],
    )];
    let changed: BTreeSet<String> = ["AIGAIM_T_B738".to_string()].into_iter().collect();

    assert!(
        borrowing_folders(&stored, &changed).is_empty(),
        "a folder name that is only a prefix of a component must not dirty the folder"
    );
}

#[test]
fn borrowing_folders_ignores_case_in_path_components() {
    let stored = [
        model_with_paths(
            "AIGAIM_T_A320",
            "/pkg/SimObjects/Airplanes/aigaim_t_b738/model/B738_LOD0.gltf",
            &[],
        ),
        model_with_paths(
            "AIGAIM_T_B738S",
            "/pkg/model/B738_LOD0.gltf",
            &["/pkg/SimObjects/Airplanes/aigaim_t_b738/texture.TX"],
        ),
    ];
    let changed: BTreeSet<String> = ["AIGAIM_T_B738".to_string()].into_iter().collect();

    let dirty = borrowing_folders(&stored, &changed);

    assert!(dirty.contains("AIGAIM_T_A320"), "gltf path case ignored");
    assert!(
        dirty.contains("AIGAIM_T_B738S"),
        "texture path case ignored"
    );
}

#[test]
fn a_borrower_is_reindexed_when_the_folder_it_names_gets_its_model_back() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    let owner = airplanes(&package).join("AIGAIM_T_B738");
    write_fixture(
        &owner.join("aircraft.cfg"),
        "[General]\nicao_type_designator=B738\n[fltsim.0]\ntitle=T Owner\ntexture=TX\n",
    );
    fs::create_dir_all(owner.join("texture.TX")).expect("create owner texture folder");
    let borrower = airplanes(&package).join("AIGAIM_T_A320");
    write_fixture(
        &borrower.join("aircraft.cfg"),
        "[General]\nicao_type_designator=A320\n[fltsim.0]\ntitle=T Borrower\ntexture=TX\n\
         model=cp\n",
    );
    write_fixture(
        &borrower.join("model.cp").join("model.cfg"),
        "[models]\nnormal=..\\..\\AIGAIM_T_B738\\model\\B738.xml\n",
    );
    fs::create_dir_all(borrower.join("texture.TX")).expect("create borrower texture folder");

    let first = index_aig(&package, &cache_dir);
    assert!(
        first.iter().all(|model| model.model_name != "T Borrower"),
        "borrower has no model before the owner gets one, got {:?}",
        first.iter().map(|m| &m.model_name).collect::<Vec<_>>()
    );
    write_fixture(
        &owner.join("model").join("B738.xml"),
        "<ModelInfo><LODS><LOD minSize=\"0\" ModelFile=\"B738_LOD0.gltf\"/></LODS></ModelInfo>",
    );
    write_fixture(&owner.join("model").join("B738_LOD0.gltf"), "");
    age_stored_folder_mtime(&cache_dir, "AIGAIM_T_B738");

    let second = index_aig(&package, &cache_dir);

    let model = model_named(&second, "T Borrower");
    assert!(
        has_component(&model.gltf_path, "AIGAIM_T_B738"),
        "borrower should resolve the owner's model, got {}",
        model.gltf_path
    );
}

#[test]
fn a_missing_airplanes_folder_leaves_the_cache_alone() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    fs::create_dir_all(&package).expect("create package folder");
    let cache_dir = tmp.path().join("cache");
    fs::create_dir_all(&cache_dir).expect("create cache folder");
    let cache_path = get_cache_path(&cache_dir, "aig");
    fs::write(&cache_path, "sentinel cache").expect("write sentinel cache");

    let models = index_aig(&package, &cache_dir);

    assert!(models.is_empty());
    assert_eq!(
        fs::read_to_string(&cache_path).expect("read cache"),
        "sentinel cache"
    );
    fs::remove_file(&cache_path).expect("remove sentinel cache");
    let missing = index_aig(&package, &cache_dir);
    assert!(missing.is_empty());
    assert!(
        !cache_path.exists(),
        "a missing Airplanes folder must not create a cache file"
    );
}

#[test]
fn an_unreadable_aircraft_cfg_is_reindexed_on_the_next_listing() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    let aircraft = airplanes(&package).join("AIGAIM_T_A320");
    fs::create_dir_all(aircraft.join("aircraft.cfg")).expect("make aircraft.cfg a directory");
    write_fixture(&aircraft.join("model").join("A320_LOD0.gltf"), "");
    fs::create_dir_all(aircraft.join("texture.TX")).expect("create texture folder");

    index_aig(&package, &cache_dir);
    let saved = read_cache(&cache_dir, "aig");
    let record = saved
        .folders
        .get("AIGAIM_T_A320")
        .expect("saved folder record");
    assert_eq!(record.cfg_mtime_ns, None);
    assert_eq!(record.cfg_size, None);
    add_marker(&cache_dir, "AIGAIM_T_A320", "T Unreadable Marker");

    let second = index_aig(&package, &cache_dir);

    assert!(
        second
            .iter()
            .all(|model| model.model_name != "T Unreadable Marker"),
        "the marked record should make the next listing re-read the folder, got {:?}",
        second.iter().map(|m| &m.model_name).collect::<Vec<_>>()
    );
}

#[test]
fn an_unreadable_model_cfg_is_reindexed_on_the_next_listing() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    livery_folder(&package, "AIGAIM_T_A320", "A320", "T Model Cfg");
    let aircraft = airplanes(&package).join("AIGAIM_T_A320");
    fs::create_dir_all(aircraft.join("model").join("model.cfg"))
        .expect("make model.cfg a directory");

    index_aig(&package, &cache_dir);
    let saved = read_cache(&cache_dir, "aig");
    let record = saved
        .folders
        .get("AIGAIM_T_A320")
        .expect("saved folder record");
    let record_json = serde_json::to_value(record).expect("serialize record");
    assert_eq!(
        record_json.get("incomplete"),
        Some(&serde_json::json!(true)),
        "the saved record should mark the unreadable model.cfg: {record_json}"
    );
    add_marker(&cache_dir, "AIGAIM_T_A320", "T Model Cfg Marker");

    let second = index_aig(&package, &cache_dir);

    assert!(
        second
            .iter()
            .all(|model| model.model_name != "T Model Cfg Marker"),
        "the marked record should make the next listing re-read the folder, got {:?}",
        second.iter().map(|m| &m.model_name).collect::<Vec<_>>()
    );
}
