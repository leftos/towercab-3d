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

The pipeline, the model matching flow and the `msfsModels` settings are in `docs/msfs-model-conversion.md`. Mod folders (each a `manifest.json` with its models, such as `mods/aircraft/{TYPE}/`) and the manifest formats are in `MODDING.md`; mods load at startup, so a new mod needs a restart.

- **One owner.** `ConversionOwner` in `src-tauri/src/conversion.rs` is the only place a converter is started; never start `fsltl_converter` anywhere else. Its limits, timeouts and shared jobs are in the doc's "Conversion Owner".
- **FSLTL's permission.** FSLTL's public FAQ prohibits converting its models without permission; the owner has the FSLTL team's OK for the app's conversion. The clause is quoted in `docs/plans/showcase-video-terms.md`.
- **Package rule.** The converter opens only files inside the model's MSFS package (the folder holding `SimObjects/Airplanes`), with junctions and symlinks followed, and accepts a glTF buffer URI only as a plain file name. An image URI may carry a folder path, of which only the plain file name is looked up; one with a colon is refused. A whole-package junction (how AIG is installed on some machines) works; a junction on only `SimObjects` or `Airplanes` fails. Details in the doc's "Job file".
- **MSFS source traps.** A mesh's primitives share one index list (`extras.ASOBO_primitive` says which part is whose), triangles are wound clockwise, and the alpha of `OPAQUE` paint is a day and night switch, not transparency. Details in the doc's "Conversion Steps".

  A material with `ASOBO_material_invisible` is not drawn. Parts share their vertex lists, so a list's `min` and `max` take in parts that are left out ("Unused Vertices"). A picture that cannot be decoded is reported through `warn()`.

  Some parts show only on a parked aircraft, by a rule in AIG's separate behaviour package that the glTF does not carry ("Parts for a Parked Aircraft"). Some models are drawn at the wrong size; their factors are in `gltf_scale.py` ("Model Scale").
- **Skin frame.** A skinned mesh's vertices are in the frame of the parent of its skin's `skeleton` node, not in model space; see "MSFS Skinning Incompatibility" in the doc.
- **Clip neutral.** A control surface's neutral is not its clip's first key and differs by clip; see "Animation Baking for Static Display" in the doc. A nose wheel steering clip has its own rule ("Steering Animation Neutral Position").
- **Converter tests.** Stdlib `unittest` in `scripts/shipping/conversion/` (needs Pillow and numpy), run through the gate:

  ```bash
  uv run --no-project --python 3.12 --with pillow --with numpy python -m unittest discover -s scripts/shipping/conversion -p "test_*.py" -v
  ```
