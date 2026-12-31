"""KIAD old control tower of 1962: shaft, two crossed galleries, cab, ball, hat and podium, with the south wing and the lounge docks.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/kiad/old_tower.py -- --out .tmp/scenery/kiad

    --out DIR      where the GLB, old_tower_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out
    --break NAME   build one fault on purpose, to prove its test: "swap" changes the two galleries over, "straight" makes the shaft straight

How it is put together: podium, hat, shaft, galleries, deck, cab, neck and ball are one closed shape, woven from the podium's foot to the
top of the ball, so that no level face lies hidden inside it. The south wing, its two low side wings and each block of the docks are closed
shapes of their own, which run 3 to 5 cm into their neighbours. Posts, lamps, frames, awnings, canopy and floodlights are closed shapes too.

The parts, all in this folder:

    old_tower_numbers.py   sizes, places, colours and lights, each with its source
    old_tower_faces.py     how faces are laid, painted and joined
    old_tower_shaft.py     podium, hat, shaft, galleries, cab and ball
    old_tower_docks.py     south wing and lounge docks
    old_tower_sheet.py     images and materials
    old_tower_checks.py    the brief's measured checks

Axes: metres, Z up, the tower's axis at apron level is the origin. +X (u) points to compass bearing 90.65, +Y (v) to 0.65.

Sources in the comments: "brief" is docs/modelling/briefs/kiad-old-tower.md. L is lidar, M a photo with a solved camera, D the obstacle
file, S an estimate settled in the brief, "chosen" a choice made here.
"""

import argparse
import sys
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, views
from common.mesh import to_object
from kiad.old_tower_checks import NORTH_WEST, SOUTH, SOUTH_EAST, measure_tower
from kiad.old_tower_docks import build_canopy, build_docks, build_east, build_low, build_side_wing, build_west, build_wing
from kiad.old_tower_faces import spot
from kiad.old_tower_numbers import AXIS, LATITUDE, LONGITUDE, PICTURES, REPLACES, SHAFT
from kiad.old_tower_shaft import build_tower, tower_fittings
from kiad.old_tower_sheet import draw_sheet, finish, make_materials


def light_places(solid):
    """The places of a shape's corners on the picture of light, for the concrete: the shaft's by height, all others on a dark spot."""
    found, foot, tall = [], SHAFT[0][0], PICTURES["shaft light"][1]
    for t, (ids, paint, uvs, normals, shades) in enumerate(solid.triangles):
        found += [spot("shaft light", 0.5, (solid.points[i][2] - foot) / tall) if paint == "shaft" else spot("black") for i in ids]
        solid.triangles[t] = ids, "concrete" if paint == "shaft" else paint, uvs, normals, shades
    return found


def build(broken):
    """The whole model as one object, and the sheet's colour and shine for finish()."""
    groups = {
        "tower and podium": [build_tower(broken)], "fittings": tower_fittings(),
        "south wing": [build_wing(), build_side_wing(-1), build_side_wing(1)],
        "docks": [build_west(), *build_canopy(), *build_docks(), *build_east(), *build_low()],
    }  # fmt: skip
    print("PARTS, triangles", {name: sum(len(s.triangles) for s in solids) for name, solids in groups.items()})
    solids = [s for group in groups.values() for s in group]
    lights = [place for solid in solids for place in light_places(solid)]
    colour, normal, light, shine = draw_sheet()
    built = to_object("kiad old tower", solids, make_materials(colour, normal, light))
    built.data.uv_layers.new(name="Light").data.foreach_set("uv", np.asarray(lights, "f").ravel())
    built.data.uv_layers.active_index = 0
    return built, colour, shine


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


def solved(shot, crop, times):
    """A camera solved from a photo, drawn so many times as large as the photo."""
    larger = lambda numbers: tuple(times * n for n in numbers)
    return views.photo(shot["eye"], shot["yaw"], shot["pitch"], shot["roll"], times * shot["focal"], larger(shot["size"]), larger(crop))


