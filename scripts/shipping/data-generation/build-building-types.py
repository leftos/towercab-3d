#!/usr/bin/env python3
"""
Build the per-airport building-type lookup from the OSM planet

For every towered airport (an ICAO with a file in src-tauri/resources/tower-positions/), this script
finds the untyped buildings (building=yes and no typing tag) in the airport's coverage polygon, the
OSM aerodrome boundary buffered by COVERAGE_MARGIN_M or a NO_BOUNDARY_RADIUS_M circle around the
tower when there is no boundary, and gives each the hint tags of the first evidence tier that names
one: a grouping relation's outline tags, an OSM node in the footprint, a site area around it, or a
cargo name inside the fence. The app runs a hint through the same class
rules as a building's own tags. The untyped building part directly under a control tower's cab part
is typed as the tower's shaft, under a part key (pw<id> or pr<id>), and so is every untyped part below
the highest top of a control tower mapped as a grouping relation.

Pipeline:
    - coverage polygon per airport, from src-tauri/resources/aerodromes.json.gz and the tower positions;
    - osmium tags-filter on the planet (reused when newer than the planet), then osmium extract
      --config with strategy smart in two cuts: regions (cells of a REGION_CELL_DEG grid) from the
      filtered planet, --region-batch per pass, then each airport from its region, --batch per pass;
    - per airport, pyosmium reads the extract with areas and shapely joins the evidence;
    - one JSON file per airport with entries and index.json are written, stale airport files deleted,
      and a report printed.

Outputs (ODbL 1.0, derived from OpenStreetMap):
    src/renderer/public/building-types/<ICAO>.json
    src/renderer/public/building-types/index.json

Usage:
    uv run --no-project --python 3.12 --with osmium --with shapely python \
        scripts/shipping/data-generation/build-building-types.py [--force] [--planet PBF] [--osmium EXE] [--work DIR] [--batch N] [--region-batch N]

Options:
    --force       Re-run the osmium filter and extracts even if their outputs are newer than their inputs
                  (an extract is also cut again when its airport's bounding box changed)
    --planet      Path to the OSM planet .osm.pbf; its name is recorded as _meta.osm
    --osmium      Path to osmium.exe (osmium-tool)
    --work        Folder for the filtered planet and the per-airport extracts (created if missing)
    --batch       Airports per osmium extract pass from a region (default EXTRACT_BATCH); osmium's memory grows with each extract
    --region-batch  Regions per osmium extract pass from the filtered planet (default REGION_BATCH)
"""

import argparse
import gzip
import itertools
import json
import math
import os
import re
import shutil
import subprocess
import sys
import time
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

import osmium
import shapely
from shapely import STRtree
from shapely.geometry import MultiPolygon, Point, Polygon
from shapely.geometry.base import BaseGeometry

from data_common import (
    METRES_PER_DEG_LAT,
    METRES_PER_DEG_LON,
    AreaPolygon,
    area_rings,
    encode_json,
    load_towered_icaos,
    planet_name,
    point_in_boundary,
    ring_area,
    run_filter,
    valid_points,
)

# =============================================================================
# Configuration
# =============================================================================

SCRIPT_DIR = Path(__file__).parent
PROJECT_ROOT = SCRIPT_DIR.parent.parent.parent  # scripts/shipping/data-generation -> project root
OUTPUT_DIR = PROJECT_ROOT / "src" / "renderer" / "public" / "building-types"
INDEX_NAME = "index.json"
AERODROMES_FILE = PROJECT_ROOT / "src-tauri" / "resources" / "aerodromes.json.gz"
TOWER_POSITIONS_DIR = PROJECT_ROOT / "src-tauri" / "resources" / "tower-positions"

DEFAULT_PLANET = Path("H:/osm/planet/planet-261123.osm.pbf")
DEFAULT_OSMIUM = Path("H:/osm/tools/osmium/Library/bin/osmium.exe")
DEFAULT_WORK = Path("H:/osm/work/building-types")

GENERATOR = "scripts/shipping/data-generation/build-building-types.py"
LICENCE = "ODbL 1.0"

# Coverage: the aerodrome boundary plus this margin, or this circle around the tower without one.
COVERAGE_MARGIN_M = 1000.0
NO_BOUNDARY_RADIUS_M = 3000.0

# Stage 2 cuts twice, as osmium's manual advises for many extracts: regions from the filtered planet,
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

# The planet filter: every object a rule below reads, plus the grouping relations.
FILTER_EXPRESSIONS = (
    "nwr/building",
    "nwr/building:part",
    "r/type=building",
    "nwr/amenity",
    "nwr/tourism",
    "nwr/shop",
    "nwr/aeroway",
    "nwr/man_made",
    "nwr/parking",
)

