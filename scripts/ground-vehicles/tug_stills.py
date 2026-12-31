"""The stills of the two pushback tugs. Aircraft, nose wheels and apron are stand-ins: rendered, never exported."""

import math
from typing import NamedTuple

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from common import measure, views
from common.textures import rgb, to_linear
from mathutils import Matrix, Vector
from tug_towbar import AXLE_HEIGHT, AXLES, HITCH, STRETCH_FROM, stretch
from tug_towbarless import AXLE_HEIGHT as LOW_AXLE
from tug_towbarless import AXLES as LOW_AXLES
from tug_towbarless import GATE

APRON = tuple(to_linear(rgb("#A9A69D")))
AIRCRAFT = tuple(to_linear(rgb("#D5D8DA")))
RUBBER = tuple(to_linear(rgb("#2D3034")))
METAL = tuple(to_linear(rgb("#9EA3A6")))
SUN = (-75, 42)
APP_VIEW = 2 * math.degrees(math.atan(240 / 1662.8))  # a cut of 480 px from the app's 1920 px at 60 degrees


class Setup(NamedTuple):
    """An aircraft's nose as a plain block, its wheels, and the tug before it."""

    file: str
    tip: float
    half: float
    under: float
    top: float
    wheel: tuple  # across, wide, and y of the middle
    length: float = HITCH


class Pose(NamedTuple):
    """How far the bar and then the tug are turned, whether the gates stand open, and how far the wheels have rolled (degrees)."""

    bar: float = 0
    tug: float = 0
    open: bool = False
    roll: float = 0


SETUPS = {
    "N": Setup("tug-towbar", 4.10, 1.9, 1.5, 5.0, (0.68, 0.20, 0.22)),
    "S": Setup("tug-towbar", 2.20, 1.35, 1.5, 4.0, (0.46, 0.12, 0.14), 2.60),
    "L": Setup("tug-towbar", 5.90, 1.9, 1.5, 5.0, (0.68, 0.20, 0.22), 6.30),
    "W": Setup("tug-towbarless", 5.90, 3.0, 2.6, 8.0, (1.09, 0.42, 0.36)),
}
PICTURE = (1200, 675)
FOLLOW = {"eye": (18.6, -23.4, 2.6), "target": (6.9, 0, 2.2), "view": 46, "size": PICTURE}
NEAR = {"eye": (15, -15.5, 4.2), "target": (4.6, 0, 1.35), "view": 40, "size": PICTURE}
ABOVE = {"eye": (3, 3, 40), "yaw": 90, "pitch": -90, "flat": 14, "size": (900, 900), "bare": True}
SIDE = {"eye": (3, -30, 2.6), "target": (3, 0, 2.6), "flat": 14, "size": PICTURE, "see_through": True}
DIMMED = -0.7  # exposure by day: white paint is at the picture's limit at 0
LEVEL_LIMIT = 83  # L* of a level white face under a low sun
# Parts of the level white faces that stand clear in still 10: along x, along y, and their height.
LEVEL = {
    "N": {"roof": ((4.95, 5.60), (-0.62, -0.30), 1.848)},
    "W": {"roof": ((7.15, 8.30), (-0.85, -0.35), 1.54), "side housing": ((5.00, 6.60), (-2.05, -1.25), 1.30)},
}
# A pane and the white beside it in still 1, the same way.
PANES = {
    "N": (((5.02, 5.60), (-0.76, -0.76), (1.15, 1.62)), ((6.20, 7.20), (-0.98, -0.98), (1.00, 1.08))),
    "W": (((7.30, 8.00), (-1.03, -1.03), (0.98, 1.34)), ((7.30, 8.00), (-1.05, -1.05), (0.60, 0.75))),
}
NIGHT, NO_BEACON = {"night": True}, {"night": True, "beacon": False}
OPEN, STRAIGHT = Pose(open=True), Pose()

