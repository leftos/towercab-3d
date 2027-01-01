"""KJFK TWA Flight Center: the three kinds of window, their uprights, and the foot under the front window.

Every window is a row of flat panes between straight lines that lean outward from a foot to the shell. A window's glass is one thin
closed shape whose edges lie hidden in the shell, a pier or a wall; each line carries an upright.

On the glass picture each window has columns of its own, one for a pane (flight_center_pictures), and up it goes by the height in metres.

"brief" is docs/modelling/briefs/kjfk-flight-center.md, "D" the measured drawings HABS NY-6371, sheet 12 for the uprights in plan.
"chosen" was settled here and judged on the stills.
"""

from itertools import pairwise
from typing import NamedTuple

import numpy as np
from common.mesh import Solid, ground_shade, normalised
from kjfk import flight_center_forms as forms
from kjfk import flight_center_pictures as pictures
from kjfk.flight_center_piers import GLASS_FOOT, Shells, front_u, mirrored
from kjfk.flight_center_rear import FOOT_H, REVEAL, Wall
from kjfk.flight_center_skin import SLOT_HALF

GLASS, FRAME = "green_glass", "frame_dark"
PANE_THICK = 0.10  # of the closed shape, which nobody sees (chosen)
POST_WIDE, POST_OUT, POST_IN = 0.12, 0.08, 0.04  # an upright is 0.12 m square (brief) and stands out of the glass by 0.08 (chosen)
INTO_SHELL = 0.08

# ---------------------------------------------------------------- the side window of the north half: v and u of its lines
# at the foot and under the shell, from the corner on (D sheet 12, laid on the brief's points; the last one 0.7 m farther, inside the rear pier).
SIDE_FOOT_H = 4.6  # brief
SIDE_BURIED = 0.35  # how far the glass runs on below its foot, inside the wing's roof (chosen)
REAR_HALF = 12, (
    (40.8, -14.9), (40.45, -12.9), (40.25, -10.9), (39.85, -8.9), (39.4, -6.9), (38.75, -5.0), (38.1, -3.1), (37.25, -1.2), (36.3, 0.6),
    (35.25, 2.35), (34.1, 4.0), (32.85, 5.8), (31.35, 8.4),
), (
    (45.2, -16.7), (44.8, -14.4), (44.4, -12.4), (43.9, -10.2), (43.1, -8.1), (42.0, -5.6), (40.9, -3.5), (39.7, -1.5), (38.2, 0.5), (36.5, 2.4),
    (34.8, 4.1), (33.1, 5.9), (31.75, 8.1),
)  # fmt: skip
FRONT_HALF = 11, (
    (40.8, -14.9), (39.1, -16.5), (37.7, -17.9), (36.0, -19.1), (34.3, -20.2), (32.6, -21.2), (30.75, -22.0), (28.85, -22.9), (26.95, -23.6),
    (25.0, -24.2), (23.0, -24.7), (21.1, -25.1),
), (
    (45.2, -16.7), (42.9, -18.2), (40.9, -19.3), (38.9, -20.4), (36.8, -21.4), (34.5, -22.4), (32.4, -23.3), (30.4, -24.0), (28.2, -24.7),
    (26.1, -25.4), (24.0, -26.0), (21.9, -26.4),
)  # fmt: skip
LAST_SHORT = 3, 0.04  # so many lines at the rear pier end so much sooner in the shell, clear of the lid that closes the pier there (chosen)
TAIL_PANES, TAIL_FOOT = 3, 0.6  # the glass goes on behind the pier to the front window, ever lower beside the wing's roof (D sheet 13)

TAIL_INTO = 0.04  # its straight heads go less far into the shell, which bends between them
TAIL_BEND = 0.06  # how far it bends inward, so that it lies in no plane with the pier's back (chosen)

# ---------------------------------------------------------------- the dark band round the lying oval (M, December 2025; review)
BAND_WIDE, BAND_LAPS = 0.12, 0.04  # how wide it shows, and how far it runs into the wall
BAND_BACK = 0.045, 0.30  # how far its front and its back lie behind the wall's face: the glass lies 0.14 to 0.24 behind it
BAND_POST = 0.04, 0.07  # how far the uprights there stand out of the glass, and into it: behind the band's front (chosen)
BAND_POINTS = 52  # on half the oval

