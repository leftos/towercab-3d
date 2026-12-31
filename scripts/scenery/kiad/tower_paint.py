"""KIAD control tower: its images and materials."""

from itertools import pairwise

import numpy as np

from common import textures
from common.textures import blank, blend, line, rgb, to_linear, to_srgb
from kiad.tower_sides import plain
from kiad.tower_sizes import (
    BALCONY_CEILING,
    BALCONY_POST,
    BAND,
    BAND_BARS,
    BAND_GLASS,
    BAND_SHINE,
    BAR,
    BASE_PAINT,
    BASE_SEAM,
    BLADE,
    BLOCK_LONG,
    CAB_GLOW,
    CAB_HEAD_COLOUR,
    CAB_PAINT,
    CAB_SHINE,
    CAB_SILL_COLOUR,
    COLLAR_PAINT,
    COURSE,
    DARK,
    DENSITY,
    DOOR,
    GREY,
    GUTTER,
    LAMP,
    LEVEL_JOINT,
    PALE,
    PANE_LIGHT,
    PANEL_TONE,
    RAILING_BAR,
    RAILING_GLASS,
    SEAM_EVERY,
    SHAFT_PAINT,
    SHEET_HEIGHT,
    SHEET_WIDTH,
    SILL_LIGHT,
    SKIRT_PAINT,
    STRIPS,
    TAN,
    TILE,
    TILE_SIZE,
    TILE_TONE,
    TILES,
    UPRIGHT_JOINT,
    WALL_SEAM,
    rng,
)


# ================================================================ images and materials
def strip_v(name, part):
    """The height on the sheet of a place in a strip, 0 its foot and 1 its head."""
    low, high = STRIPS[name]
    return (low + (high - low) * part) / SHEET_HEIGHT


def tile_uv(name, u, v):
    left, foot, wide, high = TILES[name]
    return (left + u * wide) / SHEET_WIDTH, (foot + v * high) / SHEET_HEIGHT


# The names used by the faces that share a material with another, and the plain spot of the image for those made without a texture.
SPOTS = {
    "tan": ("tan", plain()), "metal": ("metal", plain()), "lamp": ("lamp", plain()),
    "skirt": ("skirt", (0.5, strip_v("grey", 0.5))), "base": ("base", (0.5, strip_v("wall", 0.1))), "pale": ("pale", (0.5, strip_v("pale", 0.5))),
    "dark": ("dark", (0.5, strip_v("dark", 0.5))), "grey": ("dark", (0.5, strip_v("grey", 0.5))), "glass": ("glass", tile_uv("glass", 0.5, 0.5)),
    "ceiling": ("dark", (0.5, strip_v("ceiling", 0.5))),
}  # fmt: skip


def settle(solid):
    """Puts every face that was made without texture on its material's plain spot."""
    kept = []
    for ids, material, uvs, normals, shades in solid.triangles:
        if material in SPOTS:
            material, spot = SPOTS[material]
            uvs = [spot] * 3 if all(tuple(uv) == plain() for uv in uvs) else uvs
        kept.append((ids, material, uvs, normals, shades))
    solid.triangles = kept
    return solid


def soft_noise(size, reach):
    """Even, soft mottling from -1 to 1 that wraps both ways."""
    waves = np.fft.fftfreq(size) * size
    fall = np.exp(-(waves[:, None] ** 2 + waves[None, :] ** 2) / (2 * (size / reach) ** 2))
    fall[:3, :3] = 0  # no patch as big as the tile, or the eye finds the repeat
    made = np.fft.ifft2(np.fft.fft2(rng.standard_normal((size, size))) * fall).real
    return np.clip(made / (2.5 * made.std()), -1, 1)


