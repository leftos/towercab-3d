//! Fixtures shared by the MSFS model tests.

mod folder_change;
mod glb;
mod lights;
mod listing_failures;
mod out_of_reach;
mod paintless;
mod parsing;
mod reindex;
mod remote;
mod resolve;
mod store;

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use crate::model_cache::index::ModelCacheIndex;
use crate::msfs::cache::{cache_package_path, get_cache_path, ModelIndexCache};
use crate::msfs::listing::{index_source, index_source_with_hooks, ListingHooks};
use crate::msfs::remote::RemoteModelInfo;
use crate::msfs::source::{saved_package_path, SourceConfig, AIG_SOURCE};
use crate::msfs::store::{ModelIndexStore, SourceIndex};
use crate::msfs::{CachedGlbInfo, SourceModelInfo};
use crate::settings::host_path_walk::HOST_PATHS;

/// A source model with a host path in every path field.
fn host_model(source: &str) -> SourceModelInfo {
    let [drive, extended, unc] = HOST_PATHS;
    SourceModelInfo {
        source: source.to_string(),
        model_name: "FSLTL_B738_Southwest".to_string(),
        folder_name: "FSLTL_B738_SWA".to_string(),
        aircraft_folder_path: drive.to_string(),
        gltf_path: extended.to_string(),
        texture_dirs: vec![drive.to_string(), extended.to_string(), unc.to_string()],
        aircraft_type: "B738".to_string(),
        airline_code: Some("SWA".to_string()),
        atc_id: Some("N8301J".to_string()),
    }
}

/// Cached GLBs, one per host path shape.
fn host_cached_models() -> Vec<CachedGlbInfo> {
    HOST_PATHS
        .iter()
        .map(|path| CachedGlbInfo {
            path: path.to_string(),
            model_key: Some("fsltl_FSLTL_B738_Southwest".to_string()),
            file_name: "fsltl_FSLTL_B738_Southwest-0123abcd.glb".to_string(),
            file_size: 1024,
            converter_version: Some(7),
        })
        .collect()
}

/// The keys of every object in `entries`, which must be a non-empty JSON array of objects.
fn entry_keys(entries: &serde_json::Value) -> BTreeSet<String> {
    let entries = entries.as_array().expect("entries are an array");
    assert!(!entries.is_empty(), "no entries to check");
    entries
        .iter()
        .flat_map(|entry| entry.as_object().expect("entry is an object").keys())
        .cloned()
        .collect()
}

fn key_set(keys: &[&str]) -> BTreeSet<String> {
    keys.iter().map(|key| key.to_string()).collect()
}

/// A unique folder under the system temp dir, removed when the test ends.
struct TempFolder(PathBuf);

impl TempFolder {
    fn new() -> Self {
        static COUNTER: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
        let serial = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!(
            "tc3d-msfs-test-{}-{}",
            std::process::id(),
            serial
        ));
        fs::create_dir_all(&path).expect("create test folder");
        Self(path)
    }

    fn path(&self) -> &std::path::Path {
        &self.0
    }
}

