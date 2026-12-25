"""KLAX Theme Building: two crossing arches with a disc hung between their legs, a blue core and a patterned ring wall.

Run it headless in Blender 5.3 (docs/agents/modeller.md has the gate command):

    blender --background --factory-startup --python-exit-code 1 --python scripts/scenery/klax/theme_building.py -- --out .tmp/scenery/klax

    --out DIR      where the GLB, theme_building_measures.json and any stills go
    --install      also copy the GLB into the mod folder and put its entry in manifest.json
    --views a,b    also render these stills, or "all"
    --draft        do not fail the run when a measure fails
    --no-build     measure and render the GLB already in --out

How it is put together: arches, legs, webs and disc are one closed skin. An eighth of it is drawn as three sheets that
meet along edge curves (the ridge on top, the eye's edge and the lower edge), then mirrored and turned. The
eye's edge runs from the crown under the arch, round the nose and on as the upper edge of the disc's lip, so the leg's
side and the lip are one sheet. The restaurant with its bowl, the core, the base and the screen wall with its beam are
closed shapes of their own. The GLB is then read back from disk and measured.

Axes: metres, Z up, the centre at ground level is the origin. +X is the east leg, compass bearing 83.0, and +Y the
north leg, 353.0. Turns are degrees anticlockwise from +X.

Sources in the comments: "brief" is docs/modelling/briefs/klax-theme-building.md, "dossier" is
docs/modelling/dossiers/klax.md. L is lidar, M a photo with a solved camera, D a photo measured for the brief, F and S
estimates, "chosen" a choice made here.
"""

import argparse
import math
import sys
from itertools import pairwise
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
sys.dont_write_bytecode = True  # leave no cache folders in the repo

from common import glb, manifest, measure, textures, views
from common.mesh import GROUND_ROWS, Solid, ball, box, ground_shade, normalised, pillar, relief, to_object
from common.textures import blank, blend, line, rgb, to_linear, to_srgb

# ---------------------------------------------------------------- where it stands
AXIS = 83.0  # bearing of +X (dossier, L)
LATITUDE, LONGITUDE = 33.944139, -118.402479  # centre at ground (dossier, L)
REPLACES = ["way/37891817", "way/476168322"]  # brief; the second is the round base, which the app draws as a wall with windows 3 m high
SKIRT = -5.0  # look guide, section 8

# ---------------------------------------------------------------- arches
ARCH = [  # r and height of the top on the centre line (dossier, L)
    (0, 40.26), (4, 40.01), (8, 39.30), (12, 38.10), (16, 36.45), (18, 35.43), (19, 34.86), (20, 34.37), (24, 31.90), (28, 28.98), (32, 25.58),
    (34, 23.58), (36, 21.45), (38, 19.23), (40, 16.94), (42, 14.35), (44, 11.77), (46, 8.85), (48, 6.16), (50, 3.03), (51, 1.67),
]  # fmt: skip
LEG_DEPTH = 1.5  # from r 39 out (M)
NOSE = [(26.8, 28.2), (28.2, 27.0), (29.0, 25.6), (28.1, 24.2), (26.6, 23.6)]  # the eye's round end (M)
SOFFIT_AT = (0.70, 4, 7, 10, 13, 16, 19, 22, 24.5)  # where the eye's edge follows the arch's side edges
EDGE = 0.05  # rounding of the edges (brief)
EDGE_UNDER = 0.068  # its reach on the leg's lower side, whose angle with the leaning side is sharp (chosen)
# The arch's section is a kite, not the brief's flat top (decided on 24 December 2026): a ridge along the middle of the
# top, side edges, and a second ridge underneath. Lidar across all four legs, the photos of 23 February 2007 and 5 July
# 2019 and the aerial of 9 April 2026 agree on it. By r: half the width at the side edges, how far they lie under the
# top, and the whole depth in the middle (D, te07_o.jpg; L).
KITE_HALF = [(0, 0.70), (12, 0.75), (16, 0.82), (20, 0.90), (26, 1.2), (30, 1.4)]
KITE_EDGE = [(0, 0.56), (5, 0.56), (8, 0.60), (12, 0.68), (16, 0.78), (20, 0.90), (26.8, 1.7)]
KITE_DEPTH = [(0, 1.20), (5, 1.22), (8, 1.30), (12, 1.40), (16, 1.55), (20, 1.75), (24, 2.05), (26.8, 2.5)]
KITE_BEND = 1.94  # how much steeper the web's side gets towards its lower edge (L, r 26 to 32); 0 is flat
RIDGE_FLAT = 0.03  # half the width of the rounded ridge (chosen)
NOSE_SWELL = 0.80  # how far the round nose stands out in its middle (D, te07_o.jpg)

# ---------------------------------------------------------------- web and disc
# Half the leg's width along its lower edge (L, the table halved and smoothed: the steps of 0.1 m in it are the lidar's).
WEB = [(28, 2.75), (30, 2.30), (32, 1.95), (34, 1.72), (36, 1.51), (38, 1.35), (40, 1.24), (42, 1.18), (44, 1.145), (46, 1.01), (48, 0.885), (50, 0.875), (54, 0.875)]  # fmt: skip
DISC_EDGE, OUTLINE = 23.95, [(15, 24.2), (10, 25.4)]  # between the legs, and by angle from the nearest leg (L)
UNDERSIDE = [  # height of the lower side along each leg: disc (F), web (M), then the leg's own depth
    (17.0, 21.70), (19.5, 22.07), (22.0, 22.43), (23.95, 22.69), (26.0, 22.75), (28.0, 22.60), (30.0, 22.25), (32.0, 21.70), (34.0, 20.95),
    (35.5, 19.90), (37.0, 18.52),
]  # fmt: skip
DISC_TOP = [(13.4, 25.1), (14, 24.93), (16, 24.5), (18, 24.15), (20, 23.8), (22, 23.45), (23.9, 23.2), (26.5, 23.05)]  # between the legs (L)
LEG_LINE = [(24.5, 23.72), (22, 23.88), (20, 24.06), (18, 24.29), (16, 24.57), (14, 24.94), (13.4, 25.1)]  # along each leg (L: 23.7 at r 26)
STRIP_END = 25.8  # where the leg's rows across give way to rays from the centre (chosen)
WEB_FOOT = 29.3  # where the web's lower edge stands under the nose's tip (chosen)
LEG_SWELL = (5.5, 20.1)  # degrees from the leg between which the disc's top comes down from the leg's line (chosen)
LIP_ROUND = 0.13  # rounding of the lip's two edges between the legs (chosen: the lip is 0.5 m thick)
GUTTER_BAND, GUTTER_FROM = (0.85, 2.25), 21.5  # distance from the edge that the drawn step covers, and the first angle from a leg (chosen)

# ---------------------------------------------------------------- deck, restaurant and core
KERB, KERB_IN, KERB_TOP, DECK = 13.4, 13.2, 25.1, 24.25  # L, M
POSTS, POST, RAIL_AT, RAIL_TOP = 82, 0.06, 13.5, 26.4  # M, brief
PANES, GLASS_HEAD, GLASS_SILL = 60, (17.0, 21.7), (15.4, 18.9)  # M
MULLION, BAR_AT = 0.10, 0.9  # brief; the level bar's height over the sill (D, n16_o.jpg)
RIM = [(15.4, 18.9), (15.43, 18.72), (15.33, 18.48), (15.08, 18.25), (14.7, 18.1)]  # rounded (M at both ends, the rest chosen)
BOWL_FOOT = 17.0  # at the core (M)
CORE, CORE_TOP, CORE_BAND = 5.2, 30.9, 0.5  # L, M; the grey band (D, f25b_o.jpg)
CAP, CAP_TOP = 1.0, 31.5  # L
DOORS, DOOR, DOOR_DEEP = (30, 150, 210, 330), (1.2, 2.2), 0.10  # S, from te07_o.jpg
RIB, RIB_DEEP, RIBS = 0.6, 0.08, 16  # brief; RIBS fill the sheet's width

# ---------------------------------------------------------------- base and screen wall
BASE, ROOF, PARAPET, PARAPET_THICK, ROOF_BACK = 31.5, 6.3, 7.45, 0.3, 0.60  # L, brief
ENTRANCE = (9.0, 5.0, 6.0, 0.3, 4.5)  # width at the wall and at the back, depth, floor, head (S)
BAY, BAY_TOP, BAY_DEEP = (152, 205), 4.2, 1.0  # the open loading bay on the west: turns, head and depth (D, us17_o.jpg; the end at 205 S)
WALL, WALL_THICK, WALL_TOP = 36.65, 0.30, 8.6  # L, S
BEAM_WIDE, BEAM_TOP = 1.0, 9.05  # L
STRETCHES = ((4.7, 85.3), (94.7, 155.0), (202.0, 265.3), (274.7, 355.3))  # where the wall stands (brief)
WEST_POSTS, WEST_POST = (163, 175, 185, 197), 0.5  # L, S
HOLE, HOLE_CORNER, HOLE_EVERY, HOLE_ROWS, HOLE_LOWEST = 0.42, 0.14, 0.59, 14, 0.45  # D, M
TILE_FOOT = HOLE_LOWEST - HOLE_EVERY / 2

# ---------------------------------------------------------------- on the crown
LAMP_POST, LAMP_POST_TOP, LAMP_SIZE, LAMP_APART, LAMP_Z = 0.08, 41.0, 0.5, 0.6, 41.3  # brief
VENT, VENT_DEEP = 0.6, 0.15  # brief

# ---------------------------------------------------------------- colours (brief, "Materials")
SHELL, UNDER, BLUE = "#EAE7DE", "#CFC9BB", "#5070B4"  # the brief's #CFC9BA is C* 8.2, over its own limit of 8
SILL_GLASS, HEAD_GLASS, PALE_BAR = "#14191C", "#2A3338", "#B8B4A8"
WHITE, HOLE_COLOUR, GREY, DECK_COLOUR = "#E2DFD6", "#6E6A61", "#9E9B90", "#858276"
RAIL, DARK = "#4A5054", "#3A3C3E"  # one material: its colour is the rail's, and the darker recesses are tinted by the vertices
GLASS_GLOW, SILL_GLOW = np.array((0.100, 0.085, 0.065)), 0.65  # at the head, and the sill's share of it
# The violet floodlight on the undersides, by the owner's ruling, in the colours of n16_o.jpg (brief, "Night").
VIOLET_DISC, VIOLET_EDGE = np.array((0.106, 0.045, 0.309)), 0.70  # at the glass head, and the lip's share of it
VIOLET_LEGS = [(28.0, 0.30), (36.0, 0.12), (44.0, 0.0)]  # its share by distance along each leg
VIOLET_BOWL, VIOLET_CORE, VIOLET_BLEND = np.array((0.144, 0.038, 0.376)), np.array((0.345, 0.086, 0.145)), 5.0
VIOLET_RIM = (14.7, 0.40)  # where the bowl's glow starts to fall, and what is left of it at the sill

