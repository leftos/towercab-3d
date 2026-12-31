"""The images and materials of the KJFK control tower."""

import math
import struct
import zlib

import numpy as np

from common import glb, textures
from kjfk.tower_sizes import (
    BAND_LIGHT,
    BAR_ON_GLASS,
    BAR_SHINE,
    BARRED,
    BAY,
    BOWL_FOOT,
    BOWL_FULL,
    BOWL_LIGHT,
    BOWL_MIDWAY,
    BOWL_ROWS,
    BRIDGE_BAR,
    BRIDGE_LIGHT,
    BULGE_LIGHT,
    CAB_HEAD,
    CAB_LIGHT,
    COURSE,
    GUTTER,
    JOINT,
    JOINT_WIDE,
    LAMP_U,
    LAMP_V,
    LEVEL_BARS,
    LOUVRE_SLAT,
    PAINTS,
    PAIR_APART,
    PANEL_JOINT,
    PANEL_METRES,
    PANEL_TILE,
    PANELLED,
    PICTURES,
    RADOME,
    RAMP_LIGHT,
    REAR_LOUVRE,
    RED_LIGHT,
    REFLECTED,
    SHAFT,
    SHEET,
    SHEETED,
    STEEL_PAINT,
    STRONG_JOINT,
    TILE,
    UPRIGHTS,
)

rng = np.random.default_rng(470)


def soft_noise(size, waves):
    """Even mottling without a pattern that wraps both ways, about -1 to 1."""
    wide, high = size
    spectrum = np.fft.fft2(rng.standard_normal((high, wide)))
    fy, fx = np.fft.fftfreq(high)[:, None] * high, np.fft.fftfreq(wide)[None, :] * wide
    drawn = np.fft.ifft2(spectrum * np.exp(-((np.hypot(fx * 0.37, fy) / waves) ** 2))).real
    return np.clip(drawn / (2.2 * drawn.std()), -1, 1)


def draw_concrete():
    """One course of one side of the shaft: a pair of level joints, four upright ones, and faint mottling. Colour and relief."""
    wide, high = TILE
    across, up = wide / (2 * SHAFT), high / COURSE
    level = np.maximum(*(textures.line(high, high * (0.5 + s * PAIR_APART / 2 / COURSE), JOINT_WIDE / 2 * up - 1, 1.5) for s in (1, -1)))[:, None]
    upright = np.max([textures.line(wide, (s + SHAFT) * across, JOINT_WIDE / 2 * across - 1, 1.5) for s in UPRIGHTS], axis=0)[None, :]
    face = textures.to_linear(textures.rgb(PAINTS["shaft"][1]))
    tone = 1 + 0.022 * soft_noise(TILE, 14) + 0.012 * soft_noise(TILE, 90)
    colour = textures.to_srgb(face * tone[:, :, None])
    colour = textures.blend(colour, textures.to_srgb(face) * STRONG_JOINT, np.maximum(level, 0 * upright))
    colour = textures.blend(colour, textures.to_srgb(face) * JOINT, np.maximum(0 * level, upright))
    relief = -0.004 * np.maximum(level, upright)
    return colour, textures.normal_map(relief, 2 * SHAFT, COURSE)


def draw_panel():
    """The white tile of the painted panels, with a joint on its edges."""
    joint = textures.line(PANEL_TILE, 0, PANEL_JOINT / 2 * PANEL_TILE / PANEL_METRES - 0.5, 1.0)
    return textures.blend(textures.blank(PANEL_TILE, PANEL_TILE, (1, 1, 1)), (JOINT,) * 3, np.maximum(joint[:, None], joint[None, :]))


