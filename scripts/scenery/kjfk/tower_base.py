"""The base building of the KJFK control tower, and the bridge to Terminal 4."""

import math
from itertools import pairwise

import numpy as np

from common.mesh import Solid, ground_shade, normalised
from kjfk.tower_shapes import boxed, fill, flat_face, frame_of, level_cuts, picture_uv, rail, rail_post, spaced, stick
from kjfk.tower_sizes import (
    ANNEXE,
    BANDS,
    BAY,
    BOW,
    BOW_FACETS,
    BRIDGE_BAR,
    BRIDGE_COLUMNS,
    BRIDGE_EAVES,
    BRIDGE_FLAT,
    BRIDGE_RAIL,
    BRIDGE_RAIL_V,
    BRIDGE_ROOF,
    BRIDGE_ROWS,
    BRIDGE_STEP,
    BRIDGE_U,
    BRIDGE_V,
    COLUMN_SIZE,
    COLUMN_V,
    COLUMNS,
    CROSSHEAD,
    END_BOX,
    INTO,
    LIT_BAYS,
    PLANT_LOUVRE_Z,
    PLANT_LOUVRES,
    PLANT_ROOF,
    PLANT_U,
    PLANT_V,
    RAISED,
    RECESS_DEEP,
    RECESS_FLOOR,
    RECESS_TOP,
    RECESS_U,
    ROOF_BOX,
    ROOF_LIGHT,
    ROWS_AT_GROUND,
    SHAFT,
    SHAFT_FOOT,
    SKIRT,
    SUNK,
    TERRACE_RAIL,
    TERRACE_RAIL_BACK,
    TERRACE_ROOF,
    TERRACE_U,
    TROUGH,
    TROUGH_PARAPET,
    UNIT,
    UPPER_RAIL,
    UPPER_RAIL_BACK,
    UPPER_ROOF,
    UPPER_U,
    UPPER_V,
    WING_FRONT,
    WING_ROOF,
    WING_U,
    WING_V,
)


# ================================================================ base building
def crossing(p, way, q, other):
    """Where two lines meet, each a point and a direction; p where they run the same way."""
    turn = way[0] * other[1] - way[1] * other[0]
    if abs(turn) < 1e-9:
        return p
    d = q - p
    return p + way * (d[0] * other[1] - d[1] * other[0]) / turn


def roof(solid, plan, rims, heights, section=None):
    """A roof over a plan (anticlockwise from above) behind parapets on its rims; its other sides run into a higher wall.

    From the parapet's top it falls inward all the way to the deck, 1.5 m behind the face, so that no hidden level face shows through the wall.
    Returns the rings from the parapet's outer edge inward: a point for each corner of the plan.
    """
    parapet, deck = heights
    section = section or ((0.0, parapet), (0.3, parapet), (0.7, deck + 0.35 * (parapet - deck)), (1.5, deck))
    plan, n = [np.asarray(p, float) for p in plan], len(plan)
    ways = [normalised(plan[(i + 1) % n] - plan[i]) for i in range(n)]
    lefts = [np.array([-w[1], w[0]]) for w in ways]
    rings = []
    for back, z in section:
        moved = [plan[i] + lefts[i] * back * rims[i] for i in range(n)]
        found = [crossing(moved[i], ways[i], plan[i - 1] + lefts[i - 1] * back * rims[i - 1], ways[i - 1]) for i in range(n)]
        rings.append([np.append(p, z if rims[i] or rims[i - 1] else deck) for i, p in enumerate(found)])
    for one, two in pairwise(rings):
        for i in range(n):
            if rims[i]:
                solid.face([one[i], one[(i + 1) % n], two[(i + 1) % n], two[i]], "matt")
    solid.flat(rings[-1], lambda x, y: deck, "matt")
    return rings


