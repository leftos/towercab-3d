//! The light lines of a converted model's aircraft, and what may not be read for them.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Arc};
use std::time::Duration;

use super::{glb_with_extras, TempFolder};
use crate::conversion::{output_file_name, CONVERTER_VERSION};
use crate::model_cache::index::ModelCacheIndex;
use crate::msfs::lights::{
    lights_of, read_found, ModelLights, MAX_CFG_BYTES, MAX_LIGHTS, MAX_TEXT_CHARS,
};
use crate::server::test_logs::capture_logs;
use crate::settings::host_path_walk::{assert_holds_no_host_path, HOST_PATHS};
use crate::settings::MsfsModelSettings;

const AIRCRAFT: &str = "FSLTL_B738";

/// A model cache beside a Community folder that holds the FSLTL package with one aircraft.
struct Rig {
    folder: TempFolder,
    settings: MsfsModelSettings,
}

impl Rig {
    fn new() -> Self {
        let folder = TempFolder::new();
        let community = folder.path().join("Community");
        let rig = Rig {
            settings: MsfsModelSettings {
                community_path: Some(community.to_string_lossy().into_owned()),
                ..Default::default()
            },
            folder,
        };
        fs::create_dir(rig.cache()).expect("create the cache folder");
        fs::create_dir_all(rig.aircraft()).expect("create the aircraft folder");
        rig.write_systems("lightdef.0 = Type:1 ;\n");
        rig.write_flight_model("reference_datum_position = 0, 0, 0\n");
        rig
    }

    fn cache(&self) -> PathBuf {
        self.folder.path().join("cache")
    }

    fn package(&self) -> PathBuf {
        self.folder.path().join("Community/fsltl-traffic-base")
    }

    fn aircraft(&self) -> PathBuf {
        self.package().join("SimObjects/Airplanes").join(AIRCRAFT)
    }

    fn write_systems(&self, text: &str) {
        fs::write(self.aircraft().join("systems.cfg"), text).expect("write systems.cfg");
    }

    fn write_flight_model(&self, text: &str) {
        fs::write(self.aircraft().join("flight_model.cfg"), text).expect("write flight_model.cfg");
    }

    /// Writes a model made from the aircraft folder `folder_name` and returns its file name.
    fn write_model(&self, folder_name: &str, gltf_path: &str) -> String {
        let extras = serde_json::json!({
            "converterVersion": CONVERTER_VERSION,
            "source": "fsltl",
            "liveryTitle": "T",
            "folderName": folder_name,
            "gltfPath": gltf_path,
        });
        let name = output_file_name("fsltl", "T");
        fs::write(self.cache().join(&name), glb_with_extras(&extras, 64)).expect("write the GLB");
        name
    }

    fn ask(&self, name: &str) -> Result<Option<ModelLights>, String> {
        let found = ModelCacheIndex::default().peek_current(&self.cache(), name)?;
        found.map_or(Ok(None), |glb| lights_of(&glb, &self.settings))
    }

    /// What is answered for the model of the one aircraft.
    fn answer(&self) -> Result<Option<ModelLights>, String> {
        self.ask(&self.write_model(AIRCRAFT, "C:/unused/model/B738.gltf"))
    }

    fn lights(&self) -> Vec<String> {
        let answer = self.answer().expect("readable files");
        answer.expect("an answer").lights
    }
}

fn is_answered(answer: Result<Option<ModelLights>, String>) -> bool {
    answer.expect("no failure").is_some()
}

#[test]
fn the_lines_come_in_the_order_of_their_numbers_without_comments() {
    let rig = Rig::new();
    rig.write_systems(
        "[LIGHTS]\r\nLightDef.10=Type:3#Node:wing_l_nav\r\n lightdef.2 = Type:2#Node:#X:1 ; Beam L\r\n\
         ;lightdef.1 = Type:9\r\nlightdef.5=\r\nlightdef.x = Type:4\r\nlight = 1\r\n",
    );
    rig.write_flight_model("reference_datum_position = 83.5, 0, 0 ; (feet) 1/4 chord\n");

    assert_eq!(
        rig.answer(),
        Ok(Some(ModelLights {
            lights: vec![
                "Type:2#Node:#X:1".to_string(),
                "Type:3#Node:wing_l_nav".to_string()
            ],
            datum: Some("83.5, 0, 0".to_string()),
        }))
    );
}

