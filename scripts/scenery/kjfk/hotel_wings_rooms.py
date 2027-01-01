"""KJFK TWA Hotel wings: which room has a blind and which a light, and where each pane of a front lies on the glass sheet.

The sheet holds 24 panes by seven rows of rooms and a short row. Were it laid along a front as it is, the same lit room would come back every
32 m. So each row of a front is a string of whole sheet rows in an order of its own, beginning somewhere in the first one.

"brief" is docs/modelling/briefs/kjfk-hotel-wings.md; "chosen" was settled here.
"""

from typing import NamedTuple

import numpy as np
from kjfk.hotel_wings_plan import PLANS, ROWS, SIDES

SEED = 980
COLUMNS = 24  # panes across the sheet (brief)
WIDTHS = (3,) * 6 + (2,) * 3  # the rooms of a sheet row, in panes (brief: two or three)
LIT = 1, 2, 1, 1, 2, 1, 2  # lit rooms of each sheet row: 10 of 63 (brief: about 15 percent)
BLINDS = 2  # rooms of each sheet row with a pale blind: about one pane in five (brief)
BLIND_REACH = 0.2, 0.6  # how much of the pane a blind covers (brief)


class Room(NamedTuple):
    first: int
    panes: int
    blind: float  # the share of its height that a blind covers
    lit: bool
    curtain_left: bool


def sheet_rooms():
    """The rooms of each sheet row."""
    rng = np.random.default_rng(SEED)
    rows = []
    for lit in LIT:
        widths = rng.permutation(WIDTHS)
        first = np.append(0, np.cumsum(widths)[:-1])
        while True:
            order = rng.permutation(len(widths))
            burning, covered = sorted(order[:lit]), order[lit : lit + BLINDS]
            if lit == 1 or min(np.diff(burning)) > 2:  # two lit rooms of a row stand apart
                break
        rows.append(
            [
                Room(int(f), int(w), float(rng.uniform(*BLIND_REACH)) if i in covered else 0.0, i in burning, bool(rng.integers(2)))
                for i, (f, w) in enumerate(zip(first, widths))
            ]
        )
    return rows


def lit_panes(rooms):
    """Which panes of each sheet row are lit."""
    lit = np.zeros((ROWS, COLUMNS), bool)
    for row, found in enumerate(rooms):
        for room in found:
            lit[row, room.first : room.first + room.panes] = room.lit
    return lit


def _string(rng, panes):
    """One row of a front: for each of its panes the sheet's row and column."""
    start = 2 * int(rng.integers(COLUMNS // 2))  # even: a step of the front is two panes wide
    strings, before = [], -1
    for _ in range(panes // COLUMNS + 2):
        before = int(rng.choice([r for r in range(ROWS) if r != before]))
        strings.append(before)
    place = np.arange(start, start + panes)
    return np.array(strings)[place // COLUMNS], place % COLUMNS


def runs(flags):
    """The lengths of the unbroken runs of true ones."""
    edges = np.flatnonzero(np.diff(np.concatenate([[0], np.asarray(flags, int), [0]])))
    return edges[1::2] - edges[::2]


def arrange():
    """For each front, by wing and side, the sheet's row and column of every pane, row by row from below.

    No lit pane stands over another, no lit room is cut by the front's end or touches the next (brief), and no row repeats the one under it."""
    rng, lit = np.random.default_rng(SEED + 1), lit_panes(sheet_rooms())
    fronts = {}
    for name, plan in PLANS.items():
        for side in SIDES:
            rows = []
            while len(rows) < ROWS:
                row, column = _string(rng, plan.panes[side])
                burning = runs(lit[row, column])
                if min(burning, default=2) < min(WIDTHS) or max(burning, default=2) > max(WIDTHS):
                    continue
                if rows and ((lit[row, column] & lit[rows[-1]]).any() or (rows[-1][0] == row).any()):
                    continue
                rows.append((row, column))
            fronts[name, side] = rows
    return fronts


FRONTS = arrange()