# An outline's tags the hint carries: the keys the app's class rules read.
OUTLINE_KEYS = ("building", "aeroway", "amenity", "parking", "tourism", "man_made", "service", "tower:type")
# Any of these types a building; `building` types it only when not `yes`.
TYPING_KEYS = ("aeroway", "amenity", "parking", "tourism", "man_made", "shop")

# Each class's hint tags, in the order that settles a conflict within one tier (first wins).
HINTS: dict[str, dict[str, str]] = {
    "fire_station": {"amenity": "fire_station"},
    "hotel": {"tourism": "hotel"},
    "terminal": {"aeroway": "terminal"},
    "hangar": {"aeroway": "hangar"},
    "garage": {"parking": "multi-storey"},
    "tank": {"man_made": "storage_tank"},
    "warehouse": {"building": "warehouse"},
    "retail": {"building": "retail"},
}
PRIORITY = tuple(HINTS)

# Evidence rules: the class, and the (key, values) tests a tag set must all pass (None: any value).
Rule = tuple[str, tuple[tuple[str, frozenset[str] | None], ...]]
NODE_RULES: tuple[Rule, ...] = (
    ("fire_station", (("amenity", frozenset({"fire_station"})),)),
    ("hotel", (("tourism", frozenset({"hotel", "motel"})),)),
    ("terminal", (("aeroway", frozenset({"terminal"})),)),
    ("hangar", (("aeroway", frozenset({"hangar"})),)),
    ("tank", (("man_made", frozenset({"storage_tank", "silo"})),)),
    ("garage", (("amenity", frozenset({"parking"})), ("parking", frozenset({"multi-storey"})))),
    ("retail", (("shop", None),)),
)
SITE_RULES: tuple[Rule, ...] = (
    ("fire_station", (("amenity", frozenset({"fire_station"})),)),
    ("hotel", (("tourism", frozenset({"hotel", "motel"})),)),
    ("garage", (("amenity", frozenset({"parking"})), ("parking", frozenset({"multi-storey"})))),
)
# Node classes that count only outside the fence.
OUTSIDE_ONLY_NODE_CLASSES = frozenset({"retail"})
# A site types its largest untyped building and every other one at least this share of its area.
SITE_SECOND_SHARE = 0.5
CARGO_NAME = re.compile(r"\b(cargo|freight)\b", re.IGNORECASE)
CARGO_MIN_AREA_M2 = 1500.0
# The joined tiers after the outline tier, strongest first.
JOIN_TIERS = ("node", "site", "cargo")

# Any of these tags makes a building or a part a control tower, as in the app's class rules.
TOWER_TAGS = frozenset(
    {
        ("aeroway", "tower"),
        ("aeroway", "control_tower"),
        ("building", "control_tower"),
        ("building:part", "control_tower"),
        ("service", "aircraft_control"),
        ("tower:type", "aircraft_control"),
        ("tower:type", "air_traffic_control"),
        ("tower:type", "airport_control"),
    }
)
# The hint of a control tower's parts below its cab, and the rule name the report counts it under.
SHAFT_HINT = {"building": "tower_shaft"}
SHAFT_RULE = "tower_shaft"
# How far a shaft's top may lie from its cab's foot.
SHAFT_TOP_TOLERANCE_M = 1.0
# A height tag in metres, with or without the unit.
HEIGHT_M = re.compile(r"\d+(?:\.\d+)?(?: m)?")
# A building:levels tag that is one plain number, and the storey height that turns it into metres.
LEVELS = re.compile(r"\d+(?:\.\d+)?")
METRES_PER_LEVEL = 3.0


# =============================================================================
# Tag rules
# =============================================================================


def _matches(tags, conditions) -> bool:
    return all(key in tags and (values is None or tags[key] in values) for key, values in conditions)


def evidence_classes(tags, rules: tuple[Rule, ...]) -> list[str]:
    """The classes whose rule a tag set passes.

    Args:
        tags: An OSM object's tags (a dict or a pyosmium tag list).
        rules: The evidence rules to test, NODE_RULES or SITE_RULES.

    Returns:
        The classes of the rules whose every (key, values) test the tags pass, in rule order.
    """
    return [name for name, conditions in rules if _matches(tags, conditions)]


def is_typed(tags) -> bool:
    """Whether a building's tags already type it: a typing key, or a `building` value other than yes."""
    if any(key in tags for key in TYPING_KEYS):
        return True
    return tags.get("building", "yes") != "yes"


def is_tower(tags: dict[str, str]) -> bool:
    """Whether a building's or a part's tags name a control tower."""
    return any(tags.get(key) == value for key, value in TOWER_TAGS)


