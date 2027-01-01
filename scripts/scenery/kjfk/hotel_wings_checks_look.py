"""KJFK TWA Hotel wings: the gates for paints, pictures, the rows and panes of the glass, and light, on the finished GLB.

Like hotel_wings_checks, which calls it, it reads the file alone: a ray finds the face, and the face its place on the picture. The numbers
compared with are written out here from docs/modelling/briefs/kjfk-hotel-wings.md, "brief".
"""

from typing import NamedTuple

import numpy as np
from common import measure, textures

# Paint and roughness (brief); reflection: its factor and its colour (brief; for glass, red and water settled in the app).
# The glass has a white paint and its colour in the picture, and the end wall's paint is judged with its tile.
WANTED = {
    "hotel_glass": ("#FFFFFF", 0.12, (0.3, 8)), "end_wall": (None, 0.85, (1, 1)), "roof_pale": ("#C3C2BD", 0.90, (1, 1)),
    "box_white": ("#DDDDD9", 0.88, (1, 1)),
    "plant_grey": ("#9A9EA1", 0.70, (1, 1)), "bar_red": ("#A0545F", 0.85, (0.3, 1)), "pool_water": ("#6FB3BD", 0.20, (0.5, 4)),
    "plinth": ("#6A6D6E", 0.80, (1, 1)),
    "dark_gap": ("#3A3C3E", 0.90, (1, 1)),
}  # fmt: skip
GLASS, CAP, SEAM, END_WALL = "#2B3138", "#8A7A6B", "#1A1C1E", "#D2CEC5"
JOINTS = 1.05, 4.0, 6.95, 9.9, 12.85, 15.8, 18.75, 21.7
PANES = {("north", "inner"): 65, ("north", "outer"): 78, ("south", "inner"): 54, ("south", "outer"): 63}
STEP = 0.01  # metres between two looks along a front or up it
CAP_LIGHT, SEAM_LIGHT, BLIND_LIGHT = 35.0, 15.0, 25.0  # L* over which a place is a cap, under which it is a joint, over which it is a blind
LIT = 0.05  # a level over this is light


class Front(NamedTuple):
    """One curved front, looked at squarely from outside: its arc, and the turns at which its glass begins and ends."""

    name: str
    centre: np.ndarray
    radius: float
    sign: int  # 1 where one looks from beyond the arc toward its centre, -1 from the centre's side
    turns: tuple

    def look(self, probe, turn, height):
        way = np.array([np.cos(turn), np.sin(turn), 0])
        start = np.append(self.centre, height) + (self.radius + self.sign * 6) * way
        return probe.hit(start, -self.sign * way, 9)


def find_front(probe, key, place):
    """The stretch of a front that is glass, between its two end walls."""
    centre, radius, west, east = place
    one, two = (np.arctan2(p[1] - centre[1], p[0] - centre[0]) for p in (west, east))
    sign = -1 if key[1] == "inner" else 1
    front = Front(" wing, ".join(key) + " front", np.array(centre), radius, sign, (one, two))
    turns = np.linspace(one, two, int(abs(two - one) * radius / STEP))
    seen = [turn for turn in turns if (found := front.look(probe, turn, 12.5)) and found[1] == "hotel_glass"]
    return front._replace(turns=(seen[0], seen[-1]) if seen else (one, two))


def light_of(look, found):
    return measure.lightness(look.base(found)) if found else -1.0


def level_of(look, found):
    return float(np.max(look.glow(found))) if found else -1.0


def runs_of(flags):
    """The first and the last place of each unbroken run of true ones."""
    edges = np.flatnonzero(np.diff(np.concatenate([[0], np.asarray(flags, int), [0]])))
    return [(a, b - 1) for a, b in zip(edges[::2], edges[1::2])]


