"""KIAD old control tower: the south wing with its low side wings, and the lounge docks round the podium."""

from itertools import pairwise

import numpy as np
from common.mesh import GROUND_ROWS, Solid, ground_shade, inset, normalised
from kiad.old_tower_faces import (
    FLAT_CONCRETE,
    PANEL_HIGH,
    PLAIN_PANEL,
    PLAIN_ROOF,
    PLANT_SIDE,
    PLANT_TOP,
    SOFFIT,
    TAN_ROOF,
    Look,
    axis_of,
    block,
    cap,
    depth,
    glazing,
    ground_levels,
    grounded,
    level,
    line,
    paint_face,
    panel_cells,
    panel_wall,
    panels,
    point,
    put_boxes,
    rectangle,
    slab,
    split,
    spot,
    upright_stone,
    walls,
    weave,
)
from kiad.old_tower_numbers import (
    AWNING_THICK,
    AWNING_TOP,
    AWNING_V,
    AWNING_WIDE,
    BEHIND,
    BEHIND_TOP,
    BEHIND_U,
    BEHIND_V,
    CANOPY_POST,
    CANOPY_THICK,
    CANOPY_TOP,
    CANOPY_U,
    CANOPY_V,
    DOCK_ROOF,
    DOCK_U,
    DOCK_V,
    DOCKS,
    EAST_BOXES,
    EAST_GLASS,
    EAST_GLASS_AT,
    EAST_GLASS_FROM,
    EAST_LEDGE,
    EAST_LEDGE_AT,
    EAST_POST,
    EAST_POST_EVERY,
    EAST_POSTS_SOUTH,
    EAST_ROOF,
    EAST_U,
    EAST_V,
    EAST_WALL,
    EAST_WALL_FROM,
    FASCIA,
    FRAME,
    FRAME_PROUD,
    FRAME_SIDE,
    GLASS_Z,
    GUTTER_TOP,
    INTO,
    JOINT_TONE,
    JOINT_WIDE,
    LINK_ROOF,
    LINK_V,
    LINK_WEST,
    OPENING_WIDE,
    OPENING_Z,
    PANE_LOW,
    PANEL_WIDE,
    PARAPET,
    PEAK,
    PEAKS,
    PICTURES,
    PODIUM_U,
    PODIUM_V,
    POST_TONE,
    RISE_IN,
    SIDE_BLOCK_TOP,
    SIDE_EAST,
    SIDE_ROOF,
    SIDE_TOP,
    SIDE_U,
    SIDE_WALL,
    SIDE_WEST,
    SKY_U,
    STRIP_START,
    STRIP_TOP,
    STRIP_U,
    VALLEY,
    WALL_IN,
    WEST,
    WEST_BOXES,
    WEST_LOW,
    WEST_LOWERED,
    WEST_ROOF,
    WEST_TOP,
    WINDOW_U,
    WINDOW_Z,
    WING_END,
    WING_U,
    WING_Z,
)


def saw_line():
    """The glass roof along the wing: v and height at its south end, valleys, peaks and north end."""
    south = PODIUM_V[1] - INTO
    found = [(south, VALLEY)]
    for p in PEAKS:
        found += [(p - RISE_IN, VALLEY), (p, PEAK)]
    v, z = np.array(found).T
    keep = v < WING_END - 1e-6
    return [(float(a), float(b)) for a, b in zip(v[keep], z[keep])] + [(WING_END, float(np.interp(WING_END, v, z)))], south


