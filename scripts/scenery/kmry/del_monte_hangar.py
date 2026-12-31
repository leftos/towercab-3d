"""KMRY Del Monte Aviation hangar: a very low white gable over pale ribbed walls, and a flat tan front with a stepped crown.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/kmry/del_monte_hangar.py --out .tmp/scenery/kmry-del-monte

    --out DIR      where the GLB, del_monte_hangar_measures.json and any stills go
    --views a,b    also render these stills, or "all"
    --no-build     measure and render the GLB already in --out
    --install      put the GLB and its entry into scenery/KMRY, if every measure passes
    --draft        end well though a measure fails, so that a builder sends the files back
    --break X      build it wrong on purpose, to see a gate fail (BREAKS has the names)

How it is put together: the hall is one closed shape, walls, roof, front and door together, so no two walls meet end to end and nothing
lies hidden behind one. Its front is 0.35 m thick and stands over the roof line; the crown and the corner blocks are part of it. Both
pylons and the fields over them stand 0.10 m before the plane of the front, and the stepped band between them is that plane. The shed runs
into the east wall. Lamps, the rod and the red lens are closed shapes that end inside the front.

Three images, all computed: the ribs in colour and in relief, half of each tile for the walls and half for the door, and the relief of the
lattice on the pylons.

Axes: metres, Z up. u is +X, along bearing 111.7; v is +Y, toward the ramp. Height 0 is the ramp, 51.1 m elevation.

Sources: sizes are from docs/modelling/briefs/kmry-hangars.md, "Del Monte hangar". L is lidar, N an aerial photo, M a photo with a solved
camera, F estimated from a photo, S chosen because no source shows it. "Run 1" was measured for this script, in the frames of the
take-off film at 2:52 and 2:54 and of the landing film of October 2025.
"""

import argparse
import math
import sys
from itertools import pairwise
from pathlib import Path

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, Solid, ball, inside, normalised, to_object
from common.shell import DOWN, UP, Shell, block, profile, rectangle, wall

AXIS = 111.7  # bearing of +u (L)
MODEL = "del-monte-hangar.glb"
ENTRY = {
    "id": "del-monte-hangar", "modelFile": MODEL, "scale": 1,
    "position": {"lat": 36.5884457, "lon": -121.8537954, "height": 0, "rotation": AXIS}, "replaces": ["way/24403860"],
}  # fmt: skip
SKIRT, SLOPE = -5.0, 0.0175  # the ground the app draws climbs this much a metre along u (D)

# ---------------------------------------------------------------- roof and metal walls
WEST, EAST, BACK = -32.3, 32.3, -17.2  # L
RIDGE, FALLS = 12.03, (0.0491, 0.0436)  # height at u 0, and the fall a metre to the west and to the east (L)
EDGE, EDGE_OUT = 0.30, 0.05  # the dark band at the roof's edge: its height (M east, S back), and how far it stands out
LIGHT, LIGHTS_U, LIGHTS_V = (3.0, 1.0), (-22.2, -6.95, 6.3, 21.5), (-15.8, 2.71, 12)  # N; v of the first, step and how many
VENT, VENT_U, VENTS_V = (0.4, 2.6), -0.3, (-13.5, -5.3, 2.5, 10.0)  # N
PIPE, BACK_PIPES, SIDE_PIPES = 0.12, tuple(8.6 * k for k in range(-3, 4)), (-8.6, 8.6)  # S; M
BACK_DOORS, BACK_DOOR = (-24.0, 3.0, 27.0), (1.0, 2.1)  # S
BAY_TONES = (1.0, 0.96, 0.985, 0.95, 0.99, 0.955, 0.98, 0.965)  # 1.5 L* from bay to bay at most (brief)
SHED_U, SHED_V, SHED, SHED_FALL = (32.3, 37.3), (11.7, 15.8), 3.37, 0.013  # L: the height at the ramp side, and its rise a metre from there
RUN_IN, DIVE = 0.3, 0.15  # the shed's roof runs on into the hall by this much and falls by this much there (brief)

# ---------------------------------------------------------------- front
FRONT, THICK, OVER = 17.22, 0.35, 0.10  # its plane (L, M), its thickness, and how far it stands over the roof line (M, L)
HAS_CROWN = True
CROWN, SHOULDER, ROUND = 12.50, 11.90, 0.5  # heights, and the radius of the hollow quarter rounds (M)
CROWN_U, SHOULDER_U = (-6.4, 6.6), (-7.2, 7.4)  # M
BLOCKS_U, BLOCKS = ((-30.95, -26.65), (26.85, 31.1)), (11.17, 11.35)  # M
DOOR_U, DOOR_H = (-25.4, 25.6), (8.72, 8.87)  # M: the head at the west jamb, and from the middle on
LEAVES, LEAVES_V = 8, (16.80, 16.65)  # count and faces in turn (F)
LEAF_LINE, HEAD_LINE = 0.20, 0.25  # dark lines down the edges of the leaves in front, and over all leaves under the head (M: f040, f046, 055)
HEAD_RISE, FLOOR, FLOOR_FALL = 0.10, 0.30, 0.05  # the head's underside climbs inward; the floor over the ground, and its fall outward (S)

# The pylons (M, run 1: 055 and 057, within 0.05 m on the west one). In f037 and 055 the strip at the building's corner runs from the
# ground to the top without a step, so pylon and field lie in one plane and the stepped band is sunk between them.
PROUD = 0.10  # F
JAMB, CORNER_STRIP = -25.4, -32.0
UPPER_LINE = ((-29.95, 9.12), (-29.95, 10.65), (-27.6, 10.65), (-27.6, 9.12))  # the field's stepped foot
LOWER_LINE = ((-27.95, 8.72), (-27.95, 10.25), (-29.6, 10.25), (-29.6, 8.72))  # the pylon's stepped head
EAST_ASIDE, EAST_UP, EAST_STRIP = 0.17, 0.15, 32.12  # the east pylon is the west one's mirror image, so far aside and so much higher (M, run 1)
# The lattice: two crosses one over the other with a diamond between them. All its lines run at 45 degrees (M, run 1: 055, 057, f037, f039).
MIDDLE, SIDES = -28.765, (-26.93, -30.60)
TOP_BAR, UPPER_SIDE, DIAMOND, LOWER_SIDE, FOOT = (7.95, 1.105), (7.95, 5.01), (6.08, 1.515), (4.09, 1.29), (2.30, 1.03)
SUNK, LINE, SIDE_LINE = 0.05, 0.10, 0.07  # depth (F); the dark lines under the upper edges and beside the upright ones (M, run 1)
SHEET_U, SHEET_H = (-31.0, -26.5), (0.9, 8.3)  # what the lattice's image covers, on the west pylon

