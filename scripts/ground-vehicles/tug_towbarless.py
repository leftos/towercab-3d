"""The towbarless tug: two arms that hold the aircraft's nose wheel, a low deck, and the cab at the far end."""

import math

from tug_parts import beacon, darker, eye, lamp, lamp_band, mirror, ring, roof, seat, shaded, slats, steering, wheel, wiper
from tug_shapes import (
    END,
    SIDE,
    TOP,
    Z,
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
)

# The brief's "The towbarless tug".
AXLES, TYRE, ARCH = (0.34, 5.84), {"radius": 0.55, "inner": 1.76, "outer": 2.20}, 0.62
AXLE_HEIGHT = 0.53
HALF, INNER, SLOT = 2.22, 1.05, 1.15
SIDE_TOP = [(1.04, 0.90), (2.55, 0.90), (3.40, 1.30), (6.85, 1.30)]
DECK_TOP = [(1.15, 0.70), (2.60, 0.86), (2.90, 0.95), (6.97, 0.95)]  # under the arm beside it all along its rise
CAB_X, CAB_HALF = (6.98, 8.62), 1.05
BELT = 0.86  # where the dark window belt begins
SCREEN = ((8.588, 0.86), (8.352, 1.43))
GLASS_AT = 0.03
GATE = (-0.70, 1.12)
HINGES = (0.16, 0.20), (0.645, 0.685)  # the heights of the two lugs that hold a gate


# ================================================================ sides
def housing(p):
    """The left side: low arm, rise and side housing in one, with the front arch, its panels and its louvres."""
    outline = [(1.04, 0.22), (6.85, 0.22), *SIDE_TOP[::-1]]
    made = plate("side", outline, SIDE, (INNER, HALF), p.white, bevel=(0.02, 0.06))
    x, h, groove = AXLES[1], AXLE_HEIGHT, darker(p.white)
    tools = [
        box("corner", (0.9, SLOT), (0.9, 1.66), (0, 1.5), p.white),
        plate("surround", circle((x, h), ARCH + 0.08, 44), SIDE, (HALF - 0.02, 2.4), p.dark),
        plate("arch", circle((x, h), ARCH, 40), SIDE, (1.66, 2.4), p.dark),
        *[seam(v, groove) for v in (1.90, 2.55, 3.40, 4.60)],
        plate("level seam", rect((1.10, 5.05), (0.71, 0.73)), SIDE, (HALF - 0.02, 2.4), groove),
        *slats("slats", (3.62, 4.38), (0.80, 1.10), 6, SIDE, HALF, p.dark),
        *slats("top slats", (1.30, 1.98), (3.68, 4.32), 8, ACROSS, 1.30, p.dark),
        *slats("front slats", (1.27, 2.00), (0.80, 1.14), 6, END, 6.85, p.dark),
    ]
    return yellow_side(p, cut(made, *tools))


ACROSS = TOP._replace(u=TOP.v, v=TOP.u)  # the board seen from above, drawn in y and then x


def seam(x, look):
    """The cutter of a groove that runs up a side wall and over its top."""
    level = height_on(SIDE_TOP)
    ends = [(v, level(v)) for v in (x - 0.01, x + 0.01)]
    under = [(ends[0][0], 0.36), (ends[1][0], 0.36)]
    side = plate("seam", [*under, (ends[1][0], 1.5), (ends[0][0], 1.5)], SIDE, (HALF - 0.02, 2.4), look)
    top = plate("seam", [(v, z - 0.02) for v, z in ends] + [(v, 1.5) for v, _ in ends[::-1]], SIDE, (1.0, 2.4), look)
    return joined(side, top)


def yellow_side(p, made):
    """The yellow sill."""
    inside = lambda q: q[2] < 0.34 and q[1] > 1.70 and (q[0] < 5.12 or q[0] > 6.56)
    return repaint(made, [((0, 0, 0.34), Z), ((0, 1.70, 0), (0, 1, 0))], lambda q: p.yellow if inside(q) else None)


