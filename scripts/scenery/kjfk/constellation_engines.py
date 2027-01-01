"""KJFK Constellation: the four engines with their propellers, and the landing gear."""

import math

import numpy as np
from common.mesh import ground_shade, prism, tube
from kjfk import constellation_pictures as pictures
from kjfk.constellation_forms import lathe, skin
from kjfk.constellation_plan import (
    AXLE,
    BLADE,
    BLADE_LONG,
    BLADE_PITCH,
    BLADE_THICK,
    BLADE_TIP,
    BLADES,
    BRACE,
    COWL,
    COWL_DARK,
    DISC,
    ENGINE_END,
    ENGINE_ROUND,
    ENGINES,
    HOUSING,
    HOUSING_Y,
    HUB,
    MAIN_BRACE,
    MAIN_LEG,
    MAIN_LEG_TOP,
    MAIN_WHEEL,
    NACELLE,
    NOSE_BRACE,
    NOSE_LEG,
    NOSE_LEG_TOP,
    NOSE_WHEEL,
    SCOOP,
    SCOOP_SUNK,
    SKIRT,
    WING,
    WING_Y,
    smooth,
    spot,
)

SIDES, HUB_SIDES, WHEEL_SIDES, BLADE_SIDES = 28, 18, 22, 6
STEEP = 1.6  # how late the engine's middle line comes down to the wing (chosen)


# ================================================================ engines
def round_place(sides):
    """A place on the sheet for a body of bare metal: its two halves mirror each other, so that no joint shows."""
    return lambda material, t, k: pictures.round_place(material, t, abs(1 - 2 * (k % sides) / sides))


def build_engine(y):
    """The dark disc inside its ring, the cowling, and the body behind it that runs out into the wing."""
    engine = ENGINES[abs(y)]
    front, high = engine["front"], engine["middle"]
    long, wing = ENGINE_END - front, smooth(list(zip(WING_Y, WING["middle"])))(abs(y))
    rows = [(front + back, r) for back, r in COWL] + [(front + part * long, r) for part, r in NACELLE] + [(ENGINE_END + 0.02, 0.0)]
    middle = lambda s: high + (wing - high) * min(max((s - front) / long, 0), 1) ** STEEP
    paint = lambda t: "black_rubber" if t < COWL_DARK else "bare_metal"
    return lathe("engine", rows, lambda s: (y, middle(s)), paint, round_place(SIDES), sides=SIDES, soft=(COWL_DARK, len(rows) - 2))


def build_scoop(y):
    """The long hump of the air scoop on top of the cowling, with its dark mouth."""
    engine = ENGINES[abs(y)]
    top = engine["middle"] + ENGINE_ROUND - SCOOP_SUNK
    rows = [(engine["front"] + back, r) for back, r in SCOOP]
    fall = lambda s: 0.06 * max(s - engine["front"] - 2.0, 0) ** 2
    paint = lambda t: "black_rubber" if t < 1 else "bare_metal"
    return lathe("scoop", rows, lambda s: (y, top - fall(s)), paint, round_place(HUB_SIDES), sides=HUB_SIDES, soft=(2, len(rows) - 1))


def build_housing(y):
    """The gear's housing under the wing behind an inner engine."""
    line = smooth([(s, h) for s, h, _ in HOUSING])
    ends = (HOUSING[0][0] - 0.02, 0.0), (HOUSING[-1][0], 0.0)
    rows = [ends[0], *((s, r) for s, _, r in HOUSING[:-1]), ends[1]]
    return lathe("gear housing", rows, lambda s: (y, line(s)), lambda t: "bare_metal", round_place(SIDES), sides=SIDES, soft=(1, len(rows) - 1))


