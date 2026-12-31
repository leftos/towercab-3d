"""KIAD old control tower: its images, of which every pixel is computed, and its materials.

shaft_concrete alone uses a tile that wraps both ways. Every other material but low_roof and obstruction_light reads one trim sheet. The
sheet's light picture also lights the shaft, which reads it through a second set of texture coordinates.
"""

import struct
import zlib

import numpy as np
from common import glb, textures
from common.textures import rgb, to_srgb
from kiad.old_tower_faces import PLACES, rng
from kiad.old_tower_numbers import (
    BAND_HIGH,
    BAND_LOW,
    BAR_SHINE,
    COOL,
    COOL_ONE,
    GLASS_HIGH,
    GLASS_LOW,
    GREEN,
    GREEN_EVEN,
    GREEN_REACH,
    GREEN_TOP,
    GREEN_UNDER,
    GUTTER,
    JOINT_EVERY,
    NECK_LIGHT,
    NEUTRAL_DOCK,
    OPENING_BAR,
    PAINTS,
    PANEL_STEP,
    PANEL_WIDE,
    PICTURES,
    POST,
    RED_LIGHT,
    SHAFT,
    SHEET,
    SILL_LIGHT,
    SKY_BAR,
    SKY_COOL,
    SLATS,
    SLOPE_LIGHT,
    STONE_HIGH,
    STONE_WIDE,
    SWATCHES,
    TILE,
    WARM,
    WARM_TOP,
    WINDOW_COOL,
)


def cloud(shape, size):
    """Smooth noise that wraps both ways, mean 0 and spread 1. size is its grain in pixels, along rows and columns."""
    wave = [np.fft.fftfreq(n) * s for n, s in zip(shape, size)]
    soft = np.exp(-((np.pi * wave[0][:, None]) ** 2 + (np.pi * wave[1][None]) ** 2) / 2)
    made = np.fft.ifft2(np.fft.fft2(rng.standard_normal(shape)) * soft).real
    return (made - made.mean()) / made.std()


def draw_stone():
    """The concrete tile and its relief: a level joint every 3 m, courses of slightly different tone, a fine tooled grain."""
    shape, high = (TILE, TILE), (np.arange(TILE) + 0.5) / TILE * STONE_HIGH
    joint = sum(textures.line(TILE, k * JOINT_EVERY / STONE_HIGH * TILE, 0.4, 1.2) for k in range(round(STONE_HIGH / JOINT_EVERY)))
    course = np.array([0.0, 0.010, -0.008, 0.004])[(high / JOINT_EVERY).astype(int)]
    tone = 1 + course[:, None] + 0.006 * cloud(shape, (90, 160)) + 0.006 * cloud(shape, (3, 14))
    colour = rgb(PAINTS["concrete"][1]) * (tone * (1 - 0.055 * joint[:, None]))[..., None]
    relief = 0.0007 * cloud(shape, (3, 10)) - 0.002 * joint[:, None]
    return np.clip(colour, 0, 1), textures.normal_map(relief, STONE_WIDE, STONE_HIGH)


class Picture:
    """One picture of the sheet while it is drawn: its colour, its light at night, its relief in metres and how much of the reflection it keeps."""

    def __init__(self, name, colour):
        (self.wide, self.high, _), (_, _, w, h) = PICTURES[name], PLACES[name]
        self.x, self.y = np.meshgrid((np.arange(w) + 0.5) / w * self.wide, (np.arange(h) + 0.5) / h * self.high)
        self.pixel = self.wide / w
        self.colour, self.light = textures.blank(w, h, rgb(colour)), np.zeros((h, w, 3))
        self.relief, self.shine = np.zeros((h, w)), np.ones((h, w))

    def cover(self, at, thick, upright=True):
        """How much of a bar at the given places covers each pixel."""
        d = np.min([np.abs((self.x if upright else self.y) - a) for a in np.atleast_1d(at)], axis=0)
        return np.clip((thick / 2 - d) / self.pixel + 0.5, 0, 1)

    def bar(self, at, thick, upright=True, colour="#3A3C3E", relief=0.02):
        amount = self.cover(at, thick, upright)
        self.colour = textures.blend(self.colour, rgb(colour), amount)
        self.light *= 1 - amount[..., None]
        self.relief = np.maximum(self.relief, relief * amount)
        self.shine = np.minimum(self.shine, 1 - (1 - BAR_SHINE) * amount)

    def joint(self, at, upright=True, depth=0.92, thick=0.03):
        amount = self.cover(at, thick, upright)
        self.colour *= 1 - (1 - depth) * amount[..., None]
        self.relief -= 0.004 * amount

    def ramp(self, low, high):
        self.colour = textures.blend(textures.blank(*self.x.shape[::-1], rgb(low)), rgb(high), self.y / self.high)

    def shine_on(self, light):
        """Ceiling light: whole at the head, 0.65 of it at the sill."""
        self.light = np.asarray(light) * (SILL_LIGHT + (1 - SILL_LIGHT) * self.y / self.high)[..., None]