# ---------------------------------------------------------------- texture sheet
# Rows are pixels from the bottom.
SHEET_WIDTH, SHEET_HEIGHT = 2048, 1024
STRIPS = {"shell": (8, 88), "gutter": (104, 264), "core": (280, 376)}
PANE_SPOT, SHOP_SPOT = (24, 528, 216, 412), (280, 528, 560, 470)  # left, foot, width, height
PLAIN_GLASS = (880, 528, 64, 64)
SHEET_PAD = 16
# The violet gradients run along the sheet over GLOW_SPAN (left and width) in panels far higher than they need: from far
# off the app reads a shrunk copy of the sheet, in which a thin strip mixes with whatever lies beside it.
GLOW_PANELS, GLOW_SIDES, GLOW_SPAN = {"disc": (528, 760), "bowl": (776, 1008)}, (1000, 2032), (1260, 512)
RIB_FACE = 0.5  # the middle of a rib's plain face, in parts of a rib


# ================================================================ curves
class Spline:
    """A smooth curve (natural cubic spline) through points. It runs straight on past both ends."""

    def __init__(self, at, points):
        self.at, self.points = np.asarray(at, float), np.asarray(points, float)
        if self.points.ndim == 1:
            self.points = self.points[:, None]
        n, gap = len(self.at), np.diff(self.at)
        rise = np.diff(self.points, axis=0) / gap[:, None]
        a, b = np.eye(n), np.zeros_like(self.points)
        for i in range(1, n - 1):
            a[i, i - 1 : i + 2] = gap[i - 1], 2 * (gap[i - 1] + gap[i]), gap[i]
            b[i] = 6 * (rise[i] - rise[i - 1])
        self.bend = np.linalg.solve(a, b)

    def _piece(self, t):
        i = np.clip(np.searchsorted(self.at, t, "right") - 1, 0, len(self.at) - 2)
        return i, (self.at[i + 1] - self.at[i])[:, None]

    def __call__(self, t):
        t = np.atleast_1d(np.asarray(t, float))
        held = np.clip(t, self.at[0], self.at[-1])
        i, gap = self._piece(held)
        s, u = (self.at[i + 1] - held)[:, None] / gap, (held - self.at[i])[:, None] / gap
        curve = ((s**3 - s) * self.bend[i] + (u**3 - u) * self.bend[i + 1]) * gap**2 / 6
        value = s * self.points[i] + u * self.points[i + 1] + curve
        return value + self.slope(held) * (t - held)[:, None]

    def slope(self, t):
        t = np.clip(np.atleast_1d(np.asarray(t, float)), self.at[0], self.at[-1])
        i, gap = self._piece(t)
        s, u = (self.at[i + 1] - t)[:, None] / gap, (t - self.at[i])[:, None] / gap
        return (self.points[i + 1] - self.points[i]) / gap + gap / 6 * ((3 * u**2 - 1) * self.bend[i + 1] - (3 * s**2 - 1) * self.bend[i])


def through(points):
    """A smooth curve through points in a plane, by the distance along it."""
    points = np.asarray(points, float)
    return Spline(np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]), points)


def height_line(points):
    """A smooth line through points given as distance and height, as a function."""
    made = Spline(*zip(*points))
    return lambda r: made(r)[:, 0] if np.ndim(r) else float(made(r)[0, 0])


class Steady:
    """A curve through points that never overshoots them (Fritsch and Carlson's slopes)."""

    def __init__(self, points):
        self.x, self.y = (np.array(c, float) for c in zip(*points))
        rise = np.diff(self.y) / np.diff(self.x)
        self.slope = np.concatenate([[rise[0]], [0 if a * b <= 0 else 2 * a * b / (a + b) for a, b in pairwise(rise)], [rise[-1]]])

    def __call__(self, x):
        i = min(max(int(np.searchsorted(self.x, x, "right")) - 1, 0), len(self.x) - 2)
        gap = self.x[i + 1] - self.x[i]
        t = (min(max(x, self.x[0]), self.x[-1]) - self.x[i]) / gap
        a, b, c, d = 2 * t**3 - 3 * t**2 + 1, t**3 - 2 * t**2 + t, 3 * t**2 - 2 * t**3, t**3 - t**2
        return a * self.y[i] + b * gap * self.slope[i] + c * self.y[i + 1] + d * gap * self.slope[i + 1]


def ease(x, low, high):
    """0 below low, 1 above high, and smooth between."""
    t = min(max((x - low) / (high - low), 0), 1)
    return t * t * (3 - 2 * t)


def polar(r, turn):
    return np.array([r * math.cos(math.radians(turn)), r * math.sin(math.radians(turn))])


_table = np.array(ARCH, float)
# One smooth curve through the 21 points: even in r, so that it is level at the crown. It misses none by more than 0.1 m.
_powers = lambda r: np.stack([(np.asarray(r, float) / 50) ** (2 * k) for k in range(6)], -1)
_arch = np.linalg.lstsq(_powers(_table[:, 0]), _table[:, 1], rcond=None)[0]
FOOT_AT = 51.0  # from here the leg runs straight on at its own slope
_foot_slope = float((_powers(FOOT_AT) - _powers(FOOT_AT - 0.01)) @ _arch / 0.01)


def arch_top(r):
    r = np.asarray(r, float)
    value = _powers(np.minimum(r, FOOT_AT)) @ _arch + np.maximum(r - FOOT_AT, 0) * _foot_slope
    return value if value.ndim else float(value)


_depth = Steady(KITE_EDGE)
_eye_points = [(x, arch_top(x) - _depth(x)) for x in SOFFIT_AT] + NOSE + LEG_LINE
eye_line = through(_eye_points)  # r and height: under the arch, round the nose, and back along the disc's top
_eye_t = np.linspace(0, eye_line.at[-1], 6001)
_eye_p = eye_line(_eye_t)
NOSE_TIP = float(_eye_t[_eye_p[:, 0].argmax()])
_under = height_line(UNDERSIDE + [(r, arch_top(r) - LEG_DEPTH) for r in (39, 41, 43, 45, 47, 49, 51, 53)])
under = _under
disc_top = height_line(DISC_TOP)


def leg_line(r):
    """The disc's top along a leg."""
    back = _eye_t > NOSE_TIP
    return float(np.interp(r, _eye_p[back, 0][::-1], _eye_p[back, 1][::-1]))


_circle = [polar(DISC_EDGE, turn) for turn in range(70, 15, -5)]
_outline = through([*_circle, *(polar(r, turn) for turn, r in OUTLINE), *WEB])
_outline_p = _outline(np.linspace(0, _outline.at[-1], 6001))
_leg_part = _outline_p[:, 0] > 24.6


def web_half(x):
    """Half the width along the leg's lower edge."""
    return float(np.interp(x, _outline_p[_leg_part, 0], _outline_p[_leg_part, 1]))


def outline_at(turn):
    """The point of the disc's outline at an angle from the leg."""
    angles = np.degrees(np.arctan2(_outline_p[:, 1], _outline_p[:, 0]))
    return np.array([np.interp(turn, angles[::-1], _outline_p[::-1, k]) for k in (0, 1)])


_kite_half, _kite_depth = Steady(KITE_HALF), Steady(KITE_DEPTH)
_kite_wide = Steady([(20, 2.85), (24, 2.85), (27, 2.75), (29, 2.52)])


def side_half(x, z, over_eye=False):
    """Half the width at a height under the ridge: flat faces, but steeper towards the lower edge at the web."""
    drop, deep = arch_top(x) - z, arch_top(x) - under(x)
    wide = _kite_wide(x) if over_eye and x < 29.0 else web_half(x)
    part, bend = drop / deep, KITE_BEND * (1 - ease(x, 30.0, 37.0))
    web = wide * (1 + bend) * part / (1 + bend * part)
    if not over_eye or x > 27.0:
        return web
    share = ease(x, 20.0, 27.0)
    return (1 - share) * _kite_half(x) * drop / _depth(x) + share * web


# ================================================================ sheets of faces
class Weave:
    """Faces that are shaded smooth within a group. The normals come from the finished faces, so at the end of a sheet
    they are the sheet's own and never those of a point past its end."""

    def __init__(self, name):
        self.name, self.faces = name, []

    def face(self, points, group, material, uvs=None, shade=1.0, facing=None):
        """group is a name, None for a flat face, or a list with the group of each corner (a rounded edge)."""
        points = [np.asarray(p, float) for p in points]
        n = len(points)
        groups = list(group) if isinstance(group, list) else [group] * n
        uvs = [SPOTS.get(material, (0.5, 0.5))] * n if uvs is None else list(uvs)
        shades = (
            [shade] * n if np.ndim(shade) == 0 or (np.ndim(shade) == 1 and len(shade) == 3 and np.ndim(shade[0]) == 0 and n != 3) else list(shade)
        )
        flat = sum(np.cross(points[i] - points[0], points[i + 1] - points[0]) for i in range(1, n - 1))
        if np.linalg.norm(flat) < 1e-9:
            return
        if facing is not None and flat @ np.asarray(facing, float) < 0:
            points, uvs, shades, groups, flat = points[::-1], uvs[::-1], shades[::-1], groups[::-1], -flat
        self.faces.append((points, groups, material, uvs, shades, flat, isinstance(group, list)))

    def solid(self):
        key = lambda p: tuple((np.round(p, 5) + 0.0).tolist())
        around = {}
        for points, groups, _, _, _, flat, rounded in self.faces:
            if not rounded:
                for p, group in zip(points, groups):
                    if group is not None:
                        around.setdefault((key(p), group), []).append(flat)
        made = Solid(self.name)
        for points, groups, material, uvs, shades, flat, _ in self.faces:
            normals = []
            for p, group in zip(points, groups):
                near = np.array(around.get((key(p), group), [flat]))
                unit = normalised(near)
                own = normalised(flat)
                kept = unit @ own > 0.5
                normals.append(normalised(near[kept].sum(0)) if kept.any() else normalised(near.sum(0)))
            made.face(points, material, uvs, normals, shades)
        return made


def rings(weave, profile, turns, group, material, uv=None, shade=None, closed=True):
    """Bands round the centre between the points of a profile (r and height), each band facing left of its run as seen
    with the centre on the left: a profile that climbs faces outward."""
    shade = shade or (lambda p: 1.0)
    turns = list(turns)
    spans = list(zip(turns, turns[1:] + [turns[0] + 360])) if closed else list(pairwise(turns))
    for (r0, z0), (r1, z1) in pairwise(profile):
        for a, b in spans:
            spots = [(r0, z0, a), (r0, z0, b), (r1, z1, b), (r1, z1, a)]
            points = [np.append(polar(r, t % 360), z) for r, z, t in spots]
            weave.face(points, group, material, uv and [uv(*spot) for spot in spots], [shade(p) for p in points])


def disc_cap(weave, r, z, turns, material, up=True):
    """A level round face."""
    centre = np.array([0, 0, z])
    for a, b in zip(turns, list(turns[1:]) + [turns[0]]):
        weave.face([centre, np.append(polar(r, a), z), np.append(polar(r, b), z)], "cap", material, None, 1.0, (0, 0, 1 if up else -1))


