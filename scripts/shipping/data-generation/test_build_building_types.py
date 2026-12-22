"""Tests for build-building-types.py over small hand-built OSM XML fixtures.

Each case drives the function that owns the rule; no planet and no network.

Run:
    uv run --no-project --python 3.12 --with osmium --with shapely python -m unittest discover \
        -s scripts/shipping/data-generation -p "test_*.py" -v
"""

import importlib.util
import json
import os
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import osmium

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

    def hints(self, osm: OsmXml, boundary: dict | None = BOUNDARY, tower: tuple[float, float] = TOWER):
        data = bbt.read_extract(osm.write(self.tmp / "airport.osm"))
        return bbt.airport_hints(data, bbt.make_airport("KXXX", boundary, tower))

    def building(self, osm: OsmXml, way_id: int, ring: list[tuple[float, float]], tags: dict | None = None) -> None:
        osm.way(way_id, ring, UNTYPED if tags is None else tags)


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
    META = {"generator": "scripts/shipping/data-generation/build-building-types.py", "licence": "ODbL 1.0", "osm": "planet-261123"}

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
        bbt.write_outputs(self.out, elements, self.META)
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
        bbt.write_outputs(self.out, {"KAAA": {"w5": {"tourism": "hotel"}}}, self.META)
        self.assertEqual(sorted(p.name for p in self.out.iterdir()), ["KAAA.json", "index.json"])
        kaaa = json.loads((self.out / "KAAA.json").read_bytes())
        self.assertEqual(kaaa["elements"], {"w5": 0})

    def test_index_lists_exactly_the_written_icaos_sorted_with_the_meta_and_an_empty_attribution(self):
        elements = {"KZZZ": {"w1": {"building": "house"}}, "KAAA": {"w1": {"building": "house"}}, "KEMP": {}}
        bbt.write_outputs(self.out, elements, self.META)
        index = json.loads((self.out / "index.json").read_bytes())
        self.assertEqual(index, {"_meta": self.META, "airports": ["KAAA", "KZZZ"], "attribution": []})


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
