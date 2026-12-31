"""The Main Terminal's hanging roof: one closed shell, a section carried along u and cut by 64 slots."""

import math
from itertools import pairwise

import numpy as np
from common.mesh import Solid, normalised
from kiad.terminal_pictures import PLAIN, on_sheet
from kiad.terminal_shapes import fair, filled
from kiad.terminal_sizes import COLUMNS, CURB, CURB_U, END, JOINTS, LIPS, NORTH_LIP, SLOT_HALF, SLOT_ROUND, SLOTS, SOUTH_LIP, STIFF, THICK, TOP


class Line:
    """One face of the shell, v always rising: the fine curve, and the rows of the mesh picked from it with their outward directions.

    turns are the degrees it may bend by from row to row, between the lips and in them. kept are rows it must have: v, whether the stretch
    north of it stays whole, and half the width of a slot there.
    """

    def __init__(self, curve, upward, turns, kept=()):
        rising = np.maximum.accumulate(np.clip(curve[:, 0], curve[0, 0], curve[-1, 0]))  # the tips stand upright, or nearly so
        curve = np.column_stack([rising + 1e-6 * np.arange(len(curve)), curve[:, 1]])
        self.curve = curve
        way = np.gradient(curve, axis=0)
        self.out = normalised(np.column_stack([-way[:, 1], way[:, 0]])) * (1 if upward else -1)
        self.run = np.r_[0, np.cumsum(np.linalg.norm(np.diff(curve, axis=0), axis=1))]
        angle = np.unwrap(np.arctan2(way[:, 1], way[:, 0]))
        limit = np.radians(np.where((curve[:, 0] > 58) & (curve[:, 0] < 113.5), *turns))
        cost = np.r_[0, np.cumsum(np.maximum(np.abs(np.diff(angle)) / limit[1:], np.diff(self.run) / 3.0))]
        if upward:  # the lowest line has a row of its own
            kept = sorted([*kept, (float(curve[curve[:, 1].argmin(), 0]), False, None)])
        fixed = np.interp([v for v, _, _ in kept], curve[:, 0], self.run)
        places = [0.0, *fixed, self.run[-1]]
        shut = [False, *(k for _, k, _ in kept)]  # no more rows between this one and the next
        runs = []
        for a, b, closed in zip(places, places[1:], shut):
            c0, c1 = np.interp((a, b), self.run, cost)
            n = 1 if closed else max(math.ceil(c1 - c0), 1)
            runs += list(np.interp(np.linspace(c0, c1, n + 1)[:-1], cost, self.run))
        runs.append(self.run[-1])
        self.rows = np.column_stack([np.interp(runs, self.run, curve[:, k]) for k in (0, 1)])
        self.ways = normalised(np.column_stack([np.interp(runs, self.run, self.out[:, k]) for k in (0, 1)]))
        self.runs = np.array(runs)
        self.gaps = [next((half for v, _, half in kept if half and abs(v - row[0]) < 1e-6), None) for row in self.rows]

    def height(self, v):
        """The height of the mesh, not of the curve."""
        return float(np.interp(v, self.rows[:, 0], self.rows[:, 1]))

    def way(self, v):
        return normalised([np.interp(v, self.rows[:, 0], self.ways[:, k]) for k in (0, 1)])


def slot_shape(out):
    """Half of one slot from its inner end to its outer one: v on top, v on the underside, half its width."""
    inner, wide, outer, below, width = SLOTS[out]
    shares, turn = np.linspace(0, 1, 8), outer - out * SLOT_ROUND
    rows = [(inner + (wide - inner) * s, width + (SLOT_HALF - width) * (1 - math.cos(math.pi * s)) / 2) for s in shares]
    rows += [(v, SLOT_HALF) for v in np.linspace(wide, turn, 5)[1:-1]]
    corner = [math.radians(a) for a in (0, 22.5, 45, 67.5, 90)]
    rows += [(turn + out * SLOT_ROUND * math.sin(a), SLOT_HALF - SLOT_ROUND * (1 - math.cos(a))) for a in corner]
    return [(float(v), float(v + (below - outer) * (v - inner) / (outer - inner)), half) for v, half in rows]


