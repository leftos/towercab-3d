"""Paints, and the parts that both pushback tugs have.

Axes: metres, Z up, +X away from the aircraft. The specification is docs/modelling/briefs/pushback-tugs.md.
"""

import math

import numpy as np
from mathutils import Matrix
from tug_shapes import (
    END,
    SIDE,
    Look,
    Y,
    Z,
    box,
    circle,
    cut,
    cut_rect,
    grown,
    joined,
    lathed,
    lofted,
    painted,
    plate,
    rect,
    repaint,
    rod,
    rounded,
    striped,
)

SUNK = 0.02  # tyres into the ground
SPOKES = 5  # hand holes in a rim
NUTS = 8


class Paints:
    """The brief's "Materials" and "Lamps and beacon"."""

    def __init__(self):
        self.white, self.dark = painted("#DEDFDD"), painted("#3A3C3E")
        self.tyre, self.yellow = painted("#2D3034", soft=False), painted("#E0A81C", soft=False)
        self.grey, self.pale = painted("#7F858A"), painted("#9EA3A6")
        self.glass, self.beacon = Look("glass"), Look("beacon")
        self.head = Look("lamps", (0.90, 0.756, 0.576))
        self.tail = Look("lamps", (0.80, 0.04, 0.016))
        self.band = Look("lamps", (0.35, 0.294, 0.224))

    def warn(self, what, facing, along, **how):
        """Yellow and dark stripes on the faces that look one way."""
        return striped(what, facing, along, (self.yellow, self.dark), **how)


def under(p, n):
    """Soft darkening under and low on the body, as a part of the paint."""
    low = 0.88 + 0.12 * min(max((p[2] - 0.20) / 0.45, 0), 1)
    return low * (0.86 if n[2] < -0.5 else 1.0)


def shaded(parts):
    for what in parts:
        what.shade = what.shade or under
    return parts


# ================================================================ wheels
def wheel(p, name, x, side, *, radius, inner, outer):
    """A tyre on a deep dished rim with hand holes and nuts. inner and outer are the y of the tyre's faces. Returns its parts."""
    r, wide, axle = radius, outer - inner, radius - SUNK
    rim, hub, groove = 0.52 * r, 0.20 * r, 0.01
    third = wide / 6
    middle = (inner + outer) / 2
    tread = [q for m in (middle - third, middle + third) for q in ((m - groove, r), (m, r - 0.02), (m + groove, r))]
    profile = [
        (inner, 0), (inner, 0.84 * r), (inner + 0.10 * r, r), *tread, (outer - 0.09 * r, r), (outer, 0.86 * r),
        (outer - 0.008, rim), (outer - 0.008, rim - 0.024), (outer - 0.09, rim - 0.05), (outer - 0.08, hub),
        (outer - 0.028, hub - 0.004), (outer - 0.028, 0),
    ]  # fmt: skip
    looks = [p.tyre] * 11 + [p.pale] + [p.grey] * 4
    made = lathed(name, (x, 0, axle), (0, side, 0), profile, looks, count=32, crease=60)
    out, spot = side * np.array([0, 1, 0]), (hub + rim - 0.05) / 2
    holes = []
    for turn in 2 * np.pi * np.arange(SPOKES) / SPOKES + math.pi / 2:
        centre = np.array([x + spot * math.cos(turn), 0, axle + spot * math.sin(turn)])
        deep = [(outer - 0.11, 0), (outer - 0.11, 0.08 * r), (outer - 0.05, 0.08 * r), (outer - 0.05, 0)]
        holes.append(lathed("hole", centre, out, deep, p.dark, count=8))
    return [cut(made, *holes), *nuts(p, (x, axle), side, 0.74 * hub, outer - 0.028, r / 32)]


def nuts(p, axle, side, around, face, radius):
    """Six-sided nuts round a hub, on its face."""
    found = []
    for turn in 2 * np.pi * (np.arange(NUTS) + 0.5) / NUTS:
        middle = (axle[0] + around * math.cos(turn), axle[1] + around * math.sin(turn))
        found.append(bolt(p, "nut", middle, SIDE, side, face, radius, 0.020))
    return found


def bolt(p, name, middle, board, side, face, radius, high, sunk=0.004):
    """A six-sided head that stands so high over a face of the board, on its upper side or, where side is -1, under a face at -face."""
    depth = (face - sunk, face + high) if side > 0 else (-face - high, sunk - face)
    return plate(name, circle(middle, radius, 6), board, depth, p.pale)


