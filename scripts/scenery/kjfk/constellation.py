"""KJFK: the Lockheed L-1649A Starliner that stands on the apron between the TWA Flight Center and the Hughes Wing, in plain metal.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/kjfk/constellation.py -- --out .tmp/scenery/kjfk

    --out DIR      where the GLB, constellation_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"; a name's beginning is enough
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out

How it is put together, one module for each job:

    constellation_plan        every place and size, with no Blender in it
    constellation_forms       the skins drawn over a formula, and round bodies
    constellation_body        the fuselage with its flush windows, and the mast
    constellation_wings       the wing with its fillet, the tail plane and the fins
    constellation_engines     engines, propellers and landing gear
    constellation_pictures    the sheet and the six materials
    constellation_checks      the brief's gates on the finished file; constellation_checks_look has those for paints, windows and light

Axes: metres, Z up, the origin on the apron under the fuselage's axis at the middle of the wing. +X points to the nose, compass bearing 344.8,
and +Y to port, toward the Flight Center. "brief" in the comments is docs/modelling/briefs/kjfk-constellation.md.
"""

import argparse
import json
import math
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

import bpy
from common import glb, manifest, views
from common.mesh import to_object
from kjfk import constellation_body, constellation_checks, constellation_engines, constellation_pictures, constellation_wings
from mathutils import Matrix

FOLDER = REPO / "scenery" / "KJFK"
# The fuselage's axis over the middle of the wing, with the shift to the app's datum, and the nose's bearing (brief, A)
POSITION = {"lat": 40.645644, "lon": -73.777085, "height": 0, "rotation": 344.8}
ENTRY = {"id": "constellation", "modelFile": "constellation.glb", "scale": 1, "position": POSITION}


def build():
    """All parts as closed shapes."""
    solids = [*constellation_body.build(), *constellation_wings.build(), *constellation_engines.build()]
    counts = {}
    for solid in solids:
        counts[solid.name] = counts.get(solid.name, 0) + len(solid.triangles)
    print("PARTS, triangles", counts)
    return solids


def write(solids, path):
    """Writes the shapes to a GLB."""
    sizes = constellation_body.pane_sizes()
    glb.export([to_object("kjfk_constellation", solids, constellation_pictures.make_materials(sizes))], path)
    glb.slim(path, constellation_pictures.PLAIN)
    constellation_pictures.finish(path, sizes)


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, POSITION["rotation"])


