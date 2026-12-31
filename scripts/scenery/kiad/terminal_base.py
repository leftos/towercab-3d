"""What the Main Terminal's hall stands on: base, airside corridor and both road decks as one closed shape, and what lies on them."""

from itertools import pairwise
from typing import NamedTuple

import numpy as np
from common.mesh import GROUND_ROWS, Solid, ground_shade, inside
from common.textures import to_linear
from kiad.terminal_pictures import CORRIDOR_PANES, PLAIN, along_sheet, on_sheet
from kiad.terminal_shapes import filled, loft
from kiad.terminal_sizes import (
    CANOPIES,
    CANOPY_TINT,
    CORRIDOR_BACK,
    CORRIDOR_ROOF,
    DARK_RUNS,
    EAST_BLOCK,
    END,
    FLOOR,
    GLASS_HEAD,
    GLASS_SILL,
    GUTTER_FLOOR,
    HALL_END,
    HALL_FLOOR,
    JOINT_FACE,
    MIDDLE,
    MIDDLE_FACE,
    MIDDLE_ROOF,
    PANE,
    RAIL,
    RAIL_POST,
    RAIL_TOP,
    RAIL_V,
    ROAD_FOOT,
    ROAD_WALL_TINT,
    ROADS,
    ROOF_TINT,
    SKIRT,
    SKYLIGHT,
    SKYLIGHT_CUT,
    SKYLIGHT_CUTS,
    SKYLIGHT_RUNS,
    SKYLIGHTS,
    SOUTH_FACE,
    STEP_U,
    STEP_V,
    STRIP_TOP,
    STRIP_U,
    TEETH,
    TEETH_U,
    TERRACE,
    TILE,
    TILED,
    TURN_DOWN,
    YARD,
    YARD_SHADE,
)


class Edge(NamedTuple):
    """A corner of a section, and what the stretch from it to the next one is made of."""

    v: float
    h: float
    material: str
    top: bool = True  # a level top turns down at the model's ends


ROWS = (*GROUND_ROWS, YARD)
AIRSIDE = 45.0  # concrete walls south of this belong to the airside base


def with_rows(loop):
    """The section with a corner wherever it crosses a height at which the darkening at the ground changes, or at the yard's height."""
    found = []
    for a, b in zip(loop, loop[1:] + loop[:1]):
        found.append(a)
        low, high = sorted((a.h, b.h))
        cuts = [z for z in ROWS if low + 1e-6 < z < high - 1e-6]
        for z in cuts if a.h < b.h else cuts[::-1]:
            found.append(Edge(a.v + (b.v - a.v) * (z - a.h) / (b.h - a.h), z, a.material, False))
    return found


def concrete_wall(along, h, airside=False):
    """A wall's place in the tile, whose joints run level. On the airside they stand upright."""
    return ((h - 2.0) / TILE, along / TILE) if airside else (along / TILE, (h - 2.0) / TILE)


def yard_tone(points, airside):
    """The airside base is darker below the real yard's height, with a hard line there."""
    return YARD_SHADE if airside and np.mean([p[2] for p in points]) < YARD else 1.0


def painted(material):
    return ROOF_TINT if material == "roof_white" else 1.0


class Carried:
    """A closed shape carried along u, with one section after another. A wall closes each step between two sections."""

    def __init__(self, name, grounded, yard):
        self.solid, self.grounded, self.yard = Solid(name), grounded, yard

    def shade(self, p, outside):
        return ground_shade(p[2]) if self.grounded and outside else 1.0

    def spot(self, material, p, wall, airside):
        if material == "road_wall":
            return on_sheet("road_wall", 0.5, 0.5)
        if material in TILED:
            return concrete_wall(p[0], p[2], airside) if wall else (p[1] / TILE, p[0] / TILE)  # the joints of a deck run across it
        return PLAIN

    def stretch(self, a, b, one, two, glass=None, outer=()):
        """The faces between two places along u. one and two are the section at either end."""
        for i, edge in enumerate(one):
            j = (i + 1) % len(one)
            corner = [np.array([u, s[k].v, s[k].h]) for u, s, k in ((a, one, i), (b, two, i), (b, two, j), (a, one, j))]
            out = np.array([0, -(one[j].h - edge.h), one[j].v - edge.v])
            wall = abs(out[1]) > abs(out[2])
            material, tint = edge.material, 1.0
            outside = wall and any(abs(edge.v - v) < 0.01 and abs(one[j].v - v) < 0.01 for v in outer)
            airside = wall and edge.material == "wall_concrete" and edge.v < self.yard
            shades = [self.shade(p, outside) * yard_tone(corner, airside) * painted(material) for p in corner]
            if material == "road_wall":
                material, tint = "shell_paint", ROAD_WALL_TINT
                shades = [tint] * 4
            places = [glass(p, (a + b) / 2) if glass and material == "low_glass" else self.spot(edge.material, p, wall, airside) for p in corner]
            self.solid.face(corner, material, places, None, shades, out)

    def close(self, u, outline, way, material, yard=None):
        """A wall across u over an outline of (v, h). As far north as yard it belongs to the airside base."""
        points, edges = list(outline), []
        if yard:
            seam = tuple(i for i, p in enumerate(points) if abs(p[0] - yard) < 1e-6)
            edges = [seam] if seam else []
        for z in ROWS:
            row = sorted((p[0], i) for i, p in enumerate(points) if abs(p[1] - z) < 1e-6)
            edges += [(i, j) for (v, i), (w, j) in pairwise(row) if inside(((v + w) / 2, z), points)]
        for face in filled(points, edges):
            corner = [np.array([u, *p]) for p in face]
            places = [concrete_wall(p[1], p[2], bool(yard)) if material in TILED else PLAIN for p in corner]
            tone = yard_tone(corner, yard and np.mean([p[1] for p in corner]) < yard) * painted(material)
            self.solid.face(corner, material, places, None, [self.shade(p, True) * tone for p in corner], (way, 0, 0))


