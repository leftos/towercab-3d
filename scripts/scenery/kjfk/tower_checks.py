"""What is measured on the finished GLB of the KJFK control tower, read back from disk."""

import json
import math
from itertools import pairwise
from pathlib import Path

import numpy as np
from mathutils.bvhtree import BVHTree

from common import glb, measure, textures
from common.mesh import normalised
from kjfk.tower_head import level_line
from kjfk.tower_sizes import (
    ANNEXE,
    AXIS,
    BARRED,
    BRIDGE_EAVES,
    BRIDGE_ROOF,
    BRIDGE_STEP,
    BULGE,
    BULGE_STOP,
    CAB_LIGHT,
    EAVE,
    END_BOX,
    EYE,
    FOOT,
    FRONT_PANES,
    GLAZED,
    HEAD,
    LAMP_APART,
    LATITUDE,
    LONGITUDE,
    LAMP_U,
    LAMP_V,
    LAMP_Z,
    OTHER_EYES,
    PAINTS,
    PLANT_ROOF,
    PLANT_U,
    RAIL_BACK,
    RAISED,
    RAMP,
    RAMP_STOP,
    RECESS_FLOOR,
    ROOF_BOX,
    ROOF_LIGHT,
    SHAFT,
    SHAFT_FOOT,
    SIDE_PANES,
    SKIRT,
    TERRACE_ROOF,
    TROUGH,
    UNIT,
    UPPER_ROOF,
    WING_FRONT,
    WING_ROOF,
    WING_V,
)

AIRPORT = Path(__file__).resolve().parents[3] / "scenery" / "KJFK"
ABOVE_GROUND = 0.05  # what of a neighbouring model lies higher than this is more than its ground


def paint_at(hit):
    return hit and hit[1]


def met(probe, start, way):
    """Where a ray first meets the model. Where nothing stands, numbers that fail every test."""
    return (probe.hit(start, way) or [np.full(3, np.nan)])[0]


def corners_of(model, name):
    return model.corners[model.material == model.material_named(PAINTS[name][0])]


def nearest(points, place):
    return float(np.linalg.norm(points - np.array(place), axis=1).min())


def measure_extent(report, model):
    p = model.corners.reshape(-1, 3)
    wanted = ((END_BOX[0][0], PLANT_U), (-WING_V, WING_V), (SKIRT, 98.5))
    for axis, (low, high) in enumerate(wanted):
        report.near(f"extent {'uvh'[axis]}, low", p[:, axis].min(), low, 0.02)
        report.near(f"extent {'uvh'[axis]}, high", p[:, axis].max(), high, 0.02)


def measure_shaft(report, probe):
    """The shaft's width, the undersides and decks, and what a level ray meets on bulge and fins."""
    for z in (20, 45, 60, 72):
        for name, way in (("u", np.array([1, 0, 0])), ("v", np.array([0, 1, 0]))):
            ends = [met(probe, way * s * 60 + [0, 0, z], -way * s) for s in (1, -1)]
            report.near(f"shaft across {name} at {z} m", np.linalg.norm(ends[0] - ends[1]), 10.16, 0.02)
    downs = (((0, 0, 150), 97.8), ((13, 0, 150), 85.85), ((10, 11, 150), 85.85), ((-8, 0, 150), 85.85), ((13, 0, 60), 38.6))
    for place, wanted in downs:
        report.near(f"ray down at {place}", met(probe, place, (0, 0, -1))[2], wanted, 0.05)
    for place, wanted in (((9, 0.7, 45), 74.2), ((9, 0.7, 20), 34.0), ((-13, 0.7, 45), 77.95)):
        report.near(f"ray up at {place}", met(probe, place, (0, 0, 1))[2], wanted, 0.02)
    # v 0 is the middle bar of 14 panes, so the ray runs through the middle of the pane beside it.
    seen = [paint_at(probe.hit((20, 0.9, z), (-1, 0, 0))) for z in (83.7, 80.1, 76.4, 36.3, 81.9)]
    report.near(f"level rays from the front: {seen}", int(seen == ["bulge_glass"] * 4 + ["pale_band"]), 1, 0)
    side = [met(probe, (-1.5, 20, z), (0, -1, 0))[1] for z in (83.7, 82.0)]
    report.near("level ray along -v between two fins meets the shaft at v", side[0], SHAFT, 0.02)
    fin = paint_at(probe.hit((-1.5, 20, 82.0), (0, -1, 0))) == "pale_band" and side[1] > SHAFT + 0.5
    report.near("level ray along -v at 82.0 m meets a fin", int(fin), 1, 0)


