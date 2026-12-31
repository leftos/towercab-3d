"""KIAD control tower: the eight-sided concrete shaft with its flare and collar, the dark cab, and the base building with its yard.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/kiad/tower.py -- --out .tmp/scenery/kiad

    --out DIR      where the GLB, tower_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out

The sizes and paints are in tower_sizes.py, what all eight sides share in tower_sides.py, shaft to radar in tower_shell.py, the base in
tower_base.py, images and materials in tower_paint.py, and the measured checks in tower_measure.py.

How it is put together: shaft, flare, collar, balconies, skirt and cab are one closed shape, a chain of eight-sided levels from
3 m below ground to the cab's roof deck. Nothing in it caps it inside, so the controller looks out through the backs of its
walls. The base building and its yard are one plan of zones, cut into triangles once: a wall stands wherever two zones differ in
height. Posts, ceiling, rails and everything on the roof are closed shapes of their own. The GLB is then read back and measured.

Axes: metres, Z up, the shaft's axis at ground level is the origin. +X looks along bearing 95.7, +Y along 5.7. The base has axes
of its own, p along bearing 90.65 and q along 0.65.
"""

import argparse
import sys
from collections import defaultdict
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, views
from common.mesh import Solid, to_object
from kiad.tower_base import build_base
from kiad.tower_measure import PHOTO_EYE, PHOTO_FOCAL, PHOTO_SIZE, PHOTO_TURN, measure_tower
from kiad.tower_paint import make_materials, settle
from kiad.tower_shell import (
    build_balconies,
    build_cab,
    build_ceiling,
    build_collar,
    build_collar_rails,
    build_posts,
    build_rooftop,
    build_shaft,
    build_skirt,
)
from kiad.tower_sizes import AXIS, CAMERA, EYE, LATITUDE, LONGITUDE, REPLACES


def build():
    shell = Solid("tower shell")
    build_shaft(shell)
    build_collar(shell)
    build_balconies(shell)
    build_skirt(shell)
    build_cab(shell)
    solids = [shell, *build_collar_rails(), *build_posts(), build_ceiling(), *build_rooftop(), build_base()]
    counts = defaultdict(int)
    for solid in solids:
        settle(solid)
        counts[solid.name] += len(solid.triangles)
    for name, count in counts.items():
        print("PART", name, count, "triangles")
    return to_object("kiad_tower", solids, make_materials())


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, MORNING, AFTERNOON = (bearing(180), 50), (bearing(130), 40), (bearing(225), 35)
SOUTH = {**views.photo(PHOTO_EYE, *PHOTO_TURN, PHOTO_FOCAL, PHOTO_SIZE), "light": (bearing(225), 45)}
AIR = {**views.photo((-71.25, -315.86, 79.77), 70.138, -6.382, 0, 2587.2, (2000, 1328)), "overcast": True}


def enlarged(eye, turn, focal, size, crop, times):
    """Part of a solved photo's view, drawn so many times as large as the photo."""
    return views.photo(eye, *turn, focal * times, tuple(times * n for n in size), tuple(times * n for n in crop))


TODAY = {**enlarged((334.67, 537.86, -6.72), (232.765, 4.954, -1.154), 2124.1, (1200, 630), (270, 120, 530, 490), 4), "light": (bearing(150), 60)}
VIEWS = {
    "1_south": SOUTH,
    "1_south_head": {**SOUTH, **enlarged(PHOTO_EYE, PHOTO_TURN, PHOTO_FOCAL, PHOTO_SIZE, (590, 160, 850, 460), 4)},
    "1_south_base": {**SOUTH, **enlarged(PHOTO_EYE, PHOTO_TURN, PHOTO_FOCAL, PHOTO_SIZE, (530, 1040, 860, 1190), 4)},
    "2_today": TODAY,
    "3_air": AIR,
    "3_air_base": {**AIR, **enlarged((-71.25, -315.86, 79.77), (70.138, -6.382, 0), 2587.2, (2000, 1328), (560, 860, 1060, 1160), 3)},
    "4_below": {"at": (160, 60, 2), "target": (0, 0, 82), "view": 35, "size": (1000, 1500), "light": (bearing(215), 60)},
    "6_300": {"at": (20, 300, 10), "target": (0, 0, 50), "view": 30, "size": (1000, 1400), "light": MORNING},
    "6_1000": {"at": (20, 1000, 10), "target": (0, 0, 50), "view": 8, "size": (1000, 1000), "light": MORNING},
    "6_300_night": {"at": (20, 300, 10), "target": (0, 0, 50), "view": 30, "size": (1000, 1400), "night": True},
    "6_1000_night": {"at": (200, 1000, 10), "target": (0, 0, 50), "view": 8, "size": (1000, 1000), "night": True},
    "7_across_000": {"at": (0, 3000, 10), "target": (0, 0, 50), "view": 15, "size": (1920, 1080), "silhouette": True},
    "7_across_270": {"at": (270, 3000, 10), "target": (0, 0, 50), "view": 15, "size": (1920, 1080), "silhouette": True},
    "c_collar": {"at": (118, 26, 84), "target": (0, 0, 83), "view": 55, "size": (1400, 1000), "light": MORNING},
    "c_cab": {"at": (160, 24, 98), "target": (0, 0, 95), "view": 50, "size": (1400, 1000), "light": MORNING},
    "c_foot": {"eye": (-28, 10, 14), "target": (-6, -4, 5), "view": 55, "size": (1400, 1000), "light": AFTERNOON},
    "c_yard": {"eye": (36, -62, 16), "target": (10, -38, 2), "view": 55, "size": (1400, 1000), "light": MORNING},
    "c_plan": {"eye": (0, -26, 300), "yaw": 90, "pitch": -90, "flat": 75, "size": (1000, 1300), "light": NOON},
}  # fmt: skip
for turn in (140, 230):
    VIEWS[f"8_close_{turn}"] = {"at": (turn, 40, 6), "target": (0, -14 if turn == 140 else -10, 9), "view": 65, "size": (1500, 1100), "light": NOON}
    VIEWS[f"8_close_{turn}_night"] = {**VIEWS[f"8_close_{turn}"], "night": True}
for name, eye in (("day", EYE), ("night", EYE), ("92", 92.0), ("94", 94.0)):
    for i in range(6):
        VIEWS[f"5_cab_{name}_{60 * i:03d}"] = {
            "eye": (0, 0, eye), "yaw": bearing(60 * i), "pitch": -3, "view": 60, "size": (960, 720), "light": NOON, "night": name == "night",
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
        # An outline is judged alone, and the photo of June 2026 is taken from lower ground.
        land.hide_render = bool(view.get("silhouette") or view["eye"][2] < 0)
        views.still(out / f"{name}.png", view, NOON)


# ================================================================ the mod folder
ENTRY = {
    "id": "tower",
    "role": "tower",
    "modelFile": "tower.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},  # at rotation 0 CesiumJS points a model's +X north
    "replaces": REPLACES,
}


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
    path = out / "tower.glb"
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build()], path)
    report = measure_tower(path, out / "tower_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "scenery" / "KIAD", "KIAD", path, ENTRY, version="1.0.0", cameraPosition=CAMERA)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
