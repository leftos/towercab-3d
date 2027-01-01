"""KJFK TWA Flight Center: the wall towards the apron, as a surface in numbers and as a closed shape with the lying oval cut out.

Under the rear shell the glass and the plaster round it are one leaning surface, ruled from a foot line to the shell. Beyond the
oval the wall turns into the rear piers, whose outer face is this same surface, so that no joint shows between them.

"brief" is docs/modelling/briefs/kjfk-flight-center.md, "D" the measured drawings HABS NY-6371: sheet 12 for the uprights in
plan, 14 for the oval, 8 for the wall beside the pier. "chosen" was settled here and judged on the stills.
"""

import numpy as np
from common.mesh import Solid, ground_shade
from kjfk import flight_center_forms as forms
from kjfk.flight_center_skin import Plate, smooth_step

FOOT_H = 1.85  # the glass's foot (brief)
# The uprights of the north half, from the axis on: v and u at their foot and under the shell (D sheet 12, laid on the brief's points).
FEET = [
    (0, 22.6), (2.1, 22.2), (4.1, 21.7), (6.15, 21.0), (8.2, 20.35), (10.2, 19.55), (12.1, 18.8), (14.1, 17.95), (16.0, 17.15), (17.95, 16.4),
    (20.0, 15.7), (22.2, 15.15),
]  # fmt: skip
HEADS = [
    (0, 25.8), (2.25, 25.3), (4.5, 24.65), (6.7, 23.9), (8.9, 23.05), (11.0, 22.1), (13.0, 21.1), (15.0, 20.05), (17.0, 18.9), (18.85, 17.65),
    (20.7, 16.35), (22.8, 15.35),
]  # fmt: skip
# The oval's edge, v and height (brief: foot 1.85, head 10.0, widest 22.2 at 4.7; between them D sheet 14).
OVAL = [
    (0, 10.0), (4, 9.87), (8, 9.5), (12, 8.95), (15, 8.35), (17, 7.8), (19, 7.1), (20.5, 6.35), (21.5, 5.6), (22.05, 5.1), (22.2, 4.7), (22.05, 4.25),
    (21.4, 3.65), (20.2, 3.05), (18.5, 2.5), (16.5, 2.1), (14, 1.9), (10, 1.85), (5, 1.85), (0, 1.85),
]  # fmt: skip
UNDER_SHELL = 0.12  # the oval's head stays this far under the shell (chosen)
# The wall beside the oval: height, then v and u of points on it (D sheet 8, cut at 2.8 m, and its ground line; the brief at 4.6 m).
BESIDE = {
    0.0: ((19, 16.0), (20, 15.7), (21, 15.5), (22, 15.45), (23, 15.6), (24, 15.85), (25, 16.3), (26, 16.85), (27.8, 17.75)),
    1.5: ((19, 16.0), (20, 15.65), (22, 15.15), (24, 15.3), (26, 15.9)),
    2.8: ((19, 16.3), (20, 15.85), (22, 15.05), (24, 15.0), (25.6, 15.35)),
    4.6: ((19, 16.75), (20, 16.2), (22, 15.15), (24, 14.7), (25.7, 14.3)),
    5.7: ((19, 17.1), (20.3, 16.3), (22, 15.3), (24, 14.6), (26.8, 13.7)),
    7.0: ((20.7, 16.4), (22, 15.8), (24, 15.0), (26, 14.3)),
}
TURNS = 22.3, 24.3  # over which v the ruled surface goes over into that table (chosen)
THICK, REVEAL = 0.45, 0.14  # the wall, and how far the glass lies behind its face (chosen)
BEHIND_GLASS = 0.23  # how far the oval's edge runs on behind the glass's face: past its back and the uprights', near neither (chosen)
HOLLOW = ((0, 0.25), (14, 0.35), (20, 1.0), (30, 1.0))  # how far the curve between wall and shell reaches, by v (chosen)
TOP_FALLS = 0.09  # how steeply its hidden top falls inward at least (chosen)
END = 24.4  # where the wall ends inside the pier
FANS = 21.5, 6  # the lines from the oval outward stand upright at the axis and spread to reach that end from this v on, and how late they do
CLOSER = 2.5, 0.06  # round the oval's end its points lie closer: how much, and over which part of the way round (chosen)
FACE_ROWS = (0.0, 0.14, 0.28, 0.42, 0.56, 0.7, 0.84)  # parts of the way from the oval to the wall's end at which its face has points
FADES, SINKS = (23.3, 24.2), 0.2  # over which v it sinks under the pier's skin, and how far (chosen)
SKIRT = -4.97  # no two undersides lie in one plane


