"""KIAD control tower: the brief's measured checks, on the GLB read back from disk."""

import math
from collections import defaultdict
from itertools import pairwise

import numpy as np

from common import glb, measure
from common.mesh import normalised
from common.textures import rgb
from kiad.tower_base import bays, turned
from kiad.tower_sides import cab, facing, flare, half, octagon, openings
from kiad.tower_sizes import (
    AXIS,
    BACK_PANES,
    BALCONY_CEILING,
    BALCONY_DEEP,
    BAND,
    BAND_SHINE,
    BAND_TO,
    BASE_TURN,
    CAB_GLOW,
    CAB_PAINT,
    CAB_SHINE,
    CEILING,
    COLLAR_PAINT,
    DARK,
    DECK,
    EYE,
    GREY,
    HEAD,
    HOLE_Z,
    LAMPS,
    LOW_BAYS,
    LOW_LIP,
    LOW_WINDOW,
    MAIN,
    MID_BAND,
    NORTH_PANES,
    PANE_LIGHT,
    PARAPET_IN,
    RAILING_GLASS,
    RAILING_PANES,
    RIM,
    SHAFT_PAINT,
    SILL,
    SILL_LIGHT,
    STRIP,
    STRIP_PANES,
    TOP_BAND,
    WALKWAY,
    WHIP_TALL,
    Level,
)

# ================================================================ measuring
STRAIGHT, DIAGONAL = (0, 2, 4, 6), (1, 3, 5, 7)


class Checker:
    """Rays at the finished file, from the sides of the tower and along the axes of the base."""

    def __init__(self, model):
        self.model, self.probe, self.look = model, measure.Probe(model), measure.Look(model)

    def side(self, side, z, s=0.3, start=20.0):
        """What a level ray toward the axis meets, s metres beside a side's middle: how far from the axis, material, and the hit."""
        out, along = (np.append(way, 0) for way in facing(side))
        hit = self.probe.hit(start * out + s * along + [0, 0, z], -out)
        return (float(hit[0] @ out), hit[1], hit) if hit else (0.0, "nothing", None)

    def run(self, side, z, wanted, reach, step=0.02):
        """Along a side at one height, the stretches in which a material is seen: from and to, in metres from its middle."""
        places = np.arange(-reach, reach + step / 2, step) + 0.003
        seen = [self.side(side, z, s)[1] == wanted for s in places]
        found = []
        for s, yes, before in zip(places, seen, [False, *seen]):
            if yes and not before:
                found.append([s, s])
            elif yes:
                found[-1][1] = s
        return found

    def down(self, x, y, z=130.0):
        hit = self.probe.hit((x, y, z), (0, 0, -1))
        return hit[0][2] if hit else -99.0

    def base(self, p, q, z, way):
        """A ray in the base's own axes: p, q and height of what it meets, and its material."""
        (x, y), (u, v) = turned([(p, q), way], BASE_TURN)
        hit = self.probe.hit((x, y, z), (u, v, 0))
        return (*turned([hit[0]], -BASE_TURN)[0], hit[1], hit) if hit else (0.0, 0.0, "nothing", None)

    def base_run(self, wanted, z, start, reach, step=0.02):
        """Looking east from p = start, the stretches of q in which a material is seen."""
        found, before = [], False
        for q in np.arange(*reach, step) + 0.003:
            yes = self.base(start, q, z, (1, 0))[2] == wanted
            if yes and before:
                found[-1][1] = q
            elif yes:
                found.append([q, q])
            before = yes
        return found

    def base_top(self, p, q, z=40.0):
        return self.down(*turned([(p, q)], BASE_TURN)[0], z)


def far(values, target):
    """The value farthest from its target."""
    return max(values, key=lambda v: abs(v - target), default=-99.0)