# ---------------------------------------------------------------- lamps
BARS, BAR, BARS_U, BAR_H = 12, (1.3, 0.10, 0.10), (-8.7, 9.5), 10.90  # M: long, deep and high; from and to
BOXES, BOX_H, BOX = (-28.65, -13.1, 13.6, 29.25), 9.65, (0.55, 0.25, 0.25)  # M; the last one run 1 (055 and f037); wide, high, out
FLOOD_U, FLOOD_H, FLOOD, FLOOD_TILT = -31.15, 9.95, (0.6, 0.45, 0.16), 25  # M; wide, high, deep; degrees its lens looks down (F)
# At the east corner no lamp hangs on the wall: a street lamp's head stands on the corner's top (M, run 1: 055; seen in f035 and f037 too).
# Stations from the stem outward: how far, half its width, underside and top over the corner's top.
HEAD_AT, HEAD_WAY = (32.05, 17.1), (0.97, 0.26)
HEAD = ((0.0, 0.10, 0.20, 0.34), (0.15, 0.17, 0.22, 0.48), (0.60, 0.17, 0.42, 0.68), (1.0, 0.07, 0.64, 0.74))
ROD, LAMP, LAMP_H = (0.0, 17.05, 0.03), 0.25, 12.9  # u, v and radius; the lens's radius and its middle (P, M)

# ---------------------------------------------------------------- paints: colour, roughness (brief, "Materials")
# side_metal was #C8B3A2 in the brief: at night it measured C* 9.6 from the cab, over the look guide's 7.
MATERIALS = {
    "front_tan": ("#CFB294", 0.80), "side_metal": ("#C2B5A9", 0.60), "door_grey": ("#ACA5A0", 0.60), "roof_white": ("#DDDBD7", 0.92),
    "trim_dark": ("#7A7068", 0.75), "lamp_lens": ("#C9CBC9", 0.50), "lamp_lens_low": ("#7A7068", 0.50), "obstruction_light": ("#C4756F", 0.50),
}  # fmt: skip
COOL = (0.82, 0.88, 1.0)
GLOWS = {"lamp_lens": tuple(0.60 * c for c in COOL), "lamp_lens_low": tuple(0.35 * c for c in COOL), "obstruction_light": (1.0, 0.05, 0.02)}
IMAGED, IMAGE = ("front_tan", "side_metal", "door_grey"), 512
RIB, RIBS, TILE_FOOT, TILE_HIGH = 0.30, 16, -5.5, 40.0  # step (F), how many on the tile; the height its foot lies at, and how high it is
WALL_RIB, WALL_RIB_TONE = 0.005, 0.95  # relief, which swings 8 L* in the noon sun at 0.012 (app), and the colour of a rib's sides
DOOR_RIB, GROOVE_TONE = 0.012, 0.65  # relief (F), and the colour of the grooves between the door's ribs (M: f040)
DOOR_SHINE = 0.0  # reflection: at 1 the floor's top and the ends of the leaves draw pale lines at any tone (app)
LIGHT_TONE, VENT_TONE, DOOR_TONE, PIPE_TONE = 0.90, 0.60, 0.80, 0.70  # brief
JOINT_TONE, FLOOR_TONE = 0.50, 0.30  # the dark lines of the door; the floor's top
# Upright faces of the front that look along u: the app's sun lights them through the building, as pale lines (app). The head's underside too.
STEP_TONE, JAMB_TONE, HEAD_TONE = 0.30, 0.60, 0.30
LINE_TONE, SIDE_TONE = 0.60, 0.85  # M, run 1: 0.34 to 0.49 and 0.7 of the wall's light; the look guide stops at 0.60
BAND_TONES = {1.0: 0.80, SIDE_TONE: 0.70, LINE_TONE: LINE_TONE}  # the sunk band and its lines, 0.78 to 0.83 of the field's light (M: f040, 057)

BREAKS = {
    "roof": {"RIDGE": 11.3, "FALLS": (0.0, 0.0), "BLOCKS": (11.8, 11.8)},
    "crown": {"HAS_CROWN": False},
    "shine": {"DOOR_SHINE": 1.0},
}


def ground(u):
    """The drawn ground under a place."""
    return SLOPE * u


def roof(u):
    return RIDGE + FALLS[0] * u if u < 0 else RIDGE - FALLS[1] * u


# ================================================================ images and paints
def lattice():
    """The sunk fields of the west pylon, each with its upper edges and its upright one, as pairs of corners."""
    (top, half), (peak, wide), (low, reach) = TOP_BAR, DIAMOND, FOOT
    ends = (MIDDLE - half, top), (MIDDLE + half, top)
    found = [([*ends, (MIDDLE, top - half)], [ends], [])]
    crown, left, right = (MIDDLE, peak), (MIDDLE - wide, peak - wide), (MIDDLE + wide, peak - wide)
    found.append(([crown, left, (MIDDLE, peak - 2 * wide), right], [(crown, left), (crown, right)], []))
    crown, left, right = (MIDDLE, low), (MIDDLE - reach, low - reach), (MIDDLE + reach, low - reach)
    found.append(([crown, left, right], [(crown, left), (crown, right)], []))
    for u, way in zip(SIDES, (-1, 1)):
        for high, foot in (UPPER_SIDE, LOWER_SIDE):
            head, end, tip = (u, high), (u, foot), (u + way * (high - foot) / 2, (high + foot) / 2)
            found.append(([head, end, tip], [(head, tip)], [(head, end)]))
    return found


def beyond(a, b, points):
    """How far points lie from the line through a and b."""
    along = normalised(np.subtract(b, a))
    return np.abs((np.asarray(points, float) - a) @ np.array([-along[1], along[0]]))


def draw_lattice():
    """The relief of the sunk fields, with a slope 0.04 m wide at every edge."""
    u, h = (low + (np.arange(IMAGE) + 0.5) * (high - low) / IMAGE for low, high in (SHEET_U, SHEET_H))
    spots = np.dstack(np.meshgrid(u, h)).reshape(-1, 2)
    depth = np.zeros(len(spots))
    for ring, *_ in lattice():
        middle, within = np.mean(ring, axis=0), np.full(len(spots), np.inf)
        for a, b in zip(ring, [*ring[1:], ring[0]]):
            across = np.array([a[1] - b[1], b[0] - a[0]])
            across = normalised(across) * np.sign((middle - a) @ across)
            within = np.minimum(within, (spots - a) @ across)
        depth = np.maximum(depth, np.clip(within / 0.04, 0, 1))
    return textures.normal_map(-SUNK * depth.reshape(IMAGE, IMAGE), SHEET_U[1] - SHEET_U[0], SHEET_H[1] - SHEET_H[0], wrap=False)