BULGE_CORNERS = ((85.85, 11.85, 12.5), (78.6, 10.75, 11.1), (74.2, 9.9, 9.75))  # height, u and v (brief, "Gates")


def measure_floors(report, model, probe):
    """Corners of the bands, panes and what stands before them."""
    pale, glass = corners_of(model, "pale").reshape(-1, 3), corners_of(model, "bulge")
    for foot, top in (*BULGE, *RAMP):
        for z, f, cu, cv, end in (foot, top):
            off = max(nearest(pale, (cu, s * cv, z)) for s in (1, -1))
            off = max(off, nearest(pale, (f, 0, z)), *(nearest(pale, (end, s * SHAFT, z)) for s in (1, -1)))
            report.at_most(f"band at {z} m: farthest corner, front or fin's end from the brief", off, 0.02)
    for z, cu, cv in BULGE_CORNERS:
        report.at_most(f"corners of the bulge at {z} m, from the brief's", max(nearest(pale, (cu, s * cv, z)) for s in (1, -1)), 0.02)
    for name, floor, stop in (("bulge", BULGE, BULGE_STOP), ("ramp floor", RAMP, RAMP_STOP)):
        (z, *_), (places, before, _) = floor[-1][1], level_line(floor[-1][1], stop, RAIL_BACK)
        seen = 0
        for i in range(GLAZED[0], GLAZED[1] + 1):
            hit = probe.hit(np.append(places[i] + 0.2 * before[i], z + 0.5), np.append(-before[i], 0), 0.3)
            seen += paint_at(hit) == "dark_gap"
        report.near(f"rail posts over the pane joints of the {name}", seen, FRONT_PANES + 2 * SIDE_PANES + 1, 0)
    unit = normalised(np.cross(glass[:, 1] - glass[:, 0], glass[:, 2] - glass[:, 0]))
    middle, storeys = glass.mean(1), [(a[1][0], b[0][0]) for floor in (BULGE, RAMP) for a, b in pairwise(floor)]
    for low, high in storeys:
        here = (middle[:, 2] > low) & (middle[:, 2] < high) & (unit[:, 0] > -0.9)
        front = here & (unit[:, 0] > 0.7)
        report.near(f"panes of the front, {low} to {high} m", int(front.sum()) / 2, 14, 0)
        for s in (1, -1):
            report.near(
                f"panes of the side towards {'+' if s > 0 else '-'}v, {low} to {high} m",
                int((here & ~front & (middle[:, 1] * s > 0)).sum()) / 2,
                6,
                0,
            )