# ---------------------------------------------------------------- the front window
DOORS, DOOR_HALF, DOOR_HIGH = 9.0, 1.95, 2.45  # middle, half the width, height (brief)
FRONT_INNER = 0.0, 2.35, 4.7  # v of its uprights between the axis and the doors: D sheet 12 has one every 2.2 m, here they end at the doors' frame
FRONT_PIER = 13.2  # the upright behind the pier (D sheet 12)
FRONT_END = 15.2  # where it meets the side window's glass behind the pier (D sheet 12)
BEHIND_ARM, HEAD_BEHIND_ARM = 9.5, 5.2  # from which v on the pier's arm hides the window's head, and how high its panes go there: to a level bar
# Over them the glass of the pier's hole goes on up to the shells and the skylight between them (M, April 2023; twa0916.jpg from inside): from
# and to which v, how far it lies behind the panes, and how far it reaches into the skylight's body.
HOLE_V, HOLE_BACK, HOLE_INTO = (9.3, 15.5), 0.03, 0.36
HOLE_LAPS, HOLE_BAR = 0.05, 0.06  # how far it runs on below their heads, and the bar over that joint
SILL_OUT = 0.07  # how far the foot under the window stands out of the glass (chosen)
SKIRT = -4.97  # no two undersides lie in one plane
SILL_IN = 0.02  # and how far it runs on behind it
POST_SHORT = 0.03  # how much sooner than the glass an upright ends, so that their ends do not lie in one plane


class Line(NamedTuple):
    """One straight line of a window: its lower and upper end."""

    low: np.ndarray
    high: np.ndarray


def front_lines():
    """v of the front window's lines. Each half has three panes from the axis to the doors, two over the doors and two behind the pier."""
    half = np.array([*FRONT_INNER, DOORS - DOOR_HALF, DOORS, DOORS + DOOR_HALF, FRONT_PIER, FRONT_END])
    return np.concatenate([-half[:0:-1], half])


def up_to_shell(shells, low, way, into=INTO_SHELL, reach=16.0):
    """Follows a line upward from low until it lies into metres inside the shell."""
    run = np.linspace(0, reach, 3200)
    place = low + run[:, None] * way
    inside = np.flatnonzero(place[:, 2] > shells.within(place, into))
    if not len(inside):
        raise ValueError(f"a window's line from {np.round(low, 1)} never meets the shell")
    return place[inside[0]]


def side_lines(shells, half):
    """The lines of one half of the side window, from the corner to the pier, evenly spaced along the foot."""
    panes, feet, heads = half
    feet, heads = np.array(feet, float)[:, ::-1], np.array(heads, float)[:, ::-1]
    along = np.append(0, np.cumsum(np.linalg.norm(np.diff(feet, axis=0), axis=1)))
    at = np.linspace(0, along[-1], panes + 1)
    high = np.array([shells.under(np.array([[*h, 0.0]]))[0] for h in heads])
    lean = (heads - feet) / (high - SIDE_FOOT_H)[:, None]
    foot, lean = forms.spread(along, feet)(at), forms.spread(along, lean)(at)
    lines = []
    for f, l in zip(foot, lean):
        way = normalised(np.append(l, 1.0))
        start = np.append(f, SIDE_FOOT_H)
        lines.append(Line(start - SIDE_BURIED * np.append(l, 1.0), up_to_shell(shells, start, way)))
    return lines


def tail_lines(shells, last):
    """The panes between the side window's last line and the end of the front window."""
    side = lambda h: last.low + (h - last.low[2]) * (last.high - last.low) / (last.high[2] - last.low[2])
    front = lambda h: np.array([front_u(FRONT_END, h), FRONT_END, h])
    lines = []
    for share in np.linspace(0, 1, TAIL_PANES + 1):
        bend = np.array([TAIL_BEND * np.sin(np.pi * share), 0, 0])
        low, over = ((1 - share) * side(h) + share * front(h) + bend for h in (TAIL_FOOT, 4.6))
        lines.append(Line(low, up_to_shell(shells, low, normalised(over - low), TAIL_INTO)))
    return lines


