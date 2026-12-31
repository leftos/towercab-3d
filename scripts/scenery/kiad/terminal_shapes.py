"""Curves and closed shapes that several parts of the Main Terminal share."""

from itertools import pairwise

import numpy as np
from common.mesh import Solid, inside, normalised
from kiad.terminal_pictures import PLAIN
from mathutils.geometry import delaunay_2d_cdt


def upright_point(u, vh, push=0.0, way=(0, 0)):
    return np.array([u, vh[0] + push * way[0], vh[1] + push * way[1]])


def fair(points, slack, cost):
    """The smoothest line near points of a plane, 0.1 m from place to place, which begins and ends on the first and the last of them.

    slack is how far it may pass each point by, one number or one for each. cost gives what a bend costs at a first coordinate.
    """
    points = np.asarray(points, float)
    at = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
    count = round(at[-1] / 0.1) + 1
    step = at[-1] / (count - 1)
    cell = np.minimum((at / step).astype(int), count - 2)
    near, row = np.zeros((len(points), count)), np.arange(len(points))
    near[row, cell] = 1 - (at / step - cell)
    near[row, cell + 1] = at / step - cell
    bend = np.diff(np.eye(count), 3, axis=0) / step**2.5
    bend = bend.T @ (cost(np.interp((np.arange(count - 3) + 1.5) * step, at, points[:, 0]))[:, None] * bend)
    line, weight = np.empty((count, 2)), np.ones(len(points))
    line[[0, -1]] = points[[0, -1]]
    for _ in range(60):  # points that lie too far off pull harder, until all are near enough
        pull = near.T @ (weight[:, None] * near) + bend
        line[1:-1] = np.linalg.solve(pull[1:-1, 1:-1], (near.T @ (weight[:, None] * points) - pull[:, [0, -1]] @ line[[0, -1]])[1:-1])
        miss = np.linalg.norm(near @ line - points, axis=1) / slack
        if miss.max() < 0.6:
            return line
        weight *= np.where(miss > 0.5, 1.6, 1)
    raise ValueError(f"the smooth line misses its points by {miss.max():.2f} of what is allowed")


def rounded(points, pieces):
    """A round line through points of a plane, each stretch cut into so many pieces."""
    p = np.asarray(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    found = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for t in np.arange(pieces) / pieces:
            found.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    return [*found, p[-2]]


def filled(outline, edges=()):
    """The triangles of an outline in a plane. edges are further lines between its points that no triangle may cross."""
    points = [tuple(float(x) for x in p) for p in outline]
    around = [(i, (i + 1) % len(points)) for i in range(len(points))]
    found, _, faces, *_ = delaunay_2d_cdt(points, [*around, *edges], [], 0, 1e-7)
    flat_ = [[found[i] for i in face] for face in faces]
    return [[np.array(p) for p in face] for face in flat_ if inside(np.mean(face, axis=0), points)]


def loft(name, rings, material, uv=None, even=False):
    """A closed shape through loops with the same number of points. uv(p, side) serves its faces, side being the number of the loop's edge,
    or -1 and -2 at the two ends. With even the light runs on from loop to loop, for a bar with slight bends."""
    solid, rings = Solid(name), [[np.asarray(p, float) for p in ring] for ring in rings]

    def face(corner, side, body, ways=None):
        solid.face(corner, material, [uv(p, side) for p in corner] if uv else [PLAIN] * len(corner), ways, 1.0, sum(corner) / len(corner) - body)

    count = len(rings[0])
    ways = {}
    for i in range(count) if even else ():
        line_ = np.array([(ring[i] + ring[(i + 1) % count]) / 2 for ring in rings])
        way = np.cross(np.gradient(line_, axis=0), np.array([ring[(i + 1) % count] - ring[i] for ring in rings]))
        away = np.array([p - sum(ring) / count for p, ring in zip(line_, rings)])
        ways[i] = normalised(way * np.sign((way * away).sum(1, keepdims=True)))
    for k, (one, two) in enumerate(pairwise(rings)):
        body = (sum(one) + sum(two)) / (2 * count)
        for i in range(count):
            j = (i + 1) % count
            face([one[i], one[j], two[j], two[i]], i, body, [ways[i][k], ways[i][k], ways[i][k + 1], ways[i][k + 1]] if even else None)
    face(rings[0], -1, sum(rings[1]) / len(rings[1]))
    face(rings[-1], -2, sum(rings[-2]) / len(rings[-2]))
    return solid
