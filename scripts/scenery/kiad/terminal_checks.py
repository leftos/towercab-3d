"""The brief's "Measured checks" on the Main Terminal's GLB as read back from disk."""

import math
from itertools import pairwise

import numpy as np
from common import glb, measure
from common.measure import farthest
from common.mesh import ground_shade, normalised
from common.textures import rgb
from kiad.terminal_columns import back_edge
from kiad.terminal_pictures import hall_share
from kiad.terminal_sizes import (
    BAY,
    CANOPY_LIGHT,
    COLUMNS,
    CORRIDOR_LIGHT,
    CURB,
    DARK_RUNS,
    DOOR_HALF,
    DOOR_LIGHT,
    DOOR_PANES,
    DOOR_V,
    END,
    GLOWS,
    HALF,
    HALL_LIGHT,
    LIPS,
    MIDDLE,
    NORTH,
    NORTH_LIP,
    PANE,
    ROAD_WALL_LIGHT,
    SAG,
    SHELL_GLOW,
    SHELL_OWN,
    SIDES,
    SKIRT,
    SKYLIGHTS,
    SOUTH,
    SOUTH_FACE,
    SOUTH_LIP,
    TERRACE,
    TIPS,
    TOP,
)
from kiad.terminal_stills import PHOTO_CHECKS, VIEWS, pixel

UP, DOWN, NORTHWARD, SOUTHWARD = (0, 0, 1), (0, 0, -1), (0, 1, 0), (0, -1, 0)


def bends_back(rows, low, high):
    """How far, in degrees, a line that should only ever bend upward bends the other way between two places."""
    way = np.diff(rows, axis=0)
    turned = np.degrees(np.arctan2(way[:, 1], way[:, 0]))[(rows[:-1, 0] >= low) & (rows[1:, 0] <= high)]
    return float((np.maximum.accumulate(turned) - turned).max())


def off_chords(line):
    """How far the straight pieces of a Line lie from its curve at most."""
    worst = 0.0
    for (a, b), (start, end) in zip(pairwise(line.rows), pairwise(line.runs)):
        between = line.curve[(line.run > start) & (line.run < end)] - a
        along = normalised(b - a)
        if len(between):
            worst = max(worst, float(np.abs(between[:, 0] * along[1] - between[:, 1] * along[0]).max()))
    return worst


