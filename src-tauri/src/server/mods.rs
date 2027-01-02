//! Lists the installed mods and official scenery and serves their files.

use std::fs;
use std::path::{Path as FsPath, PathBuf};
use std::sync::Arc;

use axum::{
    body::Body,
    extract::{Path, State},
    http::{Response, StatusCode},
    response::IntoResponse,
    Json,
};
use serde::Serialize;

use crate::mods::{discover_all_mods, find_mods_root, DiscoveredMod, ManifestProblem};
use crate::scenery::{served_file, store_root, ServedFile, OFFICIAL_FOLDER};

use super::paths::{resolve_within, ResolveError};
use super::static_files::serve_file;
use super::{remote_error, ServerState, LIST_MODS_ERROR, READ_FILE_ERROR};

/// Mod directory info for API response
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct ModInfo {
    name: String,
    manifest: Option<serde_json::Value>,
}

/// A discovered mod as a remote client sees it: `path` is `mods/` and the folder's path under
/// the mods root (`/`-separated, case kept), and `id` is that lowercased. `problem` is a code, never a message, so
/// that it names no host path. For `official` scenery
/// `path` is `mods/.official/{ICAO}/{version}`, and `id` leaves out the version. The dev server's
/// `scripts/dev/mods.ts` sends the same shape without `official`, for the mods folder alone.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct RemoteDiscoveredMod {
    id: String,
    path: String,
    mod_type: String,
    problem: Option<ManifestProblem>,
    is_git_repo: bool,
    repo_name: Option<String>,
    official: bool,
}

/// The `/api/mods/discover` reply for `mods`: each mod with its path under the mods root in
/// place of the host path.
fn remote_discovered_mods(mods: Vec<DiscoveredMod>) -> Vec<RemoteDiscoveredMod> {
    mods.into_iter()
        .map(|found| RemoteDiscoveredMod {
            id: found.id,
            path: found.mods_path,
            mod_type: found.mod_type,
            problem: found.problem,
            is_git_repo: found.is_git_repo,
            repo_name: found.repo_name,
            official: found.official,
        })
        .collect()
}

/// GET /api/mods/discover - Recursively discover all mods (supports git repos)
pub(super) async fn discover_mods(
    State(state): State<Arc<ServerState>>,
) -> Result<Json<Vec<RemoteDiscoveredMod>>, (StatusCode, String)> {
    let mods = discover_all_mods(state.app_handle.clone())
        .map_err(|e| remote_error(LIST_MODS_ERROR, format!("Failed to discover mods: {}", e)))?;
    Ok(Json(remote_discovered_mods(mods)))
}

/// GET /api/mods/file/*path - Serve any file within the mods directory, or a file of official
/// scenery under `.official/`
/// Supports serving files from git repo subfolders
pub(super) async fn serve_any_mod_file(
    State(state): State<Arc<ServerState>>,
    Path(path): Path<String>,
) -> Result<Response<Body>, (StatusCode, String)> {
    let mods_root = find_mods_root(&state.app_handle);
    let file_path = any_mod_file_path(&mods_root, store_root(&state.app_handle), &path)?;
    serve_file(&file_path).await
}

/// Resolves the file `/api/mods/file/*path` serves: a path that starts with `.official`, in any
/// letter case, is looked up in the scenery store alone, any other in the mods folder alone.
///
/// Both answer 403 for a refused path, 404 when no file is there, and 500 when the file system
/// could not be read. A store without a known folder fails only the paths that need it.
fn any_mod_file_path(
    mods_root: &FsPath,
    store_root: tauri::Result<PathBuf>,
    path: &str,
) -> Result<PathBuf, (StatusCode, String)> {
    let Some(official) = official_path(path) else {
        return mod_file_path(mods_root, path);
    };
    let store_root = store_root.map_err(|e| {
        remote_error(
            READ_FILE_ERROR,
            format!("No folder for official scenery: {}", e),
        )
    })?;
    official_file_path(&store_root, official)
}

/// What follows `.official` and its separator, when that is the first component of `path`.
fn official_path(path: &str) -> Option<&str> {
    let path = path.strip_prefix('/').unwrap_or(path);
    let (first, rest) = path.split_once(['/', '\\']).unwrap_or((path, ""));
    first.eq_ignore_ascii_case(OFFICIAL_FOLDER).then_some(rest)
}

