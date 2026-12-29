"""Holds a finished tower cab against its brief, draws its stills and installs it. For an airport's cab.py.

A gate writes its rows into a measure.Report, each beginning with the gate's number. Everything is measured on the GLB read back from disk.
"""

import hashlib
import json
import math
import re
import tempfile
from dataclasses import dataclass
from itertools import permutations
from pathlib import Path

import bpy
import numpy as np

from common import glb, manifest, measure, textures, views
from common.cab_parts import SHADE_LEAST, Frame, half_widths, ray, shared_parts
from common.cab_screens import BEFORE, LIGHTEST, monitor_place
from common.mesh import normalised

GLASS_CLEAR = 0.01  # metres the cab keeps from our glass
THING_ROOM, THING_OFF = 0.012, 0.02  # metres a thing's box is wider when it is looked for, and a thing may be off
COUNTS = (
    *("none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"),
    *("eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"),
)

OUR_TOWER = 20.0  # metres from the eye within which cab and tower stand
JOINT_NEAR = 0.03  # metres a joint between two panes lies from the glass at most

TOWER_KEYS = ("removes", "cameraPosition")  # what of the manifest itself a tower's script gives
ALL_ORDERS = 5  # models of which every order of installing is tried

# The app lights every surface from the sky alike, whatever stands before it: its colour times one factor. Only the sun throws shadows, and nothing
# lights anything else. The screens shine by day too. The stills do the same (C), with factors set by the brief's table of L*.
DAY_LIGHT, NIGHT_LIGHT = 0.55, 0.05
APART = 1e-4  # metres: Cycles goes through both of two faces back to back, so for the stills each stands so far off its sheet


@dataclass(frozen=True)
class Limits:
    """What a cab may weigh."""

    triangles: int
    bytes: int
    materials: int
    images: int
    pixels: int  # the longest side of an image
    budget: dict  # triangles by group
    reserve: dict  # what single groups may spend over theirs


@dataclass(frozen=True)
class Glass:
    """Our tower's panes about the cab."""

    foot: tuple  # height and half width at the sill
    lean: float  # how fast the glass leans out
    head: float  # height of its upper edge


@dataclass(frozen=True)
class Room:
    """How far the cab reaches in our tower, in metres."""

    wall: float  # half width under the glass
    sill: tuple  # height and half width of the sill's outer edge
    ceiling: float
    top: float  # nothing of the cab is higher


@dataclass(frozen=True)
class Openings:
    """Between which angles from the eye the cab is closed and where it is free. Degrees."""

    down: float  # closed from here down
    down_beside: float  # and so from the places beside the eye
    free: tuple  # from the lowest to the highest ray that meets nothing
    up: float  # closed from here up
    lowest: float  # metres: what is met upward is no lower
    beside: tuple  # X and Y of the places beside the eye, at its height, from which nothing may be open downward either
    bearings: tuple  # the first and the last whole bearing of each part of the turn that is free outward


@dataclass(frozen=True)
class Runway:
    """The middle line of a runway as seen from the tower."""

    ends: tuple  # bearing and metres from the tower's axis of each
    hidden: int  # points of it that may be hidden
    clear: float  # within so many metres of its second end none may be


@dataclass(frozen=True)
class Mod:
    """The airport's folder and what the cab writes into its manifest."""

    folder: Path
    airport: str
    entry: dict
    version: str
    others_version: str  # what the newest of the airport's other scripts gives
    author: str
    camera_height: float  # of the manifest's camera, above the field


@dataclass(frozen=True)
class Stage:
    """What the stills show."""

    frame: Frame
    tower: Path  # our tower's GLB
    tower_axis: float  # bearing of its own +X
    monitors: tuple  # names of the materials that give light by day too, but for screens
    views: dict  # by name, from seen, outside or close; those whose name begins with 11_ look in through clear glass, and come last


class Probe(measure.Probe):
    """As the app draws, also where two faces lie back to back: the one turned towards the ray is met."""

    def hit(self, start, direction, reach=1000.0):
        start, direction = views.Vector(start), views.Vector(direction).normalized()
        while reach > 0:
            point, _, triangle, distance = self.tree.ray_cast(start, direction, reach)
            if point is None:
                return None
            for _, normal, other, _ in [(point, self.tree_normal(triangle), triangle, 0), *self.tree.find_nearest_range(point, 2e-5)]:
                if normal.dot(direction) < 0:
                    return np.array(point), model_name(self, other), other
            start, reach = point + direction * 1e-5, reach - distance - 1e-5
        return None

    def tree_normal(self, triangle):
        a, b, c = self.glb.corners[triangle]
        return views.Vector(np.cross(b - a, c - a))