def measure_levels(report, check):
    """Checks 2 to 4: overall height, shaft, and a and b of every level of the brief's table, the worst of the four sides each."""
    points = check.model.corners.reshape(-1, 3)
    report.near("2. lowest point", points[:, 2].min(), -3.05, 0.05)
    report.size("2. highest point", points[:, 2].max(), WHIP_TALL)
    for z in (20, 40, 60):
        for name, sides, target in (("along X and Y", (0, 2), 12.62), ("along both diagonals", (1, 3), 9.88)):
            widths = [check.side(k, z)[0] + check.side(k + 4, z)[0] for k in sides]
            report.size(f"3. shaft at {z} m, {name}", far(widths, target), target)
    rows = [
        ("penthouse", 98.0, 4.10, 4.10, 20), ("rim", 96.98, 6.95, 6.17, 20),
        ("glass head", 94.72, 6.36, 5.59, 20), ("glass sill", 92.27, 5.70, 4.95, 20),
        ("foot of the cab wall", 90.37, 5.21, 4.47, 0.5), ("upstand", 90.80, 7.10, 6.15, 20), ("skirt roof's top", 90.38, 7.10, 6.15, 20),
        ("skirt roof's eave", 87.38, 11.05, 11.30, 0.2), ("eave's foot", 86.87, 11.05, 11.30, 20), ("parapet's top", 84.53, 10.62, 10.90, 20),
        ("upper band", 83.30, 10.62, 10.90, 20), ("upper lip", 83.00, 10.72, 11.02, 20), ("window strip", 82.00, 10.15, 10.43, 20),
        ("middle band", 80.00, 10.62, 10.90, 20), ("middle lip", 79.10, 10.72, 11.02, 20), ("lowest band", 78.70, 10.36, 10.64, 20),
        ("lowest lip", 76.20, 10.50, 10.76, 20), ("foot of the flare", 68.40, 6.95, 5.55, 20),
        ("shaft", 67.0, 6.31, 4.94, 20), ("skirt", -2.0, 6.31, 4.94, 0.12),
    ]  # fmt: skip
    for name, z, a, b, start in rows:
        for letter, sides, target in (("a", STRAIGHT, a), ("b", DIAGONAL, b)):
            report.size(f"4. {name} at {z} m, {letter}", far([check.side(k, z, start=min(20, target + start))[0] for k in sides], target), target)
    for z, a, b in ((70.4, 7.25, 5.8), (72.7, 8.15, 7.0), (75.0, 9.6, 9.25)):
        for letter, sides, target in (("a", STRAIGHT, a), ("b", DIAGONAL, b)):
            report.near(f"4. flare at {z} m, {letter}", far([check.side(k, z)[0] for k in sides], target), target, 0.15)
    ring = points[np.abs(points[:, 2] - DECK.z) < 1e-3]
    report.size("4. roof deck's outer line, a", ring[:, 0].max(), 6.10)
    for name, (x, y), z, target in (
        ("penthouse roof", (3.4, 0.5), 99.2, 98.70), ("rim", (6.8, 0.9), 130, 97.0),
        ("roof deck", (6.05, 0.5), 97, 95.83), ("upstand", (7.03, 0.4), 91, 90.85),
        ("walkway", (6.2, 0.4), 91, 90.35), ("parapet", (10.4, 0.4), 86, 84.55),
        ("middle band's top", (10.4, 0.4), 82, 81.20), ("lowest band's top", (10.43, 0.4), 78, 76.35),
    ):  # fmt: skip
        report.size(f"4. {name}, height", check.down(x, y, z), target)


