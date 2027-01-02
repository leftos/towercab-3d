# MSFS Model Conversion Pipeline

This document describes the complete pipeline for converting Microsoft Flight Simulator (MSFS) aircraft models from FSLTL and AIG traffic add-ons into GLB format usable by TowerCab 3D.

## Tasks

Files are in the order to read them, under `src/renderer/` except `src-tauri/`, `scripts/` and `tests/`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| MSFS model indexing, the index cache, or what a remote browser gets from it | `src-tauri/src/msfs.rs` (`index_source` → `plan_index` → `scan_package`; `ModelIndexStore`, `load_model_cache`, `save_model_cache`, `remote_index`, `find_index_entry`; the `tests` module) → `src-tauri/src/server/msfs_models.rs` (`/api/msfs/*`) → `services/MSFSModelConversionService.ts` (`initialize`, `buildFsltlIndex`, `fetchRemoteModelIndex`) → `stores/globalSettingsStore.ts` (`updateMsfsModels`) → `components/UI/settings/panels/ModelSourcesPanel.tsx`, `VmrFilesPanel.tsx`, `ModelCachePanel.tsx` (`settings/registry/models.ts`) | "Model Index Cache" below; [remote-server.md](remote-server.md) |
| Which glTF a livery's model comes from (attachments, LOD choice, aircraft.cfg parsing, borrowed models) | `src-tauri/src/msfs.rs` (`parse_aircraft_cfg_str` → `find_gltf_in_model_dir`, `is_attachment_gltf` → `AircraftFolder::own_model_gltf` → `ModelRegistry` → `IndexContext::resolve`) | "Livery Texture Folder Order" below |
| Converter tests, or the GLB source lookup | `scripts/shipping/conversion/test_*.py` → `scripts/debugging/lookup_glb_source.py` → `.claude/rules/msfs-conversion.md` | "Debugging" below |
| Change what a converted GLB holds, or the converter version | `scripts/shipping/conversion/convert_fsltl_batch.py` → `src-tauri/src/conversion.rs` → `services/MSFSModelConversionService.ts` → `utils/gltfAnimationParser.ts` → `utils/gltf/groundDataComputation.ts` → `scripts/dev/film/exportModels.ts` → `scripts/shipping/build/fsltl_converter.spec` | "Converter Version System" below |
| MSFS model conversion: a livery fails to convert, or converts with the wrong paint, shading or see-through parts; job file, paths, output names, GLB check | `src-tauri/src/conversion.rs` → `scripts/shipping/conversion/convert_fsltl_batch.py` → `scripts/shipping/conversion/gltf_materials.py` → `scripts/shipping/conversion/gltf_geometry.py` → the other `gltf_*.py` beside it ("File Locations") → `src-tauri/src/msfs.rs` (`read_glb_extras`, `convert_msfs_model`, `texture_cfg_fallbacks`) → `services/MSFSModelConversionService.ts` | "Conversion Owner" below |
| Change how a model conversion is started (what asks for one, which goes first) | `hooks/useAircraftModels.ts` → `services/AircraftModelService.ts` → `services/MSFSModelConversionService.ts` (`convertModel`, `queueConversion`, `processQueue`, `setCameraPosition`) → `src-tauri/src/msfs.rs` (`convert_msfs_model`) → `src-tauri/src/conversion.rs` → `services/MSFSModelConversionService.test.ts` | "Conversion Owner" below |
| Conversion queue: limits, timeouts, kill, cancel, shared jobs, what a remote gets back | `src-tauri/src/conversion.rs` (`ConversionOwner`, `acquire_permits`, `execute`, the `tests` module) → `src-tauri/src/server/msfs_models.rs` (`request_msfs_conversion`, `convert_for_remote`) → `services/MSFSModelConversionService.ts` (`executeRemoteConversion`, `handleRefusal`) | "Conversion Owner" below; [remote-server.md](remote-server.md) |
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
│  - Builds model indexes from aircraft.cfg                       │
│  - Manages conversion queue and caching                         │
│  - Calls Rust backend for conversion                            │
├─────────────────────────────────────────────────────────────────┤
│  conversion.rs (Rust/Tauri Backend)                             │
│  - ConversionOwner: the only place a converter is started       │
│  - Limits, timeout, shared jobs (see "Conversion Owner")        │
├─────────────────────────────────────────────────────────────────┤
│  msfs.rs (Rust/Tauri Backend)                                   │
│  - Handles file I/O and path resolution                         │
│  - Caches model indexes as JSON                                 │
├─────────────────────────────────────────────────────────────────┤
│  fsltl_converter.exe (Python/PyInstaller)                       │
│  - Parses GLTF JSON structure                                   │
│  - Converts DDS textures to PNG                                 │
│  - Transforms data formats (float16 → float32)                  │
│  - Assembles GLB binary                                         │
└─────────────────────────────────────────────────────────────────┘
```

Entry points per layer:

- `MSFSModelConversionService`: `initialize()` detects FSLTL and AIG in the Community folder and builds the model indexes. `resolveSourceModel()` finds a model by name, honouring source priority; `findModelByTypeAndAirline()` matches type and airline code; `findClosestModel()` is the dimension-based fallback with a scale factor.

  `convertModel()` queues a conversion through the Rust backend: 2 at a time on the desktop, while a remote browser asks `POST /api/msfs/convert`, 1 at a time, and retries a 503 up to 3 times. The service also keeps the memory and disk cache with LRU eviction.
- `msfs.rs`: `detect_msfs_installations()` finds the FSLTL and AIG folders; `list_fsltl_models()` / `list_aig_models()` parse `aircraft.cfg` and index liveries with their own texture folders and `texture.cfg` fallbacks. Model indexes are held in memory and cached as JSON files, and only changed aircraft folders are re-indexed (see "Model Index Cache").

  A source counts as installed when its folder in the Community folder (`fsltl-traffic-base`, `aig-aitraffic-oci`) holds `SimObjects/Airplanes` (`source_package`). FSLTL's rules files are not looked at: their names differ between its versions.

  `convert_msfs_model()` is the host command, awaiting the `ConversionOwner`. `scan_cache_directory()` loads pre-converted models at startup, keyed by the source and title embedded in each GLB, and `find_cached_model()` returns a livery's cached GLB, or null.
- `fsltl_converter`: reads a JSON job (`--job`), writes a JSON result (`--result`), converts glTF plus DDS textures to GLB at the chosen texture scale (full, 2k, 1k or 512), and handles several liveries per aircraft folder. It is built with PyInstaller (`pnpm run build:converter`); the build then runs it with `--self-test` and fails when it does not start.

## Source Model Differences

### FSLTL Models
- **Skinning**: Only small parts of some general aviation models (such as brakes and legs)
- **Animations**: Node-based only (gear, control surfaces)
- **Attributes**: POSITION, TEXCOORD_0, TEXCOORD_1, NORMAL, TANGENT, COLOR_0
- **Complexity**: Simpler, designed for AI traffic performance

### AIG Models
- **Skinning**: Yes in source (wing flex, stabilizer flex via GPU skinning)
  - **Note**: A converted model has no skins; each skinned mesh hangs on the parent of its skin's skeleton, whose frame its vertices are in ([MSFS Skinning Incompatibility](#msfs-skinning-incompatibility-fixed))
- **Animations**: Both node-based and skeletal (Wingflex_L/R, Stabilizer_Flex)
- **Attributes**: POSITION, TEXCOORD_0, TEXCOORD_1, NORMAL, TANGENT, COLOR_0, JOINTS_0, WEIGHTS_0
  - **Note**: JOINTS_0 and WEIGHTS_0 are removed during conversion, with the skins
- **Complexity**: Higher fidelity, more detailed models

## Conversion Steps

### 1. GLTF Parsing
```python
with open(gltf_path, 'r', encoding='utf-8') as f:
    gltf = json.load(f)