def is_untyped_part(tags: dict[str, str]) -> bool:
    """Whether tags are a building part's (building:part=yes) with no typing key and no control tower tag."""
    return tags.get("building:part") == "yes" and not is_tower(tags) and not any(key in tags for key in TYPING_KEYS)


def height_m(value: str | None) -> float | None:
    """A height tag in metres ("60", "60.5", "60 m"), or None for anything else (absent, feet, a range)."""
    if value is None or HEIGHT_M.fullmatch(value) is None:
        return None
    return float(value.removesuffix(" m"))


def part_top_m(tags: dict[str, str]) -> float | None:
    """A part's top in metres: its height, else its building:levels at METRES_PER_LEVEL, else None."""
    height = height_m(tags.get("height"))
    levels = tags.get("building:levels")
    if height is not None or levels is None or LEVELS.fullmatch(levels) is None:
        return height
    return float(levels) * METRES_PER_LEVEL


# =============================================================================
# Coverage (stage 1)
# =============================================================================


def _metre_scale(lat0: float) -> list[float]:
    return [METRES_PER_DEG_LON * math.cos(math.radians(lat0)), METRES_PER_DEG_LAT]


def _to_metres(geometry: BaseGeometry, lat0: float) -> BaseGeometry:
    scale = _metre_scale(lat0)
    return shapely.transform(geometry, lambda coords: coords * scale)


def _to_degrees(geometry: BaseGeometry, lat0: float) -> BaseGeometry:
    scale = _metre_scale(lat0)
    return shapely.transform(geometry, lambda coords: coords / scale)


@dataclass(frozen=True)
class Airport:
    """One towered airport: its coverage polygon (lon, lat) and its aerodrome boundary, if any."""

    icao: str
    coverage: BaseGeometry
    boundary: dict | None

    def covers(self, lon: float, lat: float) -> bool:
        """Whether a point lies in the coverage polygon."""
        return bool(shapely.contains_xy(self.coverage, lon, lat))

    def inside(self, point: Point) -> bool:
        """Whether a point lies inside the aerodrome fence (never true without a boundary)."""
        return self.boundary is not None and point_in_boundary(point.x, point.y, self.boundary)


def make_airport(icao: str, boundary: dict | None, tower: tuple[float, float]) -> Airport:
    """Build an airport's coverage polygon.

    The buffers are taken on an equirectangular projection at the airport's latitude, the scale
    `ring_area` uses for footprint areas.

    Args:
        icao: The airport's ICAO code.
        boundary: Its aerodrome boundary from aerodromes.json.gz, or None when OSM has none.
        tower: The tower position as (lon, lat).

    Returns:
        The airport, covering the boundary plus COVERAGE_MARGIN_M, or a NO_BOUNDARY_RADIUS_M circle
        around the tower without a boundary.
    """
    if boundary is None:
        lat0 = tower[1]
        coverage = _to_metres(Point(tower), lat0).buffer(NO_BOUNDARY_RADIUS_M)
    else:
        fence = shapely.union_all([Polygon(p["outer"], p.get("holes", [])) for p in boundary["polygons"]])
        lat0 = fence.centroid.y
        coverage = _to_metres(fence, lat0).buffer(COVERAGE_MARGIN_M)
    coverage = _to_degrees(coverage, lat0)
    shapely.prepare(coverage)
    return Airport(icao, coverage, boundary)


# =============================================================================
# Reading an extract (stage 3)
# =============================================================================


@dataclass
class _Area:
    tags: dict[str, str]
    geometry: BaseGeometry | None
    area_m2: float


def _shape(polygons: list[AreaPolygon]) -> BaseGeometry | None:
    parts = [Polygon(outer, [hole for hole in holes if len(hole) >= 4]) for outer, holes in polygons if len(outer) >= 4]
    if not parts:
        return None
    geometry = MultiPolygon(parts) if len(parts) > 1 else parts[0]
    return geometry if geometry.is_valid else shapely.make_valid(geometry)


def _area_m2(polygons: list[AreaPolygon]) -> float:
    return sum(ring_area(outer) for outer, _ in polygons) - sum(ring_area(hole) for _, holes in polygons for hole in holes)


def _tag_dict(tags) -> dict[str, str]:
    return {tag.k: tag.v for tag in tags}


@dataclass
class _Building:
    key: str
    geometry: BaseGeometry | None
    area_m2: float
    name: str
    outline_hint: dict[str, str] | None = None


