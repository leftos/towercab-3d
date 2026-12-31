"""KSTS Vine Jet hangar: a wide cream hall under a very low gable, six door leaves in steps, a dark ribbed wing with a shop front toward the road.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    scripts/scenery/blender-job.ps1 scripts/scenery/ksts/vine_jet_hangar.py --out .tmp/scenery/ksts-vine-jet

    --out DIR      where the GLB, vine_jet_hangar_measures.json and any stills go
    --views a,b    also render these stills, or "all"
    --no-build     measure and render the GLB already in --out
    --draft        end well though a measure fails, so that a builder sends the files back
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --break X      build it wrong on purpose, to see a gate fail (BREAKS has the names)

How it is put together: the hall, each wing, the shed and the flat link behind it are closed shapes. The door is part of the hall's own
skin: its front turns in at the jambs, along the head and over the floor to the leaves, so nothing lies hidden there. Where a lower roof
meets a higher wall it runs 0.03 m into it and dives. Awnings, lamps, solar rows and posts are closed shapes that end inside the hall or
the ground. Windows, glass, doors, skylights and downpipes are flush cells of the walls and roofs.

Three images, all computed: the upright ribs as relief, and a sheet of fifteen panes of the shop front with their frames, by day and by night.

Axes: metres, Z up. u is +X, along bearing 89.6 from the apron front to the back; v is +Y, toward the road. Height 0 is the apron.

Sources: sizes are from docs/modelling/briefs/ksts-hangars.md, "Vine Jet hangar". L is lidar, N an aerial photo, M a photo with a solved
camera, F estimated from a photo, S chosen by the brief because no source shows it. "Chosen" is chosen here.
"""

import argparse
import math
import sys
from collections.abc import Callable
from itertools import pairwise
from pathlib import Path
from typing import NamedTuple

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, Solid, ground_shade, inside, normalised, to_object

AXIS = 89.6  # bearing of +u (L)
MODEL, VERSION = "vine-jet-hangar.glb", "1.2.1"
ENTRY = {
    "id": "vine-jet-hangar", "modelFile": MODEL, "scale": 1,
    "position": {"lat": 38.5094325, "lon": -122.8047609, "height": 0, "rotation": AXIS}, "replaces": ["way/611738441"],
}  # fmt: skip
SKIRT = -5.0

# ---------------------------------------------------------------- hall
RIDGE_V, RIDGE, PITCH = -0.4, 14.24, 0.1646  # L
ROOF_U, ROOF_V = (-22.6, 23.8), (-23.7, 22.9)  # L
FRONT, BACK, NORTH, SOUTH = -22.3, 23.48, 22.4, -23.45  # walls (L)
TRIM, RISE = 0.30, 0.05  # upright roof edge (M); a soffit climbs this much to the wall
DOOR_V, HEAD, HEAD_RISE = (14.9, -21.7), 8.55, 0.10  # M; the head's underside climbs to the farthest leaf
LEAVES = (-21.75, -21.33, -20.90, -20.45, -19.98, -19.5)  # faces from the north (L; the last from one return)
LEAF = (DOOR_V[0] - DOOR_V[1]) / len(LEAVES)  # 6.1 m each
LEAF_LINE, LAST_GAP = 0.08, 0.12  # dark line down the southern edge of each leaf, and the darker one beside the southern jamb (M, two frames)
HEAD_TONES, HEAD_REACH = (0.80, 0.60), (0.65, 1.5)  # soft shade under the head, on the nearest and the farthest leaf, and how far it reaches down
FLOOR, FLOOR_EDGE = (0.30, 0.25), -22.45  # height at the farthest leaf and at its front (S)
PIPES, PIPE, PIPE_CORNER = (9.1, -8.2), 0.12, 0.15  # and one this far from both corners (M on the north wall, S on the south)
WINDOW, WINDOW_H, WINDOW_BAR = 1.76, (8.22, 9.05), 0.08  # M; the pale upright between its two lights chosen
NORTH_WINDOWS = (-12.4, -5.9, 0.6, 7.1, 13.6)  # M
NORTH_AWNINGS, SOUTH_AWNINGS = (-12.35, -5.9, 0.4, 6.8, 13.25), (-12.0, -6.0, 1.0, 7.0, 14.0)  # L; the north ones cut again (run 1)
BACK_AWNINGS = (-16.9, -9.2, 9.1, 16.2)  # L; the windows under the awnings of south and back wall I
AWNING_ROWS = {"north": NORTH_AWNINGS, "south": SOUTH_AWNINGS, "back": BACK_AWNINGS}
AWNING, AWNING_H, AWNING_FALL = 3.25, (9.03, 9.38), 0.05  # width: returns 3.2 to 3.5 m apart, two photos 3.1 and 3.2 (run 1)
AWNING_FRONTS = {"north": 23.65, "south": -24.45, "back": 24.65}  # L, of the lip
AWNING_LIP, AWNING_BACK, AWNING_IN = 0.06, 0.20, 0.10  # the lip's thickness; the box ends this far behind its front (L, M) and its ends (M)
LAMP, LAMP_LENS = (0.6, 0.25, 0.2), (0.4, 0.15)  # wide, deep, high; the lens lies on the lower front edge, at 45 degrees (M; lens S)
FRONT_LAMPS, NORTH_LAMP = ((9.25, 9.65), (-10.0, 9.65)), (-12.4, 5.4)  # M; those of the front in three photos, within 0.15 m (run 1)
SKYLIGHT, SKYLIGHTS = (0.9, 2.6), ((-10.9, 17.0), (4.7, 17.0), (19.5, 17.0), (-2.3, 5.4), (12.4, 5.4))  # u, metres from the ridge (N)
PANEL, PANEL_OVER = 1.6, (0.35, 0.45)  # along the slope; over the roof at the lower and the upper edge (L)
SOLAR = {  # v of a row's middle: from and to along u (N)
    -4.0: ((-18.1, -4.9), (-1.6, 11.6), (13.5, 18.5)), -7.7: ((-18.1, -4.9), (-1.6, 11.6), (13.5, 18.5)),
    -10.5: ((-18.1, 18.5),), -12.9: ((-18.1, -7.0), (-5.7, 18.5)),
    -16.9: ((-18.1, -12.2), (-8.6, 3.4), (6.4, 18.5)), -20.6: ((-18.1, 18.5),),
}  # fmt: skip
RUN_IN, DIVE = 0.03, 0.10  # a shape ends this far inside the wall it meets; a roof falls by this much on that stretch (brief; fall chosen)

# ---------------------------------------------------------------- north wing
WING_AT, WING_FALL = (23.0, 7.31), 0.1253  # L
WING_U, WING_V, WING_EDGE = (2.05, 22.2), 50.2, (49.5, 3.96)  # L; from here on the roof falls less, to this height at its north edge
WEST_U, WEST_V = -5.4, 30.05  # its west part, L
BAND_FOOT, BAND_FOOT_V = 2.95, 49.95  # M west, L east
WEST_FOOT, WEST_FOOT_V = 5.47, 29.65  # M
STRIP, CORNER_STRIP, FOOT_LINE = 0.15, 0.17, 0.05  # plain strips under the roof and down both sides of a leaning edge; pale line on the west (M)
SMOOTH_FROM = 0.75  # u: from here on west the west part's upper storey is smooth (M: the walk at 236 s)
WING_WALLS, WEST_WALLS = (2.30, 21.9, 48.75), (-5.3, 29.4)  # west, east, north (M, L east); west part's west and north (M)
SET_BACK, SET_BACK_V = 0.30, (38.2, 40.75)  # a piece of ribbed wall behind the glass (M)
GLASS_HEAD, GLASS_ROWS, GLASS_FOOT = 2.80, (0.53, 1.83), -0.45  # M
CORNER_BAYS = (48.75, 47.3, 46.0, 44.65, 43.3, 42.0, 40.75)  # M
SMALL_BAYS, SMALL_ROWS = ((38.2, 37.1, 35.9), (33.3, 32.15, 30.97, 29.8, 28.6, 27.4)), (0.15, 0.85, 2.10)  # M; the second group's uprights run 1
NORTH_BAYS, NORTH_DOORS, DOOR_BAR = 18, (2, 15), 2.10  # M: ten bays of 1.08 m in the walk at 300 s (run 1); doors in the third from either end (F)
EAST_GLASS_END, EAST_BAYS = 41.9, 5  # F
UPPER_H, UPPER_BAR = (4.47, 5.35), 0.05  # M; pale frame all round, its width F (run 1)
UPPER_NORTH, UPPER_WEST = ((-0.4, -2.45, -4.55), 1.0), (25.0, 26.65)  # M; the north ones have one light, the west one two (run 1)
# Under the west part the ground floor stands back behind its upper storey, open to the north and the west (L: returns from the ground in to
# v 27.2; M: the walk at 236 and 252 s; run 1).
RECESS_V, RECESS_BAYS, RECESS_DOOR = 27.4, (2.30, 1.0, 0.0, -1.2), 1  # its wall; uprights from the corner, good to 0.3 m; the bay with the door
RECESS_FLOOR, CEILING_RISE = (0.30, 0.25), 0.05  # height at the wall and at the open side; the ceiling climbs this much a metre (chosen)
WEST_POST = 29.0  # v of the pale post at the west part's corner, on its west wall (M: the walk at 236, 252 and 262 s; below h 3.8 F)
POST, POST_OUT = 0.12, (0.06, 0.15)  # square; its middle before the glass of the side and of the road front (M, run 1: 14 px at 13 m)

# ---------------------------------------------------------------- south wing, shed and link
SOUTH_AT, SOUTH_FALL = (-23.7, 5.22), 0.1706  # L
SOUTH_U, SOUTH_V, SOUTH_OVER, SOUTH_TRIM = (-4.4, 23.0), -31.3, 0.3, 0.25  # L; the rest S
SOUTH_DOORS, SOUTH_DOOR = (0.0, 9.0, 18.0), (1.0, 2.1)  # S
SHED_U, SHED_V, SHED_RIDGE_V, SHED = (-32.3, -25.0), (14.9, 22.05), 18.45, (4.37, 3.41)  # L
SHED_OVER, SHED_TRIM = (0.03, 0.15), 0.12  # over the gables and the eaves (M; the gables run 1); the edge's height F
SHED_LINES, SHED_PITCH, SHED_LINE = 24, 0.308, 0.07  # dark lines from ridge to eave: how many, how far apart, how wide (M, two frames of the walk)
SHED_LINE_FROM = -32.192  # u of the middle of the first
ROLLER_V, ROLLER_HEAD = (17.0, 20.2), 3.1  # M
LINK_V, LINK = (15.2, 21.3), 2.57  # L

