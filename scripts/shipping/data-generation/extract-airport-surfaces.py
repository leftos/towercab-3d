#!/usr/bin/env python3
"""
Extract airport surface data (taxiways, aprons) from X-Plane apt.dat

This script parses the X-Plane apt.dat file and extracts pavement polygon data
for use in terrain flattening. It's designed to be run as part of the build
process and will skip extraction if the apt.dat file hasn't changed.

Output: src-tauri/resources/airport-surfaces.json.gz (gzip compressed), and beside it
airport-surfaces-LICENSE-GPL-2.0.txt, the licence text of the scenery pack apt.dat is in.

Usage:
    python scripts/shipping/data-generation/extract-airport-surfaces.py [--force] [--apt-dat PATH]

Options:
    --force       Force re-extraction even if apt.dat hasn't changed
    --apt-dat     Path to apt.dat file (default: auto-detect)
"""

import argparse
import gzip
import json
import sys
import time
from pathlib import Path
from dataclasses import dataclass, field
from typing import Iterator, Optional

# Coordinate precision (6 decimals = ~10cm accuracy, sufficient for our needs)
COORD_PRECISION = 6

# apt.dat row codes
AIRPORT_ROWS = (1, 16, 17)
PAVEMENT_ROW = 110
NODE_ROWS = range(111, 117)
CLOSING_ROWS = (113, 114)
END_ROW = 99

# A ring with fewer points encloses no area
MIN_RING_POINTS = 3

# =============================================================================
# Configuration
# =============================================================================

SCRIPT_DIR = Path(__file__).parent
PROJECT_ROOT = SCRIPT_DIR.parent.parent.parent  # scripts/shipping/data-generation -> project root
OUTPUT_FILE = PROJECT_ROOT / "src-tauri" / "resources" / "airport-surfaces.json.gz"
LICENSE_FILE_NAME = "airport-surfaces-LICENSE-GPL-2.0.txt"
LICENSE_FILE = OUTPUT_FILE.with_name(LICENSE_FILE_NAME)
MEMO_FILE = PROJECT_ROOT / "src-tauri" / "resources" / ".airport-surfaces-memo.json"

# Common apt.dat locations
APT_DAT_PATHS = [
    Path(r"F:\Steam\steamapps\common\X-Plane 12\Global Scenery\Global Airports\Earth nav data\apt.dat"),
    Path(r"C:\X-Plane 12\Global Scenery\Global Airports\Earth nav data\apt.dat"),
    Path(r"D:\X-Plane 12\Global Scenery\Global Airports\Earth nav data\apt.dat"),
    Path.home() / "X-Plane 12" / "Global Scenery" / "Global Airports" / "Earth nav data" / "apt.dat",
]

# =============================================================================
# Surface code mapping
# =============================================================================

def categorize_surface(code: int) -> str:
    """Categorize X-Plane surface code into simplified type"""
    if code == 1 or 20 <= code <= 38:
        return 'asphalt'
    elif code == 2 or 50 <= code <= 57:
        return 'concrete'
    elif code == 3:
        return 'grass'
    elif code == 4:
        return 'dirt'
    elif code == 5:
        return 'gravel'
    elif code == 12:
        return 'lakebed'
    elif code == 13:
        return 'water'
    elif code == 14:
        return 'snow'
    elif code == 15:
        return 'transparent'
    else:
        return 'other'

# =============================================================================
# Data structures
# =============================================================================

@dataclass
class PavementPolygon:
    """A single pavement polygon (taxiway, apron, etc.)"""
    surface: str
    vertices: list  # [[lon, lat], ...]
    holes: list = field(default_factory=list)  # [[[lon, lat], ...], ...]

@dataclass
class AirportSurfaces:
    """Surface data for a single airport"""
    icao: str
    name: str
    elevation_ft: int
    pavements: list = field(default_factory=list)  # List of PavementPolygon

# =============================================================================
# apt.dat parsing
# =============================================================================

def find_apt_dat() -> Optional[Path]:
    """Find apt.dat file in common locations"""
    for path in APT_DAT_PATHS:
        if path.exists():
            return path
    return None

def read_license(apt_dat_path: Path) -> bytes:
    """
    Return the licence text of apt.dat's scenery pack (COPYING) with LF line ends.

    README and COPYING sit in the folder above apt.dat's own. Exits with an error when either is
    missing or does not say that the pack is under the GPL, version 2.
    """
    pack = apt_dat_path.parent.parent
    _read_pack_file(pack / "README", [b"GPL 2.0"])
    return _read_pack_file(pack / "COPYING", [b"GNU GENERAL PUBLIC LICENSE", b"Version 2"])