```

Load the source GLTF JSON and binary buffer.

### 1b. Parts for a Parked Aircraft

AIG's models carry chocks, open doors with stairs, tie-down ropes and covers, which MSFS shows only while the aircraft stands still with its lights off. The rule is in the package's behaviour file, not in the glTF, and the app draws none of these parts.

FSLTL's Citation CJ4 and King Air 350 carry a fuel hose and a power cable of the same kind.

`leave_out_ground_parts` in `gltf_ground_parts.py` takes the mesh and morph weights from every node whose name starts with one of `GROUND_PART_PREFIXES` (in any case), and from its descendants, before the images and materials are read. The nodes stay, so node indices and clips stay valid; the last step drops what nothing names ("Buffer Assembly").

### 2. Animation Detection
```python
def detect_animations(gltf: dict) -> bool:
    animations = gltf.get('animations', [])
    for anim in animations:
        name = anim.get('name', '').lower()
        if 'gear' in name or 'landing' in name or 'wheel' in name:
            return True
    return False
```

Check for landing gear animations (used for metadata).

### 2b. Model Discovery (Livery-Only Folders)

Some MSFS liveries are "texture-only" folders that reference a base model via `model.cfg`:

```ini
[models]
normal=..\..\FSLTL_A320\model.iae\FAIB_A320_IAE.xml
```

Or via `aircraft.cfg` with `base_container`:

```ini
base_container="..\FSLTL_A320"
```

The indexer in `msfs.rs` handles both patterns, and the converter is given the resolved glTF path:
1. Parse `model.cfg` to extract the relative path to the base model's XML (`parse_model_cfg`)
2. Fall back to the `aircraft.cfg` `base_container` reference (`IndexContext::resolve`)
3. Derive the glTF path from the base model folder

Texture directories are discovered case-insensitively, matching any folder containing "texture" (e.g., `TEXTURE`, `texture.AAL`, `oci.texture_772er`).

### 3. Texture Conversion (DDS → PNG)

`embed_images` in `gltf_images.py` runs once the materials are simplified ("Material Simplification"). It reads and decodes only the images a drawn part shows; the others go in the last step ("Buffer Assembly"). For each such image:

1. **Find texture file**: by the file name alone, whatever folder path the URI carries (`image_file_name`), in the model directory and then the texture directories, with `.DDS`, `.dds`, `.PNG`, `.png`, `.png.dds`, `.PNG.DDS` or no ending added (`TEXTURE_EXTENSIONS`); when none matches, the search runs again with the name's own ending (and a `.PNG` before it) taken off (`find_image_file`)
2. **Convert DDS**:
   - Decode with Pillow (`open_texture` in `dds_format.py`), which handles the DDS formats MSFS uses (BC1/BC3/BC5/BC7 and DX10)
   - Pillow refuses the sRGB forms of BC1, BC2 and BC3 (DXGI formats 72, 75 and 78), so `open_texture` opens them as 71, 74 and 77, which hold the same bytes
   - Create a neutral grey placeholder, with a warning, if the format can't be decoded
3. **Resize** (optional): Scale to target size (512, 1k, 2k, or full)
4. **Alpha**: Kept only where it is transparency, in the base colour image of a `BLEND` or `MASK` material that is drawn, so neither frost nor invisible (`images_keeping_alpha` in `gltf_materials.py`). Every other image is written as RGB. An image both kinds use keeps it, and `OPAQUE` ignores it

**Missing files**: an image with no file gets a warning, and every drawn material loses the textures that show it. Where that is the base colour texture, a `BLEND` or `MASK` material's primitives are left out, and any other material is neutral grey (`MISSING_GREY`).

**Mipmaps**: every texture has a sampler with `minFilter` `LINEAR_MIPMAP_LINEAR`; textures that came without a sampler share a new one.

MSFS uses the alpha of `OPAQUE` paint to switch between day and night, so it is dropped there. A kept alpha is resized apart from the colour (`resize_image`), since Pillow resizes RGBA with premultiplied colour, which blackens the colour under transparent parts.

### 4. UV Coordinate Conversion (float16 → float32)

MSFS stores UV coordinates as float16 values but declares them as `componentType: 5122` (SHORT).

### 4a. UV float16 Details

```python
# glTF componentType 5122 = SHORT, but MSFS uses it for float16
if acc['componentType'] != 5122:
    continue

# Read as float16, write as float32
for i in range(count):
    pos = offset + i * stride
    raw_bytes = bytes(bin_data[pos:pos+4])
    u = float(np.frombuffer(raw_bytes[0:2], dtype=np.float16)[0])
    v = float(np.frombuffer(raw_bytes[2:4], dtype=np.float16)[0])
    new_uv_data.extend(struct.pack('<ff', u, v))
