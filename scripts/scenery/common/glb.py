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
    """Exports these objects alone. Reflection strength goes out as KHR_materials_specular.

    Tangents (the direction in which a normal map's own x runs) go into the file: CesiumJS then uses them.
    Without them it works them out from how the texture lies on each face, which speckles where it lies flat.
    """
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
        export_tangents=True,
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
    _settle_tangents(Path(path))


def _settle_tangents(path):
    """Mends the tangents in a GLB, and takes them out where no normal map needs them.

    Blender writes a zero, or one that leans on the normal, where a face sits on one spot of its texture.
    Any direction along the surface will do there, for the normal map is flat on such a spot.
    """
    tree, views = _take_apart(path)

    def floats(i):
        if tree["accessors"][i]["componentType"] != 5126:
            raise ValueError("tangents and normals are read as floats only")
        return _rows(tree, views, i)

    mended = 0
    for part in _parts(tree):
        named = part["attributes"]
        if "normalTexture" not in tree["materials"][part["material"]]:
            named.pop("TANGENT", None)
        elif "TANGENT" in named:
            mended += _mend(floats(named["TANGENT"]), floats(named["NORMAL"]))
    print("TANGENTS mended", mended)
    _put_together(path, tree, views)


def slim(path, plain):
    """Makes a finished GLB smaller with nothing to be seen of it. The script of a large model calls it after export.

    Vertex colours become 8-bit numbers, the materials named in plain, which have no image, lose their texture
    coordinates, and vertices that are then the same in every number become one.
    """
    path = Path(path)
    tree, views = _take_apart(path)

    def add(rows, was, **changed):
        """A new accessor over its own block of bytes. target says what the block holds: 34962 vertices, 34963 indices."""
        views.append(bytearray(rows.tobytes()))
        target = 34963 if was["type"] == "SCALAR" else 34962
        tree["bufferViews"].append({"buffer": 0, "byteLength": rows.nbytes, "target": target})
        kept = {key: value for key, value in was.items() if key != "byteOffset"}
        tree["accessors"].append(kept | {"bufferView": len(views) - 1, "count": len(rows)} | changed)
        return len(tree["accessors"]) - 1

    for part in _parts(tree):
        named = part["attributes"]
        if tree["materials"][part["material"]]["name"] in plain:
            named.pop("TEXCOORD_0", None)
        rows, kinds = {}, {}
        for name, i in named.items():
            rows[name], kinds[name] = _rows(tree, views, i), {}
            if name == "COLOR_0" and rows[name].dtype != np.uint8:
                whole = 1.0 if rows[name].dtype.kind == "f" else np.iinfo(rows[name].dtype).max
                if rows[name].shape[1] != 4:
                    raise ValueError("vertex colours are read with four numbers a corner only, which 8-bit ones need to stay aligned")
                rows[name] = np.round(np.clip(rows[name] / whole, 0, 1) * 255).astype(np.uint8)
                kinds[name] = {"componentType": 5121, "normalized": True}
        alike = np.hstack([np.ascontiguousarray(r).view(np.uint8).reshape(len(r), -1) for r in rows.values()])
        _, first, which = np.unique(alike, axis=0, return_index=True, return_inverse=True)
        order = np.argsort(first)  # the vertices keep the order they had
        place = np.empty(len(order), int)
        place[order] = np.arange(len(order))
        part["attributes"] = {name: add(r[first[order]], tree["accessors"][named[name]], **kinds[name]) for name, r in rows.items()}
        index = place[which.ravel()][_rows(tree, views, part["indices"]).ravel().astype(int)]
        small = len(order) < 65535
        kind = {"componentType": 5123 if small else 5125}
        part["indices"] = add(index.astype("<u2" if small else "<u4"), tree["accessors"][part["indices"]], **kind)
    _put_together(path, tree, views)


def _take_apart(path):
    """The JSON of a GLB, and the bytes of each of its buffer views."""
    raw = path.read_bytes()
    size = struct.unpack("<I", raw[12:16])[0]
    tree, binary = json.loads(raw[20 : 20 + size]), raw[28 + size :]
    return tree, [bytearray(binary[v.get("byteOffset", 0) :][: v["byteLength"]]) for v in tree["bufferViews"]]


def _parts(tree):
    return [part for mesh in tree["meshes"] for part in mesh["primitives"]]


def _rows(tree, views, i):
    """The numbers of one accessor as stored, one row per vertex. Writing to them writes to the view."""
    what = tree["accessors"][i]
    if "byteStride" in tree["bufferViews"][what["bufferView"]]:
        raise ValueError("interleaved accessors are not read here")
    width = WIDTH[what["type"]]
    kind = COMPONENT[what["componentType"]]
    return np.frombuffer(views[what["bufferView"]], kind, what["count"] * width, what.get("byteOffset", 0)).reshape(-1, width)


def _put_together(path, tree, views):
    """Writes a GLB again with only the accessors and buffer views that are still used."""
    parts = _parts(tree)
    accessors = sorted({i for part in parts for i in (*part["attributes"].values(), part["indices"])})
    kept = sorted({tree["accessors"][i]["bufferView"] for i in accessors} | {i["bufferView"] for i in tree.get("images", [])})
    for part in parts:
        part["attributes"] = {name: accessors.index(i) for name, i in part["attributes"].items()}
        part["indices"] = accessors.index(part["indices"])
    tree["accessors"] = [tree["accessors"][i] | {"bufferView": kept.index(tree["accessors"][i]["bufferView"])} for i in accessors]
    for picture in tree.get("images", []):
        picture["bufferView"] = kept.index(picture["bufferView"])
    packed, blocks = b"", []
    for i in kept:
        blocks.append(tree["bufferViews"][i] | {"byteOffset": len(packed)})
        packed += bytes(views[i]) + b"\0" * (-len(views[i]) % 4)
    tree["bufferViews"], tree["buffers"] = blocks, [{"byteLength": len(packed)}]
    text = json.dumps(tree, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    path.write_bytes(
        struct.pack("<4sIII4s", b"glTF", 2, 28 + len(text) + len(packed), len(text), b"JSON")
        + text
        + struct.pack("<I4s", len(packed), b"BIN\0")
        + packed
    )


def _mend(tangent, normal):
    """Makes every tangent a unit vector at right angles to its normal, in place. Returns how many had no direction."""
    up = normal / np.linalg.norm(normal, axis=1, keepdims=True)
    way = np.nan_to_num(tangent[:, :3].astype(float), posinf=0, neginf=0)
    way -= (way * up).sum(1, keepdims=True) * up
    lost = np.linalg.norm(way, axis=1) < 0.01
    way[lost] = np.cross(up[lost], np.eye(3)[np.abs(up[lost]).argmin(1)])
    tangent[:, :3] = way / np.linalg.norm(way, axis=1, keepdims=True)
    tangent[:, 3] = np.where(tangent[:, 3] < 0, -1, 1)
    return int(lost.sum())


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
