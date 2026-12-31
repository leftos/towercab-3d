//! Tests of config file parsing, paths and glTF choice by name.

use std::fs;
#[cfg(windows)]
use std::path::Path;
use std::path::PathBuf;

use crate::msfs::aircraft_cfg::{
    decode_cfg_bytes, parse_aircraft_cfg_str, parse_aircraft_cfg_unified,
};
#[cfg(windows)]
use crate::msfs::fs_paths::join_reference;
use crate::msfs::fs_paths::{collect_texture_dirs, same_folder};
use crate::msfs::gltf::find_gltf_in_model_dir;
use crate::msfs::tests::{airplanes, canonical, has_component, write_fixture, TempFolder};
use crate::msfs::textures::{texture_cfg_fallbacks, texture_dirs_with_fallbacks};
use crate::normalize_path_string;

#[test]
fn cfg_atc_id_is_not_overwritten_by_atc_id_enable_or_color() {
    let cfg = "[fltsim.0]\ntitle=Private One\ntexture=PRIV1\natc_id = \"\"\natc_id_enable = 1\n\
               atc_id_color = 0xFF000000\n\
               [fltsim.1]\ntitle=Private Two\ntexture=PRIV2\natc_id = \"N100VE\"\natc_id_enable = 1\n";
    let parsed = parse_aircraft_cfg_str(cfg);
    assert_eq!(parsed.liveries.len(), 2);
    assert_eq!(parsed.liveries[0].atc_id, None);
    assert_eq!(parsed.liveries[1].atc_id.as_deref(), Some("N100VE"));
}

#[test]
fn cfg_spaced_model_key_sets_model_folder() {
    let spaced =
        "[fltsim.0]\ntitle=FSLTL_A20N_AIC\ntexture=AIC\nmodel = \"AIC\" ; model folder\n";
    let unspaced = "[fltsim.0]\ntitle=FSLTL_A20N_AIC\ntexture=AIC\nmodel=\"AIC\"\n";
    assert_eq!(
        parse_aircraft_cfg_str(spaced).model_folder,
        Some("aic".to_string())
    );
    assert_eq!(
        parse_aircraft_cfg_str(unspaced).model_folder,
        Some("aic".to_string())
    );
}

#[test]
fn cfg_texture_dot_keys_are_not_texture() {
    // `texture.0` comes last, so reading it as `texture` would replace REAL
    let cfg = "[fltsim.0]\ntitle=Tex\ntexture=REAL\ntexture.0 = x\n";
    let parsed = parse_aircraft_cfg_str(cfg);
    assert_eq!(parsed.liveries.len(), 1);
    assert_eq!(parsed.liveries[0].texture_folder, "REAL");
}

#[test]
fn cfg_livery_without_a_title_is_dropped() {
    let cfg = "[fltsim.0]\ntexture=ONE\natc_id=N1\n\
               [fltsim.1]\ntitle=Named\n\
               [fltsim.2]\ntitle=\ntexture=THREE\nmodel=300\n\
               [general]\ntitle=Not A Livery\n\
               [fltsim.3]\ntexture=FOUR\n";
    let parsed = parse_aircraft_cfg_str(cfg);
    assert_eq!(parsed.liveries.len(), 1);
    let livery = &parsed.liveries[0];
    assert_eq!(livery.title, "Named");
    assert_eq!(livery.texture_folder, "", "no texture key");
    assert_eq!(livery.atc_id, None, "nothing carries over from fltsim.0");
    assert_eq!(livery.model_folder, None, "no model key");
    assert_eq!(parsed.model_folder.as_deref(), Some("300"));
}

#[test]
fn cfg_values_keep_their_case_rules_and_empty_values_do_not_overwrite() {
    let cfg = "[GENERAL]\nICAO_Type_Designator = crj2\nicao_type_designator=\n\
               [Variation]\nbase_container = \"..\\FSLTL_b77LF\"\nbase_container=\"\"\n\
               [FLTSIM.0]\nTitle=My Livery\ntitle=\ntexture=Tex\ntexture=\"\"\n\
               icao_airline=ual\nicao_airline=\natc_id=n100ve\natc_id=\n\
               model=Dome\nmodel=\n\
               [fltsim.1]\ntitle=Second\nmodel=CP\n";
    let parsed = parse_aircraft_cfg_str(cfg);
    assert_eq!(parsed.icao_type.as_deref(), Some("CRJ2"));
    assert_eq!(parsed.base_container.as_deref(), Some("..\\FSLTL_b77LF"));
    assert_eq!(parsed.model_folder.as_deref(), Some("dome"));
    assert_eq!(parsed.liveries.len(), 2);
    let livery = &parsed.liveries[0];
    assert_eq!(livery.title, "My Livery");
    assert_eq!(livery.texture_folder, "Tex");
    assert_eq!(livery.icao_airline.as_deref(), Some("UAL"));
    assert_eq!(livery.atc_id.as_deref(), Some("N100VE"));
    assert_eq!(
        livery.model_folder.as_deref(),
        Some(""),
        "an empty model overwrites"
    );
    assert_eq!(parsed.liveries[1].model_folder.as_deref(), Some("cp"));
}

