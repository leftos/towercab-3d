"""Draws the pictures of a tower cab from boxes, lines and capitals, lays them in images, and places the monitors. For an airport's cab.py.

Nothing on a screen can be read as a callsign, a name or a report. What names an airport is an argument.
"""

import math
import tempfile
from dataclasses import dataclass
from itertools import pairwise
from pathlib import Path

import bpy
import numpy as np

from common import textures
from common.cab_parts import facing, upright_face

BEFORE = 0.001  # metres every screen stands before what is behind it
PHOTO_QUALITY = 90  # how well a sheet of photos is kept as JPEG
PHOTO_EDGE = 6  # pixels of its own edge colour round each photo in the sheet

LIGHTEST = "#A8A8A4"  # nothing on a screen is lighter, or it blinds the cab at night
GREY_BAR, DARK_BAR = "#6A6C6A", "#3A3B3A"  # bars that stand for lines of writing
AMBER, GREEN, BLUE = "#A89A30", "#2C6A34", "#24408A"
RADAR_GROUND, RADAR_INK, RADAR_TARGET = "#050606", "#7E8A80", "#A0A09C"
FLOW_SCALES, FLOW_WIDE = (0.38, 0.55, 0.70, 0.78, 0.86, 0.94), 0.015
VOICE_KEYS, VOICE_GREEN = (9, 7), (3, 4)  # columns and rows of keys; the columns with a green bar
DIGIT_RED, DIGIT_GROUND = "#A82A22", "#120606"
RANGE_INK, RANGE_GROUND = "#8FA0A4", "#0A0C14"
LANDING_CORNER = 6  # units cut off each corner of a frame

CARPET_LOOPS = (3.5, 9.0), (2.0, 3.5)  # loops and their threads, waves in pixels of 2 mm
LAMINATE_FLECKS, FLECK = (2.0, 4.0), 5.0  # L* up and down
WOOD_GRAIN, WOOD_DEPTH = (3.0, 40.0, 160.0), 4.0  # waves across the grain, shortest and longest, and shortest along it, pixels
CEILING_LINE = 0.02
SEEDS = {"carpet": 11, "laminate": 12, "wood": 13}

# Capitals as strokes on a grid 4 wide and 6 high: each word is one line through points, two figures a point, right and up.
STROKES = {
    "0": "100105163645413010",
    "1": "152620",
    "2": "05163645440040",
    "3": "0516364544334241301001 1333",
    "4": "30360242",
    "5": "460603334241301001",
    "6": "4536160501103041423303",
    "7": "064610",
    "8": "13040516364544331302011030414233",
    "9": "4313040516364541301001",
    "A": "002640 1232",
    "B": "00063645443303 3342413000",
    "C": "4536160501103041",
    "D": "00062644422000",
    "E": "46060040 0333",
    "F": "460600 0333",
    "G": "45361605011030414323",
    "H": "0006 4046 0343",
    "I": "2026",
    "K": "0006 4602 1340",
    "L": "060040",
    "M": "0006234640",
    "N": "00064046",
    "O": "100105163645413010",
    "P": "00063645443303",
    "R": "00063645443303 2340",
    "S": "453616050413334241301001",
    "T": "0646 2026",
    "U": "060110304146",
    "V": "062046",
    "W": "0610233046",
    "X": "0046 0640",
    "Y": "062346 2023",
    "Z": "06460040",
    "/": "0046",
    "-": "1333",
    ".": "2021",
    ":": "2122 2425",
    " ": "",
}
LETTER_STEP, LEAST_LETTER = 5.6, 6  # from one letter to the next, on that grid; pixels under which writing is a bar


@dataclass(frozen=True)
class LandingPanel:
    """What is drawn on the front of a landing-system panel, in units of its size."""

    size: tuple  # wide and high
    frames: tuple  # left, top, right, bottom
    words: tuple  # left, top, height, words
    lamps: tuple  # right, down, and which of the lamps of its LandingPaints
    digits: tuple  # the window of the red digits, in the 840 by 560 pixels of the panel's photo


@dataclass(frozen=True)
class LandingPaints:
    """The paints (hex) of a landing-system panel."""

    ground: str
    ink: str  # lines and words
    screw: str
    lamps: tuple  # of each kind the colour and how many pixels it is across


@dataclass(frozen=True)
class TilePaints:
    """The paints (hex) of the pictures that tile."""

    carpet: tuple  # darkest, middle, lightest
    laminate: str
    wood: str
    ceiling: str
    ceiling_line: str


