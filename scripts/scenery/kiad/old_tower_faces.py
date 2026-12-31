"""KIAD old control tower: how its faces are laid, painted and joined. Every other module of the model builds on these.

A level or a wall is a line of points; two lines are woven into faces. A Look says which material a face takes and which place of the
trim sheet it shows, and layout() settles where each picture lies on that sheet.
"""

import math
from typing import NamedTuple

import numpy as np
from common.mesh import GROUND_ROWS, Solid, ground_shade, inside, normalised
from kiad.old_tower_numbers import (
    AROUND,
    GUTTER,
    JOINT_EVERY,
    LIT,
    PANEL_STEP,
    PANEL_WIDE,
    PICTURES,
    PLANT,
    RUN,
    SHEET,
    SKIRT,
    SKIRT_STEP,
    STONE_HIGH,
    STONE_WIDE,
    SWATCHES,
    TAN,
    THIN,
    UNDER,
    UPRIGHT_JOINTS,
)
from mathutils.geometry import delaunay_2d_cdt

rng = np.random.default_rng(1960)


class Look(NamedTuple):
    """How a face is painted: its material, its place in the texture and its tone.

    place is a picture of the sheet, or that with the part of it to use (from and to across, from and to up), or a function of a point.
    tone multiplies the colour: a number, or a function of a point.
    """

    paint: str
    place: object = "metal"
    tone: object = 1.0


def layout():
    """Where each picture lies on the sheet: left, foot, width and height in pixels. Tall ones first, in rows."""
    found, left, foot, tall = {}, 0, 0, 0
    sizes = {name: (max(8, round(w * d)), round(h * d)) for name, (w, h, d) in PICTURES.items()}
    for name, (wide, high) in sorted(sizes.items(), key=lambda item: -item[1][1]):
        if left + wide + 2 * GUTTER > SHEET[0]:
            left, foot, tall = 0, foot + tall, 0
        found[name] = (left + GUTTER, foot + GUTTER, wide, high)
        left, tall = left + wide + 2 * GUTTER, max(tall, high + 2 * GUTTER)
    if foot + tall > SHEET[1]:
        raise ValueError(f"the pictures need {foot + tall} rows of the sheet")
    return found


PLACES = layout()


def spot(name, across=0.5, up=0.5):
    """A place on one of the pictures of the sheet, both parts from 0 to 1."""
    left, foot, wide, high = PLACES[name]
    return (left + across * wide) / SHEET[0], (foot + up * high) / SHEET[1]


def upright_stone(axis, start=0.0):
    """The concrete tile turned a quarter and stretched, so that its joints stand upright: at start and every 3.5 m from it along u (0) or v (1)."""
    high = STONE_HIGH * UPRIGHT_JOINTS / JOINT_EVERY
    return lambda p: ((p[2] + p[1 - axis]) / STONE_WIDE, (p[axis] - start) / high)  # the second place keeps a level top from being smeared


def stone(axis, shift=0.0):
    """The concrete tile laid by the metre along u (0) or v (1), its level joints at multiples of 3 m."""
    return lambda p: ((p[axis] + shift) / STONE_WIDE, p[2] / STONE_HIGH)


def grounded(p):
    return ground_shade(p[2])


def paint_face(solid, corner, look, shares=None, normals=None, facing=None):
    """One face. shares are the corners' parts across and up a picture."""
    place, tone = look.place, look.tone
    if callable(place):
        uvs = [place(p) for p in corner]
    elif isinstance(place, tuple):
        name, x0, x1, y0, y1 = place
        uvs = [spot(name, x0 + (x1 - x0) * a, y0 + (y1 - y0) * b) for a, b in shares]
    else:
        uvs = [spot(place, *((a, b) if place not in SWATCHES else (0.5, 0.5))) for a, b in shares or [(0.5, 0.5)] * len(corner)]
    solid.face(corner, look.paint, uvs, normals, [tone(p) if callable(tone) else tone for p in corner], facing)


SQUARE = ((0, 0), (1, 0), (1, 1), (0, 1))