def draw_ribs():
    """One upright rib in each 0.30 m, colour and relief. The lower half of both images is for the walls, whose ribs are a little darker down
    both sides, the upper half for the door, with dark grooves between its ribs."""
    wide = IMAGE // RIBS
    x = np.abs((np.arange(IMAGE) + 0.5) % wide - wide / 2) * RIB / wide  # from the middle of the nearest rib
    height = np.clip((0.06 - x) / 0.03, 0, 1)
    wall_tone = 1 - (1 - WALL_RIB_TONE) * np.clip(1 - np.abs(x - 0.05) / 0.025, 0, 1)
    door_tone = 1 - (1 - GROOVE_TONE) * np.clip((x - 0.085) / 0.03, 0, 1)
    halves = lambda walls, door: np.repeat([walls, door], IMAGE // 2, axis=0)
    colour = textures.to_srgb(np.tile(halves(wall_tone, door_tone)[..., None], (1, 1, 3)))
    return colour, textures.normal_map(halves(WALL_RIB * height, DOOR_RIB * height), RIB * RIBS, TILE_HIGH)


def make_materials():
    colour, relief = draw_ribs()
    ribbed = {"base": textures.image("rib_colour", colour), "normal": textures.image("rib_relief", relief, data=True)}
    crossed = {"normal": textures.image("lattice_relief", draw_lattice(), data=True)}
    more = {"side_metal": ribbed, "door_grey": {**ribbed, "reflection": DOOR_SHINE}, "front_tan": crossed}
    more |= {name: {"glow": light} for name, light in GLOWS.items()}
    return {name: textures.material(name, tone, rough, **more.get(name, {})) for name, (tone, rough) in MATERIALS.items()}


def look(material, tone=1.0, uv=None):
    """A look for common.shell. Ribbed paints take their ribs from their half of the tile, the front's plain faces a flat spot of its sheet."""
    half = 0.5 if material == "door_grey" else 0.0
    ribs = lambda p, _, axis: (p[axis] / (RIB * RIBS), half + (p[2] - TILE_FOOT) / TILE_HIGH)
    flat = lambda *_: (0.01, 0.01)
    return material, lambda p: tone, False, uv or (flat if material not in IMAGED[1:] else ribs), ()


TAN, METAL, WHITE, DARK = look("front_tan"), look("side_metal"), look("roof_white"), look("trim_dark")
PIPE_LOOK, JOINT, LEAF = look("side_metal", PIPE_TONE), look("door_grey", JOINT_TONE), look("door_grey")
STEP, JAMB_LOOK = look("door_grey", STEP_TONE), look("front_tan", JAMB_TONE)


# ================================================================ the front's faces
def painted(shell, place, ring, marks, paint):
    """A flat face with marks on it. ring and marks are drawn in two numbers that place turns into a point; the last mark that holds a spot
    wins. A mark is an outline and its tone; paint gives the look for a tone at a spot."""
    points, edges = [], []
    for outline in (ring, *(m for m, _ in marks)):
        edges += [(len(points) + i, len(points) + (i + 1) % len(outline)) for i in range(len(outline))]
        points += [tuple(p) for p in outline]
    found, _, faces, *_ = delaunay_2d_cdt(points, edges, [], 0, 1e-6)
    for face in faces:
        corner = [tuple(found[i]) for i in face]
        middle = np.mean(corner, axis=0)
        if inside(middle, ring):
            held = [tone for outline, tone in marks if inside(middle, outline)]
            shell.add([place(*p) for p in corner], paint(held[-1] if held else 1.0, middle), (0, 1, 0))


def strip(ring, edge, wide):
    """The part of a face that lies along one of its edges. Its corners are not rounded: off the line by a hair, they would make slivers."""
    ring, off, kept = [np.asarray(p, float) for p in ring], beyond(*edge, ring) - wide, []
    for a, b, da, db in zip(ring, [*ring[1:], ring[0]], off, [*off[1:], off[0]]):
        kept += [a] if da <= 0 else []
        kept += [a + (b - a) * da / (da - db)] if da * db < 0 else []
    return kept


class Side:
    """A pylon. All its places are drawn for the west one; at() moves them to where they belong."""

    def __init__(self, east):
        self.east = east
        self.corner, self.out = (EAST, 1) if east else (WEST, -1)
        self.rise = EAST_UP if east else 0.0

    def at(self, u, h):
        """u and height on this pylon of a place on the west one."""
        if not self.east:
            return u, h
        moved = {JAMB: DOOR_U[1], WEST: EAST, CORNER_STRIP: EAST_STRIP}.get(round(float(u), 5), EAST_ASIDE - u)
        return moved, h + self.rise if h > 0 else h

    def place(self, v):
        def found(u, h):
            u, h = self.at(u, h)
            return u, v, h

        return found

    def rows(self):
        """The lines where the darkening at the ground changes, as marks that leave the tone as it is. Cut in here, they make no slivers."""
        stops = [(u, ground(self.at(u, 1.0)[0]) - self.rise) for u in (WEST, *SHEET_U, JAMB)]
        return [([(u, h + row), (w, k + row)], 1.0) for row in GROUND_ROWS for (u, h), (w, k) in pairwise(stops)]


def sheet_place(side):
    """The place on the lattice's image of a point on this pylon."""

    def found(p, *_):
        u, h = (EAST_ASIDE - p[0], p[2] - side.rise) if side.east else (p[0], p[2])
        return (u - SHEET_U[0]) / (SHEET_U[1] - SHEET_U[0]), (h - SHEET_H[0]) / (SHEET_H[1] - SHEET_H[0])

    return found


def lattice_marks():
    """The dark lines under the upper edges of the sunk fields, and the weaker ones beside the upright edges."""
    marks = [(strip(ring, edge, SIDE_LINE), SIDE_TONE) for ring, _, uprights in lattice() for edge in uprights]
    return marks + [(strip(ring, edge, LINE), LINE_TONE) for ring, uppers, _ in lattice() for edge in uppers]


def pylon(shell, side):
    """The proud field with the lattice, the stepped band over it and the field above."""
    proud, foot, head = FRONT + PROUD, LOWER_LINE[0][1], UPPER_LINE[0][1]

    def paint(tone, middle):
        """From the lattice's image inside its sheet, plain around it."""
        held = all(low < x < high for x, (low, high) in zip(middle, (SHEET_U, SHEET_H)))
        return look("front_tan", tone, sheet_place(side) if held else None)

    body = [(WEST, SKIRT), (JAMB, SKIRT), (JAMB, foot), (WEST, foot)]
    frame = [(rectangle(SHEET_U, SHEET_H), 1.0)]
    painted(shell, side.place(proud), body, frame + side.rows() + lattice_marks(), paint)
    tongue = [LOWER_LINE[3], LOWER_LINE[0], LOWER_LINE[1], LOWER_LINE[2]]
    shell.add([side.place(proud)(*p) for p in tongue], TAN, (0, 1, 0))
    band = [(JAMB, foot), *LOWER_LINE, (CORNER_STRIP, foot), (CORNER_STRIP, head), *UPPER_LINE, (JAMB, head)]
    edges = list(zip(band, [*band[1:], band[0]]))
    middle = lambda a, b: normalised(np.array([b[1] - a[1], a[0] - b[0]]))  # into the band, for a ring that runs this way
    marks = []
    for a, b in edges[:-1]:
        way = middle(a, b)
        tone = LINE_TONE if way[1] < -0.5 else 1.0 if way[1] > 0.5 else SIDE_TONE
        ends = [side.place(v)(*p) for p, v in ((a, FRONT), (b, FRONT), (b, proud), (a, proud))]
        shell.add(ends, TAN if tone == 1.0 else JAMB_LOOK, (way[0] * -side.out, 0, way[1]))
        if tone < 1:
            wide = LINE if tone == LINE_TONE else SIDE_LINE
            marks.append(([a, b, tuple(b + way * wide), tuple(a + way * wide)], tone))
    marks.sort(key=lambda m: -m[1])
    painted(shell, side.place(FRONT), band, marks, lambda tone, _: look("front_tan", BAND_TONES[tone]))


def crest():
    """The top line of the front from west to east, u and height."""
    top = lambda u: (u, roof(u) + OVER)
    turn = [math.radians(a) for a in range(0, 91, 15)]
    west, east, (lower, higher) = CROWN_U[0], CROWN_U[1], (SHOULDER, SHOULDER + ROUND)
    rise = [(west - ROUND + ROUND * math.sin(a), higher - ROUND * math.cos(a)) for a in turn]
    fall = [(east + ROUND - ROUND * math.sin(a), higher - ROUND * math.cos(a)) for a in turn[::-1]]
    crown = [top(SHOULDER_U[0]), (SHOULDER_U[0], lower), *rise, (west, CROWN), (east, CROWN), *fall, (SHOULDER_U[1], lower), top(SHOULDER_U[1])]
    line = [top(WEST)]
    for (a, b), height, middle in zip(BLOCKS_U, BLOCKS, ([top(DOOR_U[0]), *(crown if HAS_CROWN else [top(0)]), top(DOOR_U[1])], [])):
        line += [top(a), (a, height), (b, height), top(b), *middle]
    return [*line, top(EAST)]


def front(shell):
    line, back, proud = crest(), FRONT - THICK, FRONT + PROUD
    low = [(u, roof(u)) for u in (EAST, 0.0, WEST)]
    shell.add([(u, back, h) for u, h in [*line, *low]], TAN, (0, -1, 0))
    for a, b in pairwise(line):
        face = proud if a[0] < DOOR_U[0] or b[0] > DOOR_U[1] else FRONT
        shell.add([(*a[:1], back, a[1]), (b[0], back, b[1]), (b[0], face, b[1]), (a[0], face, a[1])], TAN, (a[1] - b[1], 0, b[0] - a[0]))
    inner = [p for p in line if DOOR_U[0] <= p[0] <= DOOR_U[1]]
    middle = (0.5 * sum(DOOR_U), DOOR_H[1])
    head = [(DOOR_U[1], DOOR_H[1]), middle, (DOOR_U[0], DOOR_H[0])]
    shell.add([(u, FRONT, h) for u, h in [*inner, *head]], TAN, (0, 1, 0))
    for east in (False, True):
        side = Side(east)
        pylon(shell, side)
        outer = [p for p in line if (p[0] >= DOOR_U[1] if east else p[0] <= DOOR_U[0])]
        steps = [side.at(*p) for p in ((JAMB, UPPER_LINE[3][1]), *UPPER_LINE[::-1], (CORNER_STRIP, UPPER_LINE[0][1]))]
        steps += [side.at(CORNER_STRIP, LOWER_LINE[0][1]), side.at(WEST, LOWER_LINE[0][1])]
        shell.add([(u, proud, h) for u, h in [*outer, *(steps[::-1] if east else steps)]], TAN, (0, 1, 0))
        jamb, foot = side.at(JAMB, UPPER_LINE[0][1])
        edge = ((FRONT, foot), (proud, foot), (proud, roof(jamb) + OVER), (FRONT, roof(jamb) + OVER))
        shell.add([(jamb, v, h) for v, h in edge], JAMB_LOOK, (-side.out, 0, 0))
        ends = ((side.corner, back), (side.corner, proud))
        wall(shell, ends, ((SKIRT,) * 2, (roof(side.corner) + OVER,) * 2), (side.out, 0, 0), ((), TAN))


# ================================================================ the door
def door_head(u, v):
    """The underside of the door's head, which climbs inward."""
    return float(np.interp(u, (DOOR_U[0], 0.5 * sum(DOOR_U)), DOOR_H)) + HEAD_RISE * (FRONT - v) / (FRONT - min(LEAVES_V))


def door_floor(u, v):
    return ground(u) + FLOOR - FLOOR_FALL * (v - min(LEAVES_V)) / (FRONT - min(LEAVES_V))


def leaf(shell, ends, lines):
    """One leaf with dark lines down its edges, and the dark line under the head over it."""
    foot, head = (tuple(high(*p) for p in ends) for high in (door_floor, door_head))
    under = tuple(h - HEAD_LINE for h in head)
    wall(shell, ends, (foot, under), (0, 1, 0), (lines, LEAF))
    wall(shell, ends, (under, head), (0, 1, 0), ((), JOINT))


def door(shell):
    """Leaves in two planes with the steps between them, jambs, the head's underside, and a floor that covers the ground's picture.
    The floor is painted as the leaves: no film shows a sill, and the darkening at the ground draws the film's foot line."""
    edges = np.linspace(*DOOR_U, LEAVES + 1).round(5)
    faces = [LEAVES_V[k % 2] for k in range(LEAVES)]
    level = lambda *ends: tuple(tuple(high(*p) for p in ends) for high in (door_floor, door_head))
    for k, (v, (u0, u1)) in enumerate(zip(faces, pairwise(edges))):
        lines = [(u0, u0 + LEAF_LINE, -99, 99, JOINT), (u1 - LEAF_LINE, u1, -99, 99, JOINT)]
        shown = lines if v == max(LEAVES_V) else lines[1:] if k == LEAVES - 1 else []
        leaf(shell, ((u0, v), (u1, v)), shown)
    for u, (v0, v1) in zip(edges[1:-1], pairwise(faces)):
        wall(shell, ((u, v0), (u, v1)), level((u, v0), (u, v1)), (np.sign(v0 - v1), 0, 0), ((), STEP))
    middle = LEAVES // 2
    line = [(u, v) for v, pair in zip(faces, pairwise(edges)) for u in pair]
    for part in (line[: 2 * middle], line[2 * middle :]):
        ring = [(part[0][0], FRONT), *part, (part[-1][0], FRONT)]
        shell.add([(*p, door_head(*p)) for p in ring], look("front_tan", HEAD_TONE), DOWN)
    ring = [(DOOR_U[0], FRONT), *line, (DOOR_U[1], FRONT)]
    shell.add([(*p, door_floor(*p)) for p in ring], look("door_grey", FLOOR_TONE), UP)
    ends = ((DOOR_U[0], FRONT), (DOOR_U[1], FRONT))
    wall(shell, ends, ((SKIRT,) * 2, level(*ends)[0]), (0, 1, 0), ((), LEAF))
    for u, way, v in ((DOOR_U[0], 1, faces[0]), (DOOR_U[1], -1, faces[-1])):
        wall(shell, ((u, v), (u, FRONT)), level((u, v), (u, FRONT)), (way, 0, 0), ((), JAMB_LOOK))
        wall(shell, ((u, FRONT), (u, FRONT + PROUD)), ((SKIRT,) * 2, (door_head(u, FRONT),) * 2), (way, 0, 0), ((), JAMB_LOOK))


# ================================================================ roof, metal walls, shed
def bays(span, pipes):
    """Cells of a long wall: bays of slightly different tone with a downpipe between two."""
    stops = [span[0], *pipes, span[1]]
    found = [(a, b, -99, 99, look("side_metal", BAY_TONES[k % len(BAY_TONES)])) for k, (a, b) in enumerate(pairwise(stops))]
    return found + [(p - PIPE / 2, p + PIPE / 2, -99, 99, PIPE_LOOK) for p in pipes]


def slopes(shell):
    """Both slopes with their roof lights and vents, and the dark band round three sides."""
    back, front_v, lid = BACK - EDGE_OUT, FRONT - THICK, lambda ring: [(*p, roof(p[0])) for p in ring]
    first, step, many = LIGHTS_V
    around = lambda u, v, size: rectangle((u - size[0] / 2, u + size[0] / 2), (v - size[1] / 2, v + size[1] / 2))
    cells = [(around(u, first + step * k, LIGHT), LIGHT_TONE) for u in LIGHTS_U for k in range(many)]
    cells += [(around(VENT_U, v, VENT), VENT_TONE) for v in VENTS_V]
    for way, wall_u, fall in ((-1, WEST, FALLS[0]), (1, EAST, FALLS[1])):
        eave, out = wall_u + way * EDGE_OUT, (way * fall, 0, 1)
        here = [(lid(ring), tone) for ring, tone in cells if np.mean(ring, axis=0)[0] * way > 0]
        shell.add(lid(rectangle(sorted((0.0, eave)), (back, front_v))), WHITE, out, [ring for ring, _ in here])
        for ring, tone in here:
            shell.add(ring, look("roof_white", tone), out)
        band = lambda u, v, low: (u, v, roof(u) - (EDGE if low else 0.0))
        shell.add([band(eave, back, 1), band(eave, front_v, 1), band(eave, front_v, 0), band(eave, back, 0)], DARK, (way, 0, 0))
        shell.add([band(eave, back, 1), band(0.0, back, 1), band(0.0, back, 0), band(eave, back, 0)], DARK, (0, -1, 0))
        shell.add([band(eave, front_v, 1), band(wall_u, front_v, 1), band(wall_u, front_v, 0), band(eave, front_v, 0)], DARK, (0, 1, 0))
        shell.add([band(eave, back, 1), band(wall_u, BACK, 1), band(wall_u, front_v, 1), band(eave, front_v, 1)], DARK, DOWN)
        shell.add([band(eave, back, 1), band(0.0, back, 1), band(0.0, BACK, 1), band(wall_u, BACK, 1)], DARK, DOWN)
        head = roof(wall_u) - EDGE
        wall(shell, ((wall_u, BACK), (wall_u, front_v)), ((SKIRT,) * 2, (head,) * 2), (way, 0, 0), (bays((BACK, front_v), SIDE_PIPES), METAL))
        doors = [(u - BACK_DOOR[0] / 2, u + BACK_DOOR[0] / 2, SKIRT, BACK_DOOR[1] + ground(u), look("side_metal", DOOR_TONE)) for u in BACK_DOORS]
        ends = sorted((0.0, wall_u))
        heads = tuple(roof(u) - EDGE for u in ends)
        looks = [*bays((WEST, EAST), BACK_PIPES), *doors], METAL
        wall(shell, [(u, BACK) for u in ends], ((SKIRT,) * 2, heads), (0, -1, 0), looks)


def build_hall():
    shell = Shell("hall", ground)
    slopes(shell)
    front(shell)
    door(shell)
    (west, east), proud = DOOR_U, FRONT + PROUD
    base = [(WEST, BACK), (EAST, BACK), (EAST, proud), (east, proud), (east, FRONT), (west, FRONT), (west, proud), (WEST, proud)]
    shell.add([(*p, SKIRT) for p in base], METAL, DOWN)
    return [shell.solid()]


def build_shed():
    """The shed. Its roof runs on inside the hall's wall and falls there, so that no level face lies hidden behind it."""
    shell, (near, far), (v0, v1) = Shell("shed", ground), SHED_U, SHED_V
    deep, foot = near - RUN_IN, SKIRT + 0.03
    top = lambda u, v: SHED + SHED_FALL * (v1 - v) - (DIVE if u < near else 0.0)
    for span, out in (((near, far), UP), ((deep, near), (-DIVE, 0, RUN_IN))):
        shell.add([(*p, top(*p)) for p in rectangle(span, SHED_V)], WHITE, out)
    for v, way in ((v0, -1), (v1, 1)):
        for span in ((deep, near), (near, far)):
            wall(shell, [(u, v) for u in span], ((foot,) * 2, tuple(top(u, v) for u in span)), (0, way, 0), ((), METAL))
    for u, way in ((deep, -1), (far, 1)):
        wall(shell, [(u, v) for v in SHED_V], ((foot,) * 2, tuple(top(u, v) for v in SHED_V)), (way, 0, 0), ((), METAL))
    shell.add([(*p, foot) for p in rectangle((deep, far), SHED_V)], METAL, DOWN)
    return [shell.solid()]


# ================================================================ lamps
def box_lamp(u):
    """A closed box on the wall, its lens along the lower front edge."""
    wide, high, out = BOX
    v, half, cut = FRONT + (PROUD if not DOOR_U[0] < u < DOOR_U[1] else 0.0), high / 2, 0.10
    section = [(v - 0.03, BOX_H - half), (v + out - cut, BOX_H - half), (v + out, BOX_H - half + cut), (v + out, BOX_H + half - 0.02)]
    looks = [DARK, look("lamp_lens_low"), DARK, DARK, DARK, DARK]
    return profile("box lamp", 0, (u - wide / 2, u + wide / 2), [*section, (v - 0.03, BOX_H + half)], looks, ground=ground)


def flood_lamp():
    """The flood lamp on the west pylon: a head tilted down with its lens in a dark frame, and the arm that holds it."""
    wide, high, deep = FLOOD
    turn, middle = math.radians(FLOOD_TILT), np.array([FRONT + PROUD + 0.24, FLOOD_H])
    ahead, up = np.array([math.cos(turn), -math.sin(turn)]), np.array([math.sin(turn), math.cos(turn)])
    spot = lambda a, b, u: (FLOOD_U + u, *(middle + a * deep / 2 * ahead + b * up))
    shell, half, tall = Shell("flood lamp", ground), wide / 2, high / 2
    square = lambda a, w, t: [spot(a, -t, -w), spot(a, -t, w), spot(a, t, w), spot(a, t, -w)]
    lens = square(1, half - 0.06, tall - 0.06)
    shell.add(square(1, half, tall), DARK, (0, *ahead), [lens])
    shell.add(lens, look("lamp_lens"), (0, *ahead))
    shell.add(square(-1, half, tall), DARK, (0, *-ahead))
    for b in (-tall, tall):
        shell.add([spot(-1, b, -half), spot(-1, b, half), spot(1, b, half), spot(1, b, -half)], DARK, (0, *(np.sign(b) * up)))
    for u in (-half, half):
        shell.add([spot(-1, -tall, u), spot(1, -tall, u), spot(1, tall, u), spot(-1, tall, u)], DARK, (u, 0, 0))
    v, low = FRONT + PROUD, FLOOD_H - 0.30
    arm = [(v - 0.03, low), (v + 0.15, low), (v + 0.17, low + 0.12), (v - 0.03, low + 0.19)]
    return [shell.solid(), profile("flood arm", 0, (FLOOD_U - 0.06, FLOOD_U + 0.06), arm, DARK, ground=ground)]


def post(name, spot, radius, heights):
    """A thin upright bar. Both its hidden ends lie at 45 degrees, so that neither shows through what it stands in."""
    turn = [math.radians(45 * k + 22.5) for k in range(8)]
    ring = [(spot[0] + radius * math.cos(a), spot[1] + radius * math.sin(a)) for a in turn]
    low, high = (lambda u, v, h=h: h - (v - spot[1]) for h in heights)
    return block(name, ring, low, high, DARK, ground=ground)


def street_lamp():
    """The street lamp's head on the east corner, and its stem down into the front."""
    made, base = Solid("street lamp"), roof(EAST) + OVER
    way = normalised(np.array(HEAD_WAY))
    across, rings = np.array([-way[1], way[0]]), []
    for far, half, low, high in HEAD:
        middle = np.array(HEAD_AT) + way * (far - 0.05)
        rings.append([np.array([*(middle + side * half * across), base + h]) for side, h in ((-1, low), (1, low), (1, high), (-1, high))])
    for k, (one, two) in enumerate(pairwise(rings)):
        body = (sum(one) + sum(two)) / 8
        for i in range(4):
            j = (i + 1) % 4
            corner = [one[i], one[j], two[j], two[i]]
            paint, tone = ("lamp_lens", 1.0) if i == 0 and k == 1 else ("roof_white", 0.75)
            made.face(corner, paint, None, None, tone, sum(corner) / 4 - body)
    for ring, out in ((rings[0], -way), (rings[-1], way)):
        made.face(ring, "roof_white", None, None, 0.75, (*out, 0))
    return [made, post("lamp stem", HEAD_AT, 0.04, (base - 0.2, base + 0.27))]


def build_lamps():
    long, deep, high = BAR
    step = (BARS_U[1] - BARS_U[0] - long) / (BARS - 1)
    v = (FRONT - 0.03, FRONT + deep)
    section = [(v[0], BAR_H - high / 2), (v[1], BAR_H - high / 2), (v[1], BAR_H + high / 2 - 0.02), (v[0], BAR_H + high / 2)]
    starts = [BARS_U[0] + step * k for k in range(BARS)]
    bars = [profile("lamp bar", 0, (u, u + long), section, DARK, ground=ground) for u in starts]
    u, across, thin = ROD
    rod, red = post("rod", (u, across), thin, (CROWN - 0.1, LAMP_H - 0.1)), ball("red lamp", (u, across, LAMP_H), LAMP, "obstruction_light")
    return [*bars, *(box_lamp(u) for u in BOXES), *flood_lamp(), *street_lamp(), rod, red]


def build():
    parts = {"hall with its front and door": build_hall(), "shed": build_shed(), "lamps": build_lamps()}
    for name, solids in parts.items():
        print(f"TRIANGLES {name}: {sum(len(s.triangles) for s in solids)}")
    return to_object("del_monte_hangar", [s for solids in parts.values() for s in solids], make_materials())


# ================================================================ gates (brief, "Gates")
CAB = {"flattening on": (94.2, -78.8, 20.49), "flattening off": (94.2, -78.8, 33.13)}  # D
FOCAL = {60: 1663.0, 15: 7292.0}  # pixels, for a window 1920 wide


class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe = measure.Report(), measure.Probe(self.model)
        self.parts = measure.shells(self.model)
        p = self.model.corners
        self.unit = normalised(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))

    def named(self, material):
        return self.model.material == self.model.material_named(material)

    def met(self, start, way):
        return self.probe.hit(start, way) or (np.full(3, -999.0), "nothing", None)

    def extent(self):
        p = self.model.corners.reshape(-1, 3)
        wanted = ((-32.35, 37.3, 0.05), (-17.25, 17.7, 0.05), (-5.0, 13.15, 0.05))
        for axis, low, high, (least, most, near) in zip("uvh", p.min(0), p.max(0), wanted):
            self.report.near(f"GH1 {axis} from", low, least, near)
            self.report.near(f"GH1 {axis} to", high, most, near)

    def roofs(self):
        for (u, v), h in (((-20, 0), 11.05), ((0.1, 0), 12.03), ((20, 0), 11.16), ((35, 14), 3.39)):
            self.report.near(f"GH2 roof at {u}, {v}, looking down", self.met((u, v, 40), DOWN)[0][2], h, 0.05)

    def front(self):
        way = (0, -1, 0)
        point, name, _ = self.met((0, 40, 12.3), way)
        self.report.near(f"GH3 crown at u 0, h 12.3: {name}", point[1] if name == "front_tan" else -999, FRONT, 0.05)
        self.report.near("GH3 corner block at u -29, h 11.0 is met", int(self.met((-29, 40, 11.0), way)[1] == "front_tan"), 1, 0)
        for u, h in ((10, 12.3), (-32, 11.0)):
            self.report.near(f"GH3 a ray at u {u}, h {h} meets nothing", int(self.met((u, 40, h), way)[1] == "nothing"), 1, 0)
        edges = np.linspace(*DOOR_U, LEAVES + 1)
        for k, u in enumerate((edges[1:] + edges[:-1]) / 2):
            point, name, _ = self.met((u, 40, 4.0), way)
            self.report.near(f"GH4 leaf {k + 1}: {name}", point[1] if name == "door_grey" else -999, LEAVES_V[k % 2], 0.03)

    def patches(self, material, tone):
        """How many stretches of faces of one material and tone hang together."""
        chosen = np.flatnonzero(self.named(material) & (np.abs(self.model.colours - tone).max((1, 2)) < 0.01))
        groups = []
        for t in chosen:
            keys = {tuple(np.round(p, 3)) for p in self.model.corners[t]}
            joined = [g for g in groups if g & keys]
            groups = [g for g in groups if not g & keys] + [keys.union(*joined)]
        return len(groups)

    def shapes(self, material):
        """The least and greatest corner of every closed shape that shows a material."""
        shown = self.named(material)
        found = [self.model.corners[p["triangles"]].reshape(-1, 3) for p in self.parts if shown[p["triangles"]].any()]
        return [(q.min(0), q.max(0)) for q in found]

    def counts(self):
        spots = [self.met((u, 40, 4.0), (0, -1, 0)) for u in np.arange(DOOR_U[0] + 0.02, DOOR_U[1], 0.04)]
        plain = [round(p[1], 2) if self.model.colours[t].min() > 0.9 else 0 for p, _, t in spots]
        runs = [a for a, b in pairwise([*plain, None]) if a != b]
        lens, dim = self.shapes("lamp_lens"), self.shapes("lamp_lens_low")
        red = self.shapes("obstruction_light")
        bars = [1 for low, high in self.shapes("trim_dark") if abs(high[0] - low[0] - BAR[0]) < 0.01 and high[2] < 11]
        found = {
            "roof lights": (self.patches("roof_white", LIGHT_TONE), 48), "vents": (self.patches("roof_white", VENT_TONE), 4),
            "leaves": (sum(run != 0 for run in runs), 8), "bars": (len(bars), 12), "box lamps": (len(dim), 4),
            "flood lamps": (len(lens), 2), "red lamps": (len(red), 1),
        }  # fmt: skip
        for name, (value, wanted) in found.items():
            self.report.near(f"GH5 {name}", value, wanted, 0)
        self.report.near("GH5 middle of the red lamp", float(sum(red[0]).tolist()[2] / 2) if red else -999, 12.9, 0.02)

    def night(self):
        lit = {m["name"]: m["emissiveFactor"] for m in self.model.materials if any(m.get("emissiveFactor", (0, 0, 0)))}
        images = sum("emissiveTexture" in m for m in self.model.materials)
        self.report.near(f"G5 materials that glow: {sorted(lit)}", int(sorted(lit) == sorted(GLOWS) and not images), 1, 0)
        off = max((float(np.abs(np.subtract(lit[name], GLOWS[name])).max()) for name in lit if name in GLOWS), default=9)
        self.report.at_most("G5 glow, farthest channel from the brief", off, 0.005)

    def paint(self):
        self.report.at_most("1 vertex colour, highest", float(self.model.colours.max()), 1.0)
        spread = [float(np.ptp(self.model.picture(i).reshape(-1, 3), axis=0).max()) for i in range(len(self.model.images))]
        self.report.note("2 images, the spread of each: two reliefs and the colour of the ribs, all computed", [round(s, 3) for s in spread])
        self.report.near("1 images", len(self.model.images), 3, 0)
        for name, (_, rough) in MATERIALS.items():
            made = self.model.materials[self.model.material_named(name)]["pbrMetallicRoughness"]
            right = abs(made.get("roughnessFactor", 1) - rough) < 1e-3 and made.get("metallicFactor", 1) == 0
            self.report.near(f"{name}: roughness and metallic as in the brief", int(right), 1, 0)
        door = self.model.materials[self.model.material_named("door_grey")].get("extensions", {})
        self.report.near("door_grey: reflection", door.get("KHR_materials_specular", {}).get("specularFactor", 1), 0, 0)

    def behind(self, spot, eye):
        """How far behind the outermost wall between a spot and the eye it lies, seen from above, or None where it is in sight."""
        way, at, last = Vector(eye - spot).normalized(), 0.0, None
        while True:
            point, _, _, far = self.probe.tree.ray_cast(Vector(spot) + way * (at + 1e-3), way, 400.0)
            if point is None:
                return last
            at += far + 1e-3
            last = at * math.hypot(way.x, way.y)

    def edge_on(self):
        """Gate 3: upward faces hidden close behind an outer wall that the cab sees almost edge-on, and that would show as dashes."""
        p, found = self.model.corners, []
        for t in np.flatnonzero((self.unit[:, 2] > 0.5) & (p[:, :, 2].max(1) > 0.3)):
            middle = p[t].mean(0)
            spots = [a + s * (b - a) for a, b in ((p[t][i], p[t][i - 1]) for i in range(3)) for s in np.linspace(0, 1, 7)] + [middle]
            for name, eye in CAB.items():
                for spot in (q + 0.02 * (middle - q) + 0.002 * self.unit[t] for q in spots):
                    deep = self.behind(spot, np.array(eye))
                    if deep is None or not 0 < deep < 3.0:
                        continue
                    sight = eye - spot
                    lean = math.asin(normalised(sight) @ self.unit[t])
                    if 0 < lean < np.linalg.norm(sight) / (2 * FOCAL[60] * deep):
                        paint = self.model.materials[self.model.material[t]]["name"]
                        found.append((paint, name, np.round(spot, 1).tolist(), round(deep, 1)))
        own = sorted({tuple(spot) for paint, _, spot, _ in found if paint == "front_tan" and spot[1] > FRONT - THICK - 0.05})
        self.report.note("3 the front's own top and ledges behind its crown, blocks and corner, tan behind tan, left on purpose: where", own)
        other = [f for f in found if tuple(f[2]) not in own]
        self.report.near(f"3 spots of upward faces the cab would see as dashes: {other[:6]}", len(other), 0, 0)

    def photos(self):
        """Corners as they stand in the file, on the pixels the brief gives for them in the take-off film."""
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
        held, ahead = set(), [i for i, q in enumerate(pieces) if q[:, 2].min() < -2]
        while ahead:
            i = ahead.pop()
            held.add(i)
            ahead += [j for j in range(len(pieces)) if j not in held and j not in ahead and (touches(i, j) or touches(j, i))]
        loose = [np.round(q.mean(0), 2).tolist() for i, q in enumerate(pieces) if i not in held]
        self.report.near(f"pieces that hang in the air: {loose[:8]}", len(loose), 0, 0)