BAND_ENDS = 19.5, 23.0  # over which v the dark band at its foot runs out, since the pier's flat foot has none (chosen)


def foot_shade(height, climb):
    """The darkening at the ground, without its last dark band where the skin runs out flat: there it would be a broad smear."""
    whole = ground_shade(height)
    return whole + (max(whole, 0.84 + 0.16 * min(max(height / 1.4, 0), 1)) - whole) * float(smooth_step((climb - 0.15) / 0.3))


class Wall:
    """The leaning surface for v 0 and up."""

    def __init__(self, roof):
        self.roof = roof
        feet, heads = np.array(FEET, float), np.array(HEADS, float)
        self.head_h = roof.heights(heads[:, ::-1])[1]
        self.feet, self.lean = feet, (heads - feet) / (self.head_h - FOOT_H)[:, None]
        self.reach = forms.spread(*zip(*((v, (r,)) for v, r in HOLLOW)))
        self.beside = Plate(np.array([(v, h, u) for h, row in BESIDE.items() for v, u in row], float), ease=1e-4)

    def upright(self, number, heights):
        """Places on one line of the ruled surface; number counts from the axis and may lie between two uprights."""
        count = np.arange(len(self.feet))
        foot, lean = (np.array([np.interp(number, count, table[:, k]) for k in (0, 1)]) for table in (self.feet, self.lean))
        heights = np.asarray(heights, float)
        v, u = foot[:, None] + lean[:, None] * np.maximum(heights - FOOT_H, 0)
        return np.column_stack([u, v, heights])

    def _ruled(self, v, h):
        up = np.maximum(h - FOOT_H, 0)[:, None]
        line = self.feet[None, :, 0] + up * self.lean[None, :, 0], self.feet[None, :, 1] + up * self.lean[None, :, 1]
        k = np.clip((line[0] <= v[:, None]).sum(1) - 1, 0, len(self.feet) - 2)
        row = np.arange(len(v))
        a, b = line[0][row, k], line[0][row, k + 1]
        return line[1][row, k] + (v - a) / (b - a) * (line[1][row, k + 1] - line[1][row, k])

    def face(self, v, h):
        """How far out the wall's face stands at a place seen from the apron."""
        v, h = np.abs(np.asarray(v, float)), np.asarray(h, float)
        mix = smooth_step((v - TURNS[0]) / (TURNS[1] - TURNS[0]))
        return (1 - mix) * self._ruled(v, h) + mix * self.beside(np.column_stack([v, np.clip(h, 0, 7.5)]))

    def out(self, p):
        """The wall as a field, without the shell over it."""
        reach = 0.05
        rise = (self.face(p[:, 1], p[:, 2] + reach) - self.face(p[:, 1], p[:, 2] - reach)) / (2 * reach)
        run = (self.face(p[:, 1] + reach, p[:, 2]) - self.face(np.abs(p[:, 1] - reach), p[:, 2])) / (2 * reach)
        return (p[:, 0] - self.face(p[:, 1], p[:, 2])) / np.sqrt(1 + rise**2 + run**2)

    def shell(self, p):
        """The shell over it as a field: above its underside is inside."""
        q = np.column_stack([p[:, 0], np.abs(p[:, 1])])
        return 0.93 * (self.roof.heights(q)[1] - p[:, 2])

    def hollow(self, v):
        return self.reach(np.abs(v))[:, 0]

    def field(self, p):
        return forms.merged(self.out(p), self.shell(p), self.hollow(p[:, 1]))

    def meets(self, v):
        """At what height the wall's face reaches the shell's underside, for each v."""
        low, high = np.full(len(v), 5.0), np.full(len(v), 11.5)
        for _ in range(40):
            h = (low + high) / 2
            below = self.shell(np.column_stack([self.face(v, h), v, h])) > 0
            low, high = np.where(below, h, low), np.where(below, high, h)
        return (low + high) / 2

    def oval(self, count):
        """The oval's edge on the north half, from its head round to its foot: v and height."""
        rows = np.array(OVAL, float)
        along = np.append(0, np.cumsum(np.linalg.norm(np.diff(rows, axis=0), axis=1)))
        line = forms.spread(along, rows)(np.linspace(0, along[-1], 400))
        line[:, 1] = np.minimum(line[:, 1], self.meets(line[:, 0]) - UNDER_SHELL)
        along = np.append(0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1)))
        share = np.linspace(0, 1, 1001)
        dense = 1 + CLOSER[0] * np.exp(-(((share - 0.5) / CLOSER[1]) ** 2))
        run = np.append(0, np.cumsum((dense[1:] + dense[:-1]) / 2))
        at = along[-1] * np.interp(np.linspace(0, run[-1], count), run, share)
        return np.column_stack([np.interp(at, along, line[:, k]) for k in (0, 1)])


