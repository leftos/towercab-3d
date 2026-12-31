"""The shaft of the KJFK control tower with everything on it: bulge, ramp floor, rear block and cab."""

import math
from itertools import pairwise

import numpy as np

from common.mesh import Solid, ball, normalised
from kjfk.tower_shapes import boxed, fill, frame_of, level_cuts, picture_uv, post, rail, square, stick
from kjfk.tower_sizes import (
    BAND_PROUD,
    BAR_BEHIND,
    BAR_DEEP,
    BAR_PROUD,
    BAR_WIDE,
    BOWL_ROWS,
    BULGE,
    BULGE_RAIL,
    BULGE_STOP,
    CEILING,
    CEILING_IN,
    CEILING_RISE,
    CORNER_BAR,
    CORNERS,
    COURSE,
    EAVE,
    EAVE_DROP,
    EAVE_IN,
    FASCIA_JOINT,
    FOOT,
    FRONT_PANES,
    GLAZED,
    HEAD,
    LAMP_APART,
    LAMP_POST,
    LAMP_SIZE,
    LAMP_U,
    LAMP_V,
    LAMP_Z,
    LIT_BULGE,
    LIT_RAMP,
    MIDDLE_BAR,
    OVER_BEHIND,
    PAIR,
    PAIR_APART,
    PANEL_METRES,
    POST_LEG,
    RADOME,
    RADOME_SIDES,
    RAIL_BACK,
    RAMP,
    RAMP_STOP,
    REAR_BANDS,
    REAR_BOX,
    REAR_CELL_HALF,
    REAR_CELLS,
    REAR_END_JOINT,
    REAR_FOOT,
    REAR_HALF,
    REAR_JOINT,
    REAR_LOUVRE,
    REAR_STEP,
    REAR_TOP,
    REAR_WHIP_TOP,
    REAR_WHIPS,
    RING_BAND,
    RING_FOOT,
    RING_TOP,
    SHAFT,
    SIDE_PANES,
    SIDE_RADIUS,
    SINGLE,
    SKIRT,
    TAIL,
    UNDER_JOINT,
    WHIP,
    WHIPS,
)


# ================================================================ shaft
def concrete(z, along):
    """The look of the shaft at a height: which stretch of its tile. along(p) runs from -5.08 to 5.08 across the side.

    Up to the bulge's foot the tile repeats with the courses. Above, only the single joint shows, so the stretch between two pairs is used, there
    and back.
    """
    line = 1.5 - PAIR_APART / 2 / COURSE  # the lower joint of a pair, in the second repeat of the tile
    pieces = (
        (BULGE[0][0][0], lambda h: (h - PAIR) / COURSE + 0.5), (78.3, lambda h: 1.32 - 0.70 * (h - 74.2) / 3.75),
        (81.9, lambda h: 0.62 + 0.77 * (h - 78.6) / 2.95), (85.5, lambda h: 0.62 + 0.77 * (h - 82.2) / 3.0),
        (SINGLE, lambda h: line - (SINGLE - h) / COURSE), (99, lambda h: line - (h - SINGLE) / COURSE),
    )  # fmt: skip
    up = next(f for top, f in pieces if z < top)
    return "shaft", lambda p: (along(p) / (2 * SHAFT) + 0.5, up(p[1])), 1.0


def notch(floor, stop):
    """Where a glazed floor meets a side of the shaft, from its lower front corner to its upper one: u and height."""
    line = [(SHAFT, floor[0][0][0])]
    for k, (foot, top) in enumerate(floor):
        line += [(stop, foot[0])] if k else []
        line += [(foot[4], foot[0]), (top[4], top[0])]
        line += [(stop, top[0])] if k < len(floor) - 1 else [(SHAFT, top[0])]
    return line