NOON, WINTER = (bearing(180), 35), (bearing(225), 28)
ACROSS = {"silhouette": True, "overcast": True, "size": (1920, 1080), "crop": (0.3, 0.35, 0.7, 0.556)}  # each ends at the ground, so that
OUTLINE = {"silhouette": True, "overcast": True, "size": (1200, 800), "crop": (0, 0, 1, 0.738)}  # the skirt does not show
FROM_CAB = {"eye": (-61.1, -1432.9, 93.1), "target": (0, 0, 30), "size": (1920, 1080)}
CLOSE = {"eye": (59.2, -63.1, 6.0), "target": (8, -20, 12), "view": 60, "size": (1600, 1100)}
VIEWS = {
    "1_south_east": {**solved(SOUTH_EAST, (370, 320, 630, 740), 3), "light": WINTER},
    "2_south": {**solved(SOUTH, (340, 60, 1500, 860), 2), "light": (bearing(215), 28)},
    "3_north_west_night": {**solved(NORTH_WEST, (1040, 270, 1340, 690), 3), "night": True},
    "3_north_west_day": {**solved(NORTH_WEST, (1040, 270, 1340, 690), 3), "overcast": True},
    "4_below": {"eye": (45, 60, 6), "target": (0, 0, 38), "view": 60, "size": (1400, 1500), "overcast": True},
    "5_cab_day": {**FROM_CAB, "view": 15, "light": NOON}, "5_cab_night": {**FROM_CAB, "view": 15, "night": True},
    "5_cab_wide_day": {**FROM_CAB, "view": 60, "light": NOON}, "5_cab_wide_night": {**FROM_CAB, "view": 60, "night": True},
    "6_plan": {"eye": (-7, -8, 300), "yaw": 90, "pitch": -90, "flat": 130, "size": (1500, 1500), "light": NOON},
    "7_across_180": {"at": (180, 3000, 10), "target": (0, 0, 25), "view": 15, **ACROSS},
    "7_across_090": {"at": (90, 3000, 10), "target": (0, 0, 25), "view": 15, **ACROSS},
    "7_outline_180": {"at": (180, 3000, 10), "target": (0, 0, 25), "view": 3, **OUTLINE},
    "7_outline_090": {"at": (90, 3000, 10), "target": (0, 0, 25), "view": 3, **OUTLINE},
    "8_close_day": {**CLOSE, "light": (bearing(150), 35)}, "8_close_night": {**CLOSE, "night": True},
    "c_galleries": {"eye": (30, -34, 40), "target": (0, 0, 43), "view": 50, "size": (1500, 1100), "light": WINTER},
    "c_cab": {"eye": (15, -17, 52), "target": (0, 0, 52), "view": 45, "size": (1500, 1300), "light": NOON},
    "c_hat": {"eye": (-32, -30, 20), "target": (0, 0, 10), "view": 55, "size": (1500, 1000), "light": NOON},
    "c_wing": {"eye": (40, 62, 26), "target": (0, 24, 6), "view": 55, "size": (1500, 1000), "light": NOON},
    "c_wing_night": {"eye": (40, 62, 26), "target": (0, 24, 6), "view": 55, "size": (1500, 1000), "night": True},
    "c_band": {"eye": (17, 27, 12.5), "target": (7, 12, 8.3), "view": 45, "size": (1500, 1000), "light": (bearing(60), 35)},
    "c_awnings": {"eye": (-15.5, -52, 3.0), "target": (-5, -39.4, 4.2), "view": 60, "size": (1500, 1000), "light": NOON},
    "c_head_below": {"eye": (17, 21, 33), "target": (1, 1, 42), "view": 60, "size": (1500, 1300), "light": (bearing(60), 35)},
    "c_docks": {"eye": (-20, -85, 9), "target": (-12, -40, 4), "view": 65, "size": (1700, 900), "light": NOON},
    "c_plant": {"eye": (-62, -95, 38), "target": (-10, -32, 5), "view": 50, "size": (1700, 1100), "light": NOON},
    "c_corner": {"eye": (43, -47, 8), "target": (29, -33, 5.2), "view": 45, "size": (1500, 1000), "light": (bearing(150), 35)},
    "c_under_lip": {"eye": (17, -52, 2.5), "target": (19, -34, 4.5), "view": 50, "size": (1500, 1000), "light": NOON},
    "c_parapet": {"eye": (-2, -58, 14), "target": (-17, -40, 7.5), "view": 45, "size": (1500, 1000), "light": NOON},
    "c_yard": {"eye": (-62, 22, 30), "target": (-22, -10, 4), "view": 55, "size": (1500, 1000), "light": (bearing(250), 35)},
    "c_crown_night": {"eye": (15, -17, 58), "target": (0, 0, 54.5), "view": 45, "size": (1300, 1300), "night": True},
    "c_east": {"eye": (52, -52, 7), "target": (24, -25, 5), "view": 50, "size": (1500, 1000), "light": (bearing(150), 35)},
    "c_west": {"eye": (-75, -10, 14), "target": (-20, -5, 6), "view": 60, "size": (1500, 1000), "light": (bearing(250), 35)},
}  # fmt: skip


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    land = views.ground()
    views.settings()
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        view = dict(VIEWS[name])
        if "at" in view:
            view["eye"] = views.at(*view["at"], AXIS)
        land.hide_render = view.get("silhouette", False)  # the outline is judged alone
        views.still(out / f"{name}.png", view, NOON)


# ================================================================ the mod folder
ENTRY = {
    "id": "old-tower",
    "modelFile": "old-tower.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},
    "replaces": REPLACES,
}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", choices=("", "swap", "straight"), default="", help="build a fault in, to prove its test")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    if wanted.broken and wanted.install:
        raise SystemExit("a model with a fault built in is never installed")
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / ENTRY["modelFile"]
    if not wanted.no_build:
        views.clear_scene()
        built, colour, shine = build(wanted.broken)
        glb.export([built], path)
        finish(path, colour, shine)
    report = measure_tower(path, out / "old_tower_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "scenery" / "KIAD", "KIAD", path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
