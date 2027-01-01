"""KJFK TWA Flight Center: shapes given as fields, and the skin of small triangles laid over them. No Blender in it.

A field is a function of places (rows of u, v and height) that is under 0 inside a shape and near a distance outside. The
piers are made this way: their arms grow out of the shells without an edge, which no carried section does.
"""

import numpy as np

STEP = 0.01  # metres, for reading a field's slope: wide enough to pass over the hair-fine steps where the shells' surfaces meet
SNAP = 4e-3
EVENS, TABLE = 0.30, 0.02  # over how many metres of height a leg's edges are evened, and the step they are read at


def spread(knots, rows):
    """A smooth line through rows of numbers at knots, as a function; it stays level beyond both ends and never overshoots."""
    x, y = np.asarray(knots, float), np.asarray(rows, float)
    if len(x) == 1:
        return lambda t: np.broadcast_to(y[0], (len(np.atleast_1d(t)), y.shape[1]))
    slope = np.diff(y, axis=0) / np.diff(x)[:, None]
    before, after = slope[:-1], slope[1:]
    inner = np.where(before * after > 0, 2 * before * after / np.where(before + after == 0, 1, before + after), 0)
    lean = np.vstack([slope[:1], inner, slope[-1:]])

    def at(t):
        t = np.clip(np.asarray(t, float), x[0], x[-1])
        i = np.clip(np.searchsorted(x, t) - 1, 0, len(x) - 2)
        long = (x[i + 1] - x[i])[:, None]
        s = ((t - x[i])[:, None]) / long
        rise = lambda k: long * lean[k]
        return y[i] * (1 + 2 * s) * (1 - s) ** 2 + rise(i) * s * (1 - s) ** 2 + y[i + 1] * s * s * (3 - 2 * s) + rise(i + 1) * s * s * (s - 1)

    return at


def ring_gap(places, rings):
    """How far places lie outside a closed ring seen from above, under 0 inside it. rings is one ring for all places, or one for each."""
    rings = np.broadcast_to(rings, (len(places), *np.shape(rings)[-2:]))
    way = np.roll(rings, -1, axis=1) - rings
    off = places[:, None] - rings
    share = np.clip((off * way).sum(-1) / np.maximum((way**2).sum(-1), 1e-12), 0, 1)
    gap = np.linalg.norm(off - share[..., None] * way, axis=-1).min(1)
    y, a, b = places[:, 1:], rings, np.roll(rings, -1, axis=1)
    run = np.where(b[..., 1] == a[..., 1], 1, b[..., 1] - a[..., 1])
    crossed = ((a[..., 1] > y) != (b[..., 1] > y)) & (places[:, :1] < a[..., 0] + (y - a[..., 1]) * (b[..., 0] - a[..., 0]) / run)
    return np.where(crossed.sum(1) % 2 == 1, -gap, gap)


class Leg:
    """An upright body whose level section changes with height: corners holds, for each corner, rows of height, v and u.

    ease is about how much shorter the way out of a leaning side is than the level way to it. Each edge runs in one even curve near its rows:
    a line through them all would bend to and fro with the scatter of their readings.
    """

    def __init__(self, corners, ease=0.8):
        self.ease, self.at = ease, np.arange(-1.0, 12.0, TABLE)
        lines = np.stack([spread([r[0] for r in rows], [(r[2], r[1]) for r in rows])(self.at) for rows in corners], axis=1)
        bell = np.exp(-0.5 * (np.arange(-3 * EVENS, 3 * EVENS + 1e-9, TABLE) / EVENS) ** 2)
        reach = len(bell) // 2
        padded = np.pad(lines, ((reach, reach), (0, 0), (0, 0)), mode="edge")
        self.table = np.apply_along_axis(lambda row: np.convolve(row, bell / bell.sum(), mode="valid"), 0, padded)

    def section(self, heights):
        place = np.clip((np.asarray(heights, float) - self.at[0]) / TABLE, 0, len(self.at) - 1.001)
        low = place.astype(int)
        share = (place - low)[:, None, None]
        return (1 - share) * self.table[low] + share * self.table[low + 1]

    def __call__(self, p):
        return self.ease * ring_gap(p[:, :2], self.section(p[:, 2]))