#[test]
fn a_model_is_named_by_its_plain_file_name_alone() {
    let rig = Rig::new();
    let name = rig.write_model(AIRCRAFT, "");
    fs::create_dir(rig.cache().join("sub")).expect("create a subfolder");
    fs::copy(rig.cache().join(&name), rig.cache().join("sub").join(&name)).expect("copy the GLB");

    assert!(is_answered(rig.ask(&name)));
    let absolute = rig.cache().join(&name).to_string_lossy().into_owned();
    for refused in [
        format!("sub/{name}"),
        format!("sub\\{name}"),
        format!("../cache/{name}"),
        absolute,
        String::new(),
    ] {
        assert_eq!(rig.ask(&refused), Ok(None), "{refused:?}");
    }
}

#[test]
fn the_gltf_path_of_a_model_is_neither_followed_nor_logged() {
    let rig = Rig::new();
    let elsewhere = rig.folder.path().join("TC3D-HOST").join(AIRCRAFT);
    fs::create_dir_all(elsewhere.join("model")).expect("create the other aircraft");
    fs::write(elsewhere.join("systems.cfg"), "lightdef.0 = Type:9\n").expect("write systems.cfg");
    let gltf = elsewhere.join("model").join("B738.gltf");
    fs::write(&gltf, "{}").expect("write the glTF");
    let named = [
        gltf.to_string_lossy().into_owned(),
        HOST_PATHS[2].to_string(),
    ];

    for gltf_path in named {
        let name = rig.write_model(AIRCRAFT, &gltf_path);
        let (answer, logged) = capture_logs(|| rig.ask(&name));
        let lights = answer.expect("readable files").expect("an answer").lights;
        assert_eq!(lights, ["Type:1"]);
        assert!(!logged.contains("TC3D-HOST"), "logged: {logged}");

        let unknown = rig.write_model("FSLTL_NONE", &gltf_path);
        let (answer, logged) = capture_logs(|| rig.ask(&unknown));
        assert_eq!(answer, Ok(None));
        assert!(!logged.contains("TC3D-HOST"), "logged: {logged}");
    }
}

#[test]
fn the_package_is_that_of_the_folder_the_settings_name_switched_on_or_not() {
    let mut rig = Rig::new();
    rig.settings.enable_fsltl = false;
    assert!(is_answered(rig.answer()));

    let other = rig.folder.path().join("Other");
    rig.settings.community_path = Some(other.to_string_lossy().into_owned());
    assert_eq!(rig.answer(), Ok(None));
    rig.settings.community_path = None;
    assert_eq!(rig.answer(), Ok(None));
}

#[test]
fn the_aircraft_folder_is_one_the_package_lists() {
    let rig = Rig::new();
    let above = rig.package().join("SimObjects");
    fs::copy(
        rig.aircraft().join("systems.cfg"),
        above.join("systems.cfg"),
    )
    .expect("copy the cfg");
    fs::create_dir(rig.aircraft().join("model")).expect("create the model folder");

    assert!(is_answered(rig.ask(&rig.write_model("fsltl_b738", ""))));
    let absolute = rig.aircraft().to_string_lossy().into_owned();
    for folder_name in [
        "..",
        ".",
        "",
        "FSLTL_B738/model",
        "..\\Airplanes\\FSLTL_B738",
        &absolute,
    ] {
        let name = rig.write_model(folder_name, "");
        assert_eq!(rig.ask(&name), Ok(None), "{folder_name:?}");
    }
}

/// Makes the junction `link` to the folder `target`, which needs no right a test may lack.
#[cfg(windows)]
fn make_junction(link: &Path, target: &Path) {
    let status = std::process::Command::new("cmd")
        .args(["/C", "mklink", "/J"])
        .args([link, target].map(|path| path.to_string_lossy().replace('/', "\\")))
        .status()
        .expect("run mklink");
    assert!(status.success(), "mklink /J failed: {status}");
}

#[cfg(windows)]
#[test]
fn a_package_may_be_a_junction_but_nothing_in_it_may_lead_outside() {
    let rig = Rig::new();
    let moved = rig.folder.path().join("moved");
    fs::rename(rig.package(), &moved).expect("move the package");
    make_junction(&rig.package(), &moved);
    assert!(is_answered(rig.answer()));

    let outside = rig.folder.path().join("outside");
    fs::rename(rig.aircraft(), &outside).expect("move the aircraft");
    make_junction(&rig.aircraft(), &outside);
    assert!(rig.aircraft().join("systems.cfg").is_file());
    let (answer, logged) = capture_logs(|| rig.answer());
    assert_eq!(answer, Ok(None));
    assert!(logged.contains("outside the package"), "logged: {logged}");
}

