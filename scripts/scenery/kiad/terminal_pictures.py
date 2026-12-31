"""The Main Terminal's two pictures, the concrete tile and the sheet with all else, and the materials that read them."""

import numpy as np
from common import textures
from common.textures import blend, line, rgb, to_srgb
from kiad.terminal_sizes import (
    CANOPY_LIGHT,
    COOL,
    CORRIDOR_LIGHT,
    DOOR_LEVELS,
    DOOR_LIGHT,
    DOOR_PANES,
    FLOOR,
    GLOWS,
    HALL_HEAD,
    HALL_LIGHT,
    HALL_SHARE,
    HALL_SILL,
    JOINT,
    LOW_GLASS,
    MATERIALS,
    ROAD_WALL_LIGHT,
    SHEETED,
    SHELL_GLOW,
    SHELL_OWN,
    SKYLIGHT,
    SKYLIGHT_LIGHT,
    TEETH,
    TEETH_BAR,
    TEETH_BAR_WIDE,
    TEETH_CROSS,
    TEETH_PANE,
    TEETH_U,
    TILE,
    TILED,
    TIP_LIGHT,
    UNDER_LIGHT,
)

SHEET = 2048, 1024
GUTTER = 10  # pixels of a strip's own edge colour round it
HALL_PANES, CORRIDOR_PANES = 12, 16
RIBS = 24  # on the 28 m of skylight that the sheet is wide
RECTS = {  # left, foot, width, height in pixels. The first three run round the sheet
    "corridor_lit": (0, 12, 2048, 234), "corridor_dark": (0, 268, 2048, 234), "skylight": (0, 524, 2048, 80),
    "hall": (12, 628, 576, 384), "end": (612, 628, 96, 384), "joint_lit": (732, 628, 128, 384), "joint_dark": (884, 628, 128, 384),
    "door": (1508, 628, 384, 96), "spot": (1156, 628, 64, 64), "plain": (1244, 628, 64, 64), "road_wall": (1332, 628, 64, 64),
    "canopy": (1420, 628, 64, 64), "teeth": (1028, 746, 720, 264),
}  # fmt: skip


def on_sheet(name, across, up):
    """A place on one piece of the sheet, by its shares of the piece's width and height."""
    left, foot, wide, high = RECTS[name]
    across, up = min(max(across, 0), 1), min(max(up, 0), 1)
    return (left + 0.5 + across * (wide - 1)) / SHEET[0], (foot + 0.5 + up * (high - 1)) / SHEET[1]


def along_sheet(name, turns, up):
    """A place on a strip that runs round the sheet: turns counts the sheet's widths."""
    _, foot, _, high = RECTS[name]
    return turns, (foot + 0.5 + min(max(up, 0), 1) * (high - 1)) / SHEET[1]


PLAIN = on_sheet("plain", 0.5, 0.5)
HALL_SPAN = 4.1, 19.8  # the heights between which the hall's panes lie on the sheet


def pane_on(pane, part, h):
    """A place on one of the hall panes drawn on the sheet, by its share of the pane's width and its height over the apron."""
    return on_sheet("hall", (pane + part) / HALL_PANES, (h - HALL_SPAN[0]) / (HALL_SPAN[1] - HALL_SPAN[0]))


def hall_share(h):
    """How bright the hall's glass is at a height, as a share of its light at the head."""
    return np.interp(h, *zip(*HALL_SHARE, strict=True))


def lay(sheet, name, pixels):
    """Puts one piece on the sheet, with its own edge carried on round it."""
    left, foot, wide, high = RECTS[name]
    pixels = np.broadcast_to(pixels, (high, wide, 3))
    if wide == SHEET[0]:
        sheet[foot - GUTTER : foot + high + GUTTER] = np.pad(pixels, ((GUTTER, GUTTER), (0, 0), (0, 0)), "edge")
    else:
        around = np.pad(pixels, ((GUTTER, GUTTER), (GUTTER, GUTTER), (0, 0)), "edge")
        sheet[foot - GUTTER : foot + high + GUTTER, left - GUTTER : left + wide + GUTTER] = around