class _BuildingFile:
    """What one pass over an airport's extract keeps: tags, areas, way positions, POI nodes and grouping members."""

    def __init__(self):
        self.way_tags: dict[int, dict[str, str]] = {}
        self.relation_tags: dict[int, dict[str, str]] = {}
        self.way_points: dict[int, list[tuple[float, float]]] = {}
        self.areas: dict[str, _Area] = {}
        self.pois: list[tuple[list[str], Point]] = []
        self.groups: dict[int, tuple[list[tuple[str, int]], list[int]]] = {}
        # The grouping relations' part members that are relations, read only to find a tagged cab.
        self.relation_parts: dict[int, list[int]] = {}

    def read(self, path: Path) -> None:
        """Read an OSM file with areas assembled."""
        for obj in osmium.FileProcessor(str(path)).with_areas():
            if obj.is_area():
                self._add_area(obj)
            elif obj.is_node():
                self._add_node(obj)
            elif obj.is_way():
                self.way_tags[obj.id] = _tag_dict(obj.tags)
                self.way_points[obj.id] = valid_points(obj.nodes)[0]
            elif obj.is_relation():
                self._add_relation(obj)

    def _add_area(self, area) -> None:
        polygons, _ = area_rings(area)
        key = f"{'w' if area.from_way() else 'r'}{area.orig_id()}"
        self.areas[key] = _Area(_tag_dict(area.tags), _shape(polygons), _area_m2(polygons))

    def _add_node(self, node) -> None:
        classes = evidence_classes(node.tags, NODE_RULES)
        if classes and node.location.valid():
            self.pois.append((classes, Point(node.lon, node.lat)))

    def _add_relation(self, relation) -> None:
        self.relation_tags[relation.id] = _tag_dict(relation.tags)
        if relation.tags.get("type") == "building":
            outlines = [(m.type, m.ref) for m in relation.members if m.role == "outline"]
            parts = [m.ref for m in relation.members if m.role == "part" and m.type == "w"]
            self.groups[relation.id] = (outlines, parts)
            self.relation_parts[relation.id] = [m.ref for m in relation.members if m.role == "part" and m.type == "r"]

    def outline_tags(self, member: tuple[str, int]) -> dict[str, str] | None:
        """The tags of a grouping relation's outline member, or None when the extract lacks it."""
        member_type, ref = member
        if member_type == "w":
            return self.way_tags.get(ref)
        if member_type == "r":
            return self.relation_tags.get(ref)
        return None

    def classify(self, rel_id: int, outlines: list[tuple[str, int]], parts: list[int]) -> str:
        """A grouping relation's outcome before the coverage test: "ok", or why it gets no entry."""
        if is_typed(self.relation_tags.get(rel_id, {})):
            return "relation_typed"
        if not outlines:
            return "no_outline"
        if len(outlines) > 1:
            return "several_outlines"
        if self.outline_tags(outlines[0]) is None:
            return "outline_missing"
        if not parts:
            return "no_part_ways"
        return "ok"

    def group_building(self, rel_id: int, member: tuple[str, int]) -> tuple[str, _Building | None]:
        """A grouping relation as a building, keyed r<id>, its footprint from the outline member.

        Args:
            rel_id: The grouping relation's id.
            member: Its one outline member as (type, ref).

        Returns:
            (outcome, building): "kept" and a building whose tier-1 hint is the outline's hint keys,
            when the outline's tags type it, or name a control tower, through those keys; "outline_unread" and None when only
            a key the hint does not carry (shop) types it, so it gets no entry; "outline_untyped"
            and a building with no hint otherwise, for the joins to type.
        """
        tags = self.outline_tags(member) or {}
        hint = {k: tags[k] for k in OUTLINE_KEYS if k in tags}
        typed = is_typed(hint) or is_tower(hint)
        if is_typed(tags) and not typed:
            return "outline_unread", None
        area = self.areas.get(f"{member[0]}{member[1]}")
        name = self.relation_tags.get(rel_id, {}).get("name") or tags.get("name", "")
        geometry, area_m2 = (area.geometry, area.area_m2) if area else (None, 0.0)
        building = _Building(f"r{rel_id}", geometry, area_m2, name, hint if typed else None)
        return ("kept" if typed else "outline_untyped"), building


def read_extract(path: Path) -> _BuildingFile:
    """Read one airport's extract: areas, tagged POI nodes, way positions and grouping relations.

    Args:
        path: The OSM file (the airport's osmium extract, or a test fixture).

    Returns:
        What the joins need from the file.
    """
    data = _BuildingFile()
    data.read(path)
    return data


# =============================================================================
# Joins and precedence (stage 3)
# =============================================================================


@dataclass(frozen=True)
class Conflict:
    """One building whose winning tier named several classes."""

    key: str
    tier: str
    classes: tuple[str, ...]