def on_side(p):
    """Latches and lashing eyes on the left side."""
    latches = [box("latch", (x - 0.06, x + 0.06), (HALF - 0.03, 2.245), (0.62, 0.67), p.dark) for x in (1.50, 2.25, 3.00, 4.95)]
    return [*latches, eye(p, 2.20, 0.30, HALF), eye(p, 4.60, 0.30, HALF)]


# ================================================================ the holding end
def arm_end(p):
    """What stands round the left rear wheel: beam, inner plate, mudguard, stub axle and lamp box."""
    x, h = AXLES[0], AXLE_HEIGHT
    web = [(x + 0.64 * math.cos(a), h + 0.64 * math.sin(a)) for a in [math.radians(180 * k / 14) for k in range(15)]]
    stub = rod("stub", [(x, 1.60, h), (x, 1.755, h)], 0.12, p.dark, sides=12)
    beam = plate("beam", rect((-0.62, 1.22), (0.20, 0.72)), SIDE, (1.10, 1.665), p.grey, bevel=0.02)
    pocket = plate("pocket", rounded(rect((-0.20, 0.95), (0.30, 0.60)), 0.06, 2), SIDE, (1.0, 1.13), darker(p.grey))
    lamps = plate("lamp box", [(-0.685, 0.24), (-0.36, 0.24), (-0.36, 0.92), (-0.685, 0.80)], SIDE, (1.22, 2.20), p.white, bevel=0.02)
    band = lambda q: 0.26 < q[2] < 0.40
    lamps = repaint(lamps, [((0, 0, z), Z) for z in (0.26, 0.40)], lambda q: None, (-1, 0, 0))
    lamps = p.warn(lamps, (-1, 0, 0), (0, 1, 0), within=band)
    inner = plate("inner plate", [*web, (x - 0.64, 0.45), (x + 0.64, 0.45)], SIDE, (1.62, 1.705), p.grey)
    return [cut(beam, pocket), inner, mudguard(p), lamps, stub]


def mudguard(p):
    """A rubber guard with a rolled edge, from level with the axle in front to 15 degrees below it behind, where it meets the lamp box."""
    x, h = AXLES[0], AXLE_HEIGHT
    section = [(1.69, 0.62), (2.215, 0.62), (2.22, 0.60), (2.25, 0.60), (2.25, 0.645), (2.235, 0.66), (1.69, 0.66)]
    rings = []
    for a in [math.radians(195 * k / 20) for k in range(21)]:
        rings.append([(x + r * math.cos(a), y, h + r * math.sin(a)) for y, r in section])
    return lofted("mudguard", rings, p.dark)


def machinery(p):
    """The left ram, which runs from its block into the lamp box, two hoses, and the lugs that hold the gate."""
    y, z = 1.36, 0.80
    pipe = lambda name, a, b, r, look, sides: rod(name, [(a, y, z), (b, y, z)], r, look, sides=sides)
    line = lambda q: [(0.98, q, 0.86), (1.02, q + 0.04, 0.96), (1.24, q - 0.06, 0.98), (1.40, q - 0.22, 0.74)]
    hose = lambda q: rod("hose", bent(line(q), 0.05, 3), 0.025, p.tyre, sides=6)
    return [
        pipe("barrel", 0.25, 1.08, 0.06, p.grey, 14), pipe("ram", -0.48, 0.27, 0.03, p.pale, 10), pipe("collar", 0.23, 0.30, 0.085, p.dark, 14),
        box("ram block", (0.94, 1.10), (y - 0.08, y + 0.08), (0.70, 0.885), p.grey, bevel=0.012),
        hose(1.31), hose(1.41),
        *[plate("lug", LUG, TOP, heights, p.grey) for heights in HINGES],
        lathed("hinge pin", (*GATE, 0), Z, [(0.624, 0), (0.624, 0.022), (0.706, 0.022), (0.706, 0)], p.pale, count=10),
    ]  # fmt: skip


LUG = [(-0.745, 1.09), (-0.725, 1.07), (-0.675, 1.07), (-0.55, 1.14), (-0.55, 1.30), (-0.745, 1.30)]


