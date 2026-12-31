"""The Main Terminal's glass hall: the bays between the columns, both ends, the door boxes and the lamps in the soffit."""

import math

import numpy as np
from common.mesh import Solid, normalised
from kiad.terminal_columns import back_edge
from kiad.terminal_pictures import HALL_PANES, on_sheet, pane_on
from kiad.terminal_shapes import loft
from kiad.terminal_sizes import (
    BACK_HALF,
    BAR,
    BAY,
    COLUMNS,
    DOOR_HALF,
    DOOR_HEAD,
    DOOR_PANES,
    DOOR_POST,
    DOOR_TOP,
    DOOR_V,
    END_BARS,
    END_PANES,
    FLOOR,
    LAMP_OUT,
    LAMP_RADIUS,
    NORTH,
    PANES,
    PROUD,
    SAG,
    SOUTH,
    STRIPS,
)


def curve_in(across):
    """How far the glass stands behind the columns' back edges; across runs from -1 to 1 between them."""
    return SAG * max(1 - across * across, 0)


def glass_at(side, across, h):
    return back_edge(side, h) - side.out * curve_in(across)


def meets(section, place, start=14.0):
    """The height where a leaning line, its v given by its height, meets the shell's underside."""
    h = start
    for _ in range(40):
        h = section.under.height(place(h))
    return h


class Bay:
    """The glass between two columns: a row of places across it, each with its lean and its outward direction."""

    def __init__(self, section, side, start):
        self.side, self.start = side, start + BACK_HALF
        self.wide = BAY - 2 * BACK_HALF
        self.across = np.linspace(-1, 1, STRIPS + 1)
        self.u = self.start + self.wide * (self.across + 1) / 2
        self.heads = [meets(section, lambda h, a=a: glass_at(side, a, h)) for a in self.across]
        self.lean = normalised(np.array([0, side.lean, 1.0]))
        plan = np.array([(u, glass_at(side, a, FLOOR)) for u, a in zip(self.u, self.across)])
        run = np.gradient(plan, axis=0)
        way = np.cross(np.column_stack([run, np.zeros(len(run))]), self.lean)
        self.out = normalised(way * np.sign(way[:, 1:2]) * side.out)

    def at(self, i, h, before=0.0, up=0.0):
        """Place number i at height h, moved outward and up along the glass. The first and the last stand inside the columns."""
        u = self.u[i] + (0.05 if i == STRIPS else -0.05 if i == 0 else 0)
        return np.array([u, glass_at(self.side, self.across[i], h), h]) + before * self.out[i] + up * self.lean


def glazing(name, material, lines, out, spread):
    """A closed pane of glass. lines are those in front, each (foot, head), and two behind, where it is one plain face. out is the way it looks.
    spread(strip, side, height) is a place on the sheet."""
    front, back = lines
    solid, count = Solid(name), len(front) - 1
    dark = on_sheet("spot", 0.5, 0.5)
    hidden = lambda corner, way: solid.face(corner, material, [dark] * len(corner), None, 1.0, way)
    for i in range(count):
        (a, b), (c, d) = front[i], front[i + 1]
        solid.face([a, c, d, b], material, [spread(i, s, p[2]) for s, p in ((0, a), (1, c), (1, d), (0, b))], None, 1.0, out)
    (e, f), (g, h) = back
    hidden([e, g, h, f], -np.asarray(out, float))
    for k, way in ((0, (0, 0, -1)), (1, (0, 0, 1))):
        solid.strip([p[k] for p in front], [p[k] for p in back], material, way, uv=lambda p: dark)
    along = front[-1][0] - front[0][0]
    hidden([front[0][0], front[0][1], f, e], -along)
    hidden([front[-1][0], front[-1][1], h, g], along)
    return solid


FOOT_IN, HEAD_IN = 0.55, 0.12  # how far the glass runs on into the floor and into the shell; the uprights go BAR_ON further
BAR_ON = 0.04


