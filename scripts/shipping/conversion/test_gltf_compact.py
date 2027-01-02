"""Tests of the clean-up that drops what nothing in a converted model names."""

import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import gltf_compact
from test_gltf_geometry import ConvertedModelCase, SmallGltf, part
from test_gltf_materials import model_with, textured

FLOAT = 5126


def drawn_model(*, material: int | None = None) -> tuple[SmallGltf, dict[str, int], int]:
    """A model of one drawn triangle, with the vertices and index list it draws."""
    model = SmallGltf()
    vertices, indices = model.add_vertices(), model.add_indices([0, 1, 2])
    fields = {} if material is None else {"material": material}
    model.add_mesh(part(vertices, indices, **fields))
    del model.gltf["materials"]
    return model, vertices, indices


def view_bytes(gltf: dict, data: bytes, view: int) -> bytes:
    """The bytes of one buffer view."""
    found = gltf["bufferViews"][view]
    return bytes(data[found["byteOffset"] : found["byteOffset"] + found["byteLength"]])


def accessor_view(gltf: dict, data: bytes, accessor: int) -> bytes:
    """The bytes of the view an accessor reads."""
    return view_bytes(gltf, data, gltf["accessors"][accessor]["bufferView"])


class CompactTests(unittest.TestCase):
    """What nothing names goes; what stays is renumbered and reads the same bytes."""

    def test_nothing_unused_leaves_the_document_and_the_buffer_as_they_are(self) -> None:
        model, _, _ = drawn_model()
        gltf, data = copy.deepcopy(model.gltf), bytearray(model.data)
        gltf_compact.compact(gltf, data)
        self.assertEqual(gltf, model.gltf)
        self.assertEqual(data, model.data)

    def test_two_primitives_that_share_an_accessor_still_share_it(self) -> None:
        model, vertices, indices = drawn_model()
        model.add_accessor(model.add_view(b"x" * 12), FLOAT, "VEC3", 1)
        model.gltf["meshes"][0]["primitives"].append(part(vertices, indices))
        gltf, data = model.gltf, model.data
        gltf_compact.compact(gltf, data)
        first, second = gltf["meshes"][0]["primitives"]
        self.assertEqual(first, second)
        self.assertEqual(len(gltf["accessors"]), 3)

    def test_a_view_one_of_whose_accessors_goes_stays_whole(self) -> None:
        model, _, _ = drawn_model()
        before = view_bytes(model.gltf, model.data, 0)
        del model.gltf["meshes"][0]["primitives"][0]["attributes"]["NORMAL"]
        gltf_compact.compact(model.gltf, model.data)
        self.assertEqual(len(model.gltf["accessors"]), 2)
        self.assertEqual(view_bytes(model.gltf, model.data, 0), before)

    def test_an_unused_first_image_moves_the_second_down_and_the_mask_keeps_its_picture(self) -> None:
        model, _, _ = drawn_model(material=0)
        unused, used = model.add_view(b"unused picture"), model.add_view(b"used picture")
        model.gltf["materials"] = [textured("SKIN", 1, alphaMode="MASK")]
        model.gltf["images"] = [{"bufferView": unused}, {"bufferView": used}]
        model.gltf["textures"] = [{"source": 0, "sampler": 0}, {"source": 1, "sampler": 1}]
        model.gltf["samplers"] = [{"magFilter": 9728}, {"magFilter": 9729}]
        gltf, data = model.gltf, model.data
        gltf_compact.compact(gltf, data)
        texture = gltf["textures"][gltf["materials"][0]["pbrMetallicRoughness"]["baseColorTexture"]["index"]]
        self.assertEqual((len(gltf["textures"]), len(gltf["images"]), gltf["samplers"]), (1, 1, [{"magFilter": 9729}]))
        self.assertEqual(view_bytes(gltf, data, gltf["images"][texture["source"]]["bufferView"]), b"used picture")
        self.assertNotIn(b"unused picture", data)

    def test_a_view_keeps_its_remainder_of_4(self) -> None:
        model, _, _ = drawn_model()
        model.add_view(b"gone" * 3 + b"!")
        model.data += b"\0" * (-len(model.data) % 4) + b"\0\0"
        model.gltf["bufferViews"].append({"buffer": 0, "byteOffset": len(model.data), "byteLength": 4})
        model.data += b"\x01\x02\x03\x04"
        model.gltf["images"] = [{"bufferView": len(model.gltf["bufferViews"]) - 1}]
        model.gltf["textures"] = [{"source": 0}]
        model.gltf["materials"] = [textured("SKIN", 0)]
        model.gltf["meshes"][0]["primitives"][0]["material"] = 0
        gltf_compact.compact(model.gltf, model.data)
        view = model.gltf["images"][0]["bufferView"]
        self.assertEqual(model.gltf["bufferViews"][view]["byteOffset"] % 4, 2)
        self.assertEqual(view_bytes(model.gltf, model.data, view), b"\x01\x02\x03\x04")

    def test_a_morph_target_stays(self) -> None:
        model, _, _ = drawn_model()
        model.add_accessor(model.add_view(b"gone gone go"), FLOAT, "VEC3", 1)
        target = model.add_accessor(model.add_view(b"morph target"), FLOAT, "VEC3", 1)
        model.gltf["meshes"][0]["primitives"][0]["targets"] = [{"POSITION": target}]
        gltf_compact.compact(model.gltf, model.data)
        kept = model.gltf["meshes"][0]["primitives"][0]["targets"][0]["POSITION"]
        self.assertEqual(accessor_view(model.gltf, model.data, kept), b"morph target")

    def test_the_accessors_of_a_clip_and_of_a_skin_stay(self) -> None:
        model, _, _ = drawn_model()
        model.add_accessor(model.add_view(b"gone"), FLOAT, "SCALAR", 1)
        names = (b"time", b"turn", b"bind")
        time, turn, bind = (model.add_accessor(model.add_view(name), FLOAT, "SCALAR", 1) for name in names)
        model.gltf["animations"] = [{"samplers": [{"input": time, "output": turn}], "channels": []}]
        model.gltf["skins"] = [{"joints": [0], "inverseBindMatrices": bind}]
        gltf_compact.compact(model.gltf, model.data)
        sampler = model.gltf["animations"][0]["samplers"][0]
        kept = (sampler["input"], sampler["output"], model.gltf["skins"][0]["inverseBindMatrices"])
        self.assertEqual(tuple(accessor_view(model.gltf, model.data, index) for index in kept), names)


class EmptyModelTests(ConvertedModelCase):
    """A model with no part left still makes a document glTF allows: no empty arrays."""

    def test_a_model_whose_every_part_is_left_out_has_no_empty_arrays(self) -> None:
        model = model_with(textured("GLASS", 0, alphaMode="BLEND"))
        model.gltf.update(images=[{"uri": "gone.png"}], textures=[{"source": 0}])
        gltf, binary = self.convert(model)
        self.assertEqual(gltf["nodes"], [{}])
        self.assertEqual([key for key, value in gltf.items() if value == []], [])
        self.assertFalse({"meshes", "materials", "textures", "images", "samplers", "accessors", "bufferViews", "buffers"} & gltf.keys())
        self.assertEqual(binary, b"")


if __name__ == "__main__":
    unittest.main()
