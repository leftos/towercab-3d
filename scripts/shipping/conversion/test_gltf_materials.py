"""Tests of the materials and texture alpha the converter writes, on small glTFs built here."""

import io
import sys
import unittest
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_gltf_geometry import ConvertedModelCase, SmallGltf, part

PAINT = (200, 100, 50)


def textured(name: str, texture: int | None = None, **fields: object) -> dict:
    """A material, with a base colour texture when one is given."""
    pbr = {} if texture is None else {"baseColorTexture": {"index": texture}}
    return {"name": name, "pbrMetallicRoughness": pbr, **fields}


def model_with(*materials: dict) -> SmallGltf:
    """One mesh with a primitive for each material."""
    model = SmallGltf()
    vertices, indices = model.add_vertices(), model.add_indices([0, 1, 2])
    model.gltf["materials"] = list(materials)
    model.add_mesh(*(part(vertices, indices, material=index) for index in range(len(materials))))
    return model


class MaterialTests(ConvertedModelCase):
    """Frost is left out; the source's own transparency and sidedness hold."""

    def test_frost_layers_are_left_out(self) -> None:
        for name in ("FROST", "FROST_LOW", "Frost_Blast"):
            with self.subTest(name=name):
                gltf, _ = self.convert(model_with(textured("LIVERY"), textured(name, alphaMode="BLEND"), textured("DEFROSTER")))
                drawn = [gltf["materials"][primitive["material"]]["name"] for primitive in gltf["meshes"][0]["primitives"]]
                self.assertEqual(drawn, ["LIVERY", "DEFROSTER"])
                self.assertEqual(gltf["nodes"][0]["mesh"], 0)

    def test_a_mesh_of_frost_alone_is_drawn_by_no_node(self) -> None:
        model = model_with(textured("FROST"))
        vertices, indices = model.add_vertices(), model.add_indices([0, 1, 2])
        model.gltf["materials"].append(textured("LIVERY"))
        model.add_mesh(part(vertices, indices, material=1))
        model.gltf["nodes"].append({"mesh": 0, "name": "again"})
        gltf, _ = self.convert(model)
        self.assertEqual(gltf["nodes"], [{}, {"mesh": 0}, {"name": "again"}])
        self.assertEqual([len(mesh["primitives"]) for mesh in gltf["meshes"]], [1])

    def test_transparency_and_sidedness_stay_as_the_source_has_them(self) -> None:
        own = [{"alphaMode": "BLEND"}, {"alphaMode": "MASK", "alphaCutoff": 0.25}, {"alphaMode": "MASK"}, {"doubleSided": True}, {}]
        gltf, _ = self.convert(model_with(*(textured(f"M{index}", **fields) for index, fields in enumerate(own))))
        kept = [{key: material[key] for key in ("alphaMode", "alphaCutoff", "doubleSided") if key in material} for material in gltf["materials"]]
        self.assertEqual(kept, own)

    def test_the_maps_the_app_does_not_draw_are_removed(self) -> None:
        texture = {"index": 0}
        source = textured("LIVERY", 0, normalTexture=texture, occlusionTexture=texture, emissiveTexture=texture, emissiveFactor=[1, 1, 1])
        source["pbrMetallicRoughness"].update(metallicRoughnessTexture=texture, metallicFactor=1.0, roughnessFactor=0.2)
        source["extensions"] = {"ASOBO_material_blend_gbuffer": {"enabled": True}}
        model = model_with(source)
        model.gltf.update(images=[{"uri": "ok.png"}], textures=[{"source": 0}])
        gltf, _ = self.convert(model)
        pbr = {"baseColorTexture": texture, "metallicFactor": 0.0, "roughnessFactor": 1.0}
        self.assertEqual(gltf["materials"], [{"name": "LIVERY", "pbrMetallicRoughness": pbr, "emissiveFactor": [0, 0, 0]}])