def draw_glass(name, wide, high):
    """One glass picture: colour, light at night, and where a bar is drawn."""
    up, across = np.linspace(0, 1, high)[:, None], ((np.arange(wide) + 0.5) / wide)[None, :]
    paint, tones = "bulge" if name.startswith("pane") else "base", {"b": 1.12, "c": 0.90}
    glass = textures.to_linear(textures.rgb(PAINTS[paint][1])) * tones.get(name[-1], 1.0)
    colour = textures.to_srgb(glass * (0.86 + 0.28 * up)[:, :, None]) * np.ones((high, wide, 1))
    if paint == "bulge":
        storey = 2.98
        bars = sum(np.clip((BAR_ON_GLASS / 2 - abs(up * storey - at)) * high / storey + 0.5, 0, 1) for at in (LEVEL_BARS[0], storey - LEVEL_BARS[1]))
        bars, bar_paint = bars * np.ones((1, wide)), PAINTS["pale"][1]
        light = {"pane lit": BULGE_LIGHT, "pane ramp": RAMP_LIGHT}.get(name)
    else:
        bays, thick, metres = {"bridge": (4, 0.08, 4 * BRIDGE_BAR), "roof light": (4, 0.10, 6.0)}.get(name, (1, 0.05, BAY))
        off = np.abs((across * bays + 0.5) % 1 - 0.5) * metres / bays
        bars, bar_paint = (
            np.clip((thick / 2 - off) * wide / metres + 0.5, 0, 1) * np.ones((high, 1)),
            PAINTS["pale" if name == "roof light" else "dark"][1],
        )
        light = {"band lit": BAND_LIGHT, "bridge": BRIDGE_LIGHT}.get(name)
    colour = textures.blend(colour, textures.rgb(bar_paint), bars)
    glow = np.zeros((high, wide, 3)) if light is None else light * ((0.65 + 0.35 * up) * (1 - bars))[:, :, None]
    return colour, glow, bars


def draw_slats(name, wide, high):
    """The louvres: slats of the dark panels' paint on the plant block, four pale bars over dark under the rear block."""
    dark = textures.blank(wide, high, textures.rgb(PAINTS["dark"][1]))
    if name == "louvre":
        up = (np.arange(high) + 0.5) / high * 3.0 % LOUVRE_SLAT
        slat = np.clip((LOUVRE_SLAT * 0.32 - abs(up - LOUVRE_SLAT / 2)) * high / 3.0 + 0.5, 0, 1)
        return textures.blend(dark, textures.rgb(PAINTS["panel"][1]), np.tile(slat[:, None], (1, wide)))
    metres = 2 * REAR_LOUVRE[2]
    across = (np.arange(wide) + 0.5) / wide * metres
    bar = np.max([np.clip((0.06 - abs(across - metres * k / 5)) * wide / metres + 0.5, 0, 1) for k in range(1, 5)], axis=0)
    return textures.blend(dark, textures.rgb(PAINTS["pale"][1]), np.tile(bar[None, :], (high, 1)))


def draw_bowl(wide, high):
    """A quarter of the radome's bowl at night: part of an unbroken red ring, strongest opposite the lamps, its light level where quarters meet."""
    turn, lamps = (np.arange(wide) + 0.5) / wide * 90, math.degrees(math.atan2(LAMP_V, LAMP_U))
    near = np.where(turn < lamps, turn / lamps, (90 - turn) / (90 - lamps))  # 0 midway between two pairs of lamps, 1 opposite one
    ring = BOWL_MIDWAY + (1 - BOWL_MIDWAY) * (0.5 - 0.5 * np.cos(np.pi * near))
    foot, top = RADOME[0][1], RADOME[BOWL_ROWS][1]
    up = np.clip(np.linspace(0, 1, high) * (top - foot) / (BOWL_FULL - foot), 0, 1)
    rise = BOWL_FOOT + (1 - BOWL_FOOT) * up * up * (3 - 2 * up)
    return BOWL_LIGHT * (rise[:, None] * ring[None, :])[:, :, None]