def draw_panes(made):
    """Every picture of glass: gallery bands, cab, the hat's strip, podium and docks."""
    for name in ("pane", "louvre"):
        p = made[name] = Picture(name, BAND_LOW)
        p.ramp(BAND_LOW, BAND_HIGH)
        if name == "louvre":
            slats = np.abs((p.y / 0.12) % 1 - 0.5) * 2
            p.colour = textures.blend(textures.blank(*p.x.shape[::-1], rgb(SLATS[0])), rgb(SLATS[1]), np.clip(1.6 * slats, 0, 1))
            p.relief, p.shine = 0.01 * slats, np.full(p.x.shape, BAR_SHINE)
        p.bar((0, p.wide), 0.15, colour=POST)
    p = made["cab"] = Picture("cab", BAND_LOW)
    p.ramp(BAND_LOW, BAND_HIGH)
    p = made["hat strip"] = Picture("hat strip", BAND_LOW)
    p.ramp(BAND_LOW, BAND_HIGH)
    p.bar(np.linspace(0, p.wide, 5), 0.10)
    for kind, foot, head in (("low", GLASS_LOW, GLASS_HIGH), ("east", BAND_LOW, BAND_HIGH)):  # the east block's posts are faces of their own
        for state in ("dark", "lit"):
            p = made[f"{kind} {state}"] = Picture(f"{kind} {state}", foot)
            p.ramp(foot, head)
            if state == "lit":
                p.shine_on(COOL)
            if kind == "low":
                p.bar((0, p.wide), 0.08)
            p.bar((0, p.high), 0.08, upright=False)
    p = made["window"] = Picture("window", BAND_LOW)
    p.ramp(BAND_LOW, BAND_HIGH)
    p.shine_on(WINDOW_COOL * COOL_ONE)
    p.bar((0, p.wide), 0.12, colour=POST)
    p.bar((0, p.high), 0.10, upright=False)
    p = made["sky"] = Picture("sky", PAINTS["sky"][1])
    p.light[:] = SKY_COOL * COOL_ONE
    p.bar(np.linspace(0, p.wide, 7), 0.09, colour=SKY_BAR, relief=0.03)
    p.bar(np.linspace(0, p.high, 4), 0.07, upright=False, colour=SKY_BAR, relief=0.02)
    for name in ("dock dark", "dock lit"):
        p = made[name] = Picture(name, SWATCHES["gap"])
        p.colour[:] = rgb("#2F3335")
        if name == "dock lit":
            p.light[:] = NEUTRAL_DOCK
        p.bar([p.wide / 2 + way * OPENING_BAR for way in (-1, 1)], 0.09, colour=POST, relief=0.0)


def draw_metal(made):
    """Panels, seams, the ball's gore, the undersides' green light, the light of the shaft and the plain spots."""
    p = made["panel"] = Picture("panel", PAINTS["panel"][1])
    tones = np.array([[0, 0.012], [-0.012, 0.004], [0.008, -0.006], [-0.004, 0.010]])
    p.colour *= (1 + tones[(p.y / PANEL_STEP).astype(int), (p.x / PANEL_WIDE).astype(int)])[..., None]
    p.joint(np.arange(3) * PANEL_WIDE)
    p.joint(np.arange(5) * PANEL_STEP, upright=False)
    p = made["fascia"] = Picture("fascia", PAINTS["panel"][1])
    p.joint(np.arange(5) * 1.5)
    p = made["metal wall"] = Picture("metal wall", PAINTS["metal"][1])
    p.colour *= (1 - 0.02 * (p.x > p.wide / 2))[..., None]
    p.joint((0, p.wide / 2, p.wide))
    p = made["seams"] = Picture("seams", PAINTS["top"][1])
    p.relief = 0.03 * p.cover(np.arange(-8, 9) * 0.6 + p.wide / 2, 0.06)
    p.colour *= (1 - 0.08 * p.cover(np.arange(-8, 9) * 0.6 + p.wide / 2, 0.05))[..., None]
    p.light = SLOPE_LIGHT * (p.y / p.high)[..., None]
    p = made["ball"] = Picture("ball", PAINTS["ball"][1])
    p.joint((0, p.wide))
    p.light = WARM * (1 - (1 - WARM_TOP) * p.y / p.high)[..., None]
    p = made["under"] = Picture("under", PAINTS["metal"][1])
    top = SHAFT[-1][1]
    off = np.hypot(np.maximum(np.abs(p.x - 12) - top, 0), np.maximum(np.abs(p.y - 12) - top, 0))
    p.light = GREEN * GREEN_UNDER * np.interp(off, GREEN_REACH, (1, 0))[..., None]
    p = made["shaft light"] = Picture("shaft light", SWATCHES["gap"])
    p.light = GREEN * np.interp(p.y + SHAFT[0][0], (GREEN_EVEN, SHAFT[-1][0]), (1, GREEN_TOP))[..., None]
    for name, colour in SWATCHES.items():
        made[name] = Picture(name, colour)
    made["neck"].light[:] = NECK_LIGHT