def draw_tile():
    """The concrete, nearly white: two courses with level joints, the lower one with four upright ones."""
    plain_ = to_srgb(TILE_TONE * (1 + 0.018 * soft_noise(TILE, 60)[:, :, None]) * np.ones(3))
    metre = TILE / TILE_SIZE
    (upright_tone, upright_wide), (level_tone, level_wide) = UPRIGHT_JOINT, LEVEL_JOINT
    stile = np.max([line(TILE, TILE * k / 4, upright_wide / 2 * metre - 0.5, 1) for k in range(4)], axis=0)[None, :] * np.ones((TILE, 1))
    stile[TILE // 2 :] = 0
    joint = np.max([line(TILE, TILE * k / 2, level_wide / 2 * metre - 0.5, 1) for k in range(2)], axis=0)[:, None] * np.ones((1, TILE))
    tone = plain_.mean()
    tile = blend(blend(plain_, [tone * level_tone] * 3, joint), [tone * upright_tone] * 3, stile)
    return tile, textures.normal_map(-0.004 * np.maximum(stile, joint), TILE_SIZE, TILE_SIZE)


def draw_sheet():
    """The sheet of strips and single pictures, as colour, relief and night glow."""
    colour, glow = blank(SHEET_WIDTH, SHEET_HEIGHT, rgb(DARK)), np.zeros((SHEET_HEIGHT, SHEET_WIDTH, 3))
    bump = blank(SHEET_WIDTH, SHEET_HEIGHT, (0.5, 0.5, 1.0))
    part, metres = {name: slice(*rows) for name, rows in STRIPS.items()}, SHEET_WIDTH / DENSITY
    high = {name: rows[1] - rows[0] for name, rows in STRIPS.items()}
    paints = {
        "pale": PALE,
        "drain": PALE,
        "grey": GREY,
        "seam": SKIRT_PAINT,
        "dark": DARK,
        "door": DOOR,
        "wall": BASE_PAINT,
        "block": BASE_PAINT,
        "ceiling": BALCONY_CEILING,
    }
    for name, paint in paints.items():
        colour[part[name]] = rgb(paint)
    across = lambda name, amount: amount[None, :] * np.ones((high[name], 1))
    upward = lambda name, amount: amount[:, None] * np.ones((1, SHEET_WIDTH))

    drain = upward("drain", line(high["drain"], high["drain"] / 2, 0.35 / 2 * DENSITY - 1, 2))
    colour[part["drain"]] = blend(colour[part["drain"]], rgb("#6B6862"), drain)

    count = round(metres / SEAM_EVERY)
    seam = across("seam", np.max([line(SHEET_WIDTH, SHEET_WIDTH * (k + 0.5) / count, 2, 3) for k in range(count)], axis=0))
    colour[part["seam"]] = blend(colour[part["seam"]], rgb(SKIRT_PAINT) * 0.90, seam)
    bump[part["seam"]] = textures.normal_map(0.025 * seam, metres, high["seam"] / DENSITY)

    seam = upward("wall", line(high["wall"], WALL_SEAM * DENSITY, 2, 1.5))
    colour[part["wall"]] = blend(colour[part["wall"]], rgb(BASE_PAINT) * BASE_SEAM, seam)
    bump[part["wall"]] = textures.normal_map(-0.006 * seam, metres, high["wall"] / DENSITY, wrap=False)

    mortar = np.zeros((high["block"], SHEET_WIDTH))
    pixels, stones = round(COURSE * DENSITY, 4), round(metres / BLOCK_LONG)
    rows = np.arange(high["block"]) + 0.5
    for n in range(round(high["block"] / pixels)):
        beside = [line(SHEET_WIDTH, SHEET_WIDTH * (k + 0.5 * (n % 2)) / stones, 0.5, 1) for k in range(stones)]
        mortar[(rows >= n * pixels) & (rows < (n + 1) * pixels)] = np.max(beside, axis=0)
        mortar = np.maximum(mortar, upward("block", line(high["block"], n * pixels, 0.5, 1)))
    colour[part["block"]] = blend(colour[part["block"]], np.minimum(rgb(BASE_PAINT) * 1.22, 1), 0.8 * mortar)
    bump[part["block"]] = textures.normal_map(-0.005 * mortar, metres, high["block"] / DENSITY)

    # Gutters take the colour of the strips beside them, half to each.
    order = sorted(STRIPS.values())
    colour[order[0][0] - 2 * GUTTER : order[0][0]], colour[order[-1][1] :] = colour[order[0][0]], colour[order[-1][1] - 1]
    for (_, below), (above, _) in pairwise(order):
        middle = (below + above) // 2
        for sheet in (colour, bump):
            sheet[below:middle], sheet[middle:above] = sheet[below - 1], sheet[above]
    for name in TILES:
        draw_picture(name, colour, bump, glow)
    return colour, bump, to_srgb(glow)


def draw_picture(name, colour, bump, glow):
    """One pane with half its bars, its light at night, or the louvre. The cab's glass has the look guide's ramp."""
    left, foot, wide, high = TILES[name]
    face, light, relief = np.tile(rgb(BAND_GLASS), (high, wide, 1)), np.zeros((high, wide, 3)), blank(wide, high, (0.5, 0.5, 1.0))
    x, y = (np.arange(wide) + 0.5) / DENSITY, (np.arange(high) + 0.5) / DENSITY
    sides = np.minimum(x, x[::-1])[None, :] * np.ones((high, 1))
    ends = np.minimum(y, y[::-1])[:, None] * np.ones((1, wide))
    frame, paint = np.zeros((high, wide), bool), rgb(BAR)
    if name == "cab":
        up = np.linspace(0, 1, high)[:, None, None] * np.ones((1, wide, 1))
        face = rgb(CAB_SILL_COLOUR) * (1 - up) + rgb(CAB_HEAD_COLOUR) * up
        light = np.array(CAB_GLOW[0]) * (1 - up) + np.array(CAB_GLOW[1]) * up
    elif name == "louvre":
        # Blades that lean out towards their foot, with a dark gap over each.
        phase = np.arange(high) / DENSITY / BLADE % 1
        blade = np.clip((0.42 - phase) * BLADE * DENSITY + 0.5, 0, 1)[:, None] * np.ones((1, wide))
        face = blend(np.tile(rgb(DARK), (high, wide, 1)), rgb(BASE_PAINT) * 0.85, blade)
        lean = np.where(phase < 0.42, 1 - phase / 0.42, 0)[:, None] * np.ones((1, wide))
        relief = textures.normal_map(0.02 * lean, wide / DENSITY, high / DENSITY)
    elif name.startswith("bay"):
        bars = np.min([np.abs(y - (b - BAND[0])) for b in BAND_BARS], axis=0)[:, None] * np.ones((1, wide))
        frame = (sides < 0.04) | (ends < 0.08) | (bars < 0.04)
    elif name.startswith("strip"):
        frame = sides < 0.04
    elif name in ("low", "entry"):
        frame = (sides < 0.05) | (ends < 0.06)
    elif name == "back":
        frame, paint = sides < BALCONY_POST / 2, rgb(CAB_PAINT)
    elif name == "rail":
        face, paint = np.tile(rgb(RAILING_GLASS), (high, wide, 1)), rgb(GREY)
        frame = (sides < RAILING_BAR / 2) | (y[::-1][:, None] < RAILING_BAR)
    face[frame] = paint
    if name.endswith("lit"):
        light = (np.linspace(SILL_LIGHT, 1, high)[:, None, None] * np.array(PANE_LIGHT)) * ~frame[:, :, None]
    pad = GUTTER - 1
    spot = (slice(foot - pad, foot + high + pad), slice(left - pad, left + wide + pad))
    for sheet, drawn in ((colour, face), (bump, relief), (glow, light)):
        sheet[spot] = np.pad(drawn, ((pad, pad), (pad, pad), (0, 0)), mode="edge")


def lighter(paint):
    """A concrete's paint before tile and panel tones take their part off."""
    return "#" + "".join(f"{round(float(c) * 255):02X}" for c in to_srgb(to_linear(rgb(paint)) / (TILE_TONE * PANEL_TONE)))


def make_materials():
    (tile, tile_bump), (sheet, sheet_bump, glow) = draw_tile(), draw_sheet()
    tile, tile_bump = textures.image("concrete_colour", tile), textures.image("concrete_normal", tile_bump, data=True)
    sheet, sheet_bump = textures.image("trim_colour", sheet), textures.image("trim_normal", sheet_bump, data=True)
    glow, make = textures.image("trim_glow", glow), textures.material

    def glass(name, shine):
        """A slanting look shows specularFactor alone, so that is low, and the reflection's colour makes up for it seen squarely."""
        roughness, strength, factor = shine
        return make(name, roughness=roughness, base=sheet, glow_image=glow, reflection=factor, tint=(strength / factor,) * 3)

    return {
        "shaft": make("shaft_concrete", lighter(SHAFT_PAINT), roughness=0.85, base=tile, normal=tile_bump),
        "collar": make("collar_precast", lighter(COLLAR_PAINT), roughness=0.85, base=tile, normal=tile_bump),
        "tan": make("tan_panel", TAN, roughness=0.75),
        "skirt": make("skirt_metal", roughness=0.85, base=sheet, normal=sheet_bump),
        "metal": make("cab_metal", CAB_PAINT, roughness=0.75),
        "cab": glass("cab_glass", CAB_SHINE),
        "glass": glass("band_glass", BAND_SHINE),
        "base": make("base_grey", roughness=0.70, base=sheet, normal=sheet_bump),
        "pale": make("pale_top", roughness=0.90, base=sheet),
        "dark": make("dark_gap", roughness=0.90, base=sheet),
        # The app finds the red lamps by this name.
        "lamp": make("obstruction_light", LAMP, roughness=0.50, glow=(1.0, 0.05, 0.02)),
    }