```

The accessor is then updated:
```python
acc['componentType'] = 5126  # FLOAT
acc['normalized'] = False
```

### 5. Attribute Removal

The following mesh primitive attributes are removed:

| Attribute | Reason |
|-----------|--------|
| `COLOR_0` | Vertex colors not needed for traffic display |
| `TEXCOORD_1` | Secondary UVs (lightmaps) not used |
| `TANGENT` | Tangents removed (no normal mapping) |
| `JOINTS_*` | Bone indices, removed from every primitive, with or without a skin ("MSFS Skinning Incompatibility") |
| `WEIGHTS_*` | Bone weights, removed likewise |

**Preserved attributes:**
- `POSITION` - Vertex positions (required)
- `TEXCOORD_0` - Primary UV coordinates (required for textures)
- `NORMAL` - Vertex normals, so that CesiumJS lights the model ([aircraft-drawing](architecture/aircraft-drawing.md)); see "Index Lists, Winding and Normals"

### 5a. Index Lists, Winding and Normals

`rebuild_geometry` in `gltf_geometry.py` gives each indexed triangle primitive its own index list, appended to the buffer; the source's lists are left to the last step ("Buffer Assembly").

- **Own part**: `StartIndex`, `3 * PrimitiveCount` indices and `BaseVertexIndex` from `extras.ASOBO_primitive`, which is then removed. A primitive without it takes its whole accessor. Equal parts share one list.
- **Winding**: every triangle is turned round, to glTF's counter-clockwise order.
- **Index type**: `UNSIGNED_SHORT`, or `UNSIGNED_INT` when an index is above 65534.
- **Normals**: an interleaved `BYTE` `VEC4` or `VEC3` accessor becomes a normalized `BYTE` `VEC3`, which adds `KHR_mesh_quantization` to `extensionsUsed` and `extensionsRequired`. A `FLOAT` `VEC3` stays as it is.

A livery fails with `mesh N primitive M draws indices A to B, but its index accessor I holds C`, or with `mesh N primitive M index accessor I reads past buffer end ...`. The converter warns and goes on when a primitive is no indexed triangle list (its winding stays), or has `NORMAL` data in another form (the normals are left out).

### 6. Extension Removal

#### Removed Extensions
All MSFS-specific extensions are stripped:

| Extension | Purpose in MSFS |
|-----------|-----------------|
| `MSFT_texture_dds` | DDS texture references |
| `ASOBO_normal_map_convention` | Normal map format |
| `ASOBO_unique_id` | Asset identification |
| `ASOBO_material_glass` | Glass material properties |
| `ASOBO_material_kitty_glass` | Cockpit glass |
| `ASOBO_animation_retargeting` | Animation system |
| `ASOBO_asset_optimized` | Optimization flags |

Extensions are removed from:
- `extensionsUsed` / `extensionsRequired` arrays
- `asset.extensions`
- `materials[].extensions`
- `textures[].extensions`
- `nodes[].extensions`
- `meshes[].extensions`
- `meshes[].primitives[].extensions`
- `animations[].extensions`
- Root `extensions` object

### 7. Material Simplification

`convert_materials` in `gltf_materials.py` reduces every material to matt PBR:

- **Frost**: a material whose name starts with `FROST` (in any case) is a layer of ice (`FROST`, `FROST_LOW`, `FROST_BLAST`), which MSFS shows only in icing, and its primitives are left out. The name tells it apart, since decals and liveries use the same `ASOBO_material_blend_gbuffer` blending. A mesh left with no primitive is drawn by no node, so the last step drops it.
- **Invisible parts**: the primitives of a material with the `ASOBO_material_invisible` extension, which MSFS does not draw, are left out like frost.
- **Hidden parts**: a livery switches a part off (a satellite dome, an antenna) with alpha 0 under a `MASK` material. Such a part would still cast its shadow, so `rebuild_geometry` leaves out each triangle that no showing texel reaches (`HiddenTriangles` in `gltf_hidden.py`, on the picture as it ships). A triangle in doubt stays: no texture, a second or transformed set of texture coordinates, or one that spans the texture many times over.
- **Kept from the source**: `alphaMode`, `alphaCutoff` and `doubleSided`.
- **Set**: `metallicFactor` 0, `roughnessFactor` 1, `emissiveFactor` black.
- **Removed**: the metallic-roughness, emissive (MSFS lights its `_L` textures at night only), normal (MSFS's green channel is the other way round from glTF's) and occlusion textures, and the `ASOBO_*` and `MSFT_texture_dds` extensions.

### 8. Texture Reference Fixup

MSFS uses `MSFT_texture_dds` extension for texture sources. We migrate these to standard glTF:

```python
if 'extensions' in tex and 'MSFT_texture_dds' in tex['extensions']:
    dds_ext = tex['extensions']['MSFT_texture_dds']
    if 'source' in dds_ext and 'source' not in tex:
        tex['source'] = dds_ext['source']
```

### 8a. Model Scale

Some packages draw a model at the wrong size. `apply_model_scale` in `gltf_scale.py` looks the source glTF's file name (in any case) up in `MODEL_SCALES`, which holds AIG's Learjets. A model listed there gets one new node with that scale, appended last, as the only root of each scene, so no node index, clip or skin changes. It runs once the poses are baked ("Animation Baking for Static Display").

### 8b. Unused Vertices

The primitives of a mesh share their vertex lists, so a part that is left out leaves its vertices in them, inside the lists' `min` and `max`. `drop_unused_vertices` in `gltf_vertices.py` gives primitives that share lists (attributes and morph targets) new ones holding only the vertices they draw, with new index lists and new `POSITION` bounds.

A list used in full stays as it is. So do the lists of primitives that cannot be read (no indices, a sparse or unknown accessor, data or an index past the end, a position that is not finite), with one warning that the model may stand too high or low.

### 9. Buffer Assembly

The buffer holds, each part in its own bufferViews:

1. **Source binary data** (the source's own bufferViews: vertex and animation data)
2. **Converted float32 UV data** (new sequential bufferView, no byteStride), after padding to 4 bytes
3. **Converted PNG images** (each 4-byte aligned with its own bufferView)
4. **Index lists** of the primitives, each 4-byte aligned with its own bufferView ("Index Lists, Winding and Normals")
5. **Trimmed vertex and index lists**, each 4-byte aligned with its own bufferView ("Unused Vertices")

The last step, `compact` in `gltf_compact.py`, drops the meshes, materials, textures, samplers, images, accessors and bufferViews that nothing names, renumbers the rest and writes the buffer anew from the bufferViews still named. Attributes in a bufferView that several accessors share are not taken apart. A GLB left with no binary data declares no buffer.

### 10. GLB Output

```python
# GLB structure:
# [12-byte header] [JSON chunk] [BIN chunk]