def tint(wanted, base):
    """The vertex colour that turns one base colour into a darker one."""
    return to_linear(rgb(wanted)) / to_linear(rgb(base))


def row(strip, part):
    low, high = STRIPS[strip]
    return (low + (high - low) * part) / SHEET_HEIGHT


def glow_uv(panel, part):
    """A place on a violet gradient, by its part of the way from the middle of the building outward."""
    return ((GLOW_SPAN[0] + GLOW_SPAN[1] * part) / SHEET_WIDTH, sum(GLOW_PANELS[panel]) / 2 / SHEET_HEIGHT)


def glow_where(panel):
    """The pixels of a violet panel."""
    return slice(*GLOW_PANELS[panel]), slice(*GLOW_SIDES)


def tile_uv(spot, across, up):
    left, foot, wide, high = spot
    return ((left + across * wide) / SHEET_WIDTH, (foot + up * high) / SHEET_HEIGHT)


SPOTS = {
    "shell": (0.5, row("shell", 0.5)),
    "core": (RIB_FACE / RIBS, row("core", 0.5)),
    "glass": tile_uv(PLAIN_GLASS, 0.5, 0.5),
}
DARK_TINT, DECK_TINT, UNDER_TINT = tint(DARK, RAIL), tint(DECK_COLOUR, GREY), tint(UNDER, SHELL)


# ================================================================ arches, webs and disc
ACROSS, WEB_ROWS = 4, 3  # faces across half a leg's lower side and the nose, and up each part of its side


def spread(count, low, high, weight):
    """Parameters from low to high whose steps are short where the weight is large."""
    t = np.linspace(low, high, 2001)
    grown = np.concatenate([[0], np.cumsum([0.5 * (weight(a) + weight(b)) for a, b in pairwise(t)])])
    return np.interp(np.linspace(0, grown[-1], count + 1), grown, t)


def nearest(line, xs, point):
    """Where on a line (a function of r) the point's shortest way meets it."""
    z = line(xs)
    return float(xs[np.hypot(xs - point[0], z - point[1]).argmin()])


def eye_curvature(t):
    a, b = eye_line.slope(t - 0.05)[0], eye_line.slope(t + 0.05)[0]
    return abs(a[0] * b[1] - a[1] * b[0]) / 0.1


def disc_height(r, turn):
    """The disc's top at a distance and an angle from the nearest leg."""
    return disc_top(r) + (leg_line(r) - disc_top(r)) * (1 - ease(turn, *LEG_SWELL))


def outline_distance(p):
    """How far a point lies inside the outline, seen from above."""
    x, y = sorted((abs(p[0]), abs(p[1])), reverse=True)
    return float(np.hypot(_outline_p[:, 0] - x, _outline_p[:, 1] - y).min())


def patches(p):
    """Slow changes of tone over the plaster, from 0 to 1."""
    x, y = p[0], p[1]
    wave = math.sin(0.42 * x + 1.3 * math.sin(0.23 * y + 0.7)) + math.sin(0.37 * y - 0.9 + 1.1 * math.sin(0.31 * x)) + math.sin(0.71 * (x - y) + 2)
    return (wave + 3) / 6


def plaster(p):
    return (1 - 0.045 * patches(p)) * ground_shade(p[2] if p[2] < 1.4 else 1.4)


def under_shade(p):
    """The duller lower side: it fades in over 2 m from the lip, and out again along the web."""
    reach = max(abs(p[0]), abs(p[1]))
    amount = ease(outline_distance(p), 0.0, 2.0) * (1 - ease(reach, 26.0, 31.0))
    tone = plaster(p) * (1 - amount) + ground_shade(min(p[2], 1.4)) * (1 + 0.045 * (0.5 - patches(p))) * amount  # its mean is the brief's colour
    return tone * (1 + (UNDER_TINT - 1) * amount)


def gutter_uv(p):
    """A place on the drawn step: along the disc's edge between two legs, and in from the edge."""
    turn = math.degrees(math.atan2(p[1], p[0])) % 90
    first = GUTTER_TURNS[0]
    return (0.01 + 0.98 * (turn - first) / (90 - 2 * first), row("gutter", 0.04 + 0.92 * (DISC_EDGE - math.hypot(p[0], p[1]) - GUTTER_BAND[0]) / (GUTTER_BAND[1] - GUTTER_BAND[0])))  # fmt: skip


GUTTER_TURNS = [0.0]


def disc_glow_uv(p):
    """A place on the disc's gradient: 0 at the glass head, 0.6 at the lip, and on to 1 where the light ends on the leg."""
    r, reach = math.hypot(p[0], p[1]), max(abs(p[0]), abs(p[1]))
    part = 0.6 * min(max((r - GLASS_HEAD[0]) / (DISC_EDGE - GLASS_HEAD[0]), 0), 1)
    return glow_uv("disc", part + 0.4 * min(max((reach - 25.0) / 19.0, 0), 1))


