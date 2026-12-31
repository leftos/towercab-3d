"""KSFO Superbay hangar: a square hall under fourteen folded roof slopes, with a raised trough along its middle.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/ksfo/superbay_hangar.py -- --out .tmp/scenery/ksfo

    --out DIR      where the GLB, superbay_hangar_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out
    --masses       everything in one grey, for judging the shape
    --break NAME   build it wrong on purpose (BREAKS), to look at the fault
    --prove        build every fault of BREAKS in turn, and fail the run unless the gate named beside it fails

How it is put together: roof, rims, fascias, gable walls, door leaves and skirt are one closed shape, laid out on the brief's
tables, with the wells of the roof sunk into it. The lean-to, the two floors before the doors and the two under the tan panels are
closed shapes of their own that end 3 cm inside it; plant, aerials, rails and lamps are closed boxes that stand in it. Ribs, seams and
the light of the lamps are images drawn here. The GLB is then read back from disk and measured.

Axes: metres, Z up, the middle of the hangar at ground level is the origin. +X (u) points to compass bearing 27.8, along the
raised trough and away from the tower, and +Y (v) to 297.8. "End" is a gable, -1 toward the tower; "side" is a door side, 1 at +v.

Sources in the comments: "brief" is docs/modelling/briefs/ksfo-superbay-hangar.md. L is lidar, M measured on solved photos and
films, N the NAIP aerial photos, F read off photos, I inferred, S settled in the brief without a source, "chosen" a choice made here.
"""

import argparse
import json
import sys
from itertools import pairwise
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, Solid, box, ground_shade, normalised, to_object, upright

# ---------------------------------------------------------------- where it stands
AXIS = 27.8  # bearing of +X (dossier, L)
LATITUDE, LONGITUDE = 37.6265541, -122.3764851  # the middle of the hangar (brief, L)
SKIRT = -5.0  # brief
SUNK, APART = 0.03, 0.03  # how far a block ends inside the hangar (brief); how much deeper each block's foot lies (chosen)

# ---------------------------------------------------------------- roof: |v| and height (L)
FASCIA_V, ROOF_V = 85.8, 85.2  # over the doors: the fascia's face, and where the inside of its rim meets the roof (L, S)
RIDGE = ((15.9, 38.05), (25, 36.7), (40, 34.6), (60, 31.7), (75, 29.6), (83, 28.5), (85.2, 28.2))
VALLEY = ((15.9, 26.0), (25, 26.1), (40, 26.2), (60, 26.5), (75, 26.8), (83, 26.95), (85.2, 27.0))
DARK_FROM = 70.4  # |v| where the dark strips before the doors begin (N, M)
# The tables' columns and the dark strips' edge, with others between, so that flat faces follow the twist of the folds (chosen).
COLUMNS = (15.9, 18.2, 20.4, 22.7, 25, 28.5, 32, 36, 40, 45, 50, 55, 60, 65, DARK_FROM, 75, 83, 85.2)
FOLD = 17.08  # from ridge to ridge (L)
RIDGES = [-59.75 + FOLD * k for k in range(8)]  # u (L)
VALLEYS = [u + FOLD / 2 for u in RIDGES[:-1]]
GUTTER_WIDE, CAP_WIDE = 1.0, 0.5  # the white strip along each valley, and the pale cap along each ridge of the dark strips (N, M)
SPINE_FLAT, SPINE_LOW, SPINE_RISE, SPINE_V = 4.4, 34.2, 0.3575, 15.9  # |v| of its level middle, height, rise a metre, rims (L)

# ---------------------------------------------------------------- paints of the roof (N, M): material and tone
PATCHED = 1  # the side whose end slope toward the tower is patched
DARK, PALE, PLAIN = ("grey roof", 1.0), ("roof", 0.82), ("roof", (0.74, 0.76, 0.78))
WORN = ("roof", tuple(0.9 * c for c in PLAIN[1]))
# The bands of the patched slope from the spine out, each up to |v|. The brief's dark line 0.3 m wide at 35.3 is a band of its own.
PATCHES = (
    (16.8, DARK), (19.6, PALE), (20.3, DARK), (22.0, PALE), (29.7, DARK), (30.4, PALE), (31.0, DARK), (35.15, PALE), (35.45, DARK),
    (36.2, PALE), (39.0, DARK), (41.6, PALE), (48.7, DARK), (51.9, PALE), (52.4, DARK), (55.5, PALE), (72.8, PLAIN), (73.3, DARK),
    (ROOF_V, WORN),
)  # fmt: skip
# The fold beside the end toward the tower: on each side the |v| between which it is dark, and the tone.
DARK_FOLD = {1: (50, ROOF_V, 0.85), -1: (34, DARK_FROM, (0.92, 0.95, 1.0))}
FAR_TONE = 0.97  # the end slopes away from the tower, and both trapezoids

# ---------------------------------------------------------------- on the spine (L)
# The fourth pair of wells is short: the lidar has level roof as far as 54.0 there, and NAIP shows the same.
WELLS = ((-59.35, -51.4), (-25.25, -17.3), (17.5, 25.4), (54.2, 59.35))  # u of the curbs' outer faces
WELL_V, WELL_SPLIT, CURB, WELL_FLOOR = 4.0, 0.45, 0.25, 31.25  # |v|, half the bar between two wells, the curb's width, height
# At 35.05 the lidar has only the thin line of a guard rail: of the returns on the curb one in twenty, and most at 34.3 to 34.7. The
# film of 3 February 2026 shows no pale block over the spine's end either.
CURB_TOP, GUARD_TOP, GUARD = 34.45, 35.05, 0.06  # the rail's thickness (chosen)
WELL_TONE, WELL_SIDE_TONE = 0.55, 0.45  # brief
STAIN = ((17.0, 0.88, 0.04), (51.0, 0.95, 0.02))  # as far as |u|: the mean tone and its spread (N, brief; the spread chosen)
FALL, ROOT = 0.05, SPINE_LOW - 0.30  # how far a box's top falls; the foot of all that stands in the spine's middle, also on a curb (brief)
PLANT = (((10.6, 13.3), (-4.2, 0.6), 36.5), ((-48.7, -47.5), (-1.7, -0.5), 35.7))  # L
RAIL_U, RAIL_V, RAIL_TOP = -51.525, (-3.0, -1.0, 1.0, 3.0), 36.1  # on the first wells' curb (L; the brief has it at -51.6)
# u, v and top (L). Those the lidar has just over the edge of a well stand on its curb, up to 0.27 m from their place there. The lidar's
# returns at the one with the cross-bar end at 39.8, those of the second at 41.3, and the February film agrees.
AERIALS = (
    (-55.0, 0.0, 40.0), (-55.0, -3.875, 41.3), (-59.225, 0.7, 40.3), (-58.9, 3.875, 39.4), (-57.6, -3.875, 38.4), (-57.0, 4.1, 38.3),
    (57.9, 4.1, 38.8),
)  # fmt: skip
POLE, CROSS_BAR = 0.10, (2.4, 39.6, 0.06)  # its thickness; on the first pole: length, height (L, M) and thickness (chosen)
POST, POST_V, POST_TOP = 0.12, 15.75, 39.4  # on both rims at every ridge (L)

# ---------------------------------------------------------------- lamps (L, M)
BARS, BAR_V, LAMPS = 1.35, (-54.3, 54.5), 9  # the outer bars: from lamp to lamp, their middles; lamps in every bar
BAR_U, BAR_Z = -70.35, (24.62, 24.95)
MIDDLE_BARS, MIDDLE_U, MIDDLE_Z = 1.25, -69.68, (23.6, 23.9)  # the bar on the tan panel
LAMP_WIDE, LENS = 1.0, (0.9, 0.25)
CUBE, CUBE_Z = 0.5, 26.6  # the lamps on the fascias over the doors: size, and the height of their middle
CUBE_U = (-68.4, *VALLEYS, 68.4)

# ---------------------------------------------------------------- gable ends, |u| at the south-west and the north-east one (L)
GUTTER_U, FASCIA_U = {-1: 68.0, 1: 68.2}, {-1: 69.10, 1: 69.35}
WALL_U, STRIP_U = {-1: 69.04, 1: 69.30}, {-1: 68.72, 1: 68.98}
PANEL_U, BASE_U = {-1: 68.35, 1: 68.60}, {-1: 68.0, 1: 68.2}
# |v| and height. The table has both level as far as 14: here as far as 15.9, 0.03 m off, so that the ends' planes meet in one point.
GUTTER = ((15.9, 26.2), (25, 26.35), (45, 26.6), (65, 26.9), (80, 27.15), (84.5, 27.2), (85.8, 27.25))
RIM = ((15.9, 26.46), (25, 26.65), (45, 26.94), (65, 27.21), (80, 27.46), (84.5, 27.55), (85.8, 27.8))
FASCIA_DEEP, DOOR_FOOT = 1.40, 26.2  # the gable fascia's height; the foot of the fascia over the doors, which the corners share (M, L)
SOFFIT_RISE = 0.10 / 0.38  # the fascia's underside climbs inward, so that no level face lies there (chosen)
WALL_V, WALL_TOP, STRIP_FOOT = 82.95, 24.80, 24.86  # L
STRIP_DARK, STRIP_TONE = 0.40, 0.22  # brief: the dark line under the fascia, 0.13 to 0.26 of the wall in the February film (M)
STEP_DARK = 0.25  # tone of the step under that strip: nearly level, it catches the sun as a pale line where the fascia would shade it

# ---------------------------------------------------------------- what is on the gable walls: v and height (L, M)
PANEL_V, PANEL_FOOT, FOOT_RISE = 14.9, 4.85, 0.06  # L, M; how far the panel's foot climbs inward (chosen)
BASE_TINT = (0.70, 0.64, 0.56)  # of the cream paint (brief): a tint over 1 on the tan one would be cut to 1 in the file
JOINTS = (((69.475, 69.925), (SKIRT, WALL_TOP)), ((32.625, 33.175), (18.2, WALL_TOP)))  # M
VENT, VENT_TONE = ((-80.25, -79.35), (20.7, 22.1)), 0.55  # M, two films; brief
PALE_SHEETS = (((33.4, 34.6), (10.4, 18.2)), ((44.4, 46.2), (5.0, 10.6)), ((47.1, 48.3), (5.0, 10.6)))  # M
OCHRE_SHEETS = (((52.4, 53.1), (5.0, 10.6)), ((38.6, 39.4), (5.0, 10.6)))  # M
PALE_TINT, OCHRE_TINT = (0.87, 0.95, 1.00), (1.00, 0.95, 0.88)  # brief: they differ from the wall in tint, hardly in lightness
DIRT = ((11.0, 15.5, 0.86), (18.8, 22.6, 0.80))  # on the tan panel: heights and tone (brief)
DIRT_MARGIN, DIRT_ELSE, DIRT_FADE = 1.4, 0.93, 0.8  # clean margin at the sides, tone of the rest, width of the soft edges (brief)
EAVE_TONE, EAVE_FADE = 0.80, 1.5  # the shade under the fascias, and how far down it reaches (brief)

