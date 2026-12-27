"""Draws tiling textures and builds the materials that use them.

A texture is a numpy array of rows from the bottom up, colours in sRGB from 0 to 1.
Nothing here reads a photograph: every pixel is computed.
"""

import bpy
import numpy as np


def rgb(hex_colour):
    """'#B4B9BE' as three sRGB numbers from 0 to 1."""
    return np.array([int(hex_colour.lstrip("#")[i : i + 2], 16) / 255 for i in (0, 2, 4)])


def to_linear(srgb):
    srgb = np.asarray(srgb, float)
    return np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)


def to_srgb(linear):
    linear = np.asarray(linear, float)
    return np.where(linear <= 0.0031308, linear * 12.92, 1.055 * np.maximum(linear, 0) ** (1 / 2.4) - 0.055)


def blank(width, height, colour):
    return np.tile(np.asarray(colour, float), (height, width, 1))


def line(size, position, half_width, soft):
    """How much of a line covers each pixel along one side of a tile, 0 to 1. It wraps round the edge."""
    distance = np.abs((np.arange(size) + 0.5 - position + size / 2) % size - size / 2)
    return np.clip((half_width + soft - distance) / soft, 0, 1)


def blend(pixels, colour, amount):
    """Paints a colour over pixels by an amount from 0 to 1."""
    amount = np.asarray(amount)[..., None]
    return pixels * (1 - amount) + np.asarray(colour) * amount


def normal_map(relief, metres_u, metres_v, wrap=True):
    """A glTF (green up) normal map from heights in metres on a tile of the given size in metres."""
    height, width = relief.shape
    if wrap:
        du = (np.roll(relief, -1, 1) - np.roll(relief, 1, 1)) / (2 * metres_u / width)
        dv = (np.roll(relief, -1, 0) - np.roll(relief, 1, 0)) / (2 * metres_v / height)
    else:
        dv, du = np.gradient(relief, metres_v / height, metres_u / width)
    normal = np.dstack([-du, -dv, np.ones_like(relief)])
    normal /= np.linalg.norm(normal, axis=2, keepdims=True)
    return normal * 0.5 + 0.5


def image(name, pixels, data=False):
    """A packed Blender image. data marks a normal map, whose numbers are not colours."""
    height, width = pixels.shape[:2]
    made = bpy.data.images.new(name, width, height, alpha=False, is_data=data)
    made.pixels.foreach_set(np.dstack([pixels, np.ones((height, width))]).astype("f").ravel())
    made.file_format = "PNG"
    made.pack()
    return made


def material(name, colour="#FFFFFF", roughness=0.5, metallic=0.0, base=None, normal=None, glow=None, glow_image=None, reflection=1.0, tint=(1, 1, 1)):
    """A single-sided, opaque material whose colour is multiplied by the mesh's shade.

    With a base image the colour multiplies the image too, unless it is white.
    glow (linear red, green, blue) or glow_image is the light it gives off at night.
    reflection is KHR_materials_specular's strength: 1 is ordinary paint, 2 is clear glass. Under 1 it also weakens what glass seen flat reflects.
    tint is the reflection's own colour, linear, and may go over 1: tinted glass that shows it by day and goes dark with the reflection at night.
    """
    made = bpy.data.materials.new(name)
    made.use_backface_culling = True
    nodes, links = made.node_tree.nodes, made.node_tree.links
    surface = next(n for n in nodes if n.type == "BSDF_PRINCIPLED")
    surface.inputs["Roughness"].default_value = roughness
    surface.inputs["Metallic"].default_value = metallic
    surface.inputs["IOR"].default_value = 1.5
    # The exporter writes level 0.5 as a factor of 1, and carries anything above 1 in the colour.
    surface.inputs["Specular IOR Level"].default_value = 0.5 * reflection
    surface.inputs["Specular Tint"].default_value = (*tint, 1.0)

    multiply = nodes.new("ShaderNodeMix")
    multiply.data_type, multiply.blend_type = "RGBA", "MULTIPLY"
    colours = [s for s in multiply.inputs if s.type == "RGBA"]
    next(s for s in multiply.inputs if s.type == "VALUE" and s.name == "Factor").default_value = 1.0
    shade = nodes.new("ShaderNodeVertexColor")
    shade.layer_name = "Shade"
    links.new(shade.outputs["Color"], colours[1])
    links.new(next(s for s in multiply.outputs if s.type == "RGBA"), surface.inputs["Base Color"])
    if base:
        picture = nodes.new("ShaderNodeTexImage")
        picture.image = base
        links.new(picture.outputs["Color"], colours[0])
        if colour.upper() != "#FFFFFF":
            paint = nodes.new("ShaderNodeMix")
            paint.data_type, paint.blend_type = "RGBA", "MULTIPLY"
            next(s for s in paint.inputs if s.type == "VALUE" and s.name == "Factor").default_value = 1.0
            sides = [s for s in paint.inputs if s.type == "RGBA"]
            sides[0].default_value = (*to_linear(rgb(colour)), 1.0)
            links.new(picture.outputs["Color"], sides[1])
            links.new(next(s for s in paint.outputs if s.type == "RGBA"), colours[0])
    else:
        colours[0].default_value = (*to_linear(rgb(colour)), 1.0)
    if normal:
        picture = nodes.new("ShaderNodeTexImage")
        picture.image = normal
        bump = nodes.new("ShaderNodeNormalMap")
        links.new(picture.outputs["Color"], bump.inputs["Color"])
        links.new(bump.outputs["Normal"], surface.inputs["Normal"])
    if glow_image:
        picture = nodes.new("ShaderNodeTexImage")
        picture.image = glow_image
        links.new(picture.outputs["Color"], surface.inputs["Emission Color"])
        surface.inputs["Emission Strength"].default_value = 1.0
    elif glow is not None:
        surface.inputs["Emission Color"].default_value = (*glow, 1.0)
        surface.inputs["Emission Strength"].default_value = 1.0
    return made