def eighth():
    """An eighth of the skin, from the middle of the east leg to halfway to the north leg: rows of points for each sheet.

    Returns faces as (points, groups, kind). Rounded edges join the sheets.
    """
    faces = []

    def sheet(rows, group, kind=None):
        for low, high in pairwise(rows):
            for (a, b), (d, c) in zip(pairwise(low), pairwise(high)):
                faces.append(([a, b, c, d], group, kind))

    def rounded(one, two, groups):
        for (a, b), (d, c) in zip(pairwise(one), pairwise(two), strict=True):
            faces.append(([a, b, c, d], [groups[0], groups[0], groups[1], groups[1]], "under" if groups[0] == "under" else None))

    # The eye's edge: from the crown to the nose's tip, and from there back to the end of the leg's rows.
    weight = lambda t: 0.85 + 4.2 * float(eye_curvature(t))
    back = _eye_t > NOSE_TIP
    at_x = lambda x: float(np.interp(-x, -_eye_p[back, 0], _eye_t[back]))
    upper, lower = spread(38, 0.0, NOSE_TIP, weight), spread(15, NOSE_TIP, at_x(STRIP_END), weight)
    xs = np.linspace(0.02, 53, 20001)
    on_side = lambda x, z, over=False: np.array([x, side_half(x, z, over), z])

    def away(t):
        """The way from the opening into the leg's side, seen square on."""
        way = eye_line.slope(t)[0]
        return np.array([-way[1], way[0]]) / np.linalg.norm(way)

    # From the nose the edge runs on as the upper edge of the disc's lip, on one curve.
    first = math.degrees(math.atan2(web_half(STRIP_END), STRIP_END))
    turns = [float(t) for t in spread(20, first, 45, lambda t: 1 + 1.6 * math.exp(-(((t - 11) / 7) ** 2)))]
    gutter = next(k for k, t in enumerate(turns) if t >= GUTTER_FROM)
    GUTTER_TURNS[0] = turns[gutter]
    guides = [on_side(*eye_line(at_x(x))[0]) for x in (28.0, 27.6, 27.2, 26.8)]
    for turn, inside in ((12.5, 0.16), (16.0, 0.04), (20, 0), (25, 0), (30, 0), (37, 0), (45, 0), (53, 0)):
        p, along = outline_at(turn), normalised(outline_at(turn + 0.1) - outline_at(turn - 0.1))
        p = p - inside * np.array([along[1], -along[0]])
        guides.append(np.array([*p, disc_height(float(np.hypot(*p)), turn if turn <= 45 else 90 - turn)]))
    run = through(guides)
    run = run(np.linspace(0, run.at[-1], 4001))
    run_turn = np.degrees(np.arctan2(run[:, 1], run[:, 0]))

    eye_edge = [on_side(*eye_line(t)[0], True) for t in upper]
    for t in lower[1:]:
        x, z = eye_line(t)[0]
        eye_edge.append(on_side(x, z) if x > 26.8 else np.array([x, *(np.interp(-x, -run[:, 0], run[:, k]) for k in (1, 2))]))
    eye_side = []
    for t, p in zip([*upper, *lower[1:]], eye_edge):
        x, z = p[[0, 2]] + EDGE * away(t)
        eye_side.append(on_side(x, z, t <= NOSE_TIP))
    lip_top = [eye_edge[-1], *(np.array([np.interp(turn, run_turn, run[:, k]) for k in range(3)]) for turn in turns[1:])]

    # Upper part: the arch over the eye.
    top_x = [0.0, *(nearest(arch_top, xs, eye_line(t)[0]) for t in upper[1:])]
    low_x = [WEB_FOOT + (STRIP_END - WEB_FOOT) * (t - lower[0]) / (lower[-1] - lower[0]) for t in lower]
    start_down = EDGE + RIDGE_FLAT
    side_rows = []
    for x, s in zip(top_x, eye_side):
        a, b = np.array([x, arch_top(x)]), s[[0, 2]]
        start = a + start_down * normalised(b - a)
        side_rows.append([on_side(*(start + (b - start) * k / WEB_ROWS), True) for k in range(WEB_ROWS)] + [s])
    # The two arches meet in a valley over the diagonal.
    half = side_rows[0][-1][1]
    side_rows[0] = [np.array([y, y, arch_top(y) - _depth(0) * y / _kite_half(0)]) for y in np.linspace(start_down, half, WEB_ROWS + 1)]
    eye_side[0] = side_rows[0][-1]
    sheet(side_rows, "side")

    # The leg below the nose. Its last columns lie level, where the tone changes at the ground.
    foot_z = GROUND_ROWS[::-1]
    where = lambda line, z: float(np.interp(-z, -line(xs[xs > 25]), xs[xs > 25]))
    shares = spread(26, 0, 1, lambda t: 1 + 1.6 * math.exp(-(((t - 0.18) / 0.16) ** 2)))  # closest where the lower side turns down
    tops = [*(top_x[-1] + (where(arch_top, foot_z[0]) - top_x[-1]) * shares), *(where(arch_top, z) for z in foot_z[1:])]
    lows = [*(low_x[0] + (where(under, foot_z[0]) - low_x[0]) * shares), *(where(under, z) for z in foot_z[1:])]
    leg_rows, tip = [], eye_side[len(upper) - 1][[0, 2]]
    for i, (x, w) in enumerate(zip(tops, lows)):
        a, b = np.array([x, arch_top(x)]), np.array([w, under(w)])
        a, b = a + start_down * normalised(b - a), b + EDGE * normalised(a - b)
        if i == 0:
            part = np.linalg.norm(tip - a) / (np.linalg.norm(tip - a) + np.linalg.norm(tip - b))
            kink = tip - (a + (b - a) * part)
        middle = a + (b - a) * part + kink * max(1 - i / 7, 0) ** 2
        column = [a + (middle - a) * k / WEB_ROWS for k in range(WEB_ROWS)] + [middle + (b - middle) * k / WEB_ROWS for k in range(WEB_ROWS + 1)]
        leg_rows.append([on_side(*p) for p in column])
    leg_rows[0][: WEB_ROWS + 1] = side_rows[-1]
    leg_rows.append([p * [1, 1, 0] + [0, 0, SKIRT] for p in leg_rows[-1]])
    sheet(leg_rows, "side")

    # The leg's side runs on as the disc's lip.
    round_low = lambda turn: EDGE + (LIP_ROUND - EDGE) * ease(turn, first, 20)
    web_low = [np.array([x, web_half(x), under(x)]) for x in low_x]
    lip_low = [web_low[-1]]
    for turn in turns[1:]:
        p = outline_at(turn)
        lip_low.append(np.array([*p, under(float(np.hypot(*p)))]))
    lip_side = []
    for i, (n, b) in enumerate(zip([*eye_edge[len(upper) - 1 :], *lip_top[1:]], [*web_low, *lip_low[1:]], strict=True)):
        k = i - (len(web_low) - 1)
        size = round_low(turns[max(k, 0)])
        start = eye_side[len(upper) - 1 + i] if n[0] > 26.8 and k <= 0 else n + size * normalised(b - n)
        eye_side[len(upper) - 1 + i :] = [start, *eye_side[len(upper) + i :]]
        end = b + size * normalised(start - b)
        points = [start + (end - start) * j / WEB_ROWS for j in range(WEB_ROWS + 1)]
        if k <= 0:  # from flat across to the web's own side
            own = ease(n[0], STRIP_END, 27.6)
            points[1:] = [p * [1, 1 - own, 1] + [0, own * side_half(p[0], p[2]), 0] for p in points[1:]]
        lip_side.append(points)
    lip_side[0] = leg_rows[0][WEB_ROWS:]
    sheet(lip_side, "side")

    # The rounded ridge.
    ridge = [np.array([x, 0, arch_top(x) - 0.012]) for x in [*top_x, *tops[1:]]]
    ridge.append(ridge[-1] * [1, 1, 0] + [0, 0, SKIRT])
    rounded(ridge, [r[0] for r in [*side_rows, *leg_rows[1:]]], ("ridge", "side"))

    # Under the arch, round the nose, and the disc's top. The middle stands out from the edges.
    eye_rows, all_t = [], [*upper, *lower[1:]]
    for i, (t, p) in enumerate(zip(all_t, eye_edge)):
        middle_z = p[2] if t <= NOSE_TIP else float(eye_line(t)[0, 1])
        if t <= NOSE_TIP:  # straight down under the arch, then square to the nose
            slant = eye_line.slope(t)[0]
            level = (_kite_depth(p[0]) - _depth(p[0])) * abs(slant[0]) / float(np.linalg.norm(slant))
            swell = level + (NOSE_SWELL - level) * ease(p[0], 21.0, 27.0)
        else:
            swell = NOSE_SWELL * (1 - ease(t, NOSE_TIP, at_x(26.4)))
        sharp = 1.12 + 0.75 * ease(p[0], 17.0, 28.0)
        out, wide = away(t), p[1] - EDGE
        line_up = []
        for k in range(ACROSS, -1, -1):
            share = k / ACROSS
            shift = -swell * (1 - share**sharp) * out
            line_up.append(np.array([p[0] + shift[0], wide * share, middle_z + (p[2] - middle_z) * share + shift[1]]))
        if i == 0:
            line_up = [np.array([q[1], q[1], q[2]]) for q in line_up]
        eye_rows.append(line_up)
    sheet(eye_rows, "eye")
    rounded([r[0] for r in eye_rows], eye_side[: len(eye_rows)], ("eye", "side"))
    out_edge = [*eye_rows[-1][::-1]]
    for turn, p in zip(turns[1:], lip_top[1:]):
        r = float(np.hypot(p[0], p[1])) - round_low(turn)
        a = math.degrees(math.atan2(p[1], p[0]))
        out_edge.append(np.array([*polar(r, a), disc_height(r, a)]))
    rays = []
    for p in out_edge:
        r, a = float(np.hypot(p[0], p[1])), math.degrees(math.atan2(p[1], p[0]))
        stop = max(r + (LIP_ROUND if a > first + 0.1 else 0) - GUTTER_BAND[1], KERB + 1)
        if a > turns[gutter] - 0.01:
            stop = DISC_EDGE - GUTTER_BAND[1]
        at = [KERB, *(KERB + (stop - KERB) * f for f in (0.09, 0.30, 0.54, 0.78)), stop, stop + GUTTER_BAND[1] - GUTTER_BAND[0]]
        rays.append([np.array([*polar(q, a), disc_height(q, a)]) for q in at] + [p])
        rays[-1][0][2] = KERB_TOP
    for j, (one, two) in enumerate(pairwise(rays)):
        for k in range(len(one) - 1):
            drawn = "gutter" if k == len(one) - 3 and j >= ACROSS + gutter else None
            faces.append(([one[k], one[k + 1], two[k + 1], two[k]], "eye", drawn))
    rounded([r[-1] for r in rays[ACROSS:]], [r[0] for r in lip_side[len(web_low) - 1 :]], ("eye", "side"))

    # The lower side of leg and disc.
    leg_low = [np.array([x, web_half(x), under(x)]) for x in lows[::-1]] + web_low[1:]
    low_rows = [[np.array([p[0], (p[1] - EDGE_UNDER) * k / ACROSS, p[2]]) for k in range(ACROSS + 1)] for p in leg_low]
    low_rows.insert(0, [p * [1, 1, 0] + [0, 0, SKIRT] for p in low_rows[0]])
    sheet(low_rows, "under", "under")
    beside = [r[-1] for r in leg_rows[::-1]] + [r[-1] for r in lip_side[1 : len(web_low)]]
    rounded([r[-1] for r in low_rows], beside, ("under", "side"))
    out_edge = [*low_rows[-1]]
    for turn, p in zip(turns[1:], lip_low[1:]):
        r, a = float(np.hypot(p[0], p[1])) - round_low(turn), math.degrees(math.atan2(p[1], p[0]))
        out_edge.append(np.array([*polar(r, a), under(r)]))
    spokes = []
    for p in out_edge:
        r, a = float(np.hypot(p[0], p[1])), math.degrees(math.atan2(p[1], p[0]))
        at = [GLASS_HEAD[0], *(GLASS_HEAD[0] + (r - 2.0 - GLASS_HEAD[0]) * f for f in (0.5, 1.0)), r - 1.3, r - 0.6]
        spokes.append([np.array([*polar(q, a), under(q)]) for q in at] + [p])
    for one, two in pairwise(spokes):
        for k in range(len(one) - 1):
            faces.append(([one[k], one[k + 1], two[k + 1], two[k]], "under", "under"))
    rounded([r[-1] for r in spokes[ACROSS:]], [r[-1] for r in lip_side[len(web_low) - 1 :]], ("under", "side"))

    # Under the ground the leg is closed.
    middle = (ridge[-1] + low_rows[0][0]) / 2
    faces.extend(([middle, a, b], None, "foot") for a, b in pairwise([ridge[-1], *leg_rows[-1], *low_rows[0][::-1]]))
    inner_turns = [math.degrees(math.atan2(p[1], p[0])) for p in (r[0] for r in rays)]
    under_turns = [math.degrees(math.atan2(p[1], p[0])) for p in (r[0] for r in spokes)]
    return faces, inner_turns, under_turns


def turned_alike(faces):
    """Lists the corners of every face anticlockwise as seen from outside, working on from one face to the next."""
    key = lambda p: tuple((np.round(p, 5) + 0.0).tolist())
    rings_of = []
    for points, _, _ in faces:
        ring = [key(p) for p in points]
        rings_of.append([p for i, p in enumerate(ring) if p != ring[i - 1]])
    beside = {}
    for f, ring in enumerate(rings_of):
        for a, b in zip(ring, ring[1:] + ring[:1]):
            beside.setdefault(frozenset((a, b)), []).append((f, (a, b)))
    # The first face is known: the disc's top looks up.
    first = next(f for f, (points, group, _) in enumerate(faces) if group == "eye" and points[0][2] < 25.2 and points[0][0] < 20)
    points = faces[first][0]
    flip = {first: np.cross(points[1] - points[0], points[2] - points[0])[2] < 0}
    line_up = [first]
    while line_up:
        f = line_up.pop()
        ring = rings_of[f]
        for a, b in zip(ring, ring[1:] + ring[:1]):
            for g, edge in beside[frozenset((a, b))]:
                if g not in flip:
                    flip[g] = flip[f] ^ (edge == (a, b))
                    line_up.append(g)
    done = []
    for f, (points, group, kind) in enumerate(faces):
        if flip[f]:
            points, group = points[::-1], group[::-1] if isinstance(group, list) else group
        done.append((points, group, kind))
    return done


def round_turns(eighth_turns):
    """The angles of one eighth, mirrored and turned to the whole round."""
    quarter = [*eighth_turns, *(90 - t for t in eighth_turns[-2:0:-1])]
    return [t + 90 * k for k in range(4) for t in quarter]


def build_shell():
    weave = Weave("shell")
    faces, inner_turns, under_turns = eighth()

    def settle(p):
        """Points on the lines of symmetry lie on them exactly, so that the eight parts meet."""
        p = np.array(p, float)
        if abs(p[1]) < 1e-7:
            p[1] = 0
        if abs(p[0] - p[1]) < 1e-7:
            p[0] = p[1]
        return p

    for points, group, kind in turned_alike([([settle(p) for p in points], group, kind) for points, group, kind in faces]):
        for quarter in range(4):
            for mirrored in (False, True):
                moved = [p * [1, -1, 1] for p in points][::-1] if mirrored else points
                for _ in range(quarter):
                    moved = [np.array([-p[1], p[0], p[2]]) for p in moved]
                own = group[::-1] if mirrored and isinstance(group, list) else group
                moved = [p + 0.0 for p in moved]
                if kind == "under":
                    weave.face(moved, own, "uplit", [disc_glow_uv(p) for p in moved], [under_shade(p) for p in moved])
                else:
                    uvs = [gutter_uv(p) for p in moved] if kind == "gutter" else None
                    weave.face(moved, own, "shell", uvs, [plaster(p) for p in moved])
    inner, outer = round_turns(inner_turns), round_turns(under_turns)
    grey = lambda p: DECK_TINT * (1 - 0.04 * patches(p))
    rings(weave, [(KERB, KERB_TOP), (KERB_IN, KERB_TOP)], inner, "kerb top", "shell")
    rings(weave, [(KERB_IN, KERB_TOP), (KERB_IN, DECK)], inner, "kerb", "shell")
    rings(weave, [(KERB_IN, DECK), (9.0, DECK), (CORE - 0.2, DECK)], inner, "deck", "grey", None, grey)
    # Hidden in the core: it falls steeply, since a level face close behind a wall comes through it in the app.
    rings(weave, [(CORE - 0.2, DECK), (4.2, 22.8)], inner, "deck foot", "grey")
    disc_cap(weave, 4.2, 22.8, inner, "grey")
    rings(weave, [(16.3, 22.4), (GLASS_HEAD[0], GLASS_HEAD[1])], outer, "under end", "shell")
    disc_cap(weave, 16.3, 22.4, outer, "shell", up=False)
    return weave.solid()