# ---------------------------------------------------------------- paints and the flute tile
def _wrong(made):
    """Whether a material differs from the brief's paint, roughness, metal or reflection."""
    paint, rough, shine = WANTED.get(made["name"], ("#000000", -1, (-1, -1)))
    body, reflected = made["pbrMetallicRoughness"], made.get("extensions", {}).get("KHR_materials_specular", {})
    off = [abs(body.get("roughnessFactor", 1) - rough), abs(body.get("metallicFactor", 1))]
    off += [abs(reflected.get("specularFactor", 1) - shine[0]), *(abs(c - shine[1]) for c in reflected.get("specularColorFactor", (1, 1, 1)))]
    if paint:
        off.append(np.abs(textures.to_srgb(np.array(body.get("baseColorFactor", (1, 1, 1, 1))[:3])) - textures.rgb(paint)).max())
    return max(off) > 0.01


def measure_paints(report, model):
    wrong = [m["name"] for m in model.materials if _wrong(m)] + sorted(set(WANTED) ^ {m["name"] for m in model.materials})
    report.at_most(f"paints that differ from the brief's table {wrong}", len(wrong), 0)
    lit = [m["name"] for m in model.materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0 and m["name"] != "hotel_glass"]
    report.at_most(f"paints that glow besides the glass: end walls, roofs, pool {lit}", len(lit), 0)
    glass = model.materials[model.material_named("hotel_glass")]
    masked = "specularTexture" in glass.get("extensions", {}).get("KHR_materials_specular", {})
    report.at_most("glass without the mask that dulls its caps and joints", int(not masked), 0)


def measure_end_walls(report, look, probe):
    """Flutes and joint of one end wall, the Hughes Wing's west one, looked at from outside along its foot and up it."""
    one, two = np.array([-29.9, -87.1]), np.array([-27.6, -103.2])
    way = (two - one) / np.linalg.norm(two - one)
    out = np.array([way[1], -way[0]])
    seen = lambda along, height: light_of(look, probe.hit((*(one + along * way + 3 * out), height), (*-out, 0), 9))
    tones = np.array([seen(x, 6.0) for x in np.arange(2, 12, STEP)])
    grooves = runs_of(tones < (tones.min() + tones.max()) / 2)
    gaps = np.diff([(a + b) / 2 for a, b in grooves]) * STEP
    report.near("end wall: metres from flute to flute", float(np.mean(gaps)) if len(gaps) else 0.0, 0.20, 0.005)
    up = np.arange(1.5, 23.7, STEP)
    column = np.array([seen(6.0, h) for h in up])
    joints = [float(up[[a, b]].mean()) for a, b in runs_of(column < column.max() - 2)]
    report.near("end wall: level joints", len(joints), 1, 0)
    report.near("end wall: its level joint, h", joints[0] if joints else 0.0, 11.9, 0.03)
    made = look.model.materials[look.model.material_named("end_wall")]["pbrMetallicRoughness"]
    tile = look.pictures[look.model.json["textures"][made["baseColorTexture"]["index"]]["source"]]
    mean = tile.mean((0, 1)) * made["baseColorFactor"][:3]
    report.at_most("end wall: mean colour from the brief's, farthest channel of 255", measure.farthest(mean, textures.rgb(END_WALL)), 2)


# ---------------------------------------------------------------- rows, panes, blinds and lights
def measure_rows(report, look, probe, front):
    """The level joints up the middle of a pane, and with them the rows."""
    one, two = front.turns
    pane = (two - one) / PANES[tuple(front.name.removesuffix(" front").split(" wing, "))]
    up = np.arange(0.9, 23.79, STEP)
    found = [front.look(probe, one + 20.5 * pane, h) for h in up]
    dark = [f is not None and f[1] == "hotel_glass" and light_of(look, f) < SEAM_LIGHT for f in found]
    places = np.array([h for h, is_dark in zip(up, dark) if is_dark and h < 23.5])
    joints = [float(part.mean()) for part in np.split(places, np.flatnonzero(np.diff(places) > 0.1) + 1)] if len(places) else []
    report.near(f"{front.name}: rows of glass", len(joints), 8, 0)
    off = max((abs(a - b) for a, b in zip(joints, JOINTS)), default=99.0) if len(joints) == len(JOINTS) else 99.0
    report.at_most(f"{front.name}: row joints, farthest from the brief's h", float(off), 0.03)


