#!/usr/bin/env python3
"""Build the table of runway-end heights that the OurAirports runway file leaves empty.

The app reads the live OurAirports runway file, or the bundled one when offline. Both leave the
elevation of many runway ends empty; this script finds a height for each such end and writes them to
`src/renderer/public/runway-elevations.json`, which the app applies after parsing either file.

Sources, in order; an end that none of them answers is left out:
    1. nasr         FAA NASR runway end elevation (US)
    2. usgs         USGS Elevation Point Query Service at the end's coordinates (US)
    3. glo30        Copernicus DEM GLO-30, bilinear at the end's coordinates
    4. otherend     the height of the runway's other end
    5. ourairports  the airport's field elevation in OurAirports

usgs and glo30 read 0 where an end's point lies in the sea. Such a reading counts as no answer when
the other end or the field elevation is well above it; a reading near the field elevation is kept.

Heights are feet above mean sea level. Network answers are kept under --cache-dir, so a second run
asks only what failed before.

Run:
    uv run --no-project --python 3.12 --with rasterio,numpy \
        python scripts/shipping/data-generation/build-runway-elevations.py \
        --runways-live runways.csv --runways-bundled src-tauri/resources/runways.csv \
        --airports airports.csv --nasr-dir nasr --cache-dir .tmp/runway-elevations
"""

import argparse
import csv
import json
import math
import threading
import time
import urllib.request
from collections.abc import Callable, Iterable, Mapping
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path
from typing import NamedTuple

from data_common import encode_json

FEET_PER_METRE = 1 / 0.3048
WORKERS = 6
PROGRESS_EVERY = 100
USGS_ATTEMPTS = 4
# USGS answers a point outside its coverage with a large negative number.
LOWEST_GROUND_M = -500.0
# A terrain height below SEA_BELOW_FT is the sea when the airport is more than SEA_MARGIN_FT above it.
SEA_BELOW_FT = 1.0
SEA_MARGIN_FT = 50.0

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_OUTPUT = REPO_ROOT / "src" / "renderer" / "public" / "runway-elevations.json"

USGS_URL = "https://epqs.nationalmap.gov/v1/json?x={lon}&y={lat}&units=Meters&wkid=4326"
GLO30_URL = "https://copernicus-dem-30m.s3.amazonaws.com"
GDAL_OPTIONS = {
    "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR",
    "CPL_VSIL_CURL_ALLOWED_EXTENSIONS": ".tif",
    "GDAL_HTTP_TIMEOUT": "60",
    "GDAL_HTTP_MAX_RETRY": "3",
}


class End(NamedTuple):
    """A runway end without a height, named as the runway file names it, and the runway's other end."""

    airport: str
    end: str
    lat: float
    lon: float
    other: str
    other_ft: float | None


Ask = Callable[[End], float | None]


class Source(NamedTuple):
    """A source of heights: `ask` answers feet, or None when it has no height for the end.

    `terrain` marks a terrain model, whose answer can be the sea's surface.
    """

    name: str
    covers: Callable[[End], bool]
    ask: Ask
    terrain: bool


# =============================================================================
# Inputs
# =============================================================================


def read_rows(path: Path, encoding: str = "utf-8-sig") -> list[dict[str, str]]:
    with path.open(encoding=encoding, newline="") as handle:
        return list(csv.DictReader(handle))


def number(text: str | None) -> float | None:
    """The number in a CSV cell, or None for an empty cell; throws on other text."""
    return float(text) if text and text.strip() else None


def row_ends(row: Mapping[str, str]) -> list[End]:
    """The ends of one runway row that have no height; none for a closed or undrawable runway."""
    points = [(number(row[f"{side}_latitude_deg"]), number(row[f"{side}_longitude_deg"])) for side in ("le", "he")]
    if row["closed"].strip() == "1" or any(value is None for point in points for value in point):
        return []
    airport = row["airport_ident"].strip().upper()
    idents = [row[f"{side}_ident"].strip() for side in ("le", "he")]
    heights = [number(row[f"{side}_elevation_ft"]) for side in ("le", "he")]
    return [
        End(airport, idents[side], *points[side], idents[1 - side], heights[1 - side])
        for side in (0, 1)
        if idents[side] and heights[side] is None
    ]