def lowered(loop):
    return [e._replace(h=e.h - TURN_DOWN) if e.top and e.h > 0.5 else e for e in loop]


def flat(loop):
    return [(e.v, e.h) for e in loop]


def base_sections():
    """The sections beyond the end walls, of the terraces, of the corridor, beside its middle, at the step in its roof, and of the middle."""
    roads = [Edge(v, h, material, h != 4.3) for v, h, material in ROADS]
    floor = [Edge(v, h, "deck_concrete") for v, h in HALL_FLOOR]
    wall = lambda v, heights, materials: [Edge(v, h, m, False) for h, m in zip(heights, materials)]
    grey, concrete = "airside_grey", "wall_concrete"
    band = FLOOR - 0.55
    terrace = [Edge(45.0, SKIRT, grey, False), Edge(45.0, band, grey, False), Edge(SOUTH_FACE, band, "deck_concrete", False),
               Edge(SOUTH_FACE, FLOOR - TURN_DOWN, "deck_concrete"), Edge(SOUTH_FACE + 1, FLOOR, "deck_concrete"),
               Edge(CORRIDOR_BACK, FLOOR, "deck_concrete")]  # fmt: skip
    corridor = wall(SOUTH_FACE, (SKIRT, band, FLOOR - TURN_DOWN, GLASS_SILL, GLASS_HEAD), (concrete, concrete, concrete, "low_glass", grey))
    step = [Edge(STEP_V, MIDDLE_ROOF, "roof_white", False)]
    back = [Edge(CORRIDOR_BACK, MIDDLE_ROOF, grey, False), Edge(CORRIDOR_BACK, FLOOR, "deck_concrete", False)]
    roof = [Edge(v, h, grey if v == CORRIDOR_BACK else "roof_white", False) for v, h in CORRIDOR_ROOF]
    corridor += [Edge(SOUTH_FACE, 9.33 - TURN_DOWN, "roof_white", False), *roof, *back]
    south = wall(MIDDLE_FACE, (SKIRT, MIDDLE_ROOF), (concrete, grey))
    beside = [*south, *roof, *back]
    stepped = [*south, *(e if e.v < STEP_V else e._replace(material=grey) for e in roof if e.v <= STEP_V), *step, *back]
    middle = [Edge(JOINT_FACE, SKIRT, concrete, False), *(Edge(v, MIDDLE_ROOF, "roof_white", False) for v in (JOINT_FACE, MIDDLE_FACE)), *step, *back]
    # They meet along the same line under the ground, so each has the others' corners there.
    ends = lambda *places: [Edge(v, SKIRT, concrete, False) for v in places]
    outside = with_rows([*terrace, floor[0], floor[-1], *roads, *ends(ROAD_FOOT)])
    inner = ((terrace, ()), (corridor, (45.0, MIDDLE_FACE)), (beside, (45.0,)), (stepped, (45.0,)), (middle, (45.0, MIDDLE_FACE)))
    return outside, *(with_rows([*part, *floor, *roads, *ends(ROAD_FOOT, *foot)]) for part, foot in inner)


def glass_runs(rng):
    """The corridor's lit and dark runs of whole panes on one half: (from, to, lit), distances from the middle."""
    count, (shortest, longest) = DARK_RUNS
    part = (TERRACE - MIDDLE) / PANE / count
    found, at = [], MIDDLE
    for k in range(count):
        start = MIDDLE + PANE * round(part * (k + 0.5) + rng.uniform(-3, 3) - longest / 2)
        end = start + PANE * int(rng.integers(shortest, longest + 1))
        found += [(at, start, True), (start, end, False)]
        at = end
    return [*found, (at, TERRACE, True)]