def build_wing():
    """The south wing: its section, woven along v from the podium to 5 cm short of the terminal."""
    saw, south = saw_line()
    foot, panes = depth(1), round((WING_END - south) / PANE_LOW)
    run = lambda u, z, cells=1: line((u, south, z), (u, WING_END, z), cells)
    along = lambda u: [point(u, v, h) for v, h in saw]
    strip = lambda u: [point(u, v, STRIP_START if v == south else STRIP_TOP) for v in ends]
    gutter = lambda u: [point(u, v, GUTTER_TOP) for v, _ in saw]
    ends = (south, saw[1][0], WING_END)
    wall, (low, mid, high) = Look("concrete", upright_stone(1), grounded), STRIP_U

    def gable(c, n):
        """A cell of the upright side of the glass roof, over the gutter."""
        wide, high, _ = PICTURES["sky"]
        shown = Look("sky", lambda p: spot("sky", abs(p[1] - saw[c][0]) / wide, (p[2] - GUTTER_TOP) / high))
        return shown if max(saw[c][1], saw[c + 1][1]) > VALLEY else PLAIN_ROOF

    def slope(c, n):
        """A cell of the glass roof. The steep side shows the lower part of the picture that covers the long one."""
        if saw[c][1] == saw[c + 1][1]:
            return PLAIN_ROOF
        rise = [(z - VALLEY) / (PEAK - VALLEY) * (1 if saw[c + 1][1] < saw[c][1] else 0.43) for z in (saw[c][1], saw[c + 1][1])]
        return Look("sky", lambda p: spot("sky", 0.5 + p[0] / (2 * SKY_U), rise[0] if abs(p[1] - saw[c][0]) < 1e-6 else rise[1]))

    east = [(run(WING_U, z), wall) for z in (foot, *GROUND_ROWS)]
    east += [(run(WING_U, GLASS_Z, panes), glazing("glass", "low", panes)), (run(WING_U, FASCIA, panes), PLAIN_PANEL)]
    east += [(run(WING_U, WING_Z), PLAIN_ROOF)]
    east += [(run(low, WING_Z), PLAIN_ROOF), (strip(mid), PLAIN_ROOF), (strip(high), PLAIN_ROOF)]
    east += [(gutter(high), PLAIN_ROOF), (gutter(SKY_U), gable), (along(SKY_U), None)]
    west = [(run(-WING_U, z), wall) for z in GROUND_ROWS[::-1]] + [(run(-WING_U, foot), FLAT_CONCRETE)]
    west = [(run(-WING_U, FASCIA, panes), glazing("glass", "low", panes, True)), (run(-WING_U, GLASS_Z, panes), wall), *west]
    west = [(strip(-mid), PLAIN_ROOF), (run(-low, WING_Z), PLAIN_ROOF), (run(-WING_U, WING_Z), PLAIN_PANEL), *west]
    west = [(along(-SKY_U), gable), (gutter(-SKY_U), PLAIN_ROOF), (gutter(-high), PLAIN_ROOF), (strip(-high), PLAIN_ROOF), *west]
    solid, section = Solid("south wing"), east + west
    for (a, look), (b, _) in zip(section, section[1:] + section[:1]):
        weave(solid, a, b, look or slope)
    ends = Look("panel", "plain panel")  # both are hidden, by the podium and by the terminal
    cap(solid, [a[0] for a, _ in section], ends, (0, -1, 0))
    cap(solid, [a[-1] for a, _ in section], ends, (0, 1, 0))
    return solid


def build_side_wing(way):
    """The low side wing in the west (-1) or in the east (1), with the wall along its outer edge."""
    solid, foot, inner = Solid("side wing"), depth(2), WING_U - INTO
    section = [(inner, foot), *((SIDE_U, z) for z in ground_levels(foot, SIDE_TOP)), (SIDE_U - SIDE_WALL, SIDE_TOP)]
    section += [(SIDE_U - BEHIND, SIDE_ROOF), (inner, SIDE_ROOF)]
    if way < 0:
        section = [(-u, z) for u, z in section[::-1]]
    lines = [line((u, PODIUM_V[1] - WALL_IN - INTO, z), (u, WING_END, z)) for u, z in section]
    for i, (a, b) in enumerate(zip(lines, lines[1:] + lines[:1])):
        flat = section[i][1] == section[(i + 1) % len(section)][1] == SIDE_ROOF
        weave(solid, a, b, PLAIN_ROOF if flat else Look("concrete", upright_stone(1), grounded))
    for end, facing in ((0, -1), (-1, 1)):
        cap(solid, [a[end] for a in lines], Look("concrete", upright_stone(0)), (0, facing, 0))
    return solid


