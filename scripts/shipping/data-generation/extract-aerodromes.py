#!/usr/bin/env python3
"""
Extract the aerodrome boundaries of towered airports from the OSM planet

Writes the OSM aerodrome boundary of every towered airport (an ICAO with a file in
src-tauri/resources/tower-positions/).

Output:
    src-tauri/resources/aerodromes.json.gz    (gzip compressed)

Usage:
    uv run --no-project --python 3.12 --with osmium python \
        scripts/shipping/data-generation/extract-aerodromes.py [--force] [--planet PBF] [--osmium EXE] [--work DIR]

Options:
    --force       Re-run the osmium filter even if its output is newer than the planet
    --planet      Path to the OSM planet .osm.pbf
    --osmium      Path to osmium.exe (osmium-tool)
    --work        Folder for the filtered extract (created if missing)
"""

import argparse
import gzip
import re
import sys
import time
from pathlib import Path

import osmium

from data_common import AreaPolygon, LatLonRing, area_rings, encode_json, load_towered_icaos, planet_name, ring_area, run_filter

# Coordinate precision (6 decimals = ~10cm accuracy, sufficient for our needs)
COORD_PRECISION = 6

# =============================================================================
# Configuration
# =============================================================================

SCRIPT_DIR = Path(__file__).parent
PROJECT_ROOT = SCRIPT_DIR.parent.parent.parent  # scripts/shipping/data-generation -> project root
AERODROMES_FILE = PROJECT_ROOT / "src-tauri" / "resources" / "aerodromes.json.gz"
TOWER_POSITIONS_DIR = PROJECT_ROOT / "src-tauri" / "resources" / "tower-positions"

DEFAULT_PLANET = Path("H:/osm/planet/planet-261123.osm.pbf")
DEFAULT_OSMIUM = Path("H:/osm/tools/osmium/Library/bin/osmium.exe")
DEFAULT_WORK = Path("H:/osm/work/building-types")

GENERATOR = "scripts/shipping/data-generation/extract-aerodromes.py"
LICENCE = "ODbL 1.0, © OpenStreetMap contributors"


def build_meta(planet: Path) -> dict[str, str]:
    """The output's _meta block, naming the planet the boundaries come from.

    Args:
        planet: The planet .osm.pbf, named planet-<yymmdd>.osm.pbf.

    Returns:
        source, licence and generator; the source carries the planet's date when its name has one.
    """
    name = planet_name(planet)
    match = re.fullmatch(r"planet-(\d\d)(\d\d)(\d\d)", name)
    date = f" 20{match[1]}-{match[2]}-{match[3]}" if match else ""
    return {"source": f"OpenStreetMap planet{date} ({name})", "licence": LICENCE, "generator": GENERATOR}


# =============================================================================
# Aerodrome boundaries
# =============================================================================


def round_ring(ring: list[tuple[float, float]]) -> list[list[float]]:
    """Round a ring's [lon, lat] points to COORD_PRECISION and make sure it is closed."""
    rounded = [[round(lon, COORD_PRECISION), round(lat, COORD_PRECISION)] for lon, lat in ring]
    if rounded and rounded[0] != rounded[-1]:
        rounded.append(list(rounded[0]))
    return rounded


def _polygon_json(outer: LatLonRing, holes: list[LatLonRing]) -> dict:
    """One boundary polygon as JSON: the rounded outer ring, and the holes only when it has any."""
    polygon = {"outer": round_ring(outer)}
    if holes:
        polygon["holes"] = [round_ring(hole) for hole in holes]
    return polygon


def _area_icao_keys(tags) -> tuple[str | None, str | None]:
    icao = tags.get("icao")
    ref_icao = tags.get("ref:icao")
    return (icao.strip().upper() if icao else None, ref_icao.strip().upper() if ref_icao else None)