def top_line(rings, rims, i):
    """The upper edge of the wall under side i of a roof, from its first corner to its second."""
    j = (i + 1) % len(rims)
    if rims[i]:
        return [rings[0][i], rings[0][j]]
    line = [ring[i] for ring in rings] + [ring[j] for ring in rings[::-1]]
    return [p for k, p in enumerate(line) if not k or np.linalg.norm(p - line[k - 1]) > 1e-6]


def under_roof(solid, plan, rims, rings, rows, look, cells):
    """The walls under a roof down to the skirt, cut at rows, and the floor of the skirt. look(i, p) is fill's look for side i. cells maps a side to
    the edges of the pictures in it."""
    for i, (p, q) in enumerate(zip(plan, [*plan[1:], plan[0]])):
        p, q = np.asarray(p, float), np.asarray(q, float)
        way, long = normalised(q - p), np.linalg.norm(q - p)
        upper = [((c[:2] - p) @ way, c[2]) for c in top_line(rings, rims, i)]
        ring = [(0, SKIRT), (long, SKIRT), *upper[::-1]]
        cuts = level_cuts(0, long, rows) + cells.get(i, [])
        fill(solid, lambda c, p=p, w=way: (*(p + w * c[0]), c[1]), ring, cuts, lambda c, i=i: look(i, c), (way[1], -way[0], 0))
    solid.flat(plan, lambda x, y: SKIRT, "panel", up=False, shade=lambda p: ground_shade(SKIRT))


def grounded(p):
    return ground_shade(p[1])


def jointed(p):
    return p[0] / BAY, 0.5


def base_paint(z):
    return next(kind for foot, kind in BANDS if z > foot)


def wall_look(bays, start, long, name):
    """The look of a wall with the base's bands. Its glass is divided into bays, some of them lit at night."""
    wide = long / bays

    def look(p):
        kind = base_paint(p[1])
        if kind != "glass":
            return "pale" if kind == "pale" else "panel", jointed, grounded
        bay = min(int((p[0] - start) / wide), bays - 1)
        picture = "band lit" if bay in LIT_BAYS[name] else "band " + "aab"[(bay * 5) % 3]
        return "base", lambda q: picture_uv(picture, (q[0] - start) / wide - bay, (q[1] - 10.3) / 1.7), 1.0

    return look


def bay_cuts(bays, start, long):
    return [((start + long * k / bays, 10.3), (start + long * k / bays, 12.0)) for k in range(1, bays)]


def bow_line():
    """The bowed front of the upper block, from its v negative corner to its v positive one."""
    radius = (UPPER_V**2 + BOW**2) / (2 * BOW)
    return [np.array([UPPER_U[1] + math.sqrt(radius**2 - v * v) - radius + BOW, v]) for v in np.linspace(-UPPER_V, UPPER_V, BOW_FACETS + 1)]