def outer(wall, inner):
    """Where each line from the oval outward ends: along the shell, down inside the pier and back along the ground. v, height and which of them."""
    beyond = np.flatnonzero(inner[:, 0] >= FANS[0])
    over, down = beyond[0], beyond[-1]
    v = np.minimum(inner[:, 0] + (END - FANS[0]) * (inner[:, 0] / FANS[0]) ** FANS[1], END)
    number = np.arange(len(inner))
    kind = np.where(number <= over, 0, np.where(number >= down, 2, 1))
    top = float(wall.meets(np.array([END]))[0])
    return v, np.where(kind == 0, wall.meets(v), np.interp(number, (over, down), (top, 0))), kind


def rings(wall, count):
    """The wall's section along each line from the oval outward, as rows of places: over its face, round its edge and back behind it."""
    inner, open_rows = wall.oval(count), len(FACE_ROWS)
    v, h, kind = outer(wall, inner)
    back = lambda v, h: np.column_stack([wall.face(v, h) - THICK, v, h])
    at = lambda share: (inner[:, 0] + share * (v - inner[:, 0]), inner[:, 1] + share * (h - inner[:, 1]))
    top, ground = kind == 0, kind == 2
    rows = []
    for share in FACE_ROWS:  # the open face
        a, b = at(share)
        rows.append(np.column_stack([wall.face(a, b), a, b]))
    reach = np.maximum(wall.hollow(v) * (1 - smooth_step((v - END + 0.9) / 0.85)), 0.04)  # next to none at the end, which lies inside the pier
    corner = np.column_stack([wall.face(v, h), v, h])
    for k, (out, low) in enumerate(((0.0, 0.30), (0.42, 0.15), (0.78, 0.0))):  # round into the shell, or down to the ground
        place = corner + np.column_stack([out * reach * top, np.zeros(count), np.zeros(count)])
        place[top, 2] = wall.roof.heights(place[top][:, :2])[1]
        place[ground, 2] = low
        place[~top & ~ground, 1] += 0.1 * k
        rows.append(place)
    rows = [np.where(top[:, None] | (k < open_rows), forms.settle(wall.field, r, still=(1, 0, 1)), r) for k, r in enumerate(rows)]
    for r in rows[open_rows:]:
        r[~top, 0] = wall.face(r[~top, 1], r[~top, 2])
    for r in rows[open_rows + 1 :]:  # clear of the underside until the last row goes into it
        r[top, 2] = np.minimum(r[top, 2], wall.roof.heights(r[top][:, :2])[1] - 0.07)
    last = rows[-1].copy()  # inside the shell, or at the foot of the skirt
    last[top, 0] += 0.27 * reach[top] + 0.03
    last[top, 2] = wall.roof.heights(last[top][:, :2])[1] + 0.035
    last[ground] += [-0.35, 0, 0]
    last[ground, 2] = SKIRT

    def hidden(place):
        """The heights of the wall's top inside the shell. It falls inward, away from the apron: the app draws a top seen edge-on through the wall."""
        falls = last[:, 2] - TOP_FALLS * np.linalg.norm(place - last[:, :2], axis=1)
        return np.minimum(wall.roof.heights(place)[1] + 0.035, falls)

    over = []  # back through the shell in short steps, since its valleys are thin
    for share in (0.5, 1.0):
        place = last[:, :2] + share * (corner[:, :2] - last[:, :2])
        over.append(np.where(top[:, None], np.column_stack([place, hidden(place)]), last - [0.1 * share, 0, 0]))
    behind = back(v, h)
    behind[top, 2] = hidden(behind[:, :2])[top]
    behind[ground, 2] = SKIRT
    middle = back(*at(0.6))  # the back follows the wall's curve, or it would come out in front of it
    edge = np.column_stack([wall.face(*inner.T) - REVEAL - BEHIND_GLASS, inner])
    return np.array([*rows, last, *over, behind, middle, edge])


