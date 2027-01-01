"""KJFK Constellation: the gates for paints, the sheet, the windows, and light at night, on the finished GLB.

Like constellation_checks, which calls it, it reads the file alone. The numbers compared with are written out here from
docs/modelling/briefs/kjfk-constellation.md, "brief".
"""

import tempfile
from collections import defaultdict
from pathlib import Path

import bpy
import numpy as np
from common import measure, textures
from common.mesh import ground_shade

NOSE = 15.2
# Paint, roughness, metallic, reflection (brief). Metal and glass have a white paint and their colour on the sheet.
WANTED = {
    "bare_metal": (None, 0.70, 1.0, 1.0), "metal_top": (None, 0.88, 1.0, 1.0), "black_rubber": ("#2D3034", 0.85, 0.0, 1.0),
    "aircraft_glass": (None, 0.12, 0.0, 2.0), "blade_grey": ("#8F9498", 0.60, 0.0, 1.0), "pale_part": ("#C3C5C6", 0.70, 0.0, 1.0),
}  # fmt: skip
METAL = "#D0CABF"
LIT = {"bare_metal": 0.066, "metal_top": 0.066}  # what gives light at night, and how much on each of the three channels
FIN_BLACK, FIN_BLACK_RUN = (3.405, 7.18), 0.45  # h between which a fin's front edge is black, and the height in which it runs out at each end
WINDOWS = {  # s, and h of the middle: 0.35 over the body's
    5.25: 4.27, 6.05: 4.30, 6.85: 4.32, 7.7: 4.32, 8.65: 4.31, 11: 4.28, 11.85: 4.26, 12.75: 4.23, 13.6: 4.20,
    14.75: 4.15, 15.75: 4.10, 16.5: 4.07, 17.9: 4.00, 18.95: 3.96, 20.15: 3.90, 23.5: 3.77, 24.6: 3.77,
}  # fmt: skip
NO_PORT = 7.7  # up to here the port side has none
GLASS_ROWS = 200 / 1024  # the part of the sheet, from below, that holds the glass and its edge


def channels(made):
    """A material's paint, roughness, metal and reflection as the file has them."""
    body, shine = made["pbrMetallicRoughness"], made.get("extensions", {}).get("KHR_materials_specular", {})
    reflected = shine.get("specularFactor", 1) * max(shine.get("specularColorFactor", (1,)))
    return body.get("baseColorFactor", (1, 1, 1, 1))[:3], body.get("roughnessFactor", 1), body.get("metallicFactor", 1), reflected


def measure_paints(report, model):
    names = [m["name"] for m in model.materials]
    report.at_most(f"materials that are not the brief's {sorted(set(names) ^ set(WANTED))}", len(set(names) ^ set(WANTED)), 0)
    for made in model.materials:
        if made["name"] not in WANTED:
            continue
        paint, *wanted = WANTED[made["name"]]
        colour, *found = channels(made)
        report.at_most(f"{made['name']}: farthest from its roughness, metal and reflection", max(abs(a - b) for a, b in zip(found, wanted)), 0.01)
        report.at_most(
            f"{made['name']}: farthest channel from its paint, of 255", measure.farthest(np.array(colour), textures.rgb(paint or "#FFFFFF")), 1
        )
    along = model.materials[model.material_named("aircraft_glass")]["extensions"]["KHR_materials_specular"]
    report.near("aircraft_glass: share of its reflection that it keeps when one looks along it", along.get("specularFactor", 1), 0.3, 0.01)
    report.near("aircraft_glass: has the mask that dulls its bars", int("specularTexture" in along), 1, 0)