def build_main():
    """The upper block and the terrace block in front of it, with the open parking level under them: one closed shape round the shaft."""
    solid, hole, bow = Solid("base building"), SHAFT - 0.05, bow_line()
    (back, front), v = UPPER_U, UPPER_V
    plan = [(back, -v), *bow, (back, v), (back, hole), (hole, hole), (hole, -hole), (back, -hole)]
    rims = [True] * (BOW_FACETS + 3) + [False] * 3 + [True]
    rings = roof(solid, plan, rims, UPPER_ROOF)
    terrace = [(front, -v), (TERRACE_U, -v), (TERRACE_U, v), *bow[::-1][:-1]]
    terrace_rims = [True] * 3 + [False] * BOW_FACETS
    lower = roof(solid, terrace, terrace_rims, TERRACE_ROOF)
    build_bow(solid, bow, [top_line(lower, terrace_rims, 3 + k) for k in range(BOW_FACETS)][::-1])
    rows, top = [z for z, _ in BANDS[:-1]], UPPER_ROOF[0]
    # the two sides
    high, bays = front - back, round((front - back) / BAY)
    ring = [(back, SKIRT), (TERRACE_U, SKIRT), (TERRACE_U, RECESS_FLOOR), (RECESS_U, RECESS_FLOOR), (RECESS_U, RECESS_TOP), (TERRACE_U, RECESS_TOP)]
    ring += [(TERRACE_U, TERRACE_ROOF[0]), (front, TERRACE_ROOF[0]), (front, top), (back, top)]
    cuts = level_cuts(back, front, rows[:4]) + level_cuts(back, TERRACE_U, (*rows[4:6], *ROWS_AT_GROUND[:2]))
    cuts += level_cuts(back, RECESS_U, (RECESS_FLOOR, 1.4, RECESS_TOP)) + bay_cuts(bays, back, high)
    for sign, name in ((1, "plus"), (-1, "minus")):
        fill(solid, lambda p, s=sign: (p[0], s * v, p[1]), ring, cuts, wall_look(bays, back, high, name), (0, sign, 0))
    build_main_ends(solid, hole, rings, (len(bow) + 1, rims), rows)
    build_recess(solid)
    solid.flat([(back, -v), (TERRACE_U, -v), (TERRACE_U, v), *plan[-5:]], lambda x, y: SKIRT, "panel", up=False, shade=lambda p: ground_shade(SKIRT))
    return solid


def build_bow(solid, bow, feet):
    """The bowed wall over the terrace. feet are the lines where its facets meet the terrace's roof."""
    radius = (UPPER_V**2 + BOW**2) / (2 * BOW)
    centre = UPPER_U[1] + BOW - radius
    bays = 2 * BOW_FACETS
    for k, (p, q) in enumerate(pairwise(bow)):
        way, own = normalised(q - p), np.linalg.norm(q - p)
        lower = sorted((((c[:2] - p) @ way, c[2]) for c in feet[k]), key=lambda c: c[0])
        lower[0], lower[-1] = (0, lower[0][1]), (own, lower[-1][1])
        ring = [*lower, (own, UPPER_ROOF[0]), (0, UPPER_ROOF[0])]
        place = lambda c, p=p, way=way: (*(p + way * c[0]), c[1])
        above = wall_look(bays, -k * own, bays * own / 2, "front")
        look = lambda c, above=above: above(c) if c[1] > 10.3 else ("panel", jointed, 1.0)  # its foot follows the terrace's roof
        bent = lambda c, place=place: normalised([place(c)[0] - centre, place(c)[1], 0])
        cuts = level_cuts(0, own, (10.3, 12.0, 13.0)) + bay_cuts(2, 0, own)
        fill(solid, place, ring, cuts, look, (1, 0, 0), normal=bent)


def build_main_ends(solid, hole, rings, roof_side, rows):
    """The rear wall on both sides of the shaft, the walls inside the shaft, and the terrace's front."""
    (back, _), v, top = UPPER_U, UPPER_V, UPPER_ROOF[0]
    levels = sorted({*ROWS_AT_GROUND, *rows})
    long = v - hole
    for sign, name in ((1, "rear plus"), (-1, "rear minus")):
        ring = [(hole, SKIRT), (v, SKIRT), (v, top), (hole, top)]
        cuts = level_cuts(hole, v, levels) + bay_cuts(6, hole, long)
        fill(solid, lambda p, s=sign: (back, s * p[0], p[1]), ring, cuts, wall_look(6, hole, long, name), (-1, 0, 0))
    first, rims = roof_side
    for i, sign in ((first + 1, 1), (first + 3, -1)):
        line = sorted(((c[0], c[2]) for c in top_line(rings, rims, i)), key=lambda c: c[0])
        ring = [(back, SKIRT), (hole, SKIRT), *line[::-1], *((back, z) for z in levels[::-1])]
        fill(solid, lambda p, s=sign: (p[0], s * hole, p[1]), ring, (), lambda p: ("panel", None, 1.0), (0, -sign, 0))
    deck = UPPER_ROOF[1]
    solid.face([(hole, -hole, SKIRT), (hole, hole, SKIRT), (hole, hole, deck), (hole, -hole, deck)], "panel", facing=(-1, 0, 0))
    a, floor, over, high = PLANT_V, RECESS_FLOOR, RECESS_TOP, TERRACE_ROOF[0]
    ring = [
        (-v, SKIRT),
        (v, SKIRT),
        (v, floor),
        (a, floor),
        (a, over),
        (v, over),
        (v, high),
        (-v, high),
        (-v, over),
        (-a, over),
        (-a, floor),
        (-v, floor),
    ]
    cuts = level_cuts(-v, v, (*rows[4:6], *ROWS_AT_GROUND[:2])) + level_cuts(-a, a, (floor, 1.4, over))
    look = lambda p: ("pale" if base_paint(p[1]) == "pale" else "panel", jointed, grounded)
    fill(solid, lambda p: (TERRACE_U, p[0], p[1]), ring, cuts, look, (1, 0, 0))


