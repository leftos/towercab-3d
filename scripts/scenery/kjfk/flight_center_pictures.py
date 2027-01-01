"""The images and materials of the KJFK TWA Flight Center, and where the parts find them.

Two sheets, four images of 1024 px:

    plaster tile   colour and relief, 8 m a side, for the plaster alone. It is laid by flight_center_paint and flight_center_tubes.
    glass sheet    colour and light at night. Across it has 40 columns of one pane each, and up the height over the ground, 16 m in all.
                   The corner over the front window's columns holds cells: a stretch of skylight, a door, a ramp of light and a black spot.

The alpha of the glass sheet's colour takes the reflection off the bars drawn on it. What glows without being a window takes its light from the
ramp: where a corner of a face lies along it says how strong its light is, so that light runs evenly over a face.

"brief" is docs/modelling/briefs/kjfk-flight-center.md; "chosen" was settled here and judged on the stills. Every pixel is computed.
"""

import numpy as np
from common import glb, textures
from kjfk.tower_pictures import png

SIZE = 1024
SEED = 470

# ---------------------------------------------------------------- paints: colour, roughness, reflection (brief)
PAINTS = {
    "shell_white": ("#E6E3DC", 0.88, 1.0),
    "plaster": ("#DAD6CB", 0.85, 1.0),
    "lit_plaster": ("#DAD6CB", 0.85, 1.0),
    "green_glass": ("#FFFFFF", 0.12, 5.5),
    "skylight": ("#FFFFFF", 0.50, 0.2),  # open to the whole sky, it wants a rough, weak reflection (review of stage 3); its tint is SKY_TINT
    "frame_dark": ("#2A2C2E", 0.85, 1.0),
    "cove_door": ("#FFFFFF", 0.55, 1.0),
    "sign_red": ("#C23A48", 0.60, 1.0),
    "pale_steel": ("#B9BDBF", 0.60, 1.0),
}
SHEETED = "green_glass", "skylight", "cove_door"  # their colour and light come from the glass sheet
BARRED = "green_glass", "skylight"  # and these lose their reflection on its bars
PLAIN = "shell_white", "frame_dark", "sign_red", "pale_steel"  # no picture at all
LETTERS_GLOW = 0.60, 0.03, 0.04  # brief

# ---------------------------------------------------------------- the plaster tile
TILE = 8.0  # metres a side (brief)
TILE_RANGE = 3.0  # L* from its lightest to its darkest patch (brief)
PATCHES, TROWEL = (3.5, 0.5), (22.0, 0.45)  # waves across the tile, and their spread: patches 0.5 to 2 m, unevenness 0.1 to 0.4 m wide (brief)
TROWEL_SLOPE = 0.010  # the relief's mean slope: 0.35 (brief's strength) of a plaster with slopes of 0.03 (chosen: more looks like stucco)

# ---------------------------------------------------------------- the glass sheet
COLUMNS, HIGH = 40, 16.0  # panes across, metres up (brief)
SIDE_REAR, SIDE_FRONT, SIDE_TAIL, REAR, FRONT = 0, 12, 23, 0, 26  # the first column of each window
BAR, DARK = 0.06, "#2A2C2E"
BARS = ((0, FRONT, (4.1, 6.9, 9.65, 12.4)), (FRONT, COLUMNS, (2.45, 5.2)))  # columns, and the heights of their bars (brief)
BAR_SHINE = 0.10  # what a drawn bar keeps of the glass's reflection (chosen, as on the control tower)
GLASS = "#243A3B", "#1E3034", "#1A2A2D"  # at the foot, in the middle and at the head (brief)
REACH = (1.85, 15.0), (0.3, 8.4)  # those heights, for the two groups of columns
PANES_VARY = 1.5  # L* either way from pane to pane (brief: within 3)
WARM = np.array([1.0, 0.70, 0.40])  # the look guide's warm light
# The app's tone curve turns a weak warm light into brown paint (look guide, section 3): under the first level light is nearly neutral, from
# the second on warm.
FAINT, FAINT_UPTO = np.array([1.0, 0.92, 0.85]), (0.12, 0.35)
SIDE_LIGHT, FRONT_LIGHT, LIGHTS_VARY = ((4.6, 0.55), (15.0, 0.40)), 0.50, 0.04  # height and level; level; and how panes differ (brief)

