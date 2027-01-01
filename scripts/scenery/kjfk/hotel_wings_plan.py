"""KJFK TWA Hotel wings: where everything stands, as numbers, with no Blender in it.

Both wings lie between two arcs. A place on a wing is given by s, the share of the way along it from its west end, and d, the metres
in from its inner front, which looks at the head house; or, for the glass, by the run of an arc between both end walls.

"brief" is docs/modelling/briefs/kjfk-hotel-wings.md; "chosen" was settled here.
"""

from typing import NamedTuple

import numpy as np

# ---------------------------------------------------------------- heights over the Flight Center's forecourt (brief)
FOOT = -5.0
BASE, ROW, ROWS = 1.05, 2.95, 7  # the plain foot of the glass, and the rows of rooms over it
SHORT = BASE + ROWS * ROW  # where the short row along the roof's edge begins
TOP, ROOF = 23.8, 23.0  # glass and end walls; the deck at its edge
PARAPET, DECK_FROM = 0.3, 0.6  # metres behind the glass: the parapet's top ends, its leaning inner face meets the deck
# Down to a knee the deck falls at 12.5 degrees, more steeply than the cab looks down on it. A flatter one shone through the glass as a row of
# dashes from 1 km (seen in the app). From there on it is almost level.
KNEE, KNEE_DROP, SAG = 1.5, 0.20, 0.22
WALL, PAST, JOINT = 0.8, 1.0, 11.9  # end walls: thickness, how far they reach past the glass, their level joint
LINK = 5.0
PANE = 1.32
FALL = 0.05  # metres a metre that the boxes' tops fall toward the block's middle
INTO_WALL = 0.05  # how far a part runs on into the one that hides its end (chosen: a longer one could show as dashes)
DIP = 0.1  # how far top and foot of the glass block give way inside the end wall, so that no two faces share a plane (chosen)


class Arc(NamedTuple):
    centre: tuple
    radius: float


class Wing(NamedTuple):
    """One wing. Corners are inner, then outer. Each is the outer face of an end wall: the map's outline holds the whole building, and
    the roof in the aerial photo of 2024 is as long as that (A)."""

    name: str
    inner: Arc
    outer: Arc
    west: tuple
    east: tuple
    panes: tuple  # along the inner and the outer front
    link: tuple


NORTH = Wing(
    "north wing", Arc((-46.2, 0.55), 85.9), Arc((-46.4, 0.0), 102.9), ((-44.55, 86.3), (-44.0, 102.9)), ((27.5, 45.4), (41.6, 53.4)),
    (65, 78), ((35.4, 49.9), (37.3, 46.8), (40.5, 48.7), (38.6, 51.7)),
)  # fmt: skip
SOUTH = Wing(
    "south wing", Arc((-39.5, -3.2), 84.5), Arc((-39.3, -3.7), 100.3), ((-29.9, -87.1), (-27.6, -103.2)), ((29.7, -51.5), (42.0, -62.8)),
    (54, 63), ((39.4, -60.4), (41.3, -58.3), (38.6, -55.9), (36.8, -58.0)),
)  # fmt: skip
WINGS = NORTH, SOUTH
SIDES = "inner", "outer"


def unit(vector):
    return np.asarray(vector, float) / np.linalg.norm(vector)


def counter_clockwise(outline):
    """The outline itself or its reverse, so that it runs anticlockwise as seen from above."""
    p = np.asarray(outline, float)
    after = np.roll(p, -1, axis=0)
    return p if (p[:, 0] * after[:, 1] - after[:, 0] * p[:, 1]).sum() > 0 else p[::-1]


def facets(panes):
    """Where the steps of a front begin and end, as shares of its run: two panes each, and one at the end of an odd number."""
    return np.append(np.arange(0, panes, 2), panes) / panes


class Plan:
    """A wing's own frame."""

    def __init__(self, wing):
        self.wing = wing
        self.arcs = {"inner": wing.inner, "outer": wing.outer}
        self.panes = dict(zip(SIDES, wing.panes))
        middle = np.mean([*wing.west, *wing.east], axis=0)
        self.ends = []  # for each end: inner corner, the way to the outer one, the way into the building, metres from corner to corner
        for corners in (wing.west, wing.east):
            one, two = np.array(corners)
            way = unit(two - one)
            into = np.array([-way[1], way[0]])
            self.ends.append((one, way, into if into @ (middle - one) > 0 else -into, float(np.linalg.norm(two - one))))
        self.angles = {side: [self._angle(side, corner[k]) for corner in (wing.west, wing.east)] for k, side in enumerate(SIDES)}

    def _angle(self, side, point):
        return float(np.arctan2(*(np.asarray(point) - self.arcs[side].centre)[::-1]))

    def _crossing(self, side, end, into, deep):
        """Where an arc, moved into the building, meets the plane that lies deep metres in from an end wall's outer face."""
        start, way, inward, width = self.ends[end]
        centre, radius = np.array(self.arcs[side].centre), self.arcs[side].radius + (into if side == "inner" else -into)
        start = start + deep * inward - centre
        half, rest = start @ way, start @ start - radius**2
        found = [-half + sign * np.sqrt(half**2 - rest) for sign in (1, -1)]
        near = 0 if side == "inner" else width
        return centre + start + min(found, key=lambda t: abs(t - near)) * way

    def run(self, side, into=0.0, shares=None):
        """A front's points from west to east, moved into the building: those between both end walls, and one more at each end inside them."""
        shares = facets(self.panes[side]) if shares is None else shares
        arc = self.arcs[side]
        one, two = (self._angle(side, self._crossing(side, end, into, WALL)) for end in (0, 1))
        turn = one + np.asarray(shares) * (two - one)
        radius = arc.radius + (into if side == "inner" else -into)
        between = np.column_stack([np.cos(turn), np.sin(turn)]) * radius + arc.centre
        return np.vstack([self._crossing(side, 0, into, WALL - INTO_WALL), between, self._crossing(side, 1, into, WALL - INTO_WALL)])

    def edge(self, side, s):
        """The point of a front at a share of the way along the block."""
        one, two = self.angles[side]
        turn = one + s * (two - one)
        return np.array([np.cos(turn), np.sin(turn)]) * self.arcs[side].radius + self.arcs[side].centre

    def depth(self, s):
        return float(np.linalg.norm(self.edge("outer", s) - self.edge("inner", s)))

    def at(self, s, d):
        """The place at s and d, as u and v."""
        inner, outer = self.edge("inner", s), self.edge("outer", s)
        return inner + d * unit(outer - inner)

    def into(self, x, y):
        """How far a place lies behind the inner front."""
        return float(np.hypot(*(np.array([x, y]) - self.arcs["inner"].centre))) - self.arcs["inner"].radius

    def length(self, d):
        """Metres along the whole block, d metres in."""
        one, two = self.angles["inner"]
        return abs(two - one) * (self.arcs["inner"].radius + d)


