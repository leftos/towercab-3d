//! What a page changed of the settings, merged into what the settings file holds.
//!
//! A page sends only its changes, so its save leaves alone what another page saved meanwhile.

use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Deserialize;
use serde_json::{Map, Value};

use super::{
    get_global_settings_file, migrate_disabled_mods, news, read_or_set_aside, read_settings_file,
    remote_view, update_settings_file_with, GlobalSettings, MsfsModelSettings,
    ALLOW_NON_LOCAL_CLIENTS,
};

/// The settings after `changes`, in the form a page sends them, are merged into `existing`.
///
/// An object merges key by key; anything else replaces what is there, null included. Of an
/// airport, each bookmark slot merges by itself (`merged_bookmarks`), and every other part, such
/// as a default view, is replaced whole, so that no view is mixed from two saves. An unknown key
/// is ignored, and a change of a wrong type is an error.
pub(super) fn with_changes(
    existing: &GlobalSettings,
    changes: Value,
) -> Result<GlobalSettings, String> {
    let failed = |e: serde_json::Error| format!("Failed to apply the settings changes: {e}");
    let existing = serde_json::to_value(existing).map_err(failed)?;
    let merged = merged_by_key(existing, changes, merged_section);
    let settings = GlobalSettings::deserialize(&merged).map_err(failed)?;
    if holds_list_for_object(&merged, &serde_json::to_value(&settings).map_err(failed)?) {
        return Err(
            "Failed to apply the settings changes: a list stands for an object".to_string(),
        );
    }
    Ok(settings)
}

/// Whether `sent` has a list where the settings parsed from it have an object: serde reads a list
/// as the fields of a struct in order, which would reset the ones it does not reach.
fn holds_list_for_object(sent: &Value, parsed: &Value) -> bool {
    match (sent, parsed) {
        (Value::Array(_), Value::Object(_)) => true,
        (Value::Array(sent), Value::Array(parsed)) => sent
            .iter()
            .zip(parsed)
            .any(|(sent, parsed)| holds_list_for_object(sent, parsed)),
        (Value::Object(sent), Value::Object(parsed)) => parsed.iter().any(|(key, parsed)| {
            sent.get(key)
                .is_some_and(|sent| holds_list_for_object(sent, parsed))
        }),
        _ => false,
    }
}

/// Merges the value a change holds for a key into the one that is there, null when none is.
type MergePart = fn(&str, Value, Value) -> Value;

/// `existing` with each key of `change` merged into it by `merge`; a change that is no object
/// replaces it.
fn merged_by_key(existing: Value, change: Value, merge: MergePart) -> Value {
    let changes = match change {
        Value::Object(changes) => changes,
        other => return other,
    };
    let mut merged = object_of(existing);
    for (key, change) in changes {
        let held = merged.remove(&key).unwrap_or(Value::Null);
        let value = merge(&key, held, change);
        merged.insert(key, value);
    }
    Value::Object(merged)
}

/// The object `value` is, or an empty one to merge into when it is none.
fn object_of(value: Value) -> Map<String, Value> {
    match value {
        Value::Object(map) => map,
        _ => Map::new(),
    }
}

fn merged_section(key: &str, existing: Value, change: Value) -> Value {
    let merge = if key == "viewports" {
        merged_viewport_setting
    } else {
        merged_value
    };
    merged_by_key(existing, change, merge)
}

fn merged_value(_key: &str, existing: Value, change: Value) -> Value {
    merged_by_key(existing, change, merged_value)
}

fn merged_viewport_setting(key: &str, existing: Value, change: Value) -> Value {
    let merge = if key == "airportConfigs" {
        merged_airport
    } else {
        merged_value
    };
    merged_by_key(existing, change, merge)
}

fn merged_airport(_icao: &str, existing: Value, change: Value) -> Value {
    merged_by_key(existing, change, merged_airport_part)
}

fn merged_airport_part(key: &str, existing: Value, change: Value) -> Value {
    if key == "bookmarks" {
        merged_bookmarks(existing, change)
    } else {
        change
    }
}

/// Merges changes of an airport's bookmarks by slot: null deletes the bookmark, an entry that
/// holds only `name` renames the one that is there and is dropped when there is none, and any
/// other entry takes the slot whole. Names alone never start a list the host does not have.
fn merged_bookmarks(existing: Value, change: Value) -> Value {
    let changes = match change {
        Value::Object(changes) => changes,
        other => return other,
    };
    if existing.is_null() && !changes.is_empty() && changes.values().all(is_name_only) {
        return existing;
    }
    let mut bookmarks = object_of(existing);
    for (slot, change) in changes {
        if change.is_null() {
            bookmarks.remove(&slot);
        } else if !is_name_only(&change) {
            bookmarks.insert(slot, change);
        } else if let Some(Value::Object(stored)) = bookmarks.get_mut(&slot) {
            stored.extend(object_of(change));
        }
    }
    Value::Object(bookmarks)
}

/// Whether a bookmark's entry holds no key besides `name`.
fn is_name_only(entry: &Value) -> bool {
    entry
        .as_object()
        .is_some_and(|entry| entry.keys().all(|key| key == "name"))
}

