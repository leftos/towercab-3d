"""KJFK TWA Flight Center: the four shells as one closed shape, and the glass over the slots between them.

The heights come from flight_center_skin. The north half is cut into triangles once, seen from above; its mirror image is
the south half, so the two agree to the last digit. Underside and top share the triangles, and an upright face closes the edge.
"""

from itertools import pairwise

import numpy as np
from common.mesh import Solid, normalised
from kjfk import flight_center_forms as forms
from kjfk import flight_center_pictures as pictures
from kjfk.flight_center_skin import FOLD, GLASS_DOME, PEAK, PLATE_ROUND, SLIT_HALF, SLOT_HALF
from kjfk.flight_center_thin import thinned
from mathutils.geometry import delaunay_2d_cdt

STEP = 0.7  # metres between points along the edges and folds
BESIDE = (0, -0.15, 0.15, -0.3, 0.3, -0.5, 0.5)  # rows of points beside the valley behind an edge, where the skin bends most
THIN_UNDER = 0.020  # about how far the underside may move when points are taken out of it
BESIDE_UNDER = (0, -0.3, 0.3)
SLOPE_FROM = 1.75  # metres from the plate at which the rows of points on a slot's slope begin: nearer, plate and slope are one level sheet
SLOPE_SHARES, SLOPE_BEYOND = (1 / 3, 2 / 3, 1), 0.5  # rows on the slope, as shares of the way from the edge to the foot, and one beyond the foot
SLOPE_WIDEST = 4.5  # no slope's foot lies farther from its slot's middle line
SLOPE_LEAST, SLOPE_THIN = 0.35, 0.10  # where the notch leaves less slope than this it has no rows, and the same beside the plate
CELL, CELL_UNDER = 1.0, 1.4  # metres between points on the open skin (brief: cells of about 1.2 m)
PLATE_CELL = 0.4  # and where they round down to the plate
TRUE, TRUE_UNDER = 0.045, 0.04  # a cell whose middle lies farther off the surface is parted (brief: 0.06), and the same underneath
ROW_GAP, PART_GAP = 0.13, 0.10  # the least distance between points of the rows, and round the middle of a parted cell; on the skin 0.6 of a cell
GLASS_DEEP = 0.40, 0.65  # how far the glass strip's body reaches down at its edges and in its middle: no level face (chosen)
END_HIGH, END_RISES = 0.15, 2.0  # its end at a front notch is a thin cap, and over so many metres its body thins to it (M, April 2023; review)
GLASS_LAPS = 0.04  # how far the strip runs on over the plate, and stops short of the rim (chosen)


def within(points, ring):
    """Which points lie inside a ring, both seen from above."""
    x, y = points[:, :1], points[:, 1:]
    a, b = ring, np.roll(ring, -1, axis=0)
    crosses = (a[:, 1] > y) != (b[:, 1] > y)
    run = np.where(b[:, 1] == a[:, 1], 1, b[:, 1] - a[:, 1])
    return (crosses & (x < a[:, 0] + (y - a[:, 1]) * (b[:, 0] - a[:, 0]) / run)).sum(1) % 2 == 1


def gap_to(points, ring):
    """How far each point is from a closed ring."""
    a, way = ring, np.roll(ring, -1, axis=0) - ring
    share = np.clip(((points[:, None] - a) * way).sum(-1) / np.maximum((way**2).sum(-1), 1e-12), 0, 1)
    return np.linalg.norm(points[:, None] - (a + share[..., None] * way), axis=-1).min(1)


def valley_rows(roof, line, beside):
    """Points behind one edge: in the valley, beside it, and between it and the edge. beside is how far off the valley its rows lie."""
    way = normalised(np.gradient(line, axis=0))
    into = np.column_stack([-way[:, 1], way[:, 0]])  # the outline runs anticlockwise, so its left is inside
    depths = np.arange(0.2, 6.0, 0.01)
    found = []
    for q, n in zip(line, into):
        path = q + depths[:, None] * n
        path[:, 1] = np.maximum(path[:, 1], 0)
        heights = roof.heights(path)[0]
        rises = np.flatnonzero(np.diff(heights) > 0)
        if not len(rises) or rises[0] == 0:
            continue
        valley = depths[rises[0]]
        ramp = max(valley + min(beside), 0)
        rows = [valley + b for b in beside] + list(np.linspace(0, ramp, max(2, int(np.ceil(ramp / CELL)) + 1))[1:-1])
        found += [q + d * n for d in rows if d > ROW_GAP]
    return found


