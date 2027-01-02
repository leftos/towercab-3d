#!/usr/bin/env python3
"""
Cut the lakes and rivers around every towered airport from the OSM planet

For every towered airport (an ICAO with a file in src-tauri/resources/tower-positions/), this script
writes the water areas within 60 km of the tower, thinned with distance: each body of water takes the
size limit and the shore tolerance of the nearest band (BANDS) it reaches into, so that no shore
changes at a band's edge. Water that is there only part of the year, treatment ponds, basins and
swimming pools are left out. The sea is not in the files, as OSM maps it by its coastline.

Pipeline:
    - osmium tags-filter on the planet (reused when newer than the planet), then one extract per airport;
    - per airport, pyosmium reads the extract with areas and shapely unites, thins and cuts them;
    - index.json is removed, then one file per airport and a new index.json are written. An airport that
      fails is named and keeps its earlier file, which the new index leaves out; the run goes on and ends
      with exit status 1. An open water area that yields no polygon is named, and does not fail the airport.

Outputs (ODbL 1.0, derived from OpenStreetMap):
    <out>/water-<ICAO>.json.gz    {"v", "icao", "source", "licence", "origin": [lon, lat], "polygons": [[outer, hole, ...], ...]}
                                  in 1e-5 degrees; a ring is [dx0, dy0, dx1, dy1, ...], unclosed, its first
                                  point counted from the origin and each later one from the point before
    <out>/index.json              the size and SHA-256 of every airport file in the folder

Usage:
    uv run --no-project --python 3.12 --with osmium --with shapely python \
        scripts/shipping/data-generation/build-water.py [--airports ICAO,ICAO] [--planet PBF] [--work DIR] [--out DIR] [--jobs N]

Options:
    --airports    Cut only these airports (default: every towered airport)
    --planet      Path to the OSM planet .osm.pbf; its name is recorded as the files' source
    --work        Folder for the filtered planet and the extracts, in a folder per planet (created if missing)
    --out         Folder for the outputs (default: "out" in the work folder)
    --jobs        Airports cut at the same time, each in a process of its own (default: 8); 1 uses no other process
"""

import argparse
import gzip
import hashlib
import math
import os
import sys
import time
import traceback
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from concurrent.futures.process import BrokenProcessPool
from dataclasses import dataclass
from pathlib import Path
from queue import SimpleQueue

import osmium
import shapely
from data_common import (
    METRES_PER_DEG_LAT,
    METRES_PER_DEG_LON,
    LatLonRing,
    area_rings,
    cut_extracts,
    encode_json,
    load_tower_positions,
    load_towered_icaos,
    planet_name,
    run_filter,
)
from shapely.geometry import Point, Polygon
from shapely.geometry.base import BaseGeometry

# =============================================================================
# Configuration
# =============================================================================

SCRIPT_DIR = Path(__file__).parent
PROJECT_ROOT = SCRIPT_DIR.parent.parent.parent  # scripts/shipping/data-generation -> project root
TOWER_POSITIONS_DIR = PROJECT_ROOT / "src-tauri" / "resources" / "tower-positions"

DEFAULT_PLANET = Path("H:/osm/planet/planet-261123.osm.pbf")
DEFAULT_WORK = Path("H:/osm/work/water")
OSMIUM = Path("H:/osm/tools/osmium/Library/bin/osmium.exe")

DEFAULT_JOBS = 8
# Airports per osmium pass: its smart strategy holds its ID sets for every extract of a pass, and with this water
# 25 airports took 27 GB of memory and 2 took 7.6 GB.
EXTRACT_BATCH = 2

FILE_VERSION = 1
LICENCE = "ODbL 1.0"
INDEX_NAME = "index.json"

FILTER_EXPRESSIONS = ("nwr/natural=water", "nwr/waterway=riverbank")
# The natural=water kinds that are works rather than lakes.
LEFT_OUT_WATER = frozenset({"wastewater", "basin", "swimming_pool"})

# The files' coordinate unit: 1e-5 degrees, about 1.1 m.
UNITS_PER_DEG = 100_000


