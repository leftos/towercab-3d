"""KJFK TWA Flight Center: the four piers, each two arms that meet round an oval hole and run up into the shells.

A pier is one field (flight_center_forms): its arms are legs whose level section changes with height, merged with each other and
with the shell's underside by a hollow curve. The skin laid over it is cut open inside the shell and closed there by a lid. The rear pier's
buttress is a sharp block of its own, out of which the rounded skin opens.

"brief" is docs/modelling/briefs/kjfk-flight-center.md, "D" the measured drawings HABS NY-6371: sheet 8 for the sections near the
ground, 12 for those under the shells, 13 and 14 for the outlines seen from the forecourt and the apron. "cut" is the laser scan of
2017 round the buttresses. All corners are rows of height, v and u for the north half; the south piers are mirror images.
"""

from collections.abc import Callable
from itertools import pairwise
from typing import NamedTuple

import numpy as np
from common.mesh import GROUND_ROWS, Solid, extrude, ground_shade, normalised
from kjfk import flight_center_forms as forms
from kjfk.flight_center_rear import Wall, foot_shade
from kjfk.flight_center_skin import smooth_step
from kjfk.flight_center_thin import as_triangles, thinned
from mathutils.geometry import delaunay_2d_cdt

CELL = 0.21  # metres between points of the skin before it is thinned
# About how far, in metres, the skin may move when points are taken out of it: in plain view, where nobody sees it, and next to another surface.
THIN, THIN_HIDDEN, THIN_CLOSE = 0.045, 0.10, 0.012
HOLD = 0.12  # nearer than this to a shell's underside the skin counts as close to it: there it goes into the shell
EVEN_NET = 3  # rounds of spreading out the net's points, and of evening out the shading
SKIRT = -5.0
INTO_SHELL = 0.09  # how deep the skin runs on inside the shell
# How deep the lid lies that closes it there, and which share of a thin shell that is at most, by metres from the axis: beside the wall round
# the oval less would lie in one plane with the wall's end, 0.035 m deep; farther out more would come out over the shell's valleys.
LID, LID_SHARE = 0.085, ((26.0, 30.0), (0.42, 0.30))
SHELLS_FROM = 3.6  # metres over the ground: the lowest shell's underside hangs at 5, and no curve into it reaches farther down than 1.3
FROM_EDGE = 0.25  # and how far it stays from the shell's edge
# No point of a pier lies nearer than this to the shell's underside or the wall, on either side of it: indoors, and where it shows as a step.
CLEAR, CLEAR_SEEN = 0.13, 0.05
CLEAR_WALL = 0.035  # the same beside the wall round the oval, where the two cross in plain view
INSIDE_EDGE = 0.10  # nothing of a pier stands nearer to that edge over the shell's underside
ROUND = 0.19  # half the width over which the arms' edges are rounded (chosen: about 0.25 m of curve, as in the photos of December 2025)
FOOT_ROUND = (0.06, 0.55), (0.01, ROUND)  # at the ground the edges are sharp, and they open into that curve over these heights (review)
FOOT_GROWS = 0.06, 1.6  # over which heights the four straight sides of a front pier's foot go over into its arms (chosen)
CORNER_H = 0.06  # a corner of the foot goes straight up so far (review)
TONE_CUT = 0.2  # where the dark band at the ground ends: the skin is parted there
EVEN_OUT = 4  # rounds of evening out the line where the skin ends inside the shell

