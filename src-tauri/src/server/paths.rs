//! Keeps a path built from a request's text inside the folder it is served from.

use std::fs;
use std::path::{Component, PathBuf};

use axum::http::StatusCode;

use crate::scenery::is_missing_entry;

use super::{remote_error, READ_FILE_ERROR};

/// Why a path built from a request was refused.
#[derive(Debug)]
pub(super) enum ResolveError {
    /// The path leaves its root, could step out of it, or does not have the form the route accepts.
    Outside,
    /// The file system could not answer while the path was checked.
    Io(std::io::Error),
}

impl ResolveError {
    /// The response for this refusal: `outside` when the path is outside its root, else a 500
    /// with fixed text, the I/O error logged with `operation`.
    pub(super) fn into_response(
        self,
        outside: (StatusCode, String),
        operation: &str,
    ) -> (StatusCode, String) {
        match self {
            Self::Outside => outside,
            Self::Io(e) => remote_error(READ_FILE_ERROR, format!("{} failed: {}", operation, e)),
        }
    }
}

/// Joins an untrusted relative path from a request onto `root`, refusing any path that could leave it.
///
/// One leading `/` is ignored; after it, both `/` and `\` separate components, and every component
/// must be a plain name: not empty, not `.` or `..`, free of NUL and `:` (a drive prefix or an NTFS
/// stream), and a single `Component::Normal` on this platform. The target, or its deepest existing
/// ancestor when it does not exist yet, is canonicalised and must stay under the canonical root,
/// which refuses an escape through a symlink or junction; a dangling link is refused. A root that
/// does not exist holds nothing a link could lead out of, so the plain join is returned.
///
/// Args:
///     root: The folder the result must stay inside.
///     untrusted: A relative path taken from a request.
///
/// Returns:
///     The joined path (canonical when the target exists), `ResolveError::Outside` when the path is
///     refused, or `ResolveError::Io` when the file system could not be read.
pub(super) fn resolve_within(
    root: &std::path::Path,
    untrusted: &str,
) -> Result<PathBuf, ResolveError> {
    match root.canonicalize() {
        Ok(canonical_root) => resolve_within_canonical(root, &canonical_root, untrusted),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => join_plain_names(root, untrusted),
        Err(e) => Err(ResolveError::Io(e)),
    }
}

/// `resolve_within` for a root whose canonical form the caller already holds.
pub(super) fn resolve_within_canonical(
    root: &std::path::Path,
    canonical_root: &std::path::Path,
    untrusted: &str,
) -> Result<PathBuf, ResolveError> {
    let joined = join_plain_names(root, untrusted)?;
    match fs::symlink_metadata(&joined) {
        Ok(_) => {
            let canonical = canonicalize_existing(&joined)?;
            if canonical.starts_with(canonical_root) {
                Ok(canonical)
            } else {
                Err(ResolveError::Outside)
            }
        }
        Err(e) if is_missing_entry(&e) => {
            let existing = canonicalize_existing(deepest_existing_ancestor(&joined)?)?;
            if existing.starts_with(canonical_root) {
                Ok(joined)
            } else {
                Err(ResolveError::Outside)
            }
        }
        Err(e) => Err(ResolveError::Io(e)),
    }
}

/// Joins `untrusted` onto `root` component by component, refusing any component that is not a plain name.
fn join_plain_names(root: &std::path::Path, untrusted: &str) -> Result<PathBuf, ResolveError> {
    let relative = untrusted.strip_prefix('/').unwrap_or(untrusted);
    if relative.is_empty() {
        return Err(ResolveError::Outside);
    }

    let mut joined = root.to_path_buf();
    for segment in relative.split(['/', '\\']) {
        if !is_plain_name(segment) {
            return Err(ResolveError::Outside);
        }
        joined.push(segment);
    }
    Ok(joined)
}

/// Canonicalises a path whose entry exists; an entry whose target is missing (a dangling link) is
/// refused as `Outside`.
fn canonicalize_existing(path: &std::path::Path) -> Result<PathBuf, ResolveError> {
    path.canonicalize().map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => ResolveError::Outside,
        _ => ResolveError::Io(e),
    })
}

/// The nearest ancestor of `path` that exists as an entry (a link counts as one).
fn deepest_existing_ancestor(path: &std::path::Path) -> Result<&std::path::Path, ResolveError> {
    for ancestor in path.ancestors().skip(1) {
        match fs::symlink_metadata(ancestor) {
            Ok(_) => return Ok(ancestor),
            Err(e) if is_missing_entry(&e) => continue,
            Err(e) => return Err(ResolveError::Io(e)),
        }
    }
    Err(ResolveError::Outside)
}

