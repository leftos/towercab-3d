"""Builds KSJC's tower cab from what cab_cut.py left of DN's: tower cab by DN, cut, repainted and fitted into the measured tower.

Run it through scripts/scenery/blender-job.ps1, after cab_cut.py has written cab-cut.npz to the same --out, and with cab-names.txt laid beside it.
The numbers are the brief's, docs/modelling/briefs/ksjc-cab.md: D is measured on DN's file, T is our tower's, C is chosen there.
Cab coordinates are metres, Z up from the carpet, with the origin on the tower's axis and +X on compass bearing 4.

Built here: room, sill with its shelf, ceiling, chairs, the light gun's cord, and what closes the room. All else is DN's, cut, in plain paints:
screens and panels show no picture.
"""

import argparse
import json
import math
import sys
from itertools import pairwise
from pathlib import Path

import numpy as np

REPO = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(REPO / "scripts" / "scenery"))
from common import glb, measure, textures, views
from common.cab_devices import LENS, Chair, build_chairs
from common.cab_gates import (
    Glass,
    Openings,
    Probe,
    Room,
    Stage,
    close,
    from_eye,
    gate_closed,
    gate_faces,
    gate_materials,
    gate_place,
    gate_sight,
    gate_winding,
    gate_words,
    outside,
    render,
    seen,
)
from common.cab_parts import (
    Cut,
    Frame,
    Paintwork,
    Parts,
    area,
    build_carpet,
    corner_shading,
    finish,
    flat,
    half_widths,
    halved,
    held,
    join,
    once,
    plain,
    ray,
    to_hex,
    to_object,
)

# ================================================================ place
AXIS = 4.0  # bearing of +X (C; D: DN's sides lie within 0.35 degrees of right angles to it)
EYE = 1.76  # 25.76 m above the ground (T)
CARPET_HEIGHT = 24.0  # above the tower's ground (C)
TOWER_AXIS = 94.0  # bearing of the tower model's own +X (T)
# Bearings of the middles of our tower's sides, long and short in turn, and how much farther from the axis than the first each stands (T).
SIDES, FARTHER = tuple(range(4, 360, 45)), (0.0, 0.43) * 4
FRAME = Frame(AXIS, EYE, CARPET_HEIGHT, SIDES, FARTHER)

# ================================================================ our tower round it (T)
GLASS = Glass(foot=(0.90, 3.90), lean=0.24, head=3.40)
WALL_FOOT, WALL_CLEAR = -0.60, 0.01  # the wall under the glass leans as the glass does, from this height up; metres the cab keeps from it

# ================================================================ the new sill and ceiling (brief, "Refitting")
# The sill's section: metres from the axis to a long side and to a short one, and the height. Its top is the shelf round DN's room.
BEVEL = 0.005
SILL = (
    (3.10, 3.52, 0.74),
    (3.845, 4.275, 0.74),
    (3.885, 4.315, 0.92),
    (3.10 + BEVEL, 3.52 + BEVEL, 0.92),
    (3.10, 3.52, 0.92 - BEVEL),
)
SILL_EDGE = 2  # which of these is its outer edge, close to our glass
SILL_PIECE = 1.5  # metres: a side is cut into pieces about so long, for its shading (C)
CEILING, STRIP_FOOT = (4.25, 4.68, 3.60), (4.48, 4.91, 3.40)  # the edge of the ceiling, and where the strip that falls from it ends
TOP = 3.65  # nothing of the cab is higher
ROOM = Room(wall=GLASS.foot[1] - WALL_CLEAR, sill=(SILL[SILL_EDGE][2], SILL[SILL_EDGE][0]), ceiling=CEILING[2], top=TOP)
HANGERS = ((-1.160, -0.66), (0.020, 0.4965), (0.040, -1.903), (1.1935, -0.70))  # two to each rail of the lamps, on its middle (D)
HANGER, HANGER_FOOT = 0.010, 3.585  # half as wide as one is (C), and its foot, inside the rail (D)
CORD, CORD_THICK, CORD_SIDES = (0.845, -2.70, 3.32), 0.010, 6  # of the light gun: its foot; up to the ceiling

