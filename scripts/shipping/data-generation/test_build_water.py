"""Tests for build-water.py over small hand-built OSM XML fixtures; no planet and no network.

Run:
    uv run --no-project --python 3.12 --with osmium --with shapely --with pandas --with openpyxl \
        python -m unittest discover -s scripts/shipping/data-generation -p "test_*.py" -v
"""

import contextlib
import gzip
import hashlib
import importlib.util
import io
import itertools
import json
import math
import tempfile
import unittest
from concurrent.futures import Future
from concurrent.futures.process import BrokenProcessPool
from pathlib import Path
from unittest import mock

import shapely
from data_common import METRES_PER_DEG_LAT, METRES_PER_DEG_LON, LatLonRing
from osm_fixtures import OsmXml
from shapely.geometry import Polygon

SCRIPT = Path(__file__).parent / "build-water.py"
_spec = importlib.util.spec_from_file_location("build_water", SCRIPT)
bw = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bw)

TOWER = (-93.0, 45.0)
WATER = {"natural": "water"}
PLANET = "planet-261123.osm.pbf"


def lon_lat(east_m: float, north_m: float, tower: tuple[float, float] = TOWER) -> tuple[float, float]:
    """The position so many metres east and north of a tower, its longitude in -180..180."""
    lon = tower[0] + east_m / (METRES_PER_DEG_LON * math.cos(math.radians(tower[1])))
    return (lon + 180.0) % 360.0 - 180.0, tower[1] + north_m / METRES_PER_DEG_LAT


def rect(west_m: float, south_m: float, width_m: float, height_m: float, tower: tuple[float, float] = TOWER) -> LatLonRing:
    """A rectangle ring (unclosed) placed in metres from a tower."""
    east_m, north_m = west_m + width_m, south_m + height_m
    return [lon_lat(x, y, tower) for x, y in ((west_m, south_m), (east_m, south_m), (east_m, north_m), (west_m, north_m))]


def decode(document: dict) -> list[list[LatLonRing]]:
    """A file's polygons as rings of (lon, lat) degrees, the longitudes running on past 180."""
    polygons = []
    for polygon in document["polygons"]:
        rings = []
        for deltas in polygon:
            lon, lat = document["origin"]
            ring = []
            for dlon, dlat in zip(deltas[::2], deltas[1::2], strict=True):
                lon, lat = lon + dlon, lat + dlat
                ring.append((lon / 1e5, lat / 1e5))
            rings.append(ring)
        polygons.append(rings)
    return polygons


def in_metres(ring: LatLonRing, tower: tuple[float, float] = TOWER) -> Polygon:
    """A decoded ring as a polygon in metres from a tower."""
    scale = METRES_PER_DEG_LON * math.cos(math.radians(tower[1]))
    return Polygon([((lon - tower[0]) * scale, (lat - tower[1]) * METRES_PER_DEG_LAT) for lon, lat in ring])


class _WaterCase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)
        self.osm = OsmXml()

    def tearDown(self):
        self._tmp.cleanup()

    def document(self, tower: tuple[float, float] = TOWER) -> dict:
        document, _ = bw.water_document("KXXX", self.osm.write(self.tmp / "airport.osm"), tower, "planet-261123")
        return document

    def polygons(self, tower: tuple[float, float] = TOWER) -> list[list[LatLonRing]]:
        return decode(self.document(tower))

    def assert_area(self, ring: LatLonRing, expected_m2: float, tower: tuple[float, float] = TOWER) -> None:
        self.assertAlmostEqual(in_metres(ring, tower).area / expected_m2, 1.0, delta=0.02)


