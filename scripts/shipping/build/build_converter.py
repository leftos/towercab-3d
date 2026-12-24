#!/usr/bin/env python3
"""
Build the FSLTL converter executable using PyInstaller.

This script builds convert_fsltl_batch.py into a standalone executable
that can be bundled with the Tauri application.

Uses a virtual environment to avoid affecting the global Python installation.
The virtual environment is always built with Python 3.12, and one made by another version is made again.

Usage:
    python scripts/shipping/build/build_converter.py

Output:
    src-tauri/resources/fsltl_converter        (macOS/Linux)
    src-tauri/resources/fsltl_converter.exe     (Windows)
"""

import shutil
import subprocess
import sys
import venv
from pathlib import Path

PYTHON_VERSION = (3, 12)


def get_venv_python(venv_dir: Path) -> Path:
    """Get the Python executable path for a venv."""
    if sys.platform == "win32":
        return venv_dir / "Scripts" / "python.exe"
    return venv_dir / "bin" / "python"


def running_version() -> tuple[int, int]:
    """Return the (major, minor) version of the Python running this script."""
    return sys.version_info[:2]


def _parse_version(text: str) -> tuple[int, int] | None:
    parts = text.split(".")
    if len(parts) < 2:
        return None
    try:
        return int(parts[0]), int(parts[1])
    except ValueError:
        return None


def venv_version(venv_dir: Path) -> tuple[int, int] | None:
    """Return the (major, minor) Python version recorded in a venv's pyvenv.cfg, or None."""
    cfg = venv_dir / "pyvenv.cfg"
    if not cfg.is_file():
        return None
    values = {}
    for line in cfg.read_text(encoding="utf-8", errors="replace").splitlines():
        key, sep, value = line.partition("=")
        if sep:
            values[key.strip()] = value.strip()
    for key in ("version", "version_info"):
        if key in values:
            return _parse_version(values[key])
    return None


def _creator(running: tuple[int, int]) -> str | None:
    if running == PYTHON_VERSION:
        return "venv"
    if shutil.which("uv"):
        return "uv"
    return None


def _create_venv(venv_dir: Path, creator: str) -> None:
    print(f"[build_converter] Creating virtual environment at {venv_dir}")
    if creator == "venv":
        venv.create(venv_dir, with_pip=True)
    else:
        subprocess.check_call(["uv", "venv", "--seed", "--python", "3.12", str(venv_dir)])


def setup_venv(venv_dir: Path, requirements_file: Path) -> Path:
    """Create or reuse the venv and install requirements. Returns path to venv Python."""
    python_exe = get_venv_python(venv_dir)
    version = venv_version(venv_dir)

    if not (python_exe.exists() and version == PYTHON_VERSION):
        running = running_version()
        creator = _creator(running)
        if creator is None:
            current = f"{running[0]}.{running[1]}"
            print(
                f"[build_converter] ERROR: the converter needs Python 3.12, and this is {current}. "
                "Install uv (https://docs.astral.sh/uv/) or run this script with Python 3.12.",
                file=sys.stderr,
            )
            sys.exit(1)
        if venv_dir.exists():
            made = f"{version[0]}.{version[1]}" if version else "an unknown version"
            print(
                f"[build_converter] {venv_dir} was made by Python {made}; "
                "making it again with 3.12"
            )
            shutil.rmtree(venv_dir)
        _create_venv(venv_dir, creator)

    # Install/upgrade requirements
    print(f"[build_converter] Installing requirements from {requirements_file.name}")
    subprocess.check_call([
        str(python_exe), "-m", "pip", "install", "-q", "--upgrade",
        "-r", str(requirements_file)
    ])

    return python_exe


def main():
    # Paths
    script_dir = Path(__file__).parent  # scripts/shipping/build
    shipping_dir = script_dir.parent     # scripts/shipping
    project_root = shipping_dir.parent.parent  # project root
    converter_script = shipping_dir / "conversion" / "convert_fsltl_batch.py"
    requirements_file = script_dir / "converter-requirements.txt"
    output_dir = project_root / "src-tauri" / "resources"
    venv_dir = project_root / "build" / "converter-venv"

    # Ensure output directory exists
    output_dir.mkdir(parents=True, exist_ok=True)

    # Setup venv with requirements
    venv_python = setup_venv(venv_dir, requirements_file)

    # Print versions from venv
    result = subprocess.run(
        [str(venv_python), "-c",
         "import PyInstaller, PIL, numpy; "
         "print(f'PyInstaller {PyInstaller.__version__}, ')"
         "print(f'Pillow {PIL.__version__}, ')"
         "print(f'NumPy {numpy.__version__}')"],
        capture_output=True, text=True
    )
    if result.returncode == 0:
        versions = result.stdout.replace('\n', '')
        print(f"[build_converter] Venv packages: {versions}")

    # Build the executable using the spec file
    print(f"[build_converter] Building {converter_script.name}...")

    spec_file = script_dir / "fsltl_converter.spec"

    # PyInstaller command - use spec file which has all hidden imports defined
    cmd = [
        str(venv_python), "-m", "PyInstaller",
        "--distpath", str(output_dir),
        "--workpath", str(project_root / "build" / "pyinstaller"),
        "--clean",
        "--noconfirm",
        str(spec_file)
    ]

    print(f"[build_converter] Running: {' '.join(cmd)}")
    result = subprocess.run(cmd, cwd=project_root)

    if result.returncode != 0:
        print(f"[build_converter] ERROR: PyInstaller failed with code {result.returncode}")
        return 1

    # Verify output (PyInstaller appends .exe on Windows, no extension elsewhere)
    output_name = "fsltl_converter.exe" if sys.platform == "win32" else "fsltl_converter"
    output_bin = output_dir / output_name
    if not output_bin.exists():
        print(f"[build_converter] ERROR: Output file not found at {output_bin}")
        return 1

    # PyInstaller succeeds even when a module the converter needs is missing from the bundle
    result = subprocess.run([str(output_bin), "--self-test"], cwd=project_root)
    if result.returncode != 0:
        print(f"[build_converter] ERROR: {output_bin} does not start (--self-test exited {result.returncode})")
        output_bin.unlink()
        return 1

    size_mb = output_bin.stat().st_size / (1024 * 1024)
    print(f"[build_converter] SUCCESS: {output_bin} ({size_mb:.1f} MB)")

    return 0


if __name__ == "__main__":
    sys.exit(main())