@dataclass(frozen=True)
class Band:
    """A ring of distances from the tower: its outer edge, the smallest water kept and the shore's tolerance."""

    reach_m: float
    min_area_m2: float
    tolerance_m: float


# Nearest first; the last one's reach is the files' extent.
BANDS = (Band(10_000.0, 10_000.0, 5.0), Band(30_000.0, 100_000.0, 15.0), Band(60_000.0, 1_000_000.0, 40.0))
EXTENT_M = BANDS[-1].reach_m
# An island stays a hole when it is at least this share of the band's smallest water.
ISLAND_SHARE = 0.1


# =============================================================================
# Geometry
# =============================================================================


@dataclass(frozen=True)
class Frame:
    """Metres east and north of an airport's origin, on an equirectangular projection at its latitude."""

    # The origin in the files' coordinate unit.
    lon_units: int
    lat_units: int

    @classmethod
    def around(cls, tower: tuple[float, float]) -> "Frame":
        """The frame whose origin is a tower's (lon, lat), rounded to the files' unit."""
        return cls(round(tower[0] * UNITS_PER_DEG), round(tower[1] * UNITS_PER_DEG))

    @property
    def metres_per_deg(self) -> tuple[float, float]:
        """The metres in a degree of longitude and in one of latitude."""
        return METRES_PER_DEG_LON * math.cos(math.radians(self.lat_units / UNITS_PER_DEG)), METRES_PER_DEG_LAT

    def to_metres(self, ring: LatLonRing) -> list[tuple[float, float]]:
        """A ring's (lon, lat) points in metres, the longitudes taken the short way round the globe."""
        x_scale, y_scale = self.metres_per_deg
        lon0, lat0 = self.lon_units / UNITS_PER_DEG, self.lat_units / UNITS_PER_DEG
        return [(((lon - lon0 + 180.0) % 360.0 - 180.0) * x_scale, (lat - lat0) * y_scale) for lon, lat in ring]

    def to_units(self, shape: Polygon) -> list[Polygon]:
        """A shape in metres as valid polygons on whole coordinate units from the origin: several where it falls apart, none where it vanishes."""
        x_scale, y_scale = self.metres_per_deg
        scaled = shapely.transform(shape, lambda xy: xy * (UNITS_PER_DEG / x_scale, UNITS_PER_DEG / y_scale))
        return polygon_parts(shapely.set_precision(scaled, grid_size=1.0, mode="valid_output"))

    def to_deltas(self, points: list[tuple[int, int]]) -> list[int]:
        """A closed ring of whole units as the files' flat list of differences, without its closing point."""
        points = points[:-1]
        before = [(0, 0), *points[:-1]]
        return [value for (x0, y0), (x, y) in zip(before, points, strict=True) for value in (x - x0, y - y0)]

    def bbox(self) -> tuple[float, float, float, float]:
        """The (west, south, east, north) degrees of the extent; the whole band of latitudes when it crosses the antimeridian."""
        x_scale, y_scale = self.metres_per_deg
        lon0, lat0 = self.lon_units / UNITS_PER_DEG, self.lat_units / UNITS_PER_DEG
        west, east = lon0 - EXTENT_M / x_scale, lon0 + EXTENT_M / x_scale
        if west < -180.0 or east > 180.0:
            west, east = -180.0, 180.0
        return west, lat0 - EXTENT_M / y_scale, east, lat0 + EXTENT_M / y_scale


def polygon_parts(geometry: BaseGeometry) -> list[Polygon]:
    """A geometry's polygons, made valid, without any lines or points among its parts."""
    # Taken apart twice, since a repaired shape can be a collection that holds a multipolygon.
    parts = shapely.get_parts(shapely.get_parts(shapely.make_valid(geometry)))
    return [part for part in parts if isinstance(part, Polygon) and not part.is_empty]


# =============================================================================
# Water shapes
# =============================================================================


def is_open_water(tags) -> bool:
    """Whether an area's tags name a lake or river that holds water all year."""
    if tags.get("natural") == "water":
        if tags.get("water") in LEFT_OUT_WATER:
            return False
    elif tags.get("waterway") != "riverbank":
        return False
    return tags.get("intermittent") != "yes" and tags.get("seasonal") != "yes"