#[test]
fn cfg_bytes_decode_windows_1252_high_range() {
    let high: Vec<u8> = (0x80..=0x9F).collect();
    let decoded: Vec<char> = decode_cfg_bytes(&high).chars().collect();
    assert_eq!(decoded.len(), 32);
    assert_eq!(decoded[0x00], '\u{20AC}', "0x80 is the euro sign");
    assert_eq!(decoded[0x16], '\u{2013}', "0x96 is the en dash");
    assert_eq!(decoded[0x1F], '\u{0178}', "0x9F is Y with diaeresis");
    for undefined in [0x81, 0x8D, 0x8F, 0x90, 0x9D] {
        assert_eq!(
            decoded[undefined - 0x80],
            '\u{FFFD}',
            "byte {undefined:#X} is undefined"
        );
    }
    assert_eq!(decoded.iter().filter(|&&c| c == '\u{FFFD}').count(), 5);
    assert!(
        decoded.iter().all(|&c| !('\u{80}'..='\u{9F}').contains(&c)),
        "no C1 control survives"
    );
    assert_eq!(decode_cfg_bytes(b"caf\xE9"), "caf\u{E9}");
    assert_eq!(
        decode_cfg_bytes("\u{FEFF}caf\u{E9} \u{2013}".as_bytes()),
        "caf\u{E9} \u{2013}"
    );
}

#[test]
fn test_parse_aig_aircraft_cfg() {
    // Test parsing AIG aircraft.cfg files which use Windows-1252 encoding
    let path = PathBuf::from(
        r"X:\Games\MSFlightSimPackages2024\Community\aig-aitraffic-oci\SimObjects\Airplanes\AIGAIM_FAIB_A320-200_IAE",
    );
    if !path.exists() {
        tracing::info!("Skipping test - AIG path not found");
        return;
    }

    let cfg = parse_aircraft_cfg_unified(&path);
    let liveries = &cfg.liveries;
    tracing::info!("Found {} liveries", liveries.len());
    assert!(!liveries.is_empty(), "Should have parsed some liveries");

    // Verify United Airlines is found with correct title format
    let united = liveries
        .iter()
        .find(|l| l.title.contains("United Airlines"));
    assert!(united.is_some(), "Should find United Airlines livery");

    let u = united.unwrap();
    assert_eq!(u.title, "AIGAIM_United Airlines Airbus A320-200");
    assert_eq!(u.icao_airline.as_deref(), Some("UAL"));
    tracing::info!(
        "Found United: title='{}', icao_airline={:?}",
        u.title,
        u.icao_airline
    );
}

#[test]
fn test_parse_fsltl_generic_model() {
    // Test parsing FSLTL generic models with empty texture fields
    let path = PathBuf::from(
        r"X:\Games\MSFlightSimPackages2024\Community\fsltl-traffic-base\SimObjects\Airplanes\FSLTL_BCS3",
    );
    if !path.exists() {
        tracing::info!("Skipping test - FSLTL BCS3 path not found");
        return;
    }

    let cfg = parse_aircraft_cfg_unified(&path);
    let liveries = &cfg.liveries;
    tracing::info!("Found {} liveries", liveries.len());
    assert!(!liveries.is_empty(), "Should have parsed some liveries");

    // Verify ZZZZ generic model is found
    let generic = liveries.iter().find(|l| l.title.contains("ZZZZ"));
    assert!(generic.is_some(), "Should find ZZZZ generic livery");

    let g = generic.unwrap();
    assert_eq!(g.title, "FSLTL_BCS3_ZZZZ");
    assert_eq!(g.texture_folder, ""); // Empty texture field
    tracing::info!(
        "Found generic: title='{}', texture_folder='{}', icao_airline={:?}",
        g.title,
        g.texture_folder,
        g.icao_airline
    );

    // Verify texture folders are found
    let texture_dirs: Vec<String> = fs::read_dir(&path)
        .ok()
        .into_iter()
        .flatten()
        .filter_map(|e| e.ok())
        .filter(|e| {
            let name = e.file_name().to_string_lossy().to_lowercase();
            e.path().is_dir() && name.starts_with("texture")
        })
        .map(|e| e.file_name().to_string_lossy().to_string())
        .collect();

    tracing::info!("Texture folders: {:?}", texture_dirs);
    assert!(
        !texture_dirs.is_empty(),
        "Should find at least one texture folder"
    );
}

