"""KJFK Constellation: the fuselage with its flush windows, and the mast on it."""

import math

import numpy as np
from common.mesh import box
from kjfk import constellation_pictures as pictures
from kjfk.constellation_forms import Cell, skin
from kjfk.constellation_plan import (
    BODY_ROWS,
    BODY_SIDES,
    COCKPIT,
    CONE_END,
    LENGTH,
    MAST,
    NOSE,
    PORT_FROM,
    WINDOW,
    WINDOW_ROUND,
    WINDOW_UP,
    WINDOWS,
    body_middle,
    body_radius,
    smooth,
    spot,
)

HALF = BODY_SIDES / 2  # k, the number round the body: 0 at the keel, HALF at the crown, and back along starboard
PANE_STEPS = 4  # pieces of a pane's curved foot and head


def surface(s, k):
    turn = math.pi * k / HALF
    return spot(min(max(s, 0), LENGTH), body_radius(s) * math.sin(turn), body_middle(s) - body_radius(s) * math.cos(turn))


def over_middle(s, k):
    return -body_radius(s) * math.cos(math.pi * k / HALF)


def at_height(s, h):
    """The k of the port side at a height."""
    return HALF * math.acos(np.clip((body_middle(s) - h) / body_radius(s), -1, 1)) / math.pi


def mirrored(outline):
    return [(s, BODY_SIDES - k) for s, k in outline]


# ================================================================ cabin windows
def window(s):
    """A window's outline on the port side: a rectangle with round corners."""
    (wide, high), r = WINDOW, WINDOW_ROUND
    corners = [(s + a * (wide / 2 - r), c * (high / 2 - r), turn) for a, c, turn in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270))]
    turns = [
        (q + r * math.cos(math.radians(turn + d)), up + r * math.sin(math.radians(turn + d))) for q, up, turn in corners for d in (0, 30, 60, 90)
    ]
    return [(q, at_height(q, body_middle(q) + WINDOW_UP + up)) for q, up in turns]


def on_window(s):
    return lambda p: pictures.window_place((p[0] - s) / WINDOW[0] + 0.5, (over_middle(*p) - WINDOW_UP) / WINDOW[1] + 0.5)


# ================================================================ the cockpit's seven panes
def bar_end(mark):
    """A bar's foot or head as s and k, on the port side."""
    s, kind, value = mark
    return s, at_height(s, value) if kind == "h" else HALF - HALF * math.asin(value / body_radius(s)) / math.pi


def cockpit_lines():
    """The band's foot and head as curves over a number that is whole at every bar: 0.5 and -0.5 at the two bars beside the axis, and so on out."""
    found = []
    for end in (0, 1):
        port = [(number + 0.5, *bar_end(bar[end])) for number, bar in enumerate(COCKPIT)]
        whole = [(-n, s, BODY_SIDES - k) for n, s, k in port[::-1]] + port
        found.append([smooth([(row[0], row[column]) for row in whole]) for column in (1, 2)])
    return found


def in_band(lines, n, up):
    """The place on the body at the number n along the cockpit's band and a part of its height."""
    foot, head = (np.array([line(n) for line in pair]) for pair in lines)
    return foot * (1 - up) + head * up


def on_band(lines, n, p):
    """Where a place lies in the pane between the bars n - 0.5 and n + 0.5: parts of its width from starboard to port, and of its height."""
    at = np.array([n, 0.5])
    for _ in range(12):  # Newton's method, for the way back from a place to its two numbers
        ways = np.column_stack([(in_band(lines, *(at + step)) - in_band(lines, *(at - step))) / 2e-4 for step in np.eye(2) * 1e-4])
        at = at - np.linalg.solve(ways, in_band(lines, *at) - p)
        at[0] = min(max(at[0], n - 0.5), n + 0.5)
    return at[0] - n + 0.5, at[1]


def cockpit():
    """The seven panes, from starboard to port. Each pane of the starboard side shows its twin's place on the sheet the other way round."""
    lines, cells, outer = cockpit_lines(), [], len(COCKPIT) - 1
    for n in range(-outer, outer + 1):
        across = np.linspace(n - 0.5, n + 0.5, PANE_STEPS + 1)
        outline = [tuple(in_band(lines, x, 0)) for x in across] + [tuple(in_band(lines, x, 1)) for x in across[::-1]]

        def place(p, n=n):
            x, y = on_band(lines, n, p)
            return pictures.pane_place(abs(n), x if n >= 0 else 1 - x, y)

        cells.append(Cell(outline, place, flat=True))
    return cells


def pane_sizes():
    """Width and height of each of the four different panes, in metres, for the bars drawn on them."""
    lines, found = cockpit_lines(), []
    for n in range(len(COCKPIT)):
        a, b, c, d = (surface(*in_band(lines, n + x, y)) for x, y in ((-0.5, 0), (0.5, 0), (0.5, 1), (-0.5, 1)))
        found.append(((math.dist(a, b) + math.dist(d, c)) / 2, (math.dist(a, d) + math.dist(b, c)) / 2))
    return found


# ================================================================ the shapes
def paint(s, k):
    return "black_rubber" if s < CONE_END else "bare_metal"


def place(material, s, k):
    return (0.0, 0.0) if material == "black_rubber" else pictures.body_place(s, min(k, BODY_SIDES - k) / HALF)


def build_body():
    cells = [Cell(mirrored(window(s)), on_window(s)) for s in WINDOWS] + [Cell(window(s), on_window(s)) for s in WINDOWS[PORT_FROM:]]
    return skin("fuselage", surface, (BODY_ROWS, range(BODY_SIDES + 1)), paint, place, cells=cells + cockpit())


def build_mast():
    s, half = MAST["s"], MAST["wide"] / 2
    crown = body_middle(s) + body_radius(s)
    return box("mast", (NOSE - s - half, NOSE - s + half), (-half, half), crown - 0.1, crown + MAST["high"], "bare_metal")


def build():
    return [build_body(), build_mast()]