@dataclass(frozen=True)
class WaterArea:
    """An open water area of an extract, made from a closed way or from a relation."""

    from_way: bool
    osm_id: int
    name: str | None
    polygons: list[Polygon]

    @property
    def label(self) -> str:
        """The OSM object behind the area, with its name when it has one."""
        label = f"{'way' if self.from_way else 'relation'} {self.osm_id}"
        return f"{label} ({self.name})" if self.name else label


def area_polygons(area, frame: Frame, path: Path) -> list[Polygon]:
    """The polygons of an area with their islands, in the frame's metres; a node without a location raises ValueError."""
    rings, invalid = area_rings(area)
    if invalid:
        raise ValueError(f"{invalid} nodes of area {area.id} have no location in {path}")
    polygons: list[Polygon] = []
    for outer, holes in rings:
        polygons += polygon_parts(Polygon(frame.to_metres(outer), [frame.to_metres(hole) for hole in holes]))
    return polygons


def outer_ways(relation) -> list[int]:
    """The ids of a multipolygon relation's outer member ways, which often carry no role; none for any other relation."""
    if relation.tags.get("type") != "multipolygon":
        return []
    return [member.ref for member in relation.members if member.type == "w" and member.role != "inner"]


def read_water(path: Path, frame: Frame) -> tuple[list[Polygon], list[str]]:
    """Read the open water areas of an OSM file.

    A way that is an outer member of a relation read as open water is left to the relation, which has the islands.

    Args:
        path: The airport's extract.
        frame: The airport's frame.

    Returns:
        (polygons, broken): the areas' polygons with their islands, in the frame's metres, and a label for
        each open water area that yields no polygon.

    Raises:
        ValueError: A shore has nodes without a location, so the extract is incomplete.
    """
    areas: list[WaterArea] = []
    members: dict[int, list[int]] = {}
    for obj in osmium.FileProcessor(str(path)).with_areas():
        if obj.is_relation():
            members[obj.id] = outer_ways(obj)
        elif obj.is_area() and is_open_water(obj.tags):
            areas.append(WaterArea(obj.from_way(), obj.orig_id(), obj.tags.get("name"), area_polygons(obj, frame, path)))
    covered = {way for area in areas if not area.from_way and area.polygons for way in members[area.osm_id]}
    kept = [area for area in areas if not (area.from_way and area.osm_id in covered)]
    return [polygon for area in kept for polygon in area.polygons], [area.label for area in kept if not area.polygons]


def thin_water(water: list[Polygon]) -> list[Polygon]:
    """Unite touching areas, drop what is too small for its distance, smooth the shores and cut at the extent.

    Args:
        water: The water areas in metres from the tower.

    Returns:
        The shapes within EXTENT_M of the tower.
    """
    tower = Point(0.0, 0.0)
    extent = tower.buffer(EXTENT_M, quad_segs=64)
    shapes: list[Polygon] = []
    for body in polygon_parts(shapely.union_all(water)):
        distance = body.distance(tower)
        band = next((band for band in BANDS if distance < band.reach_m), None)
        if band is None or body.area < band.min_area_m2:
            continue
        islands = [ring for ring in body.interiors if Polygon(ring).area >= ISLAND_SHARE * band.min_area_m2]
        # Smoothed before the cut, so that the cut's own edge stays on the circle.
        smoothed = shapely.make_valid(Polygon(body.exterior, islands).simplify(band.tolerance_m))
        shapes += polygon_parts(smoothed.intersection(extent))
    return shapes


def encode_shapes(shapes: list[Polygon], frame: Frame) -> list[list[list[int]]]:
    """The shapes as the files' polygons, in an order that depends only on the shapes themselves."""
    polygons = []
    for shape in (part for whole in shapes for part in frame.to_units(whole)):
        normal = shape.normalize()
        rings = (normal.exterior, *normal.interiors)
        polygons.append([frame.to_deltas([(int(x), int(y)) for x, y in ring.coords]) for ring in rings])
    return sorted(polygons)