def count_panes(look, probe, front):
    """The turn of the middle of each pane, found between the caps in the lowest row, under every blind."""
    one, two = front.turns
    turns = np.linspace(one, two, int(abs(two - one) * front.radius / STEP))
    cap = np.array([light_of(look, front.look(probe, turn, 1.6)) > CAP_LIGHT for turn in turns])
    return [turns[[a, b]].mean() for a, b in runs_of(~cap) if (b - a) * STEP > 0.5]


def measure_fronts(report, look, probe, places):
    lit_all, blind_all = [], []
    for key, place in places.items():
        front = find_front(probe, key, place)
        measure_rows(report, look, probe, front)
        middles = count_panes(look, probe, front)
        report.near(f"{front.name}: panes", len(middles), PANES[key], 0)
        rows = np.array([[level_of(look, front.look(probe, t, (a + b) / 2)) for t in middles] for a, b in zip(JOINTS, (*JOINTS[1:], 23.8))])
        lit = rows > LIT
        lit_all.append(lit)
        report.at_most(f"{front.name}: lit panes right over another", int((lit[1:] & lit[:-1]).sum()), 0)
        wide = [b - a + 1 for row in lit for a, b in runs_of(row)]
        report.at_most(f"{front.name}: lit rooms not two or three panes wide", sum(w not in (2, 3) for w in wide), 0)
        blind_all += [light_of(look, front.look(probe, t, high - 0.25)) > BLIND_LIGHT for t in middles for high in JOINTS[1:]]
    count = sum(x.size for x in lit_all)
    report.near("lit share of all panes, percent", 100 * sum(int(x.sum()) for x in lit_all) / count, 15, 3)
    report.near("panes of the rooms with a blind, percent", 100 * float(np.mean(blind_all)), 20, 5)


def measure_light(report, model, look, probe, places):
    """Levels on the glass sheet itself, and the dark of caps and joints."""
    glass = model.materials[model.material_named("hotel_glass")]
    picture = lambda slot: look.pictures[model.json["textures"][slot["index"]]["source"]]
    colour, glow = picture(glass["pbrMetallicRoughness"]["baseColorTexture"]), picture(glass["emissiveTexture"]).max(2)
    srgb = np.round(textures.to_srgb(colour) * 255)
    for name, paint in (("caps", CAP), ("joints", SEAM)):
        mine = np.abs(srgb - np.round(textures.rgb(paint) * 255)).max(2) <= 1
        report.at_least(f"{name}: pixels of the brief's {paint} on the sheet", int(mine.sum()), 10_000)
        report.at_most(f"{name}: strongest light on them", float(glow[mine].max(initial=0.0)), 0.01)
    report.at_most("light: strongest on the whole sheet", float(glow.max()), 0.56)
    window = probe.hit((-2.0, -110.0, 24.9), (0, 1, 0), 40)
    report.near("bar's windows: light", level_of(look, window) if window and window[1] == "hotel_glass" else -1.0, 0.55, 0.02)
    front = find_front(probe, ("south", "outer"), places["south", "outer"])
    levels = [level_of(look, front.look(probe, t, h + 2.7)) for t in np.linspace(*front.turns, 800) for h in JOINTS[:7]]
    report.near("rooms: strongest light", float(max(levels)), 0.49, 0.03)


def measure_look(report, model, probe, places):
    look = measure.Look(model)
    measure_paints(report, model)
    measure_end_walls(report, look, probe)
    measure_fronts(report, look, probe, places)
    measure_light(report, model, look, probe, places)