def every(size, count, half):
    """How much of evenly spaced lines covers each pixel along a strip that runs round."""
    pitch = size / count
    at = (np.arange(size) + 0.5) % pitch
    return np.clip(half + 0.5 - np.minimum(at, pitch - at), 0, 1)


def bar_cover(away, scale):
    """How much of the glass roof's bars covers each pixel, by its distance from the nearest one in metres and the pixels to a metre."""
    return np.clip((TEETH_BAR_WIDE / 2 - away) * scale + 0.5, 0, 1)


def draw_sheet(section):
    """The sheet's colour, its relief in metres, and its light at night in linear numbers."""
    base, relief, light = np.ones((SHEET[1], SHEET[0], 3)), np.zeros((SHEET[1], SHEET[0], 3)), np.zeros((SHEET[1], SHEET[0], 3))
    up = lambda name: np.linspace(0, 1, RECTS[name][3])[:, None, None]
    # The corridor's glass: bars between the panes, at sill and head, and one half way.
    for name, level in (("corridor_lit", CORRIDOR_LIGHT), ("corridor_dark", 0 * COOL)):
        _, _, wide, high = RECTS[name]
        rows = np.arange(high) + 0.5
        bars = np.maximum(every(wide, CORRIDOR_PANES, 3.5)[None, :], np.clip(5.5 - np.minimum(rows, high - rows), 0, 1)[:, None])
        glass = LOW_GLASS * (0.92 + 0.16 * up(name))
        lay(base, name, blend(np.broadcast_to(glass, (high, wide, 3)), rgb("#3A3C3E"), bars))
        lay(relief, name, 0.02 * bars[..., None])
        lay(light, name, level * (1 - bars[..., None]) * (0.92 + 0.16 * up(name)))
    _, _, wide, high = RECTS["skylight"]
    ribs = np.broadcast_to(every(wide, RIBS, 2.5)[None, :], (high, wide))
    lay(base, "skylight", 1 - 0.30 * ribs[..., None])
    lay(relief, "skylight", 0.02 * ribs[..., None])
    lay(light, "skylight", SKYLIGHT_LIGHT * (1 - ribs[..., None]))
    # The glass teeth seen from above, their bars where the slopes break and between.
    _, _, wide, high = RECTS["teeth"]
    (south, _), (north, _) = TEETH[0], TEETH[-1]
    across = np.abs((np.linspace(-TEETH_U, TEETH_U, wide) + TEETH_PANE / 2) % TEETH_PANE - TEETH_PANE / 2)
    along = np.abs(np.linspace(south, north, high)[:, None] - TEETH_CROSS).min(axis=1)
    bars = np.maximum(bar_cover(across, wide / 2 / TEETH_U)[None, :], bar_cover(along, high / (north - south))[:, None])
    lay(base, "teeth", blend(np.broadcast_to(SKYLIGHT, (high, wide, 3)), TEETH_BAR, bars))
    lay(relief, "teeth", 0.02 * bars[..., None])
    lay(light, "teeth", SKYLIGHT_LIGHT * (1 - bars[..., None]))
    # The hall's panes, each a little lighter or darker than the next.
    _, _, wide, high = RECTS["hall"]
    tone = np.repeat(1 + 0.07 * np.array([0, 1, -0.6, 0.3, -1, 0.7, -0.2, 0.9, -0.8, 0.1, 0.5, -0.4]), wide // HALL_PANES)[None, :, None]
    heights = HALL_SPAN[0] + (HALL_SPAN[1] - HALL_SPAN[0]) * up("hall")
    lay(base, "hall", (HALL_SILL + (HALL_HEAD - HALL_SILL) * np.clip((heights - FLOOR) / (HALL_SHARE[-1][0] - FLOOR), 0, 1)) * tone)
    lay(light, "hall", HALL_LIGHT * hall_share(heights) * np.ones((1, wide, 1)))
    lay(base, "door", HALL_SILL + (HALL_HEAD - HALL_SILL) * up("door"))
    lay(light, "door", np.repeat(DOOR_LEVELS, RECTS["door"][2] // DOOR_PANES)[None, :, None] * DOOR_LIGHT)
    lay(base, "spot", HALL_SILL)
    lay(light, "road_wall", ROAD_WALL_LIGHT)
    lay(light, "canopy", CANOPY_LIGHT)
    # The shell: its joints, and the light on its underside by the place there. On the lips' outsides it fades evenly to the tips.
    dense = np.arange(UNDER_LIGHT[0][0], UNDER_LIGHT[-1][0] + 0.1, 0.5)
    lit = np.interp(dense, *zip(*UNDER_LIGHT, strict=True))
    level = np.interp(up("end").ravel(), (0, *(section.share_at(v) for v in dense), 1), (TIP_LIGHT[0], *lit, TIP_LIGHT[1]))
    level = level[:, None, None] * SHELL_OWN * SHELL_GLOW
    _, _, wide, high = RECTS["end"]
    lay(light, "end", level * np.ones((1, wide, 1)))
    joint = line(RECTS["joint_lit"][2], RECTS["joint_lit"][2] / 2, 2.2, 2.0)[None, :, None]
    for name in ("joint_lit", "joint_dark"):
        lay(base, name, np.broadcast_to(1 - (1 - 0.88) * joint, (high, joint.shape[1], 3)))
        lay(relief, name, np.broadcast_to(-0.01 * joint, (high, joint.shape[1], 3)))
    lay(light, "joint_lit", level * np.ones((1, joint.shape[1], 1)))
    return base, relief[..., 0], light


def draw_tile():
    """Cast concrete, two fields high: a faint tooled grain, and a level joint every 3.4 m."""
    size, rng = 1024, np.random.default_rng(3)

    def cloud(cells):
        """Even noise that wraps, with so many bumps along the tile."""
        net = rng.standard_normal((cells, cells))
        at = np.arange(size) * cells / size
        i, f = np.floor(at).astype(int), at % 1
        f = f * f * (3 - 2 * f)
        a, b = net[i % cells], net[(i + 1) % cells]
        rows = a * (1 - f)[:, None] + b * f[:, None]
        return rows[:, i % cells] * (1 - f) + rows[:, (i + 1) % cells] * f

    rows = (line(size, 0, 1.0, 1.6) + line(size, size / 2, 1.0, 1.6))[:, None]
    tone = 1 + 0.004 * cloud(13) + 0.006 * cloud(37) + 0.006 * cloud(110)
    tone = np.clip(np.round(tone * 128) / 128, 0, 1.03) / 1.03
    colour = np.repeat((tone * (1 - (1 - JOINT) * rows))[..., None], 3, axis=2)
    relief = 0.00045 * cloud(150) + 0.00015 * cloud(330) - 0.003 * rows
    normal = textures.normal_map(relief, TILE, TILE)
    return colour, np.round((normal - 0.5) * 80) / 80 + 0.5  # few steps, so that the picture stays small in the file


def make_materials(section):
    colour, normal = draw_tile()
    base, relief, light = draw_sheet(section)
    tile = {"base": textures.image("concrete", colour), "normal": textures.image("concrete relief", np.clip(normal, 0, 1), data=True)}
    raised = textures.normal_map(relief, SHEET[0] / 100, SHEET[1] / 100, wrap=False)
    sheet = {"base": textures.image("sheet", base), "normal": textures.image("sheet relief", raised, data=True)}
    glow = textures.image("sheet light", np.clip(to_srgb(light), 0, 1))
    made = {}
    for name, (paint, rough, reflection) in MATERIALS.items():
        extra = tile if name in TILED else sheet if name in SHEETED else {}
        if name in SHEETED and name != "low_glass":  # its bars alone stand out; without a relief the others need no tangents in the file
            extra = {"base": sheet["base"]}
        if name in SHEETED and name != "roof_white":
            extra = extra | {"glow_image": glow}
        if name in GLOWS:
            extra = extra | {"glow": GLOWS[name]}
        made[name] = textures.material(name, paint, rough, reflection=reflection, **extra)
    return made
