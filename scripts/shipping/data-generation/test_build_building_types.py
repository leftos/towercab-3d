"""Tests for build-building-types.py over small hand-built OSM XML fixtures.

Each case drives the function that owns the rule; no planet and no network.

Run:
    uv run --no-project --python 3.12 --with osmium --with shapely python -m unittest discover \
        -s scripts/shipping/data-generation -p "test_*.py" -v
"""

import contextlib
import importlib.util
import io
import json
import math
import os
import subprocess
import tempfile
import unittest
import zipfile
from collections import Counter
from pathlib import Path
from unittest import mock

import faa_obstacles
import osmium

from data_common import METRES_PER_DEG_LAT, METRES_PER_DEG_LON
from osm_fixtures import OsmXml, metres, rect_m, square

SCRIPT = Path(__file__).parent / "build-building-types.py"
_spec = importlib.util.spec_from_file_location("build_building_types", SCRIPT)
bbt = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(bbt)

# An aerodrome of about 1.1 km by 1.1 km at the equator, and its tower in the middle.
BOUNDARY = {"polygons": [{"outer": [[0.0, 0.0], [0.01, 0.0], [0.01, 0.01], [0.0, 0.01], [0.0, 0.0]]}]}
TOWER = (0.005, 0.005)
# Outside the fence but inside the 1 km coverage margin (about 220 m east of the fence).
OUTSIDE_LON = 0.012
FIRE = {"amenity": "fire_station"}
UNTYPED = {"building": "yes"}
TYPED = {"building": "transportation", "aeroway": "terminal"}


def centre(ring: list[tuple[float, float]]) -> tuple[float, float]:
    lons = [lon for lon, _ in ring]
    lats = [lat for _, lat in ring]
    return (min(lons) + max(lons)) / 2, (min(lats) + max(lats)) / 2


class _OsmCase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def hints(self, osm: OsmXml, boundary: dict | None = BOUNDARY, tower: tuple[float, float] = TOWER, obstacles=()):
        data = bbt.read_extract(osm.write(self.tmp / "airport.osm"))
        return bbt.airport_hints(data, bbt.make_airport("KXXX", boundary, tower), obstacles)

    def building(self, osm: OsmXml, way_id: int, ring: list[tuple[float, float]], tags: dict | None = None) -> None:
        osm.way(way_id, ring, UNTYPED if tags is None else tags)


DOF_HEADER = (
    "OAS,VERIFIED STATUS,COUNTRY,STATE,CITY,LATDEC,LONDEC,DMSLAT,DMSLON,TYPE,QUANTITY,AGL,AMSL,LIGHTING,ACCURACY,MARKING,"
    "FAA STUDY,ACTION,JDATE"
)


def dof_row(
    *,
    oas: str = "1",
    city: str = "SAN FRANCISCO",
    lat: str = " 37.6213",
    lon: str = " -122.3752",
    kind: str = "TANK  ",
    accuracy: str = " 1A",
    action: str = "A",
    jdate: str = "2014138 ",
) -> str:
    return ",".join(
        [
            oas,
            "VERIFIED",
            "US",
            "CA",
            city,
            lat,
            lon,
            "373714",
            "1222231",
            kind,
            "1",
            "100",
            "120",
            "N",
            accuracy,
            "",
            "N",
            action,
            jdate,
        ]
    )


def write_dof(path: Path, rows: list[str], *, header: str = DOF_HEADER, member: str = "DOF.CSV") -> Path:
    text = "\n".join([header, *rows]) + "\n"
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(member, text.encode("latin-1"))
    return path


class TestFaaObstacles(_OsmCase):
    def read(self, *rows: str, header: str = DOF_HEADER, member: str = "DOF.CSV"):
        return faa_obstacles.read_obstacles(write_dof(self.tmp / "dof.zip", list(rows), header=header, member=member))

    def test_padded_rows_are_read_as_obstacles_with_the_latest_cycle(self):
        obstacles, cycle = self.read(
            dof_row(oas="1", lat=" 37.6213", lon=" -122.3752", kind="TANK  ", accuracy=" 1A", jdate="2014138 "),
            dof_row(oas="2", lat="40.1", lon="-73.2", kind="CTRL TWR  ", accuracy=" 2B", jdate="2015001 "),
        )
        self.assertEqual(
            obstacles,
            [
                faa_obstacles.Obstacle("TANK", -122.3752, 37.6213, "1"),
                faa_obstacles.Obstacle("CTRL TWR", -73.2, 40.1, "2"),
            ],
        )
        self.assertEqual(cycle, "2015001")

    def test_accuracy_is_the_stripped_horizontal_character_or_blank(self):
        obstacles, _ = self.read(
            dof_row(oas="1", accuracy=" 1A"),
            dof_row(oas="2", accuracy=" 2B"),
            dof_row(oas="3", accuracy="    "),
        )
        self.assertEqual([o.accuracy for o in obstacles], ["1", "2", ""])

    def test_unwanted_types_are_not_returned_but_count_for_the_cycle(self):
        obstacles, cycle = self.read(
            dof_row(oas="1", kind="TOWER ", jdate="2022001 "),
            dof_row(oas="2", kind="SILO  ", jdate="2014138 "),
            dof_row(oas="3", kind="BLDG  ", jdate="2015001 "),
            dof_row(oas="4", kind="POLE  ", jdate="2016001 "),
            dof_row(oas="5", kind="HANGAR", jdate="2014139 "),
        )
        self.assertEqual([o.kind for o in obstacles], ["SILO", "HANGAR"])
        self.assertEqual(cycle, "2022001")

    def test_action_d_rows_are_skipped(self):
        obstacles, _ = self.read(
            dof_row(oas="1", kind="TANK ", lat="40.1", action="A"),
            dof_row(oas="2", kind="TANK ", lat="40.2", action="D"),
            dof_row(oas="3", kind="SILO ", lat="40.3", action="C"),
        )
        self.assertEqual([o.lat for o in obstacles], [40.1, 40.3])

    def test_bad_wanted_coordinate_raises_with_its_oas_and_unwanted_does_not(self):
        for field, oas, row in (
            ("LATDEC", "777", dof_row(oas="777", lat="oops")),
            ("LONDEC", "778", dof_row(oas="778", lon="oops")),
        ):
            with self.subTest(field=field):
                path = write_dof(self.tmp / "bad.zip", [row])
                with self.assertRaises(ValueError) as caught:
                    faa_obstacles.read_obstacles(path)
                self.assertIn(oas, str(caught.exception))
        obstacles, _ = self.read(
            dof_row(oas="1", kind="TOWER ", lat="bad"),
            dof_row(oas="2", lat="40.1", lon="-73.2"),
        )
        self.assertEqual(len(obstacles), 1)

    def test_zip_without_dof_csv_raises_value_error(self):
        with self.assertRaises(ValueError) as caught:
            self.read(dof_row(), member="OTHER.CSV")
        self.assertIn("DOF.CSV", str(caught.exception))

    def test_header_without_a_needed_column_raises_value_error_naming_it(self):
        header = DOF_HEADER.replace(",TYPE,", ",KIND,")
        with self.assertRaises(ValueError) as caught:
            self.read(dof_row(), header=header)
        self.assertIn("TYPE", str(caught.exception))

    def test_latin_1_city_byte_is_read(self):
        row = dof_row(oas="1", city="CA\xd1ON", lat="40.1", lon="-73.2").encode("latin-1")
        self.assertIn(b"\xd1", row)
        path = self.tmp / "dof.zip"
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("DOF.CSV", (DOF_HEADER + "\n").encode("latin-1") + row + b"\n")
        obstacles, cycle = faa_obstacles.read_obstacles(path)
        self.assertEqual(obstacles, [faa_obstacles.Obstacle("TANK", -73.2, 40.1, "1")])
        self.assertEqual(cycle, "2014138")


