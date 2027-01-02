//! The signed list of airports: verify, check, save and read back.

use std::collections::HashSet;
use std::fs;
use std::io;
use std::path::Path;
use std::time::Duration;

use futures_util::StreamExt;
use minisign_verify::{PublicKey, Signature};
use serde::{Deserialize, Serialize};
use serde_json::value::RawValue;

use crate::scenery::fetch::{fetch_error, list_url, ScenerySource};
use crate::scenery::water::{read_section, ListedWater};
use crate::scenery::{
    disk_error, write_whole, Held, Publisher, SceneryError, SceneryStore, SceneryVersion,
};

/// The file that makes a version whole, in the list and on disk.
pub(super) const MANIFEST: &str = "manifest.json";
/// The picture of an airport in its release. Its name is fixed, so the list does not give it.
pub(super) const CARD: &str = "card.webp";
pub(super) const LIST_PART: &str = "list.txt.part";
const LIST_FILE: &str = "list.txt";
/// Lines of the minisign signature in front of the list's JSON.
const SIGNATURE_LINES: usize = 4;
/// The newest format of an airport's files this app can draw.
const DRAWN_FORMAT: u32 = 1;
/// The whole time a fetch of the list may take, also from a server that keeps sending.
const LIST_TIMEOUT: Duration = Duration::from_secs(30);
const MAX_LIST_BYTES: usize = 4 * 1024 * 1024;
const MAX_FILE_BYTES: u64 = 100 * 1024 * 1024;
const MAX_CARD_BYTES: u64 = 150 * 1024;
const MAX_AUTHOR_CHARS: usize = 60;

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub(super) struct SceneryList {
    pub(super) release: u32,
    pub(super) airports: Vec<ListedAirport>,
    /// None when the list gives no lakes and rivers, or a section that breaks a rule.
    #[serde(default, deserialize_with = "read_section")]
    pub(super) water: Option<ListedWater>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(try_from = "PublishedAirport")]
pub(super) struct ListedAirport {
    pub(super) code: String,
    pub(super) name: String,
    pub(super) version: SceneryVersion,
    /// What it takes to draw the files.
    pub(super) format: u32,
    /// None when the format is above `DRAWN_FORMAT`: what the list says of them is not read.
    pub(super) files: Vec<ListedFile>,
    /// None when the list gives no card, or one that breaks a rule.
    pub(super) card: Option<ListedCard>,
    /// None when the list gives no tower cab, or one that breaks a rule.
    pub(super) cab: Option<ListedCab>,
}

/// An airport as the list has it, with its files, card and cab as they stand there.
#[derive(Deserialize)]
struct PublishedAirport {
    code: String,
    name: String,
    version: SceneryVersion,
    format: u32,
    files: Option<Box<RawValue>>,
    card: Option<Box<RawValue>>,
    cab: Option<Box<RawValue>>,
}

impl TryFrom<PublishedAirport> for ListedAirport {
    type Error = String;

    /// Reads the files only when this app knows what they must look like. One airport it does not
    /// know must not cost it the rest of the list.
    fn try_from(published: PublishedAirport) -> Result<Self, String> {
        let card = published.card;
        let card = card.and_then(|card| ListedCard::read(&published.code, &card));
        let cab = published.cab;
        let cab = cab.and_then(|cab| ListedCab::read(&published.code, &cab));
        let mut airport = Self {
            code: published.code,
            name: published.name,
            version: published.version,
            format: published.format,
            files: Vec::new(),
            card,
            cab,
        };
        if !airport.needs_newer_app() {
            let files = published
                .files
                .ok_or_else(|| format!("{} has no files", airport.code))?;
            airport.files = serde_json::from_str(files.get()).map_err(|e| e.to_string())?;
        }
        Ok(airport)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub(super) struct ListedFile {
    pub(super) name: String,
    pub(super) size: u64,
    pub(super) sha256: String,
}

/// The picture of an airport, for its card.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub(super) struct ListedCard {
    pub(super) size: u64,
    pub(super) sha256: String,
}

impl ListedCard {
    /// Reads the card of an airport. A bad one is logged and counts as none: a picture must not
    /// cost the app the list.
    fn read(code: &str, published: &RawValue) -> Option<Self> {
        let card = serde_json::from_str::<Self>(published.get()).map_err(|e| e.to_string());
        card.and_then(Self::checked)
            .inspect_err(|reason| {
                tracing::warn!("[Scenery] Ignoring the listed card of {code:?}: {reason}");
            })
            .ok()
    }

    fn checked(self) -> Result<Self, String> {
        if !(1..=MAX_CARD_BYTES).contains(&self.size) {
            return Err(format!("it has size {}", self.size));
        }
        if !is_sha256(&self.sha256) {
            return Err("it has no valid checksum".to_string());
        }
        Ok(self)
    }
}

/// Whether JavaScript's `trim` takes the character off, so the app, the publisher and the checker
/// accept the same authors: the byte order mark is such a space, the next line character is not.
fn is_javascript_space(c: char) -> bool {
    c == '\u{FEFF}' || (c.is_whitespace() && c != '\u{85}')
}

/// The tower cab of an airport.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ListedCab {
    pub author: Option<String>,
}