# Cells in px: left, foot, width, height, and how far round each its own picture goes on, sideways and up: its edge, or the skylight's mirror
# image, as the glass is laid there and back. From far off the renderer mixes a cell with what lies round it.
SKYLIGHT, DOOR, RAMP, BLACK = (832, 776, 128, 240), (688, 626, 116, 134), (832, 690, 180, 50), (832, 632, 180, 24)
AROUND = {SKYLIGHT: (64, 8), DOOR: (8, 8), RAMP: (12, 12), BLACK: (12, 12)}
CELLS_FROM = 612  # px: below it the front window's columns
BAY, CROSSBAR = 1.2, 0.05  # metres of skylight from bar to bar, and the bar (brief); the cell is half a bay, from bar to middle
SKY_GLASS, SKY_BAR, SKY_LIGHT = "#3A3935", "#504F4B", 0.10  # brief
SKY_TINT = 5.0, 4.5, 4.0  # its reflection's own colour, linear: a little warm, or the app's tone curve turns the mirrored sky blue (brief)
DOOR_SIZE, DOOR_FRAME, DOOR_GAP = (2.1, 2.4), 0.10, 0.03  # metres: the door's face, its frames, the line between its leaves (brief)
DOOR_GLASS, DOOR_PAINT, DOOR_LIGHT = "#454543", "#C3C5C6", (0.70, 0.35)  # light in the glass and in the frames (brief)
RAMP_TOP = 0.75  # the level at the ramp's bright end


def pane(number, height):
    """The place on the glass sheet of a height on a line between two panes, counted in columns."""
    return number / COLUMNS, height / HIGH


def spot(cell, across, up):
    """A place in a cell, both shares from 0 to 1, half a pixel inside its edge at most."""
    left, foot, wide, high = cell
    return (left + 0.5 + np.clip(across, 0, 1) * (wide - 1)) / SIZE, (foot + 0.5 + np.clip(up, 0, 1) * (high - 1)) / SIZE


def lit(level):
    """The place on the ramp with a level of light."""
    return spot(RAMP, level / RAMP_TOP, 0.5)


UNSEEN = spot(BLACK, 0.5, 0.5)  # for what no eye sees


# ================================================================ the plaster tile
def soft_noise(rng, waves, spread, upright):
    """Noise that wraps both ways, about -1 to 1, its marks drawn out upright by a factor."""
    turn = np.fft.fftfreq(SIZE) * SIZE
    size = np.hypot(turn[None, :], turn[:, None] * upright)
    kept = np.exp(-((np.log(np.maximum(size, 1e-3) / waves) / spread) ** 2))
    kept[0, 0] = 0
    return np.fft.ifft2(np.fft.fft2(rng.standard_normal((SIZE, SIZE))) * kept).real


def scaled(linear, change):
    """Colours made lighter by some L*, their tint kept: one colour and many changes, or a change for each."""
    linear = np.asarray(linear, float)
    light = linear @ (0.2126, 0.7152, 0.0722)
    return linear * ((np.cbrt(light) + np.asarray(change) / 116) ** 3 / light)[..., None]