def draw_sheet():
    """The sheet of glass, louvres, bowl and plain spots: colour, light at night, and drawn bars. Each picture's edge runs on into its gutter."""
    wide, high = SHEET
    colour, glow, bars = textures.blank(wide, high, textures.rgb(PAINTS["dark"][1])), np.zeros((high, wide, 3)), np.zeros((high, wide))
    plain = {"white": PAINTS["radome"][1], "bowl": PAINTS["radome"][1], "steel": STEEL_PAINT, "dark": PAINTS["dark"][1]}
    plain |= {key: PAINTS[key][1] for key in ("bulge", "base")}
    for name, (left, foot, w, h) in PICTURES.items():
        up = np.linspace(0, 1, h)[:, None, None] * np.ones((1, w, 1))
        light, drawn = np.zeros((h, w, 3)), np.zeros((h, w))
        if name in plain:
            face = textures.blank(w, h, textures.rgb(plain[name]))
            light = draw_bowl(w, h) if name == "bowl" else light
        elif name == "cab":
            face = textures.rgb(PAINTS["cab"][1]) * (1 - up) + textures.rgb(CAB_HEAD) * up
            light = np.array(CAB_LIGHT[0]) * (1 - up) + np.array(CAB_LIGHT[1]) * up
        elif name in ("louvre", "under"):
            face = draw_slats(name, w, h)
        else:
            face, light, drawn = draw_glass(name, w, h)
        spot = (slice(foot - GUTTER, foot + h + GUTTER), slice(left - GUTTER, left + w + GUTTER))
        for sheet, part in ((colour, face), (glow, light), (bars, drawn)):
            sheet[spot] = np.pad(part, ((GUTTER, GUTTER), (GUTTER, GUTTER), (0, 0))[: part.ndim], mode="edge")
    return colour, textures.to_srgb(glow), bars


def png(pixels):
    """An 8-bit PNG with alpha, from rows from the top down. Nothing is multiplied by the alpha."""
    high, wide, _ = pixels.shape
    rows = np.hstack([np.zeros((high, 1), np.uint8), pixels.reshape(high, -1)])  # each row begins with its filter, none
    parts = (b"IHDR", struct.pack(">IIBBBBB", wide, high, 8, 6, 0, 0, 0)), (b"IDAT", zlib.compress(rows.tobytes(), 9)), (b"IEND", b"")
    return b"\x89PNG\r\n\x1a\n" + b"".join(struct.pack(">I", len(d)) + k + d + struct.pack(">I", zlib.crc32(k + d)) for k, d in parts)


def dull_bars(path, colour, bars):
    """Takes most of the glass's reflection off the bars drawn on it: the alpha of the sheet, which the glasses then name as their specularTexture.
    Blender's exporter cannot write that."""
    tree, blocks = glb._take_apart(path)
    sheet = png(np.round(np.dstack([colour, 1 - (1 - BAR_SHINE) * bars])[::-1] * 255).astype(np.uint8))
    for made in (m for m in tree["materials"] if m["name"] in BARRED):
        texture = made["pbrMetallicRoughness"]["baseColorTexture"]
        block = tree["images"][tree["textures"][texture["index"]]["source"]]["bufferView"]
        blocks[block] = sheet
        tree["bufferViews"][block]["byteLength"] = len(sheet)
        made["extensions"]["KHR_materials_specular"]["specularTexture"] = dict(texture)
    glb._put_together(path, tree, blocks)


def make_materials(colour, glow):
    sheet = {"base": textures.image("sheet_base", colour), "glow_image": textures.image("sheet_glow", glow)}
    tile, relief = draw_concrete()
    panel = {"base": textures.image("panel_base", draw_panel())}
    images = {key: panel for key in PANELLED} | {key: sheet for key in SHEETED} | {"lamp": {"glow": RED_LIGHT}}
    images["shaft"] = {"base": textures.image("concrete_base", tile), "normal": textures.image("concrete_normal", relief, data=True)}
    made = {}
    for key, (name, paint, rough, shine) in PAINTS.items():
        drawn = key in SHEETED or key == "shaft"
        made[key] = textures.material(
            name, "#FFFFFF" if drawn else paint, rough, reflection=shine, tint=(REFLECTED.get(key, 1.0),) * 3, **images.get(key, {})
        )
    return made