def measure_turn(report, check):
    """Checks 5 and 6: which way tower and base look, and the base's corners, parapets and roofs."""

    def bearings(points, wide):
        """The bearings of a group of upright faces, by their normals."""
        normal = normalised(np.cross(points[:, 1] - points[:, 0], points[:, 2] - points[:, 0]))
        flat = np.abs(normal[:, 2]) < 0.01
        turns = (AXIS - np.degrees(np.arctan2(normal[flat, 1], normal[flat, 0]))) % 360
        return turns[wide(points[flat])]

    corners_, named = check.model.corners, check.model.material_named
    shaft = corners_[(check.model.material == named("shaft_concrete"))]
    found = bearings(shaft, lambda p: np.abs(np.abs(p.mean(1)[:, :2]).max(1) - 6.31) < 0.01)
    worst = max(min(abs((t - w + 180) % 360 - 180) for w in (5.7, 95.7, 185.7, 275.7)) for t in found)
    report.near("5. straight sides of the shaft, farthest from 5.7, 95.7, 185.7 and 275.7 degrees", worst, 0, 0.2)
    base = corners_[(check.model.material == named("band_glass")) & (corners_[:, :, 2].max(1) < 9)]
    found = bearings(base, lambda p: p[:, :, 2].min(1) > 4)
    worst = max(min(abs((t - w + 180) % 360 - 180) for w in (0.65, 90.65, 180.65, 270.65)) for t in found)
    report.near("5. main block's walls, farthest from 0.65, 90.65, 180.65 and 270.65 degrees", worst, 0, 0.2)
    for name, start, way, axis, target in (
        ("west wall", (-30, -30), (1, 0), 0, -12.85), ("east wall", (10, -25), (-1, 0), 0, MAIN[1]),
        ("south wall", (0, -80), (0, 1), 1, MAIN[2]), ("north wall", (3, -9), (0, -1), 1, MAIN[3]),
    ):  # fmt: skip
        for shift in (-1.5, 1.5):  # two places on each wall, so that a turned block fails
            at = (start[0] + shift * way[1] * 2, start[1] + shift * way[0] * 8)
            report.size(f"6. main block, {name} beside {at}", check.base(*at, 8.0, way)[axis], target)
    for name, p, q, target in (
        ("main parapet", -12.7, -30, 9.85), ("north-west parapet", -8, 6.35, 8.6),
        ("west parapet", -12.75, -3, 6.3), ("plant parapet", 14, -31.55, 5.2),
        ("main roof", -3, -30, 9.20), ("north-west roof", -7.8, -6, 8.3),
        ("north-west roof at its open east edge", -6.05, -6, 8.3),
        ("west roof", -10.5, -3, 5.05), ("plant roof", 14.8, -25, 4.45), ("low roof", -4.5, -8, 3.2),
        ("yard's east wall", 17.35, -40, 3.1), ("yard's south wall", 7, -52.75, 3.1),
        ("gap in it", 9.5, -52.75, -99), ("south pen", 12, -57, 3.1), ("pen's opening", 14.6, -58.65, -99),
        ("north pen", 14, -11.25, 3.5), ("north pen's east wall", 17.85, -14, 3.5),
        ("cooler", 9.7, -47, 2.4), ("second cooler", 14.4, -47, 2.4), ("third cooler", 9.8, -35, 2.2),
    ):  # fmt: skip
        report.size(f"6. {name}, height", check.base_top(p, q), target)
    for behind, target in ((0.63, 9.55), (4.11, 9.375), (7.6, 9.20)):
        report.near(f"6. main roof {behind} m behind the west wall, height", check.base_top(MAIN[0] + behind, -30), target, 0.02)


def measure_sides(report, check):
    """Checks 7 and 8: what stands between parapet and eave on each side, louvres, holes and panes."""
    for side in range(8):
        reach, found, _ = check.side(side, 85.8)
        wanted, target = ("band_glass", PARAPET_IN.b - BALCONY_DEEP) if side % 2 else ("tan_panel", PARAPET_IN.a)
        name = f"7. bearing {(AXIS - 45 * side) % 360:.1f} at 85.8 m"
        report.near(f"{name} is {found}, wanted {wanted}", int(found == wanted), 1, 0)
        report.near(f"{name}, metres from the axis", reach, target, 0.25 if side % 2 else 0.10)
    louvres = [check.run(side, 77.4, "base_grey", 4.0) for side in range(8)]
    report.near("8. louvres", sum(map(len, louvres)), 4, 0)
    report.near("8. louvres on the diagonal sides", sum(len(louvres[k]) for k in DIAGONAL), 4, 0)
    report.near("8. louvre's end, farthest from 1.35 m", far([abs(s) for f in louvres for r in f for s in r], 1.35), 1.35, 0.03)
    holes = [r for side in range(8) for r in check.run(side, HOLE_Z, "dark_gap", half(side, Level(HOLE_Z, *flare(HOLE_Z))) - 0.05)]
    report.near("8. round holes", len(holes), 24, 0)
    report.near("8. round hole, farthest width from 0.35 m", far([e - s for s, e in holes], 0.35), 0.35, 0.04)
    panes = check.model.corners[check.model.material == check.model.material_named("band_glass")]
    strip = panes[(panes[:, :, 2].min(1) > 81) & (panes[:, :, 2].max(1) < 83)]
    report.near("8. panes in the window strip", len(strip) / 2, 52, 0)
    panels = [check.side(k, 82.0, sign * (STRIP_PANES[k % 2][1] + 0.15))[1] for k in range(8) for sign in (-1, 1)]
    report.near("8. corner panels of the strip in base_grey", panels.count("base_grey"), 16, 0)


