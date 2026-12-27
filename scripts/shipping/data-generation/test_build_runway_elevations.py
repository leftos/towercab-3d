"""Tests for build-runway-elevations.py over hand-built rows; no network and no geodata package.

Run:
    uv run --no-project --python 3.12 python -m unittest discover \
        -s scripts/shipping/data-generation -p "test_build_runway_elevations.py" -v
"""

import importlib.util
import json
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).parent / "build-runway-elevations.py"
_spec = importlib.util.spec_from_file_location("build_runway_elevations", SCRIPT)
bre = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bre)


def runway(ident: str, ends: str, heights: tuple[str, str] = ("", ""), **columns: str) -> dict[str, str]:
    """One OurAirports runway row: `ends` is "09/27", `heights` the text of its two elevation cells."""
    low, high = ends.split("/")
    row = {
        "airport_ident": ident,
        "closed": "0",
        "le_ident": low,
        "le_latitude_deg": "41.5",
        "le_longitude_deg": "-87.9",
        "le_elevation_ft": heights[0],
        "he_ident": high,
        "he_latitude_deg": "41.6",
        "he_longitude_deg": "-87.8",
        "he_elevation_ft": heights[1],
    }
    return row | columns


def end(ident: str = "KAAA", name: str = "09") -> "bre.End":
    return bre.End(ident, name, 41.5, -87.9, "27", None)


def always(_end: "bre.End") -> bool:
    return True


def unknown(_end: "bre.End") -> None:
    return None


def source(name: str, ask, covers=always, terrain: bool = False) -> "bre.Source":
    return bre.Source(name, covers, ask, terrain)


def tally(heights: int = 0, unanswered: int = 0, failed: int = 0, sea: int = 0) -> dict[str, int]:
    return {"heights": heights, "unanswered": unanswered, "failed": failed, "sea": sea}


def names(ends: list) -> list[tuple[str, str]]:
    return [(e.airport, e.end) for e in ends]


class TestMissingEnds(unittest.TestCase):
    def test_lists_an_end_without_a_height_in_the_live_or_in_the_bundled_file(self):
        live = [runway("KAAA", "09/27", ("", "652")), runway("KBBB", "18/36", ("10", "0"))]
        bundled = [runway("KAAA", "09/27", ("673", "")), runway("KBBB", "18/36", ("10", "0"))]
        self.assertEqual(names(bre.missing_ends(live, bundled)), [("KAAA", "09"), ("KAAA", "27")])

    def test_an_end_missing_in_both_files_is_listed_once_at_the_live_coordinates(self):
        live = [runway("kaaa", "09/27", ("", "652"))]
        bundled = [runway("KAAA", "09/27", ("", "652"), le_latitude_deg="1.0")]
        self.assertEqual(bre.missing_ends(live, bundled), [bre.End("KAAA", "09", 41.5, -87.9, "27", 652.0)])

    def test_closed_runways_and_runways_without_both_coordinates_are_skipped(self):
        rows = [
            runway("KAAA", "09/27", closed="1"),
            runway("KBBB", "09/27", le_latitude_deg=""),
            runway("KCCC", "09/27", he_longitude_deg=""),
            runway("KDDD", "09/27"),
        ]
        self.assertEqual(names(bre.missing_ends(rows, [])), [("KDDD", "09"), ("KDDD", "27")])

    def test_an_end_without_an_ident_is_skipped(self):
        self.assertEqual(names(bre.missing_ends([runway("KAAA", "H1/")], [])), [("KAAA", "H1")])


class TestResolve(unittest.TestCase):
    def test_the_first_source_that_answers_wins_and_later_ones_are_not_asked(self):
        asked = []

        def second(e):
            asked.append(e)
            return 2.0

        sources = [source("first", lambda e: 0.0), source("second", second)]
        heights, counts = bre.resolve_heights([end()], sources, unknown)
        self.assertEqual(heights, {end(): 0.0})
        self.assertEqual(asked, [])
        self.assertEqual(counts["first"], tally(heights=1))

    def test_none_and_an_error_fall_to_the_next_source_and_are_counted(self):
        def broken(_e):
            raise OSError("no route")

        sources = [
            source("empty", unknown),
            source("broken", broken),
            source("nan", lambda e: float("nan")),
            source("good", lambda e: 12.0),
        ]
        heights, counts = bre.resolve_heights([end()], sources, unknown)
        self.assertEqual(heights, {end(): 12.0})
        self.assertEqual(counts["empty"], tally(unanswered=1))
        self.assertEqual(counts["broken"], tally(failed=1))
        self.assertEqual(counts["nan"], tally(failed=1))
        self.assertEqual(counts["good"], tally(heights=1))

    def test_a_source_that_does_not_cover_an_end_is_not_asked(self):
        sources = [source("us", lambda e: 1.0, covers=lambda e: e.airport == "KAAA"), source("world", lambda e: 2.0)]
        heights, counts = bre.resolve_heights([end(), end("EGLL")], sources, unknown)
        self.assertEqual(heights, {end(): 1.0, end("EGLL"): 2.0})
        self.assertEqual(counts["us"], tally(heights=1))

    def test_an_end_with_no_source_is_left_out_of_the_table(self):
        sources = [source("only", lambda e: 673.26 if e.airport == "KAAA" else None)]
        heights, counts = bre.resolve_heights([end("KZZZ"), end("KAAA", "27"), end()], sources, unknown)
        document = bre.table_document(heights, counts, "2026-01-01T00:00:00Z")
        self.assertEqual(document["airports"], {"KAAA": {"09": 673.3, "27": 673.3}})
        self.assertEqual(document["_meta"]["sources"]["only"]["unanswered"], 1)


