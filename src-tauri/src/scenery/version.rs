//! The version of an airport's scenery: three numbers, compared as numbers.

use std::fmt;
use std::str::FromStr;

use serde::{Deserialize, Serialize};

/// A version such as `1.10.0`: exactly three numbers of up to four digits, without leading zeros.
///
/// Every version has one spelling, so its text is safe as a folder name, a tag and a part of an
/// address. Newer is higher, by the numbers from left to right.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(try_from = "String", into = "String")]
pub struct SceneryVersion {
    major: u16,
    minor: u16,
    patch: u16,
}

impl SceneryVersion {
    /// The version of a copy that a developer puts in the store by hand. No list may name it.
    pub(super) const DEV_COPY: Self = Self {
        major: 0,
        minor: 0,
        patch: 0,
    };
}

/// One to four ASCII digits, without a leading zero.
fn parse_number(text: &str) -> Option<u16> {
    let is_plain = (1..=4).contains(&text.len())
        && text.bytes().all(|byte| byte.is_ascii_digit())
        && (text == "0" || !text.starts_with('0'));
    is_plain.then(|| text.parse().ok()).flatten()
}

impl FromStr for SceneryVersion {
    type Err = String;

    fn from_str(text: &str) -> Result<Self, String> {
        let numbers: Option<Vec<u16>> = text.split('.').map(parse_number).collect();
        match numbers.as_deref() {
            Some(&[major, minor, patch]) => Ok(Self {
                major,
                minor,
                patch,
            }),
            _ => Err(format!("{text:?} is not a version of three numbers")),
        }
    }
}

impl fmt::Display for SceneryVersion {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}.{}.{}", self.major, self.minor, self.patch)
    }
}

impl TryFrom<String> for SceneryVersion {
    type Error = String;

    fn try_from(text: String) -> Result<Self, String> {
        text.parse()
    }
}

impl From<SceneryVersion> for String {
    fn from(version: SceneryVersion) -> Self {
        version.to_string()
    }
}
