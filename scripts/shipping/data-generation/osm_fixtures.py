"""Hand-built OSM XML fixtures shared by the data-generation tests."""

import math
from pathlib import Path

from data_common import METRES_PER_DEG_LAT, METRES_PER_DEG_LON


def _tags(tags: dict) -> str:
    return "".join(f'<tag k="{k}" v="{v}"/>' for k, v in tags.items())


class OsmXml:
    """Collects nodes, ways and relations and writes them as an .osm XML file."""

    def __init__(self):
        self.nodes: list[str] = []
        # (id, xml) pairs, written sorted by id since osmium reads a file in id order.
        self.ways: list[tuple[int, str]] = []
        self.relations: list[tuple[int, str]] = []
        self._next_node = 1

    def node(self, lon: float, lat: float, tags: dict | None = None) -> int:
        """Add a node, tagged when `tags` is given, and return its id."""
        node_id = self._next_node
        self._next_node += 1
        if tags:
            self.nodes.append(f'<node id="{node_id}" version="1" lat="{lat}" lon="{lon}">{_tags(tags)}</node>')
        else:
            self.nodes.append(f'<node id="{node_id}" version="1" lat="{lat}" lon="{lon}"/>')
        return node_id

    def way(self, way_id: int, coords: list[tuple[float, float]], tags: dict, closed: bool = True) -> None:
        """Add a way over new nodes at `coords`, closed back to its first node unless `closed` is False."""
        refs = [self.node(lon, lat) for lon, lat in coords]
        if closed:
            refs.append(refs[0])
        nds = "".join(f'<nd ref="{r}"/>' for r in refs)
        self.ways.append((way_id, f'<way id="{way_id}" version="1">{nds}{_tags(tags)}</way>'))

    def relation(self, rel_id: int, members: list[tuple[str, int, str]], tags: dict) -> None:
        """Add a relation with (type, ref, role) members."""
        mems = "".join(f'<member type="{t}" ref="{r}" role="{role}"/>' for t, r, role in members)
        self.relations.append((rel_id, f'<relation id="{rel_id}" version="1">{mems}{_tags(tags)}</relation>'))

    def write(self, path: Path) -> Path:
        """Write the collected objects as an .osm XML file and return its path."""
        body = "".join(self.nodes + [xml for _, xml in sorted(self.ways)] + [xml for _, xml in sorted(self.relations)])
        path.write_text(f'<?xml version="1.0" encoding="UTF-8"?><osm version="0.6">{body}</osm>', encoding="utf-8")
        return path


def square(lon0: float, lat0: float, size: float) -> list[tuple[float, float]]:
    """A square ring (unclosed) with its south-west corner at (lon0, lat0) and sides of `size` degrees."""
    return [(lon0, lat0), (lon0 + size, lat0), (lon0 + size, lat0 + size), (lon0, lat0 + size)]


def rect_m(lon0: float, lat0: float, width_m: float, height_m: float) -> list[tuple[float, float]]:
    """A rectangle ring (unclosed) with its south-west corner at (lon0, lat0) and sides in metres."""
    dlon = width_m / (METRES_PER_DEG_LON * math.cos(math.radians(lat0)))
    dlat = height_m / METRES_PER_DEG_LAT
    return [(lon0, lat0), (lon0 + dlon, lat0), (lon0 + dlon, lat0 + dlat), (lon0, lat0 + dlat)]


def metres(distance_m: float) -> float:
    """A distance in metres as degrees of longitude near the equator."""
    return distance_m / METRES_PER_DEG_LON
