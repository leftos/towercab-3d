"""KJFK TWA Flight Center: lays the pictures on the finished shapes and shades them, without moving a corner.

It runs over the closed shapes after all parts are built, by their names, and gives each corner

    its place on the plaster tile or on the glass sheet, where the part's own module has not done so
    its tone: darker in the hollow under the canopy, in the piers' holes and where a pier meets a shell, softly blotched on the level roofs
    its light at night, by its place on the glass sheet's ramp, for `lit_plaster`

"brief" is docs/modelling/briefs/kjfk-flight-center.md, its sections "Materials" and "Night"; "chosen" was settled here and judged on the stills.
"""

import numpy as np
from common.mesh import normalised
from kjfk import flight_center_forms as forms
from kjfk import flight_center_pictures as pictures
from kjfk import flight_center_wings as wings
from kjfk.flight_center_glass import FRONT_END, FRONT_HALF, REAR_HALF
from kjfk.flight_center_piers import Shells, front_u
from kjfk.flight_center_rear import HEADS
from kjfk.flight_center_skin import smooth_step

DEEPEST = 0.75  # the darkest tone of the hollow and of the piers' holes (brief)
AT_SHELL = 0.85  # where a pier meets a shell (brief)
FADES = 1.5  # metres over which both run out (brief)
HOLLOW = 5.4, 1.4  # the hollow's deepest line: metres in from the canopy's edge, and height (brief)
# The piers' holes seen along u: v, the lowest and the highest height of their middle line, half their width, and their height over their width.
HOLES = {"front pier": (14.2, 3.9, 6.5, 1.35, 1.0), "rear pier": (28.7, 2.9, 2.9, 3.15, 4.0 / 6.3)}  # brief
WALL_JOINS = 17.0, 22.0  # over which v the wall round the oval takes the pier's tone under the shell, so that no line parts them (chosen)
TUBES = "north tube", "south tube", "column"
TUBE_TONE = 0.93  # brief
ASKEW = 0.72  # a face whose shading turns farther from it than this cosine counts as lit askew
ROOF_TONE, ROOF_PATCH = 0.92, 0.053  # the level roofs: 3 L* under the canopy, and 2 L* more in patches (brief), as shares of linear light
ROOF_FROM, ROOF_EVEN = 5.8, 0.8  # metres behind the canopy's edge where they begin (brief), and over how many their tone sets in (chosen)
PATCH_WAVES = 9.0, 20.0  # metres from patch to patch, for patches of 4 to 10 m (brief)

WALL_LIGHT = (0.25, 2.95), (0.45, 0.60)  # the hollow wall's light by height, from its foot to the soffit (brief)
DOOR_LIGHT, DOOR_NEAR = 0.10, (2.0, 3.5)  # how much more near a door, and within how many metres: in full, and at all (brief; the fade chosen)
FIN_LIGHT, FIN_FROM = 0.35, (54.8, 72.0)  # what it falls to at the fin, and over which v (brief; from two metres past the last door)
UNDER_LIGHT = 0.06, 5.0  # the shells' undersides at a window's head, and how many metres outside it none is left (brief)
UNDER_CLEAR = 3.0  # metres from a pier or the wall round the oval over which it sets in: those give no light, and a line would part them (chosen)


class Skin:
    """A shape's triangles as arrays: corners, shading, places on the picture and tones, each by triangle and corner."""

    def __init__(self, solid):
        self.solid = solid
        points = np.array(solid.points)
        self.ids = np.array([t[0] for t in solid.triangles])
        self.paint = np.array([t[1] for t in solid.triangles])
        self.uv, self.normal, self.tone = (np.array([t[k] for t in solid.triangles], float) for k in (2, 3, 4))
        self.place = points[self.ids]

    def put_back(self):
        rows = zip(self.ids.tolist(), self.paint.tolist(), self.uv.tolist(), self.normal, self.tone.tolist())
        self.solid.triangles = [(ids, paint, [tuple(c) for c in uv], list(normal), tone) for ids, paint, uv, normal, tone in rows]


def by_corner(reader, places):
    """Reads something at each corner of some triangles: reader takes rows of places."""
    return reader(places.reshape(-1, 3)).reshape(places.shape[:2]) if len(places) else np.zeros(places.shape[:2])


def along_line(places, line):
    """For rows of u and v: metres along a line to the nearest place on it, and metres from it."""
    start, way = line[:-1], np.diff(line, axis=0)
    run = np.append(0, np.cumsum(np.linalg.norm(way, axis=1)))
    off = places[:, None] - start
    share = np.clip((off * way).sum(-1) / (way**2).sum(-1), 0, 1)
    gap = np.linalg.norm(off - share[..., None] * way, axis=-1)
    k, row = gap.argmin(1), np.arange(len(places))
    return run[k] + share[row, k] * np.diff(run)[k], gap[row, k]


