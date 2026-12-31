"""The tow-bar tug and its bar. The tug is drawn in t, the distance from the hitch pin, and then moved to the pin."""

import math

import numpy as np
from tug_parts import beacon, bolt, darker, eye, lamp, lamp_band, mirror, moved, ring, roof, seat, shaded, slats, steering, wheel, wiper
from tug_shapes import (
    END,
    SIDE,
    TOP,
    X,
    bent,
    both,
    box,
    circle,
    cut,
    cut_rect,
    frame,
    grown,
    height_on,
    joined,
    lathed,
    leaning,
    lofted,
    pane,
    plate,
    rect,
    repaint,
    rod,
    rounded,
    smooth,
)

HITCH = 4.50  # the bar's length L in the file, and the x of the pin
BAR_HEIGHT = 0.36
STRETCH_FROM, STRETCH_LESS = 0.80, 1.20  # the pivot of bar_tube, and what of L does not stretch

# The brief's "The tow-bar tug", in t and height.
AXLES, TYRE, ARCH = (1.55, 3.55), {"radius": 0.40, "inner": 0.71, "outer": 0.97}, 0.48
AXLE_HEIGHT = 0.38
WALL, FOOT, LIP = (0.79, 0.98), 0.24, 1.00
WALL_TOP = smooth([(1.02, 1.14), (2.90, 1.14), (3.30, 1.12), (3.70, 1.07), (4.05, 1.01), (4.34, 0.94)], 10)
BONNET = smooth([(1.415, 1.38), (2.00, 1.34), (2.60, 1.24), (3.10, 1.17), (3.70, 1.10), (4.30, 0.98)], 10)
UNDER = height_on([(0.16, 0.42), (1.05, 0.24), (1.42, 0.24)])
PANEL = ((2.18, 2.92), (0.36, 0.80))  # the service panel between the arches, along t and in height
LOUVRE = ((1.08, 1.24), (0.97, 1.11))
HALF, CAB_END = 0.80, 1.42
SCREEN = ((0.194, 1.00), (0.407, 1.745))  # the line of the windscreen
SINK, GLASS_AT = 0.02, 0.04  # the frames behind the wall, and the panes


def stretch(length):
    """The factor along x by which the app stretches bar_tube for a bar of another length."""
    return (length - STRETCH_LESS) / (HITCH - STRETCH_LESS)


# ================================================================ body
def side_wall(p):
    """The left side wall with its two arches and their lips, the grooves of its panel, its louvre and the thin yellow line."""
    outline = [(1.02, FOOT), (4.38, FOOT), (4.38, 0.895), *WALL_TOP[::-1]]
    wall = plate("side wall", outline, SIDE, WALL, p.white, bevel=0.02)
    lips = [plate("lip", arc(t, ARCH + 0.03), SIDE, (0.94, LIP), p.white, bevel=(0, 0.008)) for t in AXLES]
    groove = darker(p.white)
    tools = [plate("arch", circle((t, AXLE_HEIGHT), ARCH, 34), SIDE, (0.6, 1.2), p.dark) for t in AXLES]
    tools += [frame("panel", rounded(rect(*PANEL), 0.03, 2), 0.02, SIDE, (0.96, 1.05), groove), *slats("louvre", *LOUVRE, 4, SIDE, 0.98, p.dark)]
    wall = cut(joined(wall, *lips), *tools)
    return thin_line(p, wall)


def on_walls(p):
    """What stands on the left side wall."""
    latches = [box("latch", (t - 0.045, t + 0.045), (0.95, 1.0), (0.70, 0.75), p.dark) for t in (2.32, 2.78)]
    return [*latches, *[eye(p, t, 0.32, 0.98) for t in (2.125, 2.975)]]


def arc(t, radius):
    """The part of a round arch that lies over the wall's foot."""
    start = math.asin((FOOT + 0.01 - AXLE_HEIGHT) / radius)
    return [(t + radius * math.cos(a), AXLE_HEIGHT + radius * math.sin(a)) for a in np.linspace(start, math.pi - start, 21)]


def thin_line(p, wall):
    """The yellow line over the arches, painted on the wall itself."""
    inside = lambda q: 0.90 < q[2] < 0.96 and 1.30 < q[0] < 4.10
    ends = [((0, 0, z), (0, 0, 1)) for z in (0.90, 0.96)] + [((t, 0, 0), (1, 0, 0)) for t in (1.30, 4.10)]
    return repaint(wall, ends, lambda q: p.yellow if inside(q) else None, (0, 1, 0))