def measure_cab(report, model, probe):
    glass, matt = corners_of(model, "cab"), corners_of(model, "matt")
    for z, a in ((HEAD[0], HEAD[1]), (FOOT[0], FOOT[1])):
        rows = glass.reshape(-1, 3)[np.abs(glass.reshape(-1, 3)[:, 2] - z) < 0.01]
        report.near(f"cab glass, axis to a main side at {z} m", np.abs(rows[:, :2]).max(), a, 0.02)
    edge_set = lambda faces: {frozenset((tuple(t[i].round(3)), tuple(t[(i + 1) % 3].round(3)))) for t in faces for i in range(3)}
    level = {e for e in edge_set(glass) & edge_set(matt) if all(abs(p[2] - FOOT[0]) < 0.001 for p in e)}
    report.near("edges shared by the cab's glass and the coping", len(level), 8, 0)
    around = []
    for turn in np.radians(np.arange(0, 360, 0.5)):
        way = np.array([math.cos(turn), math.sin(turn), 0])
        around.append(paint_at(probe.hit(way * 9 + [0, 0, 90.1], -way)) == "cab_glass")
    report.near("panes of the cab, counted between its posts", sum(a and not b for a, b in zip(around, around[1:] + around[:1])), 12, 0)
    bowl = corners_of(model, "radome").reshape(-1, 3)
    for z, r in ((95.45, 2.4), (97.2, 2.95)):
        here = bowl[(np.abs(bowl[:, 2] - z) < 0.005) & (np.hypot(bowl[:, 0], bowl[:, 1]) < 3.5)]
        report.near(f"radome's radius at {z} m", np.hypot(here[:, 0], here[:, 1]).max(), r, 0.02)
    lamps = corners_of(model, "lamp")
    centres = [np.array([a * LAMP_U, b * LAMP_V + s * LAMP_APART / 2, LAMP_Z]) for a in (1, -1) for b in (1, -1) for s in (1, -1)]
    owner = np.argmin([np.linalg.norm(lamps.mean(1) - c, axis=1) for c in centres], axis=0)
    balls = [lamps[owner == k].reshape(-1, 3) for k in range(8)]
    report.near("lamps", sum(len(b) > 0 for b in balls), 8, 0)
    report.at_most("lamps, farthest middle from its place", max(np.linalg.norm((b.min(0) + b.max(0)) / 2 - c) for b, c in zip(balls, centres)), 0.02)


def measure_base(report, probe):
    """Roofs and what stands on them, each by a ray down, and the parts found by cutting the scan."""
    down = lambda u, v: met(probe, (u, v, 33), (0, 0, -1))[2]
    spots = (
        ("upper roof", 9, 14.9, UPPER_ROOF[1]), ("terrace", 22.5, 5, TERRACE_ROOF[1]), ("rear wings", -9, 10, WING_ROOF[1]),
        ("rear wings", -9, -10, WING_ROOF[1]), ("plant block", 31.5, 3, PLANT_ROOF[1]), ("unit on it", 28, 0, UNIT[2]),
        ("bridge by the tower", -20, 0, BRIDGE_ROOF), ("bridge by Terminal 4", -50, 0, BRIDGE_EAVES), ("box at its far end", -66, 0, END_BOX[2]),
        ("foot of the shaft", -6.2, 3, SHAFT_FOOT[2]), ("annexe", -15, -10, ANNEXE[2]), ("raised roof, v positive", -10, 5, RAISED[2]),
        ("raised roof, v negative", -10, -5, RAISED[2]), ("box on the upper roof", 4.5, 13, ROOF_BOX[2]), ("roof light", 14.8, 0, ROOF_LIGHT[2]),
        ("trough", -3.5, 11, TROUGH), ("trough", -3.5, -11, TROUGH), ("trough's end", -1.5, 16.95, TROUGH),
    )  # fmt: skip
    for name, u, v, wanted in spots:
        report.near(f"{name}, ray down at {u}, {v}", down(u, v), wanted, 0.05)
    floor = probe.hit((15, 14, 3), (0, 0, -1))
    report.near("floor of the open parking, ray down at 15, 14 from 3 m", floor[0][2], RECESS_FLOOR, 0.02)
    report.near(f"its paint: {floor[1]}", int(floor[1] == "dark_gap"), 1, 0)
    edge = lambda start, way, axis: met(probe, start, way)[axis]
    for name, value, wanted in (
        ("annexe, back wall", edge((-40, -10, 3), (1, 0, 0), 0), ANNEXE[0][0]), ("annexe, one end", edge((-15, -40, 3), (0, 1, 0), 1), ANNEXE[1][0]),
        ("annexe, other end", edge((-15, 0, 3), (0, -1, 0), 1), ANNEXE[1][1]), ("raised roof, outer side", edge((-10, 40, 7), (0, -1, 0), 1), RAISED[1][1]),
        ("raised roof, rear", edge((-40, 5, 7), (1, 0, 0), 0), RAISED[0][0]), ("roof light, front", edge((40, 0.5, 15.5), (-1, 0, 0), 0), ROOF_LIGHT[0][1]),
        ("roof light, side", edge((13.5, 40, 15.7), (0, -1, 0), 1), ROOF_LIGHT[1][1]), ("box on the roof, side", edge((4.5, 40, 14.6), (0, -1, 0), 1), ROOF_BOX[1][1]),
        ("bridge roof, step", edge((-60, 0.5, 13.5), (1, 0, 0), 0), BRIDGE_STEP), ("trough's parapet, from the trough", edge((-3.5, 8, 5.5), (-1, 0, 0), 0), WING_FRONT),
    ):  # fmt: skip
        report.near(name, value, wanted, 0.05)