header = struct.pack('<4sII', b'glTF', 2, total_length)
json_chunk = struct.pack('<II', len(json_bytes), 0x4E4F534A) + json_bytes
bin_chunk = struct.pack('<II', len(bin_data), 0x004E4942) + bin_data
```

## Data Format Reference

### glTF Component Types
| Value | Name | Size |
|-------|------|------|
| 5120 | BYTE | 1 |
| 5121 | UNSIGNED_BYTE | 1 |
| 5122 | SHORT | 2 |
| 5123 | UNSIGNED_SHORT | 2 |
| 5125 | UNSIGNED_INT | 4 |
| 5126 | FLOAT | 4 |

### Skinning Data Format (AIG Models)

AIG models use interleaved vertex data with `byteStride`:

```
Offset  Size  Attribute
0       12    POSITION (VEC3 FLOAT)
12      8     TEXCOORD_0 (VEC2 FLOAT, after conversion)
20      8     TEXCOORD_1 (VEC2, removed)
28      8     JOINTS_0 (VEC4 UNSIGNED_SHORT)
36      8     WEIGHTS_0 (VEC4 UNSIGNED_SHORT, normalized; SCALAR FLOAT in some models)
44      4     (padding to 48-byte stride)
```

**JOINTS_0**: Indices into the skin's `joints` array (0-based)
**WEIGHTS_0**: Normalized weights (0-65535 → 0.0-1.0), must sum to 1.0

Both are removed in conversion ("Attribute Removal").

### Skin Structure
```json
{
  "name": "skeleton #0",
  "skeleton": 91,           // The vertices are in the frame of its parent
  "joints": [91, 92, 103],  // Node indices for bones
  "inverseBindMatrices": 0  // Accessor for MAT4 array
}
```

## Known Issues

### 1. Interleaved Buffer Views
The converter preserves interleaved data but doesn't de-interleave. Some renderers may have issues with `byteStride` on certain attributes.

## Fixed Issues

### MSFS Skinning Incompatibility (Fixed)

**Problem**: skinned parts (wings, flaps, slats, spoilers, and legs or brakes on some general aviation models) stand in the wrong place in a standard glTF loader.

**Root cause**: the vertices of an MSFS skinned mesh are in the frame of the **parent of its skin's `skeleton` node**. That is neither model space nor where standard glTF skinning, with or without the `inverseBindMatrices`, puts them, and the transform of the mesh's own node does not apply.

**Fix**: `place_skinned_meshes` in `gltf_skin.py` treats every skinned part alike, slats included:

- The mesh and its morph weights move to a new node, named `<node>_placed` and appended to the node list, under the parent of the skeleton, with no transform of its own. The old node keeps its transform and children.
- A skin that names no `skeleton` is placed by its first joint. A skeleton without a parent, or a skin that names neither, puts the mesh at the root of the scene.
- A node naming a skin the file lacks keeps its mesh, with a warning.
- The skins are removed, and every `JOINTS_*` and `WEIGHTS_*` attribute of every primitive, skinned or not. No part is mirrored or hidden by its name.

### Animation Baking for Static Display (Fixed)

**Problem**: a model drawn without its animations playing has parts out of place: flaps, spoilers or gear standing up through the wing, rudders and ailerons hard over.

**Root cause**: MSFS poses many parts by their clips, not by the nodes' own transforms, and the neutral of a control surface is at no fixed place in its clip.

**Fix**: `bake_poses` in `gltf_pose.py` writes one pose of every clip into the nodes it moves; the animations stay in the file.

Every clip first gives each of its nodes its first key, or for a rotation the key nearest identity when one is within 5 degrees of it (`_neutral_key`). A nose wheel steering clip then poses its nodes where the wheel is straight ("Steering Animation Neutral Position"). A clip with `wingflex` in its name leaves the joints of the source's skins alone, since a converted wing has no skin to bend with them; this keeps the ailerons, slats and spoilers on it.

A control surface clip (`aileron`, `elevator` or `rudder` in its name, trim tabs included; never one with `spoiler`) then poses its nodes at the share of its time where the surface is neutral, parents before children, interpolating between keys:

| Clip | Neutral |
|---|---|
| Rudder, aileron | The middle |
| `inner_aileron` (777 flaperon) | The start |
| `l_aileron_key`, `r_aileron_key` in a glTF of the TFS A340-500 or -600 | Three quarters |
| Elevator, per node | The more level end, when it is level; else the middle |

Many elevator clips only droop, so an end is neutral. The converter measures the pitch of the surface under the node at the start, middle and end: the node takes the more level end when its pitch is under `LEVEL_PITCH` and the middle is not more level by over `MIDDLE_OVERRULES_END_BY`. A surface too small to measure takes the middle.

A surface clip whose data cannot be read or measured keeps its first pose, with a warning.

The flaperons of AIG's 787 are skinned parts, which a clip moves through joints alone, so posing nodes leaves them as modelled, far up. `pose_skinned_meshes` in `gltf_skin_pose.py` runs while the skins are still there: it moves the vertices and normals of every mesh skinned to a joint of the clips in `LEVEL_SHARES` by the motion of its joints, to the share of the clip where the flaperon is in line with the flaps. The moved lists are new ones, so a primitive that shares the old ones keeps them. A mesh that cannot be read stays as it is, with a warning.

### Steering Animation Neutral Position (Fixed)

**Problem**: a nose wheel stands turned on a parked aircraft.

**Root cause**: a steering clip's straight-ahead pose need not be its first key, and the rotation key nearest identity need not be straight either: a node's own frame can be turned against the aircraft.

**Fix**: after the first pose ("Animation Baking for Static Display"), `_pose_steering` in `gltf_pose.py` poses every node of a nose wheel steering clip at one clip time, the one at which the wheel is straight. A steering clip is told by its whole name (`NOSE_STEERING_CLIP_PATTERN`).

The time comes from the clip's rotation channel that turns the widest. A channel that turns from `PISTON_TURN_DEG` up to `FULL_TURN_DEG` is a piston and is left out.

| That channel | Straight |
|---|---|
| Turns `FULL_TURN_DEG` or more | Its first key: a full turn is straight at both ends |
| Turns less | The middle of its widest run that turns one way: the middle key, or half way between the two middle keys when that leaves even sides |

The nodes keep their first pose when no channel tells a time: no rotation channel can be measured, the sweep is under `LEAST_STEERING_DEG`, or the two middle keys leave uneven sides. A steering clip whose data cannot be read keeps it too, with a warning.

### FSLTL Model.cfg Path Resolution (Fixed)

**Problem**: FSLTL livery folders that reference a base model via `model.cfg` showed white/untextured aircraft or used wrong engine variant textures.

**Root Cause**: The Python converter's discovery logic for finding GLTF files was inconsistent:
1. Some livery folders don't contain GLTF directly - they have a `model.XXX/model.cfg` that points to a base model's XML
2. The XML file contains the actual GLTF filename (which varies by engine variant)
3. Python was sometimes deriving the GLTF name incorrectly or using the wrong variant

**MSFS Model Reference Structure**:
```
FSLTL_A321_DAL/              (livery folder)
├── aircraft.cfg             (defines liveries)
└── model.iae/               (model variant folder)
    └── model.cfg            (references base model)
        [models]
        normal=..\..\FSLTL_A321\model.iae\FAIB_A321_IAE.xml