# ================================================================ lamps
def lamp(p, name, place, way, size, across, look, *, rim=0.03, deep=0.07, stand=None):
    """A dark housing with a rim, and a lens sunk in it. place is the middle of the lens on its face, way 1 or -1 along x.

    stand is a part that carries the housing and becomes one shape with it.
    """
    x, y, z = place
    wide, high = size
    front, back = x + way * rim, x - way * deep
    outline = rounded(rect((y - wide / 2, y + wide / 2), (z - high / 2, z + high / 2)), 0.03, 1)
    depth = (min(front, back), max(front, back))
    housing = plate(f"{name} housing", outline, END, depth, p.dark, bevel=(0.01, 0) if way < 0 else (0, 0.01))
    sink = sorted((x - way * 0.022, front + way * 0.05))
    housing = joined(housing, stand) if stand else housing
    housing = cut(housing, plate("sink", grown(outline, -0.022), END, sink, p.dark))
    r = across / 2
    face = way * x
    dome = [(face - 0.035, 0), (face - 0.035, r), (face - 0.01, r), (face, 0.55 * r), (face, 0)]
    return [housing, lathed(name, (0, y, z), (way, 0, 0), dome, look, count=12)]


def beacon(p, x, y, foot, top, radius):
    """A smooth, slightly domed drum on a dark foot. foot holds the heights of the foot."""
    r = radius
    drum = [(foot[1] - 0.01, 0), (foot[1] - 0.01, r), (top - 0.03, 0.96 * r), (top - 0.008, 0.7 * r), (top, 0)]
    base = [(foot[0] - 0.02, 0), (foot[0] - 0.02, r + 0.02), (foot[1], r + 0.02), (foot[1], 0)]
    return [
        lathed("beacon", (x, y, 0), Z, drum, p.beacon, count=20, crease=60),
        lathed("beacon foot", (x, y, 0), Z, base, p.dark, count=16),
    ]


# ================================================================ cabs
def ring(x, half, radii, height, steps=4):
    """A cab's outline at one height, seen from above. radii are those of the corners at low x and at high x."""
    (a, b), (r, s) = x, radii
    at = height if callable(height) else lambda _: height
    return [np.array([u, v, at(u)]) for u, v in rounded([(a, -half), (b, -half), (b, half), (a, half)], [r, s, s, r], steps)]


def roof(p, x, half, radius, heights):
    """A roof slab with a crown. heights are its underside, its edge and its middle."""
    low, edge, top = heights
    rings = [ring(x, half, (radius, radius), low), ring(x, half, (radius, radius), edge - 0.015)]
    whole = np.array(ring(x, half, (radius, radius), 0.0))
    middle = whole.mean(0)
    for part in (0.975, 0.80, 0.55, 0.28):
        rings.append(list(middle + part * (whole - middle) + Z * (edge + (top - edge) * (1 - part**2))))
    return lofted("roof", rings, p.white, crease=60)


def lamp_band(p, x, half, radius, heights):
    """The warm band under the roof's edge."""
    return lofted("lamp band", [ring(x, half, (radius, radius), z) for z in heights], p.band, crease=60)


# ================================================================ inside of a cab
def seat(p, x, y, floor, way, heights, *, low=0.40):
    """A driver's seat, low over the floor. way is where its driver looks, along x; heights are the tops of its back and headrest."""
    back, head = heights
    low = floor + low
    lean = lambda a, b: sorted((x - way * a, x - way * b))
    return [
        box("seat foot", (x - 0.12, x + 0.12), (y - 0.14, y + 0.14), (floor - 0.005, low - 0.08), p.dark),
        box("seat", (x - 0.23, x + 0.23), (y - 0.23, y + 0.23), (low - 0.10, low + 0.03), p.tyre, bevel=0.03, corner=0.05),
        plate("seat back", cut_corners(y, 0.22, (low - 0.02, back)), END, lean(0.27, 0.16), p.tyre, bevel=0.025),
        plate("headrest", cut_corners(y, 0.13, (back + 0.02, head)), END, lean(0.25, 0.17), p.tyre, bevel=0.02),
        box("headrest post", tuple(lean(0.225, 0.20)), (y - 0.05, y + 0.05), (back - 0.05, back + 0.06), p.dark),
    ]


