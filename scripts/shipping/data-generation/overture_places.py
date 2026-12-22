"""Download and read Overture Maps places for the building-type build script.

overturemaps downloads one GeoJSON FeatureCollection of place Points per airport bounding box with
the pinned overturemaps CLI through uvx, cached per release under <work>/overture/<release>/.
read_places keeps the open places with a point geometry, their category, name, position and
contributing source datasets; provider_lines turns contributing datasets into Overture's attribution
lines.
"""

import json
import os
import subprocess
import threading
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from pathlib import Path

# The pinned overturemaps release (checked on PyPI), the download pool and the waits before each retry.
OVERTUREMAPS_VERSION = "2.2.0"
DOWNLOAD_WORKERS = 2
DOWNLOAD_RETRY_WAITS_S = (30, 60, 120, 240)
PLACES_MANIFEST = "bboxes.json"
ATTRIBUTION_PAGE = "https://docs.overturemaps.org/attribution/"

# Overture's own source datasets name the release's base places, not a contributing provider.
_OVERTURE_DATASETS = frozenset({"overture", "overture-signals"})

_CDLA_LINE = "Data from {name}. Available under CDLA Permissive 2.0."
_FOURSQUARE_LINE = (
    "Data from Foursquare. Copyright 2024 Foursquare Labs, Inc. All rights reserved. "
    "Available under Apache 2.0. Foursquare data was transformed to the Overture schema. Changed: 2026-03-18."
)


@dataclass(frozen=True)
class _Provider:
    dataset_key: str
    display_name: str
    line: str


# The attribution table, in display order; keys are the dataset values in lower case.
_PROVIDERS: tuple[_Provider, ...] = (
    _Provider("meta", "Meta", _CDLA_LINE.format(name="Meta")),
    _Provider("microsoft", "Microsoft", _CDLA_LINE.format(name="Microsoft")),
    _Provider("pinmeto", "PinMeTo", _CDLA_LINE.format(name="PinMeTo")),
    _Provider("krick", "Krick", _CDLA_LINE.format(name="Krick")),
    _Provider("renderseo", "RenderSEO", _CDLA_LINE.format(name="RenderSEO")),
    _Provider("dac", "DAC", _CDLA_LINE.format(name="DAC")),
    _Provider("brightquery", "BrightQuery", _CDLA_LINE.format(name="BrightQuery")),
    _Provider("birdeye", "Birdeye", _CDLA_LINE.format(name="Birdeye")),
    _Provider("uberall", "Uberall", _CDLA_LINE.format(name="Uberall")),
    _Provider(
        "opentravel",
        "OpenTravel Alliance",
        _CDLA_LINE.format(name="OpenTravel Alliance"),
    ),
    _Provider("foursquare", "Foursquare", _FOURSQUARE_LINE),
    _Provider("alltheplaces", "AllThePlaces", "Data from AllThePlaces. Available under CC0 1.0."),
)
_PROVIDERS_BY_KEY = {provider.dataset_key: provider for provider in _PROVIDERS}


@dataclass(frozen=True)
class Place:
    """One Overture place: its category, name, position (lon, lat), contributing datasets and confidence."""

    category: str
    name: str
    lon: float
    lat: float
    datasets: tuple[str, ...]
    confidence: float


def _text(value) -> str:
    return value if isinstance(value, str) else ""


def _datasets(properties: dict) -> tuple[str, ...]:
    sources = properties.get("sources") or []
    datasets = set()
    for source in sources:
        if not isinstance(source, dict):
            continue
        dataset = source.get("dataset")
        if isinstance(dataset, str) and dataset and dataset.casefold() not in _OVERTURE_DATASETS:
            datasets.add(dataset)
    return tuple(sorted(datasets))