def read_aerodromes(path: Path, icaos: set[str]) -> tuple[dict[str, dict], list[str], int]:
    """Read the aeroway=aerodrome areas of an OSM file and pick one boundary per ICAO in `icaos`.

    An area whose `icao` tag equals the ICAO wins over one whose `ref:icao` does; among several
    matches of the winning kind the largest area wins.

    Args:
        path: The OSM file holding the aeroway=aerodrome areas.
        icaos: The ICAO codes to find a boundary for.

    Returns:
        (boundaries, duplicates, dropped): ICAO -> {"polygons": [{"outer": ring, "holes"?: [ring]}]},
        each polygon's outer ring with its own holes, rings as closed, rounded [lon, lat] lists; the
        sorted ICAOs that had several matches of the winning kind; and how many node locations were
        dropped from the rings as invalid.
    """
    by_icao: dict[str, list[tuple[float, int, list[AreaPolygon]]]] = {}
    by_ref: dict[str, list[tuple[float, int, list[AreaPolygon]]]] = {}
    dropped = 0
    for obj in osmium.FileProcessor(str(path)).with_areas():
        if not obj.is_area() or obj.tags.get("aeroway") != "aerodrome":
            continue
        icao, ref_icao = _area_icao_keys(obj.tags)
        if icao not in icaos and ref_icao not in icaos:
            continue
        polygons, invalid = area_rings(obj)
        dropped += invalid
        size = sum(ring_area(outer) for outer, _ in polygons) - sum(ring_area(hole) for _, holes in polygons for hole in holes)
        candidate = (size, obj.id, polygons)
        if icao in icaos:
            by_icao.setdefault(icao, []).append(candidate)
        if ref_icao in icaos:
            by_ref.setdefault(ref_icao, []).append(candidate)

    boundaries: dict[str, dict] = {}
    duplicates: list[str] = []
    for icao in sorted(set(by_icao) | set(by_ref)):
        candidates = by_icao.get(icao) or by_ref[icao]
        if len(candidates) > 1:
            duplicates.append(icao)
        # Largest area first; equal areas fall back to the lower area id so the choice is stable.
        _, _, polygons = max(candidates, key=lambda c: (c[0], -c[1]))
        boundaries[icao] = {"polygons": [_polygon_json(outer, holes) for outer, holes in polygons]}
    return boundaries, duplicates, dropped


# =============================================================================
# Pipeline
# =============================================================================


def write_outputs(boundaries: dict, meta: dict[str, str]) -> None:
    """Write the gzipped aerodrome boundaries into the repository.

    Args:
        boundaries: ICAO -> {"polygons": [{"outer": ring, "holes"?: [ring]}]}.
        meta: The _meta block from `build_meta`.
    """
    aerodromes = encode_json({"_meta": meta, "airports": boundaries})
    AERODROMES_FILE.write_bytes(gzip.compress(aerodromes, mtime=0))
    print(f"{AERODROMES_FILE.relative_to(PROJECT_ROOT)}: {AERODROMES_FILE.stat().st_size:,} bytes ({len(aerodromes):,} uncompressed)")


def print_report(icaos: set[str], boundaries: dict, duplicates: list[str], dropped_nodes: int) -> None:
    """Print the run's counts: airports with and without a boundary, and duplicates.

    Args:
        icaos: Every towered ICAO.
        boundaries: ICAO -> boundary, for the airports that have one.
        duplicates: ICAOs with several matches, where the largest area was taken.
        dropped_nodes: Node locations dropped from the boundary rings as invalid.
    """
    missing = sorted(icaos - set(boundaries))
    print(f"Airports: {len(icaos)} towered, {len(boundaries)} with a boundary, {len(missing)} without")
    print(f"  without a boundary: {' '.join(missing) if missing else 'none'}")
    print(f"  several matches, largest taken: {len(duplicates)} ({' '.join(duplicates) if duplicates else 'none'})")
    print(f"  node locations dropped from boundaries as invalid: {dropped_nodes}")


def main() -> int:
    """Run the aerodrome filter and write the gzipped aerodrome boundaries.

    Returns:
        The process exit status: 0 on success, 1 when the planet or the osmium executable is missing.
    """
    parser = argparse.ArgumentParser(description="Extract the aerodrome boundaries of towered airports from OSM")
    parser.add_argument("--force", action="store_true", help="Re-run the osmium filter")
    parser.add_argument("--planet", type=Path, default=DEFAULT_PLANET, help="OSM planet .osm.pbf")
    parser.add_argument("--osmium", type=Path, default=DEFAULT_OSMIUM, help="osmium-tool executable")
    parser.add_argument("--work", type=Path, default=DEFAULT_WORK, help="Folder for the filtered extract")
    args = parser.parse_args()

    for label, path in (("planet", args.planet), ("osmium", args.osmium)):
        if not path.is_file():
            print(f"Error: {label} not found at {path}; pass --{label} <path>", file=sys.stderr)
            return 1
    args.work.mkdir(parents=True, exist_ok=True)
    aerodromes_pbf = args.work / "aerodromes.osm.pbf"
    run_filter(args.osmium, args.planet, "nwr/aeroway=aerodrome", aerodromes_pbf, args.force)

    icaos = load_towered_icaos(TOWER_POSITIONS_DIR)
    start = time.time()
    boundaries, duplicates, dropped_nodes = read_aerodromes(aerodromes_pbf, icaos)
    print(f"Read aerodromes in {time.time() - start:.0f} s")

    write_outputs(boundaries, build_meta(args.planet))
    print_report(icaos, boundaries, duplicates, dropped_nodes)
    return 0


if __name__ == "__main__":
    sys.exit(main())