def build(roof):
    """The wall round the oval, one closed shape."""
    wall, solid = Wall(roof), Solid("rear wall")
    grid = rings(wall, 84)
    shaded = len(FACE_ROWS) + 4  # the open face, the curve into the shell and the row inside it
    flat = grid[:shaded].reshape(-1, 3)
    lean = forms.slope(wall.field, flat)
    lean[flat[:, 1] < 1e-6, 1] = 0
    lean = (lean / np.linalg.norm(lean, axis=1, keepdims=True)).reshape(shaded, -1, 3)
    # Before its end the wall sinks away under the pier's skin, which takes its face over; its end lies deepest.
    sinks = SINKS * smooth_step((grid[:shaded, :, 1:2] - FADES[0]) / (FADES[1] - FADES[0])) + 0.2 * (grid[:shaded, :, 1:2] > END - 1e-6)
    sinks[-1] *= grid[shaded - 1, :, 1:2] > END - 1e-6
    grid[:shaded] -= sinks * lean
    middle = np.mean(wall.roof.heights(grid[:shaded].reshape(-1, 3)[:, :2]), axis=0).reshape(shaded, -1)
    grid[:shaded, :, 2] = np.minimum(grid[:shaded, :, 2], middle)  # and never through the thin shell over it
    count = len(grid)
    for side in (1, -1):
        turn = np.array([1, side, 1])
        for k in range(count):
            j = (k + 1) % count
            for i in range(grid.shape[1] - 1):
                corner = [grid[j, i], grid[j, i + 1], grid[k, i + 1], grid[k, i]]
                normals = [lean[j, i], lean[j, i + 1], lean[k, i + 1], lean[k, i]] if 0 < j < shaded else None
                if side > 0:
                    corner, normals = corner[::-1], normals and normals[::-1]
                corner = np.array(corner) * turn
                for ids in ([0, 1, 2], [0, 2, 3]):
                    ways = normals and forms.turned_out(corner[ids], [normals[n] * turn for n in ids])
                    shades = [foot_shade(p[2], np.interp(abs(p[1]), BAND_ENDS, (0.15, 0.45))) for p in corner[ids]]
                    solid.face(corner[ids], "plaster", None, ways, shades)
    return [solid]