class TestShapes(_WaterCase):
    def test_lake_is_kept_and_a_pond_under_the_limit_is_not(self):
        self.osm.way(1, rect(1000, 0, 200, 100), WATER)
        self.osm.way(2, rect(2000, 0, 90, 100), WATER)
        polygons = self.polygons()
        self.assertEqual([len(rings) for rings in polygons], [1])
        self.assert_area(polygons[0][0], 20_000)

    def test_size_limit_grows_with_distance(self):
        for way_id, (east_m, side_m) in enumerate(((20_000, 300), (20_000, 330), (40_000, 990), (40_000, 1010)), start=1):
            self.osm.way(way_id, rect(east_m, way_id * 2000, side_m, side_m), WATER)
        areas = sorted(in_metres(rings[0]).area for rings in self.polygons())
        self.assertEqual([round(math.sqrt(area), -1) for area in areas], [330, 1010])

    def test_island_stays_a_hole_from_a_tenth_of_the_size_limit(self):
        self.osm.way(1, rect(1000, 0, 400, 400), {})
        self.osm.way(2, rect(1050, 50, 40, 40), {})
        self.osm.way(3, rect(1200, 50, 20, 20), {})
        self.osm.relation(1, [("w", 1, "outer"), ("w", 2, "inner"), ("w", 3, "inner")], {"type": "multipolygon", **WATER})
        polygons = self.polygons()
        self.assertEqual([len(rings) for rings in polygons], [2])
        self.assert_area(polygons[0][1], 1600)

    def test_lake_tagged_on_its_outer_way_too_keeps_its_island(self):
        self.osm.way(1, rect(1000, 0, 400, 400), WATER)
        self.osm.way(2, rect(1100, 100, 100, 100), {})
        self.osm.relation(1, [("w", 1, "outer"), ("w", 2, "inner")], {"type": "multipolygon", **WATER})
        polygons = self.polygons()
        self.assertEqual([len(rings) for rings in polygons], [2])
        self.assert_area(polygons[0][1], 10_000)

    def test_lake_tagged_on_an_outer_way_without_a_role_keeps_its_island(self):
        self.osm.way(1, rect(1000, 0, 400, 400), WATER)
        self.osm.way(2, rect(1100, 100, 100, 100), {})
        self.osm.relation(1, [("w", 1, ""), ("w", 2, "inner")], {"type": "multipolygon", **WATER})
        polygons = self.polygons()
        self.assertEqual([len(rings) for rings in polygons], [2])
        self.assert_area(polygons[0][1], 10_000)

    def test_water_way_is_kept_when_its_relation_is_not_open_water(self):
        self.osm.way(1, rect(1000, 0, 400, 400), WATER)
        self.osm.relation(1, [("w", 1, "outer")], {"type": "multipolygon", **WATER, "intermittent": "yes"})
        polygons = self.polygons()
        self.assertEqual([len(rings) for rings in polygons], [1])
        self.assert_area(polygons[0][0], 160_000)

    def test_river_in_sections_is_measured_whole(self):
        corners = [(20_000 + 400 * i, y) for i in range(5) for y in (0, 100)]
        nodes = [self.osm.node(*lon_lat(x, y)) for x, y in corners]
        for i in range(4):
            a, b, c, d = nodes[2 * i], nodes[2 * i + 2], nodes[2 * i + 3], nodes[2 * i + 1]
            refs = "".join(f'<nd ref="{ref}"/>' for ref in (a, b, c, d, a))
            self.osm.ways.append((i + 1, f'<way id="{i + 1}" version="1">{refs}<tag k="waterway" v="riverbank"/></way>'))
        self.osm.way(9, rect(25_000, 0, 400, 100), {"waterway": "riverbank"})
        polygons = self.polygons()
        self.assertEqual(len(polygons), 1)
        self.assert_area(polygons[0][0], 160_000)

    def test_water_that_is_not_always_open_is_left_out(self):
        left_out = (
            {"intermittent": "yes"},
            {"seasonal": "yes"},
            {"water": "wastewater"},
            {"water": "basin"},
            {"water": "swimming_pool"},
        )
        for way_id, tags in enumerate(left_out, start=1):
            self.osm.way(way_id, rect(1000, way_id * 500, 200, 200), {**WATER, **tags})
        self.osm.way(10, rect(1000, 5000, 200, 200), {"waterway": "riverbank", "intermittent": "yes"})
        self.osm.way(11, rect(1000, 6000, 200, 200), {"landuse": "reservoir"})
        self.osm.way(12, rect(1000, 7000, 300, 300), {**WATER, "intermittent": "no", "water": "reservoir"})
        polygons = self.polygons()
        self.assertEqual(len(polygons), 1)
        self.assert_area(polygons[0][0], 90_000)

    def test_lake_across_a_band_edge_is_one_shape_with_one_tolerance(self):
        # The far shore bulges by 10 m, which the near band's 5 m keeps and the next band's 15 m would flatten.
        ring = [lon_lat(x, y) for x, y in ((9000, 0), (11_000, 0), (11_010, 500), (11_000, 1000), (9000, 1000))]
        self.osm.way(1, ring, WATER)
        polygons = self.polygons()
        self.assertEqual([[len(ring) for ring in rings] for rings in polygons], [[5]])
        self.assert_area(polygons[0][0], 2_005_000)

    def test_lake_across_the_outer_edge_is_cut_by_distance(self):
        self.osm.way(1, rect(30_000, 30_000, 40_000, 40_000), WATER)
        polygons = self.polygons()
        self.assertEqual(len(polygons), 1)
        distances = [math.hypot(x, y) for x, y in in_metres(polygons[0][0]).exterior.coords]
        self.assertLessEqual(max(distances), 60_002)
        self.assertGreater(sum(distance > 59_900 for distance in distances), 10)

    def test_lake_over_the_antimeridian_stays_beside_the_airport(self):
        tower = (179.99, 45.0)
        self.osm.way(1, rect(500, 0, 200, 200, tower), WATER)
        self.osm.way(2, rect(2000, 0, 300, 300, tower), WATER)
        areas = []
        for rings in self.polygons(tower):
            shape = in_metres(rings[0], tower)
            self.assertLess(max(shape.bounds), 2400)
            areas.append(round(shape.area, -4))
        self.assertEqual(sorted(areas), [40_000, 90_000])

    def test_box_over_the_antimeridian_takes_the_whole_band_of_latitudes(self):
        west, _, east, _ = bw.Frame.around((179.99, 45.0)).bbox()
        self.assertEqual((west, east), (-180.0, 180.0))
        west, south, east, north = bw.Frame.around(TOWER).bbox()
        self.assertAlmostEqual((east - west) / (north - south), METRES_PER_DEG_LAT / METRES_PER_DEG_LON * math.sqrt(2), places=3)


