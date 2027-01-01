"""KJFK TWA Hotel wings: what stands on the two roofs.

Every block is a stack of loops, one over the other, each with the same number of points. Its top falls toward the block's middle, and its foot
ends below the deck. What stands on a block rises from a hole in its top, so that no top runs on unseen behind a wall: the app would draw it
through that wall as dashes. "brief" is docs/modelling/briefs/kjfk-hotel-wings.md; "chosen" was settled here.
"""

from itertools import pairwise

import numpy as np
from common.mesh import Solid, inset
from kjfk import hotel_wings_pictures as pictures
from kjfk.hotel_wings_plan import (
    BAR,
    BAR_GLASS,
    BAR_PAST,
    BAR_ROOF,
    BAR_STEP,
    BAR_STEP_IN,
    BOXES,
    COOLING,
    COOLING_FRAME,
    COOLING_TRAY,
    COURT_D,
    COURT_S,
    EAVE_IN,
    EAVE_OUT,
    EAVE_THICK,
    FALL,
    FAN,
    FAN_RIM,
    FANS,
    GALLERY,
    INTO_WALL,
    LOUVRE,
    LOUVRE_FOOT,
    LOUVRE_GAP,
    LOUVRES,
    PANE,
    PLANS,
    POOL_DECK,
    POOL_HEIGHT,
    POOL_LINE,
    POOL_RIM,
    POOL_SIZE,
    ROOF,
    SCREEN,
    SCREEN_THICK,
    WHITE_BLOCK,
    WHITE_HIGHER,
    Box,
    counter_clockwise,
    unit,
)  # fmt: skip

LONGEST = 5.0  # metres of a wall that is straight on plan: 0.04 m from the arc (chosen)
FAN_SIDES = 20
TOP_TONE = {"plant_grey": 0.92}  # its tops lie open to the sky and came out 2 L* over the brief's range in the app
BULGE = 0.01  # metres that the middle of a box's end stands out: three corners in one line would leave slivers open round a hole (chosen)
VALLEY_EVERY = 1.5  # metres between points along the lowest line of a top with holes (chosen)


def wrap(solid, loops, paint, uv=None):
    """Joins loops, each anticlockwise from above, by bands of faces. paint and uv get the band and the edge of a face."""
    for band, (one, two) in enumerate(pairwise(loops)):
        for e in range(len(one)):
            f = (e + 1) % len(one)
            solid.face([one[e], one[f], two[f], two[e]], paint(band, e), uv(band, e) if uv else None)


def at_height(outline, height):
    """Places seen from above, put at a height over the roof: a number, or a function of x and y."""
    over = height if callable(height) else lambda x, y: height
    return [np.array([p[0], p[1], ROOF + over(p[0], p[1])]) for p in outline]


class Patch:
    """A box's plan: places at cuts along the wing and across it, and the loop round them."""

    def __init__(self, box, cuts=None):
        self.box, self.plan = box, PLANS[box.wing]
        self.long = self.plan.length(np.mean(box.d))
        steps = int(np.ceil((box.s[1] - box.s[0]) * self.plan.length(box.d[1]) / LONGEST))
        self.s = np.linspace(*box.s, steps + 1) if cuts is None else np.asarray(cuts)
        self.middle = self.plan.depth(np.mean(box.s)) / 2
        self.d = [box.d[0], *([self.middle] if box.d[0] < self.middle < box.d[1] else []), box.d[1]]
        self.reach = max(abs(d - self.middle) for d in box.d)
        columns, rows = len(self.s) - 1, len(self.d) - 1
        self.edges = [  # the grid's points round the box, each with the side and the column that begin there
            *((i, 0, "inner", i) for i in range(columns)), *((columns, j, "east", j) for j in range(rows)),
            *((i, rows, "outer", i - 1) for i in range(columns, 0, -1)), *((0, j, "west", j - 1) for j in range(rows, 0, -1)),
        ]  # fmt: skip
        if box.wing == "south wing":  # there d runs the other way round: the loop turns, and each edge keeps its side
            turned = self.edges[::-1]
            self.edges = [(*turned[k][:2], *turned[(k + 1) % len(turned)][2:]) for k in range(len(turned))]

    def falling(self, height):
        """The height of a top over the roof, which falls toward the block's middle from its farther edge."""
        return lambda x, y: height - FALL * max(self.reach - abs(self.plan.into(x, y) - self.middle), 0)

    def grid(self, height, out=0.0):
        """The places of all cuts at a height over the roof, moved outward by out."""
        s, d = self.s.copy(), np.array(self.d, float)
        s[[0, -1]] += np.array([-out, out]) / self.long
        d[[0, -1]] += -out, out
        swell = np.array([BULGE if a in (s[0], s[-1]) else 0 for a in s]) * np.where(s == s[0], -1, 1) / self.long
        inner = lambda j: 0 < j < len(d) - 1
        return np.array([at_height([self.plan.at(a + more * inner(j), b) for j, b in enumerate(d)], height) for a, more in zip(s, swell)])

    def loop(self, grid):
        return [grid[i, j] for i, j, _, _ in self.edges]

    def side(self, e):
        return self.edges[e][2:]

    def valley(self):
        """Points along the lowest line of the top, for a lid that is laid over holes."""
        count = int((self.box.s[1] - self.box.s[0]) * self.long / VALLEY_EVERY)
        return [self.plan.at(s, self.middle) for s in np.linspace(*self.box.s, count + 2)[1:-1]] if len(self.d) == 3 else []