def build_bay(section, side, k, rng):
    bay = Bay(section, side, COLUMNS[k])
    picked = rng.integers(0, HALL_PANES, PANES)
    per = STRIPS // PANES
    front = [(bay.at(i, FLOOR - FOOT_IN), bay.at(i, bay.heads[i] + HEAD_IN)) for i in range(STRIPS + 1)]
    behind = np.array([0, -side.out * (SAG + 0.15), 0])
    back = [tuple(p + behind for p in front[i]) for i in (0, -1)]
    spread = lambda i, s, h: pane_on(int(picked[i // per]), (i % per + s) / per, h)
    found = [glazing(f"glass {side.out} {k}", "hall_glass", (front, back), (0, side.out, 0), spread)]
    for i in range(per, STRIPS, per):  # the uprights
        ahead, behind_ = PROUD["upright"]
        beside = normalised(np.cross(bay.out[i], bay.lean)) * BAR / 2
        rings = [[bay.at(i, h, f) + s * beside for f, s in ((ahead, -1), (ahead, 1), (-behind_, 1), (-behind_, -1))]
                 for h in (FLOOR - FOOT_IN - BAR_ON, bay.heads[i] + HEAD_IN + BAR_ON)]  # fmt: skip
        found.append(loft("upright", rings, "frame_dark"))
    bars = [(h, "level", -BAR / 2, BAR / 2) for h in side.bars] + [(None, "head", -0.25, 0.08)]
    for h, kind, low, high in bars:
        ahead, behind_ = PROUD[kind]
        rings = [[bay.at(i, h or bay.heads[i], f, up) for f, up in ((ahead, low), (ahead, high), (-behind_, high), (-behind_, low))]
                 for i in range(0, STRIPS + 1, per)]  # fmt: skip
        found.append(loft(kind, rings, "frame_dark", even=True))
    for m in range(6):  # the lamps in the soffit
        across = 2 * (m + 0.5) / 6 - 1
        h = meets(section, lambda z, a=across: glass_at(side, a, z))
        v = glass_at(side, across, h) + side.out * LAMP_OUT
        found.append(lamp(section, bay.start + bay.wide * (across + 1) / 2, v))
    if side.out > 0 and k % 2 == 0:  # the odd bays, counted from 1 at the west end
        found += build_door_front(bay, rng)
    return found


def lamp(section, u, v):
    """A flat round lens 2.5 cm proud of the shell's underside, its body a cone inside the shell."""
    down = np.array([0, *section.under.way(v)])
    middle = np.array([u, v, section.under.height(v)])
    beside = np.cross(down, [1, 0, 0])
    ways = [math.cos(a) * np.array([1, 0, 0]) + math.sin(a) * beside for a in np.arange(8) * math.pi / 4]
    ring = [middle + 0.025 * down + LAMP_RADIUS * w for w in ways]
    solid, inner = Solid("lamp"), middle - 0.2 * down
    solid.face(ring, "soffit_lamp", None, [down] * 8, 1.0, down)
    for i in range(8):
        a, b = ways[i], ways[(i + 1) % 8]
        normals = [normalised(a - down), normalised(b - down), -down]  # shared along the cone, which nobody sees, for the file's size
        solid.face([ring[i], ring[(i + 1) % 8], inner], "soffit_lamp", None, normals, 1.0, a + b - down)
    return solid


def build_door_front(bay, rng):
    """The glazed entrance of one bay from column to column, a little behind their faces, with a dark band and a flat dark roof over it.

    What lies behind the glass and the band slopes, since nobody sees it there and a level face would show through as dashes.
    """
    middle = bay.start + bay.wide / 2
    borders = np.linspace(-1, 1, DOOR_PANES + 1) * DOOR_HALF
    front = [tuple(np.array([middle + u, DOOR_V, h]) for h in (4.30, DOOR_HEAD + 0.25)) for u in borders]
    back = [tuple(np.array([middle + u, DOOR_V - 0.3, h]) for h in (4.15, DOOR_HEAD)) for u in (-DOOR_HALF, DOOR_HALF)]
    picked = rng.permutation(DOOR_PANES)
    spread = lambda i, s, h: on_sheet("door", (int(picked[i]) + 0.1 + 0.8 * s) / DOOR_PANES, (h - FLOOR) / (DOOR_HEAD - FLOOR))
    found = [glazing("door glass", "end_glass", (front, back), (0, 1, 0), spread)]
    face, rings = DOOR_V + 0.05, []
    for u in np.linspace(-1, 1, 7) * (DOOR_HALF + 0.05):
        wall = glass_at(bay.side, 2 * u / bay.wide, DOOR_TOP) - 0.1
        rings.append([(middle + u, v, h) for v, h in ((face, DOOR_HEAD), (face, DOOR_TOP), (wall, DOOR_TOP), (wall, DOOR_TOP - 0.02))])
    found.append(loft("door roof", rings, "frame_dark"))
    for u in borders[1:-1]:
        near, far, half = DOOR_V + 0.028, DOOR_V - 0.1, DOOR_POST / 2
        foot = [(middle + x, v, 4.26) for x, v in ((u - half, far), (u + half, far), (u + half, near), (u - half, near))]
        found.append(loft("door post", [foot, [(x, v, DOOR_HEAD + 0.25 - (near - v)) for x, v, _ in foot]], "frame_dark"))
    return found


def end_pane(name, front, back, s, spread):
    """The glass of an end wall, whose head follows the hanging roof on both faces."""
    solid, dark = Solid(name), [on_sheet("spot", 0.5, 0.5)] * 4
    for i, ((a, b), (c, d), (e, f), (g, h)) in enumerate(zip(front, front[1:], back, back[1:])):
        solid.face([a, c, d, b], "end_glass", [spread(i, x, p[2]) for x, p in ((0, a), (1, c), (1, d), (0, b))], None, 1.0, (s, 0, 0))
        for corner, way in (([e, g, h, f], (-s, 0, 0)), ([b, d, h, f], (0, 0, 1)), ([a, c, g, e], (0, 0, -1))):
            solid.face(corner, "end_glass", dark, None, 1.0, way)
    for k, way in ((0, (0, -1, 0)), (-1, (0, 1, 0))):
        solid.face([*front[k], *back[k][::-1]], "end_glass", dark, None, 1.0, way)
    return solid


def build_end(section, s, rng):
    """The flat glass wall between the last two columns at one end. s is 1 for the east."""
    u = s * COLUMNS[-1]
    lean = lambda t: SOUTH.lean + (NORTH.lean - SOUTH.lean) * t
    foot = lambda t: SOUTH.foot + (NORTH.foot - SOUTH.foot) * t
    place = lambda t, h, aside=0.0: foot(t) + aside + lean(t) * (h - FLOOR)
    shares = np.arange(END_PANES + 1) / END_PANES
    aside = [-0.05, *[0.0] * (END_PANES - 1), 0.05]
    front, back = [], []
    for t, move in zip(shares, aside):
        head = meets(section, lambda h, t=t, m=move: place(t, h, m))
        pair = [np.array([u, place(t, h, move), h]) for h in (FLOOR - FOOT_IN - 2 * BAR_ON - 0.02, head + HEAD_IN)]
        front.append(tuple(pair))
        back.append(tuple(p - [s * 0.2, 0, 0] for p in pair))
    picked = rng.integers(0, HALL_PANES, END_PANES)
    found = [end_pane(f"end glass {s}", front, back, s, lambda i, side, h: pane_on(int(picked[i]), side, h))]

    def bar(kind, low, high, half):
        ahead, behind = PROUD[kind]
        climb = np.array([0, 0.18 if kind == "level" else 0])  # a level bar rises a little inward, so that its hidden half draws no line
        section_ = ((ahead, -1), (ahead, 1), (-behind, 1), (-behind, -1))
        rings = [[(u + s * x, *(p + sign * half - x * climb)) for x, sign in section_] for p in (low, high)]
        found.append(loft(kind, rings, "frame_dark"))

    for j in range(1, END_PANES):
        for move in (-0.225, 0.225) if j % 2 == 0 else (0.0,):  # every second one is a pair 0.45 m apart (M)
            head = meets(section, lambda h, t=shares[j], m=move: place(t, h, m))
            ends = [np.array([place(shares[j], h, move), h]) for h in (FLOOR - FOOT_IN - BAR_ON, head + HEAD_IN + BAR_ON)]
            bar("upright", *ends, np.array([BAR / 2, 0]))
    rows = section.under.rows
    for h in END_BARS:
        north = place(1, h) + 0.05
        climbs = rows[rows[:, 0] > 80]
        south = float(np.interp(h - 0.15, climbs[:, 1], climbs[:, 0])) if h > section.under.height(62) else place(0, h) - 0.05
        bar("level", np.array([south, h]), np.array([north, h]), np.array([0, BAR / 2]))
    return found