#[test]
fn test_parse_icao_type() {
    // Test parsing ICAO type designator from aircraft.cfg using unified parser
    let crj200_path = PathBuf::from(
        r"X:\Games\MSFlightSimPackages2024\Community\aig-aitraffic-oci\SimObjects\Airplanes\AIGAIM_RFSL_CRJ-200",
    );
    if !crj200_path.exists() {
        println!("Skipping test - AIGAIM_RFSL_CRJ-200 path not found");
        return;
    }

    let cfg = parse_aircraft_cfg_unified(&crj200_path);
    assert!(
        cfg.icao_type.is_some(),
        "Should parse ICAO type for CRJ-200"
    );
    println!("CRJ-200 ICAO type: {:?}", cfg.icao_type);
    assert_eq!(cfg.icao_type.as_deref(), Some("CRJ2"));

    // Verify Challenger850 has the same ICAO type (both are CRJ2)
    let challenger_path = PathBuf::from(
        r"X:\Games\MSFlightSimPackages2024\Community\aig-aitraffic-oci\SimObjects\Airplanes\AIGAIM_RFSL_Challenger850",
    );
    if challenger_path.exists() {
        let challenger_cfg = parse_aircraft_cfg_unified(&challenger_path);
        assert!(
            challenger_cfg.icao_type.is_some(),
            "Should parse ICAO type for Challenger850"
        );
        println!("Challenger850 ICAO type: {:?}", challenger_cfg.icao_type);
        assert_eq!(challenger_cfg.icao_type.as_deref(), Some("CRJ2")); // Same as CRJ-200
    }
}

#[test]
fn texture_cfg_fallbacks_resolve_relative_to_cfg_folder() {
    let tmp = TempFolder::new();
    let aircraft = airplanes(tmp.path()).join("AIGAIM_T_CRJ-200");
    let texture = aircraft.join("texture.X");
    write_fixture(
        &texture.join("texture.cfg"),
        "[fltsim]\nfallback.1=..\\oci.texture_Y\nfallback.2=..\\..\\..\\texture\n",
    );
    fs::create_dir_all(aircraft.join("oci.texture_Y")).expect("create oci folder");

    let fallbacks = texture_cfg_fallbacks(&texture, &canonical(tmp.path()));

    assert_eq!(fallbacks, vec![aircraft.join("oci.texture_Y")]);
}

#[test]
fn texture_cfg_nested_chain_followed_with_cycle_guard() {
    let tmp = TempFolder::new();
    let aircraft = airplanes(tmp.path()).join("AIGAIM_T_E145");
    let [a, b, c] = ["texture.A", "texture.B", "texture.C"].map(|name| aircraft.join(name));
    write_fixture(
        &a.join("texture.cfg"),
        "[fltsim]\nfallback.1=..\\texture.B\n",
    );
    write_fixture(
        &b.join("texture.CFG"),
        "[FLTSIM]\nfallback.2=..\\texture.A\nfallback.1=..\\texture.C\n",
    );
    fs::create_dir_all(&c).expect("create texture.C");

    let root = canonical(tmp.path());
    assert_eq!(texture_cfg_fallbacks(&a, &root), vec![b.clone(), c.clone()]);
    assert_eq!(
        texture_dirs_with_fallbacks(&a, &root),
        [a, b, c]
            .iter()
            .map(|dir| normalize_path_string(dir))
            .collect::<Vec<_>>()
    );

    let chain: Vec<PathBuf> = (0..=6)
        .map(|i| aircraft.join(format!("texture.T{i}")))
        .collect();
    for (i, dir) in chain.iter().take(6).enumerate() {
        write_fixture(
            &dir.join("texture.cfg"),
            &format!("[fltsim]\nfallback.1=..\\texture.T{}\n", i + 1),
        );
    }
    fs::create_dir_all(&chain[6]).expect("create the chain's last folder");

    assert_eq!(
        texture_cfg_fallbacks(&chain[0], &root),
        chain[1..=4].to_vec()
    );
}

