//! Tests of listings that meet unreadable or vanishing files.

use std::collections::BTreeSet;
use std::fs;
use std::path::PathBuf;

use crate::msfs::cache::{cache_package_path, dir_mtime_ns, fingerprint_folders, get_cache_path};
use crate::msfs::folder::AircraftFolder;
use crate::msfs::listing::{folder_scan_records, index_source, FolderScanRecords};
use crate::msfs::plan::{plan_index, stored_folder_fingerprints, IndexPlan};
use crate::msfs::source::FSLTL_SOURCE;
use crate::msfs::store::SourceIndex;
use crate::msfs::tests::{
    add_marker, age_stored_airplanes_mtime, age_stored_folder_mtime, airplanes, has_component,
    index_aig, index_aig_with_hook, livery_folder, model_named, read_cache, write_fixture,
    TempFolder,
};
use crate::normalize_path_string;

/// Collects formatted log lines written while the current test thread logs
#[derive(Clone, Default)]
struct CapturedLogs(std::sync::Arc<std::sync::Mutex<Vec<u8>>>);

impl std::io::Write for CapturedLogs {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        self.0.lock().expect("lock logs").extend_from_slice(buf);
        Ok(buf.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

impl<'a> tracing_subscriber::fmt::MakeWriter<'a> for CapturedLogs {
    type Writer = CapturedLogs;

    fn make_writer(&'a self) -> Self::Writer {
        self.clone()
    }
}

/// A denial of listing one folder to the current user, removed when dropped
#[cfg(windows)]
struct ListingDenial {
    folder: PathBuf,
    user: String,
    active: bool,
}

#[cfg(windows)]
impl ListingDenial {
    fn new(folder: &std::path::Path) -> Self {
        let user = std::env::var("USERNAME").expect("USERNAME is set");
        let mut denial = Self {
            folder: folder.to_path_buf(),
            user,
            active: true,
        };
        let rule = format!("{}:(RD)", denial.user);
        denial.active = denial.icacls("/deny", &rule);
        assert!(denial.active, "icacls should deny listing the folder");
        denial
    }

    fn icacls(&self, action: &str, rule: &str) -> bool {
        std::process::Command::new("icacls")
            .arg(&self.folder)
            .args([action, rule])
            .status()
            .is_ok_and(|status| status.success())
    }

    fn remove(mut self) {
        self.active = !self.icacls("/remove:d", &self.user);
        assert!(!self.active, "icacls should remove the denial");
    }
}

#[cfg(windows)]
impl Drop for ListingDenial {
    fn drop(&mut self) {
        if self.active && !self.icacls("/remove:d", &self.user) {
            eprintln!("cannot remove the denial on {}", self.folder.display());
        }
    }
}

#[cfg(windows)]
#[test]
fn an_unlistable_aircraft_folder_is_reindexed_on_the_next_listing() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    livery_folder(&package, "AIGAIM_T_A320", "A320", "T Unlistable");
    let denial = ListingDenial::new(&airplanes(&package).join("AIGAIM_T_A320"));

    index_aig(&package, &cache_dir);
    assert!(
        read_cache(&cache_dir, "aig").folders["AIGAIM_T_A320"].incomplete,
        "the saved record should mark the folder that could not be listed"
    );
    denial.remove();

    let second = index_aig(&package, &cache_dir);

    model_named(&second, "T Unlistable");
}

#[test]
fn a_model_cfg_in_windows_1252_is_read_and_not_reindexed_each_time() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    livery_folder(&package, "AIGAIM_T_B738", "B738", "T Owner");
    write_fixture(
        &airplanes(&package)
            .join("AIGAIM_T_B738")
            .join("model")
            .join("B738.xml"),
        "<ModelInfo><LODS><LOD minSize=\"0\" ModelFile=\"B738_LOD0.gltf\"/></LODS></ModelInfo>",
    );
    let borrower = airplanes(&package).join("AIGAIM_T_A320");
    write_fixture(
        &borrower.join("aircraft.cfg"),
        "[General]\nicao_type_designator=A320\n[fltsim.0]\ntitle=T Encoded Model\n\
         texture=TX\nmodel=cp\n",
    );
    let model_cfg = borrower.join("model.cp").join("model.cfg");
    fs::create_dir_all(model_cfg.parent().expect("model.cfg parent"))
        .expect("create model folder");
    fs::write(
        &model_cfg,
        b"; caf\xE9 comment\n[models]\nnormal=..\\..\\AIGAIM_T_B738\\model\\B738.xml\n",
    )
    .expect("write model.cfg");
    fs::create_dir_all(borrower.join("texture.TX")).expect("create texture folder");

