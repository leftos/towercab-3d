#!/usr/bin/env python3
"""
Generate tower positions by combining:
- measured_tower_eyes.csv (eye position and height above field elevation, measured in laser scans;
  wins over the DOF, whose heights include antennas; its origin columns become view3d.viewOrigin,
  the point that saved views count their offsets from)
- FAA DOF (tower locations + AGL heights) for every other airport
- OurAirports (runway data for heading estimation)
- mwgg/Airports (ICAO code mapping)
- vNAS Data API (2D view defaults: center position and zoom range)

Usage:
    python scripts/shipping/data-generation/scrape-tower-positions.py [--dof-path PATH]
    python scripts/shipping/data-generation/scrape-tower-positions.py --measured-only

Requires:
    pip install requests
"""

import argparse
import csv
import json
import math
import re
from io import StringIO
from pathlib import Path
from typing import NamedTuple

try:
    import requests
except ImportError:
    print("Error: requests library required. Install with: pip install requests")
    exit(1)

# Configuration
DEFAULT_DOF_PATH = Path("X:/Downloads/DOF_251026/DOF.DAT")
MEASURED_EYES_PATH = Path(__file__).parent / "measured_tower_eyes.csv"
AIRPORTS_URL = "https://raw.githubusercontent.com/mwgg/Airports/master/airports.json"
RUNWAYS_URL = "https://davidmegginson.github.io/ourairports-data/runways.csv"
VNAS_ARTCCS_URL = "https://data-api.vnas.vatsim.net/api/artccs"
VNAS_ARTCC_URL = "https://data-api.vnas.vatsim.net/api/artccs/{artcc_id}"
AIRPORT_MATCH_RADIUS = 3000  # meters - for matching DOF to airport ICAO

# Caching
CACHE_DIR = Path(__file__).parent / ".cache"


def haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Distance in meters between two points."""
    R = 6371000
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlam = math.radians(lon2 - lon1)
    a = math.sin(dphi/2)**2 + math.cos(phi1)*math.cos(phi2)*math.sin(dlam/2)**2
    return 2 * R * math.atan2(math.sqrt(a), math.sqrt(1-a))


def calculate_bearing(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculate initial bearing from point 1 to point 2 in degrees (0-360)."""
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dlam = math.radians(lon2 - lon1)
    x = math.sin(dlam) * math.cos(phi2)
    y = math.cos(phi1) * math.sin(phi2) - math.sin(phi1) * math.cos(phi2) * math.cos(dlam)
    bearing = math.degrees(math.atan2(x, y))
    return (bearing + 360) % 360


def download_cached(url: str, filename: str) -> str:
    """Download file with local caching."""
    CACHE_DIR.mkdir(exist_ok=True)
    cache_path = CACHE_DIR / filename
    if cache_path.exists():
        print(f"  Using cached {filename}")
        return cache_path.read_text(encoding='utf-8')
    print(f"  Downloading {filename}...")
    resp = requests.get(url, timeout=60)
    resp.raise_for_status()
    cache_path.write_text(resp.text, encoding='utf-8')
    return resp.text


def parse_dof(path: Path) -> list[dict]:
    """Parse DOF for CTRL TWR entries."""
    if not path.exists():
        print(f"Error: DOF file not found at {path}")
        print("Download from: https://www.faa.gov/air_traffic/flight_info/aeronav/obst_data/")
        exit(1)

    towers = []
    with open(path, 'r', encoding='latin-1') as f:
        for line in f:
            if 'CTRL TWR' not in line:
                continue
            try:
                city = line[18:34].strip()
                lat = int(line[35:37]) + int(line[38:40])/60 + float(line[41:46])/3600
                if line[46] == 'S':
                    lat = -lat
                lon = int(line[48:51]) + int(line[52:54])/60 + float(line[55:60])/3600
                if line[60] == 'W':
                    lon = -lon
                agl_ft = int(line[83:88])
                towers.append({
                    'city': city,
                    'lat': lat,
                    'lon': lon,
                    'agl_m': agl_ft * 0.3048
                })
            except (ValueError, IndexError):
                # Skip malformed lines
                continue
    return towers


def load_airports() -> dict:
    """Load airport database, indexed by ICAO."""
    data = download_cached(AIRPORTS_URL, "airports.json")
    return json.loads(data)