def pixel(view, point):
    """Where a place falls in a frame of the take-off film, its lens distortion included, in pixels from its left and its top."""
    (wide, high), yaw, pitch, roll = view["size"], *(math.radians(view[k]) for k in ("yaw", "pitch", "roll"))
    ahead = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = normalised(np.cross(ahead, UP))
    up = np.cross(right, ahead)
    right, up = right * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - right * math.sin(roll)
    way = np.asarray(point, float) - view["eye"]
    flat = np.array([way @ right, -(way @ up)]) / (way @ ahead)
    return np.array([wide / 2, high / 2]) + FILM_FOCAL * flat * (1 + DISTORTION * (flat @ flat))


LEVELS_LEFT = (  # material, and between which heights
    ("roof_white", 10.4, 12.1),  # the roof's strip behind the front, which stands 0.10 m over it (brief: look, add no wedge)
    ("front_tan", 10.6, 10.85),  # the underside of the field over the stepped band
)


def measure_hangar(path, out):
    gates = Gates(path)
    measure.standard(gates.report, gates.model, 30_000, megabytes=2, side=512, images=3, materials=8)
    for check in (gates.extent, gates.roofs, gates.front, gates.counts, gates.night, gates.paint, gates.edge_on, gates.photos, gates.standing):
        check()
    measure.hidden_levels(gates.report, gates.model, LEVELS_LEFT)
    gates.report.write(out)
    return gates.report


