"""Tests that a converted model keeps the vertices its triangles use, and no others."""

import copy
import struct
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import gltf_vertices
from test_gltf_geometry import CORNERS, ConvertedModelCase, SmallGltf, drawn_indices, part
from test_gltf_materials import textured

BYTE, UNSIGNED_BYTE, UNSIGNED_SHORT, UNSIGNED_INT, FLOAT = 5120, 5121, 5123, 5125, 5126
FORMATS = {BYTE: "b", UNSIGNED_BYTE: "B", UNSIGNED_SHORT: "H", FLOAT: "f"}
WIDTHS = {"VEC3": 3, "VEC4": 4}


def rows(gltf: dict, data: bytes, accessor_index: int) -> list[tuple]:
    """The stored elements of an accessor, one tuple each."""
    accessor = gltf["accessors"][accessor_index]
    view = gltf["bufferViews"][accessor["bufferView"]]
    form = f"<{WIDTHS[accessor['type']]}{FORMATS[accessor['componentType']]}"
    start = view["byteOffset"] + accessor.get("byteOffset", 0)
    stride = view.get("byteStride", struct.calcsize(form))
    return [struct.unpack_from(form, data, start + index * stride) for index in range(accessor["count"])]


def bounds(gltf: dict, accessor_index: int) -> tuple[list, list]:
    """The min and max an accessor states."""
    return gltf["accessors"][accessor_index]["min"], gltf["accessors"][accessor_index]["max"]


class LeftOutPartTests(ConvertedModelCase):
    """A part that is left out takes its vertices with it."""

    def test_the_bounds_of_a_mesh_are_those_of_the_parts_it_draws(self) -> None:
        model = SmallGltf()
        vertices = model.add_vertices()
        model.gltf["materials"] = [textured("Invisible", extensions={"ASOBO_material_invisible": {}}), textured("LIVERY")]
        model.add_mesh(part(vertices, model.add_indices([0, 1, 2]), material=0), part(vertices, model.add_indices([3, 4, 5]), material=1))
        gltf, binary = self.convert(model)
        primitive = gltf["meshes"][0]["primitives"][0]
        position = primitive["attributes"]["POSITION"]
        self.assertEqual(rows(gltf, binary, position), CORNERS[3:])
        self.assertEqual(bounds(gltf, position), ([2.0, 0.0, 0.0], [3.0, 1.0, 0.0]))
        self.assertEqual(drawn_indices(gltf, binary, primitive), [0, 2, 1])
        self.assertEqual(len(gltf["accessors"]), 3)