def build_shaft(solid):
    """The four sides, with nothing where a floor or the rear block is joined on."""
    top, floors = FOOT[0], (RAMP, BULGE)
    rear_edge = [z for band in REAR_BANDS for z in band]
    outline = [(-SHAFT, SKIRT), (SHAFT, SKIRT), *notch(RAMP, RAMP_STOP), *notch(BULGE, BULGE_STOP), (SHAFT, top), (-SHAFT, top)]
    outline += [(-SHAFT, z) for z in (SINGLE, *rear_edge[::-1], BULGE[0][0][0])]
    fins = [((-SHAFT, own), (level[4], level[0])) for band, own_band in zip(BULGE[1:], REAR_BANDS) for level, own in zip(band, own_band)]
    cuts = [((-SHAFT, SINGLE), (SHAFT, SINGLE)), ((-SHAFT, BULGE[0][0][0]), (BULGE[0][0][4], BULGE[0][0][0])), *fins]

    def side_look(p):
        for low, high in zip(fins[::2], fins[1::2]):
            at = [a[1] + (b[1] - a[1]) * (p[0] - a[0]) / (b[0] - a[0]) for a, b in (low, high)]
            if at[0] < p[1] < at[1]:
                return "pale", None, 1.0
        return concrete(p[1], lambda q: q[0])

    for sign in (1, -1):
        fill(solid, lambda p, s=sign: (p[0], s * SHAFT, p[1]), outline, cuts, side_look, (0, sign, 0))
    row = lambda z: level_cuts(-SHAFT, SHAFT, (z,))
    ends = [(1, SKIRT, floors[0][0][0][0], []), (1, floors[0][-1][1][0], BULGE[0][0][0], []), (1, BULGE[-1][1][0], top, row(SINGLE))]
    ends += [(-1, SKIRT, REAR_FOOT[0], row(BULGE[0][0][0])), (-1, REAR_TOP[0], top, row(SINGLE))]
    for sign, low, high, rows in ends:
        ring = [(-SHAFT, low), (SHAFT, low), (SHAFT, high), (-SHAFT, high)]
        fill(solid, lambda p, s=sign: (s * SHAFT, p[0], p[1]), ring, rows, lambda p: concrete(p[1], lambda q: q[0]), (sign, 0, 0))
    solid.face(square(0, 0, SHAFT, SKIRT)[::-1], "shaft")


# ================================================================ bulge and ramp floor
def side_arc(level):
    """The arc from a level's corner back to the shaft, on the v positive side: its centre."""
    corner, end = np.array(level[2:4]), np.array([level[4], SHAFT])
    chord = end - corner
    out = normalised([chord[1], -chord[0]])
    out = out if out[1] > 0 else -out
    return (corner + end) / 2 - out * math.sqrt(SIDE_RADIUS**2 - chord @ chord / 4)


def level_line(level, stop, back=0.0):
    """The outline of a level from the shaft's v negative side round the front to its v positive side, moved in by back.

    Returns the points, and for each the outward direction of the piece before it and of the piece after it.
    """
    _, f, cu, cv, end = level
    centre = (cu**2 + cv**2 - f**2) / (2 * (cu - f))
    half = math.atan2(cv, cu - centre)
    front = [np.array([math.cos(t), math.sin(t)]) for t in np.linspace(-half, half, FRONT_PANES + 1)]
    front = [((centre, 0) + (f - centre - back) * n, n) for n in front]
    middle, radius = side_arc(level), SIDE_RADIUS - back
    turn = lambda u, r=radius: math.acos((u - middle[0]) / r)
    turns = [*np.linspace(turn(cu, SIDE_RADIUS), turn(stop), SIDE_PANES + 1), *np.linspace(turn(stop), turn(end, SIDE_RADIUS), TAIL + 1)[1:]]
    side = [np.array([math.cos(t), math.sin(t)]) for t in turns]
    side = [(middle + radius * n, n) for n in side]
    one, two = front[-1][1], side[0][1]
    side[0] = (np.array([cu, cv]) - back * (one + two) / (1 + one @ two), two)  # the corner moves in along its mitre
    flip = np.array([1, -1])
    points = [p * flip for p, _ in side[::-1]] + [p for p, _ in front[1:-1]] + [p for p, _ in side]
    after = [n * flip for _, n in side[:0:-1]] + [n for _, n in front[:-1]] + [n for _, n in side]
    before = [n * flip for _, n in side[::-1]] + [n for _, n in front[1:]] + [n for _, n in side[1:]]
    return points, before, after


def leaning(way, rise):
    """The normal of a skin that runs level across way and climbs along rise."""
    return normalised(np.cross([-way[1], way[0], 0], rise))


