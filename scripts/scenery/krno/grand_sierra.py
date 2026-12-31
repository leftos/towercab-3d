"""KRNO Grand Sierra hotel tower: a wide white block in the shape of a cross, striped with brown glass, with a raised core and four blank end walls.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/krno/grand_sierra.py --out .tmp/scenery/krno-grand-sierra

    --out DIR      where the GLB, grand_sierra_measures.json and any stills go
    --views a,b    also render these stills, or "all"
    --no-build     measure and render the GLB already in --out
    --install DIR  put the GLB and its entry into this airport folder, scenery/KRNO unless another is named, if every measure passes
    --draft        end well though a measure fails, so that a builder sends the files back
    --break X,Y    build it wrong on purpose, to see gates fail (BREAKS has the names)

Three pictures (draw_wall, draw_glass): the white wall's joints, the panes with their bars, and the light of the lit rooms. dull_bars() then
puts into the alpha of the second how much of the glass's reflection each spot keeps. glass_rows()
names every row of strips, light_up() marks its lit rooms (LIT, the brief's table), and glass_of() cuts a strip into the faces that lie on
the picture.

How it is put together: the whole building is one closed shape (build_mass). facade() makes every upright wall: an outline seen from the
front, in which each Strip leaves a hole that sink() closes with reveals, glass and white triangles. roof() makes every roof from rings, one
inside the other, and gives back the line in which it meets a higher wall, so that the wall begins on it. end_wall() makes the four
blank ends. What stands on the roofs, the small body under the core's overhang and the mast are closed shapes of their own.

Axes: metres, Z up. u is +X, along bearing 82.5, and v is +Y, along bearing 352.5. All heights are h, over 1350.6 m elevation; place()
turns u, v and h into the model's own numbers, and nothing else does.

Sources: "brief" is docs/modelling/briefs/krno-grand-sierra.md, whose tables give the sizes. L is lidar, M a photo or film with its solved
camera, F estimated from a photo, I inferred, S chosen because no source shows it, D the ground the app draws. "Read" marks what was read
again while building.
"""

import argparse
import json
import math
import random
import shutil
import struct
import sys
import tempfile
import zlib
from collections import Counter
from functools import partial
from itertools import pairwise
from pathlib import Path
from typing import NamedTuple

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, shell, textures, views
from common.mesh import ball, inside, to_object

AXIS = 82.5  # bearing of +u (L)
MODEL = "grand-sierra.glb"
ENTRY = {  # brief, "OpenStreetMap"
    "id": "grand-sierra", "modelFile": MODEL, "scale": 1,
    "position": {"lat": 39.5227314, "lon": -119.7795175, "height": 0, "rotation": 82.5}, "replaces": ["way/587088240"],
}  # fmt: skip
BREAKS = ("levels", "underside", "strips", "band", "dashes", "rooms")

# ---------------------------------------------------------------- one rule for every point (brief)
LIFT = 1.20  # the drawn ground at the origin lies so far under the real one (D)
SKIRT = -7.2  # the drawn ground runs from -0.4 to -4.4 (D), and 2 m more
GROUND = ((-71.0, 0.0, 60.0, 85.0, 100.0), (-1.8, -1.2, -2.3, -2.6, -4.0))  # brief, "In the app" 2: u, and the drawn ground there
SPLIT = 5.0  # under it the walls are plain and darken toward the ground, over it they have their strips


def place(u, v, h):
    """The model's own place of a point of the brief."""
    return np.array([u, v, h + LIFT])


def ground(u):
    """The height of the drawn ground."""
    return float(np.interp(u, *GROUND))


# ---------------------------------------------------------------- masses (brief: L)
WEST, EAST, SOUTH, NORTH = -20.8, 0.5, -11.55, 12.15  # the wings' sides; the slab's
STEP, END_SOUTH = 59.35, -9.20  # where the east end begins; its south side
PIER, PIER_V = (
    57.69,
    (SOUTH - 0.3, NORTH + 0.3),
)  # L, read: the slab ends in a wall 1.7 m thick, as high as its rims; M, read: it stands proud by 0.3 to 0.4
CORE_EAST, CORE_WEST, CORE_POINT, MIDDLE = 3.65, -24.9, -29.1, 0.3  # MIDDLE is the v of the core's point, and of the whole building
OVERHANG, OVERHANG_FALL = 97.5, 0.06  # M; S: how much the overhang's underside falls a metre from its edges inward


class Level(NamedTuple):
    """A roof's rim and its deck."""

    rim: float
    deck: float


ROOFS = {
    "core": Level(108.15, 107.10), "slab": Level(101.20, 99.95), "end": Level(94.30, 93.10), "west": Level(90.20, 89.10),
    "wing": Level(101.10, 100.05),
}  # fmt: skip
ONE_HEIGHT = {  # --break levels: as near to one height of 101.2 as the overhang leaves the shape closed
    "core": Level(101.60, 100.40), "slab": Level(101.20, 99.95), "end": Level(101.10, 99.90), "west": Level(97.30, 96.00),
    "wing": Level(101.10, 100.05),
}  # fmt: skip
RIM_WIDE, DECK_FROM, DECK_OVER, DECK_FALL, DECK_LONG = 0.3, 1.5, 0.35, 0.065, 7.0  # brief, "Roofs": a deck begins DECK_OVER higher and falls


class Fall(NamedTuple):
    """How a deck departs from an even one. Behind the sides in gentle it begins lower and falls less. As a whole it climbs by tilt, a metre along
    u and v, and has its own height at pivot."""

    gentle: tuple = ()
    tilt: tuple = (0.0, 0.0)
    pivot: tuple = (0.0, 0.0)


# A deck that runs level behind an end wall draws dashes through it for a pilot on the approach, who looks down on it by 0.3 to 0.8 degrees from
# 900 m. So each deck falls away from the wall before it, where that does not turn it toward the cab.
EVEN, FALLS = (
    Fall(),
    {
        "slab": Fall((), (0.015, 0.0), (30.0, 0.0)), "end": Fall((), (0.03, 0.0), (85.0, 0.0)), "west": Fall((), (-0.02, 0.0), (-45.0, 0.0)),
        "south": Fall((3,), (0.01, -0.02), (-10.0, -25.0)), "north": Fall((3,), (0.01, 0.0), (-10.0, 25.0)),
    },
)  # fmt: skip
# Behind the wings' west rims: from the cab, 21 degrees off square, a deck that falls 0.065 to the east rises 0.0234 a metre along the line of
# sight, which itself rises 0.0185. So nearly edge-on it drew dashes through the south end wall. At 0.03 it turns its back on the cab.
GENTLE_FALL = 0.03


class EndWall(NamedTuple):
    """A blank end wall: a head over a part as wide as the building behind it. runs is the axis it runs along; inner and outer are its two faces."""

    runs: int
    inner: float
    outer: float
    head: tuple
    body: tuple
    head_foot: float
    cut_foot: float
    top: float


END_WALLS = {
    # M, read: all are 2 m thick in the photos, not 2.4 to 3.1, and the lidar's decks run on to 99.1 and -68.7; the north one as the south one (I)
    "south": EndWall(0, -44.50, -46.50, (-22.60, 2.25), (WEST, EAST), 88.5, 86.8, 103.80),
    "north": EndWall(0, 45.00, 47.00, (-22.60, 2.30), (WEST, EAST), 88.5, 86.8, 103.80),
    "east": EndWall(1, 98.82, 100.85, (-11.20, 13.90), (END_SOUTH, NORTH), 81.0, 79.0, 95.20),
    "west": EndWall(1, -68.95, -71.10, (-13.30, 14.00), (SOUTH, NORTH), 77.4, 75.6, 92.90),  # M, read: 79.2 is where its bronze begins
}
TOP_FALL = 0.08  # how much lower a top is on its outer side; at 0.10 the cab sees the east wall's top edge-on, 24 m behind its near end
BRONZE_HIGH = 1.75  # M, read: the bronze part of a head's upright side; 1.7 to 1.9 m on three heads in two photos

# ---------------------------------------------------------------- strips (brief, "Facades": M)
FLOOR, GRID, TALL_PANE = 3.43, 85.8, 1.95  # a floor; the tall panes' heads lie at GRID + FLOOR n; the tall pane read again on both ground photos
SHORT_PANE = FLOOR - TALL_PANE
STRIP, REVEAL, PEAK = 2.55, 0.25, 0.7  # width; depth (S); height of the white triangle that closes a strip
FRAME_WIDE, FRAME_TAPER = 0.10, 0.25  # M: the dark line along both slopes of that triangle; S: over how much of a slope it grows to its width
PANE_PAIR = 1.5  # a strip at least so many times as wide as an ordinary one shows four panes side by side
MAIN_HEAD, END_HEAD, UPPER_FOOT, UPPER_HEAD = 87.05, 91.4, 90.0, 98.3
# M, read: the storey of the white band is 0.77 m higher than the others. So the upper row begins and ends with a whole short pane, and the east end
# has two panes of 1.32 m there
UPPER_GRID = UPPER_FOOT - FLOOR
BAND = 88.0  # in the white band the walls' joints change from one grid to the other: one level joint falls in it, as in the photos
JOINT_UNDER = 1.0  # M, read: the walls' level joints lie so far under the heads of the tall panes
FEET = {  # M where a photo shows them; west and north sides by the roofs beside them (S)
    "slab south": 8.8, "end south": 8.8, "wing east": 14.6, "south wing west": 17.0, "west south": 16.6, "north wing west": 19.0, "west north": 19.0,
    "slab north, near": 15.5, "slab north": 8.8, "end north": 8.8,
}  # fmt: skip
NEAR_UNTIL = 22.0  # the slab's north strips west of it end higher
SLAB_STRIPS = tuple(5.2 + 4.54 * k for k in range(12))
END_STRIPS, END_LAST, CORNER_STRIP = tuple(64.35 + 4.56 * k for k in range(7)), (96.20, END_WALLS["east"].inner), (59.8, 62.3)
WEST_STRIPS, WEST_FIRST = tuple(-64.2 + 4.65 * k for k in range(9)), (END_WALLS["west"].inner, -66.4)  # read: both ends show two whole panes
WING_STRIPS = {"south": tuple(-38.0 + 4.66 * k for k in range(6)), "north": tuple(12.7 + 4.66 * k for k in range(6))}
WIDE_STRIPS = {"south": (END_WALLS["south"].inner, -40.2), "north": (40.8, END_WALLS["north"].inner)}


