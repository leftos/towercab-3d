"""KJFK TWA Flight Center: the brief's gates on the finished GLB, read back from disk.

Each part of the building has a function of its own; measure_building runs them all.
"""

import numpy as np
from common import glb, measure
from kjfk import flight_center_checks_base, flight_center_checks_look, flight_center_checks_shape
from kjfk import flight_center_skin as skin
from kjfk import flight_center_tubes as tubes
from mathutils import Vector
from mathutils.bvhtree import BVHTree

SHELL_PAINTS = "shell_white", "skylight"
UPRIGHT = 0.02  # a face whose normal climbs less than this stands upright
# Level faces hidden behind an outer wall that are left: paint, between which heights, and how many triangles. A new one goes over its number.
# The hall is hollow, so a ray that enters it through a window runs on as if it had left a wall. That catches level faces beside every window, none
# of which lies more than 0.05 m behind its glass or can be seen past it, but for the shells' undersides, which run on inside.
HIDDEN_LEVELS = (
    # Beside each notch the side shell's top is nearly level for a hand's breadth, behind the glass strip that ends there 0.1 m higher.
    ("shell_white", 7.0, 7.5, 2),
    ("plaster", 6.4, 15.5, 100),
    ("lit_plaster", 6.4, 15.5, 36),
    ("frame_dark", 1.8, 15.5, 188),
    ("green_glass", 5.1, 5.25, 110),  # the joint of the glass in the front piers' holes, behind its bar
    ("plaster", 0.29, 0.66, 52),
    ("shell_white", 4.7, 4.8, 113),
    ("plaster", 1.8, 2.2, 103),  # the sill of the lying oval, behind its dark band
    ("plaster", 1.9, 4.3, 53),  # the tubes' underside inside the columns' heads: only an eye at that very height looks along it
    ("lit_plaster", 2.7, 2.8, 6),  # the canopy's end in the fins
    ("shell_white", 4.3, 4.7, 8),  # and the lowest end of the roof between their walls
    # The sign is open to all sides: rails, posts and the letters' own strokes lie a hand's breadth behind its faces (looked at in the app).
    ("pale_steel", 10.4, 12.6, 26),
)


def down(probe, u, v, start=40.0):
    return probe.hit((u, v, start), (0, 0, -1))


def height(found):
    """The height a ray met something at; far below everything where it met nothing, so that the gate fails and says so."""
    return float(found[0][2]) if found else -99.0


def on_shells(model, parts):
    """Which triangles belong to the four shells and the glass between them: the largest white shape and the skylights. The wings are white too."""
    white, glass = (model.material_named(name) for name in SHELL_PAINTS)
    found = np.isin(model.material, [glass])
    largest = max((q["triangles"] for q in parts if (model.material[q["triangles"]] == white).any()), key=len)
    found[largest[model.material[largest] == white]] = True
    for q in parts:  # the pale caps at the front notches belong to the strips of glass
        if (model.material[q["triangles"]] == glass).any():
            found[q["triangles"]] = True
    return found


def measure_tables(report, probe):
    """Rays down at every filled cell of the brief's three tables, on both halves."""
    for name, table, across in (("front", skin.FRONT, skin.FRONT_V), ("rear", skin.REAR, skin.REAR_V), ("side", skin.SIDE, skin.SIDE_V)):
        cells = skin.cells(table, across)
        cells = np.vstack([cells, cells[cells[:, 1] > 0] * [1, -1, 1]])
        off = np.array([height(down(probe, u, v)) - h for u, v, h in cells])
        worst = np.abs(off).argmax()
        report.at_most(f"{name} shell, {len(cells)} cells: farthest from the table, at {cells[worst, :2].tolist()}", abs(off[worst]), 0.10)
        report.at_most(f"{name} shell: half of the cells lie within", float(np.median(np.abs(off))), 0.05)


def top_edges(p):
    """The upper lines of the upright faces round the shells and their glass, as pairs of points. p are the shells' triangles."""
    normal = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-12)
    key = lambda points: [tuple(k) for k in np.round(points * 1000).astype(int)]
    above = {k for face in p[normal[:, 2] > 0.2] for k in key(face)}
    found = []
    for face in p[np.abs(normal[:, 2]) < UPRIGHT]:
        high = [q for q, k in zip(face, key(face)) if k in above]
        if len(high) == 2:
            found.append(high)
    return np.array(found)


