"""KJFK TWA Flight Center: the gates for paints, pictures, light at night and the sign, on the finished GLB.

Like flight_center_checks, which calls it, it reads the file alone. What a place looks like is read there: a ray finds the face, and the face
its tone and its place on the picture. "brief" is docs/modelling/briefs/kjfk-flight-center.md.
"""

import zlib

import numpy as np
from common import measure, textures
from kjfk import flight_center_glass as glass
from kjfk import flight_center_pictures as pictures
from kjfk import flight_center_piers as piers
from kjfk import flight_center_skin as skin
from kjfk import flight_center_tubes as tubes
from kjfk import flight_center_wings as wings

HALVES = (1, "north"), (-1, "south")
# Paint, roughness and reflection (brief): one strength, or the skylight's factor and colour. Those with a picture have a white paint, and the
# plaster's is judged with its tile.
WANTED = {
    "shell_white": ("#E6E3DC", 0.88, 1), "plaster": (None, 0.85, 1), "lit_plaster": ("#DAD6CB", 0.85, 1), "green_glass": ("#FFFFFF", 0.12, 5.5),
    "skylight": ("#FFFFFF", 0.50, (0.2, (5.0, 4.5, 4.0))), "frame_dark": ("#2A2C2E", 0.85, 1), "cove_door": ("#FFFFFF", 0.55, 1),
    "sign_red": ("#C23A48", 0.60, 1), "pale_steel": ("#B9BDBF", 0.60, 1),
}  # fmt: skip
SKY_PAINTS, PANE = ("#3A3935", "#504F4B"), "#454543"  # the skylight's glass and crossbar, and the doors' panes (brief)
GLOWING = {"lit_plaster", "green_glass", "skylight", "cove_door", "sign_red"}
STEP = 0.005  # metres between the places at which a bar is looked for
UNLIT = 0.01  # a level under this is none
BAR_EDGE = 0.04  # metres beside a bar over which its edge is soft
BESIDE_PIER = 0.4  # metres from a pier, seen from above, within which a shell's underside gives next to no light


def _unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def _level(look, found):
    """How strong the light at a place is: its strongest channel."""
    return float(np.max(look.glow(found))) if found else -1.0


def _tone(look, found):
    """The tone a place has from its corners' colours alone."""
    return float(np.mean(look._at(found[2], found[0], None)[0])) if found else -1.0


# ---------------------------------------------------------------- materials and the plaster tile
def _reflects_wrong(reflected, wanted):
    """How far a material's reflection lies from the brief's."""
    factor, colour = reflected.get("specularFactor", 1), np.array(reflected.get("specularColorFactor", (1, 1, 1)))
    if isinstance(wanted, tuple):
        return max(abs(factor - wanted[0]), np.abs(colour - wanted[1]).max())
    return abs(factor * colour.max() - wanted)


def _wrong(made):
    """Whether a material differs from the brief's paint, roughness, metal or reflection."""
    paint, rough, shine = WANTED.get(made["name"], ("#000000", -1, -1))
    body, reflected = made["pbrMetallicRoughness"], made.get("extensions", {}).get("KHR_materials_specular", {})
    off = [abs(body.get("roughnessFactor", 1) - rough), abs(body.get("metallicFactor", 1))]
    off.append(_reflects_wrong(reflected, shine))
    if paint:
        off.append(np.abs(textures.to_srgb(np.array(body.get("baseColorFactor", (1, 1, 1, 1))[:3])) - textures.rgb(paint)).max())
    return max(off) > 0.01