FSLTL_A321/                  (base model folder)
├── model.iae/
│   ├── FAIB_A321_IAE.xml    (model XML - contains GLTF filename)
│   └── FAIB_A321_IAE_LOD0.gltf
└── TEXTURE/
    └── (shared textures)
```

**Fix**: The Rust backend parses `model.cfg` and the model XML it names (`parse_model_cfg`, `parse_model_xml` in `msfs.rs`).

**Job file**: The converter does no discovery; Rust hands it every resolved path in a JSON job (`--job job.json --result result.json`, see "Conversion Owner"):
- `gltf_path`: The exact GLTF file to convert (resolved via model.cfg)
- `texture_dirs`: Pre-computed texture directories including base model's textures
- `liveries`: each livery's `title` and the absolute `output` path of its GLB
- Python converter uses these paths instead of doing its own discovery, but still checks that each one resolves (junctions and symlinks followed) inside the model's MSFS package, the folder holding `SimObjects/Airplanes`; a texture folder outside it is dropped with a warning, and a `gltf_path` outside its package fails the livery
- The converter reads no `aircraft.cfg`. Every glTF buffer URI must be a single plain file name beside the glTF (no path separators, drive colon, URI scheme including `data:`, `.`/`..`, trailing dot or space, device names, or `< > " | ? *`).

  An image URI may carry a folder path: only the name after its last separator is looked up ("Texture Conversion"), and that name must be plain and the URI free of colons. Otherwise that livery fails

This ensures consistent behavior - Rust is the single source of truth for path resolution.

**Texture folders**: see "Livery Texture Folder Order".

**Result**: FSLTL liveries now correctly use:
- The exact GLTF file specified in the XML (correct engine variant)
- Textures from both the livery folder and the base model folder

### Livery Texture Folder Order (Fixed)

**Problem**: AIG aircraft displayed wrong airline liveries. For example, Alaska Airlines EMB-175 showed American Airlines colors, and the model index cache file grew very large.

**Root Cause**: Every livery's `texture_dirs` listed every `texture.*` folder of its aircraft folder (and of the first folder of its ICAO type). The converter takes a texture from the first folder holding the file, so `texture.AAL-American Airlines` came before `texture.ASA-Alaska Airlines` for both liveries.

```
aircraft.cfg for AIG EMB-175:
  [FLTSIM.0] - Alaska Airlines       texture=ASA-Alaska Airlines
  [FLTSIM.1] - American Airlines     texture=AAL-American Airlines

Texture folders in the aircraft directory:
  texture.AAL-American Airlines/
  texture.ASA-Alaska Airlines/
```

**Fix**: `IndexContext` in `msfs.rs` builds each livery's `texture_dirs` in this order, the converter searching them first to last (a folder listed twice is kept once, compared case-insensitively):

1. The livery's own texture folder: `texture.<texture=>` in the aircraft folder, matched case-insensitively (`texture` for an empty `texture=`), then the folders its `texture.cfg` names.
2. The aircraft folder's own `oci*` folders.
3. Every `texture*` and `oci*` folder of the `base_container` folder (FSLTL freighter variants).
4. When the livery's `model.cfg` resolves into another folder, every `texture*` and `oci*` folder of that folder. When it resolves into the livery's own aircraft folder, only that folder's plain `texture` folder with its fallbacks, then its `oci*` folders: never the other liveries' folders.
5. The base model's folders: the plain `texture` folder with its fallbacks, then the `oci*` folders, of the base folder of the same ICAO type whose name shares the longest prefix with the livery's folder name.
6. As the last resort, the `oci*` folders of the other aircraft folders of the same ICAO type, closest folder name first. Their `texture.*` livery folders are never listed.

A folder with no `[fltsim]` liveries gets one entry per `texture.*` folder (the same order, that folder first), or one entry with its plain `texture` folder and `oci*` folders when it has none.

**texture.cfg fallbacks**: a texture folder's `texture.cfg` (name matched case-insensitively) lists `fallback.N=<relative path>` in its `[fltsim]` section. They are followed in N order, each relative to the folder holding the cfg, with `\` or `/` separators; when that folder does not exist, the same path is tried relative to its parent, the aircraft folder.

A fallback folder's own `texture.cfg` is followed depth-first, up to 4 cfgs deep, and a folder already listed (cycles included) is skipped. A fallback that is not a folder, or that lies outside the package (the folder holding `SimObjects/Airplanes`, junctions resolved), is dropped with a warning in the host log. AIG liveries name `..\..\..\texture`, which resolves to no folder and is dropped.

**Model choice per livery**: each `[fltsim]` entry's own `model=` picks the glTF. An empty `model=` is the plain `model` folder. An entry with no `model=` uses the first non-empty `model=` of the file. When `model.<value>` exists in the aircraft folder only it is searched, its glTF first and then its `model.cfg`; otherwise every `model*` folder is.

Then the `base_container` folder's glTF, then for AIG the folder offering `model.<value>` for the same ICAO type, then the base model of the type. Among candidate folders the one whose name shares the longest prefix with the livery's folder name wins, then the smallest name.

**Order and encoding**: aircraft folders and their child folders are visited sorted by lower-case name, so the index does not depend on directory order. An `aircraft.cfg` that is not valid UTF-8 is read as Windows-1252; a UTF-8 BOM is dropped.

**Result**: Each livery lists a handful of folders (its own, its fallbacks and the shared ones) instead of every texture folder of its aircraft folder, so Alaska Airlines aircraft display the Alaska livery and the index stays small.

**Cache Invalidation**: `MODEL_CACHE_VERSION` changes force re-indexing whenever the indexed contents change.

### AIG Attachment GLTF Selected Instead of Main Model (Fixed)

**Problem**: Some AIG freighter folders hold overlay glTFs (such as `AIG_B757-200_PW_cargoF.gltf`, the cargo doors alone) beside the main model's `LOD0` glTF. MSFS composes them at runtime through `<ModelAttachments>` in the XML; picking an overlay draws the doors with no hull.

**Choice of glTF** (`find_gltf_in_model_dir` in `msfs.rs`; `find_gltf_in_dir` applies it to the first `model*` folder that has one):

