//! Tests of reading GLB files and of the converted model cache.

use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use crate::msfs::cached::{find_cached_model_sync, scan_cache_dir_sync};
use crate::msfs::glb::{glb_json_length, read_glb_extras, GlbExtras, MAX_GLB_JSON_BYTES};
use crate::msfs::tests::{glb_with_extras, minimal_glb, write_converted, TempFolder};
use crate::normalize_path_string;

#[test]
fn scan_lists_truncated_glb_as_outdated() {
    let folder = TempFolder::new();
    let glb = minimal_glb(8, 64);
    let truncated = &glb[..glb.len() - 16];
    let path = folder.path().join("fsltl_truncated.glb");
    fs::write(&path, truncated).expect("write truncated GLB");
    let scanned = scan_cache_dir_sync(folder.path()).expect("scan cache folder");
    assert_eq!(scanned.len(), 1, "the truncated GLB must stay in the list");
    assert_eq!(scanned[0].model_key, None);
    assert_eq!(scanned[0].file_name, "fsltl_truncated.glb");
    assert_eq!(scanned[0].converter_version, None);
}

#[test]
fn scan_lists_empty_glb_as_outdated() {
    let folder = TempFolder::new();
    fs::write(folder.path().join("fsltl_empty.glb"), b"").expect("write empty GLB");
    let scanned = scan_cache_dir_sync(folder.path()).expect("scan cache folder");
    assert_eq!(scanned.len(), 1, "the empty GLB must stay in the list");
    assert_eq!(scanned[0].model_key, None);
    assert_eq!(scanned[0].file_name, "fsltl_empty.glb");
    assert_eq!(scanned[0].converter_version, None);
}

#[test]
fn scan_lists_intact_glb() {
    let folder = TempFolder::new();
    let path = folder.path().join("fsltl_intact.glb");
    fs::write(&path, minimal_glb(8, 64)).expect("write GLB");
    let scanned = scan_cache_dir_sync(folder.path()).expect("scan cache folder");
    assert_eq!(scanned.len(), 1);
    assert_eq!(scanned[0].model_key.as_deref(), Some("fsltl_T"));
    assert_eq!(scanned[0].converter_version, Some(8));
}

#[test]
fn scan_keys_a_glb_by_its_embedded_source_and_title() {
    let folder = TempFolder::new();
    let extras = serde_json::json!({
        "converterVersion": 9,
        "source": "fsltl",
        "liveryTitle": "Some Title",
    });
    fs::write(
        folder.path().join("fsltl_Some_Title-1a2b3c4d.glb"),
        glb_with_extras(&extras, 64),
    )
    .expect("write GLB");
    let scanned = scan_cache_dir_sync(folder.path()).expect("scan cache folder");
    assert_eq!(scanned.len(), 1);
    assert_eq!(scanned[0].model_key.as_deref(), Some("fsltl_Some Title"));
    assert_eq!(scanned[0].file_name, "fsltl_Some_Title-1a2b3c4d.glb");
    assert_eq!(scanned[0].converter_version, Some(9));
}

#[test]
fn scan_lists_a_glb_without_source_or_title_as_outdated() {
    let folder = TempFolder::new();
    let no_title = serde_json::json!({ "converterVersion": 9, "source": "fsltl" });
    let no_source = serde_json::json!({ "converterVersion": 9, "liveryTitle": "T" });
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
    let scanned = scan_cache_dir_sync(folder.path()).expect("scan cache folder");
    assert_eq!(scanned.len(), 2);
    for model in &scanned {
        assert_eq!(model.model_key, None, "{}", model.file_name);
        assert_eq!(model.converter_version, None, "{}", model.file_name);
    }
}

/// A folder holding a GLB of ours, another tool's GLB, a text file named `.glb` and a GLB of
/// ours whose header declares the wrong length.
fn mixed_cache_folder() -> (TempFolder, [PathBuf; 4]) {
    let folder = TempFolder::new();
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
    (folder, paths)
}