def ruled(solid, low, high, key, uv, smooth):
    """The skin between two levels, each (height, level_line), for the pieces in uv: piece to its picture's across and place."""
    (z0, (p, _, after)), (z1, (q, before, _)) = low, high
    for i, spread in uv.items():
        corner = [np.append(p[i], z0), np.append(p[i + 1], z0), np.append(q[i + 1], z1), np.append(q[i], z1)]
        ways = (after[i], before[i + 1])
        rises = (corner[3] - corner[0], corner[2] - corner[1])
        bent = [leaning(ways[k], rises[k]) for k in (0, 1, 1, 0)] if smooth else None
        solid.face(corner, key, spread, bent)


def band_faces(solid, floor, k, stop, broken):
    """One pale band: its skin, and its level top and underside out to the glass, or all across for the deck and the lowest underside."""
    lowest, highest = k == 0, k == len(floor) - 1
    lines = [level_line(level, stop) for level in floor[k]]
    glass = [level_line(level, stop, BAND_PROUD)[0] for level in floor[k]]
    pieces = range(*GLAZED) if broken == "fins" else range(len(lines[0][0]) - 1)
    ruled(
        solid,
        *((level[0], line) for level, line in zip(floor[k], lines)),
        "pale",
        {i: [(0, 0.5), (1, 0.5), (1, 0.5), (0, 0.5)] for i in pieces},
        True,
    )
    for level, (outer, _, _), inner, up, whole in zip(floor[k], lines, glass, (False, True), (lowest, highest)):
        z, key = level[0], "matt" if up else "rear"
        joints = lambda p: (p[0] / UNDER_JOINT + 0.5, p[1] / UNDER_JOINT + 0.5)
        if whole:
            sag = lambda x, y, z=z: z - (4.2 * min(1, max(0, (level[1] - x) / (level[1] - SHAFT))) if broken == "slope" and k == 0 and not up else 0)
            solid.flat([*outer, (SHAFT, SHAFT), (SHAFT, -SHAFT)], sag, key, up=up, uv=None if up else joints)
            continue
        for i in range(*GLAZED):
            corner = [np.append(p, z) for p in (outer[i], outer[i + 1], inner[i + 1], inner[i])]
            solid.face(corner, key, facing=(0, 0, 1 if up else -1))
        if broken != "fins":
            for part, g, side in ((outer[: TAIL + 1], inner[GLAZED[0]], -1), (outer[GLAZED[1] :], inner[GLAZED[1]], 1)):
                inward = [(stop, side * SHAFT), g] if side > 0 else [g, (stop, side * SHAFT)]
                solid.flat([*part, *inward], lambda x, y, z=z: z, key, up=up)


def upright_bar(low, high, way, z, aside=0.0):
    """A bar on the glass between two bands. way is the glass's outward direction there; aside moves the bar along the glass, to the left of way."""
    across, out = np.array([-way[1], way[0]]) * BAR_WIDE / 2, BAND_PROUD - 0.01
    ring = lambda p, height: [
        np.append(p + (a + 2 * aside / BAR_WIDE) * across + d * way, height)
        for a, d in ((-1, out), (1, out), (1, out - BAR_DEEP), (-1, out - BAR_DEEP))
    ]
    return stick("glass bar", ring(low, z[0] - 0.01), ring(high, z[1] + 0.01), "pale", (BAR_DEEP, BAR_DEEP))


def corner_post(lines, i, z):
    """The post at a sharp corner, with one leg along each glass."""
    rings = []
    for (points, before, after), height in zip(lines, (z[0] - 0.01, z[1] + 0.01)):
        one, two, p, out = before[i], after[i], points[i], BAND_PROUD - 0.01
        tip = p + out * (one + two) / (1 + one @ two)
        legs = [np.array([one[1], -one[0]]) * POST_LEG, np.array([-two[1], two[0]]) * POST_LEG]
        rings.append([np.append(q, height) for q in (tip + legs[0], tip, tip + legs[1], tip + legs[1] - 0.12 * two, tip + legs[0] - 0.12 * one)])
    return stick("corner post", *rings, "pale", (0.12, 0.12))