def rays_round(probe, eye, up_from, up_to, wide=2.0):
    """What the eye meets, every two degrees round: azimuth, elevation and hit. Below, only what stands clear of the coping."""
    for turn in np.arange(0, 360, wide):
        a = math.radians(turn)
        rim = math.degrees(math.atan2(eye - FOOT[0], SHAFT / max(abs(math.cos(a)), abs(math.sin(a)))))
        for up in np.arange(max(up_from, 0.3 - rim), up_to + 0.01, 0.5):
            b = math.radians(up)
            hit = probe.hit((0, 0, eye), (math.cos(b) * math.cos(a), math.cos(b) * math.sin(a), math.sin(b)))
            if hit:
                yield turn, up, hit


def measure_view(report, model, probe):
    """What stands before the controller's eye."""
    for eye, low, high in ((EYE, -13.5, 12), (OTHER_EYES[0], -1.5, 20), (OTHER_EYES[1], -9.5, 3.5)):
        wrong = set()
        for _, _, (point, paint, _) in rays_round(probe, eye, low, high):
            far = np.hypot(*point[:2])
            fine = paint == "dark_gap" and (far > 4.7 or point[2] < 91.4) or paint == "radome_white" and far > 5
            if not fine and far < 20:
                wrong.add(f"{paint} at {point.round(1).tolist()}")
        report.near(f"kinds of things the eye at {eye} m meets but posts, whips and rails: {sorted(wrong)[:4]}", len(wrong), 0, 0)
    p = model.corners
    normal, middle = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), p.mean(1)
    near = (np.hypot(middle[:, 0], middle[:, 1]) < 6) & (middle[:, 2] > 80) & (middle[:, 2] < 95)
    left = (model.material == model.material_named("dark_gap")) | (
        (model.material == model.material_named("matt_top")) & (np.abs(p[:, :, 2] - FOOT[0]) < 0.01).all(1)
    )
    whips = (model.material == model.material_named("radome_white")) & (middle[:, 2] > EAVE[0] - 0.2)
    for eye in (EYE, *OTHER_EYES):
        turned = np.einsum("ij,ij->i", normal, np.array([0, 0, eye]) - p[:, 0]) > 1e-6
        # Beyond the shaft's faces lie the decks and the far sides of bars, which are to be seen.
        found = near & ~left & ~whips & turned & (np.abs(p[:, :, :2]).max((1, 2)) < SHAFT + 0.045)
        report.near(f"faces inside the shaft's walls turned to an eye at {eye} m", int(found.sum()), 0, 0)


