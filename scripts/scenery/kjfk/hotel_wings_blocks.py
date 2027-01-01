"""KJFK TWA Hotel wings: the two glass blocks with their roofs, the four end walls and the links to the flight tubes.

"brief" is docs/modelling/briefs/kjfk-hotel-wings.md; "chosen" was settled here.
"""

from itertools import pairwise

import numpy as np
from common.mesh import Solid, extrude, ground_shade
from kjfk import hotel_wings_pictures as pictures
from kjfk.hotel_wings_plan import (
    BASE,
    DECK_FROM,
    DIP,
    FOOT,
    INTO_WALL,
    KNEE,
    KNEE_DROP,
    LINK,
    PARAPET,
    PAST,
    PLANS,
    ROOF,
    ROW,
    ROWS,
    SAG,
    SHORT,
    SIDES,
    TOP,
    WALL,
    counter_clockwise,
)  # fmt: skip
from kjfk.hotel_wings_rooms import FRONTS

PLINTH_ROWS = FOOT, 0.0, 0.15, 0.30, BASE  # where the darkening at the ground changes (common.mesh.GROUND_ROWS)
GLASS_ROWS = *(BASE + ROW * r for r in range(ROWS + 1)), TOP
DECK_STEPS = 22  # points along the deck's lowest line: less than 0.05 m from the arc


def lifted(line, height):
    """A line of places at a height. Inside the end walls the block's top and foot give way, for the walls end there too."""
    z = np.full(len(line), float(height))
    if height in (TOP, FOOT):
        z[[0, -1]] += DIP if height == FOOT else -DIP
    return np.column_stack([line, z])


def build_front(solid, plan, side):
    """One curved wall: plain foot, seven rows of rooms, the short row."""
    line = plan.run(side)
    centre, sign = np.append(plan.arcs[side].centre, 0), -1 if side == "inner" else 1
    last = len(line) - 2
    strings = FRONTS[plan.wing.name, side]
    levels = [(z, "plinth", None) for z in PLINTH_ROWS[:-1]] + [(z, "hotel_glass", r) for r, z in enumerate(GLASS_ROWS[:-1])]
    for (low, paint, row), high in zip(levels, (*PLINTH_ROWS[1:], *GLASS_ROWS[1:])):
        below, above = lifted(line, low), lifted(line, high)
        for k in range(len(line) - 1):
            corner = [below[k], below[k + 1], above[k + 1], above[k]]
            uvs = None
            if row is not None:
                first, count = min(2 * max(k - 1, 0), plan.panes[side] - 1), 0 if k in (0, last) else min(2, plan.panes[side] - 2 * (k - 1))
                uvs = pictures.pane(strings, row, first, count)
            solid.face(corner, paint, uvs, None, [ground_shade(p[2]) for p in corner], sign * (sum(corner) / 4 - centre) * [1, 1, 0])


def build_deck(solid, plan):
    """The parapets, and the deck between them, which falls to its middle."""
    shares = np.linspace(0, 1, DECK_STEPS + 1)
    middle = (plan.run("inner", KNEE, shares) + plan.run("outer", KNEE, shares)) / 2
    for side in SIDES:
        outside, back, foot, knee = (plan.run(side, into) for into in (0, PARAPET, DECK_FROM, KNEE))
        lines = lifted(outside, TOP), lifted(back, TOP), lifted(foot, ROOF), lifted(knee, ROOF - KNEE_DROP)
        for one, two in pairwise(lines):
            for k in range(len(one) - 1):
                solid.face([one[k], one[k + 1], two[k + 1], two[k]], "roof_pale", facing=(0, 0, 1))
        solid.strip(lines[-1], lifted(middle, ROOF - SAG), "roof_pale", (0, 0, 1))
    return middle


def build_ends(solid, plan, middle):
    """The block's two ends, which the end walls hide, and its underside."""
    lines = {side: [plan.run(side, into) for into in (0, PARAPET, DECK_FROM, KNEE)] for side in SIDES}
    solid.strip(*(lifted(lines[side][0], FOOT) for side in SIDES), "plinth", (0, 0, -1))
    for end in (0, 1):
        k, (_, _, inward, _) = -end, plan.ends[end]
        face = lambda *corner, out=-inward: solid.face(corner, "plinth", facing=(*out, 0))
        at = lambda side, line, z, k=k: lifted(lines[side][line], z)[k]
        for low, high in pairwise((*PLINTH_ROWS, *GLASS_ROWS[1:-1])):
            face(at("inner", 0, low), at("outer", 0, low), at("outer", 0, high), at("inner", 0, high))
        valley, (one, two) = lifted(middle, ROOF - SAG)[k], (at(side, 0, SHORT) for side in SIDES)
        face(one, two, valley)
        for side, corner in zip(SIDES, (one, two)):
            edge = [at(side, 0, TOP), at(side, 1, TOP), at(side, 2, ROOF), at(side, 3, ROOF - KNEE_DROP), valley]
            for a, b in pairwise(edge):
                face(corner, a, b)


def build_block(plan):
    solid = Solid(f"{plan.wing.name}: glass block")
    for side in SIDES:
        build_front(solid, plan, side)
    build_ends(solid, plan, build_deck(solid, plan))
    return solid


def end_wall(plan, end, past=PAST):
    """A plain slab along the line between two corners, a little proud of the glass."""
    one, way, inward, width = plan.ends[end]
    near, far = one - past * way, one + (width + past) * way
    outline = counter_clockwise([near, far, far + WALL * inward, near + WALL * inward])
    return extrude(
        f"{plan.wing.name}: {('west', 'east')[end]} end wall", outline, FOOT, TOP, "end_wall",
        uv=pictures.flutes, swatch={"end_wall": pictures.CREST},
    )  # fmt: skip


def link(plan):
    """The plain dark passage from the east end wall to the flight tube."""
    one, _, inward, _ = plan.ends[1]
    outline = np.array(plan.wing.link, float)
    at_wall = np.abs((outline - one) @ inward) < 0.1
    outline[at_wall] += np.outer(INTO_WALL - (outline[at_wall] - one) @ inward, inward)
    return extrude(f"{plan.wing.name}: link", counter_clockwise(outline), FOOT, LINK, "plinth")


def build():
    return [part for plan in PLANS.values() for part in (build_block(plan), end_wall(plan, 0), end_wall(plan, 1), link(plan))]