def _read_pack_file(path: Path, required: list[bytes]) -> bytes:
    if not path.is_file():
        sys.exit(f"ERROR: {path} is missing, so the licence of the airport data is unknown. Use the apt.dat inside its scenery pack.")
    data = path.read_bytes().replace(b"\r\n", b"\n")
    for text in required:
        if text not in data:
            sys.exit(f'ERROR: {path} does not say "{text.decode()}", so the licence of the airport data is not the GPL 2.0 expected.')
    return data

def read_notice(apt_dat_path: Path) -> str:
    """
    Return the notice the output carries: where the data comes from, apt.dat's header line and the licence.

    Exits with an error when apt.dat's second line, its header, is empty.
    """
    with open(apt_dat_path, 'r', encoding='latin-1') as f:
        f.readline()
        header = f.readline().strip()
    if not header:
        sys.exit(f"ERROR: {apt_dat_path} has no header in its second line, so the notice cannot name the data it was built from.")
    return (
        "Airport data of the X-Plane Scenery Gateway (http://gateway.x-plane.com/), as shipped with X-Plane 12; "
        f"file header: {header}. Licensed under the GNU General Public License, version 2; "
        f"the full text is in {LICENSE_FILE_NAME}."
    )

class AptDatParser:
    """
    Collect airports and their pavements from apt.dat rows fed one at a time.

    A pavement is its 110 row and the node rows (111-116) that follow it without a break: any other
    row ends it, so the nodes of taxi lines, boundaries and other linear features belong to nothing.
    Row 113 or 114 closes a ring. The first ring is the outline, the later ones are holes.
    """

    def __init__(self):
        self.airports: dict[str, AirportSurfaces] = {}
        self.unparsable_rows = 0
        self.first_unparsable_line = 0
        self._airport: Optional[AirportSurfaces] = None
        self._surface: Optional[str] = None
        self._rings: list = []
        self._ring: list = []

    def feed(self, line_no: int, parts: list[str]):
        """Take one row, already split into fields."""
        try:
            row_code = int(parts[0])
        except ValueError:
            return  # not a record: the file's first line is the letter I or A

        if row_code in NODE_ROWS:
            if self._surface is not None:
                self._add_node(line_no, row_code, parts)
            return

        self._end_pavement()
        if row_code in AIRPORT_ROWS:
            self._start_airport(line_no, parts)
        elif row_code == PAVEMENT_ROW and self._airport:
            self._start_pavement(line_no, parts)
        elif row_code == END_ROW:
            self._end_airport()

    def finish(self):
        """End whatever is still open: a file need not close with row 99."""
        self._end_pavement()
        self._end_airport()

    def _count_unparsable(self, line_no: int):
        self.unparsable_rows += 1
        self.first_unparsable_line = self.first_unparsable_line or line_no

    def _whole_number(self, line_no: int, text: str) -> int:
        """Read an integer field; an unreadable one is counted and read as 0."""
        try:
            return int(text)
        except ValueError:
            self._count_unparsable(line_no)
            return 0

    def _start_airport(self, line_no: int, parts: list[str]):
        # Format: 1 elevation deprecated deprecated icao name...
        self._end_airport()
        if len(parts) < 5:
            self._count_unparsable(line_no)
            return
        self._airport = AirportSurfaces(icao=parts[4], name=' '.join(parts[5:]), elevation_ft=self._whole_number(line_no, parts[1]))

    def _end_airport(self):
        if self._airport and self._airport.pavements:
            self.airports[self._airport.icao] = self._airport
        self._airport = None

    def _start_pavement(self, line_no: int, parts: list[str]):
        # Format: 110 surface_code smoothness texture_heading description
        surface = categorize_surface(self._whole_number(line_no, parts[1] if len(parts) > 1 else ''))
        if surface != 'transparent':
            self._surface = surface
            self._rings = []
            self._ring = []

    def _add_node(self, line_no: int, row_code: int, parts: list[str]):
        # Format: 111 lat lon [bezier_lat bezier_lon] [line_code...]
        try:
            self._ring.append([float(parts[2]), float(parts[1])])
        except (ValueError, IndexError):
            self._count_unparsable(line_no)
        # A closing row ends its ring even when its point is unreadable, so a hole never joins the outline.
        if row_code in CLOSING_ROWS:
            self._close_ring()

    def _close_ring(self):
        self._rings.append(self._ring)
        self._ring = []

    def _end_pavement(self):
        if self._surface is None:
            return
        self._close_ring()
        outline, *holes = self._rings
        if len(outline) >= MIN_RING_POINTS:
            holes = [h for h in holes if len(h) >= MIN_RING_POINTS]
            self._airport.pavements.append(PavementPolygon(surface=self._surface, vertices=outline, holes=holes))
        self._surface = None