def model_name(probe, triangle):
    return probe.glb.materials[probe.glb.material[triangle]]["name"]


def open_ways(probe, frame, eye, ups):
    """The bearings and angles in which nothing of the cab is met."""
    return [(b, float(u)) for b in range(360) for u in ups if probe.hit(eye, ray(frame, b, u)) is None]


# ================================================================ gates
def gate_size(report, model, groups, limits):
    """The model's limits, and every group within its budget. groups holds how many triangles of each were built."""
    report.at_most("1 triangles", len(model.corners), limits.triangles)
    report.at_most("1 bytes", model.bytes, limits.bytes)
    report.at_most("1 materials", len(model.materials), limits.materials)
    report.at_most("1 images", len(model.images), limits.images)
    report.at_most("1 longest side of an image, px", max((max(size) for size in model.images), default=0), limits.pixels)
    report.near("3 triangles in the file against those built", len(model.corners), sum(groups.values()), 0)
    report.at_most("3 groups without a budget", len(set(groups) - set(limits.budget)), 0)
    for name, budget in limits.budget.items():
        more = limits.reserve.get(name, 0)
        report.at_most(f"3 {name}" + (f", budget {budget} and {more} of the reserve" if more else ""), groups.get(name, 0), budget + more)


def gate_materials(report, model):
    report.at_most("2 double-sided materials", sum(m.get("doubleSided", False) for m in model.materials), 0)
    report.at_most("2 materials that are not opaque", sum(m.get("alphaMode", "OPAQUE") != "OPAQUE" for m in model.materials), 0)
    metallic = [m["pbrMetallicRoughness"].get("metallicFactor", 1) for m in model.materials]
    report.at_most("2 metallic, the highest", max(metallic), 0)
    report.at_most("2 required extensions", len(model.json.get("extensionsRequired", [])), 0)
    report.at_most("2 normal maps", sum("normalTexture" in m for m in model.materials), 0)
    report.note("materials", sorted(m["name"] for m in model.materials))


def gate_faces(report, model):
    p = model.corners
    face = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    report.at_most("4 faces under 1e-9 square metres", int((np.linalg.norm(face, axis=1) / 2 < 1e-9).sum()), 0)
    report.at_most("4 corner normals turned against their face", int((np.einsum("ij,ikj->ik", face, model.normals) <= 0).sum()), 0)
    _, ids = np.unique(np.round(p.reshape(-1, 3) * 1e5).astype(np.int64), axis=0, return_inverse=True)
    turned = [tuple(np.roll(t, -int(t.argmin()))) for t in ids.reshape(-1, 3)]
    report.at_most("4 equal faces stored twice", len(turned) - len(set(turned)), 0)


def gate_winding(report, probe, rays):
    """Rays, each of which has to meet the front of the right surface.

    rays holds for each its name, start and way, the material it meets, a function that reads a number off the point, that number, and how far off
    it may be.
    """
    for name, start, way, wanted, reads, target, off in rays:
        point, met, _ = probe.hit(start, way) or (None, "nothing", None)
        report.near(f"5 {name}: meets the front of {wanted} (met {met})", int(met == wanted), 1, 0)
        report.near(f"5 {name}: where", reads(point) if point is not None else -99.0, target, off)