def pane_row(name, lines, out, first):
    """The glass between lines as one thin closed shape, each pane shaded as one flat sheet. out is a rough outward direction for each pane,
    and first the window's first column on the glass picture."""
    solid = Solid(name)
    face = np.array([[line.low, line.high] for line in lines])
    lean = [normalised(np.cross(b[0] - a[0] + b[1] - a[1], a[1] - a[0] + b[1] - b[0])) for a, b in pairwise(face)]
    lean = np.array([n * np.sign(n @ o) for n, o in zip(lean, out)])
    beside = normalised(np.vstack([lean[:1], lean[:-1] + lean[1:], lean[-1:]]))
    back = face - PANE_THICK * beside[:, None]
    for i, normal in enumerate(lean):
        corner = [face[i, 0], face[i + 1, 0], face[i + 1, 1], face[i, 1]]
        places = [pictures.pane(first + n, p[2]) for n, p in zip((i, i + 1, i + 1, i), corner)]
        solid.face(corner, GLASS, places, [normal] * 4, facing=normal)
        solid.face([back[i, 0], back[i + 1, 0], back[i + 1, 1], back[i, 1]], GLASS, facing=-normal)
        for end, way in ((0, -1), (1, 1)):
            solid.face([face[i, end], face[i + 1, end], back[i + 1, end], back[i, end]], GLASS, facing=(0, 0, way))
    for i, j in ((0, 1), (-1, -2)):
        solid.face([face[i, 0], face[i, 1], back[i, 1], back[i, 0]], GLASS, facing=face[i, 0] - face[j, 0])
    return solid, lean, beside


def post(line, beside, *, wide=POST_WIDE, out=POST_OUT, into=POST_IN, paint=FRAME):
    """A square bar along a line of a window."""
    solid, along = Solid("upright"), normalised(line.high - line.low)
    face = normalised(beside - (beside @ along) * along)
    across = np.cross(along, face)
    ring = [(-wide / 2, -into), (wide / 2, -into), (wide / 2, out), (-wide / 2, out)]
    ends = line.low + POST_SHORT * along, line.high - POST_SHORT * along
    low, high = ([p + a * across + b * face for a, b in ring] for p in ends)
    middle = (line.low + line.high) / 2 + (out - into) / 2 * face
    for i in range(4):
        j = (i + 1) % 4
        corner = [low[i], low[j], high[j], high[i]]
        solid.face(corner, paint, facing=sum(corner) / 4 - middle)
    solid.face(low, paint, facing=-along)
    solid.face(high, paint, facing=along)
    return solid


def window(name, lines, out, first, *, skip=(), deep=(POST_OUT, POST_IN)):
    """Glass and uprights; first is its first column on the glass picture, skip are the numbers of lines without an upright, and deep is how
    far the others stand out of the glass and into it."""
    glass, _, beside = pane_row(name, lines, out, first)
    return [glass, *(post(line, b, out=deep[0], into=deep[1]) for i, (line, b) in enumerate(zip(lines, beside)) if i not in skip)]


def build_side(shells):
    """One side window: the rear half, the front half and its tail behind the pier."""
    rear, front = side_lines(shells, REAR_HALF), side_lines(shells, FRONT_HALF)
    front[0] = Line(*(end + [-0.02, -0.02, 0] for end in front[0]))  # the two halves meet behind the corner's upright, and share no edge
    count, short = LAST_SHORT
    rear[-count:] = [Line(line.low, line.high - short * normalised(line.high - line.low)) for line in rear[-count:]]
    tail = tail_lines(shells, front[-1])
    made = window("side window, rear half", rear, [(0.3, 1, 0)] * (len(rear) - 1), pictures.SIDE_REAR, skip=(0, len(rear) - 1))
    made += window("side window, front half", front, [(-1, 0.3, 0)] * (len(front) - 1), pictures.SIDE_FRONT)
    return made + window("side window, tail", tail, [(-1, 0, 0)] * (len(tail) - 1), pictures.SIDE_TAIL, skip=(0,))


def build_rear(wall, shells):
    """The glass of the lying oval, behind the face of the wall it is cut in."""
    edge = wall.oval(80)
    heights = np.linspace(0.5, 11.0, 400)
    north = []
    for number in range(12):
        place = wall.upright(min(number, 11), heights)
        near = heights[forms.ring_gap(place[:, 1:], np.vstack([edge, edge[::-1] * [-1, 1]])) < 0.2]
        low, high = (near.min(), near.max()) if len(near) else (3.9, 5.5)
        # Below the glass's foot the wall drops upright, while an upright runs on straight: one bent there would come out into the band.
        foot, over = wall.upright(number, [FOOT_H, FOOT_H + 1])
        ends = foot + np.array([[low], [high]]) * (over - foot) - FOOT_H * (over - foot) - [REVEAL, 0, 0]
        over = shells.under(ends[1:])[0] + INTO_SHELL
        if ends[1, 2] > over:
            ends[1] = ends[0] + (ends[1] - ends[0]) * (over - ends[0, 2]) / (ends[1, 2] - ends[0, 2])
        north.append(Line(*ends))
    turn = np.array([1, -1, 1])
    lines = [Line(line.low * turn, line.high * turn) for line in north[:0:-1]] + north
    return window("rear window", lines, [(1, 0, 0)] * (len(lines) - 1), pictures.REAR, skip=(0, len(lines) - 1), deep=BAND_POST)