class TestNodeTier(_OsmCase):
    def test_fire_station_node_inside_untyped_footprint_types_it_and_one_metre_outside_gives_nothing(self):
        osm = OsmXml()
        inside = rect_m(0.002, 0.002, 20, 20)
        self.building(osm, 1, inside)
        osm.node(*centre(inside), FIRE)
        beside = rect_m(0.004, 0.002, 20, 20)
        self.building(osm, 2, beside)
        osm.node(beside[1][0] + metres(1), centre(beside)[1], FIRE)
        self.assertEqual(self.hints(osm).elements, {"w1": {"amenity": "fire_station"}})

    def test_typed_building_with_a_hotel_node_inside_gets_no_entry(self):
        osm = OsmXml()
        hangar = rect_m(0.002, 0.002, 40, 40)
        self.building(osm, 1, hangar, {"building": "hangar"})
        osm.node(*centre(hangar), {"tourism": "hotel"})
        school = rect_m(0.004, 0.002, 40, 40)
        self.building(osm, 2, school, {"building": "yes", "amenity": "school"})
        osm.node(*centre(school), {"tourism": "hotel"})
        self.assertEqual(self.hints(osm).elements, {})

    def test_way_and_relation_with_the_same_number_get_separate_keys(self):
        osm = OsmXml()
        way = rect_m(0.002, 0.002, 20, 20)
        self.building(osm, 7, way)
        osm.node(*centre(way), FIRE)
        outer = rect_m(0.004, 0.002, 20, 20)
        osm.way(8, outer, {})
        osm.relation(7, [("w", 8, "outer")], {"type": "multipolygon", "building": "yes"})
        osm.node(*centre(outer), {"tourism": "motel"})
        self.assertEqual(self.hints(osm).elements, {"w7": {"amenity": "fire_station"}, "r7": {"tourism": "hotel"}})

    def test_shop_node_inside_the_fence_gives_nothing_and_outside_gives_retail(self):
        osm = OsmXml()
        inside = rect_m(0.002, 0.002, 20, 20)
        self.building(osm, 1, inside)
        osm.node(*centre(inside), {"shop": "convenience"})
        outside = rect_m(OUTSIDE_LON, 0.002, 20, 20)
        self.building(osm, 2, outside)
        osm.node(*centre(outside), {"shop": "convenience"})
        self.assertEqual(self.hints(osm).elements, {"w2": {"building": "retail"}})

    def test_fire_station_and_shop_nodes_in_one_footprint_give_the_fire_station_and_count_the_conflict(self):
        osm = OsmXml()
        ring = rect_m(OUTSIDE_LON, 0.002, 30, 30)
        self.building(osm, 1, ring)
        lon, lat = centre(ring)
        osm.node(lon, lat, FIRE)
        osm.node(lon + metres(3), lat, {"shop": "gift"})
        result = self.hints(osm)
        self.assertEqual(result.elements, {"w1": {"amenity": "fire_station"}})
        self.assertEqual(len(result.conflicts), 1)
        self.assertEqual(result.conflicts[0].key, "w1")


    def node_in_building(self, node_tags: dict, building_tags: dict | None = None) -> dict:
        osm = OsmXml()
        ring = rect_m(0.002, 0.002, 20, 20)
        self.building(osm, 1, ring, building_tags)
        osm.node(*centre(ring), node_tags)
        return self.hints(osm).elements

    def test_terminal_node_gives_aeroway_terminal(self):
        self.assertEqual(self.node_in_building({"aeroway": "terminal"}), {"w1": {"aeroway": "terminal"}})

    def test_hangar_node_gives_aeroway_hangar(self):
        self.assertEqual(self.node_in_building({"aeroway": "hangar"}), {"w1": {"aeroway": "hangar"}})

    def test_multi_storey_parking_node_gives_the_garage_hint(self):
        tags = {"amenity": "parking", "parking": "multi-storey"}
        self.assertEqual(self.node_in_building(tags), {"w1": {"parking": "multi-storey"}})

    def test_silo_node_gives_the_storage_tank_hint(self):
        self.assertEqual(self.node_in_building({"man_made": "silo"}), {"w1": {"man_made": "storage_tank"}})

    def test_surface_parking_node_gives_nothing(self):
        self.assertEqual(self.node_in_building({"amenity": "parking", "parking": "surface"}), {})

    def test_building_yes_with_shop_gets_no_entry(self):
        self.assertEqual(self.node_in_building(FIRE, {"building": "yes", "shop": "bakery"}), {})

    def test_building_yes_with_tourism_gets_no_entry(self):
        self.assertEqual(self.node_in_building(FIRE, {"building": "yes", "tourism": "attraction"}), {})

    def test_building_yes_with_man_made_gets_no_entry(self):
        self.assertEqual(self.node_in_building(FIRE, {"building": "yes", "man_made": "works"}), {})


class TestSiteTier(_OsmCase):
    def test_fire_station_site_types_the_largest_building_and_those_at_least_half_its_size(self):
        osm = OsmXml()
        osm.way(100, square(0.002, 0.002, 0.001), FIRE)
        self.building(osm, 1, rect_m(0.0021, 0.0021, 30, 30))
        self.building(osm, 2, rect_m(0.0025, 0.0021, 22, 22))
        self.building(osm, 3, rect_m(0.0021, 0.0026, 10, 10))
        self.assertEqual(self.hints(osm).elements, {"w1": {"amenity": "fire_station"}, "w2": {"amenity": "fire_station"}})

    def test_fire_station_node_inside_a_hotel_site_gives_the_fire_station(self):
        osm = OsmXml()
        osm.way(100, square(0.002, 0.002, 0.001), {"tourism": "hotel"})
        ring = rect_m(0.0025, 0.0025, 20, 20)
        self.building(osm, 1, ring)
        osm.node(*centre(ring), FIRE)
        self.assertEqual(self.hints(osm).elements, {"w1": {"amenity": "fire_station"}})

    def test_typed_fire_station_in_its_site_leaves_its_untyped_shed_without_an_entry(self):
        osm = OsmXml()
        osm.way(100, square(0.002, 0.002, 0.001), FIRE)
        self.building(osm, 1, rect_m(0.0021, 0.0021, 25, 24), {"building": "yes", "amenity": "fire_station"})
        self.building(osm, 2, rect_m(0.0026, 0.0026, 8, 5))
        self.assertEqual(self.hints(osm).elements, {})

    def test_typed_hotel_in_its_site_leaves_its_untyped_gatehouse_without_an_entry(self):
        osm = OsmXml()
        osm.way(100, square(0.002, 0.002, 0.001), {"tourism": "hotel"})
        self.building(osm, 1, rect_m(0.0021, 0.0021, 50, 40), {"building": "hotel"})
        self.building(osm, 2, rect_m(0.0028, 0.0028, 6, 5))
        self.assertEqual(self.hints(osm).elements, {})

    def test_site_that_is_itself_a_building_is_not_used_as_a_site(self):
        osm = OsmXml()
        outer = rect_m(0.002, 0.002, 30, 30)
        self.building(osm, 100, outer, {"building": "yes", "amenity": "fire_station"})
        self.building(osm, 1, rect_m(0.002 + metres(2), 0.002 + metres(2), 25, 25))
        self.assertEqual(self.hints(osm).elements, {})

def east_of(ring: list[tuple[float, float]], distance_m: float) -> tuple[float, float]:
    lons = [lon for lon, _ in ring]
    lats = [lat for _, lat in ring]
    return max(lons) + metres(distance_m), (min(lats) + max(lats)) / 2