- A file with `cockpit` or `interior` in its name is never the main model (`is_attachment_gltf`).
- The lowest number after `lod` wins (`gltf_lod_priority`, `LOD0` and `LOD00` alike). A name without one ranks last, so an overlay loses to the LOD model beside it.
- `cargo` in a name excludes nothing: a freighter or cargo-pod main model can carry it (`FSLTL` `B77L_cargo_LOD0`, an AIG `Cargo Pod` model).

## Animation Clips the Viewer Drives

The converter keeps the glTF animation clips; the viewer picks which ones to play by name (`classifyAnimationClip` in `utils/gltfAnimationParser.ts`). Gear progress drives gear clips, and the surface controller (`utils/surfaceAnimationController.ts`) drives spoiler, reverser and wheel-spin clips.

- **Excluded first** (driven by nothing): any name containing `STEER`, `custom_anim_C_WHEEL_LR`, `c_wheel` and `c_wheel_key`, `custom_anim_ROTATION_VELOCITY_BODY_Y_*`, `custom_anim_{LEFT,RIGHT,CENTER}_WHEEL_RPM_*`, `fx_tire_contactPoint_*`, `custom_anim_GROUND_VELOCITY_*` and `spoiler_UTT787_aileron`.
- **Wheel spin**: `custom_anim_{CENTER,LEFT,RIGHT}_WHEEL_ROTATION_ANGLE_*`, `WHEEL_ROLL_{center,left,right}`, `{c,l,r}_tire` with the suffixes `_anim`, `_blurred_key`, `_still_key`, `_roll` or `_key`, `center_tire_roll`, `tire_anim` and `GEAR_{Center,Left,Right}_Tire` and `Wheel_{F,L,R}_Roll`.
- **Spoiler**: `custom_anim_SPOILERS_{LEFT,RIGHT}_POSITION_*`, `{l,r}_spoiler_key`, `SPOILERS` (also spelled `SPOLIERS`, with an optional `_left` or `_right`), `HANDLING_Spoilers_{Ground,l,r}`, `*_Spoiler_{L,R,LR}[n]`, `Spoiler_{L,R}n`, `spoiler_Q_new`, the `TFS_777`, `TFS_A380` and `UTT_787` spoiler sets, and `AIA_Fokker_TailSpeedBrake`.
- **Reverser**: `custom_anim_REV_THRUST`, `reverse_thrust`, `REVERSER` and `REVERSERS`, `thrust_rev_n`, `engine_rev` and `custom_anim_TURB_ENG_REVERSE_NOZZLE_PERCENT_*`.
- **Gear**: every other clip with `GEAR` in its name (case-insensitive).

The patterns are an allowlist checked against the converted FSLTL and AIG models, so a new model family adds its names to the pattern lists in `gltfAnimationParser.ts`.

A wheel-spin clip plays only when every rotation track turns exactly one revolution (within 4 degrees), monotonic about one axis with no half-turn step; a clip that does not is left out. A wheel clip that targets a node a gear clip of the same model moves is dropped and logged once, since the two would overwrite each other's pose.

## Embedded Source Metadata

Converted GLB files contain embedded source metadata in `asset.extras.towercab3d`:

```json
{
  "asset": {
    "version": "2.0",
    "extras": {
      "towercab3d": {
        "converterVersion": 13,
        "source": "aig",
        "liveryTitle": "AIGAIM_United Airlines Boeing 737 MAX 8",
        "folderName": "AIGAIM_AIA_B737-MAX8",
        "aircraftType": "B38M",
        "icaoAirline": null,
        "gltfPath": "X:/Games/.../AIA_737-8_MAX_MSFS_LOD0.gltf",
        "textureDirs": ["X:/Games/.../texture.UAL-United Airlines", ...],
        "aircraftFolder": null
      }
    }
  }
}
```

This metadata allows tracing a converted GLB back to its source files without needing filesystem access. The host source paths (`source`, `liveryTitle`, `gltfPath`, `textureDirs`) are what the app and `lookup_glb_source.py` read; the file name is only a name.

### Converter Version System

The `converterVersion` field tracks which version of the conversion logic was used. When conversion bugs are fixed (e.g., animation baking for misaligned parts), this version is incremented to invalidate old cached models:

**Version History:**
- **Version 1**: Initial version with source metadata embedding
- **Version 2**: Added animation baking for MSFS models (fixes misaligned flaps, slats, gear, spoilers, etc.)
- **Version 3**: Fixed steering animations by using identity quaternion frame instead of frame 0
- **Version 4**: Fixed model.cfg parsing to read GLTF filename from XML (fixes wrong engine variant textures causing white models)
- **Version 5**: Fixed base_container resolution for FSLTL freighter variants (e.g., B77LF, B744F)
- **Version 6**: Rust handles model.cfg parsing and hands the converter its resolved paths (fixes wrong engine variant for liveries)
- **Version 7**: FROST materials (MSFS 2024 GeoDecalFrosted) replaced with solid color sampled from livery texture
- **Version 8**: Exclude cargo/attachment GTLFs from model selection; fix single-digit LOD matching (fixes invisible hulls on freighter models)
- **Version 9**: The app hands over a JSON job; output names are a sanitized title plus a hash of it (every GLB converted earlier is converted again once)
- **Version 10**: Each material draws its own part of a mesh, normals are kept with the winding they belong to, see-through materials stay see-through, frost layers and parts the livery hides are left out
- **Version 13**: Skinned wings, flaps and slats stand where the aircraft has them; rudders, elevators, ailerons and nose wheels are neutral; missing textures give grey or no parts; textures have mipmaps; sRGB block textures show their paint; AIG's Learjets are drawn at their size; invisible parts, AIG's chocks, stairs, ropes and covers, and unused data are left out

**Implementation:**
- Python converter: `CONVERTER_VERSION` constant in `convert_fsltl_batch.py`
- TypeScript frontend: `CONVERTER_VERSION` constant in `MSFSModelConversionService.ts`
- Rust owner and remote route: `CONVERTER_VERSION` constant in `conversion.rs`

All three must match; the Rust test `conversion::tests::converter_versions_match` checks it. When loading cached models on startup, the frontend deletes GLBs of its own with an old or missing converter version, or with no `source` or `liveryTitle` in their extras, so the model is converted again once when it is next requested. A GLB without `asset.extras.towercab3d` is not the converter's: the scan marks it (`is_ours`), and neither the start, the size limit nor Clear Cache deletes it, since a user may pick a folder that holds other models.

### Cache Integrity

