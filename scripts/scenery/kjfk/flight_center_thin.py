"""KJFK TWA Flight Center: takes points out of a fine skin of triangles where it is nearly flat. No Blender in it.

A pier's skin is laid with small cells, so that its edges run evenly, and then thinned: a point goes when the skin without it stays within a
few millimetres. Points that stay keep their place, so what was settled on the shape or moved clear of another surface still is.
"""

import heapq

import numpy as np

LONGEST = 3.0  # metres: no side of a triangle grows longer, so that the shading still follows the curve
TURN = 0.55  # the least cosine between a triangle's new facing and its old one, and the shading at its corners
SLIM = 0.07  # the least shape of a new triangle, 1 for one with equal sides
BORDER = 4.0  # how much more an open edge counts than the skin beside it


def as_triangles(points, faces):
    """Faces with four corners as triangles, each parted so that the two halves lie as flat to each other as they can."""
    a, b, c, d = (points[faces[:, k]] for k in range(4))
    unit = lambda x, y, z: _unit(np.cross(y - x, z - x))
    one = (unit(a, b, c) * unit(a, c, d)).sum(1)
    two = (unit(a, b, d) * unit(b, c, d)).sum(1)
    first = one >= two
    halves = np.where(first[:, None], faces[:, [0, 1, 2, 0, 2, 3]], faces[:, [0, 1, 3, 1, 2, 3]])
    return halves.reshape(-1, 3)


def _unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def _planes(points, faces, loose):
    """For each point the sum over its triangles of the squared distance to their planes, as a 4 by 4 form, and the points on open edges."""
    corner = points[faces]
    cross = np.cross(corner[:, 1] - corner[:, 0], corner[:, 2] - corner[:, 0])
    plane = np.column_stack([_unit(cross), np.zeros(len(faces))])
    plane[:, 3] = -(plane[:, :3] * corner[:, 0]).sum(1)
    form = plane[:, :, None] * plane[:, None, :]
    forms = np.zeros((len(points), 4, 4))
    for k in range(3):
        np.add.at(forms, faces[:, k], form)
    ways = {(int(a), int(b)) for f in faces for a, b in zip(f, np.roll(f, -1))}
    border = [(a, b) for a, b in ways if (b, a) not in ways]
    for a, b in border:  # an upright plane through an open edge holds it in place, but where that edge lies hidden
        if loose[a] and loose[b]:
            continue
        along = points[b] - points[a]
        across = _unit(np.cross(along, (0, 0, 1.0)))
        side = np.append(across, -across @ points[a])
        for k in (a, b):
            forms[k] += BORDER * np.outer(side, side)
    return forms, {k for pair in border for k in pair}


class _Skin:
    """The triangles round each point, while points are taken out."""

    def __init__(self, points, normals, faces, most, loose):
        self.points, self.normals, self.most = points, normals, most * most
        self.faces = [tuple(int(i) for i in f) for f in faces]
        self.round = [set() for _ in points]
        for number, face in enumerate(self.faces):
            for i in face:
                self.round[i].add(number)
        self.forms, self.border = _planes(points, np.asarray(faces), loose)
        self.stamp = np.zeros(len(points), int)

    def beside(self, a):
        return {i for number in self.round[a] for i in self.faces[number]} - {a}

    def cost(self, a, b):
        """How far, squared, point b lies from the planes the skin had round a, all added up."""
        place = np.append(self.points[b], 1.0)
        return max(place @ self.forms[a] @ place, 0.0)

    def fits(self, a, b):
        """Whether the triangles round a stay sound when it goes into b."""
        shared = self.round[a] & self.round[b]
        if a in self.border and (b not in self.border or len(shared) != 1):
            return False
        third = {i for number in shared for i in self.faces[number]} - {a, b}
        if len(self.beside(a) & self.beside(b)) != len(third):
            return False
        for number in self.round[a] - shared:
            face = self.faces[number]
            old = self.points[list(face)]
            ids = [b if i == a else i for i in face]
            new = self.points[ids]
            was, cross = _unit(np.cross(old[1] - old[0], old[2] - old[0])), np.cross(new[1] - new[0], new[2] - new[0])
            sides = ((new - np.roll(new, 1, axis=0)) ** 2).sum(1)
            twice = np.linalg.norm(cross)
            if twice * 3.4641 < SLIM * sides.sum() or sides.max() > LONGEST**2:
                return False
            if cross @ was < TURN * twice or (self.normals[ids] @ cross < TURN * twice).any():
                return False
        return True

    def join(self, a, b):
        for number in list(self.round[a]):
            face = self.faces[number]
            for i in face:
                self.round[i].discard(number)
            if b in face:
                self.faces[number] = None
                continue
            self.faces[number] = tuple(b if i == a else i for i in face)
            for i in self.faces[number]:
                self.round[i].add(number)
        self.forms[b] += self.forms[a]
        self.stamp[a] = -1


def thinned(points, normals, faces, most, loose):
    """The triangles of a skin without the points it can spare. most is, for each point, how far the skin may move there; 0 keeps the point.
    loose tells which points lie on no open edge that shows."""
    skin = _Skin(points, normals, faces, most, loose)
    queue = []

    def offer(a):
        if skin.most[a] == 0 or skin.stamp[a] < 0:
            return
        skin.stamp[a] += 1
        found = sorted((skin.cost(a, b), b) for b in skin.beside(a))
        for cost, b in found[:6]:
            if cost > skin.most[a]:
                break
            heapq.heappush(queue, (cost, a, b, int(skin.stamp[a])))

    for a in range(len(points)):
        offer(a)
    while queue:
        _, a, b, stamp = heapq.heappop(queue)
        if skin.stamp[a] != stamp or skin.stamp[b] < 0 or not skin.fits(a, b):
            continue
        around = skin.beside(a)
        skin.join(a, b)
        for i in sorted(around):
            offer(i)
    return np.array([f for f in skin.faces if f is not None])