def build_storey(solid, lower, upper, stop, picture_of, flipped=False):
    """The glass between two bands, and the dark walls that lead from its ends to the shaft. Returns its bars."""
    levels = (lower[1], upper[0])
    z, lines = [level[0] for level in levels], [level_line(level, stop, BAND_PROUD) for level in levels]
    corners = ((0, 0), (1, 0), (1, 1), (0, 1))
    ruled(solid, *zip(z, lines), "bulge", {i: [picture_uv(picture_of(i), *c) for c in corners] for i in range(*GLAZED)}, False)
    for i, side in ((GLAZED[0], -1), (GLAZED[1], 1)):
        ends = [line[0][i][1] for line in lines]
        corner = [(stop, side * SHAFT, z[0]), (stop, ends[0], z[0]), (stop, ends[1], z[1]), (stop, side * SHAFT, z[1])]
        solid.face(corner, "bulge", facing=(-1, 0, 0))
    places = [i for i in range(GLAZED[0] + 1, GLAZED[1]) if i not in CORNERS]
    bars = [upright_bar(lines[0][0][i], lines[1][0][i], lines[0][2][i], z) for i in places]
    # The photo of 2012 shows a last bar where the glass ends; it stands 0.02 m in from the dark wall behind it.
    bars += [
        upright_bar(lines[0][0][i], lines[1][0][i], lines[0][k][i], z, side * (0.02 + BAR_WIDE / 2)) for i, k, side in zip(GLAZED, (2, 1), (1, -1))
    ]
    return bars + [corner_post(lines, i, z) for i in CORNERS]


def build_floor(solid, floor, stop, top_of_rail, picture_of, broken):
    """A glazed floor of the shaft: bands, glass and undersides on the one closed shape. Returns its bars and its rail."""
    loose = []
    for k in range(len(floor)):
        band_faces(solid, floor, k, stop, broken)
        if k:
            loose += build_storey(solid, floor[k - 1], floor[k], stop, lambda i, k=k: picture_of(k, i))
    deck = floor[-1][1]
    points = level_line(deck, stop, RAIL_BACK)[0]
    clear = [i for i, p in enumerate(points) if GLAZED[0] <= i <= GLAZED[1] or abs(p[1]) > SHAFT + 0.3]
    path, middle = [points[i] for i in clear], side_arc(deck)
    end = middle[0] - math.sqrt((SIDE_RADIUS - RAIL_BACK) ** 2 - (SHAFT - 0.03 - middle[1]) ** 2)
    path = [(end, -SHAFT + 0.03), *path, (end, SHAFT - 0.03)]
    # A post at every joint of the panes, and at every second piece over the fins.
    posts = [points[i] for i in clear if GLAZED[0] <= i <= GLAZED[1] or (i - CORNERS[0]) % 2 == 0]
    return loose + rail("deck rail", path, top_of_rail, posts, deck[0])


def bulge_picture(storey, i):
    return "pane lit" if storey == 2 and i in LIT_BULGE else f"pane {'abacbcab'[(5 * i + 3 * storey) % 8]}"


def ramp_picture(_, i):
    return "pane ramp" if i in LIT_RAMP else f"pane {'abacbcab'[(3 * i) % 8]}"


# ================================================================ rear block
def rear_at(z):
    return REAR_FOOT[1] + (REAR_TOP[1] - REAR_FOOT[1]) * (z - REAR_FOOT[0]) / (REAR_TOP[0] - REAR_FOOT[0])