def cradle(p):
    """What the nose wheel rests against: a ribbed scoop, and two pads over it."""
    scoop = [(1.04, 0.12), (1.10, 0.12), (1.22, 0.50), (1.15, 0.50)]
    rib = [(1.016, 0.145), (1.06, 0.145), (1.15, 0.475), (1.113, 0.475)]
    ribs = [plate("scoop rib", rib, SIDE, (y - 0.015, y + 0.015), p.dark) for y in (-0.60, -0.36, -0.12, 0.12, 0.36, 0.60)]
    pads = [box("pad", (1.03, 1.20), (y - 0.21, y + 0.21), (0.55, 0.68), p.yellow, bevel=0.025) for y in (-0.36, 0.36)]
    return [plate("scoop", scoop, SIDE, (-0.75, 0.75), p.dark), *ribs, *pads]


def gate(p):
    """The left half of the bar that closes the slot, in its closed place."""
    x, y = GATE
    barrel = rod("gate", [(x, y, 0.22), (x, y, 0.62)], 0.05, p.grey, sides=12)
    beam = box("gate beam", (x - 0.03, x + 0.018), (0.50, y), (0.34, 0.50), p.grey)
    leaf = [(0.04, 0.24), (0.70, 0.24), (0.80, 0.34), (0.80, 0.50), (0.70, 0.62), (0.04, 0.62)]
    leaf = plate("gate plate", leaf, END, (x - 0.05, x - 0.005), p.grey, bevel=(0.008, 0))
    made = joined(barrel, beam, leaf)
    return gate_stripes(p, made)


def gate_stripes(p, made):
    """One striped band on the plate's outer face."""
    outer = GATE[0] - 0.049
    made = repaint(made, [((0, 0, z), Z) for z in (0.44, 0.56)], lambda q: None, (-1, 0, 0))
    return p.warn(made, (-1, 0, 0), (0, 1, 0), within=lambda q: 0.44 < q[2] < 0.56 and q[0] < outer)


def gates(p):
    return {node: shaded([half]) for node, half in zip(("gate_left", "gate_right"), both(gate(p)), strict=True)}


# ================================================================ middle
def middle(p):
    return [
        centre_deck(p),
        deck_hatch(p),
        box("cab base", (6.75, 8.54), (-0.98, 0.98), (0.24, 0.44), p.dark),
        *both(*platform(p)),
    ]


def centre_deck(p):
    """Six plates between the housings: the two that slope up from the slot steel grey, the four behind them dark."""
    level, edge = height_on(DECK_TOP), darker(p.grey)
    face, (bend, joint) = SLOT + 0.025, (DECK_TOP[1][0], 4.60)
    made = plate("centre deck", [(face, 0.26), (6.97, 0.26), *DECK_TOP[:0:-1], (face, level(face))], SIDE, (-1.07, 1.07), p.dark)
    made = repaint(made, [], lambda q: p.grey if q[0] < bend else None, (0, 0, 1))
    groove = lambda xs, y, look: plate("groove", [*((x, level(x) - 0.02) for x in xs), (xs[-1], 1.2), (xs[0], 1.2)], SIDE, y, look)
    across = [groove((x - 0.015, x, x + 0.015), (-1.2, 1.2), look) for x, look in ((bend, edge), (joint, p.grey))]
    along = [groove(xs, (-0.015, 0.015), look) for xs, look in (((SLOT, bend), edge), ((bend, DECK_TOP[2][0], 7.1), p.grey))]
    return cut(made, *across, *along)


def deck_hatch(p):
    """The raised hatch on the level plates, with two sunk handles."""
    hatch = plate("deck hatch", cut_rect((3.55, 4.55), (-0.35, 0.35), 0.03), TOP, (0.90, 0.99), p.dark, bevel=(0, 0.02))
    return cut(hatch, *[box("pull", (3.68, 3.86), (y - 0.05, y + 0.05), (0.97, 1.2), p.grey) for y in (-0.20, 0.20)])