class Room(NamedTuple):
    """A lit room: one tall pane of a strip, both halves. light is WARM or NEUTRAL; first counts its left pane within its run of rooms."""

    floor: int
    light: int
    first: int


class Strip(NamedTuple):
    """One strip of glass, from start to end along its wall. A pointed one is closed by a white triangle; an upper one has one at its foot too."""

    start: float
    end: float
    foot: float
    head: float
    pointed: bool = True
    upper: bool = False
    rooms: tuple = ()

    @property
    def grid(self):
        return UPPER_GRID if self.upper else GRID

    def has(self, floor):
        """Whether the whole tall pane of a floor lies in it."""
        head = self.grid + FLOOR * floor
        return self.foot <= head - TALL_PANE + 1e-6 and head <= self.head + 1e-6

    def outline(self):
        """The hole it leaves in its wall, anticlockwise seen with the wall's axis to the right."""
        middle = round((self.start + self.end) / 2, 5)
        under = [(middle, self.foot - PEAK)] if self.pointed and self.upper else []
        over = [(middle, self.head + PEAK)] if self.pointed else []
        return [(self.start, self.foot), *under, (self.end, self.foot), (self.end, self.head), *over, (self.start, self.head)]


# ---------------------------------------------------------------- night (brief, "Night")
WARM, NEUTRAL = 0, 1  # which floor of the glass picture is lit so
LIGHTS = (0.45 * np.array([1.0, 0.70, 0.40]), 0.40 * np.array([1.0, 0.84, 0.64]))  # linear; the look guide's colours
DIM, SILL_LIGHT = 0.6, 0.65  # every third pane, for a half-drawn curtain; how much of a pane's light is left at its sill
LIT = {  # floor n is the tall pane whose head lies at grid + FLOOR n: which strips are lit there, from the west, or from the core outward
    "slab south": {2: (9, 10), -3: (2, 3, 4), -6: (7, 8), -9: (11, 12), -12: (3, 4), -15: (8, 9, 10)},
    "end south": {-2: (3, 4), -7: (5, 6, 7), -13: (2, 3), -17: (4, 5)}, "west south": {-4: (3, 4), -8: (6, 7, 8), -14: (2, 3)},
    "wing": {3: (3, 4), -5: (2, 3), -11: (5, 6), -16: (3, 4)},
}  # fmt: skip
LIT |= {f"{name} north": {n - 2: run for n, run in LIT[f"{name} south"].items()} for name in ("slab", "west")}  # two floors lower
LIT["end north"] = {n: tuple(k - 1 for k in run) for n, run in LIT["end south"].items()}  # there is no strip in a corner there
LAMP_WIDE, RED = 0.5, (1.0, 0.05, 0.02)
LAMPS = ((99.5, -8.2, 95.43), (99.5, 11.7, 95.43), (0.35, -19.9, 101.33))  # M, March 2008; 0.02 lower than the brief, so that they sit in the wall

# ---------------------------------------------------------------- what stands on the roofs, and small parts (L)
BOXES = {  # u, v, top, the deck it stands on, and which way its top falls: away from the nearest rim
    "box by the core": ((4.5, 6.4), (-5.0, -0.3), 103.55, "slab", (0, 1)),
    "box on the north wing": ((-9.4, -3.0), (38.7, 42.4), 103.20, "wing", (-1, 0)),
    "box on the south wing": ((-17.1, -10.7), (-41.6, -38.1), 103.15, "wing", (1, 0)),
    "box on the west slab": ((-64.3, -59.7), (-7.0, 1.0), 92.25, "west", (0, 1)),
    "box on the spine": ((92.6, 95.3), (-2.5, -0.1), 96.60, "end", (0, 1)),
}  # fmt: skip
SINK = 0.05  # how deep one shape stands in another beside it: under the 0.07 m from which a hidden level face counts
ROOM = [(STEP - SINK, -3.2), (66.5, -3.2), (69.0, 1.4), (66.5, 6.1), (STEP - SINK, 6.1)]
SPINE = [  # with a notch for the box that stands on its edge, so that its top does not run on inside that
    (67.20, -1.8), (92.65, -1.8), (92.65, -0.15), (95.25, -0.15), (95.25, -1.8), (END_WALLS["east"].inner + SINK, -1.8),
    (END_WALLS["east"].inner + SINK, 1.9), (68.68, 1.9), (68.94, 1.4),
]  # fmt: skip
ROOM_TOP, SPINE_TOP, FOOT_UNDER = 100.0, 95.70, 1.3  # FOOT_UNDER: how far a foot goes down into a deck
FOOT_RISE, FOOT_WAY = (
    0.3,
    (-0.7, 0.7),
)  # each foot's underside climbs away from cab and approach: a level one shows through the wall before it as a dash
TAIL = 6.0  # room and body end in a wall with a slanting face: their feet run on so far into the building
BODY = [(WEST + SINK, -8.5), (WEST + SINK, 9.1), (-23.0, 9.1), (-25.5, 0.3), (-23.0, -8.5)]  # under the overhang (S)
BODY_TOP, BODY_CLIMB = 97.6, 0.2  # it ends in the core, climbing, so that nothing level lies hidden there
BODY_CELL = ((0.9, 2.82), (92.0, 96.0))  # F: along v and up; 2 m along the slanting side
CORE_CELLS = {  # M: on the core's east face; and, read, on its south face, a window of two by two panes over the wing's roof
    "east": ((-0.7, 1.2), (102.3, 105.5)), "south": ((-5.0, -2.3), (101.3, 106.4)),
}  # fmt: skip
MAST, MAST_WIDE, MAST_TOP, MAST_FOOT = (-22.9, -11.06), 0.35, 110.2, 107.4  # M; just inside the rim, whose top would else run on hidden in it

# ---------------------------------------------------------------- materials (brief)
# The reflection's own colour, and its strength. Read in the app: at (7.1, 5.3, 4.1) and 0.7 the wings' glass in shade was blue, b* -5 to -10.
# A low strength also weakens the untinted reflection at a slant, which is the sky's.
BRONZE_SHINE, BRONZE_STRENGTH = (25.0, 13.8, 9.5), 0.25
MATERIALS = {  # base, roughness, strength of the reflection, its colour
    "white_wall": ("#E4E5E3", 0.75, 1.0, (1, 1, 1)), "bronze_glass": ("#3A2E24", 0.15, BRONZE_STRENGTH, BRONZE_SHINE),
    "roof_matt": ("#D2D3D1", 0.90, 1.0, (1, 1, 1)),
    "bay_bronze": ("#7A5A50", 0.60, 1.0, (1, 1, 1)), "dark_gap": ("#3A3C3E", 0.90, 0.3, (1, 1, 1)),
    "obstruction_light": ("#C4756F", 0.50, 1.0, (1, 1, 1)),
}  # fmt: skip
PICTURED = ("white_wall", "bronze_glass")  # those that keep their place on a picture


def full(_):
    """A face as light as its material."""
    return 1.0


def middle_spot(*_):
    return 0.5, 0.5


def walled(pitch=None, joint=0.0):
    """White wall. Its picture is one floor high and one pier and strip wide, with the upright joint at its edge; joint is where one falls.
    Without a pitch the wall has level joints alone."""

    def spot(p, centre, axis):
        grid = UPPER_GRID if pitch and centre[2] > BAND else GRID
        return (p[axis] - joint) / pitch if pitch else 0.5, (p[2] - grid + JOINT_UNDER) / FLOOR

    return "white_wall", full, False, spot, ((2, BAND),) if pitch else ()


def glazed(along, u, heights, v):
    """Glass between two places along its wall and two heights. u and v are the places of these on the picture."""
    return "bronze_glass", full, False, lambda p, _, axis: (np.interp(p[axis], along, u), np.interp(p[2], heights, v)), ()


WALL = walled()
JOINT = ("white_wall", lambda _: JOINT_TONE, *WALL[2:])  # an upright or slanting joint of an end wall, a flush part of its own
ROOF, SLOPE = ("roof_matt", full, True, middle_spot, ()), ("roof_matt", full, False, middle_spot, ())
BRONZE, DARK = ("bay_bronze", full, False, middle_spot, ()), ("dark_gap", full, False, middle_spot, ())


# ================================================================ pictures
SHEET = 512  # pixels, both ways
COLUMNS, STOREYS = 4, 2  # the glass sheet: four strips wide and two floors high
DARK_COLUMN, LIT_COLUMN = (0.0, 0.25), (0.50, 0.75)  # a whole dark strip lies on either side of the lit one: small copies of the sheet mix neighbours
LIT_MIDDLE = 0.625  # left of it lies a left pane with its whole light, right of it a right one with the curtain half drawn
GLASS_UP = 5.0  # how much lighter than its material, in L*, so that the stripes change less as the eye moves (gate 9 of the look guide)
PANE_TONES = ((0.8, -1.4, -0.5, 1.5), (-1.1, 0.6, 1.2, -1.1))  # L*: for both floors the short panes, left and right, and the tall ones (at most 3)
BAR, BAR_WIDE = "#14191C", 0.12  # M, both ground photos
BAR_SHINE = 0.1  # the share of the glass's reflection a bar keeps: with all of it even black paint is only 3 L* under the pane by day
SIDE_BAR, SHORT_BAR, TALL_BAR = 1.0, 0.8, 0.6  # how strong upright bars are beside the level ones: at the sides, in short panes, in tall ones
JOINT_WIDE, JOINT_DEEP = 0.03, 0.92  # look guide, section 6
JOINT_TONE, END_JOINT_WIDE, SLANT_LONG = 0.88, 0.04, 4.3  # those of the end walls, which photos show


def lighter(colour, by):
    """A linear colour made lighter by so many L*, in its own hue."""
    luminance = float(colour @ (0.2126, 0.7152, 0.0722))
    return colour * ((measure.lightness(colour) + by + 16) / 116) ** 3 / luminance


