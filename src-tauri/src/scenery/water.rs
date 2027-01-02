//! The lakes and rivers around an airport: its part of the published archive, listed, fetched, kept
//! and unpacked.

use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{self, Read};
use std::path::{Path, PathBuf};

use flate2::read::GzDecoder;
use minisign_verify::PublicKey;
use serde::{Deserialize, Deserializer};
use serde_json::value::RawValue;
use sha2::{Digest, Sha256};

use crate::scenery::fetch::{water_url, ScenerySource};
use crate::scenery::list::{is_airport_code, is_sha256, read_saved_list};
use crate::scenery::store::{
    ensure_own_folder, hex, is_own_file, is_own_folder, log_leftover, names_to_sweep, read_checked,
};
use crate::scenery::{
    blocking, disk_error, remove_file_if_there, write_whole, Held, Publisher, SceneryError,
    SceneryStore,
};

const WATER_FOLDER: &str = "water";
/// What the name of a file ends with while it is written.
const WATER_PART_SUFFIX: &str = ".part";
/// The one format of the archive this app reads.
const WATER_FORMAT: u32 = 1;
const MAX_WATER_BYTES: u64 = 8 * 1024 * 1024;
const MAX_UNPACKED_BYTES: u64 = 32 * 1024 * 1024;

// =============================================================================
// The list
// =============================================================================

/// The published archive of lake and river files, as the signed list has it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct ListedWater {
    pub(super) release: u32,
    /// Each code once.
    pub(super) airports: Vec<ListedWaterFile>,
}

/// The gzip file of one airport, and where it lies in the archive.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub(super) struct ListedWaterFile {
    pub(super) code: String,
    pub(super) offset: u64,
    pub(super) size: u64,
    pub(super) sha256: String,
}

/// The section as it stands in the list. The archive's own checksum is not read: the file of each
/// airport has one.
#[derive(Deserialize)]
struct PublishedWater {
    release: u32,
    format: u32,
    size: u64,
    airports: Vec<Box<RawValue>>,
}

/// Reads the water section of a list. A bad one counts as none: water must not cost the app the
/// airports.
pub(super) fn read_section<'de, D: Deserializer<'de>>(
    deserializer: D,
) -> Result<Option<ListedWater>, D::Error> {
    let section = Option::<Box<RawValue>>::deserialize(deserializer)?;
    Ok(section.and_then(|section| ListedWater::read(&section)))
}

impl ListedWater {
    fn read(section: &RawValue) -> Option<Self> {
        let published = serde_json::from_str::<PublishedWater>(section.get())
            .map_err(|e| e.to_string())
            .and_then(PublishedWater::checked)
            .inspect_err(|reason| {
                tracing::warn!("[Scenery] Ignoring the listed water: {reason}");
            })
            .ok()?;
        let mut codes = HashSet::new();
        let mut airports = Vec::new();
        for entry in &published.airports {
            match ListedWaterFile::read(entry, published.size) {
                Ok(file) if codes.insert(file.code.clone()) => airports.push(file),
                Ok(file) => {
                    tracing::warn!("[Scenery] Ignoring the second water of {}", file.code);
                }
                Err(reason) => {
                    tracing::warn!("[Scenery] Ignoring a listed water file: {reason}");
                }
            }
        }
        Some(Self {
            release: published.release,
            airports,
        })
    }
}

impl PublishedWater {
    fn checked(self) -> Result<Self, String> {
        if self.format != WATER_FORMAT {
            return Err(format!("it has format {}", self.format));
        }
        if self.release == 0 {
            return Err("it has release 0".to_string());
        }
        Ok(self)
    }
}

impl ListedWaterFile {
    fn read(entry: &RawValue, archive_size: u64) -> Result<Self, String> {
        let file = serde_json::from_str::<Self>(entry.get()).map_err(|e| e.to_string())?;
        if !is_airport_code(&file.code) {
            return Err(format!("{:?} is not an airport code", file.code));
        }
        if !(1..=MAX_WATER_BYTES).contains(&file.size) {
            return Err(format!("{} has size {}", file.code, file.size));
        }
        if !is_sha256(&file.sha256) {
            return Err(format!("{} has no valid checksum", file.code));
        }
        let end = file.offset.checked_add(file.size);
        if !end.is_some_and(|end| end <= archive_size) {
            return Err(format!("{} ends past the archive", file.code));
        }
        Ok(file)
    }
}

// =============================================================================
// The disk
// =============================================================================

fn water_path(root: &Path, code: &str) -> PathBuf {
    root.join(WATER_FOLDER).join(format!("{code}.json.gz"))
}

/// The start of a file, up to the most a water file may have. A longer one is no such file, and its
/// start fails the checksum and the unpacking.
fn read_bounded(path: &Path) -> io::Result<Vec<u8>> {
    let mut bytes = Vec::new();
    File::open(path)?
        .take(MAX_WATER_BYTES)
        .read_to_end(&mut bytes)?;
    Ok(bytes)
}

/// The kept file of an airport, unchecked; none when there is none or a link is in its place.
fn read_kept(root: &Path, code: &str) -> Result<Option<Vec<u8>>, SceneryError> {
    let path = water_path(root, code);
    let read = || {
        if !is_own_folder(&root.join(WATER_FOLDER))? || !is_own_file(&path)? {
            return Ok(None);
        }
        read_bounded(&path).map(Some)
    };
    read().map_err(|e| disk_error("read", &path, &e))
}

