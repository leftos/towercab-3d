"""KIAD old control tower: podium, hat, shaft, galleries, deck, cab, neck and ball as one closed shape, and the small things on it."""

import math
from itertools import pairwise

import numpy as np
from common.mesh import Solid, ball, normalised
from kiad.old_tower_faces import (
    FLAT_CONCRETE,
    PLAIN_PANEL,
    PLAIN_ROOF,
    SOFFIT,
    TAN_ROOF,
    Look,
    cap,
    climb,
    concrete,
    depth,
    glazing,
    ground_levels,
    level,
    line,
    needle,
    outline_of,
    paint_face,
    point,
    put_boxes,
    rectangle,
    ring,
    round_ring,
    split,
    spot,
    stone,
    walls,
    weave,
)
from kiad.old_tower_numbers import (
    AROUND,
    BALL,
    BALL_AT,
    BALL_ROWS,
    BAND_FOOT,
    BAND_TOP,
    CAB_FOOT,
    CAB_POST,
    CAB_TOP,
    CORE,
    DECK,
    EAST_U,
    EAST_V,
    FASCIA,
    FLOOD_LAMP,
    FLOOD_OFF,
    FLOOD_S,
    GAP_IN,
    GLASS_IN,
    GLASS_Z,
    HAT,
    HAT_EDGE,
    HAT_TOP,
    HEAD,
    INTO,
    LAMP_AT,
    LAMP_SIZE,
    LAMP_Z,
    LEDGE,
    LINK_END,
    LINK_FLOOR,
    LINK_FULL,
    LINK_TOP,
    LINK_U,
    LOUVRES_DECK,
    LOUVRES_LONG,
    LOUVRES_SHORT,
    LOWER,
    NECK,
    NECK_TOP,
    PANE_LOW,
    PITCH,
    PODIUM_HIGH,
    PODIUM_U,
    PODIUM_V,
    PODIUM_Z,
    POST_BEHIND,
    POST_PROUD,
    RISE,
    ROD_TOP,
    SHAFT,
    SHAFT_ROWS,
    SILL,
    STEM,
    STONE_FADE,
    STONE_SHADE,
    STRIP_U,
    STRIP_Z,
    UNDER,
    UPPER,
    WALL_IN,
    WHIP_TOP,
    WHIPS,
    WING_U,
)


def shaft_curve(broken):
    """The shaft's half size as a smooth curve through its measured points: height to half size, and how fast it changes.

    Heights every 0.1 m, the third differences kept small, the points met within 0.03 m.
    """
    z = np.arange(11.0, 35.11, 0.1)
    rows, wanted = [], []
    for h, half in SHAFT:
        rows.append(np.interp(z, [h - 0.1, h, h + 0.1], [0, 1, 0]))
        wanted.append(half)
    third = np.zeros((len(z) - 3, len(z)))
    for i in range(len(third)):
        third[i, i : i + 4] = (-1, 3, -3, 1)
    curve = np.linalg.lstsq(np.vstack([rows, 60 * third]), np.concatenate([wanted, np.zeros(len(third))]), rcond=None)[0]
    if broken == "straight":
        curve = np.full(len(z), 4.0)
    return (lambda h: float(np.interp(h, z, curve))), (lambda h: float(np.interp(h, z, np.gradient(curve, z))))