impl ListedCab {
    /// Reads the cab of an airport. A bad one is logged and counts as none: a credit must not cost
    /// the app the airport.
    fn read(code: &str, published: &RawValue) -> Option<Self> {
        let cab = serde_json::from_str::<serde_json::Value>(published.get());
        cab.map_err(|e| e.to_string())
            .and_then(|cab| Self::checked(&cab))
            .inspect_err(|reason| {
                tracing::warn!("[Scenery] Ignoring the listed cab of {code:?}: {reason}");
            })
            .ok()
    }

    fn checked(cab: &serde_json::Value) -> Result<Self, String> {
        let cab = cab.as_object().ok_or("it is not an object")?;
        let Some(author) = cab.get("author") else {
            return Ok(Self { author: None });
        };
        let author = author.as_str().ok_or("its author is no text")?;
        let author = author.trim_matches(is_javascript_space);
        let is_one_line = !author.contains(['\r', '\n', '\u{2028}', '\u{2029}']);
        if !(1..=MAX_AUTHOR_CHARS).contains(&author.chars().count()) || !is_one_line {
            return Err("its author is not a text of 1 to 60 characters".to_string());
        }
        Ok(Self {
            author: Some(author.to_string()),
        })
    }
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
            if airport.version == SceneryVersion::DEV_COPY {
                return Err(format!(
                    "{code} has version {}, which is never published",
                    airport.version
                ));
            }
            airport
                .check_format()
                .map_err(|reason| format!("{code}: {reason}"))?;
        }
        Ok(())
    }
}

impl ListedAirport {
    /// Whether this app cannot draw the airport's files.
    pub(super) fn needs_newer_app(&self) -> bool {
        self.format > DRAWN_FORMAT
    }

    /// Checks the format, and the files when they were read.
    fn check_format(&self) -> Result<(), String> {
        if self.format == 0 {
            return Err("format 0".to_string());
        }
        if self.needs_newer_app() {
            return Ok(());
        }
        self.check_files()
    }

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

pub(super) fn is_sha256(text: &str) -> bool {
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

/// The bytes of the saved list, not verified; none when there is no list.
pub(super) fn read_list_file(root: &Path) -> Result<Option<Vec<u8>>, SceneryError> {
    let path = root.join(LIST_FILE);
    match fs::read(&path) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(disk_error("read", &path, &e)),
    }
}

/// The saved list, verified again. A damaged one is logged and counts as none.
pub(super) fn read_saved_list(
    root: &Path,
    key: &PublicKey,
) -> Result<Option<SceneryList>, SceneryError> {
    let Some(bytes) = read_list_file(root)? else {
        return Ok(None);
    };
    match parse_list(&bytes, key) {
        Ok(list) => Ok(Some(list)),
        Err(reason) => {
            tracing::warn!("[Scenery] Ignoring the damaged list in {root:?}: {reason}");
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
    let write = || {
        fs::create_dir_all(root)?;
        write_whole(&part, &root.join(LIST_FILE), bytes)
    };
    write().map_err(|e| disk_error("save the list through", &part, &e))
}

impl SceneryStore {
    /// Fetches the list and saves it when it is signed, valid and newer than the saved one.
    ///
    /// An equal release keeps the saved list; a lower one is refused as `Untrusted`. A second
    /// refresh waits for the first, so that a list fetched earlier is never judged after a later
    /// one.
    pub async fn refresh_list<S: ScenerySource>(
        &self,
        publisher: &Publisher<S>,
    ) -> Result<(), SceneryError> {
        let held = Held::take(&self.list_lock).await;
        let bytes = publisher.fetch_list().await?;
        let (root, key) = (self.root.clone(), publisher.key.clone());
        held.run(move || accept_list(&root, &key, &bytes)).await
    }
}

impl<S: ScenerySource> Publisher<S> {
    async fn fetch_list(&self) -> Result<Vec<u8>, SceneryError> {
        let url = list_url();
        tokio::time::timeout(LIST_TIMEOUT, self.read_list(&url))
            .await
            .unwrap_or_else(|_| {
                tracing::warn!("[Scenery] Gave up on {url}: not complete after {LIST_TIMEOUT:?}");
                Err(SceneryError::Unavailable)
            })
    }

    async fn read_list(&self, url: &str) -> Result<Vec<u8>, SceneryError> {
        let mut body = self.source.fetch(url);
        let mut bytes = Vec::new();
        while let Some(chunk) = body.next().await {
            let chunk = chunk.map_err(|e| fetch_error(url, &e))?;
            if bytes.len() + chunk.len() > MAX_LIST_BYTES {
                tracing::warn!("[Scenery] Refusing {url}: more than {MAX_LIST_BYTES} bytes");
                return Err(SceneryError::Untrusted);
            }
            bytes.extend_from_slice(&chunk);
        }
        Ok(bytes)
    }
}