class TestObstacleTier(_OsmCase):
    def test_tank_inside_an_untyped_footprint_gives_storage_tank_and_counts_the_rule(self):
        osm = OsmXml()
        ring = rect_m(0.002, 0.002, 20, 20)
        self.building(osm, 1, ring)
        result = self.hints(osm, obstacles=[faa_obstacles.Obstacle("TANK", *centre(ring), "1")])
        self.assertEqual(result.elements, {"w1": {"man_made": "storage_tank"}})
        self.assertEqual(result.rules["obstacle:tank"], 1)

    def test_silo_and_hangar_inside_give_storage_tank_and_aeroway_hangar(self):
        osm = OsmXml()
        silo = rect_m(0.002, 0.002, 20, 20)
        hangar = rect_m(0.004, 0.002, 20, 20)
        self.building(osm, 1, silo)
        self.building(osm, 2, hangar)
        obstacles = [
            faa_obstacles.Obstacle("SILO", *centre(silo), "1"),
            faa_obstacles.Obstacle("HANGAR", *centre(hangar), "1"),
        ]
        result = self.hints(osm, obstacles=obstacles)
        self.assertEqual(result.elements, {"w1": {"man_made": "storage_tank"}, "w2": {"aeroway": "hangar"}})
        self.assertEqual(dict(result.rules), {"obstacle:tank": 1, "obstacle:hangar": 1})

    def test_tank_10_metres_outside_joins_only_with_accuracy_1_or_2(self):
        cases = (
            ("1", {"w1": {"man_made": "storage_tank"}}),
            ("2", {"w1": {"man_made": "storage_tank"}}),
            ("4", {}),
            ("5", {}),
            ("", {}),
        )
        for accuracy, expected in cases:
            with self.subTest(accuracy=accuracy):
                osm = OsmXml()
                ring = rect_m(0.002, 0.002, 20, 20)
                self.building(osm, 1, ring)
                obstacle = faa_obstacles.Obstacle("TANK", *east_of(ring, 10), accuracy)
                self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, expected)

    def test_tank_16_metres_outside_gives_nothing(self):
        osm = OsmXml()
        ring = rect_m(0.002, 0.002, 20, 20)
        self.building(osm, 1, ring)
        obstacle = faa_obstacles.Obstacle("TANK", *east_of(ring, 16), "1")
        self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, {})

    def test_second_footprint_within_30_metres_blocks_the_nearest_and_one_at_31_does_not(self):
        for tags, second_m, expected in (
            (None, 25, {}),
            (TYPED, 25, {}),
            (None, 31, {"w1": {"man_made": "storage_tank"}}),
            (TYPED, 31, {"w1": {"man_made": "storage_tank"}}),
        ):
            with self.subTest(tags=tags, second_m=second_m):
                osm = OsmXml()
                first = rect_m(0.002, 0.002, 20, 20)
                self.building(osm, 1, first)
                point = east_of(first, 10)
                second = rect_m(point[0] + metres(second_m), 0.002, 20, 20)
                self.building(osm, 2, second, tags)
                obstacle = faa_obstacles.Obstacle("TANK", *point, "1")
                self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, expected)

    def test_tank_inside_a_typed_footprint_with_an_untyped_one_10_metres_away_gives_nothing(self):
        osm = OsmXml()
        typed = rect_m(0.002, 0.002, 20, 20)
        self.building(osm, 1, typed, TYPED)
        point = centre(typed)
        self.building(osm, 2, rect_m(point[0] + metres(10), point[1], 4, 4))
        obstacle = faa_obstacles.Obstacle("TANK", *point, "1")
        self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, {})

    def test_tank_inside_a_small_untyped_footprint_inside_a_larger_typed_one_types_the_small_one(self):
        osm = OsmXml()
        self.building(osm, 1, rect_m(0.002, 0.002, 60, 60), TYPED)
        small = rect_m(0.002 + metres(20), 0.002 + metres(20), 20, 20)
        self.building(osm, 2, small)
        obstacle = faa_obstacles.Obstacle("TANK", *centre(small), "1")
        self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, {"w2": {"man_made": "storage_tank"}})

    def test_tank_10_metres_from_a_grouping_relations_outline_way_types_both_keys(self):
        osm = OsmXml()
        outline = square(0.002, 0.002, 0.0002)
        osm.way(10, outline, UNTYPED)
        osm.way(5, square(0.00205, 0.00205, 0.00005), {"building:part": "yes"})
        osm.relation(20, [("w", 10, "outline"), ("w", 5, "part")], {"type": "building"})
        obstacle = faa_obstacles.Obstacle("TANK", *east_of(outline, 10), "1")
        result = self.hints(osm, obstacles=[obstacle])
        self.assertEqual(result.elements, {"r20": {"man_made": "storage_tank"}, "w10": {"man_made": "storage_tank"}})

    def test_obstacle_outside_the_coverage_gives_nothing(self):
        osm = OsmXml()
        tower_lon, tower_lat = TOWER
        ring = rect_m(tower_lon + metres(2985), tower_lat - 5 / METRES_PER_DEG_LAT, 10, 10)
        self.building(osm, 1, ring)
        obstacle = faa_obstacles.Obstacle("TANK", tower_lon + metres(3005), tower_lat, "1")
        self.assertEqual(self.hints(osm, boundary=None, obstacles=[obstacle]).elements, {})

    def test_fire_station_node_and_tank_in_one_footprint_give_the_fire_station_and_no_conflict(self):
        osm = OsmXml()
        ring = rect_m(0.002, 0.002, 20, 20)
        self.building(osm, 1, ring)
        osm.node(*centre(ring), FIRE)
        obstacle = faa_obstacles.Obstacle("TANK", *centre(ring), "1")
        result = self.hints(osm, obstacles=[obstacle])
        self.assertEqual(result.elements, {"w1": {"amenity": "fire_station"}})
        self.assertEqual(result.conflicts, [])
        self.assertEqual(result.rules["node:fire_station"], 1)
        self.assertNotIn("obstacle:tank", result.rules)

    def test_cargo_named_shed_with_a_hangar_row_gives_a_hangar(self):
        osm = OsmXml()
        shed = rect_m(0.004, 0.004, 40, 40)
        self.building(osm, 1, shed, {"building": "yes", "name": "Cargo Shed"})
        obstacle = faa_obstacles.Obstacle("HANGAR", *centre(shed), "1")
        result = self.hints(osm, obstacles=[obstacle])
        self.assertEqual(result.elements, {"w1": {"aeroway": "hangar"}})
        self.assertEqual(result.rules["obstacle:hangar"], 1)

    def test_ctrl_twr_in_600_square_metre_footprint_types_it_and_601_does_not(self):
        cases = (
            (0.0001796, 0.0002714, {"w1": {"building": "control_tower"}}),
            (0.00018, 0.0002714, {}),
        )
        for dlon, dlat, expected in cases:
            with self.subTest(dlon=dlon, dlat=dlat):
                osm = OsmXml()
                ring = [(0.002, 0.002), (0.002 + dlon, 0.002), (0.002 + dlon, 0.002 + dlat), (0.002, 0.002 + dlat)]
                self.building(osm, 1, ring)
                obstacle = faa_obstacles.Obstacle("CTRL TWR", *centre(ring), "1")
                self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, expected)

    def test_ctrl_twr_counts_only_when_the_height_tag_is_not_below_10_metres(self):
        control_tower = {"w1": {"building": "control_tower"}}
        cases = (
            ("9", {}),
            ("10", control_tower),
            (None, control_tower),
            ("30 ft", control_tower),
        )
        for height, expected in cases:
            with self.subTest(height=height):
                osm = OsmXml()
                ring = rect_m(0.002, 0.002, 20, 20)
                tags = UNTYPED if height is None else {"building": "yes", "height": height}
                self.building(osm, 1, ring, tags)
                obstacle = faa_obstacles.Obstacle("CTRL TWR", *centre(ring), "1")
                self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, expected)

    def test_ctrl_twr_types_a_building_yes_man_made_tower_floor(self):
        osm = OsmXml()
        ring = rect_m(0.002, 0.002, 20, 20)
        self.building(osm, 1, ring, {"building": "yes", "man_made": "tower"})
        obstacle = faa_obstacles.Obstacle("CTRL TWR", *centre(ring), "1")
        result = self.hints(osm, obstacles=[obstacle])
        self.assertEqual(result.elements, {"w1": {"building": "control_tower"}})
        self.assertEqual(result.rules["obstacle:control_tower"], 1)

    def test_tank_gives_nothing_in_a_building_yes_man_made_tower_floor(self):
        osm = OsmXml()
        ring = rect_m(0.002, 0.002, 20, 20)
        self.building(osm, 1, ring, {"building": "yes", "man_made": "tower"})
        obstacle = faa_obstacles.Obstacle("TANK", *centre(ring), "1")
        self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, {})

    def test_ctrl_twr_gives_nothing_when_the_tower_building_is_typed_otherwise(self):
        cases = (
            {"building": "yes", "man_made": "tower", "amenity": "school"},
            {"building": "tower", "man_made": "tower"},
        )
        for tags in cases:
            with self.subTest(tags=tags):
                osm = OsmXml()
                ring = rect_m(0.002, 0.002, 20, 20)
                self.building(osm, 1, ring, tags)
                obstacle = faa_obstacles.Obstacle("CTRL TWR", *centre(ring), "1")
                self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, {})

    def test_shop_node_outside_the_fence_in_a_man_made_tower_building_gives_nothing(self):
        osm = OsmXml()
        ring = rect_m(OUTSIDE_LON, 0.002, 20, 20)
        self.building(osm, 1, ring, {"building": "yes", "man_made": "tower"})
        osm.node(*centre(ring), {"shop": "convenience"})
        self.assertEqual(self.hints(osm).elements, {})

    def test_tank_and_ctrl_twr_in_one_100_square_metre_footprint_give_control_tower_and_one_conflict(self):
        osm = OsmXml()
        ring = rect_m(0.002, 0.002, 10, 10)
        self.building(osm, 1, ring)
        lon, lat = centre(ring)
        obstacles = [
            faa_obstacles.Obstacle("TANK", lon, lat, "1"),
            faa_obstacles.Obstacle("CTRL TWR", lon, lat, "1"),
        ]
        result = self.hints(osm, obstacles=obstacles)
        self.assertEqual(result.elements, {"w1": {"building": "control_tower"}})
        self.assertEqual(result.rules["obstacle:control_tower"], 1)
        self.assertEqual(len(result.conflicts), 1)
        self.assertEqual(result.conflicts[0].key, "w1")
        self.assertEqual(result.conflicts[0].tier, "obstacle")
        self.assertEqual(result.conflicts[0].classes, ("control_tower", "tank"))

    def test_shared_geometry_types_only_the_untyped_building_in_either_read_order(self):
        for hangar_id, untyped_id in ((1, 2), (2, 1)):
            with self.subTest(hangar_id=hangar_id):
                osm = OsmXml()
                ring = rect_m(0.002, 0.002, 20, 20)
                self.building(osm, hangar_id, ring, {"building": "hangar"})
                self.building(osm, untyped_id, ring)
                obstacle = faa_obstacles.Obstacle("TANK", *centre(ring), "1")
                result = self.hints(osm, obstacles=[obstacle])
                self.assertEqual(result.elements, {f"w{untyped_id}": {"man_made": "storage_tank"}})

    def test_ctrl_twr_counts_only_when_the_readable_top_is_not_below_10_metres(self):
        cases = (("1", {}), ("3", {}), ("4", {"w1": {"building": "control_tower"}}))
        for levels, expected in cases:
            with self.subTest(levels=levels):
                osm = OsmXml()
                ring = rect_m(0.002, 0.002, 20, 20)
                self.building(osm, 1, ring, {"building": "yes", "building:levels": levels})
                obstacle = faa_obstacles.Obstacle("CTRL TWR", *centre(ring), "1")
                self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, expected)

    def test_ctrl_twr_height_tag_wins_over_building_levels(self):
        osm = OsmXml()
        ring = rect_m(0.002, 0.002, 20, 20)
        self.building(osm, 1, ring, {"building": "yes", "height": "12", "building:levels": "1"})
        obstacle = faa_obstacles.Obstacle("CTRL TWR", *centre(ring), "1")
        self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, {"w1": {"building": "control_tower"}})

    def test_ctrl_twr_in_a_34_square_metre_footprint_is_blocked_by_a_second_building_from_29_metres(self):
        for min_height, expected in (("29.5", {}), ("3", {"w1": {"building": "control_tower"}})):
            with self.subTest(min_height=min_height):
                osm = OsmXml()
                base = rect_m(0.002, 0.002, 5.79, 5.91)
                self.building(osm, 1, base, {"building": "yes", "height": "29.5"})
                inner = rect_m(0.002 + metres(3.5), 0.002 + metres(3), 1.5, 1.5)
                self.building(osm, 2, inner, {"building": "yes", "min_height": min_height})
                obstacle = faa_obstacles.Obstacle("CTRL TWR", 0.002 + metres(1), 0.002 + metres(1), "1")
                self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, expected)

    def test_ctrl_twr_is_blocked_by_a_tower_part_inside_its_footprint(self):
        osm = OsmXml()
        base = rect_m(0.002, 0.002, 20, 20)
        self.building(osm, 1, base)
        part = rect_m(0.002 + metres(14), 0.002 + metres(14), 2, 2)
        osm.way(2, part, {"building:part": "yes", "aeroway": "tower"})
        obstacle = faa_obstacles.Obstacle("CTRL TWR", 0.002 + metres(2), 0.002 + metres(2), "1")
        self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, {})

    def test_ctrl_twr_passes_over_an_untagged_part_starting_at_the_ground(self):
        osm = OsmXml()
        base = rect_m(0.002, 0.002, 20, 20)
        self.building(osm, 1, base)
        part = rect_m(0.002 + metres(14), 0.002 + metres(14), 2, 2)
        osm.way(2, part, {"building:part": "yes", "min_height": "0"})
        obstacle = faa_obstacles.Obstacle("CTRL TWR", 0.002 + metres(2), 0.002 + metres(2), "1")
        self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, {"w1": {"building": "control_tower"}})

    def test_tank_and_silo_give_nothing_over_3000_square_metres_while_hangar_does(self):
        cases = (
            ("TANK", 0.0008982, 0.0002714, {"w1": {"man_made": "storage_tank"}}),
            ("TANK", 0.0009013, 0.0002714, {}),
            ("SILO", 0.0009013, 0.0002714, {}),
        )
        for kind, dlon, dlat, expected in cases:
            with self.subTest(kind=kind, dlon=dlon):
                osm = OsmXml()
                ring = [(0.002, 0.002), (0.002 + dlon, 0.002), (0.002 + dlon, 0.002 + dlat), (0.002, 0.002 + dlat)]
                self.building(osm, 1, ring)
                obstacle = faa_obstacles.Obstacle(kind, *centre(ring), "1")
                self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, expected)
        osm = OsmXml()
        ring = rect_m(0.002, 0.002, 100, 50)
        self.building(osm, 1, ring)
        hangar = faa_obstacles.Obstacle("HANGAR", *centre(ring), "1")
        self.assertEqual(self.hints(osm, obstacles=[hangar]).elements, {"w1": {"aeroway": "hangar"}})

    def test_ctrl_twr_gives_nothing_in_a_man_made_tower_already_tagged_a_tower(self):
        osm = OsmXml()
        ring = rect_m(0.002, 0.002, 20, 20)
        self.building(osm, 1, ring, {"building": "yes", "man_made": "tower", "tower:type": "aircraft_control"})
        obstacle = faa_obstacles.Obstacle("CTRL TWR", *centre(ring), "1")
        self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, {})

    def test_ctrl_twr_in_a_grouping_relation_gives_its_lower_part_a_tower_shaft(self):
        osm = OsmXml()
        outline = rect_m(0.002, 0.002, 10, 10)
        osm.way(10, outline, UNTYPED)
        low = rect_m(0.002 + metres(1), 0.002 + 1 / METRES_PER_DEG_LAT, 2, 2)
        high = rect_m(0.002 + metres(5), 0.002 + 5 / METRES_PER_DEG_LAT, 2, 2)
        osm.way(11, low, {"building:part": "yes", "height": "12"})
        osm.way(12, high, {"building:part": "yes", "height": "60"})
        osm.relation(1, [("w", 10, "outline"), ("w", 11, "part"), ("w", 12, "part")], {"type": "building"})
        obstacle = faa_obstacles.Obstacle("CTRL TWR", 0.002 + metres(8), 0.002 + 2 / METRES_PER_DEG_LAT, "1")
        result = self.hints(osm, obstacles=[obstacle])
        self.assertEqual(
            result.elements,
            {
                "r1": {"building": "control_tower"},
                "w10": {"building": "control_tower"},
                "pw11": {"building": "tower_shaft"},
            },
        )
        self.assertEqual(result.rules["obstacle:control_tower"], 2)
        self.assertEqual(result.rules["tower_shaft"], 1)

    def test_obstacle_distance_uses_the_airports_latitude_scale(self):
        boundary = {"polygons": [{"outer": [[0.0, 45.0], [0.01, 45.0], [0.01, 45.01], [0.0, 45.01], [0.0, 45.0]]}]}
        osm = OsmXml()
        ring = rect_m(0.002, 45.002, 20, 20)
        self.building(osm, 1, ring)
        lon = max(x for x, _ in ring) + 11 / (METRES_PER_DEG_LON * math.cos(math.radians(45.002)))
        lat = (min(y for _, y in ring) + max(y for _, y in ring)) / 2
        obstacle = faa_obstacles.Obstacle("TANK", lon, lat, "1")
        self.assertEqual(self.hints(osm, boundary=boundary, obstacles=[obstacle]).elements, {"w1": {"man_made": "storage_tank"}})

    def test_site_hint_beats_an_obstacle_in_the_same_footprint(self):
        osm = OsmXml()
        osm.way(100, square(0.002, 0.002, 0.001), FIRE)
        ring = rect_m(0.0021, 0.0021, 30, 30)
        self.building(osm, 1, ring)
        obstacle = faa_obstacles.Obstacle("TANK", *centre(ring), "1")
        result = self.hints(osm, obstacles=[obstacle])
        self.assertEqual(result.elements, {"w1": {"amenity": "fire_station"}})
        self.assertEqual(result.rules["site:fire_station"], 1)
        self.assertNotIn("obstacle:tank", result.rules)

    def test_man_made_tower_building_outside_the_coverage_gets_nothing(self):
        tower_lon, tower_lat = TOWER
        osm = OsmXml()
        ring = rect_m(tower_lon + metres(3000.5), tower_lat - 5 / METRES_PER_DEG_LAT, 10, 10)
        self.building(osm, 1, ring, {"building": "yes", "man_made": "tower"})
        obstacle = faa_obstacles.Obstacle("CTRL TWR", tower_lon + metres(2995), tower_lat, "1")
        self.assertEqual(self.hints(osm, boundary=None, obstacles=[obstacle]).elements, {})

    def test_man_made_tower_buildings_still_count_as_typed_in_site_sizes(self):
        osm = OsmXml()
        osm.way(100, square(0.002, 0.002, 0.001), FIRE)
        self.building(osm, 1, rect_m(0.0021, 0.0021, 40, 40), {"building": "yes", "man_made": "tower"})
        self.building(osm, 2, rect_m(0.0026, 0.0026, 15, 15))
        self.assertEqual(self.hints(osm).elements, {})

    def test_hangar_and_ctrl_twr_in_one_footprint_give_control_tower_and_one_conflict(self):
        osm = OsmXml()
        ring = rect_m(0.002, 0.002, 10, 10)
        self.building(osm, 1, ring)
        lon, lat = centre(ring)
        obstacles = [
            faa_obstacles.Obstacle("HANGAR", lon, lat, "1"),
            faa_obstacles.Obstacle("CTRL TWR", lon, lat, "1"),
        ]
        result = self.hints(osm, obstacles=obstacles)
        self.assertEqual(result.elements, {"w1": {"building": "control_tower"}})
        self.assertEqual(result.rules["obstacle:control_tower"], 1)
        self.assertEqual(len(result.conflicts), 1)
        self.assertEqual(result.conflicts[0].tier, "obstacle")
        self.assertEqual(result.conflicts[0].classes, ("control_tower", "hangar"))

    def test_tank_inside_a_footprint_with_height_8_gives_storage_tank(self):
        osm = OsmXml()
        ring = rect_m(0.002, 0.002, 20, 20)
        self.building(osm, 1, ring, {"building": "yes", "height": "8"})
        obstacle = faa_obstacles.Obstacle("TANK", *centre(ring), "1")
        self.assertEqual(self.hints(osm, obstacles=[obstacle]).elements, {"w1": {"man_made": "storage_tank"}})


