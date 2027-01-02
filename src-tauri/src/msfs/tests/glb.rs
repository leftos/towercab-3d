//! Tests of reading GLB files and of the converted model cache.

use std::collections::BTreeSet;
use std::fs;
use std::path::PathBuf;

use crate::model_cache::index::ModelCacheIndex;
use crate::msfs::glb::{glb_json_length, read_glb_extras, GlbExtras, MAX_GLB_JSON_BYTES};
use crate::msfs::tests::{glb_with_extras, minimal_glb, write_converted, TempFolder};
use crate::normalize_path_string;

/// An index that has scanned `folder` while it was empty, so that what is written next is listed as it
/// is and not swept.
fn scanned_empty(folder: &TempFolder) -> ModelCacheIndex {
    let index = ModelCacheIndex::default();
    index.list(folder.path()).expect("scan the empty folder");
    index
}

#[test]
fn scan_lists_truncated_glb_as_outdated() {
    let folder = TempFolder::new();
    let index = scanned_empty(&folder);
    let glb = minimal_glb(8, 64);
    let truncated = &glb[..glb.len() - 16];
    let path = folder.path().join("fsltl_truncated.glb");
    fs::write(&path, truncated).expect("write truncated GLB");
    let scanned = index.list(folder.path()).expect("scan cache folder");
    assert_eq!(scanned.len(), 1, "the truncated GLB must stay in the list");
    assert_eq!(scanned[0].model_key, None);
    assert_eq!(scanned[0].file_name, "fsltl_truncated.glb");
    assert_eq!(scanned[0].converter_version, None);
}

#[test]
fn scan_leaves_out_an_empty_glb() {
    let folder = TempFolder::new();
    fs::write(folder.path().join("fsltl_empty.glb"), b"").expect("write empty GLB");
    let scanned = ModelCacheIndex::default()
        .list(folder.path())
        .expect("scan cache folder");
    assert!(scanned.is_empty(), "nothing proves the file is ours");
}

#[test]
fn scan_lists_intact_glb() {
    let folder = TempFolder::new();
    let index = scanned_empty(&folder);
    let path = folder.path().join("fsltl_intact.glb");
    fs::write(&path, minimal_glb(8, 64)).expect("write GLB");
    let scanned = index.list(folder.path()).expect("scan cache folder");
    assert_eq!(scanned.len(), 1);
    assert_eq!(scanned[0].model_key.as_deref(), Some("fsltl_T"));
    assert_eq!(scanned[0].converter_version, Some(8));
}

#[test]
fn scan_keys_a_glb_by_its_embedded_source_and_title() {
    let folder = TempFolder::new();
    let index = scanned_empty(&folder);
    let extras = serde_json::json!({
        "converterVersion": 9,
        "source": "fsltl",
        "liveryTitle": "Some Title",
    });
    let name = crate::conversion::output_file_name("fsltl", "Some Title");
    fs::write(folder.path().join(&name), glb_with_extras(&extras, 64)).expect("write GLB");
    let scanned = index.list(folder.path()).expect("scan cache folder");
    assert_eq!(scanned.len(), 1);
    assert_eq!(scanned[0].model_key.as_deref(), Some("fsltl_Some Title"));
    assert_eq!(scanned[0].file_name, name);
    assert_eq!(scanned[0].converter_version, Some(9));
}

#[test]
fn scan_lists_a_glb_without_source_or_title_as_outdated() {
    let folder = TempFolder::new();
    let index = scanned_empty(&folder);
    let no_title = serde_json::json!({ "converterVersion": 8, "source": "fsltl" });
    let no_source = serde_json::json!({ "converterVersion": 8, "liveryTitle": "T" });
    fs::write(
        folder.path().join("fsltl_A.glb"),
        glb_with_extras(&no_title, 64),
    )
    .expect("write GLB");
    fs::write(
        folder.path().join("fsltl_B.glb"),
        glb_with_extras(&no_source, 64),
    )
    .expect("write GLB");
    let scanned = index.list(folder.path()).expect("scan cache folder");
    assert_eq!(scanned.len(), 2);
    for model in &scanned {
        assert_eq!(model.model_key, None, "{}", model.file_name);
        assert_eq!(model.converter_version, None, "{}", model.file_name);
    }
}

