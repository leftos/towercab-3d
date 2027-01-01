//! Tower position files: the bundled ones, and the user's own in `mods/tower-positions/`.

use std::collections::BTreeMap;
use std::fmt;
use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use super::{find_mods_root, find_resources_root};

/// A tower position file, as the JSON object it is: `view3d`, `view2d` or both
type PositionFile = Map<String, Value>;

/// Marks a served position whose `view3d` comes from below the user's own file, which has none
const VIEW_3D_INHERITED: &str = "view3dInherited";

/// The view origin of an airport's bundled `view3d`, served beside whatever `view3d` is in use
const BUNDLED_VIEW_ORIGIN: &str = "bundledViewOrigin";

/// The point that the offsets of a moved 3D view count from
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct View3dOrigin {
    pub lat: f64,
    pub lon: f64,
    pub agl_height: f64,
}

/// The point that the offsets of a moved top-down view count from
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct View2dOrigin {
    pub lat: f64,
    pub lon: f64,
}

/// 3D view position settings for tower-positions
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct View3dPosition {
    pub lat: f64,
    pub lon: f64,
    #[serde(alias = "height")]
    pub agl_height: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub heading: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub view_origin: Option<View3dOrigin>,
    /// Fine-tuning offset in meters (north positive)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lat_offset_meters: Option<f64>,
    /// Fine-tuning offset in meters (east positive)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lon_offset_meters: Option<f64>,
}

/// 2D topdown view position settings for tower-positions
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct View2dPosition {
    /// Centre of the view; without one it centres on the tower
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lat: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lon: Option<f64>,
    /// Altitude above ground in meters (controls zoom level, 500-50000m)
    pub altitude: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub heading: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub view_origin: Option<View2dOrigin>,
    /// Fine-tuning offset in meters (north positive)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lat_offset_meters: Option<f64>,
    /// Fine-tuning offset in meters (east positive)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lon_offset_meters: Option<f64>,
}

/// The views a save brings; one that is missing leaves the file's own as it is
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TowerPositionEntry {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub view_3d: Option<View3dPosition>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub view_2d: Option<View2dPosition>,
}

/// Why a tower position was not saved
#[derive(Debug)]
pub enum SaveError {
    /// The user's file does not parse, so it was left alone. The text names it without the host's folders.
    Unreadable(String),
    /// The folder or the file could not be read or written. The text may hold a host path.
    Io(String),
}

impl fmt::Display for SaveError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unreadable(text) | Self::Io(text) => f.write_str(text),
        }
    }
}

/// Parses a position file, with a position that has no views of its own, the old form, as its 3D
/// view, and with that view's height under the one name `aglHeight`.
fn parse_position(content: &[u8]) -> Result<PositionFile, String> {
    let value = serde_json::from_slice(content).map_err(|e| e.to_string())?;
    with_one_form(value).ok_or_else(|| "it holds no JSON object".to_string())
}

/// A position in the form `parse_position` describes, or `None` when it is no JSON object.
fn with_one_form(position: Value) -> Option<PositionFile> {
    let Value::Object(mut file) = position else {
        return None;
    };
    let has_height = file.contains_key("height") || file.contains_key("aglHeight");
    if has_height && file.contains_key("lat") && file.contains_key("lon") {
        file = Map::from_iter([("view3d".to_string(), Value::Object(file))]);
    }
    if let Some(Value::Object(view)) = file.get_mut("view3d") {
        if let Some(height) = view.remove("height") {
            view.insert("aglHeight".to_string(), height);
        }
    }
    Some(file)
}

/// Helper to read tower position files from a directory
/// Returns a map of ICAO codes to position data
fn read_positions_dir(dir: &Path) -> BTreeMap<String, PositionFile> {
    let mut positions = BTreeMap::new();
    let Ok(entries) = fs::read_dir(dir) else {
        return positions;
    };
    for path in entries.flatten().map(|entry| entry.path()) {
        let is_json = path
            .extension()
            .is_some_and(|ext| ext.eq_ignore_ascii_case("json"));
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        if !is_json {
            continue;
        }
        let parsed = fs::read(&path)
            .map_err(|e| e.to_string())
            .and_then(|content| parse_position(&content));
        match parsed {
            Ok(position) => {
                positions.insert(stem.to_uppercase(), position);
            }
            Err(e) => tracing::warn!("[Mods] Ignoring the tower position {:?}: {}", path, e),
        }
    }
    positions
}