impl Drop for TempFolder {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// A minimal valid GLB whose extras hold the converter version, source `fsltl` and title `T`.
fn minimal_glb(converter_version: u32, bin_bytes: usize) -> Vec<u8> {
    glb_with_extras(
        &serde_json::json!({
            "converterVersion": converter_version,
            "source": "fsltl",
            "liveryTitle": "T",
        }),
        bin_bytes,
    )
}

/// A minimal valid GLB: header, JSON chunk carrying `towercab3d` as its extras, BIN chunk.
fn glb_with_extras(towercab3d: &serde_json::Value, bin_bytes: usize) -> Vec<u8> {
    let json = serde_json::json!({
        "asset": { "version": "2.0", "extras": { "towercab3d": towercab3d } }
    })
    .to_string();
    let mut json_bytes = json.into_bytes();
    while json_bytes.len() % 4 != 0 {
        json_bytes.push(b' ');
    }
    let bin = vec![0u8; bin_bytes];
    let total = 12 + 8 + json_bytes.len() + 8 + bin.len();
    let mut glb = Vec::with_capacity(total);
    glb.extend_from_slice(b"glTF");
    glb.extend_from_slice(&2u32.to_le_bytes());
    glb.extend_from_slice(&(total as u32).to_le_bytes());
    glb.extend_from_slice(&(json_bytes.len() as u32).to_le_bytes());
    glb.extend_from_slice(&0x4E4F_534Au32.to_le_bytes());
    glb.extend_from_slice(&json_bytes);
    glb.extend_from_slice(&(bin.len() as u32).to_le_bytes());
    glb.extend_from_slice(&0x004E_4942u32.to_le_bytes());
    glb.extend_from_slice(&bin);
    glb
}

/// Writes the GLB the converter makes for `source` `title`, with `extras_title` embedded.
fn write_converted(folder: &Path, source: &str, title: &str, extras_title: &str) -> PathBuf {
    let extras = serde_json::json!({
        "converterVersion": 9,
        "source": source,
        "liveryTitle": extras_title,
    });
    let path = folder.join(crate::conversion::output_file_name(source, title));
    fs::write(&path, glb_with_extras(&extras, 64)).expect("write GLB");
    path
}

fn aig_config() -> SourceConfig {
    AIG_SOURCE
}

/// Write `content` to `path`, creating its parent folders.
fn write_fixture(path: &std::path::Path, content: &str) {
    fs::create_dir_all(path.parent().expect("fixture has a parent"))
        .expect("create fixture folder");
    fs::write(path, content).expect("write fixture file");
}

/// The canonical form of an existing fixture path, as `list_models_unified` passes the package root.
fn canonical(path: &std::path::Path) -> PathBuf {
    path.canonicalize().expect("canonicalize fixture path")
}

/// The `SimObjects/Airplanes` folder of a package rooted at `package`.
fn airplanes(package: &std::path::Path) -> PathBuf {
    package.join("SimObjects").join("Airplanes")
}

fn model_named<'a>(models: &'a [SourceModelInfo], name: &str) -> &'a SourceModelInfo {
    models
        .iter()
        .find(|m| m.model_name == name)
        .unwrap_or_else(|| {
            panic!(
                "no model named {name} in {:?}",
                models.iter().map(|m| &m.model_name).collect::<Vec<_>>()
            )
        })
}

fn read_cache(cache_dir: &std::path::Path, source: &str) -> ModelIndexCache {
    let path = get_cache_path(cache_dir, source);
    let content = fs::read_to_string(&path).expect("read cache file");
    serde_json::from_str(&content).expect("parse cache file")
}

fn write_cache(cache_dir: &std::path::Path, source: &str, cache: &ModelIndexCache) {
    fs::create_dir_all(cache_dir).expect("create cache folder");
    let path = get_cache_path(cache_dir, source);
    let content = serde_json::to_string(cache).expect("serialize cache");
    fs::write(path, content).expect("write cache file");
}

/// A model added to a cached folder's stored models, to prove whether that folder was re-indexed.
fn marker_model(folder_name: &str, name: &str) -> SourceModelInfo {
    SourceModelInfo {
        source: "aig".to_string(),
        model_name: name.to_string(),
        folder_name: folder_name.to_string(),
        aircraft_folder_path: String::new(),
        gltf_path: String::new(),
        texture_dirs: Vec::new(),
        aircraft_type: String::new(),
        airline_code: None,
        atc_id: None,
    }
}

fn add_marker(cache_dir: &std::path::Path, folder_name: &str, name: &str) {
    let mut cache = read_cache(cache_dir, "aig");
    cache.models.push(marker_model(folder_name, name));
    write_cache(cache_dir, "aig", &cache);
}