# ---------------------------------------------------------------- paints: colour, roughness, reflection (brief, "Materials")
# Set by stills of the app: a lighter cream or grey passes its range in full sun, a darker foot of the glass falls under it in shade, and a
# cream with more colour passes the look guide's chroma of 7 at night.
MATERIALS = {
    "cream_ribbed": ("#CBC7B9", 0.55, 1), "cream_plain": ("#CBC7B9", 0.60, 1), "trim_white": ("#DCDDDA", 0.60, 1),
    "roof_white": ("#DCDDDA", 0.90, 1), "roof_grey": ("#B4B9BC", 0.90, 1), "grey_ribbed": ("#777A82", 0.55, 1),
    "grey_plain": ("#868A92", 0.60, 1), "shop_glass": ("#2A3338", 0.12, 2), "hangar_glass": ("#161C20", 0.15, 0.35),
    "solar": ("#3A414B", 0.85, 1), "door_lamp": ("#D9DAD8", 0.40, 1),
}  # fmt: skip
RIBBED_MATERIALS, IMAGE = ("cream_ribbed", "grey_ribbed"), 512
RIBS, RIB_TILE, RIB_SLOPE = 16, 4.93, 0.25  # metres for sixteen (M); steepest slope of the relief (brief)
# The sheet of the shop glass: five bays side by side, three panes high. A pane is stretched over its place on the wall, so its frame is
# drawn for a middling one and comes out 0.06 to 0.085 m wide.
SHEET_BAYS, SHEET_BAY, SHEET_ROWS = 5, 1.2, (0.84, 1.28, 0.84)
FRAME, FRAME_TONE, GLASS_TONES = 0.07, "#C3C7CA", ("#1E262B", "#2A3338")  # frames as pale as the posts by day (M, the walk at 280 and 300 s)
PANE_SPREAD = (0.90, 1.12)  # 3 L* from the darkest pane to the lightest (brief)
PANE_ORDER = (0, 3, 1, 4, 2, 0, 4, 1, 3, 2, 4, 0, 3, 1, 2, 3, 0, 2, 4, 1)  # which bay of the sheet the bays of a wall show, one after another
SHOP_GLOW, FOOT_GLOW, LAMP_GLOW = (0.35, 0.29, 0.22), 0.65, (0.66, 0.70, 0.80)  # S
DIM_PANES = ((1, 3), (1, 3), (1, 3))  # bays of the sheet that are lit at half over their whole height; the recess shows no others
UP, DOWN = (0, 0, 1), (0, 0, -1)
BREAKS = ("leaves", "foot", "floor", "glow")


class Look(NamedTuple):
    """What a face is painted with: a material and a tone or tint its colour is multiplied by; for glass a point's place on the sheet; for a face
    that darkens toward an edge, by how much at a point."""

    material: str
    tone: float | np.ndarray = 1.0
    place: Callable | None = None
    shade: Callable = lambda p: 1.0


RIBBED, PLAIN, WHITE = Look("cream_ribbed"), Look("cream_plain"), Look("trim_white")
LEAF_LOOK, LAST_LINE = Look("cream_ribbed", 0.93), Look("cream_plain", 0.25)  # M: 0.90 and 0.96 of the wall over the door, in two frames
STEP, SOFFIT = Look("cream_plain", 0.55), Look("cream_plain", 0.80)
UNDER_HEAD = Look("trim_white", np.array((1.0, 0.97, 0.88)))  # M: 0.94 of the wall's light over it, lit from below by the pale apron; a paler cream
ROOF, SKY = Look("roof_white"), Look("roof_white", 0.70)
SHED_LINE_LOOK = Look("roof_white", 0.72)  # M: 7 to 10 L* under the sheet between them; not the skylights' tone, which GV8 counts them by
FLOOR_TOP, FLOOR_FRONT = Look("roof_white", 0.16), Look("roof_white", 0.55)  # M: no dark line shows under the door in the film of June 2026
WING_ROOF, BAND, BAND_STRIP, GREY = Look("roof_grey"), Look("grey_ribbed"), Look("grey_plain"), Look("grey_plain", 0.85)
WING_SOFFIT = Look("grey_plain", 0.80)  # as the hall's soffits (chosen)
AWNING_LOOK = Look("grey_plain", 0.55)  # M: 0.21, 0.25 and 0.26 of the light of the wall beside it, in three frames of the walk
LAMP_LOOK = Look("grey_plain", 0.15)  # M: nearly black in two frames, 0.02 to 0.05 of the light of the wall beside it
SHED_CORNER = Look("grey_plain", 0.20)  # M: 0.05 and up to 0.4 of the wall beside it, in two frames
FOOT_LOOK = Look("trim_white", 0.80)  # M: 0.023 m at 4.5 times the band's light, spread over the line's width
PANE, SOLAR_LOOK, LENS = Look("hangar_glass"), Look("solar"), Look("door_lamp", 0.35)


def draw_ribs():
    """The metal sheets as relief alone: one high rib in each 0.308 m and two low ones in the pan between (M: the walk at 300 s).

    Slopes up and down cancel in each rib, and sixteen halve evenly with the image, so that it averages to flat when shrunk."""
    wide = IMAGE // RIBS
    slope = np.zeros(wide)
    for start, run, flat, steep in ((2, 4, 3, 1.0), (16, 2, 2, 0.5), (25, 2, 2, 0.5)):  # texels: where a rib begins, its sides, its back
        slope[start : start + run] = steep
        slope[start + run + flat : start + 2 * run + flat] = -steep
    relief = np.cumsum(np.tile(slope, RIBS)) * RIB_SLOPE * RIB_TILE / IMAGE
    return textures.normal_map(np.tile(relief, (IMAGE, 1)), RIB_TILE, RIB_TILE)


def draw_panes():
    """Fifteen panes with their frames, from a dark foot to a lighter head: colour, and light at night."""
    rows, middle = len(SHEET_ROWS), (np.arange(IMAGE) + 0.5) / IMAGE
    up = np.interp(middle, np.arange(rows + 1) / rows, np.cumsum((0, *SHEET_ROWS)) / sum(SHEET_ROWS))[:, None, None]
    bay, row = (middle * SHEET_BAYS).astype(int), (middle * rows).astype(int)
    tones = np.random.default_rng(1).permutation(np.linspace(*PANE_SPREAD, SHEET_BAYS * rows)).reshape(rows, SHEET_BAYS)[row][:, bay, None]
    foot, head = (textures.to_linear(textures.rgb(c)) for c in GLASS_TONES)
    colour = textures.to_srgb((foot * (1 - up) + head * up) * tones)
    level = np.array([[0.5 if k in dim else 1.0 for k in range(SHEET_BAYS)] for dim in DIM_PANES])[row][:, bay, None]
    light = np.array(SHOP_GLOW) * (FOOT_GLOW + (1 - FOOT_GLOW) * up) * level

    def bars(count, metres):
        half = [FRAME / 2 * IMAGE / count / m for m in metres]
        return np.max([textures.line(IMAGE, IMAGE * k / count, min(half[k], half[k - 1]) - 0.5, 1.0) for k in range(count)], axis=0)

    frame = np.maximum(bars(SHEET_BAYS, [SHEET_BAY] * SHEET_BAYS)[None, :], bars(rows, SHEET_ROWS)[:, None])
    return textures.blend(colour, textures.rgb(FRAME_TONE), frame), textures.to_srgb(light * (1 - frame[..., None]))


def make_materials():
    ribs = textures.image("rib_relief", draw_ribs(), data=True)
    panes, light = draw_panes()
    more = {name: {"normal": ribs} for name in RIBBED_MATERIALS}
    more["shop_glass"] = {"base": textures.image("shop_glass_colour", panes), "glow_image": textures.image("shop_glass_light", light)}
    more["door_lamp"] = {"glow": LAMP_GLOW}
    # The shop glass has its colour in the image alone: a colour beside it would multiply it once more.
    return {
        name: textures.material(name, "#FFFFFF" if name == "shop_glass" else tone, rough, reflection=shine, **more.get(name, {}))
        for name, (tone, rough, shine) in MATERIALS.items()
    }


def on_ribs(out):
    """The place of a point on the relief, for a face that looks this way: ribs stand upright on walls, whichever way they run."""
    if abs(out[2]) > 0.7:
        return lambda p: (p[0] / RIB_TILE, p[1] / RIB_TILE)
    axis = 0 if abs(out[1]) > abs(out[0]) else 1
    return lambda p: (p[axis] / RIB_TILE, p[2] / RIB_TILE)


# ================================================================ faces (as in KMRY's old terminal, on level ground)
def split(ring, off):
    """The parts of a face on both sides of a line. off is how far each of its corners lies beyond it."""
    parts = []
    for side in (-1, 1):
        kept = []
        for a, b, da, db in zip(ring, [*ring[1:], ring[0]], off, [*off[1:], off[0]]):
            if da * side >= 0:
                kept.append(a)
            if da * db < 0:
                kept.append(np.round(a + (b - a) * da / (da - db), 5))
        parts.append(kept)
    return parts