# ================================================================ restaurant, core and deck
def build_restaurant():
    """The glass, the rim and the bowl: one closed shape whose head lies hidden in the disc."""
    weave, turns = Weave("restaurant"), [3 + 6 * k for k in range(PANES)]
    (r1, z1), (r0, z0) = GLASS_HEAD, GLASS_SILL
    lean = (r1 - r0) / (z1 - z0)
    head = (r1 + 0.6 * lean, z1 + 0.6)
    for k, (a, b) in enumerate(zip(turns, [*turns[1:], turns[0] + 360])):
        ring = lambda r, z: [np.append(polar(r, a % 360), z), np.append(polar(r, b % 360), z)]
        low, high, top = ring(r0, z0), ring(r1, z1), ring(*head)
        tone = 1 - 0.07 * ((7 * k + 3) % 5) / 4  # neighbouring panes differ by up to 3 L*
        weave.face([*low, *high[::-1]], None, "glass", [tile_uv(PANE_SPOT, *spot) for spot in ((0, 0), (1, 0), (1, 1), (0, 1))], tone)
        weave.face([*high, *top[::-1]], None, "glass", None, 1.0)

    def bowl_shade(p):
        return (1 - 0.045 * patches(p)) * (1 + (UNDER_TINT - 1) * ease(-math.hypot(p[0], p[1]), -15.35, -14.2))

    def bowl_uv(r, z, turn):
        return glow_uv("bowl", min(max((r - CORE) / (GLASS_SILL[0] - CORE), 0), 1))

    slope = (RIM[-1][1] - BOWL_FOOT) / (RIM[-1][0] - CORE)
    cone = lambda r: (r, BOWL_FOOT + (r - CORE) * slope)
    profile = [cone(CORE - 0.1), cone(7.5), cone(10.2), cone(12.6), *RIM[::-1]]
    rings(weave, profile, turns, "bowl", "uplit", bowl_uv, bowl_shade)
    rings(weave, [(4.2, 19.0), cone(CORE - 0.1)], turns, "bowl end", "shell")  # steep, inside the core
    disc_cap(weave, 4.2, 19.0, turns, "shell", up=False)
    rings(weave, [head, (14.5, 23.3)], turns, "head", "shell")
    disc_cap(weave, 14.5, 23.3, turns, "shell")
    return weave.solid()


def build_core():
    """The blue cylinder with its four doors, grey at the top."""
    half = math.degrees(math.asin(DOOR[0] / 2 / CORE))
    marks = [d + s * half for d in DOORS for s in (-1, 1)]
    turns = sorted([*marks, *(t for t in np.arange(0, 360, 7.5) if min(abs(t - m) for m in marks) > 2)])
    weave, foot, band = Weave("core"), 5.3, CORE_TOP - CORE_BAND
    door_low, door_high = DECK - 0.15, DECK + DOOR[1]
    levels = [foot, door_low, door_high, band]
    ribs = lambda z: (z - band) / (RIBS * RIB)
    is_door = lambda a, b: any(abs((a + b) / 2 - d) < half for d in DOORS)
    for a, b in zip(turns, [*turns[1:], turns[0] + 360]):
        at = lambda r, t, z: np.append(polar(r, t % 360), z)
        for z0, z1 in pairwise(levels):
            if is_door(a, b) and z0 == door_low:
                r = CORE - DOOR_DEEP
                weave.face([at(r, a, z0), at(r, b, z0), at(r, b, z1), at(r, a, z1)], "door", "core", None, 0.9)
                for t, on in ((a, not is_door(a - 1, a - 0.5)), (b, not is_door(b + 0.5, b + 1))):
                    if on:
                        middle = at(CORE, (a + b) / 2, 0) - at(CORE, t, 0)
                        weave.face([at(CORE, t, z0), at(r, t, z0), at(r, t, z1), at(CORE, t, z1)], None, "core", None, 0.8, middle)
                for z, way in ((z0, 1), (z1, -1)):
                    weave.face([at(CORE, a, z), at(CORE, b, z), at(r, b, z), at(r, a, z)], None, "core", None, 0.8, (0, 0, way))
                continue
            uvs = [(ribs(z), row("core", v)) for z, v in ((z0, 0.1), (z0, 0.9), (z1, 0.9), (z1, 0.1))]
            weave.face([at(CORE, a, z0), at(CORE, b, z0), at(CORE, b, z1), at(CORE, a, z1)], "core", "core", uvs)
    rings(weave, [(CORE, band), (CORE, CORE_TOP)], turns, "band", "grey")
    disc_cap(weave, CORE, CORE_TOP, turns, "grey")
    disc_cap(weave, CORE, foot, turns, "core", up=False)
    return [weave.solid(), pillar("cap", 0, 0, CAP, CORE_TOP - 0.1, CAP_TOP, "grey", 28)]


def turned_box(name, r, turn, half, low, high, material, shade=1.0):
    """An upright square post at a place round the centre, turned to face it."""
    out, side = polar(1, turn), polar(1, turn + 90)
    weave = Weave(name)
    ring = [r * out + half * (a * out + b * side) for a, b in ((1, -1), (1, 1), (-1, 1), (-1, -1))]
    for i in range(4):
        a, b = ring[i], ring[(i + 1) % 4]
        weave.face([np.append(a, low), np.append(b, low), np.append(b, high), np.append(a, high)], None, material, None, shade)
    weave.face([np.append(p, high) for p in ring], None, material, None, shade)
    weave.face([np.append(p, low) for p in ring[::-1]], None, material, None, shade)
    return weave.solid()


def build_railing():
    turns = [360 * k / POSTS for k in range(POSTS)]
    foot, half = disc_top(RAIL_AT) - 0.15, POST / 2
    made = [turned_box("deck post", RAIL_AT, t, half - 0.002, foot, RAIL_TOP - half, "dark") for t in turns]
    rail = Weave("deck rail")
    low, high, inner, outer = RAIL_TOP - POST, RAIL_TOP, RAIL_AT - half, RAIL_AT + half
    corners = [(outer, low), (outer, high), (inner, high), (inner, low), (outer, low)]
    for i, (a, b) in enumerate(pairwise(corners)):
        rings(rail, [a, b], turns, f"rail {i}", "dark")
    return [*made, rail.solid()]


def build_crown():
    """The lamps on their forked post, and the vent under the crossing."""
    half, arm = LAMP_POST / 2, LAMP_Z - LAMP_SIZE / 2 + 0.02
    made = [box("lamp post", (-half, half), (-half, half), arch_top(0) - 0.15, LAMP_POST_TOP - 0.01, "dark")]
    made.append(box("lamp arm", (-half - 0.01, half + 0.01), (-LAMP_APART / 2 - half, LAMP_APART / 2 + half), arm - LAMP_POST, arm, "dark"))
    made += [ball("lamp", (0, way * LAMP_APART / 2, LAMP_Z), LAMP_SIZE / 2, "lamp", 14, 8) for way in (-1, 1)]
    soffit = arch_top(0) - _kite_depth(0)
    vent = pillar("vent", 0, 0, VENT / 2, soffit - VENT_DEEP, soffit + 0.12, "dark", 20)
    vent.triangles = [(*t[:4], [DARK_TINT] * 3) for t in vent.triangles]
    return [*made, vent]


# ================================================================ base and screen wall
def steps_round(marks, every):
    """Regular angles round the circle, with marks among them and no thin steps beside a mark."""
    near = lambda t: min(abs((t - m + 180) % 360 - 180) for m in marks)
    return sorted([*(m % 360 for m in marks), *(t for t in np.arange(0, 360, every) if near(t) > every * 0.35)])


def build_base():
    """The round ground storey: wall, entrance, loading bay, parapet and terrace."""
    wide, back, deep, floor, head = ENTRANCE
    mouth = math.degrees(math.asin(wide / 2 / BASE))
    turns = steps_round([-mouth, mouth, *BAY], 3.75)
    turns = [t - 360 if t > 360 - mouth - 0.01 else t for t in turns]
    turns.sort()
    path = [polar(BASE, t) for t in turns]
    levels = sorted({SKIRT, *GROUND_ROWS, BAY_TOP, head, PARAPET})
    solid = Solid("base")
    dark = lambda p: DARK_TINT * ground_shade(p[2])

    def look(middle):
        turn = math.degrees(math.atan2(middle[1], middle[0]))
        plain = lambda p, side: (0.5, 0.5)
        if abs(turn) < mouth and middle[2] < head:
            return None if middle[2] > floor else (0.0, "dark", plain, dark)  # the floor's edge, down to the skirt
        if BAY[0] < turn % 360 < BAY[1] and middle[2] < BAY_TOP:
            return BAY_DEEP, "dark", plain, dark
        return 0.0, "wall", plain, lambda p: ground_shade(p[2])

    low, high = relief(solid, path, levels, look, {})
    solid.flat(low, lambda x, y: SKIRT, "wall", up=False)
    smooth_round(solid, "wall")

    # Entrance: a wedge with shopfront glass at its back.
    x = BASE - deep
    front = [polar(BASE, t) for t in turns if abs(t) < mouth + 0.01]
    outline = [*front, np.array([x, back / 2]), np.array([x, -back / 2])]
    solid.flat(outline, lambda a, b: floor, "dark", shade=lambda p: DARK_TINT)
    solid.flat(outline, lambda a, b: head, "dark", up=False, shade=lambda p: DARK_TINT * 0.75)
    rows = [z for z in levels if floor <= z <= head]
    for z0, z1 in pairwise(rows):
        for way in (-1, 1):
            a, b = front[-1 if way > 0 else 0], np.array([x, way * back / 2])
            solid.face([(*a, z0), (*b, z0), (*b, z1), (*a, z1)], "dark", None, None, [DARK_TINT] * 4, (0, -way, 0))
        spots = [(-back / 2, z0), (back / 2, z0), (back / 2, z1), (-back / 2, z1)]
        uvs = [tile_uv(SHOP_SPOT, y / back + 0.5, (z - floor) / (head - floor)) for y, z in spots]
        solid.face([(x, y, z) for y, z in spots], "glass", uvs, None, 1.0, (1, 0, 0))

    # Parapet and terrace. The inner face leans in to where the roof ends, 0.60 m behind the outer one.
    ring = lambda r, z: [np.append(polar(r, t), z) for t in turns]
    rims = [
        ring(BASE, PARAPET),
        ring(BASE - PARAPET_THICK, PARAPET),
        ring(BASE - ROOF_BACK, ROOF),
        ring(18.0, ROOF),
        ring(CORE - 0.2, ROOF),
        ring(4.2, 4.9),
    ]
    n = len(turns)
    lean = normalised([PARAPET - ROOF, ROOF_BACK - PARAPET_THICK])
    for i in range(n):
        j = (i + 1) % n
        for k, (a, b) in enumerate(pairwise(rims)):
            corner, normals = [a[i], a[j], b[j], b[i]], None
            if k == 1:
                normals = [np.array([*(-lean[0] * normalised(p[:2])), lean[1]]) for p in corner]
            solid.face(corner, "wall" if k < 2 else "grey", None, normals, [1 - 0.05 * patches(p) if k in (2, 3) else 1.0 for p in corner], (0, 0, 1))
        solid.face([rims[-1][i], rims[-1][j], np.array([0, 0, 4.9])], "grey", facing=(0, 0, 1))
    return solid