def measure_balconies(report, check):
    """The paint of ceilings, back walls and railings, and the dark soffit outside the parapet's line."""
    paint = lambda hit: check.look.base(hit) if hit else np.zeros(3)
    out = lambda side: np.append(facing(side)[0], 0)
    up = lambda side, back: check.probe.hit(PARAPET_IN.b * out(side) - back * out(side) + [0, 0, 86.0], (0, 0, 1))
    _, first, last, _ = openings(1, PARAPET_IN)
    pane, back = (last - first + 0.06) / RAILING_PANES, (last - first) / BACK_PANES
    for name, colour, hits in (
        ("ceiling", BALCONY_CEILING, [up(k, d) for k in DIAGONAL for d in (0.05, 1.0, 1.9)]),
        ("soffit outside the parapet's line", DARK, [up(k, -0.3) for k in DIAGONAL]),
        ("posts of the back wall", CAB_PAINT, [check.side(k, 86.2, n * back + 0.03)[2] for k in DIAGONAL for n in (-1, 0, 1)]),
        ("panes of the railing", RAILING_GLASS, [check.side(k, 85.0, (n + 0.5) * pane)[2] for k in DIAGONAL for n in (-2, 0, 2)]),
        ("posts of the railing", GREY, [check.side(k, 85.0, n * pane + 0.01)[2] for k in DIAGONAL for n in (-2, 0, 2)]),
        ("bar along the railing's top", GREY, [check.side(k, 85.48, (n + 0.5) * pane)[2] for k in DIAGONAL for n in (-2, 0, 2)]),
    ):
        off = max(measure.farthest(paint(hit), rgb(colour)) for hit in hits)
        report.at_most(f"balconies' {name}, farthest channel from {colour}, of 255", off, 4)


def measure_west_windows(report, check):
    """The rows of windows that look west: where each begins and ends, and the pale line under the lower one."""
    west = lambda material, z, start=-30.0: check.base_run(material, z, start, (-55, 8))
    low = west("band_glass", 2.0)
    first, last, count = LOW_BAYS
    middles = first + (last - first) * (np.arange(count) + 0.5) / count
    report.near("lower windows, west", len(low), count, 0)
    report.at_most("lower windows, west, farthest middle from its bay's, m", max(abs((a + b) / 2 - m) for (a, b), m in zip(low, middles)), 0.03)
    report.near("lower windows, west, farthest width from 1.13 m", far([b - a for a, b in low], LOW_WINDOW), LOW_WINDOW, 0.04)
    for name, runs, wanted in (
        ("pale line under them", west("pale_top", 1.5), (first, last)),
        ("upper band, west", west("band_glass", 7.2)[:1], (MAIN[2], BAND_TO["west"][0])),
        ("north-west part's panes, lower row", west("band_glass", 6.1, -11.0)[-1:], NORTH_PANES[:2]),
        ("north-west part's panes, upper row", west("band_glass", 7.2, -11.0)[-1:], NORTH_PANES[:2]),
    ):
        off = max((abs(a - b) for a, b in zip(runs[0], wanted)), default=99) if len(runs) == 1 else 99
        report.at_most(f"{name}: one run, farthest end from {wanted}, m", off, 0.04)
    report.near("wall over the north-west part's panes is base_grey", int(west("base_grey", 7.9, -11.0) != []), 1, 0)


def measure_cab(report, check):
    """Check 9: panes, the seam at the sill, and the lean."""
    model = check.model
    runs = [check.run(side, 93.5, "cab_glass", half(side, cab(93.5))) for side in range(8)]
    report.near("9. cab panes", sum(map(len, runs)), 16, 0)
    report.near("9. panes on a diagonal side, all alike", int(all(len(runs[k]) == 3 for k in DIAGONAL)), 1, 0)
    beside = defaultdict(set)
    for t in np.flatnonzero(np.isin(model.material, [model.material_named(n) for n in ("cab_metal", "cab_glass")])):
        p = model.corners[t]
        for q, r in ((p[0], p[1]), (p[1], p[2]), (p[2], p[0])):
            if max(abs(q[2] - SILL), abs(r[2] - SILL)) < 1e-3:
                beside[tuple(sorted((tuple(q.round(3)), tuple(r.round(3)))))].add(int(model.material[t]))
    report.near("9. edges shared by wall and glass at the sill", sum(len(m) == 2 for m in beside.values()), 8, 0)
    report.near("9. edges at the sill with only one of them", sum(len(m) != 2 for m in beside.values()), 0, 0)
    glass = model.corners[model.material == model.material_named("cab_glass")]
    normal = normalised(np.cross(glass[:, 1] - glass[:, 0], glass[:, 2] - glass[:, 0]))
    report.near("9. lean of the glass, farthest from 14.5 degrees", far(-np.degrees(np.arcsin(normal[:, 2])), 14.5), 14.5, 0.3)