/// Resolves a file of official scenery, `path` being `{ICAO}/{version}/{file}`.
fn official_file_path(store_root: &FsPath, path: &str) -> Result<PathBuf, (StatusCode, String)> {
    let served = served_file(store_root, path).map_err(|e| {
        remote_error(
            READ_FILE_ERROR,
            format!("Failed to look up {:?} in the scenery store: {}", path, e),
        )
    })?;
    match served {
        ServedFile::Malformed => Err((StatusCode::FORBIDDEN, "Access denied".to_string())),
        ServedFile::Missing => Err((StatusCode::NOT_FOUND, "File not found".to_string())),
        ServedFile::Found { files, relative } => mod_file_path(&files, &relative),
    }
}

/// Resolves the file a mod-file route serves under `mods_root`, the mods folder or the scenery
/// store's files.
///
/// Returns 403 for a path outside that folder or, whatever name led there, in a folder
/// `.official` directly under it; 404 when no file is there, and 500 when the file system could
/// not be read.
fn mod_file_path(mods_root: &std::path::Path, path: &str) -> Result<PathBuf, (StatusCode, String)> {
    let refuse = |e: ResolveError| {
        e.into_response(
            (StatusCode::FORBIDDEN, "Access denied".to_string()),
            "Checking the mod file path",
        )
    };
    let file_path = resolve_within(mods_root, path).map_err(refuse)?;
    if !file_path.is_file() {
        return Err((StatusCode::NOT_FOUND, "File not found".to_string()));
    }
    if is_in_official_folder(mods_root, &file_path).map_err(refuse)? {
        return Err(refuse(ResolveError::Outside));
    }
    Ok(file_path)
}

/// Whether `file`, a canonical path, lies in a folder `.official` directly under `root`. The
/// canonical path also shows the names that Windows takes for that folder, such as `.official.`.
fn is_in_official_folder(root: &FsPath, file: &FsPath) -> Result<bool, ResolveError> {
    let root = root.canonicalize().map_err(ResolveError::Io)?;
    let first = file
        .strip_prefix(&root)
        .ok()
        .and_then(|path| path.components().next());
    Ok(first.is_some_and(|name| name.as_os_str().eq_ignore_ascii_case(OFFICIAL_FOLDER)))
}

/// GET /api/mods/aircraft - List aircraft mods with manifests
pub(super) async fn list_aircraft_mods(
    State(state): State<Arc<ServerState>>,
) -> Result<Json<Vec<ModInfo>>, (StatusCode, String)> {
    list_mods(&state, "aircraft").await
}

/// Common function to list mods of a given type
async fn list_mods(
    state: &ServerState,
    mod_type: &str,
) -> Result<Json<Vec<ModInfo>>, (StatusCode, String)> {
    let mods_root = find_mods_root(&state.app_handle);
    let mods_path = mods_root.join(mod_type);

    if !mods_path.exists() {
        return Ok(Json(Vec::new()));
    }

    let entries = fs::read_dir(&mods_path)
        .map_err(|e| remote_error(LIST_MODS_ERROR, format!("Failed to read mods: {}", e)))?;

    let mut mods = Vec::new();
    for entry in entries.filter_map(|e| e.ok()) {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }

        let name = match entry.file_name().into_string() {
            Ok(n) => n,
            Err(_) => continue,
        };

        // Try to read manifest
        let manifest_path = path.join("manifest.json");
        let manifest = if manifest_path.exists() {
            fs::read_to_string(&manifest_path)
                .ok()
                .and_then(|c| serde_json::from_str(&c).ok())
        } else {
            None
        };

        mods.push(ModInfo { name, manifest });
    }

    Ok(Json(mods))
}

/// GET /api/mods/aircraft/*path - Serve aircraft model file
pub(super) async fn serve_aircraft_mod(
    State(state): State<Arc<ServerState>>,
    Path(path): Path<String>,
) -> impl IntoResponse {
    serve_mod_file(&state, "aircraft", &path).await
}

