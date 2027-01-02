//! Tests of which glTF and texture folders a livery gets.

use std::fs;
use std::path::PathBuf;

use crate::msfs::SourceModelInfo;
use crate::msfs::listing::list_models_unified;
use crate::msfs::resolve::{closest_candidate, ModelCandidate};
use crate::msfs::source::{AIG_SOURCE, FSLTL_SOURCE};
use crate::msfs::tests::{
    paint, aig_config, airplanes, crj_fixture, has_component, model_named, write_fixture, TempFolder,
};
use crate::normalize_path_string;

#[test]
fn test_fsltl_indexing_end_to_end() {
    // Test that FSLTL_BCS3_ZZZZ is properly indexed with correct model_name
    let base_path =
        PathBuf::from(r"X:\Games\MSFlightSimPackages2024\Community\fsltl-traffic-base");
    if !base_path.exists() {
        tracing::info!("Skipping test - FSLTL base path not found");
        return;
    }

    let config = FSLTL_SOURCE;

    let models = list_models_unified(&base_path, &config, None, "");

    // Find FSLTL_BCS3_ZZZZ
    let bcs3_zzzz = models.iter().find(|m| m.model_name == "FSLTL_BCS3_ZZZZ");
    assert!(
        bcs3_zzzz.is_some(),
        "Should find FSLTL_BCS3_ZZZZ in indexed models"
    );

    let model = bcs3_zzzz.unwrap();
    tracing::info!("Found model:");
    tracing::info!("  model_name: {}", model.model_name);
    tracing::info!("  folder_name: {}", model.folder_name);
    tracing::info!("  aircraft_folder_path: {}", model.aircraft_folder_path);
    tracing::info!("  texture_dirs: {} directories", model.texture_dirs.len());
    for td in &model.texture_dirs {
        let path = PathBuf::from(td);
        tracing::info!("    - {}", path.file_name().unwrap().to_string_lossy());
    }

    assert_eq!(model.model_name, "FSLTL_BCS3_ZZZZ");
    assert!(model.aircraft_folder_path.contains("FSLTL_BCS3"));
    assert!(
        !model.texture_dirs.is_empty(),
        "Should have texture directories"
    );
}

#[test]
fn test_aig_shared_model_crj200_via_unified_indexing() {
    // Test that CRJ-200 (livery-only folder with model=200) finds a valid GLTF
    // from any folder with the same ICAO type (CRJ2) that has a model.200 folder
    let base_path =
        PathBuf::from(r"X:\Games\MSFlightSimPackages2024\Community\aig-aitraffic-oci");
    if !base_path.exists() {
        println!("Skipping test - AIG path not found");
        return;
    }

    let config = AIG_SOURCE;

    let models = list_models_unified(&base_path, &config, None, "");

    // Find the SkyWest Charter CRJ-200 model
    let crj200_model = models
        .iter()
        .find(|m| m.model_name.contains("SkyWest Charter") && m.model_name.contains("CRJ-200"));
    assert!(
        crj200_model.is_some(),
        "Should find SkyWest Charter CRJ-200 in indexed models"
    );

    let model = crj200_model.unwrap();
    println!("Found CRJ-200 model:");
    println!("  model_name: {}", model.model_name);
    println!("  folder_name: {}", model.folder_name);
    println!("  gltf_path: {}", model.gltf_path);

    // Verify the GLTF path contains model.200 folder (shared model reference)
    assert!(
        model.gltf_path.contains("model.200")
            || model.gltf_path.to_lowercase().contains("model.200"),
        "GLTF should be in a model.200 folder, got: {}",
        model.gltf_path
    );

    // Verify the file actually exists
    assert!(
        PathBuf::from(&model.gltf_path).exists(),
        "GLTF file should exist at: {}",
        model.gltf_path
    );
}