def build_rear(solid):
    """The blank block behind the shaft. Returns what stands on its deck."""
    rows = [z for band in REAR_BANDS for z in band]
    paint = lambda z: "pale" if any(low < z < high for low, high in REAR_BANDS) else "rear"
    joints = lambda p: ((p[0] - REAR_JOINT) / (REAR_STEP if p[0] > REAR_JOINT - 1e-6 else 2.4), 0.5)
    ring = [(-SHAFT, z) for z in rows] + [(rear_at(z), z) for z in rows[::-1]]
    cuts = [((-SHAFT, z), (rear_at(z), z)) for z in rows[1:-1]] + [((REAR_JOINT, rows[0]), (REAR_JOINT, rows[-1]))]
    for sign in (1, -1):
        fill(solid, lambda p, s=sign: (p[0], s * REAR_HALF, p[1]), ring, cuts, lambda p: (paint(p[1]), joints, 1.0), (0, sign, 0))
        for low, high in pairwise(rows):  # the step from the block's side to the shaft's
            corner = [(-SHAFT, sign * SHAFT, low), (-SHAFT, sign * REAR_HALF, low), (-SHAFT, sign * REAR_HALF, high), (-SHAFT, sign * SHAFT, high)]
            solid.face(corner, paint((low + high) / 2), facing=(1, 0, 0))
    ring = [(-REAR_HALF, rows[0]), (REAR_HALF, rows[0]), (REAR_HALF, rows[-1]), (-REAR_HALF, rows[-1])]
    cuts = level_cuts(-REAR_HALF, REAR_HALF, rows[1:-1])
    fill(solid, lambda p: (rear_at(p[1]), p[0], p[1]), ring, cuts, lambda p: (paint(p[1]), lambda q: (q[0] / REAR_END_JOINT, 0.5), 1.0), (-1, 0, 0))
    plan = lambda u: [(u, -REAR_HALF), (REAR_JOINT, -REAR_HALF), (-SHAFT, -REAR_HALF), (-SHAFT, -SHAFT), (-SHAFT, SHAFT), (-SHAFT, REAR_HALF),
                      (REAR_JOINT, REAR_HALF), (u, REAR_HALF)]  # fmt: skip
    cells = [frame_of(u, (-REAR_CELL_HALF, REAR_CELL_HALF)) for u in REAR_CELLS]
    on_deck = lambda p: ("dark" if abs(p[1]) < REAR_CELL_HALF and any(a < p[0] < b for a, b in REAR_CELLS) else "matt", None, 1.0)
    fill(solid, lambda p: (*p, REAR_TOP[0]), plan(REAR_TOP[1]), sum(cells, []), on_deck, (0, 0, 1))
    outer, inner, half = REAR_LOUVRE
    slats = lambda p: picture_uv("under", (p[1] + half) / (2 * half), (p[0] - outer) / (inner - outer))
    below = lambda p: ("dark", slats, 1.0) if outer < p[0] < inner and abs(p[1]) < half else ("rear", lambda q: (q[0] / 1.9, q[1] / 1.9 + 0.5), 1.0)
    fill(solid, lambda p: (*p, REAR_FOOT[0]), plan(REAR_FOOT[1]), frame_of((outer, inner), (-half, half)), below, (0, 0, -1))
    side, back = REAR_HALF - RAIL_BACK, REAR_TOP[1] + RAIL_BACK
    path = [(-SHAFT + 0.03, -side), (back, -side), (back, side), (-SHAFT + 0.03, side)]
    posts = [(back, y) for y in (-side, 0, side)] + [(u, s * side) for u in (-13.27, -9.61, -6.3) for s in (1, -1)]
    loose = rail("rear rail", path, BULGE_RAIL, posts, REAR_TOP[0])
    loose += [post("rear whip", u, s * v, WHIP, REAR_TOP[0], REAR_WHIP_TOP, "dark") for u, v in REAR_WHIPS for s in (1, -1)]
    u, v, middle, long, wide, high = REAR_BOX
    loose.append(post("box post", u, v, 0.08, REAR_TOP[0], middle - high / 2, tip=0.1))
    return [
        *loose,
        boxed(
            "box on the rear deck",
            (u - long / 2, u + long / 2),
            (v - wide / 2, v + wide / 2),
            middle - high / 2,
            middle + high / 2,
            "dark:steel",
            "dark:steel",
        ),
    ]


# ================================================================ cab
def eight(level):
    """The eight corners of a level, anticlockwise from above: side 0 is the main one towards +X, side 1 the corner one after it."""
    z, a, c = level
    return [np.array([x, y, z], float) for x, y in ((a, -c), (a, c), (c, a), (-c, a), (-a, c), (-a, -c), (-c, -a), (c, -a))]


def moved_in(level, by, z):
    """A level's eight sides moved in by the same distance."""
    return z, level[1] - by, level[2] - by * (math.sqrt(2) - 1)


def strip_ends(p, q):
    """The two places beside the middle of a side between which its joint lies."""
    way = normalised(q - p) * FASCIA_JOINT
    return (p + q) / 2 - way, (p + q) / 2 + way