#[test]
fn what_is_read_and_answered_has_limits() {
    let rig = Rig::new();
    let many: String = (0..MAX_LIGHTS + 5)
        .map(|n| format!("lightdef.{n} = Type:{n}\n"))
        .collect();
    rig.write_systems(&many);
    assert_eq!(rig.lights().len(), MAX_LIGHTS);

    let longest = "é".repeat(MAX_TEXT_CHARS);
    rig.write_systems(&format!(
        "lightdef.0 = {longest}\nlightdef.1 = {longest}x\n"
    ));
    assert_eq!(rig.lights(), [longest]);

    let padding = " ".repeat(usize::try_from(MAX_CFG_BYTES).expect("a small limit"));
    rig.write_systems(&padding);
    assert_eq!(rig.lights(), Vec::<String>::new());
    rig.write_systems(&format!("{padding} "));
    assert!(rig.answer().is_err());
}

#[test]
fn a_file_that_is_no_utf8_is_read_as_windows_1252() {
    let rig = Rig::new();
    let line = b"lightdef.0 = Node:f\xE9u\n";
    fs::write(rig.aircraft().join("systems.cfg"), line).expect("write systems.cfg");
    assert_eq!(rig.lights(), ["Node:féu"]);
}

#[test]
fn no_answer_carries_a_path() {
    let rig = Rig::new();
    let mut lines = "lightdef.9 = Type:1\n".to_string();
    for (n, path) in HOST_PATHS.iter().enumerate() {
        lines.push_str(&format!("lightdef.{n} = {path}\n"));
    }
    rig.write_systems(&lines);
    rig.write_flight_model(&format!("reference_datum_position = {}\n", HOST_PATHS[0]));

    let answer = rig.answer().expect("readable files").expect("an answer");
    assert_holds_no_host_path(&serde_json::to_value(&answer).expect("JSON"));
    assert_eq!(
        (answer.lights, answer.datum),
        (vec!["Type:1".to_string()], None)
    );
}

#[test]
fn a_file_not_there_is_no_answer_and_one_that_cannot_be_read_an_error() {
    let rig = Rig::new();
    let (systems, flight_model) = ["systems.cfg", "flight_model.cfg"]
        .map(|name| rig.aircraft().join(name))
        .into();
    rig.write_systems("[LIGHTS]\n");
    assert_eq!(rig.lights(), Vec::<String>::new());

    fs::remove_file(&flight_model).expect("remove flight_model.cfg");
    let answer = rig.answer().expect("readable files").expect("an answer");
    assert_eq!(answer.datum, None);
    fs::create_dir(&flight_model).expect("put a folder in its place");
    assert!(rig.answer().is_err());
    fs::remove_dir(&flight_model).expect("remove the folder");

    fs::remove_file(&systems).expect("remove systems.cfg");
    assert_eq!(rig.answer(), Ok(None));
    fs::create_dir(&systems).expect("put a folder in its place");
    assert!(rig.answer().is_err());

    fs::remove_dir_all(rig.aircraft()).expect("remove the aircraft");
    assert_eq!(rig.answer(), Ok(None));
    fs::remove_dir_all(rig.package()).expect("remove the package");
    assert_eq!(rig.answer(), Ok(None));
}

#[tokio::test]
async fn the_index_answers_while_a_package_is_read() {
    /// How long the ask waits before the test fails as hung.
    const HANG_GUARD: Duration = Duration::from_secs(60);
    let rig = Rig::new();
    let (name, cache) = (rig.write_model(AIRCRAFT, ""), rig.cache());
    let index = Arc::new(ModelCacheIndex::default());
    let (reading, mut is_reading) = tokio::sync::mpsc::unbounded_channel();
    let (release, released) = mpsc::channel::<()>();

    let (looking, folder, wanted) = (Arc::clone(&index), cache.clone(), name.clone());
    let found = async move { looking.peek_current(&folder, &wanted) };
    let answer = tokio::spawn(read_found(found, move |_| {
        reading.send(()).expect("the test waits");
        // Ends also when the test fails and drops its end.
        let _ = released.recv();
        Ok(None)
    }));
    is_reading.recv().await.expect("the read began");

    let asked = tokio::task::spawn_blocking(move || index.peek_current(&cache, &name));
    let asked = tokio::time::timeout(HANG_GUARD, asked).await;
    release.send(()).expect("the read is still open");
    let path = asked.expect("hung: the index is held").expect("the ask");
    assert!(path.expect("a readable folder").is_some());
    assert_eq!(answer.await.expect("the read"), Ok(None));
}