def bar(p, points, radius):
    """A round bar through points, as a field."""
    points = np.asarray(points, float)
    a, way = points[:-1], np.diff(points, axis=0)
    share = np.clip(((p[:, None] - a) * way).sum(-1) / (way**2).sum(-1), 0, 1)
    return np.linalg.norm(p[:, None] - (a + share[..., None] * way), axis=-1).min(1) - radius


def merged(a, b, reach):
    """Two shapes as one, the corner between them filled with a hollow curve that begins reach metres from it."""
    near = np.maximum(reach - np.abs(a - b), 0) / reach
    return np.minimum(a, b) - near * near * reach / 4


def rounded(field, reach):
    """A shape with its edges and creases rounded off: the mean of its field at the corners of a cube round each place. reach is half the cube's
    side, as a function of height."""
    shifts = [np.array([a, b, c]) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    return lambda p: sum(field(p + s * reach(p[:, 2])[:, None]) for s in shifts) / len(shifts)


class Block:
    """A shape with flat faces and sharp edges: what lies behind all of its planes. planes are rows of an outward direction and a place."""

    def __init__(self, planes):
        ways = np.array([way for way, _ in planes], float)
        self.ways = ways / np.linalg.norm(ways, axis=1, keepdims=True)
        self.off = np.array([way @ np.asarray(place, float) for way, (_, place) in zip(self.ways, planes)])

    def gaps(self, p):
        return p @ self.ways.T - self.off

    def __call__(self, p):
        return self.gaps(p).max(1)

    def faces(self, levels, far=60.0):
        """Its faces as rings of places with their outward direction, parted at the given heights."""
        found = []
        for k, way in enumerate(self.ways):
            one = np.cross(way, (0, 0, 1.0) if abs(way[2]) < 0.9 else (1.0, 0, 0))
            one /= np.linalg.norm(one)
            two, middle = np.cross(way, one), way * self.off[k]
            ring = [middle + far * (a * one + b * two) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            for j, other in enumerate(self.ways):
                ring = ring if j == k else clipped(ring, other, self.off[j])
            for low, high in zip((-np.inf, *levels), (*levels, np.inf)):
                part = clipped(ring, (0, 0, -1.0), -low) if np.isfinite(low) else ring
                part = clipped(part, (0, 0, 1.0), high) if np.isfinite(high) else part
                if len(part) > 2 and np.ptp(part, axis=0).max() > 1e-6:
                    found.append((np.array(part), way))
        return found


def clipped(ring, way, off):
    """The part of a flat ring of places that lies behind a plane."""
    gap, found = [float(np.dot(way, p) - off) for p in ring], []
    for i, p in enumerate(ring):
        j = (i + 1) % len(ring)
        if gap[i] <= 1e-9:
            found.append(p)
        if (gap[i] < -1e-9 and gap[j] > 1e-9) or (gap[i] > 1e-9 and gap[j] < -1e-9):
            found.append(p + gap[i] / (gap[i] - gap[j]) * (ring[j] - p))
    return found


def slope(field, p):
    """Which way a field climbs, and how steeply."""
    return np.column_stack([(field(p + s) - field(p - s)) / (2 * STEP) for s in STEP * np.eye(3)])


def settle(field, p, *, still=(1, 1, 1), rounds=6, most=0.15):
    """Moves places onto the skin of a shape. still is 0 for a direction in which nothing may move."""
    for _ in range(rounds):
        way = slope(field, p) * still
        step = -field(p)[:, None] * way / np.maximum((way**2).sum(1, keepdims=True), 0.05)
        p = p + step * np.minimum(1, most / np.maximum(np.linalg.norm(step, axis=1, keepdims=True), 1e-12))
    return p


def net(field, low, high, cell):
    """The skin of a shape: points on it, which way it faces at each, and faces of four corners that run anticlockwise as seen from outside.

    One point stands in each cell for each sheet of the skin that passes through, at the place that fits the skin's slopes where it cuts
    the cell's edges (dual contouring), so that points lie along a ridge of the shape. The lowest row of points lies on the level low[2],
    where the skin is cut open.
    """
    low, count = np.asarray(low, float), np.ceil((np.asarray(high, float) - low) / cell).astype(int) + 1
    base, size = low - [0, 0, cell / 2], count - 1
    grid = np.stack(np.meshgrid(*(np.arange(n) for n in count), indexing="ij"), -1)
    values = field((base + cell * grid).reshape(-1, 3)).reshape(count)
    signs = sum((values[a : count[0] - 1 + a, b : count[1] - 1 + b, c : count[2] - 1 + c] < 0) << (4 * a + 2 * b + c) for a, b, c in CORNERS)
    places, ways, keys, faces = [], [], [], []
    for axis in range(3):
        start, place, way, out = _cuts(field, values, axis, base, cell)
        around = np.array(_round(axis))
        cells = start[:, None] + around
        fits = ((cells >= 0) & (cells < size)).all(-1)
        at = np.where(fits[..., None], cells, 0)
        sheet = SHEETS[signs[tuple(np.moveaxis(at, -1, 0))], axis, (-around @ [4, 2, 1])[None]]
        key = np.ravel_multi_index(tuple(np.moveaxis(at, -1, 0)), size) * 4 + sheet
        keys.append(key[fits])
        places.append(np.repeat(place[:, None], 4, axis=1)[fits])
        ways.append(np.repeat(way[:, None], 4, axis=1)[fits])
        whole = fits.all(1)
        faces.append(np.where(out[whole][:, None], key[whole], key[whole][:, ::-1]))
    names, number = np.unique(np.concatenate(keys), return_inverse=True)
    places, ways = np.vstack(places), np.vstack(ways)
    total = lambda rows: np.stack([np.bincount(number, column, len(names)) for column in rows.reshape(len(rows), -1).T], -1).reshape(
        -1, *rows.shape[1:]
    )
    middle = total(places) / np.bincount(number)[:, None]
    where = np.stack(np.unravel_index(names // 4, size), -1)
    points = _fit(
        total(ways[:, :, None] * ways[:, None]),
        total(ways * (ways * places).sum(1, keepdims=True)),
        middle,
        (where[:, 2] == 0, low[2]),
        (base + cell * where, cell),
    )
    normals = total(ways)
    return points, normals / np.linalg.norm(normals, axis=1, keepdims=True), np.searchsorted(names, np.vstack(faces))


CORNERS = [(a, b, c) for a in (0, 1) for b in (0, 1) for c in (0, 1)]


def _sheets():
    """For each pattern of a cell's corners inside the shape, and each of its edges by axis and first corner: which sheet of the skin cuts it."""
    found = np.zeros((256, 3, 8), int)
    bit = lambda corner: 4 * corner[0] + 2 * corner[1] + corner[2]
    edges = [(axis, corner) for axis in range(3) for corner in CORNERS if corner[axis] == 0]
    ends = {edge: (edge[1], tuple(x + (k == edge[0]) for k, x in enumerate(edge[1]))) for edge in edges}
    for pattern in range(256):
        inside = lambda corner: bool(pattern >> bit(corner) & 1)
        group = {edge: edge for edge in edges if inside(ends[edge][0]) != inside(ends[edge][1])}

        def root(edge):
            while group[edge] != edge:
                edge = group[edge]
            return edge

        for side in range(3):
            for level in (0, 1):
                cut = [e for e in group if all(p[side] == level for p in ends[e])]
                for i, one in enumerate(cut):
                    for two in cut[:i]:
                        shared = set(ends[one]) & set(ends[two])
                        if len(cut) == 2 or any(inside(p) for p in shared):  # of four cuts on one side, those round the same inner corner
                            group[root(one)] = root(two)
        names = sorted({root(e) for e in group})
        for edge in group:
            found[pattern, edge[0], bit(edge[1])] = names.index(root(edge))
    return found


SHEETS = _sheets()


def _round(axis):
    """The four cells round an edge along an axis, anticlockwise as seen by someone it points at."""
    one, two = np.eye(3, dtype=int)[(axis + 1) % 3], np.eye(3, dtype=int)[(axis + 2) % 3]
    return [-one - two, -two, 0 * one, -one]


def _cuts(field, values, axis, base, cell):
    """The grid's edges along one axis that the skin cuts: where each starts, the place of the cut, the way the skin faces there,
    and whether the edge runs out of the shape."""
    n = values.shape[axis]
    a, b = np.take(values, range(n - 1), axis), np.take(values, range(1, n), axis)
    start = np.argwhere((a < 0) != (b < 0))
    way = cell * np.eye(3)[axis]
    near, far = np.zeros(len(start)), np.ones(len(start))
    below = a[tuple(start.T)] < 0
    for _ in range(12):
        half = (near + far) / 2
        inside = (field(base + cell * start + half[:, None] * way) < 0) == below
        near, far = np.where(inside, half, near), np.where(inside, far, half)
    place = base + cell * start + ((near + far) / 2)[:, None] * way
    lean = slope(field, place)
    return start, place, lean / np.maximum(np.linalg.norm(lean, axis=1, keepdims=True), 1e-9), below


def _fit(square, right, middle, floor, box):
    """The place in each cell nearest to all planes through its cuts; on the floor it moves on the level alone."""
    hold = 0.06 * np.eye(3)
    (lowest, level), (corner, cell) = floor, box
    square, right = square + hold, right + middle @ hold
    points = np.linalg.solve(square, right[..., None])[..., 0]
    flat = right[lowest, :2] - square[lowest, :2, 2] * level
    points[lowest, :2] = np.linalg.solve(square[lowest, :2, :2], flat[..., None])[..., 0]
    points[lowest, 2] = level
    return np.clip(points, corner - 0.1 * cell, corner + 1.1 * cell)


def beside(faces, rows):
    """For each point of a skin of faces with four corners, the mean of its neighbours' rows of numbers."""
    ends = np.concatenate([np.stack([faces, np.roll(faces, turn, axis=1)], -1).reshape(-1, 2) for turn in (1, -1)])
    count = np.bincount(ends[:, 0], minlength=len(rows))
    return np.stack([np.bincount(ends[:, 0], column[ends[:, 1]], len(rows)) for column in rows.T], -1) / np.maximum(count, 1)[:, None]


def open_ways(faces):
    """The edges of faces that have no neighbour, each running as its face does."""
    ways = {(int(a), int(b)) for f in faces for a, b in zip(f, np.roll(f, -1))}
    return [(a, b) for a, b in ways if (b, a) not in ways]


def without_pinches(faces, kept):
    """The kept faces of a closed skin, with the others round each point where two open edges would meet."""
    kept = kept.copy()
    for _ in range(20):
        starts, counts = np.unique([a for a, _ in open_ways(faces[kept])], return_counts=True)
        if (counts == 1).all():
            break
        kept |= np.isin(faces, starts[counts > 1]).any(1)
    return faces[kept]


def cut_at(points, normals, faces, levels):
    """Triangles parted at the given heights, so that a tone can change there. Gives lists of three places and three normals."""
    points = points.copy()
    for level in levels:  # a point almost on a level goes onto it, so that no sliver is cut off beside it
        points[np.abs(points[:, 2] - level) < SNAP, 2] = level
    found = [(points[ids], normals[ids]) for ids in faces]
    for level in levels:
        parted = []
        for places, ways in found:
            off = places[:, 2] - level
            if off.min() >= 0 or off.max() <= 0:
                parted.append((places, ways))
                continue
            for sign in (1, -1):
                ring = []
                for i in range(3):
                    j = (i + 1) % 3
                    if off[i] * sign >= 0:
                        ring.append((places[i], ways[i]))
                    if off[i] * off[j] < 0:
                        low, high = (i, j) if off[i] < off[j] else (j, i)  # the same sum from both sides of an edge
                        share = off[low] / (off[low] - off[high])
                        way = ways[low] + share * (ways[high] - ways[low])
                        ring.append((places[low] + share * (places[high] - places[low]), way / np.linalg.norm(way)))
                parted += [
                    (np.array([ring[0][0], ring[k][0], ring[k + 1][0]]), np.array([ring[0][1], ring[k][1], ring[k + 1][1]]))
                    for k in range(1, len(ring) - 1)
                ]
        found = parted
    return found


def turned_out(corner, ways):
    """The normals of a triangle's corners, none turned against the triangle itself."""
    flat = np.cross(corner[1] - corner[0], corner[2] - corner[0])
    flat /= max(np.linalg.norm(flat), 1e-12)
    turned = [way if way @ flat > 0.1 else way + (0.2 - way @ flat) * flat for way in ways]
    return [way / np.linalg.norm(way) for way in turned]


def loops(faces):
    """The open edges of a skin as closed loops of point numbers, each running as its faces do."""
    ways = sorted(open_ways(faces))
    after = dict(ways)
    if len(after) != len(ways):
        raise ValueError("two open edges of a skin meet in one point")
    found = []
    while after:
        start, line = next(iter(after)), []
        while start in after:
            line.append(start)
            start = after.pop(start)
        found.append(line)
    return found