# The stills that are laid beside a photo.
BESIDE = {
    "A_side_N": ("N", STRAIGHT, {"eye": (4.6, -30, 1.6), "target": (4.6, 0, 1.6), "flat": 9}),
    "B_front_N": ("N", STRAIGHT, {"eye": (1.5, -5.5, 1.7), "target": (6.3, 0, 0.9), "view": 40}),
    "C_rear_N": ("N", STRAIGHT, {"eye": (12.5, -3.5, 4.5), "target": (6.6, 0, 0.8), "view": 40}),
    "D_bar_head_N": ("N", STRAIGHT, {"eye": (2.0, -1.6, 1.4), "target": (0.45, 0, 0.35), "view": 40}),
    "E_bar_wheels_N": ("N", STRAIGHT, {"eye": (3.0, -2.2, 1.3), "target": (4.0, 0, 0.35), "view": 40}),
    "F_above_W": ("W", STRAIGHT, {"eye": (7.5, -11, 7.5), "target": (4.0, 0, 0.6), "view": 45}),
    "G_cab_end_W": ("W", STRAIGHT, {"eye": (13.5, -4.5, 1.9), "target": (7.6, 0, 0.8), "view": 40}),
    "H_holding_end_W": ("W", OPEN, {"eye": (-4.5, -4.5, 3.8), "target": (1.0, 0, 0.5), "view": 45, "alone": True}),
    "I_gates_W": ("W", STRAIGHT, {"eye": (-3.2, 0.4, 1.3), "target": (0.3, 0, 0.5), "view": 50}),
    "J_wheel_N": ("N", STRAIGHT, {"eye": (6.4, -2.45, 0.6), "target": (6.05, -0.97, 0.40), "view": 40, "alone": True}),
    "J_wheel_W": ("W", STRAIGHT, {"eye": (0.9, -3.75, 0.9), "target": (0.34, -2.20, 0.55), "view": 48, "alone": True}),
}
# Joints, close.
CLOSE = {
    "14_cab_N": ("N", STRAIGHT, {"eye": (3.6, -3.0, 2.2), "target": (5.2, 0, 1.15), "view": 40}),
    "14_hitch_N": ("N", STRAIGHT, {"eye": (3.6, -1.6, 1.3), "target": (4.65, 0, 0.45), "view": 40}),
    "14_deck_N": ("N", STRAIGHT, {"eye": (9.4, -2.6, 3.0), "target": (7.0, 0, 1.0), "view": 45}),
    "14_step_N": ("N", STRAIGHT, {"eye": (4.3, -2.9, 1.3), "target": (5.4, -0.8, 0.6), "view": 40}),
    "14_cab_W": ("W", STRAIGHT, {"eye": (11.0, -3.6, 2.4), "target": (7.8, -0.4, 0.9), "view": 42}),
    "14_cab_back_W": ("W", STRAIGHT, {"eye": (4.2, -3.2, 3.2), "target": (7.0, 0, 0.9), "view": 42}),
    "14_arm_W": ("W", STRAIGHT, {"eye": (-1.4, -5.0, 1.6), "target": (1.4, -1.6, 0.6), "view": 45}),
    "14_cradle_W": ("W", OPEN, {"eye": (-1.6, 0.3, 2.3), "target": (1.0, -0.4, 0.5), "view": 55, "alone": True}),
}


def alone(middle):
    """The four drawings of a tug by itself. middle is the x of its middle."""
    size = {"flat": 10, "size": PICTURE, "alone": True}
    return {
        "side": {"eye": (middle, -30, 1.5), "target": (middle, 0, 1.5), **size},
        "front": {"eye": (40, 0, 1.5), "target": (0, 0, 1.5), **size, "light": (-30, 42)},
        "back": {"eye": (-30, 0, 1.5), "target": (0, 0, 1.5), **size, "light": (-150, 42)},
        "plan": {"eye": (middle, 0, 40), "yaw": 90, "pitch": -90, **size},
    }


def tower(distance, step=0.0, bearing=-55):
    """From a tower cab's height, so far off, as large as in the app. step moves the camera sideways."""
    a = math.radians(bearing)
    eye = (4.5 + distance * math.cos(a) - step * math.sin(a), distance * math.sin(a) + step * math.cos(a), 60)
    return {"eye": eye, "target": (4.5, 0, 1), "view": APP_VIEW, "size": (480, 270)}