#[test]
fn livery_texture_dirs_exclude_sibling_liveries() {
    let tmp = TempFolder::new();
    let aircraft = airplanes(tmp.path()).join("AIGAIM_T_B738");
    write_fixture(
        &aircraft.join("aircraft.cfg"),
        "[General]\nicao_type_designator=B738\n\
         [fltsim.0]\ntitle=T American\ntexture=AAL\n\
         [fltsim.1]\ntitle=T Alaska\ntexture=ASA\n",
    );
    write_fixture(&aircraft.join("model").join("B738_LOD0.gltf"), "");
    for dir in ["texture.AAL", "texture.ASA", "oci.texture_B738"] {
        paint(&aircraft, dir);
    }

    let models = list_models_unified(tmp.path(), &aig_config(), None, "");

    for (title, own, other) in [
        ("T American", "texture.AAL", "texture.ASA"),
        ("T Alaska", "texture.ASA", "texture.AAL"),
    ] {
        let dirs = &model_named(&models, title).texture_dirs;
        assert!(
            dirs[0].ends_with(own),
            "{title}: own folder first, got {dirs:?}"
        );
        assert!(
            dirs.iter().any(|d| d.ends_with("oci.texture_B738")),
            "{title}: oci folder kept, got {dirs:?}"
        );
        assert!(
            !dirs.iter().any(|d| d.ends_with(other)),
            "{title}: sibling livery leaked, got {dirs:?}"
        );
    }
}

#[test]
fn livery_texture_dirs_exclude_base_model_texture_folders() {
    let tmp = TempFolder::new();
    let base = airplanes(tmp.path()).join("AIGAIM_T_A320");
    write_fixture(
        &base.join("aircraft.cfg"),
        "[General]\nicao_type_designator=A320\n[fltsim.0]\ntitle=T Base Livery\ntexture=AAA\n",
    );
    write_fixture(&base.join("model").join("A320_LOD0.gltf"), "");
    paint(&base, "texture.AAA");
    let livery_only = airplanes(tmp.path()).join("AIGAIM_T_A320X");
    write_fixture(
        &livery_only.join("aircraft.cfg"),
        "[General]\nicao_type_designator=A320\n[fltsim.0]\ntitle=T Other Livery\ntexture=BBB\n",
    );
    paint(&livery_only, "texture.BBB");

    let models = list_models_unified(tmp.path(), &aig_config(), None, "");

    let livery = model_named(&models, "T Other Livery");
    assert!(
        has_component(&livery.gltf_path, "AIGAIM_T_A320"),
        "borrows the base model, got {}",
        livery.gltf_path
    );
    assert!(
        livery.texture_dirs[0].ends_with("texture.BBB"),
        "own folder first, got {:?}",
        livery.texture_dirs
    );
    assert!(
        !livery
            .texture_dirs
            .iter()
            .any(|d| d.ends_with("texture.AAA")),
        "base model's livery folder leaked, got {:?}",
        livery.texture_dirs
    );
}

#[test]
fn texture_cfg_fallback_retried_from_aircraft_folder() {
    let tmp = TempFolder::new();
    let aircraft = airplanes(tmp.path()).join("AIGAIM_T_SU95");
    write_fixture(
        &aircraft.join("aircraft.cfg"),
        "[General]\nicao_type_designator=SU95\n[fltsim.0]\ntitle=T Red Wings\ntexture=A\n",
    );
    write_fixture(&aircraft.join("model").join("SU95_LOD0.gltf"), "");
    write_fixture(
        &aircraft.join("texture.A").join("texture.cfg"),
        "[fltsim]\nfallback.1=..\\..\\..\\texture\n",
    );
    paint(&aircraft, "texture.A");
    write_fixture(&tmp.path().join("Texture").join("file.dds"), "");

    let models = list_models_unified(tmp.path(), &aig_config(), None, "");

    let dirs = &model_named(&models, "T Red Wings").texture_dirs;
    let package_texture = normalize_path_string(&tmp.path().join("Texture")).to_lowercase();
    assert!(
        dirs.iter().any(|d| d.to_lowercase() == package_texture),
        "expected {package_texture} in {dirs:?}"
    );
}

#[test]
fn aircraft_cfg_windows_1252_texture_name_finds_its_folder() {
    let tmp = TempFolder::new();
    let aircraft = airplanes(tmp.path()).join("AIGAIM_T_ATR42");
    let mut cfg =
        b"[General]\nicao_type_designator=AT45\n[fltsim.0]\ntitle=T Coast Guard\ntexture=GCI "
            .to_vec();
    cfg.extend_from_slice(b"\x96 Guardia\n");
    fs::create_dir_all(&aircraft).expect("create aircraft folder");
    fs::write(aircraft.join("aircraft.cfg"), cfg).expect("write aircraft.cfg");
    write_fixture(&aircraft.join("model").join("AT45_LOD0.gltf"), "");
    for dir in ["texture.AAA", "texture.GCI \u{2013} Guardia"] {
        paint(&aircraft, dir);
    }

    let models = list_models_unified(tmp.path(), &aig_config(), None, "");

    let dirs = &model_named(&models, "T Coast Guard").texture_dirs;
    assert!(
        dirs[0].ends_with("texture.GCI \u{2013} Guardia"),
        "own folder first, got {dirs:?}"
    );
}