def build_recess(solid):
    """The open parking level: its dark back wall, its floor and its ceiling, on both sides."""
    a, v, deep, front = PLANT_V, UPPER_V, UPPER_V - RECESS_DEEP, TERRACE_U - RECESS_DEEP
    for sign in (1, -1):
        line = [np.array([u, sign * w]) for u, w in ((TERRACE_U, a), (front, a), (front, deep), (RECESS_U, deep), (RECESS_U, v))]
        for p, q in pairwise(line):
            out = np.array([q[1] - p[1], p[0] - q[0], 0]) * sign
            for low, high in pairwise((RECESS_FLOOR, 1.4, RECESS_TOP)):
                tones = [ground_shade(low)] * 2 + [ground_shade(high)] * 2
                solid.face([np.append(p, low), np.append(q, low), np.append(q, high), np.append(p, high)], "dark", None, None, tones, out)
        plan = [*line, np.array([TERRACE_U, sign * v])]
        solid.flat(plan, lambda x, y: RECESS_FLOOR, "dark", shade=lambda p: 0.7)
        solid.flat(plan, lambda x, y: RECESS_TOP, "dark", up=False)


def column(name, u, v, thick, top, key):
    """A round column from the skirt up, its top a cone inside what it carries."""
    solid, sides = Solid(name), 16
    turns = [np.array([math.cos(t), math.sin(t), 0]) for t in 2 * np.pi * np.arange(sides) / sides]
    at = lambda n, z: np.array([u, v, z]) + n * thick / 2
    for low, high in pairwise((SUNK, *ROWS_AT_GROUND, top)):
        for i in range(sides):
            n = [turns[i], turns[(i + 1) % sides]]
            tones = [ground_shade(low)] * 2 + [ground_shade(high)] * 2
            solid.face([at(n[0], low), at(n[1], low), at(n[1], high), at(n[0], high)], key, None, [n[0], n[1], n[1], n[0]], tones)
    for i in range(sides):
        solid.face([at(turns[i], top), at(turns[(i + 1) % sides], top), np.array([u, v, top + 0.4])], key)
    solid.face([at(n, SUNK) for n in turns[::-1]], key)
    return solid