fn save_water(root: &Path, code: &str, bytes: &[u8]) -> Result<(), SceneryError> {
    let path = water_path(root, code);
    let mut part = path.as_os_str().to_owned();
    part.push(WATER_PART_SUFFIX);
    let part = PathBuf::from(part);
    let write = || {
        fs::create_dir_all(root)?;
        ensure_own_folder(&root.join(WATER_FOLDER))?;
        write_whole(&part, &path, bytes)
    };
    write().map_err(|e| disk_error("save water through", &part, &e))
}

/// The JSON text in a gzip file, never more of it than `MAX_UNPACKED_BYTES`.
pub(super) fn unpack(bytes: &[u8]) -> Result<String, SceneryError> {
    let mut text = String::new();
    let mut unpacked = GzDecoder::new(bytes).take(MAX_UNPACKED_BYTES + 1);
    unpacked.read_to_string(&mut text).map_err(|e| {
        tracing::warn!("[Scenery] A water file does not unpack: {e}");
        SceneryError::Damaged
    })?;
    if text.len() as u64 > MAX_UNPACKED_BYTES {
        tracing::warn!("[Scenery] A water file unpacks to more than {MAX_UNPACKED_BYTES} bytes");
        return Err(SceneryError::Damaged);
    }
    Ok(text)
}

/// Deletes half-written water files. The whole ones stay, listed or not: they serve an airport while
/// no newer one can be had.
pub(super) fn sweep_water(root: &Path) {
    let folder = root.join(WATER_FOLDER);
    for name in names_to_sweep(&folder) {
        if name.ends_with(WATER_PART_SUFFIX) {
            let path = folder.join(name);
            log_leftover(&path, remove_file_if_there(&path));
        }
    }
}

fn check_code(code: &str) -> Result<(), SceneryError> {
    if is_airport_code(code) {
        return Ok(());
    }
    tracing::warn!("[Scenery] {code:?} is not an airport code");
    Err(SceneryError::NotListed)
}

/// Reads the water of an airport from `folder`, where the files lie as they were cut, in place of the
/// list and the download.
pub(super) async fn read_local_water(
    folder: &Path,
    code: &str,
) -> Result<Option<String>, SceneryError> {
    check_code(code)?;
    let path = folder.join(format!("water-{code}.json.gz"));
    blocking(move || match read_bounded(&path) {
        Ok(bytes) => unpack(&bytes).map(Some),
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(disk_error("read", &path, &e)),
    })
    .await
}

// =============================================================================
// Find and fetch
// =============================================================================

/// What the saved list and the disk have for an airport.
enum FoundWater {
    /// The listed file is kept, or none is listed: the text of the kept file, when there is one.
    Kept(Option<String>),
    /// The listed file is not the kept one.
    Wanted {
        url: String,
        file: ListedWaterFile,
        older: Option<Vec<u8>>,
    },
}

/// A kept file the list does not vouch for. One that does not unpack counts as none.
fn unpack_older(kept: Option<Vec<u8>>) -> Option<String> {
    unpack(&kept?).ok()
}

fn find_water(root: &Path, key: &PublicKey, code: &str) -> Result<FoundWater, SceneryError> {
    let water = read_saved_list(root, key)?.and_then(|list| list.water);
    let listed = water.and_then(|water| {
        let mut files = water.airports.into_iter();
        let file = files.find(|file| file.code == code)?;
        Some((water_url(water.release), file))
    });
    let kept = read_kept(root, code)?;
    let Some((url, file)) = listed else {
        return Ok(FoundWater::Kept(unpack_older(kept)));
    };
    match kept {
        Some(bytes) if hex(&Sha256::digest(&bytes)) == file.sha256 => {
            Ok(FoundWater::Kept(Some(unpack(&bytes)?)))
        }
        older => Ok(FoundWater::Wanted { url, file, older }),
    }
}

impl SceneryStore {
    /// The lakes and rivers of an airport as JSON text, fetched when the file the saved list names is
    /// not kept. None when the list names no such file and none is kept.
    ///
    /// When the listed file cannot be had, an older kept one is given in its place. Waits for a
    /// running refresh of the list and for another call for the same airport, and nothing but such a
    /// call waits for this one.
    pub async fn water<S: ScenerySource>(
        &self,
        publisher: &Publisher<S>,
        code: &str,
    ) -> Result<Option<String>, SceneryError> {
        check_code(code)?;
        drop(self.list_lock.lock().await);
        let held = Held::take(&self.water_locks.of(code)).await;
        let (root, key, wanted) = (self.root.clone(), publisher.key.clone(), code.to_string());
        let found = held.run(move || find_water(&root, &key, &wanted)).await?;
        let (url, file, older) = match found {
            FoundWater::Kept(text) => return Ok(text),
            FoundWater::Wanted { url, file, older } => (url, file, older),
        };
        let error = match self.fetch_water(publisher, &held, &url, file).await {
            Ok(text) => return Ok(Some(text)),
            Err(error) => error,
        };
        let serve_older = move || unpack_older(older).map(Some).ok_or(error);
        held.run(serve_older).await
    }

    /// Fetches the listed file, and saves it once it is checked and unpacked.
    async fn fetch_water<S: ScenerySource>(
        &self,
        publisher: &Publisher<S>,
        held: &Held,
        url: &str,
        file: ListedWaterFile,
    ) -> Result<String, SceneryError> {
        let body = publisher.source.fetch_range(url, file.offset, file.size);
        let bytes = read_checked(url, body, file.size, &file.sha256).await?;
        let root = self.root.clone();
        let save = move || {
            let text = unpack(&bytes)?;
            save_water(&root, &file.code, &bytes)?;
            Ok(text)
        };
        held.run(save).await
    }
}