def gate_closed(report, probe, frame, openings):
    """Nothing is open downward or upward, and nothing stands in the view outward."""
    eye = frame.eye
    ways = open_ways(probe, frame, eye, -np.arange(openings.down, 89.3, 1.0))
    for x, y in openings.beside:
        ways += [(x, y, *w) for w in open_ways(probe, frame, (x, y, eye[2]), -np.arange(openings.down_beside, 90.0, 1.0))]
    report.at_most("6 closed downward: rays that leave the cab", len(ways), 0)
    if ways:
        report.note("6 where, first forty", ways[:40])
    bearings = [b for first, last in openings.bearings for b in range(first, last + 1)]
    met = [(b, float(u)) for b in bearings for u in np.arange(*openings.free, 0.5) if probe.hit(eye, ray(frame, b, u))]
    report.at_most("7 free outward: rays that meet the cab", len(met), 0)
    if met:
        report.note("7 where, first forty", met[:40])
    ways = open_ways(probe, frame, eye, np.arange(openings.up, 90.0, 1.0))
    report.at_most("8 closed upward: rays that leave the cab", len(ways), 0)
    over = np.arange(openings.up, 90.0, 1.0)
    low = min(probe.hit(eye, ray(frame, b, u))[0][2] for b in range(0, 360, 5) for u in over if (b, float(u)) not in ways)
    report.at_least("8 lowest point met upward, Z: nothing but ceiling, strip, rails and lamps", low, openings.lowest)


def gate_place(report, model, frame, glass, room):
    """Every corner inside our tower. Each half width is that of the outline a corner lies on.

    The sill's outer edge is held on every side, less how much farther that side stands, and the worst is reported.
    """
    p = model.corners.reshape(-1, 3)
    across, z = half_widths(frame, p), p[:, 2]
    a = across.max(1)
    foot, wide = glass.foot
    report.at_most(f"9 half width up to Z {foot:g}", a[z <= foot + 1e-4].max(), room.wall + 1e-4)
    behind = (z > foot + 1e-4) & (z <= glass.head + 1e-4)
    gap = wide + glass.lean * (z[behind] - foot) - a[behind]
    report.at_least("9 nearest to our glass", gap.min(), GLASS_CLEAR - 1e-4)
    if gap.min() < GLASS_CLEAR:
        report.note("9 where", np.round(p[behind][np.argsort(gap)[:12]], 3).tolist())
    ring = (np.abs(z - room.sill[0]) < 1e-4) & (a > 0.95 * room.sill[1])
    edges = across[ring].max(0) if ring.any() else np.zeros(1)  # a corner lies on two sides, so each side has its own farthest
    report.near("9 the sill's outer edge, half width", edges[np.abs(edges - room.sill[1]).argmax()], room.sill[1], 0.005)
    lid = model.corners[model.material == model.material_named("ceiling")][..., 2]
    report.near("9 ceiling, lowest", lid.min(), room.ceiling, 0.005)
    report.near("9 ceiling, highest", lid.max(), room.ceiling, 0.005)
    report.at_most("9 highest point", z.max(), room.top)
    report.note("lowest and highest corner", [np.round(p.min(0), 3).tolist(), np.round(p.max(0), 3).tolist()])


def gate_sight(report, probe, frame, sides, lowest):
    """How far down the controller sees over the sill on bearings without furniture. lowest is how far it should be, in degrees.

    sides are the numbers in the frame of the sides whose bearings are asked, from the eye. They share one angle: from an eye on the axis they
    stand equally far out, and one beside the axis asks for each side alone.
    """
    for k in sides:
        b, down = frame.sides[k], 5.0
        while down < 20 and probe.hit(frame.eye, ray(frame, b, -down)) is None:
            down += 0.01
        report.near(f"10 lowest free ray on bearing {b:.0f}, degrees down", down - 0.01, lowest, 0.15)


def gate_monitors(report, probe, frame, monitors, first):
    """The monitors' pictures by name, each a mesh and a material of its own, in its place, upright, and seen from before it.

    monitors is the table that monitor_place reads, first the name of the one that nothing may stand before as seen from the eye.
    """
    model = probe.glb
    count = dict(enumerate(COUNTS)).get(len(monitors), len(monitors))
    names = [m["name"] for m in model.materials]
    parts = [
        (n.get("name"), m.get("name"), p["material"])
        for n in model.json["nodes"]
        if "mesh" in n
        for m in [model.json["meshes"][n["mesh"]]]
        for p in m["primitives"]
    ]
    wanted = [(n, n, n) for n in monitors]
    found = [(node, mesh, names[material]) for node, mesh, material in parts if node != "cab" or names[material].startswith("monitor_")]
    report.near("11 monitors that are a mesh and a material of their own name", sum(found.count(row) == 1 for row in wanted), len(monitors), 0)
    report.at_most(f"11 meshes or materials that are none of the {count}", sum(row not in wanted for row in found), 0)
    worst = np.zeros(4)
    for name in monitors:
        mine = model.material == (names.index(name) if name in names else -1)
        worst = np.maximum(worst, monitor_faults(model.corners[mine], model.uvs[mine], frame, monitors, name))
    report.at_most("11 triangles of a monitor, more or fewer than two", worst[0], 0)
    report.at_most("11 middle, farthest off", worst[1], 0.01)
    report.at_most("11 wide or high, farthest off", worst[2], 0.005)
    report.at_most("11 texture corners, farthest from upright and not mirrored", worst[3], 0.001)
    places = {name: monitor_place(frame, monitors, name) for name in monitors}
    met = {name: probe.hit(place.world((0, 0.5, 0)), -place.ways[1]) for name, place in places.items()}
    hidden = [f"{name} behind {hit and hit[1]}" for name, hit in met.items() if not hit or hit[1] != name]
    report.at_most("11 monitors not met first from half a metre before them", len(hidden), 0)
    report.note("11 which", hidden)
    covered = {name: before_the_eye(probe, frame, monitors, name) for name in monitors}
    report.at_most(f"11 rays from the eye to {first} that meet something else first", covered[first], 0)
    report.note("11 of 225 rays from the eye to each monitor that looks at it, how many meet something else first", covered)


