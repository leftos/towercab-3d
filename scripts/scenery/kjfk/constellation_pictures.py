"""The one sheet of the KJFK Constellation and its six materials.

The sheet holds the metal's colour, hardly uneven, and the glass of the windows with the cockpit's bars. Its alpha takes the glass's reflection
off the bars, which the glass names as its specularTexture. Its rows from below: windows; the body from keel to crown; the tops of wing and tail
plane. Along u the metal wraps every 8 m.

"brief" is docs/modelling/briefs/kjfk-constellation.md; "chosen" was settled here and judged on the stills. Every pixel is computed.
"""

import numpy as np
from common import glb, textures
from kjfk.constellation_plan import COCKPIT_BAR
from kjfk.tower_pictures import png

# ---------------------------------------------------------------- paints: colour, roughness, metallic, reflection seen squarely (brief)
# The metal mirrors the sky: with the neutral #B9BDC1 it came out at C* 9 to 14 in the app, so its own colour is warm.
# The body has one metal from keel to crown: a matter crown parted from the sides by 13 to 15 L*. The level tops of wing and tail plane need the
# matter one: with 0.70 they came out at L* 92 toward the sun.
PAINTS = {
    "bare_metal": ("#D0CABF", 0.70, 1.0, 1.0),
    "metal_top": ("#D0CABF", 0.88, 1.0, 1.0),
    "black_rubber": ("#2D3034", 0.85, 0.0, 1.0),
    "aircraft_glass": ("#161C20", 0.12, 0.0, 2.0),
    "blade_grey": ("#8F9498", 0.60, 0.0, 1.0),
    "pale_part": ("#C3C5C6", 0.70, 0.0, 1.0),
}
METALS = ("bare_metal", "metal_top")
METAL_LIGHT = (0.066,) * 3  # linear, at night only: lamps on the apron light the aircraft (April 2023). Without it the metal mirrors a black sky
PLAIN = ("black_rubber", "blade_grey", "pale_part")  # no picture at all

SIZE, ALONG = 1024, 8.0  # px; metres of metal across the sheet
BODY, TOPS = (240, 752), (768, 944)  # rows of pixels: keel to crown; front to rear edge of wing and tail plane
FLAT_DEEP = 26.0  # metres from wing to tail that the rows of a flat part hold: the sheet is so even that stretching it shows nothing (chosen)
PANES, WINDOW = [(8 + 212 * k, 8, 208 + 212 * k, 176) for k in range(4)], (868, 8, 1012, 176)  # left, foot, right, head of each piece of glass
GLASS_HEAD = "#2A3338"  # look guide, section 4
GLASS_ALONG = 0.3  # how much of its reflection glass keeps when one looks along it: at 1 the cockpit's panes, which lie back, mirrored the whole sky
VARY, SEED, GRID = 0.6, 1958, (12, 9)  # L* either way; how many soft patches along and up the sheet (chosen)
BAR_SHINE = 0.10  # what a bar keeps of the glass's reflection (chosen, as on the Flight Center)


# ================================================================ where the parts lie on the sheet
def body_place(s, part):
    """part runs from 0 at the keel to 1 at the crown."""
    return s / ALONG, (BODY[0] + part * (BODY[1] - BODY[0])) / SIZE


def flat_place(material, along, back):
    """A place on wing, tail plane or fin: along its length, and back from the front."""
    if material in PLAIN:
        return 0.0, 0.0
    part = min(max((back + 5.0) / FLAT_DEEP, 0), 1)
    if material == "bare_metal":
        return body_place(along, 0.05 + 0.5 * part)
    return along / ALONG, (TOPS[0] + 4 + part * (TOPS[1] - TOPS[0] - 8)) / SIZE


def round_place(material, along, part):
    """A place on an engine, a hub or a scoop, which are all bare metal."""
    return (0.0, 0.0) if material in PLAIN else body_place(along, 0.1 + 0.45 * part)


def _in(box, x, y):
    left, foot, right, head = box
    return (left + x * (right - left)) / SIZE, (foot + y * (head - foot)) / SIZE


def pane_place(number, x, y):
    return _in(PANES[number], x, y)


def window_place(x, y):
    return _in(WINDOW, x, y)