@dataclass
class AirportHints:
    """One airport's lookup: element key -> hint tags, entries per rule, conflicts and grouping outcomes."""

    elements: dict[str, dict[str, str]] = field(default_factory=dict)
    rules: Counter = field(default_factory=Counter)
    conflicts: list[Conflict] = field(default_factory=list)
    groups: Counter = field(default_factory=Counter)


def _parts_covered(data: _BuildingFile, airport: Airport, parts: list[int]) -> bool:
    """Whether any node of a grouping relation's part ways lies in the coverage."""
    return any(airport.covers(lon, lat) for ref in parts for lon, lat in data.way_points.get(ref, ()))


def _group_buildings(data: _BuildingFile, airport: Airport) -> tuple[list[_Building], Counter]:
    """The grouping relations with a part way node in the coverage, and every relation's outcome."""
    buildings: list[_Building] = []
    counts: Counter = Counter()
    for rel_id, (outlines, parts) in data.groups.items():
        outcome = data.classify(rel_id, outlines, parts)
        if outcome == "ok" and not _parts_covered(data, airport, parts):
            outcome = "outside_coverage"
        if outcome == "ok":
            outcome, building = data.group_building(rel_id, outlines[0])
            if building is not None:
                buildings.append(building)
        counts[outcome] += 1
    return buildings, counts


def _footprints(data: _BuildingFile, airport: Airport) -> list[_Building]:
    """The untyped building ways and multipolygons whose representative point lies in the coverage."""
    buildings: list[_Building] = []
    for key, area in data.areas.items():
        tags = area.tags
        if area.geometry is None or tags.get("building", "no") == "no" or is_typed(tags):
            continue
        point = area.geometry.representative_point()
        if airport.covers(point.x, point.y):
            buildings.append(_Building(key, area.geometry, area.area_m2, tags.get("name", "")))
    return buildings


def _node_evidence(pois: list, buildings: list[_Building], inside: dict[str, bool]) -> dict[str, list[str]]:
    """Classes of the POI nodes inside each footprint; outside-only classes count outside the fence."""
    found: dict[str, list[str]] = {}
    tree = STRtree([b.geometry for b in buildings])
    for classes, point in pois:
        for index in tree.query(point, predicate="within"):
            building = buildings[index]
            kept = [c for c in classes if not (c in OUTSIDE_ONLY_NODE_CLASSES and inside[building.key])]
            if kept:
                found.setdefault(building.key, []).extend(kept)
    return found


def _typed_buildings(areas: list[_Area]) -> list[_Area]:
    """The building areas whose own tags type them."""
    return [a for a in areas if a.geometry is not None and a.tags.get("building", "no") != "no" and is_typed(a.tags)]


def _site_evidence(areas: list[_Area], buildings: list[_Building], reps: list[Point]) -> dict[str, list[str]]:
    """Classes of the site areas around the untyped buildings.

    A site's largest building is found counting typed buildings too; only the untyped buildings at
    least half its size take the site's classes, so a tagged fire station's shed stays untyped.
    """
    found: dict[str, list[str]] = {}
    tree = STRtree(reps)
    typed = _typed_buildings(areas)
    typed_tree = STRtree([a.geometry.representative_point() for a in typed])
    for area in areas:
        classes = evidence_classes(area.tags, SITE_RULES)
        if not classes or "building" in area.tags or area.geometry is None:
            continue
        members = [buildings[index] for index in tree.query(area.geometry, predicate="contains")]
        typed_sizes = [typed[index].area_m2 for index in typed_tree.query(area.geometry, predicate="contains")]
        largest = max([b.area_m2 for b in members] + typed_sizes, default=0.0)
        for building in members:
            if building.area_m2 >= SITE_SECOND_SHARE * largest:
                found.setdefault(building.key, []).extend(classes)
    return found


def _evidence(data: _BuildingFile, airport: Airport, buildings: list[_Building]) -> dict[str, dict[str, list[str]]]:
    """Every joined tier's evidence: tier -> building key -> the classes it names."""
    if not buildings:
        return {tier: {} for tier in JOIN_TIERS}
    reps = [b.geometry.representative_point() for b in buildings]
    inside = {b.key: airport.inside(rep) for b, rep in zip(buildings, reps)}
    areas = list(data.areas.values())
    cargo = {b.key: ["warehouse"] for b in buildings if inside[b.key] and b.area_m2 >= CARGO_MIN_AREA_M2 and CARGO_NAME.search(b.name)}
    return {
        "node": _node_evidence(data.pois, buildings, inside),
        "site": _site_evidence(areas, buildings, reps),
        "cargo": cargo,
    }


