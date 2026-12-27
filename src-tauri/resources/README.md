# FSLTL Converter Resource

The converter should be in this directory before building the Tauri app: `fsltl_converter.exe` on Windows, `fsltl_converter` for the Mac build.

## Building the Converter

From the project root:

```bash
# Builds the executable and copies it here (needs Python 3.12, or uv to fetch it)
pnpm run build:converter
```

## Requirements

- Python 3.12, or `uv` to fetch it
- PyInstaller, Pillow and NumPy are installed by the build into its own virtual environment

## Notes

- The executable is ~20-30MB due to bundled Python and dependencies
- It's a console application: `fsltl_converter --job job.json --result result.json` reads a JSON job and writes a JSON result (per-livery outcome and errors); stdout and stderr are UTF-8 logs

## Airport surfaces

`airport-surfaces.json.gz` holds the airport pavement that terrain flattening uses, and `airport-surfaces-LICENSE-GPL-2.0.txt` is the licence of that data. Both are bundled with the app and written by `scripts/shipping/data-generation/extract-airport-surfaces.py`; [CREDITS.md](../../CREDITS.md) gives the source and terms.