def missing_ends(live: Iterable[Mapping[str, str]], bundled: Iterable[Mapping[str, str]]) -> list[End]:
    """The ends without a height in the live or in the bundled file, once each, live coordinates first."""
    found: dict[tuple[str, str], End] = {}
    for rows in (live, bundled):
        for row in rows:
            for end in row_ends(row):
                found.setdefault((end.airport, end.end), end)
    return [found[key] for key in sorted(found)]


def norm(ident: str) -> str:
    """An end ident without its leading zero, so that "9" and "09" are the same end."""
    return ident.lstrip("0")


def load_nasr(nasr_dir: Path) -> dict[tuple[str, str], float | None]:
    """NASR's runway end elevations in feet, by FAA or ICAO airport ident and normalised end ident."""
    icao = {row["ARPT_ID"]: row["ICAO_ID"] for row in read_rows(nasr_dir / "APT_BASE.csv", "latin-1")}
    heights = {}
    for row in read_rows(nasr_dir / "APT_RWY_END.csv", "latin-1"):
        for airport in {row["ARPT_ID"], icao.get(row["ARPT_ID"])} - {None, ""}:
            heights[(airport, norm(row["RWY_END_ID"]))] = number(row["RWY_END_ELEV"])
    return heights


# =============================================================================
# Network sources, in metres
# =============================================================================


def ask_usgs(end: End) -> float | None:
    """The USGS height at an end in metres, or None outside its coverage; throws when it cannot be asked."""
    url = USGS_URL.format(lat=end.lat, lon=end.lon)
    for attempt in range(1, USGS_ATTEMPTS + 1):
        try:
            with urllib.request.urlopen(url, timeout=60) as reply:
                value = json.load(reply)["value"]
            break
        except (OSError, ValueError, KeyError) as error:
            if attempt == USGS_ATTEMPTS:
                raise
            print(f"usgs {end.airport} {end.end}: attempt {attempt} failed: {error}", flush=True)
            time.sleep(2 * attempt)
    height = None if value is None else float(value)
    return height if height is not None and height > LOWEST_GROUND_M else None


def glo30_tile(lat: float, lon: float) -> str:
    """The name of the GLO-30 tile that holds a point."""
    south, west = math.floor(lat), math.floor(lon)
    northing = f"{'N' if south >= 0 else 'S'}{abs(south):02d}_00"
    easting = f"{'E' if west >= 0 else 'W'}{abs(west):03d}_00"
    return f"Copernicus_DSM_COG_10_{northing}_{easting}_DEM"


def load_glo30_tiles(cache_dir: Path) -> set[str]:
    """The names of the GLO-30 tiles that exist: open sea and a few withheld areas have none."""
    path = cache_dir / "glo30-tiles.txt"
    if not path.exists():
        with urllib.request.urlopen(f"{GLO30_URL}/tileList.txt", timeout=60) as reply:
            listing = reply.read()
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(listing)
    return set(path.read_text(encoding="utf-8").split())


def read_glo30(end: End) -> float:
    """The GLO-30 height at an end in metres, bilinear between its four nearest samples."""
    import rasterio
    from rasterio.windows import Window

    tile = glo30_tile(end.lat, end.lon)
    with rasterio.Env(**GDAL_OPTIONS), rasterio.open(f"/vsicurl/{GLO30_URL}/{tile}/{tile}.tif") as dataset:
        column, row = (~dataset.transform) * (end.lon, end.lat)
        x = min(max(column - 0.5, 0), dataset.width - 1.001)
        y = min(max(row - 0.5, 0), dataset.height - 1.001)
        left, top = int(x), int(y)
        (nw, ne), (sw, se) = dataset.read(1, window=Window(left, top, 2, 2)).tolist()
    fx, fy = x - left, y - top
    return (nw * (1 - fx) + ne * fx) * (1 - fy) + (sw * (1 - fx) + se * fx) * fy


def cached(ask: Ask, path: Path) -> Ask:
    """`ask` with each answer kept as a line of the file at `path`; an error is not kept."""
    path.parent.mkdir(parents=True, exist_ok=True)
    answers: dict[str, float | None] = {}
    if path.exists():
        answers = dict(json.loads(line) for line in path.read_text(encoding="utf-8").splitlines())
    lock = threading.Lock()

    def ask_once(end: End) -> float | None:
        key = f"{end.lat},{end.lon}"
        with lock:
            if key in answers:
                return answers[key]
        answer = ask(end)
        with lock:
            answers[key] = answer
            with path.open("a", encoding="utf-8", newline="\n") as handle:
                handle.write(json.dumps([key, answer]) + "\n")
        return answer

    return ask_once