#[test]
fn test_aig_crj200_indexing_with_shared_model() {
    for challenger_first in [true, false] {
        let tmp = TempFolder::new();
        crj_fixture(tmp.path(), challenger_first);

        let models = list_models_unified(tmp.path(), &aig_config(), None, "");

        let crj200 = model_named(&models, "SkyWest Charter CRJ-200");
        assert!(
            crj200.gltf_path.contains("AIGAIM_T_CRJ-100")
                && crj200.gltf_path.contains("model.200"),
            "challenger_first={challenger_first}: expected CRJ-100's model.200, got {}",
            crj200.gltf_path
        );
    }
}

#[test]
fn per_livery_model_entry_picks_its_own_gltf() {
    let tmp = TempFolder::new();
    let aircraft = airplanes(tmp.path()).join("AIGAIM_T_E170");
    write_fixture(
        &aircraft.join("aircraft.cfg"),
        "[General]\nicao_type_designator=E170\n\
         [fltsim.0]\ntitle=T Two Hundred\ntexture=TWO\nmodel=200\n\
         [fltsim.1]\ntitle=T One Hundred\ntexture=ONE\nmodel=100\n",
    );
    write_fixture(&aircraft.join("model.100").join("E170_100_LOD0.gltf"), "");
    write_fixture(&aircraft.join("model.200").join("E170_200_LOD0.gltf"), "");

    paint(&aircraft, "texture.TWO");
    paint(&aircraft, "texture.ONE");

    let models = list_models_unified(tmp.path(), &aig_config(), None, "");

    assert!(model_named(&models, "T Two Hundred")
        .gltf_path
        .contains("model.200"));
    assert!(model_named(&models, "T One Hundred")
        .gltf_path
        .contains("model.100"));
}

#[test]
fn empty_model_entry_uses_plain_model_folder() {
    let tmp = TempFolder::new();
    let aircraft = airplanes(tmp.path()).join("AIGAIM_T_E190");
    write_fixture(
        &aircraft.join("aircraft.cfg"),
        "[General]\nicao_type_designator=E190\n\
         [fltsim.0]\ntitle=T Plain\ntexture=PLN\nmodel=\"\"\n\
         [fltsim.1]\ntitle=T Dome\ntexture=DOM\nmodel=dome\n",
    );
    write_fixture(&aircraft.join("model").join("E190_LOD0.gltf"), "");
    write_fixture(&aircraft.join("model.dome").join("E190_Dome_LOD0.gltf"), "");

    paint(&aircraft, "texture.PLN");
    paint(&aircraft, "texture.DOM");

    let models = list_models_unified(tmp.path(), &aig_config(), None, "");

    let plain = &model_named(&models, "T Plain").gltf_path;
    assert!(
        has_component(plain, "model"),
        "model=\"\" uses the plain model folder, got {plain}"
    );
    let dome = &model_named(&models, "T Dome").gltf_path;
    assert!(
        has_component(dome, "model.dome"),
        "model=dome uses model.dome, got {dome}"
    );
}

#[test]
fn cargo_named_model_is_the_liverys_model() {
    let tmp = TempFolder::new();
    let aircraft = airplanes(tmp.path()).join("AIGAIM_T_C208");
    write_fixture(
        &aircraft.join("aircraft.cfg"),
        "[General]\nicao_type_designator=C208\n[fltsim.0]\ntitle=T Pod\ntexture=POD\nmodel=cp\n",
    );
    write_fixture(&aircraft.join("model").join("C208_LOD0.gltf"), "");
    write_fixture(&aircraft.join("model.cp").join("T Cargo Pod_LOD0.gltf"), "");
    for dir in ["texture.POD", "texture"] {
        paint(&aircraft, dir);
    }

    let models = list_models_unified(tmp.path(), &aig_config(), None, "");

    let pod = model_named(&models, "T Pod");
    assert!(
        has_component(&pod.gltf_path, "model.cp"),
        "model=cp uses the glTF in model.cp, got {}",
        pod.gltf_path
    );
    for dir in ["texture.POD", "texture"] {
        assert!(
            pod.texture_dirs.iter().any(|d| has_component(d, dir)),
            "expected {dir} in {:?}",
            pod.texture_dirs
        );
    }
}