/// A folder holding a GLB of ours, another tool's GLB, a text file named `.glb` and a GLB of
/// ours whose header declares the wrong length.
fn mixed_cache_folder() -> (ModelCacheIndex, TempFolder, [PathBuf; 4]) {
    let folder = TempFolder::new();
    let index = scanned_empty(&folder);
    let paths =
        ["ours.glb", "other.glb", "notes.glb", "cut.glb"].map(|name| folder.path().join(name));
    let ours = minimal_glb(8, 64);
    let foreign = String::from_utf8_lossy(&ours).replace("towercab3d", "otherTool1");
    let contents = [
        ours.clone(),
        foreign.into_bytes(),
        b"shopping list".to_vec(),
        ours[..ours.len() - 16].to_vec(),
    ];
    for (path, content) in paths.iter().zip(contents) {
        fs::write(path, content).expect("write cache file");
    }
    (index, folder, paths)
}

#[test]
fn clear_leaves_files_towercab_did_not_write() {
    let (index, folder, [ours, other, notes, cut]) = mixed_cache_folder();

    index.clear(folder.path(), || ()).expect("clear the cache");
    let left = [&ours, &other, &notes, &cut].map(|path| path.exists());
    assert_eq!(left, [false, true, true, false]);
}

#[test]
fn scan_lists_only_files_towercab_wrote() {
    let (index, folder, _) = mixed_cache_folder();
    let mut listed: Vec<_> = index
        .list(folder.path())
        .expect("scan cache folder")
        .into_iter()
        .map(|model| model.file_name)
        .collect();
    listed.sort();
    assert_eq!(listed, ["cut.glb", "ours.glb"]);
}

#[tokio::test]
async fn a_conversion_for_the_host_answers_the_path_and_size_of_its_file() {
    use crate::conversion::test_support::{request, FakeExit, FakeRunner, TempDir};

    let dir = TempDir::new("host-size");
    let (runner, mut control) = FakeRunner::new();
    let owner = crate::conversion::ConversionOwner::new(
        runner,
        std::sync::Arc::default(),
        crate::conversion::test_support::any_folder(),
    );
    let wanted = request(&dir.0, "Sized");
    let path = dir.0.join(wanted.output_file_name());
    let finish = async {
        let exit = FakeExit {
            success: true,
            write_glb: true,
        };
        let spawned = control.next_spawn().await;
        spawned.finish.send(exit).expect("waiting");
    };
    let (result, ()) = tokio::join!(
        crate::msfs::convert_for_host(&owner, wanted, "FSLTL_B738_ZZZZ", || async {
            panic!("the folder was looked up again")
        }),
        finish
    );

    assert!(result.success, "{:?}", result.error);
    assert_eq!(result.output_path, Some(normalize_path_string(&path)));
    let size = fs::metadata(&path).expect("the converted file").len();
    assert_eq!(result.file_size, Some(size));
}

#[test]
fn read_glb_extras_reads_a_json_chunk_over_one_megabyte() {
    let folder = TempFolder::new();
    let extras = serde_json::json!({
        "converterVersion": 9,
        "source": "fsltl",
        "liveryTitle": "T",
        "padding": "x".repeat(1_200_000),
    });
    let glb = glb_with_extras(&extras, 64);
    let json_length = u32::from_le_bytes([glb[12], glb[13], glb[14], glb[15]]);
    assert!(json_length > 1024 * 1024, "{json_length}");
    let path = folder.path().join("fsltl_large.glb");
    fs::write(&path, glb).expect("write GLB");
    assert_eq!(
        read_glb_extras(&path),
        Some(GlbExtras {
            converter_version: Some(9),
            source: Some("fsltl".to_string()),
            livery_title: Some("T".to_string()),
            folder_name: None,
        })
    );
}

#[test]
fn read_glb_extras_refuses_a_declared_json_length_of_u32_max() {
    let folder = TempFolder::new();
    let mut glb = minimal_glb(9, 64);
    glb[12..16].copy_from_slice(&u32::MAX.to_le_bytes());
    let path = folder.path().join("fsltl_huge_json.glb");
    fs::write(&path, glb).expect("write GLB");
    assert_eq!(read_glb_extras(&path), None);
}

#[test]
fn read_glb_extras_refuses_a_json_length_past_the_end_of_the_file() {
    let folder = TempFolder::new();
    let glb = minimal_glb(9, 64);
    let json_length = u32::from_le_bytes([glb[12], glb[13], glb[14], glb[15]]);
    let mut cut = glb[..20 + json_length as usize].to_vec();
    cut[12..16].copy_from_slice(&(json_length + 1).to_le_bytes());
    let path = folder.path().join("fsltl_cut_json.glb");
    fs::write(&path, cut).expect("write GLB");
    assert_eq!(read_glb_extras(&path), None);
}

