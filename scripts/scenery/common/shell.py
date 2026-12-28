"""Closed shapes of flat faces for low, flat-roofed buildings: walls with flush windows, blocks, drawn sections, and roofs with their walls.

Nothing here knows a building. What differs from one to the next comes in as an argument: the drawn ground under a place, and the Rules
its roof edges follow. A script gives those once, with functools.partial, and then builds with the shorter calls.

A look is what a face looks like, a tuple the script makes: material, shade(point), whether it has an upright normal though it slopes a
little, uv(point, middle of the face, axis the wall runs along), and the cuts, each an axis and a place on it, along which the face is parted
because its picture changes there. A face of the material "glass" gets no darkening at the ground.
"""

import math
from collections.abc import Callable, Iterator
from itertools import pairwise
from typing import NamedTuple

import numpy as np
from mathutils.geometry import delaunay_2d_cdt

from common.mesh import GROUND_ROWS, Solid, ground_shade, inside, normalised

UP, DOWN = (0, 0, 1), (0, 0, -1)


def split(ring, off):
    """The parts of a face on both sides of a line. off is how far each of its corners lies beyond it."""
    parts = []
    for side in (-1, 1):
        kept = []
        for a, b, da, db in zip(ring, [*ring[1:], ring[0]], off, [*off[1:], off[0]]):
            if da * side >= 0:
                kept.append(a)
            if da * db < 0:
                kept.append(np.round(a + (b - a) * da / (da - db), 5))
        parts.append(kept)
    return parts


class Shell:
    """One closed shape made of flat faces. Faces need not share all their corners: every edge is given those that lie on it.

    ground(u) is the drawn ground under a place; the walls darken toward it.
    """

    def __init__(self, name, ground):
        self.name, self.ground, self.faces = name, ground, []

    def add(self, corners, what, out, holes=()):
        """out is a rough outward direction. holes are outlines left open."""
        ring = [np.round(np.asarray(p, float), 5) for p in corners]
        holes, out = [[np.round(np.asarray(p, float), 5) for p in hole] for hole in holes], np.asarray(out, float)
        rings = [ring]
        if abs(out[2]) < 0.3 and what[0] != "glass" and not holes:  # rows for the darkening at the ground
            for over in GROUND_ROWS:
                rings = [part for r in rings for part in self._cut(r, [p[2] - self.ground(p[0]) - over for p in r])]
        for axis, place in what[4]:
            rings = [part for r in rings for part in self._cut(r, [p[axis] - place for p in r])]
        self.faces += [(r, what, out, holes) for r in rings]

    @staticmethod
    def _cut(ring, off):
        return split(ring, off) if min(off) < -1e-4 and max(off) > 1e-4 else [ring]

    @staticmethod
    def _noded(ring, nodes):
        found = []
        for a, b in zip(ring, [*ring[1:], ring[0]]):
            long = np.linalg.norm(b - a)
            if long < 1e-4:
                continue
            along = (nodes - a) @ (b - a) / long
            off = np.linalg.norm(nodes - a - np.outer(along, (b - a) / long), axis=1)
            on = np.flatnonzero((off < 3e-5) & (along > 1e-4) & (along < long - 1e-4))
            found += [a, *(nodes[i] for i in on[np.argsort(along[on])])]
        return found

    def solid(self):
        made = Solid(self.name)
        nodes = np.unique(np.array([p for ring, _, _, holes in self.faces for r in (ring, *holes) for p in r]), axis=0)
        for ring, (material, shade, level, uv, _), out, holes in self.faces:
            centre, axis = np.mean(ring, axis=0), 0 if abs(out[1]) >= abs(out[0]) else 1
            rings = [self._noded(r, nodes) for r in (ring, *holes)]
            flat = [i for i in range(3) if i != int(np.argmax(np.abs(out)))]
            points, edges = [], []
            for r in rings:
                edges += [(len(points) + i, len(points) + (i + 1) % len(r)) for i in range(len(r))]
                points += r
            outlines = [[p[flat] for p in r] for r in rings]
            _, _, faces, came, *_ = delaunay_2d_cdt([tuple(p[flat]) for p in points], edges, [], 0, 1e-7)
            kept = []
            for face in faces:
                if any(not came[i] for i in face):
                    raise ValueError(f"{self.name}: a face crosses itself: {np.round(ring, 2).tolist()}")
                corner = [points[came[i][0]] for i in face]
                middle = np.mean([p[flat] for p in corner], axis=0)
                if inside(middle, outlines[0]) and not any(inside(middle, hole) for hole in outlines[1:]):
                    kept.append(corner)
            # All triangles come wound one way. The largest one tells which way that is, and the face's normal: a sliver's own is noise.
            normal = max((np.cross(b - a, c - a) for a, b, c in kept), key=np.linalg.norm)
            turned, normal = normal @ out < 0, normalised(normal * np.sign(normal @ out))
            upright = abs(out[2]) < 0.3 and material != "glass"
            for corner in kept:
                corner = corner[::-1] if turned else corner
                tones = [np.asarray(shade(p)) * (ground_shade(p[2] - self.ground(p[0])) if upright else 1.0) * np.ones(3) for p in corner]
                made.face(corner, material, [uv(p, centre, axis) for p in corner], [np.sign(out[2]) * np.array(UP) if level else normal] * 3, tones)
        return made