# ---------------------------------------------------------------- doors (L)
DOOR_RIM = {"ridge": 28.6, "valley": 27.8}  # its top; the corners are as high as the valleys (L)
LEAF_END, LEAF_STEP, OUTER_V, INNER_V, LEAF_TOP = 68.2, 34.3, 83.75, 84.62, 24.7
HEAD_BAND, BAND_TONE = (21.7, 24.3), 0.45  # on the inner leaves (M)
MIDDLE_LINE, MIDDLE_TONE, STEP_TONE = 0.35, 0.60, 0.45  # M, brief, brief
FLOOR_V, FLOOR_TOP, FLOOR_TONE = 85.6, (0.30, 0.12), 0.30  # S: its outer edge, its height at the leaves and there

# ---------------------------------------------------------------- lean-to (L, M)
LEAN_U, LEAN_V, LEAN_TOP = 78.7, (-79.9, -24.8), (7.70, 7.05)  # its top at the hangar's wall and at the outer edge (L)
LEAN_BAND, LEAN_BAND_TONE = 0.85, 0.80  # M, brief
# From the photo of 6 December 2025, fitted to the lidar's ends of the lean-to.
ROLLERS = (  # v, height (M) and tone (brief)
    ((-53.3, -48.5), 5.0, 0.70), ((-59.4, -54.5), 5.0, 0.70), ((-65.5, -60.6), 5.0, 0.70), ((-71.6, -66.8), 5.0, 0.70),
    ((-76.9, -73.9), 3.9, 0.86),
)  # fmt: skip
ROLLER_LINE = 0.15  # brief: the dark line at their heads
LEAN_WINDOWS = (((-35.9, -34.4), (5.1, 5.7)), ((-38.3, -36.9), (5.1, 5.7)), ((-46.0, -42.2), (4.3, 4.7)))  # M

# ---------------------------------------------------------------- colours (brief, "Materials", set on the app's stills) and roughness
PAINTS = {
    "cream": ("gable_cream", "#D1CAB7", 0.65),
    "tan": ("panel_tan", "#989077", 0.70),
    "door": ("door_pale", "#D3D4D0", 0.60),
    "fascia": ("fascia_buff", "#A5A297", 0.65),
    "roof": ("roof_cream", "#C9C5B8", 0.90),
    "grey roof": ("roof_dark", "#8E9290", 0.90),
    "white": ("spine_white", "#D8D4C7", 0.90),
    "lean": ("lean_grey", "#989C9C", 0.65),
    "gap": ("dark_gap", "#3A3C3E", 0.90),
    "steel": ("steel", "#8C9194", 0.60),
    "lens": ("flood_lens", "#6F7376", 0.40),  # dark by day, as in two films
}
SOFFIT_TONE = 0.60  # the fascia's underside (look guide, section 6: the least under a soffit)
MASSES_GREY = "#B9BDBF"

# ---------------------------------------------------------------- images, drawn here (brief, "Images")
TILE = 512
# Metres; upright ribs 0.175 m apart (M); strength. At 0.25 a sun along the wall drew stripes 18 L* deep from 300 m.
RIB_TILE, RIBS, RIB_SLOPE = 5.6, 32, 0.08
SEAM_TILE, SEAMS, SEAM_WIDE, SEAM_TONE, SEAM_SLOPE = 4.8, 8, 0.03, 0.92, 0.30  # metres; seams 0.60 m apart (S); brief
SHEETS = (1.0, 0.975, 0.99, 0.97, 0.995, 0.98, 0.97, 0.99)  # the tones of the sheets between them, up to 1 L* apart (chosen)

# ---------------------------------------------------------------- night (M, the film of 17 August 2026; brief, "Night")
LENS_GLOW = (0.90, 0.95, 1.0)
GLOW, GLOW_WIDE, GLOW_HIGH, GLOW_FOOT, STRIPS = 1024, 172.0, 32.0, -5.0, 4  # pixels; metres of one strip, its lowest height; strips
FAR_STRIP = 2  # the strip the wall away from the tower takes its light from: a black one
WALL_LIGHT_V = (0, 8, 14, 16, 26, 36, 44, 50, 54, 58, 64, 74, 82)  # |v|
WALL_LIGHT = {  # linear luminance by height, set on the app's stills, where the night sky adds to it
    4: (0.076, 0.074, 0.072, 0.050, 0.053, 0.060, 0.074, 0.090, 0.100, 0.094, 0.076, 0.058, 0.054),
    11: (0.080, 0.076, 0.072, 0.050, 0.053, 0.060, 0.074, 0.090, 0.100, 0.094, 0.076, 0.058, 0.054),
    14: (0.105, 0.088, 0.076, 0.051, 0.054, 0.062, 0.078, 0.098, 0.110, 0.102, 0.080, 0.058, 0.054),
    18: (0.120, 0.100, 0.080, 0.052, 0.056, 0.064, 0.080, 0.108, 0.135, 0.125, 0.088, 0.058, 0.054),
}
FOOT_LIGHT, LIGHT_BLUR = 0.85, 2.0  # at the ground, of the light at 4 m; metres
DOOR_LIGHT, STRIPE_LIGHT, STRIPE_WIDE, STRIPE_Z = 0.055, 0.080, 4.0, (8.0, 24.0)  # under each lamp a soft stripe that fades downward

# Faults built on purpose: the constants that are changed, and the gate that has to fail.
BREAKS = {
    "skirt": ({"SKIRT": -4.0}, "3"),
    "ridges": ({"RIDGE": tuple((v, z - 0.3) for v, z in RIDGE)}, "4"),
    "valleys": ({"VALLEY": tuple((v, z + 0.3) for v, z in VALLEY)}, "5"),
    "spine": ({"SPINE_RISE": 0.0}, "6"),
    "ends": ({"GUTTER_U": {-1: 66.0, 1: 66.0}}, "7"),
    "rims": ({"RIM": tuple((v, z + 0.05) for v, z in GUTTER)}, "8"),
    "wall": ({"PANEL_U": WALL_U, "BASE_U": WALL_U}, "9"),
    "base": ({"BASE_TINT": (0.44, 0.40, 0.33)}, "9"),
    "tint over 1": ({"BASE_TINT": (1.14, 1.16, 1.20)}, "tone"),
    "joints": ({"JOINTS": ()}, "10"),
    "vent": ({"VENT_TONE": 1.0}, "10"),
    "sheets": ({"PALE_TINT": OCHRE_TINT, "OCHRE_TINT": PALE_TINT}, "10"),
    "leaves": ({"INNER_V": OUTER_V}, "11"),
    "head": ({"DOOR_FOOT": LEAF_TOP}, "12"),
    "floor": ({"FLOOR_TOP": (0.60, 0.50)}, "13"),
    "recess floors": ({"build_recess_floor": lambda end: Solid("recess floor")}, "13"),
    "patches": ({"PATCHED": -1}, "14"),
    "aerials": ({"AERIALS": AERIALS[:-1]}, "15"),
    "wells": ({"WELLS": WELLS[1:]}, "15"),
    "rollers": ({"ROLLERS": tuple((v, top, 0.55) for v, top, _ in ROLLERS)}, "15"),
    "lean-to": ({"LEAN_TOP": (7.4, 6.8)}, "16"),
    "north-east light": ({"FAR_STRIP": 0}, "17"),
    "light": ({"WALL_LIGHT": {z: tuple(1.2 * n for n in row) for z, row in WALL_LIGHT.items()}}, "17"),
}


# ================================================================ heights
def along(table, v):
    """The height a table gives at a distance from the middle."""
    return float(np.interp(abs(v), *zip(*table)))


def rim_foot(v):
    """The lower edge of a gable's fascia. At the corners it runs into the foot of the fascia over the doors."""
    table = [(a, z - FASCIA_DEEP) for a, z in RIM[:-1]]
    return along([*table, (RIM[-1][0], DOOR_FOOT)], v)


def spine(v):
    return SPINE_LOW + SPINE_RISE * max(abs(v) - SPINE_FLAT, 0)


def fold_lines():
    """The lines that run from the spine to the doors: u, and how far each lies from ridge (0) to valley (1)."""
    edge, cap = GUTTER_WIDE / 2, CAP_WIDE / 2
    lines = [(u + shift, abs(shift) / (FOLD / 2)) for u in RIDGES for shift in (-cap, 0.0, cap) if RIDGES[0] <= u + shift <= RIDGES[-1]]
    lines += [(u + shift, 1 - abs(shift) / (FOLD / 2)) for u in VALLEYS for shift in (-edge, 0.0, edge)]
    return sorted(lines)


def end_lines(end, side):
    """The same between the last ridge (0) and a gable's gutter (1). The patched slope has no cap: its bands run from edge to edge."""
    ridge, gutter = RIDGES[-1] if end > 0 else RIDGES[0], end * GUTTER_U[end]
    cap = [] if (end, side) == (-1, PATCHED) else [(ridge + end * CAP_WIDE / 2, CAP_WIDE / 2 / abs(gutter - ridge))]
    return [(ridge, 0.0), *cap, (gutter, 1.0)]


def columns(u, side):
    """|v| of the points on one of those lines. The end slopes twist most and have twice as many; paint is cut where it changes."""
    found = list(COLUMNS)
    if not RIDGES[0] < u < RIDGES[-1]:
        found = sorted(found + [(a + b) / 2 for a, b in pairwise(COLUMNS) if b - a > 2.5])
    if u <= RIDGES[0] and side == PATCHED:
        bands = [edge for edge, _ in PATCHES]
        return sorted({COLUMNS[0], *bands, *(a for a in found if min(abs(a - edge) for edge in bands) > 0.4)})
    if RIDGES[0] < u <= VALLEYS[0]:
        found += DARK_FOLD[side][:2]
    return sorted(set(found))


def fold_paint(side, lines, a):
    """Material and tone of a fold at a place |v|. lines are the two it lies between."""
    parts = [part for _, part in lines]
    if min(parts) > 1 - GUTTER_WIDE / FOLD - 1e-6:
        return "white", 1.0
    low, high, tone = DARK_FOLD[side]
    if a > DARK_FROM and max(parts) < CAP_WIDE / FOLD + 1e-6:
        return "roof", 1.0
    if max(u for u, _ in lines) <= VALLEYS[0] and low < a < high:
        return "grey roof", tone
    return ("grey roof" if a > DARK_FROM else "roof"), 1.0


def end_paint(end, side, lines, a):
    """The same on an end slope."""
    if (end, side) == (-1, PATCHED):
        return next(look for edge, look in PATCHES if a < edge)
    tone = FAR_TONE if end > 0 else 1.0
    cap = max(part for _, part in lines) < 0.5
    return ("grey roof" if a > DARK_FROM and not cap else "roof"), tone


def fold(low, v):
    return along(RIDGE, v) + (along(VALLEY, v) - along(RIDGE, v)) * low


def climb(table, v):
    """How steeply a table rises away from the middle, evened out over 2 m to both sides."""
    low, high = max(v - 2, table[0][0]), min(v + 2, table[-1][0])
    return (along(table, high) - along(table, low)) / (high - low)


def eave_shade(z, top):
    return EAVE_TONE + (1 - EAVE_TONE) * min(max((top - z) / EAVE_FADE, 0), 1)