def west_outline():
    """The west block's outline with a point more beside either end of its lower wall.

    The low parapet turns both corners as far as the roof lies behind it, so that its top never lies hidden behind the higher one.
    """
    i, corners, deck = WEST_LOWERED, np.array(WEST), np.array(inset(WEST, BEHIND))
    ways = [normalised(corners[i] - corners[i - 1]), normalised(corners[i + 2] - corners[i + 1])]
    one, two = (tuple(corners[k] + way * ((deck[k] - corners[k]) @ way)) for k, way in zip((i, i + 1), ways))
    return [*WEST[:i], one, WEST[i], WEST[i + 1], two, *WEST[i + 2 :]]


def west_wall(a, b, low, high):
    """The cells and the Look of one row of the west block's walls. In the south the window fills whole panels."""
    south = a[1] == b[1] == WEST[0][1]
    cells, shown = panel_cells(a, b, WINDOW_U[0] - WEST[0][0] if south else 0.0)
    glazed = south and WINDOW_Z[0] <= low < WINDOW_Z[1]
    part = [(z - WINDOW_Z[0]) / (WINDOW_Z[1] - WINDOW_Z[0]) for z in (low, high)]
    return cells, lambda c, n: Look("band", ("window", 0, 1, *part)) if glazed and 1 <= c <= 3 else panels(low, high, *shown[c])


def weave_parapet(solid, outline):
    """The west block's parapet above WEST_LOW, but for its low stretch, and the steep edge of the roof behind it. Returns the roof's edge.

    That edge leans to the sun, so it takes the darker tone: in the roof's own it would be a white line seen from the cab.
    """
    rim, deck = inset(outline, PARAPET), [point(*p, WEST_ROOF) for p in inset(outline, BEHIND)]
    count, matt = len(outline), Look("gap", "plain panel")
    for i in range(count):
        j, a, b = (i + 1) % count, np.array(outline[i]), np.array(outline[(i + 1) % count])
        top = WEST_LOW if WEST_LOWERED <= i <= WEST_LOWERED + 2 else WEST_TOP
        cells, look = west_wall(a, b, WEST_LOW, WEST_TOP)
        outer, inner = line((*a, top), (*b, top), cells), [point(*rim[i], top), point(*rim[j], top)]
        if top > WEST_LOW:
            weave(solid, line((*a, WEST_LOW), (*b, WEST_LOW), cells), outer, look)
        solid.strip(outer, inner, matt.paint, (0, 0, 1), uv=lambda p: spot(matt.place))
        weave(solid, inner, [deck[i], deck[j]], TAN_ROOF)
    for i, way in ((WEST_LOWERED, (0, 1, 0)), (WEST_LOWERED + 3, (1, 0, 0))):
        foot, head = ([point(*p, z) for p in (outline[i], rim[i])] for z in (WEST_LOW, WEST_TOP))
        for corner in ([foot[0], head[0], head[1]], [foot[0], head[1], foot[1]], [foot[1], head[1], deck[i]]):
            paint_face(solid, corner, Look("panel", "plain panel"), facing=way)
    return [p for k, p in enumerate(deck) if not np.allclose(p, deck[k - 1])]


def build_west():
    """The west block: a stepped outline, panels with their joints, one window in the south, a parapet, and plant on the roof."""
    solid, foot, outline = Solid("west block"), depth(0), west_outline()
    levels = ground_levels(foot, *sorted({*WINDOW_Z, PANEL_HIGH, 2 * PANEL_HIGH, WEST_LOW}))
    low, _ = walls(solid, outline, levels, lambda a, b, r: west_wall(a, b, levels[r], levels[r + 1]))
    level(solid, low, foot, PLAIN_PANEL, up=False)
    deck = weave_parapet(solid, outline)
    level(solid, deck, WEST_ROOF, PLAIN_ROOF, put_boxes(solid, WEST_BOXES, WEST_ROOF, PLANT_SIDE, PLANT_TOP))
    return solid