def stills():
    """Every still: set-up, pose, and the view."""
    found = {name: (s, pose, {"size": PICTURE, "bare": True, **view}) for name, (s, pose, view) in (BESIDE | CLOSE).items()}
    add = lambda name, setup, view, pose=STRAIGHT: found.update({f"{name}_{setup}": (setup, pose, view)})
    for s in ("N", "S", "W"):
        add("1_follow", s, FOLLOW)
        add("4_clearance", s, SIDE)
    for s, middle in (("N", 6.75), ("W", 4.0)):
        both_tugs(add, s, middle)
    for s in ("N", "S"):
        add("5_bent", s, FOLLOW, Pose(30, 30))
        add("5_bent_above", s, ABOVE, Pose(30, 30))
    add("6_turned", "W", FOLLOW, Pose(0, 60))
    add("6_turned_above", "W", ABOVE, Pose(0, 60))
    add("6_gates_open", "W", FOLLOW, OPEN)
    add("7_longest", "L", FOLLOW)
    return found


def both_tugs(add, s, middle):
    """The stills that show each tug from the same places."""
    add("2_near", s, NEAR)
    for name, view in alone(middle).items():
        add(f"3_{name}", s, view)
    add("8_rolled", s, FOLLOW, Pose(roll=36))
    for distance in (200, 600, 1000, 2000):
        add(f"9_tower_{distance}", s, tower(distance))
    add("9_tower_200_moved", s, tower(200, 1.0))
    add("10_low_sun_behind", s, {**FOLLOW, "light": (-63.4, 8)})
    add("10_low_sun_ahead", s, {**FOLLOW, "light": (116.6, 8)})
    for name, view in (("follow", FOLLOW), ("near", NEAR)):
        add(f"11_night_{name}", s, {**view, **NIGHT})
        add(f"11_night_{name}_no_beacon", s, {**view, **NO_BEACON})
    for distance in (200, 1000):
        add(f"12_night_tower_{distance}", s, {**tower(distance), **NIGHT})
    add("12_night_tower_200_other_end", s, {**tower(200, bearing=-125), **NIGHT, "bare": True})


# ================================================================ stand-ins
def drum(name, colour, centre, radius, half):
    """A cylinder whose axis runs along y."""
    (x, y, z), sides = centre, 40
    turn = [(x + radius * math.cos(a), z + radius * math.sin(a)) for a in (2 * math.pi * i / sides for i in range(sides))]
    points = [(a, y - half, b) for a, b in turn] + [(a, y + half, b) for a, b in turn]
    faces = [(i, (i + 1) % sides, sides + (i + 1) % sides, sides + i) for i in range(sides)]
    return views.fixture(name, colour, points, [*faces, tuple(range(sides))[::-1], tuple(range(sides, 2 * sides))])


def stand_ins(setup):
    """The nose and what holds it up. Returns the nose, and all of them."""
    across, wide, middle = setup.wheel
    box = [(-6, -setup.half), (setup.tip, -setup.half), (setup.tip, setup.half), (-6, setup.half)]
    nose = views.block("nose", box, setup.top, AIRCRAFT, setup.under)
    foot = views.fixture("nose underside", AIRCRAFT, [(x, y, setup.under) for x, y in box[::-1]], [(0, 1, 2, 3)])
    leg = 0.08 if across < 1 else 0.14
    post = views.block("leg", [(-leg, -leg / 2), (leg, -leg / 2), (leg, leg / 2), (-leg, leg / 2)], setup.under + 0.1, METAL, across / 2)
    axle = drum("axle", METAL, (0, 0, across / 2), 0.05, middle)
    tyres = [drum("nose wheel", RUBBER, (0, side * middle, across / 2), across / 2, wide / 2) for side in (-1, 1)]
    hubs = [drum("nose hub", METAL, (0, side * middle, across / 2), 0.26 * across, wide / 2 + 0.005) for side in (-1, 1)]
    return [nose, foot], [nose, foot, post, axle, *tyres, *hubs]


def lamps_as_lit():
    """The app will multiply the lamps' light by their vertex colour; the shared stills do not."""
    for made in bpy.data.materials:
        if made.name.split(".")[0] != "lamps":
            continue
        nodes, links = made.node_tree.nodes, made.node_tree.links
        surface = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
        links.new(nodes.new("ShaderNodeVertexColor").outputs["Color"], surface.inputs["Emission Color"])


# ================================================================ poses
def slide(x, y=0.0, z=0.0):
    return Matrix.Translation((x, y, z))


def turn(degrees, axis="Z"):
    return Matrix.Rotation(math.radians(degrees), 4, axis)


def about(place, turned):
    return slide(*place) @ turned @ slide(*(-v for v in place))


