"""KIAD control tower: walls, ledges and rails round its eight sides."""

import math

import numpy as np

from common.mesh import Solid, chain, normalised
from kiad.tower_sizes import (
    FLARE_CURVE,
    FLARE_FOOT,
    FLARE_FROM,
    FLARE_HEAD,
    FLARE_TO,
    LEAN,
    LOUVRE_HALF,
    PANEL_TONES,
    RIM,
    SLOPE,
    STRIP_PANES,
    TILE_SIZE,
    UPRIGHT_WIDE,
    UPRIGHTS,
    rng,
)


# ================================================================ eight sides
def flare(z):
    """a and b of the flare at a height."""
    t = min(max((z - FLARE_FOOT) / (FLARE_HEAD - FLARE_FOOT), 0), 1)
    return tuple(p + (q - p) * (w * t**m + (1 - w) * t**n) for p, q, (w, m, n) in zip(FLARE_FROM, FLARE_TO, FLARE_CURVE))


def flare_normal(side, z):
    """The smooth normal of one of the flare's strips at a height."""
    low, high = max(z - 0.01, FLARE_FOOT), min(z + 0.01, FLARE_HEAD)
    slope = (flare(high)[side % 2] - flare(low)[side % 2]) / (high - low)
    return normalised(np.append(facing(side)[0], -slope))


def cab(z):
    """The plane of cab wall, glass and fascia at a height."""
    return RIM.off(LEAN * (RIM.z - z), z)


def facing(side):
    """The outward and the leftward direction of a side, seen from above. Side 0 looks along +X; even sides are the straight ones."""
    turn = math.pi / 4 * side
    return np.array([math.cos(turn), math.sin(turn)]), np.array([-math.sin(turn), math.cos(turn)])


def half(side, level):
    return math.sqrt(2) * level.b - level.a if side % 2 == 0 else math.sqrt(2) * level.a - level.b


def on_side(side, level, s, back=0.0):
    """A point on a side, s metres anticlockwise from its middle, back metres behind it."""
    out, along = facing(side)
    return np.array([*((level[1 + side % 2] - back) * out + s * along), level.z])


def octagon(level):
    """Its eight corners, anticlockwise from above; corner k is the first one of side k."""
    return [on_side(k, level, -half(k, level)) for k in range(8)]


def corners(side, level):
    return [-half(side, level), half(side, level)]


def uprights(side, level):
    """Shaft and flare are cut at their upright joints."""
    first, last = corners(side, level)
    return [first, *(UPRIGHTS if side % 2 else ()), last]


def quarters(side, level):
    """A band is cut at its joints: in the middle and at both quarters."""
    return [half(side, level) * t for t in (-1, -0.5, 0, 0.5, 1)]


def louvred(side, level):
    """The lowest band's cuts beside a louvre, which covers the middle joint."""
    first, one, _, two, last = quarters(side, level)
    return [first, one, -LOUVRE_HALF, LOUVRE_HALF, two, last] if side % 2 else quarters(side, level)


def strip_panes(side, level):
    count, reach = STRIP_PANES[side % 2]
    first, last = corners(side, level)
    return [first, *np.linspace(-reach, reach, count + 1), last]


def openings(side, level):
    """Behind the parapet a diagonal side has a dark upright at each end of its balcony."""
    first, last = corners(side, level)
    return [first, first + UPRIGHT_WIDE, last - UPRIGHT_WIDE, last] if side % 2 else [first, last]


def stitch(solid, side, low, high, look):
    """Fills the wall between two lines of a side, each a level and its places s. They need not have the same number of places.

    look is the material, uv(level, s), normal(z) or None, and shade(z).
    """
    material, uv, normal, shade = look
    one, two = low[1], high[1]
    lines = [[(level, s) for s in places] for level, places in (low, high)]

    def face(corner):
        bent = [normal(lv.z) for lv, _ in corner] if normal else None
        solid.face([on_side(side, *q) for q in corner], material, [uv(*q) for q in corner], bent, [shade(lv.z) for lv, _ in corner])

    if len(one) == len(two) == 2:
        face([*lines[0], *lines[1][::-1]])
        return
    share = [[(s - p[0]) / (p[-1] - p[0]) for s in p] for p in (one, two)]
    i = j = 0
    while i < len(one) - 1 or j < len(two) - 1:
        along = j == len(two) - 1 or (i < len(one) - 1 and share[0][i + 1] <= share[1][j + 1])
        face([lines[0][i], lines[0][i + 1], lines[1][j]] if along else [lines[0][i], lines[1][j + 1], lines[1][j]])
        i, j = (i + 1, j) if along else (i, j + 1)


