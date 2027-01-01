"""KJFK TWA Flight Center: four thin white shells on the forecourt of Terminal 5, with the two flight tubes behind them.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/kjfk/flight_center.py -- --out .tmp/scenery/kjfk

    --out DIR      where the GLB, flight_center_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"; a name's beginning is enough
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out

How it is put together, one module for each part:

    flight_center_skin     the shells' heights as numbers: the brief's tables, rims and slots, with no Blender in it
    flight_center_shells   the shells as one closed shape, and the glass strips over the slots
    flight_center_tubes    the flight tubes with their collars and columns
    flight_center_forms    shapes as fields, and the skin of triangles laid over them, with no Blender in it
    flight_center_piers    the four piers, grown into the shells, and the sharp buttresses of the rear ones
    flight_center_thin     takes the points a pier's fine skin can spare out of it, with no Blender in it
    flight_center_rear     the wall round the lying oval towards the apron
    flight_center_glass    the windows, their uprights and the foot under the front one
    flight_center_wings    both side wings with door bays, fins and annexe
    flight_center_sign     the red letters on the rear rim
    flight_center_pictures the two picture sheets and the nine materials, and where on a sheet each thing is drawn
    flight_center_paint    lays the plaster tile on the finished shapes, shades them, and gives the lit walls their light at night
    flight_center_checks   the brief's gates on the finished file; flight_center_checks_base has those for what stands under the shells,
                           flight_center_checks_shape those for smooth slopes, sharp blocks and even edges,
                           flight_center_checks_look those for paints, pictures, light and the sign

A new part is a module with a build() that returns closed Solids, one line in PARTS here, its paints in flight_center_pictures,
its tones in flight_center_paint and its gates in flight_center_checks. A pier or a window finds the shells' underside with Roof.heights.

Axes: metres, Z up; the origin is the plate where the shells meet, at the forecourt's ground. +X is u, bearing 84.8, from the
forecourt to the apron, and +Y is v, bearing 354.8, north. The head house is a mirror image about v 0, the tubes are not.

"brief" in the comments is docs/modelling/briefs/kjfk-flight-center.md. Its letters: L laser scan, D the measured drawings
HABS NY-6371, O OpenStreetMap, M a photo, S settled in the brief.
"""

import argparse
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, views
from common.mesh import to_object
from kjfk import (
    flight_center_checks,
    flight_center_glass,
    flight_center_paint,
    flight_center_pictures,
    flight_center_piers,
    flight_center_rear,
    flight_center_shells,
    flight_center_sign,
    flight_center_tubes,
    flight_center_wings,
)
from kjfk.flight_center_skin import Roof

# ---------------------------------------------------------------- where it stands
AXIS = 84.8  # bearing of +X (brief)
LATITUDE, LONGITUDE = 40.645819, -73.777588  # the plate, with the shift to the app's datum (brief)
REPLACES = ["way/284907419", "way/1556624966", "way/1556624967"]
# relation/9077350 draws head house, Terminal 5 and garage: only the part round the origin, the head house, goes (brief).
REPLACES_PARTS = [{"id": "relation/9077350", "lat": LATITUDE, "lon": LONGITUDE}]

# ---------------------------------------------------------------- the parts
PARTS = {
    "shells": flight_center_shells.build,
    "tubes": lambda roof: flight_center_tubes.build(),
    "piers": flight_center_piers.build,
    "rear wall": flight_center_rear.build,
    "glass": flight_center_glass.build,
    "wings": flight_center_wings.build,
    "sign": flight_center_sign.build,
}
GROUPS_APART = 1  # every part meets the others; the piers join shells, tubes and wings


def build():
    """All parts as closed shapes, painted."""
    roof, solids = Roof(), []
    for name, make in PARTS.items():
        made = make(roof)
        print("PART", name, sum(len(s.triangles) for s in made), "triangles:", ", ".join(f"{s.name} {len(s.triangles)}" for s in made)[:400])
        solids += made
    return flight_center_paint.paint(solids, roof)