class TestCargoTier(_OsmCase):
    def test_cargo_named_building_under_1500_square_metres_inside_the_fence_gives_nothing(self):
        osm = OsmXml()
        self.building(osm, 1, rect_m(0.002, 0.002, 40, 35), {"building": "yes", "name": "Cargo"})
        self.assertEqual(self.hints(osm).elements, {})


class TestCoverage(_OsmCase):
    def test_building_outside_the_coverage_polygon_gets_nothing(self):
        osm = OsmXml()
        near = rect_m(OUTSIDE_LON, 0.002, 20, 20)
        self.building(osm, 1, near)
        osm.node(*centre(near), FIRE)
        far = rect_m(0.025, 0.002, 20, 20)
        self.building(osm, 2, far)
        osm.node(*centre(far), FIRE)
        self.assertEqual(self.hints(osm).elements, {"w1": {"amenity": "fire_station"}})

    def test_airport_without_a_boundary_uses_the_3_km_circle_and_runs_no_inside_rule(self):
        osm = OsmXml()
        cargo = rect_m(0.004, 0.004, 40, 40)
        self.building(osm, 1, cargo, {"building": "yes", "name": "Cargo Building 5"})
        near_shop = rect_m(0.005 + metres(2000), 0.005, 20, 20)
        self.building(osm, 2, near_shop)
        osm.node(*centre(near_shop), {"shop": "car"})
        far_shop = rect_m(0.005 + metres(4000), 0.005, 20, 20)
        self.building(osm, 3, far_shop)
        osm.node(*centre(far_shop), {"shop": "car"})
        self.assertEqual(self.hints(osm, boundary=None).elements, {"w2": {"building": "retail"}})
        # With the fence, the same cargo shed is inside and typed; the shops are past the 1 km margin.
        self.assertEqual(self.hints(osm).elements, {"w1": {"building": "warehouse"}})