# ---------------------------------------------------------------- the front pier: the arm to the front shell, then to the side shell
FRONT_ARM = (
    ((0, 12.6, -27.6), (1.2, 13.0, -27.5), (2.7, 12.2, -26.9), (4.6, 10.6, -25.9), (6.4, 9.4, -25.2), (8.0, 8.3, -24.6)),
    ((0, 13.2, -32.0), (0.6, 13.0, -30.9), (1.2, 12.9, -30.2), (2.0, 12.7, -29.7), (2.7, 12.0, -29.6), (3.3, 11.1, -29.8),
     (4.6, 9.2, -30.6), (6.4, 6.6, -32.6)),
    ((0, 16.2, -32.5), (0.6, 15.4, -31.1), (1.2, 14.7, -30.1), (2.7, 13.9, -28.9), (3.5, 13.2, -28.5), (4.6, 12.95, -28.3),
     (5.3, 12.95, -28.7), (6.4, 13.6, -29.3)),
    ((0, 14.5, -27.8), (1.2, 14.5, -28.6), (2.7, 13.7, -28.2), (4.6, 11.9, -27.2), (6.4, 11.4, -26.9)),
)  # fmt: skip
SIDE_ARM = (
    ((0, 16.5, -27.8), (1.2, 15.7, -27.0), (2.7, 15.5, -26.2), (4.6, 15.3, -25.1), (6.4, 15.4, -24.3)),
    ((0, 19.3, -33.2), (0.6, 17.8, -31.5), (1.2, 16.7, -30.0), (1.9, 16.2, -28.7), (2.8, 16.6, -27.8), (4.6, 18.2, -27.1),
     (5.5, 19.2, -26.9), (6.5, 20.6, -26.8), (8.2, 23.6, -26.2)),
    ((0, 14.0, -32.2), (0.6, 14.1, -30.9), (1.2, 14.3, -30.1), (2.7, 14.6, -28.9), (3.5, 15.3, -28.4), (4.6, 15.8, -27.7),
     (5.4, 15.9, -28.2), (6.4, 15.75, -28.9)),
    ((0, 14.4, -27.8), (1.2, 14.4, -28.6), (2.7, 14.7, -28.1), (3.5, 15.2, -27.4), (4.6, 15.5, -26.6), (6.4, 15.5, -26.4)),
)  # fmt: skip
FRONT_FOOT = (12.6, -27.6), (13.2, -32.0), (19.3, -33.2), (16.5, -27.8)  # its four corners at the ground, v and u (brief)
ARMS_MERGE, INTO_FRONT = 0.8, 1.2  # how far the hollow curves reach between the arms, and between arm and shell (chosen)
GLASS_FOOT, GLASS_BOW, GLASS_HEAD, GLASS_HEAD_H = 0.3, (-24.0, -24.5, 13.5), -26.3, 8.4  # the front window: its foot, bow and head (brief)
UNSEEN_BEHIND, UNSEEN_TO = 0.15, 14.0  # so far behind its face, and up to this v, nobody sees the front pier (chosen)
FRONT_BOX = (-34.8, 5.2, 0.0), (-23.0, 26.8, 10.2)

