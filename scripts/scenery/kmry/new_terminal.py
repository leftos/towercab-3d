"""KMRY new terminal: a long black box on the apron with four long windows, and behind it a white block with a raised roof round a courtyard.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/kmry/new_terminal.py --out .tmp/scenery/kmry-new-terminal

    --out DIR      where the GLB, new_terminal_measures.json and any stills go
    --views a,b    also render these stills, or "all"
    --grey         render them in one grey, for judging the masses alone
    --no-build     measure and render the GLB already in --out
    --install      put the GLB and its entry into scenery/KMRY, if every measure passes
    --draft        end well though a measure fails, so that a builder sends the files back
    --break X      build it wrong on purpose, to see a gate fail (BREAKS has the names)

It is the building as it stood on 12 November 2026, closed and finished: clean walls, dark glazing, white roofs, no light. In reality the
ground on the land side is 3.7 m higher than the apron. The app does not draw that ground, so every wall there stands on a concrete base.

How it is put together: the black box, the low block, the raised roof, the terrace and the two canopies are each one closed shape made by
mass(), a roof with the walls under it. The low block runs 0.6 m in over the black box's edge, and the raised roof's walls go down through the
low block to the ground, so that no two walls meet end to end. The undercroft is the space under the black box, which stands 4.2 m out over
its own back wall.

Axes: metres, Z up. u is +X, along bearing 112.5; v is +Y, toward the runway. Height 0 is the apron at the wall, 61.0 m elevation.

Sources: "brief" is docs/modelling/briefs/kmry-terminals.md, whose tables give the sizes. M is a photo with a solved camera, D measured for
the brief, F estimated from a photo, S chosen because no source shows it. Photos are the airport's own of 2 November 2026, by number.
"""

import argparse
import math
import sys
from functools import partial
from itertools import count, pairwise
from pathlib import Path

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, shell, textures, views
from common.mesh import Solid, ground_shade, normalised, to_object
from common.shell import DIVES, DOWN, RIM, UP, Paint, Rules, Shell, Side, band, lean, raised, rectangle
from common.textures import rgb, to_linear, to_srgb

AXIS = 112.5  # bearing of +u (M)
MODEL = "new-terminal.glb"
ENTRY = {  # brief, "Footprint and OSM"
    "id": "new-terminal", "modelFile": MODEL, "scale": 1,
    "position": {"lat": 36.5856526, "lon": -121.8466181, "height": 0, "rotation": AXIS},
}  # fmt: skip

# ---------------------------------------------------------------- rules for every roof and wall (brief, "Rules for every roof edge and wall")
SKIRT, SLOPE = -5.0, 0.0067  # the drawn ground climbs along u (D)
FLOOR = 0.30  # the undercroft's floor over the drawn ground
RIM_WIDE, RIM_FALL, DECK_FROM, UNDER_RIM = 0.5, 0.083, 0.7, 0.05
DECK_FALL, FALL_LONG = 0.10, 0.3  # steep behind the rim: a gentle first fall close behind a wall lies edge-on to the eye and shows through it (app)
WIDE_RIM, WIDE_FROM = (1.0, 0.166), 1.2  # the three big roofs: the same 9.5 degrees over 1 m, and the deck farther behind the wall (app)
RISE, RISE_SLOPE, SOFFIT_WIDE = 0.10, 0.15, 0.7
DIVE, DIVES_BY, TAPER = 0.3, (0.15, 0.05), 0.05
# Every deck falls as a whole away from the runway. The raised roof is only 0.60 m thick over a soffit that climbs, so it falls less (chosen).
TILT = {"black box": 0.010, "low block": 0.008, "raised roof": 0.006}
# The cab looks down on the two low decks by 0.0032. A deck that leans less is drawn there, and its near edge showed through the west wall as
# dashes. So both fall away from the cab as well, more steeply than any eye near the cab's height looks down on them (app).
ASIDE, TERRACE_ASIDE = (0.008, 30.0), (0.014, 6.0)  # per metre, and over how many; the cab looks down on the terrace by 0.011
CANOPY_ASIDE, TERRACE_TILT = (0.014, 5.0), 0.014  # more than 0.07 m in all, and the canopy's deck meets its soffit in the dive
RAISED_RISE, TERRACE_TAPER = (0.05, 0.03), 0.45  # a soffit so low keeps 0.09 m under the raised deck; no sunlit side behind the block's wall (app)
BASE = 3.70  # the real ground on the land side: concrete below it (brief, "Rulings")
# The south side's plate: its top lies under the courtyard's floor. At 0.025 m the courtyard's walls, seen aslant, still showed through it (app).
BASE_OUT, BASE_TOP = 0.12, 3.52

# ---------------------------------------------------------------- masses: plan, top of the edge and deck, its foot (brief, "Plan and heights")
BOX_U, BOX_V, BOX, BOX_FOOT = (-73.3, 79.1), (-14.7, -2.8), (7.93, 7.71), 2.75  # M
CAP_FOOT = 7.75  # the pale metal cap (M)
BLOCK_U, BLOCK_V, BLOCK = (-79.6, 27.6), (-44.2, -14.7), (8.05, 7.83)  # M
OVER_BOX, OVER_BOX_FROM = 0.6, -73.0  # how far the low block's edge stands in over the box's rim, and from where on (chosen)
COURT_U, COURT_V, COURT_FLOOR = (-45.4, -6.2), (-44.2, -29.6), (3.65, 0.003)  # M; the floor's level at the glass, and its fall to the south (S)
COURT_GLASS = -28.1  # F
RAISED_U, RAISED_V, RAISED, RAISED_FOOT, RAISED_BACK = (-68.1, 16.5), (-40.2, -14.1), (10.20, 9.98), 9.60, 1.5  # M, height P and M; the last F
CANOPY, CANOPY_FOOT, CANOPY_V = (7.30, 7.30), 6.85, -47.5  # M
CANOPY_DIVES = (0.07, 0.07)  # as steep as so thin a slab allows where it runs into the block (chosen)
CANOPIES = {"west": ((-75.4, -43.0), -45.4), "east": ((-8.2, 23.3), -6.2)}  # u, and the courtyard's wall it runs along (M)
TERRACE_U, TERRACE_V, TERRACE, TERRACE_FOOT = (-79.55, -73.3), (-14.7, -2.8), (3.70, 3.70), 2.70  # D; 0.05 m inside the block's end (chosen)
# The box's soffit ends 0.04 m over the terrace's deck. This plate behind the box's west wall closes that slit: u, v, foot and head (chosen).
TERRACE_PLUG = (-73.27, -73.15), (-7.1, -6.6), (3.20, 3.55)