# ================================================================ propellers
def build_blade(y, turn):
    """One blade, twisted from hub to tip, its last part paler. turn is its angle from upright, clockwise as seen from before the nose."""
    engine, wide = ENGINES[abs(y)], smooth(BLADE)
    centre, stops = spot(engine["front"] - DISC, y, engine["middle"]), [r for r, _ in BLADE]
    up, across = (np.array([0, math.sin(a), math.cos(a)]) for a in (turn, turn + math.pi / 2))

    def surface(t, k):
        r = float(np.interp(t, range(1, len(stops) + 1), stops))
        pitch, part = math.radians(np.interp(r, (0.3, BLADE_LONG), BLADE_PITCH)), min(max(t, 0), 1)
        around, shrink = 2 * math.pi * k / BLADE_SIDES, part * min(wide(r) / 0.15, 1)
        flat, deep = wide(r) / 2 * math.cos(around) * part, BLADE_THICK / 2 / math.sin(math.pi / 3) * math.sin(around) * shrink
        ahead = np.array([1.0, 0, 0])
        return (
            centre
            + r * up
            + flat * (math.cos(pitch) * across + math.sin(pitch) * ahead)
            + deep * (math.cos(pitch) * ahead - math.sin(pitch) * across)
        )

    paint = lambda t, k: "pale_part" if np.interp(t, range(1, len(stops) + 1), stops) > BLADE_LONG - BLADE_TIP else "blade_grey"
    return skin("blade", surface, (range(len(stops) + 1), range(BLADE_SIDES + 1)), paint, lambda *_: (0.0, 0.0))


def build_propeller(y):
    engine = ENGINES[abs(y)]
    rows = [(engine["front"] - DISC + back, r) for back, r in HUB]
    hub = lathe(
        "hub", rows, lambda s: (y, engine["middle"]), lambda t: "bare_metal", round_place(HUB_SIDES), sides=HUB_SIDES, soft=(0, len(rows) - 2)
    )
    first = math.radians(engine["turn"])
    return [hub, *(build_blade(y, first + 2 * math.pi * k / BLADES) for k in range(BLADES))]


# ================================================================ landing gear
def build_wheel(wheel, y):
    """A tyre with a pale hub on both sides, and under it a foot that runs on into the ground, in case that lies lower."""
    r, half = wheel["radius"], wheel["wide"] / 2
    side = [
        (half - 0.07, 0.0),
        (half - 0.07, 0.47 * r),
        (half - 0.012, 0.55 * r),
        (half, 0.72 * r),
        (0.90 * half, 0.88 * r),
        (0.62 * half, 0.975 * r),
        (0.25 * half, r),
    ]
    rows = [(y - off, reach) for off, reach in side] + [(y + off, reach) for off, reach in side[::-1]]
    last, axis = len(rows) - 1, (wheel["s"], r)
    tyre = lathe(
        "wheel", rows, lambda along: axis, lambda t: "pale_part" if t < 1 or t > last - 1 else "black_rubber", lambda *_: (0.0, 0.0),
        sides=WHEEL_SIDES, soft=(2, last - 2), across=True, tone=lambda p: ground_shade(p[2]),
    )  # fmt: skip
    x, long, wide = spot(wheel["s"], 0, 0)[0], 0.22 * r, 0.7 * half
    loop = lambda h: [np.array([x + a * long, y + b * wide, h]) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    return [tyre, prism("wheel's foot", loop(SKIRT), loop(0.02), "black_rubber", ground_shade(0))]


def build_leg(wheel, y, thick, top, brace):
    """A leg from its axle up, the drag brace behind it, the axle and two wheels."""
    at = lambda s, h: spot(s, y, h)
    parts = [
        tube("leg", [at(wheel["s"], wheel["radius"] - 0.03), at(*top)], thick / 2, "bare_metal", sides=12),
        tube("drag brace", [at(*end) for end in brace], BRACE / 2, "bare_metal"),
        tube("axle", [spot(wheel["s"], y + a * wheel["apart"] / 2, wheel["radius"]) for a in (-1, 1)], AXLE, "bare_metal", across=(1, 0, 0)),
    ]
    return parts + [part for a in (-1, 1) for part in build_wheel(wheel, y + a * wheel["apart"] / 2)]


def build():
    parts = []
    for y in (-11.8, -6.1, 6.1, 11.8):
        parts += [build_engine(y), build_scoop(y), *build_propeller(y)]
    for y in (-HOUSING_Y, HOUSING_Y):
        parts += [build_housing(y), *build_leg(MAIN_WHEEL, y, MAIN_LEG, MAIN_LEG_TOP, MAIN_BRACE)]
    return parts + build_leg(NOSE_WHEEL, 0.0, NOSE_LEG, NOSE_LEG_TOP, NOSE_BRACE)
