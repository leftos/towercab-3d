//! Reading aircraft.cfg: its liveries, type and model entries.

use std::fs;

/// Livery info from aircraft.cfg FLTSIM section
#[derive(Debug, Clone)]
pub(super) struct AircraftCfgLivery {
    pub(super) title: String,
    pub(super) texture_folder: String,
    pub(super) icao_airline: Option<String>,
    pub(super) atc_id: Option<String>, // Aircraft registration (e.g., "N100VE") for private aircraft matching
    /// Lower-case `model=` value of this entry (e.g., "200"): `Some("")` for an empty `model=` (the
    /// plain `model` folder), `None` only when the entry has no `model` key
    pub(super) model_folder: Option<String>,
}

/// All parsed data from aircraft.cfg in a single read
/// This avoids reading the file multiple times per folder
#[derive(Debug, Clone, Default)]
pub(super) struct ParsedAircraftCfg {
    /// ICAO type designator from [General] section (e.g., "CRJ2")
    pub(super) icao_type: Option<String>,
    /// First non-empty `model=` value of any [fltsim] section (e.g., "200"), for entries naming none
    pub(super) model_folder: Option<String>,
    /// Base container from [VARIATION] section (e.g., "..\FSLTL_B77LF")
    /// This is used by FSLTL to specify a different base model folder
    pub(super) base_container: Option<String>,
    /// All liveries from [fltsim] sections
    pub(super) liveries: Vec<AircraftCfgLivery>,
    /// Whether an aircraft.cfg exists but its content could not be read
    pub(super) unreadable: bool,
    /// Whether the folder has no aircraft.cfg
    pub(super) missing: bool,
}

/// Read a cfg file as decoded text; None when it does not exist, Err when it cannot be read
pub(super) fn read_cfg_file(path: &std::path::Path) -> std::io::Result<Option<String>> {
    match fs::read(path) {
        Ok(bytes) => Ok(Some(decode_cfg_bytes(&bytes))),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    }
}

/// Parse aircraft.cfg once and extract all needed information
pub(super) fn parse_aircraft_cfg_unified(aircraft_dir: &std::path::Path) -> ParsedAircraftCfg {
    let cfg_path = aircraft_dir.join("aircraft.cfg");
    let content = match read_cfg_file(&cfg_path) {
        Ok(Some(content)) => content,
        Ok(None) => {
            return ParsedAircraftCfg {
                missing: true,
                ..Default::default()
            }
        }
        Err(e) => {
            tracing::warn!("[MSFSDetection] Cannot read {}: {}", cfg_path.display(), e);
            return ParsedAircraftCfg {
                unreadable: true,
                ..Default::default()
            };
        }
    };

    parse_aircraft_cfg_str(&content)
}

/// Windows-1252 code points of bytes 0x80-0x9F; the five bytes it leaves undefined map to U+FFFD
const WINDOWS_1252_HIGH: [char; 32] = [
    '\u{20AC}', '\u{FFFD}', '\u{201A}', '\u{0192}', '\u{201E}', '\u{2026}', '\u{2020}', '\u{2021}',
    '\u{02C6}', '\u{2030}', '\u{0160}', '\u{2039}', '\u{0152}', '\u{FFFD}', '\u{017D}', '\u{FFFD}',
    '\u{FFFD}', '\u{2018}', '\u{2019}', '\u{201C}', '\u{201D}', '\u{2022}', '\u{2013}', '\u{2014}',
    '\u{02DC}', '\u{2122}', '\u{0161}', '\u{203A}', '\u{0153}', '\u{FFFD}', '\u{017E}', '\u{0178}',
];

/// Decode a cfg file: UTF-8 (a leading BOM dropped) when the bytes are valid UTF-8, else Windows-1252
pub(super) fn decode_cfg_bytes(bytes: &[u8]) -> String {
    let bytes = bytes.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(bytes);
    match std::str::from_utf8(bytes) {
        Ok(text) => text.to_string(),
        Err(_) => bytes
            .iter()
            .map(|&byte| match byte {
                0x80..=0x9F => WINDOWS_1252_HIGH[usize::from(byte - 0x80)],
                _ => char::from(byte),
            })
            .collect(),
    }
}

/// The aircraft.cfg sections whose keys are read
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CfgSection {
    General,
    Variation,
    Fltsim,
    Other,
}

impl CfgSection {
    /// The section a trimmed `[...]` header line opens
    fn from_header(header: &str) -> Self {
        match header.to_lowercase().as_str() {
            "[general]" => Self::General,
            "[variation]" => Self::Variation,
            lower if lower.starts_with("[fltsim") => Self::Fltsim,
            _ => Self::Other,
        }
    }
}

/// The keys of an [fltsim] section read so far
#[derive(Debug, Default)]
struct PendingLivery {
    title: Option<String>,
    texture: Option<String>,
    icao_airline: Option<String>,
    atc_id: Option<String>,
    model: Option<String>,
}