# ---------------------------------------------------------------- apron side (brief, "Apron side")
LONG_H, NARROW_H = (3.90, 6.80), (3.95, 6.05)
LONG = {"A": (47.6, 71.1, 18), "B": (16.2, 39.7, 18), "C": (-15.2, 8.3, 18), "D": (-63.6, -23.4, 30)}  # u and panes (M; D: D)
BRACED = {"A": 18, "C": 18, "D": 18}  # panes from the window's west end that braces stand behind (M, F; D's in photos 154 and 156)
NARROW = ((74.3, 75.6), (43.3, 44.6), (11.9, 13.2), (-19.6, -18.3), (-67.0, -65.7))  # M; the last D
STRIP_U, STRIP_V, STRIP_H = (-61.3, 46.0), (-2.92, -2.76), (2.65, 2.75)  # the pale strip at the wall's foot (D), 0.04 m proud (F, photo 154)
UNDER_BACK = -7.0  # the undercroft's back wall (S)
UNDER_WALLS, UNDER_WALL = ((45.2, 61.6), (-11.7, 5.5), (-65.2, -47.3)), -3.1  # M; M (photos 154 and 157)
PIER, PIER_OUT = 0.8, 0.15  # D
COLUMNS, COLUMN, COLUMN_V = (70.4, 40.4, 32.4, 24.4, 16.4, -15.6, -23.6, -31.6, -39.6, -73.6), 0.9, -3.3  # D, within 1 m (photos 154, 157, 160)
RETURN = (77.5, 79.2), (-3.5, -3.02)  # the retaining wall goes on under the black corner (M, photo 160)
# Closed ends of the undercroft: u, v and head. The west one stands in photo 154. The east one is the whole concrete base under the frame (S).
UNDER_ENDS = (((-79.5, -79.1), (-7.1, -3.15), 2.85), ((78.7, 79.13), (-14.68, -3.4), BASE))

# ---------------------------------------------------------------- the open frame at the east end (brief, "East end")
FRAME_V, FRAME_H, FRAME_BACK, SPLAY = (-13.6, -3.1), (3.75, 6.65), 76.1, 1.0  # M, D
FRAME_FALL, KERB = 0.05, (0.6, 0.12)  # the floor's fall outward; beside the apron's wall it climbs, so that it never lies edge-on behind it (S)

# ---------------------------------------------------------------- ends and land side (brief, "Ends and land side")
WHITE_WEST, WHITE_EAST = -22.8, -22.3  # white panels from the south corner to here, black beyond (M)
END_DOOR = (-18.6, -17.0, 3.70, 5.90)  # M
PANEL, PANEL_ROWS = 2.7, 4  # M
SOUTH_WHITE, SOUTH_GLASS = (-76.0, 24.0), ((-67.4, -45.4, 16), (-6.2, 15.4, 16))  # S; M, with panes 1.38 and 1.35 m wide
SOUTH_H, UPRIGHT, UPRIGHT_STEP = (3.70, 6.85), 0.3, 5.5  # S
COURT_SIDE = (-43.9, -36.9, 5)  # the glass in the courtyard's side walls: v, panes (S)
CLEAR_H, CLEAR_PANE = (8.00, 9.70), 2.7  # the dark band under the raised roof (F)
COURT_H, COURT_PANES, COURT_BAR = (3.70, 9.70), 26, 6.6  # F
TIMBER, TIMBER_WIDE = (-37.9, -30.0, -22.0, -14.2), 0.5  # D
UNITS, UNIT, HOOD = ((46.1, -11.1), (42.9, -9.8)), (1.0, 7.0, 9.12), (1.14, 9.30)  # D; the hood F, photo 160

# ---------------------------------------------------------------- retaining walls (brief, "Retaining walls")
RETAIN_V, RETAIN_FALL = (-3.45, -3.0), 0.075  # D, M; the top falls 9.5 degrees toward the land side
# Each runs into the building's end wall, so that no slit stands open between them (chosen: the brief ends them 0.2 m short of it).
RETAIN = {"east": ((79.08, 5.00), (140.0, 5.40), (165.0, 5.40)), "west": ((-128.0, 4.90), (-79.5, 4.90))}  # u, top (M, good to 10 m)
SHADOW, SHADOW_WIDE, SHADOW_REACH, RETAIN_JOINT = 1.0, 0.05, 1.6, 6.0  # M (photos 154 and 160); how far down from the top the picture's line goes

# ---------------------------------------------------------------- paints: colour, roughness, reflection (brief, "Materials")
# black_panel, white_panel, concrete and pale_metal were darkened once after the app's stills (run 3).
MATERIALS = {
    "black_panel": ("#606365", 0.60, 1), "white_panel": ("#D4D5D3", 0.55, 1), "roof_white": ("#DDDBD7", 0.92, 1), "glass": ("#2A3338", 0.15, 2),
    "concrete": ("#A7A39B", 0.90, 1), "pale_metal": ("#B6B8B9", 0.60, 1), "dark_gap": ("#3A3C3E", 0.90, 1),
}  # fmt: skip
UNDER = 0.80  # soft darkening on undersides (as on the old terminal)
DOOR = 0.80  # the end door beside its black wall (S)
PANE_TONES = (1.0, 0.88, 0.94)  # neighbouring panes differ a little, 3 L* at most (look guide, section 4)
GLASS_DARK, GLASS_HEAD, GREEN_HEAD, BAR_DARK, PALE_LINE, TIMBER_TONE = "#14191C", "#2A3338", "#24332F", "#3A3C3E", "#C3C5C6", "#54432F"
BAR, HEAD_LINE, SILL_LINE, BRACE, BRACE_LIGHT = 0.06, 0.05, 0.10, 0.25, 2.5  # the braces 2.5 times the glass: at the brief's 1.5 the app showed none
# The braces, in panes from the window's west end: foot and head of each (M, run 3: photo 154 on window D; photo 160 has the same on window A).
BRACES = ((1.05, 2.7), (5.3, 3.8), (6.9, 8.7), (11.4, 9.7))

feet, depths = count(), count()  # no two shapes that stand in each other end in one plane there


def ground(u):
    """The drawn ground under a place."""
    return SLOPE * u


def foot():
    """How deep the next shape goes. The undersides of shapes that stand in each other do not lie in one plane."""
    return round(SKIRT + 0.03 * (next(feet) % 53), 3)


# What each gate is proved with: constants that build it wrong.
BREAKS = {
    "rim": {"RAISED_RIM_FALL": 0.0},
    "extent": {"RETAIN": {**RETAIN, "east": (*RETAIN["east"][:2], (166.0, 5.40))}},
    "roof": {"BOX": (7.93, 7.45), "BLOCK": (8.05, 7.60), "RAISED": (10.20, 9.75), "CANOPY": (7.50, 7.30), "TERRACE": (3.90, 3.70)},
    "window": {"LONG": {**LONG, "D": (-50.4, -23.4, 20)}},
    "undercroft": {"UNDER_WALL": -4.2},
    "return": {"RETURN": ((79.0, 79.2), (-3.5, -3.02))},
    "ends": {"WHITE_WEST": -30.0},
    "band": {"RAISED_BACK": 1.0},
    "wall": {"RETAIN": {**RETAIN, "west": ((-128.0, 4.60), (-79.5, 4.60))}},
    "glow": {"GLOW": (0.5, 0.4, 0.3)},
}
RAISED_RIM_FALL, GLOW = WIDE_RIM[1], None