def load_runways() -> dict[str, list]:
    """Load runway data with threshold positions, indexed by airport ICAO."""
    data = download_cached(RUNWAYS_URL, "runways.csv")
    runways_by_icao: dict[str, list] = {}
    reader = csv.DictReader(StringIO(data))
    for row in reader:
        icao = row.get('airport_ident', '').upper()
        if not icao:
            continue
        try:
            length = float(row.get('length_ft', 0) or 0)
            if length <= 0:
                continue
            # Get both threshold positions
            le_lat = row.get('le_latitude_deg', '')
            le_lon = row.get('le_longitude_deg', '')
            he_lat = row.get('he_latitude_deg', '')
            he_lon = row.get('he_longitude_deg', '')

            thresholds = []
            if le_lat and le_lon:
                thresholds.append({'lat': float(le_lat), 'lon': float(le_lon)})
            if he_lat and he_lon:
                thresholds.append({'lat': float(he_lat), 'lon': float(he_lon)})

            if thresholds:
                runways_by_icao.setdefault(icao, []).append({
                    'length': length,
                    'thresholds': thresholds
                })
        except ValueError:
            continue
    return runways_by_icao


def load_vnas_tower_data() -> dict[str, dict]:
    """
    Load 2D view defaults from vNAS Data API.

    Extracts towerCabConfiguration from ATCT facilities which contains:
    - towerLocation: {lat, lon} - center position for 2D view
    - defaultZoomRange: zoom range in hundreds of feet
    - defaultRotation: heading in degrees (0 = north)

    Returns dict keyed by airport ID (without K prefix) containing:
    - lat: tower location latitude
    - lon: tower location longitude
    - vNasRange: zoom range in hundreds of feet
    - heading: rotation in degrees
    """
    print("  Fetching vNAS ARTCC list...")
    try:
        resp = requests.get(VNAS_ARTCCS_URL, timeout=30)
        resp.raise_for_status()
        artccs = resp.json()
    except Exception as e:
        print(f"  Warning: Could not fetch vNAS ARTCCs: {e}")
        return {}

    tower_data: dict[str, dict] = {}

    def extract_towers(facility: dict) -> None:
        """Recursively extract towerCabConfiguration from ATCT facilities."""
        facility_id = facility.get('id', '')
        facility_type = facility.get('type', '')
        tcc = facility.get('towerCabConfiguration')

        # ATCT, AtctTracon, AtctRapcon facilities have tower cab configs
        if tcc and facility_type in ('Atct', 'AtctTracon', 'AtctRapcon'):
            tower_loc = tcc.get('towerLocation', {})
            lat = tower_loc.get('lat')
            lon = tower_loc.get('lon')
            zoom_range = tcc.get('defaultZoomRange')
            rotation = tcc.get('defaultRotation', 0)

            if facility_id and lat is not None and lon is not None:
                tower_data[facility_id] = {
                    'lat': lat,
                    'lon': lon,
                    'vNasRange': zoom_range,
                    'heading': rotation
                }

        # Recurse into child facilities
        for child in facility.get('childFacilities', []):
            extract_towers(child)

    print(f"  Fetching {len(artccs)} ARTCCs...")
    for artcc in artccs:
        artcc_id = artcc.get('id', '')
        if not artcc_id:
            continue

        try:
            url = VNAS_ARTCC_URL.format(artcc_id=artcc_id)
            resp = requests.get(url, timeout=30)
            resp.raise_for_status()
            data = resp.json()
            extract_towers(data.get('facility', {}))
        except Exception as e:
            print(f"    Warning: Could not fetch {artcc_id}: {e}")
            continue

    return tower_data


def find_nearest(
    lat: float,
    lon: float,
    items: list,
    radius: float,
    key_lat: str = 'lat',
    key_lon: str = 'lon'
) -> tuple[dict | None, float]:
    """Find nearest item within radius."""
    best, best_dist = None, float('inf')
    for item in items:
        d = haversine(lat, lon, item[key_lat], item[key_lon])
        if d < best_dist and d <= radius:
            best, best_dist = item, d
    return best, best_dist


def estimate_heading_from_runways(
    tower_lat: float,
    tower_lon: float,
    runways: list
) -> float | None:
    """
    Estimate tower heading by pointing at the approach end of the longest runway.
    Picks the threshold further from the tower for a longer approach view.
    """
    if not runways:
        return None

    longest = max(runways, key=lambda r: r['length'])
    thresholds = longest.get('thresholds', [])

    if not thresholds:
        return None

    # Find the threshold furthest from the tower (gives longer approach view)
    best_threshold = None
    best_dist = -1
    for t in thresholds:
        dist = haversine(tower_lat, tower_lon, t['lat'], t['lon'])
        if dist > best_dist:
            best_dist = dist
            best_threshold = t

    if best_threshold:
        return calculate_bearing(
            tower_lat, tower_lon,
            best_threshold['lat'], best_threshold['lon']
        )
    return None