def weave_podium(solid, band):
    """The podium's walls, soffits and roof, up to the foot of the dark band and of the raised roof. band is the first one's outline."""
    corner, north = (EAST_U[0] + INTO, EAST_V[1] - INTO), WING_U - 0.03

    def plan(back):
        """The outline of a storey set back so far, without the corner that the east block fills. Below, a tongue runs into the wing."""
        u, south, end = PODIUM_U - back, PODIUM_V[0] + back, PODIUM_V[1] - back
        tongue = [(way * w, PODIUM_V[1]) for way, w in ((1, north), (1, LINK_U), (-1, LINK_U), (-1, north))]
        tongue = [(north, end), *tongue, (-north, end)] if back else tongue
        return [(-u, south), (corner[0], south), corner, (u, corner[1]), (u, end), *tongue, (-u, end)]

    plans = [plan(back) for back in (WALL_IN, GLASS_IN, 0.0)]
    wall, glass, edge = (split(p, plans[:i] + plans[i + 1 :]) for i, p in enumerate(plans))

    def free(a, b, back):
        """Whether a wall stands on an outer line of its storey, not against the wing or the east block."""
        u, v = (a + b) / 2
        if back == 0 and abs(u) < north and v > 0:
            return False
        return min(abs(abs(u) - PODIUM_U + back), abs(v - PODIUM_V[0] - back), abs(v - PODIUM_V[1] + back)) < 1e-6

    def pane_wall(a, b, r):
        count = max(1, round(np.linalg.norm(b - a) / PANE_LOW))
        return (count, glazing("glass", "low", count)) if free(a, b, GLASS_IN) else (1, PLAIN_PANEL)

    foot = depth(0)
    low, wall_top = walls(solid, wall, ground_levels(foot, GLASS_Z), lambda a, b, r: (1, concrete(a, b)))
    glass_foot, glass_top = walls(solid, glass, (GLASS_Z, FASCIA), pane_wall)
    fascia = lambda a, b, r: (max(1, round(np.linalg.norm(b - a) / 6)), Look("panel", "fascia")) if free(a, b, 0.0) else (1, PLAIN_PANEL)
    edge_foot, edge_top = walls(solid, edge, (FASCIA, PODIUM_Z), fascia)
    level(solid, low, foot, FLAT_CONCRETE, up=False)
    level(solid, glass_foot, GLASS_Z, SOFFIT, [wall_top], up=False)
    level(solid, edge_foot, FASCIA, SOFFIT, [glass_top], up=False)

    def raised(d, z):
        """Where the roof begins to climb and where it has climbed: clear of the east block's walls."""
        aside, south = (EAST_U[0] - 0.15 - RISE[0] + d, EAST_V[1] + 0.15 + RISE[0] - d)
        plan = ((-LINK_U, d), (-d, d), (-d, -d), (aside, -d), (aside, south), (d, south), (d, d), (LINK_U, d))
        return [point(u, v, z) for u, v in plan]

    outer, inner = raised(RISE[0], PODIUM_Z), raised(RISE[1], PODIUM_HIGH)
    start = next(i for i, p in enumerate(edge_top) if np.allclose(p[:2], (-LINK_U, PODIUM_V[1])))
    round_edge = edge_top[start:] + edge_top[:start]
    level(solid, round_edge + outer[::-1], PODIUM_Z, PLAIN_ROOF)
    for i in range(7):
        weave(solid, [outer[i], outer[i + 1]], [inner[i], inner[i + 1]], PLAIN_ROOF)
    first = next(i for i, p in enumerate(band) if np.allclose(p[:2], (-BAND_FOOT[1], BAND_FOOT[1])))
    beside = band[first:] + band[:first]  # from its north-west corner by west, south and east to the north-east one
    last = next(i for i, p in enumerate(beside) if np.allclose(p[:2], (BAND_FOOT[1], BAND_FOOT[1])))
    turn = [point(way * LINK_U, LINK_FULL, PODIUM_HIGH) for way in (1, -1)]
    level(solid, inner + [turn[0]] + beside[: last + 1][::-1] + [turn[1]], PODIUM_HIGH, TAN_ROOF)
    weave_link(solid)


def band_size(z):
    """Half the size of the set-back band under the hat, at a height."""
    return BAND_FOOT[1] + (z - BAND_FOOT[0]) / (BAND_TOP[0] - BAND_FOOT[0]) * (BAND_TOP[1] - BAND_FOOT[1])


def link_head():
    """The line along which the raised roof meets the band, from east to west."""
    return line((LINK_U, band_size(LINK_TOP), LINK_TOP), (-LINK_U, band_size(LINK_TOP), LINK_TOP), 3)