def wall(shell, ends, heights, out, looks):
    """An upright wall between two points seen from above, of one look with flush cells (from, to, foot, head, look) in it;
    the last one wins, and one whose look is None is left open for the caller to close. heights are its foot and its head, each at both ends.
    looks are the cells and the wall's own.
    from and to count along u or v, whichever way the wall runs."""
    (low, high), (cells, base) = heights, looks
    a, b = (np.asarray(p, float) for p in ends)
    axis = 0 if abs(b[0] - a[0]) > abs(b[1] - a[1]) else 1
    if a[axis] > b[axis]:
        a, b, low, high = b, a, low[::-1], high[::-1]
    span = (a[axis], b[axis])
    line = lambda pair: lambda x: float(np.interp(x, span, pair))
    under, over = line(low), line(high)
    cells = [c for c in cells if c[0] < span[1] - 1e-6 and c[1] > span[0] + 1e-6]
    cuts = sorted({*span, *(round(x, 5) for c in cells for x in c[:2] if span[0] + 1e-4 < x < span[1] - 1e-4)})
    rows = sorted({round(h, 5) for c in cells for h in c[2:4] if max(low) + 1e-4 < h < min(high) - 1e-4})
    levels = [under, *((lambda x, h=h: h) for h in rows), over]

    def which(x, h):
        return max((k for k, c in enumerate(cells) if c[0] < x < c[1] and c[2] < h < c[3]), default=-1)

    open_runs = {}
    for r, between in enumerate(pairwise(levels)):
        still = {}
        for run in _runs(cuts, between, which):
            still[run] = open_runs.pop(run, r)
        for run, start in open_runs.items():
            _pane(shell, (a, b, axis), run, (levels[start], levels[r]), (out, cells, base))
        open_runs = still
    for run, start in open_runs.items():
        _pane(shell, (a, b, axis), run, (levels[start], levels[-1]), (out, cells, base))


def _runs(cuts, between, which):
    """The stretches of one row of a wall that show one cell: from, to and the cell's number."""
    runs = []
    for x0, x1 in pairwise(cuts):
        middle = (x0 + x1) / 2
        k = which(middle, sum(level(middle) for level in between) / 2)
        if runs and runs[-1][2] == k:
            runs[-1][1] = x1
        else:
            runs.append([x0, x1, k])
    return map(tuple, runs)


