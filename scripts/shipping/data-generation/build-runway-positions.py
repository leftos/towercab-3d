#!/usr/bin/env python3
"""Build the table of US runway ends that OurAirports places beside the real runway.

The app reads the live OurAirports runway file, or the bundled one when offline. Their positions are often
rounded, or wrong; this script writes the FAA's position of both ends of each runway that either file places
off it to `src/renderer/public/runway-positions.json`, which the app applies after parsing either file.

The FAA's position of an end is LAT_DECIMAL and LONG_DECIMAL of NASR's APT_RWY_END.csv: the end of the
pavement, not the displaced threshold.

A runway is written, with both its ends, when the FAA has a position for both and a runway file has an end
more than ON_POSITION_M from it or without coordinates. Idents are written without their leading zero.

A file's runway is the FAA's when each end it gives coordinates lies within ACROSS_LINE_M of the line through
the FAA's two ends, and no more than PAST_END_M past either end of it; the app applies the same rule. So an
extended, shortened or badly placed runway and one with swapped ends are corrected. Closed runways are left
out, and so is a runway that is another one in every file that gives it coordinates: its ident is reused.

Run:
    uv run --no-project --python 3.12 python scripts/shipping/data-generation/build-runway-positions.py \
        --runways-live runways.csv --runways-bundled src-tauri/resources/runways.csv --nasr-dir nasr
"""

import argparse
import math
from collections.abc import Iterable, Mapping
from datetime import UTC, datetime
from pathlib import Path
from typing import NamedTuple

from data_common import METRES_PER_DEG_LAT, METRES_PER_DEG_LON, encode_json, norm, number, read_rows

# An end no farther than this from the FAA's position needs no correction.
ON_POSITION_M = 2.0
# The same runway's ends lie no farther than this across from the line through the FAA's ends, and no farther
# past either of them along it.
ACROSS_LINE_M = 200.0
PAST_END_M = 2000.0

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_OUTPUT = REPO_ROOT / "src" / "renderer" / "public" / "runway-positions.json"

Point = tuple[float, float]
Points = tuple[Point | None, Point | None]


class Runway(NamedTuple):
    """A runway by its airport and its end idents without leading zeros."""

    airport: str
    low: str
    high: str


def load_faa_positions(nasr_dir: Path) -> dict[tuple[str, str], Point]:
    """NASR's runway end positions (lat, lon), by FAA or ICAO airport ident and normalised end ident.

    NASR also lists some airports abroad; only those of the United States and its territories are kept.
    """
    base = read_rows(nasr_dir / "APT_BASE.csv", "latin-1")
    icao = {row["ARPT_ID"]: row["ICAO_ID"] for row in base if row["COUNTRY_CODE"] == "US"}
    positions = {}
    for row in read_rows(nasr_dir / "APT_RWY_END.csv", "latin-1"):
        lat, lon = number(row["LAT_DECIMAL"]), number(row["LONG_DECIMAL"])
        if lat is None or lon is None or row["ARPT_ID"] not in icao:
            continue
        for airport in {row["ARPT_ID"], icao[row["ARPT_ID"]]} - {""}:
            positions[(airport, norm(row["RWY_END_ID"]))] = (lat, lon)
    return positions


def csv_point(row: Mapping[str, str], side: str) -> Point | None:
    """An end's position in a runway file row, or None when it lacks a coordinate."""
    lat, lon = number(row[f"{side}_latitude_deg"]), number(row[f"{side}_longitude_deg"])
    return None if lat is None or lon is None else (lat, lon)


def open_runways(files: Iterable[Iterable[Mapping[str, str]]]) -> dict[Runway, list[Points]]:
    """Each runway that is open in a file, with its two ends' positions in every file that has it open.

    A runway that one file has with its ends the other way round is the same runway.
    """
    found: dict[Runway, list[Points]] = {}
    for rows in files:
        for row in rows:
            if row["closed"].strip() == "1":
                continue
            airport = row["airport_ident"].strip().upper()
            runway = Runway(airport, norm(row["le_ident"].strip()), norm(row["he_ident"].strip()))
            points = (csv_point(row, "le"), csv_point(row, "he"))
            swapped = Runway(airport, runway.high, runway.low)
            if runway not in found and swapped in found:
                runway, points = swapped, points[::-1]
            found.setdefault(runway, []).append(points)
    return found