# =============================================================================
# Resolution
# =============================================================================


def in_feet(ask_metres: Ask) -> Ask:
    def ask(end: End) -> float | None:
        metres = ask_metres(end)
        return None if metres is None else metres * FEET_PER_METRE

    return ask


def build_sources(airports: Mapping[str, Mapping[str, str]], nasr: Mapping, usgs: Ask, glo30: Ask) -> list[Source]:
    """The sources asked about an end itself, in order; `usgs` and `glo30` answer feet."""

    def in_us(end: End) -> bool:
        return airports.get(end.airport, {}).get("iso_country") == "US"

    def ask_nasr(end: End) -> float | None:
        airport = airports.get(end.airport, {})
        for code in (end.airport, airport.get("local_code"), airport.get("gps_code"), airport.get("icao_code")):
            if code and (code, norm(end.end)) in nasr:
                return nasr[(code, norm(end.end))]
        return None

    return [
        Source("nasr", in_us, ask_nasr, terrain=False),
        Source("usgs", in_us, usgs, terrain=True),
        Source("glo30", everywhere, glo30, terrain=True),
    ]


def everywhere(_end: End) -> bool:
    return True


def field_elevations(airports: Mapping[str, Mapping[str, str]]) -> Ask:
    """An airport's field elevation in OurAirports, in feet."""

    def ask(end: End) -> float | None:
        return number(airports.get(end.airport, {}).get("elevation_ft"))

    return ask


def ask_source(source: Source, ends: list[End]) -> tuple[dict[End, float], dict[str, int]]:
    """One source's heights for the ends, and how many it answered, had no height for or failed on."""
    heights: dict[End, float] = {}
    counts = {"heights": 0, "unanswered": 0, "failed": 0, "sea": 0}

    def attempt(end: End) -> float | None | Exception:
        try:
            height = source.ask(end)
            if height is not None and not math.isfinite(height):
                raise ValueError(f"not a height: {height}")
            return height
        except Exception as error:  # any failure sends this end to the next source; it is printed and counted
            return error

    with ThreadPoolExecutor(WORKERS) as pool:
        for done, (end, answer) in enumerate(zip(ends, pool.map(attempt, ends), strict=True), start=1):
            if isinstance(answer, Exception):
                counts["failed"] += 1
                print(f"{source.name} {end.airport} {end.end} failed: {type(answer).__name__}: {answer}", flush=True)
            elif answer is None:
                counts["unanswered"] += 1
            else:
                counts["heights"] += 1
                heights[end] = answer
            if done % PROGRESS_EVERY == 0:
                print(f"{source.name}: {done} of {len(ends)} ends", flush=True)
    return heights, counts


def is_sea(height: float, other: float | None, field: float | None) -> bool:
    """Whether a terrain height is the sea beside the airport, given the other end's height and the field elevation.

    A height near the field elevation is ground, whatever the other end's; a field elevation of 0 may
    stand for an unknown one, so it is no proof of that.
    """
    if height >= SEA_BELOW_FT or (field and abs(field - height) <= SEA_MARGIN_FT):
        return False
    return any(known is not None and known > height + SEA_MARGIN_FT for known in (other, field))


