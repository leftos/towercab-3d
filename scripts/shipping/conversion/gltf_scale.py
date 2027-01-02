"""The models a package draws at the wrong size."""

# The factor for each such model, by its glTF file name in lower case. Measured on AIG's Learjets, span by length in
# metres, the model's then the aircraft's: Learjet 40 18.0 by 20.5 for 14.57 by 16.95; Learjet 45 18.0 by 21.5 for
# 14.57 by 17.68, the same file also serving the Learjet 75 of 15.51 by 17.68; Learjet 60 15.3 by 20.5 for 13.35 by 17.89.
MODEL_SCALES = {
    "jbai learjet 40 msfs_lod0.gltf": 0.825,
    "jbai learjet 45 msfs_lod0.gltf": 0.82,
    "jbai learjet 60 msfs_lod0.gltf": 0.873,
}


def apply_model_scale(gltf: dict, gltf_file_name: str) -> None:
    """Hang a model of MODEL_SCALES under one new node that scales it; any other stays as it is.

    The node is appended last and becomes the only root of each scene, so no index, clip or skin changes.

    Args:
        gltf: The glTF document, changed in place.
        gltf_file_name: The file name of the source glTF.
    """
    factor = MODEL_SCALES.get(gltf_file_name.lower())
    if factor is None:
        return
    scenes = gltf.get("scenes", [])
    roots = list(dict.fromkeys(index for scene in scenes for index in scene.get("nodes", [])))
    if not roots:
        return
    gltf["nodes"].append({"name": "model_scale", "scale": [factor] * 3, "children": roots})
    for scene in scenes:
        scene["nodes"] = [len(gltf["nodes"]) - 1]
