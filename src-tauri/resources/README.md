# FSLTL Converter Resource

The `fsltl_converter.exe` file should be placed in this directory before building the Tauri app.

## Building the Converter

From the project root:

```bash
# Install dependencies
pip install pyinstaller pillow numpy

# Build the executable
cd scripts
pyinstaller fsltl_converter.spec

# Copy to resources
cp dist/fsltl_converter.exe ../src-tauri/resources/
```

## Requirements

- Python 3.10+
- PyInstaller
- Pillow (PIL) with DDS support
- NumPy

## Notes

- The executable is ~20-30MB due to bundled Python and dependencies
- It's a console application: `fsltl_converter --job job.json --result result.json` reads a JSON job and writes a JSON result (per-livery outcome and errors); stdout and stderr are UTF-8 logs

## Airport surfaces

`airport-surfaces.json.gz` holds the airport pavement that terrain flattening uses, and `airport-surfaces-LICENSE-GPL-2.0.txt` is the licence of that data. Both are bundled with the app and written by `scripts/shipping/data-generation/extract-airport-surfaces.py`; [CREDITS.md](../../CREDITS.md) gives the source and terms.
