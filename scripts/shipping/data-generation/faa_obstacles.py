"""Read the FAA Digital Obstacle File zip for the building-type build script.

The DOF is a zip with one member, DOF.CSV, in latin-1. Only the obstacle kinds the lookup uses are kept:
TANK, SILO, HANGAR and CTRL TWR. The cycle is the largest JDATE over every row.
"""

import csv
import io
import zipfile
from dataclasses import dataclass
from pathlib import Path

DOF_MEMBER = "DOF.CSV"
WANTED_TYPES = frozenset({"TANK", "SILO", "HANGAR", "CTRL TWR"})
NEEDED_COLUMNS = ("OAS", "LATDEC", "LONDEC", "TYPE", "ACCURACY", "ACTION", "JDATE")


@dataclass(frozen=True)
class Obstacle:
    """One usable DOF obstacle: its kind, position (lon, lat) and horizontal accuracy code."""

    kind: str
    lon: float
    lat: float
    accuracy: str


def _header_index(header: list[str]) -> dict[str, int]:
    names = [name.strip() for name in header]
    missing = [column for column in NEEDED_COLUMNS if column not in names]
    if missing:
        raise ValueError(f"{DOF_MEMBER} header is missing column(s): {', '.join(missing)}")
    return {name: index for index, name in enumerate(names)}


def _field(row: list[str], index: dict[str, int], column: str) -> str:
    position = index[column]
    return row[position].strip() if position < len(row) else ""


def _accuracy_code(value: str) -> str:
    """The horizontal accuracy character of a stripped ACCURACY value, or "" when blank."""
    return value[:1]


def _later_jdate(cycle: str, jdate: str) -> str:
    if not jdate or (cycle and int(jdate) <= int(cycle)):
        return cycle
    return jdate


def _coordinate(value: str, oas: str, column: str) -> float:
    try:
        return float(value)
    except ValueError as exc:
        raise ValueError(f"Obstacle {oas} has a non-numeric {column}: {value!r}") from exc


def read_obstacles(path: Path) -> tuple[list[Obstacle], str]:
    """Read the usable obstacles and the cycle from a DOF zip.

    Rows are streamed and only the wanted kinds are kept. ACTION D rows are skipped. The cycle is the
    largest JDATE over every row.

    Args:
        path: The DOF zip (DAILY_DOF_CSV.ZIP or a cycle's DOF_<yymmdd>.zip) holding DOF.CSV in latin-1.

    Returns:
        (obstacles, cycle): the TANK, SILO, HANGAR and CTRL TWR rows with their stripped horizontal
        accuracy character ("" when blank), and the largest stripped JDATE.

    Raises:
        ValueError: The zip lacks DOF.CSV, the header lacks a needed column, or a wanted row's LATDEC
            or LONDEC is not a number.
    """
    obstacles: list[Obstacle] = []
    cycle = ""
    with zipfile.ZipFile(path) as archive:
        if DOF_MEMBER not in archive.namelist():
            raise ValueError(f"Obstacle zip {path} has no {DOF_MEMBER} member")
        with archive.open(DOF_MEMBER) as member, io.TextIOWrapper(member, encoding="latin-1", newline="") as text:
            reader = csv.reader(text)
            header = next(reader, None)
            if header is None:
                raise ValueError(f"{DOF_MEMBER} in {path} is empty")
            index = _header_index(header)
            for row in reader:
                cycle = _later_jdate(cycle, _field(row, index, "JDATE"))
                kind = _field(row, index, "TYPE")
                if kind not in WANTED_TYPES or _field(row, index, "ACTION") == "D":
                    continue
                oas = _field(row, index, "OAS")
                lat = _coordinate(_field(row, index, "LATDEC"), oas, "LATDEC")
                lon = _coordinate(_field(row, index, "LONDEC"), oas, "LONDEC")
                obstacles.append(Obstacle(kind, lon, lat, _accuracy_code(_field(row, index, "ACCURACY"))))
    return obstacles, cycle