def metres_from_tower(lat, lon):
    """East and north of a place from the tower's axis, by the WGS84 lengths of a degree there."""
    phi = math.radians(LATITUDE)
    north = 111132.92 - 559.82 * math.cos(2 * phi) + 1.175 * math.cos(4 * phi)
    east = 111412.84 * math.cos(phi) - 93.5 * math.cos(3 * phi)
    return np.array([(lon - LONGITUDE) * east, (lat - LATITUDE) * north])


def axes_of(turn):
    """A model's +X and +Y as (east, north), where the manifest turns it so."""
    a = math.radians(turn)
    return np.array([[math.sin(a), math.cos(a)], [-math.cos(a), math.sin(a)]])


def measure_flight_center_view(report, probe):
    """How much of what the eye sees of the Flight Center lies behind the tower's own coping."""
    entry = next(m for m in json.loads((AIRPORT / "manifest.json").read_text(encoding="utf-8"))["models"] if m["id"] == "flight-center")
    place = entry["position"]
    other, own_axes, axes = measure.Probe(glb.Glb(AIRPORT / entry["modelFile"])), axes_of(AXIS), axes_of(place["rotation"])
    start = np.append(axes @ -metres_from_tower(place["lat"], place["lon"]), EYE - place["height"])
    seen = hidden = 0
    for bearing in np.radians(np.arange(29.5, 53.51, 0.1)):
        for down in np.radians(np.arange(8, 13.51, 0.1)):
            flat, rise = math.cos(down) * np.array([math.sin(bearing), math.cos(bearing)]), -math.sin(down)
            met_there = other.hit(start, np.append(axes @ flat, rise))
            if met_there and met_there[0][2] > ABOVE_GROUND:
                seen += 1
                hidden += paint_at(probe.hit((0, 0, EYE), np.append(own_axes @ flat, rise), 20)) == "matt_top"
    report.note("rays from the eye that meet the Flight Center above its ground", seen)
    report.at_most("part of the Flight Center the tower hides from the eye", hidden / seen, 0.01)


def bowl_light(probe, look, turn, z=96.8):
    """The red light of the radome's bowl at a height, seen from between it and the lamps."""
    way = np.array([math.cos(math.radians(turn)), math.sin(math.radians(turn)), 0])
    return float(look.glow(probe.hit(way * 3.2 + [0, 0, z], -way))[0])


def measure_glass(report, model):
    """How rough the dark glass is and how much it reflects: squarely the product of its two numbers, along the pane the first alone."""
    for name in BARRED:
        made = model.materials[model.material_named(name)]
        shine = made["extensions"]["KHR_materials_specular"]
        report.near(f"{name}: roughness", made["pbrMetallicRoughness"]["roughnessFactor"], 0.60, 0.001)
        for tint in (min(shine["specularColorFactor"]), max(shine["specularColorFactor"])):
            report.near(f"{name}: strength of its reflection seen squarely", shine["specularFactor"] * tint, 1.5, 0.01)
        report.at_most(f"{name}: strength of its reflection seen along the pane", shine["specularFactor"], 0.301)
        report.near(f"{name}: bars without reflection", int("specularTexture" in shine), 1, 0)


