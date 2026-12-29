//! Serves the frontend's files from the dist folder.

use std::fs;
use std::path::PathBuf;
use std::sync::Arc;

use axum::{
    body::Body,
    extract::State,
    http::{header, HeaderValue, Response, StatusCode},
    response::IntoResponse,
};

use super::{ServerState, remote_error, READ_FILE_ERROR};
use super::paths::{ResolveError, resolve_within_canonical};

/// Serve static files from the dist folder
pub(super) async fn serve_static(
    State(state): State<Arc<ServerState>>,
    request: axum::extract::Request,
) -> impl IntoResponse {
    let path = request.uri().path();

    // A path that could leave dist is refused, never answered with the SPA's HTML
    let file_path = match resolve_static_path(&state.dist_path, path) {
        Ok(file_path) => file_path,
        Err(ResolveError::Outside) => {
            tracing::warn!("[Server] Refused static path outside dist: {}", path);
            return Err((StatusCode::NOT_FOUND, "Not found".to_string()));
        }
        Err(e) => {
            return Err(e.into_response(
                (StatusCode::NOT_FOUND, "Not found".to_string()),
                "Checking the static file path",
            ))
        }
    };

    // Debug: log what we're looking for
    tracing::info!(
        "[Server] Request: {} -> {:?} (exists: {})",
        path,
        file_path,
        file_path.exists()
    );

    // Try the exact path first
    if file_path.exists() && file_path.is_file() {
        return serve_file(&file_path).await;
    }

    // Check if this looks like a static asset request (has a file extension)
    // If so, don't serve index.html - return 404 instead
    let has_extension = file_path.extension().is_some_and(|ext| {
        // Common static asset extensions that should NOT fall back to index.html
        let ext = ext.to_string_lossy().to_lowercase();
        matches!(
            ext.as_str(),
            "js" | "mjs"
                | "css"
                | "json"
                | "png"
                | "jpg"
                | "jpeg"
                | "gif"
                | "svg"
                | "ico"
                | "woff"
                | "woff2"
                | "ttf"
                | "eot"
                | "map"
                | "glb"
                | "gltf"
                | "bin"
                | "wasm"
                | "mp3"
                | "ogg"
                | "webp"
                | "avif"
                | "ktx2"
        )
    });

    if has_extension {
        // Static asset not found - return 404, don't serve index.html
        tracing::info!("[Server] Static file not found: {}", path);
        return Err((StatusCode::NOT_FOUND, format!("File not found: {}", path)));
    }

    // For SPA routing, serve index.html for non-file paths (e.g., /settings, /about)
    let index_path = state.dist_path.join("index.html");
    if index_path.exists() {
        return serve_file(&index_path).await;
    }

    Err((StatusCode::NOT_FOUND, "Not found".to_string()))
}

/// Serve a single file with correct MIME type; 404 when it is no longer there
pub(super) async fn serve_file(path: &PathBuf) -> Result<Response<Body>, (StatusCode, String)> {
    let content = fs::read(path).map_err(|e| match e.kind() {
        std::io::ErrorKind::NotFound => (StatusCode::NOT_FOUND, "File not found".to_string()),
        _ => remote_error(READ_FILE_ERROR, format!("Failed to read {:?}: {}", path, e)),
    })?;

    let mime = mime_guess::from_path(path)
        .first_or_octet_stream()
        .to_string();

    let mut resp = Response::builder()
        .status(StatusCode::OK)
        .body(Body::from(content))
        .unwrap();

    resp.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_str(&mime)
            .unwrap_or(HeaderValue::from_static("application/octet-stream")),
    );

    // Cache static assets for better performance
    if mime.starts_with("image/")
        || mime.contains("javascript")
        || mime.contains("css")
        || mime.contains("font")
    {
        resp.headers_mut().insert(
            header::CACHE_CONTROL,
            HeaderValue::from_static("public, max-age=31536000, immutable"),
        );
    }

    Ok(resp)
}