def build_wings():
    """The rear wings: a deck behind a parapet, and the lower trough between it and the upper block, which runs on round the upper block's corners."""
    solid, hole, (rear, end), v, mid = Solid("rear wings"), SHAFT - INTO, WING_U, WING_V, WING_FRONT
    into, side, neck = UPPER_U[0] + INTO, UPPER_V - INTO, SHAFT_FOOT[0][0] + INTO
    deck = [(rear, -v), (mid, -v), (mid, -hole), (neck, -hole), (neck, hole), (mid, hole), (mid, v), (rear, v)]
    rims = [True, True, False, False, False, True, True, True]
    rings = roof(solid, deck, rims, WING_ROOF)
    look, rows = (lambda p: ("panel", jointed, grounded)), ROWS_AT_GROUND

    def wall(place, ring, facing):
        cuts = level_cuts(min(p[0] for p in ring), max(p[0] for p in ring), rows) if ring[0][1] == SKIRT else ()
        fill(solid, place, ring, cuts, look, facing)

    trough = [(into, hole), (into, side), (end, side), (end, v), (mid, v), (mid, hole)]
    low = [False, False, True, True, False, False]
    section = ((0.0, TROUGH_PARAPET), (0.3, TROUGH_PARAPET), (0.62, TROUGH + 0.2), (1.5, TROUGH))  # falls away from the wall all the way
    for sign in (1, -1):
        plan, marks = (trough, low) if sign > 0 else ([(u, -y) for u, y in trough[::-1]], [low[4 - i] for i in range(6)])
        lower = roof(solid, plan, marks, (TROUGH_PARAPET, TROUGH), section)
        for i in range(6):
            p, q = np.array(plan[i], float), np.array(plan[(i + 1) % 6], float)
            if abs(p[1]) == v and abs(q[1]) == v:
                continue  # the outer wall, below
            line, way = top_line(lower, marks, i), normalised(q - p)
            upper = [((c[:2] - p) @ way, c[2]) for c in line]
            joined = p[0] == mid and q[0] == mid
            ring = [*upper, (upper[-1][0], WING_ROOF[0]), (0, WING_ROOF[0])] if joined else [(0, SKIRT), (upper[-1][0], SKIRT), *upper[::-1]]
            out = np.array([way[1], -way[0], 0])  # the wall between trough and deck looks into the trough
            wall(lambda c, p=p, w=way: (*(p + w * c[0]), c[1]), ring, -out if joined else out)
        ring = [(rear, SKIRT), (end, SKIRT), (end, TROUGH_PARAPET), (mid, TROUGH_PARAPET), (mid, WING_ROOF[0]), (rear, WING_ROOF[0])]
        wall(lambda c, s=sign: (c[0], s * v, c[1]), ring, (0, sign, 0))
        i = 4 if sign > 0 else 2
        line = sorted(((c[0], c[2]) for c in top_line(rings, rims, i)), key=lambda c: c[0])
        wall(lambda c, s=sign: (c[0], s * hole, c[1]), [(neck, SKIRT), (mid, SKIRT), (mid, TROUGH), *line[::-1]], (0, -sign, 0))
    wall(lambda c: (neck, *c), [(-hole, SKIRT), (hole, SKIRT), (hole, WING_ROOF[1]), (-hole, WING_ROOF[1])], (1, 0, 0))
    wall(lambda c: (rear, *c), [(-v, SKIRT), (v, SKIRT), (v, WING_ROOF[0]), (-v, WING_ROOF[0])], (-1, 0, 0))
    half = [(neck, hole), (mid, hole), *trough[:4], (rear, v)]
    solid.flat([*half, *[(u, -y) for u, y in half[::-1]]], lambda x, y: SKIRT, "panel", up=False, shade=lambda p: ground_shade(SKIRT))
    return solid


