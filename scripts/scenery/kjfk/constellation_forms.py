"""KJFK Constellation: closed skins drawn over a formula, from which every part is made.

The pattern is the Short Solent's in scripts/scenery/koak/aviation_museum.py.
"""

import math
from collections.abc import Callable
from typing import NamedTuple

import numpy as np
from common.mesh import Solid, inside, normalised
from kjfk.constellation_plan import smooth, spot
from mathutils.geometry import delaunay_2d_cdt


class Cell(NamedTuple):
    """A window in a skin: its outline on the formula's two numbers, where a place in it lies on the sheet, and whether it is one flat pane."""

    outline: list
    place: Callable
    flat: bool = False


def slants(surface, spots):
    """The direction out of a surface at each corner of a face, taken a little toward its middle, so that a crease stays hard."""
    found, (dt, ds) = [], 0.005 * np.maximum(np.ptp(spots, axis=0), 1e-6)
    for t, s in spots + 0.02 * (spots.mean(axis=0) - spots):
        found.append(np.cross(surface(t + dt, s) - surface(t - dt, s), surface(t, s + ds) - surface(t, s - ds)))
    return normalised(found)


def leans(surface, spots, flat):
    """The normal of each corner; where the formula has none, as at a point, the face's own."""
    return [n if n @ flat > 0.1 else flat for n in slants(surface, spots)]


def pane(surface, cell):
    """The one direction a flat pane looks in."""
    return normalised(np.mean(slants(surface, np.array(cell.outline, float)), axis=0))


def triangles(lines, cells, cuts):
    """The plane of the formula's two numbers cut along its lines, round its windows and along further cuts."""
    (ts, ss), points, edges = lines, [], []
    runs = [[(t, s) for s in ss] for t in ts] + [[(t, s) for t in ts] for s in ss]
    for run in runs + [[*cell.outline, cell.outline[0]] for cell in cells] + [*cuts]:
        edges += [(len(points) + i, len(points) + i + 1) for i in range(len(run) - 1)]
        points += [(float(t), float(s)) for t, s in run]
    found, _, faces, *_ = delaunay_2d_cdt(points, edges, [], 0, 1e-6)
    return [np.array([found[i] for i in face]) for face in faces]


def skin(name, surface, lines, paint, place, *, cells=(), cuts=(), tone=None):
    """A closed shape over surface(t, s), a point for every two numbers. lines are the values of t and of s that get an edge.

    paint(t, s) names the material in the middle of a face, and place(material, t, s) gives a corner's spot on the sheet; a window has its own.
    cuts are further rows of points that get an edge, for a paint that ends aslant to the lines.
    tone(point) multiplies the colour. The surface closes itself: its ends run together to a point, and s comes round.
    """
    solid, looks = Solid(name), [pane(surface, c) if c.flat else None for c in cells]
    for spots in triangles(lines, cells, cuts):
        middle = spots.mean(axis=0)
        corner = [surface(*spot) for spot in spots]
        flat = normalised(np.cross(corner[1] - corner[0], corner[2] - corner[0]))
        found = next((i for i, c in enumerate(cells) if inside(middle, c.outline)), None)
        normals = leans(surface, spots, flat) if found is None or looks[found] is None else [looks[found]] * 3
        material = "aircraft_glass" if found is not None else paint(*middle)
        uvs = [cells[found].place(p) if found is not None else place(material, *p) for p in spots]
        solid.face(corner, material, uvs, normals, [tone(p) if tone else 1.0 for p in corner])
    return outward(solid)


def outward(solid):
    """Turns a closed shape right side out."""
    volume = sum(np.dot(solid.points[a], np.cross(solid.points[b], solid.points[c])) for (a, b, c), *_ in solid.triangles)
    if volume < 0:
        solid.triangles = [
            (ids[::-1], what, uvs[::-1], [-n for n in normals[::-1]], tones[::-1]) for ids, what, uvs, normals, tones in solid.triangles
        ]
    return solid


def lathe(name, rows, axis, paint, place, *, sides, soft=None, across=False, tone=None):
    """A round body. rows are its stations: how far along its axis, and the radius there.

    axis(along) gives the two other places of its middle: y and h for a body along the aircraft, s and h for one that runs across it.
    Rows meet in hard edges; from the first to the last row number in soft they are points of one smooth line, so that the body shows no rings.
    """
    hard, last = [np.array(column, float) for column in zip(*rows)], len(rows) - 1
    first, end = soft or (last + 1, last + 1)
    rounded = [smooth(list(enumerate(column))[first : end + 1]) for column in hard] if soft else []

    def surface(t, s):
        t, turn = min(max(t, 0), last), 2 * math.pi * s / sides
        along, r = (line(t) for line in rounded) if first <= t <= end else (float(np.interp(t, range(len(rows)), column)) for column in hard)
        side, h = axis(along)
        if across:
            return spot(side + r * math.cos(turn), along, h + r * math.sin(turn))
        return spot(along, side + r * math.cos(turn), h + r * math.sin(turn))

    return skin(name, surface, (range(len(rows)), range(sides + 1)), lambda t, s: paint(t), place, tone=tone)