def dirt(p):
    """The old dirt on the tan panel: clean at both sides, darkest high up."""
    ramp = lambda inside: min(max(inside / DIRT_FADE + 0.5, 0), 1)
    tone = DIRT_ELSE
    for low, high, dark in DIRT:
        tone += (dark - DIRT_ELSE) * min(ramp(p[2] - low), ramp(high - p[2]))
    return 1 + (tone - 1) * ramp(PANEL_V - DIRT_MARGIN - abs(p[1]))


def rectangle(u, v):
    """The corners of a rectangle seen from above, anticlockwise."""
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def stain_spots():
    """Places on the spine's level middle and their tones: old dirt in uneven patches 2 to 4 m long, none of it beside a well's edge."""
    rng = np.random.default_rng(698)
    spots, u, (_, last) = {}, -STAIN[-1][0], STAIN
    while u < last[0]:
        _, tone, spread = STAIN[0] if abs(u) < STAIN[0][0] else last
        for v in (-3.9, -2.0, 0.0, 2.0, 3.9):
            p = (u + rng.uniform(-0.5, 0.5), v + (0 if abs(v) > 3 else rng.uniform(-0.6, 0.6)))
            if not any(a - 0.4 < p[0] < b + 0.4 for a, b in WELLS):
                spots[tuple(round(x, 3) for x in p)] = tone + rng.uniform(-spread, spread)
        u += rng.uniform(2.0, 4.0)
    return spots


def mirrored(places):
    """Distances from the middle as places on both sides of it, in order."""
    return sorted({side * a for a in places for side in (-1, 1)})


def stacked(low, high, marks, plain):
    """The cells of one column of a wall from low to high: the marks (from, to, material, tone) and the plain wall between them."""
    cells, at = [], low
    for start, end, *look in sorted(marks):
        start, end = max(start, low), min(end, high)
        if start > at:
            cells.append((at, start, *plain))
        cells.append((start, end, *look))
        at = end
    return [*cells, (at, high, *plain)] if at < high else cells


def wall(solid, place, columns, facing, cuts=(), shade=lambda p: 1.0):
    """An upright wall of flush cells, each with a material and a tone.

    columns run along the wall: from, to and the cells from stacked(). place(x, z) is the point at a place along it and a height.
    cuts are heights where the shade changes. Returns the heights of the points on each upright line, for what joins on there.
    """
    lines = {}
    for a, b, cells in columns:
        rows = {z for cell in cells for z in cell[:2]}
        rows |= {z for z in cuts if min(rows) < z < max(rows)}
        for x in (a, b):
            lines[x] = lines.get(x, set()) | rows
    lines = {x: sorted(rows) for x, rows in lines.items()}
    for a, b, cells in columns:
        for low, high, material, tone in cells:
            edges = [[place(x, z) for z in lines[x] if low <= z <= high] for x in (a, b)]
            look = lambda p, tone=tone: shade(p) * np.asarray(tone(p) if callable(tone) else tone)
            solid.strip(*edges, material, facing, shade=look)
    return lines