def measure_rims(report, faces, probe):
    edges = top_edges(faces)
    a, way = edges[:, 0], edges[:, 1] - edges[:, 0]
    aside, off = [], []
    points = [row[:3] for table in (skin.FRONT_RIM, skin.SIDE_FRONT_RIM[1:], skin.SIDE_REAR_RIM, skin.REAR_RIM[1:]) for row in table]
    for u, v, h in [(u, side * v, h) for u, v, h in points for side in (1, -1)]:
        share = np.clip((((u, v) - a[:, :2]) * way[:, :2]).sum(1) / np.maximum((way[:, :2] ** 2).sum(1), 1e-12), 0, 1)
        near = a + share[:, None] * way
        gap = np.linalg.norm(near[:, :2] - (u, v), axis=1)
        k = gap.argmin()
        aside.append((gap[k], (u, v)))
        off.append((abs(near[k, 2] - h), (u, v)))
    for name, rows in (("in plan", aside), ("in height", off)):
        report.at_most(f"rim points, {len(rows)}: farthest {name}, at {max(rows)[1]}", max(rows)[0], 0.15)
    lip = height(down(probe, 26.75, 0.02)) - height(down(probe, 25.2, 0.02))
    report.near("rim lip at v 0, higher at u 26.75 than at 25.2", lip, 0.25, 0.07)
    for side, name in ((1, "north"), (-1, "south")):
        for u, v in ((-19.0, 45.95), (-15.5, 46.9)):
            meets = face_height(faces, (u, side * v))
            report.near(f"edge face beside the {name} peak, at u {u}", meets, skin.EDGE_FACE, 0.05)


def face_height(p, place):
    """How high the upright edge face nearest to a place is. p are the shells' triangles."""
    normal = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0])
    normal /= np.maximum(np.linalg.norm(normal, axis=1, keepdims=True), 1e-12)
    p = p[np.abs(normal[:, 2]) < UPRIGHT]
    gap = np.linalg.norm(p.mean(1)[:, :2] - place, axis=1)
    corners = p[gap.argmin()]
    level = corners[np.argsort(corners[:, 2])]
    foot, head = (level[0], level[-1])
    beside = level[np.linalg.norm(level[:, :2] - foot[:2], axis=1) < 1e-3]
    return float(np.ptp(beside[:, 2]) if len(beside) > 1 else head[2] - foot[2])


def measure_slots(report, probe):
    for name, table in (("front", skin.FRONT_SLOT), ("rear", skin.REAR_SLOT)):
        slot = skin.Slot(table, (0, -1))
        for side, half in ((1, "north"), (-1, "south")):
            off, missed = [], 0
            for along, wanted in zip(skin.SLOT_AT[2:-1], table["glass"][2:-1]):
                u, v = slot.at(along)
                found = down(probe, u, side * v)
                missed += found is None or found[1] != "skylight"
                off.append(abs(height(found) - wanted))
            report.at_most(f"{name} slot, {half}: glass at the brief's ten distances, farthest off", max(off), 0.10)
            report.at_most(f"{name} slot, {half}: distances where the ray meets something else than skylight", missed, 0)