class TestGroupingRelations(_OsmCase):
    """The outline-table cases: a grouping relation's typed outline gives its tags under r<id>."""

    def test_typed_outline_way_gives_only_the_hint_keys(self):
        osm = OsmXml()
        outline_tags = {
            "building": "transportation",
            "aeroway": "terminal",
            "height": "40",
            "building:levels": "5",
            "name": "International Terminal",
            "roof:shape": "flat",
        }
        osm.way(10, square(0.002, 0.002, 0.001), outline_tags)
        osm.way(11, square(0.0021, 0.0021, 0.0001), {"building:part": "yes"})
        osm.relation(1, [("w", 10, "outline"), ("w", 11, "part")], {"type": "building"})
        result = self.hints(osm)
        self.assertEqual(
            result.elements,
            {"r1": {"aeroway": "terminal", "building": "transportation"}},
        )
        self.assertEqual(result.groups["kept"], 1)

    def test_outline_with_only_building_yes_gives_no_outline_hint(self):
        osm = OsmXml()
        osm.way(20, square(0.002, 0.002, 0.001), {"building": "yes", "height": "12"})
        osm.way(21, square(0.0021, 0.0021, 0.0001), {"building:part": "yes"})
        osm.relation(2, [("w", 20, "outline"), ("w", 21, "part")], {"type": "building"})
        result = self.hints(osm)
        self.assertEqual(result.elements, {})
        self.assertEqual(result.groups["outline_untyped"], 1)

    def test_relation_with_two_outline_members_gets_nothing_and_is_counted(self):
        osm = OsmXml()
        osm.way(30, square(0.002, 0.002, 0.001), TYPED)
        osm.way(31, square(0.004, 0.004, 0.001), TYPED)
        osm.way(32, square(0.0021, 0.0021, 0.0001), {"building:part": "yes"})
        osm.relation(3, [("w", 30, "outline"), ("w", 31, "outline"), ("w", 32, "part")], {"type": "building"})
        result = self.hints(osm)
        self.assertEqual(result.elements, {})
        self.assertEqual(result.groups["several_outlines"], 1)

    def test_relation_with_all_parts_outside_the_coverage_gets_nothing(self):
        osm = OsmXml()
        osm.way(40, square(0.05, 0.05, 0.001), TYPED)
        osm.way(41, square(0.0501, 0.0501, 0.0001), {"building:part": "yes"})
        osm.way(42, square(0.0503, 0.0503, 0.0001), {"building:part": "yes"})
        osm.relation(4, [("w", 40, "outline"), ("w", 41, "part"), ("w", 42, "part")], {"type": "building"})
        result = self.hints(osm)
        self.assertEqual(result.elements, {})
        self.assertEqual(result.groups["outside_coverage"], 1)

    def test_outline_that_is_a_relation_is_read(self):
        osm = OsmXml()
        osm.way(50, square(0.002, 0.002, 0.001), {})
        osm.way(51, square(0.0021, 0.0021, 0.0001), {"building:part": "yes"})
        osm.relation(50, [("w", 50, "outer")], {"type": "multipolygon", "building": "hangar"})
        osm.relation(5, [("r", 50, "outline"), ("w", 51, "part")], {"type": "building"})
        result = self.hints(osm)
        self.assertEqual(result.elements, {"r5": {"building": "hangar"}})
        self.assertEqual(result.groups["kept"], 1)

    def test_parts_inside_decide_even_when_the_outline_is_outside(self):
        osm = OsmXml()
        osm.way(60, square(0.05, 0.05, 0.001), TYPED)
        osm.way(61, square(0.0021, 0.0021, 0.0001), {"building:part": "yes"})
        osm.relation(6, [("w", 60, "outline"), ("w", 61, "part")], {"type": "building"})
        result = self.hints(osm)
        self.assertEqual(result.elements, {"r6": TYPED})
        self.assertEqual(result.groups["kept"], 1)

    def test_outline_inside_with_parts_outside_gets_nothing(self):
        osm = OsmXml()
        osm.way(62, square(0.002, 0.002, 0.001), TYPED)
        osm.way(63, square(0.0501, 0.0501, 0.0001), {"building:part": "yes"})
        osm.relation(7, [("w", 62, "outline"), ("w", 63, "part")], {"type": "building"})
        result = self.hints(osm)
        self.assertEqual(result.elements, {})
        self.assertEqual(result.groups["outside_coverage"], 1)

    def test_amenity_typed_outline_is_kept(self):
        osm = OsmXml()
        outline_tags = {"building": "yes", "amenity": "fire_station", "name": "Fire Station 1"}
        osm.way(70, square(0.002, 0.002, 0.001), outline_tags)
        osm.way(71, square(0.0021, 0.0021, 0.0001), {"building:part": "yes"})
        osm.relation(8, [("w", 70, "outline"), ("w", 71, "part")], {"type": "building"})
        result = self.hints(osm)
        self.assertEqual(result.elements, {"r8": {"amenity": "fire_station", "building": "yes"}})
        self.assertEqual(result.groups["kept"], 1)

    def test_typed_grouping_relation_gets_no_entry(self):
        osm = OsmXml()
        osm.way(90, square(0.002, 0.002, 0.001), TYPED)
        osm.way(91, square(0.0021, 0.0021, 0.0001), {"building:part": "yes"})
        osm.relation(10, [("w", 90, "outline"), ("w", 91, "part")], {"type": "building", "building": "hangar"})
        result = self.hints(osm)
        self.assertEqual(result.elements, {})
        self.assertEqual(result.groups["relation_typed"], 1)

    def test_outline_typed_only_by_shop_gets_no_entry(self):
        osm = OsmXml()
        outline = rect_m(OUTSIDE_LON + 0.0005, 0.0025, 20, 15)
        osm.way(92, outline, {"building": "yes", "shop": "supermarket"})
        # A fire-station node would type the outline through the joins if the relation reached them.
        osm.node(*centre(outline), FIRE)
        osm.way(93, rect_m(OUTSIDE_LON + 0.0005 + metres(2), 0.0025, 5, 5), {"building:part": "yes"})
        osm.relation(11, [("w", 92, "outline"), ("w", 93, "part")], {"type": "building"})
        result = self.hints(osm)
        self.assertEqual(result.elements, {})
        self.assertEqual(result.groups["outline_unread"], 1)

    def outline_result(self, outline_tags: dict):
        osm = OsmXml()
        osm.way(94, square(0.002, 0.002, 0.001), outline_tags)
        osm.way(95, square(0.0021, 0.0021, 0.0001), {"building:part": "yes"})
        osm.relation(12, [("w", 94, "outline"), ("w", 95, "part")], {"type": "building"})
        return self.hints(osm)

    def test_control_tower_outline_keeps_its_tower_tags_in_the_hint(self):
        for tags in (
            {"building": "yes", "man_made": "tower", "tower:type": "air_traffic_control"},
            {"building": "yes", "tower:type": "aircraft_control"},
            {"building": "yes", "service": "aircraft_control"},
        ):
            with self.subTest(tags=tags):
                result = self.outline_result(tags)
                self.assertEqual(result.elements, {"r12": tags})
                self.assertEqual(result.groups["kept"], 1)

    def test_control_tower_outline_that_also_has_a_shop_is_kept(self):
        result = self.outline_result({"building": "yes", "shop": "gift", "service": "aircraft_control"})
        self.assertEqual(result.elements, {"r12": {"building": "yes", "service": "aircraft_control"}})
        self.assertEqual(result.groups["kept"], 1)

    def test_outline_with_only_a_communication_tower_type_is_untyped(self):
        result = self.outline_result({"building": "yes", "tower:type": "communication"})
        self.assertEqual(result.elements, {})
        self.assertEqual(result.groups["outline_untyped"], 1)

    def test_relation_with_no_outline_is_skipped_and_counted(self):
        osm = OsmXml()
        osm.way(80, square(0.0021, 0.0021, 0.0001), {"building:part": "yes"})
        osm.relation(9, [("w", 80, "part")], {"type": "building"})
        result = self.hints(osm)
        self.assertEqual(result.elements, {})
        self.assertEqual(result.groups["no_outline"], 1)


# The KSFO shape: a cab part over a wider shaft part, both on the airport.
CAB = {"building:part": "yes", "aeroway": "tower", "man_made": "tower", "min_height": "60", "height": "67.36"}
SHAFT = {"building:part": "yes", "height": "60"}
SHAFT_HINT = {"building": "tower_shaft"}
CAB_RING = rect_m(0.005, 0.005, 15, 15)
SHAFT_RING = rect_m(0.005 - metres(3), 0.005 - metres(3), 21, 21)