def measure_paints(report, model, look):
    wrong = [m["name"] for m in model.materials if _wrong(m)]
    report.at_most(f"paints that differ from the brief's table {wrong}", len(wrong) + len(set(WANTED) ^ {m["name"] for m in model.materials}), 0)
    lit = [m["name"] for m in model.materials if max(m.get("emissiveFactor", (0, 0, 0))) > 0]
    report.at_most(f"paints that glow but should not, or the other way round {sorted(set(lit) ^ GLOWING)}", len(set(lit) ^ GLOWING), 0)
    made = model.materials[model.material_named("plaster")]["pbrMetallicRoughness"]
    tile = look.pictures[model.json["textures"][made["baseColorTexture"]["index"]]["source"]]
    light = [measure.lightness(tile[y, x] * made["baseColorFactor"][:3]) for y in range(0, len(tile), 8) for x in range(0, len(tile), 8)]
    report.near("plaster tile: L* from its darkest to its lightest place", max(light) - min(light), 3.0, 0.5)
    report.at_most("plaster tile: its colour's farthest channel from grey, of 255", float(np.ptp(textures.to_srgb(tile), axis=2).max() * 255), 1.01)
    mean = tile.mean((0, 1)) * made["baseColorFactor"][:3]
    report.at_most("plaster: mean colour from the brief's paint, farthest channel of 255", measure.farthest(mean, textures.rgb("#DAD6CB")), 2)


def measure_lay(report, model, parts):
    """How the tile lies: 8 m a side on all that stands above the ground, and twice round a tube."""
    mine = (model.material == model.material_named("plaster")) & (model.corners[..., 2].min(1) > 0.0)
    p, uv = model.corners[mine], model.uvs[mine]
    area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
    one, two = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
    side = np.sqrt(area / np.maximum(np.abs(one[:, 0] * two[:, 1] - one[:, 1] * two[:, 0]), 1e-9))
    report.near("plaster tile: metres a side, half of the area", float(np.median(np.repeat(side, np.ceil(area * 20).astype(int)))), 8.0, 0.4)
    report.at_most("plaster tile: share of the area on which it is drawn out over twice", float(area[side > 16].sum() / area.sum()), 0.05)
    for tube in tubes.TUBES:
        line = tubes.Line(tube)
        wide = [q["triangles"] for q in parts if np.ptp((model.corners[q["triangles"]].reshape(-1, 3)[:, :2] - line.start) @ line.way) > 40]
        here = [t for t in wide if np.abs((model.corners[t].reshape(-1, 3)[:, :2] - line.start) @ line.left).max() < 4]
        places = [model.uvs[t][model.material[t] == model.material_named("plaster")][..., 1] for t in here]
        report.near(f"{tube.name}: tiles on the way round it", float(np.ptp(places[0])) if places else 0.0, 2.0, 0.01)


# ---------------------------------------------------------------- windows
def _alpha(model):
    """The alpha of the glass sheet's colour, rows from the top down: the share of its reflection a place keeps."""
    made = model.materials[model.material_named("green_glass")]
    texture = made["extensions"]["KHR_materials_specular"].get("specularTexture")
    if texture is None:
        return np.ones((1, 1))
    data, at, packed = bytes(model._view(model.json["images"][model.json["textures"][texture["index"]]["source"]]["bufferView"])), 8, b""
    while at < len(data):
        size, kind = int.from_bytes(data[at : at + 4], "big"), data[at + 4 : at + 8]
        packed += data[at + 8 : at + 8 + size] if kind == b"IDAT" else b""
        at += size + 12
    return np.frombuffer(zlib.decompress(packed), np.uint8).reshape(pictures.SIZE, -1)[:, 4::4] / 255


def _up_window(report, name, look, probe, shine, rays, bars):
    """Follows the middle of a pane from its foot to its head and finds its bars. rays gives eye and direction for a height, or None."""
    seen = []
    for h in np.arange(0.5, 15.5, STEP):
        ray = rays(h)
        found = ray and probe.hit(*ray, 6.0)
        if found and found[1] == glass.GLASS:
            uv = np.linalg.lstsq(np.column_stack(probe.glb.corners[found[2]]), found[0], rcond=None)[0] @ probe.glb.uvs[found[2]]
            row, column = (min(int(c % 1 * n), n - 1) for c, n in zip(uv[::-1], shine.shape))
            seen.append((found[0][2], _level(look, found), shine[row, column]))
    seen = np.array(seen) if seen else np.zeros((1, 3))
    dark = seen[seen[:, 1] < UNLIT, 0]
    drawn = np.split(dark, np.flatnonzero(np.diff(dark) > 0.1) + 1) if len(dark) else []
    wanted = [b for b in bars if seen[0, 0] + 0.1 < b < seen[-1, 0] - 0.1]
    off = max((abs(d.mean() - b) for d, b in zip(drawn, wanted)), default=99.0) if len(drawn) == len(wanted) else 99.0
    report.at_most(f"{name}: its {len(wanted)} level bars, farthest from the brief's heights", float(off), 0.03)
    report.near(f"{name}: how high a bar is", float(np.mean([np.ptp(d) + STEP for d in drawn])) if drawn else 0.0, pictures.BAR, 0.02)
    clear = np.array([np.abs(dark - h).min(initial=9.0) > BAR_EDGE for h in seen[:, 0]])
    report.at_most(f"{name}: reflection left on its bars", float(seen[seen[:, 1] < UNLIT, 2].max(initial=0.0) if drawn else 1.0), 0.3)
    report.at_least(f"{name}: reflection of its glass", float(seen[clear, 2].min(initial=1.0)), 0.95)
    return seen[clear]