# ================================================================ the plaster tile
def lay_by_side(skin, mine):
    """Lays the tile on each face from the side it looks to: by v and height seen along u, by u and height from the sides, in plan on level ones."""
    place, lean = skin.place[mine], np.abs(normalised(skin.normal[mine].mean(1)))
    flat = np.abs(normalised(np.cross(place[:, 1] - place[:, 0], place[:, 2] - place[:, 0])))
    to_side = np.where(lean[:, 2] > 1.5 * lean[:, :2].max(1), 2, np.where(lean[:, 1] > 1.6 * lean[:, 0], 1, 0))
    thin = flat[np.arange(len(flat)), to_side] < 0.35  # the tile would be drawn out there: such a face takes the side it really looks to
    to_side[thin] = flat[thin].argmax(1)
    level, side = to_side == 2, to_side == 1
    across = np.where((side & ~level)[:, None], place[..., 0] * np.sign(place[:, :1, 1]), place[..., 1])
    skin.uv[mine] = np.stack([across, np.where(level[:, None], place[..., 0], place[..., 2])], axis=2) / pictures.TILE


def lay_by_edge(skin, mine):
    """Lays it on the walls of a wing by the length along its rear edge and the height, and in plan on level faces."""
    place = skin.place[mine]
    for side, runs in ((1, wings.NORTH_REAR), (-1, wings.SOUTH_REAR)):
        here = np.sign(place[:, 0, 1]) == side
        line = np.vstack([points for _, points in runs]) * [1.0, side]
        line = line[np.append(True, np.linalg.norm(np.diff(line, axis=0), axis=1) > 1e-6)]
        run = lambda p, line=line: np.sum(along_line(p[:, :2], line), axis=0)  # the distance from it too, for walls that run away from it
        level = np.abs(normalised(skin.normal[mine][here].mean(1)))[:, 2] > 0.85
        across = np.where(level[:, None], place[here][..., 1], by_corner(run, place[here]))
        up = np.where(level[:, None], place[here][..., 0], place[here][..., 2])
        skin.uv[np.flatnonzero(mine)[here]] = np.stack([across, up], axis=2) / pictures.TILE


def rest_on_spot(skin):
    """Gives one spot of the tile to each face that is lit as if it looked elsewhere: those hide inside a shell, a block or a collar's gap, and the
    relief has no sound direction there."""
    flat = normalised(np.cross(skin.place[:, 1] - skin.place[:, 0], skin.place[:, 2] - skin.place[:, 0]))
    askew = (skin.paint == "plaster") & ((flat[:, None] * normalised(skin.normal)).sum(2).min(1) < ASKEW)
    skin.uv[askew] = skin.uv[askew].mean(1, keepdims=True)


# ================================================================ tones
def edge_distance(places):
    """How far rows of places lie from the canopy's edge, seen from above."""
    return along_line(np.column_stack([places[:, 0], np.abs(places[:, 1])]), np.array(wings.CANOPY, float))[1]


def hollow_tone(places):
    off = np.hypot(edge_distance(places) - HOLLOW[0], places[:, 2] - HOLLOW[1])
    return 1 - (1 - DEEPEST) * np.clip(1 - off / FADES, 0, 1)


def hole_tone(name, place, normal):
    """Darker where a pier's face looks into its hole."""
    v, low, high, half, share = HOLES[name]
    off = np.stack([v - np.abs(place[..., 1]), np.clip(place[..., 2], low, high) - place[..., 2]], axis=-1) / [1, share]
    far = np.linalg.norm(off, axis=-1)
    way = normalised(off / [1, share]) * np.stack([np.sign(place[..., 1]), np.ones(far.shape)], axis=-1)
    looks = np.clip((way * normal[..., 1:]).sum(-1), 0, 1)
    return 1 - (1 - DEEPEST) * smooth_step(looks) * np.clip(1 - (far - half) / FADES, 0, 1)


def joint_tone(metres):
    """The tone so many metres from where a pier meets a shell."""
    return 1 - (1 - AT_SHELL) * (1 - smooth_step(np.clip(metres / FADES, 0, 1)))


def under_shell_tone(shells, name):
    """The tone of a pier or the wall beside it by how far below the shell a place lies."""

    def tone(places):
        below = np.where(shells.gap(places) < 0, np.maximum(shells.under(places) - places[:, 2], 0), 99.0)
        part = 1.0 if name != "rear wall" else smooth_step((np.abs(places[:, 1]) - WALL_JOINS[0]) / (WALL_JOINS[1] - WALL_JOINS[0]))
        return 1 - part * (1 - joint_tone(below))

    return tone


def roof_tone(places):
    """The level roofs: darker than the canopy, in soft patches."""
    rng = np.random.default_rng(pictures.SEED)
    turn, wave, shift = rng.uniform(0, np.pi, 14), rng.uniform(*PATCH_WAVES, 14), rng.uniform(0, 2 * np.pi, 14)
    swing = np.cos(2 * np.pi * (places[:, :1] * np.cos(turn) + places[:, 1:2] * np.sin(turn)) / wave + shift).sum(1) / np.sqrt(14)
    patch = smooth_step(np.clip(0.5 + 0.45 * swing, 0, 1))
    sets_in = smooth_step(np.clip((edge_distance(places) - ROOF_FROM) / ROOF_EVEN, 0, 1))
    return 1 - sets_in * (1 - ROOF_TONE + ROOF_PATCH * patch)