class TestTowerShafts(_OsmCase):
    """The untyped part directly under a control tower's cab part is typed as its shaft."""

    def shaft_hints(self, cab: dict = CAB, shaft: dict = SHAFT) -> dict:
        osm = OsmXml()
        osm.way(1, CAB_RING, cab)
        osm.way(2, SHAFT_RING, shaft)
        return self.hints(osm).elements

    def test_part_whose_top_is_the_cabs_foot_is_the_shaft_and_is_counted(self):
        osm = OsmXml()
        osm.way(1, CAB_RING, CAB)
        osm.way(2, SHAFT_RING, SHAFT)
        result = self.hints(osm)
        self.assertEqual(result.elements, {"pw2": SHAFT_HINT})
        self.assertEqual(dict(result.rules), {"tower_shaft": 1})

    def test_shaft_top_may_miss_the_cabs_foot_by_up_to_a_metre(self):
        self.assertEqual(self.shaft_hints(shaft=SHAFT | {"height": "60.9"}), {"pw2": SHAFT_HINT})
        self.assertEqual(self.shaft_hints(shaft=SHAFT | {"height": "61.1"}), {})
        self.assertEqual(self.shaft_hints(shaft=SHAFT | {"height": "59.1"}), {"pw2": SHAFT_HINT})
        self.assertEqual(self.shaft_hints(shaft=SHAFT | {"height": "58.9"}), {})

    def test_each_control_tower_tag_makes_a_part_a_cab(self):
        raised = {"building:part": "yes", "min_height": "60"}
        for key, value in (
            ("aeroway", "tower"),
            ("aeroway", "control_tower"),
            ("building", "control_tower"),
            ("building:part", "control_tower"),
            ("service", "aircraft_control"),
            ("tower:type", "aircraft_control"),
            ("tower:type", "air_traffic_control"),
            ("tower:type", "airport_control"),
        ):
            with self.subTest(key=key, value=value):
                self.assertEqual(self.shaft_hints(cab=raised | {key: value}), {"pw2": SHAFT_HINT})

    def test_part_tagged_only_man_made_tower_is_no_cab(self):
        self.assertEqual(self.shaft_hints(cab={"building:part": "yes", "man_made": "tower", "min_height": "60"}), {})

    def test_shaft_that_is_typed_itself_gets_no_entry(self):
        self.assertEqual(self.shaft_hints(shaft=SHAFT | {"aeroway": "terminal"}), {})
        self.assertEqual(self.shaft_hints(shaft=SHAFT | {"building:part": "column"}), {})
        self.assertEqual(self.shaft_hints(shaft=SHAFT | {"service": "aircraft_control"}), {})

    def test_cab_without_a_raised_foot_has_no_shaft(self):
        grounded = {k: v for k, v in CAB.items() if k != "min_height"}
        self.assertEqual(self.shaft_hints(cab=grounded), {})
        self.assertEqual(self.shaft_hints(cab=CAB | {"min_height": "0"}, shaft=SHAFT | {"height": "0.5"}), {})

    def test_cab_with_no_part_under_it_gives_nothing(self):
        osm = OsmXml()
        osm.way(1, CAB_RING, CAB)
        osm.way(2, rect_m(0.007, 0.007, 21, 21), SHAFT)
        self.assertEqual(self.hints(osm).elements, {})

    def test_smaller_of_two_nested_parts_is_the_shaft(self):
        osm = OsmXml()
        osm.way(1, CAB_RING, CAB)
        osm.way(2, rect_m(0.005 - metres(20), 0.005 - metres(20), 60, 60), SHAFT)
        osm.way(3, SHAFT_RING, SHAFT)
        self.assertEqual(self.hints(osm).elements, {"pw3": SHAFT_HINT})

    def test_part_that_starts_at_or_above_the_cabs_foot_is_no_shaft(self):
        self.assertEqual(self.shaft_hints(shaft=SHAFT | {"min_height": "60"}), {})
        self.assertEqual(self.shaft_hints(shaft=SHAFT | {"min_height": "60.5", "height": "60.8"}), {})
        self.assertEqual(self.shaft_hints(shaft=SHAFT | {"min_height": "20"}), {"pw2": SHAFT_HINT})

    def test_heights_are_metres_with_an_optional_unit_and_nothing_else(self):
        self.assertEqual(self.shaft_hints(cab=CAB | {"min_height": "60 m"}, shaft=SHAFT | {"height": "60.5"}), {"pw2": SHAFT_HINT})
        self.assertEqual(self.shaft_hints(shaft=SHAFT | {"height": "200 ft"}), {})
        self.assertEqual(self.shaft_hints(shaft=SHAFT | {"height": "59-61"}), {})
        self.assertEqual(self.shaft_hints(cab=CAB | {"min_height": "200 ft"}), {})
        self.assertEqual(self.shaft_hints(shaft=SHAFT | {"min_height": "10 ft"}), {})
        self.assertEqual(self.shaft_hints(shaft={"building:part": "yes"}), {})

    def test_shaft_from_a_multipolygon_relation_gets_a_relation_part_key(self):
        osm = OsmXml()
        osm.way(1, CAB_RING, CAB)
        osm.way(2, SHAFT_RING, {})
        osm.relation(9, [("w", 2, "outer")], SHAFT | {"type": "multipolygon"})
        self.assertEqual(self.hints(osm).elements, {"pr9": SHAFT_HINT})

    def test_shaft_outside_the_coverage_gets_nothing(self):
        osm = OsmXml()
        osm.way(1, rect_m(0.025, 0.005, 15, 15), CAB)
        osm.way(2, rect_m(0.025 - metres(3), 0.005 - metres(3), 21, 21), SHAFT)
        self.assertEqual(self.hints(osm).elements, {})

    def test_planet_filter_keeps_building_parts(self):
        self.assertIn("nwr/building:part", bbt.FILTER_EXPRESSIONS)


class TestTowerRelationShafts(_OsmCase):
    """In a control tower mapped as a grouping relation, every untyped part below the highest top is the shaft."""

    TOWER_OUTLINE = {"building": "yes", "aeroway": "tower"}

    def relation(self, parts: list[dict], outline: dict = TOWER_OUTLINE, own: dict | None = None, lon: float = 0.005) -> OsmXml:
        """A grouping relation 1 over outline way 10 and part ways 11, 12, ... of falling size, all around one point."""
        osm = OsmXml()
        osm.way(10, rect_m(lon, 0.005, 40, 40), outline)
        return self.group(osm, parts, [("w", 10, "outline")], own, lon)

    def group(self, osm: OsmXml, parts: list[dict], members: list[tuple], own: dict | None = None, lon: float = 0.005) -> OsmXml:
        """Adds part ways 11, 12, ... and a grouping relation 1 over them and the given members."""
        members = list(members)
        for index, tags in enumerate(parts):
            osm.way(11 + index, rect_m(lon, 0.005, 30 - 5 * index, 30 - 5 * index), {"building:part": "yes"} | tags)
            members.append(("w", 11 + index, "part"))
        osm.relation(1, members, {"type": "building"} | (own or {}))
        return osm

    def assert_shafts(self, osm: OsmXml, *ways: int) -> None:
        """The part entries are exactly these ways' shaft hints, each counted once."""
        result = self.hints(osm)
        found = {key: hint for key, hint in result.elements.items() if key.startswith("p")}
        self.assertEqual(found, {f"pw{way}": SHAFT_HINT for way in ways})
        self.assertEqual(result.rules["tower_shaft"], len(ways))

    def test_parts_below_the_topmost_by_levels_are_shafts(self):
        levels = [{"building:levels": "1"}, {"building:levels": "4"}, {"building:levels": "5"}]
        self.assert_shafts(self.relation(levels), 11, 12)

    def test_tower_tag_on_the_relation_itself_counts_though_it_types_the_relation(self):
        levels = [{"building:levels": "1"}, {"building:levels": "4"}, {"building:levels": "5"}]
        osm = self.relation(levels, outline=UNTYPED, own={"aeroway": "tower"})
        self.assert_shafts(osm, 11, 12)
        result = self.hints(osm)
        self.assertEqual(result.groups["relation_typed"], 1)
        self.assertNotIn("r1", result.elements)

    def test_heights_rank_the_parts_and_win_over_levels(self):
        self.assert_shafts(self.relation([{"height": "12"}, {"height": "60 m"}]), 11)
        self.assert_shafts(self.relation([{"height": "12", "building:levels": "30"}, {"building:levels": "5"}]), 11)

    def test_relation_with_a_tagged_cab_part_is_left_to_the_cab_rule(self):
        cab = {"aeroway": "tower", "min_height": "60", "height": "67"}
        self.assert_shafts(self.relation([{"height": "10"}, {"height": "60"}, cab]), 12)

    def test_one_readable_top_gives_nothing(self):
        self.assert_shafts(self.relation([{"height": "12"}, {"height": "200 ft"}]))

    def test_part_with_no_readable_top_is_a_shaft_once_the_topmost_is_known(self):
        self.assert_shafts(self.relation([{"height": "12"}, {"height": "60"}, {"building:levels": "4;5"}]), 11, 13)

    def test_typed_lower_part_gets_no_entry(self):
        self.assert_shafts(self.relation([{"height": "12", "aeroway": "terminal"}, {"height": "60"}]))

    def test_every_part_at_the_highest_top_is_topmost(self):
        self.assert_shafts(self.relation([{"height": "60"}, {"height": "60"}, {"height": "12"}]), 13)
        self.assert_shafts(self.relation([{"height": "90"}, {"building:levels": "30"}, {"height": "12"}]), 13)

    def test_parts_that_all_reach_the_same_top_give_nothing(self):
        slab = {"min_height": "80", "height": "90"}
        self.assert_shafts(self.relation([slab] * 4))
        self.assert_shafts(self.relation([slab, slab, {"height": "200 ft"}]))

    def test_cab_that_is_a_relation_part_leaves_the_shaft_to_the_cab_rule(self):
        osm = OsmXml()
        osm.way(10, rect_m(0.005, 0.005, 40, 40), self.TOWER_OUTLINE)
        osm.way(20, CAB_RING, {})
        osm.relation(2, [("w", 20, "outer")], CAB | {"type": "multipolygon"})
        self.assert_shafts(self.group(osm, [{"height": "10"}, {"height": "60"}], [("w", 10, "outline"), ("r", 2, "part")]), 12)

    def test_two_outlines_count_only_through_the_relations_own_tower_tag(self):
        parts = [{"height": "12"}, {"height": "60"}]
        for own, shafts in ((None, ()), ({"aeroway": "tower"}, (11,))):
            with self.subTest(own=own):
                osm = OsmXml()
                osm.way(10, rect_m(0.005, 0.005, 40, 40), self.TOWER_OUTLINE)
                osm.way(30, rect_m(0.006, 0.005, 40, 40), self.TOWER_OUTLINE)
                self.assert_shafts(self.group(osm, parts, [("w", 10, "outline"), ("w", 30, "outline")], own), *shafts)

    def test_outline_missing_from_the_extract_gives_nothing(self):
        self.assert_shafts(self.group(OsmXml(), [{"height": "12"}, {"height": "60"}], [("w", 999, "outline")]))

    def test_tower_outline_that_is_a_relation_works_as_a_way_outline(self):
        osm = OsmXml()
        osm.way(10, rect_m(0.005, 0.005, 40, 40), {})
        osm.relation(2, [("w", 10, "outer")], self.TOWER_OUTLINE | {"type": "multipolygon"})
        self.assert_shafts(self.group(osm, [{"height": "12"}, {"height": "60"}], [("r", 2, "outline")]), 11)

    def test_typed_topmost_part_still_ranks_above_an_untyped_one(self):
        self.assert_shafts(self.relation([{"height": "12"}, {"height": "60", "aeroway": "terminal"}]), 11)

    def test_levels_list_is_not_read_as_its_first_number(self):
        self.assert_shafts(self.relation([{"building:levels": "4;5"}, {"height": "60"}]))

    def test_terminal_relation_gets_no_part_entry(self):
        self.assert_shafts(self.relation([{"height": "12"}, {"height": "60"}], outline=TYPED))

    def test_relation_with_all_parts_outside_the_coverage_gives_nothing(self):
        self.assert_shafts(self.relation([{"height": "12"}, {"height": "60"}], lon=0.05))

    def test_part_named_by_both_shaft_rules_is_counted_once(self):
        osm = self.relation([{"height": "60"}, {"height": "80"}])
        osm.way(20, rect_m(0.005, 0.005, 10, 10), CAB)
        self.assert_shafts(osm, 11)