/// The settings to store after a remote client's write made them `incoming`: its public fields, with
/// every host-owned, host-private and secret field of `FIELD_CLASSES` kept from `existing`. The one
/// exception is the Cesium ion token, taken from `incoming` while the host has none. The
/// incoming `disabledMods` are stored as mod ids (`migrate_disabled_mods`).
pub fn merge_remote_write(existing: &GlobalSettings, incoming: GlobalSettings) -> GlobalSettings {
    let mut merged = incoming;
    merged.disabled_mods = migrate_disabled_mods(std::mem::take(&mut merged.disabled_mods));
    if !existing.cesium_ion_token.is_empty() {
        merged.cesium_ion_token = existing.cesium_ion_token.clone();
    }
    merged.rendering_backend = existing.rendering_backend.clone();
    merged.imagery.provider = existing.imagery.provider.clone();
    merged.imagery.google_maps_api_key = existing.imagery.google_maps_api_key.clone();
    merged.fsltl.source_path = existing.fsltl.source_path.clone();
    merged.fsltl.output_path = existing.fsltl.output_path.clone();
    merged.msfs_models.community_path = existing.msfs_models.community_path.clone();
    merged.msfs_models.vmr_files = existing.msfs_models.vmr_files.clone();
    merged.msfs_models.cache_directory = existing.msfs_models.cache_directory.clone();
    merged.msfs_models.enable_fsltl = existing.msfs_models.enable_fsltl;
    merged.msfs_models.enable_aig = existing.msfs_models.enable_aig;
    merged.msfs_models.cache_limit_mb = existing.msfs_models.cache_limit_mb;
    merged.msfs_models.texture_scale = existing.msfs_models.texture_scale.clone();
    merged.server = existing.server.clone();
    merged.realtraffic = existing.realtraffic.clone();
    merged.vnas_tokens = existing.vnas_tokens.clone();
    merged
}

/// Store a remote client's `changes`, merged by `with_changes` and then held to the field
/// classes by `merge_remote_write`, and return the remote view of what was stored
pub fn apply_remote_write(settings_file: &Path, changes: Value) -> Result<GlobalSettings, String> {
    let stored = update_settings_file_with(
        settings_file,
        |file| Ok(read_settings_file(file)?),
        |existing| {
            let incoming = with_changes(&existing, changes)?;
            Ok(merge_remote_write(&existing, incoming))
        },
    )?;
    Ok(remote_view(&stored))
}

/// `write_host_settings` with every setting changed and nobody to show the model settings to.
#[cfg(test)]
pub fn write_host_settings_file(
    settings_file: &Path,
    settings: GlobalSettings,
    allow_non_local_clients: &AtomicBool,
) -> Result<(), String> {
    let changes = every_setting_of(&settings);
    write_host_settings(
        settings_file,
        settings,
        changes,
        allow_non_local_clients,
        |_, _| {},
    )
}

/// `write_host_settings` for the app's own settings file, with the model cache and the other pages
/// told of what it changed.
pub(super) fn write_from_host_page(
    app: &tauri::AppHandle,
    settings: GlobalSettings,
    changes: Value,
) -> Result<(), String> {
    let settings_file = get_global_settings_file(app)?;
    news::announce_host_write(changes, |changes| {
        crate::model_cache::follow_settings_write(app, |compare| {
            write_host_settings(
                &settings_file,
                settings,
                changes,
                &ALLOW_NON_LOCAL_CLIENTS,
                compare,
            )
        })
    })
}

/// Merge the host's `changes` into the file, keeping the vNAS tokens already in it, and publish
/// `server.allowNonLocalClients` to `allow_non_local_clients`. An empty incoming Cesium ion
/// token keeps the stored one. A missing file, or one that does not parse, which is set aside
/// first, takes the whole `settings` instead. `before_write` is shown the old and the new model
/// settings under the settings lock, once the merge has succeeded and before the new ones are in
/// the file.
pub(super) fn write_host_settings(
    settings_file: &Path,
    settings: GlobalSettings,
    changes: Value,
    allow_non_local_clients: &AtomicBool,
    before_write: impl FnOnce(&MsfsModelSettings, &MsfsModelSettings),
) -> Result<(), String> {
    let stored = update_settings_file_with(settings_file, read_or_set_aside, |found| {
        let (existing, incoming) = match found {
            Some(existing) => {
                let merged = with_changes(&existing, changes)?;
                (existing, merged)
            }
            None => (GlobalSettings::default(), settings),
        };
        before_write(&existing.msfs_models, &incoming.msfs_models);
        let mut stored = GlobalSettings {
            vnas_tokens: existing.vnas_tokens,
            ..incoming
        };
        // An ion token a remote client set while the host had none survives a host webview
        // that still holds the empty token it loaded
        if stored.cesium_ion_token.is_empty() {
            stored.cesium_ion_token = existing.cesium_ion_token;
        }
        Ok(stored)
    })?;
    allow_non_local_clients.store(stored.server.allow_non_local_clients, Ordering::SeqCst);
    Ok(())
}

/// The changes of a page that changed every setting to what `settings` holds.
#[cfg(test)]
pub(super) fn every_setting_of(settings: &GlobalSettings) -> Value {
    serde_json::to_value(settings).expect("serialise settings")
}