def _pane(shell, line, run, heights, looks):
    (a, b, axis), (x0, x1, k), (foot_of, head_of), (out, cells, base) = line, run, heights, looks
    at = lambda x: a + (b - a) * (x - a[axis]) / (b[axis] - a[axis])
    corners = [(*at(x0), foot_of(x0)), (*at(x1), foot_of(x1)), (*at(x1), head_of(x1)), (*at(x0), head_of(x0))]
    corners = [c for i, c in enumerate(corners) if math.dist(c, corners[i - 1]) > 1e-4]
    what = cells[k][4] if k >= 0 else base
    if len(corners) > 2 and what is not None:
        shell.add(corners, what, (*out[:2], 0))


def rectangle(u, v):
    return [(u[0], v[0]), (u[1], v[0]), (u[1], v[1]), (u[0], v[1])]


def raised(outline, height):
    height = height if callable(height) else lambda u, v, h=height: h
    return [(*p, height(*p)) for p in outline]


def block(name, outline, low, high, looks, *, ground, cells=()):
    """A closed block over an outline, anticlockwise. low and high are heights or functions of u and v; looks are (sides, top, foot).
    cells are flush cells for wall(), each with the outward direction of its wall in front."""
    shell, (sides, top, under) = Shell(name, ground), looks if isinstance(looks[0], tuple) else (looks, looks, looks)
    base, lid = raised(outline, low), raised(outline, high)
    for i in range(len(outline)):
        j = (i + 1) % len(outline)
        out = (base[j][1] - base[i][1], base[i][0] - base[j][0], 0)
        here = [c for way, *c in cells if np.dot(way[:2], out[:2]) > 0.7 * np.linalg.norm(out)]
        wall(shell, (outline[i], outline[j]), ((base[i][2], base[j][2]), (lid[i][2], lid[j][2])), out, (here, sides))
    shell.add(lid, top, UP)
    shell.add(base, under, DOWN)
    return shell.solid()


def profile(name, axis, reach, section, looks, *, ground):
    """A section, anticlockwise with height up and u or v to the right, drawn along the other direction. looks has one for each edge
    of the section, or one for all; the last one is for both ends."""
    shell, looks = Shell(name, ground), looks if isinstance(looks, list) else [looks] * (len(section) + 1)
    at = lambda s, along: (along, *s) if axis == 0 else (s[0], along, s[1])
    for i, (s, t) in enumerate(zip(section, [*section[1:], section[0]])):
        out = (0, t[1] - s[1], s[0] - t[0]) if axis == 0 else (t[1] - s[1], 0, s[0] - t[0])
        shell.add([at(s, reach[0]), at(t, reach[0]), at(t, reach[1]), at(s, reach[1])], looks[i], normalised(out))
    for along, way in zip(reach, (-1, 1)):
        shell.add([at(s, along) for s in section], looks[-1], (way, 0, 0) if axis == 0 else (0, way, 0))
    return shell.solid()


def lean(high, slope, middle, axis=1):
    """A slanting head, so that nothing level lies hidden in what a post carries."""
    return lambda *p: high + slope * (p[axis] - middle)


# ================================================================ a roof and the walls under it
class Rules(NamedTuple):
    """What every roof edge of one building has in common, in metres."""

    ground: Callable  # the drawn ground under a place, of u
    depths: Iterator  # counts the roofs, so that no two that meet in one wall end in one plane there
    rim: tuple  # a rim's width, and how far its top falls inward over it
    deck_from: float  # where the deck begins, behind the outer face
    under_rim: float  # how far the deck lies under the rim's inner edge at least
    deck_fall: tuple  # how far a deck falls toward its middle, and over what width
    rise: tuple  # how far a soffit rises inward at least, and its slope where it is wider
    soffit: float  # width of the first strip of a slab's underside, which rises clear of its edge
    dive: float  # how far a roof runs on into a higher wall
    dives: tuple  # how far its top falls and its soffit climbs there
    taper: float  # how far its sides draw in there


class Side(NamedTuple):
    """One side of a roof. At a dive it runs on into a higher wall. At a rim the wall stands over metres behind the edge."""

    dive: bool = False
    over: float = 0.0
    cells: tuple = ()
    base: tuple | None = None
    bands: tuple | None = None
    foot: float | None = None


