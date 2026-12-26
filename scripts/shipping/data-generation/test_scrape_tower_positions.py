"""Tests for scrape-tower-positions.py: the measured eyes win over the obstacle file. No network.

Run:
    uv run --no-project --python 3.12 --with requests python -m unittest discover \
        -s scripts/shipping/data-generation -p "test_scrape_tower_positions.py" -v
"""

import contextlib
import importlib.util
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

SCRIPT = Path(__file__).parent / "scrape-tower-positions.py"
_spec = importlib.util.spec_from_file_location("scrape_tower_positions", SCRIPT)
stp = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(stp)

HEADER = "icao,lat,lon,agl_height,origin_lat,origin_lon,origin_agl\n"
# The point the views were saved from: full double precision, as the position files have it.
ORIGIN = "40.12333333333333,-80.1236111111111,46.3"
VIEW_ORIGIN = {"lat": 40.12333333333333, "lon": -80.1236111111111, "aglHeight": 46.3}
ORIGIN_JSON = (
    ',\n    "viewOrigin": {\n      "lat": 40.12333333333333,\n      "lon": -80.1236111111111,\n'
    '      "aglHeight": 46.3\n    }'
)
# The odd spacing, number forms and missing final newline are not what json.dumps writes.
VIEW2D = '\n  },\n  "view2d": {"lat": 40.10, "lon":-80.0, "vNasRange": 1.5e2, "heading": 0}\n}'


def shipped(lat, lon, height, origin=""):
    head = f'{{\n  "view3d": {{\n    "lat": {lat},\n    "lon": {lon},\n    "aglHeight": {height},\n    "heading": 262.70'
    return (head + origin + VIEW2D).encode()


def measured(lat, lon, height):
    return shipped(lat, lon, height, ORIGIN_JSON)