# ================================================================ what the eye sees (brief, gates 5 to 8 and 10)
OPENINGS = Openings(down=12.4, down_beside=19.6, free=(-6.5, 17.6), up=20.4, lowest=2.90)
LONG_BARE, SHORT_BARE = (4, 6), (5,)  # sides without furniture in their middle, by their number in SIDES
LONG_FREE, SHORT_FREE = 12.2, 11.0  # how far down one sees over the sill there, degrees
CORNER_BARE, CORNER_FREE = 218.0, 10.8  # and on this bearing, beside the middle of a short side
FRONT_94 = 2.515  # metres from the axis to the fronts under the desk on bearing 94 (D)

# ================================================================ holes in DN's room (D)
# Upright walls that look into the room: two ends in the plan, foot and head, paint. Behind the kitchen he has only the outer side of one, and
# beside the stair's landing a doorway leads out of our tower.
INNER_WALLS = (
    ((-2.11, 3.10), (0.13, 3.10), (0.0, 0.76), "#8A8D8F"),
    ((-3.108, 1.12), (-3.108, 1.745), (-0.565, 0.23), "#BBBCBA"),
)
STAIR_BOTTOM = ((-3.115, -0.345), (-2.335, -0.10), -1.195)  # two corners, and the height, just under the lowest tread

# ================================================================ the chairs: middle of the foot ring, and its turn anticlockwise from CHAIR's (D)
CHAIRS = ((0.3190, 1.9827, -120.0), (1.0227, -0.6392, 0.0), (-0.8133, -1.0004, -60.0))
# The chair's new post ends on the star's hub, from which build_chairs takes a few faces for a part of the old one. A low collar closes the hole:
# radius and height of its foot and head (C).
COLLAR, COLLAR_SIDES = ((0.057, 0.099), (0.038, 0.109)), 16
# For the shading the long edges of fronts and shelves are halved, and those of the taller walls of the stair and of the supervisor's desk.
# Metres: up to which height, how far out (C).
LONG_FRONTS, LONG_WALLS = (0.80, 2.90), (1.12, 3.30)
NEEDLE = 5e-5  # metres: a narrower triangle draws nothing, and Blender loses its normals on the way out (C)

# ================================================================ triangles (brief): budget of each group, and what it is cut to
BUDGET = {
    "chairs": 27_900,
    "consoles": 18_000,
    "voice panels": 1_800,
    "radar monitors": 3_000,
    "office monitors": 2_700,
    "flat screens": 900,
    "radar keyboards": 3_150,
    "flight data keyboard": 1_300,
    "red telephone": 4_000,
    "coffee machine": 2_500,
    "microwave": 300,
    "copier": 600,
    "keyboards and mice": 600,
    "knob units": 2_400,
    "emergency radio": 500,
    "strip printer": 500,
    "time stamp": 540,
    "thermostat": 60,
    "extinguisher": 900,
    "binders": 1_600,
    "jack panels": 1_600,
    "light gun": 150,
    "cupboards": 3_000,
    "room": 11_000,
    "lamps": 1_500,
    "ceiling": 100,
    "sill": 200,
}
CUT_TO = {  # each one thing
    "chairs": 7_290,  # seat and back count with the number they had before they were rounded
    "red telephone": 4_000,
    "coffee machine": 2_500,
    "keyboards and mice": 600,
    "extinguisher": 900,
}

