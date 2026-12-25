//! The signed list of airports: verify, check, save and read back.

use std::collections::HashSet;
use std::fs;
use std::io::{self, Write};
use std::path::Path;

use futures_util::StreamExt;
use minisign_verify::{PublicKey, Signature};
use serde::Deserialize;

use crate::scenery::fetch::{fetch_error, list_url, ScenerySource};
use crate::scenery::{
    create_new_file, disk_error, remove_file_if_there, Held, SceneryError, SceneryStore,
};

/// The file that makes a version whole, in the list and on disk.
pub(super) const MANIFEST: &str = "manifest.json";
pub(super) const LIST_PART: &str = "list.txt.part";
const LIST_FILE: &str = "list.txt";
/// Lines of the minisign signature in front of the list's JSON.
const SIGNATURE_LINES: usize = 4;
const MAX_LIST_BYTES: usize = 4 * 1024 * 1024;
const MAX_FILE_BYTES: u64 = 100 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub(super) struct SceneryList {
    pub(super) release: u32,
    pub(super) airports: Vec<ListedAirport>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub(super) struct ListedAirport {
    pub(super) code: String,
    pub(super) name: String,
    pub(super) release: u32,
    pub(super) files: Vec<ListedFile>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub(super) struct ListedFile {
    pub(super) name: String,
    pub(super) size: u64,
    pub(super) sha256: String,
}

impl SceneryList {
    /// Checks the rules a list must keep, signed or not.
    fn check(&self) -> Result<(), String> {
        let mut codes = HashSet::new();
        for airport in &self.airports {
            let code = &airport.code;
            if !is_airport_code(code) {
                return Err(format!("{code:?} is not an airport code"));
            }
            if !codes.insert(code) {
                return Err(format!("{code} is listed twice"));
            }
            if !(1..=self.release).contains(&airport.release) {
                return Err(format!(
                    "{code} has release {}, the list {}",
                    airport.release, self.release
                ));
            }
            airport
                .check_files()
                .map_err(|reason| format!("{code}: {reason}"))?;
        }
        Ok(())
    }
}

impl ListedAirport {
    fn check_files(&self) -> Result<(), String> {
        let mut names = HashSet::new();
        for file in &self.files {
            file.check()?;
            if !names.insert(file.name.as_str()) {
                return Err(format!("{} is listed twice", file.name));
            }
        }
        if !names.contains(MANIFEST) {
            return Err("no manifest".to_string());
        }
        if names.len() < 2 {
            return Err("no model".to_string());
        }
        Ok(())
    }
}

impl ListedFile {
    fn check(&self) -> Result<(), String> {
        if !is_scenery_file_name(&self.name) {
            return Err(format!("{:?} is not a scenery file name", self.name));
        }
        if !(1..=MAX_FILE_BYTES).contains(&self.size) {
            return Err(format!("{} has size {}", self.name, self.size));
        }
        if !is_sha256(&self.sha256) {
            return Err(format!("{} has no valid checksum", self.name));
        }
        Ok(())
    }
}

/// Names Windows reserves for devices, refused on every platform so one list means the same
/// everywhere.
fn is_device_name(name: &str) -> bool {
    let numbered = |prefix: &str| {
        name.len() == prefix.len() + 1
            && name
                .get(..prefix.len())
                .is_some_and(|start| start.eq_ignore_ascii_case(prefix))
            && name.as_bytes()[prefix.len()].is_ascii_digit()
    };
    ["CON", "PRN", "AUX", "NUL"]
        .iter()
        .any(|device| name.eq_ignore_ascii_case(device))
        || ["COM", "LPT"].iter().any(|prefix| numbered(prefix))
}

pub(super) fn is_airport_code(code: &str) -> bool {
    (3..=4).contains(&code.len())
        && code
            .bytes()
            .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit())
        && !is_device_name(code)
}

pub(super) fn is_scenery_file_name(name: &str) -> bool {
    let is_model = |stem: &str| {
        !stem.is_empty()
            && stem
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
            && !is_device_name(stem)
    };
    name == MANIFEST || name.strip_suffix(".glb").is_some_and(is_model)
}

fn is_sha256(text: &str) -> bool {
    text.len() == 64 && text.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

/// The JSON of a list whose signature is good for exactly those bytes.
pub(super) fn signed_json<'a>(bytes: &'a [u8], key: &PublicKey) -> Result<&'a [u8], String> {
    let line_ends = bytes.iter().enumerate().filter(|(_, byte)| **byte == b'\n');
    let (signature_end, _) = line_ends
        .map(|(at, byte)| (at + 1, byte))
        .nth(SIGNATURE_LINES - 1)
        .ok_or("no signature")?;
    let (signature, json) = bytes.split_at(signature_end);
    let signature = std::str::from_utf8(signature).map_err(|e| e.to_string())?;
    let signature = Signature::decode(signature).map_err(|e| e.to_string())?;
    key.verify(json, &signature, false)
        .map_err(|e| e.to_string())?;
    Ok(json)
}

