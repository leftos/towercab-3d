"""Renders a finished GLB as the app draws it: back faces unseen, and glow only at night.

The look is judged in the running app. These stills are for shape, proportion and
faults, so the sky is Blender's own and the tone differs.
"""

import math

import bpy
import numpy as np
from mathutils import Matrix, Vector

SENSOR = 36.0


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path):
    """Imports the GLB and rewires its materials to act as they do in the app."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    for made in {s.material for o in set(bpy.data.objects) - before if o.type == "MESH" for s in o.material_slots}:
        _as_the_app_draws(made)


def _as_the_app_draws(made):
    nodes, links = made.node_tree.nodes, made.node_tree.links
    surface = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    colour = surface.inputs["Base Color"]
    if not any(n.type in {"VERTEX_COLOR", "ATTRIBUTE"} for n in nodes):
        multiply = nodes.new("ShaderNodeMix")
        multiply.data_type, multiply.blend_type = "RGBA", "MULTIPLY"
        next(s for s in multiply.inputs if s.type == "VALUE" and s.name == "Factor").default_value = 1.0
        sides = [s for s in multiply.inputs if s.type == "RGBA"]
        if colour.is_linked:
            links.new(colour.links[0].from_socket, sides[0])
        else:
            sides[0].default_value = colour.default_value
        shade = nodes.new("ShaderNodeVertexColor")  # no name: the mesh's active colour
        links.new(shade.outputs["Color"], sides[1])
        links.new(next(s for s in multiply.outputs if s.type == "RGBA"), colour)
    # The app fades the emissive channel in after dusk.
    made["glow"] = surface.inputs["Emission Strength"].default_value
    # Cesium does not draw the back of a single-sided face.
    output = next(n for n in nodes if n.type == "OUTPUT_MATERIAL")
    see_through, side, choose = (nodes.new(k) for k in ("ShaderNodeBsdfTransparent", "ShaderNodeNewGeometry", "ShaderNodeMixShader"))
    links.new(side.outputs["Backfacing"], choose.inputs[0])
    links.new(surface.outputs["BSDF"], choose.inputs[1])
    links.new(see_through.outputs["BSDF"], choose.inputs[2])
    links.new(choose.outputs["Shader"], output.inputs["Surface"])


def fixture(name, colour, points, faces):
    """Something the model stands beside. It is rendered, never exported."""
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(points, [], faces)
    made = bpy.data.materials.new(name)
    surface = next(n for n in made.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    surface.inputs["Base Color"].default_value = (*colour, 1)
    surface.inputs["Roughness"].default_value = 0.9
    mesh.materials.append(made)
    item = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(item)
    return item


def ground(size=6000, colour=(0.16, 0.16, 0.15), height=0):
    """A plain field. height is where it lies, for a model whose zero is not the ground."""
    s = size
    return fixture("ground", colour, [(-s, -s, height), (s, -s, height), (s, s, height), (-s, s, height)], [(0, 1, 2, 3)])


def block(name, outline, height, colour=(0.55, 0.54, 0.52), foot=0):
    """A plain extruded building, as the app draws an OSM footprint. outline is anticlockwise."""
    n = len(outline)
    points = [(x, y, foot) for x, y in outline] + [(x, y, height) for x, y in outline]
    faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + [tuple(range(n, 2 * n))]
    return fixture(name, colour, points, faces)


def light(turn, elevation, night=False, overcast=False):
    """Sun at a direction (degrees anticlockwise from +X) and height, with a matching sky."""
    scene = bpy.context.scene
    for old in [o for o in bpy.data.objects if o.type == "LIGHT"]:
        bpy.data.objects.remove(old)
    world = bpy.data.worlds.new("sky")
    scene.world = world
    nodes, links = world.node_tree.nodes, world.node_tree.links
    background = next(n for n in nodes if n.type == "BACKGROUND")
    for made in bpy.data.materials:
        if "glow" in made:
            surface = next(n for n in made.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
            surface.inputs["Emission Strength"].default_value = made["glow"] if night else 0.0
    if night:
        background.inputs["Color"].default_value = (0.010, 0.014, 0.028, 1)
        background.inputs["Strength"].default_value = 1.0
        return
    if overcast:
        background.inputs["Color"].default_value = (0.55, 0.60, 0.66, 1)
        background.inputs["Strength"].default_value = 0.9
        return
    sky = nodes.new("ShaderNodeTexSky")
    sky.sky_type = "MULTIPLE_SCATTERING"
    sky.sun_disc = False
    sky.sun_elevation = math.radians(elevation)
    sky.sun_rotation = math.radians(90 - turn)
    links.new(sky.outputs["Color"], background.inputs["Color"])
    background.inputs["Strength"].default_value = 0.10
    lamp = bpy.data.lights.new("sun", "SUN")
    lamp.energy, lamp.angle, lamp.color = 3.2, math.radians(0.53), (1.0, 0.95, 0.88)
    item = bpy.data.objects.new("sun", lamp)
    e, t = math.radians(elevation), math.radians(turn)
    towards = Vector((math.cos(e) * math.cos(t), math.cos(e) * math.sin(t), math.sin(e)))
    item.rotation_euler = towards.to_track_quat("Z", "Y").to_euler()
    scene.collection.objects.link(item)


def camera(eye, target=None, view=60.0, yaw=None, pitch=None, roll=0.0, flat_width=None, shift=(0.0, 0.0)):
    """A camera at eye, aimed at a target or by yaw and pitch (degrees). view is the width in degrees.

    flat_width makes it a drawing without perspective, that many metres wide. shift moves the
    picture sideways and up over the lens, in parts of its width, as a cropped photo needs.
    """
    scene = bpy.context.scene
    lens = bpy.data.cameras.new("view")
    lens.sensor_fit, lens.sensor_width = "HORIZONTAL", SENSOR
    lens.clip_start, lens.clip_end = 0.05, 20000
    lens.shift_x, lens.shift_y = shift
    if flat_width:
        lens.type, lens.ortho_scale = "ORTHO", flat_width
    else:
        lens.lens = SENSOR / 2 / math.tan(math.radians(view) / 2)
    item = bpy.data.objects.new("view", lens)
    eye = Vector(eye)
    if target is not None:
        forward = (Vector(target) - eye).normalized()
    else:
        a, b = math.radians(yaw), math.radians(pitch)
        forward = Vector((math.cos(b) * math.cos(a), math.cos(b) * math.sin(a), math.sin(b)))
    if abs(forward.z) > 0.999:  # straight down: yaw is the direction at the top of the picture
        a = math.radians(yaw or 0)
        right = Vector((math.sin(a), -math.cos(a), 0))
    else:
        right = forward.cross(Vector((0, 0, 1))).normalized()
    up = right.cross(forward)
    turned = Matrix.Rotation(-math.radians(roll), 3, forward)
    right, up = turned @ right, turned @ up
    item.matrix_world = Matrix((right, up, -forward)).transposed().to_4x4()
    item.location = eye
    scene.collection.objects.link(item)
    scene.camera = item


def cycles_device(scene):
    """Picks the first GPU backend with a device here, else the CPU, and reports the choice."""
    wanted = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "METAL"):
        try:
            wanted.compute_device_type = kind
        except TypeError:
            continue
        wanted.refresh_devices()
        if not any(device.type == kind for device in wanted.devices):
            continue
        for device in wanted.devices:
            device.use = device.type == kind
        scene.cycles.device = "GPU"
        print("CYCLES DEVICE", kind)
        return
    scene.cycles.device = "CPU"
    print("CYCLES DEVICE", "CPU")


def settings(samples=96, exposure=0.0):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    cycles_device(scene)
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.transparent_max_bounces = 64
    scene.view_settings.view_transform = "Standard"  # a film-like curve would hide how dark the darks are
    scene.view_settings.exposure = exposure
    scene.render.image_settings.file_format = "PNG"


def shoot(path, width, height):
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.resolution_percentage = 100
    scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)
    print("RENDERED", path)


def photo(eye, yaw, pitch, roll, focal, size, crop=None):
    """A camera solved from a photo: place, direction (degrees), focal length and size in pixels.

    crop is the part to render, in pixels of the photo: left, top, right, bottom.
    """
    parts = crop and (crop[0] / size[0], crop[1] / size[1], crop[2] / size[0], crop[3] / size[1])
    return {
        "eye": eye,
        "yaw": yaw,
        "pitch": pitch,
        "roll": roll,
        "view": 2 * math.degrees(math.atan(size[0] / 2 / focal)),
        "size": size,
        "crop": parts,
    }


def still(path, view, sun):
    """Renders one view: a dict of camera() arguments, with size, crop, shift, light, exposure, night, overcast and silhouette."""
    bpy.context.scene.view_settings.exposure = view.get("exposure", 0)
    light(*view.get("light", sun), view.get("night", False), view.get("overcast", False))
    lens = view.get("flat"), view.get("shift", (0.0, 0.0))
    camera(view["eye"], view.get("target"), view.get("view", 60), view.get("yaw"), view.get("pitch"), view.get("roll", 0), *lens)
    silhouette(view.get("silhouette", False))
    render, crop = bpy.context.scene.render, view.get("crop")
    render.use_border = render.use_crop_to_border = bool(crop)
    if crop:  # left, top, right, bottom, as parts of the picture
        render.border_min_x, render.border_max_x = crop[0], crop[2]
        render.border_min_y, render.border_max_y = 1 - crop[3], 1 - crop[1]
    shoot(path, *view["size"])


def silhouette(on):
    """Every surface flat black on white, for judging the outline alone."""
    layer = bpy.context.view_layer
    layer.material_override = None
    if on:
        made = bpy.data.materials.get("outline") or bpy.data.materials.new("outline")
        nodes = made.node_tree.nodes
        flat = nodes.new("ShaderNodeEmission")
        flat.inputs["Color"].default_value = (0.05, 0.05, 0.05, 1)
        made.node_tree.links.new(flat.outputs["Emission"], next(n for n in nodes if n.type == "OUTPUT_MATERIAL").inputs["Surface"])
        layer.material_override = made


def turn_of(bearing, axis):
    """A compass bearing as degrees anticlockwise from the model's +X, which points to bearing axis."""
    return axis - bearing


def at(bearing, distance, height, axis):
    turn = math.radians(turn_of(bearing, axis))
    return np.array([distance * math.cos(turn), distance * math.sin(turn), height])