def slot_rows(face):
    """The rows that every slot needs on the top (face 0) or on the underside (face 1), as a Line keeps them."""
    found = []
    for out in SLOTS:
        rows = sorted((row[face], row[2]) for row in slot_shape(out))
        found += [(v, i < len(rows) - 1, half) for i, (v, half) in enumerate(rows)]
    return sorted(found)


class Section:
    """The roof's section: its top, its underside with the outsides of both lips, and the line of the curbs at both ends."""

    def __init__(self, broken=()):
        cost = lambda v: np.exp(np.interp(v, [x for x, _ in STIFF], np.log([c for _, c in STIFF])))
        slack = lambda points: np.where([LIPS[0] < v < LIPS[1] for v, _ in points], 0.05, 0.10)
        low = lambda v: v + (np.interp(v, (53.6, 77.3, 118.05), (0, 8.6, 0)) if "low" in broken else 0)
        points = [(low(v), h) for v, h in TOP]
        self.top = Line(fair(points, slack(points), cost), True, (3.2, 7), slot_rows(0))
        inner = np.arange(63, 108, 2.0)
        curve = self.top.curve
        points = [*SOUTH_LIP, *zip(inner, np.interp(inner, curve[:, 0], curve[:, 1]) - THICK), *NORTH_LIP]
        self.under = Line(fair(points, slack(points), cost), False, (4.5, 5), slot_rows(1))
        self.curb = Line(fair(CURB, 0.05, cost), True, (2, 4))

    def share(self, k):
        """How far row k of the underside is up the sheet: the two lips take 0.4 each, the middle the rest."""
        run = self.under.runs
        marks = np.interp((60, 110), self.under.rows[:, 0], run)
        return float(np.interp(run[k], (0, *marks, run[-1]), (0, 0.4, 0.6, 1)))

    def share_at(self, v):
        return float(np.interp(v, self.under.rows[:, 0], [self.share(k) for k in range(len(self.under.runs))]))


def shell_stations():
    """Where the shell is cut along u: (from, to, what lies between)."""
    marks = []
    for s in (-1, 1):
        marks += [(*sorted((s * CURB_U, s * END)), "curb"), (*sorted((s * CURB_U, (COLUMNS[0] if s < 0 else COLUMNS[-1]) + s * SLOT_HALF)), "end")]
    marks += [(u - SLOT_HALF, u + SLOT_HALF, "slot") for u in COLUMNS]
    for a, b in pairwise(COLUMNS):
        cuts = [a + SLOT_HALF, *(j + s for j in JOINTS if a < j < b for s in (-0.5, 0.5)), b - SLOT_HALF]
        marks += [(c, d, "joint" if len(cuts) == 4 and i == 1 else "plain") for i, (c, d) in enumerate(pairwise(cuts))]
    return sorted(marks)


def under_shade(u, v):
    """The darkening under the shell: strongest at the glass, gone at the edges."""
    return float(max(np.interp(v, (55.5, 59.4, 110.5, 115.5), (1.0, 0.80, 0.80, 1.0)), np.interp(abs(u), (189.55, END), (0.80, 1.0))))