- **Atomic GLB writes**: the converter writes each GLB to `.{name}.{pid}.tmp` beside the final name and renames it into place, so a failed or killed conversion never leaves a truncated GLB under the loaded name. At start the converter removes `.*.tmp` files older than one hour from its output folder.
- **Atomic index writes**: `save_model_cache` in `msfs.rs` writes the model index to a temp file in the cache folder and renames it over `{source}_model_cache.json`.
- **Damaged GLBs**: `scan_cache_directory` compares the length in each GLB's header with its file size. A mismatch, or a header that cannot be read, lists the GLB with no converter version (and logs a warning), so the app deletes it and converts the model again. One too damaged for its JSON to be read cannot be told from a foreign file and stays until its livery is converted again.
- **Index path form**: every path in the index is joined by name, as the `model.cfg` or `base_container` spells it, never resolved through junctions. Canonical paths serve only comparisons and the package rule. `normalize_path_string` turns `\\?\UNC\server\share` into `\\server\share`, so a Community folder on a network share works.
- **Index cache version**: `MODEL_CACHE_VERSION` in `msfs.rs` names the cache format. The listing does not use a cache of another version and rebuilds it once with a full scan.

  The indexed contents match aircraft.cfg keys exactly (`atc_id_enable` does not overwrite `atc_id`, and `model = "X"` with spaces is read), and each livery lists only its own texture folders (see "Livery Texture Folder Order").

## Model Index Cache

`index_source` in `msfs.rs` keeps one index per source (FSLTL and AIG), with a fingerprint per aircraft folder: the folder's own modification time and its `aircraft.cfg`'s modification time and size. The cache also records the package path and the `Airplanes` folder's modification time.

`ModelIndexStore`, held in Tauri managed state, keeps each source's index in memory, with the cache file as its persistence. The file is read once, on first use; a file that is missing or cannot be parsed gives no index, and a corrupt one is logged as a warning. A read that fails is tried again on the next use.

One listing of a source runs at a time. It puts its index in memory first and then saves the file, and keeps it only when the listed package is the one in the Community folder the settings name. `plan_index` picks what a listing does:

- **Reuse**: nothing changed, so the cached models are returned.
- **Full scan**: there is no usable cache (none, unreadable, another version or another package), an aircraft folder was added or removed, or the `Airplanes` folder's time changed.
- **Partial re-index**: some folders' fingerprints changed. `scan_package` still reads every aircraft folder, but resolves liveries again only for the changed folders, the folders of their old and new ICAO types, and the folders that borrow a model or texture from them or name them (`base_container`, `model.cfg`). The other folders keep their cached models.

A livery added inside an existing aircraft folder appears on the next start when it changes that folder's fingerprint, as an edit to `aircraft.cfg` does. An in-place edit of a `texture.cfg` or `model.cfg` alone changes no fingerprint and is not noticed.

A folder that could not be read in full (its listing, its `aircraft.cfg` or a `model.cfg`) is saved so that the next start reads it again. A missing or unlistable `Airplanes` folder, at any point of the scan, returns no models and saves nothing.

## Conversion Owner

Every conversion, from the host window (`convert_msfs_model`) or a remote browser (`POST /api/msfs/convert`), runs through `ConversionOwner` in `src-tauri/src/conversion.rs`, held in Tauri managed state.

It owns the converter lookup (`find_converter`), the job writer, the output-name function, and the Windows job object that kills the converter's whole process tree. On other systems a kill ends only the converter's direct child, so a process it started can outlive the kill. There is no other way to start a converter: the batch start, cancel and progress commands, `get_converter_path` and their TypeScript wrappers are gone.