/// Whether `segment` is one plain file or folder name that cannot step out of its parent.
///
/// Characters Windows refuses in a name (`< > " | ? *` and ASCII controls) are refused on every
/// platform, so such a request is answered as refused rather than as a file system error.
fn is_plain_name(segment: &str) -> bool {
    let has_reserved_char = segment
        .chars()
        .any(|c| c.is_ascii_control() || matches!(c, ':' | '<' | '>' | '"' | '|' | '?' | '*'));
    if segment.is_empty() || has_reserved_char {
        return false;
    }
    let mut components = std::path::Path::new(segment).components();
    matches!(
        (components.next(), components.next()),
        (Some(Component::Normal(_)), None)
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::server::test_support::{assert_inside, assert_refused, TempDir};

    #[test]
    fn msfs_path_stays_in_cache() {
        // axum's `Path` extractor percent-decodes, so `%2e%2e/%2e%2e/x` arrives as `../../x`.
        let cache = TempDir::new("msfs");
        for bad in ["../../x", "/../../x", "C:/Windows/win.ini"] {
            assert_refused(resolve_within(&cache.0, bad), bad);
        }
        assert_inside(resolve_within(&cache.0, "fsltl/model.glb"), &cache.0);
    }

    #[test]
    fn resolve_error_tells_outside_from_io() {
        let root = TempDir::new("resolve-error");
        assert_refused(resolve_within(&root.0, "../x"), "../x");

        // A NUL in the root cannot be handed to the OS, so checking it is an I/O error on every platform.
        let unreadable_root = root.0.join("bad\0root");
        let io = resolve_within(&unreadable_root, "x.json");
        assert!(matches!(io, Err(ResolveError::Io(_))), "got {:?}", io);

        let outside = (StatusCode::FORBIDDEN, "Access denied".to_string());
        assert_eq!(
            ResolveError::Outside
                .into_response(outside.clone(), "test")
                .0,
            StatusCode::FORBIDDEN
        );
        let io_error = ResolveError::Io(std::io::Error::other("disk gone"));
        assert_eq!(
            io_error.into_response(outside, "test").0,
            StatusCode::INTERNAL_SERVER_ERROR
        );
    }

    #[test]
    fn resolve_within_accepts_path_under_missing_root() {
        let parent = TempDir::new("missing-root");
        let root = parent.0.join("not-yet");
        assert_eq!(
            resolve_within(&root, "a/b.json").expect("plain path accepted"),
            root.join("a").join("b.json")
        );
        assert_refused(resolve_within(&root, "../b.json"), "../b.json");
    }

    #[cfg(windows)]
    #[test]
    fn resolve_within_refuses_missing_target_through_junction() {
        let root = TempDir::new("junction-root");
        let outside = TempDir::new("junction-outside");
        let link = root.0.join("link");
        let status = std::process::Command::new("cmd")
            .arg("/C")
            .arg("mklink")
            .arg("/J")
            .arg(&link)
            .arg(&outside.0)
            .status()
            .expect("run mklink");
        assert!(status.success(), "mklink /J failed: {}", status);

        for bad in ["link/new.json", "link/sub/new.json", "link"] {
            assert_refused(resolve_within(&root.0, bad), bad);
        }
        assert_inside(resolve_within(&root.0, "new.json"), &root.0);
    }

    #[cfg(windows)]
    #[test]
    fn resolve_within_refuses_dangling_junction() {
        let root = TempDir::new("dangling-root");
        let outside = TempDir::new("dangling-outside");
        let target = outside.0.join("gone");
        fs::create_dir(&target).expect("create junction target");
        let link = root.0.join("link");
        let status = std::process::Command::new("cmd")
            .arg("/C")
            .arg("mklink")
            .arg("/J")
            .arg(&link)
            .arg(&target)
            .status()
            .expect("run mklink");
        assert!(status.success(), "mklink /J failed: {}", status);
        fs::remove_dir(&target).expect("delete junction target");

        for bad in ["link/new.json", "link/sub/new.json", "link"] {
            assert_refused(resolve_within(&root.0, bad), bad);
        }
    }

    #[test]
    fn resolve_within_refuses_odd_components() {
        let root = TempDir::new("odd");
        for bad in ["", "/", "./x", "a//b", "a/./b", "a\0b", "file.txt:stream"] {
            assert_refused(resolve_within(&root.0, bad), bad);
        }
    }
}