#[test]
fn clear_and_delete_leave_files_towercab_did_not_write() {
    let (folder, [ours, other, notes, cut]) = mixed_cache_folder();
    let text = |path: &Path| path.to_string_lossy().into_owned();

    let refusal =
        crate::files::delete_cache_file_sync(text(&other)).expect_err("another tool's GLB");
    assert!(refusal.contains(&text(&other)), "{refusal}");
    assert!(other.exists(), "the refused file must stay");
    crate::files::delete_cache_file_sync(text(&ours)).expect("delete our GLB");
    assert!(!ours.exists());

    fs::write(&ours, minimal_glb(8, 64)).expect("write GLB");
    crate::files::clear_cache_dir_sync(text(folder.path())).expect("clear the cache");
    let left = [&ours, &other, &notes, &cut].map(|path| path.exists());
    assert_eq!(left, [false, true, true, false]);
}

#[test]
fn scan_says_which_files_towercab_did_not_write() {
    let (folder, _) = mixed_cache_folder();
    let mut said: Vec<_> = scan_cache_dir_sync(folder.path())
        .expect("scan cache folder")
        .into_iter()
        .map(|model| (model.file_name, model.is_ours))
        .collect();
    said.sort();
    let wanted = [
        ("cut.glb", true),
        ("notes.glb", false),
        ("other.glb", false),
        ("ours.glb", true),
    ]
    .map(|(name, is_ours)| (name.to_string(), is_ours));
    assert_eq!(said, wanted);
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

#[test]
fn find_cached_model_returns_the_converted_glb_of_a_livery() {
    let folder = TempFolder::new();
    let path = write_converted(folder.path(), "aig", "Some Title", "Some Title");
    let found = find_cached_model_sync(folder.path(), "aig", "Some Title")
        .expect("the converted GLB is found");
    assert_eq!(found.path, normalize_path_string(&path));
    assert_eq!(found.model_key.as_deref(), Some("aig_Some Title"));
    assert_eq!(
        found.file_name,
        crate::conversion::output_file_name("aig", "Some Title")
    );
    assert_eq!(found.converter_version, Some(9));
}

#[test]
fn find_cached_model_is_none_for_a_missing_file() {
    let folder = TempFolder::new();
    assert!(find_cached_model_sync(folder.path(), "aig", "Some Title").is_none());
}

#[test]
fn find_cached_model_is_none_for_a_glb_the_scan_refuses() {
    let folder = TempFolder::new();
    let path = write_converted(folder.path(), "aig", "Some Title", "Some Title");
    let glb = fs::read(&path).expect("read GLB");
    fs::write(&path, &glb[..glb.len() - 16]).expect("truncate GLB");
    assert!(find_cached_model_sync(folder.path(), "aig", "Some Title").is_none());
}

#[test]
fn find_cached_model_is_none_when_the_embedded_title_differs() {
    let folder = TempFolder::new();
    write_converted(folder.path(), "aig", "Some Title", "Other Title");
    assert!(find_cached_model_sync(folder.path(), "aig", "Some Title").is_none());
}

#[test]
fn find_cached_model_is_none_for_a_source_other_than_fsltl_or_aig() {
    let folder = TempFolder::new();
    write_converted(folder.path(), "other", "Some Title", "Some Title");
    assert!(find_cached_model_sync(folder.path(), "other", "Some Title").is_none());
}

#[test]
fn scan_keeps_titles_sharing_their_first_80_characters_apart() {
    let folder = TempFolder::new();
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
    let scanned = scan_cache_dir_sync(folder.path()).expect("scan cache folder");
    let keys: BTreeSet<String> = scanned.iter().filter_map(|m| m.model_key.clone()).collect();
    let expected: BTreeSet<String> = titles.iter().map(|t| format!("aig_{t}")).collect();
    assert_eq!(keys, expected);
}