PLANS = {wing.name: Plan(wing) for wing in WINGS}


# ---------------------------------------------------------------- roofs: places and heights over ROOF (brief)
class Box(NamedTuple):
    """One block on a roof. s and d are its walls' places, height that of its highest edge, foot where it ends, below the deck."""

    name: str
    wing: str
    s: tuple
    d: tuple
    height: float
    paint: str
    foot: float = -0.5


def row_of(name, wing, s, d, height, paint, count, size):
    """Equal boxes at equal steps between two s, each size metres long."""
    half = size / 2 / PLANS[wing].length(np.mean(d))
    middles = np.linspace(s[0] + half, s[1] - half, count)
    return [Box(f"{name} {i + 1}", wing, (m - half, m + half), d, height, paint) for i, m in enumerate(middles)]


N, S = NORTH.name, SOUTH.name
BOXES = [
    Box("white box, west", N, (0.03, 0.15), (2, 8), 2.8, "box_white"),
    *row_of("plant, inner row", N, (0.05, 0.28), (9.2, 11.2), 1.5, "plant_grey", 3, 3.0),
    *row_of("plant, outer row", N, (0.05, 0.28), (11.9, 13.9), 1.5, "plant_grey", 3, 3.0),
    Box("pale box across", N, (0.57, 0.62), (3, 14), 3.0, "roof_pale"),
    *row_of("white box in the row", N, (0.66, 0.92), (2, 5.5), 2.4, "box_white", 5, 3.7),
    Box("white box, east", N, (0.88, 0.95), (8, 13), 3.6, "box_white"),
    *row_of("plant in the yard, inner", S, (0.05, 0.24), (3.5, 7.0), 1.5, "plant_grey", 2, 5.0),
    *row_of("plant in the yard, outer", S, (0.05, 0.24), (9.0, 12.5), 1.5, "plant_grey", 2, 5.0),
]

WHITE_BLOCK = Box("white block", S, (0.79, 0.98), (1.5, 14.5), 3.1, "box_white")
WHITE_HIGHER = Box("white block, higher part", S, (0.90, 0.97), (8, 14), 4.6, "box_white")
GALLERY = Box("gallery", N, (0.17, 0.55), (2, 6), 2.6, "box_white")
LOUVRES, LOUVRE, LOUVRE_FOOT, LOUVRE_GAP = 16, (1.6, 1.2), 0.75, 0.3  # count and size (brief); height and the gap within a pair (M, November 2020)
COOLING = Box("cooling plant", N, (0.66, 0.82), (7, 14), 3.5, "plant_grey")
COOLING_FRAME, COOLING_TRAY = 2.5, 3.2  # its dark open frame ends, its pale tray ends; the fans stand 0.3 m higher (chosen)
FANS, FAN, FAN_RIM = ((0.684, 0.722, 0.758, 0.796), (8.85, 12.15)), 1.3, 0.14  # places, radius (M), rim (chosen)
SCREEN, SCREEN_THICK = Box("screen", S, (0.03, 0.26), (1.5, 14.5), 2.2, "box_white"), 0.2
BAR, BAR_ROOF, BAR_PAST = Box("bar", S, (0.28, 0.52), (1.5, 11), 3.6, "bar_red"), 0.4, 0.5
BAR_GLASS = 0.9, 2.9
# The red is as wide as the brief says only in its west part: 11 m on, both its sides step in. In the west part lies an open white court. All of it
# was read off the photo of November 2020 with a solved camera, 0.5 m, and is laid from the brief's west end.
BAR_STEP, BAR_STEP_IN = 0.413, 2.2
COURT_S, COURT_D = (0.313, 0.373), (2.8, 11.0)
EAVE_OUT, EAVE_THICK, EAVE_IN = 1.0, 0.25, 0.1  # (M, November 2020); how much shorter than the bar it is at each end (chosen)
POOL_DECK = Box("pool deck", S, (0.52, 0.77), (1, 15.35), 0.75, "box_white")
# The water runs along the outer front, its middle 3.7 m in from it (brief; the aerial photo of 2024 reads 4.2, A, 0.5 m).
POOL_LINE, POOL_SIZE, POOL_HEIGHT, POOL_RIM = ((11.89, -86.07), (26.83, -74.83)), (19.2, 3.6), 0.9, 0.15