def weave(solid, low, high, look, smooth=None):
    """The faces between two lines of points that run the same way, their outside to the right of the lines when high lies above low.

    Lines of equal length give one face a cell, and look may then be a function of the cell and the number of cells. Lines that
    differ are joined by triangles. smooth gives the normal at a point.
    """
    if len(low) == len(high) > 1:
        cells = len(low) - 1
        for c in range(cells):
            corner = [low[c], low[c + 1], high[c + 1], high[c]]
            paint_face(solid, corner, look(c, cells) if callable(look) else look, SQUARE, smooth and [smooth(p) for p in corner])
        return
    if len(low) == len(high):
        return
    ring = [low[0], low[-1], high[-1], high[0]]
    facing = sum(np.cross(ring[i] - ring[0], ring[i + 1] - ring[0]) for i in (1, 2))
    if callable(look):
        raise ValueError("cells need lines of equal length")
    tone = look.tone if callable(look.tone) else lambda p: look.tone
    place = look.place if callable(look.place) else lambda p: spot(look.place)
    solid.strip(low, high, look.paint, facing, uv=place, shade=tone)


def point(u, v, z):
    return np.array([u, v, z], float)


def line(p, q, cells=1):
    """Points from p to q. cells is their number of steps, or the parts of the way where the points lie."""
    p, q = np.asarray(p, float), np.asarray(q, float)
    parts = np.linspace(0, 1, cells + 1) if isinstance(cells, int) else cells
    return [p + t * (q - p) for t in parts]