def build_canopy():
    """The canopy on the west block's south side and its five posts. Its edge is pale (M)."""
    side, bottom = PLANT_SIDE, CANOPY_TOP - CANOPY_THICK
    across = (CANOPY_U[0] + 0.03, CANOPY_U[1])  # clear of the plane of the block's west wall
    found = [slab("canopy", across, (CANOPY_V[0], CANOPY_V[1] + INTO), bottom, CANOPY_TOP, side, PLAIN_ROOF, SOFFIT)]
    h, v = CANOPY_POST / 2, CANOPY_V[0] + 0.75
    for u in np.linspace(CANOPY_U[0] + 0.75, CANOPY_U[1] - 0.75, 5):
        found.append(block("canopy post", rectangle((u - h, u + h), (v - h, v + h)), bottom + INTO, lambda a, b: PLAIN_PANEL, PLAIN_PANEL))
    return found


def build_docks():
    """The middle docks with five shut openings in the south, their frames, and an awning over each."""
    solid, foot = Solid("middle docks"), depth(2)
    u, v = (DOCK_U[0] - INTO, DOCK_U[1] + 0.03), (DOCK_V[0], DOCK_V[1] + 0.03)
    levels = ground_levels(foot, *sorted({*OPENING_Z, PANEL_HIGH, 2 * PANEL_HIGH, DOCK_ROOF}))
    cuts = [u[0], *(c + way * OPENING_WIDE / 2 for c in DOCKS for way in (-1, 1)), u[1]]
    lit = [2 * DOCKS.index(c) + 1 for c in (0.0, 6.1)]

    def look(a, b, r):
        low, high = levels[r], levels[r + 1]
        if b[0] < a[0] + 1e-6:
            return panel_wall(a, b, low, high)
        part = [(z - OPENING_Z[0]) / (OPENING_Z[1] - OPENING_Z[0]) for z in (low, high)]
        shut = OPENING_Z[0] <= low < OPENING_Z[1]

        def cell(c, n):
            """The openings are the odd cells. Halfway between two of them an upright joint parts the wall (M)."""
            if c % 2:
                return Look("gap", ("dock lit" if c in lit else "dock dark", 0, 1, *part)) if shut else panels(low, high, 0.05, 0.45)
            half = (cuts[c + 1] - cuts[c]) / (4 * PANEL_WIDE)
            return panels(low, high, 0.5 - half, 0.5 + half) if 0 < c < n - 1 else panels(low, high, 0.1, 0.3)

        return [(p - u[0]) / (u[1] - u[0]) for p in cuts], cell

    low, head = walls(solid, rectangle(u, v), levels, look)
    level(solid, low, foot, PLAIN_PANEL, up=False)
    level(solid, head, DOCK_ROOF, PLAIN_ROOF)
    return [solid, *(awning(c) for c in DOCKS), *(frame(c) for c in DOCKS)]


def awning(middle):
    across, along = (middle - AWNING_WIDE / 2, middle + AWNING_WIDE / 2), (AWNING_V, DOCK_V[0] + INTO)
    return slab("awning", across, along, AWNING_TOP - AWNING_THICK, AWNING_TOP, PLANT_SIDE, PLAIN_ROOF)


def frame(middle):
    """The frame round one opening of the docks, standing proud of the wall, in the wall's own colour."""
    solid, look = Solid("dock frame"), Look("panel", "plain panel")
    half, (low, high) = OPENING_WIDE / 2, OPENING_Z
    front, back = DOCK_V[0] - FRAME_PROUD, DOCK_V[0] + INTO
    loop = lambda x, z, v: [point(middle + a * (half + x), v, b) for a, b in ((-1, low - z), (1, low - z), (1, high + z), (-1, high + z))]
    outer, inner = ([loop(x, z, v) for v in (front, back)] for x, z in ((FRAME_SIDE, FRAME), (0.0, 0.0)))
    centre = point(middle, 0, (low + high) / 2)
    for i in range(4):
        j = (i + 1) % 4
        away = ((outer[0][i] + outer[0][j]) / 2 - centre) * [1, 0, 1]
        paint_face(solid, [outer[0][i], outer[0][j], inner[0][j], inner[0][i]], look, facing=(0, -1, 0))
        paint_face(solid, [outer[1][i], outer[1][j], inner[1][j], inner[1][i]], look, facing=(0, 1, 0))
        paint_face(solid, [outer[0][i], outer[0][j], outer[1][j], outer[1][i]], look, facing=away)
        paint_face(solid, [inner[0][i], inner[0][j], inner[1][j], inner[1][i]], look, facing=-away)
    return solid