def measure_skin(report, faces, probe):
    """What holds between the measured points: the highest place, the mirror image, and how closely the cells follow the surface.

    faces are the triangles of the shells' white top and edges."""
    points = faces.reshape(-1, 3)
    highest = points[points[:, 2].argmax()]
    report.near("highest point of the shells", highest[2], 16.37, 0.08)
    report.near("highest point: u", highest[0], -12, 2.0)
    report.near("highest point: v, either side", abs(highest[1]), 31, 4.0)
    normal = np.cross(faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0])
    normal /= np.linalg.norm(normal, axis=1, keepdims=True)
    middles = faces[normal[:, 2] > 0.2].mean(1)
    middles = middles[middles[:, 1] > 0.05]
    built = skin.Roof().heights(middles[:, :2])[0]
    away = np.abs(built - middles[:, 2]) * normal[normal[:, 2] > 0.2][faces[normal[:, 2] > 0.2].mean(1)[:, 1] > 0.05][:, 2]
    report.at_most(f"middle of a cell from the surface, at {middles[away.argmax(), :2].round(1).tolist()}", float(away.max()), 0.06)
    pairs = [(down(probe, u, v), down(probe, u, -v)) for u, v, _ in middles[:: max(1, len(middles) // 600)]]
    apart = max(abs(one[0][2] - two[0][2]) if one and two else 9.0 for one, two in pairs)
    report.at_most(f"mirror image: {len(pairs)} places at v and -v, farthest apart", float(apart), 0.01)


def measure_tubes(report, model, probe, parts):
    listed = {
        "north tube": dict(zip(range(0, 57, 8), (5.28, 5.78, 6.37, 6.87, 7.36, 7.70, 7.82, 7.81 - tubes.COLLAR_DROP))),
        "south tube": dict(zip([*range(0, 57, 8), 67.5], (4.93, 5.50, 6.02, 6.45, 6.72, 6.92, 7.01, 7.06, 6.90))),
    }  # seen from above (brief, L); at 56 m the north tube is narrow again, and the south one's last figure is read just before its collar
    for tube in tubes.TUBES:
        line = tubes.Line(tube)
        off = {}
        for along, wanted in listed[tube.name].items():
            u, v, _ = line.at(along + 0.01, 0.01, 0)
            # At its start the tube lies under the shells: the ray begins below them.
            off[along] = abs(height(down(probe, u, v, wanted + 0.7)) - wanted)
        report.at_most(f"{tube.name}: top at the listed distances, farthest off, at {max(off, key=off.get)} m", max(off.values()), 0.08)
        for along in (20, 40):
            middle = float(line.top(along)) - tube.height / 2
            sides = [probe.hit(line.at(along, s * 9, middle), np.append(-s * line.left, 0)) for s in (1, -1)]
            wide = float(np.linalg.norm(sides[0][0] - sides[1][0])) if all(sides) else 0.0
            report.near(f"{tube.name}: width at {along} m", wide, tubes.WIDTH, 0.05)
            foot = height(probe.hit(line.at(along, 0, 0.5), (0, 0, 1)))
            report.near(f"{tube.name}: height at {along} m", float(line.top(along)) - foot, tube.height, 0.05)
        reach = [q for q in parts if np.linalg.norm(model.corners[q["triangles"]].reshape(-1, 3)[:, :2] - tube.end, axis=1).min() < 4]
        ends = np.vstack([np.empty((0, 2)), *(model.corners[q["triangles"]].reshape(-1, 3)[:, :2] for q in reach)])
        far = ends[(ends - line.start) @ line.way > line.length - 0.05]
        off_end = float(np.linalg.norm((far.min(0) + far.max(0)) / 2 - tube.end)) if len(far) else 99.0
        report.at_most(f"{tube.name}: middle of its end from {tube.end}", off_end, 0.3)
        paints = {model.materials[model.material[q["triangles"][0]]]["name"] for q in reach}
        report.at_most(f"{tube.name}: other paints than plaster at its end", len(paints - {"plaster"}), 0)
        count = 0
        for q in parts:
            points = model.corners[q["triangles"]].reshape(-1, 3)
            here = (points[:, :2].min(0) + points[:, :2].max(0)) / 2 - line.start
            count += abs(points[:, 2].min() - tubes.SKIRT) < 0.01 and any(np.hypot(here @ line.way - s, here @ line.left) < 0.3 for s in tube.columns)
        report.near(f"{tube.name}: columns that reach h {tubes.SKIRT:g}", count, len(tube.columns), 0)


def groups(model, parts, reach=0.001):
    """How many separate groups the shapes make, two belonging together when they meet or come within reach."""
    corners = [model.corners[q["triangles"]] for q in parts]
    trees = [BVHTree.FromPolygons(c.reshape(-1, 3).tolist(), np.arange(3 * len(c)).reshape(-1, 3).tolist()) for c in corners]
    root = list(range(len(parts)))

    def find(i):
        while root[i] != i:
            i = root[i]
        return i

    for i in range(len(parts)):
        for j in range(i):
            if find(i) == find(j):
                continue
            few, other = (i, j) if len(corners[i]) < len(corners[j]) else (j, i)
            met = trees[i].overlap(trees[j]) or any(trees[other].find_nearest(Vector(p), reach)[0] is not None for p in corners[few].reshape(-1, 3))
            if met:
                root[find(i)] = find(j)
    return len({find(i) for i in range(len(parts))})


def measure_hidden(report, model):
    """Level faces hidden close behind an outer wall: none but the kinds looked at, and of those no more than were looked at."""
    hidden = measure.hidden_levels(report, model, left=[row[:3] for row in HIDDEN_LEVELS])
    found = [(model.materials[model.material[t]]["name"], model.corners[t, :, 2].mean()) for _, _, t in hidden]
    for paint, low, high, most in HIDDEN_LEVELS:
        mine = [one for one in found if one[0] == paint and low <= one[1] <= high]
        found = [one for one in found if one not in mine]
        report.at_most(f"level faces of {paint} left hidden behind an outer wall between h {low:g} and {high:g}", len(mine), most)


def measure_building(path, out, *, apart):
    """Runs every gate and writes them beside their targets. apart is how many groups of shapes may stand by themselves."""
    model = glb.Glb(path)
    report, probe, parts = measure.Report(), measure.Probe(model), measure.shells(model)
    measure.standard(report, model, 150_000, side=1024, images=4, materials=9)
    measure_hidden(report, model)
    points = model.corners.reshape(-1, 3)
    report.near("extent: highest", points[:, 2].max(), 16.4, 0.1)
    report.near("extent: foot", points[:, 2].min(), tubes.SKIRT, 0.01)
    report.near("extent: u, the fins", points[:, 0].min(), -57.0, 0.3)
    report.near("extent: v, the north wing", points[:, 1].max(), 77.0, 0.3)
    report.near("extent: u, the south tube's far corner", points[:, 0].max(), 69.2, 0.3)
    report.near("extent: v, the south tube's far corner", points[:, 1].min(), -81.0, 0.3)
    measure_tables(report, probe)
    ours = on_shells(model, parts)
    measure_skin(report, model.corners[ours & (model.material == model.material_named("shell_white"))], probe)
    measure_rims(report, model.corners[ours], probe)
    measure_slots(report, probe)
    measure_tubes(report, model, probe, parts)
    flight_center_checks_base.measure_base(report, model, probe, parts)
    flight_center_checks_shape.measure_shape(report, model, probe, parts)
    flight_center_checks_look.measure_look(report, model, probe, parts)
    report.at_most("groups of shapes that touch no other group", groups(model, parts), apart)
    report.write(out)
    return report