def body(p):
    deck_top = [(t, h - 0.05) for t, h in WALL_TOP]
    level = height_on(deck_top)
    deck = [(1.395, 0.83), (4.325, 0.83), (4.325, level(4.325)), *[q for q in deck_top[::-1] if 1.45 < q[0] < 4.3], (1.395, level(1.395))]
    chassis = plate("chassis", rect((1.395, 4.25), (0.26, 0.84)), SIDE, (-0.66, 0.66), p.dark)
    seams = [box("seam", (t - 0.01, t + 0.01), (-0.9, 0.9), (level(t) - 0.02, 1.2), p.dark) for t in (2.42, 3.38)]
    return [
        *both(side_wall(p), *on_walls(p), step(p)),
        joined(cut(plate("deck", deck, SIDE, (-0.82, 0.82), p.dark), *seams), chassis),
        *bonnet(p),
        tray(p, level(2.0)),
        plate("rear plate", rect((-0.795, 0.795), (0.60, 0.92)), END, (4.27, 4.355), p.white, bevel=(0, 0.01)),
        box("hitch beam", (0.185, 1.10), (-0.20, 0.20), (0.27, 0.41), p.grey),
    ]


def bonnet(p):
    """The engine's cover: crowned edges, two seams, two fields of slots and rows of studs, all in one shape."""
    level = height_on(BONNET)
    made = plate("bonnet", [(1.415, 0.80), (4.30, 0.80), *BONNET[::-1]], SIDE, (-0.36, 0.36), p.grey, bevel=0.05, steps=3)
    spots = [(3.57 + 0.15 * i, -0.21 + 0.14 * k) for i in range(5) for k in range(4)]
    made = joined(made, *[box("stud", (t - 0.01, t + 0.01), (y - 0.03, y + 0.03), (level(t) - 0.03, level(t) + 0.01), p.grey) for t, y in spots])
    slot = darker(p.grey)
    top = [(t, level(t) - 0.02) for t in (3.15, 3.30, 3.45)]
    slots = [plate("slot", [*top, (3.45, 1.4), (3.15, 1.4)], SIDE, (y - 0.013, y + 0.013), slot) for y in slot_places()]
    seams = [box("seam", (t - 0.01, t + 0.01), (-0.5, 0.5), (level(t) - 0.02, 1.5), slot) for t in (2.30, 3.05)]
    latches = [
        box("bonnet latch", (t - 0.05, t + 0.05), (y - 0.025, y + 0.025), (level(t) - 0.02, level(t) + 0.03), p.dark)
        for t in (1.62, 2.95) for y in (-0.27, 0.27)
    ]  # fmt: skip
    return [cut(made, *slots, *seams), *latches]


def slot_places():
    return [side * (0.045 + 0.05 * i) for side in (-1, 1) for i in range(6)]


def tray(p, level):
    """An open tray on the left side deck."""
    made = box("tray", (1.55, 2.35), (0.40, 0.765), (level - 0.03, level + 0.08), p.dark)
    return cut(made, box("inside", (1.57, 2.33), (0.42, 0.745), (level + 0.022, level + 0.2), p.dark))


def step(p):
    """The low white sill under the left door, with a ribbed tread sunk in it."""
    outline = [(0.32, 0.315), (1.04, 0.265), (1.04, 0.39), (0.32, 0.39)]
    made = plate("step", outline, SIDE, (0.77, 0.955), p.white, bevel=(0, 0.012))
    made = cut(made, box("tread", (0.35, 1.00), (0.7, 0.925), (0.345, 0.6), p.dark))
    return joined(made, *[box("rib", (0.40 + 0.12 * i, 0.43 + 0.12 * i), (0.78, 0.935), (0.32, 0.365), p.dark) for i in range(5)])


# ================================================================ cab
def shell(p):
    """The hollow cab, open at its windows."""
    outer = lofted(
        "cab",
        [
            ring((0.16, CAB_END), HALF, (0.15, 0.04), UNDER), ring((0.16, CAB_END), HALF, (0.15, 0.04), 0.98),
            ring((SCREEN[0][0], CAB_END), HALF, (0.13, 0.04), 1.00), ring((SCREEN[1][0], CAB_END), HALF, (0.08, 0.04), 1.745),
        ],
        p.white,
    )  # fmt: skip
    hollow = lofted(
        "hollow",
        [
            ring((0.23, 1.37), 0.75, (0.10, 0.02), 0.44), ring((0.23, 1.37), 0.75, (0.10, 0.02), 0.97),
            ring((0.26, 1.37), 0.75, (0.10, 0.02), 1.00), ring((0.46, 1.37), 0.75, (0.06, 0.02), 1.72),
        ],
        p.dark,
    )  # fmt: skip
    housings = both(plate("housing", circle((AXLES[0], AXLE_HEIGHT), 0.555, 32), SIDE, (0.64, 1.2), p.dark))
    wells = both(plate("well", circle((AXLES[0], AXLE_HEIGHT), 0.505, 32), SIDE, (0.68, 1.2), p.dark))
    return cut(outer, cut(hollow, *housings), *wells)