class Paint(NamedTuple):
    """The looks of a roof and what is under it."""

    wall: tuple
    bands: tuple  # on the edge: from, to, foot, head, look
    roof: tuple
    under: tuple  # soffits
    flank: tuple  # the sides of a roof that runs into a wall
    base: tuple  # the underside in the ground
    seams: float | None  # width of the roof picture's tile, for a roof that has seams


DIVES, RIM = Side(dive=True), Side()


def edge(rules, rim, deck, *, long=None, fall=None, deep=None):
    """A roof's section inward from its rim: distance from the outer face, and height. long is the width of the deck's fall, 0 for none, and
    fall the rim's, where they are not as in the rules. deep is a second fall behind the first: its width and its slope."""
    wide, rule_fall = rules.rim
    down, rule_long = rules.deck_fall
    fall, long = rule_fall if fall is None else fall, rule_long if long is None else long
    deck = min(deck, rim - fall - rules.under_rim)
    section = [(0.0, rim), (wide, rim - fall), (rules.deck_from, deck)]
    section += [(rules.deck_from + long, deck - down)] if long else []
    if deep:
        section.append((rules.deck_from + long + deep[0], deck - down - deep[1] * deep[0]))
    return section


def band(low, high, what):
    return -999, 999, low, high, what


class Mass:
    """A roof over an outline (anticlockwise, all corners square) and what is under it: walls down to low, or a slab's underside.

    sides[i] is the side from corner i to the next. top is the section from edge(). foot is where the fascia ends. dives is how far
    the top falls and the soffit climbs in a higher wall, where it is not as in the rules. tilt is the deck's fall per
    metre away from its north edge. A flush slab has its soffit level with the foot of its band, where it can never show through the band.
    aside is a second fall of the deck, away from its west edge: per metre, and over how many metres.
    """

    def __init__(self, name, corners, sides, top, paint, *, rules, low=None, foot=None, holes=(), dives=None, tilt=0.0, flush=False, aside=None):
        self.rules, (self.drop, self.climb) = rules, dives or rules.dives
        self.dive = rules.dive + 0.02 * (next(rules.depths) % 8)
        self.shell, self.sides, self.top, self.paint, self.low, self.foot = Shell(name, rules.ground), sides, top, paint, low, foot
        self.n, self.c = len(corners), [np.asarray(p, float) for p in corners]
        if len(sides) != self.n:
            raise ValueError(f"{name}: {self.n} corners and {len(sides)} sides")
        for i, side in enumerate(sides):  # the rings of a rim need their room along the dive beside it
            rims = sum(not sides[k].dive for k in (i - 1, (i + 1) % self.n))
            if side.dive and rims and math.dist(self.c[i], self.c[(i + 1) % self.n]) < rims * top[-1][0] + 0.3 * (2 - rims):
                raise ValueError(f"{name}: the dive from {corners[i]} is too short for the roof's edge beside it")
        self.ways = [normalised(self.c[(i + 1) % self.n] - self.c[i]) for i in range(self.n)]
        self.outs = [np.array([w[1], -w[0]]) for w in self.ways]
        self.tops = [self._ring(lambda s, d=d: d, lambda i, h=h: h, top[-1][1]) for d, h in top]
        self._tilt_deck(tilt, aside)
        if low is None:
            head = foot if flush else foot + self._rise(rules.soffit)
            self.unders = [self._ring(lambda s, d=d: d, lambda i, h=h: h, head) for d, h in ((0.0, foot), (rules.soffit, head))]
        else:
            self.edges = self._ring(lambda s: 0.0, self._foot_at, 0.0)
            self.soffit = self._ring(lambda s: s.over, lambda i: self._foot_at(i) + self._rise_at(i), 0.0)
        for i, side in enumerate(sides):
            (self._dive if side.dive else self._rim)(i)
        self._level_faces(holes)

    def _tilt_deck(self, tilt, aside):
        north, west = max(p[1] for p in self.c) - self.rules.deck_from, min(p[0] for p in self.c) + self.rules.deck_from
        slope, reach = aside or (0.0, 0.0)
        self.crease = west + reach if aside else None
        self.level = [[p.copy() for p in ring] for ring in self.tops]
        self.fall_at = lambda p: tilt * (north - p[1]) + slope * min(p[0] - west, reach)
        for ring in self.tops[2:]:
            for p in ring:
                p[2] -= self.fall_at(p)

    def _creased(self, made, level):
        """A face of the top, parted where the second fall ends. made are its corners, level the same before the deck was tilted."""
        if self.crease is None:
            return [made]
        off = [p[0] - self.crease for p in level]
        parts = split(level, off) if min(off) < -1e-4 and max(off) > 1e-4 else [level]
        deck = self.top[2][1] + 1e-6
        return [[p - [0, 0, self.fall_at(p) if p[2] <= deck else 0] for p in part] for part in parts]

    def _foot_at(self, i):
        feet_here = {s.foot or self.foot for s in (self.sides[i - 1], self.sides[i]) if not s.dive}
        if len(feet_here) > 1:
            raise ValueError(f"{self.shell.name}: the edge has two feet at corner {i}")
        return feet_here.pop() if feet_here and None not in feet_here else 0.0

    def _rise(self, wide):
        """How far a soffit so many metres wide rises inward."""
        least, slope = self.rules.rise
        return max(least, slope * wide)

    def _rise_at(self, i):
        return self._rise(max(s.over for s in (self.sides[i - 1], self.sides[i])))

    def _ring(self, off, height, inner):
        """The outline moved in at its rims. inner is the height of a corner between two dives, where every ring is one."""
        found = []
        for i in range(self.n):
            p, dives = self.c[i], [self.sides[k].dive for k in (i - 1, i)]
            for k, dive in zip((i - 1, i), dives):
                p = p - self.outs[k] * (0 if dive else off(self.sides[k]))
            found.append(np.array([*p, inner if all(dives) else height(i)]))
        return found

    def _roof(self, k):
        """The look of ring k of the top. A roof with seams has them from the deck on, across its short side."""
        material, shade, _, uv, cuts = self.paint.roof
        tile = self.paint.seams
        if tile and k > 1:
            axis = int(np.argmax(np.ptp(self.c, axis=0)))
            uv = lambda p, *_: (p[axis] / tile, p[1 - axis] / tile)
        return material, shade, k > 1, uv, cuts

    def _rim(self, i):
        j, side, add = (i + 1) % self.n, self.sides[i], self.shell.add
        for k, (one, two) in enumerate(pairwise(self.tops)):
            (a, b), quad = self.level[k : k + 2], [one[i], one[j], two[j], two[i]]
            for part in self._creased(quad, [a[i], a[j], b[j], b[i]]):
                add(part, self._roof(k), UP)
        out, high = (*self.outs[i], 0), (self.top[0][1],) * 2
        bands, base = self.paint.bands if side.bands is None else side.bands, side.base or self.paint.wall
        plan = lambda ring: (ring[i][:2], ring[j][:2])
        if self.low is None:
            one, two = self.unders
            wall(self.shell, plan(one), ((one[i][2], one[j][2]), high), out, (bands, base))
            add([one[i], one[j], two[j], two[i]], self.paint.under, DOWN)
            return
        feet_here, heads, low = [self.edges[k][2] for k in (i, j)], [self.soffit[k][2] for k in (i, j)], (self.low, self.low)
        if side.over:
            wall(self.shell, plan(self.edges), (feet_here, high), out, (bands, base))
            add([self.edges[i], self.edges[j], self.soffit[j], self.soffit[i]], self.paint.under, DOWN)
            wall(self.shell, plan(self.soffit), (low, heads), out, (side.cells, base))
            return
        wall(self.shell, plan(self.soffit), (low, high), out, ((*side.cells, *bands), base))
        for k, foot_here, head in zip((i, j), feet_here, heads):
            if math.dist(self.edges[k][:2], self.soffit[k][:2]) > 1e-4:  # the end of the next side's overhang
                wall(self.shell, (self.edges[k][:2], self.soffit[k][:2]), ((foot_here, head), high), out, (bands, base))

    def _chain(self, i, beside):
        """The outline of the section at a dive's end, from its lowest point up: point, and which way it moves as the roof dives."""
        tops = [(ring[i], -self.drop) for ring in self.tops]
        if beside.dive:
            lowest = (np.array([*self.c[i], self.low]), 0.0) if self.low is not None else (self.unders[1][i], self.climb)
            return [lowest, tops[-1]]
        if self.low is None:
            return [(self.unders[1][i], self.climb), (self.unders[0][i], self.climb), *tops]
        inner = [(self.soffit[i], self.climb), (self.edges[i], self.climb)] if beside.over else []
        return [(np.array([*self.soffit[i][:2], self.low]), 0.0), *inner, *tops]

    def _dived(self, i, end, chain, beside):
        """A chain moved into the wall. end is 0 at the dive's first corner and 1 at its second."""
        corner, inward = self.c[(i + end) % self.n], self.ways[i] * (1 - 2 * end)
        out = self.outs[i] * self.dive
        if beside.dive:
            out = out + self.outs[(i - 1) if end == 0 else (i + 1) % self.n] * self.dive
        moved = []
        for p, climb in chain:
            aside = 0 if beside.dive else max(0.0, self.rules.taper - (p[:2] - corner) @ inward)
            moved.append(np.array([*(p[:2] + out + aside * inward), p[2] + climb]))
        return moved

    def _dive(self, i):
        j, add, ends = (i + 1) % self.n, self.shell.add, []
        for end, k, beside in ((0, i, self.sides[i - 1]), (1, j, self.sides[j])):
            chain = self._chain(k, beside)
            near, far = [p for p, _ in chain], self._dived(i, end, chain, beside)
            ends.append((near, far))
            if beside.dive:
                continue
            aside = (*(self.ways[i] * (2 * end - 1)), 0)
            for m in range(len(near) - 1):
                flat = math.dist(near[m][:2], near[m + 1][:2]) > 1e-4
                out = aside if not flat else UP if chain[m][1] < 0 else DOWN
                add([near[m], near[m + 1], far[m + 1], far[m]], self.paint.roof if out is UP else self.paint.flank, out)
        (a, b), (c, d) = ends
        add([a[-1], c[-1], d[-1], b[-1]], self.paint.roof, UP)
        if self.low is None:
            add([a[0], c[0], d[0], b[0]], self.paint.under, DOWN)
        add([*b, *d[::-1]], self.paint.wall, (*self.outs[i], 0))

    def _level_faces(self, holes):
        deck, plans = self.top[-1][1], [rectangle(*hole) for hole in holes]
        for part in self._creased(self.tops[-1], self.level[-1]):
            self.shell.add(part, self._roof(2), UP, [raised(p, deck) for p in plans])
        if self.low is not None:
            self.shell.add(self._base(), self.paint.base, DOWN)
            return
        under = self.unders[1][0][2]
        self.shell.add(self.unders[1], self.paint.under, DOWN, [raised(p, under) for p in plans])
        for plan in plans:
            for a, b in zip(plan, [*plan[1:], plan[0]]):
                wall(self.shell, (a, b), ((under, under), (deck, deck)), (a[1] - b[1], b[0] - a[0]), ([], self.paint.wall))

    def _base(self):
        ring = []
        for i in range(self.n):
            before, side = self.sides[i - 1], self.sides[i]
            own = [np.array([*self.soffit[i][:2], self.low])]
            into = lambda k, end, beside, i=i: self._dived(k, end, self._chain(i, beside)[:1], beside)
            if before.dive and side.dive:
                ring += into(i, 0, before)
            else:
                ring += (into(i - 1, 1, side) if before.dive else []) + own + (into(i, 0, before) if side.dive else [])
        return ring

    def solid(self):
        return self.shell.solid()
