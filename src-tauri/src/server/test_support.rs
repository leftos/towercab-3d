//! Helpers shared by the tests of the server's modules.

use std::fs;
use std::path::PathBuf;

use super::paths::ResolveError;

/// Every key the objects of the JSON array `entries` hold.
pub(super) fn entry_keys(entries: &serde_json::Value) -> std::collections::BTreeSet<String> {
    let entries = entries.as_array().expect("entries are an array");
    assert!(!entries.is_empty(), "no entries to check");
    entries
        .iter()
        .flat_map(|entry| entry.as_object().expect("entry is an object").keys())
        .cloned()
        .collect()
}

pub(super) fn key_set(keys: &[&str]) -> std::collections::BTreeSet<String> {
    keys.iter().map(|key| key.to_string()).collect()
}

/// A WebSocket upgrade request for `path` with the given `Host` and `Origin`.
pub(super) fn upgrade_request(path: &str, host: &str, origin: &str) -> String {
    format!(
        "GET {path} HTTP/1.1\r\nHost: {host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\
         Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\
         Origin: {origin}\r\n\r\n"
    )
}

/// A fresh, empty folder under the system temp folder, removed when dropped.
pub(super) struct TempDir(pub(super) PathBuf);

impl TempDir {
    pub(super) fn new(name: &str) -> Self {
        let dir =
            std::env::temp_dir().join(format!("tc3d-server-{}-{}", name, std::process::id()));
        if dir.exists() {
            fs::remove_dir_all(&dir).expect("clear stale temp dir");
        }
        fs::create_dir_all(&dir).expect("create temp dir");
        Self(dir)
    }

    /// The folder's canonical path, as the server state holds the dist folder.
    pub(super) fn canonical(&self) -> PathBuf {
        self.0.canonicalize().expect("canonicalise temp dir")
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        if let Err(e) = fs::remove_dir_all(&self.0) {
            eprintln!("failed to remove temp dir {:?}: {}", self.0, e);
        }
    }
}

/// Asserts `resolved` was accepted and names a path under `root`, canonically when it exists.
pub(super) fn assert_inside(resolved: Result<PathBuf, ResolveError>, root: &std::path::Path) {
    let resolved = resolved.expect("path should be accepted");
    let inside = match resolved.canonicalize() {
        Ok(canonical) => canonical.starts_with(root.canonicalize().expect("canonicalise root")),
        Err(_) => resolved.starts_with(root),
    };
    assert!(inside, "{:?} is not inside {:?}", resolved, root);
}

/// Asserts `resolved` was refused as outside its root, naming `input` on failure.
pub(super) fn assert_refused(resolved: Result<PathBuf, ResolveError>, input: &str) {
    assert!(
        matches!(resolved, Err(ResolveError::Outside)),
        "{:?} should be refused, got {:?}",
        input,
        resolved
    );
}