def close(solid, grid, paint, up):
    """A lid or an underside over a grid."""
    for i in range(len(grid) - 1):
        for j in range(len(grid[0]) - 1):
            corner = [grid[i, j], grid[i + 1, j], grid[i + 1, j + 1], grid[i, j + 1]]
            solid.face(corner, paint, shade=TOP_TONE.get(paint, 1.0) if up else 1.0, facing=(0, 0, 1 if up else -1))


def block(box, bands=(), *, paint=None, uv=None, cuts=None, falls=True, holes=()):
    """A box with a lid that falls to the middle. bands are heights, each with how far the wall has moved outward there.

    holes are loops left open in the lid, where something else of the same shape goes on."""
    solid, patch = Solid(f"{box.wing}: {box.name}"), Patch(box, cuts)
    lid = patch.falling(box.height) if falls else box.height
    levels = [(box.foot, 0.0), *bands]
    levels.append((lid, levels[-1][1]))
    grids = [patch.grid(*level) for level in levels]
    look = (lambda band, e: paint(band, *patch.side(e))) if paint else lambda band, e: box.paint
    wrap(solid, [patch.loop(g) for g in grids], look, uv and (lambda band, e: uv(band, *patch.side(e))))
    close(solid, grids[0], box.paint, up=False)
    if holes:
        tone = TOP_TONE.get(box.paint, 1.0)
        solid.flat(patch.loop(grids[-1]), lambda x, y: ROOF + lid(x, y), box.paint, holes, patch.valley(), shade=lambda p: tone)
    else:
        close(solid, grids[-1], box.paint, up=True)
    return solid, lid


def plain(box):
    return block(box)[0]