def measure_light(report, model):
    """Light at night comes from the two metals, evenly and without a picture, and from nothing else."""
    lit = {m["name"] for m in model.materials if "emissiveTexture" in m or any(m.get("emissiveFactor", ()))}
    report.near(f"materials that give light at night: not the brief's two {sorted(lit ^ set(LIT))}", len(lit ^ set(LIT)), 0, 0)
    for name, level in LIT.items():
        made = model.materials[model.material_named(name)]
        report.near(f"{name}: has a picture of its light", int("emissiveTexture" in made), 0, 0)
        strong = made.get("extensions", {}).get("KHR_materials_emissive_strength", {}).get("emissiveStrength", 1)
        for channel, value in zip(("red", "green", "blue"), made.get("emissiveFactor", (0, 0, 0))):
            report.near(f"{name}: light it gives, {channel}", value * strong, level, 0.0005)


def lab(linear):
    """CIE L*, a* and b* of linear colours."""
    xyz = np.asarray(linear) @ np.array([[0.4124, 0.2126, 0.0193], [0.3576, 0.7152, 0.1192], [0.1805, 0.0722, 0.9505]]) / (0.9505, 1.0, 1.089)
    f = np.where(xyz > 0.008856, np.cbrt(xyz), 7.787 * xyz + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], axis=-1)


def picture(model, name, slot):
    made = model.materials[model.material_named(name)]["pbrMetallicRoughness"]
    return model.picture(model.json["textures"][made[slot]["index"]]["source"])


def measure_sheet(report, model):
    """The metal is plain all over the sheet, which no letter, number or stripe would leave it, and nothing anywhere is red."""
    base = picture(model, "bare_metal", "baseColorTexture")
    split = round(GLASS_ROWS * len(base))
    metal, paint = lab(textures.to_linear(base[split:])), lab(textures.to_linear(textures.rgb(METAL)))
    report.at_most("sheet: metal farthest from the brief's paint, L*", np.abs(metal[..., 0] - paint[0]).max(), 1.0)
    report.at_most("sheet: metal farthest from the brief's paint, a* and b*", np.abs(metal[..., 1:] - paint[1:]).max(), 1.0)
    colours = [textures.to_linear(base), *(np.array(channels(m)[0]) for m in model.materials)]
    report.at_most("the reddest colour anywhere, as a*", max(float(lab(c)[..., 1].max()) for c in colours), 3)


def measure_colours(report, model):
    """The corners' colours only shade the foot of what stands on the apron: grey, and no darker than ground_shade has it at that height."""
    colour = model.colours.reshape(-1, 3)
    low = np.array([ground_shade(h) for h in model.corners.reshape(-1, 3)[:, 2]])
    report.near("corners whose colour is not grey", int((np.ptp(colour, axis=1) > 0.005).sum()), 0, 0)
    off = (colour[:, 0] < low - 0.01) | (colour[:, 0] > 1.005)
    report.near("corners darker than ground_shade gives at their height, or lighter than white", int(off.sum()), 0, 0)


# ================================================================ the glass on the sheet, pane by pane
def sheet_with_alpha(model):
    """The glass's sheet with its alpha, rows from the bottom up; Glb.picture leaves the alpha out."""
    made = model.materials[model.material_named("aircraft_glass")]["pbrMetallicRoughness"]
    image = model.json["images"][model.json["textures"][made["baseColorTexture"]["index"]]["source"]]
    view = model.json["bufferViews"][image["bufferView"]]
    start = view.get("byteOffset", 0)
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "sheet.png"
        path.write_bytes(model.binary[start : start + view["byteLength"]])
        loaded = bpy.data.images.load(str(path))
        wide, high = loaded.size
        pixels = np.empty(wide * high * loaded.channels, "f")
        loaded.pixels.foreach_get(pixels)
        shape = (high, wide, loaded.channels)
        bpy.data.images.remove(loaded)
    pixels = pixels.reshape(shape)
    return pixels if shape[2] == 4 else np.dstack([pixels, np.ones(shape[:2])])


def shown(uvs, size):
    """Where corners lie on the sheet, in pixels from the left and from below, and the box round them in whole pixels."""
    at = np.column_stack([uvs[:, 0], 1 - uvs[:, 1]]) * size
    return at, np.round([*at.min(0), *at.max(0)]).astype(int)