def before_the_eye(probe, frame, monitors, name):
    """How many of the rays from the eye to places all over a monitor meet something before it. None when it looks away."""
    place, (wide, high) = monitor_place(frame, monitors, name), monitors[name][1]
    if place.own(frame.eye)[1] <= 0:
        return None
    parts = np.linspace(-0.495, 0.495, 15)
    met = [probe.hit(frame.eye, place.world((x * wide, BEFORE, z * high)) - frame.eye) for x in parts for z in parts]
    return sum(hit is None or hit[1] != name for hit in met)


def monitor_faults(corners, uvs, frame, monitors, name):
    """How far a monitor's two triangles are from what the table says: their number, middle, size and texture corners."""
    if len(corners) != 2:
        return np.array([abs(len(corners) - 2), 9, 9, 9])
    own, size = monitor_place(frame, monitors, name).own(corners).reshape(-1, 3), np.array(monitors[name][1])
    low, high = own.min(0), own.max(0)
    upright = np.column_stack([own[:, 0] > 0, own[:, 2] < 0])  # a GLB counts down from the top of a picture
    return np.array([0, np.linalg.norm((low + high) / 2), np.abs((high - low)[[0, 2]] - size).max(), np.abs(uvs.reshape(-1, 2) - upright).max()])


def gate_things(report, model, things):
    """Everything that is counted is there: what of the model lies wholly in its box, a little wider, fills the box.

    things holds by name the place of each and, in its own axes, two corners of the box that some part of it fills.
    """
    for name, rows in things.items():
        off = []
        for place, box in rows:
            low, high = np.array(box)
            own = place.own(model.corners)
            mine = own[((own > low - THING_ROOM) & (own < high + THING_ROOM)).all((1, 2))].reshape(-1, 3)
            off.append(max(np.abs(mine.min(0) - low).max(), np.abs(mine.max(0) - high).max()) if len(mine) else 9.0)
        report.near(f"13 {name} within {THING_OFF} m of their places", sum(o <= THING_OFF for o in off), len(rows), 0)
        report.note(f"13 {name}, farthest off", round(float(max(off)), 4))


def gate_light(report, model, monitors):
    """Only the screens give light, at full strength, and no picture of theirs is lighter than the brief allows."""
    glowing = {m["name"]: m for m in model.materials if any(m.get("emissiveFactor", [0])) or "emissiveTexture" in m}
    report.near("12 materials that give light", len(glowing), len(monitors) + 1, 0)
    report.at_most("12 of them neither a monitor nor screens", len(set(glowing) - {*monitors, "screens"}), 0)
    report.at_most(
        "12 light without a picture, or not at factor 1",
        sum(m.get("emissiveFactor") != [1, 1, 1] or "emissiveTexture" not in m for m in glowing.values()),
        0,
    )
    images = {model.json["textures"][m["emissiveTexture"]["index"]]["source"] for m in glowing.values() if "emissiveTexture" in m}
    over = [np.round((model.picture(i).max((0, 1)) - textures.rgb(LIGHTEST)) * 255, 1).tolist() for i in sorted(images)]
    report.at_most("12 the lightest pixel over the limit, counts of 255", max(max(o) for o in over), 0.0)
    report.note("12 by image: over the limit in red, green and blue", over)