def slope_rows(roof, lines, ring):
    """The four slopes beside the slots, each as rows of points that run along it from the plate to the notch, all rows at the same distances
    from the plate, as the edge has them. The third row is the slope's foot."""
    found = []
    front, rear = roof.front_slot, roof.rear_slot
    for number, slot, shell in ((1, rear, "rear"), (3, rear, "side"), (6, front, "side"), (8, front, "front")):
        edge = lines[number][1]
        along = np.sort((edge - slot.start) @ slot.way)
        along = along[along > SLOPE_FROM]
        foot = roof.slope_foot(slot, shell, along)
        sign = -1 if shell == "side" else 1
        fine = np.arange(20.0, along[-1], 0.02)
        turns = fine[roof.slope_foot(slot, shell, fine).argmax()]  # there the foot meets the rim's lip: the point nearest to it goes onto it
        nearest = np.abs(along - turns).argmin()
        at_foot = along.copy()
        at_foot[nearest] = turns
        foot[nearest] = roof.slope_foot(slot, shell, [turns])[0]
        open_ = foot - SLIT_HALF > np.where(along < along[-1] / 2, SLOPE_THIN, SLOPE_LEAST)
        rows = [slot.at(at_foot if share == 1 else along, sign * (SLIT_HALF + share * (foot - SLIT_HALF)))[open_] for share in SLOPE_SHARES]
        beyond = slot.at(at_foot, sign * (foot + SLOPE_BEYOND))[open_]
        found.append([*rows, beyond[within(beyond, ring) & (gap_to(beyond, ring) > SLOPE_LEAST - 0.1)]])
    return found


def fold_rows(roof):
    """Points along the rounded folds: on the side shell's, and beside the one on the axis, whose own points are on the edge."""
    ridge, beside = roof.ridge, np.array([-roof.ridge[1], roof.ridge[0]])
    side = [s * ridge + t * beside for s in np.arange(3, np.linalg.norm(PEAK), STEP) for t in (0, -FOLD / 2, FOLD / 2, -FOLD, FOLD)]
    return side + [(u, v) for u in np.arange(-41, 27, STEP) for v in (FOLD / 2, FOLD)]


def cut(points, border, ring):
    """Triangles between points that keep the border's lines; those outside the ring are left out."""
    flat, _, faces, *_ = delaunay_2d_cdt([tuple(p) for p in points], border, [], 0, 1e-6)
    if len(flat) != len(points):
        raise ValueError(f"the plan's {len(points)} points became {len(flat)}: two lines of it cross or touch")
    faces = np.array([f for f in faces if len(f) == 3])
    return faces[within(points[faces].mean(1), ring)]


def edge_ring(roof):
    """The north half's edge from above: its points, and for each the kind and the number of the line that starts there."""
    lines = roof.outline(STEP)
    spout, rear = lines[-1][1][-1], lines[0][1][0]
    spout[1] = rear[1] = 0.0
    lines.append(("axis", np.linspace(spout, rear, int(np.ceil((rear[0] - spout[0]) / STEP)) + 1)))
    return lines, np.vstack([line[:-1] for _, line in lines]), [(kind, k) for k, (kind, line) in enumerate(lines) for _ in line[:-1]]


