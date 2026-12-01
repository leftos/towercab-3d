---
paths:
  - "src/renderer/services/MSFSModelConversionService.ts"
  - "src/renderer/services/AircraftModelService.ts"
  - "src/renderer/services/ModService.ts"
  - "src-tauri/src/conversion.rs"
  - "src-tauri/src/msfs.rs"
  - "scripts/shipping/conversion/**"
  - "scripts/shipping/build/build_converter.py"
---

# MSFS model conversion and mods

The pipeline, the model matching flow and the `msfsModels` settings are in `docs/msfs-model-conversion.md`. Mod folders (`mods/aircraft/{TYPE}/`, `mods/towers/{ICAO}/`, each a `manifest.json` and a `model.glb`) and the manifest format are in `MODDING.md`; mods load at startup, so a new mod needs a restart.

- **One owner.** `ConversionOwner` in `src-tauri/src/conversion.rs` is the only place a converter is started; never start `fsltl_converter` anywhere else. Its limits, timeouts and shared jobs are in the doc's "Conversion Owner".
- **Package rule.** The converter opens only files inside the model's MSFS package (the folder holding `SimObjects/Airplanes`), with junctions and symlinks followed, and accepts a glTF buffer or image URI only as a plain file name. A whole-package junction (how AIG is installed on some machines) works; a junction on only `SimObjects` or `Airplanes` fails. Details in the doc's "Job file".
- **Converter tests.** Stdlib `unittest` in `scripts/shipping/conversion/` (needs Pillow and numpy), run through the gate:

  ```bash
  uv run --no-project --python 3.12 --with pillow --with numpy python -m unittest discover -s scripts/shipping/conversion -p "test_*.py" -v
  ```