def draw_plaster():
    """The tile's tones, as shares of the paint, its relief as a normal map, and the mean of those tones in linear light."""
    rng = np.random.default_rng(SEED)
    cloud = soft_noise(rng, *PATCHES, 2.0)
    cloud = np.clip(cloud / (2.2 * cloud.std()), -1, 1)
    paint = textures.to_linear(textures.rgb(PAINTS["plaster"][0]))
    tones = scaled(paint, (cloud - 1) * TILE_RANGE / 2)[..., 1] / paint[1]
    relief = soft_noise(rng, *TROWEL, 1.0)
    relief *= TROWEL_SLOPE / np.hypot(*np.gradient(relief, TILE / SIZE)).mean()
    return textures.to_srgb(np.repeat(tones[..., None], 3, axis=2)), textures.normal_map(relief, TILE, TILE), float(tones.mean())


# ================================================================ the glass sheet
def draw_panes():
    """Every column's pane: colour, light and bars."""
    rng = np.random.default_rng(SEED)
    at = (np.arange(SIZE) + 0.5) / SIZE
    column, height = np.floor(at * COLUMNS).astype(int), at * HIGH
    vary, glow_vary = rng.uniform(-1, 1, COLUMNS), rng.uniform(-1, 1, COLUMNS)
    # The front window is its own mirror image: the glass in the south pier's hole is that of the north one, turned round.
    vary[FRONT:] = (vary[FRONT:] + vary[FRONT:][::-1]) / 2
    stops = np.array([textures.rgb(c) for c in GLASS])
    colour, glow, bars = np.zeros((SIZE, SIZE, 3)), np.zeros((SIZE, SIZE, 3)), np.zeros((SIZE, SIZE))
    for (first, last, heights), (foot, head) in zip(BARS, REACH):
        mine = (column >= first) & (column < last)
        drawn = np.max([np.clip((BAR / 2 - np.abs(height - h)) * SIZE / HIGH + 0.5, 0, 1) for h in heights], axis=0)
        tone = np.column_stack([np.interp(height, (foot, (foot + head) / 2, head), stops[:, k]) for k in range(3)])
        level = np.interp(height, *zip(*SIDE_LIGHT)) if first < FRONT else np.full(SIZE, FRONT_LIGHT)
        for x in np.flatnonzero(mine):
            colour[:, x] = textures.to_srgb(scaled(textures.to_linear(tone), vary[column[x]] * PANES_VARY))
            share = 1 + (glow_vary[column[x]] * LIGHTS_VARY if first < FRONT else 0)
            glow[:, x] = (level * share * (1 - drawn))[:, None] * WARM
        bars[:, mine] = drawn[:, None]
    return textures.blend(colour, textures.rgb(DARK), bars), glow, bars


def draw_skylight(wide, high):
    """Half a bay of skylight, from its bar to its middle."""
    off = (np.arange(wide) + 0.5) / wide * BAY / 2
    bar = np.tile(np.clip((CROSSBAR / 2 - off) * wide / (BAY / 2) + 0.5, 0, 1), (high, 1))
    return textures.blend(textures.blank(wide, high, textures.rgb(SKY_GLASS)), textures.rgb(SKY_BAR), bar), SKY_LIGHT * (1 - bar), bar


def draw_door(wide, high):
    """Two leaves, each a pane in its frame, and the dark line between them."""
    across, up = ((np.arange(n) + 0.5) / n * size for n, size in zip((wide, high), DOOR_SIZE))
    leaf = np.abs(across - DOOR_SIZE[0] / 2)
    edge = lambda off, size: np.clip(off * size + 0.5, 0, 1)
    per = wide / DOOR_SIZE[0]
    pane_x = edge(np.minimum(leaf - DOOR_GAP / 2 - DOOR_FRAME, DOOR_SIZE[0] / 2 - DOOR_FRAME - leaf), per)
    pane_y = edge(np.minimum(up - DOOR_FRAME, DOOR_SIZE[1] - DOOR_FRAME - up), high / DOOR_SIZE[1])
    glass, gap = pane_y[:, None] * pane_x[None, :], np.tile(edge(DOOR_GAP / 2 - leaf, per), (high, 1))
    colour = textures.blend(textures.blank(wide, high, textures.rgb(DOOR_PAINT)), textures.rgb(DOOR_GLASS), glass)
    return (
        textures.blend(colour, textures.rgb(DARK), gap),
        (DOOR_LIGHT[1] + (DOOR_LIGHT[0] - DOOR_LIGHT[1]) * glass) * (1 - gap),
        np.zeros((high, wide)),
    )