#[test]
fn own_model_folder_resolves_its_model_cfg_first() {
    let tmp = TempFolder::new();
    let aircraft = airplanes(tmp.path()).join("AIGAIM_T_C208");
    write_fixture(
        &aircraft.join("aircraft.cfg"),
        "[General]\nicao_type_designator=C208\n[fltsim.0]\ntitle=T Pod\ntexture=POD\nmodel=cp\n",
    );
    write_fixture(&aircraft.join("model").join("C208_LOD0.gltf"), "");
    write_fixture(
        &aircraft.join("model.cp").join("model.cfg"),
        "[models]\nnormal=..\\pod\\Pod.xml\n",
    );
    write_fixture(
        &aircraft.join("pod").join("Pod.xml"),
        "<ModelInfo><LODS><LOD minSize=\"0\" ModelFile=\"Pod_LOD0.gltf\"/></LODS></ModelInfo>",
    );
    write_fixture(&aircraft.join("pod").join("Pod_LOD0.gltf"), "");
    for dir in ["texture.POD", "texture.OTHER"] {
        paint(&aircraft, dir);
    }

    let models = list_models_unified(tmp.path(), &aig_config(), None, "");

    let pod = model_named(&models, "T Pod");
    let gltf = &pod.gltf_path;
    assert!(
        has_component(gltf, "pod") && gltf.ends_with("Pod_LOD0.gltf"),
        "model.cp's model.cfg target expected, got {gltf}"
    );
    let dirs = &pod.texture_dirs;
    assert!(
        !dirs.iter().any(|d| d.ends_with("texture.OTHER")),
        "another livery's folder leaked: {dirs:?}"
    );
    assert_eq!(
        dirs.iter().filter(|d| d.ends_with("texture.POD")).count(),
        1,
        "own folder listed once: {dirs:?}"
    );
}

#[test]
fn index_paths_model_cfg_missing_xml_resolves_lexically() {
    let tmp = TempFolder::new();
    let aircraft = airplanes(tmp.path()).join("AIGAIM_T_C208");
    write_fixture(
        &aircraft.join("aircraft.cfg"),
        "[General]\nicao_type_designator=C208\n[fltsim.0]\ntitle=T Pod\ntexture=POD\nmodel=cp\n",
    );
    write_fixture(
        &aircraft.join("model.cp").join("model.cfg"),
        "[models]\nnormal=..\\pod\\Pod.xml\n",
    );
    write_fixture(&aircraft.join("pod").join("Pod_LOD0.gltf"), "");

    paint(&aircraft, "texture.POD");

    let models = list_models_unified(tmp.path(), &aig_config(), None, "");

    let expected = normalize_path_string(&aircraft.join("pod").join("Pod_LOD0.gltf"));
    assert_eq!(model_named(&models, "T Pod").gltf_path, expected);
}

#[cfg(windows)]
#[test]
fn index_paths_model_cfg_keeps_cfg_case_on_windows() {
    let tmp = TempFolder::new();
    let aircraft = airplanes(tmp.path()).join("AIGAIM_T_C208");
    write_fixture(
        &aircraft.join("aircraft.cfg"),
        "[General]\nicao_type_designator=C208\n[fltsim.0]\ntitle=T Pod\ntexture=POD\nmodel=cp\n",
    );
    write_fixture(
        &aircraft.join("model.cp").join("model.cfg"),
        "[models]\nnormal=..\\POD\\Pod.xml\n",
    );
    write_fixture(
        &aircraft.join("pod").join("Pod.xml"),
        "<ModelInfo><LODS><LOD minSize=\"0\" ModelFile=\"Pod_LOD0.gltf\"/></LODS></ModelInfo>",
    );
    write_fixture(&aircraft.join("pod").join("Pod_LOD0.gltf"), "");

    paint(&aircraft, "texture.POD");

    let models = list_models_unified(tmp.path(), &aig_config(), None, "");

    let expected = normalize_path_string(&aircraft.join("POD").join("Pod_LOD0.gltf"));
    assert_eq!(model_named(&models, "T Pod").gltf_path, expected);
}

