"""KJFK control tower: the square concrete shaft with the glass bulge, the ramp control floor, the blank rear block and the small cab, the base
building round its foot, and the whole bridge to Terminal 4.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/kjfk/tower.py -- --out .tmp/scenery/kjfk

    --out DIR      where the GLB, tower_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render the stills whose names begin so, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out
    --break NAME   build one fault on purpose, to prove its test: slope, fins, pane or base

The parts lie beside this script: tower_sizes.py has every size, place and colour, tower_shapes.py the shapes the parts share, tower_head.py the
shaft with bulge, ramp floor, rear block and cab, tower_base.py the base building and the bridge, tower_pictures.py images and materials,
tower_checks.py the measures.

How it is put together: shaft, bulge, ramp floor, rear block, coping, cab, ring and radome are one closed shape with nothing across it inside, so
the controller looks out through the backs of its walls. Base building, rear wings, plant block and bridge are closed shapes that run 0.04 m into
each other. Bars, rails, whips and lamps are small closed shapes. The GLB is read back from disk and measured.

Images: shaft_concrete has a tile as wide as one side of the shaft and one course (3.72 m) high, colour and relief. The painted panels share one
white tile with a joint on its edges, which each material multiplies by its own colour. Glass, louvres, dark parts and the radome read one sheet,
colour and light at night; the alpha of its colour picture takes the reflection off the bars drawn on the glass.

Axes: metres, Z up, the shaft's axis at ground level is the origin. +X (u) points to compass bearing 150.7, +Y (v) to 60.7.

Sources in the comments: "brief" is docs/modelling/briefs/kjfk-tower.md. L is lidar, M a solved photo, O OpenStreetMap, S settled in the brief,
"chosen" a choice made here.
"""

import argparse
import math
import sys
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, views
from common.mesh import Solid, to_object
from kjfk.tower_base import build_base, build_bridge_parts
from kjfk.tower_checks import measure_tower
from kjfk.tower_head import build_cab, build_ceiling, build_floor, build_mullions, build_rear, build_shaft, build_top, bulge_picture, ramp_picture
from kjfk.tower_pictures import draw_sheet, dull_bars, make_materials
from kjfk.tower_shapes import post, settle, stick
from kjfk.tower_sizes import (
    AXIS,
    BULGE,
    BULGE_RAIL,
    BULGE_STOP,
    CAMERA,
    EYE,
    LATITUDE,
    LONGITUDE,
    OTHER_EYES,
    RADAR,
    RAMP,
    RAMP_RAIL,
    RAMP_STOP,
    REPLACES,
)