# ================================================================ paint
MATERIALS = {  # base colour and roughness (brief)
    "cab_plain": ("#FFFFFF", 0.80),
    "cab_metal": ("#FFFFFF", 0.45),
    "carpet": ("#FFFFFF", 0.95),
    "laminate": ("#FFFFFF", 0.70),
    "ceiling": ("#FFFFFF", 0.95),
}
PAINTWORK = Paintwork(MATERIALS, ("#14191C", 0.80), monitors=(), pictured=())
WHITE, DARK, METAL, SCREEN = "#E4E5E3", "#2A2C2E", "#9A9C9E", "#14191C"
CONSOLE, HOUSING, CUPBOARD, BLACK = "#6A6C6E", "#838486", "#8A8D8F", "#232426"
STAIR, FRONT, CREAM, ORANGE, POT = "#BBBCBA", "#5F6C93", "#CFC6B2", "#C8622A", "#2A3338"
CARPET, DESK, CEILING_PAINT, SILL_PAINT = "#2C3338", "#8B8E90", "#434547", "#5A5D60"
CUSHION = "#7A9CB4"
FOOT_RING = ("#E1E1E1", "#F6FCFC")  # DN's two paints of a chair's foot ring
PLAIN = {  # DN's own plain paints by the hex his file stores (brief)
    "#686868": CONSOLE,
    "#B2B6B8": CUPBOARD,
    "#838383": HOUSING,
    "#FFFFFF": WHITE,
    "#000000": BLACK,
    "#8FBDDB": CUSHION,
    "#5656B1": "#4A4F86",
    "#FF0000": "#A5292B",
    "#F0DDC0": CREAM,
}
CLEAR = {"lamps": LENS, "coffee machine": POT, "red telephone": WHITE}  # what stands for the see-through things that are built opaque
CHAIR = Chair(member=1, middle=CHAIRS[1][:2], faces=27.5, cushion=CUSHION, post=HOUSING, most=CUT_TO["chairs"])
CHROMA_MOST, LIGHT_LEAST, LIGHT_MOST = 40.0, 25.0, 85.0  # what any other of his paints is held to (brief)
PICTURES = (  # first and last number of his pictures, and what stands for them: material and paint (brief, "Pictures")
    (1, 3, "cab_metal", METAL),
    (4, 4, "cab_plain", HOUSING),  # a maker's name let into the frames of the office monitors: left out it would leave its letters as holes
    (5, 7, "cab_metal", METAL),
    (8, 90, "cab_plain", "#D8D5C8"),  # single keycaps, as 481 to 819
    (91, 95, "cab_plain", BLACK),
    (96, 96, "cab_plain", WHITE),  # a maker's plate, as 128 to 130, 332, 457, 471 and 832: blank, in the paint of what it lies on
    (97, 99, "cab_plain", "#9EA3A6"),
    (100, 100, "cab_plain", DARK),
    (102, 102, "cab_metal", METAL),
    (103, 106, "cab_plain", "#24408A"),
    (107, 123, "cab_plain", ORANGE),
    (124, 127, "cab_plain", "#17181A"),
    (128, 129, "cab_plain", CONSOLE),
    (130, 130, "cab_plain", WHITE),
    (131, 131, "cab_plain", "#17181A"),
    (132, 145, "cab_plain", "#3A464E"),
    (146, 156, "cab_plain", DARK),
    (157, 157, "cab_plain", "#1B1C1E"),
    (158, 161, "cab_plain", DARK),
    (162, 162, "cab_plain", "#9EA3A6"),
    (163, 163, "cab_plain", CREAM),
    (164, 167, "cab_plain", "#9EA3A6"),
    (168, 168, "cab_plain", "#0D0E10"),
    (169, 169, "cab_plain", "#9EA3A6"),
    (170, 170, "cab_plain", SCREEN),
    (171, 321, "cab_plain", "#828C8A"),
    (322, 327, "cab_plain", SCREEN),
    (328, 328, "cab_plain", "#D9DAD8"),
    (329, 329, "cab_plain", "#455F93"),
    (331, 331, "cab_plain", FRONT),
    (332, 332, "cab_plain", HOUSING),
    (333, 333, "cab_plain", DARK),
    (334, 339, "cab_plain", "#D9DAD8"),
    (340, 340, "carpet", CARPET),
    (341, 341, "cab_plain", SCREEN),
    (342, 372, "cab_plain", DARK),
    (373, 373, "cab_plain", SCREEN),
    (374, 445, "cab_plain", DARK),
    (446, 452, "cab_plain", SCREEN),
    (453, 456, "cab_plain", BLACK),
    (457, 457, "cab_metal", METAL),
    (458, 458, "cab_plain", WHITE),
    (459, 463, "cab_metal", METAL),
    (464, 470, "cab_plain", ORANGE),
    (471, 471, "cab_plain", CONSOLE),
    (472, 472, "cab_plain", DARK),
    (473, 473, "cab_plain", BLACK),
    (475, 475, "cab_plain", SCREEN),
    (476, 476, "laminate", DESK),
    (477, 477, "cab_plain", STAIR),
    (478, 478, "cab_plain", SCREEN),
    (479, 479, "cab_plain", "#0A0C14"),
    (480, 480, "cab_plain", HOUSING),
    (481, 819, "cab_plain", "#D8D5C8"),
    (820, 821, "cab_plain", FRONT),
    (822, 822, "cab_plain", SCREEN),
    (823, 823, "cab_plain", "#D9DAD8"),
    (824, 824, "cab_plain", DARK),
    (825, 825, "cab_plain", "#72797B"),
    (826, 826, "cab_plain", "#17191B"),
    (827, 827, "cab_plain", STAIR),
    (828, 832, "cab_plain", DARK),
)
# Beside the cut, never in the repo: the SHA-256 of each name of a person or maker that the gate looks for, in small letters, one a line.
NAMES = "cab-names.txt"