#[cfg(windows)]
#[test]
fn index_paths_base_container_keeps_cfg_case_on_windows() {
    let tmp = TempFolder::new();
    let owner = airplanes(tmp.path()).join("AIGAIM_T_B738");
    write_fixture(
        &owner.join("aircraft.cfg"),
        "[General]\nicao_type_designator=B738\n[fltsim.0]\ntitle=T Owner\ntexture=TX\n",
    );
    write_fixture(&owner.join("model").join("B738_LOD0.gltf"), "");
    fs::create_dir_all(owner.join("texture.BASE")).expect("create owner texture folder");
    let follower = airplanes(tmp.path()).join("AIGAIM_T_A321");
    write_fixture(
        &follower.join("aircraft.cfg"),
        "[General]\nicao_type_designator=A321\n[VARIATION]\nbase_container=..\\aigaim_t_b738\n\
         [fltsim.0]\ntitle=T Follower\ntexture=TX\n",
    );

    paint(&follower, "texture.TX");

    let models = list_models_unified(tmp.path(), &aig_config(), None, "");

    let expected = normalize_path_string(
        &airplanes(tmp.path())
            .join("aigaim_t_b738")
            .join("texture.BASE"),
    );
    let model = model_named(&models, "T Follower");
    assert!(
        model.texture_dirs.contains(&expected),
        "base_container texture folders keep the cfg's spelling, expected {expected}, got {:?}",
        model.texture_dirs
    );
}

#[test]
fn index_paths_model_cfg_fallback_takes_first_by_lowercased_name() {
    let tmp = TempFolder::new();
    let aircraft = airplanes(tmp.path()).join("AIGAIM_T_C208");
    write_fixture(
        &aircraft.join("aircraft.cfg"),
        "[General]\nicao_type_designator=C208\n[fltsim.0]\ntitle=T Pod\ntexture=POD\nmodel=cp\n",
    );
    write_fixture(
        &aircraft.join("model.cp").join("model.cfg"),
        "[models]\nnormal=..\\pod\\Pod.xml\n",
    );
    write_fixture(&aircraft.join("pod").join("Pod_a.gltf"), "");
    write_fixture(&aircraft.join("pod").join("Pod__.gltf"), "");

    paint(&aircraft, "texture.POD");

    let models = list_models_unified(tmp.path(), &aig_config(), None, "");

    let expected = normalize_path_string(&aircraft.join("pod").join("Pod__.gltf"));
    assert_eq!(model_named(&models, "T Pod").gltf_path, expected);
}

#[test]
fn index_paths_model_dir_lod_tie_takes_first_by_lowercased_name() {
    let tmp = TempFolder::new();
    let aircraft = airplanes(tmp.path()).join("AIGAIM_T_C208");
    write_fixture(
        &aircraft.join("aircraft.cfg"),
        "[General]\nicao_type_designator=C208\n[fltsim.0]\ntitle=T Tie\ntexture=TX\n",
    );
    write_fixture(&aircraft.join("model").join("C208A_LOD0.gltf"), "");
    write_fixture(&aircraft.join("model").join("C208_LOD0.gltf"), "");

    paint(&aircraft, "texture.TX");

    let models = list_models_unified(tmp.path(), &aig_config(), None, "");

    let expected = normalize_path_string(&aircraft.join("model").join("C208_LOD0.gltf"));
    assert_eq!(model_named(&models, "T Tie").gltf_path, expected);
}

#[cfg(windows)]
#[test]
fn index_paths_model_cfg_absolute_xml_path() {
    let tmp = TempFolder::new();
    let aircraft = airplanes(tmp.path()).join("AIGAIM_T_C208");
    let xml_path = tmp.path().join("shared").join("Pod.xml");
    write_fixture(
        &aircraft.join("aircraft.cfg"),
        "[General]\nicao_type_designator=C208\n[fltsim.0]\ntitle=T Pod\ntexture=POD\nmodel=cp\n",
    );
    write_fixture(
        &aircraft.join("model.cp").join("model.cfg"),
        &format!("[models]\nnormal={}\n", xml_path.display()),
    );
    write_fixture(
        &xml_path,
        "<ModelInfo><LODS><LOD minSize=\"0\" ModelFile=\"Pod_LOD0.gltf\"/></LODS></ModelInfo>",
    );
    write_fixture(&xml_path.with_file_name("Pod_LOD0.gltf"), "");

    paint(&aircraft, "texture.POD");

    let models = list_models_unified(tmp.path(), &aig_config(), None, "");

    let expected = normalize_path_string(&xml_path.with_file_name("Pod_LOD0.gltf"));
    assert_eq!(model_named(&models, "T Pod").gltf_path, expected);
}