SIDE_WINDOW = rounded([(0.385, 1.02), (1.24, 1.02), (1.24, 1.70), (0.58, 1.70)], 0.06, 2)
REAR_WINDOW = rounded([(-0.68, 1.17), (-0.41, 1.17), (-0.41, 1.41), (0.41, 1.41), (0.41, 1.17), (0.68, 1.17), (0.68, 1.70), (-0.68, 1.70)], 0.03, 2)
SCREEN_BOARD = leaning(*SCREEN, out=(-1, 0, 0))
FRONT_WINDOW = rounded(rect((-0.71, 0.71), (0.03, 0.735)), 0.07, 3)


def windows(p, cab):
    """Dark frames sunk in the cab's walls, and the panes in them."""
    glazed = [(FRONT_WINDOW, 0.05, SCREEN_BOARD, 0.0, "windscreen"), (REAR_WINDOW, 0.03, END, CAB_END, "rear window")]
    tools, panes = [], []
    for outline, wide, board, face, name in glazed:
        inner = grown(outline, -wide)
        tools += [plate("frame", outline, board, (face - SINK, face + 0.2), p.dark), plate("opening", inner, board, (face - 0.15, face), p.dark)]
        panes.append(pane(name, grown(inner, 0.004), board, face - GLASS_AT, p.glass))
    inner = grown(SIDE_WINDOW, -0.04)
    tools += [*both(plate("frame", SIDE_WINDOW, SIDE, (HALF - SINK, 1.0), p.dark)), plate("opening", inner, SIDE, (-HALF, HALF), p.dark)]
    panes += both(pane("side window", grown(inner, 0.004), SIDE, HALF - GLASS_AT, p.glass))
    return cut(cab, *tools), panes


DOOR = [(0.345, 0.42), (0.345, 1.00), (0.541, 1.712), (1.28, 1.712), (1.28, 0.985), (0.985, 0.985), (0.985, 0.42)]


def on_cab(p):
    """What hangs on the left of the cab."""
    rail = bent([(1.34, 0.78, 1.20), (1.34, 0.855, 1.20), (1.34, 0.855, 1.60), (1.34, 0.78, 1.60)], 0.05, 2)
    return [
        box("door handle", (0.80, 0.94), (0.78, 0.825), (0.92, 0.96), p.dark),
        *[box("hinge", (0.325, 0.365), (0.78, 0.82), (h, h + 0.08), p.dark) for h in (0.50, 0.86)],
        box("window bar", (0.935, 0.965), (0.73, 0.7595), (1.03, 1.69), p.dark),
        rod("grab rail", rail, 0.02, p.dark, sides=6),
        *mirror(p, (0.36, 0.43), (0.84, 0.995), (1.10, 1.40), 1, [((0.36, 0.76, 1.34), 1.34), ((0.36, 0.76, 1.16), 1.16)]),
    ]


def inside(p):
    """Two seats, the dashboard and the steering wheel."""
    dash = plate("dashboard", [(0.25, 0.70), (0.60, 0.70), (0.62, 0.88), (0.50, 0.97), (0.27, 0.97)], SIDE, (-0.76, 0.76), p.grey)
    return [
        dash,
        box("sun visor", (0.475, 0.50), (-0.66, 0.66), (1.47, 1.7245), p.dark),
        box("dials", (0.40, 0.52), (0.18, 0.54), (0.90, 1.04), p.dark, bevel=0.015),
        *seat(p, 0.98, 0.36, 0.44, -1, (1.42, 1.60)), *seat(p, 0.98, -0.36, 0.44, -1, (1.42, 1.60)), *steering(p, 0.70, 0.36, 1.10, -1),
    ]  # fmt: skip


