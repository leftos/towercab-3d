"""Tests of the triangles and normals the converter writes, on small glTFs built here."""

import io
import json
import struct
import sys
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import convert_fsltl_batch as converter
from test_convert_fsltl_batch import build_package, read_glb

BYTE = 5120
UNSIGNED_SHORT = 5123
UNSIGNED_INT = 5125
FLOAT = 5126
QUANTIZATION = "KHR_mesh_quantization"
INDEX_FORMATS = {UNSIGNED_SHORT: "H", UNSIGNED_INT: "I"}

# Two triangles in MSFS's order: clockwise seen from the side their normals point to
CORNERS = [(0.0, 0.0, 0.0), (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (2.0, 0.0, 0.0), (3.0, 0.0, 0.0), (2.0, 1.0, 0.0)]
CORNER_NORMAL = (0, 0, -127, 0)


class SmallGltf:
    """A glTF and its buffer, put together piece by piece."""

    def __init__(self) -> None:
        self.data = bytearray()
        self.gltf: dict = {"asset": {"version": "2.0"}, "bufferViews": [], "accessors": [], "materials": [], "meshes": [], "nodes": []}

    def add_view(self, data: bytes, **fields: int) -> int:
        """Appends `data` to the buffer, 4-byte aligned, and returns its new view."""
        self.data += b"\0" * (-len(self.data) % 4)
        self.gltf["bufferViews"].append({"buffer": 0, "byteOffset": len(self.data), "byteLength": len(data), **fields})
        self.data += data
        return len(self.gltf["bufferViews"]) - 1

    def add_accessor(self, view: int, component_type: int, kind: str, count: int, **fields: object) -> int:
        """Adds an accessor and returns its index."""
        self.gltf["accessors"].append({"bufferView": view, "componentType": component_type, "type": kind, "count": count, **fields})
        return len(self.gltf["accessors"]) - 1

    def add_vertices(self, count: int = len(CORNERS)) -> dict[str, int]:
        """Adds `count` vertices, CORNERS over and over, position and byte normal interleaved as MSFS stores them."""
        corners = b"".join(struct.pack("<3f4b", *corner, *CORNER_NORMAL) for corner in CORNERS)
        data = (corners * (count // len(CORNERS) + 1))[: count * 16]
        view = self.add_view(data, byteStride=16)
        position = self.add_accessor(view, FLOAT, "VEC3", count, min=[0.0, 0.0, 0.0], max=[3.0, 1.0, 0.0])
        normal = self.add_accessor(view, BYTE, "VEC4", count, byteOffset=12, min=[0, 0, -127, 0], max=[0, 0, -127, 0])
        return {"POSITION": position, "NORMAL": normal}

    def add_indices(self, indices: list[int]) -> int:
        """Adds an UNSIGNED_SHORT index accessor that starts past the beginning of its view."""
        view = self.add_view(struct.pack(f"<{len(indices) + 2}H", 7, 7, *indices))
        return self.add_accessor(view, UNSIGNED_SHORT, "SCALAR", len(indices), byteOffset=4)

    def add_mesh(self, *primitives: dict) -> int:
        """Adds a mesh and one node that draws it; returns the mesh's index."""
        self.gltf["meshes"].append({"primitives": list(primitives)})
        self.gltf["nodes"].append({"mesh": len(self.gltf["meshes"]) - 1})
        return len(self.gltf["meshes"]) - 1


def part(attributes: dict[str, int], indices: int, asobo: dict[str, int] | None = None, **fields: int) -> dict:
    """A primitive, with MSFS's description of its part of the index list when `asobo` is given."""
    primitive = {"attributes": dict(attributes), "indices": indices, **fields}
    if asobo is not None:
        primitive["extras"] = {"ASOBO_primitive": {"PrimitiveType": 4, **asobo}}
    return primitive


def drawn_indices(gltf: dict, binary: bytes, primitive: dict) -> list[int]:
    """The vertex indices a primitive of a converted model draws, in order."""
    accessor = gltf["accessors"][primitive["indices"]]
    start = gltf["bufferViews"][accessor["bufferView"]].get("byteOffset", 0) + accessor.get("byteOffset", 0)
    return list(struct.unpack_from(f"<{accessor['count']}{INDEX_FORMATS[accessor['componentType']]}", binary, start))


def drawn_corners(gltf: dict, binary: bytes, primitive: dict) -> list[int]:
    """The places in CORNERS of the vertices a primitive of a converted model draws, in order."""
    position = gltf["accessors"][primitive["attributes"]["POSITION"]]
    view = gltf["bufferViews"][position["bufferView"]]
    start, stride = view.get("byteOffset", 0) + position.get("byteOffset", 0), view.get("byteStride", 12)
    return [CORNERS.index(struct.unpack_from("<3f", binary, start + index * stride)) for index in drawn_indices(gltf, binary, primitive)]


class ConvertedModelCase(unittest.TestCase):
    """Converts small glTFs from an MSFS package in a temporary folder."""

    def setUp(self) -> None:
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.aircraft = build_package(Path(temp.name) / "Community")
        self.output = Path(temp.name) / "out" / "model.glb"
        self.warnings = ""

    def convert(self, model: SmallGltf, texture_scale: int | None = None) -> tuple[dict, bytes]:
        """Converts `model`, keeps what was printed on stderr in `warnings`, and returns the GLB's two parts."""
        folder = self.aircraft / "model"
        (folder / "small.bin").write_bytes(model.data)
        gltf = {**model.gltf, "buffers": [{"uri": "small.bin", "byteLength": len(model.data)}]}
        (folder / "small.gltf").write_text(json.dumps(gltf), encoding="utf-8")
        stderr = io.StringIO()
        with redirect_stderr(stderr):
            converter.convert_single_gltf(folder / "small.gltf", self.output, [self.aircraft / "TEXTURE"], texture_scale)
        self.warnings = stderr.getvalue()
        return read_glb(self.output)

    def convert_parts(self, model: SmallGltf) -> list[list[int]]:
        """Converts `model` and returns the corners each primitive of its first mesh draws."""
        gltf, binary = self.convert(model)
        return [drawn_corners(gltf, binary, primitive) for primitive in gltf["meshes"][0]["primitives"]]


class IndexTests(ConvertedModelCase):
    """Each primitive draws its own part of the mesh's index list, turned to glTF's winding."""

    def test_two_materials_sharing_one_index_list_draw_their_own_parts(self) -> None:
        model = SmallGltf()
        vertices, indices = model.add_vertices(), model.add_indices([0, 1, 2, 3, 4, 5])
        model.add_mesh(part(vertices, indices, {"PrimitiveCount": 1}), part(vertices, indices, {"StartIndex": 3, "PrimitiveCount": 1}))
        self.assertEqual(self.convert_parts(model), [[0, 2, 1], [3, 5, 4]])

    def test_the_base_vertex_is_added_to_each_index(self) -> None:
        model = SmallGltf()
        vertices, indices = model.add_vertices(), model.add_indices([0, 1, 2, 0, 1, 2])
        model.add_mesh(part(vertices, indices, {"StartIndex": 3, "PrimitiveCount": 1, "BaseVertexIndex": 3}))
        self.assertEqual(self.convert_parts(model), [[3, 5, 4]])

    def test_a_primitive_without_asobo_data_draws_its_whole_list(self) -> None:
        model = SmallGltf()
        model.add_mesh(part(model.add_vertices(), model.add_indices([0, 1, 2, 3, 4, 5])))
        self.assertEqual(self.convert_parts(model), [[0, 2, 1, 3, 5, 4]])

    def test_indices_widen_only_past_65534(self) -> None:
        for base, component_type in ((65532, UNSIGNED_SHORT), (65533, UNSIGNED_INT)):
            with self.subTest(base=base):
                model = SmallGltf()
                vertices, indices = model.add_vertices(65536), model.add_indices([0, 1, 2])
                # A second part draws every vertex, so none is dropped and the first one's numbers stay
                every = struct.pack("<65538I", *range(65536), 0, 0)
                every_vertex = model.add_accessor(model.add_view(every), UNSIGNED_INT, "SCALAR", 65538)
                model.add_mesh(part(vertices, indices, {"PrimitiveCount": 1, "BaseVertexIndex": base}), part(vertices, every_vertex))
                gltf, binary = self.convert(model)
                primitive = gltf["meshes"][0]["primitives"][0]
                self.assertEqual(gltf["accessors"][primitive["indices"]]["componentType"], component_type)
                self.assertEqual(drawn_indices(gltf, binary, primitive), [base, base + 2, base + 1])

    def test_equal_parts_share_one_accessor(self) -> None:
        model = SmallGltf()
        vertices, indices = model.add_vertices(), model.add_indices([0, 1, 2, 3, 4, 5])
        first, second = {"PrimitiveCount": 1}, {"StartIndex": 3, "PrimitiveCount": 1}
        model.add_mesh(part(vertices, indices, first), part(vertices, indices, second))
        model.add_mesh(part(vertices, indices, second), part(vertices, indices, first))
        gltf, _ = self.convert(model)
        used = [primitive["indices"] for mesh in gltf["meshes"] for primitive in mesh["primitives"]]
        self.assertEqual(used[1], used[2])
        self.assertNotEqual(used[0], used[1])

    def test_a_part_past_the_end_of_its_list_is_refused(self) -> None:
        model = SmallGltf()
        vertices, indices = model.add_vertices(), model.add_indices([0, 1, 2, 3, 4, 5])
        model.add_mesh(part(vertices, indices, {"PrimitiveCount": 1}), part(vertices, indices, {"StartIndex": 3, "PrimitiveCount": 2}))
        with self.assertRaisesRegex(ValueError, r"mesh 0 primitive 1\b.*\b3\b.*\b9\b.*\b6\b"):
            self.convert(model)
        self.assertFalse(self.output.exists())

    def test_the_part_description_is_removed(self) -> None:
        model = SmallGltf()
        model.add_mesh(part(model.add_vertices(), model.add_indices([0, 1, 2]), {"PrimitiveCount": 1}))
        gltf, _ = self.convert(model)
        self.assertNotIn("ASOBO_primitive", json.dumps(gltf))


class NormalTests(ConvertedModelCase):
    """Normals are kept in a form glTF knows, on the side the triangles face."""

    def converted_normal(self, model: SmallGltf) -> dict | None:
        """The NORMAL accessor of the first primitive after conversion, None when it has none."""
        gltf, _ = self.convert(model)
        index = gltf["meshes"][0]["primitives"][0]["attributes"].get("NORMAL")
        return None if index is None else gltf["accessors"][index]

    def test_a_triangle_faces_the_way_its_normal_points(self) -> None:
        model = SmallGltf()
        vertices, indices = model.add_vertices(), model.add_indices([0, 1, 2, 3, 4, 5])
        model.add_mesh(part(vertices, indices, {"PrimitiveCount": 1}), part(vertices, indices, {"StartIndex": 3, "PrimitiveCount": 1}))
        gltf, binary = self.convert(model)
        primitive = gltf["meshes"][0]["primitives"][0]
        view = gltf["bufferViews"][gltf["accessors"][primitive["attributes"]["POSITION"]]["bufferView"]]
        vertices = [struct.unpack_from("<3f3b", binary, view["byteOffset"] + 16 * index) for index in drawn_indices(gltf, binary, primitive)]
        (ax, ay, _), (bx, by, _), (cx, cy, _) = (vertex[:3] for vertex in vertices)
        facing_z = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
        self.assertGreater(facing_z * vertices[0][5], 0)

    def test_byte_normals_become_a_normalized_vec3(self) -> None:
        model = SmallGltf()
        vertices, indices = model.add_vertices(), model.add_indices([0, 1, 2, 3, 4, 5])
        model.add_mesh(part(vertices, indices), part(vertices, indices))
        source = model.gltf["accessors"][vertices["NORMAL"]]
        gltf, _ = self.convert(model)
        expected = {
            "bufferView": source["bufferView"],
            "byteOffset": 12,
            "componentType": BYTE,
            "type": "VEC3",
            "normalized": True,
            "count": len(CORNERS),
        }
        for primitive in gltf["meshes"][0]["primitives"]:
            self.assertEqual(gltf["accessors"][primitive["attributes"]["NORMAL"]], expected)
        self.assertEqual(gltf["extensionsUsed"], [QUANTIZATION])
        self.assertEqual(gltf["extensionsRequired"], [QUANTIZATION])

    def test_float_normals_stay_as_they_are(self) -> None:
        model = SmallGltf()
        vertices = model.add_vertices()
        view = model.add_view(struct.pack("<3f", 0.0, 0.0, -1.0) * len(CORNERS))
        vertices["NORMAL"] = model.add_accessor(view, FLOAT, "VEC3", len(CORNERS))
        model.add_mesh(part(vertices, model.add_indices([0, 1, 2, 3, 4, 5])))
        before = dict(model.gltf["accessors"][vertices["NORMAL"]])
        self.assertEqual(self.converted_normal(model), before)
        self.assertNotIn(QUANTIZATION, json.dumps(read_glb(self.output)[0]))

    def test_normals_of_another_form_are_dropped_with_a_warning(self) -> None:
        packed = struct.pack("<4h", 0, 0, -32767, 0) * len(CORNERS)
        for name, component_type, fields in (("SHORT", 5122, {"byteStride": 8}), ("BYTE without stride", BYTE, {})):
            with self.subTest(form=name):
                model = SmallGltf()
                vertices = model.add_vertices()
                vertices["NORMAL"] = model.add_accessor(model.add_view(packed, **fields), component_type, "VEC4", len(CORNERS))
                model.add_mesh(part(vertices, model.add_indices([0, 1, 2])))
                self.assertIsNone(self.converted_normal(model))
                self.assertIn("mesh 0 primitive 0", self.warnings)
                self.assertIn("NORMAL", self.warnings)

    def test_vertex_colour_second_uv_and_tangent_are_still_removed(self) -> None:
        model = SmallGltf()
        vertices = model.add_vertices()
        extra = {name: vertices["NORMAL"] for name in ("COLOR_0", "TEXCOORD_1", "TANGENT")}
        model.add_mesh(part({**vertices, **extra}, model.add_indices([0, 1, 2])))
        gltf, _ = self.convert(model)
        self.assertEqual(set(gltf["meshes"][0]["primitives"][0]["attributes"]), {"POSITION", "NORMAL"})


if __name__ == "__main__":
    unittest.main()