class MeasuredEye(NamedTuple):
    """A measured cab eye and the point its airport's saved views count their offsets from, each as view3d fields."""

    eye: dict[str, float]
    origin: dict[str, float]


class Sources(NamedTuple):
    """What a tower position is built from, each keyed by airport."""

    runways: dict[str, list]
    vnas_towers: dict[str, dict]
    eyes: dict[str, MeasuredEye]


def load_measured_eyes(path: Path) -> dict[str, MeasuredEye]:
    """Load the measured cab eyes and their view origins, keyed by ICAO."""
    eyes: dict[str, MeasuredEye] = {}
    with open(path, encoding='utf-8', newline='') as f:
        for row in csv.DictReader(f):
            icao = row['icao']
            if icao in eyes:
                raise ValueError(f"{path}: {icao} has more than one row")
            eyes[icao] = MeasuredEye(
                eye={"lat": float(row['lat']), "lon": float(row['lon']), "aglHeight": float(row['agl_height'])},
                origin={
                    "lat": float(row['origin_lat']),
                    "lon": float(row['origin_lon']),
                    "aglHeight": float(row['origin_agl'])
                }
            )
    return eyes


def replace_eye(text: str, measured: MeasuredEye) -> str:
    """Put the eye and its view origin into a position file's view3d, leaving every other character as it is."""
    block = re.search(r'"view3d"\s*:\s*\{(?:[^{}]|\{[^{}]*\})*\}', text)
    if not block:
        raise ValueError("no view3d object")
    view3d = re.sub(r',\s*"viewOrigin"\s*:\s*\{[^{}]*\}', '', block.group())
    for key, value in measured.eye.items():
        view3d, count = re.subn(rf'("{key}"\s*:\s*)[^,\s}}]+', rf'\g<1>{json.dumps(value)}', view3d)
        if count != 1:
            raise ValueError(f"view3d has {count} {key} fields instead of one")
    fields = view3d[:-1].rstrip()
    before_brace = view3d[len(fields):]
    origin = json.dumps(measured.origin, indent=2).replace('\n', '\n    ')
    return f'{text[:block.start()]}{fields},\n    "viewOrigin": {origin}{before_brace}{text[block.end():]}'


def apply_measured_eyes(output_dir: Path, eyes: dict[str, MeasuredEye]) -> None:
    """Write the measured eyes and their view origins into the position files that exist."""
    updated = 0
    for icao, eye in sorted(eyes.items()):
        path = output_dir / f"{icao}.json"
        if not path.exists():
            print(f"  Warning: {icao} is in the measured table but {path} does not exist; not created")
            continue
        try:
            text = replace_eye(path.read_bytes().decode('utf-8'), eye)
        except ValueError as e:
            raise ValueError(f"{path}: {e}") from e
        path.write_bytes(text.encode('utf-8'))
        updated += 1
    print(f"  Measured eyes written: {updated} of {len(eyes)}")


def group_towers_by_airport(dof_towers: list[dict], airport_list: list[dict]) -> dict[str, list[tuple[dict, float]]]:
    """Group the DOF towers by their nearest airport, each with its distance to the airport reference point."""
    towers_by_airport: dict[str, list[tuple[dict, float]]] = {}
    no_airport_count = 0

    for dof in dof_towers:
        airport, dist = find_nearest(dof['lat'], dof['lon'], airport_list, AIRPORT_MATCH_RADIUS)
        if not airport:
            no_airport_count += 1
            continue
        towers_by_airport.setdefault(airport['icao'], []).append((dof, dist))

    print(f"  Matched {len(towers_by_airport)} airports")
    print(f"  {no_airport_count} towers had no airport within {AIRPORT_MATCH_RADIUS}m")

    multi_candidate = sum(1 for towers in towers_by_airport.values() if len(towers) > 1)
    print(f"  {multi_candidate} airports have multiple CTRL TWR candidates")
    return towers_by_airport


def pick_tower(icao: str, candidates: list[tuple[dict, float]], verbose: bool) -> dict:
    """Pick the tower closest to the airport reference point."""
    candidates.sort(key=lambda x: x[1])
    best_tower = candidates[0][0]

    if verbose and len(candidates) > 1:
        print(f"\n  {icao}: {len(candidates)} candidates")
        for tower, dist in candidates:
            marker = " <-- selected" if tower is best_tower else ""
            print(f"    {int(tower['agl_m']/0.3048):3d}ft at {dist:.0f}m{marker}")
    return best_tower


