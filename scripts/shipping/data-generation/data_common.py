"""Helpers shared by the OSM data-generation scripts (extract-aerodromes.py, build-building-types.py)."""

import itertools
import json
import math
import os
import subprocess
import time
from collections.abc import Sequence
from pathlib import Path

# A ring's (lon, lat) points; and one area polygon as its outer ring with the holes inside it.
LatLonRing = list[tuple[float, float]]
AreaPolygon = tuple[LatLonRing, list[LatLonRing]]

# Metres per degree of latitude, and of longitude at the equator (an equirectangular scale).
METRES_PER_DEG_LAT = 110_540.0
METRES_PER_DEG_LON = 111_320.0


# =============================================================================
# Geometry
# =============================================================================


def ring_area(ring: list[tuple[float, float]]) -> float:
    """Approximate ring area in square metres (shoelace on an equirectangular projection)."""
    if len(ring) < 3:
        return 0.0
    mean_lat = sum(lat for _, lat in ring) / len(ring)
    x_scale = METRES_PER_DEG_LON * math.cos(math.radians(mean_lat))
    y_scale = METRES_PER_DEG_LAT
    twice = 0.0
    for (lon1, lat1), (lon2, lat2) in zip(ring, ring[1:] + ring[:1]):
        twice += (lon1 * x_scale) * (lat2 * y_scale) - (lon2 * x_scale) * (lat1 * y_scale)
    return abs(twice) / 2.0


def point_in_ring(lon: float, lat: float, ring: list) -> bool:
    """Ray-casting point-in-polygon test for one closed [lon, lat] ring."""
    inside = False
    for (x1, y1), (x2, y2) in itertools.pairwise(ring):
        if (y1 > lat) != (y2 > lat):
            x_cross = x1 + (lat - y1) * (x2 - x1) / (y2 - y1)
            if lon < x_cross:
                inside = not inside
    return inside


def point_in_boundary(lon: float, lat: float, boundary: dict) -> bool:
    """True when the point lies in a polygon's outer ring and in none of that polygon's holes."""
    for polygon in boundary["polygons"]:
        if point_in_ring(lon, lat, polygon["outer"]) and not any(point_in_ring(lon, lat, hole) for hole in polygon.get("holes", ())):
            return True
    return False


def valid_points(nodes) -> tuple[LatLonRing, int]:
    """The (lon, lat) of the nodes with a valid location, and how many locations were invalid."""
    points: LatLonRing = []
    invalid = 0
    for node in nodes:
        if node.location.valid():
            points.append((node.lon, node.lat))
        else:
            invalid += 1
    return points, invalid


def area_rings(area) -> tuple[list[AreaPolygon], int]:
    """An area's polygons and its invalid node locations.

    Args:
        area: An area assembled by pyosmium.

    Returns:
        (polygons, invalid): each outer ring with the inner rings inside it, each a (lon, lat)
        point list with the nodes whose location is invalid left out, and how many node locations
        were left out.
    """
    polygons: list[AreaPolygon] = []
    invalid = 0
    for outer in area.outer_rings():
        outer_points, dropped = valid_points(outer)
        invalid += dropped
        holes: list[LatLonRing] = []
        for inner in area.inner_rings(outer):
            hole_points, dropped = valid_points(inner)
            holes.append(hole_points)
            invalid += dropped
        polygons.append((outer_points, holes))
    return polygons, invalid


# =============================================================================
# Inputs and outputs
# =============================================================================


def load_towered_icaos(directory: Path) -> set[str]:
    """ICAO codes named by the tower position files (`<ICAO>.json`)."""
    icaos = {p.stem.upper() for p in directory.glob("*.json")}
    if not icaos:
        raise SystemExit(f"No tower position files in {directory}; expected <ICAO>.json files")
    return icaos


def planet_name(planet: Path) -> str:
    """The planet's name as the outputs record it: the file's stem without `.osm` (planet-261123)."""
    return planet.stem.removesuffix(".osm")


def run_filter(osmium_exe: Path, planet: Path, expression: str | Sequence[str], output: Path, force: bool) -> None:
    """Run `osmium tags-filter` unless its output is already newer than the planet.

    The filter writes to `<output name>.partial` and that file is moved onto `output` only after
    osmium exits 0, so an interrupted run never leaves a truncated extract for the next run to reuse.

    Args:
        osmium_exe: The osmium-tool executable.
        planet: The planet .osm.pbf to filter.
        expression: The tags-filter expression, e.g. "nwr/aeroway=aerodrome", or several of them.
        output: The extract path, replaced only when the filter succeeds.
        force: Filter even when `output` is newer than `planet`.
    """
    if not force and output.exists() and output.stat().st_mtime > planet.stat().st_mtime:
        print(f"Skipping {output.name}: newer than the planet (use --force to rebuild)")
        return
    expressions = [expression] if isinstance(expression, str) else list(expression)
    partial = output.with_name(output.name + ".partial")
    print(f"Filtering {' '.join(expressions)} -> {output}")
    start = time.time()
    # `-f pbf` because the .partial name has no suffix osmium could infer the output format from.
    command = [str(osmium_exe), "tags-filter", str(planet), *expressions, "-f", "pbf", "-o", str(partial), "--overwrite"]
    result = subprocess.run(command, check=False)
    if result.returncode != 0:
        partial.unlink(missing_ok=True)
        raise subprocess.CalledProcessError(result.returncode, command)
    os.replace(partial, output)
    print(f"  done in {time.time() - start:.0f} s, {output.stat().st_size:,} bytes")


def encode_json(document: dict) -> bytes:
    """Encode a document as compact, sort-keyed UTF-8 JSON.

    Args:
        document: The JSON-serialisable document.

    Returns:
        The UTF-8 bytes, with no indentation and no trailing newline.
    """
    return json.dumps(document, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