/// Reads a list: first its signature, then its JSON, then the rules it must keep.
pub(super) fn parse_list(bytes: &[u8], key: &PublicKey) -> Result<SceneryList, String> {
    let json = signed_json(bytes, key)?;
    let list: SceneryList = serde_json::from_slice(json).map_err(|e| e.to_string())?;
    list.check()?;
    Ok(list)
}

/// The saved list, verified again. A damaged one is logged and counts as none.
pub(super) fn read_saved_list(
    root: &Path,
    key: &PublicKey,
) -> Result<Option<SceneryList>, SceneryError> {
    let path = root.join(LIST_FILE);
    let bytes = match fs::read(&path) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(disk_error("read", &path, &e)),
    };
    match parse_list(&bytes, key) {
        Ok(list) => Ok(Some(list)),
        Err(reason) => {
            tracing::warn!("[Scenery] Ignoring the damaged list {path:?}: {reason}");
            Ok(None)
        }
    }
}

/// Saves a fetched list when it can be trusted and is newer than the saved one.
fn accept_list(root: &Path, key: &PublicKey, bytes: &[u8]) -> Result<(), SceneryError> {
    let list = parse_list(bytes, key).map_err(|reason| {
        tracing::warn!("[Scenery] Refusing the fetched list: {reason}");
        SceneryError::Untrusted
    })?;
    let saved = read_saved_list(root, key)?.map(|saved| saved.release);
    match saved {
        Some(saved) if list.release < saved => {
            tracing::warn!(
                "[Scenery] Refusing list {}, older than the saved {saved}",
                list.release
            );
            Err(SceneryError::Untrusted)
        }
        Some(saved) if list.release == saved => Ok(()),
        _ => save_list(root, bytes),
    }
}

/// Writes the list through a temporary file, so that a reader never sees half of one.
fn save_list(root: &Path, bytes: &[u8]) -> Result<(), SceneryError> {
    let part = root.join(LIST_PART);
    let write = || -> io::Result<()> {
        fs::create_dir_all(root)?;
        remove_file_if_there(&part)?;
        let mut file = create_new_file(&part)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&part, root.join(LIST_FILE))
    };
    write().map_err(|e| disk_error("save the list through", &part, &e))
}

impl<S: ScenerySource> SceneryStore<S> {
    /// Fetches the list and saves it when it is signed, valid and newer than the saved one.
    ///
    /// An equal release keeps the saved list; a lower one is refused as `Untrusted`.
    pub async fn refresh_list(&self) -> Result<(), SceneryError> {
        let bytes = self.fetch_list().await?;
        let held = Held::take(&self.list_lock).await;
        let (root, key) = (self.root.clone(), self.key.clone());
        held.run(move || accept_list(&root, &key, &bytes)).await
    }

    async fn fetch_list(&self) -> Result<Vec<u8>, SceneryError> {
        let url = list_url();
        let mut body = self.source.fetch(&url);
        let mut bytes = Vec::new();
        while let Some(chunk) = body.next().await {
            let chunk = chunk.map_err(|e| fetch_error(&url, &e))?;
            if bytes.len() + chunk.len() > MAX_LIST_BYTES {
                tracing::warn!("[Scenery] Refusing {url}: more than {MAX_LIST_BYTES} bytes");
                return Err(SceneryError::Untrusted);
            }
            bytes.extend_from_slice(&chunk);
        }
        Ok(bytes)
    }
}