def cut_corners(y, half, heights):
    low, high = heights
    return [(y - half, low), (y + half, low), (y + half, high - 0.05), (y + half - 0.05, high), (y - half + 0.05, high), (y - half, high - 0.05)]


def steering(p, x, y, height, way):
    """A wheel on its column, leaning by 30 degrees to a driver who looks way along x."""
    tilt = math.radians(30)
    up = np.array([-way * math.sin(tilt), 0, math.cos(tilt)])
    centre = np.array([x, y, height])
    along, r = np.cross((0, 1, 0), up), 0.18
    turns = 2 * np.pi * np.arange(14) / 14
    rings = []
    for t in turns:
        out = math.cos(t) * along + math.sin(t) * np.array([0, 1, 0])
        rings.append([centre + (r + 0.02 * math.cos(a)) * out + 0.02 * math.sin(a) * up for a in 2 * np.pi * np.arange(5) / 5])
    rim = lambda a: centre + r * (math.cos(a) * along + math.sin(a) * np.array([0, 1, 0]))
    spokes = [rod("spoke", [centre - 0.02 * up, rim(a)], 0.014, p.tyre, sides=4) for a in (0.3, 2.84, 4.71)]
    return [
        lofted("steering wheel", rings, p.tyre, closed=True, crease=80),
        *spokes,
        rod("steering column", [centre + 0.01 * up, centre - 0.38 * up], 0.03, p.dark, sides=6),
    ]


# ================================================================ small things
def strip(a, b, wide):
    """A straight strip between two points of a drawing."""
    a, b = np.asarray(a, float), np.asarray(b, float)
    across = np.array([a[1] - b[1], b[0] - a[0]]) / np.linalg.norm(b - a) * wide / 2
    return [a - across, b - across, b + across, a + across]


def slats(name, u, v, count, board, face, look, *, deep=0.02, share=0.5):
    """The cutters of a louvre: count slots over the height v, u wide, cut into the face of a board at that height."""
    pitch = (v[1] - v[0]) / count
    middles = [v[0] + (i + 0.5) * pitch for i in range(count)]
    return [plate(name, rect(u, (m - share * pitch / 2, m + share * pitch / 2)), board, (face - deep, face + 0.05), look) for m in middles]


def darker(look, part=0.75):
    """A paint darkened as far as the brief allows, for grooves and slots."""
    return look._replace(paint=tuple(part * c for c in look.paint))


def eye(p, x, height, face):
    """A ring to lash the tug down by, standing on a side wall at y = face."""
    section = [(face - 0.02, 0.026), (face + 0.02, 0.026), (face + 0.02, 0.045), (face - 0.02, 0.045)]
    return lathed("tie-down eye", (x, 0, height), (0, 1, 0), section, p.dark, count=8, closed=True)


def mirror(p, x, y, z, looks, arms):
    """A mirror on arms. looks is the side of its glass, along x; arms are pairs of a place on the cab and the height at the mirror."""
    middle = (x[0] + x[1]) / 2
    made = plate("mirror", cut_rect(y, z, 0.025), END, x, p.dark, bevel=0.012)
    (a, b), (c, d) = (y[0] + 0.025, y[1] - 0.025), (z[0] + 0.025, z[1] - 0.025)
    planes = [((0, v, 0), Y) for v in (a, b)] + [((0, 0, v), Z) for v in (c, d)]
    made = repaint(made, planes, lambda q: p.pale if a < q[1] < b and c < q[2] < d else None, (looks, 0, 0))
    ends = [rod("mirror arm", [start, (middle, y[0] + 0.03, high)], 0.018, p.dark, sides=6) for start, high in arms]
    return [made, *ends]


def wiper(p, board, foot, tip):
    """A wiper on a windscreen's board: a short arm and a blade."""
    foot, tip = np.asarray(foot, float), np.asarray(tip, float)
    base = cut_rect((foot[0] - 0.035, foot[0] + 0.035), (foot[1] - 0.03, foot[1] + 0.03), 0.015)
    return [joined(plate("wiper", strip(foot, tip, 0.03), board, (-0.02, 0.022), p.dark), plate("wiper foot", base, board, (-0.025, 0.035), p.dark))]


def moved(parts, by):
    """The parts, shifted."""
    for what in parts:
        what.mesh.transform(Matrix.Translation(by))
    return parts