@dataclass(frozen=True)
class Sheets:
    """Where each picture lies in the two sheets that hold several, the one named screens and the one named pictures."""

    places: dict  # by name: left, top, width and height in pixels
    on_screens: tuple  # names of those that lie on the sheet of the screens
    pictures: int  # pixels a side of each sheet
    screens: int


class Sheet:
    """A picture made of boxes, lines and capitals, as rows from the top. Every place counts in units of a part of it."""

    def __init__(self, wide, high, colour):
        self.pixels = textures.blank(wide, high, textures.rgb(colour))

    def part(self, left, top, wide, high, units=(1.0, 1.0)):
        """The function that turns units of a part of the picture, given in pixels, into pixels."""
        return lambda x, y: (left + x / units[0] * wide, top + y / units[1] * high)

    def box(self, corners, colour):
        """A filled box between two corners in pixels: left, top, right, bottom."""
        left, top, right, bottom = (round(c) for c in corners)
        self.pixels[top:bottom, left:right] = textures.rgb(colour)

    def line(self, points, thick, colour):
        """A line through points, with soft edges."""
        for a, b in pairwise(np.asarray(points, float)):
            low, high = np.floor(np.minimum(a, b) - thick - 1).astype(int), np.ceil(np.maximum(a, b) + thick + 1).astype(int)
            low = np.maximum(low, 0)
            high = np.maximum(np.minimum(high, self.pixels.shape[1::-1]), low)
            y, x = np.mgrid[low[1] : high[1], low[0] : high[0]] + 0.5
            way = b - a
            along = np.clip(((x - a[0]) * way[0] + (y - a[1]) * way[1]) / max(way @ way, 1e-9), 0, 1)
            off = np.hypot(x - a[0] - along * way[0], y - a[1] - along * way[1])
            part = np.s_[low[1] : high[1], low[0] : high[0]]
            self.pixels[part] = textures.blend(self.pixels[part], textures.rgb(colour), np.clip(thick / 2 + 0.5 - off, 0, 1))

    def ring(self, corners, thick, colour):
        left, top, right, bottom = corners
        self.line([(left, top), (right, top), (right, bottom), (left, bottom), (left, top)], thick, colour)

    def text(self, place, high, words, colour, narrow=1.0):
        """Capitals drawn from strokes; place is their top left corner in pixels. Too small to be read, they are one bar."""
        left, top = place
        across, up = high / 6 * narrow, high / 6
        if high < LEAST_LETTER:
            self.box((left, top, left + LETTER_STEP * across * len(words), top + high), colour)
            return
        for i, letter in enumerate(words):
            for stroke in STROKES[letter].split():
                points = [
                    (left + (i * LETTER_STEP + int(a)) * across, top + (6 - int(b)) * up) for a, b in zip(stroke[::2], stroke[1::2], strict=True)
                ]
                self.line(points, max(high / 7, 1.1), colour)

    def middle(self, corners, high, words, colour, narrow=1.0):
        """Capitals in the middle of a box."""
        left, top, right, bottom = corners
        wide = (LETTER_STEP * (len(words) - 1) + 4) * high / 6 * narrow
        self.text(((left + right - wide) / 2, (top + bottom - high) / 2), high, words, colour, narrow)

    def writing(self, corners, rows, colour, fill=0.55):
        """Rows of bars that stand for lines of writing, each a few words long; the lengths repeat on every run."""
        left, top, right, bottom = corners
        step = (bottom - top) / rows
        for row in range(rows):
            x, words = left, 3 + (row * 5) % 4
            for word in range(words):
                long = (right - left) * (0.07 + 0.035 * ((row * 3 + word * 7) % 5))
                if x + long > right:
                    break
                self.box((x, top + row * step, x + long, top + (row + fill) * step), colour)
                x += long + (right - left) * 0.02

    def paste(self, left, top, pixels):
        high, wide = pixels.shape[:2]
        self.pixels[top : top + high, left : left + wide] = pixels


def fitted(place, high, words, narrow):
    """The height and the width factor of a word in the middle of a place, given wide and high in pixels.

    They are those asked for, or as much less as leaves the word's lines, a seventh of its height thick, two pixels free on every side.
    """
    room, up = place[0] - 4, place[1] - 4
    high = min(high, up * 7 / 8)
    return high, min(narrow, (room - high / 7) / ((LETTER_STEP * (len(words) - 1) + 4) * high / 6))


def scaled(corners, size):
    return tuple(c * size for c in corners)