def measure_night(report, model, probe):
    """What gives light, and that bars and posts give none."""
    look = measure.Look(model)
    by_factor = [m["name"] for m in model.materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0 and "emissiveTexture" not in m]
    report.near(f"materials that give light by factor: {by_factor}", int(by_factor == ["obstruction_light"]), 1, 0)
    dark = model.material == model.material_named("dark_gap")
    glows = []
    for t in np.flatnonzero(dark):
        glows.append(float(np.max(look.glow((model.corners[t].mean(0), "", t)))))
    report.near("light of posts, rails, louvres and other dark parts", max(glows), 0, 0)
    for z in (89.1, 90.1, 91.2):
        part = (z - FOOT[0]) / (HEAD[0] - FOOT[0])
        wanted = np.array(CAB_LIGHT[0]) * (1 - part) + np.array(CAB_LIGHT[1]) * part
        found = look.glow(probe.hit((20, 1.2, z), (-1, 0, 0)))
        report.near(f"cab glass at night at {z} m, farthest channel from the table, parts", np.abs(found / wanted - 1).max(), 0, 0.06)
    glass = np.flatnonzero(model.material == model.material_named("bulge_glass"))
    lit = [model.corners[t].mean(0) for t in glass if np.max(look.glow((model.corners[t].mean(0), "", t))) > 0.01]
    report.near("lit panes of the bulge", sum(p[2] > 60 for p in lit) / 2, 8, 0)
    report.near("lit panes of the ramp floor", sum(p[2] < 60 for p in lit) / 2, 6, 0)
    ring = {turn: bowl_light(probe, look, turn) for turn in range(360)}
    lamps = round(math.degrees(math.atan2(LAMP_V, LAMP_U)))
    for name, turns, wanted in (
        ("facing a pair of lamps", (lamps, 180 - lamps, 180 + lamps, 360 - lamps), 0.42),
        ("midway between two", (0, 90, 180, 270), 0.19),
    ):
        report.near(
            f"bowl's light at 96.8 m {name}, red, farthest of four", max((ring[t] for t in turns), key=lambda v: abs(v - wanted)), wanted, 0.02
        )
    report.at_least("bowl's light at 96.8 m, red, lowest round the ring", min(ring.values()), 0.17)
    report.at_least(
        "bowl's light at its foot, 95.5 m, red, lowest round the ring", min(bowl_light(probe, look, turn, 95.5) for turn in range(360)), 0.09
    )
    dome = look.glow(probe.hit((0.5, 0.5, 120), (0, 0, -1)))
    report.near("light of the radome's dome", float(np.max(dome)), 0, 0)
    for kind, place in (("shaft", (30, 0.5, 60)), ("pale", (30, 0.5, 81.9)), ("rear", (-40, 1.5, 84)), ("fascia", (30, 1.5, 92.5))):
        hit = probe.hit(place, (-1 if place[0] > 0 else 1, 0, 0))
        report.at_most(
            f"{hit[1]}: farthest channel from the brief's colour, of 255", measure.farthest(look.base(hit), textures.rgb(PAINTS[kind][1])), 8
        )


def measure_joined(report, model):
    """Closed shapes that touch no other one: none is meant to float."""
    parts = measure.shells(model)
    faces = [model.corners[q["triangles"]].reshape(-1, 3) for q in parts]
    trees = [BVHTree.FromPolygons(f.tolist(), np.arange(len(f)).reshape(-1, 3).tolist()) for f in faces]
    low, high = np.array([f.min(0) - 0.001 for f in faces]), np.array([f.max(0) + 0.001 for f in faces])
    alone = []
    for i in range(len(parts)):
        near = np.flatnonzero(((low[i] <= high) & (high[i] >= low)).all(1))
        if not any(j != i and trees[i].overlap(trees[j]) for j in near):
            alone.append(faces[i].mean(0).round(1).tolist())
    report.near(f"shapes that touch no other: {alone[:6]}", len(alone), 0, 0)


# Level faces hidden close behind an outer wall that stay: material, and between which heights.
LEVELS_LEFT = (("rear_panel", 7.4, 7.5),)  # the bridge's underside where the crossheads meet it


def measure_tower(path, out):
    model = glb.Glb(path)
    report, probe = measure.Report(), measure.Probe(model)
    measure.standard(report, model, 60_000, images=5, materials=12)
    report.near("materials", len(model.materials), 12, 0)
    measure_extent(report, model)
    measure_shaft(report, probe)
    measure_floors(report, model, probe)
    measure_cab(report, model, probe)
    measure_base(report, probe)
    measure_view(report, model, probe)
    measure_flight_center_view(report, probe)
    measure_night(report, model, probe)
    measure_glass(report, model)
    measure_joined(report, model)
    measure.hidden_levels(report, model, LEVELS_LEFT)
    report.write(out)
    return report