def draw_wall():
    """One floor of white wall, one pier and strip wide: a level joint at its foot and an upright one at its edge."""
    wide, high = (textures.line(SHEET, 0, JOINT_WIDE / 2 / size * SHEET, 1.0) for size in (4.54, FLOOR))
    paint = textures.rgb(MATERIALS["white_wall"][0])
    return textures.blend(textures.blank(SHEET, SHEET, paint), paint * JOINT_DEEP, np.maximum(wide[None, :], high[:, None]))


def draw_bars(high, wide):
    """How much of a bar covers each pixel of one floor of a strip, its short panes below: once for the paint and once for the light."""
    level = [textures.line(high, h / FLOOR * high, BAR_WIDE / 2 / FLOOR * high, 1.0) for h in (0, SHORT_PANE)]
    side, middle = (textures.line(wide, x, BAR_WIDE / 2 / STRIP * wide, 1.0) for x in (0, wide / 2))
    across = np.maximum(*level)[:, None]
    tall = (np.arange(high) + 0.5 > SHORT_PANE / FLOOR * high)[:, None]
    paint = np.maximum(across, np.maximum(side * SIDE_BAR, middle * np.where(tall, TALL_BAR, SHORT_BAR)))
    return paint, np.maximum(across, np.maximum(side, middle)), tall


def draw_glass():
    """The glass sheet: the colour of its panes and bars, the same in all four columns, and the light of the lit one."""
    high, wide = SHEET // STOREYS, SHEET // COLUMNS
    paint, dark, tall = draw_bars(high, wide)
    base, right = textures.to_linear(textures.rgb(MATERIALS["bronze_glass"][0])), np.arange(wide) >= wide // 2
    colour, glow = np.zeros((SHEET, SHEET, 3)), np.zeros((SHEET, SHEET, 3))
    climb = np.clip((np.arange(high) / high * FLOOR - SHORT_PANE) / TALL_PANE, 0, 1)[:, None]
    for storey, light in enumerate(LIGHTS):
        rows = slice(storey * high, (storey + 1) * high)
        tones = [textures.to_srgb(lighter(base, GLASS_UP + by)) for by in PANE_TONES[storey]]
        panes = np.array(tones)[np.where(tall, 2, 0) + right]
        colour[rows] = np.tile(textures.blend(panes, textures.rgb(BAR), paint), (1, COLUMNS, 1))
        level = tall * (1 - dark) * (SILL_LIGHT + (1 - SILL_LIGHT) * climb) * np.where(right, DIM, 1.0)
        glow[rows, int(LIT_COLUMN[0] * SHEET) : int(LIT_COLUMN[1] * SHEET)] = level[..., None] * light
    return colour, np.floor(textures.to_srgb(glow) * 255) / 255  # rounded down, so that no pixel passes its level


def png(pixels):
    """An 8-bit PNG with alpha, from rows from the top down. Nothing is multiplied by the alpha."""
    high, wide, _ = pixels.shape
    rows = np.hstack([np.zeros((high, 1), np.uint8), pixels.reshape(high, -1)])  # each row begins with its filter, none
    parts = (b"IHDR", struct.pack(">IIBBBBB", wide, high, 8, 6, 0, 0, 0)), (b"IDAT", zlib.compress(rows.tobytes(), 9)), (b"IEND", b"")
    return b"\x89PNG\r\n\x1a\n" + b"".join(
        struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data)) for kind, data in parts
    )