class Gates:
    """The brief's checks on the GLB as read back from disk."""

    def __init__(self, path, section):
        self.model = glb.Glb(path)
        self.report, self.probe, self.look = measure.Report(), measure.Probe(self.model), measure.Look(self.model)
        self.section = section
        self.names = [m["name"] for m in self.model.materials]

    def of(self, *names):
        return self.model.corners[np.isin(self.model.material, [self.names.index(n) for n in names])]

    def facing(self, met):
        """The direction of the face a ray met."""
        a, b, c = self.model.corners[met[2]]
        return normalised(np.cross(b - a, c - a))

    def drop(self, u, v, start=60.0):
        met = self.probe.hit((u, v, start), DOWN)
        return met and float(met[0][2])

    def level_(self, u, v, h, way):
        """v and material where a level ray along v meets the model."""
        met = self.probe.hit((u, v, h), way)
        return (float(met[0][1]), met[1]) if met else (float("nan"), "nothing")

    def box(self):
        low, high = (f(self.model.corners.reshape(-1, 3), axis=0) for f in (np.min, np.max))
        for k, (name, target) in enumerate((("u", (-END, 258.8)), ("v", (SOUTH_FACE, 158.4)), ("h", (SKIRT, 24.62)))):
            self.report.near(f"02 {name} from", low[k], target[0], 0.10)
            self.report.near(f"02 {name} to", high[k], target[1], 0.10)

    def off(self, table, u, way, start):
        """How far the model lies from a table of (v, h) at u, seen along an upright ray, and where most. The tips themselves are left out."""
        miss = {}
        for v, h in table:
            hair = np.linspace(-0.06, 0.06, 13)  # on a lip that stands upright, or nearly so, a hair aside is a hand lower
            met = [self.probe.hit((u, v + s, start), way) for s in hair]
            miss[v] = min([math.hypot(s, m[0][2] - h) for s, m in zip(hair, met) if m], default=9.0)
        worst = max(miss, key=miss.get)
        return miss[worst], (u, worst)

    def roof(self):
        points = self.of("roof_white", "shell_paint").reshape(-1, 3)
        points = points[(points[:, 2] > 12) & (points[:, 1] > 53)]
        for between, slack in ((True, 0.05), (False, 0.10)):
            table = [(v, h) for v, h in TOP[1:-1] if (LIPS[0] < v < LIPS[1]) == between]
            miss, where = max(self.off(table, u, DOWN, 60) for u in (-180, -100, 5, 100, 180))
            self.report.at_most(f"03 roof top off the table {'between' if between else 'in'} the lips, worst at {where}", miss, slack)
        for name, table, start in (("north", NORTH_LIP[:-1], 17.5), ("south", SOUTH_LIP[1:], 13.7)):  # from inside the glass, whose back is not seen
            miss, where = max(self.off(table, u, UP, start) for u in (-183, 183))
            self.report.at_most(f"03 outside of the {name} lip off its table, worst at {where}", miss, 0.10)
        miss, where = max(self.off(CURB[1:-1], u, DOWN, 60) for u in (-195.4, 195.4))
        self.report.at_most(f"03 curb off its line, worst at {where}", miss, 0.05)
        for name, line, low, high, most in (("curb", self.section.curb, 57, 116, 0.05), ("underside and lips", self.section.under, 53.2, 118.6, 0.5)):
            self.report.at_most(f"03 {name} bending back, degrees", bends_back(line.rows, low, high), most)
        for name, a, b, (v, h) in (("north", 118.08, 118.62, TIPS[1]), ("south", 53.18, 53.57, TIPS[0])):
            self.report.at_most(f"03 fall across the {name} cap", abs(self.drop(5, a) - self.drop(5, b)), 0.15)
            here = np.linalg.norm(self.model.corners[:, :, 1:] - (v, h), axis=2) < 0.002
            ways = self.model.normals[here]
            sharp = np.degrees(np.arccos(np.clip(ways @ normalised([0, 0, 1]), -1, 1)))
            self.report.at_least(f"03 angle at the outer corner of the {name} cap, degrees", sharp[np.abs(ways[:, 0]) < 0.5].max(), 60)
        rays = np.arange(66, 95, 0.05)
        heights = [self.drop(5, v) for v in rays]
        self.report.near("04 v of the lowest line", rays[int(np.argmin(heights))], 77.3, 0.5)
        lip = lambda part: points[part & (np.abs(points[:, 0]) < 190), 2].max()
        self.report.near("04 north edge over the south one", lip(points[:, 1] > 100) - lip(points[:, 1] < 70), 6.9, 0.1)
        self.report.near("02 length of the roof", points[points[:, 2] > 14, 0].max() - points[points[:, 2] > 14, 0].min(), 391.3, 0.1)
        self.report.near("02 width of the roof", points[:, 1].max() - points[:, 1].min(), 65.45, 0.1)

    def smoothness(self):
        lines = {"top": self.section.top, "underside": self.section.under, "curb": self.section.curb}
        for name, line in lines.items():
            self.report.at_most(f"05 {name}: chords off the curve", off_chords(line), 0.03)
        faces = self.of("roof_white", "shell_paint")
        way = normalised(np.cross(faces[:, 1] - faces[:, 0], faces[:, 2] - faces[:, 0]))
        middle = faces.mean(1)
        strip = (way[:, 2] > 0.5) & (middle[:, 2] > 12) & (middle[:, 1] > 60) & (middle[:, 1] < 110) & (np.abs(middle[:, 0] - 5) < 6)
        turns = np.degrees(np.arctan2(way[strip, 1], way[strip, 2]))[np.argsort(middle[strip, 1])]
        self.report.at_most("05 turn between neighbouring faces of the top, degrees", np.abs(np.diff(turns)).max(), 4.0)
        self.report.note("05 rows on the top, the underside, the curb", [len(line.rows) for line in lines.values()])

    def columns(self):
        corners, name = self.model.corners, self.names.index("column_concrete")
        for side, top in ((NORTH, 24.62), (SOUTH, 17.74)):
            own = [corners[s["triangles"]].reshape(-1, 3) for s in self.shapes if self.model.material[s["triangles"][0]] == name]
            own = [c for c in own if (c[:, 1].mean() > 86) == (side.out > 0)]
            middles = sorted(float((c[:, 0].min() + c[:, 0].max()) / 2) for c in own)
            where = "north" if side.out > 0 else "south"
            self.report.near(f"06 fins in the {where}", len(own), 32, 0)
            self.report.near(f"06 first to last column in the {where}", middles[-1] - middles[0], 377.9, 0.05)
            self.report.at_most(f"06 step between columns off 12.19 in the {where}", max(abs(b - a - 12.19) for a, b in pairwise(middles)), 0.02)
            self.report.near(f"06 top of the fins in the {where}", max(c[:, 2].max() for c in own), top, 0.10)
        u = COLUMNS[1]
        start = {1: 200.0, -1: 0.0}
        faces, backs = {}, {}
        for side, heights in ((NORTH, (8, 11, 14, 17)), (SOUTH, (8, 11))):
            where = "north" if side.out > 0 else "south"
            for h in heights:
                faces[side.out, h] = self.level_(u, start[side.out], h, (0, -side.out, 0))[0]
                self.report.near(f"07 outer face in the {where} at h {h}", faces[side.out, h], dict(side.face)[h], 0.10)
            for h in (7, 11):
                backs[side.out, h] = self.level_(u, 86.0, h, (0, side.out, 0))[0]
            lean = math.degrees(math.atan(side.out * (backs[side.out, 11] - backs[side.out, 7]) / 4))
            self.report.near(f"07 lean of the back in the {where}", lean, 25 if side.out > 0 else 27, 1)
        self.report.near("07 lean of the outer face in the north", math.degrees(math.atan((faces[1, 17] - faces[1, 11]) / 6)), 15.5, 1.5)

    def slots(self):
        """What rays from below meet in the middle of each slot, a little beside the fin, and beyond the slot; and whether the fins are solid."""
        ends = 0
        for out, v in ((1, 116.0), (-1, 55.4)):  # the slot's outer end faces the column, the underside beyond it the lip
            for u in COLUMNS:
                wall, under = (self.probe.hit((u + 0.6, v + out * x, 12.0), UP) for x in (-0.04, 0.04))
                ends += out * self.facing(wall)[1] < 0 < out * self.facing(under)[1]
        self.report.near("08 slots whose outer end below lies at v 116.0 or 55.4 within 0.04", ends, 64, 0)
        found = dict.fromkeys(("the fin in the middle", "the sky beside the fin", "the shell beyond the slot"), 0)
        solid = 0
        for u in COLUMNS:
            for v, over, h in ((115.2, 117.0, 23.6), (56.6, 55.0, 16.8)):
                met = {x: self.probe.hit((u + x, v, 12.0), UP) for x in (-1.15, -0.75, 0, 0.75, 1.15)}
                found["the fin in the middle"] += bool(met[0]) and met[0][1] == "column_concrete"
                found["the sky beside the fin"] += met[-0.75] is None and met[0.75] is None
                found["the shell beyond the slot"] += all(met[x] and met[x][1] == "shell_paint" for x in (-1.15, 1.15))
                side = self.probe.hit((u - 3, over, h), (1, 0, 0), 4.0)
                solid += bool(side) and side[1] == "column_concrete" and abs(side[0][0] - u + HALF) < 0.02
        for name, count in found.items():
            self.report.near(f"08 slots where rays from below meet {name}", count, 64, 0)
        self.report.near("08 fins that a level ray meets over the lip", solid, 64, 0)

    def glass(self):
        bays, sags, bars = 0, [], []
        for side in SIDES:
            # The corridor hides the southern glass from level rays, so they start behind it.
            start = 160.0 if side.out > 0 else 58.2
            h = 9.3 if side.out > 0 else 10.2
            for a in COLUMNS[:-1]:
                met = self.level_(a + BAY / 2 + 0.2, start, h, (0, -side.out, 0))
                bays += met[1] == "hall_glass"
                sags.append(side.out * (back_edge(side, h) - met[0]))
                seen = [self.level_(u, start, h, (0, -side.out, 0))[1] for u in np.arange(a + 0.85, a + BAY - 0.85, 0.05)]
                bars.append(sum(x != "frame_dark" and y == "frame_dark" for x, y in pairwise(seen)))
        self.report.near("09 bays with glass", bays, 62, 0)
        self.report.at_most("09 glass at mid-bay off 0.6 m behind the columns' back edge", max(abs(s - SAG) for s in sags), 0.05)
        self.report.near("09 fewest uprights in a bay", min(bars), 5, 0)
        self.report.near("09 most uprights in a bay", max(bars), 5, 0)
        ends = [self.probe.hit((s * 230, 80.4, 9.5), (-s, 0, 0)) for s in (-1, 1)]
        self.report.near("09 ends with glass", sum(bool(e) and e[1] == "end_glass" for e in ends), 2, 0)
        self.report.at_most("09 end glass off u 188.95", max(abs(abs(e[0][0]) - 188.95) for e in ends if e), 0.02)

    def levels(self):
        drop, near = self.drop, self.report.near
        near("10 corridor roof at v 46", drop(80, 46), 9.33, 0.10)
        near("10 terrace", drop(160, 50), 4.75, 0.05)
        near("10 departures deck at v 128", drop(20, 128), 4.29, 0.05)
        near("10 arrivals deck at v 146", drop(20, 146), 1.09, 0.05)
        near("10 departures parapet", drop(20, 134.5), 5.35, 0.05)
        near("10 arrivals parapet", drop(20, 158.2), 2.05, 0.05)
        near("10 east block", drop(230, 90), 4.75, 0.05)
        parts = [self.model.corners[s["triangles"]].reshape(-1, 3) for s in self.shapes]
        near("10 canopies", sum(p[:, 1].min() > 134 and p[:, 2].min() > 4 for p in parts), 7, 0)
        points = np.concatenate(parts)
        near("11 southernmost place of the middle, 1 mm off the old tower's wing", points[:, 1].min(), 44.351, 5e-4)
        away = lambda least, most: [p[:, 1].min() for p in self.model.corners if np.abs(p[:, 0]).max() > least and np.abs(p[:, 0]).min() < most]
        self.report.at_least("11 southernmost face beyond u 11.0", min(away(11.001, 300)), 44.4 - 1e-4)
        self.report.at_least("11 southernmost face between u 11.0 and 13.4", min(away(11.001, 13.4)), 44.44)
        for s in (-1, 1):
            for u, h in ((1, 8.947), (5, 7.92), (7, 8.8), (10.5, 7.72)):
                near(f"11 first centimetre beside the wing, at u {s * u}", drop(s * u, 44.357), h, 0.02)
        for v, h in ((44.7, 9.2), (49.2, 8.0), (50.8, 9.2)):
            near(f"11 glass teeth carried on from the wing, at v {v}", drop(1.0, v), h, 0.05)
        for u, v, h in ((11.25, 46, 9.33), (10.75, 46, 7.72), (11.25, 52, 7.72), (11.75, 52, 8.943), (13.0, 46, 9.33)):
            for s in (-1, 1):
                near(f"11 roof beside the wing's, at u {s * u}, v {v}", drop(s * u, v), h, 0.02)
        for u, h, name in (
            (10.5, 7.72, "side roof"),
            (9.7, 7.72, "side roof"),
            (9.4, 8.8, "raised strip"),
            (5.6, 8.8, "raised strip"),
            (5.0, 7.92, "gutter"),
        ):
            for s in (-1, 1):
                near(f"11 {name} carried on from the wing, at u {s * u}", drop(s * u, 52), h, 0.02)

    def paint(self, met):
        """The colour at a place without the grain of its picture, in sRGB."""
        shade = self.look._at(met[2], met[0], None)[0]
        made = self.model.materials[self.model.material[met[2]]]["pbrMetallicRoughness"]
        return np.array(made.get("baseColorFactor", (1, 1, 1, 1))[:3]) * shade

    def corridor(self):
        """The corridor's roof colour, its skylights and its base (C8 to C10), and the door fronts (C7)."""
        for u, v in ((60, 45.8), (18.3, 48.3), (88, 51), (12.0, 54.5), (10.5, 52), (7, 52), (5.0, 52)):
            off = max(farthest(self.paint(self.probe.hit((s * u, v, 11), DOWN)), rgb("#DAD6CB")) for s in (-1, 1))
            self.report.at_most(f"C8 roof colour at u {u}, v {v}, farthest channel of 255", off, 2)
        for u, there in ((13, 1), (126.5, 1), (18.3, 0), (42.7, 0), (88, 0), (115.8, 0)):
            seen = [self.probe.hit((s * u, (a + b) / 2, 11), DOWN)[1] == "low_glass" for (a, b), _ in SKYLIGHTS for s in (-1, 1)]
            self.report.near(f"C9 skylights at u {u}, of six", sum(seen), 6 * there, 0)
        for h, wanted in ((1.2, "#96928A"), (3.0, "#BDB8AE")):
            places = ("base", (60, 0, h), NORTHWARD), ("terrace's end", (-260, 50, h), (1, 0, 0)), ("east block", (230, 0, h), NORTHWARD)
            for name, start, way in places:
                met = self.probe.hit(start, way)
                self.report.at_most(f"C10 {name} at h {h}, farthest channel of 255", farthest(self.paint(met) / ground_shade(h), rgb(wanted)), 2)
        doors = [self.level_(a + BAY / 2 + 0.7, 130.0, 6.0, SOUTHWARD) for a in COLUMNS[:-1]]
        fronts = [k + 1 for k, (v, name) in enumerate(doors) if name == "end_glass" and abs(v - DOOR_V) < 0.02]
        self.report.near(f"12 door fronts, in bays {fronts}", len(fronts), 16, 0)
        self.report.near("12 door fronts in even bays", sum(k % 2 == 0 for k in fronts), 0, 0)

    def light(self):
        def at(name, start, way, material, wanted, share=0.03):
            met = self.probe.hit(start, way)
            found = self.look.glow(met) if met else np.zeros(3)
            right = met is not None and met[1] == material
            off = float(np.abs(found - wanted).max() / max(np.max(wanted), 1e-3)) if right else 9.0
            self.report.at_most(f"12 light, {name} on {met[1] if met else 'nothing'}, off by a share", off, share)

        mid = COLUMNS[5] + BAY / 2 + 0.3
        for h in (5.5, 8.5, 10.9, 14.0, 17.0):
            at(f"hall glass in the north at h {h}", (mid, 160, h), SOUTHWARD, "hall_glass", HALL_LIGHT * hall_share(h))
        at("hall glass in the south at h 12", (mid, 58.2, 12.0), NORTHWARD, "hall_glass", HALL_LIGHT * hall_share(12.0))
        at("hall glass at the end at h 13", (-230, 101.2, 13.0), (1, 0, 0), "end_glass", HALL_LIGHT * hall_share(13.0))
        nothing = np.zeros(3)
        at("bar", (COLUMNS[4] + BAY / 2, 160, 10.0), SOUTHWARD, "frame_dark", nothing)
        at("column's outer face", (COLUMNS[4], 160, 10.0), SOUTHWARD, "column_concrete", nothing)
        for s in (-1, 1):
            at(f"column's side towards {s}", (COLUMNS[4] + 3 * s, 108.2, 10.0), (-s, 0, 0), "column_lit", np.array(GLOWS["column_lit"]))
            at(f"outermost side at u {s * 188.95}", (s * 193, 108.2, 10.0), (-s, 0, 0), "column_concrete", nothing)
        at("column in the south", (COLUMNS[4] + 3, 60.4, 10.0), (-1, 0, 0), "column_concrete", nothing)
        at("roof top", (mid, 85, 60), DOWN, "roof_white", nothing)
        at("north lip, inside", (mid, 117.2, 60), DOWN, "shell_paint", nothing)
        at("curb", (195.4, 85, 60), DOWN, "shell_paint", nothing)
        at("departures deck", (mid, 125, 60), DOWN, "deck_concrete", nothing)
        at("terrace", (160, 50, 60), DOWN, "deck_concrete", nothing)
        own = SHELL_OWN * SHELL_GLOW
        for name, u, v, level in (
            ("underside at the glass", mid, 110.9, 0.45),
            ("underside at the lip's foot", mid, 113.0, 0.36),
            ("north lip at its tip", mid, 118.6, 0.22),
            ("underside at the end, half way", 192, 85.75, 0.275),
            ("south underside at the glass", mid, 59.2, 0.10),
            ("south lip's foot", mid, 56.0, 0.06),
        ):
            at(name, (u, v, 10), UP, "shell_paint", level * own, 0.10 if v > 118 else 0.06)
        at("wall under the departures deck", (mid, 150, 3), SOUTHWARD, "shell_paint", ROAD_WALL_LIGHT)
        at("canopy from below", (0, 137, 2), UP, "shell_paint", CANOPY_LIGHT)
        start = COLUMNS[0] + BAY / 2
        panes = [self.probe.hit((start + (i - 3.5) * 2 * DOOR_HALF / DOOR_PANES, 130, 6.0), SOUTHWARD) for i in range(DOOR_PANES)]
        levels = [float((self.look.glow(p) / DOOR_LIGHT).mean()) if p and p[1] == "end_glass" else 9.0 for p in panes]
        self.report.near("12 light of a door front, its panes' average", np.mean(levels), 0.45, 0.02)
        self.report.near("12 light of a door front, its darkest pane", min(levels), 0.35, 0.02)
        self.report.near("12 light of a door front, its brightest pane", max(levels), 0.55, 0.02)
        runs = [self.look.glow(self.probe.hit((u, 0, 7.0), NORTHWARD)).max() for u in np.arange(MIDDLE + 0.6, TERRACE, PANE)]
        self.report.near("12 light, the corridor's lit panes", max(runs), CORRIDOR_LIGHT.max(), 0.03)
        dark = [r < 0.01 for r in runs]
        self.report.near("12 dark runs of the corridor on one half", sum(b and not a for a, b in pairwise([False, *dark])), DARK_RUNS[0], 0)
        self.report.at_most("12 dark panes of the corridor on one half", sum(dark), DARK_RUNS[0] * DARK_RUNS[1][1])
        factors = {m["name"] for m in self.model.materials if "emissiveTexture" not in m and max(m.get("emissiveFactor", (0, 0, 0))) > 0}
        self.report.near(f"12 materials that give light by factor {sorted(factors)}", int(factors == set(GLOWS)), 1, 0)

    def photos(self):
        points = self.of("shell_paint").reshape(-1, 3)
        for still, s, part, wanted, slack in PHOTO_CHECKS:
            own = points[(np.abs(points[:, 0] - s * END) < 0.01) & ((points[:, 1] > 100) if part == "north" else (points[:, 1] < 60))]
            own = own[own[:, 2] > 10]
            corner = np.array([s * END, own[:, 1].max() if part == "north" else own[:, 1].min(), own[:, 2].max()])
            found = pixel(VIEWS[still], corner)
            miss = float(np.linalg.norm(found - wanted))
            self.report.at_most(f"13 {still}: {part} corner at u {s * END}, {np.round(found - wanted, 1).tolist()} px", miss, slack)