class Shell:
    """The roof as one closed shape."""

    def __init__(self, section, broken):
        self.section, self.solid = section, Solid("roof")
        closed = COLUMNS[10] if "slot" in broken else None
        for a, b, kind in shell_stations():
            whole = kind != "slot" or (a + b) / 2 == closed
            for face in (section.curb if kind == "curb" else section.top, section.under):
                for k in range(len(face.rows) - 1):
                    self.row(face, kind, (a, b), k, whole)
            self.caps(a, b, kind)
        for u in COLUMNS:
            if u != closed:
                self.slot_walls(u)
        for s in (-1, 1):
            self.end(s)

    def spread(self, face, kind, span, k, u):
        """The place on the sheet of row k at u."""
        under = face is self.section.under
        share = self.section.share(k) if under else self.section.share_at(face.rows[k][0])
        if kind == "joint":
            return on_sheet("joint_lit" if under else "joint_dark", (u - span[0]) / (span[1] - span[0]), share)
        return on_sheet("end", 0.5, share) if under else PLAIN

    def panel(self, face, kind, span, spots):
        """One flat piece, its corners given as (u, row)."""
        v = np.mean([face.rows[k][0] for _, k in spots])
        inner = face is self.section.top and SLOTS[-1][0] < v < SLOTS[1][0]
        points = [np.array([u, *face.rows[k]]) for u, k in spots]
        ways = [np.array([0, *face.ways[k]]) for _, k in spots]
        shades = [under_shade(u, face.rows[k][0]) if face is self.section.under else 1.0 for u, k in spots]
        places = [self.spread(face, kind, span, k, u) for u, k in spots]
        self.solid.face(points, "roof_white" if inner else "shell_paint", places, ways, shades, sum(ways))

    def row(self, face, kind, span, k, whole):
        """The stretch between row k and the next, beside a slot or round its ends."""
        (a, b), one, two = span, face.gaps[k], face.gaps[k + 1]
        if whole or (one is None and two is None):
            self.panel(face, kind, span, [(a, k), (b, k), (b, k + 1), (a, k + 1)])
            return
        middle = (a + b) / 2
        if one and two:
            for s, edge in ((-1, a), (1, b)):
                self.panel(face, kind, span, [(edge, k), (middle + s * one, k), (middle + s * two, k + 1), (edge, k + 1)])
            return
        here, there, half = (k, k + 1, one) if one else (k + 1, k, two)  # the slot's straight end lies in row here
        for spots in (
            [(a, here), (middle - half, here), (a, there)],
            [(middle - half, here), (middle + half, here), (b, there), (a, there)],
            [(middle + half, here), (b, here), (b, there)],
        ):
            self.panel(face, kind, span, spots)

    def caps(self, a, b, kind):
        """The flat tops of both tips, over the curbs as far as the curb's own line."""
        top, under, curb = (line.rows for line in (self.section.top, self.section.under, self.section.curb))
        for k in (0, -1):
            path = [under[k], top[k], curb[k]] if kind == "curb" else [under[k], top[k]]
            for one, two in pairwise(path):
                self.solid.face([(a, *one), (b, *one), (b, *two), (a, *two)], "shell_paint", [PLAIN] * 4, None, 1.0, (0, 0, 1))

    def end(self, s):
        """The curb's upright inner side, and the upright face at one end."""
        top, under, curb = (list(line.rows) for line in (self.section.top, self.section.under, self.section.curb))
        for u, outline, way in ((s * CURB_U, [*top, *curb[::-1]], -s), (s * END, [*under, top[-1], *curb[::-1], top[0]], s)):
            for corner in filled(outline):
                # The inner side takes the light almost as the roof beside it does: from the cab it is under a pixel wide and broke into dashes.
                ways = [normalised([0.5 * way, *self.section.top.way(p[0])]) for p in corner] if way == -s else None
                self.solid.face([(u, *p) for p in corner], "shell_paint", [PLAIN] * 3, ways, 1.0, (way, 0, 0))

    def slot_walls(self, u):
        """The sides of the two slots at one column, from the shell's top to its underside. The outer ones lean, square to the shell."""
        top, under = self.section.top, self.section.under
        for out in SLOTS:
            shape = slot_shape(out)
            lines = {}
            for s in (-1, 1):
                upper = np.array([(u + s * half, v, top.height(v)) for v, _, half in shape])
                lower = np.array([(u + s * half, v, under.height(v)) for _, v, half in shape])
                along = np.gradient(upper, axis=0)
                along[-1] = (-s, 0, 0)  # round the corner into the straight end
                ways = normalised(np.cross(along, lower - upper))
                ways *= -s * np.sign(ways[0, 0])
                lines[s] = upper, lower, ways
                for i in range(len(shape) - 1):
                    corner, bent = [upper[i], upper[i + 1], lower[i + 1], lower[i]], [ways[i], ways[i + 1], ways[i + 1], ways[i]]
                    self.solid.face(corner, "shell_paint", [PLAIN] * 4, bent, [1.0, 1.0, 0.85, 0.85], sum(bent))
            for i, way in ((0, (0, out, 0)), (-1, None)):
                corner = [lines[s][part][i] for s, part in ((-1, 0), (1, 0), (1, 1), (-1, 1))]
                facing = lines[1][2][i] if way is None else np.array(way)
                self.solid.face(corner, "shell_paint", [PLAIN] * 4, None, [1.0, 1.0, 0.85, 0.85], facing)