def gallery():
    """The long white gallery with sixteen dark louvres, in pairs, flush in its inner side."""
    long = PLANS[GALLERY.wing].length(GALLERY.d[0])
    pitch = (GALLERY.s[1] - GALLERY.s[0]) * long / (LOUVRES // 2)
    edge = (pitch - 2 * LOUVRE[0] - LOUVRE_GAP) / 2
    marks = np.cumsum([edge, LOUVRE[0], LOUVRE_GAP, LOUVRE[0]])
    cuts = [GALLERY.s[0], *(GALLERY.s[0] + (pitch * p + m) / long for p in range(LOUVRES // 2) for m in marks), GALLERY.s[1]]
    dark = lambda band, side, column: "dark_gap" if side == "inner" and band == 1 and column % 2 else GALLERY.paint
    return block(GALLERY, [(LOUVRE_FOOT, 0), (LOUVRE_FOOT + LOUVRE[1], 0)], paint=dark, cuts=cuts)[0]


def cooling():
    """A dark open frame under a pale tray with eight round fans."""
    tray, plan = COOLING._replace(height=COOLING_TRAY), PLANS[COOLING.wing]
    turn = 2 * np.pi * np.arange(FAN_SIDES) / FAN_SIDES
    ring = lambda centre, radius: centre + radius * np.column_stack([np.cos(turn), np.sin(turn)])
    centres = [plan.at(s, d) for s in FANS[0] for d in FANS[1]]
    frame = lambda band, side, column: "dark_gap" if band == 0 else COOLING.paint
    solid, lid = block(tray, [(COOLING_FRAME, 0)], paint=frame, holes=[ring(c, FAN) for c in centres])
    for centre in centres:
        wide, rim = ring(centre, FAN), ring(centre, FAN - FAN_RIM)
        loops = at_height(wide, lid), at_height(wide, COOLING.height), at_height(rim, COOLING.height)
        wrap(solid, loops, lambda band, e: COOLING.paint)
        solid.face(loops[-1], "dark_gap")
    return solid


def white_block():
    """The white block at the east end, with its higher part."""
    patch = Patch(WHITE_HIGHER)
    top = patch.grid(patch.falling(WHITE_HIGHER.height))
    solid, lid = block(WHITE_BLOCK, holes=[patch.loop(top)])
    wrap(solid, [at_height(patch.loop(top), lid), patch.loop(top)], lambda band, e: WHITE_HIGHER.paint)
    close(solid, top, WHITE_HIGHER.paint, up=True)
    return solid


def screen():
    """The pale wall round the plant yard: one shape, open in its middle."""
    solid, patch = Solid(f"{SCREEN.wing}: {SCREEN.name}"), Patch(SCREEN)
    around = ((SCREEN.foot, 0), (SCREEN.height, 0), (SCREEN.height, -SCREEN_THICK), (SCREEN.foot, -SCREEN_THICK), (SCREEN.foot, 0))
    wrap(solid, [patch.loop(patch.grid(*level)) for level in around], lambda band, e: SCREEN.paint)
    return solid


def bar_outline(plan):
    """The bar's walls on plan, from the west end of the inner side round: each point, and what the wall that begins there is, with its number."""
    long = plan.length(np.mean(BAR.d))
    steps = [2 * max(round((b - a) * long / PANE / 4), 1) for a, b in pairwise((BAR.s[0], BAR_STEP, BAR.s[1]))]
    west, east = np.linspace(BAR.s[0], BAR_STEP, steps[0] + 1), np.linspace(BAR_STEP, BAR.s[1], steps[1] + 1)
    wide, narrow = BAR.d, (BAR.d[0] + BAR_STEP_IN, BAR.d[1] - BAR_STEP_IN)
    found = [
        *((plan.at(s, wide[0]), "wall", 0) for s in west), *((plan.at(s, narrow[0]), "wall", 0) for s in east),
        *((plan.at(s, narrow[1]), "window", k) for k, s in enumerate(east[::-1])),
        *((plan.at(s, wide[1]), "window", k + 4) for k, s in enumerate(west[::-1])),
    ]  # fmt: skip
    for k in (len(west) + 2 * len(east) - 1, len(found) - 1):  # the last point of each row of windows begins a plain wall
        found[k] = (found[k][0], "wall", 0)
    # Along the south wing d runs to the right of s: the loop turns, and each wall keeps what it is.
    turned = found[::-1]
    return [(turned[k][0], *turned[(k + 1) % len(turned)][1:]) for k in range(len(turned))]


def bar():
    """The bar under its red roof with the open court, glass toward the outer front, and the white eave over that."""
    plan, solid = PLANS[BAR.wing], Solid(f"{BAR.wing}: bar")
    walls = bar_outline(plan)
    plain_line = [tuple(p) for p, _, _ in walls]
    past = inset(plain_line, -BAR_PAST)
    top = Patch(BAR).falling(BAR.height)
    under = BAR.height - BAR_ROOF
    levels = (plain_line, BAR.foot), (plain_line, BAR_GLASS[0]), (plain_line, BAR_GLASS[1]), (plain_line, under), (past, under), (past, top)
    window = lambda band, e: band == 1 and walls[e][1] == "window"
    wrap(
        solid,
        [at_height(*level) for level in levels],
        lambda band, e: "hotel_glass" if window(band, e) else BAR.paint,
        lambda band, e: pictures.bar_pane(walls[e][2]) if window(band, e) else None,
    )
    solid.flat(plain_line, lambda x, y: ROOF + BAR.foot, BAR.paint, up=False)
    court = Patch(Box("court", BAR.wing, COURT_S, COURT_D, BAR.height, "roof_pale"))
    field, lid = court.loop(court.grid(top)), lambda x, y: ROOF + top(x, y)
    solid.flat(past, lid, BAR.paint, [field], Patch(BAR).valley())
    solid.flat(field, lid, court.box.paint, loose=court.valley())
    short = EAVE_IN / plan.length(BAR.d[1])
    place = (BAR.s[0] + short, BAR_STEP - short), (BAR.d[1], BAR.d[1] + EAVE_OUT)
    eave = Box("eave", BAR.wing, *place, BAR_GLASS[1] + EAVE_THICK, "box_white", BAR_GLASS[1])
    return [solid, block(eave, falls=False)[0]]


def pool_deck():
    """The white deck, which runs on a little into the bar, and the pool in it, flush with its rim."""
    one, two = np.array(POOL_LINE)
    way = unit(two - one)
    left, middle = np.array([-way[1], way[0]]), (one + two) / 2

    def outline(more):
        a, b = POOL_SIZE[0] / 2 + more, POOL_SIZE[1] / 2 + more
        return counter_clockwise([middle + x * way + y * left for x, y in ((-a, -b), (a, -b), (a, b), (-a, b))])

    start = POOL_DECK.s[0] - INTO_WALL / PLANS[POOL_DECK.wing].length(np.mean(POOL_DECK.d))
    solid, lid = block(POOL_DECK._replace(s=(start, POOL_DECK.s[1])), holes=[outline(POOL_RIM)])
    loops = at_height(outline(POOL_RIM), lid), at_height(outline(POOL_RIM), POOL_HEIGHT), at_height(outline(0), POOL_HEIGHT)
    wrap(solid, loops, lambda band, e: POOL_DECK.paint)
    solid.face(loops[-1], "pool_water")
    return solid


def build():
    return [*(plain(box) for box in BOXES), gallery(), cooling(), white_block(), screen(), *bar(), pool_deck()]
