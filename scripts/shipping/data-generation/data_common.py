"""Helpers shared by the data-generation scripts (the OSM extracts and the runway tables)."""

import csv
import itertools
import json
import math
import os
import shutil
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

# The airports are cut twice, as osmium's manual advises for many extracts: regions from the filtered planet,
# then each airport from its region file. Regions are the cells of a REGION_CELL_DEG grid; an airport
# belongs to the cell holding its bounding box centre. osmium holds an id index per extract in a pass,
# about the highest node id / 8 bytes each, more for the smart strategy, so passes are kept small:
# --region-batch regions per pass from the planet, --batch airports per pass from a region.
REGION_CELL_DEG = 10
REGION_BATCH = 6
EXTRACT_BATCH = 25
# The relation types the smart strategy keeps whole, and the file recording each extract's bounding box.
SMART_RELATION_TYPES = "multipolygon,building"
EXTRACTS_MANIFEST = "extracts.json"


# =============================================================================
# CSV inputs
# =============================================================================


def read_rows(path: Path, encoding: str = "utf-8-sig") -> list[dict[str, str]]:
    with path.open(encoding=encoding, newline="") as handle:
        return list(csv.DictReader(handle))


def number(text: str | None) -> float | None:
    """The number in a CSV cell, or None for an empty cell; throws on other text."""
    return float(text) if text and text.strip() else None


def norm(ident: str) -> str:
    """A runway end ident without its leading zero, so that "9" and "09" are the same end."""
    return ident.lstrip("0")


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


def load_tower_positions(directory: Path, icaos: set[str]) -> dict[str, tuple[float, float]]:
    """Each airport's tower position, from its tower position file's view3d.

    Args:
        directory: The tower position folder, one `<ICAO>.json` per airport.
        icaos: The airports to read.

    Returns:
        ICAO -> (lon, lat).

    Raises:
        SystemExit: A file has no view3d position.
    """
    towers: dict[str, tuple[float, float]] = {}
    for icao in sorted(icaos):
        path = directory / f"{icao}.json"
        view = json.loads(path.read_text(encoding="utf-8")).get("view3d")
        if not view:
            raise SystemExit(f"No view3d tower position in {path}")
        towers[icao] = (view["lon"], view["lat"])
    return towers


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


# =============================================================================
# Extracts per region and airport
# =============================================================================


def _is_fresh(path: Path, source: Path) -> bool:
    return path.exists() and path.stat().st_mtime > source.stat().st_mtime


def _load_manifest(extract_dir: Path) -> dict[str, list[float]]:
    """ICAO -> the bounding box its current extract was cut with, from EXTRACTS_MANIFEST."""
    path = extract_dir / EXTRACTS_MANIFEST
    return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else {}


def _run_extract_pass(osmium_exe: Path, source: Path, bboxes: dict[str, tuple], extract_dir: Path) -> None:
    """Run one `osmium extract --config` pass for a batch of airports.

    The extracts are written into `<extract_dir>/.partial` and moved into place only after osmium
    exits 0, so an interrupted pass never leaves a truncated extract for the next run to reuse.

    Args:
        osmium_exe: The osmium-tool executable.
        source: The filtered planet.
        bboxes: ICAO -> (min lon, min lat, max lon, max lat) for this pass.
        extract_dir: Folder the extracts `<ICAO>.osm.pbf` are moved into.
    """
    partial = extract_dir / ".partial"
    shutil.rmtree(partial, ignore_errors=True)
    partial.mkdir(parents=True)
    config = {"directory": str(partial), "extracts": [{"output": f"{icao}.osm.pbf", "bbox": list(bbox)} for icao, bbox in bboxes.items()]}
    config_path = partial / "config.json"
    config_path.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8", newline="\n")
    command = [str(osmium_exe), "extract", "--config", str(config_path), "--strategy", "smart"]
    command += ["--option", f"types={SMART_RELATION_TYPES}", "--overwrite", "--no-progress", str(source)]
    print(f"Extracting {len(bboxes)} airports in one pass ({min(bboxes)}..{max(bboxes)})")
    start = time.time()
    result = subprocess.run(command, check=False)
    if result.returncode != 0:
        shutil.rmtree(partial, ignore_errors=True)
        raise subprocess.CalledProcessError(result.returncode, command)
    for icao in bboxes:
        os.replace(partial / f"{icao}.osm.pbf", extract_dir / f"{icao}.osm.pbf")
    shutil.rmtree(partial)
    print(f"  done in {time.time() - start:.0f} s")


