"""Tests for build-runway-positions.py over hand-built rows; no network.

Run:
    uv run --no-project --python 3.12 python -m unittest discover \
        -s scripts/shipping/data-generation -p "test_build_runway_positions.py" -v
"""

import importlib.util
import json
import math
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).parent / "build-runway-positions.py"
_spec = importlib.util.spec_from_file_location("build_runway_positions", SCRIPT)
brp = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(brp)

# The FAA's two ends of the test runway; 0.0001 degree of latitude is about 11 m.
LOW = (41.5, -87.9)
HIGH = (41.6, -87.8)
FAA = {("KAAA", "9"): LOW, ("KAAA", "27"): HIGH}


def runway(low: tuple | None = LOW, high: tuple | None = HIGH, ends: str = "09/27", **columns: str) -> dict[str, str]:
    """One OurAirports runway row at KAAA; an end given as None has no coordinates."""
    row = {"airport_ident": "KAAA", "closed": "0"}
    for side, ident, point in zip(("le", "he"), ends.split("/"), (low, high), strict=True):
        lat, lon = ("", "") if point is None else (str(point[0]), str(point[1]))
        row |= {f"{side}_ident": ident, f"{side}_latitude_deg": lat, f"{side}_longitude_deg": lon}
    return row | columns


def north(point: tuple, degrees: float) -> tuple:
    return (point[0] + degrees, point[1])


def at(along_m: float, across_m: float = 0.0, ends: tuple = (LOW, HIGH)) -> tuple:
    """The point so far along the line from the first end to the second, and so far right of it, in metres."""
    (lat, lon), (to_lat, to_lon) = ends
    east_m = brp.METRES_PER_DEG_LON * math.cos(math.radians(lat))
    east, northward = (to_lon - lon) * east_m, (to_lat - lat) * brp.METRES_PER_DEG_LAT
    length = math.hypot(east, northward)
    x = (along_m * east + across_m * northward) / length
    y = (along_m * northward - across_m * east) / length
    return (lat + y / brp.METRES_PER_DEG_LAT, lon + x / east_m)


def built(live: list, bundled: list | None = None, faa: dict = FAA) -> tuple:
    return brp.build_positions(live, bundled or [], faa)


class TestFaaPositions(unittest.TestCase):
    def load(self) -> dict:
        with tempfile.TemporaryDirectory() as tmp:
            nasr_dir = Path(tmp)
            (nasr_dir / "APT_BASE.csv").write_text(
                '"ARPT_ID","ICAO_ID","COUNTRY_CODE"\n"AAA","KAAA","US"\n"CYQ","CYQG","CA"\n', encoding="latin-1", newline="\n"
            )
            (nasr_dir / "APT_RWY_END.csv").write_text(
                '"ARPT_ID","RWY_END_ID","LAT_DECIMAL","LONG_DECIMAL"\n"AAA","09",41.5,-87.9\n"AAA","27",41.6,\n"AAA","18",,-87.8\n"CYQ","09",41.5,-87.9\n',
                encoding="latin-1",
                newline="\n",
            )
            return brp.load_faa_positions(nasr_dir)

    def test_an_airport_is_found_by_its_faa_and_its_icao_ident(self):
        self.assertEqual(self.load(), {("AAA", "9"): LOW, ("KAAA", "9"): LOW})

    def test_an_airport_outside_the_united_states_has_no_position(self):
        self.assertNotIn(("CYQG", "9"), self.load())

    def test_a_row_with_an_empty_cell_has_no_position(self):
        self.assertNotIn(("KAAA", "27"), self.load())
        self.assertNotIn(("KAAA", "18"), self.load())