    let first = index_aig(&package, &cache_dir);
    let model = model_named(&first, "T Encoded Model");
    assert!(
        has_component(&model.gltf_path, "AIGAIM_T_B738"),
        "the encoded model.cfg should still resolve the model, got {}",
        model.gltf_path
    );
    let saved = read_cache(&cache_dir, "aig");
    assert!(
        !saved.folders["AIGAIM_T_A320"].incomplete,
        "a Windows-1252 model.cfg is readable and must not be marked"
    );
    add_marker(&cache_dir, "AIGAIM_T_A320", "T Reuse Marker");

    let second = index_aig(&package, &cache_dir);

    model_named(&second, "T Reuse Marker");
    model_named(&second, "T Encoded Model");
}

#[test]
fn a_variation_base_container_is_recorded_and_reindexes_the_follower() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    let owner = airplanes(&package).join("AIGAIM_T_B738");
    write_fixture(
        &owner.join("aircraft.cfg"),
        "[General]\nicao_type_designator=B738\n[fltsim.0]\ntitle=T Owner\ntexture=TX\n",
    );
    fs::create_dir_all(owner.join("texture.TX")).expect("create owner texture folder");
    let follower = airplanes(&package).join("AIGAIM_T_A321");
    write_fixture(
        &follower.join("aircraft.cfg"),
        "[General]\nicao_type_designator=A321\n[VARIATION]\nbase_container=..\\AIGAIM_T_B738\n\
         [fltsim.0]\ntitle=T Follower\ntexture=TX\n",
    );
    fs::create_dir_all(follower.join("texture.TX")).expect("create follower texture folder");
    let first = index_aig(&package, &cache_dir);
    assert!(
        first.iter().all(|model| model.model_name != "T Follower"),
        "owner has no model yet, got {:?}",
        first.iter().map(|m| &m.model_name).collect::<Vec<_>>()
    );
    let saved = read_cache(&cache_dir, "aig");
    assert!(
        saved.folders["AIGAIM_T_A321"]
            .referenced_folders
            .contains("AIGAIM_T_B738"),
        "the base_container folder should be recorded as a reference"
    );
    add_marker(&cache_dir, "AIGAIM_T_A321", "T Follower Marker");
    write_fixture(&owner.join("model").join("B738_LOD0.gltf"), "");
    age_stored_folder_mtime(&cache_dir, "AIGAIM_T_B738");

    let second = index_aig(&package, &cache_dir);

    let model = model_named(&second, "T Follower");
    assert!(
        has_component(&model.gltf_path, "AIGAIM_T_B738"),
        "follower should resolve the owner's model through base_container, got {}",
        model.gltf_path
    );
    assert!(
        second
            .iter()
            .all(|model| model.model_name != "T Follower Marker"),
        "the follower should be re-indexed when the folder it names changes, got {:?}",
        second.iter().map(|m| &m.model_name).collect::<Vec<_>>()
    );
}

#[test]
fn a_new_unprefixed_folder_named_by_a_model_cfg_is_found_on_the_next_index() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    let borrower = airplanes(&package).join("AIGAIM_T_A320");
    write_fixture(
        &borrower.join("aircraft.cfg"),
        "[General]\nicao_type_designator=A320\n[fltsim.0]\ntitle=T Borrows External\n\
         texture=TX\nmodel=cp\n",
    );
    write_fixture(
        &borrower.join("model.cp").join("model.cfg"),
        "[models]\nnormal=..\\..\\SharedBase\\model\\B738.xml\n",
    );
    fs::create_dir_all(borrower.join("texture.TX")).expect("create borrower texture folder");
    let first = index_aig(&package, &cache_dir);
    assert!(
        first
            .iter()
            .all(|model| model.model_name != "T Borrows External"),
        "the unprefixed folder does not exist yet, got {:?}",
        first.iter().map(|m| &m.model_name).collect::<Vec<_>>()
    );
    let shared = airplanes(&package).join("SharedBase");
    write_fixture(
        &shared.join("model").join("B738.xml"),
        "<ModelInfo><LODS><LOD minSize=\"0\" ModelFile=\"B738_LOD0.gltf\"/></LODS></ModelInfo>",
    );
    write_fixture(&shared.join("model").join("B738_LOD0.gltf"), "");
    age_stored_airplanes_mtime(&cache_dir);

    let second = index_aig(&package, &cache_dir);

    let model = model_named(&second, "T Borrows External");
    assert!(
        has_component(&model.gltf_path, "SharedBase"),
        "borrower should resolve the unprefixed folder's model, got {}",
        model.gltf_path
    );
}