def run_extracts(
    osmium_exe: Path,
    source: Path,
    bboxes: dict[str, tuple],
    extract_dir: Path,
    force: bool,
    *,
    batch: int = EXTRACT_BATCH,
    label: str = "Extracts",
) -> dict[str, Path]:
    """Cut one extract per named bounding box (an airport or a region) from `source`, `batch` per pass.

    The smart strategy keeps the multipolygon and grouping relations that reach into a box whole.
    An extract is reused when it is newer than `source`, EXTRACTS_MANIFEST records the same box
    for it, and `force` is off; the others are cut.

    Args:
        osmium_exe: The osmium-tool executable.
        source: The filtered planet.
        bboxes: Name (an ICAO or a region cell) -> (min lon, min lat, max lon, max lat).
        extract_dir: Folder for the extracts, `<name>.osm.pbf`, and the manifest (created if missing).
        force: Cut every extract again.
        batch: Extracts per osmium pass.
        label: What the summary line calls the extracts ("Extracts", "Regions").

    Returns:
        Name -> extract path.
    """
    extract_dir.mkdir(parents=True, exist_ok=True)
    outputs = {icao: extract_dir / f"{icao}.osm.pbf" for icao in bboxes}
    manifest = _load_manifest(extract_dir)
    stale = sorted(name for name, path in outputs.items() if force or manifest.get(name) != list(bboxes[name]) or not _is_fresh(path, source))
    print(f"{label}: {len(outputs) - len(stale)} reused, {len(stale)} to cut, {batch} per pass")
    for chunk in itertools.batched(stale, batch):
        _run_extract_pass(osmium_exe, source, {icao: bboxes[icao] for icao in chunk}, extract_dir)
        manifest.update({icao: list(bboxes[icao]) for icao in chunk})
        manifest_text = json.dumps(manifest, indent=2, sort_keys=True) + "\n"
        (extract_dir / EXTRACTS_MANIFEST).write_text(manifest_text, encoding="utf-8", newline="\n")
    return outputs


def region_cell(bbox: tuple) -> str:
    """The REGION_CELL_DEG grid cell holding a bounding box's centre, named by its south-west corner (W130N30)."""
    west = math.floor((bbox[0] + bbox[2]) / 2 / REGION_CELL_DEG) * REGION_CELL_DEG
    south = math.floor((bbox[1] + bbox[3]) / 2 / REGION_CELL_DEG) * REGION_CELL_DEG
    return f"{'W' if west < 0 else 'E'}{abs(west):03d}{'S' if south < 0 else 'N'}{abs(south):02d}"


def group_regions(bboxes: dict[str, tuple]) -> tuple[dict[str, list[str]], dict[str, tuple]]:
    """Group the airports into regions.

    Args:
        bboxes: ICAO -> (min lon, min lat, max lon, max lat).

    Returns:
        (members, boxes): cell -> its sorted ICAOs, and cell -> the union of its airports' boxes.
    """
    members: dict[str, list[str]] = {}
    for icao in sorted(bboxes):
        members.setdefault(region_cell(bboxes[icao]), []).append(icao)
    boxes = {
        cell: (
            min(bboxes[i][0] for i in icaos),
            min(bboxes[i][1] for i in icaos),
            max(bboxes[i][2] for i in icaos),
            max(bboxes[i][3] for i in icaos),
        )
        for cell, icaos in members.items()
    }
    return members, boxes


def cut_extracts(
    osmium_exe: Path,
    filtered: Path,
    bboxes: dict[str, tuple],
    work: Path,
    force: bool,
    *,
    batch: int = EXTRACT_BATCH,
    region_batch: int = REGION_BATCH,
    first_pass_only: bool = False,
) -> dict[str, Path]:
    """Cut the regions from the filtered planet, then each airport from its own region file.

    Both cuts follow `run_extracts`' rules: smart strategy, a .partial folder per pass, and reuse
    by bounding box and age unless `force`.

    Args:
        osmium_exe: The osmium-tool executable.
        filtered: The filtered planet.
        bboxes: ICAO -> (min lon, min lat, max lon, max lat).
        work: The work folder; regions go to `<work>/regions`, airports to `<work>/extracts`.
        force: Cut every region and airport again.
        batch: Airports per osmium pass from a region.
        region_batch: Regions per osmium pass from the filtered planet.
        first_pass_only: A trial: after the regions, cut only one pass of the largest region's airports.

    Returns:
        ICAO -> extract path, for the airports cut or reused.
    """
    members, boxes = group_regions(bboxes)
    regions = run_extracts(osmium_exe, filtered, boxes, work / "regions", force, batch=region_batch, label="Regions")
    for cell in sorted(regions):
        print(f"Region {cell}: {len(members[cell])} airports, {regions[cell].stat().st_size:,} bytes")
    cells = sorted(members, key=lambda cell: (-len(members[cell]), cell)) if first_pass_only else sorted(members)
    outputs: dict[str, Path] = {}
    for cell in cells:
        icaos = members[cell][:batch] if first_pass_only else members[cell]
        cut = run_extracts(osmium_exe, regions[cell], {i: bboxes[i] for i in icaos}, work / "extracts", force, batch=batch)
        outputs.update(cut)
        if first_pass_only:
            break
    return outputs