def _place(feature: dict) -> Place | None:
    geometry = feature.get("geometry") or {}
    if geometry.get("type") != "Point":
        return None
    properties = feature.get("properties") or {}
    if properties.get("operating_status") == "permanently_closed":
        return None
    coordinates = geometry.get("coordinates") or []
    names = properties.get("names") or {}
    name = _text(names.get("primary")) if isinstance(names, dict) else ""
    confidence = properties.get("confidence")
    return Place(
        _text(properties.get("basic_category")),
        name,
        float(coordinates[0]),
        float(coordinates[1]),
        _datasets(properties),
        0.0 if confidence is None else float(confidence),
    )


def read_places(path: Path) -> list[Place]:
    """Read the open Point places from an Overture places GeoJSON file.

    Only Point features are read; features with operating_status "permanently_closed" are skipped
    and "open" or null statuses are kept. Missing category or name becomes "". The datasets are
    every distinct source dataset, sorted, without "Overture" and "Overture-signals".

    Args:
        path: The GeoJSON FeatureCollection written by overturemaps download.

    Returns:
        The places in file order.
    """
    document = json.loads(path.read_text(encoding="utf-8"))
    return [place for feature in document.get("features", []) if (place := _place(feature)) is not None]


def _provider(dataset: str) -> _Provider:
    provider = _PROVIDERS_BY_KEY.get(dataset.casefold())
    if provider is None:
        raise ValueError(
            f"Unknown Overture places dataset {dataset!r} in the building-type lookup; "
            f"add its attribution line from {ATTRIBUTION_PAGE}"
        )
    return provider


def _providers_for(datasets: Iterable[str]) -> list[_Provider]:
    keys = {_provider(dataset).dataset_key for dataset in datasets}
    return [provider for provider in _PROVIDERS if provider.dataset_key in keys]


def provider_lines(datasets: Iterable[str]) -> list[str]:
    """The attribution lines for contributing Overture datasets, in provider table order.

    Args:
        datasets: Dataset values from contributing places (compared case-insensitively).

    Returns:
        One attribution line per distinct dataset, in the order of the attribution table.

    Raises:
        ValueError: A dataset has no entry in the attribution table.
    """
    return [provider.line for provider in _providers_for(datasets)]


def provider_names(datasets: Iterable[str]) -> list[str]:
    """The display names of contributing Overture datasets, in provider table order.

    Args:
        datasets: Dataset values from contributing places (compared case-insensitively).

    Returns:
        One display name per distinct dataset, as written in its attribution line, in table order.

    Raises:
        ValueError: A dataset has no entry in the attribution table.
    """
    return [provider.display_name for provider in _providers_for(datasets)]


def validate_release(release: str) -> str:
    """Refuse an Overture release id that would make a build unreproducible.

    Args:
        release: The release id from --overture-release.

    Returns:
        The release id unchanged.

    Raises:
        ValueError: The release id is empty or is "latest" (case-insensitive).
    """
    if not release.strip():
        raise ValueError("Overture release id is empty: pass a dated release id such as 2026-12-16.0")
    if release.strip().casefold() == "latest":
        raise ValueError(
            f"Overture release {release!r} is refused: a rerun must reproduce the same release, "
            "so pass a dated release id such as 2026-12-16.0"
        )
    return release


def _bbox_text(bbox: tuple[float, float, float, float]) -> str:
    return ",".join(str(value) for value in bbox)


def _download_command(release: str, bbox: tuple[float, float, float, float], partial: Path) -> list[str]:
    return [
        "uvx",
        f"overturemaps@{OVERTUREMAPS_VERSION}",
        "download",
        f"--bbox={_bbox_text(bbox)}",
        "-f",
        "geojson",
        "--type=place",
        "--release",
        release,
        "-o",
        str(partial),
    ]


def _download_error(result: subprocess.CompletedProcess, partial: Path) -> str:
    stdout = (result.stdout or "").strip()
    stderr = (result.stderr or "").strip()
    if result.returncode == 0:
        return f"exited 0 without writing {partial.name}; stdout: {stdout}; stderr: {stderr}"
    return f"exit {result.returncode}; stdout: {stdout}; stderr: {stderr}"