def read_lines_with_progress(apt_dat_path: Path) -> Iterator[tuple[int, str]]:
    """Yield (line number, line) for every line, printing progress every 10%."""
    file_size = apt_dat_path.stat().st_size
    bytes_read = 0
    last_progress = 0

    print(f"Parsing {apt_dat_path}")
    print(f"File size: {file_size / 1024 / 1024:.1f} MB")

    with open(apt_dat_path, 'r', encoding='latin-1') as f:
        for line_no, line in enumerate(f, start=1):
            bytes_read += len(line)
            progress = int(bytes_read / file_size * 100)
            if progress >= last_progress + 10:
                last_progress = progress
                print(f"  {progress}% complete...")
            yield line_no, line

def parse_apt_dat(apt_dat_path: Path) -> dict[str, AirportSurfaces]:
    """
    Parse apt.dat and extract pavement polygons for all airports.

    Row codes we care about:
    - 1, 16, 17: Airport header (land, seaplane, heliport)
    - 110: Pavement (taxiway/apron) header
    - 111, 112: Node, plain or with a Bezier control point
    - 113, 114: The same, closing a ring
    - 115, 116: The same, ending a line
    - 99: End of file

    Curved edges are kept as straight lines. The count of rows that could not be parsed is printed.
    """
    start_time = time.time()
    parser = AptDatParser()

    for line_no, line in read_lines_with_progress(apt_dat_path):
        parts = line.split()
        if parts:
            parser.feed(line_no, parts)
    parser.finish()

    if parser.unparsable_rows:
        print(f"WARNING: Could not parse {parser.unparsable_rows} row(s); the first is at line {parser.first_unparsable_line}")
    elapsed = time.time() - start_time
    print(f"Parsed {len(parser.airports)} airports with pavement data in {elapsed:.1f}s")

    return parser.airports

# =============================================================================
# Output generation
# =============================================================================

def round_coords(vertices: list) -> list:
    """Round coordinate precision to save space"""
    return [[round(lon, COORD_PRECISION), round(lat, COORD_PRECISION)] for lon, lat in vertices]

def generate_output(airports: dict[str, AirportSurfaces], notice: str) -> dict:
    """Generate the output JSON structure; notice says where the data comes from (see read_notice)."""
    now = time.gmtime()
    output = {
        "_meta": {
            "version": 1,
            "generated": time.strftime("%Y-%m-%dT%H:%M:%SZ", now),
            "source": "X-Plane apt.dat",
            "airport_count": len(airports),
            "license": "GPL-2.0",
            "notice": notice,
            "modified": (
                f"Changed by TowerCab 3D on {time.strftime('%Y-%m-%d', now)}: only pavement outlines and holes are kept, "
                "curves are drawn as straight lines, coordinates are rounded."
            )
        },
        "airports": {}
    }

    total_pavements = 0

    for icao, airport in airports.items():
        # Convert to serializable format
        pavements = []
        for p in airport.pavements:
            # Round coordinates to save space
            rounded_vertices = round_coords(p.vertices)

            pavement_data = {
                "s": p.surface[0],  # Just first letter: a=asphalt, c=concrete, g=grass, etc.
                "v": rounded_vertices
            }

            if p.holes:
                pavement_data["h"] = [round_coords(h) for h in p.holes]

            pavements.append(pavement_data)

        output["airports"][icao] = {
            "n": airport.name,
            "e": airport.elevation_ft,
            "p": pavements
        }
        total_pavements += len(pavements)

    output["_meta"]["total_pavements"] = total_pavements

    return output

# =============================================================================
# Memo management
# =============================================================================

def get_file_memo(path: Path) -> dict:
    """Get memoization data for a file"""
    stat = path.stat()
    return {
        "path": str(path),
        "size": stat.st_size,
        "mtime": stat.st_mtime,
        "mtime_str": time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(stat.st_mtime))
    }

def load_memo() -> Optional[dict]:
    """Load the memo file if it exists"""
    if MEMO_FILE.exists():
        try:
            with open(MEMO_FILE, 'r') as f:
                return json.load(f)
        except (json.JSONDecodeError, IOError):
            pass
    return None

def save_memo(apt_dat_path: Path):
    """Save memo file with current apt.dat info"""
    memo = {
        "apt_dat": get_file_memo(apt_dat_path),
        "extracted": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    }
    with open(MEMO_FILE, 'w') as f:
        json.dump(memo, f, indent=2)
    print(f"Saved memo to {MEMO_FILE}")