def places(length, pose):
    """Where each node goes, as the app will move it."""
    bar, roll = turn(pose.bar), turn(pose.roll, "Y")
    if "bar_eye" in bpy.data.objects:
        long = Matrix.Diagonal((stretch(length), 1, 1, 1))
        found = {"bar_head": bar, "bar_tube": bar @ about((STRETCH_FROM,), long), "bar_eye": bar @ slide(length - HITCH)}
        tug, axles, height = bar @ slide(length) @ turn(pose.tug) @ slide(-HITCH), [HITCH + t for t in AXLES], AXLE_HEIGHT
    else:
        tug, axles, height = turn(pose.tug), LOW_AXLES[::-1], LOW_AXLE
        swing = 90 if pose.open else 0
        found = {"gate_left": tug @ about(GATE, turn(-swing)), "gate_right": tug @ about((GATE[0], -GATE[1]), turn(swing))}
    rolled = [tug @ about((x, 0, height), roll) for x in axles]
    return found | {"tug": tug, "wheels_front": rolled[0], "wheels_rear": rolled[1]}


def see_through(items, on):
    for item in items:
        surface = next(n for n in item.data.materials[0].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        surface.inputs["Alpha"].default_value = 0.35 if on else 1.0
        surface.inputs["Base Color"].default_value = (*((0.05, 0.12, 0.35) if on else AIRCRAFT), 1)


def beacon_glows(on):
    for made in bpy.data.materials:
        if made.name.split(".")[0] == "beacon":
            made["glow"] = 1.0 if on else 0.0


def shoot(out, name, still, nose, others):
    setup, pose, view = still
    for node, place in places(SETUPS[setup].length, pose).items():
        bpy.data.objects[node].matrix_world = place
    see_through(nose, view.get("see_through", False))
    for item in others:
        item.hide_render = view.get("alone", False) or (view.get("bare", False) and item in nose)
    beacon_glows(view.get("beacon", True))
    day = {} if view.get("night") or "light" in view and view["light"][1] < 20 else {"exposure": DIMMED}
    views.still(out / f"{name}.png", {**day, **view}, SUN)


# ================================================================ what is measured on them
def lightness_of(path, face):
    """The middle L* of a flat patch in the still just rendered, found through its camera."""
    scene, spans = bpy.context.scene, [side if isinstance(side, tuple) else (side, side) for side in face]
    picture = bpy.data.images.load(str(path))
    width, height = picture.size
    pixels = np.empty(width * height * picture.channels, "f")
    picture.pixels.foreach_get(pixels)
    pixels = pixels.reshape(height, width, -1)
    found = []
    for spot in np.stack(np.meshgrid(*[np.linspace(*span, 12) for span in spans]), -1).reshape(-1, 3):
        u, v, _ = world_to_camera_view(scene, scene.camera, Vector(spot))
        found.append(measure.lightness(to_linear(pixels[int(v * height), int(u * width), :3])))
    bpy.data.images.remove(picture)
    return float(np.median(found))


def check_low_sun(report, path, setup):
    for name, face in LEVEL[setup].items():
        report.at_most(f"{path.stem}: L* of the {name}", lightness_of(path, face), LEVEL_LIMIT)


def check_glass(report, path, setup):
    glass, white = (lightness_of(path, face) for face in PANES[setup])
    report.near(f"{path.stem}: L* of the cab's glass", glass, 27.5, 12.5)
    report.at_least(f"{path.stem}: L* of the glass under the white beside it", white - glass, 35)


def render(out, wanted):
    """Renders the stills whose names begin with one of the words, or all of them. Returns what is measured on them."""
    report = measure.Report()
    chosen = {n: s for n, s in stills().items() if "all" in wanted or any(n.startswith(w) for w in wanted)}
    for key, setup in SETUPS.items():
        own = {name: still for name, still in chosen.items() if still[0] == key}
        if not own:
            continue
        views.clear_scene()
        views.load(out / f"{setup.file}.glb")
        lamps_as_lit()
        views.ground(colour=APRON)
        nose, others = stand_ins(setup)
        views.settings()
        for name, still in own.items():
            shoot(out, name, still, nose, others)
            if name.startswith("10_"):
                check_low_sun(report, out / f"{name}.png", key)
            if name.startswith("1_") and key in PANES:
                check_glass(report, out / f"{name}.png", key)
    if report.rows:
        report.write(out / "still_measures.json")
    return report