def build(broken, path):
    """Writes the whole model to a GLB. broken names a fault to build in, or is empty."""
    solid = Solid("tower")
    build_shaft(solid)
    loose = build_floor(solid, BULGE, BULGE_STOP, BULGE_RAIL, bulge_picture, broken) + build_floor(
        solid, RAMP, RAMP_STOP, RAMP_RAIL, ramp_picture, ""
    )
    loose += build_rear(solid)
    build_cab(solid, broken)
    u, v, middle, long, high, thick, turn = RADAR
    way = np.array([math.cos(math.radians(turn)), math.sin(math.radians(turn))])
    ring = lambda z: [
        np.append((u, v) + a * long / 2 * way + b * 0.1 * np.array([-way[1], way[0]]), z) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))
    ]
    loose += [
        post("radar post", u, v, thick, RAMP[-1][1][0], middle - high / 2, tip=0.1),
        stick("radar bar", ring(middle - high / 2), ring(middle + high / 2), "radome"),
    ]
    solids = [solid, *loose, build_ceiling(), *build_mullions(), *build_top()]
    solids += [] if broken == "base" else [*build_base(), *build_bridge_parts()]
    tally = {}
    for part in solids:
        tally[part.name] = tally.get(part.name, 0) + len(part.triangles)
    print("TRIANGLES", tally)
    colour, glow, bars = draw_sheet()
    glb.export([to_object("kjfk tower", [settle(part) for part in solids], make_materials(colour, glow))], path)
    dull_bars(path, colour, bars)


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, AFTERNOON, MORNING = (bearing(180), 45), (bearing(240), 30), (bearing(110), 45)
OUTLINE = {"silhouette": True, "overcast": True}
SIDE_PHOTO = views.photo((-3.9, 137.9, 20.1), -89.25, 2.81, 1.18, 1187, (1920, 1440))
REAR_PHOTO = views.photo((-100.0, -211.7, 36.9), 65.71, 0.98, -0.68, 5765, (2736, 3648), (980, 330, 1950, 2100))
FRONT_PHOTO = views.photo((91.4, 113.3, 7.9), -127.24, 15.27, -0.24, 3750, (1686, 3000))
VIEWS = {
    "1_side": {**SIDE_PHOTO, "overcast": True},
    "1_outline": {**SIDE_PHOTO, **OUTLINE},
    "2_rear": {**REAR_PHOTO, "light": (bearing(255), 12)},
    "2_outline": {**REAR_PHOTO, **OUTLINE},
    "3_front": {**FRONT_PHOTO, "light": MORNING},
    "3_outline": {**FRONT_PHOTO, **OUTLINE},
    "4_plan": {"eye": (-18, 0, 400), "yaw": 90, "pitch": -90, "flat": 130, "size": (1950, 900), "light": NOON},
    "5_night": {"at": (230, 400, 2), "target": (0, 0, 85), "view": 5.5, "size": (980, 1400), "night": True},
    "7_across_060": {"at": (60, 3000, 10), "target": (0, 0, 45), "view": 4, "size": (1400, 1000), **OUTLINE},
    "7_across_150": {"at": (150, 3000, 10), "target": (0, 0, 45), "view": 4, "size": (1400, 1000), **OUTLINE},
    "c_cab": {"at": (200, 26, 97), "target": (0, 0, 92), "view": 45, "size": (1400, 1100), "light": AFTERNOON},
    "c_bulge": {"at": (110, 45, 72), "target": (4, 0, 81), "view": 45, "size": (1400, 1200), "light": MORNING},
    "c_fins": {"at": (30, 32, 80), "target": (0, 4, 80), "view": 45, "size": (1400, 1200), "overcast": True},
    "c_rear": {"at": (300, 42, 66), "target": (-9, 0, 81), "view": 45, "size": (1400, 1200), "overcast": True},
    "c_base_front": {"at": (105, 62, 14), "target": (10, 0, 7), "view": 60, "size": (1800, 1000), "light": MORNING},
    "c_base_rear": {"at": (290, 62, 26), "target": (-10, 0, 7), "view": 60, "size": (1800, 1000), "light": AFTERNOON},
    "c_bridge": {"eye": (-48, -40, 9), "target": (-40, 0, 9), "view": 70, "size": (1800, 900), "light": AFTERNOON},
    "c_night_base": {"at": (30, 90, 12), "target": (0, 0, 20), "view": 60, "size": (1400, 1000), "night": True},
}  # fmt: skip
for number in range(6):
    toward = 75 + 60 * number
    CAB = {"eye": (0, 0, EYE), "yaw": bearing(toward), "pitch": -8, "view": 60, "size": (1280, 960)}
    VIEWS[f"6_day_{toward % 360:03d}"] = {**CAB, "light": NOON}
    VIEWS[f"6_night_{toward % 360:03d}"] = {**CAB, "night": True}
    for eye in OTHER_EYES:
        VIEWS[f"6_eye{eye:.1f}_{toward % 360:03d}"] = {**CAB, "eye": (0, 0, eye), "size": (800, 600), "light": NOON}


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    land = views.ground()
    views.settings()
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        view = dict(VIEWS[name])
        if "at" in view:
            view["eye"] = views.at(*view["at"], AXIS)
        land.hide_render = bool(view.get("silhouette"))  # the outline is judged alone
        views.still(out / f"{name}.png", view, NOON)


# ================================================================ the mod folder
ENTRY = {
    "id": "tower",
    "role": "tower",
    "modelFile": "tower.glb",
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
    parser.add_argument(
        "--break", dest="broken", choices=("", "slope", "fins", "pane", "base"), default="", help="build a fault in, to prove its test"
    )
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    if wanted.broken and wanted.install:
        raise SystemExit("a model with a fault built in is never installed")
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / "tower.glb"
    if not wanted.no_build:
        views.clear_scene()
        build(wanted.broken, path)
    report = measure_tower(path, out / "tower_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "scenery" / "KJFK", "KJFK", path, ENTRY, cameraPosition=CAMERA)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