def gate_shading(report, model, paints, pictured):
    """The vertex colour is a paint times a shading from 0.60 to 1, to the half count that 8 bits leave open.

    paints are the hex colours of the painted materials, pictured the materials whose colour is their picture's.
    """
    bare = [i for i, m in enumerate(model.materials) if m["name"] in pictured]  # the carpet is not there when the winding is left as it is
    shades = model.colours[np.isin(model.material, bare)]
    report.at_least("14 darkest shading where the colour is a picture's", shades.min(), SHADE_LEAST - 0.6 / 255)
    report.at_most("14 lightest shading there", shades.max(), 1.0)
    report.near("14 share of these corners that some shading darkens", (shades[..., 0] < 0.99).mean(), 0.5, 0.45)
    painted = np.isin(model.material, [model.material_named(m) for m in ("cab_plain", "cab_metal")])
    colours = np.unique(model.colours[painted].reshape(-1, 3), axis=0)[:, None]
    linear, half = np.array([textures.to_linear(textures.rgb(p)) for p in paints])[None], 0.6 / 255
    low = np.maximum(((colours - half) / linear).max(2), SHADE_LEAST)
    high = np.minimum(((colours + half) / linear).min(2), 1.0)
    report.at_most("14 colours that are no paint times a shading from 0.60 to 1", int((low > high).all(1).sum()), 0)


def words_of(value):
    """Every string in the tree of a GLB, but for what names a kind or a unit."""
    if isinstance(value, dict):
        return [w for v in value.values() for w in words_of(v)]
    return [w for v in value for w in words_of(v)] if isinstance(value, list) else [value] if isinstance(value, str) else []


def gate_words(report, model, ours, names, files):
    """What is written in the GLB and in some files. The names nobody may write come from a list that stays outside the repo.

    ours are the words the script gives the GLB. names is a file with the SHA-256 of each name of a person or maker, in small letters, one a line.
    files are the airport's own; the shared modules of the cabs are read with them.
    """
    ours = {"cab", *ours, "SCALAR", "VEC2", "VEC3", "VEC4", "OPAQUE", "2.0", "image/png", "image/jpeg", "Scene"}
    written = words_of(model.json)
    maker = [w for w in written if w.startswith("Khronos glTF Blender I/O")]
    report.near("16 the line of the program that wrote it is Blender's", int(maker == [model.json["asset"].get("generator")]), 1, 0)
    strange = sorted(set(written) - ours - set(maker) - set(model.json.get("extensionsUsed", [])))
    report.at_most("16 words in the GLB that are not this script's", len(strange), 0)
    report.note("16 which", strange)
    names = set(names.read_text(encoding="utf-8").split())
    report.at_least("16 names in the list", len(names), 1)
    is_name = lambda word: hashlib.sha256(word.encode()).hexdigest() in names
    shared = sorted(Path(__file__).resolve().parent.glob("cab_*.py"))
    texts = [json.dumps(model.json), *(p.read_text(encoding="utf-8") for p in (*files, *shared))]
    found = [sum(map(is_name, re.findall("[a-z0-9]+", text.lower()))) for text in texts]
    report.at_most(f"16 names found in the GLB, {', '.join(p.name for p in files)} and common/cab_*.py", sum(found), 0)
    report.note("16 names found in each", found)


def gate_pictures(report, photos, wanted, read):
    """The author's pictures that were opened to be kept, and those that were kept, are the wanted ones and no other.

    read are the numbers of those that were opened for the colour of their triangles alone, none for a cab whose paints have names.
    """
    opened = sorted(int(n) for n in photos["opened"])
    report.near(f"15 pictures opened are the brief's list (opened {opened})", int(opened == list(wanted)), 1, 0)
    report.near("15 pictures kept are the same", int(sorted(int(n) for n in photos if n not in ("opened", "read")) == list(wanted)), 1, 0)
    colours = sorted(int(n) for n in photos["read"])
    report.near(f"15 pictures read for their colour are the brief's list ({len(colours)} read)", int(colours == sorted(read)), 1, 0)
    if colours != sorted(read):
        report.note("15 read against the list: too many, missing", [sorted(set(colours) - set(read)), sorted(set(read) - set(colours))])