def paint_of(picture, colour, alpha, group):
    """The material and the paint (hex) that stand for one of DN's."""
    if alpha < 1:
        return "cab_plain", CLEAR[group]
    if picture >= 0:
        return next((m, h) for low, high, m, h in PICTURES if low <= picture <= high)
    stored = to_hex(textures.to_srgb(colour))
    if group == "chairs" and stored in FOOT_RING:
        return "cab_metal", METAL
    return "cab_plain", PLAIN.get(stored) or held(colour, CHROMA_MOST, (LIGHT_LEAST, LIGHT_MOST))


# ================================================================ the outline of our tower
def outline(level):
    """The eight corners of a level, each between one side of SIDES and the next. level holds how far a long side stands from the axis, how far a
    short one, and the height. The bearing of a corner changes with the distances, so none is written down."""
    long, short, z = level
    ways = np.array([ray(FRAME, side, 0)[:2] for side in SIDES])
    far = np.where(np.array(FARTHER) > 0, short, long)
    both, off = np.stack([ways, np.roll(ways, -1, 0)], 1), np.stack([far, np.roll(far, -1)], 1)
    return np.column_stack([np.linalg.solve(both, off[..., None])[..., 0], np.full(len(SIDES), z)])


# ================================================================ DN's parts and what closes his room
def build_room(cut):
    """What is no thing of its own: carpet, desks, trough, fronts, supervisor's desk, stair and parapets, and the faces that close it."""
    corners, looks = cut.part("room")
    floor = np.char.startswith(looks, "carpet") & (np.abs(corners[..., 2]).max(1) < 0.002)
    walls = np.char.startswith(looks, plain(STAIR)) | np.char.startswith(looks, plain(FRONT))
    fronts = ~floor & ~walls
    parts = halved(corners[walls], looks[walls], *LONG_WALLS), halved(corners[fronts], looks[fronts], *LONG_FRONTS)
    made = [finish(*(np.concatenate(field) for field in zip(*parts, strict=True))), *close_holes()]
    if floor.any():  # none is seen when the winding is left as it is
        made.append(build_carpet(corners[floor], CARPET))
    return join(made)


