"""Tests that the sRGB block formats of a DDS show their own colours."""

import io
import struct
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent))

import convert_fsltl_batch as converter
from test_convert_fsltl_batch import write_undecodable_dds

RED, BLUE = (255, 0, 0), (0, 0, 255)
# Red and blue as 5:6:5 colours, then two bits a texel: the first column red, the others blue
COLOUR_BLOCK = struct.pack("<2H4B", 0xF800, 0x001F, *[0b01010100] * 4)
# Alpha 128 in every texel: four bits each in BC2 (0x8 is 136), two end points and no steps in BC3
BC2_ALPHA = b"\x88" * 8
BC3_ALPHA = bytes([128, 128]) + bytes(6)


def write_dx10_dds(path: Path, dxgi_format: int, block: bytes) -> None:
    """Writes a 4x4 DDS of one block whose DX10 header names `dxgi_format`."""
    fourcc_flag, texture_2d = 0x4, 3
    header = struct.pack("<7I44x2I4s5I20x", 124, 0x1007, 4, 4, 0, 0, 0, 32, fourcc_flag, b"DX10", *[0] * 5)
    path.write_bytes(b"DDS " + header + struct.pack("<5I", dxgi_format, texture_2d, 0, 1, 0) + block)


class DdsFormatTests(unittest.TestCase):
    """What `convert_dds_to_png` makes of a DDS."""

    def setUp(self) -> None:
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "paint.dds"

    def decoded(self, *, keep_alpha: bool) -> Image.Image:
        return Image.open(io.BytesIO(converter.convert_dds_to_png(self.path, keep_alpha=keep_alpha)))

    def test_the_srgb_and_linear_forms_of_a_block_format_show_the_same_colours(self) -> None:
        cases = {71: b"", 72: b"", 74: BC2_ALPHA, 75: BC2_ALPHA, 77: BC3_ALPHA, 78: BC3_ALPHA}
        for dxgi_format, alpha in cases.items():
            with self.subTest(dxgi_format=dxgi_format):
                write_dx10_dds(self.path, dxgi_format, alpha + COLOUR_BLOCK)
                image = self.decoded(keep_alpha=False)
                self.assertEqual((image.size, image.mode), ((4, 4), "RGB"))
                self.assertEqual([image.getpixel((x, 3)) for x in range(4)], [RED, BLUE, BLUE, BLUE])

    def test_the_alpha_of_an_srgb_format_stays_where_it_is_wanted(self) -> None:
        write_dx10_dds(self.path, 78, BC3_ALPHA + COLOUR_BLOCK)
        self.assertEqual(self.decoded(keep_alpha=True).getpixel((0, 0)), (*RED, 128))

    def test_a_picture_that_cannot_be_decoded_is_grey_and_warned_about(self) -> None:
        write_undecodable_dds(self.path)
        stdout, stderr = io.StringIO(), io.StringIO()
        with redirect_stdout(stdout), redirect_stderr(stderr):
            image = self.decoded(keep_alpha=False)
        self.assertEqual(image.convert("RGB").getpixel((0, 0)), (128, 128, 128))
        self.assertEqual(stdout.getvalue(), "")
        self.assertRegex(stderr.getvalue(), r"Warning: .*paint\.dds")


if __name__ == "__main__":
    unittest.main()