# ================================================================ the hangar, one closed shape
class Hangar:
    def __init__(self):
        self.solid = Solid("hangar")
        self.lines = fold_lines()
        self.spine()
        for side in (-1, 1):
            self.folds(side)
            self.door_rim(side)
            self.doors(side)
        for end in (-1, 1):
            self.roof_end(end)
            self.gable_rim(end)
            self.gable(end)
            for side in (-1, 1):
                self.under_fascia(end, side)
                self.corner(end, side)
        self.bottom()

    # ------------------------------------------------------------ roof
    def spine(self):
        """The trough: its level middle with the wells, a strip along u on each side, and its upright outer sides down to the folds."""
        rows = [[upright(u, v, spine(v)) for u in RIDGES] for v in (-SPINE_V, -SPINE_FLAT, SPINE_FLAT, SPINE_V)]
        for one, two in (rows[:2], rows[2:]):
            self.solid.strip(one, two, "white", (0, 0, 1))
        ring = [(u, -SPINE_FLAT) for u in RIDGES] + [(u, SPINE_FLAT) for u in RIDGES[::-1]]
        spots = stain_spots()
        shade = lambda p: spots.get((round(float(p[0]), 3), round(float(p[1]), 3)), 1.0)
        holes = [rectangle(well, (-WELL_V, WELL_V)) for well in WELLS]
        self.solid.flat(ring, lambda x, y: SPINE_LOW, "white", holes, list(spots), shade=shade)
        for well in WELLS:
            self.wells(*well)
        for side, rim in ((-1, rows[0]), (1, rows[-1])):
            self.solid.strip(rim, [upright(u, side * SPINE_V, fold(low, SPINE_V)) for u, low in self.lines], "white", (0, side, 0))

    def wells(self, a, b):
        """A pair of open wells in the spine's middle, with a low curb round both and a bar between them."""
        outer, foot = rectangle((a, b), (-WELL_V, WELL_V)), WELL_FLOOR
        holes = [rectangle((a + CURB, b - CURB), sorted((side * WELL_SPLIT, side * (WELL_V - CURB)))) for side in (-1, 1)]
        top = lambda x, y: CURB_TOP if abs(y) > WELL_V - 0.01 else CURB_TOP - FALL
        self.solid.flat(outer, top, "white", holes)
        for ring, low, tone, way in ((outer, SPINE_LOW, 1.0, 1), *((hole, foot, WELL_SIDE_TONE, -1) for hole in holes)):
            for p, q in zip(ring, ring[1:] + ring[:1]):
                out = (way * (q[1] - p[1]), way * (p[0] - q[0]), 0)
                self.solid.face([(*p, low), (*q, low), (*q, top(*q)), (*p, top(*p))], "white", None, None, tone, out)
        for hole in holes:
            self.solid.face([(*p, foot) for p in hole], "white", None, None, WELL_TONE, (0, 0, 1))

    def slope(self, side, lines, tables, run, paint):
        """A slope that is straight across and twists a little along v, between two of the lines that run from the spine to the doors.

        lines are two pairs: u, and how far that line lies from the first table (0) to the second (1). run is the way in u from the
        one to the other. paint gives material and tone at a place |v|. The normals turn evenly along v, or the twist shows as a
        pattern of triangles.
        """
        one, two = tables
        rows = []
        for u, part in sorted(lines, key=lambda line: line[1]):
            row = []
            for a in columns(u, side):
                point = upright(u, side * a, along(one, a) + (along(two, a) - along(one, a)) * part)
                rise = climb(one, a) + (climb(two, a) - climb(one, a)) * part
                row.append((a, point, upright((along(one, a) - along(two, a)) / run, -side * rise, 1.0)))
            rows.append(row)
        # Each piece is cut from the ridge near the spine to the valley further out: that lies closer to the lidar than the other way.
        (p, q), i, j = rows, 0, 0
        while i < len(p) - 1 or j < len(q) - 1:
            if j < len(q) - 1 and (i == len(p) - 1 or q[j + 1][0] <= p[i + 1][0]):
                corner, j = (p[i], q[j], q[j + 1]), j + 1
            else:
                corner, i = (p[i], q[j], p[i + 1]), i + 1
            material, tone = paint(sum(c[0] for c in corner) / 3)
            self.solid.face([c[1] for c in corner], material, None, [c[2] for c in corner], [tone] * 3, (0, 0, 1))

    def folds(self, side):
        for one, two in pairwise(self.lines):
            run = FOLD / 2 if one[1] < two[1] else -FOLD / 2
            self.slope(side, (one, two), (RIDGE, VALLEY), run, lambda a, lines=(one, two): fold_paint(side, lines, a))

    def gutter_line(self, end, side):
        """The gutter behind a gable's rim, from the spine's side to the corner."""
        return [upright(end * GUTTER_U[end], side * a, along(GUTTER, a)) for a in columns(end * GUTTER_U[end], side)]

    def roof_end(self, end):
        """Everything from the last ridge down to a gable's gutter: a slope on each side, and three planes that meet under the spine."""
        ridge, gutter, up = RIDGES[-1] if end > 0 else RIDGES[0], end * GUTTER_U[end], (end, 0, 1)
        top = {side * a: upright(ridge, side * a, spine(a)) for side in (-1, 1) for a in (SPINE_FLAT, SPINE_V)}
        foot = {side: upright(gutter, side * SPINE_V, along(GUTTER, SPINE_V)) for side in (-1, 1)}
        self.solid.face([top[-SPINE_FLAT], top[SPINE_FLAT], foot[1], foot[-1]], "roof", None, None, FAR_TONE, up)
        for side in (-1, 1):
            self.solid.face([top[side * SPINE_FLAT], top[side * SPINE_V], foot[side]], "roof", facing=up)
            # The low upright wedge between that plane and the end slope is lit like them: in its own shade it drew a line of dots.
            self.solid.strip([top[side * SPINE_V]], self.end_edge(end, side, SPINE_V), "roof", (0, side, 0), normals=normalised((end, side * 0.3, 1)))
            for lines in pairwise(end_lines(end, side)):
                paint = lambda a, side=side, lines=lines: end_paint(end, side, lines, a)
                self.slope(side, lines, (RIDGE, GUTTER), gutter - ridge, paint)

    @staticmethod
    def end_edge(end, side, a):
        """The points of an end slope from the ridge to the gutter, at one place |v|."""
        high, low = along(RIDGE, a), along(GUTTER, a)
        return [upright(u, side * a, high + (low - high) * part) for u, part in end_lines(end, side)]

    def gable_rim(self, end):
        """The fascia over a gable, and the inside of its rim, which falls straight to the gutter."""
        gutter = [*self.gutter_line(end, -1)[::-1], *self.gutter_line(end, 1)]
        top = [upright(end * FASCIA_U[end], v, along(RIM, v)) for v in mirrored(a for a, _ in RIM)]
        self.solid.strip(gutter, top, "fascia", (-end, 0, 1))
        self.solid.strip(top, [self.fascia_foot(end, v) for v in mirrored(self.foot_places())], "fascia", (end, 0, 0))

    def door_rim(self, side):
        """The fascia over the doors, whose top follows the folds, and the inside of its rim."""
        roof = [upright(u, side * ROOF_V, fold(low, ROOF_V)) for u, low in self.lines[1:-1]]
        roof = [*self.end_edge(-1, side, ROOF_V)[::-1], *roof, *self.end_edge(1, side, ROOF_V)]
        knots = sorted([(u, DOOR_RIM["ridge"]) for u in RIDGES] + [(u, DOOR_RIM["valley"]) for u in VALLEYS])
        knots = [(-FASCIA_U[-1], RIM[-1][1]), *knots, (FASCIA_U[1], RIM[-1][1])]
        top = [upright(u, side * FASCIA_V, z) for u, z in knots]
        self.solid.strip(roof, top, "fascia", (0, -side, 1))
        self.solid.strip(top, self.door_foot(side, -FASCIA_U[-1], FASCIA_U[1]), "fascia", (0, side, 0))

    @staticmethod
    def door_foot(side, a, b):
        """The foot of the fascia over the doors between two u, with a point under each ridge and valley."""
        low, high = sorted((a, b))
        places = sorted({low, high, *(u for u in (*RIDGES, *VALLEYS, -LEAF_STEP, LEAF_STEP) if low < u < high)})
        return [upright(u, side * FASCIA_V, DOOR_FOOT) for u in (places if a < b else places[::-1])]

    # ------------------------------------------------------------ gable walls
    @staticmethod
    def foot_places():
        return (PANEL_V, *(a for a, _ in RIM))

    def fascia_foot(self, end, v):
        return upright(end * FASCIA_U[end], v, rim_foot(v))

    def soffit(self, end, inner, v):
        """A point of the fascia's underside, over the face that stands inner metres from the middle."""
        return upright(end * inner, v, rim_foot(v) + SOFFIT_RISE * (FASCIA_U[end] - inner))

    def gable(self, end):
        out = (end, 0, 0)
        lines = {side: self.outer_wall(end, side, out) for side in (-1, 1)}
        # The base, and the tan panel over it.
        foot, deep = PANEL_FOOT + FOOT_RISE, end * BASE_U[end]
        base = [(-PANEL_V, PANEL_V, [(SKIRT, foot, "cream", BASE_TINT)])]
        low = wall(self.solid, lambda v, z: upright(deep, v, z), base, out, GROUND_ROWS, lambda p: ground_shade(p[2]))
        face, top = end * PANEL_U[end], float(self.soffit(end, PANEL_U[end], 0)[2])
        half = DIRT_FADE / 2
        across = mirrored((PANEL_V, PANEL_V - DIRT_MARGIN + half, PANEL_V - DIRT_MARGIN - half))
        cuts = [top - EAVE_FADE, *(z + shift for *edges, _ in DIRT for z in edges for shift in (-half, half))]
        panel = [(a, b, [(PANEL_FOOT, top, "tan", dirt)]) for a, b in pairwise(across)]
        high = wall(self.solid, lambda v, z: upright(face, v, z), panel, out, cuts, lambda p: eave_shade(p[2], top))
        ledge = [[upright(deep, v, foot) for v in (-PANEL_V, PANEL_V)], [upright(face, v, PANEL_FOOT) for v in across]]
        self.solid.strip(*ledge, "gap", (end, 0, -1))
        ends = (-PANEL_V, PANEL_V)
        inner = [upright(face, v, top) for v in across]
        self.solid.strip([self.soffit(end, STRIP_U[end], v) for v in ends], inner, "fascia", (end, 0, -4), shade=lambda p: SOFFIT_TONE)
        for side in (-1, 1):
            self.cheek(end, side, lines[side][side * PANEL_V], low[side * PANEL_V], high[side * PANEL_V])

    def cheek(self, end, side, outer, base, panel):
        """The side of the recess: from the edge of the wall to the edges of base and panel."""
        v = side * PANEL_V
        front = [upright(end * WALL_U[end], v, z) for z in outer]
        back = [upright(end * BASE_U[end], v, z) for z in base] + [upright(end * PANEL_U[end], v, z) for z in panel]
        shade = lambda p: ground_shade(p[2]) * eave_shade(p[2], panel[-1])
        self.solid.strip(front, back[:-1], "cream", (0, -side, 0), shade=shade)
        # The head, round the step over the wall: a fan from the panel's last point under it.
        head = [front[-1], upright(end * STRIP_U[end], v, STRIP_FOOT), self.soffit(end, STRIP_U[end], v), back[-1]]
        self.solid.strip(head, back[-2:-1], "cream", (0, -side, 0), shade=shade)

    def marks(self, end):
        """What is let into the wall toward the tower: v from and to, heights, material and tone. The other wall is plain."""
        if end > 0:
            return []
        found = [(v, (*z, "gap", 1.0)) for v, z in JOINTS] + [(VENT[0], (*VENT[1], "cream", VENT_TONE))]
        found += [(v, (*z, "cream", PALE_TINT)) for v, z in PALE_SHEETS]
        return found + [(v, (*z, "cream", OCHRE_TINT)) for v, z in OCHRE_SHEETS]

    def wall_places(self, end, side):
        """v of the upright lines on one half of a gable wall, from the panel to the corner."""
        low, high = sorted((side * PANEL_V, side * WALL_V))
        found = {low, high} | {x for v, _ in self.marks(end) for x in v if low < x < high}
        return sorted(found, key=abs)

    def outer_wall(self, end, side, out):
        columns = []
        for a, b in pairwise(self.wall_places(end, side)):
            here = [mark for v, mark in self.marks(end) if v[0] < (a + b) / 2 < v[1]]
            columns.append((a, b, stacked(SKIRT, WALL_TOP, here, ("cream", 1.0))))
        shade = lambda p: ground_shade(p[2]) * eave_shade(p[2], WALL_TOP)
        face = end * WALL_U[end]
        return wall(self.solid, lambda v, z: upright(face, v, z), columns, out, (*GROUND_ROWS, WALL_TOP - EAVE_FADE), shade)

    def under_fascia(self, end, side):
        """One half of what lies between a gable wall and its fascia: the step, the strip set back over it, and the underside."""
        face, strip = end * WALL_U[end], STRIP_U[end]
        rows = [(a, rim_foot(a)) for a, _ in RIM]
        # Where the dark line under the fascia comes down to the strip's foot: from there to the middle the whole strip is dark.
        meets = float(np.interp(STRIP_FOOT + STRIP_DARK - SOFFIT_RISE * (FASCIA_U[end] - strip), *zip(*[(z, a) for a, z in rows])))
        places = sorted({PANEL_V, meets, WALL_V, *(a for a, _ in rows if a < WALL_V)})
        top = [self.soffit(end, strip, side * a) for a in places]
        foot = [upright(end * strip, side * a, STRIP_FOOT) for a in (PANEL_V, meets, WALL_V)]
        line = [foot[1], *(p - [0, 0, STRIP_DARK] for a, p in zip(places, top) if a > meets)]
        out = (end, 0, 0)
        step = [upright(face, v, WALL_TOP) for v in self.wall_places(end, side)]
        self.solid.strip(step, foot, "cream", (end, 0, 4), shade=lambda p: STEP_DARK)
        self.solid.strip(top, [foot[0], *line], "cream", out, shade=lambda p: STRIP_TONE)
        self.solid.strip(line, foot[1:], "cream", out)
        edge = [self.fascia_foot(end, side * a) for a in self.foot_places()]
        self.solid.strip(edge, top, "fascia", (end, 0, -4), shade=lambda p: SOFFIT_TONE)
        if side > 0:  # over the panel
            ends = (-PANEL_V, PANEL_V)
            edges = [[self.fascia_foot(end, v) for v in ends], [self.soffit(end, strip, v) for v in ends]]
            self.solid.strip(*edges, "fascia", (end, 0, -4), shade=lambda p: SOFFIT_TONE)

    def corner(self, end, side):
        """The dark notch between a gable wall and the outer leaf, and what closes it under the fascias."""
        rows = [SKIRT, *GROUND_ROWS]
        post = [upright(end * WALL_U[end], side * WALL_V, z) for z in (*rows, WALL_TOP - EAVE_FADE, WALL_TOP)]
        leaf = [upright(end * LEAF_END, side * OUTER_V, z) for z in (*rows, LEAF_TOP - EAVE_FADE, LEAF_TOP)]
        self.solid.strip(post, leaf, "gap", (end, side, 0), shade=lambda p: ground_shade(p[2]))
        strip = [upright(end * STRIP_U[end], side * WALL_V, STRIP_FOOT)]
        strip.append(self.soffit(end, STRIP_U[end], side * WALL_V))
        strip.insert(1, strip[-1] - [0, 0, STRIP_DARK])
        self.solid.face([post[-1], leaf[-1], strip[0]], "gap", facing=(0, 0, 1))
        self.solid.strip(strip, leaf[-1:], "gap", (end, side, 0))
        fascia = upright(end * FASCIA_U[end], side * FASCIA_V, DOOR_FOOT)
        self.solid.face([strip[-1], fascia, leaf[-1]], "gap", facing=(end, side, -4))

    # ------------------------------------------------------------ doors
    @staticmethod
    def leaf_places():
        """The feet of the leaves from u -68.2 to 68.2: u and |v|."""
        middle = MIDDLE_LINE / 2
        path = [(-LEAF_END, OUTER_V), (-LEAF_STEP, OUTER_V), (-LEAF_STEP, INNER_V), (-middle, INNER_V)]
        return path + [(-u, v) for u, v in path[::-1]]

    def doors(self, side):
        out, whole = (0, side, 0), (SKIRT, LEAF_TOP)
        shade = lambda p: ground_shade(p[2]) * eave_shade(p[2], LEAF_TOP)
        cuts = (*GROUND_ROWS, LEAF_TOP - EAVE_FADE)
        inner = [u for u, _ in self.leaf_places()[2:-2]]
        leaf = stacked(*whole, [(*HEAD_BAND, "door", BAND_TONE)], ("door", 1.0))
        columns = [(a, b, leaf if k != 1 else [(*whole, "door", MIDDLE_TONE)]) for k, (a, b) in enumerate(pairwise(inner))]
        edge = wall(self.solid, lambda u, z: upright(u, side * INNER_V, z), columns, out, cuts, shade)[LEAF_STEP]
        head = [upright(u, side * INNER_V, LEAF_TOP) for u in inner]
        self.solid.strip(head, self.door_foot(side, -LEAF_STEP, LEAF_STEP), "gap", (0, side, -1))
        for way in (-1, 1):
            ends = sorted((way * LEAF_STEP, way * LEAF_END))
            place = lambda u, z: upright(u, side * OUTER_V, z)
            rows = wall(self.solid, place, [(*ends, [(*whole, "door", 1.0)])], out, cuts, shade)[way * LEAF_STEP]
            step = [upright(way * LEAF_STEP, side * v, z) for v, z in ((OUTER_V, LEAF_TOP), (INNER_V, LEAF_TOP), (FASCIA_V, DOOR_FOOT))]
            front = [upright(way * LEAF_STEP, side * INNER_V, z) for z in edge]
            tone = lambda p: STEP_TONE * shade(p)
            self.solid.strip([place(way * LEAF_STEP, z) for z in rows], front, "door", (way, 0, 0), shade=tone)
            self.solid.face(step, "gap", facing=(way, 0, 0))
            head = [upright(way * u, side * OUTER_V, LEAF_TOP) for u in (LEAF_STEP, LEAF_END)]
            self.solid.strip(head, self.door_foot(side, way * LEAF_STEP, way * FASCIA_U[way]), "gap", (0, side, -1))

    # ------------------------------------------------------------ underside
    def bottom(self):
        ring = [(u, -v) for u, v in self.leaf_places()]
        for end in (1, -1):
            path = [(end * WALL_U[end], v) for v in self.wall_places(end, -1)[::-1]] + [(end * BASE_U[end], -PANEL_V)]
            path += [(end * BASE_U[end], PANEL_V)] + [(end * WALL_U[end], v) for v in self.wall_places(end, 1)]
            ring += path if end > 0 else path[::-1]
            if end > 0:
                ring += [(u, v) for u, v in self.leaf_places()[::-1]]
        ring = [p for k, p in enumerate(ring) if p != ring[k - 1]]
        self.solid.flat(ring, lambda x, y: SKIRT, "gap", up=False, shade=lambda p: ground_shade(SKIRT))