def build_position(icao: str, tower: dict, sources: Sources, stats: dict[str, int]) -> dict:
    """Build an airport's position file: the measured eye where there is one, else the obstacle file's tower."""
    lat, lon = tower['lat'], tower['lon']

    # Calculate heading by pointing at approach end of longest runway
    heading = estimate_heading_from_runways(lat, lon, sources.runways.get(icao, []))
    if heading is not None:
        stats['runway_heading'] += 1
    else:
        heading = 0  # Final fallback

    measured = sources.eyes.get(icao)
    if measured:
        stats['measured'] += 1
        view3d = {**measured.eye, "heading": round(heading, 1), "viewOrigin": measured.origin}
    else:
        view3d = {"lat": lat, "lon": lon, "aglHeight": round(tower['agl_m'], 1), "heading": round(heading, 1)}
    position = {"view3d": view3d}

    # Add view2d from vNAS data if available
    # vNAS uses airport IDs without K prefix (e.g., "OAK" not "KOAK")
    vnas_id = icao[1:] if icao.startswith('K') and len(icao) == 4 else icao
    if vnas_id in sources.vnas_towers:
        vnas = sources.vnas_towers[vnas_id]
        position["view2d"] = {
            "lat": vnas['lat'],
            "lon": vnas['lon'],
            "vNasRange": vnas['vNasRange'],
            "heading": vnas.get('heading', 0)
        }
        stats['vnas_view2d'] += 1
    return position


def write_positions(towers_by_airport: dict[str, list[tuple[dict, float]]], sources: Sources, args: argparse.Namespace) -> None:
    """Write one position file per airport, skipping existing ones unless forced."""
    args.output_dir.mkdir(parents=True, exist_ok=True)
    stats = {'written': 0, 'skipped': 0, 'runway_heading': 0, 'vnas_view2d': 0, 'measured': 0}

    for icao, candidates in sorted(towers_by_airport.items()):
        path = args.output_dir / f"{icao}.json"
        if path.exists() and not args.force:
            stats['skipped'] += 1
            continue
        tower = pick_tower(icao, candidates, args.verbose)
        path.write_text(json.dumps(build_position(icao, tower, sources, stats), indent=2), encoding='utf-8', newline='\n')
        stats['written'] += 1

    for icao in sorted(sources.eyes.keys() - towers_by_airport.keys()):
        print(f"  Warning: {icao} is in the measured table but no DOF tower matched it; not written")

    print("\nResults:")
    print(f"  Written: {stats['written']}")
    print(f"  Skipped (existing): {stats['skipped']}")
    print(f"  Measured eye (3D): {stats['measured']}")
    print(f"  Runway-based heading (3D): {stats['runway_heading']}")
    print(f"  vNAS view2d data: {stats['vnas_view2d']}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate tower positions from FAA DOF and OurAirports data"
    )
    parser.add_argument(
        '--dof-path',
        type=Path,
        default=DEFAULT_DOF_PATH,
        help=f"Path to DOF.DAT file (default: {DEFAULT_DOF_PATH})"
    )
    parser.add_argument(
        '--output-dir',
        type=Path,
        default=Path("src-tauri/resources/tower-positions"),
        help="Output directory for tower position JSON files (bundled with app)"
    )
    parser.add_argument(
        '--force',
        action='store_true',
        help="Overwrite existing tower position files"
    )
    parser.add_argument(
        '--measured-only',
        action='store_true',
        help=f"Only write the eyes of {MEASURED_EYES_PATH.name} into the existing files; downloads nothing"
    )
    parser.add_argument(
        '--verbose',
        action='store_true',
        help="Show candidate towers considered for each airport"
    )
    return parser.parse_args()


def main():
    args = parse_args()

    eyes = load_measured_eyes(MEASURED_EYES_PATH)
    print(f"Measured eyes: {len(eyes)} airports")
    if args.measured_only:
        apply_measured_eyes(args.output_dir, eyes)
        return

    print("Loading data sources...")

    # Parse DOF
    dof_towers = parse_dof(args.dof_path)
    print(f"  DOF: {len(dof_towers)} control towers")

    # Load airports
    airport_list = [
        {'icao': k, 'lat': v['lat'], 'lon': v['lon']}
        for k, v in load_airports().items()
    ]
    print(f"  Airports: {len(airport_list)}")

    # Load runways
    runways = load_runways()
    print(f"  Runways: {len(runways)} airports with runway data")

    # Load vNAS tower data for 2D view defaults
    vnas_towers = load_vnas_tower_data()
    print(f"  vNAS: {len(vnas_towers)} tower configurations")

    print("\nGrouping towers by airport...")
    towers_by_airport = group_towers_by_airport(dof_towers, airport_list)

    print("\nWriting tower positions...")
    write_positions(towers_by_airport, Sources(runways, vnas_towers, eyes), args)


if __name__ == "__main__":
    main()