/// The positions of the old `mods/tower-positions.json`, by upper-case ICAO code.
fn read_legacy_positions(path: &Path) -> BTreeMap<String, PositionFile> {
    let Ok(content) = fs::read(path) else {
        return BTreeMap::new();
    };
    match serde_json::from_slice::<Map<String, Value>>(&content) {
        Ok(positions) => positions
            .into_iter()
            .filter_map(|(icao, position)| Some((icao.to_uppercase(), with_one_form(position)?)))
            .collect(),
        Err(e) => {
            tracing::warn!("[Mods] Ignoring the tower positions {:?}: {}", path, e);
            BTreeMap::new()
        }
    }
}

/// The positions of every source, each view of an airport from the last source that has it: the
/// bundled files, the old `mods/tower-positions.json`, the user's own files.
fn merged_positions(bundled_dir: &Path, mods_root: &Path) -> Map<String, Value> {
    let mut positions = read_positions_dir(bundled_dir);
    for position in positions.values_mut() {
        let origin = position.get("view3d").and_then(|v| v.get("viewOrigin"));
        if let Some(origin) = origin.cloned() {
            position.insert(BUNDLED_VIEW_ORIGIN.to_string(), origin);
        }
    }
    for (icao, position) in read_legacy_positions(&mods_root.join("tower-positions.json")) {
        positions.entry(icao).or_default().extend(position);
    }
    for (icao, position) in read_positions_dir(&mods_root.join("tower-positions")) {
        let merged = positions.entry(icao).or_default();
        if merged.contains_key("view3d") && !position.contains_key("view3d") {
            merged.insert(VIEW_3D_INHERITED.to_string(), Value::Bool(true));
        }
        merged.extend(position);
    }
    positions
        .into_iter()
        .map(|(icao, position)| (icao, Value::Object(position)))
        .collect()
}

/// Read tower positions from multiple sources with layered priority:
/// 1. Bundled positions from resources/tower-positions/*.json (lowest priority)
/// 2. Legacy mods/tower-positions.json (backward compatibility)
/// 3. User positions from mods/tower-positions/*.json (highest priority)
///
/// Each file is named {ICAO}.json (case-insensitive). A source replaces only the views it has.
/// Returns the merged JSON as a serde_json::Value
#[tauri::command]
pub fn read_tower_positions(app: tauri::AppHandle) -> Result<Value, String> {
    let bundled_dir = find_resources_root(&app).join("tower-positions");
    let positions = merged_positions(&bundled_dir, &find_mods_root(&app));
    Ok(Value::Object(positions))
}

/// Get list of user-custom tower position ICAOs (from mods/tower-positions/)
/// These are positions the user has added/modified, not bundled ones
#[tauri::command]
pub fn get_custom_tower_position_icaos(app: tauri::AppHandle) -> Result<Vec<String>, String> {
    let mods_root = find_mods_root(&app);
    let user_dir = mods_root.join("tower-positions");

    let mut icaos = Vec::new();

    if user_dir.exists() && user_dir.is_dir() {
        if let Ok(entries) = fs::read_dir(&user_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path
                    .extension()
                    .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
                {
                    if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                        icaos.push(stem.to_uppercase());
                    }
                }
            }
        }
    }

    icaos.sort();
    Ok(icaos)
}

/// Update a single tower position in mods/tower-positions/{ICAO}.json
/// Creates the directory and file if they don't exist
#[tauri::command]
pub fn update_tower_position(
    app: tauri::AppHandle,
    icao: String,
    position: TowerPositionEntry,
) -> Result<(), String> {
    let dir = find_mods_root(&app).join("tower-positions");
    let file_path = dir.join(format!("{}.json", icao.to_uppercase()));
    save_position(&file_path, &position)
        .map(|_| ())
        .map_err(|e| e.to_string())
}

/// Writes the views of `position` into the user's file at `file_path`, which keeps its other view,
/// and returns what the file then holds. A file that does not parse is left as it is.
pub fn save_position(
    file_path: &Path,
    position: &TowerPositionEntry,
) -> Result<PositionFile, SaveError> {
    let mut file = read_own_position(file_path)?;
    let views = serde_json::to_value(position)
        .map_err(|e| SaveError::Io(format!("Failed to serialize position: {}", e)))?;
    if let Value::Object(views) = views {
        file.extend(views);
    }

    if let Some(dir) = file_path.parent() {
        fs::create_dir_all(dir).map_err(|e| {
            SaveError::Io(format!("Failed to create tower-positions directory: {}", e))
        })?;
    }
    let output = serde_json::to_string_pretty(&file)
        .map_err(|e| SaveError::Io(format!("Failed to serialize position: {}", e)))?;
    replace_file(file_path, &output)
        .map_err(|e| SaveError::Io(format!("Failed to write position file: {}", e)))?;
    Ok(file)
}

