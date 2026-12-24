"""Writes a model to a GLB and reads one back, so that what is measured is what ships."""

import json
import struct
import tempfile
from pathlib import Path

import bpy
import numpy as np

COMPONENT = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def export(objects, path):
    """Exports these objects alone. Reflection strength goes out as KHR_materials_specular."""
    bpy.ops.object.select_all(action="DESELECT")
    for item in objects:
        item.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_normals=True,
        export_texcoords=True,
        export_tangents=False,
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
        export_image_format="AUTO",
        export_animations=False,
        export_skins=False,
        export_morph=False,
        export_cameras=False,
        export_lights=False,
        export_extras=False,
    )


def _image_size(data):
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return struct.unpack(">II", data[16:24])
    i = 2  # JPEG: walk the segments to the frame header
    while i < len(data):
        marker, length = data[i + 1], struct.unpack(">H", data[i + 2 : i + 4])[0]
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
            height, width = struct.unpack(">HH", data[i + 5 : i + 9])
            return width, height
        i += 2 + length
    raise ValueError("unknown image format")


class Glb:
    """A GLB as arrays, in Blender's axes (Z up): one row per triangle corner."""

    def __init__(self, path):
        with open(path, "rb") as source:
            raw = source.read()
        self.bytes = len(raw)
        size = struct.unpack("<I", raw[12:16])[0]
        self.json = json.loads(raw[20 : 20 + size])
        self.binary = raw[28 + size :]
        self.materials = self.json.get("materials", [])
        self.images = [_image_size(self._view(i["bufferView"])) for i in self.json.get("images", [])]
        corners, normals, uvs, colours, material = [], [], [], [], []
        for node in self.json["nodes"]:
            if "mesh" not in node:
                continue
            if any(k in node for k in ("matrix", "rotation", "scale", "translation")):
                raise ValueError("the model has a transform on a node: apply it in the script")
            for part in self.json["meshes"][node["mesh"]]["primitives"]:
                index = self.accessor(part["indices"]).ravel().astype(int)
                named = part["attributes"]
                corners.append(self.accessor(named["POSITION"])[index])
                normals.append(self.accessor(named["NORMAL"])[index])
                uvs.append(self.accessor(named["TEXCOORD_0"])[index] if "TEXCOORD_0" in named else np.zeros((len(index), 2)))
                colours.append(self.accessor(named["COLOR_0"])[index][:, :3] if "COLOR_0" in named else np.ones((len(index), 3)))
                material += [part["material"]] * (len(index) // 3)
        turn = lambda a: np.column_stack([a[:, 0], -a[:, 2], a[:, 1]])
        self.corners = turn(np.concatenate(corners)).reshape(-1, 3, 3)
        self.normals = turn(np.concatenate(normals)).reshape(-1, 3, 3)
        self.uvs = np.concatenate(uvs).reshape(-1, 3, 2)
        self.colours = np.concatenate(colours).reshape(-1, 3, 3)
        self.material = np.array(material)

    def _view(self, i):
        view = self.json["bufferViews"][i]
        start = view.get("byteOffset", 0)
        return self.binary[start : start + view["byteLength"]]

    def picture(self, i):
        """An image in the file as rows from the bottom up, colours as stored, from 0 to 1."""
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "picture"
            path.write_bytes(self._view(self.json["images"][i]["bufferView"]))
            loaded = bpy.data.images.load(str(path))
            width, height = loaded.size
            pixels = np.empty(width * height * loaded.channels, "f")
            loaded.pixels.foreach_get(pixels)
            shape = (height, width, loaded.channels)
            bpy.data.images.remove(loaded)
        return pixels.reshape(shape)[:, :, :3]

    def accessor(self, i):
        what = self.json["accessors"][i]
        kind, width = np.dtype(COMPONENT[what["componentType"]]), WIDTH[what["type"]]
        view = self.json["bufferViews"][what["bufferView"]]
        if view.get("byteStride", kind.itemsize * width) != kind.itemsize * width:
            raise ValueError("interleaved accessors are not read here")
        values = np.frombuffer(self._view(what["bufferView"]), kind, what["count"] * width, what.get("byteOffset", 0))
        values = values.reshape(-1, width).astype(float)
        return values / np.iinfo(kind).max if what.get("normalized") else values

    def material_named(self, name):
        return next(i for i, m in enumerate(self.materials) if m["name"] == name)