def build_band(wall):
    """The dark frame round the lying oval, between its glass and the wall's plaster: one closed ring."""
    line = wall.oval(BAND_POINTS)
    line = np.vstack([line, (line * [-1, 1])[-2:0:-1]])  # down the north side, back up the south side
    way = np.roll(line, -1, axis=0) - np.roll(line, 1, axis=0)
    inward = normalised(np.column_stack([way[:, 1], -way[:, 0]]))
    ring = []
    for wide, back in ((-BAND_LAPS, BAND_BACK[0]), (BAND_WIDE, BAND_BACK[0]), (BAND_WIDE, BAND_BACK[1]), (-BAND_LAPS, BAND_BACK[1])):
        place = line + wide * inward
        ring.append(np.column_stack([wall.face(*place.T) - back, place]))
    solid, faces = Solid("band round the oval"), ((0, 1), (1, 2), (2, 3), (3, 0))
    for i in range(len(line)):
        j = (i + 1) % len(line)
        in_plan = np.append(0, inward[i])
        for (a, b), facing in zip(faces, ((1, 0, 0), in_plan, (-1, 0, 0), -in_plan)):
            solid.face([ring[a][i], ring[a][j], ring[b][j], ring[b][i]], FRAME, facing=facing)
    return solid


def build_front(shells):
    """The front window with its doors and the foot under it."""
    at = front_lines()
    lines = []
    for v in at:
        low, over = (np.array([front_u(v, h), v, h]) for h in (-0.3, 4.6))
        high = up_to_shell(shells, low, normalised(over - low))
        if BEHIND_ARM < abs(v) < FRONT_END:  # behind the pier's arm it ends lower: its straight head would pierce the shell's valley there
            high = np.array([front_u(v, HEAD_BEHIND_ARM), v, HEAD_BEHIND_ARM])
        lines.append(Line(low, high))
    out, spot = np.array([-1.0, 0, 0]), lambda v, h: np.array([front_u(v, h), v, h])
    doors = [i for i, v in enumerate(at) if DOORS - DOOR_HALF - 0.01 < abs(v) < DOORS + DOOR_HALF + 0.01]
    made = window("front window", lines, [out] * (len(lines) - 1), pictures.FRONT, skip=[0, *doors, len(lines) - 1])
    made += [post(Line(spot(at[i], DOOR_HIGH), lines[i].high), out) for i in doors]  # over the doors
    for side in (1, -1):
        inner, outer = side * (DOORS - DOOR_HALF), side * (DOORS + DOOR_HALF)
        frame = [Line(spot(v, -0.3), spot(v, DOOR_HIGH + 0.06)) for v in (inner, side * DOORS, outer)]
        frame.append(Line(spot(inner, DOOR_HIGH), spot(outer, DOOR_HIGH)))
        made += [post(line, out, wide=0.18, out=0.13, into=0.07) for line in frame]
        made.append(sill(side * np.array([DOORS - DOOR_HALF - 0.13, DOORS + DOOR_HALF + 0.13]), 0.02, SILL_OUT + 0.10))
        made.append(sill(side * np.linspace(DOORS + DOOR_HALF + 0.13, FRONT_END + 0.1, 5), GLASS_FOOT, SILL_OUT))
        # Behind the pier the wall goes on under the side window's tail to the end of the wing.
        tail = np.array([line.low for line in tail_lines(shells, side_lines(shells, FRONT_HALF)[-1])])[::-1]
        across, along = tail[:, 1], tail[:, 0]
        made.append(
            sill(side * np.linspace(FRONT_END, 19.0, 4), TAIL_FOOT + 0.05, SILL_OUT, lambda v, _: np.interp(np.abs(v), across, along), SKIRT + 0.03)
        )
    made.append(sill(np.linspace(-(DOORS - DOOR_HALF - 0.13), DOORS - DOOR_HALF - 0.13, 13), GLASS_FOOT, SILL_OUT))
    return made