class TestBuildPositions(unittest.TestCase):
    def test_9_and_09_are_one_runway_keyed_without_the_leading_zero(self):
        off = north(LOW, 0.001)
        airports, counts = built([runway(off, ends="9/27", airport_ident="kaaa")], [runway(off)])
        self.assertEqual(airports, {"KAAA": {"9": list(LOW), "27": list(HIGH)}})
        self.assertEqual(counts["written"], 1)

    def test_a_runway_swapped_in_one_file_is_counted_once(self):
        airports, counts = built([runway()], [runway(HIGH, LOW, ends="27/09")])
        self.assertEqual(airports, {})
        self.assertEqual(counts["within_2_m"], 1)

    def test_both_ends_are_written_when_one_is_off_by_more_than_2_m(self):
        airports, counts = built([runway(north(LOW, 0.00003))])
        self.assertEqual(airports, {"KAAA": {"9": list(LOW), "27": list(HIGH)}})
        self.assertEqual(counts["written"], 1)

    def test_an_end_off_in_the_bundled_file_alone_counts(self):
        airports, _ = built([runway()], [runway(high=north(HIGH, 0.0001))])
        self.assertIn("KAAA", airports)

    def test_nothing_is_written_when_both_ends_are_within_2_m(self):
        airports, counts = built([runway(north(LOW, 0.00001), north(HIGH, -0.00001))])
        self.assertEqual(airports, {})
        self.assertEqual(counts["within_2_m"], 1)

    def test_nothing_is_written_when_the_faa_lacks_one_end(self):
        airports, counts = built([runway(north(LOW, 0.001))], faa={("KAAA", "9"): LOW})
        self.assertEqual(airports, {})
        self.assertEqual(counts["no_faa_position"], 1)

    def test_a_strip_with_one_ident_for_both_ends_is_left_out(self):
        pad = runway(north(LOW, 0.001), ends="H1/H1")
        airports, counts = built([pad], faa={("KAAA", "H1"): LOW})
        self.assertEqual(airports, {})
        self.assertEqual(counts["no_faa_position"], 1)

    def test_a_closed_runway_is_left_out(self):
        airports, counts = built([runway(north(LOW, 0.001), closed="1")])
        self.assertEqual(airports, {})
        self.assertEqual(sum(counts.values()), 0)

    def test_an_end_1000_m_short_or_long_on_the_line_is_the_same_runway(self):
        length = brp.metres(LOW, HIGH)
        for along in (1000.0, -1000.0, length + 1000.0):
            with self.subTest(along=along):
                _, counts = built([runway(at(along) if along < length else LOW, at(along) if along > length else HIGH)])
                self.assertEqual(counts["written"], 1)

    def test_swapped_ends_give_each_ident_its_own_position(self):
        far = north(LOW, 1800 / brp.METRES_PER_DEG_LAT)
        airports, _ = built([runway(far, LOW)], faa={("KAAA", "9"): LOW, ("KAAA", "27"): far})
        self.assertEqual(airports, {"KAAA": {"9": list(LOW), "27": [round(far[0], 7), far[1]]}})

    def test_an_end_250_m_across_or_2500_m_past_is_another_runway(self):
        length = brp.metres(LOW, HIGH)
        cases = {"across": runway(at(0, 250)), "before": runway(at(-2500)), "past": runway(high=at(length + 2500))}
        for name, row in cases.items():
            with self.subTest(name):
                airports, counts = built([row], [row])
                self.assertEqual(airports, {})
                self.assertEqual(counts["another_runway"], 1)

    def test_an_end_150_m_across_or_1900_m_past_is_the_same_runway(self):
        for row in (runway(at(0, 150)), runway(at(-1900))):
            _, counts = built([row])
            self.assertEqual(counts["written"], 1)

    def test_a_runway_refused_in_one_file_alone_is_written(self):
        airports, _ = built([runway(at(0, 250))], [runway(at(0, 20))])
        self.assertIn("KAAA", airports)

    def test_no_coordinates_at_all_is_written_when_the_faa_has_both_ends(self):
        airports, _ = built([runway(None, None)])
        self.assertIn("KAAA", airports)
        airports, _ = built([runway(None, None)], faa={("KAAA", "9"): LOW})
        self.assertEqual(airports, {})

    def test_an_end_without_coordinates_brings_both_ends_in(self):
        airports, _ = built([runway(low=None)])
        self.assertEqual(airports, {"KAAA": {"9": list(LOW), "27": list(HIGH)}})


class TestOutput(unittest.TestCase):
    def test_the_file_is_compact_lf_and_holds_7_decimals(self):
        faa = {("KAAA", "9"): (41.123456789, -87.9), ("KAAA", "27"): HIGH}
        airports, counts = built([runway(north((41.123456789, -87.9), 0.001))], faa=faa)
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "table.json"
            brp.write_table(output, brp.table_document(airports, counts, "2026-01-01T00:00:00Z"))
            raw = output.read_bytes()
        self.assertNotIn(b"\r", raw)
        self.assertIn(b'"airports":{"KAAA":{"27":[41.6,-87.8],"9":[41.1234568,-87.9]}}', raw)
        meta = {"version": 1, "generated": "2026-01-01T00:00:00Z", "sources": counts}
        self.assertEqual(json.loads(raw)["_meta"], meta)


if __name__ == "__main__":
    unittest.main()