def _side_rays(lines, number, way, side):
    """Level rays at the middle of one pane of a side window from half a metre off."""
    a, b = lines[number], lines[number + 1]

    def at(h):
        if not max(a.low[2], b.low[2]) < h < min(a.high[2], b.high[2]):
            return None
        place = sum(line.low + (h - line.low[2]) / (line.high[2] - line.low[2]) * (line.high - line.low) for line in (a, b)) / 2
        return (place + 0.5 * way) * [1, side, 1], -way * [1, side, 1]

    return at


def measure_windows(report, look, probe):
    shine, roof = _alpha(probe.glb), piers.Shells(skin.Roof())
    halves = {
        "rear half": (glass.side_lines(roof, glass.REAR_HALF), _unit(np.array([0.3, 1.0, 0]))),
        "front half": (glass.side_lines(roof, glass.FRONT_HALF), _unit(np.array([-1.0, 0.3, 0]))),
    }
    side_bars, front_bars = (heights for _, _, heights in pictures.BARS)
    for side, half in HALVES:
        for name, (lines, way) in halves.items():
            seen = _up_window(report, f"side window, {name}, {half}", look, probe, shine, _side_rays(lines, 3, way, side), side_bars)
            for h, wanted in ((5.0, 0.545), (12.0, 0.443)):
                level = float(seen[np.abs(seen[:, 0] - h).argmin(), 1]) if len(seen) else 0.0
                report.near(f"side window, {name}, {half}: light at h {h:g}", level, wanted, 0.04)
            levels = [_level(look, probe.hit(*_side_rays(lines, k, way, side)(6.0), 2.0)) for k in range(1, len(lines) - 3)]
            report.at_least(f"side window, {name}, {half}: darkest pane at h 6 over the brightest", min(levels) / max(levels), 0.9)
        seen = _up_window(report, f"rear window, {half}", look, probe, shine, lambda h, s=side: ((28.0, s * 0.9, h), (-1, 0, 0)), side_bars)
        report.near(f"rear window, {half}: light at its foot", float(seen[0, 1]) if len(seen) else 0.0, 0.55, 0.05)
        seen = _up_window(
            report, f"front window, {half}", look, probe, shine, lambda h, s=side: ((-27.5, s * 1.2, h), (1, 0, 0)) if h < 8 else None, front_bars
        )
        report.near(f"front window, {half}: light, least", float(seen[:, 1].min()) if len(seen) else 0.0, 0.50, 0.03)
        report.near(f"front window, {half}: light, most", float(seen[:, 1].max()) if len(seen) else 0.0, 0.50, 0.03)
        found = probe.hit((-45.0, side * 14.2, 6.1), (1, 0, 0))
        report.near(f"front hole, {half}: light of the glass over the panes", _level(look, found), 0.50, 0.03)


def _colour_off(look, found, wanted):
    """How far the picture's colour at a place, without its tone, lies from the brief's: the farthest channel of 255."""
    return measure.farthest(look.base(found) / _tone(look, found), textures.rgb(wanted)) if found else 255.0


