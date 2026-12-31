"""KIAD control tower: shaft, flare, collar, balconies, skirt, cab, and everything on the roof."""

import math
from itertools import pairwise

import numpy as np
from mathutils.geometry import delaunay_2d_cdt

from common.mesh import GROUND_ROWS, Solid, ball, chain, ground_shade, inside, normalised, pillar, prism
from kiad.tower_paint import strip_v, tile_uv
from kiad.tower_sides import (
    around,
    bar,
    cab,
    concrete,
    corners,
    course,
    facing,
    flare,
    flare_normal,
    half,
    hoop,
    ledge,
    louvred,
    octagon,
    on_side,
    openings,
    plain,
    quarters,
    same,
    square,
    stake,
    stitch,
    strip_panes,
    tone_table,
    uprights,
)
from kiad.tower_sizes import (
    BACK_PANES,
    BALCONY_DEEP,
    BALCONY_FLOOR,
    BRACKET,
    BRACKET_Z,
    CEILING,
    CEILING_GAP,
    CEILING_RISE,
    CEILING_SLOPES,
    CEILING_THICK,
    DECK,
    DECK_FALL,
    EAVE,
    FLARE_FOOT,
    FLARE_FROM,
    FLARE_HEAD,
    FLARE_JOINT,
    HEAD,
    HOLE_ROW,
    HOLE_SIZE,
    HOLE_Z,
    HOLES,
    JOINT_EVERY,
    JOINT_TOP,
    LAMP_POST,
    LAMP_SIZE,
    LAMPS,
    LEDGE,
    LOUVRE_HALF,
    LOUVRE_HEAD,
    LOW_BAND,
    LOW_LIP,
    LOW_RAILS,
    MAST,
    MID_BAND,
    MID_LIP,
    PANEL_TONE,
    PARAPET_IN,
    PARAPET_LEAN,
    PENTHOUSE,
    PIPE,
    PIPE_THICK,
    PLATFORM,
    PLATFORM_LEG,
    PLATFORM_RAIL,
    PLATFORM_THICK,
    PLATFORM_TOP,
    POST_DEEP,
    POST_WIDE,
    RADAR,
    RADAR_FOOT,
    RAIL,
    RAIL_EVERY,
    RAILING_BACK,
    RAILING_FOOT,
    RAILING_PANES,
    RAILING_THICK,
    RAILING_TOP,
    RIDGE,
    RIM,
    RIM_THICK,
    ROOF_RAIL,
    ROOF_RAIL_EVERY,
    ROOF_RAILS,
    SEAM_EVERY,
    SHADE_ROW,
    SHAFT,
    SILL,
    SKIRT,
    SKIRT_TOP,
    SLOPE,
    SOFFIT,
    STRIP,
    STRIP_LIT,
    STRIP_PANES,
    TALL_WHIP,
    TILE_SIZE,
    TOP_BAND,
    TOP_LIP,
    UPSTAND,
    UPSTAND_THICK,
    WALKWAY,
    WALKWAY_RISE,
    WHIP,
    WHIP_FOOT,
    WHIP_IN,
    WHIP_TALL,
    WHIP_TIP,
    Level,
)