impl PendingLivery {
    /// Take the value of `line`, whose lower-case key is `key`; the first non-empty model value is
    /// also kept in `first_named`
    fn set_key(&mut self, key: &str, line: &str, first_named: &mut Option<String>) {
        match key {
            "title" => replace_if_some(&mut self.title, extract_cfg_value_inline(line)),
            "texture" => replace_if_some(&mut self.texture, extract_cfg_value_inline(line)),
            "icao_airline" => replace_if_some(&mut self.icao_airline, extract_upper_value(line)),
            "atc_id" => replace_if_some(&mut self.atc_id, extract_upper_value(line)),
            "model" => self.model = Some(read_model_value(line, first_named)),
            _ => {}
        }
    }

    /// The livery of a completed section, None without a title; the texture folder is empty when the
    /// section names none (FSLTL generic liveries)
    fn finish(self) -> Option<AircraftCfgLivery> {
        Some(AircraftCfgLivery {
            title: self.title?,
            texture_folder: self.texture.unwrap_or_default(),
            icao_airline: self.icao_airline,
            atc_id: self.atc_id,
            model_folder: self.model,
        })
    }
}

/// Overwrite `target` only with a value, so an empty cfg entry keeps the earlier one
fn replace_if_some(target: &mut Option<String>, value: Option<String>) {
    if value.is_some() {
        *target = value;
    }
}

/// The upper-case value of a cfg line, None when it is empty
fn extract_upper_value(line: &str) -> Option<String> {
    extract_cfg_value_inline(line).map(|value| value.to_uppercase())
}

/// Parse aircraft.cfg text once and extract all needed information
pub(super) fn parse_aircraft_cfg_str(content: &str) -> ParsedAircraftCfg {
    let mut result = ParsedAircraftCfg::default();
    let mut section = CfgSection::Other;
    let mut pending: Option<PendingLivery> = None;

    for line in content.lines() {
        let trimmed = line.trim();

        if trimmed.starts_with('[') {
            result
                .liveries
                .extend(pending.take().and_then(PendingLivery::finish));
            section = CfgSection::from_header(trimmed);
            pending = (section == CfgSection::Fltsim).then(PendingLivery::default);
            continue;
        }

        // Keys match exactly: `atc_id_enable` is not `atc_id`, `texture.0` is not `texture`
        let Some((key, _)) = trimmed.split_once('=') else {
            continue;
        };
        let key = key.trim().to_ascii_lowercase();

        if let Some(livery) = pending.as_mut() {
            livery.set_key(&key, trimmed, &mut result.model_folder);
            continue;
        }
        match (section, key.as_str()) {
            (CfgSection::General, "icao_type_designator") => {
                replace_if_some(&mut result.icao_type, extract_upper_value(trimmed));
            }
            // The raw value (e.g., "..\FSLTL_B77LF")
            (CfgSection::Variation, "base_container") => {
                replace_if_some(
                    &mut result.base_container,
                    extract_cfg_value_inline(trimmed),
                );
            }
            _ => {}
        }
    }

    result
        .liveries
        .extend(pending.and_then(PendingLivery::finish));
    result
}

/// The lower-case value of an [fltsim] `model=` line, empty for `model=` or `model=""` (the plain
/// `model` folder); the first non-empty value is also kept in `first_named`
fn read_model_value(line: &str, first_named: &mut Option<String>) -> String {
    let model = extract_cfg_value_inline(line)
        .unwrap_or_default()
        .to_lowercase();
    if !model.is_empty() {
        first_named.get_or_insert_with(|| model.clone());
    }
    model
}

/// Extract value from cfg line (inline version to avoid function call overhead)
#[inline]
pub(super) fn extract_cfg_value_inline(line: &str) -> Option<String> {
    let eq_pos = line.find('=')?;
    let mut value = line[eq_pos + 1..].trim();
    if let Some(semi_pos) = value.find(';') {
        value = &value[..semi_pos];
    }
    let value = value.trim().trim_matches('"').trim();
    if value.is_empty() {
        None
    } else {
        Some(value.to_string())
    }
}

// =============================================================================
// AIRCRAFT.CFG PARSING
// =============================================================================

/// Parse aircraft.cfg to extract the title field from first FLTSIM section
/// Returns the title from [FLTSIM.0] section, or None if not found
pub(super) fn parse_aircraft_cfg_title(aircraft_dir: &std::path::Path) -> Option<String> {
    let cfg_path = aircraft_dir.join("aircraft.cfg");
    if !cfg_path.exists() {
        return None;
    }

    let bytes = fs::read(&cfg_path).ok()?;
    let content = decode_cfg_bytes(&bytes);

    // Look for title = "..." in the [FLTSIM.0] section
    let mut in_fltsim_section = false;
    for line in content.lines() {
        let trimmed = line.trim();

        // Check for section headers
        if trimmed.starts_with('[') {
            in_fltsim_section = trimmed.to_uppercase().starts_with("[FLTSIM");
            continue;
        }

        // Look for title in FLTSIM section
        if in_fltsim_section && trimmed.to_lowercase().starts_with("title") {
            // Parse: title = "FSLTL_FAIB_B738_American" ; comment
            if let Some(eq_pos) = trimmed.find('=') {
                let value_part = trimmed[eq_pos + 1..].trim();
                // Remove quotes and everything after semicolon (comment)
                let value = value_part
                    .split(';')
                    .next()
                    .unwrap_or("")
                    .trim()
                    .trim_matches('"')
                    .trim();
                if !value.is_empty() {
                    return Some(value.to_string());
                }
            }
        }
    }

    None
}