def ring(z, a, b=None, k=None, cells=(1, 1)):
    """A level of the tower as eight lines, anticlockwise from above: east, north-east, north and so on.

    a and b are half sizes in u and v. k is half a main side, where the corners are cut; else a corner is one point. cells are the
    numbers of steps along u and along v.
    """
    b = a if b is None else b
    ku, kv = (a, b) if k is None else (k, k)
    ends = [(a, -kv), (a, kv), (ku, b), (-ku, b), (-a, kv), (-a, -kv), (-ku, -b), (ku, -b)]
    lines = []
    for i in range(8):
        p, q = point(*ends[i], z), point(*ends[(i + 1) % 8], z)
        lines.append(line(p, q, cells[1 - i // 2 % 2]) if i % 2 == 0 else [p] if np.allclose(p, q) else [p, q])
    return lines


def round_ring(z, radius):
    """A round level as eight lines that fit those of a square one: four quarters and four single points."""
    turn = lambda k: point(radius * math.cos(k * 2 * math.pi / AROUND), radius * math.sin(k * 2 * math.pi / AROUND), z)
    quarter, lines = AROUND // 4, []
    for i in range(4):
        start = i * quarter - quarter // 2
        lines += [[turn(start + k) for k in range(quarter + 1)], [turn(start + quarter)]]
    return lines


def climb(solid, low, high, look, smooth=None):
    """The faces between two levels of the tower. look may be a function of the side, which gives a Look or a function of the cell."""
    for i in range(8):
        weave(solid, low[i], high[i], look(i) if callable(look) else look, smooth and (lambda p, i=i: smooth(p, i)))


def outline_of(rings):
    """The points of a level once each, as an outline."""
    points = [p for part in rings for p in part]
    return [p for p, before in zip(points, points[-1:] + points[:-1]) if not np.allclose(p, before)]


def split(outline, others):
    """An outline with a point added wherever a corner of another one lies on it."""
    found = []
    for a, b in zip(outline, outline[1:] + outline[:1]):
        a, b = np.asarray(a, float), np.asarray(b, float)
        along, long = normalised(b - a), np.linalg.norm(b - a)
        on = {0.0}
        for p in (np.asarray(q, float) for other in others for q in other):
            t = (p - a) @ along
            if 1e-6 < t < long - 1e-6 and np.linalg.norm(a + t * along - p) < 1e-6:
                on.add(round(float(t), 6))
        found += [tuple(a + t * along) for t in sorted(on)]
    return found


def rectangle(u, v):
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def walls(solid, outline, levels, look):
    """The walls of one storey. look(a, b, r) gives, for the wall from a to b and row r, its cells (as in line()) and its Look.

    A row's cells have to fit those of the rows above and below it, or be one. Returns the storey's lowest and highest outline.
    """
    foot, head = [], []
    parts = lambda cells: list(np.linspace(0, 1, cells + 1)) if isinstance(cells, int) else list(cells)
    for a, b in zip(outline, outline[1:] + outline[:1]):
        rows = [(parts(cells), what) for cells, what in (look(np.asarray(a), np.asarray(b), r) for r in range(len(levels) - 1))]
        lines = []
        for j, z in enumerate(levels):
            beside = [rows[r][0] for r in (j - 1, j) if 0 <= r < len(rows)]
            lines.append(line((*a, z), (*b, z), max(beside, key=len)))
        for r, (_, what) in enumerate(rows):
            weave(solid, lines[r], lines[r + 1], what)
        foot += lines[0][:-1]
        head += lines[-1][:-1]
    return foot, head


def level(solid, outline, z, look, holes=(), up=True):
    """A level face, or one whose height is a function of u and v."""
    tone = look.tone if callable(look.tone) else lambda p: look.tone
    place = look.place if callable(look.place) else lambda p: spot(look.place)
    solid.flat(outline, z if callable(z) else lambda u, v: z, look.paint, holes, up=up, uv=place, shade=tone)


def cap(solid, loop, look, facing, cuts=(), axis=0):
    """Closes an upright face that runs along u (axis 0) or v (1): a loop of points, whose other place may depend on their height alone.

    cuts are lines to part it at.

    look is a Look, or gives one for the middle of a triangle.
    """
    across = 1 - axis
    plan, edges = [(p[axis], p[2]) for p in loop], [(i, (i + 1) % len(loop)) for i in range(len(loop))]
    edges += [(len(plan) + 2 * i, len(plan) + 2 * i + 1) for i in range(len(cuts))]
    found, _, faces, *_ = delaunay_2d_cdt(plan + [(p[axis], p[2]) for cut in cuts for p in cut], edges, [], 0, 1e-6)
    heights, places = zip(*sorted({(round(float(p[2]), 6), round(float(p[across]), 6)) for p in loop}))
    for face in faces:
        flat = [(found[i][0], np.interp(found[i][1], heights, places)) for i in face]
        corner = [point(*pair[:: 1 - 2 * axis], found[i][1]) for pair, i in zip(flat, face)]
        middle = sum(corner) / len(corner)
        if inside((middle[axis], middle[2]), plan):
            paint_face(solid, corner, look(middle) if callable(look) else look, None, None, facing)


def depth(step):
    """The underside of a block. Those that overlap have different steps, 0 to 3."""
    return SKIRT - SKIRT_STEP * step


def put_boxes(solid, boxes, roof, side, top):
    """Boxes that stand on a level roof, as one shape with it: outline and height of each. Returns the holes they leave in the roof."""
    holes = []
    for outline, high in boxes:
        foot, head = walls(solid, outline, (roof, high), lambda a, b, r: (1, side))
        level(solid, head, high, top)
        holes.append(foot)
    return holes


def needle(name, u, v, low, high, place):
    """An upright square bar, pointed at both ends where they lie inside other shapes, so that it has no level face there."""
    solid, h = Solid(name), THIN / 2
    rings = [[point(u + x, v + y, z) for x, y in ((h, -h), (h, h), (-h, h), (-h, -h))] for z in (low, high)]
    look = Look("gap", place)
    for i in range(4):
        j = (i + 1) % 4
        paint_face(solid, [rings[0][i], rings[0][j], rings[1][j], rings[1][i]], look)
        paint_face(solid, [rings[0][j], rings[0][i], point(u, v, low - 0.1)], look)
        paint_face(solid, [rings[1][i], rings[1][j], point(u, v, high + 0.1)], look)
    return solid


def slab(name, u, v, low, high, side, top, under=None):
    """A block over the ground. side, top and under are Looks."""
    solid = Solid(name)
    foot, head = walls(solid, rectangle(u, v), (low, high), lambda a, b, r: (1, side))
    level(solid, head, high, top)
    level(solid, foot, low, under or side, up=False)
    return solid


def lit_panes(count):
    """Which panes of a wall are lit: runs of 4 to 10, about 60 percent of all, with dark runs of 2 to 6 between."""
    flags, on = [], rng.random() < LIT
    while len(flags) < count:
        flags += [on] * int(rng.integers(RUN[0], RUN[1] + 1) if on else rng.integers(2, 7))
        on = not on
    return flags[:count]


def glazing(paint, kind, count, turned=False):
    """The panes of one wall, in the paint "glass" or "band". turned is for a wall woven from its head down."""
    lit, tones = lit_panes(count), 1 - 0.07 * rng.random(count)
    rise = (1, 0) if turned else (0, 1)
    return lambda c, n: Look(paint, (f"{kind} {'lit' if lit[c] else 'dark'}", 0, 1, *rise), tones[c])


def axis_of(a, b):
    return 0 if abs(a[1] - b[1]) < 1e-6 else 1


def concrete(a, b):
    return Look("concrete", upright_stone(axis_of(a, b)), grounded)


PLAIN_PANEL, FLAT_CONCRETE = Look("panel", "plain panel", grounded), Look("concrete", lambda p: (0.4, 0.06))
PLAIN_ROOF, TAN_ROOF = Look("roof"), Look("roof", "metal", TAN)
PLANT_SIDE, PLANT_TOP = Look("panel", "pale", PLANT), Look("gap", "pale", PLANT)  # tops are matt
SOFFIT = Look("panel", "plain panel", UNDER)
PANEL_HIGH = 4 * PANEL_STEP  # metres of wall on the picture of panels: four rows of them


def panels(low, high, start=0.0, end=1.0):
    """Panels with their joints between two heights. start and end are the part across their picture, two panels wide."""
    base = PANEL_HIGH * math.floor((low + high) / 2 / PANEL_HIGH)
    return Look("panel", ("panel", start, end, (low - base) / PANEL_HIGH, (high - base) / PANEL_HIGH), grounded) if low >= 0 else PLAIN_PANEL


def panel_cells(a, b, first=0.0):
    """How a wall from a to b parts into panels: the parts of the way where they meet, and for each the part of the picture it shows.

    The joints are counted from the wall's west or south corner, the first of them so many metres from it.
    """
    long, pair = float(np.linalg.norm(b - a)), 2 * PANEL_WIDE
    joints = first + PANEL_WIDE * np.arange(math.ceil(long / PANEL_WIDE) + 1)
    places = [0.0, *joints[(joints > 0.01) & (joints < long - 0.01)], long]
    shown = []
    for s, t in zip(places, places[1:]):
        start = first + 2 * PANEL_WIDE * math.floor(((s + t) / 2 - first) / pair)
        shown.append(((s - start) / pair, (t - start) / pair))
    if tuple(np.round(a, 6)) > tuple(np.round(b, 6)):
        places, shown = [long - p for p in places[::-1]], [one[::-1] for one in shown[::-1]]
    return [p / long for p in places], shown


def panel_wall(a, b, low, high):
    """The cells and the Look of one row of a wall of panels, for walls()."""
    cells, shown = panel_cells(a, b)
    return cells, lambda c, n: panels(low, high, *shown[c])


def ground_levels(foot, *levels):
    return (foot, *GROUND_ROWS, *levels)


def block(name, outline, high, wall=concrete, top=PLAIN_ROOF, step=0):
    """A plain block that stands in the ground on an outline. wall gives the Look of the wall from a to b."""
    solid, foot = Solid(name), depth(step)
    low, head = walls(solid, outline, ground_levels(foot, high), lambda a, b, r: (1, wall(a, b)))
    level(solid, low, foot, FLAT_CONCRETE, up=False)
    level(solid, head, high, top)
    return solid