- **Job and result**: the owner writes a JSON job (`job.json`: version, source, texture scale, `gltf_path`, `texture_dirs`, and each livery's title and absolute output path) into a fresh `tc3d-convert-*` folder under the system temp folder and runs `fsltl_converter --job <job> --result <result>`.

  The converter writes a JSON result (a `title`, `path`, `ok` and `error` per livery, plus `errors`) and exits 0 when every livery converted, 1 when one failed, 2 when the job is invalid. The folder is removed after the run; a folder older than a day, left by a crash, is swept when an owner starts. The converter reconfigures stdout and stderr to UTF-8, so a title outside the ANSI code page does not fail a finished conversion.
- **Output names**: `conversion::output_file_name` is the one function naming a GLB: `{fsltl|aig}_{sanitized title}-{hash}.glb`. The title keeps `[A-Za-z0-9._-]`, every other character becomes `_`, runs of `_` collapse, edge `.`, `_` and `-` go, and it is cut at 80 characters; `hash` is the FNV-1a 32-bit hash of the unsanitized title as 8 hex digits, so titles that sanitize alike stay apart. The Python never names a file; it writes the `output` path it is given.

  The prefix is the model index's `source` for the livery, which `convert_msfs_model` takes as an argument; the owner refuses any source but `fsltl` and `aig`.
- **Finding a cached GLB**: the file name cannot be read back as the title, so the app reads each GLB's embedded `source` and `liveryTitle`: `scan_cache_directory` lists the key `{source}_{liveryTitle}` from them, and `find_cached_model` (Tauri command; `source` must be `fsltl` or `aig`, else null) returns the GLB `output_file_name` names, or null.

  `read_glb_extras` in `msfs.rs` reads the JSON chunk at the length its header declares, and reads no extras from a chunk declaring more than 64 MiB or running past the end of the file.

- **Limits**: at most 2 converters at once in all; remote browsers share 1 of them, so the host always has a slot. A remote caller is allowed 1 conversion in flight per device (IP) and at most 8 remote requests waiting; a request past either is refused at once.
- **Timeouts**: a converter running past 5 minutes is killed (with its whole process tree on Windows, the direct child only elsewhere) and its callers get "timed out". A remote request waiting past 2 minutes for a slot is refused. The host has no queue wait, since its queue is the frontend's (2 at a time).

  A killed converter that has not ended within 10 s (`KILL_DEADLINE`) is given up: an error is logged and its slot is freed.
- **Shared jobs**: callers asking for the same output file (cache directory plus file name), host or remote, share one job; a job runs on a task the owner spawns. A host joining a remote browser's job promotes it and is never refused; a joining remote takes no remote slot.

  Closing or reloading a browser tab cancels its conversion only while it is still queued, no other device waits for it and no host ever asked for it. A running conversion finishes and leaves its model.
- **Verified output**: a conversion succeeds only when the output file exists, passes the cache scan's GLB check (`is_accepted_glb` in `msfs.rs`: the header length matches the file size), embeds the requested `liveryTitle` and is of the current converter version.

  A verified file found after a timeout kill counts as success; a timed-out job that finds only an older file reports the timeout.
- **Remote requests**: the model is looked up in the host's index first (enabled sources installed in the current Community folder), and a GLB already in the cache that passes the cache scan's check and is of the current converter version is answered without a converter. Any other cached file is converted again.

  A model not found while such a source is not yet listed in this session is HTTP 503 with `Retry-After: 30`. A refusal for load is HTTP 503 with `Retry-After: 30`. Remote conversions always use the host's `msfsModels.textureScale`, whatever the request says.
- **Browser retries**: on a 503 the frontend re-queues that model after `Retry-After` seconds (30 when absent), up to 3 times, then gives up for now without marking the model failed. A remote browser converts 1 model at a time; the desktop converts 2.

## Model Matching Flow

`AircraftModelService.checkMsfsModel` tries, in order, the first that matches winning:

1. **User VMR rules**: the rule's alternatives, the first one with a cached or convertible model.
2. **Registration match**: the callsign equals a private livery's `atc_id` for the type. For an aircraft with no airline code the result is cached per callsign (`{type}@{CALLSIGN}`), so two aircraft of one type do not share a livery.
3. **Type + airline**: the exact livery.
4. **Closest for the airline**: the airline's model closest in wingspan and length, with a scale factor.
5. **Generic**: the type's ZZZZ (no-airline) livery.
6. **Closest of any airline**: closest by size, skipping liveries registered to a private aircraft (no airline code, non-empty registration).

Within one source, when the first livery listed for a type and airline has a " - " suffix in its name and the source also has the one named without it, that plain one moves to just before it (`plainBeforeSpecial` in `utils/aircraft/plainLivery.ts`). This order also decides between equally close stand-ins.

With no MSFS match, `getModelInfo` goes on to custom VMR mods, the built-in mapped or direct model, the built-in closest by size, then PA28 (GA) or B738. Reloading the MSFS model index clears the cached matches.

## Settings (`GlobalSettings.msfsModels`)

- `communityPath`: the MSFS Community folder.
- `enableFsltl` / `enableAig`: turn each source on or off.
- `priority`: source priority order (`['fsltl', 'aig']`).
- `textureScale`: texture downscaling (`'full'` | `'2k'` | `'1k'` | `'512'`); remote conversions always use the host's.
- `cacheDirectory`: where converted GLB files are stored.
- `cacheLimitMB`: the cache's size limit, with LRU eviction past it.

`enableFsltl`, `enableAig`, `textureScale` and `cacheLimitMB` are host-owned (a remote write keeps the host's values); `communityPath`, `cacheDirectory` and `vmrFiles` are host-private.

## File Locations

| File | Purpose |
|------|---------|
| `scripts/shipping/conversion/convert_fsltl_batch.py` | Python converter source |
| `scripts/shipping/conversion/gltf_geometry.py` | Each primitive's index list, the winding and the normals |
| `scripts/shipping/conversion/gltf_materials.py` | Materials, frost, which images keep alpha |
| `scripts/shipping/conversion/gltf_hidden.py` | Which triangles a `MASK` material's texture hides |
| `scripts/shipping/conversion/gltf_skin.py` | Where a skinned mesh goes |
| `scripts/shipping/conversion/gltf_skin_pose.py` | Skinned parts that stand deflected in their source, moved level |
| `scripts/shipping/conversion/gltf_pose.py` | The one pose written into the nodes each clip moves |
| `scripts/shipping/conversion/gltf_ground_parts.py` | Parts only a parked aircraft shows |
| `scripts/shipping/conversion/gltf_scale.py` | Models drawn at the wrong size |
| `scripts/shipping/conversion/gltf_images.py` | Finds, converts and embeds the drawn parts' textures |
| `scripts/shipping/conversion/dds_format.py` | Opens DDS textures, the sRGB block formats among them |
| `scripts/shipping/conversion/gltf_vertices.py` | Drops the vertices no drawn triangle uses |
| `scripts/shipping/conversion/gltf_compact.py` | Drops what nothing names and writes the buffer anew |
| `scripts/shipping/conversion/test_gltf_geometry.py` | Tests of `gltf_geometry.py` |
| `scripts/shipping/conversion/test_gltf_materials.py` | Tests of `gltf_materials.py` and of the texture alpha |
| `scripts/shipping/conversion/test_gltf_hidden.py` | Tests of `gltf_hidden.py` |
| `scripts/shipping/conversion/test_gltf_skin.py` | Tests of `gltf_skin.py` |
| `scripts/shipping/conversion/test_gltf_skin_pose.py` | Tests of `gltf_skin_pose.py` |
| `scripts/shipping/conversion/test_gltf_pose.py` | Tests of `gltf_pose.py` |
| `scripts/shipping/conversion/test_gltf_ground_parts.py` | Tests of `gltf_ground_parts.py` |
| `scripts/shipping/conversion/test_gltf_scale.py` | Tests of `gltf_scale.py` |
| `scripts/shipping/conversion/test_gltf_images.py` | Tests of `gltf_images.py` |
| `scripts/shipping/conversion/test_gltf_vertices.py` | Tests of `gltf_vertices.py` |
| `scripts/shipping/conversion/test_gltf_compact.py` | Tests of `gltf_compact.py` |
| `scripts/shipping/conversion/test_dds_format.py` | Tests of `dds_format.py` |
| `scripts/shipping/conversion/test_convert_fsltl_batch.py` | Tests of the converter: package path refusal, atomic writes, the job |
| `scripts/shipping/conversion/test_lookup_glb_source.py` | Tests of the GLB source lookup utility |
| `scripts/debugging/lookup_glb_source.py` | GLB source file lookup utility |
| `scripts/shipping/build/build_converter.py` | PyInstaller build script; makes its environment with Python 3.12 whatever Python runs it (through `uv` when that is another version) |
| `scripts/shipping/build/test_build_converter.py` | Its tests, stdlib `unittest` |
| `scripts/shipping/build/converter-requirements.txt` | Python dependencies |
| `scripts/shipping/build/fsltl_converter.spec` | PyInstaller spec file |
| `src-tauri/resources/fsltl_converter[.exe]` | Bundled converter (`.exe` on Windows) |
| `src-tauri/src/conversion.rs` | Conversion owner: converter lookup, job file, output names, limits, timeout, job object |
| `src-tauri/src/msfs.rs` | Rust backend: detection, indexing, the `convert_msfs_model` command, cache scan |
| `src/renderer/services/MSFSModelConversionService.ts` | Frontend service |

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

### Validate in Babylon.js
Drag GLB into https://sandbox.babylonjs.com/ to visually inspect.

### Validate in glTF Validator
Use https://github.khronos.org/glTF-Validator/ for spec compliance.