def build_base():
    """The base building, its wings, the plant block and what stands on them."""
    plant = Solid("plant block")
    plan = [(TERRACE_U - INTO, -PLANT_V), (PLANT_U, -PLANT_V), (PLANT_U, PLANT_V), (TERRACE_U - INTO, PLANT_V)]
    rims = [True, True, True, False]
    louvres = sum((frame_of((a + PLANT_V, b + PLANT_V), PLANT_LOUVRE_Z) for a, b in PLANT_LOUVRES), [])
    under_roof(plant, plan, rims, roof(plant, plan, rims, PLANT_ROOF), (*ROWS_AT_GROUND, 4.0), plant_look, {1: louvres})
    glazed, seams = (lambda s, h, long: picture_uv("roof light", s, h)), (lambda s, h, long: (s * long / BAY, 0.5))
    (u0, u1), (v0, v1), top = RAISED
    made = [build_main(), build_wings(), plant, build_bridge()]
    made += [boxed("unit on the plant block", *UNIT[:2], PLANT_ROOF[1] - INTO, UNIT[2], "pale", uv=seams)]
    made += [boxed("foot of the shaft", *SHAFT_FOOT[:2], SUNK, SHAFT_FOOT[2], "panel")]
    made += [boxed("raised roof of a wing", (u0, u1), v, SUNK, top, "panel", uv=seams) for v in ((v0, v1), (-v1, -v0))]
    made += [boxed("annexe", *ANNEXE[:2], SUNK, ANNEXE[2], "panel", uv=seams)]
    made += [boxed("box on the upper roof", *ROOF_BOX[:2], UPPER_ROOF[1] - INTO, ROOF_BOX[2], "pale")]
    made += [boxed("roof light", *ROOF_LIGHT[:2], UPPER_ROOF[1] - INTO, ROOF_LIGHT[2], "base", uv=glazed)]
    made += [column("parking column", u, s * COLUMN_V, COLUMN_SIZE, RECESS_TOP, "shaft") for u in COLUMNS for s in (1, -1)]
    return made + build_base_rails()


def plant_look(i, p):
    """The plant block's walls; its front, side 1, has two louvres."""
    if i == 1 and PLANT_LOUVRE_Z[0] < p[1] < PLANT_LOUVRE_Z[1]:
        for a, b in PLANT_LOUVRES:
            if a < p[0] - PLANT_V < b:
                return "dark", lambda q: picture_uv("louvre", (q[0] - PLANT_V - a) / (b - a), (q[1] - PLANT_LOUVRE_Z[0]) / 3.0), grounded
    return "pale" if p[1] > 4.0 else "panel", jointed, grounded


def build_base_rails():
    """The rails round the upper roof and round the terrace."""
    back, v = UPPER_RAIL_BACK, UPPER_V
    bow = [p - (back, 0) for p in bow_line()]
    edge = [p for p in bow if abs(p[1]) < v - back - 0.3]
    path = [(UPPER_U[0] + 1.6, -SHAFT + 0.03), (UPPER_U[0] + 1.6, back - v), (UPPER_U[1] - back + 0.3, back - v), *edge]
    path += [(u, -y) for u, y in path[2::-1]]
    made = rail("upper roof rail", path, UPPER_RAIL, spaced(path, 2.8), UPPER_ROOF[1])
    back = TERRACE_RAIL_BACK
    path = [
        (UPPER_U[1] + 0.2, 0.3 + back - v),
        (TERRACE_U - back, 0.3 + back - v),
        (TERRACE_U - back, v - back - 0.3),
        (UPPER_U[1] + 0.2, v - back - 0.3),
    ]
    return made + rail("terrace rail", path, TERRACE_RAIL, spaced(path, 2.8), TERRACE_ROOF[1])