class Shell:
    """One closed shape made of flat faces. Faces need not share all their corners: every edge is given those that lie on it."""

    def __init__(self, name):
        self.name, self.faces = name, []

    def add(self, corners, look, out, holes=()):
        """out is a rough outward direction. holes are outlines left open."""
        ring = [np.round(np.asarray(p, float), 5) for p in corners]
        holes, out = [[np.round(np.asarray(p, float), 5) for p in hole] for hole in holes], np.asarray(out, float)
        rings = [ring]
        for row in GROUND_ROWS if self._shaded(look, out) and not holes else ():  # for the darkening at the ground
            rings = [part for r in rings for part in self._cut(r, [p[2] - row for p in r])]
        self.faces += [(r, look, out, holes) for r in rings]

    @staticmethod
    def _shaded(look, out):
        return abs(out[2]) < 0.3 and look.material != "shop_glass"

    @staticmethod
    def _cut(ring, off):
        """Cuts a face along a line, but for a sliver under 0.06 m."""
        return split(ring, off) if min(off) < -0.06 and max(off) > 0.06 else [ring]

    @staticmethod
    def _noded(ring, nodes):
        found = []
        for a, b in zip(ring, [*ring[1:], ring[0]]):
            long = np.linalg.norm(b - a)
            if long < 1e-4:
                continue
            along = (nodes - a) @ (b - a) / long
            off = np.linalg.norm(nodes - a - np.outer(along, (b - a) / long), axis=1)
            on = np.flatnonzero((off < 3e-5) & (along > 1e-4) & (along < long - 1e-4))
            found += [a, *(nodes[i] for i in on[np.argsort(along[on])])]
        return found

    def _triangles(self, rings, out):
        """The triangles that fill a face inside its first ring and outside the others."""
        flat = [i for i in range(3) if i != int(np.argmax(np.abs(out)))]
        points, edges = [], []
        for r in rings:
            edges += [(len(points) + i, len(points) + (i + 1) % len(r)) for i in range(len(r))]
            points += r
        outline, *holes = [[p[flat] for p in r] for r in rings]
        _, _, faces, came, *_ = delaunay_2d_cdt([tuple(p[flat]) for p in points], edges, [], 0, 1e-7)
        for face in faces:
            if any(not came[i] for i in face):
                raise ValueError(f"{self.name}: a face crosses itself: {np.round(rings[0], 2).tolist()}")
            corner = [points[came[i][0]] for i in face]
            middle = np.mean([p[flat] for p in corner], axis=0)
            if inside(middle, outline) and not any(inside(middle, hole) for hole in holes):
                yield corner

    def solid(self):
        made = Solid(self.name)
        nodes = np.unique(np.array([p for ring, _, _, holes in self.faces for r in (ring, *holes) for p in r]), axis=0)
        for ring, look, out, holes in self.faces:
            kept = list(self._triangles([self._noded(r, nodes) for r in (ring, *holes)], out))
            # All triangles come wound one way. The largest one tells which way that is, and the face's normal: a sliver's own is noise.
            normal = max((np.cross(b - a, c - a) for a, b, c in kept), key=np.linalg.norm)
            turned, normal = normal @ out < 0, normalised(normal * np.sign(normal @ out))
            shaded, place = self._shaded(look, out), on_ribs(out) if look.material in RIBBED_MATERIALS else look.place
            for corner in kept:
                corner = corner[::-1] if turned else corner
                tones = [look.tone * look.shade(p) * (ground_shade(p[2]) if shaded else 1.0) for p in corner]
                made.face(corner, look.material, [place(p) for p in corner] if place else None, [normal] * 3, tones)
        return made


def wall(shell, ends, heights, out, *, base, cells=()):
    """An upright wall between two points seen from above, with flush cells (from, to, foot, head, look) in it; the last one wins.

    heights are its foot and head, each one height or one for either end. from and to count along u or v, whichever way the wall runs."""
    a, b, low, high = _ordered(ends, heights)
    axis = _axis(a, b)
    span = (a[axis], b[axis])
    line = lambda pair: lambda x: float(np.interp(x, span, pair))
    cells = [c for c in cells if c[0] < span[1] - 1e-6 and c[1] > span[0] + 1e-6]
    cuts = [span[0], *_between([x for c in cells for x in c[:2]], *span), span[1]]
    rows = _between([h for c in cells for h in c[2:4]], max(low), min(high))
    levels = [line(low), *((lambda x, h=h: h) for h in rows), line(high)]
    for run, start, end in _stretches(cuts, levels, cells):
        _pane(shell, (a, b, axis), run, (levels[start], levels[end]), (out, cells, base))


def _axis(a, b):
    """Whether a wall between two points runs along u, 0, or along v, 1."""
    return 0 if abs(b[0] - a[0]) > abs(b[1] - a[1]) else 1


def _ordered(ends, heights):
    """A wall's two ends in the order of the axis it runs along, and its foot and its head at both."""
    a, b = (np.asarray(p, float) for p in ends)
    low, high = ((h, h) if np.isscalar(h) else tuple(h) for h in heights)
    return (a, b, low, high) if a[_axis(a, b)] <= b[_axis(a, b)] else (b, a, low[::-1], high[::-1])


def _between(places, low, high):
    return sorted({round(x, 5) for x in places if low + 1e-4 < x < high - 1e-4})


def _stretches(cuts, levels, cells):
    """The pieces of a wall that show one cell, each over as many rows as it can: the run, and the numbers of its lowest and highest level."""

    def which(x, h):
        return max((k for k, c in enumerate(cells) if c[0] < x < c[1] and c[2] < h < c[3]), default=-1)

    found, open_runs = [], {}
    for r, between in enumerate(pairwise(levels)):
        still = {run: open_runs.pop(run, r) for run in _runs(cuts, between, which)}
        found += [(run, start, r) for run, start in open_runs.items()]
        open_runs = still
    return found + [(run, start, len(levels) - 1) for run, start in open_runs.items()]


def _runs(cuts, between, which):
    """The stretches of one row of a wall that show one cell: from, to and the cell's number."""
    runs = []
    for x0, x1 in pairwise(cuts):
        middle = (x0 + x1) / 2
        k = which(middle, sum(level(middle) for level in between) / 2)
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
    if len(corners) > 2:
        shell.add(corners, cells[k][4] if k >= 0 else base, (*out[:2], 0))


def block(name, outline, low, high, looks):
    """A closed block over an outline, anticlockwise. low and high are functions of u and v; looks are those of its sides, top and foot."""
    shell, (sides, top, under) = Shell(name), looks
    for a, b in zip(outline, [*outline[1:], outline[0]]):
        wall(shell, (a, b), ((low(*a), low(*b)), (high(*a), high(*b))), (b[1] - a[1], a[0] - b[0], 0), base=sides)
    shell.add([(*p, high(*p)) for p in outline], top, UP)
    shell.add([(*p, low(*p)) for p in outline], under, DOWN)
    return shell.solid()


def rectangle(u, v):
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


class Cap(NamedTuple):
    """The edge of a roof: its outline and that of the walls under it, both anticlockwise with matching corners.

    height is the roof's as a function of u and v. top is where its edge ends: the same, but for the last stretch inside a higher wall.
    """

    outer: list
    inner: list
    height: callable
    top: callable
    trim: float

    def foot(self, u, v):
        return self.height(u, v) - self.trim

    def head(self, u, v):
        """Where a wall ends under the soffit."""
        return self.foot(u, v) + RISE


def eaves(shell, cap, look, open_side=None):
    """The upright edge of a roof and the soffit behind it, all round but for the side whose number is open_side."""
    sides = zip(zip(cap.outer, [*cap.outer[1:], cap.outer[0]]), zip(cap.inner, [*cap.inner[1:], cap.inner[0]]))
    for number, ((a, b), (c, d)) in enumerate(sides):
        if number != open_side:
            shell.add([(*a, cap.foot(*a)), (*b, cap.foot(*b)), (*b, cap.top(*b)), (*a, cap.top(*a))], look, (b[1] - a[1], a[0] - b[0], 0))
            shell.add([(*a, cap.foot(*a)), (*b, cap.foot(*b)), (*d, cap.head(*d)), (*c, cap.head(*c))], SOFFIT, DOWN)


def gabled(u, v, ridge_v, walls, look):
    """The outlines of a gabled roof whose ridge runs along u, and of its walls. look are its height as a function and its edge's height."""
    round_it = lambda us, vs: [(us[0], vs[0]), (us[1], vs[0]), (us[1], ridge_v), (us[1], vs[1]), (us[0], vs[1]), (us[0], ridge_v)]
    height, trim = look
    return Cap(round_it(u, v), round_it(*walls), height, height, trim)


def gable_wall(shell, cap, place, cells, base):
    """A gable's wall in stretches along v. place is its u, the way it faces, and for each stretch from, to and foot."""
    u, facing, stretches = place
    for v0, v1, foot in stretches:
        wall(shell, ((u, v0), (u, v1)), (foot, (cap.head(u, v0), cap.head(u, v1))), (facing, 0, 0), base=base, cells=cells)


def high_window(middle):
    """A window of the hall as cells: two lights with an upright between them."""
    half, bar = WINDOW / 2, WINDOW_BAR / 2
    return [(middle - half, middle + half, *WINDOW_H, PANE), (middle - bar, middle + bar, *WINDOW_H, WHITE)]


def framed(low, high, heights, uprights=()):
    """A window as cells: its pane, with a pale frame inside its outline and pale uprights."""
    bar, (foot, head) = UPPER_BAR, heights
    pane = (low + bar, high - bar, foot + bar, head - bar, PANE)
    return [(low, high, foot, head, WHITE), pane, *((x - bar / 2, x + bar / 2, foot, head, WHITE) for x in uprights)]


def pipe(place, look=GREY):
    return (place - PIPE / 2, place + PIPE / 2, -99, 99, look)


# ================================================================ hall
def hall_height(_, v):
    return RIDGE - PITCH * abs(v - RIDGE_V)


HALL = gabled(ROOF_U, ROOF_V, RIDGE_V, ((FRONT, BACK), (SOUTH, NORTH)), (hall_height, TRIM))


class Plan(NamedTuple):
    """What --break changes: leaves' faces, the floor before them, the foot of the wing's band over v, and whether the recess is lit at half."""

    leaves: tuple = LEAVES
    floor: tuple = FLOOR
    band_foot: callable = lambda v: BAND_FOOT
    recess_dim: bool = True


def planned(broken):
    if broken == "glow":
        return Plan(recess_dim=False)
    if broken == "leaves":
        return Plan(leaves=(LEAVES[-1],) * len(LEAVES))
    if broken == "floor":
        return Plan(floor=(SKIRT + 0.1, SKIRT + 0.1))
    return Plan(band_foot=lambda v: BAND_FOOT + WING_FALL / 2 * (BAND_FOOT_V - v)) if broken == "foot" else Plan()