#[test]
fn an_unlistable_airplanes_path_saves_nothing() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    livery_folder(&package, "AIGAIM_T_A320", "A320", "T Before");
    index_aig(&package, &cache_dir);
    let cache_path = get_cache_path(&cache_dir, "aig");
    let before = fs::read_to_string(&cache_path).expect("read cache");
    fs::remove_dir_all(airplanes(&package)).expect("remove Airplanes folder");
    fs::write(airplanes(&package), "not a folder").expect("write file at Airplanes path");

    let models = index_aig(&package, &cache_dir);

    assert!(
        models.is_empty(),
        "an unlistable Airplanes path gives no index"
    );
    assert_eq!(
        fs::read_to_string(&cache_path).expect("read cache"),
        before,
        "an unlistable Airplanes path must leave the saved cache untouched"
    );
    fs::remove_file(&cache_path).expect("remove cache");
    let fresh = index_aig(&package, &cache_dir);
    assert!(fresh.is_empty());
    assert!(
        !cache_path.exists(),
        "an unlistable Airplanes path must not create a cache file"
    );
}

#[test]
fn an_airplanes_folder_that_disappears_before_the_scan_saves_nothing() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    livery_folder(&package, "AIGAIM_T_A320", "A320", "T Before");
    let hook = || {
        fs::remove_dir_all(airplanes(&package)).expect("remove Airplanes folder");
    };

    let models = index_aig_with_hook(&package, &cache_dir, Some(&hook));

    assert!(
        models.is_empty(),
        "an Airplanes folder gone before the scan gives no index"
    );
    let cache_path = get_cache_path(&cache_dir, "aig");
    assert!(
        !cache_path.exists(),
        "an Airplanes folder gone before the scan must not create a cache file"
    );
}

/// A log writer that renames a folder away at the first log line naming a texture fallback
#[derive(Clone)]
struct RenameAtFallbackLog {
    from: PathBuf,
    to: PathBuf,
    renamed: std::sync::Arc<std::sync::Mutex<Option<std::io::Result<()>>>>,
}

impl std::io::Write for RenameAtFallbackLog {
    fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
        let mut renamed = self.renamed.lock().expect("lock rename result");
        if renamed.is_none() && String::from_utf8_lossy(buf).contains("names fallback") {
            *renamed = Some(fs::rename(&self.from, &self.to));
        }
        Ok(buf.len())
    }

    fn flush(&mut self) -> std::io::Result<()> {
        Ok(())
    }
}

impl<'a> tracing_subscriber::fmt::MakeWriter<'a> for RenameAtFallbackLog {
    type Writer = RenameAtFallbackLog;

    fn make_writer(&'a self) -> Self::Writer {
        self.clone()
    }
}

#[test]
fn an_airplanes_folder_that_disappears_while_liveries_resolve_saves_nothing() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let cache_dir = tmp.path().join("cache");
    livery_folder(&package, "FSLTL_A320_ONE", "A320", "T One");
    livery_folder(&package, "FSLTL_B738_TWO", "B738", "T Two");
    write_fixture(
        &airplanes(&package)
            .join("FSLTL_A320_ONE")
            .join("texture.TX")
            .join("texture.cfg"),
        "[fltsim]\nfallback.1=..\\nope\n",
    );
    let writer = RenameAtFallbackLog {
        from: airplanes(&package),
        to: tmp.path().join("Airplanes-away"),
        renamed: Default::default(),
    };
    let subscriber = tracing_subscriber::fmt()
        .with_writer(writer.clone())
        .with_ansi(false)
        .finish();
    let config = FSLTL_SOURCE;

    let models = tracing::subscriber::with_default(subscriber, || {
        let source = SourceIndex::new(config, cache_dir.clone());
        index_source(&source, &package, None, &|| Some(cache_package_path(&package)))
    });

    let renamed = writer.renamed.lock().expect("lock rename result");
    assert!(
        matches!(*renamed, Some(Ok(()))),
        "the Airplanes folder should be renamed while liveries resolve, got {renamed:?}"
    );
    assert!(
        !get_cache_path(&cache_dir, "fsltl").exists(),
        "an Airplanes folder gone while liveries resolve must not create a cache file"
    );
    assert!(
        models.is_empty(),
        "an Airplanes folder gone while liveries resolve gives no index"
    );
}