# ================================================================ the monitors' pictures
def draw_radar(lines, size, targets):
    """The author's radar map, drawn anew from where its lines lie, with targets at places in pixels and no callsign."""
    made = Sheet(size, size, RADAR_GROUND)
    made.pixels = textures.blend(made.pixels, textures.rgb(RADAR_INK), lines / 255)
    for x, y in targets:
        made.box((x - 4, y - 4, x + 4, y + 4), RADAR_TARGET)
        made.box((x + 12, y - 12, x + 42, y - 8), RADAR_TARGET)
    return made


def draw_info(size, tower):
    """The information screen: buttons, wind and pressure, two reports and four notes, none of which can be read. tower is the name over them."""
    made, at = Sheet(size, size, "#6F6B63"), lambda *corners: scaled(corners, size)
    for k in range(10):
        top = 0.092 + 0.0895 * k
        box, paint = at(0.012, top, 0.118, top + 0.080), {0: BLUE, 5: "#A83C2C"}.get(k, "#8A867C")
        made.box(box, "#4C4943")
        made.box((box[0], box[1], box[2] - 3, box[3] - 3), paint)
        for row in range(1 + k % 2):
            y, wide = top + 0.034 - 0.012 * (k % 2) + 0.024 * row, 0.030 - 0.006 * ((k + row) % 3)
            made.box(at(0.065 - wide, y, 0.065 + wide, y + 0.012), LIGHTEST if k in (0, 5) else DARK_BAR)
    for left, right, words, high in ((0.150, 0.462, "000/00", 58), (0.470, 0.752, tower, 29), (0.760, 0.985, "29.92", 58)):
        made.box(at(left, 0.092, right, 0.180), "#0A0B0A")
        made.middle(at(left, 0.092, right, 0.180), high, words, AMBER, 0.74)
    for top in (0.198, 0.312):
        made.box(at(0.150, top, 0.985, top + 0.104), "#0A0B0A")
        made.writing(at(0.162, top + 0.018, 0.900, top + 0.100), 2, AMBER, 0.42)
    for box, rows in (
        ((0.150, 0.434, 0.562, 0.482), 1),
        ((0.150, 0.494, 0.562, 0.732), 4),
        ((0.150, 0.852, 0.562, 0.985), 2),
        ((0.576, 0.434, 0.985, 0.985), 6),
    ):
        made.box(at(*box), LIGHTEST)
        left, top, right, _ = box
        made.writing(at(left + 0.012, top + 0.014, right - 0.05, top + 0.014 + 0.050 * rows), rows, GREY_BAR, 0.40)
    made.box(at(0.150, 0.744, 0.562, 0.840), BLUE)
    made.writing(at(0.162, 0.780, 0.500, 0.830), 1, AMBER, 0.45)
    return made


def draw_flow(size):
    """The planning screen: two tables, and six upright scales in runs of green and yellow, one of them with some red."""
    made, at = Sheet(size, size, "#050505"), lambda *corners: scaled(corners, size)
    made.box(at(0, 0, 1, 0.022), "#2A2C2E")
    for top, bottom, rows in ((0.05, 0.46, 13), (0.50, 0.92, 13)):
        made.ring(at(0.006, top, 0.300, bottom), 1.0, "#55585A")
        made.box(at(0.006, top, 0.300, top + 0.024), "#3A3C3E")
        for row in range(rows):
            y = top + 0.040 + 0.028 * row
            for column in range(4):
                if (row * 3 + column * 5) % 7 and row < rows - 3:
                    made.box(at(0.016 + 0.072 * column, y, 0.060 + 0.072 * column + 0.004 * ((row + column) % 3), y + 0.011), GREY_BAR)
    draw_flow_scales(made, at)
    return made


def draw_flow_scales(made, at):
    for k, x in enumerate(FLOW_SCALES):
        y, runs = 0.06, [0.05 + 0.021 * ((k * 5 + i * 3) % 6) for i in range(12)]
        for i, run in enumerate(runs):
            paint = "#8A2C24" if (k, i) == (3, 3) else (GREEN, AMBER)[(i + k) % 2]
            made.box(at(x - FLOW_WIDE / 2, y, x + FLOW_WIDE / 2, min(y + run, 0.90)), paint)
            y = min(y + run, 0.90)
        for side in (-1, 1):
            made.line([at(x + side * 0.013, 0.06), at(x + side * 0.013, 0.90)], 1.0, "#8F9498")
        for tick in np.arange(0.06, 0.91, 0.028):
            made.line([at(x + 0.013, tick), at(x + 0.020, tick)], 1.0, "#8F9498")
        made.box(at(x - 0.022, 0.92, x + 0.022, 0.932), LIGHTEST)