# ================================================================ images: all drawn here, colours as multipliers but for the glass
def cover(x, middle, wide):
    """How much of each pixel a line covers. x holds the places of the pixels along one way, in metres."""
    pixel = abs(x.flat[1] - x.flat[0]) or abs(x[1, 0] - x[0, 0])
    return np.clip((wide / 2 + pixel / 2 - np.abs(x - middle)) / pixel, 0, 1)


def mixed(low, high, part):
    return np.asarray(low) * (1 - part[..., None]) + np.asarray(high) * part[..., None]


def lines(x, places, wide, tone):
    return 1 - (1 - tone) * np.max([cover(x, p, wide) for p in places], axis=0)


PANEL_TILE = (2 * PANEL, BLOCK[0] - BASE)  # metres: two panels wide, and the wall's whole height, so it wraps both ways
CONCRETE_TILE = 2 * RETAIN_JOINT
CONCRETE_ROWS = (64, 134, 250, 256)  # rows of the plain zone and of the shadow line's zone, of all


def draw_panels(side=512):
    """White panels: upright joints every 2.7 m and three level ones, in the look guide's tones."""
    x, y = ((np.arange(side) + 0.5) * long / side for long in PANEL_TILE)
    row = PANEL_TILE[1] / PANEL_ROWS
    upright, level = lines(x, [0, PANEL, 2 * PANEL], 0.04, 0.88), lines(y, [row * k for k in range(PANEL_ROWS + 1)], 0.03, 0.92)
    return to_srgb(np.minimum(upright[None, :], level[:, None])[..., None] * np.ones(3))


def draw_concrete(side=1024):
    """The retaining walls: upright joints every 6 m, and above them a zone with the shadow line under the top."""
    x = (np.arange(side) + 0.5) * CONCRETE_TILE / side
    _, low, high, rows = CONCRETE_ROWS
    under = SHADOW_REACH - (np.arange(rows) + 0.5 - low) * SHADOW_REACH / (high - low)
    upright, line = lines(x, [0, RETAIN_JOINT, 2 * RETAIN_JOINT], 0.04, 0.80), lines(under, [SHADOW], SHADOW_WIDE, 0.50)
    return to_srgb(np.minimum(upright[None, :], line[:, None])[..., None] * np.ones(3))


SEAM_STEP, SEAM_WIDE, SEAM_TONE, SEAM_SLOPE, SEAM_TILE, SEAM_SIDE = 3.0, 0.06, 0.90, 0.05, 6.0, 512  # brief


def draw_seams():
    """The roof's seams: lines of colour, and a low relief."""
    x = (np.arange(SEAM_SIDE) + 0.5) * SEAM_TILE / SEAM_SIDE
    places = [SEAM_STEP * k for k in range(round(SEAM_TILE / SEAM_STEP) + 1)]
    off = np.min([np.abs(x - p) for p in places], axis=0)
    relief = SEAM_SLOPE * SEAM_WIDE / math.pi * np.where(off < SEAM_WIDE / 2, (1 + np.cos(2 * math.pi * off / SEAM_WIDE)) / 2, 0)
    colour = np.tile(to_srgb(lines(x, places, SEAM_WIDE, SEAM_TONE))[None, :, None], (SEAM_SIDE, 1, 3))
    return colour, textures.normal_map(np.tile(relief, (SEAM_SIDE, 1)), SEAM_TILE, SEAM_TILE)


