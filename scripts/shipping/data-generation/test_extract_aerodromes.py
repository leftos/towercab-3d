"""Tests for extract-aerodromes.py over small hand-built OSM XML fixtures.

Run:
    uv run --no-project --python 3.12 --with osmium --with shapely python -m unittest discover \
        -s scripts/shipping/data-generation -p "test_*.py" -v
"""

import importlib.util
import subprocess
import tempfile
import unittest
from pathlib import Path

from data_common import point_in_boundary
from osm_fixtures import OsmXml, square

SCRIPT = Path(__file__).parent / "extract-aerodromes.py"
_spec = importlib.util.spec_from_file_location("extract_aerodromes", SCRIPT)
eab = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(eab)


class TestAerodromes(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def test_icao_beats_ref_icao_and_larger_icao_match_wins(self):
        osm = OsmXml()
        # The larger KAAA area comes first (lower id, earlier in the file), so "take the last" fails.
        osm.way(1, square(20.0, 10.0, 0.5), {"aeroway": "aerodrome", "icao": "KAAA"})
        osm.way(2, square(10.0, 10.0, 0.1), {"aeroway": "aerodrome", "icao": "KAAA"})
        osm.way(3, square(30.0, 10.0, 0.5), {"aeroway": "aerodrome", "ref:icao": "KBBB"})
        osm.way(4, square(40.0, 10.0, 0.1), {"aeroway": "aerodrome", "icao": "KBBB"})
        osm.way(5, square(50.0, 10.0, 0.1), {"aeroway": "aerodrome", "ref:icao": "KCCC"})
        boundaries, duplicates, _ = eab.read_aerodromes(osm.write(self.tmp / "aero.osm"), {"KAAA", "KBBB", "KCCC", "KZZZ"})
        self.assertEqual(sorted(boundaries), ["KAAA", "KBBB", "KCCC"])
        self.assertEqual(boundaries["KAAA"]["polygons"][0]["outer"][0], [20.0, 10.0])
        self.assertEqual(boundaries["KBBB"]["polygons"][0]["outer"][0], [40.0, 10.0])
        self.assertEqual(boundaries["KCCC"]["polygons"][0]["outer"][0], [50.0, 10.0])
        self.assertEqual(duplicates, ["KAAA"])

    def test_multipolygon_with_hole_yields_closed_outer_and_inner_rings(self):
        osm = OsmXml()
        outer = [(1.12345678, 2.0), (1.5, 2.0), (1.5, 2.5), (1.12345678, 2.5)]
        osm.way(1, outer, {})
        osm.way(2, square(1.2, 2.1, 0.1), {})
        osm.relation(7, [("w", 1, "outer"), ("w", 2, "inner")], {"type": "multipolygon", "aeroway": "aerodrome", "icao": "KHOL"})
        boundaries, _, _ = eab.read_aerodromes(osm.write(self.tmp / "aero.osm"), {"KHOL"})
        boundary = boundaries["KHOL"]
        self.assertEqual(len(boundary["polygons"]), 1)
        polygon = boundary["polygons"][0]
        self.assertEqual(len(polygon["holes"]), 1)
        for ring in [polygon["outer"], *polygon["holes"]]:
            self.assertEqual(ring[0], ring[-1])
            self.assertEqual(len(ring), 5)
        self.assertIn([1.123457, 2.0], polygon["outer"])
        self.assertIn([1.2, 2.1], polygon["holes"][0])
        self.assertTrue(point_in_boundary(1.4, 2.4, boundary))
        self.assertFalse(point_in_boundary(1.25, 2.15, boundary))

    def test_island_inside_another_polygons_hole_is_inside(self):
        osm = OsmXml()
        osm.way(1, square(0.0, 0.0, 10.0), {})
        osm.way(2, square(2.0, 2.0, 6.0), {})
        osm.way(3, square(4.0, 4.0, 2.0), {})
        osm.relation(
            8,
            [("w", 1, "outer"), ("w", 2, "inner"), ("w", 3, "outer")],
            {"type": "multipolygon", "aeroway": "aerodrome", "icao": "KISL"},
        )
        boundaries, _, _ = eab.read_aerodromes(osm.write(self.tmp / "aero.osm"), {"KISL"})
        boundary = boundaries["KISL"]
        self.assertEqual(len(boundary["polygons"]), 2)
        self.assertEqual([len(p.get("holes", [])) for p in boundary["polygons"]], [1, 0])
        self.assertTrue(point_in_boundary(5.0, 5.0, boundary), "island centre")
        self.assertFalse(point_in_boundary(3.0, 3.0, boundary), "hole off the island")
        self.assertTrue(point_in_boundary(1.0, 1.0, boundary), "outer ring")

    def test_polygon_without_hole_has_no_holes_key(self):
        osm = OsmXml()
        osm.way(1, square(0.0, 0.0, 1.0), {"aeroway": "aerodrome", "icao": "KONE"})
        boundaries, duplicates, _ = eab.read_aerodromes(osm.write(self.tmp / "aero.osm"), {"KONE"})
        self.assertEqual(len(boundaries["KONE"]["polygons"]), 1)
        self.assertNotIn("holes", boundaries["KONE"]["polygons"][0])
        self.assertEqual(duplicates, [])


class TestPointInBoundary(unittest.TestCase):
    def test_ring_inside_another_ring_with_no_hole_is_inside(self):
        # A nested outer ring is its own polygon with no hole: it cuts nothing out of the other.
        outer = [[0.0, 0.0], [10.0, 0.0], [10.0, 10.0], [0.0, 10.0], [0.0, 0.0]]
        inner = [[4.0, 4.0], [6.0, 4.0], [6.0, 6.0], [4.0, 6.0], [4.0, 4.0]]
        boundary = {"polygons": [{"outer": outer}, {"outer": inner}]}
        self.assertTrue(point_in_boundary(5.0, 5.0, boundary), "inner ring")
        self.assertTrue(point_in_boundary(1.0, 1.0, boundary), "outer ring outside the inner one")


class TestRunFilter(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def _stub_that_writes_and_fails(self) -> Path:
        """A stub executable that writes the file osmium was told to write (-o <path>) and exits 3."""
        stub = self.tmp / "osmium-stub.cmd"
        stub.write_bytes(
            b"@echo off\r\n"
            b":args\r\n"
            b'if "%~1"=="" exit /b 3\r\n'
            b'if "%~1"=="-o" (\r\n'
            b'  echo truncated> "%~2"\r\n'
            b"  exit /b 3\r\n"
            b")\r\n"
            b"shift\r\n"
            b"goto args\r\n"
        )
        return stub

    def test_failed_filter_leaves_no_extract(self):
        planet = self.tmp / "planet.osm.pbf"
        planet.write_bytes(b"planet")
        output = self.tmp / "aerodromes.osm.pbf"
        with self.assertRaises(subprocess.CalledProcessError):
            eab.run_filter(self._stub_that_writes_and_fails(), planet, "nwr/aeroway=aerodrome", output, force=True)
        self.assertFalse(output.exists())
        self.assertFalse(output.with_name(output.name + ".partial").exists())


if __name__ == "__main__":
    unittest.main()