def from_axis(triangles):
    """How near the axis each triangle comes, seen from above: a wide floor has its corners far out and still covers the axis."""
    a = triangles[:, :, :2]
    b = np.roll(a, -1, axis=1)
    way = b - a
    part = np.clip(-(a * way).sum(2) / np.maximum((way * way).sum(2), 1e-12), 0, 1)
    edge = np.linalg.norm(a + part[..., None] * way, axis=2).min(1)
    side = a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]
    return np.where((side > 0).all(1) | (side < 0).all(1), 0, edge)


def measure_view(report, check):
    """Checks 10 to 12: what stands before the controller's eye."""

    def met(ups, reach, allowed, eye=EYE):
        found = defaultdict(list)
        for turn in np.arange(0.3, 360, 2):
            for up in ups:
                a, b = math.radians(turn), math.radians(up)
                hit = check.probe.hit((0, 0, eye), (math.cos(a) * math.cos(b), math.sin(a) * math.cos(b), math.sin(b)), reach)
                if not allowed(hit):
                    found[f"{hit[1]} at {hit[0][2]:.1f} m" if hit else "nothing"].append((round(float(turn)), up))
        return found

    near = lambda h: math.hypot(*h[0][:2])
    post = lambda h: h is None or (h[1] == "dark_gap" and near(h) < 6.9 and WALKWAY - 0.1 < h[0][2] < CEILING + 0.1)
    outside = lambda h: post(h) or (h[1] in ("pale_top", "skirt_metal") and near(h) < 7.8 and WALKWAY - 0.1 < h[0][2] < 91.6)
    for name, ups, allowed, eye in (
        ("10. rays 5 below to 14 above that meet anything but posts", range(-5, 15), post, EYE),
        ("10. rays 8 to 25 below that meet anything but posts, rail, upstand and walkway", range(-25, -7), outside, EYE),
        ("10. the first again from 92.6 m, 2 below to 14 above", range(-2, 15), post, 92.6),
        ("10. the first again from 94.0 m, 5 below to 6 above", range(-5, 7), post, 94.0),
        ("12. rays 26 to 88 up that miss the ceiling", range(26, 89), lambda h: h is not None and h[1] == "dark_gap" and h[0][2] < 95.8, EYE),
    ):
        found = met(ups, 10, allowed, eye)
        report.near(name, sum(map(len, found.values())), 0, 0)
        if found:
            report.note(f"{name}: what they meet, with the first turns and rises", {k: v[:4] for k, v in found.items()})
    p, named = check.model.corners, check.model.material_named
    z0, z1, radius = p[:, :, 2].min(1), p[:, :, 2].max(1), np.hypot(p[:, :, 0], p[:, :, 1])
    front = np.einsum("ij,ij->i", np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), np.array([0, 0, EYE]) - p[:, 0]) > 1e-6
    outer = np.isin(check.model.material, [named("pale_top"), named("skirt_metal")]) & (z0 > WALKWAY - 0.1) & (z1 < 91.6)
    bars = (check.model.material == named("dark_gap")) & (z0 > WALKWAY - 0.1) & (radius.max(1) < 6.9)
    turned_ = front & (z1 > 83.9) & (z0 < 95.2) & (from_axis(p) < 7) & ~outer & ~bars
    report.near("11. faces turned to the eye within 7 m of the axis, 84 to 95.2 m, posts, rail, upstand and walkway apart", int(turned_.sum()), 0, 0)