# ---------------------------------------------------------------- glass
def glazed(size, many=1, *, levels=(), head=GLASS_HEAD, edged=False, behind=None):
    """A painter of a window: so many panes between dark bars, dark at the foot and a little lighter at the head. edged gives it the pale
    lines at its head and its sill. behind(x, y, colour) paints what stands behind the glass."""
    wide = size[0] / many

    def painter(x, y):
        up = np.clip(y / size[1], 0, 1)
        colour = mixed(rgb(GLASS_DARK), rgb(head), up)
        if many > 1:
            colour = colour * np.asarray(PANE_TONES)[np.clip(x // wide, 0, many - 1).astype(int) % len(PANE_TONES)][..., None]
        if behind:
            colour = behind(x, y, colour)
        bars = [cover(x, wide * k, BAR) for k in range(many + 1)] + [cover(y, level, BAR) for level in (*levels, 0, size[1])]
        colour = mixed(colour, rgb(BAR_DARK), np.max(bars, axis=0))
        if edged:
            colour = mixed(colour, rgb(PALE_LINE), np.maximum(cover(y, size[1], 2 * HEAD_LINE), cover(y, 0, 2 * SILL_LINE)))
        return colour

    return painter


def braced(wide, high):
    """Pale diagonals behind the glass, two pairs that lean together at the head."""

    def behind(x, y, colour):
        near = np.zeros_like(x)
        for low, top in BRACES:
            a, way = np.array([low * wide, 0.0]), normalised(np.array([(top - low) * wide, high]))
            near = np.maximum(near, cover_at(np.abs((x - a[0]) * way[1] - (y - a[1]) * way[0]), BRACE, x))
        return mixed(colour, to_srgb(np.clip(to_linear(colour) * BRACE_LIGHT, 0, 1)), near)

    return behind


def cover_at(off, wide, x):
    """How much of each pixel a line covers whose middle lies off metres away."""
    pixel = abs(x[0, 1] - x[0, 0])
    return np.clip((wide / 2 + pixel / 2 - off) / pixel, 0, 1)


def timber(x, y, colour):
    """The courtyard's timber columns, warm strips behind the glass."""
    strips = np.max([cover(x, u - COURT_U[0], TIMBER_WIDE) for u in TIMBER], axis=0)
    return mixed(colour, rgb(TIMBER_TONE), strips)


LONG_PANE, LONG_HIGH, COURT_WIDE = 23.5 / 18, LONG_H[1] - LONG_H[0], COURT_U[1] - COURT_U[0]
FRAME_PANE = (1.5, FRAME_H[1] - SPLAY - FRAME_H[0] - FRAME_FALL)
CLEAR, SOUTH = (CLEAR_PANE, CLEAR_H[1] - CLEAR_H[0]), (1.38, SOUTH_H[1] - SOUTH_H[0])
GLASSES = {  # size in metres, pixels a metre, painter
    "braced": ((23.5, LONG_HIGH), 86, glazed((23.5, LONG_HIGH), 18, head=GREEN_HEAD, edged=True, behind=braced(LONG_PANE, LONG_HIGH))),
    "long": ((LONG_PANE, LONG_HIGH), 86, glazed((LONG_PANE, LONG_HIGH), head=GREEN_HEAD, edged=True)),
    "court": ((COURT_WIDE, COURT_H[1] - COURT_H[0]), 51,
              glazed((COURT_WIDE, COURT_H[1] - COURT_H[0]), COURT_PANES, levels=(COURT_BAR - COURT_H[0],), behind=timber)),
    "narrow": ((1.3, 2.1), 86, glazed((1.3, 2.1))), "clear": (CLEAR, 86, glazed(CLEAR)), "south": (SOUTH, 86, glazed(SOUTH)),
    "frame": (FRAME_PANE, 86, glazed(FRAME_PANE)),
}  # fmt: skip
SHEET, GUTTER = (2048, 1024), 6


def packed():
    """Where each window lies in the sheet, gutters left out: left, foot, width and height in pixels. Shelves of falling height."""
    sizes = {name: tuple(math.ceil(s * dense) for s in size) for name, (size, dense, _) in GLASSES.items()}
    places, shelves = {}, []  # each shelf: its foot, its height and how far it is filled
    for name in sorted(sizes, key=lambda n: -sizes[n][1]):
        wide, high = (s + 2 * GUTTER for s in sizes[name])
        shelf = next((s for s in shelves if s[2] + wide <= SHEET[0]), None)
        if shelf is None:
            shelf = [sum(s[1] for s in shelves), high, 0]
            shelves.append(shelf)
        places[name] = (shelf[2] + GUTTER, shelf[0] + GUTTER, *sizes[name])
        shelf[2] += wide
    if sum(s[1] for s in shelves) > SHEET[1]:
        raise ValueError(f"the windows take {sum(s[1] for s in shelves)} rows of pixels, and there are {SHEET[1]}")
    return places


PLACES = packed()


def draw_glass():
    colour = np.tile(rgb(GLASS_DARK), (SHEET[1], SHEET[0], 1))
    for name, (size, _, painter) in GLASSES.items():
        left, low, wide, high = PLACES[name]
        across = (np.arange(-GUTTER, wide + GUTTER) + 0.5) * size[0] / wide
        up = (np.arange(-GUTTER, high + GUTTER) + 0.5) * size[1] / high
        colour[low - GUTTER : low + high + GUTTER, left - GUTTER : left + wide + GUTTER] = painter(*np.meshgrid(across, up))
    return colour


SPOTS = {  # a plain place in the picture of each material that has one
    "white_panel": (0.25, 0.5 / PANEL_ROWS), "concrete": (0.25, CONCRETE_ROWS[0] / CONCRETE_ROWS[3]), "roof_white": (0.25, 0.25),
}  # fmt: skip
NO_IMAGE = ("black_panel", "pale_metal", "dark_gap")


def make_materials():
    seams, relief = draw_seams()
    roof = {"base": textures.image("new_terminal_seams", seams), "normal": textures.image("new_terminal_seams_relief", relief, data=True)}
    images = {
        "white_panel": {"base": textures.image("new_terminal_panels", draw_panels())}, "roof_white": roof,
        "concrete": {"base": textures.image("new_terminal_concrete", draw_concrete())},
        "glass": {"base": textures.image("new_terminal_glass", draw_glass())}, "pale_metal": {"glow": GLOW} if GLOW else {},
    }  # fmt: skip
    return {
        name: textures.material(name, "#FFFFFF" if name == "glass" else tone, rough, reflection=shine, **images.get(name, {}))
        for name, (tone, rough, shine) in MATERIALS.items()
    }


# ================================================================ faces
def look(material, shade=1.0, uv=None):
    """What a face looks like (common/shell.py says what each part is). uv is a place in the material's picture; without it the face is plain."""
    spot = SPOTS.get(material, (0.5, 0.5))
    return material, lambda p: shade, False, uv or (lambda *_: spot), ()


BLACK, CONCRETE, WHITE, METAL, DARK = (look(m) for m in ("black_panel", "concrete", "roof_white", "pale_metal", "dark_gap"))
ON_BASE = band(SKIRT - 1, BASE, CONCRETE)  # the concrete base under every wall on the land side


def panels(start):
    """White panels with their first upright joint at start."""
    wide, high = PANEL_TILE
    return look("white_panel", uv=lambda p, _, axis: ((p[axis] - start) / wide, (p[2] - BASE) / high))


def window(name, reach, heights, tone=1.0):
    """A drawing of the glass sheet, spread over a flush cell."""
    left, low, wide, high = PLACES[name]
    (x0, x1), (h0, h1) = reach, heights

    def uv(p, _, axis):
        across, up = (p[axis] - x0) / (x1 - x0), (p[2] - h0) / (h1 - h0)
        return (left + across * wide) / SHEET[0], (low + up * high) / SHEET[1]

    return x0, x1, h0, h1, look("glass", tone, uv)


def panes(name, reach, heights, many):
    """So many panes alike from one end of a window to the other."""
    ends = pairwise(np.linspace(*reach, many + 1))
    return [window(name, (a, b), heights, PANE_TONES[k % len(PANE_TONES)]) for k, (a, b) in enumerate(ends)]


RULES = Rules(
    ground=ground,
    depths=depths,
    rim=(RIM_WIDE, RIM_FALL),
    deck_from=DECK_FROM,
    under_rim=UNDER_RIM,
    deck_fall=(DECK_FALL, FALL_LONG),
    rise=(RISE, RISE_SLOPE),
    soffit=SOFFIT_WIDE,
    dive=DIVE,
    dives=DIVES_BY,
    taper=TAPER,
)
edge, mass = partial(shell.edge, RULES), partial(shell.Mass, rules=RULES)
block = partial(shell.block, ground=ground)
WIDE = RULES._replace(rim=WIDE_RIM, deck_from=WIDE_FROM)  # for the three big roofs


def painted(wall, bands=()):
    """The looks of a roof and what is under it: white above, black below."""
    return Paint(wall, bands, WHITE, under=look("black_panel", UNDER), flank=BLACK, base=DARK, seams=SEAM_TILE)


# ================================================================ the black box and what is under it
def apron_openings():
    """The windows of the apron side."""
    cells = [window("narrow", reach, NARROW_H) for reach in NARROW]
    for name, (a, b, many) in LONG.items():
        behind = min(BRACED.get(name, 0), many)
        middle = a + (b - a) * behind / many
        if behind:
            cells.append(window("braced", (a, middle), LONG_H))
        if many > behind:
            cells += panes("long", (middle, b), LONG_H, many - behind)
    return cells


def build_box():
    cap = band(CAP_FOOT, 99, METAL)
    opening, corner = (*FRAME_V, *FRAME_H, None), (UNDER_ENDS[1][1][1] - 0.05, 99, SKIRT - 1, BASE, BLACK)  # black down to its foot (photo 160)
    north = Side(over=BOX_V[1] - UNDER_BACK, cells=(band(-99, 99, DARK),), bands=(*apron_openings(), cap))
    sides = [RIM, Side(bands=(ON_BASE, corner, opening, cap)), north, RIM]
    top = shell.edge(WIDE, *BOX)
    box = mass(
        "black box",
        rectangle(BOX_U, BOX_V),
        sides,
        top,
        painted(BLACK, (ON_BASE, cap)),
        low=foot(),
        foot=BOX_FOOT,
        tilt=TILT["black box"],
        aside=ASIDE,
        rules=WIDE,
    )
    line_frame(box.shell)
    yield box.solid()
    (low, high), front = STRIP_H, STRIP_V[1]
    yield block("strip at the foot", rectangle(STRIP_U, STRIP_V), low, lean(high, -0.35, front), METAL)
    yield from map(roof_unit, UNITS)


def roof_unit(place):
    """A metal box with a wider hood, one closed shape: a hood of its own would hide level faces inside."""
    (u, v), (wide, low, high), (hood, top) = place, UNIT, HOOD
    made, rings = Shell("roof unit", ground), []
    for size, h in ((wide, low), (wide, high), (hood, high + 0.02), (hood, top)):
        rings.append(raised(rectangle((u - size / 2, u + size / 2), (v - size / 2, v + size / 2)), h))
    for (one, two), slant in zip(pairwise(rings), (0, -0.9, 0)):
        for i in range(4):
            a, b = one[i], one[(i + 1) % 4]
            made.add([a, b, two[(i + 1) % 4], two[i]], METAL, (b[1] - a[1], a[0] - b[0], slant))
    made.add(rings[-1], look("roof_white", 0.9), UP)
    made.add(rings[0], METAL, DOWN)
    return made.solid()


def line_frame(made):
    """The inside of the frame at the east end: its side toward the land and its lintel splay in to a glass wall."""
    front, back, (south, north), (low, high) = BOX_U[1], FRAME_BACK, FRAME_V, FRAME_H
    (wide, climb), rise = KERB, FRAME_FALL
    kerb, within, head = north - wide, south + SPLAY, high - SPLAY
    shade = look("black_panel", UNDER)
    made.add([(front, south, low), (front, kerb, low), (back, kerb, low + rise), (back, within, low + rise)], CONCRETE, UP)
    slope = [(front, kerb, low), (front, north, low + climb), (back, north, low + rise + climb), (back, kerb, low + rise)]
    made.add(slope, CONCRETE, UP)
    made.add([(front, kerb, low), (front, north, low), (front, north, low + climb)], CONCRETE, (1, 0, 0))
    made.add([(front, north, low + climb), (front, north, high), (back, north, head), (back, north, low + rise + climb)], BLACK, (0, -1, 0))
    made.add([(front, south, low), (front, south, high), (back, within, head), (back, within, low + rise)], BLACK, (0.3, 0.95, 0))
    made.add([(front, south, high), (front, north, high), (back, north, head), (back, within, head)], shade, (0.3, 0, -0.95))
    cuts = [*np.linspace(within, kerb, 7), north]
    for k, (a, b) in enumerate(pairwise(cuts)):
        foot_at = [low + rise + climb * max(v - kerb, 0) / wide for v in (a, b)]
        *_, glass = window("frame", (a, b), (low + rise, head), PANE_TONES[k % len(PANE_TONES)])
        made.add([(back, a, foot_at[0]), (back, b, foot_at[1]), (back, b, head), (back, a, head)], glass, (1, 0, 0))


def column(u):
    """A round column, smooth, darkened at the ground. Its head slants inside the box."""
    solid, half, around, low = Solid("column"), COLUMN / 2, 16, foot()
    turns = 2 * math.pi * np.arange(around) / around
    ways = np.column_stack([np.cos(turns), np.sin(turns), np.zeros(around)])
    rows = [low, *(ground(u) + h for h in (0.0, 0.15, 0.30, 1.40))]
    head = lambda way: 3.10 - 0.35 * half * way[1]
    at = lambda way, h: np.array([u + half * way[0], COLUMN_V + half * way[1], h])
    spot = [SPOTS["concrete"]] * 4
    for one, two in zip(ways, np.roll(ways, -1, axis=0)):
        for k, h in enumerate(rows):
            tops = (rows[k + 1],) * 2 if k + 1 < len(rows) else (head(one), head(two))
            corner = [at(one, h), at(two, h), at(two, tops[1]), at(one, tops[0])]
            solid.face(corner, "concrete", spot, [one, two, two, one], [ground_shade(p[2] - ground(u)) for p in corner])
    solid.face([at(w, head(w)) for w in ways], "concrete", [spot[0]] * around)
    solid.face([at(w, low) for w in ways[::-1]], "concrete", [spot[0]] * around)
    return solid


def build_undercroft():
    """Concrete walls with piers, round columns and a dark floor under the black box and the terrace."""
    front, back = UNDER_WALL, UNDER_BACK - 0.1
    head = lean(3.2, -0.2, front)
    for a, b in UNDER_WALLS:
        yield block("wall under the box", rectangle((a, b), (back, front)), foot(), head, CONCRETE)
        for u in (a - 0.03, (a + b - PIER) / 2, b + 0.03 - PIER):
            pier = rectangle((u, u + PIER), (front - 0.2, front + PIER_OUT))
            yield block("pier under the box", pier, foot(), lean(3.12, 0.35, front), CONCRETE)
    (west, west_v, low), (east, east_v, high) = UNDER_ENDS
    # Its south face turns away from the cab: square, it was sunlit and edge-on close behind the terrace's wall (app).
    end = [(west[0], west_v[0] - 0.1), (west[1], west_v[0]), (west[1], west_v[1]), (west[0], west_v[1])]
    yield block("end of the undercroft", end, foot(), lean(low, -0.15, west_v[1]), CONCRETE)
    yield block("base under the frame", rectangle(east, east_v), foot(), lean(high, 0.35, east[1], 0), CONCRETE)
    yield block("return of the east wall", rectangle(*RETURN), foot(), lean(3.10, 0.35, RETURN[1][1]), CONCRETE)
    for u in COLUMNS:
        yield column(u)
    outline = rectangle((west[1] - 0.05, east[0] + 0.05), (UNDER_BACK - 0.05, BOX_V[1] - 0.02))
    yield block("floor under the box", outline, foot(), lambda u, v: ground(u) + FLOOR - 0.01 * (v - UNDER_BACK), DARK)


def build_terrace():
    """The terrace west of the box. Its front beam goes on in the box's black panels (photo 154)."""
    north = Side(over=TERRACE_V[1] - UNDER_BACK + 0.03, cells=(band(-99, 99, DARK),), base=BLACK)  # clear of the box's own back wall
    rules = RULES._replace(rise=(RISE, 0.10), taper=TERRACE_TAPER)  # its slab is 1 m thick
    outline, sides, tilts = rectangle(TERRACE_U, TERRACE_V), [DIVES, DIVES, north, RIM], {"tilt": TERRACE_TILT, "aside": TERRACE_ASIDE}
    paint = Paint(CONCRETE, (), CONCRETE, under=look("concrete", UNDER), flank=CONCRETE, base=DARK, seams=None)
    yield mass("terrace", outline, sides, edge(*TERRACE), paint, rules=rules, low=foot(), foot=TERRACE_FOOT, **tilts).solid()
    (west, east), v, (low, high) = TERRACE_PLUG
    yield block("plate behind the terrace", rectangle((west, east), v), lean(low, 0.35, west, 0), lean(high, -0.35, west, 0), CONCRETE)


# ================================================================ the white block, the raised roof and the canopies
def south_front():
    """White at both corners, black, and dark glass between pale uprights under the canopies."""
    cells = [(BLOCK_U[0], SOUTH_WHITE[0], BASE, 99, panels(BLOCK_U[0])), (SOUTH_WHITE[1], BLOCK_U[1], BASE, 99, panels(BLOCK_U[1]))]
    for a, b, many in SOUTH_GLASS:
        cells += panes("south", (a, b), SOUTH_H, many)
        cells += [(u - UPRIGHT / 2, u + UPRIGHT / 2, *SOUTH_H, METAL) for u in np.arange(a + UPRIGHT_STEP, b - UPRIGHT, UPRIGHT_STEP)]
    return cells


def build_block():
    (u0, u1), (v0, v1), (a, b), inner = BLOCK_U, BLOCK_V, COURT_U, COURT_GLASS + 0.2
    corners = [
        (u0, v0), (a, v0), (a, inner), (b, inner), (b, v0), (u1, v0), (u1, v1 + OVER_BOX), (OVER_BOX_FROM, v1 + OVER_BOX), (OVER_BOX_FROM, v1),
        (u0, v1),
    ]  # fmt: skip
    front, court = Side(cells=tuple(south_front())), Side(cells=tuple(panes("south", COURT_SIDE[:2], SOUTH_H, COURT_SIDE[2])))
    door = (*END_DOOR, look("black_panel", DOOR))
    east, west = Side(cells=((v0, WHITE_EAST, BASE, 99, panels(v0)),)), Side(cells=((v0, WHITE_WEST, BASE, 99, panels(v0)), door))
    sides = [front, court, RIM, court, front, east, RIM, RIM, RIM, west]
    paint, top = painted(BLACK, (ON_BASE,)), shell.edge(WIDE, *BLOCK)
    yield mass("low block", corners, sides, top, paint, rules=WIDE, low=foot(), tilt=TILT["low block"], aside=ASIDE).solid()
    level, fall_south = COURT_FLOOR
    outline = rectangle((a - 0.05, b + 0.05), (v0 + 0.03, COURT_GLASS + 0.05))
    yield block("courtyard floor", outline, foot(), lean(level, fall_south, COURT_GLASS), CONCRETE)
    # One plate is the base of the whole south side: three walls end to end drew a line at both corners of the courtyard (app).
    outline = rectangle((u0 + 0.02, u1 - 0.02), (v0 - BASE_OUT, v0 + 0.1))
    yield block("base of the south side", outline, foot(), lean(BASE_TOP, 0.35, v0 - BASE_OUT), CONCRETE)


def dark_band(a, b):
    """The glass band under the raised roof, along one wall."""
    return panes("clear", (a, b), CLEAR_H, max(round((b - a) / CLEAR_PANE), 1))


def build_raised():
    """The raised roof. Its walls go down to the ground, and on the courtyard's north side they are one tall window."""
    (u0, u1), (v0, v1), (a, b), court, back = RAISED_U, RAISED_V, COURT_U, COURT_V[1], RAISED_BACK
    corners = [(u0, v0), (a, v0), (a, court), (b, court), (b, v0), (u1, v0), (u1, v1), (u0, v1)]
    under = lambda *cells: Side(over=back, cells=(ON_BASE, *cells))
    tall, high = window("court", COURT_U, COURT_H), v1 - back
    short = under(*dark_band(v0 + back, court + back))
    sides = [
        under(*dark_band(u0 + back, a - back)), short, under(*dark_band(a - back, a), tall, *dark_band(b, b + back)), short,
        under(*dark_band(b + back, u1 - back)), under(*dark_band(v0 + back, high)), under(*dark_band(u0 + back, u1 - back)),
        under(*dark_band(v0 + back, high)),
    ]  # fmt: skip
    rules = WIDE._replace(rise=RAISED_RISE)
    top = shell.edge(rules, *RAISED, fall=RAISED_RIM_FALL)
    yield mass("raised roof", corners, sides, top, painted(BLACK), rules=rules, low=foot(), foot=RAISED_FOOT, tilt=TILT["raised roof"]).solid()


def build_canopies():
    front, wall, end = CANOPY_V, BLOCK_V[0], COURT_V[1]
    crease = lambda west: (west + DECK_FROM + CANOPY_ASIDE[1], wall)  # a corner where the deck's second fall ends, so the wall's dive bends there
    (u0, u1), side = CANOPIES["west"]
    west = [(u0, front), (u1, front), (u1, end), (side, end), (side, wall), crease(u0), (u0, wall)], [RIM, RIM, RIM, DIVES, DIVES, DIVES, RIM]
    (u0, u1), side = CANOPIES["east"]
    east = [(u0, front), (u1, front), (u1, wall), crease(u0), (side, wall), (side, end), (u0, end)], [RIM, RIM, DIVES, DIVES, DIVES, RIM, RIM]
    for name, (corners, sides) in (("canopy, west", west), ("canopy, east", east)):
        hung = {"foot": CANOPY_FOOT, "flush": True, "dives": CANOPY_DIVES, "aside": CANOPY_ASIDE}
        yield mass(name, corners, sides, edge(*CANOPY), painted(BLACK), **hung).solid()


# ================================================================ retaining walls
def build_retaining():
    """Free walls with two faces. The shadow line follows the top, so the picture is laid from there down."""
    plain, line, last, rows = CONCRETE_ROWS
    (back, front), below = RETAIN_V, look("concrete", uv=lambda p, *_: (p[0] / CONCRETE_TILE, plain / rows))
    for name, stations in RETAIN.items():
        made, low = Shell(f"retaining wall, {name}", ground), foot()
        places, tops = zip(*stations)

        def under_top(p, *_, places=places, tops=tops):
            drop = np.interp(p[0], places, tops) - RETAIN_FALL * (front - p[1]) / (front - back) - p[2]
            return p[0] / CONCRETE_TILE, (last - (last - line) * drop / SHADOW_REACH) / rows

        above = look("concrete", uv=under_top)
        for (a, ha), (b, hb) in pairwise(stations):
            for v, way, drop in ((front, 1, 0.0), (back, -1, RETAIN_FALL)):
                (ta, tb), (ma, mb) = (ha - drop, hb - drop), (ha - drop - SHADOW_REACH, hb - drop - SHADOW_REACH)
                made.add([(a, v, ma), (b, v, mb), (b, v, tb), (a, v, ta)], above, (0, way, 0))
                made.add([(a, v, low), (b, v, low), (b, v, mb), (a, v, ma)], below, (0, way, 0))
            lid = [(a, front, ha), (b, front, hb), (b, back, hb - RETAIN_FALL), (a, back, ha - RETAIN_FALL)]
            made.add(lid, CONCRETE, UP)
            made.add([(*p[:2], low) for p in lid], CONCRETE, DOWN)
        for (u, top), way in ((stations[0], -1), (stations[-1], 1)):
            made.add([(u, front, low), (u, front, top), (u, back, top - RETAIN_FALL), (u, back, low)], CONCRETE, (way, 0, 0))
        yield made.solid()


def build():
    groups = (build_box(), build_undercroft(), build_terrace(), build_block(), build_raised(), build_canopies(), build_retaining())
    solids = [solid for group in groups for solid in group]
    parts = {}
    for solid in solids:
        parts[solid.name] = parts.get(solid.name, 0) + len(solid.triangles)
    print("PARTS, triangles", dict(sorted(parts.items(), key=lambda p: -p[1])), "together", sum(parts.values()))
    return to_object("kmry new terminal", solids, make_materials())


# ================================================================ measures: the brief's gates, on the file read back from disk
def fall(name, north, west, spot):
    """How far the deck of a big roof lies under its table's level at a place: the fall every deck has, and its tilts."""
    slope, reach = (0.0, 0.0) if name == "raised roof" else ASIDE
    return DECK_FALL + TILT[name] * (north - WIDE_FROM - spot[1]) + slope * min(spot[0] - west - WIDE_FROM, reach)


class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe = measure.Report(), measure.Probe(self.model)
        self.parts = measure.shells(self.model)

    def met(self, start, way):
        """The first face a ray meets: its place and its material."""
        hit = self.probe.hit(start, way)
        return (hit[0], hit[1]) if hit else (np.full(3, -999.0), None)

    def down(self, u, v, start=30.0):
        return float(self.met((u, v, start), DOWN)[0][2])

    def meets(self, name, start, way, wanted, place):
        """That the first face a level ray meets has the material wanted and stands at the place wanted."""
        axis = 0 if way[0] else 1
        got, material = self.met(start, way)
        self.report.near(f"{name}: {wanted} at (found {material})", got[axis] if material == wanted else -999, place, 0.10)

    def rims(self):
        rims = {  # a place on the outer face, and the way in
            "black box, apron": ((30, -2.8), (0, -1)), "black box, west": ((-73.3, -8), (1, 0)), "black box, east": ((79.1, -8), (-1, 0)),
            "black box, south": ((50, -14.7), (0, 1)), "low block, west": ((-79.6, -30), (1, 0)), "low block, south": ((-60, -44.2), (0, 1)),
            "low block, east": ((27.6, -30), (-1, 0)), "raised roof, west": ((-68.1, -25), (1, 0)), "raised roof, apron": ((0, -14.1), (0, -1)),
            "raised roof, courtyard": ((-25, -29.6), (0, 1)), "canopy, west": ((-60, -47.5), (0, 1)), "canopy, east": ((10, -47.5), (0, 1)),
            "terrace": ((-79.55, -9), (1, 0)),
        }  # fmt: skip
        for name, (at, way) in rims.items():
            outer, inner = (self.down(*(np.array(at) + d * np.array(way))) for d in (0.05, 0.45))
            self.report.near(f"2 fall of the rim's top over 0.5 m, {name}", (outer - inner) / 0.8, 0.083, 0.005)

    def extent(self):
        p = self.model.corners.reshape(-1, 3)
        for axis, low, high, (least, most) in zip("uvh", p.min(0), p.max(0), ((-128.0, 165.0), (-47.5, -2.8), (-5.0, 10.20))):
            self.report.near(f"14 {axis} from", low, least, 0.10)
            self.report.near(f"14 {axis} to", high, most, 0.10)

    def roofs(self):
        slab = RIM_FALL + UNDER_RIM  # canopies and terrace: the table gives the edge's top, and the deck lies this far under it
        for (u, v), h, drop in (
            ((50, -9), 7.71, fall("black box", -2.8, -73.3, (50, -9))), ((-75, -30), 7.83, fall("low block", -14.1, -79.6, (-75, -30))),
            ((-25, -20), 9.98, fall("raised roof", -14.1, -68.1, (-25, -20))), ((-25, -35), 3.65, 0.003 * 6.9),
            ((-60, -46.5), 7.30, slab + DECK_FALL * (1.0 - DECK_FROM) / FALL_LONG + 0.014 * 5.0),
            ((-76, -8), 3.70, slab + DECK_FALL + 0.014 * 2.95 + 0.014 * 4.5),
        ):  # fmt: skip
            self.report.near(f"15 roof at {u}, {v}, less its fall", self.down(u, v), h - drop, 0.10)

    def apron(self):
        way = (0, -1, 0)
        for wanted, places in (("glass", (60, 28, -3, -30, -60)), ("black_panel", (73, 46, 42, 14.5, 10, -17, -21, -64.6, -70))):
            for u in places:
                self.meets(f"16 apron wall at u {u}", (u, 40, 5.5), way, wanted, -2.8)
        seen = [self.met((u, 40, 5.5), way)[1] for u in np.arange(-63.5, -23.45, 0.1)]
        self.report.near("16 window D from u -63.5 to -23.5, places that are not glass", sum(m != "glass" for m in seen), 0, 0)
        for u in (50, 0, -52):
            self.meets(f"17 under the box at u {u}", (u, 40, 1.5), way, "concrete", -3.1)
        for u in (34, 18, -21, -37):
            self.report.at_most(f"17 nothing under the box before v -6.9 at u {u}", self.met((u, 40, 1.5), way)[0][1], -6.9)
        self.meets("17b return of the east wall under the black corner", (78.3, 40, 1.5), way, "concrete", -3.02)
        self.meets("19 glass under the raised roof", (0, 40, 9.0), way, "glass", -15.6)
        self.meets("19 edge of the raised roof", (0, 40, 9.9), way, "black_panel", -14.1)

    def ends(self):
        for v, wanted in ((-40, "white_panel"), (-25, "white_panel"), (-20, "black_panel")):
            self.meets(f"18 west end at v {v}", (-200, v, 6.0), (1, 0, 0), wanted, -79.6)
            self.meets(f"18 its base at v {v}", (-200, v, 2.0), (1, 0, 0), "concrete", -79.6)
        self.meets("18 back of the east frame", (200, -8, 5.0), (-1, 0, 0), "glass", 76.1)

    def retaining(self):
        for u, top in ((90, 5.05), (150, 5.40), (-100, 4.90)):
            self.report.near(f"20 top of the retaining wall at u {u}", self.down(u, -3.02), top, 0.05)
            self.meets(f"20 its apron face at u {u}", (u, 40, 2.0), (0, -1, 0), "concrete", -3.0)
            self.meets(f"20 its land face at u {u}", (u, -90, 2.0), (0, 1, 0), "concrete", -3.45)
        self.report.at_most("20 farthest v of the model", float(self.model.corners[..., 1].max()), -2.75)

    def night(self):
        glows = [m["name"] for m in self.model.materials if "emissiveTexture" in m or any(m.get("emissiveFactor", (0, 0, 0)))]
        self.report.near(f"21 materials that glow: {glows}", len(glows), 0, 0)

    def paint(self):
        self.report.at_most("vertex colour, highest", float(self.model.colours.max()), 1.0)
        for name, (_, rough, shine) in MATERIALS.items():
            made = self.model.materials[self.model.material_named(name)]
            paint, specular = made["pbrMetallicRoughness"], made.get("extensions", {}).get("KHR_materials_specular", {})
            found = specular.get("specularFactor", 1) * specular.get("specularColorFactor", (1, 1, 1))[0]
            right = abs(paint.get("roughnessFactor", 1) - rough) < 1e-3 and paint.get("metallicFactor", 1) == 0 and abs(found - shine) < 0.01
            self.report.near(f"{name}: roughness, metallic and reflection as in the brief", int(right), 1, 0)

    def photos(self):
        """Corners as they stand in the file, on the pixels the brief gives for them in the solved photos."""
        points = self.model.corners.reshape(-1, 3)
        for name, corner, wanted, allowed in PHOTO_CHECKS:
            nearest = points[np.linalg.norm(points - corner, axis=1).argmin()]
            found = pixel(VIEWS[name], nearest)
            self.report.at_most(f"photo {name}, {corner}, pixels from {wanted} (found {found.round(1).tolist()})", math.dist(found, wanted), allowed)

    def standing(self):
        """That every piece hangs together with one that stands in the ground, within 1 mm."""
        pieces = [self.model.corners[p["triangles"]].reshape(-1, 3) for p in self.parts]
        trees = [BVHTree.FromPolygons(q.tolist(), np.arange(len(q)).reshape(-1, 3).tolist()) for q in pieces]
        touches = lambda i, j: bool(trees[i].overlap(trees[j])) or any(trees[j].find_nearest(Vector(p), 0.001)[0] for p in pieces[i])
        held, front = set(), [i for i, q in enumerate(pieces) if q[:, 2].min() < -2]
        while front:
            i = front.pop()
            held.add(i)
            front += [j for j in range(len(pieces)) if j not in held and j not in front and (touches(i, j) or touches(j, i))]
        loose = [np.round(q.mean(0), 2).tolist() for i, q in enumerate(pieces) if i not in held]
        self.report.near(f"pieces that hang in the air: {loose[:8]}", len(loose), 0, 0)


def pixel(view, point):
    """Where a place falls in a solved photo, in pixels from its left and its top."""
    (wide, high), yaw, pitch, roll = view["size"], *(math.radians(view[k]) for k in ("yaw", "pitch", "roll"))
    ahead = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = normalised(np.cross(ahead, [0, 0, 1]))
    up = np.cross(right, ahead)
    right, up = right * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - right * math.sin(roll)
    way, focal = np.asarray(point, float) - view["eye"], wide / 2 / math.tan(math.radians(view["view"]) / 2)
    return np.array([wide / 2, high / 2]) + focal * np.array([way @ right, -(way @ up)]) / (way @ ahead)


LEVELS_LEFT = (  # material, and between which heights
    ("dark_gap", 0.05, 1.0),  # the undercroft's floor, on which its walls, piers and columns stand
    ("roof_white", 7.25, 7.35),  # the deck under a roof unit
)


def measure_terminal(path, out):
    gates = Gates(path)
    report = gates.report
    measure.standard(report, gates.model, 150_000)
    checks = (gates.rims, gates.extent, gates.roofs, gates.apron, gates.ends, gates.retaining, gates.night, gates.paint, gates.photos)
    for check in (*checks, gates.standing):
        check()
    measure.hidden_levels(report, gates.model, LEVELS_LEFT)
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, AFTERNOON = (bearing(180), 35), (bearing(235), 30)
CAB, PHOTO = (-614.9, -36.7, 9.5), (1920, 1280)
LENS = {"exposure": -0.7}


def solved(eye, turn, focal):
    return {**views.photo(eye, *turn, focal, PHOTO), "light": AFTERNOON, **LENS}


def near(eye, target, light=NOON, view=60, size=(1600, 1000)):
    return {"eye": eye, "target": target, "view": view, "size": size, "light": light, **LENS}


def from_cab(view):
    return {"eye": CAB, "yaw": bearing(111), "pitch": 0, "view": view, "size": (1920, 1080), "light": NOON, **LENS}


VIEWS = {
    "11_cab_15": from_cab(15),
    "11_cab_night": {**from_cab(15), "night": True},
    "12_east": solved((104.36, 15.14, 15.32), (-155.00, -15.23, -0.14), 1496),
    "13_west_land": solved((-172.81, -102.60, 27.67), (6.67, -13.28, -0.32), 1488),
    "14_window_d": solved((-70.14, 0.24, 9.51), (3.73, -19.18, -0.67), 1498),
    "15_west_end": solved((-35.3, 15.0, 10.1), (-139.3, -22.7, 1.0), 1489),
    "16_land": near((-25, -130, 14), (-25, -30, 6)),
    "16_land_west": near((-200, -60, 8), (-60, -25, 5)),
    "17_close": near((60, 32, 4), (35, -3, 4.5), AFTERNOON),
    "17_east_wall": near((190, 60, 20), (60, -10, 4), AFTERNOON),
    "18_runway": near((0, 300, 40), (0, 0, 5), AFTERNOON, 60, (1920, 700)),
    "c_frame": near((96, -6, 7), (78, -9, 5), AFTERNOON),
    "c_terrace": near((-90, 12, 6), (-74, -6, 3), AFTERNOON),
    "c_court": near((-26, -62, 12), (-26, -28, 6)),
    "c_court_side": near((-14, -52, 5), (-44, -34, 6)),
    "c_joint_east": near((44, -28, 12), (27, -15, 7)),
    "c_joint_west": near((-92, -26, 11), (-75, -14, 7)),
    "c_undercroft": near((26, 6, 1.7), (40, -5, 2), AFTERNOON),
    "c_above": near((-120, -90, 60), (-10, -20, 5)),
    "c_plan": {"eye": (10, -20, 300), "yaw": 90, "pitch": -90, "flat": 310, "size": (2000, 600), "light": AFTERNOON, **LENS},
}
PHOTO_CHECKS = (  # still, corner, its pixel in the photo, how far off it may be (brief, "Stills" and "In the app")
    ("12_east", (79.1, -14.7, 7.93), (284, 552), 8), ("12_east", (79.1, -2.8, 7.93), (694, 600), 8), ("12_east", (27.6, -44.2, 8.05), (617, 355), 8),
    ("13_west_land", (-79.6, -44.2, 8.05), (266, 590), 8), ("14_window_d", (-63.6, -2.8, 6.8), (1716, 737), 8),
    ("14_window_d", (-23.4, -2.8, 6.8), (1158, 213), 8), ("15_west_end", (-63.6, -2.8, 6.8), (1203, 183), 8),
)  # fmt: skip


def in_grey():
    """One grey for every face, for judging the masses alone."""
    bpy = views.bpy
    grey = bpy.data.materials.new("grey")
    surface = next(n for n in grey.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    surface.inputs["Base Color"].default_value, surface.inputs["Roughness"].default_value = (0.4, 0.4, 0.4, 1), 0.9
    for item in (o for o in bpy.data.objects if o.type == "MESH"):
        for slot in item.material_slots:
            slot.material = grey


def render(path, out, wanted, samples, grey):
    views.clear_scene()
    views.load(path)
    if grey:
        in_grey()
    level = views.ground()
    level.rotation_euler = (0, -math.atan(SLOPE), 0)  # the drawn ground climbs along u
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            views.still(out / f"{name}.png", view, NOON)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", action="store_true", help="put the GLB and its entry into scenery/KMRY, if every measure passes")
    parser.add_argument("--views", default="")
    parser.add_argument("--samples", type=int, default=48)
    parser.add_argument("--grey", action="store_true", help="render in one grey, for judging the masses alone")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", choices=BREAKS, help="build it wrong on purpose, to see a gate fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    globals().update(BREAKS.get(wanted.broken, {}))
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / MODEL
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build()], path)
        glb.slim(path, NO_IMAGE)
    report = measure_terminal(path, out / "new_terminal_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples, wanted.grey)
    if wanted.install:
        if report.failed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        manifest.install(REPO / "scenery" / "KMRY", "KMRY", path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