def smooth_round(solid, material):
    """Shades the upright faces of a material as one round wall."""
    kept = []
    for ids, own, uvs, normals, shades in solid.triangles:
        points = [solid.points[i] for i in ids]
        flat = normalised(normals[0])
        out = normalised(np.append(sum(points)[:2], 0))
        if own == material and abs(flat[2]) < 0.01 and flat @ out > 0.99 and all(abs(np.hypot(p[0], p[1]) - BASE) < 0.01 for p in points):
            normals = [normalised([p[0], p[1], 0]) for p in points]
        kept.append((ids, own, uvs, normals, shades))
    solid.triangles = kept


def columns_in(stretch):
    """How many columns of holes a stretch of wall holds: whole ones, as near to 0.59 m apart as they go."""
    return round(math.radians(stretch[1] - stretch[0]) * WALL / HOLE_EVERY)


def build_screen():
    """The patterned wall in four stretches, and the beam that runs all the way round on it: one closed shape."""
    weave = Weave("screen wall")
    turns = steps_round([t for s in STRETCHES for t in s], 3.75)
    inner, outer = WALL - WALL_THICK / 2, WALL + WALL_THICK / 2
    beam_in, beam_out = WALL - BEAM_WIDE / 2, WALL + BEAM_WIDE / 2
    tile_top = TILE_FOOT + HOLE_ROWS * HOLE_EVERY
    levels = [SKIRT, 0.0, TILE_FOOT, 0.30, 1.40, tile_top, WALL_TOP]
    rings(weave, [(beam_out, WALL_TOP), (beam_out, BEAM_TOP)], turns, "beam out", "wall")
    rings(weave, [(beam_out, BEAM_TOP), (beam_in, BEAM_TOP)], turns, "beam top", "wall")
    rings(weave, [(beam_in, BEAM_TOP), (beam_in, WALL_TOP)], turns, "beam in", "wall")
    rings(weave, [(beam_in, WALL_TOP), (inner, WALL_TOP)], turns, "beam under", "wall", None, lambda p: 0.9)
    rings(weave, [(outer, WALL_TOP), (beam_out, WALL_TOP)], turns, "beam under", "wall", None, lambda p: 0.9)
    at = lambda r, t, z: np.append(polar(r, t % 360), z)
    stretch_of = lambda t: next((s for s in STRETCHES if s[0] - 0.01 < t < s[1] + 0.01), None)
    for a, b in zip(turns, [*turns[1:], turns[0] + 360]):
        stretch = stretch_of((a + b) / 2)
        if stretch is None:
            rings(weave, [(inner, WALL_TOP), (outer, WALL_TOP)], [a, b], "beam under", "wall", None, lambda p: 0.9, closed=False)
            continue
        across = lambda t: (t - stretch[0]) / (stretch[1] - stretch[0]) * columns_in(stretch) / 2
        up = lambda z: min(max((z - TILE_FOOT) / (2 * HOLE_EVERY), 0), HOLE_ROWS / 2)
        for z0, z1 in pairwise(levels):
            for r, group in ((outer, "wall out"), (inner, "wall in")):
                spots = [(a, z0), (b, z0), (b, z1), (a, z1)]
                out = np.append(polar(1 if r == outer else -1, (a + b) / 2), 0)
                weave.face(
                    [at(r, t, z) for t, z in spots], group, "screen", [(across(t), up(z)) for t, z in spots], [ground_shade(z) for _, z in spots], out
                )
        weave.face([at(inner, a, SKIRT), at(inner, b, SKIRT), at(outer, b, SKIRT), at(outer, a, SKIRT)], None, "wall", None, 0.6, (0, 0, -1))
        for t, way in ((a, -1), (b, 1)):
            if min(abs(t % 360 - e) for e in stretch) < 0.01:
                for z0, z1 in pairwise(levels):
                    spots = [(inner, z0), (outer, z0), (outer, z1), (inner, z1)]
                    weave.face(
                        [at(r, t, z) for r, z in spots], None, "wall", None, [ground_shade(z) for _, z in spots], np.append(polar(way, t + 90), 0)
                    )
    made = [weave.solid()]
    for turn in WEST_POSTS:
        post, half = Weave("west post"), WEST_POST / 2
        out, side = polar(1, turn), polar(1, turn + 90)
        ring = [WALL * out + half * (p * out + q * side) for p, q in ((1, -1), (1, 1), (-1, 1), (-1, -1))]
        rows = [SKIRT, *GROUND_ROWS, WALL_TOP + 0.02]
        tip = np.append(WALL * out, WALL_TOP + 0.35)  # inside the beam it ends in a point, so that no level face lies behind the beam's side
        for i in range(4):
            a, b = ring[i], ring[(i + 1) % 4]
            for z0, z1 in pairwise(rows):
                post.face([np.append(a, z0), np.append(b, z0), np.append(b, z1), np.append(a, z1)], None, "wall", None, [ground_shade(z) for z in (z0, z0, z1, z1)])  # fmt: skip
            post.face([np.append(a, rows[-1]), np.append(b, rows[-1]), tip], None, "wall", None, 0.9)
        post.face([np.append(p, SKIRT) for p in ring[::-1]], None, "wall", None, 0.6)
        made.append(post.solid())
    return made


# ================================================================ textures and materials
def draw_screen():
    """One tile of the ring wall: two holes by two, and the joint at its edge. It wraps both ways."""
    size, metres = 256, 2 * HOLE_EVERY
    at = (np.arange(size) + 0.5) / size * metres
    holes = np.zeros((size, size))
    for x0 in (0.5, 1.5):
        for y0 in (0.5, 1.5):
            dx, dy = (np.abs(at - c * HOLE_EVERY) - (HOLE / 2 - HOLE_CORNER) for c in (x0, y0))
            dx, dy = dx[None, :], dy[:, None]
            away = np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) + np.minimum(np.maximum(dx, dy), 0) - HOLE_CORNER
            holes = np.maximum(holes, np.clip(0.5 - away * size / metres, 0, 1))
    joint = line(size, 0, 0.015 * size / metres, 1.5)[None, :] * np.ones((size, 1))
    colour = blend(blank(size, size, rgb(WHITE)), rgb(WHITE) * 0.92, joint)
    return blend(colour, rgb(HOLE_COLOUR), holes), textures.normal_map(-0.004 * joint, metres, metres)


def draw_sheet():
    """The sheet of strips and panes, as colour, relief and night glow."""
    colour, glow = blank(SHEET_WIDTH, SHEET_HEIGHT, rgb(SHELL)), np.zeros((SHEET_HEIGHT, SHEET_WIDTH, 3))
    bump = blank(SHEET_WIDTH, SHEET_HEIGHT, (0.5, 0.5, 1.0))
    size = {name: high - low for name, (low, high) in STRIPS.items()}

    # The shallow step near the disc's edge: 4 cm down towards the edge, dying out before the legs.
    band = GUTTER_BAND[1] - GUTTER_BAND[0]
    metre = size["gutter"] * 0.92 / band
    in_from = (np.arange(size["gutter"]) + 0.5 - 0.04 * size["gutter"]) / metre
    high = np.clip((in_from - 0.62) / 0.10, 0, 1)[:, None]
    length = math.radians(90 - 2 * 21) * DISC_EDGE
    along = np.minimum(np.arange(SHEET_WIDTH) + 0.5, SHEET_WIDTH - np.arange(SHEET_WIDTH) - 0.5) / SHEET_WIDTH * length
    fade = np.clip((along - 0.4) / 1.2, 0, 1)[None, :]
    low, top = STRIPS["gutter"]
    step = textures.normal_map(0.04 * high * np.ones((1, SHEET_WIDTH)), length, size["gutter"] / metre, wrap=False)
    bump[low:top] = blend(
        step, (0.5, 0.5, 1.0), (1 - fade) * np.ones((size["gutter"], 1))
    )  # faded as a map: a sinking step would tilt the surface beside it

    # Ribs of the core, along the sheet: a channel between two boards, and a thin dark line in it.
    part = ((np.arange(SHEET_WIDTH) + 0.5) * RIBS / SHEET_WIDTH) % 1 * RIB
    from_joint = np.minimum(part, RIB - part)
    channel = np.clip((0.07 - from_joint) / 0.04, 0, 1)
    dark_line = np.clip((0.025 - from_joint) / 0.008 + 0.5, 0, 1)
    low, top = STRIPS["core"][0] - 8, STRIPS["core"][1] + 8
    colour[low:top] = blend(blank(SHEET_WIDTH, top - low, rgb(BLUE)), rgb(BLUE) * 0.62, dark_line[None, :] * np.ones((top - low, 1)))
    ribs = -RIB_DEEP * channel[None, :] * np.ones((top - low, 1))
    bump[low:top] = textures.normal_map(ribs, RIBS * RIB, RIBS * RIB * (top - low) / SHEET_WIDTH)

    def panel(spot, face, light=None):
        left, foot, wide, tall = spot
        pad = SHEET_PAD - 4
        where = (slice(foot - pad, foot + tall + pad), slice(left - pad, left + wide + pad))
        colour[where] = np.pad(face, ((pad, pad), (pad, pad), (0, 0)), mode="edge")
        if light is not None:
            glow[where] = np.pad(light, ((pad, pad), (pad, pad), (0, 0)), mode="edge")

    def glass(wide, tall, bars_across, bars_up):
        """Glass that is darker at the sill, with pale bars given as middle and half width in pixels."""
        up = np.linspace(0, 1, tall)[:, None, None]
        face = (rgb(SILL_GLASS) * (1 - up) + rgb(HEAD_GLASS) * up) * np.ones((1, wide, 1))
        bars = np.zeros((tall, wide))
        for middle, half in bars_across:
            bars = np.maximum(bars, np.clip(half + 0.5 - np.abs(np.arange(wide) + 0.5 - middle), 0, 1)[None, :])
        for middle, half in bars_up:
            bars = np.maximum(bars, np.clip(half + 0.5 - np.abs(np.arange(tall) + 0.5 - middle), 0, 1)[:, None])
        return blend(face, rgb(PALE_BAR), bars), bars

    _, _, wide, tall = PANE_SPOT
    middle_width = 2 * math.pi * (GLASS_HEAD[0] + GLASS_SILL[0]) / 2 / PANES
    half = MULLION / 2 / middle_width * wide
    rise = tall / (GLASS_HEAD[1] - GLASS_SILL[1])
    face, bars = glass(wide, tall, [(0, half), (wide, half)], [(BAR_AT * rise, 0.03 * rise)])
    up = np.linspace(SILL_GLOW, 1, tall)[:, None, None]
    panel(PANE_SPOT, face, GLASS_GLOW * up * (1 - np.ceil(bars))[..., None])
    _, _, wide, tall = SHOP_SPOT
    metre = wide / ENTRANCE[1]
    panel(SHOP_SPOT, glass(wide, tall, [(k * wide / 4, 0.04 * metre) for k in range(5)], [(2.4 * metre, 0.04 * metre), (0, 0.06 * metre)])[0])
    _, _, wide, tall = PLAIN_GLASS
    panel(PLAIN_GLASS, blank(wide, tall, rgb(HEAD_GLASS)))

    part = np.clip((np.arange(*GLOW_SIDES) + 0.5 - GLOW_SPAN[0]) / GLOW_SPAN[1], 0, 1)
    level = np.interp(part, [0, 0.6, 0.663, 0.832, 1.0], [1.0, VIOLET_EDGE, *(share for _, share in VIOLET_LEGS)])
    glow[glow_where("disc")] = level[None, :, None] * VIOLET_DISC
    r = CORE + part * (GLASS_SILL[0] - CORE)
    near = 1 - np.clip((r - CORE) / VIOLET_BLEND, 0, 1)[:, None]
    fall = np.interp(r, [VIOLET_RIM[0], GLASS_SILL[0]], [1.0, VIOLET_RIM[1]])[:, None]
    glow[glow_where("bowl")] = ((VIOLET_BOWL * (1 - near) + VIOLET_CORE * near) * fall)[None]
    return colour, bump, to_srgb(glow)