def sill(at, high, out, line=front_u, deep=SKIRT):
    """The low wall under a stretch of a window, or the step under a pair of doors. line gives where the glass stands at a place and height."""
    solid, at = Solid("sill"), np.sort(at)
    front = np.column_stack([line(at, high) - out, at])
    back = front + [out + (SILL_IN if high > 0.1 else 0.35), 0]
    rows = sorted({deep, 0.0, *(h for h in (0.15, 0.3) if h < high), high})
    tone = lambda corner: [ground_shade(p[2]) for p in corner]
    lift = lambda p, h: np.array([*p, h])
    for a, b in pairwise(rows):
        for line, way in ((front, -1), (back, 1)):
            for i in range(len(at) - 1):
                corner = [lift(line[i], a), lift(line[i + 1], a), lift(line[i + 1], b), lift(line[i], b)]
                solid.face(corner, "plaster", None, None, tone(corner), (way, 0, 0))
        for i, way in ((0, -1), (-1, 1)):
            corner = [lift(front[i], a), lift(back[i], a), lift(back[i], b), lift(front[i], b)]
            solid.face(corner, "plaster", None, None, tone(corner), (0, way, 0))
    for i in range(len(at) - 1):
        for h, way in ((deep, -1), (high, 1)):
            corner = [lift(front[i], h), lift(front[i + 1], h), lift(back[i + 1], h), lift(back[i], h)]
            solid.face(corner, "plaster", None, None, tone(corner), (0, 0, way))
    return solid


def hole_head(shells, v):
    """How high the glass in the pier's hole goes at each v: just into the shells, and between them into the skylight."""
    slot = shells.roof.front_slot
    place = np.column_stack([front_u(v, 8.0) + HOLE_BACK, v])
    across = np.abs(slot.across(place))
    return np.where(across < SLOT_HALF, slot.glass((place - slot.start) @ slot.way) - HOLE_INTO, shells.within(place, 0.05)), across


def build_hole(shells):
    """The glass of the front pier's hole over the window's two last panes, with the upright between them and a bar over the joint."""
    first, middle, last = DOORS + DOOR_HALF, FRONT_PIER, FRONT_END
    fine = np.linspace(*HOLE_V, 1200)
    open_slot = np.flatnonzero(np.diff(hole_head(shells, fine)[1] < SLOT_HALF))  # its head jumps at the skylight's edges: two places close together
    edges = [fine[k + i] for k in open_slot for i in (0, 1)]
    at = np.unique(np.concatenate([np.linspace(*HOLE_V, 25), edges, [middle]]))
    foot = HEAD_BEHIND_ARM - HOLE_LAPS
    ends = np.column_stack([np.full(len(at), foot), hole_head(shells, at)[0]])
    solid, normal = Solid("glass in the hole"), np.array([-1.0, 0, 0])
    spot = lambda i, k, back: np.array([front_u(at[i], ends[i, k]) + HOLE_BACK + back, at[i], ends[i, k]])
    # The two panes behind the pier go on upward: the picture's last two columns. On the south the first two are their mirror image.
    number = lambda v: np.interp(v, (first, middle, last), pictures.COLUMNS + np.array([-2, -1, 0]))
    for i in range(len(at) - 1):
        corners = (i, 0), (i + 1, 0), (i + 1, 1), (i, 1)
        front, back = ([spot(*c, deep) for c in corners] for deep in (0, PANE_THICK))
        solid.face(front, GLASS, [pictures.pane(number(p[1]), p[2]) for p in front], facing=normal)
        solid.face(back, GLASS, facing=-normal)
        for a, b, way in ((0, 1, -1), (2, 3, 1)):
            solid.face([front[a], front[b], back[b], back[a]], GLASS, facing=(0, 0, way))
    for i, way in ((0, -1), (len(at) - 1, 1)):
        solid.face([spot(i, 0, 0), spot(i, 1, 0), spot(i, 1, PANE_THICK), spot(i, 0, PANE_THICK)], GLASS, facing=(0, way, 0))
    line = lambda v, h: np.array([front_u(v, h), v, h])
    top = float(hole_head(shells, np.array([middle]))[0][0])
    upright = post(Line(line(middle, foot - 0.3), line(middle, top)), normal, out=POST_OUT - 0.02, wide=POST_WIDE - 0.02)
    bar = post(Line(line(HOLE_V[0], HEAD_BEHIND_ARM), line(FRONT_END, HEAD_BEHIND_ARM)), normal, wide=HOLE_BAR, out=0.03, into=0.02)
    return [solid, upright, bar]


def build(roof):
    """All windows."""
    shells = Shells(roof)
    side, wall = [*build_side(shells), *build_hole(shells)], Wall(roof)
    return [*side, *(mirrored(s) for s in side), *build_rear(wall, shells), build_band(wall), *build_front(shells)]
