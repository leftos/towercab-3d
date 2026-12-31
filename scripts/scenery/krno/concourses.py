"""KRNO Concourses B and C: two long, low, plain tan bars with pale roofs, each on a narrow neck that runs into the terminal's link.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/krno/concourses.py --out .tmp/scenery/krno-concourses

    --out DIR      where the GLB, concourses_measures.json and any stills go
    --views a,b    also render these stills, or "all"
    --no-build     measure and render the GLB already in --out
    --install DIR  put the GLB and its entry into this airport folder, scenery/KRNO unless another is named, if every measure passes
    --draft        end well though a measure fails, so that a builder sends the files back
    --break X,Y    build it wrong on purpose, to see gates fail (BREAKS has the names)

How it is put together: all roofs of a concourse lie side by side in one plan (Plan), which is cut into triangles once. Every place in it has
one top and one underside, and a wall stands wherever two neighbours differ. So neck, pier, bays, boxes, gate box and the units on the roof
are one closed shape with no face inside it. Under a Zone the underside is a soffit and the ground is open: the strip under the ledge, the
passage, the dark rooms. Floors, canopies and posts are closed shapes of their own.

Axes: metres, Z up. u is +X, along bearing 90, and v is +Y, along bearing 0. Heights over 1343.9 m elevation are h. A pier falls evenly to the
east, and its rim, windows and ledge fall with it. So each concourse is built level, in heights t that hang from its rim, and only Site.placed
turns u, v and t into the model's own numbers, taking the fall off: t = h + Site.sunk(u). On the necks t is h.

Sources: "brief" is docs/modelling/briefs/krno-concourses.md, whose tables give the sizes. L is lidar, N the aerial photo, M a photo or film with
its solved camera, I inferred, S chosen because no source shows it, D the ground the app draws.
"""

import argparse
import json
import math
import shutil
import sys
from collections import Counter
from itertools import count, groupby, pairwise
from pathlib import Path
from types import SimpleNamespace
from typing import NamedTuple

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import Solid, ground_shade, inset, inside, normalised, to_object
from common.textures import rgb, to_linear, to_srgb

AXIS = 90.0  # bearing of +u (L)
MODEL = "concourses.glb"
ENTRY = {  # brief, "OpenStreetMap"
    "id": "concourses", "modelFile": MODEL, "scale": 1,
    "position": {"lat": 39.5058345, "lon": -119.7743958, "height": 0, "rotation": 90}, "replaces": ["way/1034982725", "way/31733492"],
}  # fmt: skip
BREAKS = ("decks", "bands", "joint", "light")

# ---------------------------------------------------------------- one rule for every point (brief; the terminal's origin)
ORIGIN_U, APRON = 60.0, 0.20
SKIRT = -4.77  # 5 m under the model's zero, and 0.03 m over the terminal's, whose underside would lie in one plane with it at the joint


def place(u, v, h):
    """The model's own place of a point of the brief."""
    return np.array([u - ORIGIN_U, v, h - APRON])


class Site(NamedTuple):
    """One concourse: its outline, its rim and the ground the app draws under it."""

    name: str
    neck: tuple  # v from and to
    pier: tuple  # u from and to, v from and to
    rim: float  # the rim's height at the pier's west end
    fall: float  # how much it falls a metre toward the east
    ground: tuple  # the drawn ground at u 45, and its climb a metre (D)

    def sunk(self, u):
        """How far all that hangs from the rim has fallen."""
        return self.fall * max(u - self.pier[0][0], 0.0)

    def drawn(self, u):
        """The drawn ground, in hung heights."""
        return self.ground[0] + self.ground[1] * (u - 45.0) + self.sunk(u)

    def placed(self, p):
        """The model's own place of a point in hung heights."""
        return place(p[0], p[1], p[2] - self.sunk(p[0]))

    @property
    def middle(self):
        return sum(self.pier[1]) / 2


NECK_WEST = 42.40  # 0.20 m inside the link's closed wall (terminal's brief, "The joint")
B = Site("B", (-111.50, -103.20), ((77.45, 206.75), (-119.05, -95.70)), 8.70 + 0.0056 * 0.55, 0.0056, (0.08, 0.0))  # L: 8.70 at u 78
C = Site("C", (114.40, 130.00), ((68.90, 207.30), (114.20, 137.50)), 8.73 + 0.0051 * 0.10, 0.0051, (0.35, 0.0006))  # L: 8.73 at u 69
SITES = {"B": B, "C": C}
NECK_RIM = 8.74  # L: 8.84 at the root and 8.70 at the pier; it stays under the link's 8.80

# ---------------------------------------------------------------- rims and decks (brief, "Roofs, and what they must do against dashes")
RIM_WIDE, DECK_FROM, DECK_UNDER = 0.3, 0.6, 0.33
SOUTH_FALL, SOUTH_LONG = 0.085, 5.0  # a metre toward the north, and for how long
EAST_FALL = 0.060  # a metre toward the west in real heights, until it is as low as the southern strip
CLIMB, NORTH_FALL = 0.035, 0.023
NORTH_RISE, NORTH_LONG = 0.014, 5.6  # from there up to the north rim, or a pilot on the runway sees the deck edge-on through B's north wall
DEEPEST = DECK_UNDER + SOUTH_FALL * SOUTH_LONG  # 0.755 under the rim
CREAM_ENDS = 142.5  # N: the western half of B's roof is creamier

# ---------------------------------------------------------------- what breaks the long walls (L)
SINK = 0.05  # how deep one shape stands in another: under the 0.07 m from which a hidden level face counts
LOW_STEP = 1.0  # a step between two roofs no higher than this has the upper roof's covering, not a wall's
POCKETS = {  # site, side: u from and to, how far out along v, whether it goes down to the ground
    ("B", "N"): ((184.95, 193.05), -92.35, True), ("B", "S"): ((198.60, 206.50), -122.50, True),
    ("B", "box"): ((142.30, 146.30), -121.30, False), ("C", "box"): ((147.50, 151.50), 139.65, False),
}  # fmt: skip
GATE_BOX, GATE_ROOF = ((178.60, 186.20), (110.20, 114.20)), (6.66, 5.62)  # L: the roof at the wall and at the outer edge
GATE_POST, GATE_POSTS = 0.3, ((179.0, 110.5), (185.8, 110.5))  # S
LEDGE_UNDER, LEDGE_DEEP, NECK_LEDGE = 5.20, 0.30, 3.30  # M; the necks' as on the terminal's links
LEDGE_SHADE, LEDGE_DARK, SOFFIT_TONE = 1.2, 0.75, 0.75  # as on the terminal's links, or the ledge is not seen (look guide, section 6)
UNITS = {  # L: u, v, top, look, and by how much its top falls from the middle of the roof outward
    "B": (((145.9, 147.1), (-103.5, -99.2), 8.65, "duct"), ((112.5, 113.7), (-114.2, -113.1), 8.60, "red")),
    "C": (((146.3, 147.2), (117.5, 121.7), 8.65, "duct"), ((118.6, 120.5), (119.8, 121.6), 8.65, "red")),
}  # fmt: skip
UNIT_FALL = 0.10
CANOPY_U, CANOPY_OUT, CANOPY_TOP, CANOPY_THICK, CANOPY_POST = (42.90, 50.60), 2.4, (3.25, 3.19), 0.20, 0.15  # L; posts S
# The brief has 3.17 at the canopies' edge: with that fall C's northern one lies nearly edge-on for the cab behind the neck (gate 5)
PASSAGE_U, PASSAGE_HEAD, PASSAGE_TONE = (42.90, 50.50), 3.25, 0.80  # M on C's north side; I on B
FLOOR, FLOOR_FALL = 0.15, 0.05  # floors over the drawn ground at their open side, and how much higher they are inside

# ---------------------------------------------------------------- openings of the upper storey: places along u or v (brief, M)
BAND_H, DOOR_H, DOOR_WIDE, REVEAL = (4.15, 2.30), (4.60, 2.35), 1.40, 0.12  # foot and head under the rim
PANE = 1.25  # M: 7, 5, 4 and 2 panes are counted in the bands of 8.4, 6.65, 4.9 and 2.3 m, October 2026 and live frame of 09:15
GLASS_EDGE = 0.10  # M, October 2026: the dark frame round a band, read through a blur of 0.1 m; its two ends are cells, the rest is on the sheet
FRAME_SIDE, FRAME_HEAD, FRAME_FOOT = 0.25, 2.20, 4.80  # M, seven doors in three photos: beside the door, its head and foot under the rim
HOOD_H, HOOD_WIDE = (2.20, 2.00), 2.10  # M, the same: a darker bar over the frame
BANDS = {
    ("B", "S"): ((96.9, 105.3), (115.2, 122.5), (148.4, 151.1), (161.1, 163.4), (164.6, 169.5), (188.6, 197.0)),
    ("B", "E"): ((-102.8, -97.1), (-115.4, -111.9)),
    ("B", "N"): ((88.5, 95.9), (115.1, 123.5)),
    ("C", "S"): ((100.2, 104.8), (115.5, 123.3)),
    ("C", "E"): ((117.7, 121.3), (130.4, 136.4)),
    ("C", "N"): ((97.2, 105.3), (116.75, 123.4), (133.3, 141.5), (178.7, 187.2)),  # the second ends beside the door at 116.0
}  # fmt: skip
DOORS = {
    ("B", "S"): (79.2, 110.2, 137.8, 177.7), ("B", "N"): (84.2, 130.7, 147.2, 170.6, 179.0),
    ("C", "S"): (98.2, 129.4, 173.0), ("C", "N"): (91.2, 116.0, 145.9, 194.0),
}  # fmt: skip
SLOTS, SLOT_WIDE, SLOT_H = {"B": (50.5, 51.9, 59.7, 61.1, 68.9, 70.3), "C": (50.3, 51.65, 59.4, 60.75)}, 0.72, (4.65, 6.50)
SHUT_PANEL, PANEL_TONE = (("C", "N"), (195.6, 196.6), (4.7, 2.5)), 0.76  # M: as light beside the wall as in the live frame of 14:51
PIPES, PIPE_WIDE, PIPE_TONE = {("B", "S"): (112.9, 124.1, 129.5, 154.3), ("C", "N"): (177.6,), ("C", "E"): (115.7, 134.15)}, 0.15, 0.60
# C's northern pipe is read again: 133.3 in the brief lies 4 pixels off in the film at 621 s, and 134.1 to 134.2 fits there and at 622 s

