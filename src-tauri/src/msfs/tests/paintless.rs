//! Tests that a livery without paint of its own is not offered, and is once its paint arrives.

use std::fs;
use std::path::PathBuf;

use crate::msfs::cache::get_cache_path;
use crate::msfs::tests::{
    add_marker, age_stored_folder_mtime, airplanes, index_aig, index_aig_with_hook, write_fixture,
    TempFolder,
};
use crate::msfs::SourceModelInfo;

const FOLDER: &str = "AIGAIM_T_A320";

/// An AIG package whose one aircraft folder has the given liveries, as (title, texture value)
struct Package {
    tmp: TempFolder,
}

impl Package {
    fn new(liveries: &[(&str, &str)]) -> Self {
        let package = Self {
            tmp: TempFolder::new(),
        };
        let mut cfg = "[General]\nicao_type_designator=A320\n".to_string();
        for (index, (title, texture)) in liveries.iter().enumerate() {
            cfg.push_str(&format!(
                "[fltsim.{index}]\ntitle={title}\ntexture={texture}\n"
            ));
        }
        write_fixture(&package.aircraft().join("aircraft.cfg"), &cfg);
        write_fixture(&package.aircraft().join("model").join("A320_LOD0.gltf"), "");
        package
    }

    fn aircraft(&self) -> PathBuf {
        airplanes(&self.tmp.path().join("pkg")).join(FOLDER)
    }

    fn write(&self, file: &str) {
        write_fixture(&self.aircraft().join(file), "");
    }

    fn empty_folder(&self, name: &str) {
        fs::create_dir_all(self.aircraft().join(name)).expect("create texture folder");
    }

    fn path(&self) -> PathBuf {
        self.tmp.path().join("pkg")
    }

    fn cache_dir(&self) -> PathBuf {
        self.tmp.path().join("cache")
    }

    /// The titles a freshly started app offers
    fn titles(&self) -> Vec<String> {
        let models: Vec<SourceModelInfo> = index_aig(&self.path(), &self.cache_dir());
        models.into_iter().map(|model| model.model_name).collect()
    }
}

#[test]
fn a_livery_whose_texture_folder_is_missing_is_left_out() {
    let package = Package::new(&[("T Painted", "TX"), ("T Missing", "GONE")]);
    package.write("texture.TX/paint.png.dds");

    assert_eq!(package.titles(), ["T Painted"]);
}

#[test]
fn a_livery_whose_texture_folder_holds_only_a_texture_cfg_is_left_out() {
    let package = Package::new(&[("T Bare", "BARE")]);
    package.write("texture.BARE/texture.cfg");

    assert!(package.titles().is_empty());
}

#[test]
fn a_picture_extension_in_upper_case_is_paint() {
    let package = Package::new(&[("T Upper", "TX")]);
    package.write("texture.TX/PAINT.PNG.DDS");

    assert_eq!(package.titles(), ["T Upper"]);
}

#[test]
fn a_livery_with_an_empty_texture_value_is_offered_without_paint() {
    let empty = Package::new(&[("T Plain", "")]);
    empty.empty_folder("texture");
    let missing = Package::new(&[("T Plain", "")]);

    assert_eq!(empty.titles(), ["T Plain"]);
    assert_eq!(missing.titles(), ["T Plain"]);
}

#[test]
fn a_cfg_without_liveries_offers_its_empty_texture_folder() {
    let package = Package::new(&[]);
    package.empty_folder("texture.X");

    assert_eq!(package.titles(), [format!("{FOLDER}_X")]);
}

/// Lower the saved time of an empty texture folder, so the next listing sees it as changed at any
/// clock step
fn age_stored_texture_mtime(package: &Package, texture_folder: &str) {
    let path = get_cache_path(&package.cache_dir(), "aig");
    let content = fs::read_to_string(&path).expect("read cache file");
    let mut cache: serde_json::Value = serde_json::from_str(&content).expect("parse cache");
    let stored = &mut cache["folders"][FOLDER]["empty_texture_folders"][texture_folder];
    let mtime = stored.as_u64().expect("the empty folder is recorded");
    *stored = serde_json::json!(mtime.saturating_sub(1_000_000_000));
    fs::write(&path, cache.to_string()).expect("write cache file");
}

#[test]
fn a_picture_written_into_an_empty_folder_brings_the_livery_back() {
    let package = Package::new(&[("T Late", "LATE")]);
    package.empty_folder("texture.LATE");
    assert!(package.titles().is_empty());

    package.write("texture.LATE/paint.png.dds");
    age_stored_texture_mtime(&package, "texture.late");

    assert_eq!(package.titles(), ["T Late"]);
}

#[test]
fn an_unchanged_package_with_an_empty_texture_folder_is_not_scanned_again() {
    let package = Package::new(&[("T Late", "LATE")]);
    package.empty_folder("texture.LATE");
    package.titles();
    add_marker(&package.cache_dir(), FOLDER, "T Marker");
    let scanned = std::cell::Cell::new(false);
    let hook = || scanned.set(true);

    let models = index_aig_with_hook(&package.path(), &package.cache_dir(), Some(&hook));

    assert!(
        !scanned.get(),
        "an empty texture folder must not cause a scan"
    );
    assert_eq!(models.len(), 1);
}

#[test]
fn a_partial_scan_of_another_folder_keeps_the_record_of_an_empty_one() {
    let package = Package::new(&[("T Late", "LATE")]);
    package.empty_folder("texture.LATE");
    let other = airplanes(&package.path()).join("AIGAIM_T_B738");
    let cfg = "[General]\nicao_type_designator=B738\n[fltsim.0]\ntitle=T Other\ntexture=\n";
    write_fixture(&other.join("aircraft.cfg"), cfg);
    write_fixture(&other.join("model").join("B738_LOD0.gltf"), "");
    assert_eq!(package.titles(), ["T Other"]);
    age_stored_folder_mtime(&package.cache_dir(), "AIGAIM_T_B738");
    assert_eq!(package.titles(), ["T Other"]);

    package.write("texture.LATE/paint.png.dds");
    age_stored_texture_mtime(&package, "texture.late");

    assert_eq!(package.titles(), ["T Late", "T Other"]);
}