def platform(p):
    """The grating beside the cab, its striped edge, and the hoop to hold on to."""
    outline = [(6.80, 0.90), (8.62, 0.90), (8.62, 1.90), (7.40, 2.22), (6.80, 2.22)]
    reach = height_on([(6.80, 2.22), (7.40, 2.22), (8.62, 1.90)])
    floor = plate("platform", outline, TOP, (0.36, 0.42), p.dark)
    ribs = [box("rib", (x - 0.015, x + 0.015), (0.95, reach(x) - 0.04), (0.40, 0.44), p.dark) for x in [6.93 + 0.09 * i for i in range(17)]]
    rail = bent([(6.95, 2.10, 0.38), (6.95, 2.10, 1.15), (7.40, 2.10, 1.15), (7.40, 2.10, 0.38)], 0.10, 2)
    return [edge_stripes(p, floor), *ribs, rod("hoop", rail, 0.025, p.dark, sides=6)]


def edge_stripes(p, floor):
    """Stripes round the platform's outer edge."""
    slope = (0.32 / 1.2612, 1.22 / 1.2612, 0)
    floor = p.warn(floor, (0, 1, 0), (1, 0, 0))
    return p.warn(floor, slope, (1.22, -0.32, 0))


# ================================================================ cab
def shell(p):
    x0, x1 = CAB_X
    outer = lofted(
        "cab",
        [
            ring((x0, x1 - 0.03), CAB_HALF, (0.04, 0.15), 0.43), ring((x0, x1), CAB_HALF, (0.04, 0.15), 0.50),
            ring((x0, x1), CAB_HALF, (0.04, 0.15), 0.84), ring((x0, SCREEN[0][0]), CAB_HALF, (0.04, 0.13), BELT),
            ring((x0, SCREEN[1][0]), CAB_HALF, (0.04, 0.08), 1.435),
        ],
        [p.white, p.white, p.dark, p.dark, p.white, p.white],
    )  # fmt: skip
    hollow = lofted(
        "hollow",
        [ring((x0 + 0.05, 8.53), 1.00, (0.02, 0.10), z) for z in (0.46, 0.86)] + [ring((x0 + 0.05, 8.30), 1.00, (0.02, 0.06), 1.405)],
        p.dark,
    )
    return cut(outer, hollow)


SCREEN_BOARD = leaning(*SCREEN, out=(1, 0, 0))
BACK = END._replace(zero=END.zero + [CAB_X[0], 0, 0], out=-END.out)
FRONT_WINDOW = rounded(rect((-0.90, 0.90), (0.06, 0.567)), 0.06, 3)
REAR_WINDOW = rounded(rect((-0.85, 0.85), (1.02, 1.40)), 0.05, 2)
DOOR = rect((7.20, 8.10), (0.47, 1.405), 0.03, 2)
DOOR_WINDOW = rounded(rect((7.26, 8.04), (0.90, 1.38)), 0.05, 2)
QUARTER_WINDOW = [(8.15, 0.92), (8.42, 0.92), (8.26, 1.38), (8.15, 1.38)]


def windows(p, cab):
    """The panes in the dark belt."""
    tools, panes = [], []
    for outline, board, name in ((FRONT_WINDOW, SCREEN_BOARD, "windscreen"), (REAR_WINDOW, BACK, "rear window")):
        tools.append(plate("opening", outline, board, (-0.15, 0.1), p.dark))
        panes.append(pane(name, grown(outline, 0.004), board, -GLASS_AT, p.glass))
    for outline, name in ((DOOR_WINDOW, "door window"), (QUARTER_WINDOW, "quarter window")):
        tools.append(plate("opening", outline, SIDE, (-1.2, 1.2), p.dark))
        panes += both(pane(name, grown(outline, 0.004), SIDE, CAB_HALF - GLASS_AT, p.glass))
    return cut(cab, *tools), panes


def on_cab(p):
    """What hangs on the left of the cab."""
    return [
        box("door handle", (7.30, 7.44), (1.03, 1.075), (0.77, 0.81), p.dark),
        *[box("hinge", (8.08, 8.13), (1.03, 1.072), (z, z + 0.08), p.dark) for z in (0.55, 0.74)],
        box("window bar", (7.64, 7.67), (0.995, 1.028), (0.90, 1.38), p.dark),
        *mirror(p, (8.16, 8.24), (1.55, 1.75), (1.02, 1.38), -1, [((8.33, 1.02, 1.32), 1.32), ((8.38, 1.02, 1.10), 1.10)]),
    ]


