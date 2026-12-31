//! Reading and checking the GLB files the converter writes.

use std::fs;
use std::path::Path;

/// What the converter embeds in a GLB's `asset.extras.towercab3d`; each field absent when the
/// GLB does not hold it.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct GlbExtras {
    pub converter_version: Option<u32>,
    pub source: Option<String>,
    pub livery_title: Option<String>,
}

/// The most bytes a GLB JSON chunk may declare; a longer one is refused without allocating.
pub(super) const MAX_GLB_JSON_BYTES: usize = 64 * 1024 * 1024;

/// The converter's metadata in a GLB's JSON chunk (read to the length its chunk header declares,
/// up to `MAX_GLB_JSON_BYTES`), or None when the file has no readable JSON chunk or the chunk no
/// `asset.extras.towercab3d` object.
pub(crate) fn read_glb_extras(glb_path: &std::path::Path) -> Option<GlbExtras> {
    use std::io::Read;

    let mut file = fs::File::open(glb_path).ok()?;

    // Read GLB header (12 bytes)
    let mut header = [0u8; 12];
    file.read_exact(&mut header).ok()?;

    // Verify magic number "glTF" (0x46546C67)
    if &header[0..4] != b"glTF" {
        return None;
    }

    // Read JSON chunk header (8 bytes)
    let mut chunk_header = [0u8; 8];
    file.read_exact(&mut chunk_header).ok()?;

    let json_length = u32::from_le_bytes([
        chunk_header[0],
        chunk_header[1],
        chunk_header[2],
        chunk_header[3],
    ]);
    let chunk_type = u32::from_le_bytes([
        chunk_header[4],
        chunk_header[5],
        chunk_header[6],
        chunk_header[7],
    ]);

    // Verify JSON chunk type (0x4E4F534A "JSON")
    if chunk_type != 0x4E4F534A {
        return None;
    }

    // Refuse a chunk over the ceiling or past the file's end before allocating.
    let file_length = match file.metadata() {
        Ok(metadata) => metadata.len(),
        Err(e) => {
            return refuse_glb(
                glb_path,
                &format!("Could not read the GLB metadata ({e})"),
            );
        }
    };
    let json_length = match glb_json_length(json_length, file_length) {
        Ok(length) => length,
        Err(reason) => return refuse_glb(glb_path, &reason),
    };
    let mut json_bytes = vec![0u8; json_length];
    if let Err(e) = file.read_exact(&mut json_bytes) {
        return refuse_glb(
            glb_path,
            &format!("Could not read the GLB JSON chunk ({e})"),
        );
    }

    // Parse JSON
    let json_str = String::from_utf8(json_bytes).ok()?;
    let gltf: serde_json::Value = serde_json::from_str(&json_str).ok()?;

    let towercab = gltf.get("asset")?.get("extras")?.get("towercab3d")?;
    let text = |key: &str| towercab.get(key)?.as_str().map(str::to_string);
    Some(GlbExtras {
        converter_version: towercab
            .get("converterVersion")
            .and_then(serde_json::Value::as_u64)
            .and_then(|version| u32::try_from(version).ok()),
        source: text("source"),
        livery_title: text("liveryTitle"),
    })
}

/// Whether the converter wrote the GLB at `glb_path`: its JSON chunk holds
/// `asset.extras.towercab3d`, whatever the file is named or its header length says.
pub(crate) fn is_converted_glb(glb_path: &Path) -> bool {
    read_glb_extras(glb_path).is_some()
}

/// Logs that the GLB at `glb_path` was refused for `reason` and returns None for the caller.
fn refuse_glb(glb_path: &Path, reason: &str) -> Option<GlbExtras> {
    tracing::warn!(
        "[MSFSDetection] {}, reconverting: {}",
        reason,
        glb_path.display()
    );
    None
}

/// The JSON chunk length `declared` is read as, refused when it exceeds `MAX_GLB_JSON_BYTES` or
/// the `file_length`-byte file's bytes after its 20 header bytes.
pub(super) fn glb_json_length(declared: u32, file_length: u64) -> Result<usize, String> {
    let declared_usize = declared as usize;
    if declared_usize > MAX_GLB_JSON_BYTES {
        return Err(format!(
            "GLB JSON chunk length {} exceeds the {} byte limit",
            declared, MAX_GLB_JSON_BYTES
        ));
    }
    let available = file_length.saturating_sub(20);
    if declared_usize as u64 > available {
        return Err(format!(
            "GLB JSON chunk length {} exceeds the {} bytes after the header",
            declared, available
        ));
    }
    Ok(declared_usize)
}

/// The total length the GLB header declares (bytes 8..12), or None when it cannot be read
fn read_glb_declared_length(glb_path: &std::path::Path) -> Option<u64> {
    use std::io::Read;

    let mut file = fs::File::open(glb_path).ok()?;
    let mut header = [0u8; 12];
    file.read_exact(&mut header).ok()?;
    let declared = u32::from_le_bytes([header[8], header[9], header[10], header[11]]);
    Some(u64::from(declared))
}

/// Why a GLB fails the cache scan's check.
pub(crate) enum GlbDefect {
    /// The header could not be read
    Unreadable,
    /// The header declares a length other than the file's size
    LengthMismatch { declared: u64 },
}

/// The cache scan's check of a GLB of `file_size` bytes: a readable header declaring that size.
pub(crate) fn check_glb_length(glb_path: &Path, file_size: u64) -> Result<(), GlbDefect> {
    match read_glb_declared_length(glb_path) {
        None => Err(GlbDefect::Unreadable),
        Some(declared) if declared != file_size => Err(GlbDefect::LengthMismatch { declared }),
        Some(_) => Ok(()),
    }
}

/// Whether `glb_path` is a file the cache scan accepts: a `.glb` passing `check_glb_length`.
pub(crate) fn is_accepted_glb(glb_path: &Path) -> bool {
    let is_glb = glb_path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("glb"));
    let Ok(metadata) = fs::metadata(glb_path) else {
        return false;
    };
    is_glb && metadata.is_file() && check_glb_length(glb_path, metadata.len()).is_ok()
}