def under_head(top, part, look):
    """The upper stretch of a face under the door's head, as the end of a cell. part is 0 on the nearest leaf and 1 on the farthest."""
    tone, reach = (float(np.interp(part, (0, 1), pair)) for pair in (HEAD_TONES, HEAD_REACH))
    return top - reach, 99, look._replace(shade=lambda p: 1 - (1 - tone) * min(max((p[2] - top) / reach + 1, 0), 1))


def door(shell, plan):
    """The opening in the front: jambs, underside of the head, floor, leaves and the steps between them."""
    leaves, (north, south), deepest = plan.leaves, DOOR_V, LEAVES[-1]
    floor = lambda u: float(np.interp(u, (FLOOR_EDGE, deepest), plan.floor[::-1]))
    head = lambda u: HEAD + HEAD_RISE * (u - FRONT) / (deepest - FRONT)
    edges = [north - LEAF * i for i in range(len(leaves) + 1)]
    line = [(u, v) for u, pair in zip(leaves, pairwise(edges)) for v in pair]

    def upright(a, b, out, look, cells=()):
        if a != b:
            wall(shell, (a, b), ((floor(a[0]), floor(b[0])), (head(a[0]), head(b[0]))), out, base=look, cells=cells)

    for k, (a, b) in enumerate(pairwise(line)):
        if k % 2:
            upright(a, b, (0, -1, 0), STEP)
        else:
            wide, paint = (LAST_GAP, LAST_LINE) if b == line[-1] else (LEAF_LINE, STEP)
            shade = (-99, 99, *under_head(head(a[0]), k / (len(line) - 2), LEAF_LOOK))
            upright(a, b, (-1, 0, 0), LEAF_LOOK, [shade, (b[1], b[1] + wide, -99, 99, paint)])
    upright((FRONT, north), line[0], (0, -1, 0), RIBBED)
    upright((FRONT, south), line[-1], (0, 1, 0), RIBBED, [(-99, 99, *under_head(head(deepest), 1, RIBBED))])
    ring = lambda u, height: [(*p, height(p[0])) for p in ((u, north), *line, (u, south))]
    shell.add(ring(FRONT, head), UNDER_HEAD, DOWN)
    shell.add(ring(FLOOR_EDGE, floor), FLOOR_TOP, UP)
    wall(shell, ((FLOOR_EDGE, south), (FLOOR_EDGE, north)), (SKIRT, floor(FLOOR_EDGE)), (-1, 0, 0), base=FLOOR_FRONT)
    for v, way in ((north, 1), (south, -1)):
        wall(shell, ((FLOOR_EDGE, v), (FRONT, v)), (SKIRT, (floor(FLOOR_EDGE), floor(FRONT))), (0, way, 0), base=FLOOR_FRONT)


def hall_roof(shell):
    long = SKYLIGHT[1] / math.hypot(1, PITCH)
    for way, eave in ((1, ROOF_V[1]), (-1, ROOF_V[0])):
        slope = lambda u, v: [(*p, hall_height(*p)) for p in rectangle(u, sorted(v))]
        cells = [
            slope((u - SKYLIGHT[0] / 2, u + SKYLIGHT[0] / 2), [RIDGE_V + way * (far - long / 2), RIDGE_V + way * (far + long / 2)])
            for u, far in SKYLIGHTS
        ]
        shell.add(slope(ROOF_U, (RIDGE_V, eave)), ROOF, (0, way * PITCH, 1), cells)
        for cell in cells:
            shell.add(cell, SKY, (0, way * PITCH, 1))


def build_hall(plan):
    shell, (north, south) = Shell("hall"), DOOR_V
    hall_roof(shell)
    eaves(shell, HALL, WHITE)
    pipes = [pipe(u) for u in (*PIPES, FRONT + PIPE_CORNER, BACK - PIPE_CORNER)]
    for v, way, windows in ((NORTH, 1, NORTH_WINDOWS), (SOUTH, -1, SOUTH_AWNINGS)):
        cells = [*pipes, *(c for u in windows for c in high_window(u))]
        wall(shell, ((FRONT, v), (BACK, v)), (SKIRT, HALL.head(0, v)), (0, way, 0), base=RIBBED, cells=cells)
    high = [c for v in BACK_AWNINGS for c in high_window(v)]
    gable_wall(shell, HALL, (BACK, 1, [(SOUTH, RIDGE_V, SKIRT), (RIDGE_V, NORTH, SKIRT)]), high, RIBBED)
    stretches = [(SOUTH, south, SKIRT), (south, RIDGE_V, HEAD), (RIDGE_V, north, HEAD), (north, NORTH, SKIRT)]
    gable_wall(shell, HALL, (FRONT, -1, stretches), (), RIBBED)
    door(shell, plan)
    outline = [
        *rectangle((FRONT, BACK), (SOUTH, NORTH)),
        *((FRONT, north), (FLOOR_EDGE, north), (FLOOR_EDGE, south), (FRONT, south)),
    ]
    shell.add([(*p, SKIRT) for p in outline], RIBBED, DOWN)
    return [shell.solid()]


def awning(name, middle, side):
    """A box over a window under a thin lip that stands out over it on three sides: one closed shape, from inside the wall outward."""
    at, front = {"north": NORTH, "south": SOUTH, "back": BACK}[side], AWNING_FRONTS[side]
    way, reach, (low, top) = math.copysign(1, front - at), abs(front - at), AWNING_H
    place = lambda along, out, h: (at + way * out, middle + along, h) if side == "back" else (middle + along, at + way * out, h)
    head = lambda out: top - AWNING_FALL * out / reach
    under = lambda out: head(out) - AWNING_LIP
    half, box, face, back = AWNING / 2, AWNING / 2 - AWNING_IN, reach - AWNING_BACK, -RUN_IN
    shell = Shell(name)

    def add(points, out):
        shell.add([place(*p) for p in points], AWNING_LOOK, np.subtract(place(*out), place(0, 0, 0)))

    lip, inner = ((-half, back), (-half, reach), (half, reach), (half, back)), ((box, back), (box, face), (-box, face), (-box, back))
    add([(s, o, head(o)) for s, o in lip], UP)
    add([(s, o, under(o)) for s, o in (*lip, *inner)], DOWN)
    add([(s, o, low) for s, o in inner], DOWN)
    for wide, far, foot, high in ((half, reach, under(reach), head(reach)), (box, face, low, under(face))):
        add([(-wide, far, foot), (wide, far, foot), (wide, far, high), (-wide, far, high)], (0, 1, 0))
    for end in (-1, 1):
        s, b = end * half, end * box
        add([(s, back, under(back)), (s, reach, under(reach)), (s, reach, head(reach)), (s, back, head(back))], (end, 0, 0))
        add([(b, back, low), (b, face, low), (b, face, under(face)), (b, back, under(back))], (end, 0, 0))
    line = [(-half, head), (-half, under), (-box, under), (-box, lambda _: low), (box, lambda _: low), (box, under), (half, under), (half, head)]
    add([(s, back, h(back)) for s, h in line], (0, -1, 0))
    return shell.solid()


def lamp(name, place, out):
    """A closed box on a wall with its lens on the lower front edge. place turns metres along the wall, out of it and up into a point."""
    shell, (wide, deep, high), (lens, slant) = Shell(name), LAMP, LAMP_LENS
    half, cut = wide / 2, slant * math.sqrt(0.5)
    section = [(-RUN_IN, -high / 2), (deep - cut, -high / 2), (deep, cut - high / 2), (deep, high / 2 - 0.01), (-RUN_IN, high / 2)]
    out = np.asarray(out, float)
    ways = [DOWN, out - UP, out, UP, -out]
    for (s, t), way in zip(zip(section, [*section[1:], section[0]]), ways):
        stops = (-half, -lens / 2, lens / 2, half) if way is ways[1] else (-half, half)
        for k, (a, b) in enumerate(pairwise(stops)):
            shell.add([place(a, *s), place(b, *s), place(b, *t), place(a, *t)], LENS if way is ways[1] and k == 1 else LAMP_LOOK, way)
    for end in (-half, half):
        shell.add([place(end, *s) for s in section], LAMP_LOOK, np.subtract(place(end, 0, 0), place(0, 0, 0)))
    return shell.solid()


def build_fittings():
    """Awnings and lamps."""
    found = [awning(f"{side} awning", at, side) for side, row in AWNING_ROWS.items() for at in row]
    for v, h in FRONT_LAMPS:
        found.append(lamp("front lamp", lambda along, out, up, v=v, h=h: (FRONT - out, v + along, h + up), (-1, 0, 0)))
    u, h = NORTH_LAMP
    return [*found, lamp("north lamp", lambda along, out, up: (u + along, NORTH + out, h + up), (0, 1, 0))]


def build_solar():
    """The rows of panels: slabs a little steeper than the roof, their sides down into it."""
    half, found = PANEL / 2 / math.hypot(1, PITCH), []
    for middle, runs in SOLAR.items():
        over = lambda _, v, m=middle: float(np.interp(v, (m - half, m + half), PANEL_OVER))
        for run in runs:
            outline = rectangle(run, (middle - half, middle + half))
            low, high = (lambda u, v: hall_height(u, v) - RUN_IN), (lambda u, v, over=over: hall_height(u, v) + over(u, v))
            found.append(block("solar row", outline, low, high, (SOLAR_LOOK,) * 3))
    return found


# ================================================================ north wing
def wing_height(v):
    plane = lambda x: WING_AT[1] - WING_FALL * (x - WING_AT[0])
    turn, edge = WING_EDGE
    return plane(v) if v <= turn else float(np.interp(v, (turn, WING_V), (plane(turn), edge)))


def soffit_of(plan):
    """The height of the main band's soffit, which climbs toward the walls: over u at both sides, over v in the north."""
    slope = RISE / (WING_WALLS[0] - WING_U[0])
    return lambda u, v: plan.band_foot(v) + slope * max(u - WING_U[0], 0)


def leaning(edge, way=1):
    """How far a point lies within the plain strip along an upright face's slanting edge. edge is its top and its foot, as v and h."""
    (v0, h0), (v1, h1) = edge
    return lambda p: way * (p[1] - v0 - (v1 - v0) * (p[2] - h0) / (h1 - h0)) + CORNER_STRIP


def trimmed(ring, look, lines):
    """A face in pieces. Each line of (how far a point lies beyond it, look) cuts off what lies beyond."""
    for beyond, other in lines:
        ring, strip = split(ring, [beyond(p) for p in ring])
        yield strip, other
    yield ring, look