class TestOutput(unittest.TestCase):
    META = {
        "generator": "scripts/shipping/data-generation/build-building-types.py",
        "licence": "ODbL 1.0",
        "osm": "planet-261123",
        "dof": "2026349",
    }
    OBSTACLE_LINE = "Obstacle data: FAA Digital Obstacle File, Federal Aviation Administration (aeronav.faa.gov)."

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.out = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def test_files_are_sort_keyed_lf_terminated_and_stale_airports_are_deleted(self):
        (self.out / "KOLD.json").write_bytes(b"{}\n")
        (self.out / "README.txt").write_bytes(b"keep\n")
        elements = {
            "KBBB": {"w2": {"building": "house"}, "r1": {"building": "house"}, "w10": {"amenity": "fire_station"}},
            "KAAA": {"w5": {"tourism": "hotel"}},
            "KEMP": {},
        }
        bbt.write_outputs(self.out, elements, self.META, [])
        self.assertEqual(sorted(p.name for p in self.out.iterdir()), ["KAAA.json", "KBBB.json", "README.txt", "index.json"])
        for name in ("KAAA.json", "KBBB.json", "index.json"):
            raw = (self.out / name).read_bytes()
            self.assertNotIn(b"\r", raw)
            self.assertTrue(raw.endswith(b"}\n"))
            document = json.loads(raw)
            expected = json.dumps(document, sort_keys=True, separators=(",", ":"), ensure_ascii=False) + "\n"
            self.assertEqual(raw.decode("utf-8"), expected)
        kbbb = json.loads((self.out / "KBBB.json").read_bytes())
        self.assertEqual(kbbb["_meta"], self.META)
        decoded = {key: kbbb["hints"][index] for key, index in kbbb["elements"].items()}
        self.assertEqual(decoded, elements["KBBB"])
        self.assertEqual(len(kbbb["hints"]), 2)

    def test_stale_lower_case_file_is_replaced_by_the_upper_case_name(self):
        (self.out / "kaaa.json").write_bytes(b"{}\n")
        bbt.write_outputs(self.out, {"KAAA": {"w5": {"tourism": "hotel"}}}, self.META, [])
        self.assertEqual(sorted(p.name for p in self.out.iterdir()), ["KAAA.json", "index.json"])
        kaaa = json.loads((self.out / "KAAA.json").read_bytes())
        self.assertEqual(kaaa["elements"], {"w5": 0})

    def test_index_lists_exactly_the_written_icaos_sorted_with_the_meta_and_an_empty_attribution(self):
        elements = {"KZZZ": {"w1": {"building": "house"}}, "KAAA": {"w1": {"building": "house"}}, "KEMP": {}}
        bbt.write_outputs(self.out, elements, self.META, [])
        index = json.loads((self.out / "index.json").read_bytes())
        self.assertEqual(index, {"_meta": self.META, "airports": ["KAAA", "KZZZ"], "attribution": []})

    def test_meta_carries_the_dof_cycle_alongside_the_planet(self):
        self.assertEqual(bbt.build_meta(Path("planet-261123.osm.pbf"), "2026349"), self.META)

    def test_index_lists_the_attribution_lines_it_is_given(self):
        elements = {"KAAA": {"w1": {"building": "control_tower"}}}
        bbt.write_outputs(self.out, elements, self.META, [self.OBSTACLE_LINE])
        index = json.loads((self.out / "index.json").read_bytes())
        self.assertEqual(index, {"_meta": self.META, "airports": ["KAAA"], "attribution": [self.OBSTACLE_LINE]})

    def test_attribution_holds_the_faa_line_only_when_an_obstacle_entry_shipped(self):
        obstacle = bbt.AirportHints(elements={"w1": {"man_made": "storage_tank"}}, rules=Counter({"obstacle:tank": 1}))
        self.assertEqual(bbt.build_attribution({"KAAA": obstacle}), [self.OBSTACLE_LINE])
        node = bbt.AirportHints(elements={"w1": {"amenity": "fire_station"}}, rules=Counter({"node:fire_station": 1}))
        self.assertEqual(bbt.build_attribution({"KAAA": node}), [])

    def test_report_last_line_names_faa_only_when_its_attribution_line_is_present(self):
        results = {"KAAA": bbt.AirportHints(elements={"w1": {"man_made": "storage_tank"}}, rules=Counter({"obstacle:tank": 1}))}
        sizes = {"KAAA.json": 10, "index.json": 5}
        airports = {"KAAA": bbt.make_airport("KAAA", None, TOWER)}
        for attribution, expected in (
            ([], "Attribution providers: OpenStreetMap"),
            ([self.OBSTACLE_LINE], "Attribution providers: OpenStreetMap, FAA"),
        ):
            with self.subTest(expected=expected):
                buffer = io.StringIO()
                with contextlib.redirect_stdout(buffer):
                    bbt.print_report(results, sizes, airports, attribution)
                self.assertEqual(buffer.getvalue().splitlines()[-1], expected)


OSMIUM_EXE = bbt.DEFAULT_OSMIUM