def make_materials():
    sheet, bump, glow = draw_sheet()
    holes, holes_bump = draw_screen()
    sheet, bump = textures.image("trim_colour", sheet), textures.image("trim_normal", bump, data=True)
    glow = textures.image("trim_glow", glow)
    holes, holes_bump = textures.image("screen_colour", holes), textures.image("screen_normal", holes_bump, data=True)
    make = textures.material
    made = {
        "shell": make("shell_white", roughness=0.90, base=sheet, normal=bump),
        "core": make("core_blue", roughness=0.75, base=sheet, normal=bump),
        "glass": make("dark_glass", roughness=0.12, base=sheet, glow_image=glow, reflection=2.0),
        "screen": make("screen_wall", roughness=0.85, base=holes, normal=holes_bump),
        "wall": make("white_wall", WHITE, roughness=0.85),
        "grey": make("grey_top", GREY, roughness=0.90),
        "dark": make("dark_gap", RAIL, roughness=0.90),
        # The app finds the red lamps by this name.
        "lamp": make("obstruction_light", "#5A1512", roughness=0.50, glow=(1.0, 0.05, 0.02)),
        "uplit": make("uplit", roughness=0.90, base=sheet, glow_image=glow),
    }
    return made


def build():
    solids = [build_shell(), build_restaurant(), *build_core(), *build_railing(), *build_crown(), build_base(), *build_screen()]
    counts = {}
    for solid in solids:
        counts[solid.name] = counts.get(solid.name, 0) + len(solid.triangles)
    for name, count in counts.items():
        print("PART", name, count, "triangles")
    return to_object("klax_theme_building", solids, make_materials())


# ================================================================ measuring
def measure_building(path, out):
    model = glb.Glb(path)
    report, probe = measure.Report(), measure.Probe(model)
    measure.standard(report, model, 150_000, images=5, materials=9)
    points = model.corners.reshape(-1, 3)
    low, high = points.min(0), points.max(0)
    for name, value, target in (("west", low[0], -52), ("east", high[0], 52), ("south", low[1], -52), ("north", high[1], 52), ("top", high[2], 41.6)):
        report.size(f"bounding box, {name}", value, target)
    report.near("bounding box, foot", low[2], SKIRT, 0.01)

    def cast(r, turn, z, way):
        """A ray that starts at a place given by distance, turn and height; way is given outward, aside and up."""
        out, side = polar(1, turn), polar(1, turn + 90)
        return probe.hit((*(r * out), z), (*(way[0] * out + way[1] * side), way[2]))

    legs = {"east": 0, "north": 90, "west": 180, "south": 270}
    for name, turn in legs.items():
        for r, target in ((0, 40.26), (8, 39.30), (16, 36.45), (24, 31.90), (32, 25.58), (40, 16.94), (48, 6.16)):
            start = polar(r, turn) + (0.62 * polar(1, 0) if r == 0 else 0)  # beside the lamps' post
            report.near(f"arch top at r {r}, {name} leg", probe.hit((*start, 60), (0, 0, -1))[0][2], target, 0.15)
        for r, target in ((44, 2.25), (50, 1.75)):
            z = under(r) + 0.055
            across = [probe.hit((*(polar(r, turn) + way * 10 * polar(1, turn + 90)), z), (*(-way * polar(1, turn + 90)), 0))[0] for way in (1, -1)]
            report.size(f"width of the {name} leg at r {r}", float(np.linalg.norm(across[0] - across[1])), target)
        for r in (20, 25):
            z = leg_line(r) + 0.6
            found = [probe.hit((*(polar(r, turn) + way * 12 * polar(1, turn + 90)), z), (*(-way * polar(1, turn + 90)), 0), 24) for way in (1, -1)]
            report.near(f"rays through the {name} eye at r {r}, {z:.2f} m, that meet anything", sum(f is not None for f in found), 0, 0)
        found = probe.hit((*(polar(31, turn) + 12 * polar(1, turn + 90)), 24), (*(-polar(1, turn + 90)), 0), 24)
        report.near(
            f"ray at r 31, 24 m, {name}: meets {found and found[1]}, wanted shell_white", int(bool(found) and found[1] == "shell_white"), 1, 0
        )
    # The arch's own steps, along the middle of the east leg's top.
    top = {round(p[0], 3): p[2] for p in points if abs(p[1]) < 1e-4 and p[0] > 0.5 and abs(p[2] - arch_top(p[0])) < 0.02 and p[2] > 0}
    line_up = np.array(sorted(top.items()))
    way = np.degrees(np.arctan2(np.diff(line_up[:, 1]), np.diff(line_up[:, 0])))
    report.at_most("steepest turn between two arch steps, degrees", float(np.abs(np.diff(way)).max()), 4)
    for r, target in ((3, 1.20), (12, 1.40), (20, 1.75)):  # the kite, in place of the brief's 0.5 and 0.7 m
        for name, turn in legs.items():
            foot = probe.hit((*polar(r, turn), arch_top(r) - 3.5), (0, 0, 1))
            report.near(f"whole depth of the arch at r {r}, {name} leg", arch_top(r) - foot[0][2], target, 0.10)
    report.at_least("steps along an arch from foot to foot", 2 * len(line_up), 60)
    report.at_most("farthest the smooth arch lies from the lidar's table, m", float(np.abs(arch_top(_table[:, 0]) - _table[:, 1]).max()), 0.10)
    for r, z in NOSE:
        far = probe.tree.find_nearest((r, side_half(r, z, z > 25.6), z))[3]
        report.near(f"nose point r {r} at {z} m: how far the skin passes", float(far), 0, 0.25)

    for turn in (20, 30, 45):
        for quarter in range(4):
            t = 90 * quarter + turn
            edge = probe.hit((*polar(30, t), 22.95), (*polar(-1, t), 0))
            report.size(f"disc edge, {turn} degrees from leg {quarter + 1}: r", float(np.hypot(*edge[0][:2])), DISC_EDGE)
            report.near(f"disc edge, {turn} degrees from leg {quarter + 1}: top", probe.hit((*polar(23.75, t), 40), (0, 0, -1))[0][2], 23.2, 0.10)
    for r, target in ((14, 24.9), (16, 24.5), (18, 24.15), (20, 23.8), (22, 23.45)):
        report.near(f"disc top between the legs at r {r}", probe.hit((*polar(r, 45), 30), (0, 0, -1))[0][2], target, 0.10)

    glass = model.corners[model.material == model.material_named("dark_glass")]
    band = glass[(glass[:, :, 2].max(1) < GLASS_HEAD[1] + 0.01) & (np.hypot(glass[:, :, 0], glass[:, :, 1]).max(1) < 18)]
    normal = normalised(np.cross(band[:, 1] - band[:, 0], band[:, 2] - band[:, 0]))
    report.near("glass panes", len({tuple((np.round(n, 3) + 0.0).tolist()) for n in normal}), 60, 0)
    for z, r in ((21.7, 17.0), (18.9, 15.4)):
        spots = band.reshape(-1, 3)[np.abs(band.reshape(-1, 3)[:, 2] - z) < 0.01]
        report.near(f"glass at {z} m: r", float(np.hypot(spots[:, 0], spots[:, 1]).mean()), r, 0.10)
    report.near("a pane is centred on the east leg: how far its normal leans aside", float(np.abs(normal[np.argmax(normal[:, 0]), 1])), 0, 0.001)

    for z in (12, 28):
        hits = [probe.hit((*polar(12, t), z), (*polar(-1, t), 0)) for t in range(3, 360, 24)]
        report.near(f"core at {z} m: r", float(np.mean([np.hypot(*h[0][:2]) for h in hits])), CORE, 0.10)
        report.near(f"core at {z} m: rays that meet core_blue, of 15", sum(h[1] == "core_blue" for h in hits), 15, 0)
    down = lambda r, turn: probe.hit((*polar(r, turn), 30.0 if r > 6 else 60.0), (0, 0, -1))
    report.near("core top", down(3, 22)[0][2], 30.9, 0.10)
    report.near("cap top", probe.hit((0.5, 0.5, 35), (0, 0, -1))[0][2], 31.5, 0.10)
    report.near("deck floor", down(9, 22)[0][2], 24.25, 0.10)
    report.near("kerb top", down(13.3, 22)[0][2], 25.1, 0.10)
    report.near("rail top", down(13.5, 22)[0][2], 26.4, 0.10)
    report.near("base roof", down(28, 45)[0][2], 6.3, 0.10)
    report.near("parapet top", down(31.35, 45)[0][2], 7.45, 0.10)
    report.near("beam top", down(36.65, 45)[0][2], 9.05, 0.10)
    ring = [down(36.65, t + 0.5) for t in range(360)]
    whole = sum((h[1] == "white_wall" and abs(h[0][2] - 9.05) < 0.02) or h[1] == "shell_white" for h in ring)
    report.near("beam, degrees of the ring with its top found (or a leg above it)", whole, 360, 0)

    def inward(turn, z=4.0):
        return probe.hit((*polar(45, turn), z), (*polar(-1, turn), 0))

    for turn in (45, 130, 230, 310):
        report.near(f"ray inward at turn {turn}: meets {inward(turn)[1]}, wanted screen_wall", int(inward(turn)[1] == "screen_wall"), 1, 0)
    for turn in (90, 175, 270):
        found = probe.hit((*polar(45, turn), 4.0), (*polar(-1, turn), 0))
        report.near(f"ray inward at turn {turn}: meets {found and found[1]}, not screen_wall", int(found[1] != "screen_wall"), 1, 0)
    for turn in (157, 178, 200):
        found = probe.hit((*polar(34, turn), 2.0), (*polar(-1, turn), 0))
        report.near(f"ray inward at 2 m from r 34, turn {turn}: meets {found[1]}, wanted dark_gap", int(found[1] == "dark_gap"), 1, 0)
        report.near(f"loading bay at turn {turn}: depth behind the wall", BASE - float(np.hypot(*found[0][:2])), BAY_DEEP, 0.10)
    for turn in (157, 178, 200):
        band = [probe.hit((*polar(34, turn), z), (*polar(-1, turn), 0))[1] for z in (BAY_TOP - 0.05, BAY_TOP + 0.05)]
        report.near(f"loading bay at turn {turn}: {band[0]} under and {band[1]} over its head", int(band == ["dark_gap", "white_wall"]), 1, 0)
    wall = model.material == model.material_named("screen_wall")
    spots, uv = model.corners[wall].reshape(-1, 3), model.uvs[wall].reshape(-1, 2)
    turn = np.degrees(np.arctan2(spots[:, 1], spots[:, 0])) % 360
    for start, end in STRETCHES:
        ends = [uv[np.abs(turn - e) < 0.01][:, 0] for e in (start, end)]
        off = max(float(np.abs(2 * e - np.round(2 * e)).max()) for e in ends)
        report.near(f"screen wall at turns {start} and {end}: farthest from a half tile", off, 0, 0.001)
        columns = columns_in((start, end))
        report.near(f"columns of holes from {start} to {end}: {columns}, metres apart", math.radians(end - start) * WALL / columns, HOLE_EVERY, 0.01)

    area = measure.areas(model)
    blue = model.material == model.material_named("core_blue")
    report.note("core_blue, share of all area", round(float(area[blue].sum() / area.sum()), 4))
    above = blue & (model.corners[:, :, 2].min(1) > 0)
    report.note("core_blue, square metres", round(float(area[above].sum()), 1))
    for name in ("white_wall", "grey_top", "dark_gap"):
        factor = model.materials[model.material_named(name)]["pbrMetallicRoughness"]["baseColorFactor"][:3]
        report.at_most(f"{name}: C* of its paint", chroma(factor), 8)
    for text in (SHELL, UNDER, WHITE, HOLE_COLOUR, GREY, DECK_COLOUR, DARK, RAIL, SILL_GLASS, HEAD_GLASS, PALE_BAR):
        report.at_most(f"C* of {text}", chroma(to_linear(rgb(text))), 8)
    lamps = [p for p in measure.shells(model) if model.materials[model.material[p["triangles"][0]]]["name"] == "obstruction_light"]
    report.near("lamps", len(lamps), 2, 0)
    for k, lamp in enumerate(lamps):
        ball_points = model.corners[lamp["triangles"]].reshape(-1, 3)
        report.near(f"lamp {k + 1}: size", float(np.ptp(ball_points[:, 2])), LAMP_SIZE, 0.02)
        report.near(f"lamp {k + 1}: height", float((ball_points[:, 2].max() + ball_points[:, 2].min()) / 2), LAMP_Z, 0.02)
    measure_violet(report, model, probe, measure_materials(report, model))
    report.write(out)
    return report