def write(solids, path):
    """Writes painted shapes to a GLB."""
    glb.export([to_object("kjfk_flight_center", solids, flight_center_pictures.make_materials())], path)
    glb.slim(path, flight_center_pictures.PLAIN)
    flight_center_pictures.dull_bars(path)


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, MORNING, AFTERNOON = (bearing(180), 35), (bearing(110), 35), (bearing(235), 30)
WIDE = (1600, 900)
CAB = (-346.5, -336.7, 90.1)
VIEWS = {  # the brief's list of stills, by its numbers
    "1_forecourt": {"at": (264.8, 120, 2), "target": (0, 0, 7), "view": 60, "size": WIDE, "light": AFTERNOON},
    "2_apron": {"at": (84.8, 90, 2), "target": (0, 0, 7), "view": 60, "size": WIDE, "light": MORNING},
    "3_southwest": {"at": (215, 900, 220), "target": (0, 0, 6), "view": 8, "size": WIDE, "light": (bearing(225), 16)},
    "4_south": {"at": (160, 500, 330), "target": (0, 0, 6), "view": 18, "size": WIDE, "light": (bearing(200), 28)},
    "5_apron_close": {"eye": (52, -14, 7), "target": (15, 5, 8), "view": 70, "size": WIDE, "light": (bearing(150), 55)},
    "6_tube_pier": {"eye": (4, 44, 1.7), "target": (20, 33, 4), "view": 65, "size": (1400, 1050), "light": (bearing(200), 25)},
    "7_side_wing_night": {"eye": (-62, 46, 1.7), "target": (-25, 38, 6), "view": 75, "size": WIDE, "night": True},
    "8_plan": {"eye": (6, 0, 300), "yaw": 0, "pitch": -90, "flat": 190, "size": (1800, 1800), "light": (bearing(215), 40)},
    "9_cab": {"eye": CAB, "target": (0, 0, 8), "view": 60, "size": WIDE, "light": NOON},
    "9_cab_near": {"eye": CAB, "target": (0, 0, 8), "view": 15, "size": WIDE, "light": NOON},
    "9_cab_near_night": {"eye": CAB, "target": (0, 0, 8), "view": 15, "size": WIDE, "night": True},
    "10_across_west": {"at": (264.8, 3000, 20), "target": (0, 0, 8), "view": 15, "size": WIDE, "silhouette": True},
    "10_across_east": {"at": (84.8, 3000, 20), "target": (0, 0, 8), "view": 15, "size": WIDE, "silhouette": True},
    # Drawings without perspective, to lay beside HABS sheets 13 and 14.
    "h13_west": {"at": (264.8, 200, 9), "target": (0, 0, 9), "flat": 104, "size": (2080, 440), "light": AFTERNOON},
    "h13_south": {"at": (174.8, 200, 9), "target": (0, 0, 9), "flat": 104, "size": (2080, 440), "light": NOON},
    "h14_east": {"at": (84.8, 200, 9), "target": (0, 0, 9), "flat": 104, "size": (2080, 440), "light": MORNING},
    # Joints and curves from close by.
    "c_plate": {"eye": (-9, -9, 22), "target": (2, 1, 12), "view": 50, "size": (1400, 1000), "light": (bearing(215), 30)},
    "c_front_notch": {"eye": (-44, 24, 13), "target": (-29, 14.5, 7), "view": 45, "size": (1400, 1000), "light": AFTERNOON},
    "c_rear_notch": {"eye": (29, 41, 13), "target": (13, 30, 7), "view": 45, "size": (1400, 1000), "light": MORNING},
    "c_peak": {"eye": (-34, 62, 19), "target": (-16, 44, 15), "view": 45, "size": (1400, 1000), "light": AFTERNOON},
    "c_under": {"eye": (-32, 48, 6), "target": (-14, 34, 14), "view": 70, "size": (1400, 1000), "light": AFTERNOON},
    "c_front_pier": {"eye": (-46, 24, 2.2), "target": (-28.5, 14.5, 4), "view": 50, "size": (1400, 1000), "light": AFTERNOON},
    "c_front_pier_in": {"eye": (-38, 2, 1.7), "target": (-28, 14, 4), "view": 65, "size": (1400, 1000), "light": AFTERNOON},
    "c_rear_pier": {"eye": (31, 26, 3), "target": (13, 28, 4), "view": 60, "size": (1400, 1000), "light": MORNING},
    "c_rear_pier_out": {"eye": (22, 48, 2), "target": (12, 32, 3.5), "view": 60, "size": (1400, 1000), "light": (bearing(20), 30)},
    "c_oval_end": {"eye": (36, 14, 5), "target": (17, 21, 5), "view": 50, "size": (1400, 1000), "light": MORNING},
    "c_wing": {"eye": (-62, 34, 1.7), "target": (-38, 55, 3), "view": 70, "size": (1400, 1000), "light": AFTERNOON},
    "c_door": {"eye": (-44, 40, 1.7), "target": (-33.5, 44, 2), "view": 60, "size": (1400, 1000), "light": AFTERNOON},
    "c_fin": {"eye": (-68, 62, 9), "target": (-53, 74, 4), "view": 50, "size": (1400, 1000), "light": AFTERNOON},
    "c_annexe": {"eye": (30, -75, 22), "target": (-10, -55, 3), "view": 65, "size": (1400, 1000), "light": (bearing(150), 40)},
    "c_columns": {"eye": (22, 12, 1.7), "target": (40, 44, 4), "view": 65, "size": (1400, 900), "light": (bearing(180), 30)},
    "c_sign": {"eye": (36, -3, 9), "target": (26.5, 0, 11.6), "view": 40, "size": (1400, 1000), "light": MORNING},
    "c_sign_back": {"eye": (17, 5, 15), "target": (26.4, 0, 11.6), "view": 40, "size": (1400, 1000), "light": AFTERNOON},
    "c_sign_night": {"eye": (52, -14, 7), "target": (15, 5, 8), "view": 70, "size": WIDE, "night": True},
    "c_door_night": {"eye": (-44, 40, 1.7), "target": (-33.5, 44, 2), "view": 60, "size": (1400, 1000), "night": True},
    "c_slot": {"eye": (-20, 20, 17), "target": (-13, 7, 11.5), "view": 45, "size": (1400, 1000), "light": AFTERNOON},
    "c_far_collars": {"eye": (48, 28, 3), "target": (60, 57, 6), "view": 60, "size": (1400, 1000), "light": (bearing(180), 30)},
}

for name in ("h13_west", "h13_south", "h14_east"):
    VIEWS[f"0_outline_{name}"] = {**VIEWS[name], "silhouette": True}


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    land = views.ground()
    views.settings()
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        view = dict(VIEWS[name])
        if "at" in view:
            view["eye"] = views.at(*view["at"], AXIS)
        land.hide_render = bool(view.get("silhouette"))
        views.still(out / f"{name}.png", view, NOON)


# ================================================================ the mod folder
ENTRY = {
    "id": "flight-center",
    "modelFile": "flight-center.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},
    "replaces": REPLACES,
    "replacesParts": REPLACES_PARTS,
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
    path = out / ENTRY["modelFile"]
    if not wanted.no_build:
        views.clear_scene()
        write(build(), path)
    report = flight_center_checks.measure_building(path, out / "flight_center_measures.json", apart=GROUPS_APART)
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "scenery" / "KJFK", "KJFK", path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


if __name__ == "__main__":
    main()
