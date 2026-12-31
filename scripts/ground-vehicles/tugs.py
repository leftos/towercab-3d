"""The two pushback tugs the app draws at the nose of an aircraft being pushed back.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/ground-vehicles/tugs.py -- --out .tmp/scenery/ground-vehicles

    --out DIR      where tug-towbar.glb, tug-towbarless.glb, a measures file for each and any stills go
    --install      also copy both GLBs to src/renderer/public
    --views a,b    also render the stills whose names begin so, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLBs already in --out
    --break NAME   build one fault on purpose, to prove its gate: "gate" leaves a gate closed, "roof" raises both roofs, "sleeve" leaves the
                   bar's eye behind when the bar is stretched, "transport" moves the bar's wheels nearer to the pin, "wheel" moves a wheel
                   off its pivot, "beacon" takes the beacon's material away

The parts, all in this folder:

    tug_shapes.py        how closed shapes are made, cut into and painted
    tug_parts.py         paints, and the parts both tugs have
    tug_towbar.py        the tow-bar tug and its bar
    tug_towbarless.py    the towbarless tug
    tug_checks.py        the brief's gates
    tug_stills.py        the stills and their stand-ins

The specification is docs/modelling/briefs/pushback-tugs.md.
"""

import argparse
import shutil
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(REPO / "scripts" / "scenery"), str(Path(__file__).resolve().parent)]
sys.dont_write_bytecode = True  # leave no cache folders in the repo

import tug_towbar
import tug_towbarless
from common import glb, views
from common.mesh import to_object
from common.textures import material
from tug_checks import measure_tug
from tug_parts import Paints, moved
from tug_shapes import finished
from tug_stills import render

PUBLIC = REPO / "src" / "renderer" / "public"
FILES = ("tug-towbar", "tug-towbarless")
FAULTS = ("gate", "roof", "sleeve", "transport", "wheel", "beacon")


def make_materials(broken):
    """The brief's four materials. The body's and the lamps' paints are in the vertex colours."""
    glass = material("glass", "#161C20", roughness=0.12, reflection=2.0)
    next(n for n in glass.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Alpha"].default_value = 0.60
    return {
        "body": material("body", roughness=0.95),
        "glass": glass,
        "lamps": material("lamps", "#CBCBCB", roughness=0.40, glow=(1.0, 1.0, 1.0)),
        "beacon": material("lights" if broken == "beacon" else "beacon", "#E88A1A", roughness=0.40, glow=(1.0, 0.45, 0.05)),
    }


def nodes_of(name, paints, broken):
    """The parts of each node of a file."""
    if name == "tug-towbar":
        kind, axles = tug_towbar, tug_towbar.AXLES
        nodes = {**tug_towbar.bar(paints), "tug": tug_towbar.tug(paints)}
    else:
        kind, axles = tug_towbarless, tug_towbarless.AXLES[::-1]
        nodes = {"tug": tug_towbarless.tug(paints), **tug_towbarless.gates(paints)}
    nodes |= {node: kind.wheels(paints, axle) for node, axle in zip(("wheels_front", "wheels_rear"), axles, strict=True)}
    return with_fault(nodes, broken)


def with_fault(nodes, broken):
    """One fault for the proof of the gates."""
    if broken == "roof":
        moved([w for w in nodes["tug"] if w.name in {"roof", "beacon", "beacon foot"}], (0, 0, 0.10))
    if broken == "wheel":
        moved(nodes["wheels_front"], (0.05, 0, 0))
    if broken == "transport" and "bar_eye" in nodes:
        moved([w for w in nodes["bar_eye"] if w.name in {"bar wheel", "axle", "bar arm"}], (0.70, 0, 0))
    return nodes


def build(name, out, broken):
    views.clear_scene()
    materials = make_materials(broken)
    nodes = {node: [finished(part) for part in parts] for node, parts in nodes_of(name, Paints(), broken).items()}
    count = {}
    for solid in (s for solids in nodes.values() for s in solids):
        count[solid.name] = count.get(solid.name, 0) + len(solid.triangles)
    print("PARTS, triangles", name, dict(sorted(count.items(), key=lambda part: -part[1])))
    path = out / f"{name}.glb"
    glb.export([to_object(node, solids, materials) for node, solids in nodes.items()], path)
    glb.slim(path, {made.name for made in materials.values()})


def arguments():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLBs already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", choices=("", *FAULTS), default="", help="build a fault in, to prove its gate")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    if wanted.broken and wanted.install:
        raise SystemExit("only the brief's own model is installed, never one with a fault")
    return wanted


def install(out):
    for name in FILES:
        shutil.copyfile(out / f"{name}.glb", PUBLIC / f"{name}.glb")
        print("INSTALLED", PUBLIC / f"{name}.glb")


def main():
    wanted = arguments()
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    failed = []
    for name in FILES:
        if not wanted.no_build:
            build(name, out, wanted.broken)
        report = measure_tug(out / f"{name}.glb", out / f"{name}_measures.json", wanted.broken)
        failed += [f"{name}: {row['measure']}" for row in report.failed]
    if wanted.views:
        failed += [row["measure"] for row in render(out, wanted.views.split(",")).failed]
    if wanted.install:
        if failed:
            raise SystemExit("not installed: a measure failed")
        install(out)
    if failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(failed))
    print("FAILED", failed)


main()