# ---------------------------------------------------------------- openings of the ground storey (brief, M): from, to, foot and head under the rim
OPEN = 99.0  # a foot that lies in the ground, or a head as high as the wall
GROUND_WINDOWS = {
    ("B", "S"): ((7.1, 6.2), ((107.4, 108.4), (110.5, 112.8), (113.5, 114.0), (115.7, 116.3), (118.4, 119.5), (139.7, 140.3), (152.5, 154.0),
                              (164.4, 166.5), (167.4, 168.4), (171.5, 173.6), (192.6, 193.7), (194.9, 196.4))),
    ("B", "E"): ((7.8, 6.9), ((-99.9, -98.9),)),
    ("B", "N"): ((7.0, 6.0), ((75.0, 76.6), (100.1, 102.5), (107.7, 108.4), (109.6, 113.1), (115.1, 116.1), (117.2, 120.7), (121.9, 123.0),
                              (124.6, 125.3))),
    ("C", "E"): ((7.3, 6.2), ((122.8, 124.0), (124.4, 125.6))),
    ("C", "N"): ((7.3, 6.2), ((182.3, 184.1), (185.3, 186.4), (188.7, 192.2), (195.6, 196.2), (197.4, 200.9), (201.7, 203.8))),
}  # fmt: skip
GROUND_DOORS = {  # from, to and head
    ("B", "S"): ((128.2, 131.4, 5.5), (135.5, 138.8, 5.5), (148.4, 151.1, LEDGE_UNDER)),
    ("B", "N"): ((97.2, 98.2, 6.1), (145.8, 150.4, 5.4), (164.1, 168.1, 5.8), (177.5, 182.1, 5.8)),
    ("C", "S"): ((105.5, 111.0, 5.6), (152.0, 158.0, 5.6)),  # S
    ("C", "N"): ((78.2, 86.9, 5.6), (90.4, 96.2, 5.6), (106.4, 114.3, 5.6), (120.6, 123.6, 5.6), (128.9, 131.9, 7.0), (101.3, 102.2, 6.2),
                 (139.3, 140.1, 6.2), (140.7, 141.5, 6.2)),
}  # fmt: skip
PALE_DOOR, PALE_FRAME = (("B", "S"), (183.0, 186.6), 6.0), 0.08
PALE_PANEL = ("C", "N"), (128.9, 131.9), (7.0, 5.6)  # M, live frame of 09:15: pale panels over the dark part of this door
NICHES = {("B", "S"): ((96.8, 105.0, 5.4), (125.3, 128.2, 5.5))}  # M, October 2026: shaded, from, to and head; S below T - 6.6
NICHE_WINDOWS = {("B", "S"): ((101.5, 104.9, 7.1, 5.95),)}  # M, the same: from, to, foot and head
ROOMS, ROOM_HEAD, ROOM_DEEP = ((150.6, 159.5), (169.0, 178.0)), 5.45, 2.0  # on C's north side

# ---------------------------------------------------------------- materials (brief, "Materials")
MATERIALS = {  # colour, roughness, reflection, tint of the reflection; as in main_terminal.py, where dark_glass has its colours from its picture too
    "apron_wall": ("#BAB09C", 0.88, 1, 1), "roof_matt": ("#DDDBD7", 0.90, 1, 1), "dark_glass": ("#FFFFFF", 0.15, 0.3, 7.667),
    "dark_gap": ("#3A3C3E", 0.90, 0.3, 1), "passage_wall": ("#BAB09C", 0.88, 1, 1),  # the last is the first with a light of its own
}  # fmt: skip
DOOR_PAINTS = {  # M: in seven doors in three photos a door gives back a fifth to a third of the wall's light, the frame 0.8 to 1, the hood 0.65
    "door": ("roof_matt", "#4E5D60"), "door frame": ("apron_wall", "#A4A19C"), "door hood": ("apron_wall", "#8C8B88"),
    "niche": ("roof_matt", "#5B5A57"),
}  # fmt: skip
# frame and hood are tones of the wall's paint, so that the apron's lamps fall on them at night as on the wall
ROOFS = {  # N; all but the last as on the terminal
    "hall": "#DDDBD7", "cream": "#D2CFC5", "links": "#BFBFBE", "duct": "#8A9094", "pavement": "#A9A7A1", "red": "#7D6A68", "gate box": "#A07A72",
}  # fmt: skip