class InvisiblePartTests(ConvertedModelCase):
    """A part MSFS never draws is left out, whatever its other material fields say."""

    def test_an_invisible_part_is_left_out(self) -> None:
        for fields in ({}, {"alphaMode": "BLEND"}):
            with self.subTest(fields=fields):
                hidden = textured("Collisions", extensions={"ASOBO_material_invisible": {}}, **fields)
                other = textured("DECAL", extensions={"ASOBO_material_blend_gbuffer": {"enabled": True}})
                gltf, _ = self.convert(model_with(textured("LIVERY"), hidden, other))
                drawn = [gltf["materials"][primitive["material"]]["name"] for primitive in gltf["meshes"][0]["primitives"]]
                self.assertEqual(drawn, ["LIVERY", "DECAL"])

    def test_a_mesh_of_invisible_parts_alone_is_drawn_by_no_node(self) -> None:
        gltf, _ = self.convert(model_with(textured("Invisible", extensions={"ASOBO_material_invisible": {}})))
        self.assertEqual(gltf["nodes"], [{}])
        self.assertNotIn("meshes", gltf)


class LeftOutMeshTests(ConvertedModelCase):
    """A node whose mesh is left out keeps nothing that needs one."""

    def test_a_node_that_loses_its_mesh_loses_its_morph_weights(self) -> None:
        model = model_with(textured("FROST"))
        model.gltf["nodes"] = [{"mesh": 0, "weights": [0.5]}]
        gltf, _ = self.convert(model)
        self.assertEqual(gltf["nodes"], [{}])


class TextureAlphaTests(ConvertedModelCase):
    """An image keeps its alpha only where a see-through material uses it as its colour."""

    def setUp(self) -> None:
        super().setUp()
        image = Image.new("RGBA", (8, 8), (*PAINT, 255))
        image.paste((*PAINT, 0), (0, 0, 4, 8))
        image.save(self.aircraft / "TEXTURE" / "paint.png")

    def converted_image(self, *materials: dict, texture_scale: int | None = None) -> Image.Image:
        """The one image of a model whose texture 0 names it the way MSFS does."""
        model = model_with(*materials)
        model.gltf["images"] = [{"uri": "paint.png"}]
        model.gltf["textures"] = [{"extensions": {"MSFT_texture_dds": {"source": 0}}}]
        gltf, binary = self.convert(model, texture_scale)
        view = gltf["bufferViews"][gltf["images"][0]["bufferView"]]
        return Image.open(io.BytesIO(binary[view["byteOffset"] : view["byteOffset"] + view["byteLength"]]))

    def test_the_texture_of_a_see_through_material_keeps_alpha(self) -> None:
        for mode in ("BLEND", "MASK"):
            with self.subTest(mode=mode):
                image = self.converted_image(textured("PROP", 0, alphaMode=mode))
                self.assertEqual(image.mode, "RGBA")
                self.assertEqual(image.getpixel((0, 0)), (*PAINT, 0))
                self.assertEqual(image.getpixel((7, 0)), (*PAINT, 255))

    def test_resizing_keeps_the_colour_under_alpha_0(self) -> None:
        image = self.converted_image(textured("PROP", 0, alphaMode="BLEND"), texture_scale=4)
        self.assertEqual(image.size, (4, 4))
        self.assertEqual(image.convert("RGB").getcolors(), [(16, PAINT)])
        self.assertLess(image.getpixel((0, 0))[3], 30)
        self.assertGreater(image.getpixel((3, 0))[3], 225)

    def test_the_texture_of_opaque_paint_and_of_frost_loses_alpha(self) -> None:
        opaque = [textured("LIVERY", 0), textured("DOORS", 0, alphaMode="OPAQUE"), textured("FROST_LOW", 0, alphaMode="BLEND")]
        image = self.converted_image(*opaque)
        self.assertEqual(image.mode, "RGB")
        self.assertEqual(image.getpixel((0, 0)), PAINT)

    def test_an_image_used_by_both_kinds_keeps_alpha(self) -> None:
        image = self.converted_image(textured("LIVERY", 0), textured("DECAL", 0, alphaMode="BLEND"))
        self.assertEqual(image.mode, "RGBA")
        self.assertEqual(image.getpixel((0, 0)), (*PAINT, 0))


if __name__ == "__main__":
    unittest.main()
