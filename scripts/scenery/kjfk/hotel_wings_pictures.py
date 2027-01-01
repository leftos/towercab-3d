"""The images and materials of the KJFK TWA Hotel's wings, and where the parts find them.

Two sheets, four images:

    glass sheet    2048 px, colour and light at night. Across it 24 panes, up it seven rows of rooms and the short row, and over a dark gap one
                   more row with the bar's lit windows. hotel_wings_rooms says which row each stretch of a front shows.
    flute tile     512 px, colour and relief of the end walls: 32 upright flutes, and the one level joint where the tile begins anew.

The alpha of the glass sheet's colour takes the reflection off the caps and joints drawn on it. "brief" is
docs/modelling/briefs/kjfk-hotel-wings.md; "chosen" was settled here and judged on the stills. Every pixel is computed.
"""

import numpy as np
from common import glb, textures
from kjfk.flight_center_pictures import coloured, scaled
from kjfk.hotel_wings_plan import JOINT, PANE, ROW, ROWS, SHORT, TOP
from kjfk.hotel_wings_rooms import COLUMNS, SEED, sheet_rooms
from kjfk.tower_pictures import png

# ---------------------------------------------------------------- paints: colour, roughness (brief), reflection
# The reflections of glass, red and water were settled in the app: with the brief's 5.5, 1 and 2 all three came out lighter than its own ranges.
# A strength under 1 also weakens what a surface mirrors when one looks along it; TINTS then raises what it mirrors seen squarely.
PAINTS = {
    "hotel_glass": ("#FFFFFF", 0.12, 0.3),
    "end_wall": ("#D2CEC5", 0.85, 1.0),
    "roof_pale": ("#C3C2BD", 0.90, 1.0),
    "box_white": ("#DDDDD9", 0.88, 1.0),
    "plant_grey": ("#9A9EA1", 0.70, 1.0),
    "bar_red": ("#A0545F", 0.85, 0.3),
    "pool_water": ("#6FB3BD", 0.20, 0.5),
    "plinth": ("#6A6D6E", 0.80, 1.0),
    "dark_gap": ("#3A3C3E", 0.90, 1.0),
}
TINTS = {"hotel_glass": (8.0, 8.0, 8.0), "pool_water": (4.0, 4.0, 4.0)}
PLAIN = tuple(name for name in PAINTS if name not in ("hotel_glass", "end_wall"))  # no picture at all

# ---------------------------------------------------------------- the glass sheet
SIZE = 2048
UP = 80  # px a metre up the sheet; across it is 64.6 (chosen: both stay in the look guide's 64 to 256)
GLASS, CAP, SEAM, BLIND = "#2B3138", "#8A7A6B", "#1A1C1E", "#4B4844"  # brief
CAP_WIDE, SEAM_WIDE = 0.08, 0.03  # metres (brief)
VARY = 1.5  # L* either way from pane to pane (brief: up to 3 between two)
BAR_SHINE = 0.10  # what a cap or a joint keeps of the glass's reflection (chosen, as on the Flight Center)
LIGHT, CURTAIN, SILL = 0.50, 0.5, 0.65  # level of a lit room; the curtain side's share of it (brief); share at the foot of a pane (look guide)
BAR_LIGHT = 0.55  # brief
SHORT_TOP = round((TOP - SHORT + ROWS * ROW) * UP)  # px where the short row ends
BAR_ROW = SIZE - 2 * UP  # px where the bar's windows begin: 2 m of glass, up to the sheet's edge

# ---------------------------------------------------------------- the flute tile
TILE, TILE_SIZE = (6.4, 12.2), 512  # metres, px. So high that its joint falls at 11.9 m and nowhere else above the ground (chosen)
FLUTES, FLUTE_DEEP = 32, 0.012  # one every 0.20 m (brief); metres (chosen)
GROOVE, GROOVE_TONE = 0.03, 0.90  # metres wide, share of the wall's tone (look guide: 0.92; its photo shows it plainly)
FLUTE_TONE = 0.90  # tone at the bottom of a flute (chosen)
FLUTES_VARY = 0.6  # L* either way from flute to flute (chosen)
CREST = 10.5 / FLUTES, 0.5  # the ridge between two flutes, for the walls' plain tops


def pane(strings, row, first, count):
    """The place on the sheet of a stretch of a front: the panes from first on, in one row. Two panes on, no row of the sheet ends between."""
    sheet_row, column = (ROWS, strings[0][1][first]) if row == ROWS else (part[first] for part in strings[row])
    left, right = column / COLUMNS, (column + count) / COLUMNS
    foot = sheet_row * ROW * UP / SIZE
    head = (SHORT_TOP if row == ROWS else (sheet_row + 1) * ROW * UP) / SIZE
    return [(left, foot), (right, foot), (right, head), (left, head)]


def bar_pane(column):
    """The place of two panes of the bar's windows."""
    left, foot, head = 2 * column % COLUMNS / COLUMNS, (BAR_ROW + 0.5) / SIZE, (SIZE - 0.5) / SIZE
    return [(left, foot), (left + 2 / COLUMNS, foot), (left + 2 / COLUMNS, head), (left, head)]


def flutes(p, middle, out):
    """The place on the flute tile of a point on a wall that looks outward along out."""
    return float(p[:2] @ [-out[1], out[0]]) / TILE[0], (p[2] - JOINT) / TILE[1]


# ================================================================ the glass sheet
def covered(off, wide, per):
    """How much of a line that is so many metres wide covers a pixel whose middle lies off from its own."""
    return np.clip((wide / 2 - np.abs(off)) * per + 0.5, 0, 1)