# ---------------------------------------------------------------- night (brief, "Night"), linear, and the glass sheet
APRON_LIGHT = (0.050, 0.0472, 0.0425)  # as on the terminal
PASSAGE_LIGHT = 0.10 * np.array([1.0, 0.93, 0.85])  # F; weak lamp light is nearly white (look guide, section 3)
WARM, FALL = np.array([1.0, 0.70, 0.40]), 0.65  # a pane's light at its foot beside that at its head
# A strip each. S for the glass that faces the cab, which stays within 3 L* of the terminal's ten windows; M for bands and slots in the north
LIGHTS = {"cab": 0.28, "north": 0.40, "slot": 0.40, "cab slot": 0.28, "dark": 0.0}
FRAMED, FRAME_DRAWN, FRAME_ROWS = ("cab", "north", "dark"), "#14191C", 4  # strips with bars and with the frame's head and foot: colour, rows
DARK_FROM = {("B", "N", 115.1): 119.3}  # M: the eastern half of this band is dark
SILL_DARK, HEAD_DARK, PANE_TONES, PANE_DIMS = "#1B2226", "#2A3338", 0.12, 0.10  # how far panes differ, by day and at night
SHEET, STRIP_ROWS, GUTTER, PANES_DRAWN = 512, 82, 20, 8  # pixels: 44 rows a metre, 51 columns
STRIP_FEET = {name: GUTTER // 2 + k * (STRIP_ROWS + GUTTER) for k, name in enumerate(LIGHTS)}
BAY, BAY_TONES = 8.65, (1.0, 0.965, 0.99, 0.95, 0.98)  # vertex tones along the long walls: at most 1.5 L* from bay to bay (S)
UP, DOWN = (0.0, 0.0, 1.0), (0.0, 0.0, -1.0)
PLACES, NEAR = 4, 1.2e-4  # corners are kept to 0.1 mm; a corner this near to an edge lies on it


# ================================================================ faces
class Look(NamedTuple):
    """What a face looks like: its material, how light it is beside the material's colour, and its normals.

    normal is None for a flat face, or a function of a corner. tone is one number, a linear red, green and blue, or a function of a corner that
    gives one number. drawn gives the place on the material's picture for a corner.
    """

    material: str
    tone: object = 1.0
    normal: object = None
    drawn: object = None


def level(*_):
    """The normal of a roof that falls too little to be shaded for it."""
    return UP


def painted(material, colour, normal=None):
    return Look(material, to_linear(rgb(colour)) / to_linear(rgb(MATERIALS[material][0])), normal)


def roofing(name):
    return painted("roof_matt", ROOFS[name], level)


APRON_WALL, SOFFIT, DARK, PIPE = Look("apron_wall"), Look("apron_wall", SOFFIT_TONE), Look("dark_gap"), Look("apron_wall", PIPE_TONE)
PASSAGE_WALL = Look("passage_wall", PASSAGE_TONE)
DOOR_LOOKS = {name: painted(*paint) for name, paint in DOOR_PAINTS.items()}
DOOR, DOOR_FRAME, HOOD, NICHE = DOOR_LOOKS.values()


def panes_in(reach):
    return max(round((reach[1] - reach[0]) / PANE), 1)


def glass(kind, side, reach, heights):
    """Glass from one strip of the sheet: whole panes along it, from the strip's foot to its head."""
    (start, end), (low, high), axis = reach, heights, 0 if side in "NS" else 1
    first, a_metre = round(7 * start) % PANES_DRAWN, panes_in(reach) / (end - start)  # so that no two bands begin with the same pane
    up = lambda h: (STRIP_FEET[kind] + STRIP_ROWS * min(max((h - low) / (high - low), 0), 1)) / SHEET
    return Look("dark_glass", 1.0, None, lambda p: ((first + (p[axis] - start) * a_metre) / PANES_DRAWN, up(p[2])))


class Shell:
    """One closed shape made of flat faces. Faces need not share all their corners: every edge is given those that lie on it."""

    def __init__(self, name, site):
        self.name, self.part, self.site, self.faces, self.tally = name, name, site, [], Counter()

    def over(self, p):
        """How far a corner lies over the drawn ground."""
        return p[2] - self.site.drawn(p[0])

    def add(self, corners, what, out):
        """out is a rough outward direction."""
        rings, out = [np.round(np.asarray(corners, float), PLACES)], np.asarray(out, float)
        if abs(out[2]) < 0.3:  # rows for the darkening at the ground
            for row in (0.0, 0.15, 0.30, 1.40):
                rings = [part for ring in rings for part in self._cut(ring, [self.over(p) - row for p in ring])]
        self.faces += [(ring, what, out, self.part) for ring in rings]

    @staticmethod
    def _cut(ring, off):
        """The parts of a face on both sides of a line. off is how far each of its corners lies beyond it."""
        if min(off) > -1e-3 or max(off) < 1e-3:
            return [ring]
        parts = []
        for side in (-1, 1):
            kept = []
            for a, b, da, db in zip(ring, [*ring[1:], ring[0]], off, [*off[1:], off[0]]):
                if da * side >= 0:
                    kept.append(a)
                if da * db < 0:
                    kept.append(np.round(a + (b - a) * da / (da - db), PLACES))
            parts.append(kept)
        return parts

    @staticmethod
    def _noded(ring, nodes):
        found = []
        for a, b in zip(ring, [*ring[1:], ring[0]]):
            long = np.linalg.norm(b - a)
            if long < 1e-6:
                continue
            way = (b - a) / long
            along = (nodes - a) @ way
            on = np.flatnonzero((along > NEAR) & (along < long - NEAR))
            on = on[np.linalg.norm(nodes[on] - a - np.outer(along[on], way), axis=1) < NEAR]
            found += [a, *(nodes[i] for i in on[np.argsort(along[on])])]
        return found

    def _filled(self, ring, out):
        """The triangles of a face with all its corners."""
        if len(ring) == 3:
            return [ring]
        flat = [i for i in range(3) if i != int(np.argmax(np.abs(out)))]
        edges = [(i, (i + 1) % len(ring)) for i in range(len(ring))]
        _, _, faces, came, *_ = delaunay_2d_cdt([tuple(p[flat]) for p in ring], edges, [], 1, 1e-7)
        if any(not came[i] for face in faces for i in face):
            raise ValueError(f"{self.name}: a face crosses itself: {np.round(ring, 2).tolist()}")
        return [[ring[came[i][0]] for i in face] for face in faces]

    def solid(self):
        """The finished shape, still in hung heights."""
        made = Solid(self.name)
        nodes = np.unique(np.concatenate([ring for ring, *_ in self.faces]), axis=0)
        for ring, what, out, part in self.faces:
            kept = self._filled(self._noded(ring, nodes), out)
            # All triangles come wound one way. The largest one tells which way that is, and the face's normal: a sliver's own is noise.
            flat = max((np.cross(b - a, c - a) for a, b, c in kept), key=np.linalg.norm)
            turned, flat = flat @ out < 0, normalised(flat * np.sign(flat @ out))
            upright = abs(out[2]) < 0.3
            self.tally[part] += len(kept)
            for corner in kept:
                corner = corner[::-1] if turned else corner
                normals = [flat if what.normal is None else what.normal(p) for p in corner]
                own = [what.tone(p) if callable(what.tone) else what.tone for p in corner]
                tones = [tone * (ground_shade(self.over(p)) if upright else 1.0) for p, tone in zip(corner, own)]
                if np.max(tones) > 1 + 1e-6:
                    raise ValueError(f"{part}: a tone of {np.max(tones):.3f} on {what.material}: the file cuts a vertex colour at 1")
                made.face(corner, what.material, what.drawn and [what.drawn(p) for p in corner], normals, tones)
        return made


class Cell(NamedTuple):
    """A part of a wall that looks different: from and to along the wall, foot and head. A deep one is sunk, with its sides built, and its
    sunk face may hold cells of its own."""

    start: float
    end: float
    foot: float
    head: float
    look: Look
    deep: float = 0.0
    inner: tuple = ()


def wall(shell, ends, heights, looks):
    """An upright wall between two points seen from above. heights are its feet and its heads at both ends; looks is its outward
    direction, the cells in it, of which the last one wins, and its own look. Cells count along u or v, whichever way the wall runs."""
    (low, high), (out, cells, base) = heights, looks
    a, b = (np.asarray(p, float) for p in ends)
    axis = 0 if abs(b[0] - a[0]) > abs(b[1] - a[1]) else 1
    if a[axis] > b[axis]:
        a, b, low, high = b, a, low[::-1], high[::-1]
    span = (a[axis], b[axis])
    line = lambda pair: lambda x: float(np.interp(x, span, pair))
    under, over = line(low), line(high)
    cells = [c for c in cells if c.start < span[1] - 1e-6 and c.end > span[0] + 1e-6 and c.foot < max(high) and c.head > min(low)]
    cuts = sorted({*span, *(round(x, 5) for c in cells for x in (c.start, c.end) if span[0] + 1e-4 < x < span[1] - 1e-4)})
    rows = sorted({round(h, 5) for c in cells for h in (c.foot, c.head) if max(low) + 1e-4 < h < min(high) - 1e-4})
    levels = [under, *((lambda x, h=h: h) for h in rows), over]

    def which(x, h):
        return max((k for k, c in enumerate(cells) if c.start < x < c.end and c.foot < h < c.head), default=-1)

    open_runs = {}
    for r, between in enumerate(pairwise(levels)):
        still = {}
        for run in _runs(cuts, between, which):
            still[run] = open_runs.pop(run, r)
        for run, start in open_runs.items():
            _pane(shell, (a, b, axis), run, (levels[start], levels[r]), (out, cells, base))
        open_runs = still
    for run, start in open_runs.items():
        _pane(shell, (a, b, axis), run, (levels[start], levels[-1]), (out, cells, base))


def _runs(cuts, between, which):
    """The stretches of one row of a wall that show one cell: from, to and the cell's number."""
    runs = []
    for x0, x1 in pairwise(cuts):
        middle = (x0 + x1) / 2
        k = which(middle, sum(height(middle) for height in between) / 2)
        if runs and runs[-1][2] == k:
            runs[-1][1] = x1
        else:
            runs.append([x0, x1, k])
    return map(tuple, runs)


def _pane(shell, line, run, heights, looks):
    (a, b, axis), (x0, x1, k), (foot_of, head_of), (out, cells, base) = line, run, heights, looks
    at = lambda x: a + (b - a) * (x - a[axis]) / (b[axis] - a[axis])
    corners = [(*at(x0), foot_of(x0)), (*at(x1), foot_of(x1)), (*at(x1), head_of(x1)), (*at(x0), head_of(x0))]
    corners = [c for i, c in enumerate(corners) if math.dist(c, corners[i - 1]) > 1e-4]
    if len(corners) < 3:
        return
    if k < 0 or not cells[k].deep:
        shell.add(corners, cells[k].look if k >= 0 else base, out)
        return
    middle, sunk = np.mean(corners, axis=0), [np.array(c) - cells[k].deep * out for c in corners]
    if cells[k].inner:
        wall(shell, (sunk[0][:2], sunk[1][:2]), ((sunk[0][2], sunk[1][2]), (sunk[3][2], sunk[2][2])), (out, cells[k].inner, cells[k].look))
    else:
        shell.add(sunk, cells[k].look, out)
    for i, c in enumerate(corners):  # the reveal faces the middle of the opening
        j = (i + 1) % len(corners)
        shell.add([c, corners[j], sunk[j], sunk[i]], base, middle - (np.array(c) + corners[j]) / 2)


def rectangle(u, v):
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def closed(outline):
    """The edges of an outline, all the way round."""
    return list(pairwise([*outline, outline[0]]))


def raised(outline, height):
    height = height if callable(height) else lambda u, v, h=height: h
    return [(*p, height(*p)) for p in outline]


# ================================================================ shapes that stand on their own, in hung heights
feet = count(1)


def foot(site):
    """How deep the next shape goes: the undersides of shapes that stand in each other do not lie in one plane."""
    deep = round(SKIRT + 0.03 * (2 + next(feet) % 40), 3)
    return lambda u, _=0: deep + site.sunk(u)


def block(name, site, outline, heights, looks):
    """A closed block over an outline, anticlockwise. heights are foot and top, numbers or functions of u and v; looks is one, or
    (sides, top, foot)."""
    shell, (sides, top, under) = Shell(name, site), (looks, looks, looks) if isinstance(looks, Look) else looks
    base, lid = (raised(outline, h) for h in heights)
    for i in range(len(outline)):
        j = (i + 1) % len(outline)
        out = (base[j][1] - base[i][1], base[i][0] - base[j][0], 0)
        shell.add([base[i], base[j], lid[j], lid[i]], sides, normalised(out))
    shell.add(lid, top, UP)
    shell.add(base, under, DOWN)
    return shell.solid()


def post(name, site, middle, wide, high):
    """A square column from under the ground. Its head slants, so that nothing level lies hidden in what it carries."""
    (u, v), half = middle, wide / 2
    outline = rectangle((u - half, u + half), (v - half, v + half))
    return block(name, site, outline, (foot(site), lambda a, _: high + SINK * (u + half - a) / wide), APRON_WALL)


# ================================================================ the plan: all roofs side by side
def beside(place_, segment):
    """How far a place lies from a straight edge, the larger of the two ways: so an edge has square corners all round it."""
    return max(max(min(a, b) - x, 0.0, x - max(a, b)) for x, a, b in zip(place_, *segment))


def nothing(*_):
    return ()


class Roof:
    """One roof. rims are the edges with a parapet, whose top is rim; the deck, a function of u and v, begins behind it.

    lines are edges the plan is cut along because the deck bends there or its look changes. look gives the covering at a place, walls is the look
    of the walls down from it, and cells(out, middle) what is in them.
    """

    def __init__(self, name, outline, deck, look, *, rim=0.0, rims=(), walls=APRON_WALL, cells=nothing, lines=()):
        self.name, self.outline, self.deck, self.rim, self.rims, self.walls, self.cells = name, outline, deck, rim, rims, walls, cells
        self.look = look if not isinstance(look, Look) else lambda _: look
        self.lines = [*lines, *closed(outline)]

    def holds(self, p):
        return inside(p, self.outline)

    def off(self, u, v):
        """How far a place lies behind the nearest edge with a parapet."""
        return round(min((beside((u, v), rim) for rim in self.rims), default=99.0), 3)

    def top(self, u, v):
        off = self.off(u, v)
        return self.deck(u, v) if off >= DECK_FROM else float(np.interp(off, (RIM_WIDE, DECK_FROM), (self.rim, self.deck(u, v))))

    def covering(self, centre):
        """The look of a triangle of the roof: the parapet is paler than the deck, and its inner side is shaded as it leans."""
        off = self.off(*centre)
        if off > DECK_FROM:
            return self.look(centre)
        return roofing("hall") if off < RIM_WIDE else roofing("hall")._replace(normal=None)

    def rings(self, owns, grid):
        """The lines along which the section of the parapet bends, as far as the roof owns the places beside them."""
        found, bends = [], (RIM_WIDE, DECK_FROM)
        for rim, wide in ((rim, wide) for rim in self.rims for wide in bends):
            (u0, v0), (u1, v1) = np.min(rim, axis=0) - wide, np.max(rim, axis=0) + wide
            for axis, across, ends in ((0, v0, (u0, u1)), (0, v1, (u0, u1)), (1, u0, (v0, v1)), (1, u1, (v0, v1))):
                at = lambda x, axis=axis, across=across: (x, across) if axis == 0 else (across, x)
                near = {p[axis] + side * w for r in self.rims for p in r for w in bends for side in (-1, 1)} | set(grid[axis])
                stops = sorted({*ends, *(x for x in near if ends[0] < x < ends[1])})
                found += [(at(a), at(b)) for a, b in joined([(a, b) for a, b in pairwise(stops) if self._is_ring(at((a + b) / 2), wide, owns)])]
        for end, way in ((end, way) for rim in self.rims for end in rim for way in ((-1, -1), (1, -1), (1, 1), (-1, 1))):
            a, b = (tuple(np.add(end, np.multiply(way, wide))) for wide in bends)
            if self.off(*a) == RIM_WIDE and self.off(*b) == DECK_FROM and owns(np.mean((a, b), axis=0)):
                found.append((a, b))
        return found

    def _is_ring(self, middle, wide, owns):
        return abs(self.off(*middle) - wide) < 1e-3 and owns(middle)


def joined(pieces):
    """Pieces of one line, with those that touch made one."""
    long = []
    for a, b in pieces:
        if long and abs(long[-1][1] - a) < 1e-9:
            long[-1][1] = b
        else:
            long.append([a, b])
    return long


class Zone(NamedTuple):
    """A part of the plan that is open below: whether it holds a place, the height of its soffit and its look, the look of the walls round it,
    the lines it is cut along, and cells(out, middle) in those walls."""

    holds: object
    height: float
    soffit: Look
    back: Look
    lines: list
    cells: object = nothing


class Plan:
    """The roofs of one concourse as one closed shape, down to the skirt. Of two roofs, or two zones, over one place the first counts."""

    def __init__(self, site, roofs, zones):
        self.site, self.shell = site, Shell(site.name, site)
        grid = [sorted({p[axis] for roof in roofs for p in roof.outline}) for axis in (0, 1)]
        lines = [line for part in (*roofs, *zones) for line in part.lines]
        for roof in roofs:
            lines += roof.rings(lambda p, roof=roof: self._first(roofs, p) is roof, grid)
        points = [tuple(p) for line in lines for p in line]
        found, _, faces, *_ = delaunay_2d_cdt(points, [(2 * i, 2 * i + 1) for i in range(len(lines))], [], 0, 1e-4)
        self.points = np.round(np.array([tuple(p) for p in found]), PLACES)
        self.faces, self.owner, self.sides = [], [], {}
        for face in faces:
            centre = self.points[list(face)].mean(0)
            roof = self._first(roofs, centre)
            if roof:
                self.sides |= {pair: len(self.faces) for pair in pairwise([*face, face[0]])}
                self.faces.append(tuple(face))
                self.owner.append((roof, self._first(zones, centre)))

    @staticmethod
    def _first(parts, p):
        return next((part for part in parts if part.holds(p)), None)

    def _lid(self, roof, corners):
        return [(*self.points[i], round(roof.top(*self.points[i]), PLACES)) for i in corners]

    def _under(self, zone, u):
        return zone.height if zone else round(SKIRT + self.site.sunk(u), PLACES)

    def solid(self):
        for number, face in enumerate(self.faces):
            roof, zone = self.owner[number]
            centre = self.points[list(face)].mean(0)
            self.shell.part = f"{self.site.name} {roof.name}"
            self.shell.add(self._lid(roof, face), roof.covering(centre), UP)
            self.shell.add([(*self.points[i], self._under(zone, self.points[i][0])) for i in face], zone.soffit if zone else DARK, DOWN)
            for pair in pairwise([*face, face[0]]):
                beyond = self.sides.get(pair[::-1])
                self._wall(roof, zone, pair, None if beyond is None else self.owner[beyond])
        return self.shell.solid()

    def _below(self, zone, other, ends, sides):
        """The wall between a zone and what goes deeper beside it, the ground or a lower soffit, under both roofs."""
        out, middle = sides
        feet_, heads = ([self._under(z, p[0]) for p in ends] for z in (zone, other))
        if min(np.subtract(heads, feet_)) > 1e-4:
            wall(self.shell, ends, (feet_, heads), (out, other.cells(out, middle), other.back))

    def _wall(self, roof, zone, pair, beyond):
        """The walls of one roof along one side of a triangle, where it stands over what lies beyond or goes deeper than that."""
        a, b = self.points[list(pair)]
        out, middle, ends = np.array([b[1] - a[1], a[0] - b[0], 0.0]) / math.dist(a, b), (a + b) / 2, (a, b)
        high, low = [p[2] for p in self._lid(roof, pair)], [self._under(zone, p[0]) for p in ends]
        if beyond:
            other, other_zone = beyond
            low = high if other is roof else [p[2] for p in self._lid(other, pair)]
            self._below(zone, other_zone, ends, (out, middle))
        rise = [h - l for h, l in zip(high, low)]
        if max(rise) < 1e-4:
            return
        if min(rise) < -1e-4:  # the two roofs cross: the wall runs only as far as this one is the higher
            ends, low, high = self._crossed(ends, low, high)
        if max(rise) < LOW_STEP:
            # a unit's sides are shaded as they stand; a seam between two decks is lit like them, or its slivers show as dark dots
            lit = None if roof.name == "units" else lambda _: normalised(np.array(UP) + 0.1 * out)
            wall(self.shell, ends, (low, high), (out, (), roof.look(middle)._replace(normal=lit)))
        else:
            wall(self.shell, ends, (low, high), (out, roof.cells(out, middle), roof.walls))

    @staticmethod
    def _crossed(ends, low, high):
        """The part of a wall's line where high is over low."""
        first, last = sorted((tuple(p), l, h) for p, l, h in zip(ends, low, high))
        part = (first[2] - first[1]) / (first[2] - first[1] - last[2] + last[1])
        meet = np.round([*(np.array(first[0]) + part * np.subtract(last[0], first[0])), first[1] + part * (last[1] - first[1])], PLACES)
        kept = first if first[2] > first[1] else last
        return (kept[0], tuple(meet[:2])), (kept[1], meet[2]), (kept[2], meet[2])


# ================================================================ what the walls show
def side_of(out):
    """Which way a wall faces."""
    return ("S" if out[1] < 0 else "N") if abs(out[1]) > 0.5 else ("E" if out[0] > 0 else "W")


def bands(site, side, broken):
    """The window bands of one wall. For a build that has to fail those on B's south wall are half as wide."""
    for start, end in BANDS.get((site.name, side), ()):
        cut = (end - start) / 4 if "bands" in broken and (site.name, side) == ("B", "S") else 0
        yield start + cut, end - cut


def band(site, side, reach, heights):
    """One window band: a sunk dark face, seen as the frame's two ends, and the panes in it, each lit or dark as a whole. The bars between them
    and the frame's head and foot are drawn on the glass: as cells they are thinner than a pixel from the cab, and crawl."""
    (start, end), (low, high), number = reach, heights, panes_in(reach)
    lit, dark_from, wide = "north" if side == "N" else "cab", DARK_FROM.get((site.name, side, start), end), (end - start) / number
    found = []
    for k in range(number):
        left, right = (GLASS_EDGE if edge else 0.0 for edge in (k == 0, k == number - 1))
        kind = "dark" if start + (k + 0.5) * wide > dark_from + 1e-6 else lit
        found.append(Cell(start + k * wide + left, start + (k + 1) * wide - right, low, high, glass(kind, side, reach, heights)))
    return Cell(start, end, low, high, DARK, REVEAL, tuple(found))


def door_frame(site, key, middle):
    """The pale frame round a gate door and the hood over it. Both end where a window band begins beside the door."""
    stop, hung = min((start for start, _ in BANDS.get(key, ()) if start > middle), default=math.inf), lambda pair: (site.rim - h for h in pair)
    reach = lambda wide: (middle - wide / 2, min(middle + wide / 2, stop))
    yield Cell(*reach(HOOD_WIDE), *hung(HOOD_H), HOOD)
    yield Cell(*reach(DOOR_WIDE + 2 * FRAME_SIDE), *hung((FRAME_FOOT, FRAME_HEAD)), DOOR_FRAME)


def downpipes(site, side):
    """The pipes from the rim to the ledge. One over a window band ends at the band's head."""
    key = (site.name, side)
    for m in PIPES.get(key, ()):
        over_band = any(a < m < b for a, b in BANDS.get(key, ()))
        yield Cell(m - PIPE_WIDE / 2, m + PIPE_WIDE / 2, site.rim - BAND_H[1] if over_band else -OPEN, OPEN, PIPE)


def upper_openings(site, side, broken):
    """Bands, doors with their frames, slots and downpipes of one wall of the upper storey."""
    key, hung = (site.name, side), lambda pair: tuple(site.rim - h for h in pair)
    cells = list(downpipes(site, side))
    cells += [cell for m in DOORS.get(key, ()) for cell in door_frame(site, key, m)]
    cells += [band(site, side, reach, hung(BAND_H)) for reach in bands(site, side, broken)]
    cells += [Cell(m - DOOR_WIDE / 2, m + DOOR_WIDE / 2, *hung(DOOR_H), DOOR) for m in DOORS.get(key, ())]
    if side in "NS":
        reach = [(m - SLOT_WIDE / 2, m + SLOT_WIDE / 2) for m in SLOTS[site.name]]
        cells += [Cell(a, b, *SLOT_H, glass("slot" if side == "N" else "cab slot", side, (a, b), SLOT_H)) for a, b in reach]
    if key == SHUT_PANEL[0]:
        cells.append(Cell(*SHUT_PANEL[1], *hung(SHUT_PANEL[2]), Look("apron_wall", PANEL_TONE)))
    return cells


def lower_openings(site, side):
    """Niches, doors and windows of one wall of the ground storey."""
    key = (site.name, side)
    cells = [Cell(a, b, -OPEN, site.rim - top, NICHE) for a, b, top in NICHES.get(key, ())]
    cells += [Cell(a, b, site.rim - foot_, site.rim - head, DARK) for a, b, foot_, head in NICHE_WINDOWS.get(key, ())]
    (foot_, head), windows = GROUND_WINDOWS.get(key, ((0, 0), ()))
    cells += [Cell(a, b, site.rim - foot_, site.rim - head, DARK) for a, b in windows]
    cells += [Cell(a, b, -OPEN, site.rim - top, DARK) for a, b, top in GROUND_DOORS.get(key, ())]
    if key == PALE_DOOR[0]:
        _, (a, b), top = PALE_DOOR
        cells += [Cell(a, b, -OPEN, site.rim - top, DARK), Cell(a + PALE_FRAME, b - PALE_FRAME, -OPEN, site.rim - top - PALE_FRAME, APRON_WALL)]
    if key == PALE_PANEL[0]:
        cells.append(Cell(*PALE_PANEL[1], *(site.rim - h for h in PALE_PANEL[2]), DOOR_FRAME))
    return cells


def bays(site, cells):
    """Where the tone along a long wall changes, moved to the edge of an opening where one is near: places, and the tone at each."""
    (start, end), edges = site.pier[0], sorted({x for c in cells for x in (c.start, c.end)})
    places = [start]
    for k in range(1, int((end - start) / BAY)):
        x = start + BAY * k
        near = min(edges, key=lambda e: abs(e - x), default=x)
        places.append(near if abs(near - x) < 0.6 else x)
    return [*places, end + 1], [BAY_TONES[k % len(BAY_TONES)] for k in range(len(places) + 1)]


class Walls:
    """The looks and openings of one concourse's walls, storey by storey, for the plan to ask."""

    def __init__(self, site, broken):
        self.upper, self.lower = {}, {}
        for side in "NSEW":
            above, below = upper_openings(site, side, broken), lower_openings(site, side)
            self.upper[side] = [*self._toned(site, above, side, None), *above]
            self.lower[side] = [*self._toned(site, below, side, site.rim - LEDGE_UNDER), *below]
        self.neck = {side: [*self._shaded(NECK_LEDGE), *lower_openings(site, side)] for side in "NSEW"}

    @staticmethod
    def _shaded(ledge, tone=lambda p: 1.0, reach=(-999.0, 999.0)):
        """A lower wall, darker toward the ledge over it: two rows, so that the darkening ends where it should."""
        dark = Look("apron_wall", lambda p: tone(p) * float(np.interp(p[2], (ledge - LEDGE_SHADE, ledge), (1.0, LEDGE_DARK))))
        return [Cell(*reach, -OPEN, ledge - LEDGE_SHADE, dark), Cell(*reach, ledge - LEDGE_SHADE, OPEN, dark)]

    def _toned(self, site, cells, side, ledge):
        """The plain wall behind the openings: bay by bay on the long walls."""
        if side in "EW":
            return self._shaded(ledge) if ledge else []
        places, tones = bays(site, cells)
        tone = lambda p: float(np.interp(p[0], places, tones))
        if ledge:
            return [cell for reach in pairwise(places) for cell in self._shaded(ledge, tone, reach)]
        return [Cell(*reach, -OPEN, OPEN, Look("apron_wall", tone)) for reach in pairwise(places)]


# ================================================================ roofs
class PierDeck:
    """How far a pier's deck lies under its rim, and the lines it bends along. It falls away behind the south and the east wall, so that the cab
    never sees it nearly edge-on through them, and climbs gently to a ridge between. Beyond that it falls to a trough and rises a little to the
    north rim, away from a pilot who looks along the north wall."""

    def __init__(self, site, broken):
        (self.west, east), (south, north) = site.pier
        self.rim, self.ridge, self.broken = site.rim, site.middle, "decks" in broken
        self.south, self.north, self.east = south + DECK_FROM, north - DECK_FROM, east - DECK_FROM
        self.east_fall = EAST_FALL + site.fall
        self.east_long = (DEEPEST - DECK_UNDER) / self.east_fall
        self.half = self.ridge - self.south - SOUTH_LONG
        self.trough = self.north - NORTH_LONG

    def under(self, u, v):
        south, east = v - self.south, max(self.east - u, 0.0)  # south runs on past the wall's line, where a bay or box opens
        if self.broken:  # as the lidar has it: up from right behind the rim
            return DEEPEST - CLIMB * min(south, max(self.north - v, 0.0), east)
        if south < SOUTH_LONG or east < self.east_long:  # where the two strips meet, the higher one counts: so they close without a step
            return DECK_UNDER + min(SOUTH_FALL * min(south, SOUTH_LONG), self.east_fall * min(east, self.east_long))
        beyond = east - self.east_long
        climbed = CLIMB * min(south - SOUTH_LONG, self.half, beyond)
        fallen = NORTH_FALL * max(0.0, min(v, self.trough) - self.ridge) - NORTH_RISE * max(0.0, v - self.trough)
        return DEEPEST - climbed + fallen * min(beyond / self.half, 1.0)

    def __call__(self, u, v):
        return self.rim - self.under(u, v)

    def lines(self):
        """From the ridge the deck bends along a hip to each strip's end, and along the ends of the strips."""
        strip, turn = self.south + SOUTH_LONG, self.east - self.east_long
        peak = turn - self.half
        return [((self.west + DECK_FROM, strip), (turn, strip)), ((self.east, self.south), (turn, strip)), ((turn, strip), (turn, self.north)),
                ((self.west, self.ridge), (turn, self.ridge)), ((turn, strip), (peak, self.ridge)), ((peak, self.ridge), (peak, self.north)),
                ((self.west + DECK_FROM, self.trough), (turn, self.trough))]  # fmt: skip


def pockets(site):
    """Bays and boxes of one concourse: side, u from and to, outer v, whether it stands on the ground."""
    for (name, key), (reach, out, grounded) in POCKETS.items():
        if name == site.name:
            yield "S" if out < site.middle else "N", reach, out, grounded


def pocket_roof(site, pocket, cells):
    """The roof of a bay or box: a rim on its three outer sides, and a deck that falls away from the cab like the pier's own strips."""
    side, (west, east), out, _ = pocket
    line = site.pier[1]["SN".index(side)]
    corners = [(west, line), (west, out), (east, out), (east, line)]
    if side == "S":
        deck = lambda _, v: site.rim - DECK_UNDER - SOUTH_FALL * max(v - out - DECK_FROM, 0.0)
    else:
        deck = lambda u, _: site.rim - DECK_UNDER - (EAST_FALL + site.fall) * max(east - DECK_FROM - u, 0.0)
    outline = rectangle((west, east), sorted((line, out)))
    return Roof("bays and boxes", outline, deck, roof_tone(site), rim=site.rim, rims=list(pairwise(corners)), cells=cells)


def roof_tone(site):
    """B's western part is creamier than all the rest."""
    return lambda centre: roofing("cream" if site is B and centre[0] < CREAM_ENDS else "links")


def rim_line(site, side):
    """The long edge of a pier, open where a bay or box goes out from it."""
    stops, line = [site.pier[0][0]], site.pier[1]["SN".index(side)]
    for found, reach, *_ in sorted(pockets(site), key=lambda pocket: pocket[1]):
        stops += reach if found == side else ()
    stops.append(site.pier[0][1])
    return [((a, line), (b, line)) for a, b in zip(stops[::2], stops[1::2])]


def pier_roof(site, cells, broken):
    (west, east), (south, north), (low, high) = *site.pier, site.neck
    rims = [*rim_line(site, "S"), ((east, south), (east, north)), *rim_line(site, "N"), ((west, south), (west, low)), ((west, high), (west, north))]
    deck = PierDeck(site, broken)
    tone_line = [((CREAM_ENDS, deck.south), (CREAM_ENDS, deck.north))] if site is B else []
    return Roof("pier", rectangle(*site.pier), deck, roof_tone(site), rim=site.rim, rims=rims, cells=cells, lines=[*deck.lines(), *tone_line])


def neck_roof(site, cells, broken):
    """A trough between two rims."""
    (low, high), east = site.neck, site.pier[0][0]
    west, rim, middle = (42.60, 8.80, (low + high) / 2) if "joint" in broken else (NECK_WEST, NECK_RIM, (low + high) / 2)
    deck = lambda _, v: rim - DECK_UNDER - SOUTH_FALL * max(min(v - low, high - v) - DECK_FROM, 0.0)
    rims = [((west, low), (east, low)), ((west, high), (east, high))]
    ridge = [((west, middle), (east, middle))]
    return Roof("neck", rectangle((west, east), site.neck), deck, roof_tone(site), rim=rim, rims=rims, cells=cells, lines=ridge)


def unit_roofs(site):
    """What stands on the pier's roof. Each top falls a little from the middle of the roof outward."""
    for u, v, top, tone in UNITS[site.name]:
        hung, way = top + site.sunk(sum(u) / 2), 1 if sum(v) / 2 < site.middle else -1
        slope = lambda _, y, v=v, hung=hung, way=way: hung + way * UNIT_FALL * ((y - v[0]) / (v[1] - v[0]) - 0.5)
        yield Roof("units", rectangle(u, v), slope, roofing(tone), walls=painted("roof_matt", ROOFS[tone]))


def gate_box(site, cells):
    u, v = GATE_BOX
    drop = site.sunk(sum(u) / 2)
    slope = lambda _, y: drop + float(np.interp(y, v, GATE_ROOF[::-1]))
    return Roof("gate box", rectangle(u, v), slope, painted("roof_matt", ROOFS["gate box"]), cells=cells)


# ================================================================ what is open below
def lower_outline(site):
    """The line of the ground storey's walls, which stand back under the ledge all round; at the link the neck keeps its full length."""
    (west, east), (south, north), (low, high) = *site.pier, site.neck
    grounded = {side: (reach, out) for side, reach, out, down in pockets(site) if down}
    corners = [(NECK_WEST, low), (west, low), (west, south)]
    if "S" in grounded:
        (a, b), out = grounded["S"]
        corners += [(a, south), (a, out), (b, out), (b, south)]
    corners += [(east, south), (east, north)]
    if "N" in grounded:
        (a, b), out = grounded["N"]
        corners += [(b, north), (b, out), (a, out), (a, north)]
    corners += [(west, north), (west, high), (NECK_WEST, high)]
    return [(NECK_WEST if u < NECK_WEST + 1 else round(u, PLACES), round(v, PLACES)) for u, v in inset(corners, LEDGE_DEEP)]


def zones(site, walls):
    """The passage through the neck, C's dark rooms, and the strip under the ledge, at one height on the neck and at another on the pier."""
    lower, west, (low, high) = lower_outline(site), site.pier[0][0], site.neck
    within = lambda outline: lambda p: inside(p, outline)
    passage = rectangle(PASSAGE_U, (low + LEDGE_DEEP, high - LEDGE_DEEP))
    yield Zone(within(passage), PASSAGE_HEAD, PASSAGE_WALL, PASSAGE_WALL, closed(passage))
    line = site.pier[1][1] - LEDGE_DEEP
    for u in ROOMS if site is C else ():
        room = rectangle(u, (line - ROOM_DEEP, line))
        yield Zone(within(room), site.rim - ROOM_HEAD, DARK, DARK, closed(room))
    step = [((west, low), (west, low + LEDGE_DEEP)), ((west, high - LEDGE_DEEP), (west, high))]
    yield Zone(lambda p: p[0] < west and not inside(p, lower), NECK_LEDGE, SOFFIT, APRON_WALL, step, lambda out, _: walls.neck[side_of(out)])
    pier = lambda out, _: walls.lower[side_of(out)]
    yield Zone(lambda p: not inside(p, lower), round(site.rim - LEDGE_UNDER, PLACES), SOFFIT, APRON_WALL, closed(lower)[:-1], pier)


def build_mass(site, broken):
    walls = Walls(site, broken)
    cells = lambda out, _: walls.upper[side_of(out)]
    roofs = [*unit_roofs(site), *(pocket_roof(site, pocket, cells) for pocket in pockets(site)), neck_roof(site, cells, broken)]
    roofs += [gate_box(site, cells)] if site is C else []
    mass = Plan(site, [*roofs, pier_roof(site, cells, broken)], list(zones(site, walls)))
    return mass.solid(), mass.shell.tally


# ================================================================ floors, canopies and posts
PAVED = painted("roof_matt", ROOFS["pavement"]), roofing("pavement"), DARK


def build_floors(site):
    """The passage's floor, highest in its middle, and the dark rooms', highest at their back."""
    (low, high), (west, east) = site.neck, (PASSAGE_U[0] - SINK, PASSAGE_U[1] + SINK)
    front, middle = LEDGE_DEEP + SINK, (low + high) / 2
    shell, deep = Shell("floors", site), foot(site)
    top = lambda u, v: site.drawn(u) + FLOOR + FLOOR_FALL * (1 - abs(v - middle) / (middle - low - front))
    lines = [low + front, middle, high - front]
    for a, b in pairwise(lines):
        shell.add([(u, v, top(u, v)) for u, v in rectangle((west, east), (a, b))], PAVED[1], UP)
    for v, out in ((lines[0], -1), (lines[-1], 1)):
        shell.add([(west, v, deep(west)), (east, v, deep(east)), (east, v, top(east, v)), (west, v, top(west, v))], PAVED[0], (0, out, 0))
    for u, out in ((west, -1), (east, 1)):
        shell.add([(u, lines[0], deep(u)), (u, lines[-1], deep(u)), *((u, v, top(u, v)) for v in lines[::-1])], PAVED[0], (out, 0, 0))
    shell.add([(u, v, deep(u)) for u, v in rectangle((west, east), (lines[0], lines[-1]))], DARK, DOWN)
    yield shell.solid()
    line = site.pier[1][1] - LEDGE_DEEP - SINK
    for u in ROOMS if site is C else ():
        rise = lambda a, v: site.drawn(a) + FLOOR + FLOOR_FALL * (line - v) / (ROOM_DEEP - SINK)
        outline = rectangle((u[0] - SINK, u[1] + SINK), (line - ROOM_DEEP, line))
        yield block("floors", site, outline, (foot(site), rise), PAVED)


def build_canopies(site):
    """A flat slab along each side of the neck, let into the wall over the passage, on two posts at its outer corners."""
    half = CANOPY_POST / 2
    for line, way in zip(site.neck, (-1, 1)):
        edge, back = line + way * CANOPY_OUT, line - way * (LEDGE_DEEP + SINK)
        top = lambda _, v, line=line, way=way: CANOPY_TOP[0] - (CANOPY_TOP[0] - CANOPY_TOP[1]) * way * (v - line) / CANOPY_OUT
        under = lambda u, v, top=top: top(u, v) - CANOPY_THICK
        yield block("canopies", site, rectangle(CANOPY_U, sorted((edge, back))), (under, top), (APRON_WALL, roofing("links"), SOFFIT))
        for u in (CANOPY_U[0] + half, CANOPY_U[1] - half):
            yield post("posts", site, (u, edge - way * half), CANOPY_POST, CANOPY_TOP[1] - CANOPY_THICK + 0.01)


def build_gate_posts(site):
    for middle in GATE_POSTS if site is C else ():
        yield post("posts", site, middle, GATE_POST, site.rim - LEDGE_UNDER)


def frame_drawn():
    """How much of each pixel of a strip is frame: the lowest and highest rows, and a bar of three columns between two panes."""
    wide = SHEET // PANES_DRAWN
    column = np.arange(SHEET) % wide
    covered = np.tile(np.interp(np.minimum(column, wide - 1 - column), (0, 1, 2), (1.0, 0.5, 0.0)), (STRIP_ROWS, 1))
    covered[:FRAME_ROWS] = covered[-FRAME_ROWS:] = 1.0
    return covered[:, :, None]


def rows_repeated():
    """Which row each row of the sheet shows. Between two strips that is the nearest one without the frame, or the small sizes of the picture
    turn too dark; only the two rows beside a strip repeat its edge."""
    edge = {name: FRAME_ROWS if name in FRAMED else 0 for name in LIGHTS}
    strips = np.concatenate([np.arange(foot_, foot_ + STRIP_ROWS) for foot_ in STRIP_FEET.values()])
    panes = np.concatenate([np.arange(foot_ + edge[name], foot_ + STRIP_ROWS - edge[name]) for name, foot_ in STRIP_FEET.items()])
    rows = np.arange(SHEET)
    in_strip, in_pane = (kept[np.abs(rows[:, None] - kept[None, :]).argmin(1)] for kept in (strips, panes))
    return np.where(np.abs(rows - in_strip) <= 2, in_strip, in_pane)


def draw_glass():
    """The glass sheet, colour and light at night: a strip for each kind of window, some panes long, that wraps along it. Every pane is
    darker and dimmer toward its foot. The bands' strips hold their bars and the frame's head and foot, which give no light."""
    rng, up = np.random.default_rng(692), (np.arange(STRIP_ROWS) + 0.5) / STRIP_ROWS
    colour, light, pane = np.zeros((SHEET, SHEET, 3)), np.zeros((SHEET, SHEET, 3)), np.arange(SHEET) * PANES_DRAWN // SHEET
    foot_, head, frame = rgb(SILL_DARK), rgb(HEAD_DARK), frame_drawn()
    for name, level_ in LIGHTS.items():
        rows = slice(STRIP_FEET[name], STRIP_FEET[name] + STRIP_ROWS)
        tones, dims = 1 + PANE_TONES * (rng.random(PANES_DRAWN) - 0.5), 1 - PANE_DIMS * rng.random(PANES_DRAWN)
        colour[rows] = (foot_ + (head - foot_) * up[:, None])[:, None, :] * tones[pane][None, :, None]
        light[rows] = level_ * (FALL + (1 - FALL) * up)[:, None, None] * dims[pane][None, :, None] * WARM
        if name in FRAMED:
            colour[rows] += (rgb(FRAME_DRAWN) - colour[rows]) * frame
            light[rows] *= 1 - frame
    shown = rows_repeated()
    return colour[shown], light[shown]


def make_materials(broken):
    much, (colour, light) = 2.0 if "light" in broken else 1.0, draw_glass()
    looks = {
        "apron_wall": {"glow": much * np.array(APRON_LIGHT)}, "passage_wall": {"glow": PASSAGE_LIGHT},
        "dark_glass": {"base": textures.image("glass", colour), "glow_image": textures.image("glass_light", to_srgb(much * light))},
        "roof_matt": {"glow": (0.05, 0.05, 0.05)} if "light" in broken else {},
    }  # fmt: skip
    return {
        name: textures.material(name, colour, rough, reflection=shine, tint=(tint,) * 3, **looks.get(name, {}))
        for name, (colour, rough, shine, tint) in MATERIALS.items()
    }


def build(broken):
    solids, parts = [], Counter()
    for site in SITES.values():
        mass, tally = build_mass(site, broken)
        parts += tally
        made = [mass]
        for solid in (solid for group in (build_floors, build_canopies, build_gate_posts) for solid in group(site)):
            parts[f"{site.name} {solid.name}"] += len(solid.triangles)
            made.append(solid)
        for solid in made:
            solid.points = [site.placed(p) for p in solid.points]
        solids += made
    print("PARTS, triangles", dict(parts.most_common()), "together", sum(parts.values()))
    return to_object("krno concourses", solids, make_materials(broken))


# ================================================================ measures: the brief's gates, on the file read back from disk
CAB, CAB_LOW = (1051.1, -720.4, 53.2), 52.2  # brief: the eye with flattening on, and its height with it off
RUNWAY = (498.0, 0.0, 6.0)  # brief, still 9
FOCAL = {60: 1663.0, 15: 7292.0}  # pixels, for a picture 1920 wide
DASH_STEP, DASH_LONG, WALL_STEP = 0.05, 0.2, 0.3  # metres; from one step to the next only a wall rises by more than the last
WAYS = {"S": (0, 1, 0), "N": (0, -1, 0), "E": (-1, 0, 0)}  # into each wall


def real_rim(site, u):
    """T of the brief."""
    return (8.70 - 0.0056 * (u - 78)) if site is B else (8.73 - 0.0051 * (u - 69))


def dash_stretch(step, away, tops, eye, skipped):
    """The longest stretch, in metres, of one line of sight on which a hidden face could show through the upright wall before it (look guide,
    section 5). away holds the distances from the eye, step apart, tops the heights met there, under 0 where there is nothing, and skipped
    marks the places whose own hiding does not count. What a roof's own edge hides is as pale as that roof and is left out."""
    raised_by = (tops - eye) / away
    front = np.maximum.accumulate(raised_by)
    first = np.minimum(np.searchsorted(front, raised_by), len(away) - 1)  # where the face stands that hides this one
    slope, behind, upright = np.diff(tops, append=tops[-1]) / step, away - away[first], np.diff(tops, prepend=tops[0]) > WALL_STEP
    angle, hidden = slope + (eye - tops) / away, (tops > 0) & (behind > 1.5 * step) & (np.abs(slope) < 0.5) & upright[first] & ~skipped[first]
    worst = 0.0
    for focal in FOCAL.values():
        run = 0
        for flag in hidden & (angle > 0) & (angle < away / (2 * focal * np.maximum(behind, step))):
            run = run + 1 if flag else 0
            worst = max(worst, run * step)
    return worst


class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe, self.parts = measure.Report(), measure.Probe(self.model), measure.shells(self.model)
        self.seen = measure.Look(self.model)
        self.pieces = [self.model.corners[p["triangles"]].reshape(-1, 3) - place(0, 0, 0) for p in self.parts]
        self.trees = [BVHTree.FromPolygons(q.tolist(), np.arange(len(q)).reshape(-1, 3).tolist()) for q in self.pieces]

    def met(self, start, way):
        """The first face a ray meets, in the brief's numbers: its place and its material, or for a door's paints what they paint."""
        hit = self.probe.hit(place(*start), way)
        return (hit[0] - place(0, 0, 0), self._painted(hit)) if hit else (np.full(3, -99.0), None)

    def _painted(self, hit):
        """Doors, frames and hoods are tones of two materials, so they are told by the vertex colour of the face."""
        tone = self.model.colours[hit[2]].mean(0)[:3]
        found = (name for name, look in DOOR_LOOKS.items() if look.material == hit[1] and np.abs(tone - look.tone).max() < 0.004)
        return next(found, hit[1])

    def down(self, u, v, start=30.0):
        return float(self.met((u, v, start), DOWN)[0][2])

    def level_ray(self, *where, **height):
        """What a level ray meets that comes from 40 m before a wall."""
        return self.met(*self.ray(*where, **height))

    @staticmethod
    def ray(site, side, along, under=None, h=None):
        """A level ray at a wall, so far under the rim or at a height: its start and its way."""
        (_, east), v = site.pier
        if side == "E":
            start = (east + 40, along, real_rim(site, east) - under)
        else:
            start = (along, v[0] - 40 if side == "S" else v[1] + 40, h if h is not None else real_rim(site, along) - under)
        return start, WAYS[side]

    def paint(self):
        self.report.at_most("1 vertex colours over 1", int((self.model.colours > 1 + 1e-6).sum()), 0)

    def extent(self):
        p = self.model.corners.reshape(-1, 3) - place(0, 0, 0)
        low, high = p.min(0), p.max(0)
        rows = ("u from", low[0], 42.40), ("u to", high[0], 207.30), ("v from", low[1], -122.50), ("v to", high[1], 139.65)
        for name, got, wanted in (*rows, ("lowest", low[2], -4.8), ("highest", high[2], 8.74)):
            self.report.near(f"2 {name}", got, wanted, 0.05)

    def rims_and_decks(self):
        south = {"B": -119.05 + 0.15, "C": 114.20 + 0.15}
        for name, rows in {"B": {80: 8.69, 140: 8.35, 200: 8.02}, "C": {75: 8.70, 140: 8.37, 200: 8.06}}.items():
            for u, h in rows.items():
                v = POCKETS["B", "S"][1] + 0.15 if (name, u) == ("B", 200) else south[name]  # the bay carries the rim there
                self.report.near(f"3 rim of {name} at u {u}", self.down(u, v), h, 0.05)
        for u, v in ((60, -111.35), (60, -103.35), (60, 114.55), (60, 129.85)):
            self.report.near(f"3 rim of the neck at {u}, {v}", self.down(u, v), 8.74, 0.05)
        decks = {(100, -107.4): 8.03, (140, -107.4): 7.81, (140, -114.05): 7.65, (140, -97): 7.71, (205.15, -107.4): 7.59, (60, -107.35): 8.11,
                 (100, 125.85): 8.03, (180, 125.85): 7.62, (140, 119.2): 7.66, (205.7, 125.85): 7.63, (55, 122.2): 7.80}  # fmt: skip
        for (u, v), h in decks.items():
            self.report.near(f"4 deck at {u}, {v}", self.down(u, v), h, 0.05)

    def dashes(self):
        """Walks the lines of sight from the cab over each concourse, one for every metre of its south, east and neck walls."""
        for site in SITES.values():
            (west, east), (south, north) = site.pier
            marks = [(u, south) for u in np.arange(west + 0.5, east, 1.0)] + [(east, v) for v in np.arange(south + 0.5, north, 1.0)]
            marks += [(u, site.neck[0]) for u in np.arange(PASSAGE_U[0], west, 1.0)]
            lines = [(self._along(site, mark, CAB[:2]), mark) for mark in marks]
            for eye in (CAB[2], CAB_LOW):
                worst, (u, v) = max((dash_stretch(DASH_STEP, *line[:2], eye, line[2]), mark) for line, mark in lines)
                name = f"5 longest stretch of {site.name} that could draw a dash through an outer wall, eye at {eye}"
                self.report.at_most(name + (f" (at {u:.1f}, {v:.1f})" if worst else ""), worst, DASH_LONG - 0.001)
                behind = max(dash_stretch(DASH_STEP, *line[:2], eye, ~line[2]) for line, _ in lines)
                self.report.note(f"5 the same through the units on the roof of {site.name}, eye at {eye}", round(behind, 2))
        north = [self._along(B, (u, B.pier[1][1]), RUNWAY[:2]) for u in np.arange(B.pier[0][0] + 0.5, 184.0, 1.0)]
        worst = max(dash_stretch(DASH_STEP, *line[:2], RUNWAY[2], line[2]) for line in north)
        self.report.at_most("5 longest stretch of B that could draw a dash through its north wall, seen from the runway", worst, DASH_LONG - 0.001)

    def _along(self, site, mark, start):
        """One line of sight: distances from its start, the heights met there, and which places are on a unit of the roof."""
        start = np.array(start)
        reach = math.dist(start, mark)
        away = np.arange(reach - 12, reach + 60, DASH_STEP)
        spots = start + np.outer(away, (np.array(mark) - start) / reach)
        tops = np.array([self.down(*spot, 12.0) for spot in spots])
        on = [np.logical_and.reduce([spots[:, k] > r[k][0] - 0.1, spots[:, k] < r[k][1] + 0.1]) for r in UNITS[site.name] for k in (0, 1)]
        return away, tops, (on[0] & on[1]) | (on[2] & on[3])

    def walls(self):
        """Every band, door and slot of the brief's tables at its place, and plain wall between them."""
        for (name, side), reaches in BANDS.items():
            for a, b in reaches:
                wide = (b - a) / panes_in((a, b))
                spots = [a + wide * (k + 0.5) for k in (0, panes_in((a, b)) // 2, panes_in((a, b)) - 1)]
                hits = [self.level_ray(SITES[name], side, x, 3.2) for x in spots]
                number = 6 if (name, side) == ("B", "S") else 7
                self.report.near(f"{number} band of {name} {side} at {a} to {b}", sum(m == "dark_glass" for _, m in hits), 3, 0)
                self.report.near(f"{number} how deep it lies", self._behind(SITES[name], side, hits[1][0]), REVEAL, 0.005)
                ends = [self.level_ray(SITES[name], side, x, 3.2)[1] for x in (a + 0.05, b - 0.05)]
                drawn = [self._pane_colour(SITES[name], side, spots[1], under) for under in (2.35, 4.10)]
                framed = sum(c is not None and measure.farthest(c, rgb(FRAME_DRAWN)) <= 3 for c in drawn)
                self.report.near(f"{number} its dark frame: two ends, head and foot", ends.count("dark_gap") + framed, 4, 0)
        for (name, side), middles in DOORS.items():
            for x in middles:
                hits = [self.level_ray(SITES[name], side, x + d, 3.2)[1] for d in (-0.6, 0, 0.6)]
                self.report.near(f"{6 if (name, side) == ('B', 'S') else 7} door of {name} {side} at {x}", hits.count("door"), 3, 0)
                beside = 0.725 if (name, side, x) == ("C", "N", 116.0) else 0.82  # there the window band cuts the frame off
                spots = (-0.82, 3.4), (beside, 3.4), (0, 2.28), (0, 4.70)
                frame = [self.level_ray(SITES[name], side, x + d, h)[1] for d, h in spots]
                self.report.near("7 its pale frame on all four sides", frame.count("door frame"), 4, 0)
        for name, middles in SLOTS.items():
            hits = [self.level_ray(SITES[name], side, x, h=5.5)[1] for x in middles for side in "NS"]
            self.report.near(f"7 slots of {name}", hits.count("dark_glass"), 2 * len(middles), 0)
        plain = {(6, "B", "S"): (90, 112, 127, 133, 141, 158, 182), (7, "C", "S"): (126, 140, 152, 165, 200)}
        for (number, name, side), places in plain.items():
            hits = [self.level_ray(SITES[name], side, u, 3.2)[1] for u in places]
            self.report.near(f"{number} plain wall of {name} {side} at u {places}", hits.count("apron_wall"), len(places), 0)

    def _pane_colour(self, *where):
        """The colour, in linear light, of the glass a level ray meets, or None where it meets something else."""
        start, way = self.ray(*where)
        hit = self.probe.hit(place(*start), way)
        return self.seen.base(hit) if hit and hit[1] == "dark_glass" else None

    def _in_pane(self, *where):
        """Whether a level ray meets a pane and not the frame or a bar drawn on the glass."""
        colour = self._pane_colour(*where)
        return colour is not None and measure.lightness(colour) > 11

    @staticmethod
    def _behind(site, side, p):
        """How far a place lies behind the face of a pier's wall."""
        (_, east), (south, north) = site.pier
        return {"S": p[1] - south, "N": north - p[1], "E": east - p[0]}[side]

    def ledges(self):
        places = {("B", "S"): (82, 106, 126, 160, 180), ("B", "N"): (82, 105, 135, 160, 200), ("C", "S"): (75, 100, 130, 165, 200),
                  ("C", "N"): (74, 100, 126, 165, 206)}  # fmt: skip
        for (name, side), us in places.items():
            backs = [self._behind(SITES[name], side, self.level_ray(SITES[name], side, u, 5.4)[0]) for u in us]
            fronts = [self._behind(SITES[name], side, self.level_ray(SITES[name], side, u, 5.0)[0]) for u in us]
            off = max(abs(b - f - LEDGE_DEEP) for b, f in zip(backs, fronts))
            self.report.at_most(f"8 ledge of {name} {side}, farthest from 0.30 m deep", off, 0.005)
        for site in SITES.values():
            for side, line in zip("SN", site.neck):
                deep = [abs(self.level_ray(site, side, 56.0, h=h)[0][1] - line) for h in (3.1, 3.5)]
                self.report.near(f"8 ledge of the neck of {site.name} {side}", deep[0] - deep[1], LEDGE_DEEP, 0.005)

    def passages(self):
        for site in SITES.values():
            low, high = site.neck
            blocked = self.met((46.5, low - 6, 2.0), (0, 1, 0))[1] is not None
            self.report.near(f"9 rays that meet something in the passage of {site.name}", int(blocked), 0, 0)
            for v in (low + 0.5, (low + high) / 2, high - 0.5):
                floor = self.down(46.5, v, 3.0) - site.drawn(46.5)
                self.report.near(f"9 floor of the passage of {site.name} over the ground at v {v:.1f}", floor, 0.20, 0.055)

    def joint(self):
        u = self.model.corners[:, :, 0].min() + ORIGIN_U
        self.report.near("10 the westernmost place", u, NECK_WEST, 0.005)
        for site in SITES.values():
            for v, start, way in ((site.neck[0], site.neck[0] - 9, (0, 1, 0)), (site.neck[1], site.neck[1] + 9, (0, -1, 0))):
                self.report.near(f"10 wall of the neck of {site.name} at u 42.5", self.met((42.5, start, 6.0), way)[0][1], v, 0.005)
                self.report.near(f"10 its rim at v {v}", self.down(42.5, v + 0.15 * way[1]), NECK_RIM, 0.005)
        other = glb.Glb(REPO / "scenery" / "KRNO" / "main-terminal.glb")
        middle = other.corners.mean(1)
        near = other.corners[(middle[:, 0] > 25 - ORIGIN_U) & (np.abs(middle[:, 1]) > 80)]
        ours = len(self.model.corners)
        both = SimpleNamespace(corners=np.concatenate([self.model.corners, near]))
        parts = [*self.parts, {"triangles": np.arange(ours, len(both.corners))}]
        pairs = [(t, j) for t, j in measure.flicker(both, parts) if (t < ours) != (j < len(self.parts))]
        self.report.near("10 face pairs closer than 0.02 m in one plane with the terminal", len(pairs), 0, 0)
        if pairs:
            self.report.note("where", [np.round(both.corners[t].mean(0) - place(0, 0, 0), 2).tolist() for t, _ in pairs[:10]])

    def counts(self):
        """The members of each family, counted along the walls and not at the places of the tables."""
        near, runs = self.report.near, lambda row, wanted: sum(b == wanted and a != wanted for a, b in pairwise([None, *row]))
        found = {}
        for name, site in SITES.items():
            for side in "NSE":
                reach = np.arange(*(site.pier[1] if side == "E" else site.pier[0]), 0.1) + 0.05
                row, heads, hoods = ([self.level_ray(site, side, x, under)[1] for x in reach] for under in (3.2, 2.25, 2.10))
                found[name, side] = self._bands(row), runs(row, "door"), runs(heads, "door frame"), runs(hoods, "door hood")
        for name, number, wanted in zip(("window bands", "gate doors", "door frames", "door hoods"), zip(*found.values()), (18, 16, 16, 16)):
            near(f"12 {name}", sum(number), wanted, 0)
        for key, (wide, doors, *_) in found.items():
            near(f"12 bands of {key[0]} {key[1]}", wide, len(BANDS.get(key, ())), 0)
            near(f"12 doors of {key[0]} {key[1]}", doors, len(DOORS.get(key, ())), 0)
        panes = [self._in_pane(SITES[n], side, x, 3.2) for n, side in BANDS for a, b in BANDS[n, side] for x in np.arange(a - 0.2, b + 0.2, 0.01)]
        near("12 panes in the window bands", runs(panes, True), sum(panes_in(reach) for rows in BANDS.values() for reach in rows), 0)
        necks = [[self.level_ray(s, side, u, h=5.5)[1] for u in np.arange(43, s.pier[0][0], 0.1)] for s in SITES.values() for side in "NS"]
        near("12 slots", sum(runs(row, "dark_glass") for row in necks), 20, 0)
        rooms = [self.level_ray(C, "N", sum(u) / 2, h=1.5) for u in ROOMS]
        deep = [137.5 - LEDGE_DEEP - p[1] for p, name in rooms if name == "dark_gap"]
        near("12 dark rooms 2 m deep", sum(abs(d - ROOM_DEEP) < 0.005 for d in deep), 2, 0)
        canopies = [self.down(47, line + way * 1.2) for s in SITES.values() for line, way in zip(s.neck, (-1, 1))]
        near("12 canopies", sum(abs(h - sum(CANOPY_TOP) / 2) < 0.01 for h in canopies), 4, 0)
        tops = [abs(self.down(sum(u) / 2, sum(v) / 2) - top) < 0.05 for rows in UNITS.values() for u, v, top, _ in rows]
        near("12 units on the roofs", sum(tops), 4, 0)
        near("12 gate box roof at the wall", self.down(182.4, 114.15), GATE_ROOF[0], 0.05)
        near("12 gate box roof at the edge", self.down(182.4, 110.25), GATE_ROOF[1], 0.05)

    @staticmethod
    def _bands(row):
        """How many dark stretches of a row of a wall hold glass: a band's bars do not part it."""
        dark = ["".join("g" if name == "dark_glass" else "." for name in part) for is_dark, part in
                groupby(row, key=lambda name: name in ("dark_glass", "dark_gap")) if is_dark]  # fmt: skip
        return sum("g" in part for part in dark)

    def touch(self, i, j):
        """Whether two pieces cross, or one has a corner within 1 mm of the other."""
        return bool(self.trees[i].overlap(self.trees[j])) or any(
            self.trees[b].find_nearest(Vector(p), 0.001)[0] for a, b in ((i, j), (j, i)) for p in self.pieces[a]
        )

    def standing(self):
        """That every piece hangs together with one that stands in the ground, within 1 mm, and that each canopy meets its wall."""
        held, front = set(), [i for i, q in enumerate(self.pieces) if q[:, 2].min() < -2]
        while front:
            i = front.pop()
            held.add(i)
            front += [j for j in range(len(self.pieces)) if j not in held and j not in front and self.touch(i, j)]
        loose = [np.round((q.min(0) + q.max(0)) / 2, 2).tolist() for i, q in enumerate(self.pieces) if i not in held]
        self.report.near(f"pieces that hang in the air: {loose[:8]}", len(loose), 0, 0)
        big = sorted(range(len(self.pieces)), key=lambda i: -len(self.pieces[i]))[:2]
        slabs = [i for i, q in enumerate(self.pieces) if q[:, 2].min() > 1]
        self.report.near("canopies that meet their wall", sum(any(self.touch(i, j) for j in big) for i in slabs), 4, 0)

    def night(self):
        named = {m["name"]: m for m in self.model.materials}
        for name in ("roof_matt", "dark_gap"):
            self.report.near(f"11 {name}: glow", max(named[name].get("emissiveFactor", (0, 0, 0))) + ("emissiveTexture" in named[name]), 0, 0)
        for name, wanted, whose in (("apron_wall", APRON_LIGHT, "the terminal's"), ("passage_wall", PASSAGE_LIGHT, "the brief's")):
            off = np.abs(np.subtract(named[name].get("emissiveFactor", (0, 0, 0)), wanted)).max()
            self.report.at_most(f"11 {name}: how far its glow lies from {whose}", off, 1e-4)
        dark = 0
        self.report.at_most("11 strongest channel anywhere on the glass sheet's light", float(max(p.max() for p in self._lights())), 0.44)
        for (name, side), reaches in BANDS.items():
            for a, b in reaches:
                wide, level_ = (b - a) / panes_in((a, b)), LIGHTS["north" if side == "N" else "cab"]
                rows = [[self._glow(SITES[name], side, a + wide * (k + 0.5), under) for k in range(panes_in((a, b)))] for under in (2.42, 4.03)]
                lit = [k for k, light in enumerate(rows[0]) if light > 0.01]
                dark += len(rows[0]) - len(lit)
                self.report.near(f"11 band of {name} {side} at {a}: its lit panes lie side by side", lit[-1] - lit[0] + 1, len(lit), 0)
                self.report.near("11 its light at the head", float(np.mean([rows[0][k] for k in lit])), 0.93 * level_, 0.07 * level_)
                self.report.near("11 its foot beside that", float(np.mean([rows[1][k] / rows[0][k] for k in lit])), FALL, 0.05)
        self.report.near("11 dark panes, all in B's northern band at 115.1", dark, 3, 0)
        for side, kind in (("N", "slot"), ("S", "cab slot")):
            slots = [self._glow(s, side, u, h=6.4) for s in SITES.values() for u in SLOTS[s.name]]
            self.report.near(f"11 light of the slots facing {side} at the head", float(np.mean(slots)), 0.93 * LIGHTS[kind], 0.07 * LIGHTS[kind])

    def _lights(self):
        """The pictures that hold light."""
        sources = [m["emissiveTexture"]["index"] for m in self.model.materials if "emissiveTexture" in m]
        return [self.seen.pictures[self.model.json["textures"][k]["source"]] for k in sources]

    def _glow(self, *where, **height):
        """The strongest channel of the light a wall gives off where a level ray meets it."""
        start, way = self.ray(*where, **height)
        return float(np.max(self.seen.glow(self.probe.hit(place(*start), way))))


def measure_manifest(report, path, out):
    """Installs the model into a copy of the airport's folder, then the other entries again, and compares the folders."""
    here, draft = REPO / "scenery" / "KRNO", out / "draft" / "KRNO"
    shutil.copytree(here, draft, dirs_exist_ok=True)
    manifest.install(draft, "KRNO", path, ENTRY)
    text = (draft / "manifest.json").read_text(encoding="utf-8")
    before, after = json.loads((here / "manifest.json").read_text(encoding="utf-8")), json.loads(text)
    others = [m for m in before["models"] if m["id"] != ENTRY["id"]]
    report.near("13 entries of other models lost or changed", sum(m not in after["models"] for m in others), 0, 0)
    report.near("13 entries of this model", sum(m == ENTRY for m in after["models"]), 1, 0)
    changed = [p.name for p in here.iterdir() if p.name not in ("manifest.json", MODEL) and p.read_bytes() != (draft / p.name).read_bytes()]
    report.near(f"13 other files whose bytes changed {changed}", len(changed), 0, 0)
    kept = after["version"] == before["version"] == "1.0.1" and all(after[key] == before[key] for key in ("removes", "cameraPosition"))
    report.near(f"13 version {after['version']}, removes and the camera's place kept", int(kept), 1, 0)
    for entry in others:
        manifest.install(draft, "KRNO", draft / entry["modelFile"], entry)
    report.near("13 the manifest is the same whoever installs last", int((draft / "manifest.json").read_text(encoding="utf-8") == text), 1, 0)


LEVELS_LEFT = (  # level faces hidden close behind a wall on purpose: material, and between which heights of the model
    ("passage_wall", 3.04, 3.06), ("roof_matt", 0.02, 0.40),  # the passages' ceilings and floors beside the necks' west ends, in the links
    ("roof_matt", 7.75, 7.90),  # C's deck where the lower neck begins, seen only from over the link, whose rim hides it
)  # fmt: skip


def measure_concourses(path, out):
    gates = Gates(path)
    report = gates.report
    measure.standard(report, gates.model, 40_000, megabytes=1.5, side=512, images=2, materials=5)
    for check in (gates.paint, gates.extent, gates.rims_and_decks, gates.dashes, gates.walls, gates.ledges, gates.passages, gates.joint,
                  gates.night, gates.counts, gates.standing):  # fmt: skip
        check()
    measure_manifest(report, path, out.parent)
    measure.hidden_levels(report, gates.model, LEVELS_LEFT)
    report.write(out)
    return report


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


NOON, MORNING = (bearing(180), 27), (bearing(130), 30)
FILM_SUN, NORTH_LIGHT = (bearing(125), 40), (bearing(330), 30)
LENS = {"exposure": -0.7}


def solved(turned, size, crop=None, times=1, **light):
    """A still from a solved photo, drawn so many times as large. turned is the eye, then yaw, pitch and roll, then the focal length."""
    eye, turn, focal = turned
    crop = crop and tuple(c * times for c in crop)
    return {**views.photo(place(*eye), *turn, focal * times, tuple(s * times for s in size), crop), **LENS, **light}


def near(eye, target, light=NOON, view=60, size=(1600, 1000)):
    return {"eye": place(*eye), "target": place(*target), "view": view, "size": size, "light": light, **LENS}


def plan(v):
    return {"eye": place(125, v, 400), "yaw": 90, "pitch": -90, "flat": 180, "size": (1800, 600), "light": (bearing(150), 60), **LENS}


FILM, PHOTO, OVERCAST = (1920, 1080), (4032, 3024), {"overcast": True, "exposure": 0}
LIVE = (-339.9, 1722.3, 104.6)
VIEWS = {  # brief, "Stills"
    "01_cab_60": near(CAB, (120, 0, 3), NOON, 60, FILM),
    "01_cab_15_b": near(CAB, (130, -107, 4), NOON, 15, FILM),
    "01_cab_15_c": near(CAB, (130, 126, 4), NOON, 15, FILM),
    "02_photo_b_south": solved(((-30.8, -306.5, 15.8), (58.17, 0.48, 0.92), 3049), PHOTO, (1850, 1580, 3250, 1760), **OVERCAST),
    "03_film_621": solved(((496.1, 73.0, 6.4), (177.30, -8.03, -2.80), 1562), FILM, (640, 250, 1300, 400), 3, light=FILM_SUN),
    "04_film_623": solved(((498.2, -77.5, 5.4), (177.15, -8.36, -2.32), 1562), FILM, (600, 250, 1340, 410), 3, light=FILM_SUN),
    "05_live_whole": solved((LIVE, (-73.74, -2.96, -0.39), 13053), FILM, **OVERCAST),
    "06_live_east": solved((LIVE, (-71.38, -3.13, -0.33), 49814), FILM, **OVERCAST),
    "07_live_middle": solved((LIVE, (-73.55, -3.22, -0.40), 35068), FILM, **OVERCAST),
    "09_runway": near((498, 0, 6), (130, 0, 4), MORNING, 40, FILM),
    "09_north": near((130, 1130, 40), (130, 126, 5), NORTH_LIGHT, 15, FILM),
    "10_plan_b": plan(-107),
    "10_plan_c": plan(126),
    "c_bay_box": near((165, -150, 10), (146, -119, 6), MORNING, 50),
    "c_south_bay": near((222, -140, 14), (204, -119, 5), MORNING, 50),
    "c_north_bay": near((206, -72, 14), (189, -95, 6), NORTH_LIGHT, 50),
    "c_neck_b_south": near((66, -132, 9), (56, -111, 4), MORNING, 65),
    "c_neck_c_north": near((66, 152, 9), (56, 130, 4), NORTH_LIGHT, 65),
    "c_neck_pier_b": near((92, -92, 22), (76, -108, 8), MORNING, 55),
    "c_passage": near((56, 98, 2.4), (47, 114, 2.2), MORNING, 60),
    "c_gate_box": near((196, 96, 6), (183, 114, 4.5), MORNING, 50),
    "c_gate_box_below": near((190, 104, 1.6), (182, 114, 3.2), MORNING, 65),
    "c_rooms": near((166, 158, 3), (162, 137, 2.2), NORTH_LIGHT, 60),
    "c_box_north": near((160, 154, 5), (149, 138, 5), NORTH_LIGHT, 45),
    "c_east_c": near((226, 108, 12), (205, 122, 6), MORNING, 50),
    "c_roof_se_b": near((216, -130, 18), (196, -110, 8), MORNING, 55),
    "c_units_c": near((128, 104, 16), (135, 121, 8), MORNING, 60),
    "c_reveal": near((112, -126, 5), (117, -119, 5.4), MORNING, 50),
    "c_joint_b": near((75, -80, 14), (42, -107, 6), MORNING),
    "c_joint_c": near((75, 95, 14), (42, 122, 6), MORNING),
    "c_joint_c_north": near((58, 146, 11), (42, 130, 6), NORTH_LIGHT, 55),
    "c_joint_b_top": near((52, -118, 16), (42, -108, 8.6), MORNING, 55),
}  # fmt: skip


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
    views.load(REPO / "scenery" / "KRNO" / "main-terminal.glb")
    lie = views.ground(height=0.16 - APRON)
    lie.rotation_euler = (math.atan(0.0012), 0, 0)  # the drawn ground climbs along v (main_terminal.py)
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
        glb.slim(path, tuple(name for name in MATERIALS if name != "dark_glass"))
    report = measure_concourses(path, out / "concourses_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if wanted.install:
        if report.failed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        manifest.install(wanted.install, "KRNO", path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