def bands(shell, plan):
    """The ribbed band all round, with plain strips under the roof and beside its slanting edges, and a pale line along its western foot.

    Its two faces toward the road lean in at the foot."""
    (west, east), end = WING_U, NORTH - RUN_IN
    roof, foot, inner = wing_height, plan.band_foot, WEST_FOOT + RISE
    dive = lambda u, low: [(u, end, low), (u, end, roof(NORTH) - DIVE), (u, NORTH, roof(NORTH))]
    corner = lambda u: [(u, WING_V, roof(WING_V)), (u, BAND_FOOT_V, foot(BAND_FOOT_V))]
    side = lambda u: [(u, WING_EDGE[0], roof(WING_EDGE[0])), *corner(u)]
    part = lambda u: [(u, WEST_V, roof(WEST_V)), (u, WEST_FOOT_V, WEST_FOOT)]
    shared = [(west, WEST_WALLS[1], foot(WEST_WALLS[1])), (west, WEST_WALLS[1], inner), *part(west)[::-1]]
    under_roof = (lambda p: p[2] - roof(p[1]) + STRIP, BAND_STRIP)
    road = (leaning([p[1:] for p in corner(west)]), BAND_STRIP)
    ends = [(lambda p: west + CORNER_STRIP - p[0], BAND_STRIP), (lambda p: p[0] - east + CORNER_STRIP, BAND_STRIP)]
    faces = [
        ([*shared, *side(west)], (-1, 0, 0), BAND, [(lambda p: foot(p[1]) + FOOT_LINE - p[2], FOOT_LOOK), road]),
        ([*dive(WEST_U, WEST_FOOT), *part(WEST_U)], (-1, 0, 0), BAND,
         [(lambda p: WEST_FOOT + FOOT_LINE - p[2], FOOT_LOOK), (leaning([p[1:] for p in part(west)]), BAND_STRIP)]),
        ([*part(WEST_U), *part(west)[::-1]], (0, 1, 0), GREY, []),
        ([*corner(west), *corner(east)[::-1]], (0, 1, 0), BAND, ends),
        ([*dive(east, foot(end)), *side(east)], (1, 0, 0), BAND, [road]),
    ]  # fmt: skip
    for ring, out, look, lines in faces:
        for piece, paint in trimmed([np.round(np.asarray(p, float), 5) for p in ring], look, [under_roof, *lines]):
            shell.add(piece, paint, out)


def recess_floor(v):
    return float(np.interp(v, (RECESS_V, WEST_WALLS[1]), RECESS_FLOOR))


def recess(shell, plan):
    """The ground floor under the west part: a glazed wall behind the upper storey, a dark floor before it and a ceiling over it."""
    (part_u, part_v), wall_w, west, back = WEST_WALLS, WING_WALLS[0], WING_U[0], RECESS_V
    foot, deep, rise = plan.band_foot(part_v), part_v - back, soffit_of(plan)
    high = foot + CEILING_RISE * deep
    turn = part_u + deep  # the ceiling falls to both open sides, which meet on this slant
    side = rise(wall_w, part_v) - foot
    inner, corner = (turn, back, high), (part_u, part_v, foot)
    shell.add([corner, (part_u, back, foot), inner], WING_SOFFIT, DOWN)
    shell.add([corner, (west, part_v, foot), (west, back, high), inner], WING_SOFFIT, DOWN)
    shell.add([(west, part_v, foot), (wall_w, part_v, foot + side), (wall_w, back, high + side), (west, back, high)], WING_SOFFIT, DOWN)
    panes = glazing(RECESS_BAYS, (*SMALL_ROWS, GLASS_HEAD), 0, (RECESS_DOOR,), lambda _: plan.recess_dim)
    line = [(part_u, foot), (turn, high), (west, high), (wall_w, high + side)]
    for (a, h), (b, k) in pairwise(line):
        wall(shell, ((a, back), (b, back)), (recess_floor(back), (h, k)), (0, 1, 0), base=BAND, cells=panes)
    shell.add([(*p, recess_floor(p[1])) for p in rectangle((part_u, wall_w), (back, part_v))], FLOOR_TOP, UP)
    wall(shell, ((part_u, part_v), (wall_w, part_v)), (SKIRT, recess_floor(part_v)), (0, 1, 0), base=FLOOR_FRONT)
    wall(shell, ((part_u, back), (part_u, part_v)), (SKIRT, (recess_floor(back), recess_floor(part_v))), (-1, 0, 0), base=FLOOR_FRONT)


def soffits(shell, plan):
    (west, east), (wall_w, wall_e, wall_n), end = WING_U, WING_WALLS, NORTH - RUN_IN
    (part_u, part_v), (back0, back1) = WEST_WALLS, SET_BACK_V
    rise, deep = soffit_of(plan), wall_w + SET_BACK
    foot = lambda u, v: (u, v, plan.band_foot(v))
    at = lambda u, v: (u, v, rise(u, v))
    outer, tip = foot(west, BAND_FOOT_V), at(wall_w, wall_n)
    tip_e = (wall_e, wall_n, tip[2])
    notch = [at(wall_w, back1), at(deep, back1), at(deep, back0), at(wall_w, back0)]
    shell.add([foot(west, part_v), outer, tip, *notch, at(wall_w, part_v)], WING_SOFFIT, DOWN)
    shell.add([outer, foot(east, BAND_FOOT_V), tip_e, tip], WING_SOFFIT, DOWN)
    shell.add([foot(east, BAND_FOOT_V), foot(east, end), (wall_e, end, plan.band_foot(end) + RISE), tip_e], WING_SOFFIT, DOWN)
    low, high = WEST_FOOT, WEST_FOOT + RISE
    corner, turn = (WEST_U, WEST_FOOT_V, low), (part_u, part_v, high)
    shell.add([corner, (west, WEST_FOOT_V, low), (west, part_v, high), turn], WING_SOFFIT, DOWN)
    shell.add([corner, (WEST_U, end, low), (part_u, end, high), turn], WING_SOFFIT, DOWN)


def pane(axis, across, heights, spot):
    """A pane whose picture, with half a frame on each side, is spread over the whole of it. spot is its bay and row on the sheet."""
    (a, b), (low, high), (bay, row) = across, heights, spot
    return Look("shop_glass", place=lambda p: ((bay + (p[axis] - a) / (b - a)) / SHEET_BAYS, (row + (p[2] - low) / (high - low)) / len(SHEET_ROWS)))


def glazing(edges, rows, axis, doors=(), dim=lambda middle: False):
    """Panes between uprights and level bars, as cells of a wall that runs along an axis. A bay named in doors has no level bar under the
    door's head. dim tells from a bay's middle whether all its panes are lit at half. What lies under the panes has the frame's paint and no light."""
    cells = []
    for number, (a, b) in enumerate(pairwise(sorted(edges))):
        kept = sorted({DOOR_BAR, *(h for h in rows if not 0.2 < h < DOOR_BAR)}) if number in doors else rows
        panes = [(low, high) for low, high in pairwise(kept) if low > SKIRT]
        for row, heights in enumerate(panes, len(SHEET_ROWS) - len(panes)):
            bay = DIM_PANES[row][number % 2] if dim((a + b) / 2) else PANE_ORDER[number % len(PANE_ORDER)]
            cells.append((a, b, *heights, pane(axis, (a, b), heights, (bay, row))))
        if kept[0] <= SKIRT:
            cells.append((a, b, *kept[:2], Look("shop_glass", place=lambda p: (0.0, 0.0))))
    return cells


def wing_walls(shell, plan):
    (wall_w, wall_e, wall_n), (part_u, part_v), end = WING_WALLS, WEST_WALLS, NORTH - RUN_IN
    (back0, back1), deep, head, high = SET_BACK_V, wall_w + SET_BACK, soffit_of(plan), WEST_FOOT + RISE
    rows = (SKIRT, GLASS_FOOT, *GLASS_ROWS, GLASS_HEAD)

    def west(u, v, cells=()):
        wall(shell, ((u, v[0]), (u, v[1])), (SKIRT, (head(u, v[0]), head(u, v[1]))), (-1, 0, 0), base=BAND, cells=cells)

    in_recess = lambda v: plan.recess_dim and v < part_v
    small = [c for bays in SMALL_BAYS for c in glazing(bays, (*SMALL_ROWS, GLASS_HEAD), 1, dim=in_recess)]
    west(wall_w, (part_v, back0), small)
    inside_foot, top = (recess_floor(RECESS_V), recess_floor(part_v)), head(wall_w, part_v)
    inside_head = (top + CEILING_RISE * (part_v - RECESS_V), top)
    wall(shell, ((wall_w, RECESS_V), (wall_w, part_v)), (inside_foot, inside_head), (-1, 0, 0), base=BAND, cells=small)
    west(deep, (back0, back1))
    west(wall_w, (back1, wall_n), glazing(CORNER_BAYS, rows, 1))
    for v, way in ((back0, 1), (back1, -1)):
        wall(shell, ((wall_w, v), (deep, v)), (SKIRT, (head(wall_w, v), head(deep, v))), (0, way, 0), base=BAND)
    top = plan.band_foot(wall_n) + RISE
    bays = glazing(np.linspace(wall_w, wall_e, NORTH_BAYS + 1), rows, 0, NORTH_DOORS)
    wall(shell, ((wall_w, wall_n), (wall_e, wall_n)), (SKIRT, top), (0, 1, 0), base=BAND, cells=bays)
    side = glazing(np.linspace(EAST_GLASS_END, wall_n, EAST_BAYS + 1), rows, 1)
    wall(shell, ((wall_e, end), (wall_e, wall_n)), (SKIRT, (plan.band_foot(end) + RISE, top)), (1, 0, 0), base=BAND, cells=side)
    # The west part's upper storey, whose foot is level with the main band's, and its west wall down to the ground beside the recess.
    half = UPPER_NORTH[1] / 2
    upper = [(SMOOTH_FROM, 99, -99, 99, BAND), *(c for u in UPPER_NORTH[0] for c in framed(u - half, u + half, UPPER_H))]
    foot = plan.band_foot(part_v)
    wall(shell, ((part_u, part_v), (WING_U[0], part_v)), (foot, high), (0, 1, 0), base=GREY, cells=upper)
    upper = framed(*UPPER_WEST, UPPER_H, [sum(UPPER_WEST) / 2])
    for v0, v1, low in ((end, RECESS_V, SKIRT), (RECESS_V, part_v, foot)):
        wall(shell, ((part_u, v0), (part_u, v1)), (low, high), (-1, 0, 0), base=GREY, cells=upper)