class Resolver:
    """Walks runway ends through the sources, sending a sea reading on to the next one."""

    def __init__(self, ends: Iterable[End], sources: Iterable[Source], field: Ask):
        # Ends of one GLO-30 tile follow each other, so that GDAL reuses the tile's header.
        self.ends = sorted(ends, key=lambda end: (math.floor(end.lat), math.floor(end.lon), end.airport, end.end))
        self.by_name = {(end.airport, end.end): end for end in self.ends}
        self.sources = list(sources)
        self.field = field
        self.heights: dict[End, float] = {}
        self.counts: dict[str, dict[str, int]] = {}

    def other_height(self, end: End) -> float | None:
        """The height of the runway's other end: the runway file's, else the one found for it."""
        if end.other_ft is not None:
            return end.other_ft
        other = self.by_name.get((end.airport, end.other))
        return None if other is None else self.heights.get(other)

    def ask(self, source: Source, ends: list[End]) -> None:
        found, counts = ask_source(source, [end for end in ends if source.covers(end)])
        self.heights |= found
        total = self.counts.setdefault(source.name, dict.fromkeys(counts, 0))
        for kind, count in counts.items():
            total[kind] += count

    def drop_sea(self, answered: dict[End, int]) -> dict[End, int]:
        """Takes the sea readings out of the heights; returns each such end with the source to ask next."""
        sea = [
            end
            for end, index in answered.items()
            if self.sources[index].terrain and is_sea(self.heights[end], self.other_height(end), self.field(end))
        ]
        for end in sea:
            counts = self.counts[self.sources[answered[end]].name]
            counts["heights"] -= 1
            counts["sea"] += 1
            print(f"{self.sources[answered[end]].name} {end.airport} {end.end}: sea reading {self.heights.pop(end):.1f} ft", flush=True)
        return {end: answered.pop(end) + 1 for end in sea}

    def run(self) -> None:
        answered: dict[End, int] = {}
        turn = dict.fromkeys(self.ends, 0)
        # An end answered late can show an earlier answer to be the sea, so this repeats until none is.
        while turn:
            for index, source in enumerate(self.sources):
                self.ask(source, [end for end, first in turn.items() if first <= index and end not in self.heights])
                answered |= {end: index for end in turn if end in self.heights and end not in answered}
            turn = self.drop_sea(answered)
        for source in (
            Source("otherend", everywhere, self.other_height, terrain=False),
            Source("ourairports", everywhere, self.field, terrain=False),
        ):
            self.ask(source, [end for end in self.ends if end not in self.heights])


def resolve_heights(
    ends: Iterable[End], sources: Iterable[Source], field: Ask
) -> tuple[dict[End, float], dict[str, dict[str, int]]]:
    """Each end's height in feet from the first source that has one, and the counts per source.

    Args:
        ends: The ends to find a height for.
        sources: The sources in the order they are asked; a later one gets only the ends still open.
        field: The airport's field elevation, asked last, after the height of the runway's other end.

    Returns:
        (heights, counts): an end without any height is absent from `heights`.
    """
    resolver = Resolver(ends, sources, field)
    resolver.run()
    return resolver.heights, resolver.counts


# =============================================================================
# Output
# =============================================================================


def table_document(heights: Mapping[End, float], counts: Mapping, generated: str) -> dict:
    """The table as the app reads it: feet with one decimal, by airport ident and end ident."""
    airports: dict[str, dict[str, float]] = {}
    for end, height in heights.items():
        airports.setdefault(end.airport, {})[end.end] = round(height, 1)
    return {"_meta": {"version": 1, "generated": generated, "sources": counts}, "airports": airports}


def write_table(output: Path, document: dict) -> None:
    output.write_bytes(encode_json(document) + b"\n")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Build the table of runway-end heights missing from OurAirports.")
    parser.add_argument("--runways-live", type=Path, required=True, help="today's OurAirports runways.csv")
    parser.add_argument("--runways-bundled", type=Path, required=True, help="the runways.csv shipped with the app")
    parser.add_argument("--airports", type=Path, required=True, help="OurAirports airports.csv")
    parser.add_argument("--nasr-dir", type=Path, required=True, help="folder with NASR APT_BASE.csv and APT_RWY_END.csv")
    parser.add_argument("--cache-dir", type=Path, required=True, help="folder that keeps the network answers")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="the table to write")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    airports = {row["ident"].upper(): row for row in read_rows(args.airports)}
    ends = missing_ends(read_rows(args.runways_live), read_rows(args.runways_bundled))
    print(f"{len(ends)} runway ends without a height at {len({end.airport for end in ends})} airports", flush=True)

    tiles = load_glo30_tiles(args.cache_dir)
    usgs = in_feet(cached(ask_usgs, args.cache_dir / "usgs.jsonl"))
    glo30_cached = in_feet(cached(read_glo30, args.cache_dir / "glo30.jsonl"))

    def glo30(end: End) -> float | None:
        return glo30_cached(end) if glo30_tile(end.lat, end.lon) in tiles else None

    sources = build_sources(airports, load_nasr(args.nasr_dir), usgs, glo30)
    heights, counts = resolve_heights(ends, sources, field_elevations(airports))
    for name, count in counts.items():
        print(f"{name}: {count}")
    print(f"without any height: {len(ends) - len(heights)}")

    write_table(args.output, table_document(heights, counts, datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")))
    print(f"Wrote {args.output} ({args.output.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