def measure_terminal(path, out, section):
    gates = Gates(path, section)
    gates.shapes = measure.shells(gates.model)
    measure.standard(gates.report, gates.model, 150_000, images=5, materials=12)
    for check in (
        gates.box,
        gates.roof,
        gates.smoothness,
        gates.columns,
        gates.slots,
        gates.glass,
        gates.levels,
        gates.corridor,
        gates.light,
        gates.photos,
    ):
        check()
    measure.hidden_levels(gates.report, gates.model, LEVELS_LEFT)
    gates.report.write(out)
    return gates.report


LEVELS_LEFT = (  # material, and between which heights of the model
    ("frame_dark", 7.1, 7.76),  # the roofs of the door fronts, behind their own dark band
    ("shell_paint", 12.1, 13.0),  # the underside runs on over the end walls' glass
    ("shell_paint", 17.35, 17.45), ("shell_paint", 24.25, 24.35),  # the curbs' flat ends beside the tips, 0.65 m long
    ("deck_concrete", 4.69, 4.76),  # the deck under door boxes and columns, which stand on it
    ("roof_white", 7.71, 7.73),  # the side roofs under the raised strips, whose south ends stand against the old tower's
    ("roof_white", 8.8, 9.0),  # the corridor's roof inside the last skylights; it falls away from the airside
)  # fmt: skip
