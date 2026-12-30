#!/usr/bin/env python3
"""Build the table of bright stars the app draws at night.

Keeps the stars of the HYG database brighter than magnitude 3.0 that have a Hipparcos number, which leaves out the Sun
and second entries of double stars. Moves each by its proper motion from 2000 to 2037, the middle of the years the table
is to serve, and writes `src/renderer/public/stars/bright-stars.json`, brightest first. The axes stay those of J2000:
the app turns them to the date it shows.

Source:
    HYG database v4.4 by David Nash (astronexus), https://codeberg.org/astronexus/hyg, CC BY-SA 4.0
    https://codeberg.org/astronexus/hyg/media/branch/main/data/hyg/CURRENT/hyg_v44.csv.gz
    SHA-256 00b349893b9a53106dd488d8371e8d2fa586043e500bb3cdb8bff3931682197d

The output is adapted from that database, so it stays under CC BY-SA 4.0, with its licence text beside it. Never copy
its rows into a source file.

Run:
    uv run --no-project --python 3.12 python scripts/shipping/data-generation/build-bright-stars.py hyg_v44.csv.gz
"""

import argparse
import csv
import gzip
import json
import math
from pathlib import Path
from typing import NamedTuple

FAINTEST_MAGNITUDE = 3.0
SOURCE_EPOCH = 2000
TARGET_EPOCH = 2037
DEGREES_PER_HOUR = 15.0
MAS_PER_DEGREE = 3_600_000.0

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_OUTPUT = REPO_ROOT / "src" / "renderer" / "public" / "stars" / "bright-stars.json"

NOTICE = (
    "Star data: subset of the HYG Database v4.4 by David Nash (astronexus), https://codeberg.org/astronexus/hyg, "
    "licensed CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Changes: filtered by magnitude, "
    "columns reduced, positions advanced for proper motion. This file is licensed CC BY-SA 4.0. "
    "Contains Hipparcos data, Credit: ESA."
)
COLUMNS = ["rightAscensionDeg", "declinationDeg", "magnitude", "colourIndex"]


class Star(NamedTuple):
    """One star, in the order of COLUMNS."""

    right_ascension_deg: float
    declination_deg: float
    magnitude: float
    colour_index: float


def advance(ra_deg: float, dec_deg: float, pm_ra_mas: float, pm_dec_mas: float, years: float) -> tuple[float, float]:
    """Move a place in the sky by its proper motion.

    Args:
        ra_deg: Right ascension, degrees.
        dec_deg: Declination, degrees.
        pm_ra_mas: Motion eastward along the sky, milliarcseconds a year.
        pm_dec_mas: Motion northward, milliarcseconds a year.
        years: How long it moves.

    Returns:
        The new right ascension, 0 to 360, and declination, degrees.
    """
    ra, dec = math.radians(ra_deg), math.radians(dec_deg)
    east = math.radians(pm_ra_mas * years / MAS_PER_DEGREE)
    north = math.radians(pm_dec_mas * years / MAS_PER_DEGREE)
    outward = math.cos(dec) - north * math.sin(dec)
    x = outward * math.cos(ra) - east * math.sin(ra)
    y = outward * math.sin(ra) + east * math.cos(ra)
    z = math.sin(dec) + north * math.cos(dec)
    return math.degrees(math.atan2(y, x)) % 360.0, math.degrees(math.atan2(z, math.hypot(x, y)))


def read_stars(source: Path) -> list[Star]:
    """Read the bright stars of a gzipped HYG table, brightest first."""
    stars = []
    with gzip.open(source, "rt", encoding="utf-8", newline="") as file:
        for row in csv.DictReader(file):
            magnitude = float(row["mag"])
            if not row["hip"] or magnitude >= FAINTEST_MAGNITUDE:
                continue
            ra, dec = advance(
                float(row["ra"]) * DEGREES_PER_HOUR,
                float(row["dec"]),
                float(row["pmra"]),
                float(row["pmdec"]),
                TARGET_EPOCH - SOURCE_EPOCH,
            )
            stars.append(Star(round(ra, 4) % 360.0, round(dec, 4), magnitude, float(row["ci"])))
    return sorted(stars, key=lambda star: star.magnitude)


def encode(stars: list[Star]) -> str:
    """Encode the table as JSON with one star a line."""
    rows = ",\n".join(f"    {json.dumps(list(star))}" for star in stars)
    head = [("notice", NOTICE), ("epoch", TARGET_EPOCH), ("columns", COLUMNS)]
    fields = "".join(f"  {json.dumps(name)}: {json.dumps(value)},\n" for name, value in head)
    return f'{{\n{fields}  "stars": [\n{rows}\n  ]\n}}\n'


def main() -> None:
    """Write the table named on the command line."""
    parser = argparse.ArgumentParser(description="Build the table of bright stars the app draws at night.")
    parser.add_argument("source", type=Path, help="hyg_v44.csv.gz")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    stars = read_stars(args.source)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(encode(stars), encoding="utf-8", newline="\n")
    print(f"{len(stars)} stars written to {args.output}")


if __name__ == "__main__":
    main()