def needs_extraction(apt_dat_path: Path, force: bool = False) -> bool:
    """Check if we need to re-extract data"""
    if force:
        print("Force flag set, will re-extract")
        return True

    for output_file in (OUTPUT_FILE, LICENSE_FILE):
        if not output_file.exists():
            print(f"Output file {output_file} doesn't exist, will extract")
            return True

    memo = load_memo()
    if not memo:
        print("No memo file found, will extract")
        return True

    current = get_file_memo(apt_dat_path)
    previous = memo.get("apt_dat", {})

    if current["size"] != previous.get("size"):
        print(f"apt.dat size changed: {previous.get('size')} -> {current['size']}")
        return True

    if current["mtime"] != previous.get("mtime"):
        print(f"apt.dat modified: {previous.get('mtime_str')} -> {current['mtime_str']}")
        return True

    print(f"apt.dat unchanged (size={current['size']}, modified={current['mtime_str']})")
    return False

# =============================================================================
# Main
# =============================================================================

def main():
    parser = argparse.ArgumentParser(description="Extract airport surface data from X-Plane apt.dat")
    parser.add_argument("--force", action="store_true", help="Force re-extraction")
    parser.add_argument("--apt-dat", type=Path, help="Path to apt.dat file")
    args = parser.parse_args()

    # Find apt.dat
    apt_dat_path = args.apt_dat
    if not apt_dat_path:
        apt_dat_path = find_apt_dat()

    if not apt_dat_path or not apt_dat_path.exists():
        print("ERROR: Could not find apt.dat file")
        print("Tried locations:")
        for p in APT_DAT_PATHS:
            print(f"  {p}")
        print("\nUse --apt-dat to specify the path manually")
        sys.exit(1)

    print(f"Using apt.dat: {apt_dat_path}")

    # Check if extraction needed
    if not needs_extraction(apt_dat_path, args.force):
        print("Skipping extraction (apt.dat unchanged)")
        print(f"Existing output: {OUTPUT_FILE}")
        return

    license_text = read_license(apt_dat_path)
    notice = read_notice(apt_dat_path)

    # Parse apt.dat
    airports = parse_apt_dat(apt_dat_path)

    if not airports:
        print("ERROR: No airports with pavement data found")
        sys.exit(1)

    # Generate output
    output = generate_output(airports, notice)

    # Write gzip compressed output
    print(f"\nWriting output to {OUTPUT_FILE}")
    OUTPUT_FILE.parent.mkdir(parents=True, exist_ok=True)

    json_bytes = json.dumps(output, separators=(',', ':')).encode('utf-8')
    uncompressed_size = len(json_bytes)

    with gzip.open(OUTPUT_FILE, 'wb', compresslevel=9) as f:
        f.write(json_bytes)

    LICENSE_FILE.write_bytes(license_text)
    print(f"Licence text: {LICENSE_FILE}")

    output_size = OUTPUT_FILE.stat().st_size
    compression_ratio = uncompressed_size / output_size
    print(f"Uncompressed: {uncompressed_size / 1024 / 1024:.1f} MB")
    print(f"Compressed:   {output_size / 1024 / 1024:.1f} MB ({compression_ratio:.1f}x compression)")

    # Also write a pretty version for debugging (optional, can remove later)
    debug_file = OUTPUT_FILE.with_name('airport-surfaces.debug.json')
    with open(debug_file, 'w', encoding='utf-8') as f:
        # Just write metadata + a few sample airports
        sample_keys = ['KJFK', 'KLAX', 'EGLL', 'KATL', 'KDEN']
        sample = {
            "_meta": output["_meta"],
            "_key_format": {
                "s": "surface (a=asphalt, c=concrete, g=grass, d=dirt, r=gravel, l=lakebed, w=water, n=snow, o=other)",
                "v": "vertices [[lon,lat],...]",
                "h": "holes (optional) [[[lon,lat],...],...]",
                "n": "name",
                "e": "elevation_ft",
                "p": "pavements"
            },
            "airports": {k: output["airports"][k] for k in sample_keys if k in output["airports"]}
        }
        json.dump(sample, f, indent=2)
    print(f"Debug sample: {debug_file}")

    # Save memo
    save_memo(apt_dat_path)

    # Summary
    print(f"\n{'='*60}")
    print("EXTRACTION COMPLETE")
    print(f"{'='*60}")
    print(f"Airports: {output['_meta']['airport_count']}")
    print(f"Total pavements: {output['_meta']['total_pavements']}")
    print(f"Output: {OUTPUT_FILE} ({output_size / 1024 / 1024:.1f} MB)")

if __name__ == "__main__":
    main()