def half_plan(roof, layer):
    """The north half seen from above: points, the edge's first, triangles, and which points lie on the feet of the slopes beside the slots.
    layer is 0 for the top and 1 for the underside."""
    lines, ring, _ = edge_ring(roof)
    beside, cell = ((BESIDE, CELL), (BESIDE_UNDER, CELL_UNDER))[layer]
    slopes = [] if layer else slope_rows(roof, lines, ring)
    rows = [p for kind, line in lines if kind in (("rim", "slot") if layer else ("rim",)) for p in valley_rows(roof, line, beside)] + fold_rows(roof)
    taken = [np.vstack([slope[2], slope[3][::-1]]) for slope in slopes] + [np.vstack([slope[0], slope[2][::-1]]) for slope in slopes]
    low, high = ring.min(0), ring.max(0)
    grid = [
        (x + (k % 2) * cell / 2, y) for k, y in enumerate(np.arange(low[1], high[1], cell * np.sqrt(3) / 2)) for x in np.arange(low[0], high[0], cell)
    ]
    kept = list(ring)
    n = len(ring)
    border = [(i, (i + 1) % n) for i in range(n)]
    feet = []
    for number, row in ((number, row) for slope in slopes for number, row in enumerate(slope)):
        feet += range(len(kept), len(kept) + len(row)) if number == len(SLOPE_SHARES) - 1 else []
        border += [(len(kept) + i, len(kept) + i + 1) for i in range(len(row) - 1)]
        kept += list(row)

    def add(points, gap, bands=taken):
        points = np.array(points)
        points = points[within(points, ring)]
        for band in bands:  # the slopes beside the slots have their own rows
            points = points[~within(points, band)]
        for p in points[gap_to(points, ring) > gap]:
            if (np.linalg.norm(np.array(kept) - p, axis=1) > gap).all():
                kept.append(p)

    add(rows, ROW_GAP)
    if not layer:  # where the four shells round down to the level plate
        near = np.stack(np.meshgrid(np.arange(-3.6, 5.6, PLATE_CELL), np.arange(0.2, 3.8, PLATE_CELL)), -1).reshape(-1, 2)
        add(near[roof.off_plate(near) < PLATE_ROUND + 0.4], 0.6 * PLATE_CELL)
    add(grid, 0.6 * cell)
    for _ in range(8):
        points, before = np.array(kept), len(kept)
        faces = cut(points, border, ring)
        middles = points[faces].mean(1)
        off = np.abs(roof.heights(middles)[layer] - roof.heights(points)[layer][faces].mean(1))
        most = TRUE_UNDER if layer else TRUE
        if (off > most).any():
            add(middles[off > most], PART_GAP, ())
        if len(kept) == before:
            break
    return points, faces, feet


def foot_shading(roof, plan, feet, leans):
    """At the foot of a slope the shading half-way between slope and skin, so that the line runs evenly though the fold there is narrow."""
    leans = leans.copy()
    for slot in (roof.front_slot, roof.rear_slot):
        near = np.array([i for i in feet if np.abs(slot.across(plan[i : i + 1]))[0] < SLOPE_WIDEST and (plan[i] - slot.start) @ slot.way > 0], int)
        shifts = 0.2 * np.sign(slot.across(plan[near]))[:, None] * slot.narrow
        leans[near] = normalised(roof.normals(plan[near] - shifts)[0] + roof.normals(plan[near] + shifts)[0])
    return leans


def build_roof(roof):
    """The shells with their centre plate, one closed shape."""
    solid = Solid("shells")
    for layer, material, up in ((0, "shell_white", 1), (1, "lit_plaster", -1)):
        plan, faces, feet = half_plan(roof, layer)
        heights, leans = roof.heights(plan)[layer], roof.normals(plan)[layer]
        if feet:
            leans = foot_shading(roof, plan, feet, leans)
        turned = np.cross(plan[faces[:, 1]] - plan[faces[:, 0]], plan[faces[:, 2]] - plan[faces[:, 0]]) * up < 0
        faces[turned] = faces[turned][:, ::-1]
        if layer:
            most = np.where(np.arange(len(plan)) < len(edge_ring(roof)[1]), 0, THIN_UNDER)
            faces = thinned(np.column_stack([plan, heights]), leans, faces, most, np.zeros(len(plan), bool))
        for side in (1, -1):
            points, normals = np.column_stack([plan * [1, side], heights]), leans * [1, side, 1]
            for face in faces if side == 1 else faces[:, ::-1]:
                solid.face(points[face], material, None, forms.turned_out(points[face], normals[face]))
    build_edge(solid, roof)
    return solid


def build_edge(solid, roof):
    """The upright face all round the shells and down the sides of the slots."""
    _, ring, kinds = edge_ring(roof)
    top, under = roof.heights(ring)
    n = len(ring)
    way = normalised(np.roll(ring, -1, axis=0) - ring)
    outward = np.column_stack([way[:, 1], -way[:, 0], np.zeros(n)])
    for a, line in enumerate(kinds):
        if line[0] == "axis":
            continue
        b = (a + 1) % n
        # Smooth along one line of the edge, sharp where two lines meet.
        before = outward[a] + (outward[a - 1] if kinds[a - 1] == line else 0)
        after = outward[a] + (outward[b] if kinds[b] == line else 0)
        for side in (1, -1):
            low, high = (np.column_stack([ring * [1, side], h]) for h in (under, top))
            normals = [normalised(v) * [1, side, 1] for v in (before, after, after, before)]
            corners = [low[a], low[b], high[b], high[a]]
            solid.face(corners, "shell_white", None, normals, facing=outward[a] * [1, side, 1])


