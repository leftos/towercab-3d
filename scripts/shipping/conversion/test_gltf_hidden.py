"""Tests of the triangles left out because their texture hides them, on small glTFs built here."""

import struct
import sys
import tracemalloc
import unittest
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_gltf_geometry import FLOAT, ConvertedModelCase, SmallGltf, drawn_corners, drawn_indices, part
from test_gltf_materials import PAINT, textured

# Texture coordinates of one triangle each, on an 8x8 texture whose left half has alpha 0
HIDDEN = [(0.125, 0.25), (0.25, 0.25), (0.125, 0.5)]
HALF_HIDDEN = [(0.25, 0.25), (0.75, 0.25), (0.25, 0.5)]
AT_THE_EDGE = [(0.02, 0.25), (0.2, 0.25), (0.02, 0.5)]
BOTH = [[0, 2, 1], [3, 5, 4]]
SECOND = [[3, 5, 4]]


class HiddenTriangleTests(ConvertedModelCase):
    """A MASK material's triangles go when every texel they cover lies under the cutoff."""

    def paint(self, alpha: int | None = None) -> None:
        """Saves the texture: of one alpha all over, or with its left half at 0."""
        image = Image.new("RGBA", (8, 8), (*PAINT, 255 if alpha is None else alpha))
        if alpha is None:
            image.paste((*PAINT, 0), (0, 0, 4, 8))
        image.save(self.aircraft / "TEXTURE" / "paint.png")

    def drawn(self, first: list, second: list, material: dict, sampler: dict | None = None) -> list[list[int]]:
        """The triangles the converted model draws of two with these texture coordinates."""
        model = SmallGltf()
        vertices = model.add_vertices()
        uvs = b"".join(struct.pack("<2f", *uv) for uv in [*first, *second])
        vertices["TEXCOORD_0"] = model.add_accessor(model.add_view(uvs), FLOAT, "VEC2", 6)
        texture = {"source": 0} if sampler is None else {"source": 0, "sampler": 0}
        model.gltf.update(materials=[material], images=[{"uri": "paint.png"}], textures=[texture])
        if sampler is not None:
            model.gltf["samplers"] = [sampler]
        model.add_mesh(part(vertices, model.add_indices([0, 1, 2, 3, 4, 5]), material=0))
        gltf, binary = self.convert(model)
        if "mesh" not in gltf["nodes"][0]:
            return []
        corners = drawn_corners(gltf, binary, gltf["meshes"][0]["primitives"][0])
        return [corners[start : start + 3] for start in range(0, len(corners), 3)]

    def test_a_triangle_all_under_the_cutoff_goes_and_one_half_under_stays(self) -> None:
        self.paint()
        self.assertEqual(self.drawn(HIDDEN, HALF_HIDDEN, textured("SKIN", 0, alphaMode="MASK")), SECOND)

    def test_a_triangle_that_reaches_an_opaque_texel_between_its_corners_stays(self) -> None:
        image = Image.new("RGBA", (8, 8), (*PAINT, 0))
        image.putpixel((3, 3), (*PAINT, 255))
        image.save(self.aircraft / "TEXTURE" / "paint.png")
        beside = [(0.8125, 0.6875), (0.875, 0.6875), (0.8125, 0.75)]
        around = [(0.0625, 0.0625), (0.9375, 0.0625), (0.0625, 0.9375)]
        self.assertEqual(self.drawn(beside, around, textured("SKIN", 0, alphaMode="MASK")), SECOND)

    def test_the_texel_next_to_an_edge_counts_as_covered(self) -> None:
        self.paint()
        touching = [(0.25, 0.25), (0.45, 0.25), (0.25, 0.5)]
        self.assertEqual(self.drawn(HIDDEN, touching, textured("SKIN", 0, alphaMode="MASK")), SECOND)

    def test_a_triangle_over_the_texture_s_edge_wraps(self) -> None:
        self.paint()
        a_repeat_away = [(1.25, 0.25), (1.35, 0.25), (1.25, 0.5)]
        self.assertEqual(self.drawn(a_repeat_away, AT_THE_EDGE, textured("SKIN", 0, alphaMode="MASK")), SECOND)

    def test_a_clamped_texture_does_not_wrap(self) -> None:
        self.paint()
        clamped = {"wrapS": 33071, "wrapT": 33071}
        self.assertEqual(self.drawn(AT_THE_EDGE, HALF_HIDDEN, textured("SKIN", 0, alphaMode="MASK"), clamped), SECOND)

    def test_the_cutoff_is_a_half_when_absent_and_the_factor_multiplies(self) -> None:
        cases = [(100, {}, 1.0, []), (140, {}, 1.0, BOTH), (100, {"alphaCutoff": 0.25}, 1.0, BOTH), (255, {}, 0.4, [])]
        for alpha, fields, factor, expected in cases:
            with self.subTest(alpha=alpha, fields=fields, factor=factor):
                self.paint(alpha)
                material = textured("SKIN", 0, alphaMode="MASK", **fields)
                material["pbrMetallicRoughness"]["baseColorFactor"] = [1, 1, 1, factor]
                self.assertEqual(self.drawn(HIDDEN, HALF_HIDDEN, material), expected)

    def test_opaque_and_blend_materials_keep_every_triangle(self) -> None:
        self.paint(0)
        for fields in ({}, {"alphaMode": "OPAQUE"}, {"alphaMode": "BLEND"}):
            with self.subTest(fields=fields):
                self.assertEqual(self.drawn(HIDDEN, HALF_HIDDEN, textured("SKIN", 0, **fields)), BOTH)

    def test_a_primitive_left_empty_is_removed_and_a_mesh_left_empty_is_drawn_by_no_node(self) -> None:
        self.paint(0)
        model = SmallGltf()
        vertices = model.add_vertices()
        vertices["TEXCOORD_0"] = model.add_accessor(model.add_view(struct.pack("<2f", 0.5, 0.5) * 6), FLOAT, "VEC2", 6)
        indices = model.add_indices([0, 1, 2])
        materials = [textured("HIDDEN", 0, alphaMode="MASK"), textured("LIVERY")]
        model.gltf.update(materials=materials, images=[{"uri": "paint.png"}], textures=[{"source": 0}])
        model.add_mesh(part(vertices, indices, material=0), part(vertices, indices, material=1))
        model.add_mesh(part(vertices, indices, material=0))
        gltf, binary = self.convert(model)
        kept = gltf["meshes"][0]["primitives"]
        self.assertEqual([gltf["materials"][primitive["material"]]["name"] for primitive in kept], ["LIVERY"])
        self.assertEqual(drawn_indices(gltf, binary, kept[0]), [0, 2, 1])
        self.assertEqual(gltf["nodes"], [{"mesh": 0}, {}])
        self.assertEqual([len(mesh["primitives"]) for mesh in gltf["meshes"]], [1])
        self.assertTrue(all(accessor["count"] for accessor in gltf["accessors"]))

    def test_a_part_with_no_triangles_is_left_out_and_keeps_a_valid_index_list(self) -> None:
        for mode in ("OPAQUE", "MASK"):
            with self.subTest(mode=mode):
                self.paint(255)
                model = SmallGltf()
                vertices = model.add_vertices()
                vertices["TEXCOORD_0"] = model.add_accessor(model.add_view(struct.pack("<2f", 0.5, 0.5) * 6), FLOAT, "VEC2", 6)
                indices = model.add_indices([0, 1, 2])
                materials = [textured("EMPTY", 0, alphaMode=mode), textured("LIVERY")]
                model.gltf.update(materials=materials, images=[{"uri": "paint.png"}], textures=[{"source": 0}])
                empty = part(vertices, indices, {"PrimitiveCount": 0}, material=0)
                model.add_mesh(empty, part(vertices, indices, {"PrimitiveCount": 1}, material=1))
                model.add_mesh(empty)
                gltf, _ = self.convert(model)
                drawn = [gltf["materials"][primitive["material"]]["name"] for primitive in gltf["meshes"][0]["primitives"]]
                self.assertEqual(drawn, ["LIVERY"])
                self.assertEqual(gltf["nodes"], [{"mesh": 0}, {}])
                self.assertTrue(all(primitive["indices"] is not None for mesh in gltf["meshes"] for primitive in mesh["primitives"]))
                self.assertTrue(all(accessor["count"] for accessor in gltf["accessors"]))

    def test_a_large_hidden_triangle_is_found_without_grids_over_its_whole_window(self) -> None:
        image = Image.new("RGBA", (2048, 2048), (*PAINT, 0))
        image.putpixel((0, 0), (*PAINT, 255))
        image.save(self.aircraft / "TEXTURE" / "paint.png")
        over_most = [(0.05, 0.05), (0.93, 0.05), (0.05, 0.93)]
        tracemalloc.start()
        self.addCleanup(tracemalloc.stop)
        drawn = self.drawn(over_most, over_most, textured("SKIN", 0, alphaMode="MASK"))
        peak = tracemalloc.get_traced_memory()[1]
        self.assertEqual(drawn, [])
        self.assertLess(peak, 64 * 1024 * 1024)

    def test_a_showing_texel_far_below_the_top_of_a_large_triangle_is_found(self) -> None:
        # Texels on a 256x256 picture: the showing one is 200 rows below the top, away from the corners and the middle
        large = [(x / 256, y / 256) for x, y in ((20, 20), (230, 20), (20, 240))]
        for showing, expected in ((True, BOTH), (False, [])):
            with self.subTest(showing=showing):
                image = Image.new("RGBA", (256, 256), (*PAINT, 0))
                if showing:
                    image.putpixel((30, 219), (*PAINT, 255))
                image.save(self.aircraft / "TEXTURE" / "paint.png")
                self.assertEqual(self.drawn(large, large, textured("SKIN", 0, alphaMode="MASK")), expected)

    def test_an_alpha_that_ties_with_the_cutoff_shows(self) -> None:
        # The cutoff is 128/255 as a float32 writes it, a shade over the exact value
        cases = [(128, 1.0, BOTH), (127, 1.0, []), (255, 0.501960784, BOTH)]
        for alpha, factor, expected in cases:
            with self.subTest(alpha=alpha, factor=factor):
                self.paint(alpha)
                material = textured("SKIN", 0, alphaMode="MASK", alphaCutoff=0.501960814)
                material["pbrMetallicRoughness"]["baseColorFactor"] = [1, 1, 1, factor]
                self.assertEqual(self.drawn(HIDDEN, HALF_HIDDEN, material), expected)


if __name__ == "__main__":
    unittest.main()