# ================================================================ the sheet
def patches():
    """A soft unevenness of the metal, from -1 to 1, that wraps both ways."""
    grid = np.random.default_rng(SEED).uniform(-1, 1, GRID[::-1])
    rows, columns = (np.arange(SIZE) * n / SIZE for n in GRID[::-1])
    ease = lambda t: t * t * (3 - 2 * t)
    (r, fr), (c, fc) = ((np.floor(x).astype(int), ease(x % 1)) for x in (rows, columns))
    take = lambda a, b: grid[(r + a) % GRID[1]][:, (c + b) % GRID[0]]
    upper, lower = (take(a, 0) * (1 - fc) + take(a, 1) * fc for a in (1, 0))
    return lower * (1 - fr[:, None]) + upper * fr[:, None]


def draw_base(sizes):
    """The colours, and where a bar lies over the glass. sizes are the widths and heights of the cockpit's panes in metres."""
    paint = textures.to_linear(textures.rgb(PAINTS["bare_metal"][0]))
    light = 116 * np.cbrt(paint @ (0.2126, 0.7152, 0.0722)) - 16
    tone = ((light + VARY * patches() + 16) / (light + 16)) ** 3
    colour, bars = textures.to_srgb(paint * tone[..., None]), np.zeros((SIZE, SIZE))
    sill, head = textures.rgb(PAINTS["aircraft_glass"][0]), textures.rgb(GLASS_HEAD)
    for (left, foot, right, top), size in zip([*PANES, WINDOW], [*sizes, None]):
        up = np.clip((np.arange(foot - 4, top + 4) - foot + 0.5) / (top - foot), 0, 1)
        colour[foot - 4 : top + 4, left - 4 : right + 4] = (sill + (head - sill) * up[:, None])[:, None]
        if size:
            bars[foot - 4 : top + 4, left - 4 : right + 4] = edges(right - left, top - foot, size)
    return textures.blend(colour, textures.rgb(PAINTS["bare_metal"][0]), bars), bars


def edges(wide, high, size):
    """Half a bar along each side of a pane, with the gutter of 4 px round it: 1 on the bar, 0 on the glass."""
    off = [(np.minimum(at, pixels - at)) * metres / pixels for at, pixels, metres in
           ((np.arange(-4, n + 4) + 0.5, n, m) for n, m in ((wide, size[0]), (high, size[1])))]  # fmt: skip
    covered = [np.clip((COCKPIT_BAR / 2 - o) * n / m + 0.5, 0, 1) for o, n, m in zip(off, (wide, high), size)]
    return np.maximum(covered[0][None, :], covered[1][:, None])


# ================================================================ materials
def make_materials(sizes):
    base = textures.image("sheet_base", draw_base(sizes)[0])
    made = {name: textures.material(name, "#FFFFFF", PAINTS[name][1], PAINTS[name][2], base=base, glow=METAL_LIGHT) for name in METALS}
    _, rough, _, shine = PAINTS["aircraft_glass"]
    made["aircraft_glass"] = textures.material(
        "aircraft_glass", "#FFFFFF", rough, base=base, reflection=GLASS_ALONG, tint=(shine / GLASS_ALONG,) * 3
    )  # fmt: skip
    for name in PLAIN:
        colour, rough, shiny, shine = PAINTS[name]
        made[name] = textures.material(name, colour, rough, shiny, reflection=shine)
    return {name: made[name] for name in PAINTS}


def finish(path, sizes):
    """What Blender's exporter cannot write: the bars lose most of the glass's reflection through the alpha of the sheet."""
    colour, bars = draw_base(sizes)
    tree, blocks = glb._take_apart(path)
    sheet = png(np.round(np.dstack([colour, 1 - (1 - BAR_SHINE) * bars])[::-1] * 255).astype(np.uint8))
    made = next(m for m in tree["materials"] if m["name"] == "aircraft_glass")
    texture = made["pbrMetallicRoughness"]["baseColorTexture"]
    block = tree["images"][tree["textures"][texture["index"]]["source"]]["bufferView"]
    blocks[block] = sheet
    tree["bufferViews"][block]["byteLength"] = len(sheet)
    made["extensions"]["KHR_materials_specular"]["specularTexture"] = dict(texture)
    glb._put_together(path, tree, blocks)