def water_document(icao: str, extract: Path, tower: tuple[float, float], source: str) -> tuple[dict, list[str]]:
    """Build one airport's file.

    Args:
        icao: The airport's ICAO code.
        extract: The OSM file holding the water within the airport's bounding box.
        tower: The tower position as (lon, lat).
        source: The planet's name.

    Returns:
        (document, broken): the JSON document described at the top of this script, and the labels of
        the open water areas that yield no polygon.
    """
    frame = Frame.around(tower)
    water, broken = read_water(extract, frame)
    document = {
        "v": FILE_VERSION,
        "icao": icao,
        "source": source,
        "licence": LICENCE,
        "origin": [frame.lon_units, frame.lat_units],
        "polygons": encode_shapes(thin_water(water), frame),
    }
    return document, broken


# =============================================================================
# Outputs
# =============================================================================


def airport_file(out: Path, icao: str) -> Path:
    """The path of an airport's water file."""
    return out / f"water-{icao}.json.gz"


def write_whole(path: Path, data: bytes) -> None:
    """Write a file through a .partial beside it, so that a failed write leaves the earlier file or none."""
    partial = path.with_name(path.name + ".partial")
    try:
        partial.write_bytes(data)
        os.replace(partial, path)
    finally:
        partial.unlink(missing_ok=True)


