# MSFS Model Conversion Pipeline

This document describes the complete pipeline for converting Microsoft Flight Simulator (MSFS) aircraft models from FSLTL and AIG traffic add-ons into GLB format usable by TowerCab 3D.

- [MSFS Conversion Steps](msfs-conversion-steps.md): the conversion steps, data formats, known and fixed issues (livery texture folder order among them) and the animation clips the viewer drives.
- [MSFS Model Index](msfs-model-index.md): embedded source metadata and converter versions, the model index cache, the conversion owner, model matching and the `msfsModels` settings.

## Tasks

Files are in the order to read them, under `src/renderer/` except `src-tauri/`, `scripts/` and `tests/`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| MSFS model indexing, the index cache, or what a remote browser gets from it | `src-tauri/src/msfs/mod.rs` (`detect_msfs_installations`) → `msfs/source.rs` → `src-tauri/src/msfs/listing.rs` (`index_source` → `scan_package`) → `msfs/plan.rs` (`plan_index`) → `msfs/store.rs` (`ModelIndexStore`) → `msfs/cache.rs` (`load_model_cache`, `save_model_cache`) → `msfs/remote.rs` (`remote_index`, `find_index_entry`) → `msfs/tests/` (`reindex.rs`, `listing_failures.rs`, `store.rs`, `remote.rs`, `out_of_reach.rs`) → `src-tauri/src/server/msfs_models.rs` (`/api/msfs/*`) → `services/MSFSModelConversionService.ts` (`initialize`, `buildFsltlIndex`, `fetchRemoteModelIndex`) → `services/msfsDetection.ts` (`detectAndIndex`, `folderMessage`) → `App.tsx` (`finishLoading`) → `stores/globalSettingsStore.ts` (`updateMsfsModels`) → `components/UI/settings/panels/ModelSourcesPanel.tsx`, `VmrFilesPanel.tsx`, `ModelCachePanel.tsx` (`settings/registry/models.ts`) | [Model Index Cache](msfs-model-index.md#model-index-cache); [remote-server.md](remote-server.md) |
| Which glTF a livery's model comes from (attachments, LOD choice, aircraft.cfg parsing, borrowed models) | `src-tauri/src/msfs/aircraft_cfg.rs` (`parse_aircraft_cfg_str`) → `msfs/gltf.rs` (`find_gltf_in_model_dir`, `is_attachment_gltf`) → `msfs/folder.rs` (`AircraftFolder::own_model_gltf`) → `msfs/resolve.rs` (`ModelRegistry`, `IndexContext::resolve`) | [Livery Texture Folder Order](msfs-conversion-steps.md#livery-texture-folder-order-fixed) |
| Converter tests, or the GLB source lookup | `scripts/shipping/conversion/test_*.py` → `scripts/debugging/lookup_glb_source.py` → `.claude/rules/msfs-conversion.md` | "Debugging" below |
| The model cache folder: which files are TowerCab's own, finding and deleting them, the count and size Settings shows, Clear cache, a change of folder, the size limit, when each model was last used, what a browser may fetch | `src-tauri/src/model_cache.rs` (`own_file`) → `src-tauri/src/model_cache/index.rs` (`ModelCacheIndex`) → `src-tauri/src/model_cache/stamps.rs` → `src-tauri/src/model_cache/trim.rs` → `src-tauri/src/model_cache/generation.rs` (`CacheGeneration`) → `src-tauri/src/model_cache.rs` (`clear_converted_models`, `is_in_use`) → `components/UI/settings/registry/models.ts` → `stores/globalSettingsStore.ts` (`saveMsfsUpdate`) → `src-tauri/src/settings.rs` (`write_global_settings`) → `src-tauri/src/settings/changes.rs` (`write_host_settings`) → `src-tauri/src/model_cache.rs` (`follow_settings_write`, `take_in_published`) → `src-tauri/src/conversion.rs` (`run_job`) → `src-tauri/src/lib.rs` (`broadcast_observation_message`) → `src-tauri/src/server/observations.rs` (`ModelCache`, `Init`) → `src-tauri/src/model_cache/staging.rs` (`produce`) → `src-tauri/src/msfs/glb.rs` (`read_glb_extras`, `check_glb_length`) → `src-tauri/src/server/msfs_models.rs` (`list_msfs_converted_models`, `serve_msfs_model`) → `App.tsx` → `services/hostModelCache.ts` → `hooks/useRemoteObservations.ts` → `services/MSFSModelConversionService.ts` (`hostGeneration`, `loadCachedModels`, `checkDiskCache`, `clearCache`) → `services/modelCacheGeneration.ts` → `services/AircraftModelService.ts` (`convertedFilesCleared`) → `services/convertedAnswers.ts` → `hooks/useAircraftModels.ts` → `services/onScreenModels.ts` → `src-tauri/src/model_cache.rs` (`report_models_on_screen`) → `services/SettingsSharedWorkerService.ts` → `components/UI/settings/panels/ModelCachePanel.tsx` → `services/MSFSModelConversionService.test.ts` → `tests/aircraft-model-cache.test.ts` → `tests/aircraft-model-clear-cache.*.test.ts` → `tests/model-cache-generation.*.test.ts` → `services/onScreenModels.test.ts` | [Cache Integrity](msfs-model-index.md#cache-integrity) |
| MSFS model conversion: a livery fails to convert, or converts with missing or wrong paint, shading or see-through parts, or with misplaced, stuck or unwanted parts, or at the wrong size; job file, paths, output names, GLB check | `src-tauri/src/conversion.rs` → `src-tauri/src/model_cache/staging.rs` → `scripts/shipping/conversion/convert_fsltl_batch.py` → `scripts/shipping/conversion/gltf_ground_parts.py` → `scripts/shipping/conversion/gltf_materials.py` → `scripts/shipping/conversion/gltf_images.py` → `scripts/shipping/conversion/dds_format.py` → `scripts/shipping/conversion/gltf_geometry.py` → `scripts/shipping/conversion/gltf_skin_pose.py` → `scripts/shipping/conversion/gltf_skin.py` → `scripts/shipping/conversion/gltf_pose.py` → `scripts/shipping/conversion/gltf_scale.py` → `scripts/shipping/conversion/gltf_vertices.py` → `scripts/shipping/conversion/gltf_compact.py` → `src-tauri/src/msfs/glb.rs` (`read_glb_extras`) → `msfs/mod.rs` (`convert_msfs_model`) → `msfs/textures.rs` (`texture_cfg_fallbacks`) → `services/MSFSModelConversionService.ts` | [Conversion Owner](msfs-model-index.md#conversion-owner) |
| Change how a model conversion is started (what asks for one, which goes first) | `hooks/useAircraftModels.ts` → `services/AircraftModelService.ts` → `services/MSFSModelConversionService.ts` (`convertModel`, `queueConversion`, `processQueue`, `setCameraPosition`) → `src-tauri/src/msfs/mod.rs` (`convert_msfs_model`) → `src-tauri/src/conversion.rs` → `services/MSFSModelConversionService.test.ts` | [Conversion Owner](msfs-model-index.md#conversion-owner) |
| Conversion queue: limits, timeouts, kill, cancel, shared jobs, what a remote gets back | `src-tauri/src/conversion.rs` (`ConversionOwner`, `acquire_permits`, `execute`, the `tests` module) → `src-tauri/src/server/msfs_models.rs` (`request_msfs_conversion`, `convert_for_remote`) → `services/MSFSModelConversionService.ts` (`executeRemoteConversion`, `handleRefusal`) → `services/conversionFailures.ts` (`askHostToConvert`, `HostPause`) → `services/conversionFailures.test.ts` | [Conversion Owner](msfs-model-index.md#conversion-owner); [remote-server.md](remote-server.md) |
| Change which model an aircraft gets (order, VMR rules, fallbacks, failures) | `utils/aircraft/matchModel.ts` (`matchCandidates`) → `utils/aircraft/matchModel.test.ts` → `services/AircraftModelService.ts` (`getModelInfo`, `checkMsfsModel`) → `services/MSFSModelConversionService.ts` (`matchCandidates`, `setSourceModels`, `conversionBlockedUntil`) → `services/conversionFailures.ts` (`ConversionFailures`) → `services/failedModelLoads.ts` → `services/UserVMRService.ts` → `services/vmrUtils.ts` → `utils/aircraft/closestScale.ts` → `public/aircraft-dimensions.json` → `tests/aircraft-model-cache.test.ts` | [Model Matching Flow](msfs-model-index.md#model-matching-flow) |
| The lights of a converted aircraft: reading them from its package, what each line means, how the page keeps them, the dev server and the film export (nothing draws them) | `services/aircraftLights.ts` (`aircraftLightsOf`) → `src-tauri/src/msfs/lights.rs` (`model_lights`) → `src-tauri/src/model_cache/index.rs` (`peek_current`) → `src-tauri/src/msfs/glb.rs` (`read_glb_extras`) → `src-tauri/src/server/msfs_models.rs` (`get_msfs_model_lights`) → `utils/aircraft/lightLines.ts` → `utils/gltfAnimationParser.ts` (`readModelNodes`) → `scripts/dev/msfsModels.ts` → `scripts/dev/film/exportModels.ts` → `src-tauri/src/msfs/tests/lights.rs` → `services/aircraftLights.test.ts` → `utils/aircraft/lightLines.test.ts` → `tests/devApiModels.test.ts` → `tests/exportModels.test.ts` | [Cache Integrity](msfs-model-index.md#cache-integrity) |
| Which liveries a headless page, a still or a film take draws | `services/MSFSModelConversionService.ts` (`fetchRemoteModelIndex`, `loadRemoteConvertedModels`) → `services/AircraftModelService.ts` (`checkMsfsModel`) → `hooks/useAircraftModels.ts` → `scripts/dev/devApi.ts` → `scripts/dev/msfsModels.ts` → `scripts/dev/film/exportModels.ts` → `tests/devApiModels.test.ts` | [DRIVING_CONVENTIONS.md](DRIVING_CONVENTIONS.md) |

## Overview

MSFS uses a modified glTF format with:
- Separate `.gltf` (JSON) and `.bin` (binary) files
- DDS textures (including BC7/DXT10 compressed formats)
- One index list per mesh, shared by its primitives, with each primitive's part in `extras.ASOBO_primitive`, and triangles wound clockwise (glTF winds them counter-clockwise)
- Normals as four signed bytes in an interleaved vertex
- MSFS-specific extensions (ASOBO_*, MSFT_texture_dds)
- Non-standard data encoding (float16 UVs stored as SHORT)

Our converter transforms these into self-contained GLB files with embedded PNG textures.

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    TowerCab 3D Application                       │
├─────────────────────────────────────────────────────────────────┤
│  MSFSModelConversionService.ts (TypeScript)                     │
│  - Detects FSLTL/AIG installations                              │
│  - Holds the model indexes that msfs/ builds                    │
│  - Manages conversion queue and caching                         │
│  - Calls Rust backend for conversion                            │
├─────────────────────────────────────────────────────────────────┤
│  conversion.rs (Rust/Tauri Backend)                             │
│  - ConversionOwner: the only place a converter is started       │
│  - Limits, timeout, shared jobs (msfs-model-index.md)           │
├─────────────────────────────────────────────────────────────────┤
│  msfs/ (Rust/Tauri Backend)                                     │
│  - Handles file I/O and path resolution                         │
│  - Builds model indexes from aircraft.cfg                       │
│  - Caches model indexes as JSON                                 │
├─────────────────────────────────────────────────────────────────┤
│  model_cache.rs (Rust/Tauri Backend)                            │
│  - The cache folder in use, and which files in it are ours      │
│  - Lists, finds, trims and deletes converted models             │
│  - Moves a converted model from staging to its name             │
├─────────────────────────────────────────────────────────────────┤
│  fsltl_converter.exe (Python/PyInstaller)                       │
│  - Parses GLTF JSON structure                                   │
│  - Converts DDS textures to PNG                                 │
│  - Transforms data formats (float16 → float32)                  │
│  - Assembles GLB binary                                         │
└─────────────────────────────────────────────────────────────────┘
```

Entry points per layer:

- `MSFSModelConversionService`: `initialize()` detects FSLTL and AIG in the Community folder and has `msfs/` build the model indexes, which it holds. `resolveSourceModel()` finds a model by name, honouring source priority; `matchCandidates()` gives the models to try for an aircraft, best first, as `utils/aircraft/matchModel.ts` orders them.

  `convertModel()` queues a conversion through the Rust backend: 2 at a time on the desktop, while a remote browser asks `POST /api/msfs/convert`, 1 at a time, and retries a 503 up to 3 times. The service also keeps the converted models it knows in memory; the host keeps the [size limit](msfs-model-index.md#cache-integrity).
- `src-tauri/src/msfs/` (commands in `mod.rs`, `msfs_model_lights` in `lights.rs`, indexing in `listing.rs`): `detect_msfs_installations()` finds the FSLTL and AIG folders; `list_fsltl_models()` / `list_aig_models()` parse `aircraft.cfg` and index liveries with their own texture folders and `texture.cfg` fallbacks. Model indexes are held in memory and cached as JSON files, and only changed aircraft folders are re-indexed (see [Model Index Cache](msfs-model-index.md#model-index-cache)).

  A source counts as installed when its folder in the Community folder (`fsltl-traffic-base`, `aig-aitraffic-oci`) holds `SimObjects/Airplanes` (`source_package`). FSLTL's rules files are not looked at: their names differ between its versions. While the Community folder cannot be reached, a source counts as found when a converted model of it can still be drawn, and the lists hold only those ([Model Index Cache](msfs-model-index.md#model-index-cache)).

  `convert_msfs_model()` is the host command, awaiting the `ConversionOwner`. The cache folder commands are in `src-tauri/src/model_cache.rs`: `list_converted_models()` lists those of the current converter version, loaded at startup and keyed by the source and title embedded in each GLB, `find_converted_model()` returns a livery's cached GLB, or null, `model_cache_figures()` answers their count and size, and `clear_converted_models()` deletes them.

  `report_models_on_screen()` takes the desktop page's converted models on screen. The list, find, figures and clear commands go through the [converted-model index](msfs-model-index.md#cache-integrity).
- `fsltl_converter`: reads a JSON job (`--job`), writes a JSON result (`--result`), converts glTF plus DDS textures to GLB at the chosen texture scale (full, 2k, 1k or 512), and handles several liveries per aircraft folder. It is built with PyInstaller (`pnpm run build:converter`); the build then runs it with `--self-test` and fails when it does not start.

## Source Model Differences

### FSLTL Models
- **Skinning**: Only small parts of some general aviation models (such as brakes and legs)
- **Animations**: Node-based only (gear, control surfaces)
- **Attributes**: POSITION, TEXCOORD_0, TEXCOORD_1, NORMAL, TANGENT, COLOR_0
- **Complexity**: Simpler, designed for AI traffic performance

### AIG Models
- **Skinning**: Yes in source (wing flex, stabilizer flex via GPU skinning)
  - **Note**: A converted model has no skins; each skinned mesh hangs on the parent of its skin's skeleton, whose frame its vertices are in ([MSFS Skinning Incompatibility](msfs-conversion-steps.md#msfs-skinning-incompatibility-fixed))
- **Animations**: Both node-based and skeletal (Wingflex_L/R, Stabilizer_Flex)
- **Attributes**: POSITION, TEXCOORD_0, TEXCOORD_1, NORMAL, TANGENT, COLOR_0, JOINTS_0, WEIGHTS_0
  - **Note**: JOINTS_0 and WEIGHTS_0 are removed during conversion, with the skins
- **Complexity**: Higher fidelity, more detailed models

## File Locations

| File | Purpose |
|------|---------|
| `scripts/shipping/conversion/convert_fsltl_batch.py` | Python converter source |
| `scripts/shipping/conversion/gltf_ground_parts.py` | Leaves out the parts MSFS shows only on a parked aircraft |
| `scripts/shipping/conversion/gltf_geometry.py` | Each primitive's index list, the winding and the normals |
| `scripts/shipping/conversion/gltf_materials.py` | Materials, frost and invisible parts, which images keep alpha |
| `scripts/shipping/conversion/gltf_images.py` | Which images are read and written, missing textures, mipmap samplers |
| `scripts/shipping/conversion/dds_format.py` | Opens textures, the sRGB forms of BC1, BC2 and BC3 among them |
| `scripts/shipping/conversion/gltf_hidden.py` | Which triangles a `MASK` material's texture hides |
| `scripts/shipping/conversion/gltf_skin.py` | Where skinned meshes hang, and the removal of skins |
| `scripts/shipping/conversion/gltf_skin_pose.py` | Moves skinned parts that stand deflected in their source to where their clip has them level |
| `scripts/shipping/conversion/gltf_pose.py` | The static pose: each clip's key, straight nose wheels, neutral control surfaces |
| `scripts/shipping/conversion/gltf_scale.py` | The models a package draws at the wrong size, and their factors |
| `scripts/shipping/conversion/gltf_vertices.py` | Drops the vertices no triangle uses, and bounds the new lists |
| `scripts/shipping/conversion/gltf_compact.py` | The last step: drops what nothing names and rewrites the buffer |
| `scripts/shipping/conversion/test_gltf_ground_parts.py` | Tests of `gltf_ground_parts.py` |
| `scripts/shipping/conversion/test_gltf_geometry.py` | Tests of `gltf_geometry.py` |
| `scripts/shipping/conversion/test_gltf_materials.py` | Tests of `gltf_materials.py` and of the texture alpha |
| `scripts/shipping/conversion/test_gltf_images.py` | Tests of `gltf_images.py` |
| `scripts/shipping/conversion/test_dds_format.py` | Tests of `dds_format.py` |
| `scripts/shipping/conversion/test_gltf_scale.py` | Tests of `gltf_scale.py` |
| `scripts/shipping/conversion/test_gltf_vertices.py` | Tests of `gltf_vertices.py` |
| `scripts/shipping/conversion/test_gltf_compact.py` | Tests of `gltf_compact.py` |
| `scripts/shipping/conversion/test_gltf_hidden.py` | Tests of `gltf_hidden.py` |
| `scripts/shipping/conversion/test_gltf_skin.py` | Tests of `gltf_skin.py` |
| `scripts/shipping/conversion/test_gltf_skin_pose.py` | Tests of `gltf_skin_pose.py` |
| `scripts/shipping/conversion/test_gltf_pose.py` | Tests of `gltf_pose.py` |
| `scripts/shipping/conversion/test_convert_fsltl_batch.py` | Tests of the converter: package path refusal, atomic writes, the job |
| `scripts/shipping/conversion/test_lookup_glb_source.py` | Tests of the GLB source lookup utility |
| `scripts/debugging/lookup_glb_source.py` | GLB source file lookup utility |
| `scripts/shipping/build/build_converter.py` | PyInstaller build script; makes its environment with Python 3.12 whatever Python runs it (through `uv` when that is another version) |
| `scripts/shipping/build/test_build_converter.py` | Its tests, stdlib `unittest` |
| `scripts/shipping/build/converter-requirements.txt` | Python dependencies |
| `scripts/shipping/build/fsltl_converter.spec` | PyInstaller spec file |
| `src-tauri/resources/fsltl_converter[.exe]` | Bundled converter (`.exe` on Windows) |
| `src-tauri/src/conversion.rs` | Conversion owner: converter lookup, job file, output names, limits, timeout, job object |
| `src-tauri/src/msfs/mod.rs` | The Rust commands (detection, listing, `convert_msfs_model`) and public types |
| `src-tauri/src/msfs/listing.rs`, `plan.rs`, `store.rs`, `cache.rs`, `source.rs` | Indexing: package scan, reindex plan, held indexes, index cache file, the two sources |
| `src-tauri/src/msfs/aircraft_cfg.rs`, `folder.rs`, `resolve.rs`, `gltf.rs`, `textures.rs`, `fs_paths.rs` | aircraft.cfg parsing, and which glTF and texture folders a livery gets |
| `src-tauri/src/msfs/glb.rs`, `remote.rs` | GLB check and embedded metadata, what a remote browser gets |
| `src-tauri/src/msfs/lights.rs` | The light lines and datum of a converted model, read from its MSFS package |
| `src-tauri/src/model_cache.rs` | The cache folder, which files in it are TowerCab's own, and the commands that list, count, find and clear them and take what is on screen |
| `src-tauri/src/model_cache/index.rs` | The converted-model index: what the cache folder holds, and listing, counting, finding, serving and deleting from it |
| `src-tauri/src/model_cache/stamps.rs` | When each converted model was last used, and the file that keeps it across restarts |
| `src-tauri/src/model_cache/trim.rs` | The sweep of outdated and damaged models, and the size limit: which are deleted to keep the folder within it |
| `src-tauri/src/model_cache/generation.rs` | The cache's generation number, raised by a clear or a change of folder, and its announcement |
| `src-tauri/src/model_cache/staging.rs` | The cache's staging folder, and the publishing of a converted GLB to its name |
| `src/renderer/services/MSFSModelConversionService.ts` | Frontend service |
| `src/renderer/services/aircraftLights.ts` | Asks the host for a converted model's lights and keeps them by model address |
| `src/renderer/utils/aircraft/lightLines.ts` | What an aircraft's light lines mean, and their fit to the converted model |
| `src/renderer/services/msfsDetection.ts` | Detection through the host and the indexing of the wanted sources, and what the view says of a Community folder out of reach |
| `src/renderer/services/conversionFailures.ts` | Blocks after a failed conversion, the pause of a busy or unreachable host, and a remote browser's conversion request |
| `src/renderer/services/hostModelCache.ts` | The desktop window's generation listener, a browser's list of converted models, and the retries of a list |
| `src/renderer/services/onScreenModels.ts` | Tells the host which converted models the desktop page has on screen |
| `src/renderer/services/modelCacheGeneration.ts` | Counts the page's drops of converted models, and holds conversions back while the host deletes the files |
| `src/renderer/services/failedModelLoads.ts` | Which converted models failed their last load |
| `src/renderer/utils/aircraft/matchModel.ts` | The model index and the order of models to try for an aircraft |

## Debugging

### Lookup GLB Source Files
```bash
# The source and livery title come from the GLB's embedded extras, never from its file name:
python scripts/debugging/lookup_glb_source.py model.glb

# With custom Community folder:
python scripts/debugging/lookup_glb_source.py --community "D:/MSFS/Community" model.glb

# Dump node hierarchy:
python scripts/debugging/lookup_glb_source.py --dump-nodes model.glb

# Inspect specific node:
python scripts/debugging/lookup_glb_source.py --node 28 model.glb
```

### Inspect Source GLTF
```python
import json
with open('model.gltf', 'r') as f:
    gltf = json.load(f)
print(f"Has skins: {'skins' in gltf}")
print(f"Has animations: {'animations' in gltf}")
print(f"Extensions: {gltf.get('extensionsUsed', [])}")
```

### Inspect Converted GLB
```python
import json, struct
with open('model.glb', 'rb') as f:
    f.read(12)  # header
    json_len = struct.unpack('<I', f.read(4))[0]
    f.read(4)   # chunk type
    gltf = json.loads(f.read(json_len))
```

### Validate in glTF Validator
Use https://github.khronos.org/glTF-Validator/ for spec compliance.