def measure_lamps(report, check):
    """Checks 13 and 14: the red lamps, the light of cab, strip and band, and that nothing else glows."""
    model = check.model
    red = model.material_named("obstruction_light")
    balls = [model.corners[s["triangles"]].reshape(-1, 3) for s in measure.shells(model) if model.material[s["triangles"][0]] == red]
    report.near("13. red lamps", len(balls), 4, 0)
    centres = [(b.min(0) + b.max(0)) / 2 for b in balls]
    report.at_most("13. red lamps, farthest from its place, m", max(min(math.dist(c, lamp) for c in centres) for lamp in LAMPS), 0.02)
    report.near("13. red lamps, farthest height of a ball from 0.5 m", far([np.ptp(b[:, 2]) for b in balls], 0.5), 0.5, 0.02)
    glowing = [m["name"] for m in model.materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0 and "emissiveTexture" not in m]
    report.near(f"13. materials that give light by factor: {glowing}", int(glowing == ["obstruction_light"]), 1, 0)
    glow = lambda side, z, s: check.look.glow(check.side(side, z, s)[2])
    for z, target in ((SILL + 0.02, CAB_GLOW[0]), (HEAD - 0.02, CAB_GLOW[1])):
        report.near(
            f"14. cab glass at {z:.2f} m, farthest channel from the table, parts",
            max(np.abs(glow(k, z, 0.3) / target - 1).max() for k in range(8)),
            0,
            0.03,
        )
    report.near("14. light of the cab's posts", max(glow(k, 93.5, s).max() for k in DIAGONAL for s in (-1.03, 1.03)), 0, 0)
    strip_at = lambda z, shift: [
        glow(k, z, -reach + (n + shift) * 2 * reach / count) for k in range(8) for count, reach in [STRIP_PANES[k % 2]] for n in range(count)
    ]
    part = lambda z, foot, head: SILL_LIGHT + (1 - SILL_LIGHT) * (z - foot) / (head - foot)
    lit = [(v, part(z, *STRIP[:2])) for z in (81.4, 82.0, 82.7) for v in strip_at(z, 0.5)]
    report.near("14. lit panes in the window strip", sum(v.max() > 0.1 for v, _ in lit) / 3, 6, 0)
    report.near("14. light of the strip's posts", max(v.max() for v in strip_at(82.0, 0.01)), 0, 0)
    total = every = 0
    for side, start, way in (("south", lambda t: (t, -70), (0, 1)), ("west", lambda t: (-30, t), (1, 0)), ("east", lambda t: (9, t), (-1, 0))):
        ends = bays(side)
        whole = [(a, b) for a, b in pairwise(ends) if b - a > 1]
        every += len(whole)
        for z in (5.1, 6.3, 7.5):
            panes = [check.look.glow(check.base(*start((a + b) / 2), z, way)[3]) for a, b in whole]
            lit += [(v, part(z, *BAND)) for v in panes]
            total += sum(v.max() > 0.1 for v in panes) / 3
        dark = max(check.look.glow(check.base(*start(a + 0.01), 6.3, way)[3]).max() for a, _ in whole)
        report.near(f"14. light of the bars in the {side} band", dark, 0, 0)
    report.near("14. whole bays of the band", every, 57, 0)
    report.near("14. bays lit", total, 14, 0.001)
    off = max(np.abs(v / (PANE_LIGHT * np.array(p)) - 1).max() for v, p in lit if v.max() > 0.1)
    report.near("14. lit panes, farthest channel from the ramp, parts", off, 0, 0.03)
    high = [check.look.glow(check.base(-11, q, z, (1, 0))[3]).max() for q in (1.3, 2.6, 3.9, 5.2) for z in (6.1, 7.2)]
    report.near("14. light of the north-west part's panes", max(high), 0, 0)


# Check 15: corners picked in the photo of March 2006 (2000 by 1333), and where each lies: level and corner of the tower, or p, q and height.
PHOTO_EYE, PHOTO_TURN, PHOTO_FOCAL, PHOTO_SIZE = (182.46, -1130.61, 6.71), (97.776, 2.207, -0.140), 11311.5, (2000, 1333)
PHOTO_CORNERS = {
    "rim": (RIM, {6: (697.5, 206.5), 7: (729.0, 206.0), 5: (654.5, 211.5), 1: (793.75, 212.75)}),
    "middle band's top": (Level(MID_BAND[1], *MID_BAND[2:]), {6: (660.75, 362.0), 7: (755.0, 360.5), 0: (820.5, 364.0), 5: (613.75, 366.0)}),
    "lowest lip's foot": (Level(76.0, *LOW_LIP[2:]), {6: (662.0, 412.75), 7: (755.0, 412.0), 0: (820.5, 414.5), 5: (616.5, 415.25)}),
    "parapet's top": (Level(84.55, *TOP_BAND[2:]), {6: (660.75, 329.75), 7: (755.0, 328.0), 0: (820.5, 330.5), 5: (613.0, 332.5)}),
}
PHOTO_BASE = {(MAIN[0], MAIN[2], 9.85): (553.0, 1071.5), (MAIN[1], MAIN[2], 9.85): (751.25, 1070.75), (MAIN[1], MAIN[3], 9.85): (780.0, 1072.25)}