def glass_row(long, posts, first=0.0):
    """How the east block's row of glass parts: the cuts from 0 to long, and what stands between them. The glass begins at first."""
    cuts, kinds = [0.0], []
    ends = [(first, "wall"), *((p + way * EAST_POST / 2, kind) for p in posts for way, kind in ((-1, "pane"), (1, "post"))), (long, "pane")]
    for at, kind in ends:
        at = min(max(at, 0.0), long)
        if at > cuts[-1] + 1e-6:
            cuts.append(at)
            kinds.append(kind)
    return cuts, kinds


def east_glass(a, b, pane):
    """The cells and the Look of the glass in the south or in the east wall. pane gives the Look of a pane by its number, from the west end on."""
    long, south = float(np.linalg.norm(b - a)), axis_of(a, b) == 0
    posts = [u - a[0] for u in EAST_POSTS_SOUTH] + [long] if south else list(np.arange(0, long, EAST_POST_EVERY))
    cuts, kinds = glass_row(long, posts, EAST_GLASS_FROM - a[0] if south else 0.0)
    number = [kinds[:c].count("pane") + (0 if south else len(EAST_POSTS_SOUTH) + 1) for c in range(len(kinds))]
    fixed = {"wall": PLAIN_PANEL, "post": Look("panel", "plain panel", POST_TONE)}
    return [c / long for c in cuts], lambda c, n: fixed.get(kinds[c]) or pane(number[c], n)


def build_east():
    """The east block: glass set back under a ledge that runs round the foot of an upright fascia, over a concrete wall."""
    solid, foot = Solid("east block"), depth(3)
    (west, east), (south, north) = EAST_U, EAST_V
    plans = [rectangle((west, u), (v, north)) for u, v in (EAST_GLASS_AT, (east, south), EAST_LEDGE_AT)]
    back, roof, ledge = (split(p, plans[:i] + plans[i + 1 :]) for i, p in enumerate(plans))
    levels = ground_levels(foot, *EAST_GLASS, EAST_LEDGE[0])
    pane = glazing("band", "east", 14)  # one row round the corner: 5 panes in the south, then 9 in the east

    def look(a, b, r):
        outside = a[1] == b[1] == EAST_GLASS_AT[1] or a[0] == b[0] == EAST_GLASS_AT[0]
        return east_glass(a, b, pane) if outside and levels[r] == EAST_GLASS[0] else (1, PLAIN_PANEL)

    def fascia(a, b, r):
        free = a[1] == b[1] == south or a[0] == b[0] == east
        return (round(np.linalg.norm(b - a) / 6), Look("panel", "fascia")) if free else (1, PLAIN_PANEL)

    low, wall_top = walls(solid, back, levels, look)
    ledge_foot, ledge_top = walls(solid, ledge, EAST_LEDGE, lambda a, b, r: (1, PLAIN_PANEL))
    roof_foot, roof_top = walls(solid, roof, (EAST_LEDGE[1], EAST_ROOF), fascia)
    level(solid, low, foot, FLAT_CONCRETE, up=False)
    level(solid, ledge_foot, EAST_LEDGE[0], SOFFIT, [wall_top], up=False)
    level(solid, ledge_top, EAST_LEDGE[1], PLAIN_ROOF, [roof_foot])
    level(solid, roof_top, EAST_ROOF, PLAIN_ROOF, put_boxes(solid, EAST_BOXES, EAST_ROOF, PLANT_SIDE, PLANT_TOP))
    return [solid, east_wall()]


