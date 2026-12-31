"""KIAD old control tower: the brief's measured checks, made on the GLB read back from disk, and the cameras solved from the photos."""

import math

import numpy as np
from common import glb, measure
from common.measure import farthest, lightness
from common.mesh import normalised
from common.textures import rgb
from kiad.old_tower_numbers import (
    BALL_AT,
    DECK,
    DOCKS,
    EAST_BOXES,
    GREEN,
    GREEN_EVEN,
    GREEN_TOP,
    GREEN_UNDER,
    LINK_TOP,
    LIT,
    LOWER,
    NECK_LIGHT,
    POST,
    SHAFT,
    SHEET,
    SLOPE_LIGHT,
    UPPER,
    WARM,
    WARM_TOP,
    WEST_BOXES,
)

SOUTH_EAST = {"eye": (274.94, -348.09, 7.22), "yaw": 118.402, "pitch": 2.624, "roll": -0.345, "focal": 2726.6, "size": (1920, 1080)}
SOUTH = {"eye": (-2.61, -338.10, 4.12), "yaw": 90.707, "pitch": 3.347, "roll": 0.242, "focal": 4192.0, "size": (1920, 1081)}
NORTH_WEST = {"eye": (-364.13, 206.36, 12.85), "yaw": -24.575, "pitch": 1.331, "roll": -1.441, "focal": 2782.3, "size": (1920, 1080)}
# Corners picked in the photo of 22 February 2020: pixel, and the corner's u, v and h. The hat's took no part in solving the camera.
PICKED = {
    "upper gallery, south-east": ((512.5, 433.5), (12.2, -8.45, 43.65)), "upper gallery, south-west": ((392.5, 440.5), (-12.2, -8.45, 43.65)),
    "upper gallery, north-east": ((576.25, 440.25), (12.2, 8.45, 43.65)), "lower gallery, south-east": ((478.75, 462.0), (8.4, -12.2, 39.1)),
    "lower gallery, south-west": ((396.25, 466.75), (-8.4, -12.2, 39.1)), "lower gallery, north-east": ((570.75, 471.0), (8.4, 12.2, 39.1)),
    "cab roof, south-east": ((490.0, 380.5), (5.1, -5.1, 52.8)), "cab roof, south-west": ((441.5, 384.0), (-5.1, -5.1, 52.8)),
    "cab roof, north-east": ((528.0, 385.25), (5.1, 5.1, 52.8)), "hat, south-east": ((495.8, 644.8), (11.4, -11.4, 10.7)),
    "hat, south-west": ((381.7, 646.8), (-11.4, -11.4, 10.7)), "hat, north-east": ((585.0, 645.2), (11.4, 11.4, 10.7)),
}  # fmt: skip

# A place on each piece of plant, and its top.
PLANT_AT = [((np.mean([p[0] for p in o[:4]]), np.mean([p[1] for p in o[:4]])), top) for o, top in (*WEST_BOXES, *EAST_BOXES)]


def seen_at(shot, p):
    """The pixel at which a solved camera sees a point."""
    yaw, pitch, roll = (math.radians(shot[k]) for k in ("yaw", "pitch", "roll"))
    ahead = np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    right = np.array([math.sin(yaw), -math.cos(yaw), 0])
    up = np.cross(right, ahead)
    right, up = math.cos(roll) * right + math.sin(roll) * up, math.cos(roll) * up - math.sin(roll) * right
    d = np.asarray(p, float) - shot["eye"]
    return np.array([shot["size"][0] / 2 + shot["focal"] * d @ right / (d @ ahead), shot["size"][1] / 2 - shot["focal"] * d @ up / (d @ ahead)])