def course(solid, low, high, cuts, look, low_also=None, high_also=None):
    """One row of wall round the tower between two levels, cut into panels. look(side, k, middle) gives the look of panel k.

    low_also and high_also are the cuts of the row below or above, whose corners this row takes in.
    """
    for side in range(8):
        ends = [cuts(side, level) for level in (low, high)]
        more = [also(side, level) if also else [] for also, level in ((low_also, low), (high_also, high))]
        for k in range(len(ends[0]) - 1):
            lines = [[e[k], *(s for s in m if e[k] + 1e-6 < s < e[k + 1] - 1e-6), e[k + 1]] for e, m in zip(ends, more)]
            stitch(solid, side, (low, lines[0]), (high, lines[1]), look(side, k, sum(lines[0][:: len(lines[0]) - 1]) / 2))


def ledge(solid, low, high, cuts_low, cuts_high, material, shade=1.0):
    """The level or sloping ring between two outlines, in the order of the wall: from below up, or from outside in."""
    look = (material, plain, None, lambda z: shade)
    for side in range(8):
        stitch(solid, side, (low, cuts_low(side, low)), (high, cuts_high(side, high)), look)


def plain(*_):
    return 0.5, 0.5


def same(material, uv=plain, normal=None, shade=lambda z: 1.0):
    """One look for every panel of a course."""
    return lambda side, k, middle: (material, uv, normal, shade)


# ================================================================ concrete
def tile_u(joints, s):
    """The tile's u at a place of a side: an upright joint of the tile on each of the side's, and none at its ends."""
    m = int(np.searchsorted(joints, s))
    if m == 0:
        return -min((joints[0] - s) / TILE_SIZE, 0.23)
    if m == len(joints):
        return 0.25 * (m - 1) + min((s - joints[-1]) / TILE_SIZE, 0.23)
    return 0.25 * (m - 1 + (s - joints[m - 1]) / (joints[m] - joints[m - 1]))


def concrete(side, cuts, v):
    """Texture places on a side whose inner cuts are joints. v(z) runs from 0 to 0.5 over a course."""

    def uv(level, s):
        joints = cuts(side, level)[1:-1]
        return (tile_u(joints, s), v(level.z)) if joints else (s / TILE_SIZE + 0.13 * side, 0.5 + v(level.z))

    return uv


def tone_table(rows, around):
    """One tone a panel, never that of the panel beside or below it."""
    table = np.full((rows, around), -1)
    for n in range(rows):
        for p in range(around):
            beside = {table[n, p - 1], table[n, (p + 1) % around], table[n - 1, p] if n else -1}
            table[n, p] = rng.choice([t for t in range(4) if t not in beside])
    return np.array(PANEL_TONES)[table]


def bar(name, p, q, across, up, material):
    """A closed bar from p to q. across and up hold a direction and the bar's size that way."""
    (one, wide), (two, high) = across, up
    one, two = np.asarray(one, float) * wide / 2, np.asarray(two, float) * high / 2
    return chain(name, [[np.asarray(c, float) + x * one + y * two for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for c in (p, q)], material)


def stake(name, foot, top, size, material, side=0, count=4):
    """An upright post from a foot to a height, square and turned with a side of the tower, or with more sides.

    Its ends slope a little: a level end hidden in another shape would draw dashes through it (look guide, section 5).
    """
    turns = math.pi / 4 * side + 2 * math.pi * (np.arange(count) + 0.5) / count
    ring = [size / 2 / math.cos(math.pi / count) * np.array([math.cos(t), math.sin(t)]) for t in turns]
    return chain(name, [[np.array([foot[0] + x, foot[1] + y, z + SLOPE * x]) for x, y in ring] for z in (foot[2], top)], material)


def hoop(name, ring, section, material, smooth=None):
    """A closed rail round the tower. ring(d) gives its corners from above, moved out by d; section holds d and height, anticlockwise as
    one looks along the rail. smooth(i, d, dz) gives the normal at a side's face, or the faces are flat."""
    solid = Solid(name)
    lines = [[np.array([*p[:2], z]) for p in ring(d)] for d, z in section]
    middle = np.mean(section, axis=0)
    for m, (low, high) in enumerate(zip(lines, lines[1:] + lines[:1])):
        after = section[(m + 1) % len(section)]
        for i in range(len(low)):
            j = (i + 1) % len(low)
            bent = [smooth(i, *(np.array(q) - middle)) for q in (section[m], section[m], after, after)] if smooth else None
            solid.face([low[i], low[j], high[j], high[i]], material, None, bent)
    return solid


def square(z, size, d=0.025):
    """A rail's section. It lies a little outside its posts, or their faces would share a plane."""
    h = size / 2
    return [(d + h, z - h), (d + h, z + h), (d - h, z + h), (d - h, z - h)]


def around(level, every, middle=False):
    """Side and place of posts round an outline: from corner to corner, or in the middles between."""
    found = []
    for side in range(8):
        wide = 2 * half(side, level)
        count = max(1, round(wide / every))
        found += [(side, -wide / 2 + (i + 0.5 * middle) * wide / count) for i in range(count)]
    return found
