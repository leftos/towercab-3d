"""KIAD Main Terminal: a white roof hung between two rows of leaning columns, the glass hall under it, the airside corridor and two road decks.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/kiad/main_terminal.py --out .tmp/scenery/kiad

    --out DIR      where the GLB, main_terminal_measures.json and any stills go
    --views a,b    also render these stills, or "all"
    --no-build     measure and render the GLB already in --out
    --install DIR  put the GLB and its entry into this airport folder, scenery/KIAD unless another is named, if every measure passes
    --draft        end well though a measure fails, so that a builder sends the files back
    --break X,Y    build it wrong on purpose, to see gates fail (BREAKS has the names)

How it is put together: the roof is one closed shell, a section carried along u and cut by 64 slots (terminal_roof). Every column is one closed
shape from the floor to the end of its fin (terminal_columns). Base, corridor and both roads are one closed shape too, with several sections side
by side (terminal_base). Glass, bars, door fronts and lamps (terminal_glass), skylights and canopies are closed shapes of their own that end inside
what they touch. All sizes stand in terminal_sizes, the pictures in terminal_pictures, the measures in terminal_checks, the views in terminal_stills.

Axes: metres, Z up. u is +X along bearing 90.65, v is +Y along bearing 0.65, h is Z over the apron. Zero is the old tower's axis.

Sources: "brief" is docs/modelling/briefs/kiad-main-terminal.md, whose tables give the sizes. L is lidar, M a photo with a solved camera, S chosen
because no source shows it.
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
from kiad.terminal_base import build_base, build_canopies, build_corridor_roof, build_east_block, build_rails
from kiad.terminal_checks import measure_terminal
from kiad.terminal_columns import build_columns
from kiad.terminal_glass import build_bay, build_end
from kiad.terminal_pictures import make_materials
from kiad.terminal_roof import Section, Shell
from kiad.terminal_sizes import AXIS, COLUMNS, MATERIALS, SHEETED, SIDES, TILED
from kiad.terminal_stills import render

MODEL = "main-terminal.glb"
ENTRY = {  # brief, "Manifest"
    "id": "main-terminal", "modelFile": MODEL, "scale": 1,
    "position": {"lat": 38.951985, "lon": -77.447816, "height": 0, "rotation": AXIS}, "replaces": ["way/22739577"],
}  # fmt: skip
BREAKS = ("low", "slot")  # the lowest line moved to the middle, one slot left closed (brief, check 15)


def build(section, broken):
    rng = np.random.default_rng(469)
    solids = [Shell(section, broken).solid, *build_columns(section)]
    for side in SIDES:
        for k in range(len(COLUMNS) - 1):
            solids += build_bay(section, side, k, rng)
    for s in (-1, 1):
        solids += build_end(section, s, rng)
    solids += [build_base(), *build_corridor_roof(), *build_rails(), *build_canopies(), build_east_block()]
    return to_object("main-terminal", solids, make_materials(section))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", type=Path, nargs="?", const=REPO / "scenery" / "KIAD", help="the airport folder the GLB and its entry go into")
    parser.add_argument("--views", default="")
    parser.add_argument("--samples", type=int, default=48)
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", default="", help="build it wrong on purpose, to see gates fail: names from BREAKS, with commas")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    broken = set(filter(None, wanted.broken.split(",")))
    if not broken <= set(BREAKS):
        parser.error(f"--break knows {', '.join(BREAKS)}")
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path, section = out / MODEL, Section()
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(Section(broken), broken)], path)
        glb.slim(path, tuple(name for name in MATERIALS if name not in (*TILED, *SHEETED)))
    report = measure_terminal(path, out / "main_terminal_measures.json", section)
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if wanted.install:
        if report.failed or broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        manifest.install(wanted.install, "KIAD", path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