#[test]
fn glb_json_length_accepts_exactly_the_ceiling_when_the_file_holds_it() {
    let ceiling = u32::try_from(MAX_GLB_JSON_BYTES).expect("ceiling fits u32");
    assert_eq!(
        glb_json_length(ceiling, 20 + u64::from(ceiling)),
        Ok(MAX_GLB_JSON_BYTES)
    );
}

#[test]
fn glb_json_length_refuses_one_byte_over_the_ceiling_in_a_file_that_holds_it() {
    let over = u32::try_from(MAX_GLB_JSON_BYTES + 1).expect("fits u32");
    assert!(glb_json_length(over, 20 + u64::from(over)).is_err());
}

#[test]
fn glb_json_length_accepts_exactly_the_bytes_after_the_header() {
    assert_eq!(glb_json_length(100, 120), Ok(100));
}

#[test]
fn glb_json_length_refuses_one_byte_past_the_bytes_after_the_header() {
    assert!(glb_json_length(101, 120).is_err());
}

#[test]
fn glb_json_length_refuses_a_file_shorter_than_its_header() {
    assert!(glb_json_length(1, 19).is_err());
}

#[test]
fn glb_json_length_refuses_u32_max_in_a_file_that_holds_it() {
    assert!(glb_json_length(u32::MAX, 20 + u64::from(u32::MAX)).is_err());
}

/// What `index` finds of `source` livery `title` in `folder`.
fn find(
    index: &ModelCacheIndex,
    folder: &TempFolder,
    source: &str,
    title: &str,
) -> Option<crate::msfs::CachedGlbInfo> {
    index
        .find(folder.path(), source, title)
        .expect("the folder can be read")
}

#[test]
fn find_converted_model_returns_the_converted_glb_of_a_livery() {
    let folder = TempFolder::new();
    let index = scanned_empty(&folder);
    let path = write_converted(folder.path(), "aig", "Some Title", "Some Title");
    let found = find(&index, &folder, "aig", "Some Title").expect("the converted GLB is found");
    assert_eq!(found.path, normalize_path_string(&path));
    assert_eq!(found.model_key.as_deref(), Some("aig_Some Title"));
    assert_eq!(
        found.file_name,
        crate::conversion::output_file_name("aig", "Some Title")
    );
    assert_eq!(found.converter_version, Some(9));
}

#[test]
fn find_converted_model_is_none_for_a_missing_file() {
    let folder = TempFolder::new();
    let index = scanned_empty(&folder);
    assert!(find(&index, &folder, "aig", "Some Title").is_none());
}

#[test]
fn find_converted_model_is_none_for_a_glb_the_scan_refuses() {
    let folder = TempFolder::new();
    let index = scanned_empty(&folder);
    let path = write_converted(folder.path(), "aig", "Some Title", "Some Title");
    let glb = fs::read(&path).expect("read GLB");
    fs::write(&path, &glb[..glb.len() - 16]).expect("truncate GLB");
    assert!(find(&index, &folder, "aig", "Some Title").is_none());
}

#[test]
fn find_converted_model_is_none_when_the_embedded_title_differs() {
    let folder = TempFolder::new();
    let index = scanned_empty(&folder);
    write_converted(folder.path(), "aig", "Some Title", "Other Title");
    assert!(find(&index, &folder, "aig", "Some Title").is_none());
}

#[test]
fn find_converted_model_is_none_for_a_source_other_than_fsltl_or_aig() {
    let folder = TempFolder::new();
    let index = scanned_empty(&folder);
    write_converted(folder.path(), "other", "Some Title", "Some Title");
    assert!(find(&index, &folder, "other", "Some Title").is_none());
}

#[test]
fn scan_keeps_titles_sharing_their_first_80_characters_apart() {
    let folder = TempFolder::new();
    let index = scanned_empty(&folder);
    let titles = [
        format!("{}x", "A".repeat(120)),
        format!("{}y", "A".repeat(120)),
    ];
    for title in &titles {
        let extras = serde_json::json!({
            "converterVersion": 9,
            "source": "aig",
            "liveryTitle": title,
        });
        let name = crate::conversion::output_file_name("aig", title);
        fs::write(folder.path().join(name), glb_with_extras(&extras, 64)).expect("write GLB");
    }
    let scanned = index.list(folder.path()).expect("scan cache folder");
    let keys: BTreeSet<String> = scanned.iter().filter_map(|m| m.model_key.clone()).collect();
    let expected: BTreeSet<String> = titles.iter().map(|t| format!("aig_{t}")).collect();
    assert_eq!(keys, expected);
}