def coloured(level):
    """Light of a level in the look guide's warm, or nearly neutral where it is faint."""
    share = np.clip((np.asarray(level)[..., None] - FAINT_UPTO[0]) / (FAINT_UPTO[1] - FAINT_UPTO[0]), 0, 1)
    return np.asarray(level)[..., None] * (FAINT + share * (WARM - FAINT))


def draw_sheet():
    """The glass sheet: colour, light at night, and where a bar is drawn."""
    colour, glow, bars = draw_panes()
    corner = (slice(CELLS_FROM, None), slice(int(np.ceil(FRONT / COLUMNS * SIZE)) + 8, None))
    colour[corner], glow[corner], bars[corner] = textures.rgb(SKY_GLASS), 0, 0
    for cell, (beside, over) in AROUND.items():
        left, foot, wide, high = cell
        if cell is SKYLIGHT:
            drawn = draw_skylight(wide, high)
        elif cell is DOOR:
            drawn = draw_door(wide, high)
        else:
            level = np.arange(wide) / (wide - 1) * RAMP_TOP if cell is RAMP else np.zeros(wide)
            drawn = textures.blank(wide, high, textures.rgb(GLASS[1])), np.tile(level, (high, 1)), np.zeros((high, wide))
        place = (slice(foot - over, foot + high + over), slice(left - beside, left + wide + beside))
        faces = drawn[0], coloured(drawn[1]), drawn[2]
        for sheet, part in zip((colour, glow, bars), faces):
            sheet[place] = np.pad(part, ((over, over), (beside, beside), (0, 0))[: part.ndim], mode="symmetric" if cell is SKYLIGHT else "edge")
    return colour, textures.to_srgb(glow), bars


def dull_bars(path):
    """Takes most of the glass's reflection off the bars drawn on it: the alpha of the sheet, which the glasses then name as their specularTexture.
    Blender's exporter cannot write that."""
    colour, _, bars = draw_sheet()
    tree, blocks = glb._take_apart(path)
    sheet = png(np.round(np.dstack([colour, 1 - (1 - BAR_SHINE) * bars])[::-1] * 255).astype(np.uint8))
    for made in (m for m in tree["materials"] if m["name"] in BARRED):
        texture = made["pbrMetallicRoughness"]["baseColorTexture"]
        block = tree["images"][tree["textures"][texture["index"]]["source"]]["bufferView"]
        blocks[block] = sheet
        tree["bufferViews"][block]["byteLength"] = len(sheet)
        made["extensions"]["KHR_materials_specular"]["specularTexture"] = dict(texture)
    glb._put_together(path, tree, blocks)


def make_materials():
    """The brief's nine paints by name."""
    colour, glow, _ = draw_sheet()
    sheet = {"base": textures.image("glass_base", colour), "glow_image": textures.image("glass_glow", glow)}
    tile, relief, mean = draw_plaster()
    images = dict.fromkeys(SHEETED, sheet) | {"lit_plaster": {"glow_image": sheet["glow_image"]}, "sign_red": {"glow": LETTERS_GLOW}}
    images["skylight"] = sheet | {"tint": SKY_TINT}
    images["plaster"] = {"base": textures.image("plaster_base", tile), "normal": textures.image("plaster_normal", relief, data=True)}
    made = {}
    for name, (paint, rough, shine) in PAINTS.items():
        if name == "plaster":  # the tile's tones lie under 1: the paint makes up for their mean
            paint = "#" + "".join(f"{round(c * 255):02X}" for c in textures.to_srgb(textures.to_linear(textures.rgb(paint)) / mean))
        made[name] = textures.material(name, paint, rough, reflection=shine, **images.get(name, {}))
    return made