@unittest.skipUnless(OSMIUM_EXE.is_file(), f"osmium-tool not installed at {OSMIUM_EXE}")
class TestOsmiumSmoke(unittest.TestCase):
    """Stage 2 through the real osmium-tool: tags-filter, then extract --config with strategy smart."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    @staticmethod
    def _contents(path: Path) -> tuple[set[int], set[int]]:
        ways, relations = set(), set()
        for obj in osmium.FileProcessor(str(path)):
            if obj.is_way():
                ways.add(obj.id)
            elif obj.is_relation():
                relations.add(obj.id)
        return ways, relations

    def test_filter_then_extract_gives_each_airport_its_buildings(self):
        osm = OsmXml()
        # Airport A around (0, 0), airport B around (1, 1), each with two buildings and a grouping relation.
        osm.way(1, square(0.002, 0.002, 0.0002), UNTYPED)
        osm.way(2, square(0.006, 0.006, 0.0002), {"building": "hangar"})
        osm.way(3, square(1.002, 1.002, 0.0002), UNTYPED)
        osm.way(4, square(1.006, 1.006, 0.0002), {"amenity": "fire_station"})
        osm.way(5, square(0.0021, 0.0021, 0.00005), {"building:part": "yes"})
        osm.relation(20, [("w", 1, "outline"), ("w", 5, "part")], {"type": "building"})
        # A multipolygon building reaching out of A's box with a member way wholly outside it: smart keeps it whole.
        osm.way(6, [(0.009, 0.004), (0.02, 0.004), (0.02, 0.005), (0.009, 0.005)], {})
        osm.way(7, square(0.03, 0.004, 0.001), {})
        osm.relation(30, [("w", 6, "outer"), ("w", 7, "outer")], {"type": "multipolygon", "building": "yes"})
        # A grouping relation with a part inside A's box and its outline wholly outside it: types=building keeps the outline.
        osm.way(9, square(0.05, 0.05, 0.001), TYPED)
        osm.way(10, square(0.004, 0.008, 0.0001), {"building:part": "yes"})
        osm.relation(40, [("w", 9, "outline"), ("w", 10, "part")], {"type": "building"})
        # A road the planet filter drops.
        osm.way(8, [(0.003, 0.003), (0.004, 0.004)], {"highway": "service"}, closed=False)
        source = osm.write(self.tmp / "planet.osm")
        filtered = self.tmp / "filtered.osm.pbf"
        bbt.run_filter(OSMIUM_EXE, source, bbt.FILTER_EXPRESSIONS, filtered, True)
        airports = {"KAAA": bbt.make_airport("KAAA", BOUNDARY, TOWER), "KBBB": bbt.make_airport("KBBB", None, (1.005, 1.005))}
        bboxes = {icao: airport.coverage.bounds for icao, airport in airports.items()}
        extracts = bbt.run_extracts(OSMIUM_EXE, filtered, bboxes, self.tmp / "extracts", True)
        self.assertEqual(sorted(extracts), ["KAAA", "KBBB"])
        self.assertEqual(self._contents(extracts["KAAA"]), ({1, 2, 5, 6, 7, 9, 10}, {20, 30, 40}))
        self.assertEqual(self._contents(extracts["KBBB"]), ({3, 4}, set()))
        self.assertFalse((self.tmp / "extracts" / ".partial").exists())

    def _filtered_pair(self) -> Path:
        osm = OsmXml()
        osm.way(1, square(0.002, 0.002, 0.0002), UNTYPED)
        osm.way(2, square(0.006, 0.006, 0.0002), UNTYPED)
        osm.way(3, square(1.002, 1.002, 0.0002), UNTYPED)
        filtered = self.tmp / "filtered.osm.pbf"
        bbt.run_filter(OSMIUM_EXE, osm.write(self.tmp / "planet.osm"), bbt.FILTER_EXPRESSIONS, filtered, True)
        return filtered

    def test_changed_box_rebuilds_that_airports_extract_only(self):
        filtered = self._filtered_pair()
        extract_dir = self.tmp / "extracts"
        boxes = {"KAAA": (0.0, 0.0, 0.004, 0.004), "KBBB": (1.0, 1.0, 1.01, 1.01)}
        first = bbt.run_extracts(OSMIUM_EXE, filtered, boxes, extract_dir, False)
        self.assertEqual(self._contents(first["KAAA"])[0], {1})
        kbbb_time = first["KBBB"].stat().st_mtime_ns
        boxes["KAAA"] = (0.0, 0.0, 0.01, 0.01)
        second = bbt.run_extracts(OSMIUM_EXE, filtered, boxes, extract_dir, False)
        self.assertEqual(self._contents(second["KAAA"])[0], {1, 2})
        self.assertEqual(second["KBBB"].stat().st_mtime_ns, kbbb_time)
        manifest = json.loads((extract_dir / bbt.EXTRACTS_MANIFEST).read_text(encoding="utf-8"))
        self.assertEqual(manifest["KAAA"], [0.0, 0.0, 0.01, 0.01])

    def test_force_rebuilds_the_extracts(self):
        filtered = self._filtered_pair()
        extract_dir = self.tmp / "extracts"
        boxes = {"KAAA": (0.0, 0.0, 0.01, 0.01)}
        path = bbt.run_extracts(OSMIUM_EXE, filtered, boxes, extract_dir, False)["KAAA"]
        cut = path.stat().st_mtime_ns
        bbt.run_extracts(OSMIUM_EXE, filtered, boxes, extract_dir, False)
        self.assertEqual(path.stat().st_mtime_ns, cut, "reused without --force")
        bbt.run_extracts(OSMIUM_EXE, filtered, boxes, extract_dir, True)
        self.assertNotEqual(path.stat().st_mtime_ns, cut, "cut again with --force")


class TestExtractFailure(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def test_failed_extract_pass_leaves_no_extract_and_no_partial(self):
        extract_dir = self.tmp / "extracts"
        partial = extract_dir / ".partial"
        # A stub that writes a truncated extract into the pass's folder, as a killed osmium would, and exits 3.
        stub = self.tmp / "osmium-stub.cmd"
        stub.write_bytes(b"@echo off\r\n" + f'echo truncated> "{partial / "KAAA.osm.pbf"}"\r\n'.encode() + b"exit /b 3\r\n")
        source = self.tmp / "filtered.osm.pbf"
        source.write_bytes(b"filtered")
        with self.assertRaises(subprocess.CalledProcessError):
            bbt.run_extracts(stub, source, {"KAAA": (0.0, 0.0, 1.0, 1.0)}, extract_dir, True)
        self.assertFalse((extract_dir / "KAAA.osm.pbf").exists())
        self.assertFalse(partial.exists())
        self.assertEqual(sorted(os.listdir(extract_dir)), [])


class TestRegions(unittest.TestCase):
    def test_airports_group_into_the_cell_of_their_bbox_centre_and_a_region_bbox_is_the_union(self):
        bboxes = {
            "KSFO": (-122.5, 37.5, -122.3, 37.7),
            "KOAK": (-122.3, 37.6, -122.1, 37.8),
            "EGLL": (-0.5, 51.4, 0.3, 51.5),
            "LFPG": (2.5, 48.9, 2.6, 49.1),
            "SBGR": (-46.6, -23.5, -46.4, -23.3),
        }
        members, boxes = bbt.group_regions(bboxes)
        self.assertEqual(members, {"W130N30": ["KOAK", "KSFO"], "W010N50": ["EGLL"], "E000N40": ["LFPG"], "W050S30": ["SBGR"]})
        self.assertEqual(boxes["W130N30"], (-122.5, 37.5, -122.1, 37.8))
        self.assertEqual(boxes["W010N50"], (-0.5, 51.4, 0.3, 51.5))


@unittest.skipUnless(OSMIUM_EXE.is_file(), f"osmium-tool not installed at {OSMIUM_EXE}")
class TestRegionCut(unittest.TestCase):
    """Stage 2 in two cuts through the real osmium-tool: regions from the filtered planet, airports from their region."""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)
        osm = OsmXml()
        osm.way(1, square(0.002, 0.002, 0.0002), UNTYPED)
        osm.way(2, square(0.006, 0.006, 0.0002), UNTYPED)
        osm.way(3, square(15.002, 1.002, 0.0002), UNTYPED)
        osm.way(4, square(15.006, 1.006, 0.0002), UNTYPED)
        self.filtered = self.tmp / "filtered.osm.pbf"
        bbt.run_filter(OSMIUM_EXE, osm.write(self.tmp / "planet.osm"), bbt.FILTER_EXPRESSIONS, self.filtered, True)
        self.bboxes = {"KAAA": (0.0, 0.0, 0.004, 0.004), "KAAB": (0.005, 0.005, 0.01, 0.01), "KBBB": (15.0, 1.0, 15.01, 1.01)}

    def tearDown(self):
        self._tmp.cleanup()

    def test_each_airport_is_cut_from_its_region_file_and_holds_its_buildings(self):
        with mock.patch.object(bbt, "run_extracts", wraps=bbt.run_extracts) as spy:
            extracts = bbt.cut_extracts(OSMIUM_EXE, self.filtered, self.bboxes, self.tmp / "work", False)
        regions = self.tmp / "work" / "regions"
        self.assertEqual(sorted(p.name for p in regions.glob("*.osm.pbf")), ["E000N00.osm.pbf", "E010N00.osm.pbf"])
        sources = {tuple(sorted(call.args[2])): call.args[1] for call in spy.call_args_list}
        self.assertEqual(sources[("E000N00", "E010N00")], self.filtered)
        self.assertEqual(sources[("KAAA", "KAAB")], regions / "E000N00.osm.pbf")
        self.assertEqual(sources[("KBBB",)], regions / "E010N00.osm.pbf")
        contents = {icao: TestOsmiumSmoke._contents(path)[0] for icao, path in extracts.items()}
        self.assertEqual(contents, {"KAAA": {1}, "KAAB": {2}, "KBBB": {3, 4}})

    def test_regions_are_reused_unless_forced(self):
        work = self.tmp / "work"
        bbt.cut_extracts(OSMIUM_EXE, self.filtered, self.bboxes, work, False)
        region = work / "regions" / "E000N00.osm.pbf"
        cut = region.stat().st_mtime_ns
        bbt.cut_extracts(OSMIUM_EXE, self.filtered, self.bboxes, work, False)
        self.assertEqual(region.stat().st_mtime_ns, cut, "reused without --force")
        bbt.cut_extracts(OSMIUM_EXE, self.filtered, self.bboxes, work, True)
        self.assertNotEqual(region.stat().st_mtime_ns, cut, "cut again with --force")


class TestRegionFailure(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def test_failed_region_pass_leaves_no_region_file_and_no_partial(self):
        regions = self.tmp / "work" / "regions"
        partial = regions / ".partial"
        stub = self.tmp / "osmium-stub.cmd"
        stub.write_bytes(b"@echo off\r\n" + f'echo truncated> "{partial / "E000N00.osm.pbf"}"\r\n'.encode() + b"exit /b 3\r\n")
        source = self.tmp / "filtered.osm.pbf"
        source.write_bytes(b"filtered")
        with self.assertRaises(subprocess.CalledProcessError):
            bbt.cut_extracts(stub, source, {"KAAA": (0.0, 0.0, 1.0, 1.0)}, self.tmp / "work", True)
        self.assertFalse((regions / "E000N00.osm.pbf").exists())
        self.assertFalse(partial.exists())
        self.assertFalse((self.tmp / "work" / "extracts").exists())


if __name__ == "__main__":
    unittest.main()