# ================================================================ light at night
def wall_light(places):
    """The level of the hollow wall, its soffit, ribs and door heads: more near a door, less towards the fin."""
    v = np.abs(places[:, 1])
    level = np.interp(places[:, 2], *WALL_LIGHT)
    fin = smooth_step(np.clip((v - FIN_FROM[0]) / (FIN_FROM[1] - FIN_FROM[0]), 0, 1))
    near = np.abs(v[:, None] - np.array(wings.DOORS)).min(1)
    return level + (FIN_LIGHT - level) * fin + DOOR_LIGHT * np.interp(near, DOOR_NEAR, (1, 0))


def window_heads():
    """The ring of all windows' heads under the shells, seen from above."""
    half = [*HEADS, *REAR_HALF[2][::-1], *FRONT_HALF[2][1:], (FRONT_END, front_u(FRONT_END, 7.0)), (0, front_u(0, 8.4))]
    half = np.array([(float(u), float(v)) for v, u in half])
    return np.vstack([half, (half * [1, -1])[-2:0:-1]])


def under_light(places):
    """The level of the shells' undersides: a little where a window's head lights them, none a few metres outside it."""
    ring, top, reach = window_heads(), *UNDER_LIGHT
    gap = np.concatenate([forms.ring_gap(part, ring) for part in np.array_split(places[:, :2], len(places) // 2000 + 1)])
    return top * np.clip(1 - np.maximum(gap, 0) / reach, 0, 1)


# ================================================================ all of it
def paint_wing(skin):
    lit, white = skin.paint == "lit_plaster", skin.paint == "shell_white"
    skin.tone[lit] *= by_corner(hollow_tone, skin.place[lit])
    lay_light(skin, by_corner(wall_light, skin.place[lit]))
    level = white & (skin.place[..., 2].min(1) > wings.ROOF_H - 0.005) & (skin.solid.name == "wing")
    skin.tone[level] *= by_corner(roof_tone, skin.place[level])
    if skin.solid.name == "fin roof":
        skin.tone[white] *= ROOF_TONE
    lay_by_edge(skin, skin.paint == "plaster")


def paint_pier(skin, shells):
    """A pier or the wall beside it: the darker of its hole's tone and the shell's."""
    name, mine = skin.solid.name, skin.paint == "plaster"
    tone = by_corner(under_shell_tone(shells, name), skin.place)
    if name in HOLES:
        tone = np.minimum(tone, hole_tone(name, skin.place, skin.normal))
    skin.tone[mine] *= tone[mine]
    lay_by_side(skin, mine)


def paint_underside(skin, joints):
    """The shells' undersides, darker beside the piers and with the windows' light. joints, rows of u and v, are the places at which piers and the
    wall round the oval reach them."""
    under = skin.paint == "lit_plaster"
    at_pier = joints[(joints[:, 0] < 0) | (np.abs(joints[:, 1]) > WALL_JOINS[1])]
    near = lambda p, line: np.concatenate([np.linalg.norm(q[:, None, :2] - line, axis=2).min(1) for q in np.array_split(p, len(p) // 500 + 1)])
    skin.tone[under] *= joint_tone(by_corner(lambda p: near(p, at_pier), skin.place[under]))
    sets_in = lambda p: smooth_step(np.clip(near(p, joints) / UNDER_CLEAR, 0, 1))
    lay_light(skin, by_corner(lambda p: under_light(p) * sets_in(p), skin.place[under]))


def lay_light(skin, level):
    """Lays the faces of `lit_plaster` on the ramp, by the level of light at each corner."""
    skin.uv[skin.paint == "lit_plaster"] = np.stack(np.broadcast_arrays(*pictures.lit(level)), axis=2)


def paint(solids, roof):
    """Paints all shapes of the building in place."""
    shells, skins = Shells(roof), [Skin(s) for s in solids if s.triangles]
    meets = []
    for skin in skins:
        name = skin.solid.name
        if name in (*HOLES, "rear wall"):
            p = skin.place.reshape(-1, 3)
            meets.append(p[(np.abs(shells.under(p) - p[:, 2]) < 0.06) & (shells.gap(p) < 0), :2])
    joints = np.unique(np.round(np.vstack(meets), 2), axis=0)
    for skin in skins:
        name = skin.solid.name
        if name in ("wing", "fin", "fin roof", "rib", "door"):
            paint_wing(skin)
        elif name in (*HOLES, "rear wall"):
            paint_pier(skin, shells)
        elif name == "shells":
            paint_underside(skin, joints)
        elif name in TUBES:
            skin.tone[skin.paint == "plaster"] *= TUBE_TONE
        else:
            lay_by_side(skin, skin.paint == "plaster")
        rest_on_spot(skin)
        unseen = np.isin(skin.paint, pictures.SHEETED) & (skin.uv == 0.5).all((1, 2))  # backs and edges of the glass
        skin.uv[unseen] = pictures.UNSEEN
        skin.put_back()
    return solids