class TestMeasuredEyes(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.positions = self.tmp / "positions"
        self.positions.mkdir()
        self.table = self.tmp / "eyes.csv"

    def write_table(self, *rows):
        self.table.write_text(HEADER + "".join(f"{r},{ORIGIN}\n" for r in rows), encoding="utf-8", newline="\n")

    def run_script(self, *flags):
        argv = ["scrape-tower-positions.py", "--output-dir", str(self.positions), *flags]
        out = io.StringIO()
        with (
            mock.patch.object(stp, "MEASURED_EYES_PATH", self.table),
            mock.patch("sys.argv", argv),
            contextlib.redirect_stdout(out),
        ):
            stp.main()
        return out.getvalue()

    def run_measured_only(self):
        blocked = AssertionError("--measured-only must not load any source")
        with (
            mock.patch.object(stp.requests, "get", side_effect=blocked),
            mock.patch.object(stp, "parse_dof", side_effect=blocked),
            mock.patch.object(stp, "download_cached", side_effect=blocked),
        ):
            return self.run_script("--measured-only")

    def run_full(self, *flags):
        towers = [
            {"city": "A", "lat": 40.0, "lon": -80.0, "agl_m": 50.0},
            {"city": "B", "lat": 45.0, "lon": -90.0, "agl_m": 30.04},
        ]
        airports = {"KAAA": {"lat": 40.001, "lon": -80.0}, "KBBB": {"lat": 45.001, "lon": -90.0}}
        runways = {"KAAA": [{"length": 9000, "thresholds": [{"lat": 40.0, "lon": -79.99}]}]}
        vnas = {"AAA": {"lat": 40.002, "lon": -80.002, "vNasRange": 150, "heading": 12}}
        with (
            mock.patch.object(stp, "parse_dof", return_value=towers),
            mock.patch.object(stp, "load_airports", return_value=airports),
            mock.patch.object(stp, "load_runways", return_value=runways),
            mock.patch.object(stp, "load_vnas_tower_data", return_value=vnas),
        ):
            return self.run_script(*flags)

    def read(self, icao):
        return json.loads((self.positions / f"{icao}.json").read_text(encoding="utf-8"))

    def test_measured_eye_wins_over_the_obstacle_file(self):
        self.write_table("KAAA,40.000123,-80.000456,-1.9")
        self.run_full("--force")
        position = self.read("KAAA")
        eye = {"lat": 40.000123, "lon": -80.000456, "aglHeight": -1.9, "heading": 90.0}
        self.assertEqual(position["view3d"], {**eye, "viewOrigin": VIEW_ORIGIN})
        self.assertEqual(position["view2d"], {"lat": 40.002, "lon": -80.002, "vNasRange": 150, "heading": 12})

    def test_airport_without_a_row_keeps_the_obstacle_height(self):
        self.write_table("KAAA,40.000123,-80.000456,12.3")
        self.run_full()
        self.assertEqual(self.read("KBBB"), {"view3d": {"lat": 45.0, "lon": -90.0, "aglHeight": 30.0, "heading": 0}})

    def test_measured_airport_without_an_obstacle_tower_is_reported(self):
        self.write_table("KZZZ,1.5,2.5,3.5")
        self.assertIn("KZZZ", self.run_full())
        self.assertFalse((self.positions / "KZZZ.json").exists())

    def test_measured_only_writes_the_eye_and_the_view_origin_and_no_other_byte(self):
        self.write_table("KAAA,40.000123,-80.000456,12.3", "KBBB,45.5,-90.5,7.0")
        (self.positions / "KAAA.json").write_bytes(shipped(40.123, -80.123, 46.3))
        (self.positions / "KBBB.json").write_bytes(shipped(45.1, -90.1, 30.5) + b"\n")
        self.run_measured_only()
        self.assertEqual((self.positions / "KAAA.json").read_bytes(), measured(40.000123, -80.000456, 12.3))
        self.assertEqual((self.positions / "KBBB.json").read_bytes(), measured(45.5, -90.5, 7.0) + b"\n")

    def test_measured_only_run_twice_changes_nothing_more(self):
        self.write_table("KAAA,40.000123,-80.000456,12.3")
        (self.positions / "KAAA.json").write_bytes(shipped(40.123, -80.123, 46.3))
        self.run_measured_only()
        self.run_measured_only()
        self.assertEqual((self.positions / "KAAA.json").read_bytes(), measured(40.000123, -80.000456, 12.3))

    def test_measured_only_leaves_a_file_of_the_full_run_as_it_is(self):
        self.write_table("KAAA,40.000123,-80.000456,12.3")
        self.run_full("--force")
        full = (self.positions / "KAAA.json").read_bytes()
        self.run_measured_only()
        self.assertEqual((self.positions / "KAAA.json").read_bytes(), full)

    def test_measured_only_leaves_an_airport_without_a_row_untouched(self):
        self.write_table("KAAA,40.000123,-80.000456,12.3")
        (self.positions / "KAAA.json").write_bytes(shipped(40.123, -80.123, 46.3))
        (self.positions / "KBBB.json").write_bytes(shipped(45.1, -90.1, 30.5))
        self.run_measured_only()
        self.assertEqual((self.positions / "KBBB.json").read_bytes(), shipped(45.1, -90.1, 30.5))

    def test_measured_only_reports_a_row_without_a_file_and_creates_none(self):
        self.write_table("KAAA,40.000123,-80.000456,12.3", "KZZZ,1.5,2.5,3.5")
        (self.positions / "KAAA.json").write_bytes(shipped(40.123, -80.123, 46.3))
        self.assertIn("KZZZ", self.run_measured_only())
        self.assertEqual([p.name for p in self.positions.iterdir()], ["KAAA.json"])

    def test_measured_only_writes_a_negative_height_as_it_is(self):
        self.write_table("KAAA,40.000123,-80.000456,-1.9")
        (self.positions / "KAAA.json").write_bytes(shipped(40.123, -80.123, 25.3))
        self.run_measured_only()
        self.assertEqual((self.positions / "KAAA.json").read_bytes(), measured(40.000123, -80.000456, -1.9))


if __name__ == "__main__":
    unittest.main()