# ================================================================ stills (brief, "Stills")
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, LOW = (bearing(190), 35), (bearing(190), 25)
FILM, FILM_FOCAL, DISTORTION, LENS = (3840, 2160), 3620, 0.0669, {"exposure": -0.7}


def solved(eye, turn, crop):
    return {**views.photo(eye, *turn, FILM_FOCAL, FILM, crop), "light": LOW, **LENS}


def near(eye, target, view=60, size=(1600, 1000), **more):
    return {"eye": eye, "target": target, "view": view, "size": size, "light": NOON, **LENS, **more}


def from_cab(to, down, view, **more):
    return {"eye": CAB["flattening on"], "yaw": bearing(to), "pitch": -down, "view": view, "size": (1920, 1080), "light": NOON, **LENS, **more}


VIEWS = {
    "d1_cab_60": from_cab(326, 9, 60),
    "d1_cab_25": from_cab(322, 6, 25),
    "d1_cab_night": from_cab(326, 9, 60, night=True, exposure=1.5),
    "d2_front": solved((-8.49, 87.03, 2.32), (-85.60, -1.92, -1.38), (0, 300, 3840, 1200)),
    "d3_west": solved((-24.99, 87.22, 1.91), (-85.56, -1.61, -1.40), (1900, 380, 2700, 1150)),
    "d5_ramp": near((-20, 75, 3), (-20, 17, 5), overcast=True),
    "d5_night": near((-20, 75, 3), (-20, 17, 5), night=True, exposure=1.5),
    "d8_air": near((-75, -80, 45), (-25, 0, 3)),
    "d8_plan": {"eye": (0, 0, 300), "yaw": 90, "pitch": -90, "flat": 110, "size": (1600, 900), "light": NOON, **LENS},
    "c_east_pylon": near((50, 42, 4), (29, 17, 5.5), 40, overcast=True),
    "c_west_pylon": near((-22, 34, 3), (-29, 17, 6), 50, overcast=True),
    "c_field": near((-24, 25, 8), (-28.5, 17.2, 9.7), 60, overcast=True),
    "c_shoulder": near((-10, 24, 13), (-6.8, 17.2, 11.9), 40),
    "c_street_lamp": near((36, 23, 12), (32.4, 17.1, 11), 30, overcast=True),
    "c_flood": near((-34, 21, 10), (-31, 17.4, 10), 40, overcast=True),
    "c_door": near((2, 24, 1.8), (-3, 17, 1.8), 70, overcast=True),
    "c_head": near((-20, 23, 5), (-25.4, 17, 8.6), 50, overcast=True),
    "c_back": near((20, -45, 6), (0, -17, 5), 70),
    "c_corner": near((37, -22, 13), (32, -17, 9.5), 50),
    "c_shed": near((45, 5, 7), (34, 14, 2), 50),
    "c_crown_back": near((3, 6, 14), (0, 17, 12), 60),
}
PHOTO_CHECKS = (  # still, corner, its pixel in the film, how far off it may be: the brief's own error and three pixels
    ("d2_front", (32.3, 17.32, 10.72), (110, 567), 8), ("d2_front", (-32.3, 17.32, 10.54), (3481, 466), 12),
    ("d2_front", (6.6, 17.22, 12.5), (1407, 446), 6), ("d3_west", (-32.3, 17.32, 10.54), (2571, 501), 11),
)  # fmt: skip


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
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
        glb.slim(path, [name for name in MATERIALS if name not in IMAGED])
    report = measure_hangar(path, out / "del_monte_hangar_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if wanted.install:
        if report.failed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        manifest.install(REPO / "scenery" / "KMRY", "KMRY", path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