class UnusedVertexTests(unittest.TestCase):
    """The rows of the cases: what the vertex lists of a mesh look like, and what is left of them."""

    def setUp(self) -> None:
        self.model = SmallGltf()
        self.warnings: list[str] = []

    def drop(self) -> dict:
        """Drops the unused vertices and returns the document."""
        gltf_vertices.drop_unused_vertices(self.model.gltf, self.model.data, self.warnings.append)
        return self.model.gltf

    def rows(self, accessor_index: int) -> list[tuple]:
        return rows(self.model.gltf, self.model.data, accessor_index)

    def test_parts_that_share_a_vertex_list_still_share_it(self) -> None:
        vertices = self.model.add_vertices()
        self.model.add_mesh(part(vertices, self.model.add_indices([5, 1, 3])), part(vertices, self.model.add_indices([3, 1, 2])))
        first, second = self.drop()["meshes"][0]["primitives"]
        self.assertEqual(first["attributes"], second["attributes"])
        self.assertEqual(self.rows(first["attributes"]["POSITION"]), [CORNERS[index] for index in (1, 2, 3, 5)])
        drawn = [drawn_indices(self.model.gltf, self.model.data, primitive) for primitive in (first, second)]
        self.assertEqual(drawn, [[3, 0, 2], [2, 0, 1]])
        self.assertEqual(self.warnings, [])

    def test_interleaved_normalized_bytes_go_with_their_vertex(self) -> None:
        normals = [(index, -index, 127, 0) for index in range(len(CORNERS))]
        view = self.model.add_view(b"".join(struct.pack("<3f4b", *c, *n) for c, n in zip(CORNERS, normals, strict=True)), byteStride=16)
        position = self.model.add_accessor(view, FLOAT, "VEC3", 6, min=[0, 0, 0], max=[3, 1, 0])
        normal = self.model.add_accessor(view, BYTE, "VEC3", 6, byteOffset=12, normalized=True)
        self.model.add_mesh(part({"POSITION": position, "NORMAL": normal}, self.model.add_indices([5, 1, 3])))
        gltf = self.drop()
        kept = gltf["meshes"][0]["primitives"][0]["attributes"]
        self.assertEqual(self.rows(kept["POSITION"]), [CORNERS[index] for index in (1, 3, 5)])
        self.assertEqual(self.rows(kept["NORMAL"]), [normals[index][:3] for index in (1, 3, 5)])
        self.assertTrue(gltf["accessors"][kept["NORMAL"]]["normalized"])
        # glTF wants every vertex element on a multiple of 4
        self.assertEqual(gltf["bufferViews"][gltf["accessors"][kept["NORMAL"]]["bufferView"]]["byteStride"], 4)

    def test_joints_weights_and_morph_targets_go_with_their_vertex(self) -> None:
        joints, weights = [(index, 0, 0, 0) for index in range(6)], [(65535 - index, index, 0, 0) for index in range(6)]
        moves = [(float(index), 0.0, -1.0) for index in range(6)]
        attributes = self.model.add_vertices()
        view = self.model.add_view(b"".join(struct.pack("<4B", *row) for row in joints))
        attributes["JOINTS_0"] = self.model.add_accessor(view, UNSIGNED_BYTE, "VEC4", 6)
        view = self.model.add_view(b"".join(struct.pack("<4H", *row) for row in weights))
        attributes["WEIGHTS_0"] = self.model.add_accessor(view, UNSIGNED_SHORT, "VEC4", 6, normalized=True)
        view = self.model.add_view(b"".join(struct.pack("<3f", *row) for row in moves))
        target = self.model.add_accessor(view, FLOAT, "VEC3", 6, min=[0, 0, -1], max=[5, 0, -1])
        self.model.add_mesh({**part(attributes, self.model.add_indices([1, 2, 4])), "targets": [{"POSITION": target}]})
        gltf = self.drop()
        primitive = gltf["meshes"][0]["primitives"][0]
        for name, source in (("JOINTS_0", joints), ("WEIGHTS_0", weights)):
            self.assertEqual(self.rows(primitive["attributes"][name]), [source[index] for index in (1, 2, 4)])
        moved = primitive["targets"][0]["POSITION"]
        self.assertEqual(self.rows(moved), [moves[index] for index in (1, 2, 4)])
        self.assertEqual(bounds(gltf, moved), ([1.0, 0.0, -1.0], [4.0, 0.0, -1.0]))

    def test_the_component_type_of_an_index_list_stays(self) -> None:
        indices = self.model.add_accessor(self.model.add_view(struct.pack("<3I", 3, 4, 5)), UNSIGNED_INT, "SCALAR", 3)
        self.model.add_mesh(part(self.model.add_vertices(), indices))
        gltf = self.drop()
        primitive = gltf["meshes"][0]["primitives"][0]
        self.assertEqual(gltf["accessors"][primitive["indices"]]["componentType"], UNSIGNED_INT)
        self.assertEqual(drawn_indices(gltf, self.model.data, primitive), [0, 1, 2])

    def test_a_vertex_list_used_in_full_stays_the_very_same(self) -> None:
        vertices = self.model.add_vertices()
        self.model.add_mesh(part(vertices, self.model.add_indices([5, 4, 3])), part(vertices, self.model.add_indices([0, 1, 2])))
        before, data = copy.deepcopy(self.model.gltf), bytes(self.model.data)
        self.assertEqual(self.drop(), before)
        self.assertEqual((bytes(self.model.data), self.warnings), (data, []))

    def test_meshes_that_share_accessors_each_get_their_own_vertices(self) -> None:
        vertices, first, second = self.model.add_vertices(), self.model.add_indices([0, 1, 2]), self.model.add_indices([3, 4, 5])
        for indices in (first, second, first):
            self.model.add_mesh(part(vertices, indices))
        gltf = self.drop()
        parts = [mesh["primitives"][0] for mesh in gltf["meshes"]]
        self.assertEqual([self.rows(p["attributes"]["POSITION"]) for p in parts], [CORNERS[:3], CORNERS[3:], CORNERS[:3]])
        self.assertEqual([drawn_indices(gltf, self.model.data, p) for p in parts], [[0, 1, 2]] * 3)
        self.assertEqual(parts[0], parts[2])

    def test_what_cannot_be_read_stays_as_it_is_with_one_warning(self) -> None:
        def unindexed(primitive: dict) -> None:
            del primitive["indices"]

        def accessor_fields(index: int, **fields: object) -> None:
            self.model.gltf["accessors"][index].update(fields)

        cases = {
            "no indices": unindexed,
            "a sparse vertex list": lambda p: accessor_fields(p["attributes"]["POSITION"], sparse={"count": 1}),
            "a vertex list past the buffer": lambda p: accessor_fields(p["attributes"]["NORMAL"], count=10**6),
            "an index past the vertex list": lambda p: accessor_fields(p["attributes"]["POSITION"], count=2),
            "a position that is no number": lambda p: self.model.data.__setitem__(slice(0, 4), struct.pack("<f", float("nan"))),
        }
        for name, spoil in cases.items():
            with self.subTest(name):
                self.setUp()
                for _ in range(2):
                    self.model.add_mesh(part(self.model.add_vertices(), self.model.add_indices([0, 1, 2])))
                    spoil(self.model.gltf["meshes"][-1]["primitives"][0])
                before = copy.deepcopy(self.model.gltf["meshes"][0])
                self.assertEqual(self.drop()["meshes"][0], before)
                self.assertEqual(len(self.warnings), 1)


if __name__ == "__main__":
    unittest.main()
