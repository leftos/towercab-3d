"""Tests for the length corrections of convert-aircraft-data.py over hand-built tables; no network.

The script imports pandas on load, so the run needs it:
    uv run --no-project --python 3.12 --with pandas --with openpyxl python -m unittest discover \
        -s scripts/shipping/data-generation -p "test_convert*.py" -v
"""

import contextlib
import importlib.util
import io
import unittest
from pathlib import Path
from unittest import mock

SCRIPT = Path(__file__).parent / "convert-aircraft-data.py"
_spec = importlib.util.spec_from_file_location("convert_aircraft_data", SCRIPT)
cad = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(cad)


def dims(length: float, wingspan: float = 60.93) -> dict[str, float]:
    return {"wingspan": wingspan, "length": length}


def printed(dimensions: dict) -> str:
    """Apply the corrections to `dimensions` and return what was printed."""
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        cad.apply_length_corrections(dimensions)
    return out.getvalue()


class TestLengthCorrections(unittest.TestCase):
    def test_gives_the_777_300_its_length_and_keeps_its_wingspan(self):
        table = {"B773": dims(63.73)}
        self.assertEqual(printed(table), "")
        self.assertEqual(table, {"B773": dims(73.86)})

    def test_leaves_the_other_types_untouched(self):
        table = {"B772": dims(63.73), "B773": dims(63.73), "B77W": dims(73.85, 64.8)}
        printed(table)
        self.assertEqual(table["B772"], dims(63.73))
        self.assertEqual(table["B77W"], dims(73.85, 64.8))

    def test_says_a_correction_for_a_type_the_table_lacks_can_go(self):
        table = {"B772": dims(63.73)}
        with mock.patch.dict(cad.LENGTH_CORRECTIONS_M, {"B773": 73.86}, clear=True):
            out = printed(table)
        self.assertEqual(out, "Length correction for B773 can go: the table does not have the type\n")
        self.assertEqual(table, {"B772": dims(63.73)})

    def test_says_a_correction_the_table_now_agrees_with_can_go(self):
        for length in (73.36, 73.86, 74.36):
            with self.subTest(length=length):
                out = printed({"B773": dims(length)})
                self.assertEqual(out, f"Length correction for B773 can go: the table gives {length} m\n")

    def test_says_nothing_past_half_a_meter(self):
        for length in (73.35, 74.37):
            with self.subTest(length=length):
                self.assertEqual(printed({"B773": dims(length)}), "")


if __name__ == "__main__":
    unittest.main()