def cab(p):
    made, panes = windows(p, shell(p))
    groove = darker(p.white)
    panel = frame("panel", rounded(rect((-0.36, 0.36), (0.68, 0.92)), 0.03, 2), 0.02, END, (0.0, 0.18), groove)
    made = cut(made, *both(frame("door", DOOR, 0.02, SIDE, (HALF - 0.02, 1.0), groove)), panel)
    return [
        made, *panes, *both(*on_cab(p)), *inside(p),
        *wiper(p, SCREEN_BOARD, (0.10, 0.028), (0.50, 0.40)), *wiper(p, SCREEN_BOARD, (-0.55, 0.028), (-0.12, 0.38)),
        plate("hatch", cut_rect((0.62, 1.12), (-0.18, 0.18), 0.03), TOP, (1.83, 1.882), p.dark, bevel=(0, 0.01)),
        lamp_band(p, (0.40, 1.395), 0.77, 0.10, (1.741, 1.80)), roof(p, (0.34, 1.50), 0.80, 0.12, (1.79, 1.83, 1.86)),
        *beacon(p, 1.25, 0.45, (1.85, 1.89), 2.00, 0.10),
    ]  # fmt: skip


# ================================================================ ends
def ends(p):
    half = [(0.22, 0.30), (0.64, 0.30), (0.72, 0.38), (0.72, 0.56), (0.22, 0.56)]
    front = plate("bumper", half, END, (0.08, 0.18), p.dark, bevel=(0.012, 0))
    rear = plate("far bumper", rect((-0.85, 0.85), (0.32, 0.58)), END, (4.33, 4.46), p.dark, bevel=(0, 0.012))
    return [
        *[p.warn(what, (-1, 0, 0), (0, side, 0)) for what, side in zip(both(front), (1, -1), strict=True)],
        p.warn(rear, (1, 0, 0), (0, 1, 0)),
        *jaw(p),
        *second_jaw(p),
        *both(*lamp(p, "head lamp", (0.115, 0.56, 0.80), -1, (0.24, 0.17), 0.13, p.head)),
        *both(*lamp(p, "tail lamp", (4.41, 0.68, 0.76), 1, (0.20, 0.14), 0.11, p.tail)),
    ]


def jaw(p):
    tongue = [(0.18, -0.08), (0.18, 0.08), *[(0.045 + 0.08 * math.cos(a), 0.08 * math.sin(a)) for a in np.linspace(math.pi / 2, 1.5 * math.pi, 9)]]
    plates = [plate("jaw plate", tongue, TOP, z, p.grey) for z in ((0.27, 0.30), (0.42, 0.45), (0.55, 0.58))]
    pin = [(0.23, 0), (0.23, 0.025), (0.62, 0.025), (0.62, 0)]
    handle = [(-0.007, 0.032), (0.007, 0.032), (0.007, 0.046), (-0.007, 0.046)]
    bolts = [bolt(p, "jaw bolt", (side * 0.105, h), END, -1, -0.13, 0.015, 0.02) for side in (-1, 1) for h in (0.35, 0.50)]
    return [
        box("jaw back", (0.13, 0.205), (-0.13, 0.13), (0.24, 0.62), p.grey, bevel=0.005),
        *plates,
        *bolts,
        lathed("pin", (0, 0, 0), (0, 0, 1), pin, p.pale, count=12),
        lathed("pin ring", (0, 0, 0.655), X, handle, p.pale, count=12, closed=True),
    ]


def second_jaw(p):
    """The small jaw at the far end."""
    tongue = [(4.44, -0.07), (4.47, -0.07), (4.50, -0.04), (4.50, 0.04), (4.47, 0.07), (4.44, 0.07)]
    pin = [(0.34, 0), (0.34, 0.018), (0.575, 0.018), (0.575, 0)]
    return [
        *[plate("second jaw", tongue, TOP, z, p.grey) for z in ((0.36, 0.385), (0.51, 0.535))],
        lathed("second pin", (4.478, 0, 0), (0, 0, 1), pin, p.pale, count=10),
    ]


def wheels(p, t):
    return moved([what for side in (-1, 1) for what in wheel(p, "wheel", t, side, **TYRE)], (HITCH, 0, 0))


def tug(p):
    """Everything of the node "tug"."""
    stubs = [rod("stub", [(t, side * 0.60, AXLE_HEIGHT), (t, side * 0.705, AXLE_HEIGHT)], 0.09, p.dark, sides=6) for t in AXLES for side in (-1, 1)]
    return moved(shaded([*cab(p), *body(p), *ends(p), *stubs]), (HITCH, 0, 0))


# ================================================================ the bar
def along(name, x, radius, look, count=20):
    """A round piece about the bar's axis."""
    return lathed(name, (0, 0, BAR_HEIGHT), X, [(x[0], 0), (x[0], radius), (x[1], radius), (x[1], 0)], look, count=count)


def flange_bolts(p, face, side):
    """Eight heads round a flange. side is the way they look along x."""
    turns = 2 * np.pi * (np.arange(8) + 0.5) / 8
    places = [(0.113 * math.cos(a), BAR_HEIGHT + 0.113 * math.sin(a)) for a in turns]
    return [bolt(p, "flange bolt", place, END, side, face, 0.015, 0.02, 0.0205) for place in places]