def build_cab(solid, broken):
    """Coping, glass, fascia, eave, roof deck, ring and radome."""
    foot, head, eave, inner = (eight(level) for level in (FOOT, HEAD, EAVE, EAVE_IN))
    solid.flat(square(0, 0, SHAFT, 0), lambda x, y: FOOT[0], "matt", holes=[foot])
    glass = lambda p: picture_uv("cab", 0.5, (p[2] - FOOT[0]) / (HEAD[0] - FOOT[0]))
    near = FASCIA_JOINT / PANEL_METRES
    for i in range(8):
        j = (i + 1) % 8
        low, high = [head[i], *strip_ends(head[i], head[j]), head[j]], [eave[i], *strip_ends(eave[i], eave[j]), eave[j]]
        pane = [foot[i], foot[j], *low[::-1]]
        solid.face(pane[::-1] if broken == "pane" and i == 2 else pane, "cab", [glass(p) for p in pane])
        for k, (a, b) in enumerate(pairwise((-0.45, -near, near, 0.45))):
            solid.face([low[k], low[k + 1], high[k + 1], high[k]], "fascia", [(a, 0.5), (b, 0.5), (b, 0.5), (a, 0.5)])
        solid.face([inner[i], *high, inner[j]], "matt")
    rings = [inner, *(eight(level) for level in (EAVE_DROP, RING_FOOT, RING_BAND, RING_TOP))]
    for (low, high), key in zip(pairwise(rings), ("fascia", "matt", "fascia", "pale")):
        for i in range(8):
            j = (i + 1) % 8
            solid.face([low[i], low[j], high[j], high[i]], key)
    build_radome(solid)