def measure_skylights(report, look, probe):
    for name, table, upto in (("front", skin.FRONT_SLOT, 26), ("rear", skin.REAR_SLOT, 26)):
        slot = skin.Slot(table, (0, -1))
        for side, half in HALVES:
            at = np.arange(5.0, upto, STEP)
            found = [probe.hit((*(slot.at(s) * [1, side]), 40.0), (0, 0, -1)) for s in at]
            level = np.array([_level(look, f) for f in found])
            bars = at[level < UNLIT]
            middles = [b.mean() for b in np.split(bars, np.flatnonzero(np.diff(bars) > 0.1) + 1)] if len(bars) else [0.0, 99.0]
            report.near(f"{name} slot, {half}: light of its glass", float(np.median(level)), 0.10, 0.01)
            for which, place, paint in (("glass", middles[1] + 0.6, SKY_PAINTS[0]), ("crossbar", middles[1], SKY_PAINTS[1])):
                off = _colour_off(look, found[np.abs(at - place).argmin()], paint)
                report.at_most(f"{name} slot, {half}: colour of its {which}, farthest channel of 255 from the brief's", float(off), 2)
            for which, gap in (("least", np.diff(middles).min()), ("most", np.diff(middles).max())):
                report.near(f"{name} slot, {half}: metres from bar to bar, {which}", float(gap), 1.2, 0.03)


# ---------------------------------------------------------------- hollow walls, doors, undersides
class Bay:
    """Rays at the wing's section: places by v of the canopy's edge, metres in from it and height."""

    def __init__(self, look, probe, side):
        self.look, self.probe, self.side, self.edge = look, probe, side, wings.Edge()
        self.v = self.edge.place(self.edge.at, wings.UNDER[-1][0], 1.0)[:, 1]

    def at(self, v, d, h, shift=0.0):
        along = float(np.interp(-v, -self.v, self.edge.at))
        way = self.edge.frame(np.array([along]))[1][0]
        return (self.edge.place(along, d, h)[0] + [*(shift * way), 0]) * [1, self.side, 1]

    def wall(self, v, h, shift=0.0):
        eye, target = self.at(v, 1.0, h, shift), self.at(v, 6.0, h, shift)
        return self.probe.hit(eye, target - eye, 8.0)

    def soffit(self, v):
        return self.probe.hit(self.at(v, 2.85, 1.0), (0, 0, 1), 5.0)


def measure_hollow(report, look, probe):
    for side, half in HALVES:
        bay, doors = Bay(look, probe, side), wings.DOORS
        between, beside = (doors[1] + doors[2]) / 2, doors[2] + 1.9
        for name, found, wanted in (
            ("soffit between two doors", bay.soffit(between), 0.60),
            ("foot of the wall between two doors", bay.wall(between, 0.3), 0.45),
            ("foot of the wall beside a door", bay.wall(beside, 0.3), 0.55),
            ("soffit beside the fin", bay.soffit(71.0), 0.35),
        ):
            report.near(
                f"hollow wall, {half}: light of the {name}", _level(look, found) if found and found[1] == "lit_plaster" else -1.0, wanted, 0.03
            )
        report.near(f"hollow wall, {half}: tone at its deepest", _tone(look, bay.wall(between, 1.4)), 0.75, 0.05)
        # The line is not two pixels wide, so its light is never quite out.
        for name, shift, wanted, most in (("glass", 0.5, 0.70, 0.03), ("frame", 0.065, 0.35, 0.03), ("line between its leaves", 0.0, 0.0, 0.08)):
            levels = [_level(look, bay.wall(v, 1.2, shift)) for v in doors]
            report.near(f"doors, {half}: light of the {name}, farthest off", max(levels, key=lambda x, w=wanted: abs(x - w)), wanted, most)
        off = max(_colour_off(look, bay.wall(v, 1.2, 0.5), PANE) for v in doors)
        report.at_most(f"doors, {half}: colour of the panes, farthest channel of 255 from the brief's", float(off), 2)


def measure_undersides(report, look, probe):
    for side, half in HALVES:
        for name, place, wanted in (("at the front window's head", (-26.8, 0.8), 0.054), ("seven metres outside it", (-33.5, 0.8), 0.0)):
            found = probe.hit((place[0], side * place[1], 5.0), (0, 0, 1))
            level = _level(look, found) if found and found[1] == "lit_plaster" else -1.0
            report.near(f"shells' underside, {half}: light {name}", level, wanted, 0.015)