# ================================================================ our tower from the eye
def tower_in_cab(path, frame, axis, off):
    """Our tower's GLB in cab coordinates.

    axis is the bearing of the tower's own +X, and off how far along its own X and Y the cab's axis stands from its origin, in metres.
    """
    tower = glb.Glb(path)
    turn = math.radians(frame.axis - axis)
    ways = np.array([[math.cos(turn), math.sin(turn), 0], [-math.sin(turn), math.cos(turn), 0], [0, 0, 1]])
    tower.corners = (tower.corners - [*off, frame.carpet]) @ ways
    tower.normals = tower.normals @ ways
    return tower


def joints_of(tower, frame, glass, paint):
    """The joints between our tower's panes, as one sees them from inside: foot and head of the middle line of each.

    tower is its GLB in cab coordinates, and paint the material of the joints. They are the only faces of it that look inward, lie close inside
    the glass and are taller than half of it.
    """
    corners = tower.corners[tower.material == tower.material_named(paint)]
    (foot, wide), z = glass.foot, corners[..., 2]
    gap = wide + glass.lean * (z - foot) - half_widths(frame, corners.reshape(-1, 3)).max(1).reshape(-1, 3)
    near = ((np.abs(gap) < JOINT_NEAR) & (z > foot - JOINT_NEAR) & (z < glass.head + JOINT_NEAR)).all(1)
    face = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    inward = (face[:, :2] * corners.mean(1)[:, :2]).sum(1) < 0
    corners = corners[near & inward & (np.ptp(z, axis=1) > (glass.head - foot) / 2)]
    if not len(corners):
        return np.empty((0, 2, 3))
    points, ids = np.unique(np.round(corners.reshape(-1, 3), 4), axis=0, return_inverse=True)
    ids, middle = ids.reshape(-1, 3), (foot + glass.head) / 2
    part, made = shared_parts(ids), []
    for p in np.unique(part):
        mine = points[np.unique(ids[part == p])]
        made.append([mine[mine[:, 2] < middle].mean(0), mine[mine[:, 2] > middle].mean(0)])
    return np.array(made)


def ground_ends(frame, runway):
    """The two ends of a runway's middle line on level ground, in cab coordinates."""
    return [metres * ray(frame, bearing, 0) - [0, 0, frame.carpet] for bearing, metres in runway.ends]


