"""KJFK TWA Hotel: the two curved wings behind the Flight Center, the Saarinen Wing in the north and the Hughes Wing in the south.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/kjfk/hotel_wings.py -- --out .tmp/scenery/kjfk

    --out DIR      where the GLB, hotel_wings_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"; a name's beginning is enough
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out

How it is put together, one module for each job:

    hotel_wings_plan        every place and size, with no Blender in it
    hotel_wings_rooms       which rooms have a blind or a light, and which pane of the glass sheet each pane of a front shows
    hotel_wings_blocks      the glass blocks with their decks, the end walls and the links to the flight tubes
    hotel_wings_roofs       what stands on the roofs
    hotel_wings_pictures    the glass sheet, the flute tile and the nine materials
    hotel_wings_checks      the brief's gates on the finished file; hotel_wings_checks_look has those for paints, pictures and light

Axes, origin and bearing are the Flight Center's: metres, Z up, the origin on its forecourt's ground, +X is u, bearing 84.8, and +Y is v.

"brief" in the comments is docs/modelling/briefs/kjfk-hotel-wings.md. Its letters: O OpenStreetMap, A aerial photo of 2022 and 2024,
P published, M a photo, S settled in the brief.
"""

import argparse
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, views
from common.mesh import to_object
from kjfk import hotel_wings_blocks, hotel_wings_checks, hotel_wings_pictures, hotel_wings_roofs

# ---------------------------------------------------------------- where it stands
AXIS = 84.8  # bearing of +X (brief)
LATITUDE, LONGITUDE = 40.645819, -73.777588  # the Flight Center's origin, with the shift to the app's datum (brief)
REPLACES = ["way/736809349", "way/736827874"]
FLIGHT_CENTER = REPO / "scenery" / "KJFK" / "flight-center.glb"  # it stands beside the wings in stills and gates


def build():
    """All parts as closed shapes."""
    solids = [*hotel_wings_blocks.build(), *hotel_wings_roofs.build()]
    print("PARTS", ", ".join(f"{s.name} {len(s.triangles)}" for s in solids))
    return solids


def write(solids, path):
    """Writes the shapes to a GLB."""
    glb.export([to_object("kjfk_hotel_wings", solids, hotel_wings_pictures.make_materials())], path)
    glb.slim(path, hotel_wings_pictures.PLAIN)
    hotel_wings_pictures.finish(path)


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, MORNING, AFTERNOON = (bearing(180), 35), (bearing(110), 35), (bearing(235), 30)
WIDE, NEAR = (1600, 900), (1400, 1000)
CAB, CAB_TARGET = (-346.5, -336.7, 89.8), (0, -40, 15)
WEST_END = {"eye": (-75, -110, 1.7), "target": (-10, -92, 14), "view": 60, "size": WIDE}
VIEWS = {
    # From where two photos were taken, each camera solved from the wings' own corners.
    "0_photo_2025": views.photo((-522.0, -1338.3, 310.1), 63.94, -10.47, 0.74, 14091, (7680, 5120), (1880, 2460, 3400, 3180))
    | {"light": (bearing(232), 14)},
    "0_photo_2020_south": views.photo((93.8, -362.3, 266.4), 71.44, -36.22, 4.11, 5401, (8064, 5644), (440, 3120, 2040, 4240))
    | {"light": (bearing(200), 28)},
    "0_photo_2020_north": views.photo((93.8, -362.3, 266.4), 71.44, -36.22, 4.11, 5401, (8064, 5644), (720, 2040, 2000, 2760))
    | {"light": (bearing(200), 28)},
    # The brief's list of stills, by its numbers.
    "1_southwest": {"at": (215, 900, 220), "target": (0, 0, 10), "view": 8 * 1.6, "size": WIDE, "light": (bearing(225), 16)},
    "2_south": {"at": (160, 500, 330), "target": (0, 0, 8), "view": 18 * 1.3, "size": WIDE, "light": (bearing(200), 28)},
    "3_north_east_end": {"eye": (44, 8, 1.7), "target": (30, 50, 14), "view": 60, "size": (1400, 1050), "light": (bearing(170), 30)},
    "4_west_end": WEST_END | {"light": AFTERNOON},
    "4_west_end_night": WEST_END | {"night": True},
    "5_plan": {"eye": (0, 0, 300), "yaw": 90, "pitch": -90, "flat": 230, "size": (1900, 1900), "light": (bearing(215), 45)},
    "6_cab": {"eye": CAB, "target": CAB_TARGET, "view": 60, "size": WIDE, "light": NOON},
    "6_cab_near": {"eye": CAB, "target": CAB_TARGET, "view": 15, "size": WIDE, "light": NOON},
    "6_cab_near_night": {"eye": CAB, "target": CAB_TARGET, "view": 15, "size": WIDE, "night": True},
    "7_across": {"at": (215, 3000, 60), "target": (0, 0, 10), "view": 15, "size": WIDE, "light": NOON},
    # Joints and roofs from close by.
    "c_south_roof": {"eye": (-15, -150, 62), "target": (5, -85, 24), "view": 62, "size": WIDE, "light": (bearing(200), 35)},
    "c_south_roof_east": {"eye": (75, -120, 50), "target": (28, -70, 24), "view": 55, "size": WIDE, "light": (bearing(170), 35)},
    "c_north_roof": {"eye": (-30, 40, 62), "target": (-5, 88, 24), "view": 62, "size": WIDE, "light": (bearing(200), 35)},
    "c_north_roof_east": {"eye": (70, 50, 50), "target": (25, 62, 24), "view": 55, "size": WIDE, "light": (bearing(150), 35)},
    "c_corner_sw": {"eye": (-38, -121, 30), "target": (-28, -102, 21), "view": 45, "size": NEAR, "light": AFTERNOON},
    "c_corner_ne": {"eye": (30, 32, 32), "target": (29, 46, 22.5), "view": 50, "size": NEAR, "light": NOON},
    "c_bar": {"eye": (2, -118, 30), "target": (-6, -93, 25), "view": 50, "size": NEAR, "light": (bearing(200), 30)},
    "c_link_north": {"eye": (52, 36, 6), "target": (37, 49, 3), "view": 60, "size": NEAR, "light": MORNING},
    "c_link_south": {"eye": (54, -46, 6), "target": (39, -58, 3), "view": 60, "size": NEAR, "light": MORNING},
    "c_flutes": {"eye": (-62, -102, 1.7), "target": (-29, -95, 11), "view": 60, "size": NEAR, "light": AFTERNOON},
    "c_front": {"eye": (-5, -135, 1.7), "target": (6, -93, 12), "view": 60, "size": NEAR, "light": NOON},
    "c_front_night": {"eye": (-5, -135, 1.7), "target": (6, -93, 12), "view": 60, "size": NEAR, "night": True},
}


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    views.load(FLIGHT_CENTER)
    views.ground()
    views.settings()
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        view = dict(VIEWS[name])
        if "at" in view:
            view["eye"] = views.at(*view["at"], AXIS)
        views.still(out / f"{name}.png", view, NOON)


# ================================================================ the mod folder
ENTRY = {
    "id": "hotel-wings",
    "modelFile": "hotel-wings.glb",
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
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / ENTRY["modelFile"]
    if not wanted.no_build:
        views.clear_scene()
        write(build(), path)
    report = hotel_wings_checks.measure_wings(path, out / "hotel_wings_measures.json", beside=FLIGHT_CENTER)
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