def head(p):
    """The end at the nose wheel: a steel tongue of two plates, its two pins, and the flange it is bolted to."""
    h = BAR_HEIGHT
    tongue = box("tongue", (0.06, 0.58), (-0.04, 0.04), (h - 0.05, h + 0.05), p.grey, bevel=0.006)
    gaps = [box("gap", (0.0, 0.50), (-0.012, 0.012), z, p.dark) for z in ((h + 0.02, h + 0.1), (h - 0.1, h - 0.02))]
    pin = [(h - 0.07, 0), (h - 0.07, 0.02), (0.455, 0.02), (0.46, 0.012), (0.46, 0)]
    return [
        cut(tongue, *gaps),
        *[lathed("head pin", (x, 0, 0), (0, 0, 1), pin, p.pale, count=10) for x in (0.18, 0.44)],
        plate("shear head", circle((0.44, 0), 0.032, 6, 30), TOP, (0.40, 0.435), p.pale),
        along("flange", (0.56, 0.61), 0.135, p.yellow, 20),
        *flange_bolts(p, 0.61, 1),
        along("neck", (0.6095, 0.84), 0.095, p.yellow),
    ]


def far_end(p):
    """The end at the tug: sleeve, flange and eye, with all that would be squashed if it sat on the tube."""
    h = BAR_HEIGHT
    section = [(-0.025, 0.040), (0.0, 0.033), (0.025, 0.040), (0.025, 0.08), (0.013, 0.09), (-0.013, 0.09), (-0.025, 0.08)]
    neck = box("eye neck", (4.39, HITCH - 0.07), (-0.035, 0.035), (h - 0.022, h + 0.022), p.grey)
    return [
        along("sleeve", (3.20, 4.3605), 0.095, p.yellow),
        *[along("clamp", (x - 0.03, x + 0.03), 0.116, p.dark, 16) for x in (3.32, 3.72)],
        along("flange", (4.36, 4.402), 0.135, p.yellow, 20),
        *flange_bolts(p, -4.36, -1),
        joined(lathed("eye", (HITCH, 0, h), (0, 0, 1), section, p.grey, count=14, closed=True), neck),
        *undercarriage(p),
        *spring(p),
        box("pump", (3.86, 4.06), (-0.07, 0.07), (0.43, 0.495), p.dark, bevel=0.01),
        rod("pump lever", [(3.90, -0.045, 0.485), (3.80, -0.11, 0.47), (3.42, -0.115, 0.455)], 0.014, p.pale, sides=5),
    ]


def undercarriage(p):
    """Two small wheels on an A of two arms, which hang free of the ground while the bar is hitched."""
    axle = (3.45, 0.18)
    arms = both(rod("bar arm", [(3.72, 0.09, 0.34), (3.62, 0.15, 0.27), (axle[0], 0.18, axle[1])], 0.028, p.dark, sides=6))
    tyre = [(0.26, 0), (0.26, 0.12), (0.275, 0.15), (0.325, 0.15), (0.34, 0.12), (0.335, 0.08), (0.322, 0.072), (0.322, 0)]
    looks = [p.tyre] * 5 + [p.pale, p.grey]
    return [
        *arms,
        rod("axle", [(axle[0], -0.30, axle[1]), (axle[0], 0.30, axle[1])], 0.02, p.dark, sides=6),
        *[lathed("bar wheel", (axle[0], 0, axle[1]), (0, side, 0), tyre, looks, count=14) for side in (-1, 1)],
    ]


def spring(p):
    """The spring that lifts the wheels: a rod with eight rings, held at both ends."""
    y, z, x0, x1 = 0.13, 0.42, 3.40, 3.80
    pitch = (x1 - x0) / 8
    wave = [(x0 + pitch * (i + part), r) for i in range(8) for part, r in ((0.0, 0.016), (0.5, 0.030))]
    return [
        lathed("spring", (0, y, z), X, [(x0, 0), *wave, (x1, 0.016), (x1, 0)], p.pale, count=7),
        *[box("spring post", (x - 0.02, x + 0.02), (0.05, 0.165), (0.385, 0.455), p.dark) for x in (3.39, 3.81)],
    ]


def bar(p):
    """The three nodes of the bar, level at BAR_HEIGHT."""
    return {"bar_head": head(p), "bar_tube": [along("tube", (0.76, 4.14), 0.075, p.yellow)], "bar_eye": far_end(p)}