LAST_PIECE = 0.15  # metres: the least length of the glass's last piece, whose end is slanted


def build_glass(roof, slot, ends, side, open_notch):
    """The glass strip over one slot. ends is where the rim cuts its narrow and its other edge; side is 1 north, -1 south. At an open notch it
    ends in a thin pale cap; else its end is a full upright face, with pier and tube behind it."""
    solid = Solid("skylight")
    across = SLOT_HALF * np.array([1, 0.5, 0, -0.5, -1])
    narrow, other = ((p - slot.start) @ slot.way - GLASS_LAPS for p in ends)
    last = (narrow + other) / 2 + (narrow - other) / 2 * across / SLOT_HALF
    first = slot.first - GLASS_LAPS
    half_bay = pictures.BAY / 2  # the glass picture holds half a bay, from a bar to the middle: it is laid there and back, from row to row
    rows = first + half_bay * np.arange(int((last.min() - first - LAST_PIECE) / half_bay) + 1)
    along, count = np.vstack([np.tile(rows[:, None], len(across)), last]), len(rows) + 1
    bay = (np.arange(count) % 2)[:, None] + np.zeros_like(along)
    bay[-1] = bay[-2] + (bay[-1] - bay[-2]) * np.clip((last - rows[-1]) / half_bay, 0, 1)
    picture = np.stack(pictures.spot(pictures.SKYLIGHT, bay, np.linspace(0, 1, len(across)) + np.zeros_like(along)), axis=2)
    place = slot.at(along, np.broadcast_to(across, along.shape)) * [1, side]
    middle = slot.glass(along)
    top = np.dstack([place, middle - GLASS_DOME * (across / SLOT_HALF) ** 2])
    shallow, deep = GLASS_DEEP
    foot = np.dstack([place, middle - deep + (deep - shallow) * np.abs(across) / SLOT_HALF])
    if open_notch:
        thin = np.clip(1 - (along[-1] - along) / END_RISES, 0, 1)
        foot[..., 2] += thin * (top[..., 2] - END_HIGH - foot[..., 2])
    else:
        foot[-1, :, 2] = middle[-1] - deep
    down = np.gradient(top, axis=0)
    beside = np.gradient(top, axis=1)
    normal = normalised(np.cross(down, beside))
    normal *= np.sign(normal[..., 2:])
    for k in range(count - 1):
        for i in range(len(across) - 1):
            ids = [(k, i), (k, i + 1), (k + 1, i + 1), (k + 1, i)]
            solid.face([top[c] for c in ids], "skylight", [picture[c] for c in ids], [normal[c] for c in ids], facing=(0, 0, 1))
            solid.face([foot[c] for c in ids], "skylight", facing=(0, 0, -1))
        for i, sign in ((0, 1), (-1, -1)):
            out = np.append(sign * slot.narrow * [1, side], 0)
            solid.face([foot[k, i], foot[k + 1, i], top[k + 1, i], top[k, i]], "skylight", facing=out)
    for k, sign in ((0, -1), (-1, 1)):
        out = np.append(sign * slot.way * [1, side], 0)
        for i, j in pairwise(range(len(across))):
            solid.face([foot[k, i], foot[k, j], top[k, j], top[k, i]], "plaster" if open_notch and k else "skylight", facing=out)
    return solid


def build(roof):
    """The shells and the four glass strips."""
    lines = [line for _, line in roof.outline(STEP)]
    # The outline goes round the rear slot from its narrow edge to its other one, and round the front slot the other way.
    slots = [(roof.rear_slot, (lines[1][0], lines[3][-1])), (roof.front_slot, (lines[8][-1], lines[6][0]))]
    return [build_roof(roof), *(build_glass(roof, slot, ends, side, slot is roof.front_slot) for slot, ends in slots for side in (1, -1))]