/// Common function to serve mod files
async fn serve_mod_file(
    state: &ServerState,
    mod_type: &str,
    path: &str,
) -> Result<Response<Body>, (StatusCode, String)> {
    let mods_root = find_mods_root(&state.app_handle);
    let file_path = mod_file_path(&mods_root, &format!("{}/{}", mod_type, path))?;
    serve_file(&file_path).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::normalize_path_string;
    use crate::server::test_support::{entry_keys, key_set, TempDir};
    use crate::settings::host_path_walk::{assert_holds_no_host_path, HOST_PATHS};

    /// A mod as `discover_all_mods` finds it in `mods_root`, at `parts` under it.
    fn discovered_mod(
        mods_root: &std::path::Path,
        parts: &[&str],
        mod_type: &str,
    ) -> DiscoveredMod {
        let dir = parts
            .iter()
            .fold(mods_root.to_path_buf(), |dir, part| dir.join(part));
        let mods_path =
            crate::mods::mods_relative_path(&dir, mods_root).expect("mod is under the root");
        DiscoveredMod {
            path: normalize_path_string(&dir),
            id: mods_path.to_lowercase(),
            mods_path,
            mod_type: mod_type.to_string(),
            is_git_repo: false,
            repo_name: None,
            problem: None,
            official: false,
        }
    }

    #[test]
    fn remote_discovered_mods_hold_no_host_path() {
        for host in HOST_PATHS {
            let mods_root = PathBuf::from(host).join("mods");
            let mods = vec![
                discovered_mod(&mods_root, &["Aircraft", "B738"], "aircraft"),
                discovered_mod(&mods_root, &["towers", "KOAK", "KOAK"], "tower"),
                DiscoveredMod {
                    problem: Some(ManifestProblem::InvalidJson),
                    ..discovered_mod(&mods_root, &["scenery", "KSFO"], "unknown")
                },
            ];
            let reply = serde_json::to_value(remote_discovered_mods(mods)).expect("serialise");
            assert_holds_no_host_path(&reply);
            assert_eq!(
                entry_keys(&reply),
                key_set(&[
                    "id",
                    "path",
                    "modType",
                    "problem",
                    "isGitRepo",
                    "repoName",
                    "official"
                ]),
                "a new discover field needs a decision on whether a remote may see it"
            );
            assert_eq!(reply[0]["id"], "mods/aircraft/b738");
            assert_eq!(reply[0]["path"], "mods/Aircraft/B738");
            assert_eq!(reply[1]["id"], "mods/towers/koak/koak");
            assert_eq!(reply[1]["path"], "mods/towers/KOAK/KOAK");
            assert!(reply[1]["problem"].is_null());
            assert_eq!(reply[2]["problem"], "invalidJson");
        }
    }

    #[test]
    fn mod_list_entries_hold_only_name_and_manifest() {
        let entry = ModInfo {
            name: "B738".to_string(),
            manifest: Some(serde_json::json!({ "type": "aircraft" })),
        };
        let reply = serde_json::to_value(vec![entry]).expect("serialise");
        assert_holds_no_host_path(&reply);
        assert_eq!(entry_keys(&reply), key_set(&["name", "manifest"]));
    }

    #[test]
    fn mod_file_path_refuses_invalid_names_and_paths_through_files() {
        let mods = TempDir::new("mods-invalid");
        fs::create_dir_all(mods.0.join("towers").join("KSFO")).unwrap();
        fs::write(mods.0.join("towers").join("KSFO").join("model.glb"), "x").unwrap();

        for bad in ["towers/x*y", "towers/x|y", "towers/x?y"] {
            let refused = mod_file_path(&mods.0, bad).expect_err("refused");
            assert_eq!(refused.0, StatusCode::FORBIDDEN, "{:?}: {:?}", bad, refused);
        }
        let through_file = mod_file_path(&mods.0, "towers/KSFO/model.glb/x").expect_err("missing");
        assert_eq!(through_file.0, StatusCode::NOT_FOUND, "{:?}", through_file);
    }

    #[test]
    fn mod_file_path_refuses_parent_segments() {
        let mods = TempDir::new("mods-parent");
        let refused = mod_file_path(&mods.0, "towers/../../x.json").expect_err("refused");
        assert_eq!(refused.0, StatusCode::FORBIDDEN);
    }

    #[test]
    fn mod_file_path_serves_plain_file() {
        let mods = TempDir::new("mods-file");
        fs::create_dir_all(mods.0.join("towers").join("KSFO")).unwrap();
        fs::write(mods.0.join("towers").join("KSFO").join("model.glb"), "x").unwrap();
        let served = mod_file_path(&mods.0, "towers/KSFO/model.glb").expect("file served");
        assert!(served.is_file(), "{:?}", served);

        let missing = mod_file_path(&mods.0, "towers/KSFO/none.glb").expect_err("missing");
        assert_eq!(missing.0, StatusCode::NOT_FOUND);
    }

    /// Writes a file holding `text` at `path` under `root`.
    fn write_under(root: &FsPath, path: &str, text: &str) {
        let file = path
            .split('/')
            .fold(root.to_path_buf(), |dir, part| dir.join(part));
        fs::create_dir_all(file.parent().expect("file has a folder")).expect("create folder");
        fs::write(file, text).expect("write file");
    }

    /// A mods folder and a store, both holding KSFO version 1.3.0 as complete official scenery.
    struct OfficialFixture {
        dir: TempDir,
    }

    impl OfficialFixture {
        fn new(name: &str) -> Self {
            let dir = TempDir::new(name);
            for name in ["manifest.json", "tower.glb"] {
                write_under(&dir.0, &format!("mods/.official/KSFO/1.3.0/{name}"), "mods");
                write_under(&dir.0, &format!("store/files/KSFO/1.3.0/{name}"), "store");
            }
            Self { dir }
        }

        fn write_in_store(&self, path: &str) {
            write_under(&self.dir.0, &format!("store/{path}"), "store");
        }

        /// What `/api/mods/file/{path}` reads, or the refusal's status and text.
        fn get(&self, path: &str) -> Result<String, (StatusCode, String)> {
            let store = Ok(self.dir.0.join("store"));
            let file = any_mod_file_path(&self.dir.0.join("mods"), store, path)?;
            Ok(fs::read_to_string(file).expect("read the served file"))
        }

        fn assert_served_from_store(&self, path: &str) {
            assert_eq!(self.get(path).as_deref(), Ok("store"), "{path:?}");
        }

        fn assert_answer(&self, path: &str, status: StatusCode, text: &str) {
            assert_eq!(self.get(path), Err((status, text.to_string())), "{path:?}");
        }

        fn assert_denied(&self, path: &str) {
            self.assert_answer(path, StatusCode::FORBIDDEN, "Access denied");
        }

        fn assert_not_found(&self, path: &str) {
            self.assert_answer(path, StatusCode::NOT_FOUND, "File not found");
        }
    }

    #[test]
    fn official_route_refuses_list_and_part_files() {
        let fixture = OfficialFixture::new("official-list");
        for file in [
            "list.txt",
            "files/list.txt",
            "files/KSFO/1.3.0/list.txt",
            "files/KSFO/1.3.0/manifest.json.part",
            "files/KSFO/1.3.0/gates.glb.part",
            "files/KSFO/1.4.0/tower.glb",
        ] {
            fixture.write_in_store(file);
        }
        fixture.assert_served_from_store(".official/KSFO/1.3.0/manifest.json");
        for denied in [
            ".official/list.txt",
            ".official/../list.txt",
            ".official/KSFO/1.3.0/list.txt",
            ".official/KSFO/1.3.0/manifest.json.part",
            ".official/KSFO/1.3.0/gates.glb.part",
        ] {
            fixture.assert_denied(denied);
        }
        fixture.assert_not_found(".official/KSFO/1.4.0/tower.glb");
    }

    #[test]
    fn official_route_refuses_other_forms() {
        let fixture = OfficialFixture::new("official-forms");
        fixture.write_in_store("files/KSFO/1.3.0/sub/tower.glb");
        fixture.write_in_store("files/KSFO/01.3.0/manifest.json");
        fixture.write_in_store("files/KSFO/01.3.0/tower.glb");
        for served in [
            ".official/KSFO/1.3.0/tower.glb",
            "/.official/KSFO/1.3.0/tower.glb",
            ".OFFICIAL/KSFO/1.3.0/tower.glb",
        ] {
            fixture.assert_served_from_store(served);
        }
        for denied in [
            ".official",
            ".official/",
            ".official/KSFO",
            ".official/KSFO/1.3.0",
            ".official/KSFO/1.3.0/",
            ".official/KSFO/1.3.0/sub",
            ".official/KSFO/1.3.0/sub/tower.glb",
            ".official//KSFO/1.3.0/tower.glb",
            ".official/ksfo/1.3.0/tower.glb",
            ".official/KSFO/0/tower.glb",
            ".official/KSFO/3/tower.glb",
            ".official/KSFO/1.3/tower.glb",
            ".official/KSFO/v1.3.0/tower.glb",
            ".official/KSFO/01.3.0/tower.glb",
            ".official/KSFO/x/tower.glb",
            ".official/KSFO/1.3.0/Tower.glb",
            ".official/KSFO/1.3.0/..",
            ".official/KSFO/../KSFO/1.3.0/tower.glb",
            ".official/KSFO/1.3.0/sub\\tower.glb",
            ".official/KSFO/1.3.0%2Ftower.glb",
            ".official/KSFO/1.3.0/sub%2Ftower.glb",
            ".official\\KSFO\\1.3.0\\tower.glb",
        ] {
            fixture.assert_denied(denied);
        }
        for missing in [
            ".official/KSFO/1.3.0/gates.glb",
            ".official/KSFO/1.5.0/tower.glb",
            ".official/KLAX/1.3.0/tower.glb",
        ] {
            fixture.assert_not_found(missing);
        }
    }

    #[test]
    fn a_model_name_too_long_for_the_disk_is_not_found() {
        let fixture = OfficialFixture::new("official-long-name");
        fixture.assert_served_from_store(".official/KSFO/1.3.0/tower.glb");
        fixture.assert_not_found(&format!(".official/KSFO/1.3.0/{}.glb", "a".repeat(300)));
    }

    #[test]
    fn official_folder_in_mods_is_not_served() {
        let fixture = OfficialFixture::new("official-in-mods");
        for file in [
            ".official/KSFO/1.9.0/manifest.json",
            ".official/KSFO/1.9.0/tower.glb",
            ".officialx/KSFO/1.9.0/tower.glb",
            "x/.official/KSFO/1.9.0/tower.glb",
        ] {
            write_under(&fixture.dir.0, &format!("mods/{file}"), "mods");
        }
        for path in [".official", ".Official", ".OFFICIAL"] {
            fixture.assert_not_found(&format!("{path}/KSFO/1.9.0/tower.glb"));
        }
        for path in [".officialx", "x/.official"] {
            let served = fixture.get(&format!("{path}/KSFO/1.9.0/tower.glb"));
            assert_eq!(served.as_deref(), Ok("mods"), "{path:?}");
        }
        // Windows drops trailing dots and spaces from a name, so these name the same folder there.
        for path in [".official.", ".official "] {
            let refused = fixture.get(&format!("{path}/KSFO/1.9.0/tower.glb"));
            assert!(refused.is_err(), "{path:?} is served from the mods folder");
        }
    }

    #[test]
    fn an_older_complete_version_is_still_served() {
        let fixture = OfficialFixture::new("official-older");
        fixture.write_in_store("files/KSFO/1.4.0/manifest.json");
        fixture.write_in_store("files/KSFO/1.4.0/tower.glb");
        for version in ["1.3.0", "1.4.0"] {
            fixture.assert_served_from_store(&format!(".official/KSFO/{version}/tower.glb"));
        }
    }

    #[cfg(windows)]
    #[test]
    fn a_link_in_the_store_is_refused() {
        let fixture = OfficialFixture::new("official-link");
        let outside = fixture.dir.0.join("outside");
        for file in [
            "manifest.json",
            "tower.glb",
            "1.3.0/manifest.json",
            "1.3.0/tower.glb",
        ] {
            write_under(&outside, file, "outside");
        }
        let files = fixture.dir.0.join("store").join("files");
        for link in [
            files.join("KOAK"),
            files.join("KSFO").join("1.4.0"),
            files.join("KSFO").join("1.3.0").join("gates.glb"),
        ] {
            let status = std::process::Command::new("cmd")
                .args(["/C", "mklink", "/J"])
                .arg(&link)
                .arg(&outside)
                .status()
                .expect("run mklink");
            assert!(status.success(), "mklink /J failed: {}", status);
        }
        fixture.assert_served_from_store(".official/KSFO/1.3.0/tower.glb");
        for path in [
            "KOAK/1.3.0/tower.glb",
            "KSFO/1.4.0/tower.glb",
            "KSFO/1.3.0/gates.glb",
        ] {
            fixture.assert_not_found(&format!(".official/{path}"));
        }
    }

    #[tokio::test]
    async fn a_file_gone_before_the_read_is_not_found() {
        let dir = TempDir::new("gone");
        write_under(&dir.0, "model.glb", "x");
        let file = mod_file_path(&dir.0, "model.glb").expect("file is there");
        fs::remove_file(&file).expect("delete the file");
        let gone = serve_file(&file).await.expect_err("file is gone");
        assert_eq!(gone, (StatusCode::NOT_FOUND, "File not found".to_string()));
    }
}
