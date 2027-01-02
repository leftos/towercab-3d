# MSFS Conversion Steps

How the converter turns a source glTF into a GLB, the fixes it applies and the animation clips the viewer plays; the entry doc is [MSFS Model Conversion Pipeline](msfs-model-conversion.md).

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

The indexer (`src-tauri/src/msfs/`) handles both patterns, and the converter is given the resolved glTF path:
1. Parse `model.cfg` to extract the relative path to the base model's XML (`parse_model_cfg` in `msfs/gltf.rs`)
2. Fall back to the `aircraft.cfg` `base_container` reference (`IndexContext::resolve` in `msfs/resolve.rs`)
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

**Fix**: after the first pose ("Animation Baking for Static Display"), `_pose_steering` in `gltf_pose.py` poses every node of a nose wheel steering clip at one clip time, the one at which the wheel is straight. A steering clip is told by its whole name (`NOSE_STEERING_CLIP_PATTERN`, the same names as in the app's `utils/gltf/clipNames.ts`).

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

**Fix**: The Rust backend parses `model.cfg` and the model XML it names (`parse_model_cfg`, `parse_model_xml` in `src-tauri/src/msfs/gltf.rs`).

**Job file**: The converter does no discovery; Rust hands it every resolved path in a JSON job (`--job job.json --result result.json`, see [Conversion Owner](msfs-model-index.md#conversion-owner)):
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

**Fix**: `IndexContext` in `src-tauri/src/msfs/resolve.rs` builds each livery's `texture_dirs` in this order, the converter searching them first to last (a folder listed twice is kept once, compared case-insensitively):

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

**Choice of glTF** (`find_gltf_in_model_dir` in `src-tauri/src/msfs/gltf.rs`; `find_gltf_in_dir` applies it to the first `model*` folder that has one):

- A file with `cockpit` or `interior` in its name is never the main model (`is_attachment_gltf`).
- The lowest number after `lod` wins (`gltf_lod_priority`, `LOD0` and `LOD00` alike). A name without one ranks last, so an overlay loses to the LOD model beside it.
- `cargo` in a name excludes nothing: a freighter or cargo-pod main model can carry it (`FSLTL` `B77L_cargo_LOD0`, an AIG `Cargo Pod` model).

## Animation Clips the Viewer Drives

The converter keeps the glTF animation clips; the viewer picks which ones to play by name (`classifyAnimationClip` in `utils/gltf/clipNames.ts`). Gear progress drives gear clips, and the surface controller (`utils/surfaceAnimationController.ts`) drives spoiler, reverser and wheel-spin clips.

- **Excluded first** (driven by neither gear progress nor the surface controller; the pushback tugs pose a nose steering clip, `utils/noseWheelSteering.ts`): any name containing `STEER`, `custom_anim_C_WHEEL_LR`, `c_wheel` and `c_wheel_key`, `custom_anim_ROTATION_VELOCITY_BODY_Y_*`, `custom_anim_{LEFT,RIGHT,CENTER}_WHEEL_RPM_*`, `fx_tire_contactPoint_*`, `custom_anim_GROUND_VELOCITY_*` and `spoiler_UTT787_aileron`.
- **Wheel spin**: `custom_anim_{CENTER,LEFT,RIGHT}_WHEEL_ROTATION_ANGLE_*`, `WHEEL_ROLL_{center,left,right}`, `{c,l,r}_tire` with the suffixes `_anim`, `_blurred_key`, `_still_key`, `_roll` or `_key`, `center_tire_roll`, `tire_anim`, `GEAR_{Center,Left,Right}_Tire` and `Wheel_{F,L,R}_Roll`.
- **Spoiler**: `custom_anim_SPOILERS_{LEFT,RIGHT}_POSITION_*`, `{l,r}_spoiler_key`, `SPOILERS` (also spelled `SPOLIERS`, with an optional `_left` or `_right`), `HANDLING_Spoilers_{Ground,l,r}`, `*_Spoiler_{L,R,LR}[n]`, `Spoiler_{L,R}n`, `spoiler_Q_new`, the `TFS_777`, `TFS_A380` and `UTT_787` spoiler sets, and `AIA_Fokker_TailSpeedBrake`.
- **Reverser**: `custom_anim_REV_THRUST`, `reverse_thrust`, `REVERSER` and `REVERSERS`, `thrust_rev_n`, `engine_rev` and `custom_anim_TURB_ENG_REVERSE_NOZZLE_PERCENT_*`.
- **Gear**: every other clip with `GEAR` in its name (case-insensitive).

The patterns are an allowlist checked against the converted FSLTL and AIG models, so a new model family adds its names to the pattern lists in `utils/gltf/clipNames.ts`.

A wheel-spin clip plays only when every rotation track turns exactly one revolution (within 4 degrees), monotonic about one axis with no half-turn step; a clip that does not is left out. A wheel clip that targets a node a gear clip of the same model moves is dropped and logged once, since the two would overwrite each other's pose.