# ================================================================ bridge
def build_bridge():
    """The glazed bridge to Terminal 4 and the box on its far end: one closed shape."""
    solid = Solid("bridge")
    (far, near), side, flat, eaves, crest, foot = BRIDGE_U, BRIDGE_V, BRIDGE_FLAT, BRIDGE_EAVES, BRIDGE_ROOF, BRIDGE_ROWS[-1][0]
    (end, start), half, box_top = END_BOX
    step_at = BRIDGE_STEP
    rows, bars, group = [z for z, _ in BRIDGE_ROWS[:-1]], round((near - far) / BRIDGE_BAR), 4
    wide = (near - far) / bars
    paint = lambda z: next(kind for low, kind in BRIDGE_ROWS if z > low)

    def look(p):
        kind = paint(p[1])
        if kind != "glass":
            return "pale" if kind == "pale" else "panel", lambda q: (q[0] / (2 * BRIDGE_BAR), 0.5), 1.0
        first = far + int((p[0] - far) / wide / group) * group * wide
        return "base", lambda q: picture_uv("bridge", (q[0] - first) / (group * wide), (q[1] - 9.1) / 2.5), 1.0

    cuts = level_cuts(far, near, rows) + [((far + k * wide, 9.1), (far + k * wide, 11.6)) for k in range(group, bars, group)]
    ring = [(far, foot), (near, foot), (near, eaves), (step_at, eaves), (start, eaves), (far, eaves)]
    level = lambda corner, key="matt", up=1: flat_face(solid, corner, key, (0, 0, up))
    for sign in (1, -1):
        fill(solid, lambda p, s=sign: (p[0], s * side, p[1]), ring, cuts, look, (0, sign, 0))
        level([(u, sign * v, eaves) for u, v in ((far, side), (start, side), (start, half), (far, half))])
        slope = [(step_at, sign * side, eaves), (near, sign * side, eaves), (near, sign * flat, crest), (step_at, sign * flat, crest)]
        solid.face(slope, "matt", facing=(0, 0, 1))
        ends = (start, box_top), (end, box_top), (end, eaves), (far, eaves), (start, eaves)
        flat_face(solid, [(u, sign * half, z) for u, z in ends], "pale", (0, sign, 0))
    level([(start, -half, eaves), (start, -side, eaves), (step_at, -side, eaves), (step_at, side, eaves), (start, side, eaves), (start, half, eaves)])
    level([(step_at, -flat, crest), (near, -flat, crest), (near, flat, crest), (step_at, flat, crest)])
    solid.face([(step_at, v, z) for v, z in ((-side, eaves), (side, eaves), (flat, crest), (-flat, crest))], "pale", facing=(-1, 0, 0))
    level([(end, -half, box_top), (start, -half, box_top), (start, half, box_top), (end, half, box_top)])
    level([(end, half, eaves), (far, half, eaves), (far, -half, eaves), (end, -half, eaves)], "rear", -1)
    for u, way in ((end, -1), (start, 1)):
        solid.face([(u, -half, eaves), (u, half, eaves), (u, half, box_top), (u, -half, box_top)], "pale", facing=(way, 0, 0))
    level([(far, -side, foot), (near, -side, foot), (near, side, foot), (far, side, foot)], "rear", -1)
    ends = ((far, -1, [(half, eaves), (-half, eaves)]), (near, 1, [(flat, crest), (-flat, crest)]))
    for u, way, top in ends:
        ring = [(-side, foot), (side, foot), (side, eaves), *top, (-side, eaves)]
        fill(solid, lambda p, u=u: (u, p[0], p[1]), ring, level_cuts(-side, side, rows), lambda p: ("panel", None, 1.0), (way, 0, 0))
    return solid


def build_bridge_parts():
    """Columns, their crossheads and the roof's two rails."""
    foot, (thick, wide, high) = BRIDGE_ROWS[-1][0], CROSSHEAD
    made = []
    for u in BRIDGE_COLUMNS:
        ring = lambda z, u=u: [np.array([u + a * thick / 2, b * wide / 2, z]) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        made += [
            column("bridge column", u, 0, COLUMN_SIZE, foot - high, "shaft"),
            stick("crosshead", ring(foot - high), ring(foot + 0.02), "shaft", (0, 0.5)),
        ]
    for sign in (1, -1):
        path = [(END_BOX[0][1] - 0.03, sign * BRIDGE_RAIL_V), (SHAFT_FOOT[0][0] + 0.03, sign * BRIDGE_RAIL_V)]
        posts = spaced(path, 3.0)
        made += rail("bridge rail", path, BRIDGE_RAIL, [p for p in posts if p[0] < BRIDGE_STEP], BRIDGE_EAVES)
        made += [rail_post("bridge rail post", p, BRIDGE_ROOF, BRIDGE_RAIL) for p in posts if p[0] > BRIDGE_STEP]
    return made