def _decide(building: _Building, evidence: dict[str, dict[str, list[str]]], result: AirportHints) -> None:
    """Give a building the hint of its first tier with evidence; within a tier the class priority decides."""
    if building.outline_hint is not None:
        result.elements[building.key] = dict(building.outline_hint)
        result.rules["outline"] += 1
        return
    for tier in JOIN_TIERS:
        classes = evidence[tier].get(building.key)
        if not classes:
            continue
        distinct = sorted(set(classes), key=PRIORITY.index)
        if len(distinct) > 1:
            result.conflicts.append(Conflict(building.key, tier, tuple(distinct)))
        result.elements[building.key] = dict(HINTS[distinct[0]])
        result.rules[f"{tier}:{distinct[0]}"] += 1
        return


@dataclass(frozen=True)
class _Shaft:
    """An untyped building part that may stand under a control tower's cab."""

    key: str
    geometry: BaseGeometry
    area_m2: float
    foot_m: float
    top_m: float

    def carries(self, cab_foot_m: float) -> bool:
        """Whether the part ends at a cab's foot and starts below it."""
        return self.foot_m < cab_foot_m and abs(self.top_m - cab_foot_m) <= SHAFT_TOP_TOLERANCE_M


def _shaft_candidate(key: str, area: _Area, airport: Airport) -> _Shaft | None:
    """An untyped part with a known top and foot whose representative point lies in the coverage, or None."""
    if area.geometry is None or not is_untyped_part(area.tags):
        return None
    foot, top = height_m(area.tags.get("min_height", "0")), height_m(area.tags.get("height"))
    point = area.geometry.representative_point()
    if foot is None or top is None or not airport.covers(point.x, point.y):
        return None
    return _Shaft(f"p{key}", area.geometry, area.area_m2, foot, top)


def _raised_cabs(data: _BuildingFile) -> list[tuple[Point, float]]:
    """Each control tower part that starts above the ground: its representative point and its foot in metres."""
    cabs: list[tuple[Point, float]] = []
    for area in data.areas.values():
        if area.geometry is None or area.tags.get("building:part", "no") == "no" or not is_tower(area.tags):
            continue
        foot = height_m(area.tags.get("min_height"))
        if foot is not None and foot > 0:
            cabs.append((area.geometry.representative_point(), foot))
    return cabs


def _cab_shafts(data: _BuildingFile, airport: Airport) -> set[str]:
    """The part keys of the control towers' shafts: per raised cab, the smallest candidate part that carries it."""
    cabs = _raised_cabs(data)
    if not cabs:
        return set()
    candidates = (_shaft_candidate(key, area, airport) for key, area in data.areas.items())
    shafts = [shaft for shaft in candidates if shaft is not None]
    tree = STRtree([shaft.geometry for shaft in shafts])
    found: set[str] = set()
    for point, foot in cabs:
        under = [shafts[index] for index in tree.query(point, predicate="within") if shafts[index].carries(foot)]
        if under:
            found.add(min((shaft.area_m2, shaft.key) for shaft in under)[1])
    return found


def _is_tower_group(data: _BuildingFile, rel_id: int, outlines: list[tuple[str, int]]) -> bool:
    """Whether a grouping relation's own tags, or its one outline member's, name a control tower."""
    if is_tower(data.relation_tags.get(rel_id, {})):
        return True
    return len(outlines) == 1 and is_tower(data.outline_tags(outlines[0]) or {})


def _has_tagged_cab(data: _BuildingFile, rel_id: int, parts: list[int]) -> bool:
    """Whether a part of a grouping relation, a way or a relation, is itself tagged a control tower."""
    ways = (data.way_tags.get(ref, {}) for ref in parts)
    relations = (data.relation_tags.get(ref, {}) for ref in data.relation_parts[rel_id])
    return any(is_tower(tags) for tags in itertools.chain(ways, relations))


def _parts_below_top(data: _BuildingFile, parts: list[int]) -> set[str]:
    """The part keys of a control tower relation's untyped parts, less every part at the highest top, which holds the cab.

    Untyped parts with no readable top count as below it. None when the readable tops do not
    differ (or fewer than two parts have one), as nothing then tells a shaft from the cab.
    """
    tags = {ref: data.way_tags.get(ref, {}) for ref in parts}
    tops = {ref: top for ref, part in tags.items() if (top := part_top_m(part)) is not None}
    if len(set(tops.values())) < 2:
        return set()
    highest = max(tops.values())
    return {f"pw{ref}" for ref, part in tags.items() if tops.get(ref) != highest and is_untyped_part(part)}