# ---------------------------------------------------------------- the rear pier: the arm in the wall round the oval, then the buttress
# The inner arm's outer face is the wall's own surface; these are its edge towards the tube, and the corners behind it.
RIDGE = (
    (0, 27.8, 17.7),
    (0.7, 26.9, 16.8),
    (1.5, 26.1, 16.0),
    (2.8, 25.55, 15.3),
    (4.0, 25.4, 14.6),
    (4.7, 25.7, 14.1),
    (5.7, 26.8, 13.6),
    (6.8, 28.6, 13.7),
)
BACK = (
    (0, 27.0, 15.9),
    (0.7, 26.4, 15.3),
    (1.5, 26.1, 14.8),
    (2.8, 25.8, 14.0),
    (4.0, 25.6, 13.3),
    (4.7, 25.9, 13.0),
    (5.7, 26.8, 12.7),
    (6.8, 28.4, 12.4),
)
INNER_ARM = (
    ((0, 22.6, 20.0),),
    tuple((h, 2 * v - b, 2 * u - c) for (h, v, u), (_, b, c) in zip(RIDGE, BACK, strict=True)),
    BACK,
    ((0, 24.9, 12.7), (4.6, 24.6, 12.3), (6.8, 25.0, 11.6)),
    ((0, 22.6, 12.4),),
)  # fmt: skip
OUTER_ARM = (
    ((0, 33.0, 13.2), (1.5, 32.6, 12.7), (2.8, 32.1, 12.4), (4.0, 31.4, 11.8), (5.7, 31.5, 11.3), (6.8, 31.0, 11.9)),
    ((0, 33.4, 11.3), (1.5, 32.6, 10.8), (2.8, 31.7, 10.0), (4.0, 31.2, 9.0), (5.7, 31.8, 7.6), (6.8, 33.0, 6.1),
     (8.2, 34.6, 4.45), (9.6, 35.9, 3.1)),
    ((0, 31.8, 9.0), (1.5, 31.2, 8.6), (2.8, 31.0, 8.2), (5.7, 31.0, 7.5), (6.8, 31.0, 6.2)),
    ((0, 29.0, 8.8), (2.8, 28.8, 9.1), (4.0, 28.6, 9.0), (5.7, 28.2, 8.3), (6.8, 27.4, 7.8)),
    ((0, 31.5, 12.3), (1.5, 31.1, 12.1), (2.8, 30.8, 12.0), (4.0, 30.6, 11.3), (5.7, 30.7, 10.9), (6.8, 29.9, 11.4)),
)  # fmt: skip
# The buttress before the outer arm: a ramp of two flat faces between two upright flanks, with sharp edges (M, December 2025; review). u and v.
FOOT_LINE = (15.6, 35.2), (12.5, 35.9)  # its straight foot (cut)
FLANKS = (12.4, 32.1), (10.0, 31.7)  # where the flanks run to: the outer arm's two corners at h 2.8
RAMP, FOLD = 0.66, 10.0  # how steeply it climbs, up to that arm, and by how many degrees its two faces turn from each other
RAMP_BACK = 5.6  # how far behind its foot it ends, inside the pier
# By height: how far the pier's skin lies inside the buttress, and how far the curve between arm and buttress reaches. So up to h 2.5 the sharp
# block is seen, and over the next two metres its edges run out in the rounded pier.
OPENS, OPEN_CURVE = ((2.45, 3.3), (0.10, 0.03)), ((2.3, 3.3), (0.3, 1.0))
SILL = ((14.0, 26.0, 0.25), (11.6, 29.0, 0.2), (11.0, 31.6, 0.25)), 0.75  # what joins the arms under the hole: its line and radius (D 14)
BEAM = ((12.9, 26.4, 5.05), (12.1, 28.2, 4.95), (11.7, 29.8, 4.95), (11.4, 30.5, 5.0)), 0.40  # and over it, on the tube's back (D 12 and 14)
# By v: how far the arm stands out of the wall's face, and how far its curve into the shell reaches. The two cross at a slight angle between the
# first two places, where they are one surface; from there on the pier lies over the wall, though its skin runs on deeper inside the shell.
# Towards the side window that curve is short, so that the pier's edge before the glass runs into the shell in a clean line.
FLUSH = (22.5, 23.4, 25.5, 32.0, 34.0), (-0.25, 0.035, 0.03, 0.03, 0.03), (0.4, 1.3, 1.0, 1.0, 0.2)
BAND_FREE = 29.0  # up to this v the rear pier has no dark band at the ground: the wall's own has run out before it (chosen)
REAR_BOX = (3.02, 21.73, 0.0), (19.2, 37.2, 9.6)  # beyond the place where the outer arm has gone into the shell
# A wall behind the hole and round the tube's end, u and v of its face (D sheet 8, the wall of the hall there).
BEHIND, BEHIND_THICK = ((13.0, 23.7), (11.3, 25.3), (10.0, 27.4), (8.9, 29.6), (8.15, 31.0)), 0.35