/// Three GLF4 folders, each with a livery folder and an oci folder. G350 has no model and borrows
/// G400's (the closest base by name), whose plain `texture` folder it falls back to; G450's oci
/// holds the shared image.
fn gulfstream_fixture(package: &std::path::Path) -> SourceModelInfo {
    for own in ["G350", "G400", "G450"] {
        let dir = airplanes(package).join(format!("AIGAIM_T_{own}"));
        write_fixture(
            &dir.join("aircraft.cfg"),
            &format!("[General]\nicao_type_designator=GLF4\n[fltsim.0]\ntitle=T {own}\ntexture={own}\n"),
        );
        if own != "G350" {
            write_fixture(&dir.join("model").join(format!("{own}_LOD0.gltf")), "");
        }
        paint(&dir, &format!("texture.{own}"));
        fs::create_dir_all(dir.join(format!("oci.texture_{own}"))).expect("create oci folder");
    }
    fs::create_dir_all(airplanes(package).join("AIGAIM_T_G400").join("texture"))
        .expect("create base texture folder");
    write_fixture(
        &airplanes(package)
            .join("AIGAIM_T_G450")
            .join("oci.texture_G450")
            .join("AIGIV_B.PNG.DDS"),
        "",
    );
    let models = list_models_unified(package, &aig_config(), None, "");
    model_named(&models, "T G350").clone()
}

#[test]
fn same_type_sibling_oci_is_last_resort() {
    let tmp = TempFolder::new();
    let livery = gulfstream_fixture(tmp.path());

    let own_folder =
        normalize_path_string(&airplanes(tmp.path()).join("AIGAIM_T_G350")).to_lowercase();
    let base_texture =
        normalize_path_string(&airplanes(tmp.path()).join("AIGAIM_T_G400").join("texture"));
    let dirs = &livery.texture_dirs;
    let sibling_oci = dirs.iter().position(|d| d.ends_with("oci.texture_G450"));
    let last_own = dirs
        .iter()
        .rposition(|d| d.to_lowercase().starts_with(&own_folder));
    let base = dirs
        .iter()
        .position(|d| d.eq_ignore_ascii_case(&base_texture));
    assert!(sibling_oci.is_some(), "sibling oci expected in {dirs:?}");
    assert!(
        base.is_some(),
        "base model's texture folder expected in {dirs:?}"
    );
    assert!(
        sibling_oci > last_own,
        "sibling oci must come after the livery's own dirs: {dirs:?}"
    );
    assert!(
        sibling_oci > base,
        "sibling oci must come after the base model's dirs: {dirs:?}"
    );
}

#[test]
fn same_type_sibling_livery_folders_not_included() {
    let tmp = TempFolder::new();
    let livery = gulfstream_fixture(tmp.path());

    assert!(
        !livery
            .texture_dirs
            .iter()
            .any(|d| d.ends_with("texture.G400") || d.ends_with("texture.G450")),
        "sibling livery folder leaked: {:?}",
        livery.texture_dirs
    );
}

#[test]
fn closest_candidate_ties_go_to_smallest_name() {
    let candidate = |name: &str| ModelCandidate {
        folder_name: name.to_string(),
        gltf_path: format!("{name}.gltf"),
        texture_dirs: Vec::new(),
    };
    // (candidate names, livery folder, expected pick, why)
    let cases = [
        (
            ["FSLTL_B738F", "FSLTL_B738"],
            "FSLTL_B738_AAL",
            "FSLTL_B738",
            "equal prefix: smallest name",
        ),
        (
            ["FSLTL_B738F", "FSLTL_B738"],
            "FSLTL_B738F_FDX",
            "FSLTL_B738F",
            "longest prefix wins",
        ),
        (
            ["FSLTL_A332", "FSLTL_a332F"],
            "FSLTL_A332_AAL",
            "FSLTL_A332",
            "mixed case: smallest name",
        ),
        (
            ["FSLTL_a332", "FSLTL_A332F"],
            "FSLTL_A332_AAL",
            "FSLTL_a332",
            "names compared lower-case",
        ),
    ];
    for (names, folder, expected, why) in cases {
        for reversed in [false, true] {
            let mut candidates: Vec<ModelCandidate> =
                names.iter().map(|name| candidate(name)).collect();
            if reversed {
                candidates.reverse();
            }

            let picked = closest_candidate(&candidates, folder).map(|c| c.folder_name.clone());

            assert_eq!(
                picked.as_deref(),
                Some(expected),
                "{why} ({folder}, reversed={reversed})"
            );
        }
    }
}