def build_radome(solid):
    """The white bowl and its low dome. Each quarter of the bowl shows the same picture, whose light is strongest opposite a pair of lamps."""
    turns = 2 * np.pi * np.arange(RADOME_SIDES + 1) / RADOME_SIDES
    round_at = lambda r, z: [np.array([r * math.cos(t), r * math.sin(t), z]) for t in turns]
    solid.flat(eight(RING_TOP), lambda x, y: RING_TOP[0], "matt", holes=[round_at(*RADOME[0])[:-1]])
    slopes = [normalised([z1 - z0, r0 - r1]) for (r0, z0), (r1, z1) in pairwise(RADOME)]
    at = lambda k, low, high: normalised(slopes[max(k - 1, low)] + slopes[min(k, high)])
    for k, (one, two) in enumerate(pairwise(RADOME)):
        low, high = (0, BOWL_ROWS - 1) if k < BOWL_ROWS else (BOWL_ROWS, len(slopes) - 1)
        lean = at(k, low, high), at(k + 1, low, high)
        first, last = round_at(*one), round_at(*two)
        up = [(z - RADOME[0][1]) / (RADOME[BOWL_ROWS][1] - RADOME[0][1]) for _, z in (one, two)]
        for i in range(RADOME_SIDES):
            normals = [
                np.array([n[0] * math.cos(t), n[0] * math.sin(t), n[1]])
                for n, t in zip((lean[0], lean[0], lean[1], lean[1]), turns[[i, i + 1, i + 1, i]])
            ]
            quarter = i * 4 // RADOME_SIDES
            part = [abs((quarter + 1) // 2 * 2 - t / (np.pi / 2)) for t in turns[[i, i + 1, i + 1, i]]]
            uvs = [picture_uv("bowl", a, h) for a, h in zip(part, (up[0], up[0], up[1], up[1]))] if k < BOWL_ROWS else None
            solid.face([first[i], first[i + 1], last[i + 1], last[i]], "radome", uvs, normals)


def build_ceiling():
    """The dark slab over the controller, its underside rising inward."""
    part = (CEILING - FOOT[0]) / (EAVE[0] - FOOT[0])
    wide = (CEILING, FOOT[1] + part * (EAVE[1] - FOOT[1]), FOOT[2] + part * (EAVE[2] - FOOT[2]))
    edge = moved_in(wide, CEILING_IN, CEILING)
    solid, low, high = Solid("ceiling"), eight(edge), eight((CEILING + 0.12, *edge[1:]))
    under, over = np.array([0, 0, CEILING + CEILING_RISE]), np.array([0, 0, CEILING + CEILING_RISE + 0.15])
    for i in range(8):
        j = (i + 1) % 8
        solid.face([low[i], low[j], high[j], high[i]], "dark")
        solid.face([low[j], low[i], under], "dark")
        solid.face([high[i], high[j], over], "dark")
    return solid


def build_mullions():
    """The 12 window posts. Behind the fascia a second, thinner piece carries each on to the ceiling's edge as the eye sees it, and an arm holds
    the ceiling."""
    foot, head, made = eight(FOOT), eight(HEAD), []
    ways = [normalised([*(foot[i] + foot[(i + 1) % 8])[:2], 0]) for i in range(8)]
    spots = [(foot[i], head[i], normalised(ways[i - 1] + ways[i]), CORNER_BAR) for i in range(8)]
    spots += [((foot[i] + foot[i + 1]) / 2, (head[i] + head[i + 1]) / 2, ways[i], MIDDLE_BAR) for i in (0, 2, 4, 6)]
    for low, high, way, wide in spots:
        climb = normalised(high - low)
        side = np.array([-way[1], way[0], 0])
        inward = -normalised([*(low + high)[:2], 0])  # straight towards the eye, so that both pieces stand in one line of sight
        out = normalised(np.cross(side, climb))
        at = lambda z: low + climb * (z - low[2]) / climb[2]
        ring = lambda z, half, near, far: [at(z) + a * half * side + d * out for a, d in ((-1, near), (1, near), (1, far), (-1, far))]
        made.append(stick("mullion", *(ring(z, wide / 2, BAR_PROUD, -BAR_BEHIND) for z in (FOOT[0] - 0.02, HEAD[0])), "dark"))
        behind = lambda z, far: [
            at(z) + far * inward + a * side - b * way
            for a, b in ((-wide / 2 + 0.02, 0), (wide / 2 - 0.02, 0), (wide / 2 - 0.02, 0.03), (-wide / 2 + 0.02, 0.03))
        ]
        over = (behind(z, OVER_BEHIND) for z in (HEAD[0] - 0.15, HEAD[0] + 0.45))
        made.append(stick("mullion over the glass", *over, "dark", (0.08, 0.08)))
        end = at(CEILING + 0.06) + OVER_BEHIND * inward
        loop = lambda p: [p + a * side + [0, 0, b] for a, b in ((0, -0.03), (0.03, 0), (0, 0.03), (-0.03, 0))]
        made.append(stick("ceiling arm", loop(end - 0.8 * way), loop(end), "dark"))
    return made


def onto_eave(u, v):
    """The nearest place on the eave's top for a whip that was read a little beside it (M, 0.3 m)."""
    place, middle = np.array([u, v]), (EAVE[1] + EAVE_IN[1]) / 2
    ways = [np.array([math.cos(t), math.sin(t)]) for t in np.pi / 4 * np.arange(8)]
    reach = [w @ place - (middle if k % 2 == 0 else (EAVE[1] + EAVE[2]) / math.sqrt(2) - 0.125) for k, w in enumerate(ways)]
    k = int(np.argmax(reach))
    return place if abs(reach[k]) < 0.125 - WHIP / 2 - 0.01 else place - reach[k] * ways[k]


def build_top():
    """Whips and lamps."""
    made = []
    for u, v, top, white in WHIPS:
        made.append(post("whip", *onto_eave(u, v), WHIP, EAVE[0], top, "radome" if white else "dark"))
    for u, v in ((a * LAMP_U, b * LAMP_V) for a in (1, -1) for b in (1, -1)):
        made.append(post("lamp post", u, v, LAMP_POST, RING_TOP[0], LAMP_Z))
        made.append(
            boxed(
                "lamp arm", (u - 0.03, u + 0.03), (v - LAMP_APART / 2, v + LAMP_APART / 2), LAMP_Z - 0.03, LAMP_Z + 0.03, "dark:steel", "dark:steel"
            )
        )
        made += [ball("lamp", (u, v + s * LAMP_APART / 2, LAMP_Z), LAMP_SIZE / 2, "lamp") for s in (1, -1)]
    return made