def measure_photo(report, check):
    """Check 15: the model's own corners, seen by the solved camera, beside those picked in the photo."""
    points = np.unique(check.model.corners.reshape(-1, 3).round(3), axis=0)
    yaw, pitch, roll = np.radians(PHOTO_TURN)
    ahead = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = np.array([math.sin(yaw), -math.cos(yaw), 0])
    up = np.cross(right, ahead)
    right, up = math.cos(roll) * right + math.sin(roll) * up, math.cos(roll) * up - math.sin(roll) * right

    def seen(wanted):
        """The picture's place of the model's corner nearest to where one is wanted."""
        corner = points[np.argmin(np.linalg.norm(points - wanted, axis=1))]
        away = corner - PHOTO_EYE
        scale = PHOTO_FOCAL / (away @ ahead)
        return np.array([PHOTO_SIZE[0] / 2 + scale * (away @ right), PHOTO_SIZE[1] / 2 - scale * (away @ up)])

    for name, (level, picked) in PHOTO_CORNERS.items():
        off = {k: math.dist(seen(octagon(level)[k]), spot) for k, spot in picked.items()}
        report.note(f"15. {name}, each corner's miss, px", {k: round(v, 1) for k, v in off.items()})
        report.at_most(f"15. {name}, farthest corner from the photo, px", max(off.values()), 3)
    off = [math.dist(seen((*turned([(p, q)], BASE_TURN)[0], z)), spot) for (p, q, z), spot in PHOTO_BASE.items()]
    report.at_most("15. main block's corners, farthest from the photo, px", max(off), 3)


def measure_paint(report, check):
    """The concrete as it stands in the file, and roughness and reflection of every material."""
    median = lambda name, z: np.median(
        [check.look.base(check.side(k, z + dz, s)[2]) for k in range(8) for s in (0.2, 0.5) for dz in (0, 1.2, 9, 14)], axis=0
    )
    report.at_most(
        "shaft's median base colour, farthest channel from its paint, of 255", measure.farthest(median("shaft", 42.0), rgb(SHAFT_PAINT)), 4
    )
    collar = [check.look.base(check.side(k, z, s)[2]) for k in range(8) for s in (-3.0, -1.0, 0.7, 2.6) for z in (80.0, 83.8)]
    report.at_most(
        "collar's median base colour, farthest channel from its paint, of 255", measure.farthest(np.median(collar, axis=0), rgb(COLLAR_PAINT)), 4
    )
    light = [measure.lightness(c) for c in collar]
    report.at_most("spread between the collar's panels, L*, with the concrete's mottling", max(light) - min(light), 3.2)
    for name, roughness, reflection, factor in (
        ("shaft_concrete", 0.85, 1, 1), ("collar_precast", 0.85, 1, 1), ("tan_panel", 0.75, 1, 1),
        ("skirt_metal", 0.85, 1, 1), ("cab_metal", 0.75, 1, 1), ("cab_glass", *CAB_SHINE), ("band_glass", *BAND_SHINE),
        ("base_grey", 0.70, 1, 1), ("pale_top", 0.90, 1, 1), ("dark_gap", 0.90, 1, 1), ("obstruction_light", 0.50, 1, 1),
    ):  # fmt: skip
        made = check.model.materials[check.model.material_named(name)]
        paint, specular = made["pbrMetallicRoughness"], made.get("extensions", {}).get("KHR_materials_specular", {})
        weight, colour = specular.get("specularFactor", 1), specular.get("specularColorFactor", (1, 1, 1))
        off = max(abs(paint.get("roughnessFactor", 1) - roughness), abs(paint.get("metallicFactor", 1)), abs(weight * colour[0] - reflection))
        off = max(off, abs(weight - factor))
        report.near(f"{name}: roughness {roughness}, metallic 0, reflection {reflection} at specularFactor {factor}, farthest off", off, 0, 0.005)


def measure_tower(path, out):
    model = glb.Glb(path)
    report, check = measure.Report(), Checker(model)
    measure.standard(report, model, 60_000, images=5, materials=11)
    for part in (
        measure_levels,
        measure_turn,
        measure_sides,
        measure_balconies,
        measure_west_windows,
        measure_cab,
        measure_view,
        measure_lamps,
        measure_photo,
        measure_paint,
    ):
        part(report, check)
    measure.hidden_levels(report, model, ())
    report.write(out)
    return report
