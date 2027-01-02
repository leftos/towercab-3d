//! The light lines of a converted model's aircraft, read from its MSFS package.
//!
//! The cache folder is one the user picks, so a `.glb` in it can be another person's work. Of what it
//! says only its source and its folder's name are used, and each file is opened at the path it was
//! proved to have inside the installed package.

use std::fs::File;
use std::future::Future;
use std::io::{Error, ErrorKind, Read};
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::model_cache;
use crate::settings::MsfsModelSettings;

use super::aircraft_cfg::{decode_cfg_bytes, extract_cfg_value_inline};
use super::fs_paths::{canonical_inside, find_child_entry};
use super::source::{read_settings, source_package, AIG_SOURCE, FSLTL_SOURCE};
use super::{read_glb_extras, GlbExtras};

/// The most bytes of a cfg file that are read; a longer one is refused.
pub(super) const MAX_CFG_BYTES: u64 = 1024 * 1024;
/// The most light lines an answer holds.
pub(super) const MAX_LIGHTS: usize = 128;
/// The most characters a text of an answer has; a longer one is left out.
pub(super) const MAX_TEXT_CHARS: usize = 512;

/// The lights of one aircraft as its package writes them, without a meaning given to them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub(crate) struct ModelLights {
    /// The value of each `lightdef.N` of systems.cfg, in the order of N
    pub(crate) lights: Vec<String>,
    /// The `reference_datum_position` of flight_model.cfg
    pub(crate) datum: Option<String>,
}

/// The lights of the converted model `file_name`; null when there are none to be had.
#[tauri::command]
pub async fn msfs_model_lights(
    app: tauri::AppHandle,
    file_name: String,
) -> Result<Option<ModelLights>, String> {
    model_lights(&app, file_name).await
}

/// The lights of the aircraft the converted model `file_name` was made from, for the desktop window and
/// the browsers alike. None for a name that is no current model of TowerCab's own, and when the package,
/// the aircraft's folder or its systems.cfg is not there.
pub(crate) async fn model_lights(
    app: &tauri::AppHandle,
    file_name: String,
) -> Result<Option<ModelLights>, String> {
    let found = model_cache::with_index(app, move |index, folder| {
        index.peek_current(folder, &file_name)
    });
    let app = app.clone();
    read_found(found, move |glb| lights_of(glb, &read_settings(&app)?)).await
}

/// What `read`, run off the async workers, gives for the model `found`. The look-up has ended by then, so a
/// slow package holds up nobody who asks the index.
pub(super) async fn read_found(
    found: impl Future<Output = Result<Option<PathBuf>, String>>,
    read: impl FnOnce(&Path) -> Result<Option<ModelLights>, String> + Send + 'static,
) -> Result<Option<ModelLights>, String> {
    let Some(glb) = found.await? else {
        return Ok(None);
    };
    tokio::task::spawn_blocking(move || read(&glb))
        .await
        .map_err(|e| format!("Task join error: {e}"))?
}

/// The lights of the aircraft the model at `glb` was made from, in the Community folder `settings` name.
pub(super) fn lights_of(
    glb: &Path,
    settings: &MsfsModelSettings,
) -> Result<Option<ModelLights>, String> {
    let Some(extras) = read_glb_extras(glb) else {
        return Ok(None);
    };
    let Some((package, folder_name)) = named_package(&extras, settings) else {
        return Ok(None);
    };
    read_lights(&package, folder_name)
        .map_err(|e| format!("Reading the lights in {}: {e}", package.display()))
}

/// The resolved package folder of the source `extras` name, and the name of the aircraft's folder.
fn named_package<'a>(
    extras: &'a GlbExtras,
    settings: &MsfsModelSettings,
) -> Option<(PathBuf, &'a str)> {
    let source = extras.source.as_deref()?;
    let config = [&FSLTL_SOURCE, &AIG_SOURCE]
        .into_iter()
        .find(|config| config.source == source)?;
    let community = settings.community_path.as_deref()?;
    let package = source_package(Path::new(community), config)?;
    match package.canonicalize() {
        Ok(root) => Some((root, extras.folder_name.as_deref()?)),
        Err(e) => {
            tracing::warn!("[MSFSLights] Cannot resolve {}: {e}", package.display());
            None
        }
    }
}

/// What the cfg files of the aircraft folder `folder_name` say, `root` being the resolved package.
fn read_lights(root: &Path, folder_name: &str) -> std::io::Result<Option<ModelLights>> {
    let mut folder = root.to_path_buf();
    for name in ["SimObjects", "Airplanes", folder_name] {
        match entry_inside(&folder, name, root)? {
            Some(entry) => folder = entry,
            None => return Ok(None),
        }
    }
    let Some(systems) = read_cfg_inside(&folder, "systems.cfg", root)? else {
        return Ok(None);
    };
    let flight_model = read_cfg_inside(&folder, "flight_model.cfg", root)?;
    Ok(Some(ModelLights {
        lights: light_lines(&systems),
        datum: flight_model.as_deref().and_then(datum_position),
    }))
}

/// The resolved path of the entry `name` of `dir`; None when there is none, or it leads out of `root`.
fn entry_inside(dir: &Path, name: &str, root: &Path) -> std::io::Result<Option<PathBuf>> {
    let Some(entry) = find_child_entry(dir, name)? else {
        return Ok(None);
    };
    let resolved = canonical_inside(&entry, root)?;
    if resolved.is_none() {
        tracing::warn!(
            "[MSFSLights] {} leads outside the package {}; not read",
            entry.display(),
            root.display()
        );
    }
    Ok(resolved)
}

/// The text of the cfg file `name` of `dir`; None as for `entry_inside`.
fn read_cfg_inside(dir: &Path, name: &str, root: &Path) -> std::io::Result<Option<String>> {
    let Some(path) = entry_inside(dir, name, root)? else {
        return Ok(None);
    };
    let mut bytes = Vec::new();
    File::open(&path)?
        .take(MAX_CFG_BYTES + 1)
        .read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_CFG_BYTES {
        let reason = format!("{name} has more than {MAX_CFG_BYTES} bytes");
        return Err(Error::new(ErrorKind::InvalidData, reason));
    }
    Ok(Some(decode_cfg_bytes(&bytes)))
}

/// The value of each `lightdef.N` line, in the order of N.
fn light_lines(systems: &str) -> Vec<String> {
    let mut numbered: Vec<(u32, String)> = systems
        .lines()
        .filter_map(|line| {
            let key = line.split_once('=')?.0.trim().to_ascii_lowercase();
            let number = key.strip_prefix("lightdef.")?.parse().ok()?;
            Some((number, answerable_value(line)?))
        })
        .collect();
    numbered.sort_by_key(|(number, _)| *number);
    numbered.truncate(MAX_LIGHTS);
    numbered.into_iter().map(|(_, text)| text).collect()
}

/// The value of the first `reference_datum_position` line.
fn datum_position(flight_model: &str) -> Option<String> {
    flight_model
        .lines()
        .find(|line| {
            line.split_once('=')
                .is_some_and(|(key, _)| key.trim().eq_ignore_ascii_case("reference_datum_position"))
        })
        .and_then(answerable_value)
}

/// The value of a cfg line, unless it is too long or has a slash of either kind: no answer may carry a path.
fn answerable_value(line: &str) -> Option<String> {
    extract_cfg_value_inline(line)
        .filter(|text| text.chars().count() <= MAX_TEXT_CHARS && !text.contains(['/', '\\']))
}