def _download_one(
    icao: str, bbox: tuple[float, float, float, float], release: str, path: Path, stop: threading.Event
) -> None:
    partial = path.with_name(path.name + ".partial")
    state = partial.with_name(partial.name + ".state")
    command = _download_command(release, bbox, partial)
    error = ""
    made = 0
    for attempt in range(len(DOWNLOAD_RETRY_WAITS_S) + 1):
        made = attempt + 1
        partial.unlink(missing_ok=True)
        result = subprocess.run(command, capture_output=True, text=True, errors="replace", check=False)
        state.unlink(missing_ok=True)
        if result.returncode == 0 and partial.is_file():
            os.replace(partial, path)
            return
        error = _download_error(result, partial)
        if attempt < len(DOWNLOAD_RETRY_WAITS_S) and stop.wait(DOWNLOAD_RETRY_WAITS_S[attempt]):
            break
    partial.unlink(missing_ok=True)
    state.unlink(missing_ok=True)
    raise RuntimeError(f"Overture places download failed for {icao} after {made} attempts: {error}")


def _write_manifest(path: Path, boxes: dict[str, list[float]]) -> None:
    text = json.dumps(boxes, indent=2, sort_keys=True) + "\n"
    path.write_text(text, encoding="utf-8", newline="\n")


def _record_download(path: Path, boxes: dict[str, list[float]], icao: str, bbox: tuple[float, float, float, float]) -> None:
    boxes[icao] = list(bbox)
    _write_manifest(path, boxes)


def download_places(
    bboxes: dict[str, tuple[float, float, float, float]],
    release: str,
    work_dir: Path,
) -> dict[str, Path]:
    """Download one Overture places GeoJSON file per airport bounding box, reusing matching files.

    Each file goes to <work_dir>/overture/<release>/<ICAO>.geojson and is reused only when
    bboxes.json beside it records the same bounding box and the file exists. Downloads run through
    uvx with the pinned overturemaps version, DOWNLOAD_WORKERS at a time, each writing to a .partial
    file that is renamed only on success; exit 0 without a .partial file counts as a failure. A
    failed download waits each entry of DOWNLOAD_RETRY_WAITS_S before retrying, then raises naming
    the airport, the attempts made and the tool's stdout and stderr. The first failure stops any
    waiting retry, cancels downloads not yet started, and overturemaps's .state file beside the
    .partial is removed after success and failure.

    Args:
        bboxes: ICAO -> (min lon, min lat, max lon, max lat).
        release: The Overture release id; "latest" is refused.
        work_dir: The build's work folder.

    Returns:
        ICAO -> downloaded GeoJSON path.

    Raises:
        ValueError: The release is empty or "latest".
        RuntimeError: A download failed after its retries or was stopped while waiting to retry.
    """
    release_id = validate_release(release)
    folder = work_dir / "overture" / release_id
    folder.mkdir(parents=True, exist_ok=True)
    manifest_path = folder / PLACES_MANIFEST
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.is_file() else {}
    outputs = {icao: folder / f"{icao}.geojson" for icao in bboxes}
    for path in outputs.values():
        path.with_name(path.name + ".partial.state").unlink(missing_ok=True)
    stale = sorted(
        icao for icao, path in outputs.items() if manifest.get(icao) != list(bboxes[icao]) or not path.is_file()
    )
    if not stale:
        return outputs
    lock = threading.Lock()
    stop = threading.Event()

    def download(icao: str) -> None:
        _download_one(icao, bboxes[icao], release_id, outputs[icao], stop)
        with lock:
            _record_download(manifest_path, manifest, icao, bboxes[icao])

    pool = ThreadPoolExecutor(max_workers=DOWNLOAD_WORKERS)
    futures = [pool.submit(download, icao) for icao in stale]
    try:
        for future in as_completed(futures):
            future.result()
    except BaseException:
        stop.set()
        for future in futures:
            future.cancel()
        pool.shutdown(wait=True, cancel_futures=True)
        raise
    pool.shutdown(wait=True)
    return outputs