def draw_sheet():
    """The trim sheet as four pictures: colour, relief as a normal map, light, and the part of the reflection each spot keeps."""
    made = {}
    draw_panes(made)
    draw_metal(made)
    wide, high = SHEET
    colour, light = textures.blank(wide, high, rgb("#3A3C3E")), np.zeros((high, wide, 3))
    normal, shine = textures.blank(wide, high, (0.5, 0.5, 1.0)), np.ones((high, wide))
    for name, p in made.items():
        left, foot, w, h = PLACES[name]
        spread = lambda a: np.pad(a, ((GUTTER, GUTTER), (GUTTER, GUTTER)) + ((0, 0),) * (a.ndim - 2), mode="edge")
        place = slice(foot - GUTTER, foot + h + GUTTER), slice(left - GUTTER, left + w + GUTTER)
        colour[place], light[place], shine[place] = spread(p.colour), spread(p.light), spread(p.shine)
        normal[place] = spread(textures.normal_map(p.relief, p.wide, p.high, wrap=False))
    return np.clip(colour, 0, 1), normal, np.round(to_srgb(light) * 255) / 255, shine


def png(pixels):
    """An 8-bit PNG with alpha, from rows from the top down. Nothing is multiplied by the alpha."""
    high, wide, _ = pixels.shape
    flat = pixels.reshape(high, -1)
    steps = np.diff(flat, axis=0, prepend=np.zeros((1, flat.shape[1]), np.uint8))
    rows = np.hstack([np.full((high, 1), 2, np.uint8), steps])  # filter 2: each row less the one above
    parts = (b"IHDR", struct.pack(">IIBBBBB", wide, high, 8, 6, 0, 0, 0)), (b"IDAT", zlib.compress(rows.tobytes(), 9)), (b"IEND", b"")
    return b"\x89PNG\r\n\x1a\n" + b"".join(
        struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data)) for kind, data in parts
    )


def finish(path, colour, shine):
    """What Blender's exporter cannot write: glass keeps little reflection on its painted bars, by the alpha of the sheet, which the
    glass then names as its specularTexture; and only the concrete keeps the second set of texture coordinates."""
    tree, blocks = glb._take_apart(path)
    named = {m["name"]: m for m in tree["materials"]}
    texture = named["dark_glass"]["pbrMetallicRoughness"]["baseColorTexture"]
    block = tree["images"][tree["textures"][texture["index"]]["source"]]["bufferView"]
    blocks[block] = png(np.round(np.dstack([colour, shine])[::-1] * 255).astype(np.uint8))
    tree["bufferViews"][block]["byteLength"] = len(blocks[block])
    for name in ("dark_glass", "band_glass", "skylight"):
        named[name]["extensions"]["KHR_materials_specular"]["specularTexture"] = dict(texture)
    for part in glb._parts(tree):
        if tree["materials"][part["material"]]["name"] != "shaft_concrete":
            part["attributes"].pop("TEXCOORD_1", None)
    glb._put_together(path, tree, blocks)


def make_materials(colour, normal, light):
    stone_colour, stone_normal = draw_stone()
    base, bump, glow = textures.image("sheet", colour), textures.image("sheet_normal", normal, data=True), textures.image("light", light)
    stone_base, stone_bump = textures.image("stone", stone_colour), textures.image("stone_normal", stone_normal, data=True)
    more = {
        "concrete": {"base": stone_base, "normal": stone_bump, "glow_image": glow},
        "roof": {}, "lamp": {"glow": RED_LIGHT}, "panel": {"base": base, "normal": bump},
        **{key: {"base": base, "normal": bump, "glow_image": glow} for key in ("metal", "top", "ball", "glass", "band", "sky", "gap")},
    }  # fmt: skip
    made = {}
    for key, (name, hexed, rough, reflection) in PAINTS.items():
        made[key] = textures.material(name, "#FFFFFF" if "base" in more[key] else hexed, rough, reflection=reflection, **more[key])
    nodes, links = made["concrete"].node_tree.nodes, made["concrete"].node_tree.links
    for picture in [n for n in nodes if n.type == "TEX_IMAGE"]:
        places = nodes.new("ShaderNodeUVMap")
        places.uv_map = "Light" if picture.image == glow else "UVMap"
        links.new(places.outputs["UV"], picture.inputs["Vector"])
    return made