def weave_link(solid):
    """The raised roof between the band and the wing: its two sides, its top, the gutter before the glass roof, and its north face."""
    north, inner = PODIUM_V[1], STRIP_U[2] + 0.03  # clear of the plane of the strips' own walls
    for way in (1, -1):
        foot = [point(way * BAND_FOOT[1], BAND_FOOT[1], PODIUM_HIGH)]
        foot += [point(way * LINK_U, v, z) for v, z in ((LINK_FULL, PODIUM_HIGH), (RISE[1], PODIUM_HIGH), (RISE[0], PODIUM_Z), (north, PODIUM_Z))]
        head = [point(way * LINK_U, v, LINK_TOP) for v in (band_size(LINK_TOP), north)]
        weave(solid, foot[::way], head[::way], PLAIN_ROOF)
    notch = [(inner, north), (inner, LINK_END), (-inner, LINK_END), (-inner, north)]
    level(solid, [*link_head()[::-1], (LINK_U, north), *notch, (-LINK_U, north)], LINK_TOP, PLAIN_ROOF)
    level(solid, [*notch[2:], *notch[:2]], LINK_FLOOR, PLAIN_ROOF)
    for a, b in pairwise(notch):
        weave(solid, line((*a, LINK_FLOOR), (*b, LINK_FLOOR)), line((*a, LINK_TOP), (*b, LINK_TOP)), PLAIN_ROOF)
    face = [(LINK_U, PODIUM_Z), (LINK_U, LINK_TOP), (inner, LINK_TOP), (inner, LINK_FLOOR)]
    cap(solid, [point(u, north, z) for u, z in face + [(-u, z) for u, z in face[::-1]]], PLAIN_ROOF, (0, 1, 0))


def weave_hat(solid):
    """The set-back band and the hat. Returns the outline of the band's foot, and the level where the hat's top is flat."""
    # The second level stands 2 mm out, so that its corner is one for the triangulation of the north face too.
    thirds = [ring(z, band_size(z) + (0.002 if z == STRIP_Z[0] else 0), cells=(3, 3)) for z in (BAND_FOOT[0], *STRIP_Z, BAND_TOP[0])]
    dark, strip = Look("gap", "gap"), Look("band", "hat strip")
    for i in (0, 4, 6):
        weave(solid, thirds[0][i], thirds[1][i], dark)
        weave(solid, thirds[1][i], thirds[2][i], lambda c, n: strip if c == 1 else dark)
    # In the north the raised roof stands before the band's lower part, which is left open there.
    top, head = thirds[2][2], link_head()
    pane = Look("band", lambda p: spot("hat strip", 0.5 - p[0] / (2 * top[1][0]), (p[2] - STRIP_Z[0]) / (STRIP_Z[1] - STRIP_Z[0])))
    face = [thirds[0][2][0], thirds[1][2][0], *top, thirds[1][2][-1], thirds[0][2][-1], *head[::-1]]
    cap(solid, face, lambda p: pane if abs(p[0]) < head[1][0] else dark, (0, 1, 0), [(head[1], top[1]), (head[2], top[2])])
    climb(solid, thirds[2], thirds[3], dark)
    hat = [ring(BAND_TOP[0], HAT), ring(HAT_EDGE, HAT), ring(*HAT_TOP)]
    climb(solid, thirds[3], hat[0], Look("metal", "metal", UNDER))
    climb(solid, hat[0], hat[1], Look("metal"))
    climb(solid, hat[1], hat[2], PLAIN_ROOF)
    return outline_of(thirds[0]), hat[2]