def pane_metres(points, at, box):
    """Width and height of a pane: the means of its two edges that run across and of the two that run up."""
    found = []
    for run, side in ((0, 1), (1, 0)):
        lengths = []
        for edge in (box[side], box[side + 2]):
            on = np.flatnonzero(np.abs(at[:, side] - edge) < 1.0)
            ends = [on[at[on, run].argmin()], on[at[on, run].argmax()]]
            lengths.append(np.linalg.norm(points[ends[0]] - points[ends[1]]))
        found.append(float(np.mean(lengths)))
    return found


def bar_from(strip, glass):
    """A strip of pixels from a pane's edge inward: how many pixels the bar on it covers, and how many of them it covers whole."""
    metal = textures.rgb(METAL)
    share = np.clip((strip[:, :3] - glass) @ (metal - glass) / np.dot(metal - glass, metal - glass), 0, 1)
    end = int(np.argmax(share < 0.15)) if (share < 0.15).any() else len(share)
    return float(share[:end].sum()), int((share[:end] > 0.98).sum())


def measure_pane(report, name, sheet, box, metres):
    """One cockpit pane: dark inside, and along each of its four edges half of a bar of 0.05 m in the metal's colour, with the mask over it."""
    cut = sheet[box[1] : box[3], box[0] : box[2]]
    high, wide = cut.shape[:2]
    inside = cut[high // 4 : -high // 4, wide // 4 : -wide // 4]
    report.at_most(f"{name}: lightest pixel inside, L*", lab(textures.to_linear(inside[..., :3]))[..., 0].max(), 25)
    report.at_least(f"{name}: least alpha inside", inside[..., 3].min(), 0.99)
    glass = cut[high // 2, wide // 2, :3]
    row, column = cut[high // 2], cut[:, wide // 2]
    for edge, strip, length in (("left", row, 0), ("right", row[::-1], 0), ("lower", column, 1), ("upper", column[::-1], 1)):
        covered, whole = bar_from(strip[: len(strip) // 2], glass)
        report.near(f"{name}: width of the bar on its {edge} edge, m", covered * metres[length] / (wide, high)[length], 0.025, 0.004)
        bar = strip[: max(whole, 1)]
        off = np.abs(lab(textures.to_linear(bar[:, :3])) - lab(textures.to_linear(textures.rgb(METAL)))).max()
        report.at_most(f"{name}: bar on its {edge} edge, farthest from the metal's colour in Lab", off, 2.0)
        report.at_most(f"{name}: bar on its {edge} edge, farthest of its alpha from 0.10", np.abs(bar[:, 3] - 0.10).max(), 0.02)


def measure_glass(report, model):
    """What each pane of glass shows of the sheet."""
    sheet, mine = sheet_with_alpha(model), model.material == model.material_named("aircraft_glass")
    report.at_least("sheet: least alpha on the metal", sheet[round(GLASS_ROWS * len(sheet)) :, :, 3].min(), 0.99)
    corners, normals, uvs = model.corners[mine], model.normals[mine], model.uvs[mine]
    for which in patches(corners)[1]:
        p = corners[which].reshape(-1, 3)
        s, y = NOSE - (p[:, 0].max() + p[:, 0].min()) / 2, p[:, 1].mean()
        if s > 4.5:
            box = shown(uvs[which].reshape(-1, 2), len(sheet))[1]
            cut = sheet[box[1] : max(box[3], box[1] + 1), box[0] : max(box[2], box[0] + 1)]
            name = f"{'port' if y > 0 else 'starboard'} window at s {s:.2f}"
            report.at_most(f"{name}: lightest pixel it shows, L*", lab(textures.to_linear(cut[..., :3]))[..., 0].max(), 25)
            report.at_least(f"{name}: least alpha it shows", cut[..., 3].min(), 0.99)
            continue
        flat = normals[which][:, 0].round(2) + 0.0
        panes = [np.array(which)[(flat == n).all(1)] for n in np.unique(flat, axis=0)]
        for number, pane in enumerate(sorted(panes, key=lambda t: corners[t][:, :, 1].mean()), 1):
            points = corners[pane].reshape(-1, 3)
            at, box = shown(uvs[pane].reshape(-1, 2), len(sheet))
            measure_pane(report, f"cockpit pane {number} from starboard", sheet, box, pane_metres(points, at, box))


def measure_metals(report, model):
    """Which metal lies where: the matter one on the tops of wing and tail plane."""
    probe = measure.Probe(model)
    for name, start, way, wanted in (
        ("belly at s 21", (NOSE - 21, 0, 0.5), (0, 0, 1), "bare_metal"), ("side at s 21", (NOSE - 21.3, 3, 3.5), (0, -1, 0), "bare_metal"),
        ("crown at s 9", (NOSE - 9, 0, 9), (0, 0, -1), "bare_metal"), ("port wing's top", (NOSE - 15.5, 9, 9), (0, 0, -1), "metal_top"),
        ("starboard wing's top", (NOSE - 15.5, -9, 9), (0, 0, -1), "metal_top"),
        ("port wing's underside", (NOSE - 15.5, 9, 1), (0, 0, 1), "bare_metal"),
        ("tail plane's top, port", (NOSE - 33.3, 4, 9), (0, 0, -1), "metal_top"),
        ("tail plane's top, starboard", (NOSE - 33.3, -4, 9), (0, 0, -1), "metal_top"),
    ):  # fmt: skip
        hit = probe.hit(start, way)
        report.near(f"{name}: is {wanted}", int(hit is not None and hit[1] == wanted), 1, 0)


def measure_black(report, model):
    """Nose cone and the black front edges, each looked at squarely on its own side."""
    probe = measure.Probe(model)
    spots = [
        ("nose cone", (NOSE - 0.9, 3, 3.57), (0, -1, 0), "black_rubber"),
        ("behind the nose cone", (NOSE - 1.3, 3, 3.6), (0, -1, 0), "bare_metal"),
    ]
    for side, name in ((1, "port"), (-1, "starboard")):
        for y, h, paint in (
            (2.55, 3.10, "bare_metal"),
            (4.0, 3.21, "black_rubber"),
            (9.0, 3.56, "black_rubber"),
            (20.0, 4.30, "black_rubber"),
            (21.8, 4.44, "bare_metal"),
        ):
            spots.append((f"{name} wing's front edge at y {y:g}", (NOSE - 8, side * y, h), (-1, 0, 0), paint))
        spots.append((f"{name} tail plane's front edge", (NOSE - 29, side * 3.5, 4.35), (-1, 0, 0), "black_rubber"))
        spots.append((f"{name} fin's front edge", (NOSE - 29, side * 6.9, 6.0), (-1, 0, 0), "black_rubber"))
    for name, start, way, paint in [*spots, ("middle fin's front edge", (NOSE - 29, 0, 6.3), (-1, 0, 0), "black_rubber")]:
        hit = probe.hit(start, way)
        met = hit is not None and (hit[1] == paint or (paint == "bare_metal" and hit[1] == "metal_top"))
        report.near(f"{name}: is {paint}", int(met), 1, 0)


def measure_fin_ends(report, model, fronts):
    """The black front edge of each fin is half as deep halfway through its run-out, and gone beyond its end."""
    probe, (foot, top) = measure.Probe(model), FIN_BLACK
    for name, front in fronts.items():
        y, run = {"starboard fin": -9, "middle fin": 2, "port fin": 9}[name], FIN_BLACK_RUN / 2
        looks = [(top - run, "the top's end", 0.07, "black_rubber"), (top - run, "the top's end", 0.18, "bare_metal")]
        if name != "middle fin":  # its foot lies in the body
            looks += [(foot + run, "the foot's end", 0.07, "black_rubber"), (foot + run, "the foot's end", 0.18, "bare_metal")]
        looks += [(top + 0.04, "over the black", 0.04, "bare_metal"), (6.0, "its middle", 0.20, "black_rubber")]
        for h, where, back, paint in looks:
            hit = probe.hit((front(h) - back, y, h), (0, -np.sign(y), 0))
            report.near(f"{name}, {where}: {paint} {back:g} m behind its front", int(hit is not None and hit[1] == paint), 1, 0)


def patches(corners):
    """The separate patches among triangles that share corners: the triangles of each."""
    ids = np.unique(np.round(corners.reshape(-1, 3), 3), axis=0, return_inverse=True)[1].reshape(-1, 3)
    root = np.arange(ids.max(initial=-1) + 1)
    for _ in range(len(root)):
        low, before = root[ids].min(axis=1, keepdims=True), root.copy()
        np.minimum.at(root, ids, np.broadcast_to(low, ids.shape))
        if (root == before).all():
            break
    found = defaultdict(list)
    for t, (a, *_) in enumerate(ids):
        found[root[a]].append(t)
    return [corners[t] for t in found.values()], list(found.values())


def measure_windows(report, model):
    mine, probe = model.material == model.material_named("aircraft_glass"), measure.Probe(model)
    found, which = patches(model.corners[mine])
    middles = [((p.min((0, 1)) + p.max((0, 1))) / 2, np.ptp(p.reshape(-1, 3), axis=0)) for p in found]
    cabin = [(m, size) for m, size in middles if NOSE - m[0] > 4.5]
    for side, name, count in ((1, "port", 13), (-1, "starboard", 17)):
        report.near(f"{name} cabin windows: how many", sum(m[1] * side > 0 for m, _ in cabin), count, 0)
        for s, h in ((s, h) for s, h in WINDOWS.items() if side < 0 or s > NO_PORT):
            off = [(abs(NOSE - m[0] - s) + abs(m[2] - h), size) for m, size in cabin if m[1] * side > 0]
            best = min(off, key=lambda o: o[0], default=(99.0, np.zeros(3)))
            report.at_most(f"{name} window at s {s:g}: metres from its place", best[0], 0.05)
            report.near(f"{name} window at s {s:g}: length", best[1][0], 0.40, 0.01)
            report.near(f"{name} window at s {s:g}: height", best[1][2], 0.48, 0.02)
            foot = probe.hit((NOSE - s, side * 2.6, h - 0.24 + 0.02), (0, -side, 0))
            clear = foot is not None and foot[1] == "aircraft_glass"
            report.near(f"{name} window at s {s:g}: its foot is clear of the wing's fillet", int(clear), 1, 0)
    screen = [t for m, t in zip(middles, which) if NOSE - m[0][0] < 4.5]
    report.near("cockpit: bands of glass", len(screen), 1, 0)
    if screen:
        measure_cockpit(report, model.corners[mine][screen[0]], model.normals[mine][screen[0]])


def measure_cockpit(report, corners, normals):
    """Seven flat panes, each with one direction of its own."""
    report.near("cockpit: flat panes", len(np.unique(normals.reshape(-1, 3).round(2) + 0.0, axis=0)), 7, 0)
    p = corners.reshape(-1, 3)
    report.near("cockpit: s of its front", NOSE - p[:, 0].max(), 2.7, 0.03)
    report.near("cockpit: s of its rear", NOSE - p[:, 0].min(), 3.9, 0.03)
    for side, name in ((1, "port"), (-1, "starboard")):
        rear = p[(NOSE - p[:, 0] > 3.89) & (p[:, 1] * side > 0)]
        report.near(f"cockpit: height of the {name} side pane at its rear", np.ptp(rear[:, 2]) if len(rear) else 0.0, 0.45, 0.02)


def measure_look(report, model):
    measure_paints(report, model)
    measure_light(report, model)
    measure_sheet(report, model)
    measure_colours(report, model)
    measure_glass(report, model)
    measure_metals(report, model)
    measure_black(report, model)
    measure_windows(report, model)