def build_base():
    outside, terrace, corridor, beside, stepped, middle = base_sections()
    body = Carried("base", True, AIRSIDE)
    outer = (SOUTH_FACE, 45.0, 158.4)
    rng = np.random.default_rng(8)
    corner = flat(corridor)
    at = lambda v, h: next(i for i, p in enumerate(corner) if abs(p[0] - v) < 1e-6 and abs(p[1] - h) < 1e-6)
    for s in (-1, 1):
        stretches = ((TERRACE, terrace, HALL_END, terrace), (HALL_END, outside, END - 1, outside), (END - 1, outside, END, lowered(outside)))
        for a, one, b, two in stretches:
            ends = ((s * a, one), (s * b, two))[::s]
            body.stretch(ends[0][0], ends[1][0], ends[0][1], ends[1][1], outer=outer)
        for a, b, on in glass_runs(rng):
            low, high = sorted((s * a, s * b))
            strip = "corridor_lit" if on else "corridor_dark"
            place = lambda p, _, strip=strip, s=s: along_sheet(strip, (p[0] - s * MIDDLE) / PANE / CORRIDOR_PANES,
                                                               (p[2] - GLASS_SILL) / (GLASS_HEAD - GLASS_SILL))  # fmt: skip
            body.stretch(low, high, corridor, corridor, place, outer)
        body.close(s * END, flat(lowered(outside)), s, "wall_concrete", ROAD_FOOT)
        body.close(s * HALL_END, HALL_FLOOR, -s, "wall_concrete")
        band = at(SOUTH_FACE, FLOOR - 0.55)
        inner = [p for p in flat(terrace) if abs(p[0] - 45.0) < 1e-6]
        body.close(s * TERRACE, [*corner[: band + 1], *inner[::-1], (MIDDLE_FACE, SKIRT)], s, "airside_grey")
        lip = at(SOUTH_FACE, FLOOR - TURN_DOWN)
        body.close(s * TERRACE, [*corner[lip : at(CORRIDOR_BACK, FLOOR) + 1], (SOUTH_FACE + 1, FLOOR)], s, "airside_grey")
        near_step, far_step = STEP_U
        for a, b, section in ((near_step, far_step, stepped), (far_step, MIDDLE, beside)):
            body.stretch(*sorted((s * a, s * b)), section, section, outer=(MIDDLE_FACE, 158.4))
        front, inner = ([p for p in flat(part) if abs(p[0] - v) < 1e-6 and p[1] < MIDDLE_ROOF + 1e-6]
                        for part, v in ((middle, JOINT_FACE), (stepped, MIDDLE_FACE)))  # fmt: skip
        body.close(s * MIDDLE, [*corner[: at(*CORRIDOR_ROOF[0]) + 1], *inner[::-1]], -s, "airside_grey")
        foot = (STEP_V, MIDDLE_ROOF)
        body.close(s * far_step, [*(p for p in CORRIDOR_ROOF if p[0] >= STEP_V), (CORRIDOR_BACK, MIDDLE_ROOF), foot], -s, "airside_grey")
        body.close(s * near_step, [(MIDDLE_FACE, MIDDLE_ROOF), *(p for p in CORRIDOR_ROOF if p[0] <= STEP_V), foot], -s, "airside_grey")
        # The middle stands out by 0.1 m, up to the old tower's wing.
        body.close(s * near_step, [*front, *inner[::-1]], s, "airside_grey")
    body.stretch(-STEP_U[0], STEP_U[0], middle, middle, outer=(JOINT_FACE, 158.4))
    return body.solid


def carried(name, ends, loop, *, glass=None, wall=None, grounded=False, outer=(), turned=False, yard=AIRSIDE):
    """One section carried from one place along u to another."""
    body, loop = Carried(name, grounded, yard), with_rows(loop) if grounded else loop
    a, b = ends
    marks = [(a, lowered(loop)), (a + 1, loop), (b - 1, loop), (b, lowered(loop))] if turned else [(a, loop), (b, loop)]
    for (c, one), (d, two) in pairwise(marks):
        body.stretch(c, d, one, two, glass, outer)
    for way, (u, section) in ((-1, marks[0]), (1, marks[-1])):
        body.close(u, flat(section), way, wall, yard)
    return body.solid


def skylight_place(low, high):
    return lambda p, _: along_sheet("skylight", p[0] / 28.0, 0.1 + 0.8 * (p[1] - low) / (high - low))


