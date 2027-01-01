"""KJFK Constellation: the wing with its fillet, the tail plane and the three fins.

Each is one closed skin round a section. j runs once round the section: back along its upper side, down the rear edge, and forward below.
"""

import math

import numpy as np
from kjfk import constellation_pictures as pictures
from kjfk.constellation_forms import skin
from kjfk.constellation_plan import (
    FIN_BOOT,
    FIN_BOOT_RUN,
    FIN_EDGE,
    FIN_FOOT,
    FIN_LEAN,
    FIN_LONG,
    FIN_ROOT,
    FIN_ROUND,
    FIN_S,
    FIN_THICK,
    FIN_TOP,
    FIN_WIDEST,
    FIN_Y,
    TAIL,
    TAIL_BOOT,
    TAIL_BOOT_Y,
    TAIL_EDGE,
    TAIL_FILLET,
    TAIL_ROWS,
    TAIL_TIP,
    TAIL_Y,
    WING,
    WING_BOOT,
    WING_BOOT_Y,
    WING_EDGE,
    WING_FILLET,
    WING_ROWS,
    WING_TIP,
    WING_Y,
    smooth,
    spot,
)

NEAR = (0, 0.05, 0.18, 0.48, 1.0)  # where the section has an edge: parts of the black front edge's depth,
FAR = (0, 0.06, 0.14, 0.24, 0.36, 0.50, 0.66, 0.83, 1.0)  # and of the rest
BOOT, SIDE = len(NEAR) - 1, len(NEAR) + len(FAR) - 2
ROUND = 2 * SIDE + 1
TIP_TURNS = (20, 40, 55, 70, 82, 90)  # degrees of the quarter circle that rounds a tip
FIN_ROWS = (
    0, 0.004, 0.015, 0.035, 0.065, FIN_BOOT[0], 0.15, 0.22, 0.30, FIN_WIDEST, 0.48, 0.56, 0.64, 0.71,
    0.78, 0.84, 0.89, FIN_BOOT[1], 0.965, 0.988, 0.997, 1,
)  # fmt: skip


def depth(j, chord, boot):
    """How far behind the front edge a place lies, and whether it is on the lower side."""
    j = j % ROUND
    under, j = (True, ROUND - j) if j > SIDE + 0.5 else (False, j)
    j = min(j, SIDE)
    if j <= BOOT:
        return boot * float(np.interp(j, range(BOOT + 1), NEAR)), under
    return boot + (chord - boot) * float(np.interp(j - BOOT, range(len(FAR)), FAR)), under


def foil(part, thick, edge):
    """Half the thickness of a section at a part of its depth: a round front edge, and a rear one that is edge thick."""
    full = 5 * (0.2969 * math.sqrt(part) - 0.1260 * part - 0.3516 * part**2 + 0.2843 * part**3 - 0.1036 * part**4)
    return max(thick - edge * 0.3, 0) * full + edge / 2 * part


# ================================================================ wing and tail plane
class Plane:
    """A wing from tip to tip. Its tables give front and rear edge, height of the middle and thickness over the distance from the axis."""

    def __init__(self, places, table, tip, *, edge, boot, fillet):
        self.last, (self.tip, self.end) = places[-1], tip
        self.lines = {key: smooth(list(zip(places, values))) for key, values in table.items()}
        self.edge, self.boot, self.fillet = edge, boot, fillet

    def at(self, key, y):
        if y <= self.last:
            return self.lines[key](y)
        part = min((y - self.last) / (self.tip - self.last), 1)
        bent = part if key == "middle" else 1 - math.sqrt(1 - part * part)
        return self.lines[key](self.last) + bent * (self.end[key] - self.lines[key](self.last))

    def flare(self, y):
        """The fillet, from 0 where it begins to 1 at the body, and on."""
        return min(max((self.fillet.at + self.fillet.wide - y) / self.fillet.wide, 0), 1.3) ** 2

    def point(self, y, j):
        side, flare, shape = abs(y), self.flare(abs(y)), self.fillet
        front, rear, middle, thick = (self.at(key, side) for key in ("front", "rear", "middle", "thick"))
        front, rear = front - shape.front * flare, rear + shape.rear * flare
        back, under = depth(j, rear - front, self.boot)
        part = back / (rear - front)
        half, swell = foil(part, thick, self.edge), math.sin(math.pi * part**0.75) ** 1.2 if 0 < part < 1 else 0.0
        fall = min(part / 0.2, 1) * (1 - max((part - shape.close) / max(1 - shape.close, 1e-6), 0) ** 2)
        top, low = half + shape.up * flare * swell, half + shape.down * flare * fall
        up = -low if under else top
        if SIDE < j % ROUND < SIDE + 1:  # the rear edge's own short face runs from the upper side to the lower one
            up = top + (j % ROUND - SIDE) * (-low - top)
        return spot(front + back, y, middle - shape.sink * flare * part**2 + up)

    def rows(self, inner):
        half = [*inner, *(self.last + (self.tip - self.last) * math.sin(math.radians(a)) for a in TIP_TURNS)]
        return [-y for y in half[::-1]] + half