def inside(p):
    """Two seats, the dashboard and the steering wheel."""
    dash = plate("dashboard", [(8.12, 0.60), (8.545, 0.60), (8.51, 0.82), (8.36, 0.84), (8.16, 0.78)], SIDE, (-1.01, 1.01), p.grey)
    seats = [seat(p, 7.62, y, 0.46, 1, (1.18, 1.34), low=0.22) for y in (0.45, -0.45)]
    dials = box("dials", (8.24, 8.36), (0.25, 0.65), (0.76, 0.92), p.dark, bevel=0.015)
    return [dash, dials, *seats[0], *seats[1], *steering(p, 8.00, 0.45, 0.94, 1)]


def cab(p):
    made, panes = windows(p, shell(p))
    door = frame("door", DOOR, 0.02, SIDE, (CAB_HALF - 0.02, 1.2), darker(p.white))
    door = repaint(door, [((0, 0, BELT), Z)], lambda q: p.dark if q[2] > BELT else None)
    panel = frame("panel", rounded(rect((-0.62, 0.62), (0.56, 0.78)), 0.03, 2), 0.02, END, (CAB_X[1] - 0.02, 8.8), darker(p.white))
    made = cut(made, *both(door), panel)
    return [
        made, *panes, *both(*on_cab(p)), *inside(p),
        *wiper(p, SCREEN_BOARD, (-0.15, 0.005), (-0.62, 0.36)), *wiper(p, SCREEN_BOARD, (0.70, 0.005), (0.22, 0.36)),
        plate("hatch", cut_rect((7.60, 8.20), (-0.20, 0.20), 0.03), TOP, (1.52, 1.572), p.dark, bevel=(0, 0.01)),
        lamp_band(p, (7.03, 8.42), 1.02, 0.08, (1.425, 1.49)), roof(p, (7.00, 8.46), 1.05, 0.12, (1.48, 1.52, 1.55)),
        *beacon(p, 7.30, 0.0, (1.545, 1.57), 1.65, 0.11),
    ]  # fmt: skip


# ================================================================ ends
def ends(p):
    bumper = plate("bumper", rect((-1.90, 1.90), (0.24, 0.50)), END, (8.55, 8.75), p.dark, bevel=(0, 0.012))
    bumper = p.warn(cut(bumper, box("jaw gap", (8.62, 8.9), (-0.16, 0.16), (0.2, 0.6), p.dark)), (1, 0, 0), (0, 1, 0))
    tongue = [(8.60, -0.09), (8.70, -0.09), (8.75, -0.05), (8.75, 0.05), (8.70, 0.09), (8.60, 0.09)]
    pin = [(0.27, 0), (0.27, 0.022), (0.52, 0.022), (0.52, 0)]
    upstand = [(1.15, 0.48), (1.75, 0.48), (1.75, 0.69), (1.63, 0.81), (1.15, 0.81)]
    upstand = plate("lamp upstand", upstand, END, (8.58, 8.72), p.dark, bevel=0.012)
    return [
        bumper,
        *[plate("jaw plate", tongue, TOP, z, p.grey) for z in ((0.30, 0.33), (0.43, 0.46))],
        lathed("pin", (8.69, 0, 0), Z, pin, p.pale, count=10),
        *both(
            *lamp(p, "head lamp", (8.72, 1.45, 0.65), 1, (0.26, 0.26), 0.18, p.head, stand=upstand),
            *lamp(p, "tail lamp", (-0.735, 1.90, 0.66), -1, (0.20, 0.18), 0.14, p.tail, rim=0.02),
        ),
    ]


def wheels(p, x):
    return [what for side in (-1, 1) for what in wheel(p, "wheel", x, side, **TYRE)]


def tug(p):
    """Everything of the node "tug"."""
    return shaded([*both(housing(p), *on_side(p), *arm_end(p), *machinery(p)), *cradle(p), *middle(p), *cab(p), *ends(p)])