class TestSeaReadings(unittest.TestCase):
    """An elevation model reads 0 where a runway end's point lies in the sea."""

    def resolve(self, readings: tuple, field: float | None) -> tuple:
        """The heights of a runway 18/36 whose ends a model reads as `readings`, and the model's counts."""
        ends = [bre.End("KSEA", "18", 1.0, 2.0, "36", None), bre.End("KSEA", "36", 1.1, 2.0, "18", None)]
        by_end = dict(zip(ends, readings, strict=True))
        heights, counts = bre.resolve_heights(ends, [source("model", by_end.get, terrain=True)], lambda e: field)
        return tuple(heights.get(e) for e in ends), counts

    def test_a_coastal_runway_takes_its_other_ends_height_for_the_end_in_the_sea(self):
        heights, counts = self.resolve((416.4, 0.0), 400.0)
        self.assertEqual(heights, (416.4, 416.4))
        self.assertEqual(counts["model"], tally(heights=1, sea=1))
        self.assertEqual(counts["otherend"], tally(heights=1))

    def test_a_flat_runway_at_sea_level_keeps_its_zero(self):
        heights, counts = self.resolve((0.0, 6.0), 3.0)
        self.assertEqual(heights, (0.0, 6.0))
        self.assertEqual(counts["model"], tally(heights=2))

    def test_every_pair_of_readings_against_a_high_a_low_and_no_field_elevation(self):
        cases = {
            ((416.4, 0.0), None): (416.4, 416.4),
            ((416.4, 0.0), 0.0): (416.4, 416.4),
            ((416.4, None), 5.0): (416.4, 416.4),
            ((0.0, 0.0), 400.0): (400.0, 400.0),
            ((0.0, 0.0), 0.0): (0.0, 0.0),
            ((0.0, 0.0), None): (0.0, 0.0),
            ((0.0, None), 400.0): (400.0, 400.0),
            ((0.0, None), 0.0): (0.0, 0.0),
            ((0.0, None), None): (0.0, 0.0),
            ((None, None), 400.0): (400.0, 400.0),
            ((None, None), None): (None, None),
        }
        for (readings, field), expected in cases.items():
            with self.subTest(readings=readings, field=field):
                self.assertEqual(self.resolve(readings, field)[0], expected)

    def test_the_limits_are_below_1_ft_and_more_than_50_ft(self):
        self.assertEqual(self.resolve((0.0, 50.0), None)[0], (0.0, 50.0))
        self.assertEqual(self.resolve((0.0, 50.5), None)[0], (50.5, 50.5))
        self.assertEqual(self.resolve((1.0, 400.0), None)[0], (1.0, 400.0))
        self.assertEqual(self.resolve((-3.0, 400.0), None)[0], (400.0, 400.0))

    def test_a_low_reading_near_a_known_field_elevation_is_ground(self):
        self.assertEqual(self.resolve((39.3, -17.4), -20.0)[0], (39.3, -17.4))
        self.assertEqual(self.resolve((416.4, 0.0), 50.0)[0], (416.4, 0.0))
        self.assertEqual(self.resolve((416.4, 0.0), 50.5)[0], (416.4, 416.4))
        self.assertEqual(self.resolve((416.4, 0.0), 0.0)[0], (416.4, 416.4))

    def test_the_other_ends_height_in_the_runway_file_counts(self):
        sea = bre.End("KSEA", "36", 1.1, 2.0, "18", 416.0)
        heights, _ = bre.resolve_heights([sea], [source("model", lambda e: 0.0, terrain=True)], unknown)
        self.assertEqual(heights, {sea: 416.0})

    def test_a_sea_reading_goes_to_the_next_source_even_when_the_other_end_is_answered_later(self):
        low, high = bre.End("KSEA", "18", 1.0, 2.0, "36", None), bre.End("KSEA", "36", 1.1, 2.0, "18", None)
        sources = [
            source("first", {high: 0.0}.get, terrain=True),
            source("second", {low: 416.4, high: 410.0}.get, terrain=True),
        ]
        heights, counts = bre.resolve_heights([low, high], sources, unknown)
        self.assertEqual(heights, {low: 416.4, high: 410.0})
        self.assertEqual(counts["first"], tally(unanswered=1, sea=1))
        self.assertEqual(counts["second"], tally(heights=2))

    def test_a_surveyed_zero_is_never_a_sea_reading(self):
        surveyed = bre.End("KSEA", "36", 1.1, 2.0, "18", 416.0)
        heights, _ = bre.resolve_heights([surveyed], [source("survey", lambda e: 0.0)], lambda e: 400.0)
        self.assertEqual(heights, {surveyed: 0.0})