/// Lower a cached folder's stored modification time, so the next listing sees the folder as
/// changed at any clock step
fn age_stored_folder_mtime(cache_dir: &std::path::Path, folder_name: &str) {
    let mut cache = read_cache(cache_dir, "aig");
    let record = cache
        .folders
        .get_mut(folder_name)
        .unwrap_or_else(|| panic!("no saved record for {folder_name}"));
    record.folder_mtime_ns = record.folder_mtime_ns.saturating_sub(1_000_000_000);
    write_cache(cache_dir, "aig", &cache);
}

/// Lower the saved Airplanes folder modification time, so a new direct child is seen as a
/// change at any clock step
fn age_stored_airplanes_mtime(cache_dir: &std::path::Path) {
    let path = get_cache_path(cache_dir, "aig");
    let content = fs::read_to_string(&path).expect("read cache file");
    let mut value: serde_json::Value = serde_json::from_str(&content).expect("parse cache");
    let stored = value["airplanes_mtime_ns"].as_u64().unwrap_or(0);
    value["airplanes_mtime_ns"] = serde_json::json!(stored.saturating_sub(1_000_000_000));
    fs::write(
        &path,
        serde_json::to_string(&value).expect("serialize cache"),
    )
    .expect("write cache file");
}

/// Write an AIG aircraft folder with one livery, its own model folder and its own `texture.TX`.
fn livery_folder(package: &std::path::Path, name: &str, icao_type: &str, title: &str) {
    let dir = airplanes(package).join(name);
    write_fixture(
        &dir.join("aircraft.cfg"),
        &format!(
            "[General]\nicao_type_designator={icao_type}\n[fltsim.0]\ntitle={title}\ntexture=TX\n"
        ),
    );
    write_fixture(
        &dir.join("model").join(format!("{icao_type}_LOD0.gltf")),
        "",
    );
    paint(&dir, "texture.TX");
}

/// Put a picture in a texture folder of an aircraft folder, making the folder
fn paint(aircraft: &std::path::Path, texture_folder: &str) {
    write_fixture(&aircraft.join(texture_folder).join("paint.png.dds"), "");
}

fn index_aig(package: &std::path::Path, cache_dir: &std::path::Path) -> Vec<SourceModelInfo> {
    index_aig_with_hook(package, cache_dir, None)
}

/// List the AIG package as a freshly started app does, with an empty memory
fn index_aig_with_hook(
    package: &std::path::Path,
    cache_dir: &std::path::Path,
    after_folders: Option<&dyn Fn()>,
) -> Vec<SourceModelInfo> {
    let source = SourceIndex::new(aig_config(), cache_dir.to_path_buf());
    let hooks = ListingHooks { after_folders, ..Default::default() };
    index_source_with_hooks(&source, package, None, &|| Some(cache_package_path(package)), hooks)
}

/// An AIG package with two CRJ2 folders owning `model.200` and one livery-only CRJ-200 folder.
fn crj_fixture(package: &std::path::Path, challenger_first: bool) {
    let owners = if challenger_first {
        ["AIGAIM_T_Challenger850", "AIGAIM_T_CRJ-100"]
    } else {
        ["AIGAIM_T_CRJ-100", "AIGAIM_T_Challenger850"]
    };
    for owner in owners {
        let dir = airplanes(package).join(owner);
        write_fixture(
            &dir.join("aircraft.cfg"),
            &format!("[General]\nicao_type_designator=CRJ2\n[fltsim.0]\ntitle={owner} Livery\ntexture=OWN\nmodel=200\n"),
        );
        write_fixture(&dir.join("model.200").join("X_LOD0.gltf"), "");
    }
    let crj200 = airplanes(package).join("AIGAIM_T_CRJ-200");
    write_fixture(
        &crj200.join("aircraft.cfg"),
        "[General]\nicao_type_designator=CRJ2\n[fltsim.0]\ntitle=SkyWest Charter CRJ-200\ntexture=SCW\nmodel=200\n",
    );
    paint(&crj200, "texture.SCW");
}