# ================================================================ floors and lean-to
def build_floor(side):
    """The dark floor under the eave before one door side. Its top is one plane that falls outward, and its front is the skirt."""
    solid, foot, tone = Solid("floor"), SKIRT - APART, lambda p: FLOOR_TONE
    jog, outer, inner = LEAF_STEP - SUNK, OUTER_V - SUNK, INNER_V - SUNK
    ring = [(-LEAF_END, FLOOR_V), (LEAF_END, FLOOR_V), (LEAF_END, outer), (jog, outer), (jog, inner)]
    ring = [(u, side * v) for u, v in (*ring, (-jog, inner), (-jog, outer), (-LEAF_END, outer))]
    top = lambda x, y: float(np.interp(abs(y), (outer, FLOOR_V), FLOOR_TOP))
    for p, q in zip(ring, ring[1:] + ring[:1]):
        out = (side * (p[1] - q[1]), side * (q[0] - p[0]), 0)
        solid.strip([(*p, foot), (*p, top(*p))], [(*q, foot), (*q, top(*q))], "grey roof", out, shade=tone)
    solid.flat(ring, top, "grey roof", shade=tone)
    solid.flat(ring, lambda x, y: foot, "grey roof", up=False, shade=tone)
    return solid


def build_recess_floor(end):
    """The dark floor in the recess under a tan panel. It falls outward, and its front is the skirt."""
    solid, foot, tone = Solid("recess floor"), SKIRT - 3 * APART, lambda p: FLOOR_TONE
    front, back, half = WALL_U[end] - 0.05, BASE_U[end] - SUNK, PANEL_V + SUNK
    ring = [(end * back, -half), (end * front, -half), (end * front, half), (end * back, half)][::end]
    top = lambda x, y: float(np.interp(abs(x), (back, front), FLOOR_TOP))
    for p, q in zip(ring, ring[1:] + ring[:1]):
        out = (q[1] - p[1], p[0] - q[0], 0)
        solid.strip([(*p, foot), (*p, top(*p))], [(*q, foot), (*q, top(*q))], "grey roof", out, shade=tone)
    solid.flat(ring, top, "grey roof", shade=tone)
    solid.flat(ring, lambda x, y: foot, "grey roof", up=False, shade=tone)
    return solid


def lean_top(u):
    return float(np.interp(-u, (WALL_U[-1], LEAN_U), LEAN_TOP))


def build_lean_to():
    """The low annex on the wall toward the tower, with its roller doors and windows flush in the outer side."""
    solid, foot = Solid("lean-to"), SKIRT - 2 * APART
    back, front, (south, north) = SUNK - WALL_U[-1], -LEAN_U, LEAN_V
    band = LEAN_TOP[1] - LEAN_BAND
    marks = [(v, (foot, top - ROLLER_LINE, "white", tone)) for v, top, tone in ROLLERS]
    marks += [(v, (top - ROLLER_LINE, top, "gap", 1.0)) for v, top, _ in ROLLERS]
    marks += [(v, (*z, "gap", 1.0)) for v, z in LEAN_WINDOWS]
    stripe = (band, LEAN_TOP[1], "white", LEAN_BAND_TONE)
    places = sorted({south, north, *(x for v, _ in marks for x in v)})
    shade = lambda p: ground_shade(p[2])
    columns = []
    for a, b in pairwise(places):
        here = [mark for v, mark in marks if v[0] < (a + b) / 2 < v[1]]
        columns.append((a, b, stacked(foot, LEAN_TOP[1], [*here, stripe], ("lean", 1.0))))
    lines = wall(solid, lambda v, z: upright(front, v, z), columns, (-1, 0, 0), GROUND_ROWS, shade)
    rows = [foot, *GROUND_ROWS]
    top = lean_top(back)
    for v, way in ((south, -1), (north, 1)):
        outer, inner = [upright(front, v, z) for z in lines[v]], [upright(back, v, z) for z in (*rows, top - LEAN_BAND, top)]
        solid.strip([p for p in outer if p[2] <= band], inner[:-1], "lean", (0, way, 0), shade=shade)
        solid.strip(outer[-2:], inner[-2:], "white", (0, way, 0), shade=lambda p: LEAN_BAND_TONE)
    ends = [[upright(back, v, z) for z in (*rows, top - LEAN_BAND, top)] for v in (south, north)]
    solid.strip(*ends, "lean", (1, 0, 0), shade=shade)
    for z, facing, material in ((None, (0, 0, 1), "white"), (foot, (0, 0, -1), "lean")):
        edge = [upright(front, v, LEAN_TOP[1] if z is None else z) for v in places]
        solid.strip(edge, [upright(back, v, top if z is None else z) for v in (south, north)], material, facing)
    return solid


# ================================================================ on the spine
def block(name, u, v, foot, top, material="steel", fall=FALL):
    """A closed upright box whose top falls a little along u."""
    return box(name, u, v, foot, lambda x, y: top - fall * (x - u[0]) / (u[1] - u[0]), material)


def pole(name, u, v, foot, top, thick):
    half = thick / 2
    return block(name, (u - half, u + half), (v - half, v + half), foot, top, fall=0.01)


def rail(name, u, v, middle, thick):
    """A thin level bar between two u and two v, one pair of them the same."""
    half = thick / 2
    u, v = ((a - half, b + half) if a == b else (a, b) for a, b in (u, v))
    return block(name, u, v, middle - half, middle + half, fall=0)


def build_guard(a, b):
    """The rail on posts round a pair of wells, and along the bar between them."""
    u, v = (a + CURB / 2, (a + b) / 2, b - CURB / 2), (CURB / 2 - WELL_V, 0.0, WELL_V - CURB / 2)
    high = GUARD_TOP - 0.05
    solids = [pole("guard post", x, y, ROOT, GUARD_TOP, POLE) for x in u for y in v]
    solids += [rail("guard", (u[0], u[-1]), (y, y), high, GUARD) for y in v]
    return solids + [rail("guard", (x, x), (v[0], v[-1]), high, GUARD) for x in (u[0], u[-1])]


def build_plant():
    solids = [part for well in WELLS for part in build_guard(*well)]
    solids += [block("plant", u, v, ROOT, top) for u, v, top in PLANT]
    solids += [pole("rail post", RAIL_U, v, ROOT, RAIL_TOP, 0.12) for v in RAIL_V]
    solids.append(rail("rail", (RAIL_U, RAIL_U), (RAIL_V[0], RAIL_V[-1]), RAIL_TOP - 0.07, 0.08))
    solids += [pole("aerial", u, v, ROOT, top, POLE) for u, v, top in AERIALS]
    (long, high, thick), (u, v, _) = CROSS_BAR, AERIALS[0]
    solids.append(rail("cross-bar", (u, u), (v - long / 2, v + long / 2), high, thick))
    foot = spine(POST_V) - 0.30
    return solids + [pole("rim post", u, side * POST_V, foot, POST_TOP, POST) for u in RIDGES for side in (-1, 1)]