def build_plane(name, plane, inner, boot_y):
    """Both halves in one skin, which runs on inside the body."""
    ys = plane.rows(inner)

    def surface(t, j):
        y = float(np.interp(t, range(1, len(ys) + 1), ys))
        here, shut = plane.point(y, j), min(max(min(t, len(ys) + 1 - t), 0), 1)
        if shut < 1:
            here = (plane.point(y, 0) + plane.point(y, SIDE)) / 2 * (1 - shut) + here * shut
        return here

    def paint(t, j):
        y = abs(float(np.interp(t, range(1, len(ys) + 1), ys)))
        if (j < BOOT or j > ROUND - BOOT) and boot_y[0] < y < boot_y[1]:
            return "black_rubber"
        return "metal_top" if j < SIDE else "bare_metal"

    def place(material, t, j):
        here = surface(t, j)
        return pictures.flat_place(material, here[1], -here[0])

    return skin(name, surface, (range(len(ys) + 2), range(ROUND + 1)), paint, place)


# ================================================================ fins
def fin_half(part):
    """Half the fin's length at a part of its height."""
    up = part > FIN_WIDEST
    off = (part - FIN_WIDEST) / (1 - FIN_WIDEST) if up else (FIN_WIDEST - part) / FIN_WIDEST
    power = FIN_ROUND[1 if up else 0]
    return FIN_LONG / 2 * max(1 - off**power, 0) ** (1 / power)


def fin_point(y, part, j):
    half, middle = fin_half(part), FIN_S + FIN_LEAN * max((part - FIN_WIDEST) / (1 - FIN_WIDEST), 0) ** 1.5
    h = FIN_FOOT + part * (FIN_TOP - FIN_FOOT)
    if half < 1e-6:
        return spot(middle, y, h)
    back, under = depth(j, 2 * half, min(TAIL_BOOT, 0.8 * half))
    wide = foil(back / (2 * half), FIN_THICK * min(2 * half / FIN_LONG, 1) ** 0.7, FIN_EDGE * min(half, 1))
    off = wide * (1 - 2 * (j % ROUND - SIDE)) if SIDE < j % ROUND < SIDE + 1 else -wide if under else wide
    return spot(middle - half + back, y + off, h)


def fin_black(part):
    """How far round the section the black front edge reaches at a part of the fin's height: it runs out to nothing at both ends."""
    deep = min(part - FIN_BOOT[0], FIN_BOOT[1] - part) * (FIN_TOP - FIN_FOOT) / FIN_BOOT_RUN
    return float(np.interp(deep, NEAR, range(BOOT + 1)))


def fin_black_edge(rows):
    """The rear limit of the black as rows of points, one on either side: a corner at every line of the section and at every row it crosses."""
    run = FIN_BOOT_RUN / (FIN_TOP - FIN_FOOT)
    bends = {end + way * run * deep for end, way in zip(FIN_BOOT, (1, -1)) for deep in NEAR}
    parts = [p for p in sorted(bends | set(rows)) if max(rows[0], FIN_BOOT[0]) <= p <= FIN_BOOT[1]]
    edge = [(float(np.interp(p, rows, range(len(rows)))), fin_black(p)) for p in parts]
    return [edge, [(t, ROUND - j) for t, j in edge]]


def build_fin(y):
    """An outer fin whole; of the middle one the part over the body, closed inside it."""
    root = (FIN_ROOT - FIN_FOOT) / (FIN_TOP - FIN_FOOT)
    rows = FIN_ROWS if y else (root, *(r for r in FIN_ROWS if r > root + 0.03))
    low = 0 if y else -1

    def surface(t, j):
        part = float(np.interp(t, range(len(rows)), rows))
        here = fin_point(y, part, j)
        if t < 0 and low:
            here = here * (1 + t) - (fin_point(y, part, 0) + fin_point(y, part, SIDE)) / 2 * t
        return here

    def paint(t, j):
        part = float(np.interp(t, range(len(rows)), rows))
        return "black_rubber" if min(j, ROUND - j) < fin_black(part) else "bare_metal"

    def place(material, t, j):
        here = surface(t, j)
        return pictures.flat_place(material, here[2], -here[0])

    return skin("fin", surface, (range(low, len(rows)), range(ROUND + 1)), paint, place, cuts=fin_black_edge(rows))


def build():
    wing = Plane(WING_Y, WING, WING_TIP, edge=WING_EDGE, boot=WING_BOOT, fillet=WING_FILLET)
    tail = Plane(TAIL_Y, TAIL, TAIL_TIP, edge=TAIL_EDGE, boot=TAIL_BOOT, fillet=TAIL_FILLET)
    return [
        build_plane("wing", wing, WING_ROWS, WING_BOOT_Y),
        build_plane("tail plane", tail, TAIL_ROWS, TAIL_BOOT_Y),
        *(build_fin(y) for y in (-FIN_Y, 0, FIN_Y)),
    ]
