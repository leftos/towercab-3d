"""Gives a tower's cab panes a second, see-through copy, and checks both. For an airport's tower.py.

The panes then stand in the file twice, each time as a node of its own. The app shows the second, see-through ones instead of the dark ones while
it draws the room behind them for a viewer outside.
"""

import copy
import json
import struct

import numpy as np

DARK_PANES, CLEAR_PANES = "cab_glass", "cab_glass_clear"
# A neutral dark grey (linear) that lets 60 percent through, without a glow.
CLEAR_GREY, CLEAR_COVER, CLEAR_ROUGH = 0.02, 0.40, 0.10  # chosen; koak-cab.md; as the dark glass
JSON_CHUNK = 0x4E4F534A  # "JSON", as a GLB marks its text


def set_panes_apart(path):
    """Moves the cab's panes in a finished GLB onto a node of their own, and lays the same panes in clear glass on a second one.

    Only the list of nodes, meshes and materials changes: both read the same corners, and the block of numbers and images stays as it is.
    """
    raw = path.read_bytes()
    size = struct.unpack("<I", raw[12:16])[0]
    tree, rest = json.loads(raw[20 : 20 + size]), raw[20 + size :]
    dark, whole = next(i for i, m in enumerate(tree["materials"]) if m["name"] == DARK_PANES), tree["meshes"][0]
    panes = next(part for part in whole["primitives"] if part["material"] == dark)
    whole["primitives"].remove(panes)
    paint = {"baseColorFactor": [CLEAR_GREY] * 3 + [CLEAR_COVER], "metallicFactor": 0, "roughnessFactor": CLEAR_ROUGH}
    tree["materials"].append({"name": CLEAR_PANES, "alphaMode": "BLEND", "pbrMetallicRoughness": paint})
    bare = {name: panes["attributes"][name] for name in ("POSITION", "NORMAL")}
    for name, part in ((DARK_PANES, panes), (CLEAR_PANES, {**panes, "attributes": bare, "material": len(tree["materials"]) - 1})):
        tree["meshes"].append({"name": name, "primitives": [part]})
        tree["nodes"].append({"name": name, "mesh": len(tree["meshes"]) - 1})
        tree["scenes"][0]["nodes"].append(len(tree["nodes"]) - 1)
    text = json.dumps(tree, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(raw[:8] + struct.pack("<III", 20 + len(text) + len(rest), len(text), JSON_CHUNK) + text + rest)


def without_clear_panes(model):
    """The same model as the app draws it with the dark glass. Every measure but those of the clear panes is taken on it."""
    made = copy.copy(model)
    kept = model.material != model.material_named(CLEAR_PANES)
    for name in ("corners", "normals", "uvs", "colours", "material"):
        setattr(made, name, getattr(model, name)[kept])
    made.materials = [m for m in model.materials if m["name"] != CLEAR_PANES]  # the last of them, so the others keep their numbers
    made.json = model.json | {"meshes": [m for m in model.json["meshes"] if m["name"] != CLEAR_PANES]}
    return made


def measure_panes(report, model, faces, materials):
    """Both kinds of panes: nodes side by side, the same corners, and the clear one's material.

    faces is how many triangles the panes have, materials how many materials the whole file has.
    """
    nodes, roots = model.json["nodes"], model.json["scenes"][0]["nodes"]
    for name in (DARK_PANES, CLEAR_PANES):
        mine = [i for i, n in enumerate(nodes) if n["name"] == name]
        report.near(f"nodes named {name}, at the top of the scene and with nothing below them", len(mine), 1, 0)
        report.near(f"{name}: of them so placed", sum(i in roots and "children" not in nodes[i] for i in mine), 1, 0)
        parts = model.json["meshes"][nodes[mine[0]]["mesh"]]["primitives"]
        report.near(f"{name}: its materials are {name} alone", int([model.materials[p["material"]]["name"] for p in parts] == [name]), 1, 0)
    dark, clear = (model.material == model.material_named(name) for name in (DARK_PANES, CLEAR_PANES))
    report.near("faces of the clear panes", int(clear.sum()), faces, 0)
    same = np.array_equal(model.corners[dark], model.corners[clear]) and np.array_equal(model.normals[dark], model.normals[clear])
    report.near("clear panes with the corners and normals of the dark ones", int(same), 1, 0)
    made = model.materials[model.material_named(CLEAR_PANES)]
    *grey, cover = made["pbrMetallicRoughness"]["baseColorFactor"]
    report.near("clear panes: part of the light they let through", 1 - cover, 0.6, 0.02)
    report.at_most("clear panes: spread of the three colours", max(grey) - min(grey), 0)
    plain = made["alphaMode"] == "BLEND" and not {"emissiveFactor", "emissiveTexture"} & set(made) and not made.get("doubleSided", False)
    report.near("clear panes: blended, single-sided and without a glow", int(plain), 1, 0)
    report.near("materials with the clear panes'", len(model.materials), materials, 0)