def gate_runways(report, probe, frame, runways, step):
    """How much of each runway's middle line is hidden from the eye, asked at points on level ground about step metres apart.

    runways holds by name a Runway. probe is that of the cab, or of what else stands within OUR_TOWER metres of the eye.
    """
    for name, runway in runways.items():
        one, two = ground_ends(frame, runway)
        long = np.linalg.norm(two - one)
        points = [one + (two - one) * part for part in np.linspace(0, 1, int(long // step))]
        hidden = [p for p in points if probe.hit(frame.eye, p - frame.eye, OUR_TOWER)]
        report.at_most(f"23 {name}: points of {len(points)} that are hidden", len(hidden), runway.hidden)
        near = sum(np.linalg.norm(p - two) <= runway.clear for p in hidden)
        if runway.clear:
            report.at_most(f"23 {name}: of them within {runway.clear:.0f} m of the end on bearing {runway.ends[1][0]}", near, 0)
        x, y, _ = (np.array(hidden).reshape(-1, 3) - frame.eye).T
        bearings = np.sort((frame.axis - np.degrees(np.arctan2(y, x))) % 360).round(1).tolist()
        report.note(f"23 {name}: bearings of the hidden points from the eye", bearings)


def gate_joints(report, joints, frame, runways, least):
    """No joint between our panes covers a threshold: how many degrees each runway's end stands beside the middle of the nearest joint.

    joints are those of joints_of.
    """
    foot, head = joints[:, 0] - frame.eye, joints[:, 1] - frame.eye
    across = normalised(np.cross(foot, head))
    for name, runway in runways.items():
        for (bearing, _), end in zip(runway.ends, ground_ends(frame, runway), strict=True):
            way = normalised(end - frame.eye)
            before = (foot + head) @ way > 0
            off = np.degrees(np.arcsin(np.abs(across[before] @ way))).min()
            report.at_least(f"25 {name}, end on bearing {bearing}: degrees beside the nearest joint", off, least)


# ================================================================ the mod folder
def orders_of(models):
    """The orders in which models are installed to see whether the order matters.

    Up to ALL_ORDERS models these are all there are. Of more, every two are once the first and the last, with the rest between them as given and
    in reverse.
    """
    if len(models) <= ALL_ORDERS:
        return list(permutations(models))
    found = []
    for first, last in permutations(models, 2):
        between = [m for m in models if m not in (first, last)]
        found += [(first, *between, last), (first, *between[::-1], last)]
    return found


def same_in_any_order(whole, mod):
    """The manifests that come out when the airport's models are installed in different orders, each with the settings its own script gives."""
    settings = {"tower": {key: whole[key] for key in TOWER_KEYS if key in whole}, "cab": {"version": mod.version, "author": mod.author}}
    found = set()
    with tempfile.TemporaryDirectory() as place:
        model = Path(place) / "any.glb"
        model.write_bytes(b"")
        for k, order in enumerate(orders_of(whole["models"])):
            for entry in order:
                manifest.install(Path(place) / str(k), mod.airport, model, entry, **settings.get(entry["id"], {"version": mod.others_version}))
            found.add((Path(place) / str(k) / "manifest.json").read_bytes())
    return found


def install(path, report, mod, frame):
    """Gate 17: puts the cab into the airport's folder, and holds the manifest and every other file there against what the brief asks for."""
    folder = mod.folder
    digests = lambda: {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in folder.iterdir() if p.name != "manifest.json"}
    before = digests()
    manifest.install(folder, mod.airport, path, mod.entry, version=mod.version, author=mod.author)
    after, written = digests(), (folder / "manifest.json").read_bytes()
    whole = json.loads(written)
    report.near("17 the first two models are tower and cab", int([m["id"] for m in whole["models"][:2]] == ["tower", "cab"]), 1, 0)
    report.near("17 the cab's entry is the brief's", int(whole["models"][1] == mod.entry), 1, 0)
    report.near(f"17 version {mod.version} and author", int((whole["version"], whole["author"]) == (mod.version, mod.author)), 1, 0)
    camera = whole["cameraPosition"]
    report.near("17 the camera's height above the ground", camera["heightAboveGround"], frame.carpet + frame.eye[2], 1e-6)
    report.near("17 its height above the field, until the ground is known", camera["height"], mod.camera_height, 0)
    others = {name: found for name, found in after.items() if name != mod.entry["modelFile"]}
    report.at_most("17 other files that changed", len(set(others.items()) ^ {i for i in before.items() if i[0] != mod.entry["modelFile"]}), 0)
    report.near("17 the installed cab is the measured one", int(after[mod.entry["modelFile"]] == hashlib.sha256(path.read_bytes()).hexdigest()), 1, 0)
    orders = same_in_any_order(whole, mod)
    report.near("17 the same manifest whichever model is installed first", int(orders == {written}), 1, 0)
    print("INSTALLED", whole["version"], [m["id"] for m in whole["models"]])


# ================================================================ stills
def write_images(model, out):
    """Still 13: every image of the GLB as it lies in it."""
    for i, image in enumerate(model.json.get("images", [])):
        kind = {"image/jpeg": "jpg", "image/png": "png"}[image["mimeType"]]
        (out / f"13_{image['name']}.{kind}").write_bytes(model._view(model.json["images"][i]["bufferView"]))


def from_eye(frame):
    """A still from the controller's eye at noon."""
    return {"eye": frame.eye, "light": (views.turn_of(180, frame.axis), 50)}


def seen(frame, bearing, pitch, wide, size=(1600, 900), **more):
    """A still from the eye to a bearing, wide degrees across."""
    return from_eye(frame) | {"yaw": views.turn_of(bearing, frame.axis), "pitch": pitch, "view": wide, "size": size} | more


def outside(frame, bearing, distance, up, **more):
    """From outside, through where our glass stands."""
    eye = distance * ray(frame, bearing, 0) + [0, 0, up]
    return {
        "eye": eye,
        "target": (0, 0, 1.9),
        "view": 2 * math.degrees(math.atan(7.0 / distance)),
        "size": (1500, 800),
        "light": from_eye(frame)["light"],
    } | more


def close(frame, eye, target, wide, size=(1300, 1000)):
    """A still from a place in the room to another."""
    return from_eye(frame) | {"eye": eye, "target": target, "view": wide, "size": size}


def take_glass_out():
    """Makes our tower's opaque cab glass clear. The app shows the tower's own clear panes instead, which would hide more of the cab here."""
    made = bpy.data.materials["cab_glass"]
    clear = made.node_tree.nodes.new("ShaderNodeBsdfTransparent")
    end = next(n for n in made.node_tree.nodes if n.type == "OUTPUT_MATERIAL")
    made.node_tree.links.new(clear.outputs["BSDF"], end.inputs["Surface"])


def light_as_the_app_does():
    """Gives every surface a light of its own in its colour, for the light of the sky, and hands these lights back. Only the sun lights besides."""
    found = []
    for made in bpy.data.materials:
        tree = made.node_tree
        surface = next(n for n in tree.nodes if n.type == "BSDF_PRINCIPLED")
        sky, both = tree.nodes.new("ShaderNodeEmission"), tree.nodes.new("ShaderNodeAddShader")
        colour = surface.inputs["Base Color"]
        if colour.is_linked:
            tree.links.new(colour.links[0].from_socket, sky.inputs["Color"])
        else:
            sky.inputs["Color"].default_value = colour.default_value
        ends = [link.to_socket for link in surface.outputs["BSDF"].links]
        tree.links.new(surface.outputs["BSDF"], both.inputs[0])
        tree.links.new(sky.outputs["Emission"], both.inputs[1])
        for end in ends:
            tree.links.new(both.outputs["Shader"], end)
        found.append(sky)
    bpy.context.scene.cycles.diffuse_bounces = bpy.context.scene.cycles.glossy_bounces = 0
    return found


def hide_sky_from_all_but_the_eye():
    tree = bpy.context.scene.world.node_tree
    background = next(n for n in tree.nodes if n.type == "BACKGROUND")
    path, times = tree.nodes.new("ShaderNodeLightPath"), tree.nodes.new("ShaderNodeMath")
    times.operation = "MULTIPLY"
    tree.links.new(path.outputs["Is Camera Ray"], times.inputs[0])
    times.inputs[1].default_value = background.inputs["Strength"].default_value
    tree.links.new(times.outputs["Value"], background.inputs["Strength"])


def still(path, view, skies):
    night = view.get("night", False)
    views.light(*view["light"], night)
    hide_sky_from_all_but_the_eye()
    for sky in skies:
        sky.inputs["Strength"].default_value = NIGHT_LIGHT if night else DAY_LIGHT
    views.camera(view["eye"], view.get("target"), view.get("view", 60), view.get("yaw"), view.get("pitch"), flat_width=view.get("flat"))
    views.shoot(path, *view["size"])


def render(path, out, wanted, stage):
    """The cab with our tower round it, both as the app draws them. wanted are the first letters of the views to draw, or all."""
    views.clear_scene()
    views.load(stage.tower)
    bpy.data.objects.remove(bpy.data.objects["cab_glass_clear"])
    turned = math.radians(views.turn_of(stage.tower_axis, stage.frame.axis))
    tower = views.Matrix.Translation((0, 0, -stage.frame.carpet)) @ views.Matrix.Rotation(turned, 4, "Z")
    for item in [o for o in bpy.data.objects if o.parent is None]:
        item.matrix_world = tower @ item.matrix_world
    before = set(bpy.data.objects)
    views.load(path)
    for item in set(bpy.data.objects) - before:
        points = np.empty(3 * len(item.data.vertices), "f")
        item.data.vertices.foreach_get("co", points)
        ways = np.zeros((len(item.data.vertices), 3))
        for face in item.data.polygons:
            ways[list(face.vertices)] += face.normal
        item.data.vertices.foreach_set("co", points + APART * normalised(ways).ravel().astype("f"))
    for made in bpy.data.materials:
        if made.name in ("screens", *stage.monitors):
            del made["glow"]  # which would turn their light off by day
    views.ground(height=-stage.frame.carpet)
    views.settings(samples=128)
    skies = light_as_the_app_does()
    named = list(stage.views) if "all" in wanted else [v for v in stage.views if any(v.startswith(w) for w in wanted)]
    for name in sorted(named, key=lambda v: v.startswith("11_")):
        if name.startswith("11_"):
            take_glass_out()
        still(out / f"{name}.png", stage.views[name], skies)