/// Resolves a static-file URL path under the canonical dist folder; the root URL maps to `index.html`.
///
/// Empty segments between `/` are dropped, as a browser's `/foo/` or `/assets//app.js` mean the same
/// route or file without them; every remaining segment is checked by `resolve_within_canonical`.
fn resolve_static_path(
    canonical_dist: &std::path::Path,
    url_path: &str,
) -> Result<PathBuf, ResolveError> {
    let segments: Vec<&str> = url_path.split('/').filter(|s| !s.is_empty()).collect();
    let path = if segments.is_empty() {
        "index.html".to_string()
    } else {
        segments.join("/")
    };
    resolve_within_canonical(canonical_dist, canonical_dist, &path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::server::test_support::{TempDir, assert_inside, assert_refused};

    #[test]
    fn static_path_refuses_absolute_drive_path() {
        let dist = TempDir::new("static-abs");
        for bad in [
            "/C:/Users/x/global-settings.json",
            "C:/Users/x/global-settings.json",
        ] {
            assert_refused(resolve_static_path(&dist.canonical(), bad), bad);
        }
    }

    #[test]
    fn static_path_refuses_parent_segments() {
        let dist = TempDir::new("static-parent");
        for bad in ["/../x", "../x", "..\\x", "assets/../../x"] {
            assert_refused(resolve_static_path(&dist.canonical(), bad), bad);
        }
    }

    #[test]
    fn static_path_refuses_unc_and_drive_relative_paths() {
        let dist = TempDir::new("static-unc");
        for bad in ["/\\\\server\\share\\x", "\\\\server\\share\\x", "C:x"] {
            assert_refused(resolve_static_path(&dist.canonical(), bad), bad);
        }
    }

    #[test]
    fn static_path_keeps_existing_asset_inside_dist() {
        let dist = TempDir::new("static-asset");
        fs::create_dir_all(dist.0.join("assets")).unwrap();
        fs::write(dist.0.join("assets").join("app.js"), "x").unwrap();
        let resolved = resolve_static_path(&dist.canonical(), "/assets/app.js");
        assert!(resolved.as_ref().is_ok_and(|p| p.is_file()));
        assert_inside(resolved, &dist.canonical());
    }

    #[test]
    fn static_path_ignores_empty_segments() {
        let dist = TempDir::new("static-empty");
        fs::create_dir_all(dist.0.join("assets")).unwrap();
        fs::write(dist.0.join("assets").join("x.js"), "x").unwrap();

        // A trailing slash names the SPA route, which the handler answers with index.html.
        let route = resolve_static_path(&dist.canonical(), "/foo/").expect("route accepted");
        assert!(route.ends_with("foo"), "{:?}", route);

        let asset =
            resolve_static_path(&dist.canonical(), "/assets//x.js").expect("asset accepted");
        assert!(asset.is_file(), "{:?}", asset);
        assert_inside(Ok(asset), &dist.canonical());
    }

    #[test]
    fn static_path_refuses_names_windows_cannot_hold() {
        let dist = TempDir::new("static-invalid");
        for bad in ["/a*b", "/a|b", "/a?b", "/a<b", "/a>b", "/a\"b", "/a\u{1}b"] {
            assert_refused(resolve_static_path(&dist.canonical(), bad), bad);
        }
    }

    #[test]
    fn static_path_through_existing_file_is_not_an_io_error() {
        let dist = TempDir::new("static-through-file");
        fs::write(dist.0.join("index.html"), "x").unwrap();
        // The handler answers a missing path without an extension with the SPA index.
        let resolved = resolve_static_path(&dist.canonical(), "/index.html/x")
            .expect("path under a file is accepted as missing");
        assert!(!resolved.exists(), "{:?}", resolved);
    }

    #[test]
    fn static_path_maps_root_to_index() {
        let dist = TempDir::new("static-root");
        let resolved = resolve_static_path(&dist.canonical(), "/").expect("root accepted");
        assert!(resolved.ends_with("index.html"));
    }

    #[test]
    fn static_path_keeps_percent_encoding_literal() {
        // The fallback handler reads the raw URI path, which is never percent-decoded,
        // so `%2e%2e` is a literal folder name inside dist.
        let dist = TempDir::new("static-pct");
        assert_inside(
            resolve_static_path(&dist.canonical(), "/%2e%2e/x"),
            &dist.canonical(),
        );
    }
}