#[test]
fn texture_cfg_fallback_outside_package_dropped() {
    let tmp = TempFolder::new();
    let package = tmp.path().join("pkg");
    let texture = airplanes(&package).join("AIGAIM_T_A320").join("texture.X");
    write_fixture(
        &texture.join("texture.cfg"),
        "[fltsim]\nfallback.1=..\\..\\..\\..\\..\\outside\nfallback.2=..\\..\\..\\..\\texture\n",
    );
    fs::create_dir_all(tmp.path().join("outside")).expect("create folder outside the package");
    fs::create_dir_all(package.join("texture")).expect("create package texture folder");

    assert_eq!(
        texture_cfg_fallbacks(&texture, &canonical(&package)),
        vec![package.join("texture")]
    );
}

#[test]
fn overlay_without_lod_loses_to_the_lod_model() {
    let tmp = TempFolder::new();
    let model_dir = tmp.path().join("model");
    write_fixture(&model_dir.join("AIG_X_PW_LOD0.gltf"), "");
    write_fixture(&model_dir.join("AIG_X_PW_cargoF.gltf"), "");

    let gltf = find_gltf_in_model_dir(&model_dir).expect("the folder has a main model");

    assert!(has_component(&gltf, "AIG_X_PW_LOD0.gltf"), "got {gltf}");
}

#[test]
fn same_folder_compares_canonical_paths() {
    let tmp = TempFolder::new();
    let own = tmp.path().join("AIGAIM_T_C208");
    let other = tmp.path().join("AIGAIM_T_C208B");
    for dir in [&own, &other] {
        fs::create_dir_all(dir).expect("create aircraft folder");
    }
    let canonical = own.canonicalize().expect("canonicalize aircraft folder");

    assert!(
        same_folder(&own, &canonical),
        "lexical and canonical forms of one folder"
    );
    assert!(
        same_folder(&other.join("..").join("AIGAIM_T_C208"), &own),
        "a path through `..`"
    );
    assert!(!same_folder(&other, &canonical), "different folders");
    let missing = tmp.path().join("missing");
    assert!(
        !same_folder(&missing, &missing),
        "a missing folder is never the livery's own"
    );
}

#[cfg(windows)]
#[test]
fn index_paths_join_reference_absolute_forms() {
    let base = Path::new(r"C:\Base\model.cp");
    let cases = [
        (r"C:\Base\model\A.xml", r"C:\Base\model\A.xml"),
        (r"\\srv\share\A.xml", r"\\srv\share\A.xml"),
        (r"\Base\A.xml", r"C:\Base\A.xml"),
    ];
    for (reference, expected) in cases {
        assert_eq!(
            join_reference(base, reference),
            PathBuf::from(expected),
            "{reference}"
        );
    }
}

#[cfg(windows)]
#[test]
fn index_paths_join_reference_resolves_by_name() {
    let base = Path::new(r"C:\Base\model.cp");
    let cases = [
        (r"..\pod\Pod.xml", r"C:\Base\pod\Pod.xml"),
        (r"..\pod/sub\Pod.xml", r"C:\Base\pod\sub\Pod.xml"),
        (r"..\..\..\..\Shared\A.xml", r"C:\Shared\A.xml"),
    ];
    for (reference, expected) in cases {
        assert_eq!(
            join_reference(base, reference),
            PathBuf::from(expected),
            "{reference}"
        );
    }
}

#[test]
fn collect_texture_dirs_sorted_case_insensitively() {
    let names = ["texture.B", "texture.AB", "texture.a_x", "texture.a"];
    for reversed in [false, true] {
        let tmp = TempFolder::new();
        let mut creation_order = names.to_vec();
        if reversed {
            creation_order.reverse();
        }
        for name in creation_order {
            fs::create_dir_all(tmp.path().join(name)).expect("create texture folder");
        }

        let dirs = collect_texture_dirs(tmp.path());

        let expected: Vec<String> = ["texture.a", "texture.a_x", "texture.AB", "texture.B"]
            .iter()
            .map(|name| normalize_path_string(&tmp.path().join(name)))
            .collect();
        assert_eq!(dirs, expected, "reversed={reversed}");
    }
}