def close_holes():
    """Faces for the places where DN's room is open to what lies below."""
    for (ax, ay), (bx, by), (low, high), paint in INNER_WALLS:
        inward = (-(ax + bx), -(ay + by), 0)
        yield flat([(ax, ay, low), (bx, by, low), (bx, by, high), (ax, ay, high)], "cab_plain", paint, inward)
    (x0, y0), (x1, y1), z = STAIR_BOTTOM
    yield flat([(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], "cab_plain", "#17191B", (0, 0, 1))


def build_collars():
    """The collar round the foot of each chair's post."""
    made = Parts()
    for x, y, _ in CHAIRS:
        turns = 2 * np.pi * np.arange(COLLAR_SIDES) / COLLAR_SIDES
        made.loft([[(x + r * math.cos(t), y + r * math.sin(t), z) for t in turns] for r, z in COLLAR], plain(HOUSING), (False, False))
    return made.soup()


def build_light_gun(cut):
    """The author's light gun with the cord it hangs on."""
    x, y, foot = CORD
    r, turns = CORD_THICK / 2, 2 * np.pi * np.arange(CORD_SIDES) / CORD_SIDES
    cord = Parts()
    cord.loft([[(x + r * math.cos(t), y + r * math.sin(t), z) for t in turns] for z in (foot, CEILING[2])], plain(BLACK), (False, False))
    return join([finish(*cut.part("light gun")), cord.soup()])


# ================================================================ the new sill and ceiling
def build_sill(leave_out_side):
    """One closed ring in which our posts stand. Its top is a shelf from the author's trough to our glass."""
    rings = np.array([outline(level) for level in SILL])
    made = []
    for k in range(len(SIDES)):
        if leave_out_side and k == len(SIDES) - 1:
            continue
        start, end = rings[:, k - 1], rings[:, k]  # a corner lies between its side and the next
        count = max(1, round(np.linalg.norm(end[0] - start[0]) / SILL_PIECE))
        cuts = [start + (end - start) * i / count for i in range(count + 1)]
        for one, two in pairwise(cuts):
            middle = (one.mean(0) + two.mean(0)) / 2
            for i in range(len(SILL)):
                j = (i + 1) % len(SILL)
                face = np.array([one[i], two[i], two[j], one[j]])
                made.append(flat(face, "cab_plain", SILL_PAINT, face.mean(0) - middle))
    return join(made)


def build_ceiling(cut):
    """A level face over the room, the strip that falls from its edge to our glass head, and the rails of the lamps with their hangers."""
    edge, foot = outline(CEILING), outline(STRIP_FOOT)
    made = [flat(edge, "ceiling", CEILING_PAINT, (0, 0, -1)), finish(*cut.part("tracks"))]
    for i in range(len(SIDES)):
        made.append(flat([edge[i - 1], edge[i], foot[i], foot[i - 1]], "cab_plain", CEILING_PAINT, (0, 0, -1)))
    hangers = Parts()
    for x, y in HANGERS:
        low, high = (x - HANGER, y - HANGER, HANGER_FOOT), (x + HANGER, y + HANGER, CEILING[2])
        hangers.box(low, high, plain(CONSOLE), ends=(False, False))
    return join([*made, hangers.soup()])


# ================================================================ the whole
def build(cut, leave_out_side):
    """Every group of the cab as finished triangles, by its name."""
    made = {"room": build_room(cut), "chairs": join([build_chairs(FRAME, cut, CHAIR, CHAIRS), build_collars()])}
    made |= {"light gun": build_light_gun(cut), "sill": build_sill(leave_out_side), "ceiling": build_ceiling(cut)}
    for name in cut.names:
        if name not in made and name != "tracks":
            made[name] = finish(*cut.part(name), CUT_TO.get(name))
    return {name: without_needles(once(soup)) for name, soup in made.items()}


def without_needles(soup):
    """The triangles but for those narrower than NEEDLE."""
    long = np.linalg.norm(np.roll(soup.corners, -1, 1) - soup.corners, axis=2).max(1)
    return soup.only(2 * area(soup.corners) / long > NEEDLE)


# ================================================================ gates
def fronts():
    """What gate 5 looks at: the carpet, the ceiling, and the fronts under the desk on bearing 94."""
    out = ray(FRAME, 94, 0)
    return (
        ("straight down at 0, 0", (0, 0, EYE), (0, 0, -1), "carpet", lambda p: p[2], 0.0, 0.005),
        ("straight up at 0, 0", (0, 0, EYE), (0, 0, 1), "ceiling", lambda p: p[2], CEILING[2], 0.005),
        ("outward on bearing 94", (0, 0, 0.6), out, "cab_plain", lambda p: math.hypot(p[0], p[1]), FRONT_94, 0.02),
    )


def gate_wall(report, model):
    """Every corner inside the leaning wall under our glass, which gate_place takes for upright."""
    p = model.corners.reshape(-1, 3)
    p = p[(p[:, 2] >= WALL_FOOT) & (p[:, 2] <= GLASS.foot[0])]
    gap = GLASS.foot[1] + GLASS.lean * (p[:, 2] - GLASS.foot[0]) - half_widths(FRAME, p).max(1)
    report.at_least("9 nearest to our wall under the glass", gap.min(), WALL_CLEAR - 1e-4)
    if gap.min() < WALL_CLEAR:
        report.note("9 where at the wall", np.round(p[np.argsort(gap)[:12]], 3).tolist())


def gate_corner_sight(report, probe):
    """How far down the controller sees over the sill on a bearing that is no side's middle, which gate_sight cannot ask."""
    downs = np.arange(5.0, 20.0, 0.01)
    met = next((d for d in downs if probe.hit((0, 0, EYE), ray(FRAME, CORNER_BARE, -d)) is not None), 99.0)
    report.near(f"10 lowest free ray on bearing {CORNER_BARE:.0f}, degrees down", met - 0.01, CORNER_FREE, 0.15)


def measure_cab(path, out):
    model = glb.Glb(path)
    report, probe = measure.Report(), Probe(model)
    groups = json.loads((out / "cab_groups.json").read_text(encoding="utf-8"))
    report.note("1 triangles, bytes", [len(model.corners), model.bytes])
    report.note("3 triangles by group: built, budget", {name: [count, BUDGET[name]] for name, count in groups.items()})
    gate_materials(report, model)
    gate_faces(report, model)
    gate_winding(report, probe, fronts())
    gate_closed(report, probe, FRAME, OPENINGS)
    gate_place(report, model, FRAME, GLASS, ROOM)
    gate_wall(report, model)
    gate_sight(report, probe, FRAME, LONG_BARE, LONG_FREE)
    gate_sight(report, probe, FRAME, SHORT_BARE, SHORT_FREE)
    gate_corner_sight(report, probe)
    here = Path(__file__).resolve()
    files = (here, here.with_name("cab_cut.py"), REPO / "scenery" / "KSJC" / "manifest.json")
    gate_words(report, model, set(MATERIALS), out / NAMES, files)
    report.write(out / "cab_measures.json")
    return report


# ================================================================ stills (brief, "Stills")
LOW_SUN = views.turn_of(255, AXIS), 6
VIEWS = {
    "01_opens_day": seen(FRAME, 336.6, -4, 60),
    "01_opens_low": seen(FRAME, 336.6, -4, 60, light=LOW_SUN),
    "01_opens_night": seen(FRAME, 336.6, -4, 60, night=True),
    "01b_runways_day": seen(FRAME, 48, -4, 60),
    "01b_runways_night": seen(FRAME, 48, -4, 60, night=True),
    "02_desk_day": seen(FRAME, 80, -27, 60),
    "02_desk_night": seen(FRAME, 80, -27, 60, night=True),
    "06_chair": close(FRAME, (0.10, -1.10, 1.26), (1.02, -0.64, 0.5), 55, (1000, 1000)),
    "07_radar_desk": close(FRAME, (1.20, 0.10, 1.75), (2.90, 0.10, 0.95), 70),
    "08_supervisor": close(FRAME, (-0.60, 0.10, 1.90), (-2.20, -0.10, 0.85), 75),
    "09_kitchen": close(FRAME, (0.30, 1.20, 1.80), (-0.60, 3.00, 0.80), 85),
    "10_corner_049": close(FRAME, (1.00, -1.00, 1.80), (2.50, -2.40, 0.95), 75),
    "10b_corner_319": close(FRAME, (0.90, 1.20, 1.80), (2.20, 2.50, 0.90), 75),
    "12_plan": from_eye(FRAME) | {"eye": (0, 0, 2.7), "yaw": 0, "pitch": -90, "flat": 8.0, "size": (2000, 2000)},
}
VIEWS |= {f"03_turn_{(4 + 30 * k):03d}": seen(FRAME, 4 + 30 * k, -12, 62, (1200, 800)) for k in range(12)}
VIEWS |= {f"04_down_{b:03d}": seen(FRAME, b, -50, 80, (1200, 900)) for b in (0, 90, 180, 270)}
VIEWS |= {f"05_up_{b:03d}": seen(FRAME, b, 30, 80, (1200, 900)) for b in (48, 228)}
VIEWS |= {f"11_outside_{b:03d}": outside(FRAME, b, 40.0, EYE) for b in (20, 110, 200, 290)}
VIEWS |= {"11_outside_far": outside(FRAME, 48, 300.0, 50.0 - CARPET_HEIGHT)}


def make(wanted, out):
    """Builds the cab from what cab_cut.py left, wrong on purpose where a gate is to be proved, and exports it."""
    views.clear_scene()
    groups = build(Cut(out / "cab-cut.npz", paint_of), wanted.leave_out_sill_side)
    (out / "cab_groups.json").write_text(json.dumps({name: len(soup) for name, soup in groups.items()}, indent=1), encoding="utf-8")
    cab = join(groups.values())
    glb.export([to_object("cab", cab, corner_shading(cab, np.zeros((0, 3, 3)), ()), {}, PAINTWORK)], out / "cab.glb")
    glb.slim(out / "cab.glb", plain=tuple(MATERIALS))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--views", default="")
    parser.add_argument("--tower", type=Path, default=REPO / "scenery" / "KSJC" / "tower.glb", help="our tower in the stills, with its second glass")
    parser.add_argument("--no-build", action="store_true", help="measure and render the GLB already in --out")
    parser.add_argument("--draft", action="store_true", help="end well though a gate fails")
    parser.add_argument("--leave-out-sill-side", action="store_true", help="only to prove the gate that nothing is open downward: it must then fail")
    wanted = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :])
    out = wanted.out.resolve()
    path = out / "cab.glb"
    if not wanted.no_build:
        make(wanted, out)
    report = measure_cab(path, out)
    if wanted.views:
        render(path, out, wanted.views.split(","), Stage(FRAME, wanted.tower.resolve(), TOWER_AXIS, (), VIEWS))
    if report.failed and not wanted.draft:
        raise SystemExit("failed: " + "; ".join(r["measure"] for r in report.failed))


main()