def tinted(solid, tint, kept=lambda uv: False):
    """Multiplies the vertex colour of a shape, but for faces that kept picks by their places on the sheet."""
    solid.triangles = [(ids, m, uv, n, shades if kept(uv) else [np.asarray(s) * tint for s in shades]) for ids, m, uv, n, shades in solid.triangles]
    return solid


def build_corridor_roof():
    """Skylights, and in the middle the old tower's raised strips and glass teeth."""
    found, teal = [], to_linear(SKYLIGHT)
    roof = lambda v: float(np.interp(v, *zip(*CORRIDOR_ROOF)))
    ends = sorted([*(u for run in SKYLIGHT_RUNS for u in run), *(u + x * SKYLIGHT_CUT / 2 for u in SKYLIGHT_CUTS for x in (-1, 1))])
    for (a, b), top in SKYLIGHTS:
        loop = [Edge(a, roof(a) - 0.1, "low_glass"), Edge(a, top, "low_glass"), Edge(b, top - 0.03, "low_glass"), Edge(b, roof(b) - 0.1, "low_glass")]
        for near, far in zip(ends[::2], ends[1::2], strict=True):
            for s in (-1, 1):
                pane = tuple(sorted((s * near, s * far)))
                found.append(tinted(carried("skylight", pane, loop, glass=skylight_place(a, b), wall="low_glass"), teal))
    face = JOINT_FACE + 0.001  # under the roof beside them their feet lean inward, so that no two faces there share a plane
    strip = ((face + 0.05, 7.6), (face, MIDDLE_ROOF), (face, STRIP_TOP), (56.95, STRIP_TOP), (56.95, 5.6))
    gutter = ((face + 0.15, 7.5), (face + 0.001, GUTTER_FLOOR), (56.92, GUTTER_FLOOR), (56.92, 5.5))
    for shape, ends in ((strip, STRIP_U), (gutter, (TEETH_U - 0.05, STRIP_U[0] + 0.05))):
        loop = [Edge(v, h, "roof_white") for v, h in shape]
        found += [carried("strip", tuple(sorted((s * ends[0], s * ends[1]))), loop, wall="roof_white") for s in (-1, 1)]
    foot = TEETH[0][0]
    teeth = [Edge(v, h, "low_glass") for v, h in ((foot + 0.05, 7.6), (foot, MIDDLE_ROOF), *TEETH, (56.95, 5.6))]
    place = lambda p, _: on_sheet("teeth", 0.5 + p[0] / 2 / TEETH_U, (p[1] - foot) / (TEETH[-1][0] - foot))
    glazed = carried("teeth", (-TEETH_U, TEETH_U), teeth, glass=place, wall="low_glass")
    return [*found, tinted(glazed, teal, lambda uv: tuple(uv[0]) != PLAIN)]


def build_rails():
    found, r = [], RAIL / 2
    for s in (-1, 1):
        a, b = sorted((s * (TERRACE + 0.1), s * (END - 0.1)))
        ring = lambda u: [(u, RAIL_V + y, RAIL_TOP - r + z) for y, z in ((-r, -r), (r, -r), (r, r), (-r, r))]
        found.append(loft("rail", [ring(a), ring(b)], "frame_dark"))
        for u in np.arange(TERRACE + 0.5, END - 0.2, RAIL_POST):
            foot = [(s * u + x, RAIL_V + y, FLOOR - 0.12 + 0.4 * y) for x, y in ((-r, -r), (r, -r), (r, r), (-r, r))]
            found.append(loft("rail post", [foot, [(x, y, RAIL_TOP - 0.04) for x, y, _ in foot]], "frame_dark"))
    return found


def build_canopies():
    found = []
    for u in CANOPIES:
        ring = lambda v, half, top, u=u: [(u - half, v, top - 0.25), (u + half, v, top - 0.25), (u + half, v, top), (u - half, v, top)]
        lit = lambda p, side: on_sheet("canopy", 0.5, 0.5) if side == 0 else PLAIN
        found.append(tinted(loft("canopy", [ring(134.64, 12.9, 4.70), ring(139.4, 11.25, 5.08)], "shell_paint", lit), CANOPY_TINT))
    return found


def build_east_block():
    (a, b), (south, north) = EAST_BLOCK
    wall, top = "wall_concrete", "deck_concrete"
    loop = [Edge(south, SKIRT, wall, False), Edge(south, FLOOR - TURN_DOWN, top), Edge(south + 1, FLOOR, top), Edge(north - 1, FLOOR, top),
            Edge(north, FLOOR - TURN_DOWN, wall), Edge(north, SKIRT, wall, False)]  # fmt: skip
    return carried("east block", (a, b), loop, wall=wall, grounded=True, outer=(south, north), turned=True, yard=ROAD_FOOT)
