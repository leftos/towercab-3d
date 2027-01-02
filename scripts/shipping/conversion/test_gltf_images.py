"""Tests of the images the converter writes, on small glTFs built here."""

import io
import sys
import unittest
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))

from test_convert_fsltl_batch import MISSING_GREY as GREY, OK_COLOUR, SECRET_COLOUR, embedded_colours, write_png
from test_gltf_geometry import ConvertedModelCase, part
from test_gltf_materials import model_with, textured


def written_images(gltf: dict) -> list[dict]:
    """The images whose picture is in the buffer."""
    return [image for image in gltf.get("images", []) if "bufferView" in image]


def colour_of(gltf: dict, binary: bytes, image: dict) -> tuple[int, int, int]:
    """The top-left colour of one written image."""
    view = gltf["bufferViews"][image["bufferView"]]
    start = view.get("byteOffset", 0)
    return Image.open(io.BytesIO(binary[start : start + view["byteLength"]])).convert("RGB").getpixel((0, 0))


class ImageCase(ConvertedModelCase):
    """Converts a model of one textured part whose image URI the test chooses."""

    def convert_uri(self, uri: str, **fields: object) -> dict:
        model = model_with(textured("LIVERY", 0, **fields))
        model.gltf.update(images=[{"uri": uri}], textures=[{"source": 0}])
        gltf, _ = self.convert(model)
        return gltf


class ImagePathTests(ImageCase):
    """A texture named with a folder path is looked up by its file name alone."""

    def test_a_path_is_looked_up_by_its_file_name(self) -> None:
        for uri in ("ok.png", "..\\ok.png", "../ok.png", "PROJECT\\TEXTURE\\ok.png", "\\\\server\\share\\ok.png"):
            with self.subTest(uri=uri):
                self.convert_uri(uri)
                self.assertEqual(embedded_colours(self.output), [OK_COLOUR])

    def test_a_colon_or_a_name_that_is_not_plain_is_refused(self) -> None:
        uris = ("C:\\x\\ok.png", "file:///c:/ok.png", "data:image/png;base64,AA/ok.png", "ok.png:ads", "x\\CON", "x\\ok.png.", "x\\", "x\\ok?.png")
        for uri in uris:
            with self.subTest(uri=uri), self.assertRaisesRegex(ValueError, "image 0"):
                self.convert_uri(uri)

    def test_a_file_of_the_name_outside_the_package_is_not_read(self) -> None:
        community = self.aircraft.parents[3]
        write_png(community / "secret.png", SECRET_COLOUR)
        self.convert_uri("..\\..\\..\\..\\secret.png")
        self.assertNotIn(SECRET_COLOUR, embedded_colours(self.output))


class MissingTextureTests(ImageCase):
    """A part whose texture has no file is grey when solid, and left out when see-through."""

    def test_a_solid_part_is_grey_and_no_image_is_written(self) -> None:
        gltf = self.convert_uri("gone.png")
        self.assertEqual(gltf["materials"][0]["pbrMetallicRoughness"]["baseColorFactor"], GREY)
        self.assertNotIn("baseColorTexture", gltf["materials"][0]["pbrMetallicRoughness"])
        self.assertEqual(written_images(gltf), [])
        self.assertIn("mesh", gltf["nodes"][0])

    def test_a_see_through_part_is_left_out(self) -> None:
        for mode in ("BLEND", "MASK"):
            with self.subTest(mode=mode):
                model = model_with(textured("GLASS", 0, alphaMode=mode), textured("LIVERY"))
                model.gltf.update(images=[{"uri": "gone.png"}], textures=[{"source": 0}])
                gltf, _ = self.convert(model)
                drawn = [gltf["materials"][part["material"]]["name"] for part in gltf["meshes"][gltf["nodes"][0]["mesh"]]["primitives"]]
                self.assertEqual(drawn, ["LIVERY"])

    def test_each_missing_image_is_warned_about_once(self) -> None:
        model = model_with(textured("ONE", 0), textured("TWO", 0))
        model.gltf.update(images=[{"uri": "gone.png"}], textures=[{"source": 0}])
        self.convert(model)
        self.assertEqual(self.warnings.count("gone.png"), 1)


class DrawnImageTests(ImageCase):
    """Only what a drawn part shows is read and written."""

    def test_an_image_no_drawn_part_uses_is_not_written(self) -> None:
        write_png(self.aircraft / "TEXTURE" / "other.png", SECRET_COLOUR)
        model = model_with(textured("LIVERY", 1))
        vertices, indices = model.add_vertices(), model.add_indices([0, 1, 2])
        model.gltf["materials"].append(textured("UNDRAWN", 0))
        model.gltf["meshes"].append({"primitives": [part(vertices, indices, material=1)]})
        model.gltf.update(images=[{"uri": "other.png"}, {"uri": "ok.png"}], textures=[{"source": 0}, {"source": 1}])
        gltf, binary = self.convert(model)
        self.assertEqual([colour_of(gltf, binary, image) for image in written_images(gltf)], [OK_COLOUR])


class MipmapTests(ImageCase):
    """Every texture names a sampler that draws with mipmaps."""

    def test_a_sampler_the_file_lacks_is_replaced_with_a_warning(self) -> None:
        gltf = self.textured_model([{"source": 0, "sampler": 3}])
        self.assertEqual(self.sampler_of_each_texture(gltf), [{"magFilter": 9729, "minFilter": 9987}])
        self.assertEqual(self.warnings.count("texture 0 names sampler 3"), 1)

    def textured_model(self, textures: list[dict], samplers: list[dict] | None = None) -> dict:
        model = model_with(*(textured(f"M{index}", index) for index in range(len(textures))))
        model.gltf.update(images=[{"uri": "ok.png"}], textures=textures)
        if samplers is not None:
            model.gltf["samplers"] = samplers
        gltf, _ = self.convert(model)
        return gltf

    def sampler_of_each_texture(self, gltf: dict) -> list[dict]:
        textures = [gltf["textures"][material["pbrMetallicRoughness"]["baseColorTexture"]["index"]] for material in gltf["materials"]]
        return [gltf["samplers"][texture["sampler"]] for texture in textures]

    def test_textures_without_a_sampler_share_a_new_one(self) -> None:
        gltf = self.textured_model([{"source": 0}, {"source": 0}])
        self.assertEqual(self.sampler_of_each_texture(gltf), [{"magFilter": 9729, "minFilter": 9987}] * 2)
        self.assertEqual(len(gltf["samplers"]), 1)

    def test_a_sampler_keeps_its_wraps_and_magnification(self) -> None:
        own = {"magFilter": 9728, "minFilter": 9728, "wrapS": 33071, "wrapT": 33648}
        gltf = self.textured_model([{"source": 0, "sampler": 0}], [own])
        self.assertEqual(self.sampler_of_each_texture(gltf), [{**own, "minFilter": 9987}])


if __name__ == "__main__":
    unittest.main()