def _relation_shafts(data: _BuildingFile, airport: Airport) -> set[str]:
    """The part keys below the highest top of every covered control tower mapped as a grouping relation.

    A relation with a part tagged as a control tower is left out: `_cab_shafts` finds its shaft.
    """
    found: set[str] = set()
    for rel_id, (outlines, parts) in data.groups.items():
        if not _is_tower_group(data, rel_id, outlines) or _has_tagged_cab(data, rel_id, parts):
            continue
        if _parts_covered(data, airport, parts):
            found |= _parts_below_top(data, parts)
    return found


def airport_hints(data: _BuildingFile, airport: Airport) -> AirportHints:
    """Join the evidence of one airport's extract and pick each covered untyped building's hint.

    Tiers, first with evidence wins: the grouping relation's outline tags, an OSM node in the
    footprint, a site area around it, a cargo name inside the fence. The control towers' shafts come
    beside them, under part keys no building has.

    Args:
        data: The airport's extract, from `read_extract`.
        airport: The airport, from `make_airport`.

    Returns:
        The airport's entries, rule counts, within-tier conflicts and grouping relation outcomes.
    """
    groups, counts = _group_buildings(data, airport)
    buildings = _footprints(data, airport) + groups
    joinable = [b for b in buildings if b.geometry is not None and b.outline_hint is None]
    evidence = _evidence(data, airport, joinable)
    result = AirportHints(groups=counts)
    for building in buildings:
        _decide(building, evidence, result)
    for key in sorted(_cab_shafts(data, airport) | _relation_shafts(data, airport)):
        result.elements[key] = dict(SHAFT_HINT)
        result.rules[SHAFT_RULE] += 1
    return result


# =============================================================================
# Planet filter and extracts (stage 2)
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


# =============================================================================
# Outputs (stage 6)
# =============================================================================


def build_meta(planet: Path) -> dict[str, str]:
    """The _meta block every output file carries.

    Args:
        planet: The planet .osm.pbf the lookup was built from.

    Returns:
        generator, licence, and osm (the planet's name, e.g. planet-261123).
    """
    return {"generator": GENERATOR, "licence": LICENCE, "osm": planet_name(planet)}


def airport_document(elements: dict[str, dict[str, str]], meta: dict[str, str]) -> dict:
    """One airport's file: each element key -> an index into the shared table of hint tag sets.

    Args:
        elements: Element key (w<id> or r<id>, pw<id> or pr<id> for a part) -> hint tags.
        meta: The _meta block.

    Returns:
        {"_meta", "hints", "elements"}, the hints in order of first use over the sorted keys.
    """
    hints: list[dict[str, str]] = []
    positions: dict[bytes, int] = {}
    indexed: dict[str, int] = {}
    for key in sorted(elements):
        encoded = encode_json(elements[key])
        if encoded not in positions:
            positions[encoded] = len(hints)
            hints.append(elements[key])
        indexed[key] = positions[encoded]
    return {"_meta": meta, "hints": hints, "elements": indexed}


def _write_json(path: Path, document: dict) -> int:
    data = encode_json(document) + b"\n"
    path.write_bytes(data)
    return len(data)


def write_outputs(out_dir: Path, elements_by_icao: dict[str, dict[str, dict[str, str]]], meta: dict[str, str]) -> dict[str, int]:
    """Delete the airport files this run does not write, then write each airport with entries and index.json.

    Stale files are deleted before writing, by exact name, so a file whose name differs only in case
    (ksfo.json) is removed and the new file gets the upper-case name even on a case-insensitive disk.

    Args:
        out_dir: The output folder (created if missing); files other than `*.json` are left alone.
        elements_by_icao: ICAO -> element key -> hint tags; an airport with none gets no file.
        meta: The _meta block of every file.

    Returns:
        File name -> bytes written.
    """
    out_dir.mkdir(parents=True, exist_ok=True)
    written = sorted(icao for icao, elements in elements_by_icao.items() if elements)
    keep = {f"{icao}.json" for icao in written} | {INDEX_NAME}
    for path in sorted(out_dir.glob("*.json")):
        if path.name not in keep:
            path.unlink()
            print(f"Deleted stale {path.name}")
    sizes = {f"{icao}.json": _write_json(out_dir / f"{icao}.json", airport_document(elements_by_icao[icao], meta)) for icao in written}
    sizes[INDEX_NAME] = _write_json(out_dir / INDEX_NAME, {"_meta": meta, "airports": written, "attribution": []})
    return sizes


