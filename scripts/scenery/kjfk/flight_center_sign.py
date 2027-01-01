"""KJFK TWA Flight Center: the red sign on the rear rim, three plain upright letters on a light frame.

"brief" is docs/modelling/briefs/kjfk-flight-center.md, its section "TWA sign", with the owner's ruling that the sign is part of the landmark.
The letters are drawn from the brief's outlines. Only their faces are red and only those glow, so that no mirror writing shows from behind.
"chosen" was settled here and judged on the stills.
"""

from itertools import pairwise

import numpy as np
from common.mesh import Solid, box, inside
from mathutils.geometry import delaunay_2d_cdt

FACE, DEEP = 26.60, 0.25  # u of the letters' faces, and how deep they are (brief)
FOOT, GAP, FIRST = 11.15, 0.25, -2.5  # height of their feet, metres between them, v at which the T begins (brief)
LETTERS = (  # name, width, outline from its lower left corner, hole (brief)
    ("T", 1.30, ((0.50, 0), (0.80, 0), (0.80, 1.15), (1.30, 1.15), (1.30, 1.45), (0, 1.45), (0, 1.15), (0.50, 1.15)), ()),
    ("W", 1.90, ((0, 1.45), (0.38, 0), (0.70, 0), (0.95, 0.98), (1.20, 0), (1.52, 0), (1.90, 1.45), (1.59, 1.45), (1.35, 0.47), (1.10, 1.45),
                 (0.80, 1.45), (0.55, 0.47), (0.31, 1.45)), ()),
    ("A", 1.30, ((0, 0), (0.32, 0), (0.43, 0.32), (0.87, 0.32), (0.98, 0), (1.30, 0), (0.80, 1.45), (0.50, 1.45)),
     ((0.53, 0.62), (0.77, 0.62), (0.65, 0.96))),
)  # fmt: skip
THICK = 0.08  # the frame's rails and posts are this square (brief)
RAILS, POSTS = (11.3, 12.4), (-2.2, -0.8, 0.8, 2.2)  # heights and v of their middles (brief)
RAIL_ENDS = 2.27  # v at which the rails end, just past the outer posts: farther out they would show beside the A's narrow head (chosen)
RAIL_INTO, POST_INTO = 0.02, 0.02  # how far the rails run into the letters' backs, and the posts into the rails (chosen)
POST_OVER, INTO_RIM = 0.06, 0.10  # how far a post stands over the upper rail (chosen), and how far it runs into the rim (brief)


def build_letter(name, start, outline, hole):
    """One letter as a closed shape: its red face, its back, and its sides."""
    solid, loops = Solid(f"letter {name}"), [loop for loop in (outline, hole) if loop]
    points, edges = [p for loop in loops for p in loop], []
    for loop in loops:
        first = len(edges)
        edges += [(first + i, first + (i + 1) % len(loop)) for i in range(len(loop))]
    filled = lambda p: inside(p, outline) and not (hole and inside(p, hole))
    place = lambda p, u: np.array([u, start + p[0], FOOT + p[1]])
    made, _, faces, *_ = delaunay_2d_cdt(points, edges, [], 0, 1e-6)
    for face in faces:
        corner = [tuple(made[i]) for i in face]
        if filled(np.mean(corner, axis=0)):
            solid.face([place(p, FACE) for p in corner], "sign_red", facing=(1, 0, 0))
            solid.face([place(p, FACE - DEEP) for p in corner], "pale_steel", facing=(-1, 0, 0))
    for loop in loops:
        for a, b in pairwise([*loop, loop[0]]):
            out = np.array([b[1] - a[1], a[0] - b[0]])
            out = out if not filled((np.add(a, b)) / 2 + 1e-4 * out) else -out
            solid.face([place(a, FACE), place(b, FACE), place(b, FACE - DEEP), place(a, FACE - DEEP)], "pale_steel", facing=(0, *out))
    return solid


def build(roof):
    """The letters with the rails behind them and the posts that carry those."""
    solids, at = [], FIRST
    for name, wide, outline, hole in LETTERS:
        solids.append(build_letter(name, at, outline, hole))
        at += wide + GAP
    back = FACE - DEEP + RAIL_INTO
    rail, post = (back - THICK, back), (back - 2 * THICK + POST_INTO, back - THICK + POST_INTO)
    solids += [box("sign rail", rail, (-RAIL_ENDS, RAIL_ENDS), h - THICK / 2, h + THICK / 2, "pale_steel") for h in RAILS]
    for v in POSTS:
        sides = v - THICK / 2, v + THICK / 2
        rim = min(float(roof.heights(np.array([[u, abs(y)]]))[0][0]) for u in post for y in sides)
        solids.append(box("sign post", post, sides, rim - INTO_RIM, RAILS[1] + THICK / 2 + POST_OVER, "pale_steel"))
    return solids