def draw_rooms(colour, glow):
    """Seven rows of rooms, pane by pane: glass, blinds and lights. Row and pane meet in their joints, which are drawn later."""
    rng = np.random.default_rng(SEED + 2)
    glass, blind = (textures.to_linear(textures.rgb(c)) for c in (GLASS, BLIND))
    high, edges = round(ROW * UP), np.round(np.arange(COLUMNS + 1) * SIZE / COLUMNS).astype(int)
    up = (np.arange(high) + 0.5) / high
    for row, rooms in enumerate(sheet_rooms()):
        place = slice(row * high, (row + 1) * high)
        for room in rooms:
            curtain = room.first if room.curtain_left else room.first + room.panes - 1
            for column in range(room.first, room.first + room.panes):
                across = slice(edges[column], edges[column + 1])
                share = np.clip((up - 1 + room.blind) * high + 0.5, 0, 1)[:, None]
                paint = scaled(glass, rng.uniform(-VARY, VARY)) * (1 - share) + scaled(blind, rng.uniform(-VARY, VARY)) * share
                colour[place, across] = textures.to_srgb(paint)[:, None]
                if room.lit:
                    level = LIGHT * (CURTAIN if column == curtain else 1) * (SILL + (1 - SILL) * up)
                    glow[place, across] = coloured(level)[:, None]


def draw_sheet():
    """The glass sheet: colour, light at night, and where a cap or a joint is drawn."""
    colour, glow = textures.blank(SIZE, SIZE, textures.rgb(GLASS)), np.zeros((SIZE, SIZE, 3))
    draw_rooms(colour, glow)
    glow[BAR_ROW:] = coloured(np.full(1, BAR_LIGHT))
    at = np.arange(SIZE) + 0.5
    across, wide = at * COLUMNS * PANE / SIZE, SIZE / (COLUMNS * PANE)
    cap = np.tile(covered(across - PANE * np.round(across / PANE), CAP_WIDE, wide), (SIZE, 1))
    heights = [*(ROW * r for r in range(ROWS + 1)), SHORT_TOP / UP]
    seam = np.tile(np.max([covered(at / UP - h, SEAM_WIDE, UP) for h in heights], axis=0)[:, None], (1, SIZE))
    drawn = np.maximum(cap, seam)
    colour = textures.blend(textures.blend(colour, textures.rgb(SEAM), seam), textures.rgb(CAP), cap)
    return colour, textures.to_srgb(glow * (1 - drawn)[..., None]), drawn


def finish(path):
    """What Blender's exporter cannot write: the caps and joints lose most of the glass's reflection through the alpha of the sheet, which the glass
    names as its specularTexture, and the sheet ends at its edges, so that the bar's light does not run round into the lowest row."""
    colour, _, drawn = draw_sheet()
    tree, blocks = glb._take_apart(path)
    sheet = png(np.round(np.dstack([colour, 1 - (1 - BAR_SHINE) * drawn])[::-1] * 255).astype(np.uint8))
    made = next(m for m in tree["materials"] if m["name"] == "hotel_glass")
    texture = made["pbrMetallicRoughness"]["baseColorTexture"]
    block = tree["images"][tree["textures"][texture["index"]]["source"]]["bufferView"]
    blocks[block] = sheet
    tree["bufferViews"][block]["byteLength"] = len(sheet)
    made["extensions"]["KHR_materials_specular"]["specularTexture"] = dict(texture)
    tree["samplers"].append(tree["samplers"][0] | {"wrapS": 33071, "wrapT": 33071})
    for used in (texture, made["emissiveTexture"]):
        tree["textures"][used["index"]]["sampler"] = len(tree["samplers"]) - 1
    glb._put_together(path, tree, blocks)


# ================================================================ the flute tile
def draw_flutes():
    """The tile's tones, as shares of the paint, its relief as a normal map, and the mean of those tones in linear light."""
    rng = np.random.default_rng(SEED + 3)
    across = (np.arange(TILE_SIZE) + 0.5) / TILE_SIZE * FLUTES
    ridge = 1 - np.abs(2 * (across % 1) - 1) ** 2.5  # 1 on the ridge, 0 in the groove
    joint = textures.line(TILE_SIZE, 0, GROOVE / 2 * TILE_SIZE / TILE[1], 0.7)[:, None]
    relief = FLUTE_DEEP * ridge[None, :] * (1 - joint)
    paint = textures.to_linear(textures.rgb(PAINTS["end_wall"][0]))
    vary = scaled(paint, rng.uniform(-FLUTES_VARY, 0, FLUTES))[np.floor(across).astype(int), 1] / paint[1]
    tones = (vary * (FLUTE_TONE + (1 - FLUTE_TONE) * ridge))[None, :] * (1 - (1 - GROOVE_TONE) * joint)
    return textures.to_srgb(np.repeat(tones[..., None], 3, axis=2)), textures.normal_map(relief, *TILE), float(tones.mean())


def make_materials():
    """The brief's nine paints by name."""
    colour, glow, _ = draw_sheet()
    tile, relief, mean = draw_flutes()
    images = {
        "hotel_glass": {"base": textures.image("hotel_glass_base", colour), "glow_image": textures.image("hotel_glass_glow", glow)},
        "end_wall": {"base": textures.image("end_wall_base", tile), "normal": textures.image("end_wall_normal", relief, data=True)},
    }
    made = {}
    for name, (paint, rough, shine) in PAINTS.items():
        if name == "end_wall":  # the tile's tones lie under 1: the paint makes up for their mean
            paint = "#" + "".join(f"{round(c * 255):02X}" for c in textures.to_srgb(textures.to_linear(textures.rgb(paint)) / mean))
        made[name] = textures.material(name, paint, rough, reflection=shine, tint=TINTS.get(name, (1, 1, 1)), **images.get(name, {}))
    return made