def build_wing(plan):
    shell, (west, east), end = Shell("north wing"), WING_U, NORTH - RUN_IN
    (wall_w, wall_e, wall_n), (part_u, part_v), deep = WING_WALLS, WEST_WALLS, WING_WALLS[0] + SET_BACK
    turn = WING_EDGE[0]
    outline = [(WEST_U, NORTH), (east, NORTH), (east, turn), (west, turn), (west, WEST_V), (WEST_U, WEST_V)]
    for ring in (outline, rectangle((west, east), (turn, WING_V))):
        shell.add([(*p, wing_height(p[1])) for p in ring], WING_ROOF, UP)
    top, foot = wing_height(NORTH), plan.band_foot(end)
    shell.add([(WEST_U, NORTH, top), (east, NORTH, top), (east, end, top - DIVE), (WEST_U, end, top - DIVE)], WING_ROOF, (0, -1, 0))
    bands(shell, plan)
    soffits(shell, plan)
    wing_walls(shell, plan)
    recess(shell, plan)
    section = [(part_u, SKIRT), (wall_e, SKIRT), (wall_e, foot + RISE), (east, foot), (east, top - DIVE), (WEST_U, top - DIVE)]
    shell.add([(u, end, h) for u, h in [*section, (WEST_U, WEST_FOOT), (part_u, WEST_FOOT + RISE)]], BAND, (0, -1, 0))
    base = [(part_u, end), (wall_e, end), (wall_e, wall_n), (wall_w, wall_n), (wall_w, SET_BACK_V[1]), (deep, SET_BACK_V[1])]
    base += [(deep, SET_BACK_V[0]), (wall_w, SET_BACK_V[0]), (wall_w, part_v), (part_u, part_v)]
    shell.add([(*p, SKIRT) for p in base], BAND, DOWN)
    return [shell.solid()]


def build_posts():
    """The two pale posts at the road corners and the one at the west part's corner, each up into the soffit over it."""
    (west, east, north), (side, road) = WING_WALLS, POST_OUT
    across = lambda middle: (middle - POST / 2, middle + POST / 2)
    places = [(across(west - side), across(north + road), BAND_FOOT), (across(east + side), across(north + road), BAND_FOOT)]
    places.append((across(WEST_WALLS[0]), across(WEST_POST), WEST_FOOT))
    found = []
    for u, v, soffit in places:
        head = lambda _, y, v=v, soffit=soffit: soffit + RISE + 0.02 + 0.3 * (y - v[0])  # falls away from the road inside the wing (chosen)
        found.append(block("post", rectangle(u, v), lambda *_: SKIRT + RUN_IN, head, (WHITE,) * 3))
    return found


# ================================================================ south wing, shed and link
def south_height(_, v):
    return SOUTH_AT[1] + SOUTH_FALL * (v - SOUTH_AT[0])


def build_south_wing():
    shell, (west, east), end, over = Shell("south wing"), SOUTH_U, SOUTH + RUN_IN, SOUTH_OVER
    top = lambda u, v: south_height(u, v) if v <= SOUTH else south_height(u, SOUTH) - DIVE
    round_it = lambda us, v: [(us[0], v), (us[1], v), (us[1], SOUTH), (us[1], end), (us[0], end), (us[0], SOUTH)]
    walls = (west + over, east - over)
    cap = Cap(round_it((west, east), SOUTH_V), round_it(walls, SOUTH_V + over), south_height, top, SOUTH_TRIM)
    for v in ((SOUTH_V, SOUTH), (SOUTH, end)):
        shell.add([(*p, top(*p)) for p in rectangle((west, east), v)], WING_ROOF, UP if v[0] == SOUTH_V else (0, 1, 0))
    eaves(shell, cap, WHITE, open_side=3)
    doors = [(u - SOUTH_DOOR[0] / 2, u + SOUTH_DOOR[0] / 2, SKIRT, SOUTH_DOOR[1], GREY) for u in SOUTH_DOORS]
    front = SOUTH_V + over
    wall(shell, ((walls[0], front), (walls[1], front)), (SKIRT, cap.head(0, front)), (0, -1, 0), base=RIBBED, cells=doors)
    for u, way in zip(walls, (-1, 1)):
        wall(shell, ((u, front), (u, end)), (SKIRT, (cap.head(u, front), cap.head(u, end))), (way, 0, 0), base=RIBBED)
    inner = [(walls[0], SKIRT), (walls[1], SKIRT), (walls[1], cap.head(0, end)), (east, cap.foot(0, end)), (east, top(0, end))]
    inner += [(west, top(0, end)), (west, cap.foot(0, end)), (walls[0], cap.head(0, end))]
    shell.add([(u, end, h) for u, h in inner], RIBBED, (0, 1, 0))
    shell.add([(*p, SKIRT) for p in rectangle(walls, (front, end))], RIBBED, DOWN)
    return [shell.solid()]


def shed_roof(shell, height):
    """Both slopes in strips from ridge to eave: dark lines, and the sheet between them and at both ends."""
    middles = [SHED_LINE_FROM + SHED_PITCH * k for k in range(SHED_LINES)]
    edges = [SHED_U[0], *(m + side * SHED_LINE / 2 for m in middles for side in (-1, 1)), SHED_U[1]]
    for v in SHED_V:
        for k, across in enumerate(pairwise(edges)):
            ring = [(u, w, height(u, w)) for u, w in rectangle(across, sorted((v, SHED_RIDGE_V)))]
            shell.add(ring, SHED_LINE_LOOK if k % 2 else ROOF, (0, math.copysign(0.27, v - SHED_RIDGE_V), 1))


def build_shed():
    """The shed before the front."""
    height = lambda _, v: float(np.interp(v, (SHED_V[0], SHED_RIDGE_V, SHED_V[1]), (SHED[1], SHED[0], SHED[1])))
    walls = tuple((a + over, b - over) for (a, b), over in zip((SHED_U, SHED_V), SHED_OVER))
    shell, cap = Shell("shed"), gabled(SHED_U, SHED_V, SHED_RIDGE_V, walls, (height, SHED_TRIM))
    shed_roof(shell, height)
    eaves(shell, cap, WHITE)
    (u0, u1), (v0, v1) = walls
    corners = [pipe(u0 + PIPE / 2, SHED_CORNER), pipe(u1 - PIPE / 2, SHED_CORNER)]  # dark corner strips (M, run 1)
    for v, way in ((v0, -1), (v1, 1)):
        wall(shell, ((u0, v), (u1, v)), (SKIRT, cap.head(0, v)), (0, way, 0), base=RIBBED, cells=corners)
    halves = [(v0, SHED_RIDGE_V, SKIRT), (SHED_RIDGE_V, v1, SKIRT)]
    gable_wall(shell, cap, (u0, -1, halves), [(*ROLLER_V, SKIRT, ROLLER_HEAD, WHITE)], RIBBED)
    gable_wall(shell, cap, (u1, 1, halves), (), RIBBED)
    shell.add([(*p, SKIRT) for p in rectangle(*walls)], PLAIN, DOWN)
    return shell.solid()


def build_link():
    """The flat link from the shed's back to the hall."""
    back = SHED_U[1] - SHED_OVER[0]
    link, foot, ends = Shell("link"), SKIRT + RUN_IN, (back - RUN_IN, back, FRONT, FRONT + RUN_IN)
    line = list(zip(ends, (LINK - DIVE, LINK, LINK, LINK - DIVE)))
    for (a, h), (b, k) in pairwise(line):
        link.add([(a, LINK_V[0], h), (b, LINK_V[0], k), (b, LINK_V[1], k), (a, LINK_V[1], h)], WING_ROOF, (h - k, 0, 0) if h != k else UP)
    for v, way in zip(LINK_V, (-1, 1)):
        link.add([(ends[0], v, foot), (ends[3], v, foot), *((u, v, h) for u, h in line[::-1])], PLAIN, (0, way, 0))
    for u, way in ((ends[0], -1), (ends[3], 1)):
        wall(link, ((u, LINK_V[0]), (u, LINK_V[1])), (foot, LINK - DIVE), (way, 0, 0), base=PLAIN)
    link.add([(*p, foot) for p in rectangle((ends[0], ends[3]), LINK_V)], PLAIN, DOWN)
    return link.solid()


def build(broken):
    plan = planned(broken)
    parts = {
        "hall with its door": build_hall(plan), "awnings and lamps": build_fittings(), "solar rows": build_solar(),
        "north wing": build_wing(plan), "corner posts": build_posts(), "south wing": build_south_wing(),
        "shed and link": [build_shed(), build_link()],
    }  # fmt: skip
    for name, solids in parts.items():
        print(f"TRIANGLES {name}: {sum(len(s.triangles) for s in solids)}")
    return to_object("vine_jet_hangar", [s for solids in parts.values() for s in solids], make_materials())