/// Whether `path` has a component equal to `name`.
fn has_component(path: &str, name: &str) -> bool {
    std::path::Path::new(path)
        .components()
        .any(|c| c.as_os_str() == name)
}

/// A Community folder and a cache folder, as a host has them
struct HostFolders(TempFolder);

impl HostFolders {
    fn new() -> Self {
        let folders = Self(TempFolder::new());
        fs::create_dir_all(folders.community()).expect("create Community folder");
        folders
    }

    fn community(&self) -> PathBuf {
        self.0.path().join("Community")
    }

    fn cache_dir(&self) -> PathBuf {
        self.0.path().join("cache")
    }

    fn aig_package(&self) -> PathBuf {
        self.community().join("aig-aitraffic-oci")
    }

    fn fsltl_package(&self) -> PathBuf {
        self.community().join("fsltl-traffic-base")
    }

    /// Install an FSLTL package with one B738 livery
    fn install_fsltl(&self, title: &str) {
        livery_folder(&self.fsltl_package(), "FSLTL_B738_T", "B738", title);
    }

    /// Install an AIG package with one A320 livery
    fn install_aig(&self, title: &str) {
        livery_folder(&self.aig_package(), "AIGAIM_T_A320", "A320", title);
    }

    /// The folder the converted models are in
    fn converted_dir(&self) -> PathBuf {
        self.0.path().join("converted")
    }

    /// The store of a freshly started host
    fn store(&self) -> ModelIndexStore {
        let (index, folder) = (ModelCacheIndex::default(), self.converted_dir());
        ModelIndexStore::new(self.cache_dir(), move || index.list_current(&folder))
    }

    /// Put the converted GLB of `source` `title`, written by converter `version`, among the
    /// converted models
    fn convert(&self, source: &str, title: &str, version: u32) {
        let extras = serde_json::json!({
            "converterVersion": version,
            "source": source,
            "liveryTitle": title,
        });
        let name = crate::conversion::output_file_name(source, title);
        fs::create_dir_all(self.converted_dir()).expect("create converted folder");
        fs::write(
            self.converted_dir().join(name),
            glb_with_extras(&extras, 64),
        )
        .expect("write GLB");
    }

    /// List the AIG package in another process, so that only the cache file holds the index
    fn save_aig_index(&self) {
        index_aig(&self.aig_package(), &self.cache_dir());
    }

    /// Make the saved AIG index a file without the spelled package path
    fn forget_spelled_path(&self) {
        let path = get_cache_path(&self.cache_dir(), "aig");
        let content = fs::read_to_string(&path).expect("read cache file");
        let mut value: serde_json::Value = serde_json::from_str(&content).expect("parse cache");
        value
            .as_object_mut()
            .expect("cache is an object")
            .remove("spelled_path");
        fs::write(&path, value.to_string()).expect("write cache file");
    }

    /// The AIG package in the Community folder the settings name
    fn saved_aig(&self) -> Option<String> {
        saved_package_path(&self.settings(), &AIG_SOURCE)
    }

    /// List the AIG package in this host
    fn list_aig(&self, store: &ModelIndexStore) -> Vec<SourceModelInfo> {
        index_source(&store.aig, &self.aig_package(), None, &|| self.saved_aig())
    }

    fn settings(&self) -> crate::settings::MsfsModelSettings {
        settings_for(&self.community())
    }
}

/// Settings with both sources enabled and `community` as the Community folder
fn settings_for(community: &Path) -> crate::settings::MsfsModelSettings {
    crate::settings::MsfsModelSettings {
        community_path: Some(community.to_string_lossy().into_owned()),
        ..Default::default()
    }
}

fn remote_names(models: &[RemoteModelInfo]) -> Vec<&str> {
    models.iter().map(|m| m.model_name.as_str()).collect()
}