def measure_dark(report, look, probe):
    """Nothing of the shells' tops, roofs, tubes, columns, piers and fins glows."""
    line = tubes.Line(tubes.SOUTH)
    u, v, _ = line.at(20, 0, 0)
    places = {
        "shell top": ((-12, 31, 40), (0, 0, -1)), "wing roof": ((-20, -55, 40), (0, 0, -1)), "tube": ((u, v, 40), (0, 0, -1)),
        "front pier": ((-45, 14.3, 1.2), (1, 0, 0)), "rear pier": ((40, 25.2, 2.2), (-1, 0, 0)), "rear wall": ((60, 0.5, 1.0), (-1, 0, 0)),
        "fin": ((-50, 90, 3), (0, -1, 0)),
    }  # fmt: skip
    lit = [name for name, ray in places.items() if _level(look, probe.hit(*ray)) != 0]
    report.at_most(f"parts that glow though the brief keeps them dark {lit}", len(lit), 0)


# ---------------------------------------------------------------- tones
def measure_tones(report, look, probe):
    for tube in tubes.TUBES:
        u, v, _ = tubes.Line(tube).at(20.3, 0.1, 0)
        report.near(f"{tube.name}: its tone beside the piers'", _tone(look, probe.hit((u, v, 40), (0, 0, -1))), 0.93, 0.01)
    light = lambda u, v: measure.lightness(look.base(probe.hit((u, v, 40.0), (0, 0, -1))))
    for side, half in HALVES:
        bay = Bay(look, probe, side)
        canopy = light(*bay.at(39.0, 3.0, 9)[:2])
        report.near(f"canopy, {half}: L* of its paint", canopy, 90.3, 0.5)
        roof = [canopy - light(*bay.at(v, d, 9)[:2]) for v in np.arange(50, 66, 1.5) for d in np.arange(8, 15, 1.0)]
        report.near(f"wing roof, {half}: L* under the canopy, least", min(roof), 3.0, 0.5)
        report.near(f"wing roof, {half}: L* under the canopy, most", max(roof), 5.0, 0.6)