class Gates:
    """The brief's measured checks. Their numbers stand at the head of each name."""

    def __init__(self, model, report):
        self.model, self.report, self.probe = model, report, measure.Probe(model)
        self.points = model.corners.reshape(-1, 3)
        self.names = np.array([m["name"] for m in model.materials])[model.material]

    def loose(self, name, value, target):
        """An M, F or S part: within 0.25 m."""
        self.report.near(name, value, target, 0.25)

    def height(self, u, v, start=90.0, up=False):
        hit = self.probe.hit((u, v, start), (0, 0, 1 if up else -1))
        return float(hit[0][2]) if hit else -99.0

    def half_sizes(self, h):
        """The tower's half size at a height, on its four sides."""
        ways = ((1, 0), (0, 1), (-1, 0), (0, -1))
        return [float(abs(self.probe.hit((60 * x + 0.3 * y, 60 * y + 0.3 * x, h), (-x, -y, 0))[0] @ (x, y, 0))) for x, y in ways]

    def corners_at(self, h):
        """The largest u and v among the corners of the model at a height, near the axis."""
        at = self.points[(np.abs(self.points[:, 2] - h) < 0.004) & (np.abs(self.points[:, :2]).max(1) < 13)]
        return at[:, 0].max(), at[:, 1].max()

    def box(self):
        low, high = self.points.min(0), self.points.max(0)
        for name, value, target in (
            ("west", low[0], -45.0), ("east, the ledge", high[0], 31.9), ("south", low[1], -62.0),
            ("north", high[1], 44.35), ("top", high[2], 60.4),
        ):  # fmt: skip
            self.report.size(f"2 bounding box, {name}", value, target)
        self.report.near("2 bounding box, underside", low[2], -5.0, 0.10)
        self.report.at_most("10 the model's northernmost point", float(high[1]), 44.3501)

    def shaft(self):
        for h, half in ((12, 4.38), (17, 3.98), (23, 3.55), (29, 3.30), (34, 4.42)):
            sides = self.half_sizes(h)
            off = max(sides, key=lambda s: abs(s - half))
            (self.report.size if h <= 27 else self.loose)(f"3 shaft's half size at h {h}, the side farthest off", off, half)
            self.report.near(f"3 shaft's half size at h {h}, off the table", off, half, 0.10)
        heights = np.arange(12, 35, 0.1)
        narrow = heights[int(np.argmin([self.half_sizes(h)[0] for h in heights]))]
        self.report.near("3 height of the shaft's narrowest place", narrow, 29.25, 1.25)

    def galleries(self):
        for name, size in (("upper", UPPER), ("lower", LOWER)):
            (edge, a, b), under = size["edge"], size["foot"][0]
            u, v = self.corners_at(edge)
            self.report.size(f"4 {name} gallery's roof edge at h {edge}, half size in u", u, a)
            self.report.size(f"4 {name} gallery's roof edge at h {edge}, half size in v", v, b)
            spot_u, spot_v = (10.0, 0.4) if a > b else (0.4, 10.0)
            self.loose(f"4 {name} gallery's underside", self.height(spot_u, spot_v, 25, up=True), under)

    def head(self):
        for name, h, half in (("5 small deck's edge", 46.3, 5.7), ("5 cab roof's eave", 52.8, 5.1), ("8 hat's edge", 10.7, 11.4)):
            self.report.size(f"{name} at h {h}, half size", self.corners_at(h)[0], half)
        self.report.size("5 small deck", self.height(4.6, 0.4, 47.2), 46.3)
        self.report.size("5 cab roof", self.height(2.21, 0.0, 54.4), 54.0)
        own = (self.names == "band_glass") & (self.model.corners[:, :, 2].min(1) > 48.4) & (self.model.corners[:, :, 2].max(1) < 50.8)
        p = self.model.corners[own]
        out = normalised(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))
        lean = np.degrees(np.arcsin(-out[:, 2]))
        self.report.near("6 panes of the cab, two triangles each", len(p) / 2, 12, 0)
        main = np.abs(out[:, :2]).max(1) > 0.9
        self.report.near("6 lean of the main panes, farthest from 15 degrees", float(np.abs(lean[main] - 15).max()), 0, 1)
        self.report.note("6 lean of the corner panes, degrees", round(float(lean[~main].mean()), 2))
        ball_points = self.points[np.repeat(self.names == "ball_white", 3)]
        self.report.size("7 ball's radius, mean", float(np.linalg.norm(ball_points - [0, 0, BALL_AT], axis=1).mean()), 2.75)
        self.report.size("7 ball's top", float(ball_points[:, 2].max()), 59.85)
        self.report.size("7 rod's tip", float(self.points[:, 2].max()), 60.4)
        brim = abs(self.probe.hit((8, -30, 10.2), (0, 1, 0))[0][1])
        self.loose("8 open brim under the hat, depth", 11.4 - brim, 1.6)
        lamps = [q for q in measure.shells(self.model) if (self.names[q["triangles"]] == "obstruction_light").all()]
        self.report.near("11 obstruction lights", len(lamps), 4, 0)
        off = [np.abs(np.abs(self.model.corners[q["triangles"]].reshape(-1, 3).mean(0)) - (4.9, 4.9, 53.3)).max() for q in lamps]
        self.report.at_most("11 lamp farthest from u and v 4.9, h 53.3", max(off, default=9), 0.05)

    def roofs(self):
        for name, u, v, target in (
            ("podium's edge", -18.0, 10.0, 7.75), ("podium inside", -13.0, 12.0, 7.9), ("wing's side roof, east", 11.5, 30.0, 7.75),
            ("wing's side roof, west", -11.5, 30.0, 7.75), ("wing's raised strip, east", 7.0, 30.0, 8.8),
            ("wing's raised strip, west", -7.0, 30.0, 8.8), ("teeth, valley", 0.7, 30.9, 8.0), ("teeth, peak", 0.7, 32.5, 9.2),
            ("side wing, east", 15.0, 30.0, 4.3), ("side wing, west", -15.0, 30.0, 4.3), ("side wing's wall", 16.5, 30.0, 4.7),
            ("west side block", -25.0, 2.0, 4.65), ("east side block", 25.0, 2.0, 4.65), ("west block", -42.0, -30.0, 7.7),
            ("canopy", -35.0, -60.0, 3.45), ("middle docks", 0.0, -30.0, 7.42), ("link", 0.0, -21.0, 4.4), ("east block", 28.0, -12.0, 8.62),
            ("gutter, east", 5.0, 30.0, 7.92), ("gutter, west", -5.0, 30.0, 7.92), ("west block's parapet", -44.85, -40.0, 8.3),
            ("west block's parapet along the docks", -15.35, -30.0, 8.0), ("east block's ledge", 25.0, -35.5, 7.8), ("low block", -28.0, -18.0, 4.5),
            *((f"plant {n + 1}", *middle, top) for n, (middle, top) in enumerate(PLANT_AT)), *((f"awning at u {c:g}", c, -40.5, 6.1) for c in DOCKS),
        ):  # fmt: skip
            self.report.size(f"9 {name}", self.height(u, v), target)
        for name, u, v in (("yard, east", 25.0, 8.0), ("yard, west", -25.0, 8.0), ("between two awnings", -3.05, -40.5)):
            self.report.at_most(f"9 bare ground: {name}", self.height(u, v), 0)
        for u, v in ((0.0, 12.5), (-7.0, 14.0), (7.0, 18.2), (0.0, 17.7)):
            self.report.near(f"9 raised roof between hat and wing, at u {u:g}, v {v:g}", self.height(u, v, 10.3), LINK_TOP, 0.05)
        side = lambda start, way, axis: abs(float(self.probe.hit(start, way)[0][axis]))
        self.report.size("9 raised roof's east side", side((13, 14, 8.3), (-1, 0, 0), 0), 9.5)
        self.report.size("9 raised roof's west side", side((-13, 14, 8.3), (1, 0, 0), 0), 9.5)
        self.report.size("9 raised roof's north edge, before the glass roof", side((0, 18.3, 8.4), (0, -1, 0), 1), 18.0)
        self.report.at_most("9 step from the raised roof to the wing's strips", abs(self.height(7, 18.45) - self.height(7, 18.3)), 0.03)

    def photo(self):
        for name, (pixel, corner) in PICKED.items():
            near = self.points[np.argmin(np.linalg.norm(self.points - corner, axis=1))]
            self.report.at_most(f"13 {name}, pixels from its place in the photo", float(np.linalg.norm(seen_at(SOUTH_EAST, near) - pixel)), 3)

    def night(self):
        look, probe = measure.Look(self.model), self.probe
        glow = lambda start, way: look.glow(probe.hit(start, way))
        # v and h: the galleries' walls, the upper lip and band, the deck, the cab's glass, a post, its fascia, the hat's edge, the neck
        dark = ((1, 40.5), (1, 36), (1, 43.2), (1, 42.1), (1, 46), (1.2, 49.6), (0, 49.6), (1, 52), (1, 10.5))
        self.report.near("12 light of galleries, deck, cab, posts and hat", max(float(glow((30, v, h), (-1, 0, 0)).max()) for v, h in dark), 0, 0)
        self.crown(glow)
        by_factor = [m["name"] for m in self.model.materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0 and "emissiveTexture" not in m]
        self.report.near(f"11 materials that give light by factor: {by_factor}", int(by_factor == ["obstruction_light"]), 1, 0)
        ball = [glow((30, 0.2, h), (-1, 0, 0)) / (WARM * (1 - (1 - WARM_TOP) * (h - 55.2) / 4.65)) for h in (55.6, 57.1, 59.2)]
        self.report.at_most("12 ball's light, farthest from the table, parts", float(np.abs(np.array(ball) - 1).max()), 0.03)
        under = glow((0.4, 7.0, 25), (0, 0, 1)) / (GREEN * GREEN_UNDER)
        self.report.at_most("12 lower underside's light within 4 m, farthest from the table, parts", float(np.abs(under - 1).max()), 0.05)
        self.report.near("12 lit part of the podium's, wing's and east block's glass", self.lit_part(look), LIT, 0.10)
        heights, found = self.shaft_light(look)
        wanted = GREEN * np.interp(heights, (GREEN_EVEN, SHAFT[-1][0]), (1, GREEN_TOP))[:, None]
        self.report.at_most("12 shaft's light, farthest from the table, parts", float(np.abs(found / wanted - 1).max()), 0.03)
        order = np.argsort(heights)
        step = np.abs(np.diff(found[order], axis=0)).max() / GREEN.max()
        self.report.at_most("12 largest step of the shaft's light between two rows, parts", float(step), 0.05)

    def crown(self, glow):
        """Neck and slope of the cab's roof, which catch the ball's light, and the eave, which does not."""
        self.report.at_most("12 neck's light, off the table", float(np.abs(glow((30, 0.1, 54.6), (-1, 0, 0)) - NECK_LIGHT).max()), 0.003)
        for part in (0.1, 0.5, 0.9):
            u = 4.3 + part * (2.25 - 4.3)
            off = np.abs(glow((u, 0.15, 54.9), (0, 0, -1)) - part * SLOPE_LIGHT).max()
            self.report.at_most(f"12 light of the cab roof's slope, {part:g} of the way up, off the table", float(off), 0.004)
        self.report.near("12 light of the cab's flat eave", float(glow((4.7, 0.1, 60), (0, 0, -1)).max()), 0, 0)

    def colours(self):
        """Check 14: what the tops, the plant and the bands are painted with."""
        look, down = measure.Look(self.model), lambda u, v, start: self.probe.hit((u, v, start), (0, 0, -1))
        pale = {"upper gallery": (11.0, 0.3, 45), "lower gallery": (0.3, 11.0, 39.5), "small deck": (4.6, 0.4, 47.2), "hat": (0.3, -10.5, 30)}
        for name, start in pale.items():
            self.report.near(f"14 roof of the {name} is low_roof", int(down(*start)[1] == "low_roof"), 1, 0)
        for name, start in {"podium": (13.0, 0.0, 20), "west side block": (-25.0, 2.0, 20), "east side block": (25.0, 2.0, 20)}.items():
            self.report.at_most(f"14 {name}, farthest channel from #B5B1A8", float(farthest(look.base(down(*start)), rgb("#B5B1A8"))), 3)
        plant = [down(*middle, 20) for middle, _ in PLANT_AT]
        self.report.near("14 plant boxes topped with low_roof", sum(hit[1] == "low_roof" for hit in plant), 0, 0)
        self.report.at_most("14 plant, farthest channel from #999D9E", max(float(farthest(look.base(hit), rgb("#999D9E"))) for hit in plant), 3)
        z, bands = self.model.corners[:, :, 2], (UPPER["band"][:2], LOWER["band"][:2], (DECK[1][0], DECK[2][0]))
        within = np.any([(z.min(1) > low - 0.01) & (z.max(1) < high + 0.01) for low, high in bands], axis=0)
        self.report.near("14 faces of dark_gap within a window band", int((within & (self.names == "dark_gap")).sum()), 0, 0)
        self.report.at_least("14 faces of band_glass within the bands", int((within & (self.names == "band_glass")).sum()), 100)
        shown = {name: look.base(self.probe.hit((u, -30, 37.6), (0, 1, 0))) for name, u in (("post", 0.0), ("pane", 0.7))}
        self.report.at_most("14 posts of the bands, farthest channel from #6A6D6E at 0.75", float(farthest(shown["post"], rgb(POST))), 3)
        self.report.at_least("14 paint of a pane, L* darker than its posts", lightness(shown["post"]) - lightness(shown["pane"]), 12)

    def lit_part(self, look):
        """The part of the low glass that is lit, by its area."""
        p = self.model.corners
        low = np.flatnonzero(np.isin(self.names, ("dark_glass", "band_glass")) & (p[:, :, 2].min(1) > 4.9) & (p[:, :, 2].max(1) < 7.1))
        area = np.linalg.norm(np.cross(p[low, 1] - p[low, 0], p[low, 2] - p[low, 0]), axis=1)
        lit = [look.glow((p[t].mean(0), self.names[t], t)).max() > 0.05 for t in low]
        return float(area[lit].sum() / area.sum())

    def shaft_light(self, look):
        """Heights and light of the corners of the shaft, read through the second set of texture coordinates."""
        part = next(p for m in self.model.json["meshes"] for p in m["primitives"] if self.model.materials[p["material"]]["name"] == "shaft_concrete")
        named = part["attributes"]
        height, place = self.model.accessor(named["POSITION"])[:, 1], self.model.accessor(named["TEXCOORD_1"])
        made = self.model.materials[part["material"]]
        picture = look.pictures[self.model.json["textures"][made["emissiveTexture"]["index"]]["source"]]
        rows, columns = ((1 - place[:, 1]) * SHEET[1]).astype(int), (place[:, 0] * SHEET[0]).astype(int)
        found, on = picture[np.minimum(rows, SHEET[1] - 1), columns], height > SHAFT[0][0] - 0.01
        self.report.near("12 light of the concrete under the hat", float(found[~on].max()), 0, 0)
        return height[on], found[on]


# Level faces hidden within 0.6 m behind an outer wall that stay: material, and between which heights.
LEVELS_LEFT = (("low_roof", 10.99, 11.01),)  # the hat's top behind its floodlights, which are only 0.3 m deep


def measure_tower(path, out):
    model, report = glb.Glb(path), measure.Report()
    measure.standard(report, model, 60_000, megabytes=3, side=2048, images=5, materials=11)
    report.near("1 materials", len(model.materials), 11, 0)
    gates = Gates(model, report)
    for check in (gates.box, gates.shaft, gates.galleries, gates.head, gates.roofs, gates.photo, gates.night, gates.colours):
        check()
    measure.hidden_levels(report, model, LEVELS_LEFT)
    report.write(out)
    return report