class TestSources(unittest.TestCase):
    AIRPORTS = {
        "KAAA": {"iso_country": "US", "elevation_ft": "0", "local_code": "AAA", "gps_code": "KAAA", "icao_code": ""},
        "EGAA": {"iso_country": "GB", "elevation_ft": "268", "local_code": "AAA", "gps_code": "", "icao_code": ""},
        "KNIL": {"iso_country": "US", "elevation_ft": "", "local_code": "", "gps_code": "", "icao_code": ""},
    }

    def sources(self, nasr: dict) -> dict:
        built = bre.build_sources(self.AIRPORTS, nasr, lambda e: 500.0, lambda e: 600.0)
        return {source.name: source for source in built}

    def test_the_order_is_nasr_usgs_glo30_other_end_field_elevation(self):
        self.assertEqual(list(self.sources({})), ["nasr", "usgs", "glo30"])
        self.assertEqual([n for n, s in self.sources({}).items() if s.terrain], ["usgs", "glo30"])
        _, counts = bre.resolve_heights([end()], self.sources({}).values(), unknown)
        self.assertEqual(list(counts), ["nasr", "usgs", "glo30", "otherend", "ourairports"])

    def test_nasr_and_usgs_are_asked_for_us_ends_only(self):
        sources = self.sources({})
        self.assertEqual([n for n, s in sources.items() if s.covers(end("EGAA"))], ["glo30"])
        self.assertEqual([n for n, s in sources.items() if s.covers(end())], ["nasr", "usgs", "glo30"])

    def test_the_field_elevation_keeps_a_zero_and_has_none_for_a_blank_or_unknown_airport(self):
        field = bre.field_elevations(self.AIRPORTS)
        self.assertEqual([field(end()), field(end("KNIL")), field(end("KZZZ"))], [0.0, None, None])

    def test_nasr_matches_9_and_09_and_the_key_written_is_the_files_own_ident(self):
        with tempfile.TemporaryDirectory() as tmp:
            nasr_dir = Path(tmp)
            (nasr_dir / "APT_BASE.csv").write_text('"ARPT_ID","ICAO_ID"\n"AAA","KAAA"\n', encoding="latin-1", newline="\n")
            (nasr_dir / "APT_RWY_END.csv").write_text(
                '"ARPT_ID","RWY_END_ID","RWY_END_ELEV"\n"AAA","09",673.3\n"AAA","1L",12\n"AAA","H1",\n',
                encoding="latin-1",
                newline="\n",
            )
            nasr = self.sources(bre.load_nasr(nasr_dir))["nasr"]
        ends = [end(name=name) for name in ("9", "09", "01L", "H1", "N")]
        self.assertEqual([nasr.ask(e) for e in ends], [673.3, 673.3, 12.0, None, None])
        heights, counts = bre.resolve_heights(ends[:1], [nasr], unknown)
        self.assertEqual(bre.table_document(heights, counts, "now")["airports"], {"KAAA": {"9": 673.3}})


class TestCache(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.path = Path(self._tmp.name) / "cache" / "usgs.jsonl"
        self.requests = []

    def tearDown(self):
        self._tmp.cleanup()

    def ask(self, e):
        self.requests.append(e)
        if e.airport == "KBAD":
            raise OSError("timed out")
        return None if e.airport == "KNIL" else 200.0

    def test_a_second_run_with_a_filled_cache_makes_no_request(self):
        ends = [end(), bre.End("KNIL", "09", 1.0, 2.0, "27", None)]
        first = [bre.cached(self.ask, self.path)(e) for e in ends]
        self.assertEqual(len(self.requests), 2)
        again = bre.cached(self.ask, self.path)
        self.assertEqual([again(e) for e in ends], first)
        self.assertEqual(first, [200.0, None])
        self.assertEqual(len(self.requests), 2)

    def test_a_failed_request_is_not_kept(self):
        bad = bre.End("KBAD", "09", 3.0, 4.0, "27", None)
        for _ in range(2):
            with self.assertRaises(OSError):
                bre.cached(self.ask, self.path)(bad)
        self.assertEqual(len(self.requests), 2)


class TestOutput(unittest.TestCase):
    def test_the_file_is_sorted_compact_and_lf(self):
        heights = {end("KBBB", "36"): 1.0, end("KBBB", "18"): 2.0, end("KAAA"): -3.04}
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "table.json"
            bre.write_table(output, bre.table_document(heights, {}, "2026-01-01T00:00:00Z"))
            raw = output.read_bytes()
        self.assertNotIn(b"\r", raw)
        self.assertIn(b'"airports":{"KAAA":{"09":-3.0},"KBBB":{"18":2.0,"36":1.0}}', raw)
        self.assertEqual(json.loads(raw)["_meta"], {"version": 1, "generated": "2026-01-01T00:00:00Z", "sources": {}})


if __name__ == "__main__":
    unittest.main()