def print_report(results: dict[str, AirportHints], sizes: dict[str, int], airports: dict[str, Airport]) -> None:
    """Print per airport its entries per rule and its conflicts, then the totals and the attribution.

    Args:
        results: ICAO -> the airport's hints.
        sizes: File name -> bytes written, from `write_outputs`.
        airports: ICAO -> airport, for the boundary count.
    """
    rules: Counter = Counter()
    groups: Counter = Counter()
    for icao in sorted(results):
        result = results[icao]
        rules.update(result.rules)
        groups.update(result.groups)
        per_rule = ", ".join(f"{k} {v}" for k, v in sorted(result.rules.items())) or "none"
        print(f"{icao}: {len(result.elements)} entries ({per_rule}), {sizes.get(f'{icao}.json', 0):,} bytes")
        for conflict in result.conflicts:
            print(f"  conflict {conflict.key} ({conflict.tier}): {' vs '.join(conflict.classes)}")
    no_boundary = sum(1 for airport in airports.values() if airport.boundary is None)
    print(f"Airports: {len(results)} covered, {no_boundary} by the tower circle, {len(sizes) - 1} with entries")
    print(f"Entries: {sum(rules.values())} ({', '.join(f'{k} {v}' for k, v in sorted(rules.items())) or 'none'})")
    print(f"Conflicts: {sum(len(r.conflicts) for r in results.values())}")
    print("Grouping relations: " + (", ".join(f"{k} {v}" for k, v in sorted(groups.items())) or "none"))
    print(f"Output: {sum(sizes.values()):,} bytes in {len(sizes)} files")
    print("Attribution providers: OpenStreetMap")


# =============================================================================
# Pipeline
# =============================================================================


def load_boundaries(path: Path) -> dict[str, dict]:
    """The aerodrome boundaries by ICAO.

    Args:
        path: aerodromes.json.gz, as extract-aerodromes.py writes it.

    Returns:
        ICAO -> {"polygons": [{"outer": ring, "holes"?: [ring]}]}.
    """
    return json.loads(gzip.decompress(path.read_bytes()))["airports"]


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


def _parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Build the per-airport building-type lookup from OSM")
    parser.add_argument("--force", action="store_true", help="Re-run the osmium filter and extracts")
    parser.add_argument("--planet", type=Path, default=DEFAULT_PLANET, help="OSM planet .osm.pbf")
    parser.add_argument("--osmium", type=Path, default=DEFAULT_OSMIUM, help="osmium-tool executable")
    parser.add_argument("--work", type=Path, default=DEFAULT_WORK, help="Folder for the filtered planet and the extracts")
    parser.add_argument("--batch", type=int, default=EXTRACT_BATCH, help="Airports per osmium extract pass from a region")
    parser.add_argument("--region-batch", type=int, default=REGION_BATCH, help="Regions per osmium extract pass from the planet")
    # A trial of the cut: stop after the regions and one pass of the largest region's airports.
    parser.add_argument("--stop-after-first-airport-pass", action="store_true", help=argparse.SUPPRESS)
    return parser.parse_args()


def main() -> int:
    """Filter the planet, extract each airport, join the evidence and write the lookup files.

    Returns:
        The process exit status: 0 on success, 1 when the planet or the osmium executable is missing.
    """
    args = _parse_args()
    for label, path in (("planet", args.planet), ("osmium", args.osmium)):
        if not path.is_file():
            print(f"Error: {label} not found at {path}; pass --{label} <path>", file=sys.stderr)
            return 1
    icaos = load_towered_icaos(TOWER_POSITIONS_DIR)
    boundaries = load_boundaries(AERODROMES_FILE)
    towers = load_tower_positions(TOWER_POSITIONS_DIR, icaos)
    airports = {icao: make_airport(icao, boundaries.get(icao), towers[icao]) for icao in sorted(icaos)}

    args.work.mkdir(parents=True, exist_ok=True)
    filtered = args.work / "building-context.osm.pbf"
    run_filter(args.osmium, args.planet, FILTER_EXPRESSIONS, filtered, args.force)
    bboxes = {icao: airport.coverage.bounds for icao, airport in airports.items()}
    trial = args.stop_after_first_airport_pass
    passes = {"batch": args.batch, "region_batch": args.region_batch, "first_pass_only": trial}
    extracts = cut_extracts(args.osmium, filtered, bboxes, args.work, args.force, **passes)
    if trial:
        print(f"Stopped after the first airport pass: {len(extracts)} airports cut")
        return 0

    start = time.time()
    results = {icao: airport_hints(read_extract(extracts[icao]), airports[icao]) for icao in sorted(airports)}
    print(f"Joined {len(results)} airports in {time.time() - start:.0f} s")
    sizes = write_outputs(OUTPUT_DIR, {icao: r.elements for icao, r in results.items()}, build_meta(args.planet))
    print_report(results, sizes, airports)
    return 0


if __name__ == "__main__":
    sys.exit(main())