def chroma(linear):
    """CIE C* of a linear colour."""
    x, y, z = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]]) @ np.asarray(linear) / [0.9505, 1, 1.089]
    f = lambda t: t ** (1 / 3) if t > 0.008856 else 7.787 * t + 16 / 116
    return float(np.hypot(500 * (f(x) - f(y)), 200 * (f(y) - f(z))))


def measure_materials(report, model):
    wanted = {"shell_white": (0.90, 1), "core_blue": (0.75, 1), "dark_glass": (0.12, 2), "screen_wall": (0.85, 1), "white_wall": (0.85, 1)}
    wanted |= {"grey_top": (0.90, 1), "dark_gap": (0.90, 1), "obstruction_light": (0.50, 1), "uplit": (0.90, 1)}
    for name, (rough, reflection) in wanted.items():
        made = model.materials[model.material_named(name)]
        paint = made["pbrMetallicRoughness"]
        report.near(f"{name}: roughness", paint.get("roughnessFactor", 1), rough, 0.001)
        report.near(f"{name}: metallic", paint.get("metallicFactor", 1), 0, 0)
        found = made.get("extensions", {}).get("KHR_materials_specular", {})
        strength = found.get("specularFactor", 1) * max(found.get("specularColorFactor", (1, 1, 1)))
        report.near(f"{name}: reflection", strength, reflection, 0.01)
    lit = {m["name"]: m for m in model.materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0}
    report.near(f"materials that give light: {sorted(lit)}", len(lit), 3, 0)
    picture = model.picture(model.json["textures"][lit["dark_glass"]["emissiveTexture"]["index"]]["source"])
    left, foot, wide, tall = PANE_SPOT
    inside = to_linear(picture[foot : foot + tall, left : left + wide])
    head = inside[-4:].reshape(-1, 3).max(0)
    for name, value, target in zip(("red", "green", "blue"), head, GLASS_GLOW):
        report.near(f"night light at the glass head, {name}", value, target, 0.005)
    outside = picture.copy()
    outside[foot - SHEET_PAD : foot + tall + SHEET_PAD, left - SHEET_PAD : left + wide + SHEET_PAD] = 0
    violet = to_linear(np.concatenate([picture[glow_where(panel)] for panel in GLOW_PANELS]))
    for name, value, target in zip(("red", "green", "blue"), violet.reshape(-1, 3).max(0), (0.345, 0.086, 0.376)):
        report.near(f"violet gradients: brightest {name}", value, target, 0.01)
    for panel in GLOW_PANELS:
        outside[glow_where(panel)] = 0
    report.near("glow image: brightest value outside the restaurant's pane and the violet gradients", float(outside.max()), 0, 0)
    return picture


def measure_violet(report, model, probe, picture):
    """The violet light where a ray from below meets the model: found through the face's own texture coordinates."""

    def light(r, turn):
        point, name, face = probe.hit((*polar(r, turn), 10.0 if r < 40 else 0.1), (0, 0, 1))
        a, b, c = model.corners[face]
        share = np.linalg.lstsq(np.column_stack([b - a, c - a]), point - a, rcond=None)[0]
        u, v = np.array([1 - share.sum(), *share]) @ model.uvs[face]
        spot = picture[int((1 - v) * SHEET_HEIGHT), int(u * SHEET_WIDTH)]  # a GLB counts v from the top, the picture from the bottom
        return to_linear(spot) if name == "uplit" else np.zeros(3)

    places = [("disc by the glass, r 17.1", 17.1, 45, VIOLET_DISC), ("disc at the lip, r 23.7", 23.7, 45, VIOLET_DISC * VIOLET_EDGE)]
    places += [(f"leg {k + 1} at r {r:g}", r, 90 * k + 0.2, VIOLET_DISC * share) for k in range(4) for r, share in VIOLET_LEGS]
    places += [
        ("bowl at the core, r 5.25", 5.25, 20, VIOLET_CORE),
        ("bowl, r 12", 12, 20, VIOLET_BOWL),
        ("bowl at the rim's start, r 14.6", 14.6, 20, VIOLET_BOWL),
        ("rim, r 15.38", 15.38, 20, VIOLET_BOWL * VIOLET_RIM[1]),
    ]
    for name, r, turn, target in places:
        report.near(f"violet light, {name}: farthest channel from its target", float(np.abs(light(r, turn) - target).max()), 0, 0.012)


# ================================================================ stills
def bearing(b):
    return views.turn_of(b, AXIS)


MORNING, NOON, EVENING = (bearing(125), 18), (bearing(180), 33), (bearing(238), 6)
EAST_WINDOW = (-120.3, -0.2, 78.0)
VIEWS = {
    # The brief's camera for this photo (eye -37.9, 137.7, 8.3; yaw -74.72, pitch 3.66, roll -1.05) shows the arches 10 to
    # 14 pixels too high. This one was solved again on the arch's lidar line and fits it within 2.
    "1_north": {**views.photo((-32.45, 140.04, 6.7), -77.03, 4.49, -1.46, 2441, (1920, 1272)), "light": (bearing(110), 60)},
    "2_east": {**views.photo((382.9, 0.3, 53.2), 179.99, -1.52, -0.62, 14269 / 2, (1152, 1536)), "light": (bearing(165), 40)},
    "3_south": {"at": (190, 110, 2), "target": (0, 0, 18), "view": 60, "size": (1500, 1000), "light": (bearing(200), 40)},
    "4_underside": {"at": (285, 75, 2), "target": (0, 0, 20), "view": 70, "size": (1500, 1000), "light": (bearing(200), 40)},
    "5_plan": {"eye": (0, 0, 300), "yaw": bearing(0), "pitch": -90, "flat": 120, "size": (1200, 1200), "light": (bearing(200), 50)},
    "7_ground_night": {"at": (320, 120, 2), "target": (0, 0, 20), "view": 60, "size": (1500, 1000), "night": True},
    "8_across_1500": {"at": (173, 1500, 10), "target": (0, 0, 20), "view": 15, "size": (1500, 600), "light": NOON},
    "8_across_3000": {"at": (173, 3000, 10), "target": (0, 0, 20), "view": 3, "size": (1500, 700), "silhouette": True},
    "9_nose": {"eye": (31, 24, 31), "target": (27, 0, 25), "view": 40, "size": (1400, 1000), "light": (bearing(20), 40)},
    "9_web_below": {"eye": (42, 20, 4), "target": (25, 1, 23), "view": 45, "size": (1400, 1000), "light": (bearing(20), 40)},
    "9_wall": {"at": (110, 55, 5), "target": (36, 14, 5), "view": 45, "size": (1400, 800), "light": (bearing(150), 35)},
    "9_crown": {"at": (300, 22, 43), "target": (0, 0, 40), "view": 40, "size": (1200, 900), "light": MORNING},
    "9_arch_100": {"at": (30, 100, 30), "target": (0, 0, 28), "view": 60, "size": (1920, 1080), "light": MORNING},
    "9_loading_bay": {"at": (275, 62, 3), "target": (-30, 0, 4), "view": 50, "size": (1400, 800), "light": EVENING},
    "9_entrance": {"at": (83, 70, 3), "target": (30, 0, 4), "view": 24, "size": (1400, 800), "light": MORNING},
}
for name, light in (("morning", MORNING), ("evening", EVENING), ("night", None)):
    for wide in (60, 25):
        VIEWS[f"6_tower_{name}_{wide}"] = {
            "eye": EAST_WINDOW, "target": (0, 0, 20), "view": wide, "size": (1400, 900), **({"light": light} if light else {"night": True}),
        }  # fmt: skip
for name in ("1_north", "2_east", "5_plan"):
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
    "id": "theme-building",
    "modelFile": "theme-building.glb",
    "scale": 1,
    "position": {"lat": LATITUDE, "lon": LONGITUDE, "height": 0, "rotation": AXIS},  # at rotation 0 CesiumJS points a model's +X north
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
    path = out / "theme-building.glb"
    if not wanted.no_build:
        views.clear_scene()
        glb.export([build()], path)
    report = measure_building(path, out / "theme_building_measures.json")
    if wanted.views:
        render(path, out, wanted.views.split(","))
    if wanted.install:
        if report.failed:
            raise SystemExit("not installed: a measure failed")
        manifest.install(REPO / "src-tauri" / "mods" / "tc3d-scenery" / "KLAX", "KLAX", path, ENTRY)
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
