"""Closed shapes the parts of the KJFK control tower share: filled outlines, bars, posts, blocks and rails."""

from itertools import pairwise

import numpy as np
from mathutils.geometry import delaunay_2d_cdt

from common.mesh import Solid, carry, ground_shade, inside
from kjfk.tower_sizes import PICTURES, PLAIN, RAIL_POST, RAIL_THICK, ROWS_AT_GROUND, SHEET, SHEETED, SLIVER, SPOTS


def picture_uv(name, across, up):
    """A place on one of the pictures of the sheet, both parts from 0 to 1."""
    left, foot, wide, high = PICTURES[name]
    return ((left + across * wide) / SHEET[0], (foot + up * high) / SHEET[1])


def settle(solid):
    """Puts faces made without a picture on their material's plain spot. A key like "dark:steel" names another spot of the sheet."""
    kept = []
    for ids, key, uvs, normals, shades in solid.triangles:
        paint, _, spot = key.partition(":")
        if paint in SHEETED and all(tuple(uv) == PLAIN for uv in uvs):
            uvs = [picture_uv(spot or SPOTS[paint], 0.5, 0.5)] * 3
        kept.append((ids, paint, uvs, normals, shades))
    solid.triangles = kept
    return solid


def fill(solid, place, outline, cuts, look, facing, holes=(), normal=None):
    """Fills an outline in any plane, cut along lines.

    place(p) puts a point of the outline's own two numbers into space. look(p) gives, for the middle of a triangle, its material, uv(p) or None,
    and tone(p) or a number. A cut that crosses another, or an edge of the outline, makes a corner there: two walls that meet need the same cuts at
    their common edge.
    """
    points, edges = [], []
    for loop in (outline, *holes):
        start = len(points)
        points += [tuple(p) for p in loop]
        edges += [(start + i, start + (i + 1) % len(loop)) for i in range(len(loop))]
    for p, q in cuts:
        edges.append((len(points), len(points) + 1))
        points += [tuple(p), tuple(q)]
    found, _, faces, *_ = delaunay_2d_cdt(points, edges, [], 0, 1e-6)
    for face in faces:
        corner = [np.array(found[i]) for i in face]
        middle, (one, two) = sum(corner) / len(corner), (corner[1] - corner[0], corner[2] - corner[0])
        if abs(one[0] * two[1] - one[1] * two[0]) < SLIVER:  # between points that lie on one line but for rounding
            continue
        if not inside(middle, outline) or any(inside(middle, hole) for hole in holes):
            continue
        key, uv, tone = look(middle)
        uvs, tones = uv and [uv(p) for p in corner], [tone(p) if callable(tone) else tone for p in corner]
        solid.face([place(p) for p in corner], key, uvs, normal and [normal(p) for p in corner], tones, facing)


def flat_face(solid, corners, key, facing):
    """A flat face square to one of the axes, with any number of corners, some of them on one line."""
    axis = int(np.argmax(np.abs(facing)))
    place = lambda p: np.insert(np.asarray(p, float), axis, corners[0][axis])
    fill(solid, place, [np.delete(np.asarray(c, float), axis) for c in corners], (), lambda p: (key, None, 1.0), facing)


def level_cuts(low, high, rows):
    return [((low, z), (high, z)) for z in rows]


def frame_of(u, v):
    """The four edges of a rectangle."""
    ring = [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]
    return list(pairwise([*ring, ring[0]]))


def stick(name, low, high, key, tips=(0.0, 0.0)):
    """A closed bar between two loops of points, anticlockwise from above. A tip that many metres long closes an end inside another part, where a
    level face would show through its wall (look guide, section 5)."""
    solid, low, high = Solid(name), [np.asarray(p, float) for p in low], [np.asarray(p, float) for p in high]
    n = len(low)
    for i in range(n):
        j = (i + 1) % n
        solid.face([low[i], low[j], high[j], high[i]], key)
    for loop, tip, way in ((low[::-1], tips[0], -1), (high, tips[1], 1)):
        if not tip:
            solid.face(loop, key)
            continue
        apex = sum(loop) / n + [0, 0, way * tip]
        for i in range(n):
            solid.face([loop[i], loop[(i + 1) % n], apex], key)
    return solid


def square(u, v, half, z):
    return [np.array([u + a * half, v + b * half, z]) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def post(name, u, v, thick, foot, top, key="dark:steel", tip=0.0):
    """An upright square bar that stands on a surface, its foot a point below it. tip closes its head inside what it carries."""
    return stick(name, square(u, v, thick / 2, foot), square(u, v, thick / 2, top), key, (thick, tip))


def boxed(name, u, v, low, high, side, top="matt", uv=None):
    """A plain block between two u, two v and two heights. uv(s) gives its walls' joints, s running along each wall from its first corner."""
    solid = Solid(name)
    ring = [np.array(p) for p in ((u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1]))]
    rows = [low, *(z for z in ROWS_AT_GROUND if low < 0), high]
    tone = ground_shade if low < 0 else lambda z: 1.0
    for p, q in pairwise([*ring, ring[0]]):
        long = np.linalg.norm(q - p)
        for a, b in pairwise(rows):
            corner = [np.append(p, a), np.append(q, a), np.append(q, b), np.append(p, b)]
            spread = uv and [uv(s, h, long) for s, h in ((0, 0), (1, 0), (1, 1), (0, 1))]
            solid.face(corner, side, spread, None, [tone(a), tone(a), tone(b), tone(b)])
    solid.face([np.append(p, high) for p in ring], top)
    solid.face([np.append(p, low) for p in ring[::-1]], side)
    return solid


def rail_post(name, p, foot, top):
    """A post under a rail whose top is given. Its head narrows to a point in the rail, so that neither a level face nor a side falls beside one."""
    return post(name, *p[:2], RAIL_POST, foot, top - RAIL_THICK - 0.012, tip=0.05)


def rail(name, path, top, posts, foot):
    """A square rail along a line of plan points, its top at the given height, and its posts."""
    half = RAIL_THICK / 2
    loop = [(half, top - RAIL_THICK), (half, top), (-half, top), (-half, top - RAIL_THICK)]
    made = [carry(name, path, [loop] * len(path), "dark:steel", spots={})]
    return made + [rail_post(f"{name} post", p, foot, top) for p in posts]


def spaced(path, step):
    """Points along a line about so far apart, half a step in from its ends."""
    path = [np.asarray(p[:2], float) for p in path]
    long = np.cumsum([0, *(np.linalg.norm(q - p) for p, q in pairwise(path))])
    count = max(1, round(long[-1] / step))
    places = (np.arange(count) + 0.5) * long[-1] / count
    return list(np.column_stack([np.interp(places, long, [p[k] for p in path]) for k in (0, 1)]))