def east_wall():
    """The concrete wall under the east block's glass: a lip, a neck, a leaning face and a plinth, round the south-east corner.

    Its section is given as height, v in the south and u in the east. In the west the lip runs on over an upright wall of panels.
    """
    solid, foot, north = Solid("east block's wall"), depth(2), EAST_V[1] - 0.03
    lip, neck, plinth = EAST_WALL
    inner = [(z, EAST_GLASS_AT[1] + INTO, EAST_GLASS_AT[0] - INTO) for z in (foot, *GROUND_ROWS, lip[0])]
    part = (GROUND_ROWS[-1] - plinth[0]) / (neck[0] - plinth[0])
    bend = tuple(p + part * (n - p) for p, n in zip(plinth, neck))
    low = (bend, plinth, *((z, *plinth[1:]) for z in (*GROUND_ROWS[2::-1], foot)), (foot, *neck[1:]))
    section, upright = [*inner, lip, neck, *low], [*inner, lip, neck, *((z, *neck[1:]) for z, _, _ in low)]
    south = lambda u, shape=section: [point(u, v, z) for z, v, _ in shape]
    east = lambda v: [point(u, v, z) for z, _, u in section]
    beside = lambda middle: (middle - JOINT_WIDE / 2, middle + JOINT_WIDE / 2)
    posts = [u for u in EAST_POSTS_SOUTH if u > EAST_WALL_FROM]
    turns = np.arange(EAST_GLASS_AT[1] + EAST_POST_EVERY, north - 1, EAST_POST_EVERY)
    rings = [south(EAST_U[0] - 0.04, upright), south(EAST_WALL_FROM, upright), south(EAST_WALL_FROM)]
    rings += [south(u) for post in posts for u in beside(post)] + [[point(u, v, z) for z, v, u in section]]
    corner = len(rings) - 1
    rings += [east(v) for turn in turns for v in beside(turn)] + [east(north)]
    joints = {3 + 2 * k for k in range(len(posts))} | {corner + 1 + 2 * k for k in range(len(turns))}
    tone = lambda leg: lambda p: ground_shade(p[2]) * (JOINT_TONE if leg in joints else 1.0)
    for leg, (one, two) in enumerate(pairwise(rings)):
        place = upright_stone(0, posts[0]) if leg < corner else upright_stone(1, turns[0])
        for i in range(len(section)):
            j = (i + 1) % len(section)
            look = PLAIN_PANEL if leg == 0 and i > len(inner) else Look("concrete", place, tone(leg))
            paint_face(solid, [one[i], one[j], two[j], two[i]], look)
    cap(solid, rings[0], PLAIN_PANEL, (-1, 0, 0), axis=1)
    cap(solid, rings[-1], Look("concrete", upright_stone(0), grounded), (0, 1, 0))
    return solid


def build_low():
    """Side blocks beside the podium, the low link behind the docks and the low block behind the west one. Each runs under the podium to its wall."""
    under = PODIUM_U - WALL_IN - INTO
    (west_u, west_v), (east_u, east_v), panelled = SIDE_WEST, SIDE_EAST, lambda a, b: PLAIN_PANEL
    (left, right), (south, north), gap = BEHIND_U, BEHIND_V, LINK_V[1]  # gap: the podium's south edge, where both blocks turn in under it
    behind = [(left, south - INTO), (right, south - INTO), (right, gap - INTO), (-under, gap - INTO), (-under, north), (left, north)]
    link = [(LINK_WEST - 0.03, LINK_V[0] - INTO), (DOCK_U[1] + INTO, LINK_V[0] - INTO), (DOCK_U[1] + INTO, -under), (-under - INTO, -under)]
    link += [(-under - INTO, gap), (right - INTO, gap), (right - INTO, south), (LINK_WEST - 0.03, south)]
    return [
        block("west side block", rectangle((west_u[0], -under), west_v), SIDE_BLOCK_TOP, top=TAN_ROOF, step=1),
        block("east side block", rectangle((under, east_u[1]), (east_v[0] - INTO, east_v[1])), SIDE_BLOCK_TOP, top=TAN_ROOF, step=1),
        block("link", link, LINK_ROOF, panelled, step=1),
        block("block behind the west one", behind, BEHIND_TOP, panelled, step=2),
    ]