def write_airport(icao: str, extract: Path, tower: tuple[float, float], source: str, out: Path) -> bool:
    """Write one airport's file and its progress line; whether it was written, its error printed when not."""
    start = time.time()
    path = airport_file(out, icao)
    try:
        document, broken = water_document(icao, extract, tower, source)
        write_whole(path, gzip.compress(encode_json(document), mtime=0))
    except Exception:
        # One write, so that the errors of two processes do not mix.
        print(f"Error: {icao} failed\n{traceback.format_exc()}", end="", file=sys.stderr, flush=True)
        return False
    points = sum(len(ring) // 2 for polygon in document["polygons"] for ring in polygon)
    counts = f"{len(document['polygons'])} shapes, {points:,} points, {path.stat().st_size:,} bytes"
    if broken:
        print(f"Warning: {icao} has open water without a polygon: {', '.join(broken)}", file=sys.stderr)
        counts += f", {len(broken)} broken"
    print(f"{icao}: {counts}, {time.time() - start:.1f} s", flush=True)
    return True


def write_in_processes(tasks: list[tuple], jobs: int) -> list[bool]:
    """Run `write_airport` over its argument lists in `jobs` processes at a time.

    Each worker is a pool of one process, so that a process that dies names its airport and only its worker is replaced.

    Returns:
        Whether each airport's file was written, in the order of the tasks.
    """
    workers: SimpleQueue[ProcessPoolExecutor] = SimpleQueue()
    for _ in range(jobs):
        workers.put(ProcessPoolExecutor(1))

    def write(task: tuple) -> bool:
        worker = workers.get()
        try:
            return worker.submit(write_airport, *task).result()
        except BrokenProcessPool as error:
            print(f"Error: {task[0]} failed: {error}", file=sys.stderr, flush=True)
            worker.shutdown()
            worker = ProcessPoolExecutor(1)
            return False
        finally:
            workers.put(worker)

    try:
        with ThreadPoolExecutor(jobs) as threads:
            return list(threads.map(write, tasks))
    finally:
        while not workers.empty():
            workers.get().shutdown()


def write_airports(
    extracts: dict[str, Path], towers: dict[str, tuple[float, float]], source: str, out: Path, jobs: int
) -> list[str]:
    """Write each airport's file, going on past an airport that fails.

    Args:
        extracts: ICAO -> the airport's extract.
        towers: ICAO -> the tower position as (lon, lat).
        source: The planet's name.
        out: The output folder.
        jobs: How many airports to cut at the same time; 1 cuts them in this process.

    Returns:
        The ICAOs of the airports that failed; their earlier files are left as they were.
    """
    # Removed first, so that an interrupted run leaves no index with the hashes of replaced files.
    (out / INDEX_NAME).unlink(missing_ok=True)
    tasks = [(icao, extract, towers[icao], source, out) for icao, extract in sorted(extracts.items())]
    jobs = min(jobs, len(tasks))
    written = [write_airport(*task) for task in tasks] if jobs <= 1 else write_in_processes(tasks, jobs)
    return [task[0] for task, done in zip(tasks, written, strict=True) if not done]


def write_index(out: Path, failed: list[str]) -> None:
    """Write index.json over every airport file in the folder, those of earlier runs included.

    Args:
        out: The output folder.
        failed: The airports that failed in this run, left out although an earlier file of theirs is there.
    """
    airports = []
    for path in sorted(out.glob(airport_file(out, "*").name)):
        icao = path.name.removeprefix("water-").removesuffix(".json.gz")
        if icao in failed:
            continue
        data = path.read_bytes()
        airports.append({"icao": icao, "size": len(data), "sha256": hashlib.sha256(data).hexdigest()})
    write_whole(out / INDEX_NAME, encode_json({"v": FILE_VERSION, "airports": airports}) + b"\n")
    print(f"{out / INDEX_NAME}: {len(airports)} airports, {sum(entry['size'] for entry in airports):,} bytes")


# =============================================================================
# Pipeline
# =============================================================================


def choose_airports(wanted: str | None) -> set[str]:
    """The airports to cut.

    Args:
        wanted: The --airports value, comma-separated ICAO codes, or None for every towered airport.

    Returns:
        The ICAO codes.

    Raises:
        SystemExit: A wanted airport has no tower position file.
    """
    towered = load_towered_icaos(TOWER_POSITIONS_DIR)
    if wanted is None:
        return towered
    icaos = {icao.strip().upper() for icao in wanted.split(",")}
    unknown = sorted(icaos - towered)
    if unknown:
        raise SystemExit(f"No tower position file for {', '.join(map(repr, unknown))} in {TOWER_POSITIONS_DIR}")
    return icaos


def job_count(text: str) -> int:
    """The --jobs value, refused under 1."""
    jobs = int(text)
    if jobs < 1:
        raise argparse.ArgumentTypeError("at least 1 job is needed")
    return jobs


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Cut the lakes and rivers around every towered airport from OSM")
    parser.add_argument("--airports", help="Comma-separated ICAO codes to cut (default: every towered airport)")
    parser.add_argument("--planet", type=Path, default=DEFAULT_PLANET, help="OSM planet .osm.pbf")
    parser.add_argument("--work", type=Path, default=DEFAULT_WORK, help="Folder for the filtered planet and the extracts")
    parser.add_argument("--out", type=Path, help='Folder for the outputs (default: "out" in the work folder)')
    parser.add_argument("--jobs", type=job_count, default=DEFAULT_JOBS, help="Airports cut at the same time (default: 8)")
    return parser.parse_args()


def main() -> int:
    """Filter the planet, extract each airport and write the water files.

    Returns:
        The process exit status: 0 on success, 1 when the planet or the osmium executable is missing or an airport failed.
    """
    args = _parse_args()
    for label, path in (("planet", args.planet), ("osmium", OSMIUM)):
        if not path.is_file():
            print(f"Error: {label} not found at {path}", file=sys.stderr)
            return 1
    icaos = choose_airports(args.airports)
    towers = load_tower_positions(TOWER_POSITIONS_DIR, icaos)
    source = planet_name(args.planet)

    # A folder per planet, since a filtered planet is reused by its age alone.
    work = args.work / source
    work.mkdir(parents=True, exist_ok=True)
    filtered = work / "water.osm.pbf"
    run_filter(OSMIUM, args.planet, FILTER_EXPRESSIONS, filtered, False)
    bboxes = {icao: Frame.around(towers[icao]).bbox() for icao in icaos}
    extracts = cut_extracts(OSMIUM, filtered, bboxes, work, False, batch=EXTRACT_BATCH)

    out = args.out or args.work / "out"
    out.mkdir(parents=True, exist_ok=True)
    failed = write_airports(extracts, towers, source, out, args.jobs)
    write_index(out, failed)
    if failed:
        print(f"Error: {len(failed)} of {len(icaos)} airports failed: {' '.join(failed)}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