def offset(origin: Point, point: Point) -> tuple[float, float]:
    """How far east and north of a nearby origin a point lies, in metres."""
    east = (point[1] - origin[1]) * METRES_PER_DEG_LON * math.cos(math.radians(origin[0]))
    return east, (point[0] - origin[0]) * METRES_PER_DEG_LAT


def metres(a: Point, b: Point) -> float:
    """The distance between two nearby positions."""
    return math.hypot(*offset(a, b))


def is_along(point: Point, low: Point, high: Point) -> bool:
    """Whether a point lies along the line between two positions: near it across, and not far past either end."""
    line = offset(low, high)
    bearing = math.atan2(*line)
    east, north = offset(low, point)
    along = east * math.sin(bearing) + north * math.cos(bearing)
    across = abs(east * math.cos(bearing) - north * math.sin(bearing))
    return across <= ACROSS_LINE_M and -PAST_END_M <= along <= math.hypot(*line) + PAST_END_M


def faa_ends(runway: Runway, faa: Mapping[tuple[str, str], Point]) -> tuple[Point, Point] | None:
    """The FAA's positions of both ends, or None when it lacks one.

    A strip with one ident for both ends (a helipad) has one FAA position, which is not two ends.
    """
    if runway.low == runway.high:
        return None
    low, high = (faa.get((runway.airport, ident)) if ident else None for ident in (runway.low, runway.high))
    return None if low is None or high is None else (low, high)


def verdict(points: list[Points], faa: tuple[Point, Point]) -> str:
    """What the table does with a runway whose two ends the FAA has: "written" or why not."""
    given = [row for row in points if any(row)]
    same = [row for row in given if all(is_along(point, *faa) for point in row if point is not None)]
    if given and not same:
        return "another_runway"
    off = any(
        point is None or metres(point, truth) > ON_POSITION_M
        for row in points
        for point, truth in zip(row, faa, strict=True)
    )
    return "written" if off else "within_2_m"


def build_positions(
    live: Iterable[Mapping[str, str]], bundled: Iterable[Mapping[str, str]], faa: Mapping[tuple[str, str], Point]
) -> tuple[dict[str, dict[str, list[float]]], dict[str, int]]:
    """The corrected ends of both runway files.

    Args:
        live: The rows of today's runway file.
        bundled: The rows of the runway file shipped with the app.
        faa: The FAA's positions, as load_faa_positions gives them.

    Returns:
        (airports, counts): [lat, lon] by airport ident and end ident without its leading zero, and the
        runways per verdict.
    """
    airports: dict[str, dict[str, list[float]]] = {}
    counts = {"written": 0, "within_2_m": 0, "no_faa_position": 0, "another_runway": 0}
    for runway, points in open_runways((live, bundled)).items():
        truth = faa_ends(runway, faa)
        result = "no_faa_position" if truth is None else verdict(points, truth)
        counts[result] += 1
        if result != "written":
            continue
        ends = airports.setdefault(runway.airport, {})
        for ident, position in zip((runway.low, runway.high), truth, strict=True):
            ends[ident] = [round(value, 7) for value in position]
    return airports, counts


def table_document(airports: Mapping, counts: Mapping, generated: str) -> dict:
    """The table as the app reads it."""
    return {"_meta": {"version": 1, "generated": generated, "sources": counts}, "airports": airports}


def write_table(output: Path, document: dict) -> None:
    output.write_bytes(encode_json(document) + b"\n")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Build the table of US runway ends OurAirports places wrongly.")
    parser.add_argument("--runways-live", type=Path, required=True, help="today's OurAirports runways.csv")
    parser.add_argument("--runways-bundled", type=Path, required=True, help="the runways.csv shipped with the app")
    parser.add_argument("--nasr-dir", type=Path, required=True, help="folder with NASR APT_BASE.csv and APT_RWY_END.csv")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT, help="the table to write")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    airports, counts = build_positions(
        read_rows(args.runways_live), read_rows(args.runways_bundled), load_faa_positions(args.nasr_dir)
    )
    for name, count in counts.items():
        print(f"{name}: {count} runways")

    write_table(args.output, table_document(airports, counts, datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")))
    print(f"Wrote {args.output} ({len(airports)} airports, {args.output.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