# ================================================================ lamps
def wall_lamp(v, section, corner):
    """One lamp of a bar, carried along v: section is its outline in u and h, from the inner foot by the front round to the back.

    Its underside and the middle of its front are lens. The two ends are fans from corner, the outline's last point.
    """
    solid, half = Solid("lamp"), LAMP_WIDE / 2
    ring = [*section, corner]
    at = lambda p, y: upright(p[0], v + y, p[1])
    body = np.mean(ring, axis=0)
    for k, (p, q) in enumerate(zip(ring, ring[1:] + ring[:1])):
        if k == 1:
            continue
        out = np.array([q[1] - p[1], p[0] - q[0]])
        out *= np.sign(out @ (np.add(p, q) / 2 - body)) or 1
        solid.face([at(p, -half), at(p, half), at(q, half), at(q, -half)], "lens" if k == 0 else "steel", facing=(out[0], 0, out[1]))
    foot, top = section[1], section[2]
    middle = (foot[1] + top[1]) / 2
    frame = [(-half, foot[1]), (half, foot[1]), (half, top[1]), (-half, top[1])]
    lens = [(sy * LENS[0] / 2, middle + sz * LENS[1] / 2) for sy, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    front = lambda q: upright(foot[0], v + q[0], q[1])
    for k in range(4):
        n = (k + 1) % 4
        solid.face([front(q) for q in (frame[k], frame[n], lens[n], lens[k])], "steel", facing=(-1, 0, 0))
    solid.face([front(q) for q in lens], "lens", facing=(-1, 0, 0))
    for side in (-1, 1):
        solid.strip([at(corner, side * half)], [at(p, side * half) for p in section], "steel", (0, side, 0))
    return solid


def build_lamps():
    """Three bars of lamps on the wall toward the tower, and one lamp at each valley and corner over the doors."""
    wall, strip, panel = -WALL_U[-1], -STRIP_U[-1], -PANEL_U[-1] + SUNK
    low, high = BAR_Z
    # The outer bars rest on the step over the wall: their foot ends inside the wall, their back inside the strip over it.
    outer = [(wall + SUNK, low), (BAR_U, low), (BAR_U, high - 0.02), (strip + SUNK, high), (strip + SUNK, STRIP_FOOT - SUNK)]
    middle = [(panel, MIDDLE_Z[0]), (MIDDLE_U, MIDDLE_Z[0]), (MIDDLE_U, MIDDLE_Z[1] - 0.02)]
    steps = np.arange(LAMPS) - (LAMPS - 1) / 2
    solids = [wall_lamp(v + k * BARS, outer, (wall + SUNK, WALL_TOP - SUNK)) for v in BAR_V for k in steps]
    solids += [wall_lamp(k * MIDDLE_BARS, middle, (panel, MIDDLE_Z[1])) for k in steps]
    half, reach = CUBE / 2, (FASCIA_V - SUNK, FASCIA_V + CUBE)
    for side in (-1, 1):
        v = tuple(sorted(side * a for a in reach))
        solids += [block("lamp", (u - half, u + half), v, CUBE_Z - half, CUBE_Z + half, "lens", fall=0) for u in CUBE_U]
    return solids


# ================================================================ images and where they lie
def draw_ribs():
    """Upright ribs, as a relief. Their count halves evenly with the image and each begins at mid-height: from afar they average to flat."""
    high = RIB_SLOPE * RIB_TILE / RIBS / (2 * np.pi)
    wave = high * np.sin(2 * np.pi * RIBS * (np.arange(TILE) + 0.5) / TILE)
    return textures.normal_map(np.tile(wave, (TILE, 1)), RIB_TILE, RIB_TILE)


def draw_seams():
    """Roof sheets with a seam between them, level in the image: the colour, which multiplies the paint, and the relief."""
    row, every = np.arange(TILE) + 0.5, TILE // SEAMS
    from_seam = np.abs((row % every) - every / 2) * SEAM_TILE / TILE
    tone = np.array(SHEETS)[((row + every / 2) // every).astype(int) % SEAMS]
    tone = tone * (1 - (1 - SEAM_TONE) * np.clip((SEAM_WIDE / 2 + 0.005 - from_seam) / 0.01, 0, 1))
    colour = np.repeat(textures.to_srgb(tone)[:, None], TILE, axis=1)
    reach = 1.5 * SEAM_WIDE
    bump = SEAM_SLOPE * reach / np.pi * (1 + np.cos(np.pi * np.minimum(from_seam / reach, 1)))
    return np.dstack([colour] * 3), textures.normal_map(np.tile(bump[:, None], (1, TILE)), SEAM_TILE, SEAM_TILE)


def paint_of(key):
    """A paint's linear colour for a luminance of 1."""
    colour = textures.to_linear(textures.rgb(PAINTS[key][1]))
    return colour / (colour @ (0.2126, 0.7152, 0.0722))


def wall_light(across, up):
    """The floodlight on the wall toward the tower, linear luminance by place along v and height."""
    even = np.arange(-LIGHT_BLUR / 2, LIGHT_BLUR / 2 + 0.01, 0.25)
    rows = []
    for row in WALL_LIGHT.values():
        # Softened over the blur's width, but on each side of the panel's edge by itself, so that the panel's edge stays sharp.
        inner = np.abs(across) < PANEL_V
        low, high = np.where(inner, 0, WALL_LIGHT_V[3]), np.where(inner, WALL_LIGHT_V[2], WALL_LIGHT_V[-1])
        rows.append(np.mean([np.interp(np.clip(np.abs(across + d), low, high), WALL_LIGHT_V, row) for d in even], axis=0))
    rows = np.array([FOOT_LIGHT * rows[0], *rows])
    heights = (0, *WALL_LIGHT)
    return np.array([[np.interp(z, heights, column) for column in rows.T] for z in up])


def door_light(across, up):
    """The light on the doors: even, with a soft stripe under each lamp, and weaker on the grey parts of the leaves."""
    away = np.min([np.abs(across - u) for u in CUBE_U], axis=0)
    stripe = 0.5 * (1 + np.cos(np.pi * np.minimum(2 * away / STRIPE_WIDE, 1)))
    down = np.interp(up, STRIPE_Z, (0, 1))
    light = DOOR_LIGHT + (STRIPE_LIGHT - DOOR_LIGHT) * down[:, None] * stripe[None, :]
    band = (up > HEAD_BAND[0]) & (up < HEAD_BAND[1])
    light = np.where(band[:, None] & (np.abs(across) < LEAF_STEP), BAND_TONE * light, light)
    return np.where(np.abs(across) < MIDDLE_LINE / 2, MIDDLE_TONE * light, light)


def draw_glow():
    """The floodlight in four level strips: the wall toward the tower, one door side, and two black ones."""
    tall = GLOW // STRIPS
    across, up = ((np.arange(n) + 0.5) / n * size for n, size in ((GLOW, GLOW_WIDE), (tall, GLOW_HIGH)))
    across, up = across - GLOW_WIDE / 2, up + GLOW_FOOT
    glow = np.zeros((GLOW, GLOW, 3))
    # Over the lamps the wall is the dark strip under the fascia.
    over = np.interp(up, (WALL_TOP - 0.3, STRIP_FOOT + 0.3), (1, STRIP_TONE))
    # On the tan panel too the light has the cream's tint: in the tan's own the app shows it brown, and the night film does not.
    glow[:tall] = (wall_light(across, up) * over[:, None])[..., None] * paint_of("cream")
    glow[tall : 2 * tall] = door_light(across, up)[..., None] * paint_of("door")
    glow = textures.to_srgb(glow)
    # Half a step of noise, or the 256 steps of the file show as bands of changing tint on the long soft slopes.
    lit = glow.max(axis=2, keepdims=True) > 0
    return glow + lit * np.random.default_rng(698).uniform(-0.5, 0.5, glow.shape) / 255


def wall_spot(p, out, material):
    """The place of a wall's point in the images: metres along the wall and up it, over the ribs' tile."""
    u, v, z = p
    side_on = abs(out[1]) > abs(out[0])
    if material == "lean":
        return (u if side_on else v) / RIB_TILE, z / RIB_TILE
    if material == "door":  # the step between the leaves takes the light of the grey band
        return (u / RIB_TILE, z / RIB_TILE) if side_on else (RIDGES[4] / RIB_TILE, np.mean(HEAD_BAND) / RIB_TILE)
    end = 1 if u > 0 else -1
    # The cheeks of the sunk panel go on where the wall ends, on its outer side.
    along_wall = np.sign(v) * (PANEL_V + WALL_U[end] - abs(u)) if side_on else v
    return along_wall / RIB_TILE, (z + (GLOW_HIGH * FAR_STRIP if end > 0 else 0)) / RIB_TILE


def spread(solid):
    """Lays the images on every face that has one."""
    for k, (ids, material, uvs, normals, shades) in enumerate(solid.triangles):
        corner = [solid.points[i] for i in ids]
        if material in ("roof", "grey roof"):
            uvs = [p[:2] / SEAM_TILE for p in corner]
        elif material in ("cream", "tan", "door", "lean"):
            out = np.cross(corner[1] - corner[0], corner[2] - corner[0])
            uvs = [wall_spot(p, out, material) for p in corner]
        solid.triangles[k] = (ids, material, uvs, normals, shades)


# ================================================================ the model
def place_glow(made, image, strip):
    """Gives a material's glow image its own scale and shift, for the ribs repeat and the light does not."""
    nodes, links = made.node_tree.nodes, made.node_tree.links
    picture = next(n for n in nodes if n.type == "TEX_IMAGE" and n.image == image)
    places, mapping = nodes.new("ShaderNodeUVMap"), nodes.new("ShaderNodeMapping")
    places.uv_map = "UVMap"
    high = STRIPS * GLOW_HIGH
    mapping.inputs["Scale"].default_value = (RIB_TILE / GLOW_WIDE, RIB_TILE / high, 1)
    mapping.inputs["Location"].default_value = (0.5, (strip * GLOW_HIGH - GLOW_FOOT) / high, 0)
    links.new(places.outputs["UV"], mapping.inputs["Vector"])
    links.new(mapping.outputs["Vector"], picture.inputs["Vector"])


def write(path, masses=False):
    """Builds the model into a GLB. The glow's scale and shift is one the app can do without, so the file does not demand it."""
    views.clear_scene()
    glb.export([build(masses)], path)
    raw = path.read_bytes()
    size = int.from_bytes(raw[12:16], "little")
    tree, rest = json.loads(raw[20 : 20 + size]), raw[20 + size :]
    tree.pop("extensionsRequired", None)
    text = json.dumps(tree, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    head = [raw[:8], *(n.to_bytes(4, "little") for n in (20 + len(text) + len(rest), len(text))), raw[16:20]]
    path.write_bytes(b"".join([*head, text, rest]))


def make_materials(grey):
    if grey:
        return {key: textures.material(name, MASSES_GREY, rough) for key, (name, _, rough) in PAINTS.items()}
    ribs = {"normal": textures.image("wall_ribs_relief", draw_ribs(), data=True)}
    colour, relief = draw_seams()
    seams = {"base": textures.image("roof_seams_colour", colour), "normal": textures.image("roof_seams_relief", relief, data=True)}
    light = textures.image("floodlight_glow", draw_glow())
    lit = {"glow_image": light}
    drawn = {"cream": ribs | lit, "tan": ribs | lit, "door": lit, "lean": ribs, "roof": seams, "grey roof": seams, "lens": {"glow": LENS_GLOW}}
    made = {key: textures.material(name, paint, rough, **drawn.get(key, {})) for key, (name, paint, rough) in PAINTS.items()}
    for key, strip in (("cream", 0), ("tan", 0), ("door", 1)):
        place_glow(made[key], light, strip)
    return made


class ToneError(ValueError):
    """A tone the file cannot hold."""


def check_tones(solids):
    """Stops the build at a vertex colour over 1: the exporter cuts it to 1, and the tint is lost without a word."""
    for solid in solids:
        for ids, material, *_, shades in solid.triangles:
            if np.max([np.max(shade) for shade in shades]) > 1 + 1e-6:
                place = np.round(np.mean([solid.points[i] for i in ids], axis=0), 2)
                raise ToneError(f"tone over 1 on {PAINTS[material][0]} of {solid.name} at {place}: tone a lighter paint down instead")


def build(masses=False):
    floors = [build_floor(-1), build_floor(1), build_recess_floor(-1), build_recess_floor(1)]
    solids = [Hangar().solid, *floors, build_lean_to(), *build_plant(), *build_lamps()]
    check_tones(solids)
    counts = {}
    for solid in solids:
        counts[solid.name] = counts.get(solid.name, 0) + len(solid.triangles)
        spread(solid)
    print("PARTS, triangles", counts)
    return to_object("ksfo superbay hangar", solids, make_materials(masses))


# ================================================================ measures: the brief's gates, on the file read back from disk
LIDAR, SOLVED = 0.10, 0.25  # how near a part has to be to its number: L parts, M and N parts (brief)


class Gates:
    def __init__(self, path, masses=False):
        self.model, self.masses = glb.Glb(path), masses
        self.report, self.probe = measure.Report(), measure.Probe(self.model)
        self.look = measure.Look(self.model)
        p = self.model.corners
        self.normal = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        self.normal /= np.maximum(np.linalg.norm(self.normal, axis=1, keepdims=True), 1e-12)
        names = np.array([m["name"] for m in self.model.materials])[self.model.material]
        # The points and the materials of each separate shape.
        self.parts = [(p[q["triangles"]].reshape(-1, 3), set(names[q["triangles"]])) for q in measure.shells(self.model)]

    def met(self, start, way, axis):
        """Where a ray meets the model along one axis, the material there and how it is toned against its paint."""
        hit = self.probe.hit(start, way)
        if hit is None:
            return -99.0, None, 0.0
        colour = MASSES_GREY if self.masses else next(colour for name, colour, _ in PAINTS.values() if name == hit[1])
        return float(hit[0][axis]), hit[1], float(np.mean(self.look.base(hit) / textures.to_linear(textures.rgb(colour))))

    def down(self, u, v, z=60):
        return self.met((u, v, z), (0, 0, -1), 2)

    def place(self, name, got, target, near, key=None):
        """Within reach of its number and, where key names one, of the right paint; else far off."""
        paint = PAINTS[key][0] if key else None
        self.report.near(name if key is None else f"{name}, {paint}", got[0] if paint in (None, got[1]) else -99.0, target, near)

    def extent(self):
        p = self.model.corners.reshape(-1, 3)
        for k, (name, low, high) in enumerate(zip("uv", (-78.7, -86.3), (69.35, 86.3))):
            self.report.near(f"3 extent, {name} from", p[:, k].min(), low, LIDAR)
            self.report.near(f"3 extent, {name} to", p[:, k].max(), high, LIDAR)
        self.report.near("3 top of the aerials", p[:, 2].max(), 41.3, LIDAR)
        feet = [part.min(0)[2] for part, _ in self.parts if part.min(0)[2] < 10]
        self.report.at_most("3 highest foot of any part that stands on the ground", max(feet), -5.0)

    def roofs(self):
        for u in (-59.75, -8.51, 42.73):
            for v, z in ((25, 36.7), (60, 31.7), (80, 28.91)):
                for side in (-1, 1):
                    self.place(f"4 ridge at u {u}, v {side * v}", self.down(u + 1e-3, side * v), z, LIDAR)
        for u in (-51.21, 0.03, 51.27):
            for v, z in ((25, 26.1), (60, 26.5), (80, 26.89)):
                for side in (-1, 1):
                    self.place(f"5 valley at u {u}, v {side * v}", self.down(u + 1e-3, side * v), z, LIDAR, "white")
        for u in (-35, 35):
            for v, z in ((2, 34.2), (10, 36.20), (-10, 36.20), (15.7, 38.24), (-15.7, 38.24)):
                self.place(f"6 spine at u {u}, v {v}", self.down(u, v), z, LIDAR)
        for v, z in ((0, 30.08), (13, 31.07), (-13, 31.07), (25, 31.37), (60, 29.19)):
            self.place(f"7 south-west end at u -64, v {v}", self.down(-64, v), z, LIDAR)
        for v, slope in ((0, 0.97), (13, 1.46), (-13, 1.46)):
            fall = (self.down(-63, v)[0] - self.down(-65, v)[0]) / 2
            self.report.near(f"7 slope along u at v {v}", fall, slope, 0.02)

    def rims(self):
        for v, z in ((0, 26.46), (65, 27.21), (-80, 27.46)):
            self.place(f"8 rim, 0.05 m behind its face, at v {v}", self.down(0.05 - FASCIA_U[-1], v), z, LIDAR)
        tops = (self.model.material == self.model.material_named("fascia_buff")) & (self.normal[:, 2] > 0.01)
        middle, normal = self.model.corners[tops].mean(1), self.normal[tops]
        gable = np.abs(middle[:, 0]) > GUTTER_U[-1] - 0.01
        gable &= FASCIA_U[-1] - np.abs(middle[:, 0]) < 2 * (FASCIA_V - np.abs(middle[:, 1]))
        inward = -np.where(gable, normal[:, 0] * np.sign(middle[:, 0]), normal[:, 1] * np.sign(middle[:, 1]))
        fall = np.degrees(np.arctan2(inward, normal[:, 2]))
        self.report.at_least("8 flattest fall of a rim's top toward the roof, degrees", fall.min(), 9.5)

    def walls(self):
        toward, back = lambda v, z: self.met((-100, v, z), (1, 0, 0), 0), lambda v, z: self.met((100, v, z), (-1, 0, 0), 0)
        for v, z, u, key in (
            (40, 15, 69.04, "cream"), (-40, 15, 69.04, "cream"), (5, 15, 68.35, "tan"), (5, 3, 68.0, "cream"),
            (40, 26.2, 69.10, "fascia"), (60, 25.2, 68.72, "cream"),
        ):  # fmt: skip
            self.place(f"9 south-west wall at v {v}, h {z}", toward(v, z), -u, 0.02, key)
        for v, z, u, key in (
            (40, 15, 69.30, "cream"), (-40, 15, 69.30, "cream"), (5, 15, 68.60, "tan"), (5, 3, 68.2, "cream"),
            (40, 26.2, 69.35, "fascia"), (60, 25.2, 68.98, "cream"),
        ):  # fmt: skip
            self.place(f"9 north-east wall at v {v}, h {z}", back(v, z), u, 0.02, key)
        for name, met in (("south-west", toward), ("north-east", back)):
            self.report.near(f"9 tone of the {name} base", met(5, 3)[2], 0.633, 0.02)
        for v, z, key in (
            (69.7, 21, "gap"), (32.9, 21, "gap"), (-79.8, 21, "cream"), (31, 21, "cream"), (72, 21, "cream"), (32.9, 16, "cream"),
        ):  # fmt: skip
            self.place(f"10 paint at v {v}, h {z}", toward(v, z), -69.04, 0.02, key)
        self.place("10 panel at v 5, h 5.2", toward(5, 5.2), -68.35, 0.02, "tan")
        self.place("10 panel's foot", self.met((-68.34, 5, 1), (0, 0, 1), 2), 4.85, 0.02, "gap")
        for v in (40, -40):
            self.report.near(f"10 tone of the dark line under the fascia at v {v}", toward(v, rim_foot(v) - 0.1)[2], STRIP_TONE, 0.02)
        self.report.near("10 tone of the vent", toward(-79.8, 21)[2], 0.55, 0.02)

    def sheets(self):
        """The odd sheets differ from the wall in tint, so each channel is looked at."""
        cream = textures.to_linear(textures.rgb(PAINTS["cream"][1]))
        for name, places, tint in (("pale", PALE_SHEETS, (0.87, 0.95, 1.0)), ("ochre", OCHRE_SHEETS, (1.0, 0.95, 0.88))):
            for v, z in places:
                got = self.look.base(self.probe.hit((-100, np.mean(v), np.mean(z)), (1, 0, 0))) / cream
                self.report.at_most(f"10 tint of the {name} sheet at v {v[0]}, farthest channel off", np.abs(got - tint).max(), 0.02)

    def doors(self):
        for side in (-1, 1):
            face = lambda u, z, side=side: self.met((u, side * 120, z), (0, -side, 0), 1)
            for u, v in ((50, 83.75), (-50, 83.75), (15, 84.62), (-15, 84.62)):
                self.place(f"11 leaf at u {u}, side {side:+d}", face(u, 10), side * v, 0.02, "door")
            for u, tone in ((15, 0.45), (50, 1.0), (0, 0.60)):
                self.report.near(f"11 tone at u {u}, h 23, side {side:+d}", face(u, 23)[2], tone * eave_shade(23, LEAF_TOP), 0.02)
            up = self.met((20, side * 85.3, 25), (0, 0, 1), 2)
            self.report.at_most(f"12 head over u 20, side {side:+d}", up[0] if up[1] == "dark_gap" else 99.0, 26.2)
            for u in (-20, 20):
                self.place(f"13 floor at u {u}, side {side:+d}", self.down(u, side * 85.3, 5), 0.21, 0.09, "grey roof")
        for u in (-68.5, 68.75):
            self.place(f"13 floor in the recess at u {u}", self.down(u, 0, 5), 0.21, 0.09, "grey roof")
        z = self.model.corners[:, :, 2]
        level = (np.abs(self.normal[:, 2]) > 0.99) & (z.min(1) > 24.6) & (z.max(1) < 26.3)
        level &= np.abs(self.model.corners[:, :, 1]).max(1) > WALL_V  # the lamps on the wall toward the tower lie there too
        self.report.near("12 level faces at the doors between h 24.6 and 26.3", int(level.sum()), 0, 0)

    def lean_to(self):
        for u, z in ((-69.4, 7.68), (-78.3, 7.08)):
            self.place(f"16 lean-to at u {u}, v -50", self.down(u, -50, 20), z, LIDAR, "white")

    def paints(self):
        for u, v, key in (
            (4, 78, "grey roof"), (4, 60, "roof"), (8.57, 78, "roof"), (-64, 26, "grey roof"), (-64, 45, "grey roof"), (-64, 37.6, "grey roof"),
            (-64, -78, "grey roof"), (-64, 33, "roof"), (-64, 50, "roof"), (-64, 65, "roof"), (-64, -50, "roof"),
        ):  # fmt: skip
            self.report.near(f"14 paint at u {u}, v {v} is {PAINTS[key][0]}", int(self.down(u, v)[1] == PAINTS[key][0]), 1, 0)

    def standing(self, places, paint):
        """How many of these places, u, v and top, have a shape of that paint alone standing there."""
        tops = [((p.min(0) + p.max(0))[:2] / 2, p[:, 2].max()) for p, kinds in self.parts if kinds == {paint}]
        near = lambda spot, u, v: np.abs(spot - (u, v)).max() < 0.3
        return sum(any(near(spot, u, v) and abs(high - top) < LIDAR for spot, high in tops) for u, v, top in places)

    def counts(self):
        white, grey = (PAINTS[key][0] for key in ("white", "steel"))
        strip = lambda u, v: [self.down(u + shift, v)[1] == white for shift in (-0.6, -0.4, 0.4, 0.6)] == [False, True, True, False]
        self.report.near("15 gutters", sum(strip(u, v) for u in VALLEYS for v in (-50, 50)), 14, 0)
        wells = [self.down((a + b) / 2, v) for a, b in WELLS for v in (-2, 2)]
        self.report.near("15 wells", sum(abs(z - 31.25) < LIDAR and paint == white for z, paint, _ in wells), 8, 0)
        self.report.near("15 aerials", self.standing(AERIALS, grey), 7, 0)
        self.report.near("15 posts", self.standing([(u, side * POST_V, POST_TOP) for u in RIDGES for side in (-1, 1)], grey), 16, 0)
        toward = [self.met((-100, v, 3), (1, 0, 0), 0) for v in np.arange(LEAN_V[0] + 0.1, LEAN_V[1], 0.2)]
        door = [paint == white and min(abs(tone - 0.70), abs(tone - 0.86)) < 0.02 for _, paint, tone in toward]
        self.report.near("15 roller doors", sum(b and not a for a, b in pairwise([False, *door])), 5, 0)
        self.report.near("15 lamps", sum(PAINTS["lens"][0] in kinds for _, kinds in self.parts), 45, 0)

    def lit(self, start, way):
        """The glow where a ray meets the model, linear luminance, read through the scale and shift the file gives the image."""
        point, _, triangle = self.probe.hit(start, way)
        made = self.model.materials[self.model.material[triangle]]
        factor, image = np.array(made.get("emissiveFactor", (0, 0, 0)), float), made.get("emissiveTexture")
        if image:
            place = image.get("extensions", {}).get("KHR_texture_transform", {})
            weights = np.linalg.lstsq(np.column_stack(self.model.corners[triangle]), point, rcond=None)[0]
            u, v = weights @ self.model.uvs[triangle] * place.get("scale", (1, 1)) + place.get("offset", (0, 0))
            picture = self.look.pictures[self.model.json["textures"][image["index"]]["source"]]
            factor = factor * picture[int((1 - v) % 1 * len(picture)), int(u % 1 * picture.shape[1])]
        return float(factor @ (0.2126, 0.7152, 0.0722))

    def glow(self):
        toward = lambda v, z: self.lit((-100, v, z), (1, 0, 0))
        self.report.near("17 light on the wall at v 54.5, h 19", toward(54.5, 19), 0.135, 0.0135)
        self.report.at_most("17 light on the wall at v 82, h 19", toward(82, 19), 0.07)
        self.report.near("17 light on the panel at v 0, h 19", toward(0, 19), 0.125, 0.0125)
        self.report.near("17 light on the doors at u 42.7, h 10", self.lit((42.7, 120, 10), (0, -1, 0)), 0.055, 0.0055)
        away = [self.lit((100, v, z), (-1, 0, 0)) for v in range(-80, 81, 10) for z in (0.5, 3, 8, 15, 20, 24.5, 25.2)]
        self.report.at_most("17 brightest light on the wall away from the tower", max(away), 0.001)
        glows = lambda made: "emissiveTexture" in made or max(made.get("emissiveFactor", (0,))) > 0
        found = sorted(made["name"] for made in self.model.materials if glows(made))
        self.report.near(f"17 materials that glow: {', '.join(found)}", int(found == ["door_pale", "flood_lens", "gable_cream", "panel_tan"]), 1, 0)
        self.report.near("17 materials named obstruction_light", sum(made["name"] == "obstruction_light" for made in self.model.materials), 0, 0)

    def images(self):
        """How strong the colours in the images are, but for the reliefs."""
        reliefs = {made["normalTexture"]["index"] for made in self.model.materials if "normalTexture" in made}
        reliefs = {self.model.json["textures"][k]["source"] for k in reliefs}
        for k, picture in enumerate(self.look.pictures):
            if k not in reliefs:
                self.report.at_most(f"18 strongest C* in image {self.model.json['images'][k].get('name', k)}", chroma(picture).max(), 15)

    def all(self):
        for check in (self.extent, self.roofs, self.rims, self.walls, self.sheets, self.doors, self.paints, self.counts, self.lean_to):
            check()
        if not self.masses:
            self.glow()
            self.images()
        return self.report


def chroma(linear):
    """C* of linear colours."""
    to_xyz = np.array(((0.4124, 0.3576, 0.1805), (0.2126, 0.7152, 0.0722), (0.0193, 0.1192, 0.9505)))
    part = linear @ to_xyz.T / to_xyz.sum(1)
    x, y, z = np.moveaxis(np.where(part > 0.008856, np.cbrt(part), 7.787 * part + 16 / 116), -1, 0)
    return np.hypot(500 * (x - y), 200 * (y - z))


def measure_hangar(path, out, masses):
    gates = Gates(path, masses)
    limits = {"megabytes": 2.5, "side": 1024, "images": 4, "materials": 11}
    measure.standard(gates.report, gates.model, 30_000, **limits, allowed=("KHR_materials_specular", "KHR_texture_transform"))
    report = gates.all()
    measure.hidden_levels(report, gates.model, ())
    report.write(out)
    return report


def prove(out):
    """Builds each fault of BREAKS and returns the names of those whose gate let it pass."""
    missed = []
    for name, (changes, gate) in BREAKS.items():
        kept = {key: globals()[key] for key in changes}
        globals().update(changes)
        path = out / "broken.glb"
        try:
            write(path)
            stopped = []
        except ToneError as stop:
            stopped = [str(stop)]
        globals().update(kept)  # the gates measure with the right numbers
        rows = stopped or [row["measure"] for row in Gates(path).all().failed]
        failed = [row for row in rows if row.split()[0] == gate]
        path.unlink(missing_ok=True)
        print(f"PROVED {'yes' if failed else 'NO'} | {name} | gate {gate} | {len(failed)} rows fail: {'; '.join(failed[:3])}")
        if not failed:
            missed.append(name)
    return missed


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


DAY, MORNING, DUSK = (bearing(225), 50), (bearing(110), 30), (bearing(245), 6)  # brief
CAB = {"eye": (-1348.0, 18.1, 63.5), "target": (-69, 0, 18), "size": (1920, 1080), "neighbours": True}
FAR = {"size": (1600, 500), "target": (0, 0, 16)}
# The fire station and the shed before the foot of the wall toward the tower: u and v from and to, and height (brief).
NEIGHBOURS = (((-143, -123), (-41, 25), 5), ((-149, -123), (34, 51), 6))


def solved(eye, turn, pitch, roll, *, focal, size, part, times):
    """The camera of a photo or film. part is the piece of the picture to draw, in its own pixels, times larger."""
    return views.photo(eye, turn, pitch, roll, focal * times, tuple(s * times for s in size), tuple(p * times for p in part))


FILM = {"size": (1920, 1080), "times": 3}
FEBRUARY = solved((-432.06, -48.41, 3.91), 21.851, -4.318, -1.283, focal=1333.8, part=(960, 280, 1680, 470), **FILM)
MAY = solved((-843.09, -759.32, 4.29), 53.998, 3.092, -2.966, focal=1461.2, part=(1110, 540, 1440, 620), size=(1920, 1080), times=6)
SEPTEMBER = solved((-621.02, 175.26, 57.12), 7.977, -9.745, -15.179, focal=1337.4, part=(1230, 130, 1800, 370), **FILM)
AUGUST = solved((-978, 514, 5), -29.8, -3.6, -0.2, focal=1759, size=(1920, 1080), part=(715, 360, 1100, 440), times=4)
AERIAL = solved((6521.3, -2384.4, 2812.1), 162.907, -20.394, -0.699, focal=14868, size=(3648, 2432), part=(2280, 1470, 2800, 1760), times=4)
VIEWS = {
    **{
        f"01_cab_{wide}_{time}": {**CAB, "view": wide, "light": light}
        for wide in (60, 15) for time, light in (("day", DAY), ("morning", MORNING), ("dusk", DUSK))
    },
    **{f"01_cab_{wide}_night": {**CAB, "view": wide, "night": True} for wide in (60, 15)},
    "02_runway": {**FEBRUARY, "light": DAY, "neighbours": True},
    "02_runway_dusk": {**FEBRUARY, "light": DUSK, "neighbours": True},
    "03_outline_1km": {**FAR, "at": (208, 1000, 10), "view": 15, "light": DAY},
    "03_outline_3km": {**FAR, "at": (208, 3000, 10), "view": 5, "silhouette": True, "overcast": True},
    "04_west_corner": {"eye": (-112, 118, 14), "target": (-69, 80, 14), "view": 60, "size": (1500, 1000), "light": DAY},
    "05_south_corner": {"eye": (-125, -150, 20), "target": (-69, -83, 12), "view": 60, "size": (1500, 1000), "light": DAY},
    "06_north_west_doors": {"eye": (40, 330, 10), "target": (0, 85, 13), "view": 60, "size": (1920, 1080), "light": DAY},
    "06_north_west_doors_night": {"eye": (40, 330, 10), "target": (0, 85, 13), "view": 60, "size": (1920, 1080), "night": True},
    "07_south_east_doors": {**MAY, "light": DAY},
    "08_north_east_wall": {"eye": (320, 60, 10), "target": (69, 0, 15), "view": 60, "size": (1920, 1080), "light": DAY},
    "09_air": {**AERIAL, "light": DAY},
    "09_air_morning": {**AERIAL, "light": MORNING},
    "10_plan": {"eye": (0, 0, 300), "yaw": bearing(0), "pitch": -90, "flat": 240, "size": (1600, 1600), "light": DAY},
    "11_take_off": {**SEPTEMBER, "light": DAY, "neighbours": True},
    "12_taxiway_night": {**AUGUST, "night": True, "neighbours": True},
    # The joints of the parts, close (chosen).
    "j1_corner_from_below": {"eye": (-80, 92, 19), "target": (-68.8, 84, 25.5), "view": 50, "size": (1500, 1000), "light": DAY},
    "j2_corner_from_above": {"eye": (-78, 95, 36), "target": (-66, 82, 27), "view": 50, "size": (1500, 1000), "light": DAY},
    "j3_panel_head": {"eye": (-78, 21, 21), "target": (-68.7, 14, 25), "view": 50, "size": (1500, 1000), "light": DAY},
    "j4_panel_foot": {"eye": (-78, 6, 2.0), "target": (-68.3, 14, 4.0), "view": 60, "size": (1500, 1000), "light": DAY},
    "j5_leaf_step": {"eye": (43, -97, 20), "target": (34.3, -84.5, 24), "view": 55, "size": (1500, 1000), "light": (bearing(150), 40)},
    "j6_floor": {"eye": (43, -95, 3), "target": (34.3, -84.5, 0.6), "view": 50, "size": (1500, 1000), "light": (bearing(150), 40)},
    "j7_spine_end": {"eye": (-105, 28, 52), "target": (-62, 6, 32), "view": 55, "size": (1500, 1000), "light": DAY},
    "j8_spine_side": {"eye": (-20, 62, 50), "target": (-8, 16, 31), "view": 60, "size": (1500, 1000), "light": (bearing(330), 40)},
    "j9_lean_to": {"eye": (-100, -100, 12), "target": (-74, -62, 4), "view": 60, "size": (1500, 1000), "light": DAY},
    "k1_wells": {"eye": (-72, -16, 50), "target": (-55, 0, 35), "view": 50, "size": (1500, 1000), "light": DAY},
    "k2_plant": {"eye": (2, -14, 44), "target": (14, 0, 35), "view": 55, "size": (1500, 1000), "light": DAY},
    "k3_wall_lamps": {"eye": (-76, 50, 22), "target": (-69.4, 55, 24.8), "view": 50, "size": (1500, 1000), "light": DAY},
    "k4_panel_lamps": {"eye": (-75, 1, 22), "target": (-69, 4.5, 23.8), "view": 50, "size": (1500, 1000), "light": DAY},
    "k5_door_lamp": {"eye": (4, 93, 24.5), "target": (0, 85.8, 26.8), "view": 50, "size": (1500, 1000), "light": (bearing(330), 40)},
    "k6_patches": {"eye": (-105, 55, 48), "target": (-62, 42, 29), "view": 60, "size": (1500, 1000), "light": DAY},
    "k7_dark_strip": {"eye": (18, 108, 46), "target": (8, 78, 28), "view": 60, "size": (1500, 1000), "light": DAY},
    "k8_wall_night": {"eye": (-140, 20, 12), "target": (-69, 30, 14), "view": 75, "size": (1500, 900), "night": True},
}  # fmt: skip


def render(path, out, wanted):
    views.clear_scene()
    views.load(path)
    views.settings()
    land = views.ground()
    blocks = [views.block("neighbour", [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])], high) for u, v, high in NEIGHBOURS]
    for name in VIEWS if "all" in wanted else [v for v in VIEWS if any(v.startswith(w) for w in wanted)]:
        view = dict(VIEWS[name])
        if "at" in view:
            view["eye"] = views.at(*view["at"], AXIS)
        land.hide_render = bool(view.get("silhouette"))  # the outline is judged alone
        for block in blocks:
            block.hide_render = not view.get("neighbours")
        views.still(out / f"{name}.png", view, DAY)


# ================================================================ in the app
ENTRY = {
    "id": "superbay-hangar",
    "modelFile": "superbay-hangar.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},
    "replaces": ["way/23718381", "way/586738087"],
}
VERSION = "1.1.1"  # of the whole airport, once for this hangar, Terminal 1 and Terminal 2 (brief)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true")
    parser.add_argument("--views", default="")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--masses", action="store_true", help="everything in one grey")
    parser.add_argument("--break", dest="broken", choices=BREAKS, help="build it wrong on purpose, to look at the fault")
    parser.add_argument("--prove", action="store_true", help="build every fault in turn, and see its gate fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    missed = prove(out) if wanted.prove else []
    path = out / ENTRY["modelFile"]
    if not wanted.no_build:
        if wanted.broken:
            globals().update(BREAKS[wanted.broken][0])
        write(path, wanted.masses)
    report = measure_hangar(path, out / "superbay_hangar_measures.json", wanted.masses)
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed or missed or wanted.masses or wanted.broken:
            raise SystemExit("not installed: a measure failed, or this is not the whole model")
        manifest.install(REPO / "scenery" / "KSFO", "KSFO", path, ENTRY, version=VERSION)
    if missed:
        raise SystemExit("gates that let a fault pass: " + ", ".join(missed))
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