def measure_joint_tones(report, model, look):
    """Darker in the front piers' holes and where piers and shells meet, where the undersides keep dark at night too. Each half is judged alone."""
    corners, tone = model.corners.reshape(-1, 3), model.colours.reshape(-1, 3).mean(1)
    paint, half_of = np.repeat(model.material, 3), np.sign(corners[:, 1])
    plaster, under = (paint == model.material_named(name) for name in ("plaster", "lit_plaster"))
    north = corners * [1, 0, 1] + np.abs(corners * [0, 1, 0])
    u, v, h = north.T
    hole = plaster & (u < -25) & (np.abs(v - 14.2) < 2.4) & (h > 2.6) & (h < 6)
    roof = piers.Shells(skin.Roof())
    near = np.flatnonzero((plaster | under) & (h > 5) & (((u < -24) & (v < 24)) | ((u > 4) & (v > 24) & (v < 38))))
    near = near[(roof.gap(north[near]) < -0.2) & (np.abs(roof.under(north[near]) - h[near] - 0.1) < 0.12)]
    for side, half in HALVES:
        report.near(f"front pier's hole, {half}: darkest tone", float(tone[hole & (half_of == side)].min(initial=1.0)), 0.75, 0.04)
        here = near[half_of[near] == side]
        pier, shell = here[plaster[here]], here[under[here]]
        clear = pier[(u[pier] < -24) & (np.abs(v[pier] - 14.2) > 3.5)]  # clear of the hole's own tone
        report.near(f"piers where they meet a shell, {half}: darkest tone", float(tone[clear].min(initial=1.0)), 0.85, 0.02)
        report.near(f"shells where they meet a pier, {half}: darkest tone", float(tone[shell].min(initial=1.0)), 0.85, 0.02)
        seen = shell[(v[shell] < 14) & (u[shell] < piers.front_u(v[shell], h[shell]) - 0.1)]  # before the front window
        beside = [i for i in seen if np.linalg.norm(corners[clear, :2] - corners[i, :2], axis=1).min(initial=9.0) < BESIDE_PIER]
        levels = [_level(look, (corners[i], None, i // 3)) for i in beside]
        report.at_most(f"shells' underside beside the front pier, {half}: strongest light", max(levels, default=1.0), 0.02)


# ---------------------------------------------------------------- the sign
def measure_sign(report, model, look, probe, parts):
    red, steel = (model.material_named(name) for name in ("sign_red", "pale_steel"))
    letters = [model.corners[q["triangles"]].reshape(-1, 3) for q in parts if (model.material[q["triangles"]] == red).any()]
    letters.sort(key=lambda p: p[:, 1].min())
    report.near("sign: letters", len(letters), 3, 0)
    every = np.vstack(letters) if letters else np.zeros((1, 3))
    report.near(
        "sign: height of a letter, farthest from",
        max((float(np.ptp(p[:, 2])) for p in letters), key=lambda x: abs(x - 1.45), default=0.0),
        1.45,
        0.01,
    )
    report.near("sign: its width over all", float(np.ptp(every[:, 1])), 5.0, 0.02)
    report.near("sign: its foot", float(every[:, 2].min()), 11.15, 0.02)
    report.near("sign: its face", float(every[:, 0].max()), 26.6, 0.01)
    seen = lambda v, h: (f := probe.hit((60.0, v, h), (-1, 0, 0))) is not None and f[1] == "sign_red"
    runs = lambda low, high, h: [STEP * len(r) for r in _runs([seen(v, h) for v in np.arange(low, high, STEP)])]
    for name, at, wanted in (("T, at its head", (-2.6, -1.1, 12.45), [1.30]), ("T, at its foot", (-2.6, -1.1, 11.3), [0.30]),
                             ("A, at its foot", (1.1, 2.6, 11.2), [0.33, 0.33]),
                             ("W, at its head", (-1.05, 1.05, 12.55), [0.31, 0.30, 0.31])):  # fmt: skip
        found = runs(*at)
        off = max(abs(a - b) for a, b in zip(found, wanted)) if len(found) == len(wanted) else 99.0
        report.at_most(f"sign, {name}: width of its {len(wanted)} strokes, left to right, farthest off", off, 0.03)
    way = _unit(np.cross(model.corners[:, 1] - model.corners[:, 0], model.corners[:, 2] - model.corners[:, 0]))
    report.at_most("sign: red faces that do not look to the apron", int((way[model.material == red][:, 0] < 0.999).sum()), 0)
    upright = sum(int(((np.abs(_normals(p)) > 0.999).any(1)).all()) for p in letters)
    report.near("sign: letters without a slanted edge", upright, 1, 0)
    sizes = [np.ptp(model.corners[q["triangles"]].reshape(-1, 3), axis=0) for q in parts if (model.material[q["triangles"]] == steel).all()]
    report.near("sign: posts", sum(s[2] > 1 and max(s[:2]) < 0.1 for s in sizes), 4, 0)
    report.near("sign: rails", sum(s[1] > 4 and s[2] < 0.1 for s in sizes), 2, 0)
    found = probe.hit((60.0, -1.85, 11.6), (-1, 0, 0))
    off = np.abs(look.glow(found) - pictures.LETTERS_GLOW).max() if found else 9.0
    report.at_most("sign: its light from the brief's (0.60, 0.03, 0.04)", float(off), 0.005)


def _normals(points):
    p = points.reshape(-1, 3, 3)
    return _unit(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]))


def _runs(seen):
    """The unbroken runs of places that are seen."""
    at = np.flatnonzero(seen)
    return np.split(at, np.flatnonzero(np.diff(at) > 1) + 1) if len(at) else []


def measure_look(report, model, probe, parts):
    look = measure.Look(model)
    measure_paints(report, model, look)
    measure_lay(report, model, parts)
    measure_windows(report, look, probe)
    measure_skylights(report, look, probe)
    measure_hollow(report, look, probe)
    measure_undersides(report, look, probe)
    measure_dark(report, look, probe)
    measure_tones(report, look, probe)
    measure_joint_tones(report, model, look)
    measure_sign(report, model, look, probe, parts)