def weave_shaft(solid, broken):
    """The shaft from the hat to the dark gap under the galleries. Returns its first and its last level."""
    size, slope = shaft_curve(broken)
    out = [np.array(d, float) for d in ((1, 0), (0, 1), (-1, 0), (0, -1))]
    smooth = lambda p, i: normalised(np.array([*out[i // 2], -slope(p[2])]))
    shade = lambda p: 1 - (1 - STONE_SHADE) * max(0.0, 1 - (SHAFT_ROWS[-1] - p[2]) / STONE_FADE)
    look = lambda i: Look("shaft", stone(1 - i // 2 % 2, 1.7 * i), shade)
    levels = [ring(z, size(z)) for z in (HAT_TOP[0], *SHAFT_ROWS)]
    for low, high in pairwise(levels):
        climb(solid, low, high, look, smooth)
    return levels[0], levels[-1]


def under_light(p):
    """The place on the picture of the undersides' light, which is laid out by the metre round the axis."""
    return spot("under", p[0] / 24 + 0.5, p[1] / 24 + 0.5)


def weave_gallery(solid, size, inner, louvred):
    """One gallery, from the level its underside begins at to the inner line of its roof. louvred is for one with louvres among its panes."""
    steps = lambda a: max(2, round(2 * a / PITCH))
    cells = tuple(steps(a) for a in size["band"][2:])
    metal, wall = Look("metal"), lambda c, n: Look("metal", ("metal wall", *((0, 0.5) if c % 2 == 0 else (0.5, 1)), 0, 1))
    foot, wall_top = ring(*size["foot"], cells=cells), ring(*size["wall"], cells=cells)
    climb(solid, inner, foot, Look("metal", under_light, UNDER))
    climb(solid, foot, wall_top, lambda i: wall if i % 2 == 0 else metal)
    low, high, a, b = size["band"]
    panes = [ring(z, a, b, cells=cells) for z in (low, high)]
    shut = lambda n: () if not louvred else LOUVRES_LONG if n == max(cells) else LOUVRES_SHORT
    pane = lambda c, n: Look("band", ("louvre" if c in shut(n) else "pane", 0, 1, 0, 1))
    two, one = size["ledge 2"], size["ledge 1"]
    below = [ring(two[0] - LEDGE, *two[1:]), ring(*two)]
    above = [ring(one[0] - LEDGE, *one[1:]), ring(*one), ring(*size["lip"]), ring(*size["edge"])]
    climb(solid, wall_top, below[0], Look("metal", "metal", UNDER))
    climb(solid, below[0], below[1], metal)
    climb(solid, below[1], panes[0], metal)
    climb(solid, panes[0], panes[1], lambda i: pane if i % 2 == 0 else metal)
    climb(solid, panes[1], above[0], Look("metal", "metal", UNDER))
    for low, high in pairwise(above):
        climb(solid, low, high, metal)
    roof = ring(*size["roof"])
    climb(solid, above[-1], roof, PLAIN_ROOF)
    return roof


def weave_cab(solid, roof):
    """Small deck, stem, cab, neck and ball, from the upper gallery's roof up."""
    metal, under = Look("metal"), Look("metal", "metal", UNDER)
    cells = (8, 8)
    deck = [ring(z, a, cells=cells if 1 <= n <= 2 else (1, 1)) for n, (z, a) in enumerate(DECK)]
    pane = lambda c, n: Look("band", ("louvre" if c in LOUVRES_DECK else "pane", 0, 1, 0, 1))
    looks = [metal, lambda i: pane if i % 2 == 0 else metal, under, metal, metal, metal]
    climb(solid, roof, deck[0], PLAIN_ROOF)
    for low, high, look in zip(deck, deck[1:], looks):
        climb(solid, low, high, look)
    stem = [ring(*s) for s in STEM]
    climb(solid, deck[-1], stem[0], PLAIN_ROOF)
    for low, high, look in zip(stem, stem[1:], (metal, under, metal)):
        climb(solid, low, high, look)
    foot = ring(CAB_FOOT[0], CAB_FOOT[1], k=CAB_FOOT[2])
    sill, head = (ring(z, a, k=k, cells=(2, 2)) for z, a, k in (SILL, HEAD))
    climb(solid, stem[-1], foot, Look("gap", "metal"))  # a matt ledge
    climb(solid, foot, sill, metal)
    climb(solid, sill, head, lambda i: lambda c, n: Look("band", "cab"))
    crown = [ring(*c) for c in CAB_TOP]
    climb(solid, head, crown[0], metal)
    for n, (low, high) in enumerate(pairwise(crown)):
        seam = lambda i: Look("top", lambda p: spot("seams", 0.5 + p[1 - i // 2 % 2] / 9.2, (p[2] - low[0][0][2]) / 1.15))
        climb(solid, low, high, (metal, under, metal, PLAIN_ROOF, seam)[n])
    weave_ball(solid, crown[-1])


def weave_ball(solid, eaves):
    """The round neck and the ball it cuts off, which close the shape at the top."""
    centre = point(0, 0, BALL_AT)
    neck = [round_ring(z, NECK) for z in (CAB_TOP[-1][0], NECK_TOP)]
    climb(solid, eaves, neck[0], Look("top", lambda p: spot("seams", 0.5, 1.0)))
    climb(solid, neck[0], neck[1], Look("metal", "neck"), lambda p, i: normalised(p * [1, 1, 0]))
    first = math.asin((NECK_TOP - BALL_AT) / BALL)
    turns = np.linspace(first, math.pi / 2, BALL_ROWS + 1)
    rings = [round_ring(BALL_AT + BALL * math.sin(t), BALL * math.cos(t)) for t in turns[:-1]]
    rings.append([[point(0, 0, BALL_AT + BALL)] * len(part) for part in rings[0]])
    climb(solid, neck[1], rings[0], Look("metal", "neck"))
    gore = AROUND // 8
    for low, high in pairwise(rings):
        rise = [(part[0][0][2] - NECK_TOP) / (BALL_AT + BALL - NECK_TOP) for part in (low, high)]
        look = lambda i: lambda c, n: Look("ball", ("ball", c % gore / gore, (c % gore + 1) / gore, *rise))
        climb(solid, low, high, look, lambda p, i: normalised(p - centre))


def build_tower(broken):
    solid = Solid("tower")
    band, hat_top = weave_hat(solid)
    weave_podium(solid, band)
    foot, neck = weave_shaft(solid, broken)
    dark = Look("gap", "gap")
    holes = [outline_of(foot), *put_boxes(solid, floodlights(), HAT_TOP[0], dark, dark)]
    level(solid, outline_of(hat_top), HAT_TOP[0], PLAIN_ROOF, holes)
    gap, dark = [ring(z, GAP_IN) for z in (SHAFT_ROWS[-1], LOWER["foot"][0])], Look("gap", "gap")
    climb(solid, neck, gap[0], dark)
    climb(solid, gap[0], gap[1], dark)
    lower, upper = LOWER, UPPER
    if broken == "swap":
        turned = lambda one, two: {k: (*one[k][:-2], *two[k][-2:]) for k in one}
        lower, upper = turned(LOWER, UPPER), turned(UPPER, LOWER)
    roof = weave_gallery(solid, lower, gap[1], louvred=False)
    core = [ring(z, CORE) for z in (lower["roof"][0], upper["foot"][0])]
    climb(solid, roof, core[0], PLAIN_ROOF)
    climb(solid, core[0], core[1], dark)
    weave_cab(solid, weave_gallery(solid, upper, core[1], louvred=True))
    return solid


def cab_posts():
    """Twelve closed boxes at the joints of the cab's glass, which lean with it."""
    found = []
    level_at = lambda z: [SILL[n] + (HEAD[n] - SILL[n]) * (z - SILL[0]) / (HEAD[0] - SILL[0]) for n in (1, 2)]
    for quarter in range(4):
        turn = lambda u, v, q=quarter: ((u, v), (-v, u), (-u, -v), (v, -u))[q]
        for side in (-1, 0, 1):
            lean = side * math.pi / 8
            out = np.array(turn(math.cos(lean), math.sin(lean)))
            aside, rings = np.array([-out[1], out[0]]), []
            for z in (SILL[0] - 0.03, HEAD[0] + 0.04):
                a, k = level_at(z)
                middle = np.array(turn(a, side * k))
                spots = ((POST_PROUD, -1), (POST_PROUD, 1), (-POST_BEHIND, 1), (-POST_BEHIND, -1))
                rings.append([point(*(middle + d * out + s * CAB_POST / 2 * aside), z) for d, s in spots])
            solid, look = Solid(f"cab post {quarter} {side}"), Look("gap", "gap")
            for i in range(4):
                j = (i + 1) % 4
                paint_face(solid, [rings[0][i], rings[0][j], rings[1][j], rings[1][i]], look)
            paint_face(solid, rings[1], look)
            paint_face(solid, rings[0][::-1], look)
            found.append(solid)
    return found


def tower_fittings():
    """Posts of the cab, lamps, whips and rod."""
    found = cab_posts()
    for u, v in ((x, y) for x in (-LAMP_AT, LAMP_AT) for y in (-LAMP_AT, LAMP_AT)):
        found.append(needle("lamp post", u, v, CAB_TOP[3][0] - 0.05, LAMP_Z - LAMP_SIZE / 2 + 0.03, "gap"))
        found.append(ball("lamp", (u, v, LAMP_Z), LAMP_SIZE / 2, "lamp"))
    found += [needle("whip", u, v, DECK[-1][0] - 0.05, WHIP_TOP - 0.1, "thin") for u, v in WHIPS]
    found.append(needle("rod", 0, 0, BALL_AT + BALL - 0.1, ROD_TOP - 0.1, "thin"))
    return found


def floodlights():
    """Outlines and tops of the boxes that stand in a row along each face of the shaft."""
    wide, deep, high = FLOOD_LAMP
    near, found = SHAFT[0][1] + FLOOD_OFF, []
    for s in FLOOD_S:
        for way in (-1, 1):
            across, along = sorted((way * near, way * (near + deep))), (s - wide / 2, s + wide / 2)
            found += [(rectangle(u, v), HAT_TOP[0] + high) for u, v in ((across, along), (along, across))]
    return found