# ================================================================ gates (brief, "Gates")
class Gates:
    def __init__(self, path):
        self.model = glb.Glb(path)
        self.report, self.probe = measure.Report(), measure.Probe(self.model)
        self.parts = measure.shells(self.model)
        p = self.model.corners
        self.unit = normalised(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))

    def named(self, material):
        return self.model.material == self.model.material_named(material)

    def meets(self, name, ray, way, wanted):
        """That a ray's first face lies where it should. wanted: axis, place, how near, and the material or None."""
        axis, place, near, material = wanted
        hit = self.probe.hit(ray, way)
        self.report.near(name, hit[0][axis] if hit else -99.0, place, near)
        if material:
            self.report.near(f"{name}: meets {hit and hit[1]}, has to meet {material}", int(bool(hit) and hit[1] == material), 1, 0)

    def down(self, name, place, wanted, near=0.10, material=None):
        self.meets(f"{name} at {place}, looking down", (*place, 30.0), DOWN, (2, wanted, near, material))

    def along(self, name, place, wanted, near, material=None):
        """A level ray along +u at v and h."""
        self.meets(f"{name} at v {place[0]}, h {place[1]}, looking along +u", (-60.0, *place), (1, 0, 0), (0, wanted, near, material))

    def extent(self):
        p = self.model.corners.reshape(-1, 3)
        for axis, low, high, (least, most) in zip("uvh", p.min(0), p.max(0), ((-32.3, 24.65), (-31.3, 50.2), (SKIRT, 14.24))):
            self.report.near(f"GV1 {axis} from", low, least, 0.05)
            self.report.near(f"GV1 {axis} to", high, most, 0.05)
        self.report.at_least("GV9 nothing before u -32.4", p[:, 0].min(), -32.4)
        self.report.at_most("GV9 nothing beyond v 50.3", p[:, 1].max(), 50.3)

    def roofs(self):
        for v, h in ((10, 12.53), (-0.4, 14.24), (-9, 12.82), (22.7, 10.44), (-23.5, 10.44)):
            for u in (0, 16):
                self.down("GV2 hall roof", (u, v), h)
        for v, h in ((30, 6.43), (40, 5.18), (49, 4.05)):
            self.down("GV3 north wing", (12, v), h)
        others = {
            "north wing, west part": ((-2, 26), 6.93), "south wing": ((10, -27), 4.65), "shed, ridge": ((-28, 18.45), 4.37),
            "shed, slope": ((-28, 15.5), 3.57), "link": ((-24, 18), 2.57),
        }  # fmt: skip
        for name, (place, h) in others.items():
            self.down(f"GV3 {name}", place, h)

    def leaves(self):
        for i, u in enumerate(LEAVES):
            v = round(DOOR_V[0] - LEAF * (i + 0.5), 2)
            self.along(f"GV4 leaf {i + 1}", (v, 4), u, 0.03, "cream_ribbed")
            self.along(f"GV4 front over leaf {i + 1}", (v, 8.8), FRONT, 0.03)
            floor = (u - 0.2, v, 5.0)
            self.meets(f"GV5 floor before leaf {i + 1}, looking down", floor, DOWN, (2, sum(FLOOR) / 2, 0.025, "roof_white"))
        for v in (16, -22.5):
            self.along("GV4 wall beside the door", (v, 4), FRONT, 0.03)

    def wing(self):
        for v in (32, 40, 48):
            self.along("GV6 band", (v, 3.05), WING_U[0], 0.05, "grey_ribbed")
        for v in (47.9, 37.5):
            self.along("GV6 glass under the band", (v, 2.7), WING_WALLS[0], 0.05, "shop_glass")
        for h, v, near, name in ((3.85, 50.18, 0.02, "grey_plain"), (3.05, 49.97, 0.02, "grey_ribbed"), (2.5, 48.75, 0.05, "shop_glass")):
            self.meets(f"GV6 road side at u 12, h {h}, looking along -v", (12, 80, h), (0, -1, 0), (1, v, near, name))
        self.along("GV7 west part's band", (26, 5.6), WEST_U, 0.05, "grey_ribbed")
        for h in (5.38, 3.0):
            self.along("GV7 west part's wall", (26, h), WEST_WALLS[0], 0.05, "grey_plain")

    def recess(self):
        """The ground floor under the west part (run 1; not in the brief's own list)."""
        under = (-2.5, 28.5)
        self.meets("recess, floor, looking down", (*under, 2.0), DOWN, (2, recess_floor(under[1]), 0.02, "roof_white"))
        self.meets("recess, ceiling, looking up", (*under, 1.0), UP, (2, BAND_FOOT + CEILING_RISE * 0.9, 0.05, "grey_plain"))
        for u, name in ((0.5, "shop_glass"), (-3.0, "grey_ribbed")):
            self.meets(f"recess, wall at u {u}, looking along -v", (u, 60, 1.5), (0, -1, 0), (1, RECESS_V, 0.05, name))
        self.along("recess, glass on the wing's side", (28.0, 1.5), WING_WALLS[0], 0.05, "shop_glass")
        self.meets("upper storey over it, looking along -v", (-1.4, 60, 3.2), (0, -1, 0), (1, WEST_WALLS[1], 0.05, "grey_plain"))
        self.meets("upper storey beside the wing, looking along -v", (1.4, 60, 3.2), (0, -1, 0), (1, WEST_WALLS[1], 0.05, "grey_ribbed"))

    def night(self):
        """GV10: what glows, how strongly, and that frames and everything else stay dark."""
        materials = self.model.materials
        lit = sorted(m["name"] for m in materials if "emissiveTexture" in m or any(m.get("emissiveFactor", (0, 0, 0))))
        self.report.near(f"GV10 materials that give light: {lit}", int(lit == ["door_lamp", "shop_glass"]), 1, 0)
        lamp = materials[self.model.material_named("door_lamp")]["emissiveFactor"]
        self.report.at_most("GV10 glow of the lamps, farthest channel from the brief", float(np.abs(np.subtract(lamp, LAMP_GLOW)).max()), 0.005)
        look, bay = measure.Look(self.model), (WING_WALLS[1] - WING_WALLS[0]) / NORTH_BAYS
        glow = lambda u, v, h: look.glow(self.probe.hit((u, v, h), (0, -1, 0)))
        head = GLASS_HEAD - FRAME  # just under the upper frame, where a pane is brightest
        front = np.array([glow(WING_WALLS[0] + bay * (k + 0.5), 60, head) for k in range(NORTH_BAYS)])
        halves = front[:, 0] < 0.75 * SHOP_GLOW[0]
        wanted = np.array(SHOP_GLOW) * np.where(halves, 0.5, 1.0)[:, None]
        self.report.at_most("GV10 shop front at its head, farthest channel from the brief", float(np.abs(front - wanted).max()), 0.02)
        self.report.near("GV10 panes of its upper row at half", int(halves.sum()), 0.4 * NORTH_BAYS, 1)
        frames = [glow(WING_WALLS[0] + bay * k, 60, 2.3) for k in range(1, NORTH_BAYS)]
        self.report.at_most("GV10 frames of the shop front", float(np.max(frames)), 0.005)
        across = [look.glow(self.probe.hit((-4.0, v, head), (1, 0, 0))) for v in (28.0, 29.0)]
        recess = np.array([glow(u, 28.5, head) for u in (-0.6, 0.5, 1.6)] + across)
        off = float(np.abs(recess - np.divide(SHOP_GLOW, 2)).max())
        self.report.at_most("GV10 recess at its head, farthest channel from half the shop front's", off, 0.02)

    def paint(self):
        """The brief's materials as they stand in the file, and gate 3: no image holds a colour, so no writing or picture is in one."""
        model = self.model
        reliefs = {model.json["textures"][m["normalTexture"]["index"]]["source"] for m in model.materials if "normalTexture" in m}
        worst = max(chroma(model.picture(i)) for i in set(range(len(model.images))) - reliefs)
        self.report.at_most("3 highest chroma in an image but the relief", worst, 15)
        self.report.near("1 images", len(model.images), 3, 0)
        self.report.near("1 materials", len(model.materials), len(MATERIALS), 0)
        for name, (_, rough, shine) in MATERIALS.items():
            made = model.materials[model.material_named(name)]
            surface, specular = made["pbrMetallicRoughness"], made.get("extensions", {}).get("KHR_materials_specular", {})
            strength = specular.get("specularFactor", 1) * specular.get("specularColorFactor", (1, 1, 1))[0]
            right = abs(surface.get("roughnessFactor", 1) - rough) < 1e-3 and abs(strength - shine) < 0.01
            right = right and surface.get("metallicFactor", 1) == 0
            self.report.near(f"{name}: roughness, metallic and reflection as in the brief", int(right), 1, 0)

    def patches(self, material, tone=None):
        """The stretches of faces of one material, and of one tone, that hang together: the least and greatest corner of each."""
        chosen = np.flatnonzero(self.named(material))
        if tone is not None:
            chosen = [t for t in chosen if np.abs(self.model.colours[t] - tone).max() < 0.01]
        groups = []
        for t in chosen:
            keys = {tuple(np.round(p, 3)) for p in self.model.corners[t]}
            joined = [g for g in groups if g & keys]
            groups = [g for g in groups if not g & keys] + [keys.union(*joined)]
        return [(np.min(list(g), axis=0), np.max(list(g), axis=0)) for g in groups]

    def shapes(self, material):
        """The least and greatest corner of every closed shape that shows a material."""
        shown = self.named(material)
        found = [self.model.corners[p["triangles"]].reshape(-1, 3) for p in self.parts if shown[p["triangles"]].any()]
        return [(q.min(0), q.max(0)) for q in found]

    def counts(self):
        p = self.model.corners
        before = self.named("cream_ribbed") & (self.unit[:, 0] < -0.99) & (np.abs(p[:, :, 0].mean(1) + 20.7) < 1.5)
        lights_found = self.patches("hangar_glass")
        found = {
            "leaves": (len(set(np.round(p[before, 0, 0], 2))), 6),
            "awnings": (sum(abs(np.ptp(s, axis=0)[2] - 0.35) < 0.02 and s[1][2] > 9 for s in self.shapes("grey_plain")), 14),
            "high windows, two lights each": (sum(low[2] > 8 for low, _ in lights_found) / 2, 14),
            "lights of the west part's four upper windows": (sum(low[2] < 8 for low, _ in lights_found), 5),
            "skylights": (len(self.patches("roof_white", SKY.tone)), 10),
            "lines of the shed's roof, both slopes as one": (len(self.patches("roof_white", SHED_LINE_LOOK.tone)), SHED_LINES),
            "solar slabs": (len(self.shapes("solar")), 13),
            "lamps": (len(self.shapes("door_lamp")), 3),
            "posts at the road corners and at the west part's": (sum(np.ptp(s, axis=0)[:2].max() < 0.3 for s in self.shapes("trim_white")), 3),
        }  # fmt: skip
        for name, (value, wanted) in found.items():
            self.report.near(f"GV8 {name}", value, wanted, 0)

    def photos(self):
        """Corners as they stand in the file, on the pixels the brief gives for them in the solved photos."""
        points = self.model.corners.reshape(-1, 3)
        for name, corner, wanted, allowed in PHOTO_CHECKS:
            nearest = points[np.linalg.norm(points - corner, axis=1).argmin()]
            found = pixel(PHOTO_CAMERAS[name], nearest)
            self.report.at_most(f"photo {name}, {corner}, pixels from {wanted} (found {found.round(1).tolist()})", math.dist(found, wanted), allowed)

    def standing(self):
        """That every piece hangs together with one that stands in the ground, within 1 mm."""
        pieces = [self.model.corners[p["triangles"]].reshape(-1, 3) for p in self.parts]
        trees = [BVHTree.FromPolygons(q.tolist(), np.arange(len(q)).reshape(-1, 3).tolist()) for q in pieces]
        low, high = np.array([q.min(0) for q in pieces]) - 0.001, np.array([q.max(0) for q in pieces]) + 0.001
        near = lambda i, j: any(trees[j].find_nearest(Vector(p), 0.001)[0] for p in pieces[i])
        touches = lambda i, j: bool(trees[i].overlap(trees[j])) or near(i, j) or near(j, i)
        held, front = set(), {i for i in range(len(pieces)) if low[i][2] < -2}
        while front:
            i = front.pop()
            held.add(i)
            beside = set(np.flatnonzero(((low <= high[i]) & (high >= low[i])).all(1)).tolist()) - held - front
            front |= {j for j in beside if touches(i, j)}
        loose = [np.round(q.mean(0), 2).tolist() for i, q in enumerate(pieces) if i not in held]
        self.report.near(f"pieces that hang in the air: {loose[:8]}", len(loose), 0, 0)