def build_shaft(solid):
    """Shaft and flare, from the skirt to the collar's lowest lip."""
    tones = tone_table(24, 24)
    joints = [JOINT_TOP - JOINT_EVERY * k for k in range(18)]
    shaded = lambda z: ground_shade(z) * float(np.interp(z, (LEDGE - 1.5, LEDGE), (1, 0.82)))
    rows = sorted({SKIRT, *GROUND_ROWS, *joints, LEDGE - 1.5, LEDGE})

    def look(n, v, material, normal=None, shade=shaded):
        def panel(side, k, middle):
            tone = tones[n, side // 2 * 6 + (1 + k if side % 2 else 0)]
            return material, concrete(side, uprights, v), normal and (lambda z: normal(side, z)), lambda z: tone * shade(z)

        return panel

    for z0, z1 in pairwise(rows):
        n = math.floor(((z0 + z1) / 2 - JOINT_TOP) / JOINT_EVERY)
        v = lambda z, n=n: 0.5 * ((z - JOINT_TOP) / JOINT_EVERY - n)
        course(solid, Level(z0, *SHAFT), Level(z1, *SHAFT), uprights, look(n + 20, v, "shaft"))
    foot = octagon(Level(SKIRT, *SHAFT))
    rim = [on_side(side, Level(SKIRT, *SHAFT), s) for side in range(8) for s in uprights(side, Level(SKIRT, *SHAFT))[:-1]]
    for a, b in zip(rim, rim[1:] + rim[:1]):
        solid.face([sum(foot) / 8, b, a], "shaft", [(0.1, 0.75)] * 3, None, 0.588)

    ledge(solid, Level(LEDGE, *SHAFT), Level(LEDGE, *FLARE_FROM), uprights, uprights, "collar", 0.75)
    steps = [z for z in np.linspace(FLARE_FOOT, FLARE_HEAD, 21) if not HOLE_ROW[0] - 0.12 < z < HOLE_ROW[1] + 0.12 and abs(z - FLARE_JOINT) > 0.12]
    rows = sorted({LEDGE, *map(float, steps), *HOLE_ROW, FLARE_JOINT})
    way = np.cumsum([0, *(math.hypot(z1 - z0, flare(z1)[1] - flare(z0)[1]) for z0, z1 in pairwise(rows))])  # along the wide strips
    cut = way[rows.index(FLARE_JOINT)]
    for z0, z1 in pairwise(rows):
        under = z1 <= FLARE_JOINT
        ends = ((0, cut), (0.02, 0.5)) if under else ((cut, way[-1]), (0.0, 0.46))
        v = lambda z, ends=ends: float(np.interp(np.interp(z, rows, way), *ends))
        rather = look(21 if under else 22, v, "collar", flare_normal, lambda z: 1.0)
        low, high = Level(z0, *flare(z0)), Level(z1, *flare(z1))
        if (z0, z1) == HOLE_ROW:
            for side in range(8):
                pierce(solid, side, low, high, rather)
        else:
            course(solid, low, high, uprights, rather, high_also=quarters if z1 == FLARE_HEAD else None)


def pierce(solid, side, low, high, look):
    """One side of the flare's flat row with its round holes: dark cells flush with the wall."""
    size, middle = HOLE_SIZE / 2, (low.z + high.z) / 2
    squeeze = math.cos(math.atan((high[1 + side % 2] - low[1 + side % 2]) / (high.z - low.z)))
    ends = [cuts for cuts in (uprights(side, low), uprights(side, high))]
    points = [(s, z) for cuts, z in zip(ends, (low.z, high.z)) for s in cuts]
    count = len(ends[0])
    edges = [(i + r * count, i + 1 + r * count) for r in (0, 1) for i in range(count - 1)] + [(i, i + count) for i in range(count)]
    rings = []
    for centre in HOLES[side % 2]:
        ring = [(centre + size * math.cos(t), HOLE_Z + size * squeeze * math.sin(t)) for t in 2 * math.pi * (np.arange(14) + 0.5) / 14]
        edges += [(len(points) + i, len(points) + (i + 1) % 14) for i in range(14)]
        points += ring
        rings.append(ring)
    found, _, faces, *_ = delaunay_2d_cdt(points, edges, [], 0, 1e-6)
    between = lambda z: Level(z, *(p + (q - p) * (z - low.z) / (high.z - low.z) for p, q in zip(low[1:], high[1:])))
    for face in faces:
        corner = [tuple(found[i]) for i in face]
        s, z = np.mean(corner, axis=0)
        k = int(np.searchsorted(uprights(side, between(middle))[1:-1], s))
        material, uv, normal, shade = look(side, k, s)
        spot = any(inside((s, z), ring) for ring in rings)
        solid.face(
            [on_side(side, between(z), s) for s, z in corner],
            "dark" if spot else material,
            [plain() if spot else uv(between(z), s) for s, z in corner],
            [normal(z) for _, z in corner],
            [1.0 if spot else shade(z) for _, z in corner],
            np.append(facing(side)[0], 0),
        )


# ================================================================ the collar
def build_collar(solid):
    """Lips, bands, window strip and parapet, up to the parapet's inner edge."""
    tones, stage = tone_table(8, 32), iter(range(8))

    def band(row, cuts=quarters, **also):
        """One lip or band. row is its foot, its head and its two distances."""
        z0, z1, a, b = row
        n = next(stage)
        v = lambda z: 0.03 + (z - z0) / TILE_SIZE

        def look(side, k, middle):
            level = Level(z0, a, b)
            panel = min(max(int((middle / half(side, level) + 1) * 2), 0), 3)
            if cuts is louvred and side % 2 and abs(middle) < LOUVRE_HALF - 0.1:
                rise = lambda z: (z - z0) / (z1 - z0)
                return "base", lambda lv, s: tile_uv("louvre", 0.5 + s / (2 * LOUVRE_HALF), rise(lv.z)), None, lambda z: 1.0
            return "collar", concrete(side, quarters, v), None, lambda z: tones[n, side * 4 + panel]

        course(solid, Level(z0, a, b), Level(z1, a, b), cuts, look, **also)

    def step(low, high, cuts_low=quarters, cuts_high=quarters, shade=1.0):
        ledge(solid, Level(*low), Level(*high), cuts_low, cuts_high, "collar", PANEL_TONE * shade)

    z0, z1, a, b = LOW_BAND
    band(LOW_LIP, low_also=uprights)
    step(LOW_LIP[1:], (z0, a, b), quarters, louvred)
    band((z0, LOUVRE_HEAD, a, b), louvred, high_also=quarters)
    band((LOUVRE_HEAD, z1, a, b), low_also=louvred)
    step((z1, a, b), (MID_LIP[0], *MID_LIP[2:]), shade=0.8)
    band(MID_LIP)
    step(MID_LIP[1:], (MID_BAND[0], *MID_BAND[2:]))
    band(MID_BAND)
    step(MID_BAND[1:], (STRIP[0], *STRIP[2:]), cuts_high=strip_panes)
    course(solid, Level(STRIP[0], *STRIP[2:]), Level(STRIP[1], *STRIP[2:]), strip_panes, strip_look)
    step((STRIP[1], *STRIP[2:]), (TOP_LIP[0], *TOP_LIP[2:]), strip_panes, shade=0.8)
    band(TOP_LIP)
    step(TOP_LIP[1:], (TOP_BAND[0], *TOP_BAND[2:]))
    band(TOP_BAND)
    step(TOP_BAND[1:], PARAPET_IN, cuts_high=openings)


def strip_look(side, k, middle):
    """The window strip: panes with half a pale post on either side, and plain grey panels round the corners."""
    count, reach = STRIP_PANES[side % 2]
    if not 1 <= k <= count:
        return "base", plain, None, lambda z: 1.0
    name = "strip lit" if k in STRIP_LIT.get(side, ()) else "strip"
    left, wide, (foot, head) = -reach + (k - 1) * 2 * reach / count, 2 * reach / count, STRIP[:2]
    tone = 1 - 0.07 * ((3 * k + 5 * side) % 7) / 6
    return "glass", lambda lv, s: tile_uv(name, (s - left) / wide, (lv.z - foot) / (head - foot)), None, lambda z: tone


def build_balconies(solid):
    """Between parapet and eave: tan panels on the straight sides, open balconies on the diagonal ones, and the soffit over both."""
    top, front = PARAPET_IN.off(0, SOFFIT), PARAPET_IN
    shaded = lambda z: float(np.interp(z, (SHADE_ROW, SOFFIT), (1, 0.85)))
    for z0, z1 in ((front.z, SHADE_ROW), (SHADE_ROW, SOFFIT)):
        low, high = front.off(0, z0), front.off(0, z1)
        for side in range(8):
            cuts = openings(side, front)
            for s, e in [cuts] if side % 2 == 0 else [cuts[:2], cuts[2:]]:
                stitch(solid, side, (low, [s, e]), (high, [s, e]), ("dark" if side % 2 else "tan", plain, None, shaded))
    ledge(solid, top, EAVE.off(0, SOFFIT), openings, corners, "dark")
    for side in (1, 3, 5, 7):
        _, first, last, _ = openings(side, front)
        panes = np.linspace(first, last, BACK_PANES + 1)
        at = lambda s, back, z, side=side: on_side(side, front.off(0, z), s, back)
        inward = lambda *p, sign=1, side=side: sign * np.append(facing(side)[1], 0)
        solid.face([at(last, 0, front.z), at(first, 0, front.z), at(first, PARAPET_LEAN, BALCONY_FLOOR), at(last, PARAPET_LEAN, BALCONY_FLOOR)][::-1],
                   "collar", [(0.1, 0.75)] * 4, None, 0.85, -np.append(facing(side)[0], 0))  # fmt: skip
        floor = [[at(s, back, BALCONY_FLOOR) for s in line] for back, line in ((PARAPET_LEAN, (first, last)), (BALCONY_DEEP, panes))]
        solid.strip(*floor, "dark", (0, 0, 1))
        solid.strip([at(first, 0, SOFFIT), at(last, 0, SOFFIT)], [at(s, BALCONY_DEEP, SOFFIT) for s in panes], "ceiling", (0, 0, -1))
        for s, e in pairwise(panes):
            corner = [
                at(s, BALCONY_DEEP, BALCONY_FLOOR),
                at(e, BALCONY_DEEP, BALCONY_FLOOR),
                at(e, BALCONY_DEEP, SOFFIT),
                at(s, BALCONY_DEEP, SOFFIT),
            ]
            solid.face(corner, "glass", [tile_uv("back", u, v) for u, v in ((0, 0), (1, 0), (1, 1), (0, 1))])
        for s, sign in ((first, 1), (last, -1)):
            outline = [
                (BALCONY_DEEP, BALCONY_FLOOR),
                (PARAPET_LEAN, BALCONY_FLOOR),
                (0, front.z),
                (0, SHADE_ROW),
                (0, SOFFIT),
                (BALCONY_DEEP, SOFFIT),
            ]
            solid.face([at(s, back, z) for back, z in outline], "dark", None, None, 0.9, inward(sign=sign))


def build_skirt(solid):
    """Eave, sloping metal roof, upstand and the walkway behind it."""
    low, inner = EAVE.off(0, SOFFIT), SKIRT_TOP.off(UPSTAND_THICK)
    course(solid, low, EAVE, corners, same("skirt"))
    seams = lambda lv, s: (s / (SEAM_EVERY * 16), strip_v("seam", (lv.z - EAVE.z) / (SKIRT_TOP.z - EAVE.z)))
    course(solid, EAVE, SKIRT_TOP, corners, same("skirt", seams))
    course(solid, SKIRT_TOP, SKIRT_TOP.off(0, UPSTAND), corners, same("skirt"))
    ledge(solid, SKIRT_TOP.off(0, UPSTAND), inner.off(0, UPSTAND), corners, corners, "skirt")
    foot, level = inner.off(0, WALKWAY + 0.16 * WALKWAY_RISE), inner.off(WALKWAY_RISE, WALKWAY)
    ledge(solid, inner.off(0, UPSTAND), foot, corners, corners, "skirt", 0.9)
    ledge(solid, foot, level, corners, corners, "skirt", 0.85)
    ledge(solid, level, cab(WALKWAY), corners, corners, "skirt", 0.85)


def build_railing(side):
    """The glass railing of a balcony: a closed panel, its picture once over each of its panes."""
    solid, h = Solid("railing"), RAILING_THICK / 2
    _, first, last, _ = openings(side, PARAPET_IN)
    places = np.linspace(first - 0.03, last + 0.03, RAILING_PANES + 1)
    level = PARAPET_IN.off(RAILING_BACK + h)
    section = [(h, 0), (h, 1), (-h, 1), (-h, 0)]
    at = lambda s, d, v: on_side(side, level.off(-d, RAILING_FOOT + v * (RAILING_TOP - RAILING_FOOT)), s)
    for s, e in pairwise(places):
        for one, two in zip(section, section[1:] + section[:1]):
            solid.face([at(s, *one), at(e, *one), at(e, *two), at(s, *two)], "glass",
                       [tile_uv("rail", u, v) for u, v in ((0, one[1]), (1, one[1]), (1, two[1]), (0, two[1]))])  # fmt: skip
    for s, sign in ((places[0], -1), (places[-1], 1)):
        solid.face([at(s, *p) for p in section], "glass", [tile_uv("rail", 0, v) for _, v in section], facing=sign * np.append(facing(side)[1], 0))
    return solid


def build_collar_rails():
    """Glass railings, the pipe outside the eave on its brackets, the ridges of the skirt roof and the low rail behind it."""
    made = [build_railing(side) for side in (1, 3, 5, 7)]
    round_ = [(PIPE_THICK / 2 * math.cos(t), PIPE.z + PIPE_THICK / 2 * math.sin(t)) for t in 2 * math.pi * (np.arange(8) + 0.5) / 8]
    smooth = lambda i, d, dz: normalised(np.append(facing(i)[0] * d, dz))
    made.append(hoop("pipe rail", lambda d: octagon(PIPE.off(-d)), round_, "grey", smooth))
    for side, s in around(EAVE, RAIL_EVERY, middle=True):
        ends = [on_side(side, level.off(back, BRACKET_Z), s) for level, back in ((EAVE, 0.03), (PIPE, 0))]
        made.append(bar("bracket", *ends, (np.append(facing(side)[1], 0), BRACKET), ((0, 0, 1), BRACKET), "grey"))
    for p, q in zip(octagon(EAVE), octagon(SKIRT_TOP)):
        way = normalised(q - p)
        across = normalised([-way[1], way[0], 0])
        sunk = np.array([0, 0, 0.03])
        made.append(bar("ridge", p + sunk, q + 0.05 * way + sunk, (across, RIDGE), ((0, 0, 1), 2 * (RIDGE - 0.03)), "skirt"))
    rail = SKIRT_TOP.off(UPSTAND_THICK / 2, UPSTAND)
    made += [hoop("low rail", lambda d: octagon(rail.off(-d)), square(z, RAIL), "pale") for z in LOW_RAILS]
    made += [
        stake("low rail post", on_side(side, rail.off(0, UPSTAND - 0.05), s), LOW_RAILS[1], RAIL, "pale", side)
        for side, s in around(rail, RAIL_EVERY)
    ]
    return made


# ================================================================ cab and roof
def build_cab(solid):
    """Wall, glass and fascia in one plane, the rim, and the roof deck that closes the tower's shape."""
    ramp = lambda lv, s: tile_uv("cab", 0.5 + s / 9, (lv.z - SILL) / (HEAD - SILL))
    course(solid, cab(WALKWAY), cab(SILL), corners, same("metal", shade=lambda z: 0.9 if z < SILL else 1.0))
    course(solid, cab(SILL), cab(HEAD), corners, same("cab", ramp))
    course(solid, cab(HEAD), RIM, corners, same("metal"))
    inner = RIM.off(RIM_THICK)
    ledge(solid, RIM, inner, corners, corners, "metal")
    ledge(solid, inner, DECK, corners, corners, "metal", 0.85)
    deck = DECK.off(DECK_FALL[0], DECK.z - DECK_FALL[1])
    ledge(solid, DECK, deck, corners, corners, "metal", 0.92)
    solid.face(octagon(deck), "metal", None, None, 0.92)


def build_posts():
    """Sixteen closed bars centred on the cab's plane, from the walkway to the glass head, and from there in to the ceiling's edge.

    The upper piece runs straight toward the axis, so that from the eye the post is one bar.
    """
    made, slab = [], cab(CEILING).off(CEILING_GAP + 0.03)
    share = min(slab.a / cab(HEAD).a, slab.b / cab(HEAD).b)
    foot, head = cab(WALKWAY - 0.02), cab(HEAD)
    for side in range(8):
        for place in (-1, -1 / 3, 1 / 3) if side % 2 else (-1,):
            low, high = (on_side(side, level, place * half(side, level)) for level in (foot, head))
            end = np.array([*(share * high[:2]), CEILING + CEILING_THICK / 2])
            out = normalised([*high[:2], 0]) if place == -1 else np.append(facing(side)[0], 0)
            along = np.array([-out[1], out[0], 0])
            offsets = [(-1, 1), (1, 1), (1, -1), (-1, -1)]
            ring = lambda p, w, fall=0.0: [p + x * w * POST_WIDE / 2 * along + y * POST_DEEP / 2 * (out - [0, 0, fall]) for x, y in offsets]
            made.append(chain("cab post", [ring(low, 1), ring(high, 1), ring(end, share, SLOPE)], "dark"))
    return made


def build_ceiling():
    """The dark slab over the controller's head: a shallow hood, short of the fascia all round."""
    solid, edge, (under, over) = Solid("ceiling"), cab(CEILING).off(CEILING_GAP), CEILING_SLOPES
    low, lip = edge, edge.off(0, CEILING + CEILING_THICK)
    inner, top = edge.off(under, CEILING + CEILING_RISE), edge.off(over, CEILING + CEILING_RISE + CEILING_THICK)
    for one, two in ((inner, low), (low, lip), (lip, top)):
        ledge(solid, one, two, corners, corners, "dark")
    solid.face(octagon(inner)[::-1], "dark")
    solid.face(octagon(top), "dark")
    return solid


def build_rooftop():
    """Penthouse with its rail, the radar bar on its mast over a round platform, the whips and the four red lamps."""
    made = [prism("penthouse", octagon(PENTHOUSE.off(0, DECK.z - DECK_FALL[1] - 0.04)), octagon(PENTHOUSE), "metal")]
    rail = Level(PENTHOUSE.z, ROOF_RAIL, ROOF_RAIL)
    made += [hoop("roof rail", lambda d: octagon(rail.off(-d)), square(z, RAIL), "pale") for z in ROOF_RAILS]
    made += [
        stake("roof rail post", on_side(side, rail.off(0, rail.z - 0.05), s), ROOF_RAILS[1], RAIL, "pale", side)
        for side, s in around(rail, ROOF_RAIL_EVERY)
    ]

    foot = PLATFORM_TOP - PLATFORM_THICK
    made.append(pillar("platform", 0, 0, PLATFORM, foot, PLATFORM_TOP, "pale", 24))
    spokes = lambda radius, z, first, count: [[radius * math.cos(t), radius * math.sin(t), z] for t in first + 2 * math.pi * np.arange(count) / count]
    made += [stake("platform leg", p, foot + 0.03, PLATFORM_LEG, "pale", 1) for p in spokes(1.6, PENTHOUSE.z - 0.05, math.pi / 4, 4)]
    top = PLATFORM_RAIL - RAIL / 2
    made.append(hoop("platform rail", lambda d: spokes(PLATFORM - 0.06 + d, 0, 0, 24), square(top, RAIL), "pale"))
    made += [stake("platform rail post", p, top, RAIL, "pale", i) for i, p in enumerate(spokes(PLATFORM - 0.06, PLATFORM_TOP - 0.05, 0, 8))]
    made.append(stake("mast", (0, 0, PLATFORM_TOP - 0.05), RADAR_FOOT + 0.02, MAST, "pale", count=16))
    (long, high), middle = RADAR, RADAR_FOOT + RADAR[1] / 2
    made.append(bar("radar", (-long / 2, 0, middle), (long / 2, 0, middle), ((0, 1, 0), high), ((0, 0, 1), high), "pale"))

    for x, y, _ in octagon(RIM):
        spot = np.array([x, y]) * (1 - WHIP_IN / math.hypot(x, y))
        made.append(stake("whip", [*spot, WHIP_FOOT], WHIP_TALL if math.dist((x, y), TALL_WHIP) < 0.1 else WHIP_TIP, WHIP, "grey"))
    for x, y, z in LAMPS:
        foot = 96.55 if x else PENTHOUSE.z - 0.05
        made += [stake("lamp post", (x, y, foot), z - LAMP_SIZE / 2 + 0.03, LAMP_POST, "grey"), ball("lamp", (x, y, z), LAMP_SIZE / 2, "lamp")]
    return made