def clear_of_edge(pier, shells, p, level):
    """A pier without what would stand up outside the shells' edge or in the slot between them, over a level."""
    high = p[:, 2] > level - 0.5
    found = pier.copy()
    found[high] = np.maximum(pier[high], np.minimum(shells.gap(p[high]) + INSIDE_EDGE, p[high, 2] - level))
    return found


def once(read, places):
    """What read gives for rows of u and v, asked but once for each place: a grid of cells has many over each other."""
    if len(places) < 5000:
        return read(places)
    different, number = np.unique(places, axis=0, return_inverse=True)
    return read(different)[number.ravel()]


class Shells:
    """The shells as a field, a little smaller than they are, so that a skin merged with it closes inside them."""

    def __init__(self, roof):
        self.roof = roof
        edge = np.vstack([line[:-1] for _, line in roof.outline(0.6)])
        self.edge = np.vstack([edge, [[-41.0, 0.0]]])

    def gap(self, p):
        """How far places lie outside the shells' edge, seen from above, on either half: the edge is that of the north one."""
        ring = lambda q: np.concatenate([forms.ring_gap(part, self.edge) for part in np.array_split(q, len(q) // 4000 + 1)])
        return once(ring, np.column_stack([p[:, 0], np.abs(p[:, 1])]))

    def under(self, p):
        return once(lambda q: self.roof.heights(q)[1], np.column_stack([p[:, 0], np.abs(p[:, 1])]))

    def within(self, places, most):
        """The height of a sheet between the shell's two faces, most metres over the lower one, or not quite half-way where the shell is thin."""
        top, under = self.roof.heights(np.column_stack([places[:, 0], np.abs(places[:, 1])]))
        return under + np.minimum(most, 0.42 * (top - under))

    def lid(self, places):
        """The height of the lid that closes a pier inside the shell."""
        top, under = self.roof.heights(np.column_stack([places[:, 0], np.abs(places[:, 1])]))
        return under + np.minimum(LID, np.interp(np.abs(places[:, 1]), *LID_SHARE) * (top - under))

    def __call__(self, p):
        near = p[:, 2] > SHELLS_FROM  # under that height no shell is near enough to change a pier
        found = np.full(len(p), 2.0)
        found[near] = np.maximum(0.93 * (self.under(p[near]) + INTO_SHELL - p[near, 2]), self.gap(p[near]) + FROM_EDGE)
        return found

    def hide(self, p):
        """Which places lie inside the real shells."""
        return (p[:, 2] > self.under(p) + 0.01) & (self.gap(p) < 0)


def front_u(v, h):
    """Where the front window's glass stands."""
    start, bowed, at = GLASS_BOW
    foot = start + (bowed - start) * (np.asarray(v, float) / at) ** 2
    return foot + (np.asarray(h, float) - GLASS_FOOT) * (GLASS_HEAD - foot) / (GLASS_HEAD_H - GLASS_FOOT)


def front_field(shells):
    front, side, foot = forms.Leg(FRONT_ARM), forms.Leg(SIDE_ARM), np.array([(u, v) for v, u in FRONT_FOOT])
    arms = forms.rounded(lambda p: forms.merged(front(p), side(p), ARMS_MERGE), lambda h: np.interp(h, *FOOT_ROUND))

    def stands(p):
        """The arms, which run down into the foot's four straight sides."""
        share = 1 - smooth_step((p[:, 2] - FOOT_GROWS[0]) / (FOOT_GROWS[1] - FOOT_GROWS[0]))
        found = arms(p)
        low = share > 0
        found[low] = (1 - share[low]) * found[low] + share[low] * 0.8 * forms.ring_gap(p[low, :2], foot)
        return found

    return lambda p: clear_of_edge(forms.merged(stands(p), shells(p), INTO_FRONT), shells, p, 5.7)


def buttress():
    """The sharp block before the outer arm of the rear pier."""
    one, two = (np.array(p) for p in FOOT_LINE)
    along = normalised(two - one)
    out = np.array([-along[1], along[0]])
    out = out if out[1] > 0 else -out
    flank = lambda foot, back, inner: _away(np.array([back[1] - foot[1], foot[0] - back[0]]), np.subtract(inner, foot))
    middle, back = (one + two) / 2, np.mean(FLANKS, axis=0)
    climb = RAMP * float((middle - back) @ out)

    def ramp(low):
        """The two faces that meet in a fold up the ramp's middle, when the fold begins at a height over the straight foot."""
        ridge = np.array([[*middle, low], [*back, low + climb]])
        ways = [normalised(np.cross(ridge[0] - [*foot, 0], ridge[1] - [*foot, 0])) for foot in (one, two)]
        return [way * np.sign(way[2]) for way in ways]

    low, high = 0.0, 1.0
    for _ in range(40):
        half = (low + high) / 2
        turn = np.degrees(np.arccos(np.clip(ramp(half)[0] @ ramp(half)[1], -1, 1)))
        low, high = (half, high) if turn < FOLD else (low, half)
    planes = [((*out, 0), (*one, 0)), ((*-out, 0), (*(one - RAMP_BACK * out), 0)), ((0, 0, -1), (0, 0, SKIRT + 0.05))]
    planes += [((*flank(a, b, c), 0), (*a, 0)) for a, b, c in ((one, FLANKS[0], two), (two, FLANKS[1], one))]
    planes += [(way, (*foot, 0)) for way, foot in zip(ramp(low), (one, two))]
    return forms.Block(planes)


def _away(way, inner):
    return -way if way @ inner > 0 else way


def rear_field(shells, wall, block):
    inner, outer = forms.Leg(INNER_ARM), forms.Leg(OUTER_ARM, ease=0.7)

    def arms(p):
        flush = np.interp(p[:, 1], *FLUSH[:2])
        arm = np.maximum(inner(p), wall.out(p) - flush)
        web = np.minimum(forms.bar(p, *SILL), forms.bar(p, *BEAM))
        return forms.merged(forms.merged(outer(p), web, 0.9), arm, 0.9)

    soft = forms.rounded(arms, lambda h: np.full(len(h), ROUND))
    reach = lambda p: np.interp(p[:, 1], FLUSH[0], FLUSH[2])
    opened = lambda p: forms.merged(soft(p), block(p) + np.interp(p[:, 2], *OPENS), np.interp(p[:, 2], *OPEN_CURVE))
    return lambda p: clear_of_edge(forms.merged(opened(p), shells(p), reach(p)), shells, p, 6.2)


def like_block(block, points, normals):
    """Shades the pier like the buttress it opens out of, where the two cross, so that no line shows between them."""
    gaps = block.gaps(points)
    share = np.interp(np.abs(gaps.max(1)), (0.10, 0.25), (1, 0)) * np.interp(points[:, 2], (2.9, 3.6), (1, 0)) * (points[:, 2] > 0.5)
    return normalised((1 - share[:, None]) * normals + share[:, None] * block.ways[gaps.argmax(1)])


def like_wall(wall, points, normals):
    """Shades the rear pier like the wall it runs on from, where the two cross, so that no line shows between them."""
    share = np.interp(points[:, 1], (23.8, 24.8), (1, 0)) * np.interp(np.abs(wall.field(points)), (0.15, 0.3), (1, 0))
    beside = forms.slope(wall.field, points)
    beside /= np.linalg.norm(beside, axis=1, keepdims=True)
    normals = (1 - share[:, None]) * normals + share[:, None] * beside
    return normals / np.linalg.norm(normals, axis=1, keepdims=True)


def evened_out(ring):
    """A closed ring seen from above without its small kinks, so that it can be filled."""
    for _ in range(EVEN_OUT):
        ring = (np.roll(ring, 1, axis=0) + 2 * ring + np.roll(ring, -1, axis=0)) / 4
    return ring


def lid(solid, points, line, shells):
    """Closes the skin inside a shell: a narrow collar evens the open edge out, and a sheet that follows the shell's underside fills it."""
    edge = points[line]
    flat = evened_out(edge[:, :2])
    ring = np.column_stack([flat, shells.lid(flat)])
    for i in range(len(line)):
        j = (i + 1) % len(line)
        solid.face([edge[j], edge[i], ring[i]], "plaster")
        solid.face([edge[j], ring[i], ring[j]], "plaster")
    low, high = ring[:, :2].min(0), ring[:, :2].max(0)
    loose = np.stack(np.meshgrid(*(np.arange(a + 0.2, b, 0.45) for a, b in zip(low, high))), -1).reshape(-1, 2)
    loose = loose[forms.ring_gap(loose, ring[:, :2]) < -0.18]
    top, under = shells.roof.heights(np.column_stack([loose[:, 0], np.abs(loose[:, 1])]))
    even = (np.round((loose - low - 0.2) / 0.45).astype(int) % 2 == 0).all(1)
    loose = loose[even | (top - under < 0.4)]  # where the shell is thick the sheet may cut across its curve
    flat = np.vstack([ring[:, :2], loose])
    heights = np.append(ring[:, 2], shells.lid(loose))
    n = len(ring)
    made, _, faces, *_ = delaunay_2d_cdt([tuple(p) for p in flat], [(i, (i + 1) % n) for i in range(n)], [], 1, 1e-6)  # 1: inside the ring alone
    if len(made) != len(flat):
        raise ValueError(f"a pier's open edge crosses itself near {ring.mean(0).round(1)}")
    for face in faces:
        solid.face([np.append(flat[i], heights[i]) for i in face], "plaster", facing=(0, 0, 1))


def foot(solid, points, line):
    """Carries the open edge at the ground straight down as the skirt and closes it."""
    ring = points[line]
    deep = np.column_stack([ring[:, :2], np.full(len(ring), SKIRT)])
    middle = deep.mean(0)
    spokes = np.cross(deep[:, :2] - middle[:2], np.roll(deep, -1, axis=0)[:, :2] - middle[:2])
    star = bool((spokes > 0).all() or (spokes < 0).all())
    if not star:  # its sides are bent out a little down there: three points on one line would leave slivers in the underside
        off = deep[:, :2] - middle[:2]
        deep[:, :2] = middle[:2] + off * (1 - 0.004 * (off**2).sum(1, keepdims=True))
    for i in range(len(line)):
        j = (i + 1) % len(line)
        for corner in ([ring[j], ring[i], deep[i]], [ring[j], deep[i], deep[j]]):
            solid.face(corner, "plaster", None, None, [ground_shade(p[2]) for p in corner])
        if star:
            solid.face([deep[i], deep[j], middle], "plaster", facing=(0, 0, -1))
    if not star:
        solid.flat([tuple(p[:2]) for p in deep], lambda x, y: SKIRT, "plaster", up=False)


def stand_clear(points, off, way, least):
    """Moves places that lie almost in another surface to one side of it, so that the two never lie in one plane.

    off is how far each is from it, and least how far it should be."""
    least = np.broadcast_to(least, off.shape)
    close = np.abs(off) < least
    points[close] += (np.where(off[close] < 0, -1, 1) * least[close] - off[close])[:, None] * way[close]


class Pier(NamedTuple):
    """What tells one pier from another: its field and the box it lies in, its sharp corners at the ground, which places no eye sees behind the
    windows, what it runs on from and what it opens out of, if anything."""

    name: str
    field: Callable
    box: tuple
    corners: tuple
    indoors: Callable
    wall: Wall | None = None
    block: forms.Block | None = None


def spread_out(pier, shells):
    """The skin of a pier with its points spread out over it: the points, their shading and the faces.

    The net's points lie where flat sides would meet, a little outside a rounded edge, and unevenly: the edge would look notched."""
    field = pier.field
    points, normals, faces = forms.net(field, *pier.box, CELL)
    # Not where it goes into a shell: there each point keeps to its own side.
    over_ground = points[:, 2:] > pier.box[0][2] + 0.5 * CELL
    share = 0.5 * ((shells.gap(points) > 0) | (points[:, 2] < shells.under(points) - 0.15))[:, None]
    for _ in range(EVEN_NET):
        spread = points + share * (forms.beside(faces, points) - points)
        points = np.where(over_ground, forms.settle(field, spread, rounds=3), forms.settle(field, points, still=(1, 1, 0), rounds=3))
    points = np.where(over_ground, forms.settle(field, points, rounds=4, most=0.05), points)
    for v, u in pier.corners:
        for high, level in ((0.0, points[:, 2] < 1e-6), (CORNER_H, (points[:, 2] > 0.03) & (points[:, 2] < 0.35))):
            gap = np.linalg.norm(points[:, :2] - (u, v), axis=1) + np.where(level, 0, 99)
            points[gap.argmin()] = u, v, high
    for _ in range(EVEN_NET):
        normals = normalised(normals + forms.beside(faces, normals))
    return points, normals, faces


def set_apart(pier, shells, points):
    """Moves a pier's points clear of the surfaces it crosses, and keeps them out of the shells' thin valleys."""
    below = np.where(shells.gap(points) < 0, shells.under(points) - points[:, 2], 9.0)
    stand_clear(points, below, np.tile([0.0, 0.0, -1.0], (len(points), 1)), np.where(pier.indoors(points), CLEAR, CLEAR_SEEN))
    if pier.wall:
        way = forms.slope(pier.wall.field, points) * np.where(points[:, 2:] > pier.box[0][2] + 0.5 * CELL, 1, (1, 1, 0))
        way /= np.linalg.norm(way, axis=1, keepdims=True)
        stand_clear(points, np.where(points[:, 1] < FLUSH[0][1] + 0.1, pier.wall.field(points), 9.0), way, CLEAR_WALL)
    # Where a shell is thin its valleys must not be pierced from below.
    top, under = shells.roof.heights(np.abs(points[:, :2] * [0, 1]) + points[:, :2] * [1, 0])
    points[:, 2] = np.where(shells.gap(points) < 0, np.minimum(points[:, 2], under + 0.6 * (top - under)), points[:, 2])


def like_beside(pier, shells, points, normals):
    """Where the skin goes into a shell, a wall or the buttress it takes the shading of that, so that no line shows."""
    below = shells.under(points) - points[:, 2]
    share = (1 - smooth_step(below / 0.16))[:, None] * (shells.gap(points) < 0)[:, None]
    normals = (1 - share) * normals + share * shells.roof.normals(points[:, :2])[1]
    normals /= np.linalg.norm(normals, axis=1, keepdims=True)
    if pier.wall:
        normals = like_wall(pier.wall, points, normals)
    return like_block(pier.block, points, normals) if pier.block else normals


def spared(pier, shells, points, normals, faces):
    """The skin's triangles without the points it can spare."""
    below = np.where(shells.gap(points) < 0.3, shells.under(points) - points[:, 2], 9.0)
    most = np.where((below < -0.03) | pier.indoors(points), THIN_HIDDEN, THIN)
    if pier.block:
        most = np.where(pier.block(points) < -0.06, THIN_HIDDEN / 2, most)
    most[(below > -0.03) & (below < HOLD)] = THIN_CLOSE
    if pier.wall:
        most[(np.abs(pier.wall.field(points)) < 0.12) & (points[:, 1] < 25.0)] = THIN_CLOSE
    return thinned(points, normals, faces, most, below < 0)


def build_pier(pier, shells):
    """One pier as a closed shape: the skin outside the shells, its lids and its skirt."""
    points, normals, faces = spread_out(pier, shells)
    set_apart(pier, shells, points)
    hidden = shells.hide(points)
    faces = one_piece(points, forms.without_pinches(faces, ~hidden[faces].all(1)))
    normals = like_beside(pier, shells, points, normals)
    faces = as_triangles(points, faces)
    before, faces = len(faces), spared(pier, shells, points, normals, faces)
    print("PIER", pier.name, before, "triangles laid,", len(faces), "kept")
    solid = Solid(pier.name)
    climbs = lambda p, way: 1.0 if pier.wall and p[1] < BAND_FREE else way[2]
    for corner, ways in forms.cut_at(points, normals, faces, [TONE_CUT]):
        ways = forms.turned_out(corner, ways)
        solid.face(corner, "plaster", None, ways, [foot_shade(p[2], climbs(p, way)) for p, way in zip(corner, ways)])
    for line in forms.loops(faces):
        if np.abs(points[line][:, 2] - pier.box[0][2]).max() < 1e-6:
            foot(solid, points, line)
        else:
            lid(solid, points, line, shells)
    return solid


def one_piece(points, faces):
    """The largest connected part of a skin."""
    root = np.arange(len(points))
    while True:
        low = root[faces].min(1)
        new = root.copy()
        np.minimum.at(new, faces.ravel(), np.repeat(low, faces.shape[1]))
        if (new == root).all():
            break
        root = new
    owner = root[faces[:, 0]]
    names, counts = np.unique(owner, return_counts=True)
    return faces[owner == names[counts.argmax()]]


def mirrored(solid):
    """The same shape on the south side."""
    made, turn = Solid(solid.name), np.array([1, -1, 1])
    made.points = [p * turn for p in solid.points]
    made.triangles = [
        (ids[::-1], paint, uvs[::-1], [np.asarray(n) * turn for n in normals[::-1]], shades[::-1])
        for ids, paint, uvs, normals, shades in solid.triangles
    ]
    return made


def build_behind(shells):
    """The wall behind the rear pier's hole."""
    face = np.array(BEHIND, float)
    way = np.gradient(face, axis=0)
    into = np.column_stack([-way[:, 1], way[:, 0]]) / np.linalg.norm(way, axis=1, keepdims=True)
    outline = [*face, *(face + BEHIND_THICK * into)[::-1]]
    if sum(a[0] * b[1] - b[0] * a[1] for a, b in pairwise([*outline, outline[0]])) < 0:
        outline = outline[::-1]
    head = lambda x, y: float(shells.under(np.array([[x, y, 0.0]]))[0]) + 0.07
    return extrude("wall behind the pier", outline, SKIRT + 0.06, head, "plaster")  # no two undersides lie in one plane


def build_buttress(block):
    """The sharp block as a closed shape, each face flat."""
    solid = Solid("buttress")
    for ring, way in block.faces(GROUND_ROWS):
        out = way @ block.ways[0] > 0.999  # the narrow face under the ramp's fold takes the ramp's tone
        solid.face(ring, "plaster", None, None, [foot_shade(p[2], max(way[2], 0.4 if out else 0)) for p in ring], facing=way)
    return solid


def build(roof):
    """The four piers and the walls behind the rear ones."""
    shells = Shells(roof)
    behind_front = lambda p: (p[:, 0] > front_u(p[:, 1], p[:, 2]) + UNSEEN_BEHIND) & (p[:, 1] < UNSEEN_TO)
    front = build_pier(Pier("front pier", front_field(shells), FRONT_BOX, FRONT_FOOT, behind_front), shells)
    wall = Wall(roof)
    block = buttress()
    behind_oval = lambda p: (wall.out(p) < -0.1) & (p[:, 1] < 26)
    rear = build_pier(Pier("rear pier", rear_field(shells, wall, block), REAR_BOX, (), behind_oval, wall, block), shells)
    north = [front, rear, build_buttress(block), build_behind(shells)]
    return north + [mirrored(s) for s in north]