/// Writes `content` to `path` through a temporary file beside it, renamed over it, so that the old
/// file stays whole when a write fails. A failure leaves no temporary file.
fn replace_file(path: &Path, content: &str) -> std::io::Result<()> {
    let mut temp = path.as_os_str().to_owned();
    temp.push(".tmp");
    let temp = PathBuf::from(temp);
    let replaced = fs::write(&temp, content).and_then(|()| fs::rename(&temp, path));
    if replaced.is_err() && temp.is_file() {
        if let Err(e) = fs::remove_file(&temp) {
            tracing::warn!("[Mods] Could not remove {:?}: {}", temp, e);
        }
    }
    replaced
}

/// The user's position file, empty when there is none yet.
fn read_own_position(file_path: &Path) -> Result<PositionFile, SaveError> {
    let content = match fs::read(file_path) {
        Ok(content) => content,
        Err(e) if e.kind() == ErrorKind::NotFound => return Ok(Map::new()),
        Err(e) => {
            let text = format!("Failed to read existing position file: {}", e);
            return Err(SaveError::Io(text));
        }
    };
    parse_position(&content).map_err(|e| {
        let name = file_path.file_name().unwrap_or_default().to_string_lossy();
        SaveError::Unreadable(format!(
            "mods/tower-positions/{name} is not a valid tower position file ({e}). Correct or remove it"
        ))
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::conversion::test_support::TempDir;

    fn write_json(path: &Path, value: &Value) {
        fs::create_dir_all(path.parent().expect("a folder")).expect("create the folder");
        fs::write(path, value.to_string()).expect("write the file");
    }

    fn read_json(path: &Path) -> Value {
        serde_json::from_slice(&fs::read(path).expect("read the file")).expect("valid JSON")
    }

    fn entry(value: Value) -> TowerPositionEntry {
        serde_json::from_value(value).expect("a tower position")
    }

    fn view_3d(height_name: &str) -> Value {
        json!({ "lat": 37.5, "lon": -122.25, height_name: 68.5, "heading": 160.5 })
    }

    fn view_2d() -> Value {
        json!({ "lat": 37.75, "lon": -122.5, "vNasRange": 150, "heading": 0 })
    }

    #[test]
    fn tower_positions_take_both_names_of_the_height() {
        for name in ["height", "aglHeight"] {
            let position = entry(json!({ "view3d": view_3d(name) }));
            let written = serde_json::to_value(position).expect("serialize");
            assert_eq!(written, json!({ "view3d": view_3d("aglHeight") }), "{name}");
        }
    }

    #[test]
    fn a_saved_position_keeps_both_origins_and_the_2d_centre() {
        let dir = TempDir::new("tower-positions");
        let path = dir.0.join("tower-positions").join("KOAK.json");
        let mut saved = json!({
            "view3d": view_3d("aglHeight"),
            "view2d": { "lat": 37.75, "lon": -122.5, "altitude": 2500.0, "heading": 30.0 },
        });
        saved["view3d"]["viewOrigin"] = json!({ "lat": 37.25, "lon": -122.0, "aglHeight": 75.5 });
        saved["view2d"]["viewOrigin"] = json!({ "lat": 37.0, "lon": -122.75 });

        save_position(&path, &entry(saved.clone())).expect("saved");

        assert_eq!(read_json(&path), saved);
    }

    #[test]
    fn a_save_keeps_the_other_view_of_the_users_file() {
        let dir = TempDir::new("tower-positions");
        let path = dir.0.join("KOAK.json");
        let new_2d = json!({ "lat": 37.0, "lon": -122.0, "altitude": 2500.0 });
        let kept = json!({ "view3d": view_3d("aglHeight"), "view2d": new_2d });
        for before in [json!({ "view3d": view_3d("height") }), view_3d("height")] {
            write_json(&path, &before);
            save_position(&path, &entry(json!({ "view2d": new_2d }))).expect("saved");
            assert_eq!(read_json(&path), kept, "{before}");
        }

        write_json(&path, &json!({ "view2d": view_2d() }));
        save_position(&path, &entry(json!({ "view3d": view_3d("aglHeight") }))).expect("saved");
        let kept = json!({ "view3d": view_3d("aglHeight"), "view2d": view_2d() });
        assert_eq!(read_json(&path), kept);
    }

    #[test]
    fn a_save_leaves_a_file_that_does_not_parse_alone() {
        let dir = TempDir::new("tower-positions");
        let path = dir.0.join("KOAK.json");
        let host_folder = dir.0.to_string_lossy().to_string();
        for broken in ["{ \"view3d\": {", "[1]", ""] {
            fs::write(&path, broken).expect("write the file");

            let result = save_position(&path, &entry(json!({ "view3d": view_3d("height") })));

            let Err(SaveError::Unreadable(text)) = result else {
                panic!("{broken:?} gave {result:?}");
            };
            assert!(text.contains("KOAK.json"), "{text}");
            assert!(!text.contains(&host_folder), "{text}");
            assert_eq!(fs::read_to_string(&path).expect("read the file"), broken);
        }
    }

    #[test]
    fn a_write_that_fails_keeps_the_old_file_and_leaves_no_temporary_one() {
        let dir = TempDir::new("tower-positions");
        let path = dir.0.join("KOAK.json");
        let temp = dir.0.join("KOAK.json.tmp");
        let before = view_3d("height").to_string();
        fs::write(&path, &before).expect("write the file");
        fs::create_dir(&temp).expect("block the temporary file");

        let result = save_position(&path, &entry(json!({ "view3d": view_3d("aglHeight") })));

        assert!(matches!(result, Err(SaveError::Io(_))), "{result:?}");
        assert_eq!(fs::read_to_string(&path).expect("read the file"), before);

        fs::remove_dir(&temp).expect("unblock the temporary file");
        let folder = dir.0.join("KSJC.json");
        fs::create_dir(&folder).expect("put a folder in the way");
        replace_file(&folder, "{}").expect_err("a file cannot replace a folder");
        assert!(folder.is_dir());
        assert!(!dir.0.join("KSJC.json.tmp").exists());
    }

    #[test]
    fn a_position_is_served_with_the_bundled_view_origin() {
        let dir = TempDir::new("tower-positions");
        let (bundled, mods) = (dir.0.join("bundled"), dir.0.join("mods"));
        let origin = json!({ "lat": 1.0, "lon": 2.0, "aglHeight": 3.0 });
        let (mut shipped, mut own) = (view_3d("aglHeight"), view_3d("aglHeight"));
        shipped["viewOrigin"] = origin.clone();
        own["viewOrigin"] = json!({ "lat": 7.0, "lon": 8.0, "aglHeight": 9.0 });
        write_json(&bundled.join("KOAK.json"), &json!({ "view3d": shipped }));
        write_json(
            &mods.join("tower-positions").join("KOAK.json"),
            &json!({ "view3d": own }),
        );

        let positions = Value::Object(merged_positions(&bundled, &mods));

        let expected = json!({ "KOAK": { "view3d": own, "bundledViewOrigin": origin } });
        assert_eq!(positions, expected);
    }

    #[test]
    fn each_view_comes_from_the_last_source_that_has_it() {
        let dir = TempDir::new("tower-positions");
        let (bundled, mods) = (dir.0.join("bundled"), dir.0.join("mods"));
        let own = mods.join("tower-positions");
        let bundled_entry = json!({ "view3d": view_3d("aglHeight"), "view2d": view_2d() });
        for icao in ["KOAK", "KSJC", "KLAX", "KSFO"] {
            write_json(&bundled.join(format!("{icao}.json")), &bundled_entry);
        }
        let own_3d = json!({ "lat": 1.0, "lon": 2.0, "height": 3.0 });
        let served_3d = json!({ "lat": 1.0, "lon": 2.0, "aglHeight": 3.0 });
        let own_2d = json!({ "lat": 4.0, "lon": 5.0, "altitude": 2500 });
        write_json(&own.join("koak.json"), &json!({ "view3d": own_3d }));
        write_json(&own.join("KSJC.json"), &json!({ "view2d": own_2d }));
        write_json(
            &mods.join("tower-positions.json"),
            &json!({ "klax": own_3d }),
        );
        fs::write(own.join("KSFO.json"), "{").expect("write the file");

        let positions = Value::Object(merged_positions(&bundled, &mods));

        let expected = json!({
            "KOAK": { "view3d": served_3d, "view2d": view_2d() },
            "KSJC": { "view3d": view_3d("aglHeight"), "view2d": own_2d, "view3dInherited": true },
            "KLAX": { "view3d": served_3d, "view2d": view_2d() },
            "KSFO": bundled_entry,
        });
        assert_eq!(positions, expected);
    }
}