#[test]
fn an_aircraft_cfg_that_disappears_during_the_scan_is_reindexed() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let aircraft = airplanes(&package).join("AIGAIM_T_A320");
    livery_folder(&package, "AIGAIM_T_A320", "A320", "T Disappears");
    let fingerprints = fingerprint_folders(&package, "AIGAIM_").expect("fingerprint folders");
    assert!(fingerprints["AIGAIM_T_A320"].cfg_size.is_some());
    fs::remove_file(aircraft.join("aircraft.cfg")).expect("remove aircraft.cfg");
    let folders = vec![AircraftFolder::scan(&aircraft, "AIGAIM_")];
    let records = folder_scan_records(&folders);
    let stored = stored_folder_fingerprints(fingerprints, &records);
    let record = &stored["AIGAIM_T_A320"];
    assert_eq!(record.cfg_mtime_ns, None);
    assert_eq!(record.cfg_size, None);
    write_fixture(
        &aircraft.join("aircraft.cfg"),
        "[General]\nicao_type_designator=A320\n[fltsim.0]\ntitle=T Restored\ntexture=TX\n",
    );
    let current = fingerprint_folders(&package, "AIGAIM_").expect("fingerprint folders");
    let mtime = dir_mtime_ns(&airplanes(&package));
    assert!(
        matches!(
            plan_index(&stored, mtime, mtime, &current),
            IndexPlan::Partial { changed } if changed.contains("AIGAIM_T_A320")
        ),
        "the next plan must re-read the folder whose aircraft.cfg disappeared"
    );
}

#[test]
fn an_unreadable_aircraft_cfg_is_stored_without_a_cfg_fingerprint() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    livery_folder(&package, "AIGAIM_T_A320", "A320", "T Unreadable");
    livery_folder(&package, "AIGAIM_T_B738", "B738", "T Readable");
    let current =
        fingerprint_folders(&package, "AIGAIM_").expect("fingerprint package folders");
    assert!(current["AIGAIM_T_A320"].cfg_mtime_ns.is_some());
    assert!(current["AIGAIM_T_A320"].cfg_size.is_some());
    let unreadable: BTreeSet<String> = ["AIGAIM_T_A320".to_string()].into_iter().collect();
    let records = FolderScanRecords {
        unreadable_cfgs: unreadable,
        ..Default::default()
    };

    let stored = stored_folder_fingerprints(current.clone(), &records);

    let unreadable_record = &stored["AIGAIM_T_A320"];
    assert_eq!(unreadable_record.cfg_mtime_ns, None);
    assert_eq!(unreadable_record.cfg_size, None);
    assert_eq!(
        stored["AIGAIM_T_B738"].cfg_size,
        current["AIGAIM_T_B738"].cfg_size
    );
    let mtime = dir_mtime_ns(&airplanes(&package));
    assert!(
        matches!(
            plan_index(&stored, mtime, mtime, &current),
            IndexPlan::Partial { changed } if changed.contains("AIGAIM_T_A320")
        ),
        "the next listing must see the unreadable cfg as changed"
    );
}

#[test]
fn cache_package_path_logs_a_failed_canonicalize() {
    let tmp = TempFolder::new();
    let missing = tmp.path().join("missing-package");
    let logs = CapturedLogs::default();
    let subscriber = tracing_subscriber::fmt()
        .with_writer(logs.clone())
        .with_ansi(false)
        .finish();

    let path = tracing::subscriber::with_default(subscriber, || cache_package_path(&missing));

    assert_eq!(path, normalize_path_string(&missing));
    let output =
        String::from_utf8(logs.0.lock().expect("lock logs").clone()).expect("utf8 log");
    assert!(
        output.contains(&missing.display().to_string()),
        "the warning should name the path: {output}"
    );
    assert!(
        output.contains("Cannot canonicalize"),
        "the warning should say the canonicalize failed: {output}"
    );
}