NOON, LOW, MORNING = (bearing(180), 35), (bearing(245), 9), (bearing(110), 35)
WIDE, NEAR = (1600, 900), (1400, 1000)
INDOORS = ("neighbours",)  # the night photo of April 2023 and the brief's view 3 look out through the Flight Center's rear window
VIEWS = {
    # From where three photos were taken, each camera solved from the aircraft's own points and the Flight Center's.
    "0_photo_con19": views.photo((-39.53, -47.61, 5.46), 54.90, -0.20, 0.40, 3272, (1920, 1080)) | {"light": (bearing(190), 60)},
    "0_photo_d25": views.photo((51.63, -0.34, 1.73), 179.41, 7.68, -0.57, 2854, (1920, 1440)) | {"light": (bearing(200), 20)},
    "0_photo_n4": views.photo((15.63, 19.23, 3.55), 235.94, -2.82, 0.72, 1263, (1920, 897)) | {"light": (bearing(300), 40), "without": INDOORS},
    # The brief's list of stills, by its numbers.
    "1_behind": {"eye": (-45, -28, 9), "target": (0, 0, 4), "view": 40, "size": WIDE, "light": NOON},
    "2_nose": {"eye": (41, 1, 1.6), "target": (0, 0, 3.5), "view": 70, "size": WIDE, "light": NOON},
    "3_port_night": {"eye": (32, 22, 1.7), "target": (0, 0, 4), "view": 65, "size": WIDE, "night": True, "without": INDOORS},
    "3_port": {"eye": (32, 22, 1.7), "target": (0, 0, 4), "view": 65, "size": WIDE, "light": MORNING, "without": INDOORS},
    "4_plan": {"eye": (-2.5, 0, 200), "yaw": 0, "pitch": -90, "flat": 60, "size": (1800, 1500), "light": (bearing(200), 45)},
    "5_roof": {"eye": (-30, 5, 26), "target": (0, 0, 3), "view": 60, "size": WIDE, "light": NOON},
    # Drawings without perspective.
    "6_side": {
        "eye": (-2.5, -200, 4),
        "target": (-2.5, 0, 4),
        "flat": 38,
        "size": (1900, 600),
        "light": (bearing(215), 35),
        "without": ("neighbours", "ground"),
    },
    "6_front": {
        "eye": (200, 0, 4),
        "target": (0, 0, 4),
        "flat": 48,
        "size": (1900, 600),
        "light": (bearing(345), 35),
        "without": ("neighbours", "ground"),
    },
    # Joints and curved parts from close by.
    "c_nose": {"eye": (20, 7, 4.5), "target": (11.5, 0, 3.6), "view": 50, "size": NEAR, "light": MORNING},
    "c_cockpit": {"eye": (19, 1.5, 5.6), "target": (12, 0, 4.4), "view": 40, "size": NEAR, "light": NOON},
    "c_engine": {"eye": (13, 12.5, 4.2), "target": (4, 8, 3.6), "view": 55, "size": NEAR, "light": MORNING},
    "c_engine_top": {"eye": (8, 15, 7.5), "target": (1.5, 8.5, 3.6), "view": 50, "size": NEAR, "light": NOON},
    "c_fillet": {"eye": (-6, -7, 6.2), "target": (-0.5, -1.5, 3.3), "view": 50, "size": NEAR, "light": NOON},
    "c_fillet_front": {"eye": (8, -5, 4.0), "target": (1.5, -1.8, 3.0), "view": 45, "size": NEAR, "light": NOON},
    "c_under": {"eye": (-8, -11, 1.2), "target": (0, -4.5, 2.6), "view": 55, "size": NEAR, "light": (bearing(215), 15)},
    "c_main_gear": {"eye": (4, -10.5, 1.5), "target": (0, -6.1, 1.5), "view": 45, "size": NEAR, "light": (bearing(215), 25)},
    "c_nose_gear": {"eye": (16.5, 4.5, 1.5), "target": (11.9, 0, 1.4), "view": 45, "size": NEAR, "light": MORNING},
    "c_tail": {"eye": (-24, -11, 7), "target": (-17, -1.5, 4.7), "view": 55, "size": NEAR, "light": NOON},
    "c_tail_front": {"eye": (-11, 7, 8), "target": (-17, 1, 5), "view": 60, "size": NEAR, "light": MORNING},
    "c_tail_root": {"eye": (-22, -5, 5.6), "target": (-17.5, 0, 4.2), "view": 45, "size": NEAR, "light": NOON},
    "c_wing_tip": {"eye": (3, -25, 6), "target": (-0.3, -22, 4.4), "view": 45, "size": NEAR, "light": NOON},
    "c_low_sun": {"eye": (-30, 24, 12), "target": (0, 0, 4), "view": 50, "size": WIDE, "light": LOW},
}


def load_neighbours():
    """The Flight Center and the hotel's wings, each at its place in the manifest. Returns what was loaded."""
    first = set(bpy.data.objects)
    for entry in json.loads((FOLDER / "manifest.json").read_text(encoding="utf-8"))["models"]:
        if entry["id"] not in ("flight-center", "hotel-wings"):
            continue
        before = set(bpy.data.objects)
        views.load(FOLDER / entry["modelFile"])
        moved = constellation_checks.onto(entry["position"], POSITION)
        origin = moved([0, 0, 0])
        turn = math.radians(POSITION["rotation"] - entry["position"]["rotation"])
        for item in (o for o in set(bpy.data.objects) - before if o.parent is None):
            item.matrix_world = Matrix.Translation(origin) @ Matrix.Rotation(turn, 4, "Z") @ item.matrix_world
    return set(bpy.data.objects) - first


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    beside = {"neighbours": load_neighbours(), "ground": {views.ground()}}
    views.settings()
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        for kind, items in beside.items():
            for item in items:
                item.hide_render = kind in VIEWS[name].get("without", ())
        views.still(out / f"{name}.png", VIEWS[name], NOON)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / ENTRY["modelFile"]
    if not wanted.no_build:
        views.clear_scene()
        write(build(), path)
    report = constellation_checks.measure_all(path, out / "constellation_measures.json", POSITION, FOLDER)
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(FOLDER, "KJFK", path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


if __name__ == "__main__":
    main()