class TestFile(_WaterCase):
    def test_decoded_shape_is_the_source_shape_to_a_hundred_thousandth_of_a_degree(self):
        source = [lon_lat(x, y) for x, y in ((1000.3, -50.7), (1400.9, 20.1), (1300.2, 410.8), (1012.6, 333.3))]
        self.osm.way(1, source, WATER)
        [[ring]] = self.polygons()
        self.assertEqual(len(ring), len(source))
        for lon, lat in source:
            self.assertTrue(any(abs(lon - x) <= 1e-5 and abs(lat - y) <= 1e-5 for x, y in ring), (lon, lat))

    def test_document_names_its_airport_source_and_licence(self):
        document = self.document()
        expected = {"v": 1, "icao": "KXXX", "source": "planet-261123", "licence": "ODbL 1.0", "origin": [-9_300_000, 4_500_000], "polygons": []}
        self.assertEqual(document, expected)


    def test_shape_with_a_neck_under_a_unit_wide_is_written_as_valid_polygons(self):
        frame = bw.Frame.around(TOWER)
        x_scale, y_scale = frame.metres_per_deg
        # Two squares joined by a neck 0.4 units wide, whose two sides round onto one line.
        corners = [(0, 0), (20, 0), (20, 9.8), (40, 9.8), (40, 0), (60, 0), (60, 20), (40, 20), (40, 10.2), (20, 10.2), (20, 20), (0, 20)]
        shape = Polygon([(x / 1e5 * x_scale, y / 1e5 * y_scale) for x, y in corners])
        polygons = bw.encode_shapes([shape], frame)
        rings = [list(zip(itertools.accumulate(outer[::2]), itertools.accumulate(outer[1::2]), strict=True)) for outer, *_ in polygons]
        self.assertEqual([shapely.is_valid(Polygon(ring)) for ring in rings], [True, True])


class _FakeWorker:
    """A worker process that works in this one; the airports in `deadly` end it, and a worker that ended takes nothing more."""

    deadly: frozenset[str] = frozenset()

    def __init__(self, max_workers: int):
        assert max_workers == 1
        self.ended = False

    def submit(self, task, icao: str, *args) -> Future:
        future = Future()
        self.ended = self.ended or icao in self.deadly
        if self.ended:
            future.set_exception(BrokenProcessPool("a process ended"))
        else:
            future.set_result(task(icao, *args))
        return future

    def shutdown(self) -> None:
        self.ended = True