def chroma(picture):
    """The highest CIELAB chroma in a picture."""
    x = textures.to_linear(picture) @ np.array([[0.4124, 0.2126, 0.0193], [0.3576, 0.7152, 0.1192], [0.1805, 0.0722, 0.9505]]) / (0.9505, 1.0, 1.089)
    f = np.where(x > 0.008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return float(np.hypot(500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])).max())


def pixel(view, point):
    """Where a place falls in a solved photo, in pixels from its left and its top."""
    (wide, high), yaw, pitch, roll = view["size"], *(math.radians(view[k]) for k in ("yaw", "pitch", "roll"))
    ahead = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = normalised(np.cross(ahead, UP))
    up = np.cross(right, ahead)
    right, up = right * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - right * math.sin(roll)
    way, focal = np.asarray(point, float) - view["eye"], wide / 2 / math.tan(math.radians(view["view"]) / 2)
    return np.array([wide / 2, high / 2]) + focal * np.array([way @ right, -(way @ up)]) / (way @ ahead)


def measure_hangar(path, out):
    gates = Gates(path)
    measure.standard(gates.report, gates.model, 40_000, megabytes=2, side=512, images=3, materials=11)
    for check in (gates.extent, gates.roofs, gates.leaves, gates.wing, gates.recess, gates.counts, gates.night, gates.paint):
        check()
    gates.photos()
    gates.standing()
    measure.hidden_levels(gates.report, gates.model, ())
    gates.report.write(out)
    return gates.report


# ================================================================ stills (brief, "Stills")
def sun(bearing, height):
    return views.turn_of(bearing, AXIS), height


NOON, WALK, EVENING, NORTH_WEST, SOUTH_EAST = sun(190, 45), sun(200, 70), sun(285, 18), sun(320, 40), sun(140, 45)
CAB, FILM, EXPOSURE = (-62.7, 51.1, 19.96), (1920, 1080), {"exposure": -0.7}


def solved(eye, turn, focal, crop, light):
    return {**views.photo(eye, *turn, focal, FILM, crop), "light": light, **EXPOSURE}


def near(eye, target, view=60, light=NOON, size=(1600, 1000), **more):
    return {"eye": eye, "target": target, "view": view, "size": size, "light": light, **EXPOSURE, **more}


def field(distance, height, aside=0.0, **more):
    """From the apron side, square on, or a little aside with the same aim."""
    u, v, h = views.at(270, distance, height, AXIS)
    return {**near((u, v + aside, h), (0, aside, 5), 25, size=(1920, 800)), **more}


VIEWS = {
    "v1_cab_60": near(CAB, (0, 5, 6), size=FILM),
    "v1_cab_15_front": near(CAB, (-12, 22, 6), 15, size=FILM),
    "v1_cab_15_wing": near(CAB, (5, 40, 4), 15, size=FILM),
    "v1_cab_60_night": near(CAB, (0, 5, 6), size=FILM, night=True, exposure=1.5),
    "v1_cab_15_wing_night": near(CAB, (5, 40, 4), 15, size=FILM, night=True, exposure=1.5),
    "v2_north_wall": solved((-55.42, 87.34, 1.51), (-66.06, 1.03, -0.02), 1754, (0, 280, 1300, 600), WALK),
    "v3_leaves": solved((-49.59, 68.85, 1.51), (-74.37, 1.27, -0.32), 1714, (0, 240, 1000, 560), WALK),
    "v4_north_wing": solved((-36.83, 59.93, 1.35), (-25.97, 1.12, -0.18), 1760, (500, 200, 1920, 800), WALK),
    "v5_front": solved((-204.43, 20.16, 3.82), (2.84, 2.26, -0.36), 1720, (1000, 480, 1500, 670), EVENING),
    "v6_plan": {"eye": (0, 9, 300), "yaw": 90, "pitch": -90, "flat": 100, "size": (1600, 1600), "light": NOON, **EXPOSURE},
    "v7_close": near((-20, 62, 2), (5, 45, 2.5), light=NORTH_WEST),
    "v8_air": near((70, -80, 45), (0, 0, 5), light=SOUTH_EAST),
    "v7_close_night": near((-20, 62, 2), (5, 45, 2.5), night=True, exposure=1.5),
    "v9_300_low": field(300, 5),
    "v9_300_low_aside": field(300, 5, aside=0.5),
    "v9_300_high": field(300, 40),
    "v9_300_high_aside": field(300, 40, aside=0.5),
    "v9_1km": field(1000, 40),
    "v9_3km": field(3000, 40, view=5, silhouette=True),
    "c_door": near((-32, 4, 2), (-20, -14, 5), 70),
    "c_shed": near((-42, 30, 6), (-26, 17, 3), 50, NORTH_WEST),
    "c_bands": near((-10, 38, 3), (2, 29.5, 5), 60, NORTH_WEST),
    "c_recess": near((-13, 38, 1.7), (-1, 28, 1.8), 60, NORTH_WEST),
    "c_awning": near((-10, 34, 8), (-6, 22.4, 9), 50, NORTH_WEST),
    "c_lamp": near((-25, 11, 8.6), (-22.3, 8.65, 9.7), 40),
    "c_wing_roof": near((-12, 34, 12), (4, 23, 7), 60, NORTH_WEST),
    "c_road_side": near((12, 68, 2), (12, 48, 2.5), 80, NORTH_WEST),
    "c_wing_east": near((38, 56, 5), (22, 38, 3), 60, sun(60, 35)),
    "c_back": near((60, 10, 12), (23, -4, 6), 70, sun(120, 40)),
    "c_south": near((20, -58, 8), (6, -28, 4), 70, sun(170, 40)),
    "c_solar": near((-6, -30, 17), (2, -12, 12), 60, sun(170, 40)),
}  # fmt: skip
PHOTO_CAMERAS = {  # solved on the corners checked here alone; the stills use later solutions, which fit the whole building
    "v2_north_wall": solved((-53.99, 85.10, 2.00), (-66.41, 0.70, -0.07), 1687, None, WALK),
    "v3_leaves": solved((-48.52, 67.56, 1.82), (-75.16, 1.06, 0.20), 1667, None, WALK),
    "v4_north_wing": solved((-32.23, 56.62, 2.00), (-24.38, 0.20, -0.07), 1503, None, WALK),
    "v5_front": VIEWS["v5_front"],
}
PHOTO_CHECKS = (  # still, corner, its pixel in the photo, how far off it may be: the camera's own error and two pixels
    ("v2_north_wall", (-22.6, RIDGE_V, RIDGE), (1061, 333), 4.5), ("v2_north_wall", (-22.6, 22.9, 10.41), (867, 359), 4.5),
    ("v2_north_wall", (-32.3, 18.45, 4.37), (1123, 501), 4.5), ("v3_leaves", (-22.6, RIDGE_V, RIDGE), (787, 285), 3.4),
    ("v3_leaves", (-22.6, 22.9, 10.41), (509, 284), 3.4), ("v3_leaves", (-22.6, -23.7, 10.41), (934, 420), 3.4),
    ("v4_north_wing", (2.05, 50.2, 3.96), (591, 457), 5.7), ("v4_north_wing", (2.05, 30.05, 6.43), (1314, 389), 5.7),
    ("v4_north_wing", (-5.4, 30.05, 6.43), (1518, 356), 5.7), ("v5_front", (-22.6, RIDGE_V, RIDGE), (1241, 508), 5.3),
    ("v5_front", (-22.6, 22.9, 10.41), (1023, 545), 5.3), ("v5_front", (-22.6, -23.7, 10.41), (1467, 542), 5.3),
)  # fmt: skip


def render(path, out, wanted, samples):
    views.clear_scene()
    views.load(path)
    land = views.ground()
    views.settings(samples)
    for name, view in VIEWS.items():
        if "all" in wanted or any(name.startswith(w) for w in wanted):
            land.hide_render = bool(view.get("silhouette"))  # the outline is judged alone
            views.still(out / f"{name}.png", view, NOON)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--views", default="")
    parser.add_argument("--samples", type=int, default=48)
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--install", action="store_true", help="also copy the GLB into the mod folder and put its entry in manifest.json")
    parser.add_argument("--draft", action="store_true", help="end well though a measure fails, so that a builder sends the files back")
    parser.add_argument("--break", dest="broken", choices=BREAKS, help="build it wrong on purpose, to see a gate fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    path = out / MODEL
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build(wanted.broken)], path)
        glb.slim(path, [name for name in MATERIALS if name not in (*RIBBED_MATERIALS, "shop_glass")])
    report = measure_hangar(path, out / "vine_jet_hangar_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","), wanted.samples)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))
    if wanted.install:
        if report.failed or wanted.broken:
            raise SystemExit("not installed: a measure failed, or it was built wrong on purpose")
        manifest.install(REPO / "scenery" / "KSTS", "KSTS", path, ENTRY, version=VERSION)


main()