def dull_bars(path):
    """Takes most of the glass's reflection off its bars: the alpha of the glass picture, which the file then names as its specularTexture too."""
    tree, blocks = glb._take_apart(path)
    glass = next(m for m in tree["materials"] if m["name"] == "bronze_glass")
    texture = glass["pbrMetallicRoughness"]["baseColorTexture"]
    number = tree["textures"][texture["index"]]["source"]
    paint, _, _ = draw_bars(SHEET // STOREYS, SHEET // COLUMNS)
    shine = np.tile(1 - (1 - BAR_SHINE) * paint, (STOREYS, COLUMNS))
    sheet = np.dstack([glb.Glb(path).picture(number), shine])[::-1]  # both have their lowest row first, a PNG its highest
    block = tree["images"][number]["bufferView"]
    blocks[block] = png(np.round(sheet * 255).astype(np.uint8))
    tree["bufferViews"][block]["byteLength"] = len(blocks[block])
    glass["extensions"]["KHR_materials_specular"]["specularTexture"] = dict(texture)
    glb._put_together(path, tree, blocks)


# ================================================================ walls with strips
class Face(NamedTuple):
    """An upright plane: the axis it runs along, where it stands on the other one, and which way it looks along that, 1 or -1."""

    runs: int
    line: float
    way: int

    def at(self, s, h, deep=0.0):
        off = self.line - self.way * deep
        return (s, off, h) if self.runs == 0 else (off, s, h)

    def out(self):
        return (0, self.way, 0) if self.runs == 0 else (self.way, 0, 0)


def facade(mass, face, outline, looks=WALL, strips=(), *, patches=()):
    """One upright wall. outline is seen from the front, in the face's own axis and height; patches are flush parts of it with a look of their own."""
    holes = [strip.outline() for strip in strips]
    points, edges = [], []
    for ring in (outline, *holes, *(ring for ring, _ in patches)):
        ring = [p for i, p in enumerate(ring) if math.dist(p, ring[i - 1]) > 1e-6]
        edges += [(len(points) + i, len(points) + (i + 1) % len(ring)) for i in range(len(ring))]
        points += ring
    found, _, faces, *_ = delaunay_2d_cdt(points, edges, [], 0, 1e-6)
    for corners in ([tuple(found[i]) for i in face_] for face_ in faces):
        centre = np.mean(corners, axis=0)
        if inside(centre, outline) and not any(inside(centre, hole) for hole in holes):
            look = next((look for ring, look in patches if inside(centre, ring)), looks)
            mass.add([face.at(*p) for p in corners], look, face.out())
    for strip in strips:
        sink(mass, face, strip, looks)


def sink(mass, face, strip, look):
    """What closes one strip's hole: its reveals, its glass and the triangles at its ends."""
    ring, axis = strip.outline(), face.runs
    middle = np.mean(ring, axis=0)
    for p, q in pairwise([*ring, ring[0]]):
        across = np.array([q[1] - p[1], p[0] - q[0]])  # square to the edge; it has to point into the hole
        across = across * np.sign(across @ (middle - p))
        out = (across[0], 0, across[1]) if axis == 0 else (0, across[0], across[1])
        mass.add([face.at(*p), face.at(*q), face.at(*q, REVEAL), face.at(*p, REVEAL)], WALL, out)
    for (s0, s1), (low, high), u, v in glass_of(strip):
        corners = (s0, low), (s1, low), (s1, high), (s0, high)
        mass.add([face.at(*p, REVEAL) for p in corners], glazed((s0, s1), u, (low, high), v), face.out())
    for peak in points_of(strip):
        close_point(mass, face, strip, look, peak)


def points_of(strip):
    """The points of a strip, each as how far its tip lies over the glass, or under it."""
    return (PEAK, -PEAK)[: 1 + strip.upper] if strip.pointed else ()


def close_point(mass, face, strip, look, peak):
    """The sunk white triangle over or under a strip, with the dark frame line along its two slopes. The line begins as a taper, so that the edge
    the triangle shares with the glass stays whole."""
    height = strip.head if peak > 0 else strip.foot
    middle, half = (strip.start + strip.end) / 2, (strip.end - strip.start) / 2
    long, way = math.hypot(half, peak), math.copysign(1, peak)
    a, b, c = (strip.start, height), (middle, height + peak), (strip.end, height)
    inner = (middle, height + peak - way * FRAME_WIDE * long / half)
    along = (FRAME_TAPER * half + FRAME_WIDE * abs(peak)) / long
    up = height + way * (FRAME_TAPER * abs(peak) - FRAME_WIDE * half) / long
    p, q = (strip.start + along, up), (strip.end - along, up)
    for corners, paint in (((a, b, inner, p), DARK), ((b, c, q, inner), DARK), ((p, inner, q), look), ((a, p, q, c), look)):
        mass.add([face.at(*s, REVEAL) for s in corners], paint, face.out())


def storeys(strip):
    """The glass of a strip, floor by floor from its foot: both heights, where these lie on the picture of a floor, 0 to 1, and the floor whose
    tall pane it holds, or None. The last piece of a row is a whole short pane, though a little lower than the others."""
    short, highest = SHORT_PANE / FLOOR, GRID if strip.head == END_HEAD else strip.head
    for n in range(math.floor((strip.foot - strip.grid) / FLOOR + 0.01) + 1, math.ceil((highest - strip.grid) / FLOOR - 0.01) + 1):
        base = strip.grid + FLOOR * (n - 1)
        low, high = max(round(base, 5), strip.foot), min(round(base + FLOOR, 5), highest)
        whole = high == round(base + FLOOR, 5)
        yield (low, high), ((low - base) / FLOOR, 1.0 if whole else short), n if strip.has(n) else None
    if strip.head == END_HEAD:  # the high storey behind the band: two panes over each other, and a short one over them
        foot, head = GRID + SHORT_PANE, END_HEAD - SHORT_PANE
        half = (head - foot) / 2
        for low, high, start in ((GRID, foot, 0), (foot, foot + half, short), (foot + half, head, short), (head, END_HEAD, 0)):
            yield (round(low, 5), round(high, 5)), (start, start + (high - low) / FLOOR), None


def glass_of(strip):
    """The faces of a strip's glass: from where to where along the wall, both heights, and their places across and up the picture."""
    pairs = 2 if strip.end - strip.start > PANE_PAIR * STRIP else 1
    wide = (strip.end - strip.start) / pairs
    rooms = {room.floor: room for room in strip.rooms}
    for number, (heights, spots, floor) in enumerate(storeys(strip)):
        for pair in range(pairs):
            start = strip.start + wide * pair
            turn = random.Random(f"{start:.2f} {strip.foot} {number}").randrange(2 * STOREYS)  # which floor of the sheet, and whether mirrored
            dark = DARK_COLUMN[:: -1 if turn % 2 else 1]
            up = lambda spots, storey: tuple((storey + spot) / STOREYS for spot in spots)
            if floor in rooms:
                sill = round(heights[1] - TALL_PANE, 5)
                yield (start, start + wide), (heights[0], sill), dark, up((spots[0], SHORT_PANE / FLOOR), turn // 2)
                yield from lit_panes(rooms[floor], (start, start + wide), (sill, heights[1]), up((SHORT_PANE / FLOOR, 1.0), rooms[floor].light))
            else:
                yield (start, start + wide), heights, dark, up(spots, turn // 2)


def lit_panes(room, along, heights, v):
    """Both panes of a lit room. Each lies on the bright or on the dimmer half of the lit column, mirrored where that is the other pane's."""
    middle = round(sum(along) / 2, 5)
    for k, reach in enumerate(((along[0], middle), (middle, along[1]))):
        edge = LIT_COLUMN[1] if (room.first + k) % 3 == 2 else LIT_COLUMN[0]
        yield reach, heights, (LIT_MIDDLE, edge) if k else (edge, LIT_MIDDLE), v


# ================================================================ roofs
def moved_in(corners, rims, deep):
    """An outline, anticlockwise, with the sides that have a rim moved in."""
    ring, count = np.asarray(corners, float), len(corners)
    ways = np.roll(ring, -1, axis=0) - ring
    outs = np.column_stack([ways[:, 1], -ways[:, 0]]) / np.linalg.norm(ways, axis=1, keepdims=True)
    offs = np.einsum("ij,ij->i", outs, ring) - deep * np.asarray(rims, float)
    return [np.linalg.solve([outs[i - 1], outs[i]], [offs[i - 1], offs[i]]) for i in range(count)]


def roof(mass, corners, rims, level, fall=EVEN):
    """A deck behind rims, over an outline whose sides either have a rim or meet a higher wall.

    Returns the line in which it meets each higher wall: the side's number, and its points from the side's first corner to its last.
    """
    middle = level.deck + DECK_OVER - DECK_FALL * DECK_LONG
    begin = [middle + (GENTLE_FALL if {i, (i - 1) % len(corners)} & set(fall.gentle) else DECK_FALL) * DECK_LONG for i in range(len(corners))]
    section = [(0.0, level.rim), (RIM_WIDE, level.rim), (DECK_FROM, None), (DECK_FROM + DECK_LONG, middle)]
    section = [(deep, begin if h is None else [h] * len(corners)) for deep, h in section]
    tilted = lambda p: np.dot(np.subtract(p, fall.pivot), fall.tilt)
    rings = [
        [(*p, h + (tilted(p) if deep >= DECK_FROM else 0.0)) for p, h in zip(moved_in(corners, rims, deep), heights)] for deep, heights in section
    ]
    for (one, two), look in zip(pairwise(rings), (ROOF, SLOPE, ROOF)):
        for i, rim in enumerate(rims):
            j = (i + 1) % len(corners)
            if rim:
                mass.add([one[i], one[j], two[j], two[i]], look, shell.UP)
    mass.add(rings[-1], ROOF, shell.UP)
    met = {i: (i, (i + 1) % len(corners)) for i, rim in enumerate(rims) if not rim}
    return {i: [ring[a] for ring in rings] + [ring[b] for ring in rings[::-1]] for i, (a, b) in met.items()}


def seen(line, axis):
    """A line of points as one sees it from the front of a wall along that axis, from the lower end of the axis to the higher."""
    flat = [(float(p[axis]), float(p[2])) for p in line]
    return flat if flat[0][0] < flat[-1][0] else flat[::-1]


def build_roofs(mass, levels, broken):
    """All roofs. Returns the lines in which they meet higher walls, by the wall."""
    falls = dict.fromkeys(FALLS, EVEN) if "dashes" in broken else FALLS
    east, west = END_WALLS["east"].inner, END_WALLS["west"].inner
    over = lambda u, v: shell.rectangle(u, v)
    core = [(CORE_EAST, SOUTH), (CORE_EAST, NORTH), (CORE_WEST, NORTH), (CORE_POINT, MIDDLE), (CORE_WEST, SOUTH)]
    roof(mass, core, (True,) * 5, levels["core"])
    slab = roof(mass, over((CORE_EAST, PIER), (SOUTH, NORTH)), (True, False, True, False), levels["slab"], falls["slab"])
    end = roof(mass, over((STEP, east), (END_SOUTH, NORTH)), (True, False, True, False), levels["end"], falls["end"])
    low = roof(mass, over((west, WEST), (SOUTH, NORTH)), (True, False, True, False), levels["west"], falls["west"])
    south = roof(mass, over((WEST, EAST), (END_WALLS["south"].inner, SOUTH)), (False, True, False, True), levels["wing"], falls["south"])
    north = roof(mass, over((WEST, EAST), (NORTH, END_WALLS["north"].inner)), (False, True, False, True), levels["wing"], falls["north"])
    return {
        "core east": seen(slab[3], 1), "pier": seen(slab[1], 1), "step": seen(end[3], 1), "east": seen(end[1], 1), "under the core": seen(low[1], 1),
        "west": seen(low[3], 1),
        "south": seen(south[0], 0), "core south": seen(south[2], 0), "core north": seen(north[0], 0), "north": seen(north[2], 0),
    }  # fmt: skip


# ================================================================ the building
def end_wall(mass, wall, met):
    """A blank end wall from SPLIT up, but for the sides of its lower part, which belong to the facades beside it. met is the roof's line."""
    (a0, a1), (b0, b1), way = wall.head, wall.body, 1 if wall.outer > wall.inner else -1
    outer, inner = Face(wall.runs, wall.outer, way), Face(wall.runs, wall.inner, -way)
    low, high = wall.top - TOP_FALL / 2, wall.top + TOP_FALL / 2
    cut = [(b1, wall.cut_foot), (a1, wall.head_foot)], [(a0, wall.head_foot), (b0, wall.cut_foot)]
    middle, half = (a0 + a1) / 2, END_JOINT_WIDE / 2
    joints = [
        (shell.rectangle((middle - half, middle + half), (SPLIT, low)), JOINT),
        *((slant(b, wall.cut_foot, side), JOINT) for b, side in ((b0, 1), (b1, -1))),
    ]
    facade(mass, outer, [(b0, SPLIT), (b1, SPLIT), *cut[0], (a1, low), (a0, low), *cut[1]], patches=joints)
    facade(mass, inner, [*cut[0], (a1, high), (a0, high), *cut[1], *met])
    mass.add([outer.at(a0, low), outer.at(a1, low), inner.at(a1, high), inner.at(a0, high)], ROOF, shell.UP)
    for a, b, side in ((a0, b0, -1), (a1, b1, 1)):
        out = (side, 0, 0) if wall.runs == 0 else (0, side, 0)
        lip = wall.head_foot + BRONZE_HIGH
        mass.add(
            [outer.at(b, wall.cut_foot), inner.at(b, wall.cut_foot), inner.at(a, wall.head_foot), outer.at(a, wall.head_foot)], BRONZE, (*out[:2], -1)
        )
        mass.add([outer.at(a, wall.head_foot), inner.at(a, wall.head_foot), inner.at(a, lip), outer.at(a, lip)], BRONZE, out)
        mass.add([outer.at(a, lip), inner.at(a, lip), inner.at(a, high), outer.at(a, low)], WALL, out)


def slant(start, height, side):
    """The joint that runs on inward from the foot of a head's cut, falling at 45 degrees. side is the way inward."""
    reach, half = [(start + side * far, height - far) for far in (0.05, 0.05 + SLANT_LONG / math.sqrt(2))], END_JOINT_WIDE / 2 / math.sqrt(2)
    return [(s + side * k * half, h + k * half) for (s, h), k in zip([*reach, *reach[::-1]], (1, 1, -1, -1))]


def pier(mass, rim, met):
    """The wall in which the slab ends over the lower east end, but for its foot. met has the roofs' lines on both its sides."""
    (south, north), middle = PIER_V, (SOUTH, NORTH)
    for v, way in zip(PIER_V, (-1, 1)):
        facade(mass, Face(0, v, way), shell.rectangle((PIER, STEP), (SPLIT, rim)))
    sides = lambda line: [(south, SPLIT), *line, (north, SPLIT), (north, rim), (south, rim)]
    facade(mass, Face(1, PIER, -1), sides([(middle[0], SPLIT), *met["pier"], (middle[1], SPLIT)]))
    facade(mass, Face(1, STEP, 1), sides([(END_SOUTH, SPLIT), *met["step"], (NORTH, SPLIT)]))
    mass.add([(*p, rim) for p in shell.rectangle((PIER, STEP), PIER_V)], ROOF, shell.UP)


def rows(starts, foot, head, last_flat=False):
    """A row of ordinary strips. foot is a height or a function of where a strip starts."""
    foot = foot if callable(foot) else lambda _, h=foot: h
    return [Strip(s, round(s + STRIP, 5), foot(s), head, not (last_flat and s == starts[-1])) for s in starts]


def upper(strips):
    """The upper row over a main one."""
    return [s._replace(foot=UPPER_FOOT, head=UPPER_HEAD, upper=True) for s in strips]


def slab_rows(side, broken):
    """The rows of the long sides, from the west: which part's, and the strips."""
    near = (lambda u: FEET["slab north, near"] if u < NEAR_UNTIL else FEET["slab north"]) if side == "north" else FEET["slab south"]
    yield "west", [Strip(*WEST_FIRST, FEET[f"west {side}"], MAIN_HEAD, False), *rows(WEST_STRIPS, FEET[f"west {side}"], MAIN_HEAD)]
    main = rows(SLAB_STRIPS, near, MAIN_HEAD, last_flat=True)
    if "band" in broken:
        yield "slab", [strip._replace(head=UPPER_FOOT + 1.0) for strip in main]
    else:
        yield "slab", main
        yield "slab", upper(main)
    ends = [*rows(END_STRIPS, FEET[f"end {side}"], END_HEAD), Strip(*END_LAST, FEET[f"end {side}"], END_HEAD, False)]
    corner = [Strip(*CORNER_STRIP, FEET["end south"], END_HEAD, False)] if side == "south" else []
    yield "end", corner + (ends[1:] if "strips" in broken else ends)


def glass_rows(broken=()):
    """Every row of strips: its place in LIT, the plane of its wall, and its strips in the order in which the brief counts them."""
    for side, line, way in (("south", SOUTH, -1), ("north", NORTH, 1)):
        for part, strips in slab_rows(side, broken):
            yield f"{part} {side}", Face(0, END_SOUTH if (part, side) == ("end", "south") else line, way), strips
    for name in WING_STRIPS:
        for line, way, foot in ((EAST, 1, FEET["wing east"]), (WEST, -1, FEET[f"{name} wing west"])):
            main = [*rows(WING_STRIPS[name], foot, MAIN_HEAD), Strip(*WIDE_STRIPS[name], foot, MAIN_HEAD, False)]
            main.sort(key=lambda strip: abs(strip.start - MIDDLE))
            for strips in (main, upper(main)):
                yield "wing", Face(1, line, way), strips


def light_up(strips, runs, broken):
    """A row of strips with its lit rooms. Its runs are warm and neutral in turn."""
    lit = []
    for number, strip in enumerate(strips, 1):
        rooms = [Room(n, turn % 2, 2 * run.index(number)) for turn, (n, run) in enumerate(runs.items()) if number in run]
        if "rooms" in broken:
            chance = random.Random(f"{number} {strip.start} {strip.foot}")
            rooms = [Room(n, n % 2, 0) for n in range(-30, 8) if chance.random() < 0.2]
        lit.append(strip._replace(rooms=tuple(room for room in rooms if strip.has(room.floor))))
    return lit


def joints(starts):
    """White wall whose upright joint falls in the middle of each pier of a row."""
    pitch = starts[1] - starts[0]
    return walled(pitch, starts[0] - (pitch - STRIP) / 2)


def slab_sides(mass, levels, strips):
    """The long sides: west slab, and east slab with the east end, south and north. strips are those of each wall."""
    ew, ww = END_WALLS["east"], END_WALLS["west"]
    slab, end, west = (levels[name].rim for name in ("slab", "end", "west"))
    for line, way in ((SOUTH, -1), (NORTH, 1)):
        face, last = Face(0, line, way), Face(0, END_SOUTH if way < 0 else NORTH, way)
        in_reach = lambda face, u0, u1: [strip for strip in strips[face] if u0 - 1e-6 <= strip.start and strip.end <= u1 + 1e-6]
        outline = [(ww.outer, SPLIT), (WEST, SPLIT), (WEST, west), (ww.inner, west), (ww.inner, ww.cut_foot), (ww.outer, ww.cut_foot)]
        facade(mass, face, outline, joints(WEST_STRIPS), in_reach(face, ww.inner, WEST))
        facade(mass, face, [(EAST, SPLIT), (PIER, SPLIT), (PIER, slab), (EAST, slab)], joints(SLAB_STRIPS), in_reach(face, EAST, STEP))
        tail = [(ew.outer, SPLIT), (ew.outer, ew.cut_foot), (ew.inner, ew.cut_foot), (ew.inner, end), (STEP, end)]
        facade(mass, last, [(STEP, SPLIT), *tail], joints(END_STRIPS), in_reach(last, STEP, ew.inner))


def wing_sides(mass, levels, strips):
    """The four long sides of the wings."""
    rim = levels["wing"].rim
    for name, corner in (("south", SOUTH), ("north", NORTH)):
        wall = END_WALLS[name]
        outline = [(wall.outer, SPLIT), (corner, SPLIT), (corner, rim), (wall.inner, rim), (wall.inner, wall.cut_foot), (wall.outer, wall.cut_foot)]
        for face in (Face(1, EAST, 1), Face(1, WEST, -1)):
            own = [strip for strip in strips[face] if (strip.start < MIDDLE) == (name == "south")]
            facade(mass, face, outline, joints(WING_STRIPS[name]), own)


def underside(broken):
    """The overhang's underside as four planes, as corners, and its line along the wall under the core."""
    fall = 0.0 if "underside" in broken else OVERHANG_FALL
    deep, half = CORE_WEST - CORE_POINT, MIDDLE - SOUTH
    long, wide = math.hypot(deep, half), WEST - CORE_WEST
    meet = round(half * wide / (long - deep), 5)  # so far from the corner two planes meet in the wall
    far = round((WEST - CORE_POINT) * half / long, 5)  # how far the point's own height on the wall lies from the slanting edges
    line = [(SOUTH, 0.0), (SOUTH + meet, meet), (MIDDLE, far), (NORTH - meet, meet), (NORTH, 0.0)]
    a, b, c, d, e = [(WEST, v, OVERHANG - fall * off) for v, off in line]
    south, point, north = (CORE_WEST, SOUTH, OVERHANG), (CORE_POINT, MIDDLE, OVERHANG), (CORE_WEST, NORTH, OVERHANG)
    return [[a, south, b], [south, point, c, b], [point, north, d, c], [north, e, d]], [(p[1], p[2]) for p in (a, b, c, d, e)]


def core_walls(mass, levels, met, broken):
    """The core's walls over the roofs beside it, its overhang, and the wall under that."""
    rim, wing, slab = (levels[name].rim for name in ("core", "wing", "slab"))
    cell = {name: [(shell.rectangle(*CORE_CELLS[name]), DARK)] for name in CORE_CELLS}
    for name, line, way in (("core south", SOUTH, -1), ("core north", NORTH, 1)):
        over = [
            (CORE_WEST, OVERHANG),
            (WEST, OVERHANG),
            (WEST, wing),
            *met[name],
            (EAST, wing),
            (EAST, slab),
            (CORE_EAST, slab),
            (CORE_EAST, rim),
            (CORE_WEST, rim),
        ]
        facade(mass, Face(0, line, way), over, patches=cell["south"] if way < 0 else ())
    facade(mass, Face(1, CORE_EAST, 1), [*met["core east"], (NORTH, rim), (SOUTH, rim)], patches=cell["east"])
    for a, b in (((CORE_WEST, SOUTH), (CORE_POINT, MIDDLE)), ((CORE_POINT, MIDDLE), (CORE_WEST, NORTH))):
        mass.add([(*a, OVERHANG), (*b, OVERHANG), (*b, rim), (*a, rim)], WALL, (a[1] - b[1], b[0] - a[0], 0))
    planes, line = underside(broken)
    for corners in planes:
        mass.add(corners, WALL, shell.DOWN)
    facade(mass, Face(1, WEST, -1), [*met["under the core"], *line[::-1]])


def foot(mass):
    """The walls under SPLIT, parted where the drawn ground bends, and the underside."""
    ew, ww, sw, nw = (END_WALLS[name] for name in ("east", "west", "south", "north"))
    cross = [
        (WEST, SOUTH), (WEST, sw.outer), (EAST, sw.outer), (EAST, SOUTH), (PIER, SOUTH), (PIER, PIER_V[0]), (STEP, PIER_V[0]), (STEP, END_SOUTH),
        (ew.outer, END_SOUTH), (ew.outer, NORTH), (STEP, NORTH), (STEP, PIER_V[1]), (PIER, PIER_V[1]), (PIER, NORTH), (EAST, NORTH),
        (EAST, nw.outer), (WEST, nw.outer), (WEST, NORTH),
        (ww.outer, NORTH), (ww.outer, SOUTH),
    ]  # fmt: skip
    for (u0, v0), (u1, v1) in pairwise([*cross, cross[0]]):
        stops = sorted({u0, u1, *(u for u in GROUND[0] if min(u0, u1) < u < max(u0, u1))}, reverse=u1 < u0) if u0 != u1 else [u0, u1]
        ends = [(u, v0) for u in stops] if u0 != u1 else [(u0, v0), (u1, v1)]
        for a, b in pairwise(ends):
            mass.add([(*a, SKIRT), (*b, SKIRT), (*b, SPLIT), (*a, SPLIT)], WALL, (v1 - v0, u0 - u1, 0))
    mass.add([(*p, SKIRT) for p in cross], WALL, shell.DOWN)


def build_mass(broken):
    """The whole building as one closed shape, and what its roofs' levels are."""
    levels = ONE_HEIGHT if "levels" in broken else ROOFS
    mass = shell.Shell("building", ground)
    met = build_roofs(mass, levels, broken)
    foot(mass)
    strips = {}
    for name, face, row in glass_rows(broken):
        strips.setdefault(face, []).extend(light_up(row, LIT[name], broken))
    slab_sides(mass, levels, strips)
    wing_sides(mass, levels, strips)
    core_walls(mass, levels, met, broken)
    pier(mass, levels["slab"].rim, met)
    for name, wall in END_WALLS.items():
        top = max(wall.top, 103.8) if "levels" in broken else wall.top
        end_wall(mass, wall._replace(top=top), met[name])
    return mass.solid(), levels


def leaning(outline, top, way):
    """A top that falls TOP_FALL over an outline, along way, as a function of u and v."""
    along = [np.dot(p, way) for p in outline]
    low, high = min(along), max(along)
    return lambda u, v: top + TOP_FALL * (0.5 - (np.dot((u, v), way) - low) / (high - low))


def footed(outline, deck):
    """The underside of what stands on a deck, as a function of u and v: a slanting plane that lies FOOT_UNDER or more under the deck."""
    highest = max(np.dot(p, FOOT_WAY) for p in outline)
    return lambda u, v: deck - FOOT_UNDER + FOOT_RISE * (np.dot((u, v), FOOT_WAY) - highest)


def tailed(solid, end, foot, tail):
    """A block that ends in a wall at u end, with its lowest corners there moved on, so that no upright face stands close behind that wall."""
    for p in solid.points:
        if abs(p[0] - end) < 1e-3 and abs(p[2] - foot(*p[:2])) < 1e-3:
            p[0] += tail
            p[2] = foot(*p[:2])
    return solid


def build_small(levels):
    """What stands on the roofs, the body under the overhang, the mast and the red lamps."""
    block = partial(shell.block, ground=ground)
    boxes = {name: (shell.rectangle(u, v), top, deck, way) for name, (u, v, top, deck, way) in BOXES.items()}
    boxes |= {"room": (ROOM, ROOM_TOP, "end", (1, 0)), "spine": (SPINE, SPINE_TOP, "end", (1, 0))}
    for name, (outline, top, deck, way) in boxes.items():
        low = footed(outline, levels[deck].deck)
        if top > levels[deck].deck + 0.7:  # with one height for all roofs some of them would lie under their deck
            made = block(name, outline, low, leaning(outline, top, way), (SLOPE, ROOF, SLOPE))
            yield tailed(made, STEP - SINK, low, -TAIL) if name == "room" else made
    climbing = lambda u, _: BODY_TOP + BODY_CLIMB * (u - BODY[3][0])
    low = footed(BODY, levels["west"].deck)
    made = block("body under the core", BODY, low, climbing, WALL, cells=[((-1, 0.28), *BODY_CELL[0], *BODY_CELL[1], DARK)])
    yield tailed(made, WEST + SINK, low, TAIL)
    (u, v), half = MAST, MAST_WIDE / 2
    yield block("mast", shell.rectangle((u - half, u + half), (v - half, v + half)), shell.lean(MAST_FOOT, 0.2, v), MAST_TOP, WALL)
    for spot in LAMPS:
        yield ball("lamp", spot, LAMP_WIDE / 2, "obstruction_light")


def make_materials():
    glass, light = draw_glass()
    more = {
        "white_wall": {"base": textures.image("wall", draw_wall())},
        "bronze_glass": {"base": textures.image("glass", glass), "glow_image": textures.image("glass_light", light)},
        "obstruction_light": {"glow": RED},
    }
    return {
        name: textures.material(name, "#FFFFFF" if name in PICTURED else colour, rough, reflection=shine, tint=tint, **more.get(name, {}))
        for name, (colour, rough, shine, tint) in MATERIALS.items()
    }


def build(broken):
    mass, levels = build_mass(broken)
    solids = [mass, *build_small(levels)]
    print("PARTS, triangles", {solid.name: len(solid.triangles) for solid in solids}, "building", dict(Counter(t[1] for t in mass.triangles)))
    for solid in solids:
        solid.points = [place(*p) for p in solid.points]
    return to_object("krno grand sierra", solids, make_materials())


# ================================================================ measures: the brief's gates, on the file read back from disk
SIDES = {  # each long wall: its plane, and from where to where it is walked along to count its strips
    "south, west slab": (Face(0, SOUTH, -1), (-71.0, -22.8)), "south, east slab": (Face(0, SOUTH, -1), (0.6, 59.3)),
    "south, east end": (Face(0, END_SOUTH, -1), (59.4, 100.8)), "north, west slab": (Face(0, NORTH, 1), (-71.0, -22.8)),
    "north, east": (Face(0, NORTH, 1), (0.6, 100.8)), "south wing, east side": (Face(1, EAST, 1), (-46.4, -11.7)),
    "south wing, west side": (Face(1, WEST, -1), (-46.4, -11.7)), "north wing, east side": (Face(1, EAST, 1), (12.3, 46.9)),
    "north wing, west side": (Face(1, WEST, -1), (12.3, 46.9)),
}  # fmt: skip
COUNTS = {"south": (31, 12), "north": (30, 12), "wing": (28, 28)}  # brief, gate 9: strips of the main row and of the upper one
POINTS = 170  # over 78 strips of the main row, and over and under 46 of the upper one
LIT_ROOMS = 92  # counted in the brief's table: south 14, 9 and 7, wings 4 times 8, north 14, 9 and 7
ALONG_U, ALONG_V, DOWN = (1, 0, 0), (0, 1, 0), (0, 0, -1)


CAB = (1082.0, -2760.0)  # D: the tower's own camera, 2965 m away on bearing 151.1
EYES = {  # from where dashes are looked for: the place, 0.7 m higher over the cab for the curve of the earth, and the focal length in pixels
    "the cab, 15 degrees wide": ((*CAB, 47.6), 7292), "the cab with flattening off": ((*CAB, 46.5), 7292),
    "the approach (film)": ((906.7, -3.6, 104.5), 1663), "the approach (photo)": ((1015.9, -188.9, 76.8), 5086),
}  # fmt: skip


class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe, self.parts = measure.Report(), measure.Probe(self.model), measure.shells(self.model)
        self.pieces = [self.model.corners[p["triangles"]].reshape(-1, 3) - place(0, 0, 0) for p in self.parts]
        self.names = [self.model.materials[self.model.material[p["triangles"][0]]]["name"] for p in self.parts]
        self.trees = [BVHTree.FromPolygons(q.tolist(), np.arange(len(q)).reshape(-1, 3).tolist()) for q in self.pieces]

    def met(self, start, way):
        """The first face a ray meets, in the brief's numbers: its place and its material."""
        hit = self.probe.hit(place(*start), way)
        return (hit[0] - place(0, 0, 0), hit[1]) if hit else (np.full(3, -999.0), None)

    def down(self, u, v):
        return float(self.met((u, v, 150.0), DOWN)[0][2])

    def before(self, face, s, h):
        """What a level ray meets that comes from 30 m before a wall: how far behind the wall's face, and the material."""
        spot, name = self.met(face.at(s, h, -30.0), [-x for x in face.out()])
        return face.way * (face.line - spot[1 - face.runs]), name

    def paint(self):
        self.report.at_most("1 vertex colours over 1", int((self.model.colours > 1 + 1e-6).sum()), 0)

    def extent(self):
        p = self.model.corners.reshape(-1, 3) - place(0, 0, 0)
        low, high = p.min(0), p.max(0)
        rows_ = ("u from", low[0], -71.10), ("u to", high[0], 100.85), ("v from", low[1], -46.50), ("v to", high[1], 47.00)
        for name, got, wanted in (*rows_, ("lowest", low[2], SKIRT), ("highest", high[2], MAST_TOP)):
            self.report.near(f"2 {name}", got, wanted, 0.10)

    def roofs(self):
        rims = {(-10, 12.0): 108.15, (30, -11.4): 101.20, (80, -9.05): 94.30, (-45, -11.4): 90.20, (0.35, 30): 101.10, (0.35, -30): 101.10}
        decks = {(-10, 0): 107.10, (30, 0): 99.95, (85, 8): 93.10, (-45, 0): 89.10, (-10, 25): 100.05, (-10, -25): 100.05}
        for number, name, places, off in ((3, "rim", rims, 0.10), (4, "deck", decks, 0.20)):
            for (u, v), h in places.items():
                self.report.near(f"{number} {name} at {u}, {v}", self.down(u, v), h, off)

    def ends(self):
        for (u, v), h in {(-10.15, -45.5): 103.80, (-10.15, 46.0): 103.80, (99.835, 4.0): 95.20, (-70.025, 0.3): 92.90}.items():
            self.report.near(f"5 top of the end wall at {u}, {v}", self.down(u, v), h, 0.10)
        for u, h, wanted in ((1.5, 95, -46.5), (1.5, 80, SOUTH), (0.2, 95, -46.5), (0.2, 80, -46.5)):
            self.report.near(f"5 what a ray from the south meets at u {u}, h {h}", self.met((u, -90, h), ALONG_V)[0][1], wanted, 0.10)

    def core(self):
        self.report.near("6 the core's point at h 104", self.met((-60, MIDDLE + 0.001, 104), ALONG_U)[0][0], CORE_POINT, 0.10)
        self.report.near("6 the body under it at h 93", self.met((-58, MIDDLE + 0.001, 93), ALONG_U)[0][0], -25.5, 0.10)
        p = self.model.corners[max(self.parts, key=lambda part: len(part["triangles"]))["triangles"]] - place(0, 0, 0)  # the building itself
        cross = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        double, sides = np.linalg.norm(cross, axis=1), np.linalg.norm(p - np.roll(p, 1, axis=1), axis=2)
        level = (cross[:, 2] < -0.9995 * double) & (p[:, :, 2].min(1) > SPLIT)
        wide = np.where(level, double / sides.max(1), 0)
        self.report.at_most("6 width of the widest level underside", float(wide.max()), 0.30)
        steep = [self._steepness(p) for p in self.pieces if len(p) < max(map(len, self.pieces))]
        self.report.at_least("6 least slope of a foot that stands in the building", min(steep), 0.19)
        falls = [self._soffit(*out) - self._soffit(*far) for out, far in (((-26.4, -7), (-24.4, -6.3)), ((-26.4, 7.6), (-24.4, 6.9)))]
        self.report.at_least("6 how much the overhang's underside falls over 2.1 m inward", min(falls), 0.10)
        self.report.near("6 its height at the edge", self._soffit(-28.9, MIDDLE), OVERHANG, 0.03)

    @staticmethod
    def _steepness(piece):
        """The least slope of the undersides of one piece."""
        p = piece.reshape(-1, 3, 3)
        cross = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        under = cross[cross[:, 2] < -0.5 * np.linalg.norm(cross, axis=1)]
        return float((np.linalg.norm(under[:, :2], axis=1) / -under[:, 2]).min())

    def dashes(self):
        """Nearly level faces that the app could draw as dashes through the wall before them (look guide, section 5).

        Reveals, rims and the slopes behind the rims, up to 1.2 m wide, are left out: the stills showed none of them from the cab.
        """
        p = self.model.corners - place(0, 0, 0)
        cross = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
        double = np.linalg.norm(cross, axis=1)
        unit, wide = cross / double[:, None], double / np.linalg.norm(p - np.roll(p, 1, axis=1), axis=2).max(1)
        for name, (eye, focal) in EYES.items():
            eye, found = np.array(eye), []
            for t in np.flatnonzero((np.abs(unit[:, 2]) > 0.95) & (p[:, :, 2].min(1) > SPLIT) & (wide > RIM_WIDE + 0.01)):
                for spot in (p[t].mean(0), *(0.9 * p[t] + 0.1 * p[t].mean(0))):
                    way = spot - eye
                    far = np.linalg.norm(way)
                    angle = -(unit[t] @ way) / far
                    if angle > 0 and angle < self._shows_under(eye, spot, focal):
                        found.append([*spot.round(1).tolist(), round(float(angle), 4)])
            self.report.near(f"dashes: places of hidden faces that could show from {name} {found[:4]}", len(found), 0, 0)

    def _shows_under(self, eye, spot, focal):
        """Under which angle to the line of sight a face would show through the wall that hides it, or 0 where none does. Boxes on the roofs do not
        count: they are of one paint with what lies behind them."""
        far = np.linalg.norm(spot - eye)
        near = spot + (eye - spot) * 400 / far
        place_, paint = self.met(near, spot - near)
        behind = 400 - np.linalg.norm(place_ - near) if paint != "roof_matt" else 0.0
        return far / (2 * focal * behind) if behind > 0.6 else 0.0

    def _soffit(self, u, v):
        return float(self.met((u, v, 92.5), (0, 0, 1))[0][2])

    def walk(self, name, h):
        """The materials met along one long wall at one height, every 5 cm."""
        face, reach = SIDES[name]
        return [self.before(face, s, h)[1] for s in np.arange(*reach, 0.05)]

    def stripes(self):
        """Glass in the middle of every strip and white in the middle of every pier."""
        faces, slab, end = (
            {name: face for name, (face, _) in SIDES.items()},
            [(s, s + STRIP) for s in SLAB_STRIPS],
            [(s, s + STRIP) for s in END_STRIPS],
        )
        west = [WEST_FIRST, *((s, s + STRIP) for s in WEST_STRIPS)]
        wings = [
            (f"{name} wing, east side", h, sorted([*((s, s + STRIP) for s in WING_STRIPS[name]), WIDE_STRIPS[name]]))
            for name in WING_STRIPS
            for h in (50, 95)
        ]
        table = ("south, west slab", 50, west), ("south, east slab", 50, slab), ("south, east end", 50, [CORNER_STRIP, *end, END_LAST])
        for name, h, strips in (*table, *wings):
            hits = [self.before(faces[name], (a + b) / 2, h) for a, b in strips]
            right = sum(m == "bronze_glass" and abs(d - REVEAL) < 0.01 for d, m in hits)
            self.report.near(f"7 {name}, h {h}: strips {REVEAL} m deep", right, len(strips), 0)
            hits = [self.before(faces[name], (a[1] + b[0]) / 2, h) for a, b in pairwise(strips)]
            self.report.near(f"7 {name}, h {h}: white piers", sum(m == "white_wall" and abs(d) < 0.01 for d, m in hits), len(strips) - 1, 0)

    def band(self):
        for name in ("south, east slab", *(n for n in SIDES if "wing" in n)):
            self.report.near(
                f"8 {name}: places at h 88.5 that are not white", sum(m not in ("white_wall", "bay_bronze") for m in self.walk(name, 88.5)), 0, 0
            )
        north = [self.before(Face(0, NORTH, 1), u, 88.5)[1] for u in np.arange(0.6, 59.3, 0.05)]
        self.report.near("8 north, east slab: places at h 88.5 that are not white", sum(m != "white_wall" for m in north), 0, 0)
        for face, strips in ((Face(0, END_SOUTH, -1), 9), (Face(0, NORTH, 1), 8)):
            row = [self.before(face, u, 88.5)[1] for u in np.arange(59.4, 98.8, 0.05)]
            self.report.near(f"8 strips of the east end at h 88.5, v {face.line}", runs_of(row, "bronze_glass"), strips, 0)

    def counts(self):
        for number, (row, h) in enumerate((("main row", 50), ("upper row", 95))):
            found = Counter()
            for name in SIDES:
                found["wing" if "wing" in name else name[:5]] += runs_of(self.walk(name, h), "bronze_glass")
            for name, wanted in COUNTS.items():
                self.report.near(f"9 strips of the {row}, {name}", found[name], wanted[number], 0)
            self.report.near(f"9 strips of the {row}", sum(found.values()), (89, 52)[number], 0)
        corners = 0
        for wall in END_WALLS.values():
            t, away = (wall.inner + wall.outer) / 2, 20.0
            for a, side in zip(wall.head, (-1, 1)):
                start = (a + side * away, t) if wall.runs == 0 else (t, a + side * away)
                way = (-side, 0, 0) if wall.runs == 0 else (0, -side, 0)
                names = [self.met((*start, h), way)[1] for h in (wall.head_foot + 0.6, wall.head_foot + BRONZE_HIGH + 0.3)]
                corners += names == ["bay_bronze", "white_wall"]
        self.report.near("9 bronze corners of the heads", corners, 8, 0)
        lamps = [(q.min(0) + q.max(0)) / 2 for q, name in zip(self.pieces, self.names) if name == "obstruction_light"]
        self.report.near("9 lamps", len(lamps), 3, 0)
        away = max(min(math.dist(spot, wanted) for wanted in LAMPS) for spot in lamps)
        self.report.at_most("9 farthest lamp from its place", away, 0.05)

    def grid(self):
        """Where the picture of the glass has its floors on the building: how high each is, and where one ends."""
        own = self.model.material == self.model.material_named("bronze_glass")
        h, v = self.model.corners[own][:, :, 2] - LIFT, (1 - self.model.uvs[own][:, :, 1]) * STOREYS
        rows = np.arange(len(h))
        low, high = h.argmin(1), h.argmax(1)
        climb = (v[rows, high] - v[rows, low]) / (h[rows, high] - h[rows, low])
        upper_row = h.min(1) > UPPER_FOOT - 0.01
        upper_row &= np.array([self._over_band(p) for p in self.model.corners[own].mean(1)])
        usual = np.where(upper_row, h.max(1) < UPPER_GRID + 3 * FLOOR + 0.01, h.max(1) < GRID + 0.01)  # the high storey and the last panes differ
        self.report.at_most("10 a floor of the glass, farthest from 3.43 m, percent", float(np.abs(1 / climb[usual] / FLOOR - 1).max() * 100), 1)
        meets = h[rows, low] - v[rows, low] / climb
        off = (meets - np.where(upper_row, UPPER_GRID, GRID)) / FLOOR
        self.report.at_most("10 farthest edge between two floors from the grid", float((np.abs(off - np.round(off)) * FLOOR)[usual].max()), 0.05)
        self.report.note("10 glass faces measured, and all", [int(usual.sum()), len(usual)])

    def shine(self):
        """The reflection of the glass, read from its picture's alpha: whole on every pane, a tenth of it on the level bars."""
        glass = self.model.materials[self.model.material_named("bronze_glass")]
        base = glass["pbrMetallicRoughness"]["baseColorTexture"]["index"]
        named = glass["extensions"]["KHR_materials_specular"].get("specularTexture", {}).get("index")
        self.report.near(f"10 the glass's reflection has the picture {base} of its colour (found {named})", int(named == base), 1, 0)
        alpha = alpha_of(self.model, self.model.json["textures"][base]["source"])
        spot = lambda h, across: alpha[int(h / FLOOR / STOREYS * SHEET), int(across / COLUMNS * SHEET)]
        floors, halves = [FLOOR * n for n in range(STOREYS)], [(k + 0.5) / 2 for k in range(2 * COLUMNS)]
        bars = [spot(low + h, x) for low in floors for h in (0, SHORT_PANE) for x in halves]
        panes = [spot(low + h, x) for low in floors for h in (SHORT_PANE / 2, SHORT_PANE + TALL_PANE / 2) for x in halves]
        self.report.at_most("10 alpha in the middle of the level bars, farthest from 0.10", max(abs(a - 0.10) for a in bars), 0.02)
        self.report.at_most("10 alpha in the middle of the panes, farthest from 1", max(1 - a for a in panes), 0.002)

    def points(self):
        """The dark frame line on both slopes of every point, met 0.05 m under the middle of each slope, and white between the two."""
        lined = white = 0
        for _, face, strips in glass_rows():
            for strip in strips:
                for peak in points_of(strip):
                    height, quarter = strip.head if peak > 0 else strip.foot, (strip.end - strip.start) / 4
                    level = height + peak / 2 - math.copysign(0.05, peak)
                    hits = [self.before(face, strip.start + quarter * k, level) for k in (1, 3)]
                    lined += all(m == "dark_gap" and abs(d - REVEAL) < 0.01 for d, m in hits)
                    white += self.before(face, strip.start + 2 * quarter, height + peak / 2)[1] == "white_wall"
        self.report.near("13 points of strips with the dark line on both slopes", lined, POINTS, 0)
        self.report.near("13 points of strips that are white between the lines", white, POINTS, 0)

    @staticmethod
    def _over_band(p):
        """Whether a place of the glass belongs to the upper row: the east end has none."""
        return p[0] < STEP

    def night(self):
        """The lit rooms read from the file, against the brief's table, and that nothing else gives light."""
        look, found, wanted, brightest = measure.Look(self.model), set(), set(), 0.0
        for row, (name, face, strips) in enumerate(glass_rows()):
            for number, strip in enumerate(strips, 1):
                for n in (n for n in range(-30, 8) if strip.has(n)):
                    head, quarter = strip.grid + FLOOR * n, (strip.end - strip.start) / 4
                    spots = [face.at(strip.start + quarter * k, head - TALL_PANE * up, -30.0) for k in (0.9, 3.1) for up in (0.1, 0.5, 0.9)]
                    glows = [float(look.glow(self.probe.hit(place(*spot), [-x for x in face.out()])).max()) for spot in spots]
                    brightest = max(brightest, *glows)
                    found |= {(row, number, n)} if min(glows) > 0.1 else set()
                    wanted |= {(row, number, n)} if number in LIT[name].get(n, ()) else set()
        self.report.near("11 lit rooms", len(found), LIT_ROOMS, 0)
        self.report.near("11 rooms lit that should not be, or dark that should be lit", len(found ^ wanted), 0, 0)
        self.report.near("11 lit rooms with a lit one over them", sum((row, number, n + 1) in found for row, number, n in found), 0, 0)
        self.report.at_most("11 brightest channel of a lit room", brightest, 0.45)
        self._other_light(look, len(found))

    def _other_light(self, look, rooms):
        """That the faces that give light are as large together as the lit rooms, and which other materials give any."""
        own = np.flatnonzero(self.model.material == self.model.material_named("bronze_glass"))
        glows = [look.glow((self.model.corners[t].mean(0), None, t)).max() > 0.01 for t in own]
        area = float(measure.areas(self.model)[own[glows]].sum())
        self.report.near("11 area that gives light, for each lit room, m2", area / max(rooms, 1), STRIP * TALL_PANE, 0.05)
        light = sorted(m["name"] for m in self.model.materials if "emissiveTexture" in m or max(m.get("emissiveFactor", (0, 0, 0))) > 0)
        self.report.near(f"11 materials that give light: {light}", int(light == ["bronze_glass", "obstruction_light"]), 1, 0)
        sheet = max(float(look.pictures[self.model.json["textures"][m["emissiveTexture"]["index"]]["source"]].max())
                    for m in self.model.materials if "emissiveTexture" in m)  # fmt: skip
        self.report.at_most("11 brightest spot of the light picture", sheet, 0.45)

    def photos(self):
        """Where corners of the file fall in the solved photos, straightened."""
        every = self.model.corners.reshape(-1, 3)
        for name, corner, wanted, allowed in PHOTO_CHECKS:
            nearest = every[np.linalg.norm(every - place(*corner), axis=1).argmin()]
            self.report.at_most(f"photo {name}, how far the nearest corner lies from {corner}", np.linalg.norm(nearest - place(*corner)), 0.08)
            found = pixel(VIEWS[name], nearest) * PHOTO_TIMES.get(name, 1)
            self.report.at_most(f"photo {name}, {corner}, pixels from {wanted} (found {found.round(1).tolist()})", math.dist(found, wanted), allowed)

    def touch(self, i, j):
        """Whether two pieces cross, or one has a corner within 1 mm of the other."""
        return bool(self.trees[i].overlap(self.trees[j])) or any(
            self.trees[b].find_nearest(Vector(p), 0.001)[0] for a, b in ((i, j), (j, i)) for p in self.pieces[a]
        )

    def standing(self):
        """That every piece hangs together with one that stands in the ground, within 1 mm."""
        held, front = set(), [i for i, q in enumerate(self.pieces) if q[:, 2].min() < -2]
        while front:
            i = front.pop()
            held.add(i)
            front += [j for j in range(len(self.pieces)) if j not in held and j not in front and self.touch(i, j)]
        loose = [np.round((q.min(0) + q.max(0)) / 2, 2).tolist() for i, q in enumerate(self.pieces) if i not in held]
        self.report.near(f"pieces that hang in the air: {loose[:8]}", len(loose), 0, 0)
        self.report.near("pieces", len(self.pieces), 1 + len(BOXES) + 4 + len(LAMPS), 0)


def alpha_of(model, number):
    """The alpha of an image in the file, as rows from the bottom up, from 0 to 1."""
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "picture.png"
        path.write_bytes(model._view(model.json["images"][number]["bufferView"]))
        loaded = bpy.data.images.load(str(path))
        (wide, high), pixels = loaded.size, np.array(loaded.pixels, "f")
        bpy.data.images.remove(loaded)
    return pixels.reshape(high, wide, 4)[:, :, 3]


def runs_of(row, wanted):
    """How many stretches of one material a row has."""
    return sum(b == wanted and a != wanted for a, b in pairwise([None, *row]))


def pixel(view, point):
    """Where a place of the model falls in a still, in pixels from its left and its top."""
    (wide, high), yaw, pitch, roll = view["size"], *(math.radians(view[k]) for k in ("yaw", "pitch", "roll"))
    ahead = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = np.array([math.sin(yaw), -math.cos(yaw), 0.0])
    up = np.cross(right, ahead)
    right, up = right * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - right * math.sin(roll)
    way, focal = np.asarray(point, float) - view["eye"], wide / 2 / math.tan(math.radians(view["view"]) / 2)
    return np.array([wide / 2, high / 2]) + focal * np.array([way @ right, -(way @ up)]) / (way @ ahead)


def measure_manifest(report, path, out):
    """Installs the model into a copy of the airport's folder, then the other entries again, and compares the folders."""
    here, draft = REPO / "scenery" / "KRNO", out / "draft" / "KRNO"
    shutil.copytree(here, draft, dirs_exist_ok=True)
    manifest.install(draft, "KRNO", path, ENTRY)
    text = (draft / "manifest.json").read_text(encoding="utf-8")
    before, after = json.loads((here / "manifest.json").read_text(encoding="utf-8")), json.loads(text)
    others = [m for m in before["models"] if m["id"] != ENTRY["id"]]
    report.near("12 entries of other models lost or changed", sum(m not in after["models"] for m in others), 0, 0)
    report.near("12 entries of this model", sum(m == ENTRY for m in after["models"]), 1, 0)
    changed = [p.name for p in here.iterdir() if p.name not in ("manifest.json", MODEL) and p.read_bytes() != (draft / p.name).read_bytes()]
    report.near(f"12 other files whose bytes changed {changed}", len(changed), 0, 0)
    kept = after["version"] == before["version"] == "1.0.1" and all(after[key] == before[key] for key in ("removes", "cameraPosition"))
    report.near(f"12 version {after['version']}, removes and the camera's place kept", int(kept), 1, 0)
    for entry in others:
        manifest.install(draft, "KRNO", draft / entry["modelFile"], entry)
    report.near("12 the manifest is the same whoever installs last", int((draft / "manifest.json").read_text(encoding="utf-8") == text), 1, 0)


LEVELS_LEFT = (  # level faces hidden close behind a wall on purpose: material, and between which heights of the model
    ("roof_matt", 101.0, 101.45),  # the slab's deck inside the box by the core, in one paint with it, and 53 m behind the pier that hides it
    ("roof_matt", 109.34, 109.36),  # the core's rim beside the foot of the mast
    ("white_wall", 98.35, 98.70),  # the overhang's underside inside the body under it, in one paint with it
)


def measure_hotel(path, out):
    gates = Gates(path)
    report = gates.report
    measure.standard(report, gates.model, 60_000, megabytes=1.5, side=512, images=3, materials=6)
    for check in (gates.paint, gates.extent, gates.roofs, gates.ends, gates.core, gates.dashes, gates.stripes, gates.band, gates.counts, gates.grid,
                  gates.shine, gates.points, gates.night, gates.photos, gates.standing):  # fmt: skip
        check()
    measure.hidden_levels(report, gates.model, LEVELS_LEFT)
    measure_manifest(report, path, out)
    names = [m["name"] for m in gates.model.materials]
    report.note("triangles by material", dict(Counter(names[i] for i in gates.model.material)))
    report.write(out / "grand_sierra_measures.json")
    return report


# ================================================================ stills
NOON = (views.turn_of(190, AXIS), 27)
SIZE, DARKER = (1600, 1000), -1.0  # the exposure: white paint is near the picture's limit at 0


def solved(eye, turn, focal, size, crop=None):
    """A camera solved from a photo (brief, "Stills"). turn is yaw, pitch and roll; crop is left, top, right and bottom in pixels."""
    return views.photo(tuple(place(*eye)), *turn, focal, size, crop) | {"exposure": DARKER}


def near(eye, target, view=60):
    return {"eye": tuple(place(*eye)), "target": tuple(place(*target)), "view": view, "size": SIZE, "exposure": DARKER}


PHOTO_TIMES = {"photo_south": 2, "photo_southeast": 2}  # these two are drawn at half the size of their photo
VIEWS = {
    "photo_film": solved((906.7, -3.6, 104.5), (168.66, -9.13, 1.12), 1562, (1920, 1080), (540, 260, 1300, 740)),
    "photo_south": solved((-76.3, -197.8, 3.5), (67.09, 15.27, -0.65), 1949, (1620, 1296)),
    "photo_southeast": solved((155.2, -127.8, -4.4), (133.41, 18.50, 0.19), 1677.5, (1610, 1288)),
    "photo_approach": solved((1015.9, -188.9, 76.8), (170.32, -2.84, -0.28), 5086, (1600, 1200)),
    "c_overhang": near((-75, -45, 97), (-24, -4, 96), 45), "c_overhang_below": near((-60, -30, 60), (-25, -2, 97), 40),
    "c_south_head": near((40, -75, 80), (0, -44, 92), 40), "c_east_head": near((130, -45, 80), (98, -8, 86), 40),
    "c_west_head": near((-95, -45, 80), (-69, -10, 84), 40), "c_step": near((85, -60, 95), (58, -8, 92), 40),
    "c_roofs": near((60, -90, 150), (10, 0, 98)), "c_roofs_north": near((-60, 110, 140), (0, 0, 98)),
    "c_room": near((110, -40, 112), (75, 0, 96), 50),
    "c_inner": near((25, -40, 92), (0, -12, 92), 60), "c_strip": near((30, -24, 86), (24, -11.5, 88), 50),
    "c_foot": near((60, -75, 6), (20, -12, 40)), "c_north": near((120, 260, 120), (10, 0, 45)), "c_west": near((-330, -130, 60), (-50, 0, 60)),
    "c_top": {"eye": tuple(place(10, 0, 800)), "yaw": 90, "pitch": -90, "flat": 190, "size": SIZE},
}  # fmt: skip
PHOTO_CHECKS = (  # still, corner, its pixel in the straightened photo, how far off it may be (brief, "Stills")
    ("photo_film", (2.25, -46.5, 103.75), (569, 283), 1.5), ("photo_film", (2.30, 47.0, 103.75), (739, 286), 1.5),
    ("photo_film", (100.85, -11.2, 95.15), (632, 301), 2), ("photo_film", (100.85, 13.9, 95.15), (683, 302), 2),
    ("photo_south", (-22.6, -46.5, 103.75), (1404, 124), 5), ("photo_south", (2.25, -46.5, 103.75), (1884, 229), 5),
    ("photo_south", (100.85, -11.2, 95.15), (2990, 900), 6), ("photo_south", (-71.1, -13.3, 92.85), (231, 468), 6),
    ("photo_southeast", (100.85, -11.2, 95.15), (2540, 22), 4), ("photo_southeast", (100.85, 13.9, 95.15), (2794, 275), 4),
    ("photo_southeast", (2.25, -46.5, 103.75), (639, 393), 12),
)  # fmt: skip


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
    views.ground(height=SKIRT + LIFT + 1)  # low enough for the camera in the car park, which stands under the origin's ground
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            views.still(out / f"{name}.png", view, NOON)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--install", type=Path, nargs="?", const=REPO / "scenery" / "KRNO", help="the airport folder the GLB and its entry go into")
    parser.add_argument("--views", default="")
    parser.add_argument("--samples", type=int, default=48)
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", default="", help="build it wrong on purpose, to see gates fail: names from BREAKS, with commas")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    wanted.broken = set(filter(None, wanted.broken.split(",")))
    if not wanted.broken <= set(BREAKS):
        parser.error(f"--break knows {', '.join(BREAKS)}")
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / MODEL
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(wanted.broken)], path)
        glb.slim(path, tuple(name for name in MATERIALS if name not in PICTURED))
        dull_bars(path)
    report = measure_hotel(path, out)
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if wanted.install:
        if report.failed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        manifest.install(wanted.install, "KRNO", path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