class TestRun(_WaterCase):
    def setUp(self):
        super().setUp()
        self.out = self.tmp / "work" / "out"
        self.osm.way(1, rect(1000, 0, 200, 100), WATER)
        self.osm.way(2, rect(3000, 0, 200, 300), WATER)
        self.extracts = {"KAAA": self.osm.write(self.tmp / "KAAA.osm"), "KBBB": OsmXml().write(self.tmp / "KBBB.osm")}
        for name in (PLANET, "osmium.exe"):
            (self.tmp / name).write_bytes(b"")
        towers = self.tmp / "towers"
        towers.mkdir()
        for icao in self.extracts:
            position = {"view3d": {"lon": TOWER[0], "lat": TOWER[1]}}
            (towers / f"{icao}.json").write_text(json.dumps(position), encoding="utf-8")

    def fake_extracts(self, _osmium: Path, _filtered: Path, bboxes: dict, *_, **__) -> dict[str, Path]:
        return {icao: self.extracts[icao] for icao in bboxes}

    def run_main(self, *options: str) -> tuple[int, str]:
        """Run the script with the planet filter and the extracts faked; the exit status and the error output."""
        argv = ["build-water.py", "--planet", str(self.tmp / PLANET), "--work", str(self.tmp / "work"), "--jobs", "1", *options]
        out, err = io.StringIO(), io.StringIO()
        with contextlib.ExitStack() as stack:
            stack.enter_context(mock.patch.object(bw.sys, "argv", argv))
            stack.enter_context(mock.patch.object(bw, "OSMIUM", self.tmp / "osmium.exe"))
            stack.enter_context(mock.patch.object(bw, "TOWER_POSITIONS_DIR", self.tmp / "towers"))
            stack.enter_context(mock.patch.object(bw, "run_filter"))
            stack.enter_context(mock.patch.object(bw, "cut_extracts", side_effect=self.fake_extracts))
            stack.enter_context(contextlib.redirect_stdout(out))
            stack.enter_context(contextlib.redirect_stderr(err))
            status = bw.main()
        self.printed = out.getvalue()
        return status, err.getvalue()

    def files(self) -> dict[str, bytes]:
        return {path.name: path.read_bytes() for path in self.out.iterdir()}

    def test_every_airport_gets_a_file_and_the_index_lists_it(self):
        self.assertEqual(self.run_main(), (0, ""))
        files = self.files()
        self.assertEqual(sorted(files), ["index.json", "water-KAAA.json.gz", "water-KBBB.json.gz"])
        counts = {icao: len(json.loads(gzip.decompress(files[f"water-{icao}.json.gz"]))["polygons"]) for icao in self.extracts}
        self.assertEqual(counts, {"KAAA": 2, "KBBB": 0})
        listed = {entry["icao"]: (entry["size"], entry["sha256"]) for entry in json.loads(files["index.json"])["airports"]}
        data = {icao: files[f"water-{icao}.json.gz"] for icao in self.extracts}
        self.assertEqual(listed, {icao: (len(raw), hashlib.sha256(raw).hexdigest()) for icao, raw in data.items()})

    def test_two_runs_give_the_same_bytes(self):
        self.run_main()
        first = self.files()
        # The same lakes, read in the other order.
        self.osm.ways = [(3 - way_id, xml.replace(f'id="{way_id}"', f'id="{3 - way_id}"', 1)) for way_id, xml in self.osm.ways]
        self.osm.write(self.extracts["KAAA"])
        self.run_main()
        self.assertEqual(self.files(), first)

    def test_cutting_a_few_airports_keeps_the_others_listed(self):
        self.run_main("--airports", "KAAA")
        self.assertEqual(sorted(self.files()), ["index.json", "water-KAAA.json.gz"])
        self.run_main("--airports", "kbbb")
        listed = [entry["icao"] for entry in json.loads(self.files()["index.json"])["airports"]]
        self.assertEqual(listed, ["KAAA", "KBBB"])

    def test_unknown_airport_is_refused_before_any_work(self):
        with self.assertRaises(SystemExit) as raised:
            self.run_main("--airports", "KAAA,KZZZ")
        self.assertIn("KZZZ", str(raised.exception))
        self.assertFalse(self.out.exists())

    def test_failed_airport_is_named_and_keeps_its_earlier_file_out_of_the_index(self):
        self.run_main()
        earlier = self.files()["water-KAAA.json.gz"]
        self.extracts["KAAA"].write_text("<osm", encoding="utf-8")
        status, err = self.run_main()
        self.assertEqual(status, 1)
        self.assertIn("KAAA", err)
        self.assertNotIn("KBBB", err)
        files = self.files()
        self.assertEqual(sorted(files), ["index.json", "water-KAAA.json.gz", "water-KBBB.json.gz"])
        self.assertEqual(files["water-KAAA.json.gz"], earlier)
        self.assertEqual([entry["icao"] for entry in json.loads(files["index.json"])["airports"]], ["KBBB"])

    def test_broken_area_is_named_and_counted_and_the_water_beside_it_is_written(self):
        self.osm.way(3, [lon_lat(5000, 0), lon_lat(5200, 0)], {}, closed=False)
        self.osm.relation(7, [("w", 1, "outer"), ("w", 3, "outer")], {"type": "multipolygon", "name": "Torn Lake", **WATER})
        self.osm.write(self.extracts["KAAA"])
        status, err = self.run_main()
        self.assertEqual(status, 0)
        [line] = err.splitlines()
        for part in ("KAAA", "relation 7", "Torn Lake"):
            self.assertIn(part, line)
        counts = {text.split(":")[0]: text for text in self.printed.splitlines()}
        self.assertIn("2 shapes", counts["KAAA"])
        self.assertIn("1 broken", counts["KAAA"])
        self.assertNotIn("broken", counts["KBBB"])

    def test_one_job_makes_no_process(self):
        with mock.patch.object(bw, "ProcessPoolExecutor", side_effect=AssertionError("a process was made")):
            self.assertEqual(self.run_main("--jobs", "1"), (0, ""))
        self.assertEqual(len(self.files()), 3)

    def test_several_jobs_give_the_files_of_one_job(self):
        self.run_main()
        first = self.files()
        with mock.patch.object(bw, "ProcessPoolExecutor", _FakeWorker):
            self.assertEqual(self.run_main("--jobs", "4"), (0, ""))
        self.assertEqual(self.files(), first)

    def test_failed_airport_is_told_the_same_way_with_several_jobs(self):
        self.extracts["KAAA"].write_text("<osm", encoding="utf-8")
        alone = self.run_main()
        with mock.patch.object(bw, "ProcessPoolExecutor", _FakeWorker):
            together = self.run_main("--jobs", "2")
        self.assertEqual(together, alone)
        self.assertEqual(together[0], 1)
        self.assertEqual(sorted(self.files()), ["index.json", "water-KBBB.json.gz"])

    def test_airport_whose_worker_died_has_failed_and_the_others_are_cut(self):
        self.extracts["KCCC"] = self.extracts["KBBB"]
        (self.tmp / "towers" / "KCCC.json").write_text((self.tmp / "towers" / "KBBB.json").read_text("utf-8"), "utf-8")
        with mock.patch.object(bw, "ProcessPoolExecutor", _FakeWorker), mock.patch.object(_FakeWorker, "deadly", {"KAAA"}):
            status, err = self.run_main("--jobs", "2")
        self.assertEqual(status, 1)
        self.assertIn("1 of 3 airports failed: KAAA", err)
        listed = [entry["icao"] for entry in json.loads(self.files()["index.json"])["airports"]]
        self.assertEqual(listed, ["KBBB", "KCCC"])

    def test_less_than_one_job_is_refused(self):
        for jobs in ("0", "-1", "x"):
            with self.assertRaises(SystemExit):
                self.run_main("--jobs", jobs)
        self.assertFalse(self.out.exists())

    def test_interrupted_run_leaves_no_index(self):
        self.run_main()
        with mock.patch.object(bw, "water_document", side_effect=KeyboardInterrupt), self.assertRaises(KeyboardInterrupt):
            self.run_main()
        self.assertNotIn("index.json", self.files())

    def test_interrupted_write_leaves_nothing_half_written(self):
        with mock.patch.object(bw.os, "replace", side_effect=OSError("disk full")), self.assertRaises(OSError):
            bw.write_whole(self.tmp / "water-KAAA.json.gz", b"data")
        self.assertEqual(list(self.tmp.glob("water-KAAA*")), [])


if __name__ == "__main__":
    unittest.main()