def draw_clearance(size):
    made, at = Sheet(size, size, LIGHTEST), lambda *corners: scaled(corners, size)
    made.box(at(0, 0, 1, 0.05), "#2A2C2E")
    for k in range(5):
        made.box(at(0.60 + 0.079 * k, 0.010, 0.668 + 0.079 * k, 0.040), "#2C7A34")
    made.box(at(0, 0.05, 1, 0.09), GREEN)
    made.middle(at(0, 0.05, 1, 0.09), 12, "D-ATIS", LIGHTEST)
    made.writing(at(0.05, 0.13, 0.95, 0.27), 3, GREY_BAR, 0.36)
    made.ring(at(0.03, 0.115, 0.97, 0.285), 1.0, "#8F9498")
    made.writing(at(0.05, 0.36, 0.95, 0.69), 7, GREY_BAR, 0.36)
    made.ring(at(0.03, 0.34, 0.97, 0.72), 1.0, "#8F9498")
    made.line([at(0.03, 0.88), at(0.97, 0.88)], 1.5, GREEN)
    return made


def draw_lights(size, runways, room):
    """The airfield lights screen: the runways, north up, and the keys beside them.

    runways holds the bearing and metres of both ends of each from the tower, room the part of the screen they fill: left, top, right, bottom.
    """
    made, at = Sheet(size, size, "#18284A"), lambda *corners: scaled(corners, size)
    ends = np.array([[(d * math.sin(math.radians(b)), -d * math.cos(math.radians(b))) for b, d in runway] for runway in runways])
    low, high = ends.min((0, 1)), ends.max((0, 1))
    room = np.array(room).reshape(2, 2)
    scale = ((room[1] - room[0]) / (high - low)).min()
    for runway in room.mean(0) + (ends - (low + high) / 2) * scale:
        made.line(runway * size, 6.0, "#8A8A88")
    for k in range(16):
        left, top = 0.80 + 0.095 * (k % 2), 0.06 + 0.098 * (k // 2)
        made.box(at(left, top, left + 0.082, top + 0.080), "#2C7A34" if k in (1, 4, 5, 10, 13) else LIGHTEST)
        made.box(at(left + 0.018, top + 0.034, left + 0.064, top + 0.046), DARK_BAR)
    for k in range(5):
        made.box(at(0.10 + 0.112 * k, 0.05, 0.20 + 0.112 * k, 0.125), "#2C7A34" if k == 0 else LIGHTEST)
        made.box(at(0.122 + 0.112 * k, 0.082, 0.178 + 0.112 * k, 0.094), DARK_BAR)
    made.box(at(0.895, 0.880, 0.977, 0.960), "#A02C24")
    return made


def draw_desk(size):
    made, at = Sheet(size, size, "#2E4A5E"), lambda *corners: scaled(corners, size)
    made.box(at(0, 0.96, 1, 1), "#6A6E70")
    made.box(at(0.13, 0.11, 0.89, 0.83), "#1E2A34")
    made.box(at(0.133, 0.150, 0.887, 0.827), "#8F9498")
    made.box(at(0.150, 0.190, 0.870, 0.225), "#6A7074")
    for row in range(16):
        y = 0.225 + 0.036 * row
        made.line([at(0.150, y), at(0.870, y)], 1.0, "#7A7F83")
    for x in (0.150, 0.300, 0.500, 0.640, 0.870):
        made.line([at(x, 0.190), at(x, 0.225 + 0.036 * 15)], 1.0, "#7A7F83")
    return made


# ================================================================ the sheets and the tiling pictures
def draw_screens(wind, size, places, digits):
    """The sheet of the small screens: voice panel, the author's wind display, clock, digits and the printer's window, those that have a place.

    wind is the wind display as rows of 8-bit pixels, or None for a cab that has no place for it. places holds for each its left, top, width and
    height in pixels, digits what the red digits of the landing-system panel say.
    """
    made = Sheet(size, size, "#050606")
    if "voice" in places:
        draw_voice(made, places["voice"])
    if "wind" in places:
        if wind is None:
            raise ValueError("the sheet has a place for a wind display, and no picture of one was given")
        left, top, wide, high = places["wind"]
        made.paste(left, top, wind / 255 * textures.rgb(LIGHTEST))
    for name, words, *most in (("clock", "12:00:00", 27, 0.72), ("digits", digits, 54, 1.1)):
        if name in places:
            left, top, wide, high = places[name]
            made.box((left - 3, top - 3, left + wide + 3, top + high + 3), DIGIT_GROUND)
            tall, narrow = fitted((wide, high), most[0], words, most[1])
            made.middle((left, top, left + wide, top + high), tall, words, DIGIT_RED, narrow)
    if "printer" in places:
        left, top, wide, high = places["printer"]
        made.box((left - 3, top - 3, left + wide + 3, top + high + 3), "#3C7A34")
        made.writing((left + 10, top + 12, left + wide - 10, top + high - 8), 2, "#1C3A18", 0.5)
    return made


def draw_voice(made, place):
    """The keys of a voice panel in its place on a sheet: left, top, width and height in pixels."""
    left, top, wide, high = place
    columns, rows = VOICE_KEYS
    for row in range(rows):
        for column in range(columns):
            x, y = left + 4 + column * (wide - 6) / columns, top + 3 + row * (high - 4) / rows
            box = (x, y, x + (wide - 6) / columns - 4, y + (high - 4) / rows - 4)
            made.box(box, "#7E84A4")
            made.box((box[0] + 1, box[1] + 1, box[2] - 1, box[3] - 1), "#1C2A7A")
            if row == rows - 1:
                tall, narrow = fitted((box[2] - x, box[3] - y), 13, str(column + 1), 1.0)
                made.middle(box, tall, str(column + 1), AMBER, narrow)
                continue
            made.box((x + 7, y + 7, x + 24 - 4 * ((row + column) % 3), y + 10), AMBER)
            made.box((x + 7, y + 14, x + 18 + 3 * ((row * 2 + column) % 3), y + 17), AMBER)
            if column in VOICE_GREEN:
                made.box((x + 5, y + 22, x + 27, y + 27), "#3C9A44")


def draw_visual_range(sheet, place, above, below):
    """The display of a visual range panel: two lines of digits, each in one half of its place on a sheet: left, top, width and height in pixels."""
    left, top, wide, high = place
    sheet.box((left, top, left + wide, top + high), RANGE_GROUND)
    for line, words in ((top, above), (top + high / 2, below)):
        tall, narrow = fitted((wide, high / 2), high, words, 1.0)
        sheet.middle((left, line, left + wide, line + high / 2), tall, words, RANGE_INK, narrow)


def draw_landing(wide, high, panel, paints):
    """The front of a landing-system panel. Its red digits are a small screen that stands before it."""
    made = Sheet(wide, high, paints.ground)
    place = made.part(0, 0, wide, high, panel.size)
    x0, y0, x1, y1 = panel.digits
    made.box((x0 / 840 * wide - 4, y0 / 560 * high - 4, x1 / 840 * wide + 4, y1 / 560 * high + 4), "#0E0C0B")
    for left, top, right, bottom in panel.frames:
        cut = LANDING_CORNER
        ends = ((left + cut, top), (right - cut, top), (right, top + cut), (right, bottom - cut))
        ends += ((right - cut, bottom), (left + cut, bottom), (left, bottom - cut), (left, top + cut), (left + cut, top))
        made.line([place(*end) for end in ends], 1.4, paints.ink)
    for left, top, tall, words in panel.words:
        made.text(place(left, top), max(tall * high / panel.size[1], LEAST_LETTER), words, paints.ink, 0.72)
    for x, y, kind in panel.lamps:
        spot = np.array(place(x, y))
        colour, across = paints.lamps[kind]
        made.line([spot, spot + (0.01, 0)], across, colour)
    for x, y in ((8, 14), (504, 14), (8, 242), (504, 242)):
        spot = np.array(place(x, y))
        made.line([spot, spot + (0.01, 0)], 8.0, paints.screw)
        made.line([spot - (2.5, 1), spot + (2.5, 1)], 1.2, "#1C1A18")
    return made


def waves(shape, seed, across, along):
    """Even noise without an edge, whose waves lie between two lengths in pixels each way. Its spread is 1."""
    noise = np.fft.fft2(np.random.default_rng(seed).standard_normal(shape))
    v, u = np.abs(np.fft.fftfreq(shape[0]))[:, None], np.abs(np.fft.fftfreq(shape[1]))[None]
    if along is None:  # the same every way
        far = np.hypot(u, v)
        keep = (far >= 1 / across[1]) & (far <= 1 / across[0])
    else:
        keep = (u >= 1 / across[1]) & (u <= 1 / across[0]) & (v <= 1 / along)
    made = np.fft.ifft2(noise * keep).real
    return made / made.std()


def draw_tiles(paints, tiles):
    """Carpet, desk covering, wood and ceiling. tiles holds by material how many metres its picture covers, across and along."""
    dark, middle, light = (textures.rgb(p) for p in paints.carpet)
    loops, threads = (waves((512, 512), SEEDS["carpet"] + 100 * k, band, None) for k, band in enumerate(CARPET_LOOPS))
    loops = np.clip((loops + threads) / 2.8, -1, 1)[..., None]
    carpet = middle + np.where(loops > 0, (light - middle) * loops, (middle - dark) * loops)
    flecks = np.clip(waves((256, 256), SEEDS["laminate"], LAMINATE_FLECKS, None) / 2, -1, 1)
    shortest, longest, along = WOOD_GRAIN
    grain = np.clip(waves((512, 256), SEEDS["wood"], (shortest, longest), along) / 2, -1, 1)
    ceiling = Sheet(256, 256, paints.ceiling)
    wide = CEILING_LINE / tiles["ceiling"][0] * 256
    ceiling.box((0, 0, 256, wide), paints.ceiling_line)
    ceiling.box((0, 0, wide, 256), paints.ceiling_line)
    level = lambda paint, noise, steps: np.clip(textures.rgb(paint) + noise[..., None] * steps / 100, 0, 1)  # near enough for a grey a few L* apart
    return {
        "carpet": carpet,
        "laminate": level(paints.laminate, flecks, FLECK),
        "wood": level(paints.wood, grain, WOOD_DEPTH),
        "ceiling": ceiling.pixels,
    }


def draw_pictures(found, sheets):
    """The sheet of the kept photos and the drawn panels, each with some of its own edge round it. found holds their pixels by name, 0 to 1."""
    made = Sheet(sheets.pictures, sheets.pictures, "#2A2C2E")
    for name, pixels in found.items():
        left, top, wide, high = sheets.places[name]
        if pixels.shape[:2] != (high, wide):
            raise ValueError(f"the picture {name} is {pixels.shape[1]} by {pixels.shape[0]} pixels, and its place {wide} by {high}")
        made.paste(left - PHOTO_EDGE, top - PHOTO_EDGE, np.pad(pixels, ((PHOTO_EDGE,) * 2, (PHOTO_EDGE,) * 2, (0, 0)), "edge"))
    return made


def photo_sheet(name, pixels):
    """An image that is kept as JPEG. Blender's exporter puts the bytes of a packed file into the GLB as they are."""
    drawn = textures.image(name + " drawn", pixels)
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / f"{name}.jpg"
        drawn.file_format = "JPEG"
        drawn.save(filepath=str(path), quality=PHOTO_QUALITY)
        made = bpy.data.images.load(str(path))
        made.pack()
    bpy.data.images.remove(drawn)
    made.name = name
    return made


def draw_all(drawn, photos):
    """Every image of a cab by its name, from rows of pixels from the top: those that are drawn, and the sheets of photos, kept as JPEG."""
    made = {name: textures.image(name, pixels[::-1]) for name, pixels in drawn.items()}  # Blender counts the rows of an image from the bottom
    return made | {name: photo_sheet(name, pixels[::-1]) for name, pixels in photos.items()}


# ================================================================ places in the sheets
def picture_place(sheets, name):
    """A function of how far right and up a point lies in a picture, 0 to 1, that gives its place in the sheet."""
    left, top, wide, high = sheets.places[name]
    size = sheets.screens if name in sheets.on_screens else sheets.pictures
    return lambda s, t: ((left + s * wide) / size, 1 - (top + (1 - t) * high) / size)


def picture_over(sheets, name, size):
    """The same for the points of a thing whose middle is the picture's: right and up of it, in metres."""
    place = picture_place(sheets, name)
    return lambda p: place(p[0] / size[0] + 0.5, p[2] / size[1] + 0.5)


# ================================================================ the monitors
def monitor_place(frame, monitors, name):
    """Where a monitor stands. monitors holds by name the middle, the size, and the bearing it faces and how far it leans back."""
    middle, _, looks = monitors[name]
    return facing(frame, middle, *looks)


def build_monitor(frame, monitors, name, paint):
    """The picture of one monitor: two triangles whose corners are those of its texture."""
    size = monitors[name][1]
    whole = lambda p: (p[0] / size[0] + 0.5, p[2] / size[1] + 0.5)
    return upright_face(size, BEFORE, f"{name} {paint}", whole).placed(monitor_place(frame, monitors, name))
