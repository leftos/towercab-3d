# MSFS Conversion Steps

How the converter turns a source glTF into a GLB, the fixes it applies and the animation clips the viewer plays; the entry doc is [MSFS Model Conversion Pipeline](msfs-model-conversion.md).

## Conversion Steps

### 1. GLTF Parsing
```python
with open(gltf_path, 'r', encoding='utf-8') as f:
    gltf = json.load(f)
```

Load the source GLTF JSON and binary buffer.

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

For each image in the GLTF:

1. **Find texture file**: Search model directory and texture directories for `.DDS`, `.dds`, `.PNG`, `.png` variants
2. **Convert DDS**:
   - Decode with Pillow, which handles the DDS formats MSFS uses (BC1/BC3/BC5/BC7 and DX10)
   - Create a neutral placeholder if Pillow can't decode the format
3. **Resize** (optional): Scale to target size (512, 1k, 2k, or full)
4. **Alpha**: Kept only where it is transparency, in the base colour image of a `BLEND` or `MASK` material that is not frost (`images_keeping_alpha` in `gltf_materials.py`). Every other image is written as RGB. An image both kinds use keeps it, and `OPAQUE` ignores it

MSFS uses the alpha of `OPAQUE` paint to switch between day and night, so it is dropped there. A kept alpha is resized apart from the colour (`resize_image`), since Pillow resizes RGBA with premultiplied colour, which blackens the colour under transparent parts.

### 4. UV Coordinate Conversion (float16 → float32)

MSFS stores UV coordinates as float16 values but declares them as `componentType: 5122` (SHORT).

### 4a. SCALAR WEIGHTS_0 Expansion (AIG models)

Some AIG models use non-standard `type: SCALAR` for WEIGHTS_0 instead of the required VEC4. The converter expands these to VEC4 format:

```python
# MSFS non-standard: WEIGHTS_0 as SCALAR FLOAT
# glTF spec requires: WEIGHTS_0 as VEC4

# Read single weight value
w = struct.unpack('<f', bin_data[pos:pos+4])[0]

# Expand to VEC4 (w, 0, 0, 0) as normalized UNSIGNED_SHORT
w_ushort = min(65535, max(0, int(w * 65535)))
new_weights_data.extend(struct.pack('<4H', w_ushort, 0, 0, 0))
```

### 4b. UV float16 Details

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
| `JOINTS_0` | Bone indices removed (skinning stripped from AIG models) |
| `WEIGHTS_0` | Bone weights removed (skinning stripped from AIG models) |

**Preserved attributes:**
- `POSITION` - Vertex positions (required)
- `TEXCOORD_0` - Primary UV coordinates (required for textures)
- `NORMAL` - Vertex normals, so that CesiumJS lights the model ([aircraft-drawing](architecture/aircraft-drawing.md)); see "Index Lists, Winding and Normals"

### 5a. Index Lists, Winding and Normals

`rebuild_geometry` in `gltf_geometry.py` gives each indexed triangle primitive its own index list, appended to the buffer; the source's lists stay in it.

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

- **Frost**: a material whose name starts with `FROST` (in any case) is a layer of ice (`FROST`, `FROST_LOW`, `FROST_BLAST`), which MSFS shows only in icing, and its primitives are left out. The name tells it apart, since decals and liveries use the same `ASOBO_material_blend_gbuffer` blending. A mesh of frost alone stays in the file, drawn by no node.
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

### 9. Buffer Assembly

The final GLB buffer contains:

1. **Original binary data** (positions, indices, skinning data)
2. **Padding** (4-byte alignment)
3. **Converted PNG images** (each with its own bufferView)
4. **Converted float32 UV data** (new sequential bufferView, no byteStride)
5. **Index lists** of the primitives, each 4-byte aligned with its own bufferView ("Index Lists, Winding and Normals")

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
36      8     WEIGHTS_0 (VEC4 UNSIGNED_SHORT, normalized)
44      4     (padding to 48-byte stride)
```

**JOINTS_0**: Indices into the skin's `joints` array (0-based)
**WEIGHTS_0**: Normalized weights (0-65535 → 0.0-1.0), must sum to 1.0

### Skin Structure
```json
{
  "name": "skeleton #0",
  "skeleton": 91,           // Root node index
  "joints": [91, 92, 103],  // Node indices for bones
  "inverseBindMatrices": 0  // Accessor for MAT4 array
}
```

## Known Issues

### 1. Interleaved Buffer Views
The converter preserves interleaved data but doesn't de-interleave. Some renderers may have issues with `byteStride` on certain attributes.

## Fixed Issues

### MSFS Skinning Incompatibility (Fixed)

**Problem**: AIG models with GPU skinning (wings, slats) rendered incorrectly in standard glTF loaders:
- Left wing detached and positioned far from fuselage
- Right wing flipped both horizontally and vertically
- Slats positioned incorrectly or forming an X pattern

**Root Cause**: MSFS interprets glTF skinning differently than the specification:

1. **inverseBindMatrices ignored**: MSFS doesn't apply these matrices. Standard loaders do, causing double-transformation of vertices already in model space.

2. **Node transforms applied differently**: Skinned mesh nodes in AIG models have non-zero translations (e.g., `wing_r: [20.3, 1.28, 1.46]`) but the vertices are already positioned correctly in model space. Standard loaders apply both skinning AND node transforms.

3. **Skeleton hierarchy differences**: MSFS uses skeleton bones for different purposes:
   - Wing bones position wings for wing-flex animation
   - Slat bones (Bone002) position slats relative to wing leading edge

**Investigation Process**:
```
Vertex analysis showed:
  wing_r: X center = 17.1 (correct position in model space)
  wing_l: X center = -17.1 (correct position in model space)

But node transforms:
  wing_r: translation [20.3, 1.28, 1.46] → standard loaders add this!
  wing_l: translation [-20.3, 1.28, 1.46] with 180° Y rotation

Two types of slat meshes:
  r_slats/l_slats: SKINNED, parented to ROOT → in skeleton-local space
  r_slats1/l_slats1: NOT skinned, parented to Bone002 → correctly positioned
```

**Fix**: The converter now strips MSFS skinning and fixes geometry:

```python
# For each skinned node:
for node in gltf.get('nodes', []):
    if 'skin' in node:
        del node['skin']  # Remove skin reference

        if 'slat' in node_name.lower():
            # Hide skinned slats (skeleton-local space, can't position)
            # Non-skinned slat meshes in bone hierarchy render correctly
            del node['mesh']
        else:
            # Wings: zero transforms (vertices already in model space)
            node['translation'] = [0.0, 0.0, 0.0]
            if 'rotation' in node:
                del node['rotation']

        # Auto-detect left meshes needing mirror
        if is_left and x_center > 1.0:
            node['scale'] = [-1.0, 1.0, 1.0]

# Remove skins array and JOINTS_0/WEIGHTS_0 attributes
del gltf['skins']
```

**Result**: Wings now render in correct positions. Slats use the non-skinned bone-parented meshes (r_slats1/l_slats1) which render correctly.

**Compatibility**: This fix is safe for all MSFS models:
- FSLTL models: No skinning, this section is a no-op
- AIG models: Skinning stripped, geometry fixed

### AIG SCALAR WEIGHTS_0 (Fixed)
**Problem**: Some AIG models use `type: SCALAR` for WEIGHTS_0 instead of the required VEC4. This caused:
- Broken wing geometry (wings misplaced, rotated incorrectly)
- Wing pieces rendering in wrong positions
- Standard glTF loaders (Cesium's among them) misinterpreting the data

**Root Cause**: BufferView stride=44 with:
- POSITION at offset 0 (12 bytes)
- JOINTS_0 at offset 28 (8 bytes, VEC4 USHORT)
- WEIGHTS_0 at offset 36 (4 bytes, SCALAR FLOAT - **non-standard!**)

The SCALAR weight value was always 1.0, meaning "100% bound to first joint".

**Fix**: Converter now detects SCALAR WEIGHTS_0 and expands to VEC4:
- Input: SCALAR FLOAT `1.0`
- Output: VEC4 UNSIGNED_SHORT normalized `(65535, 0, 0, 0)` = `(1.0, 0.0, 0.0, 0.0)`

**Note**: This conversion happens before the skinning fix strips the WEIGHTS_0 attributes, so it's technically redundant for AIG models. However, keeping it ensures the buffer data is valid if we ever need to re-enable skinning for specific models.

### Animation Baking for Static Display (Fixed)

**Problem**: AIG models have animated parts (flaps, spoilers, slats, gear) rendering misaligned - standing up vertically instead of lying flat, clipping through the wing.

**Root Cause**: MSFS models are designed to look correct WITH animations at their first keyframe (t=0). The animations compensate for the coordinate system differences between the main body and animated parts:
- Main body meshes: Direct children of scene root, in glTF Y-up coordinates
- Animated parts: Under `node_36` with rotation `[0, 0.707, 0.707, 0]` (Z-up to Y-up conversion)
- Animations: Contain transforms at t=0 that position parts correctly relative to the rotated coordinate system

Standard glTF loaders render animated parts incorrectly in static state (without animation playback).

**Investigation Process**:
```
User testing revealed:
1. Removing node_36 rotation made it WORSE (wrong approach!)
2. Playing specific animations fixed positioning:
   - custom_anim_FLAPS_AIRLINER
   - custom_anim_SLATS_AIRLINER
   - l_spoiler_key / r_spoiler_key
3. After running all animations, nothing was misaligned anymore
4. Conclusion: Need to bake first keyframe of ALL animations
```

**MSFS Landing Gear Animation Structure**: According to MSFS docs, landing gear animations are split 50/50:
- **Frame 0 (neutral position)**: The "rest state" for static display
- **Frames 0-50%**: Extension/retraction (or static neutral for non-retractable)
- **Frames 50-100%**: Compression animation

This confirms that baking frame 0 gives us the correct static display state.

**Fix**: Bake the first keyframe (t=0) of ALL animations into static node transforms:

```python
# Bake first frame of ALL animations into node transforms
if 'animations' in gltf and 'accessors' in gltf and 'bufferViews' in gltf:
    for anim in gltf['animations']:
        for channel in anim.get('channels', []):
            target_node = channel['target']['node']
            target_path = channel['target']['path']  # 'translation', 'rotation', or 'scale'
            sampler = anim['samplers'][channel['sampler']]

            # Read the output accessor (animation data)
            output_acc = gltf['accessors'][sampler['output']]
            output_bv = gltf['bufferViews'][output_acc['bufferView']]
            offset = output_bv.get('byteOffset', 0) + output_acc.get('byteOffset', 0)

            # Read first keyframe value and apply to node
            if target_path == 'translation':
                first_value = struct.unpack_from('<3f', bin_data, offset)
                gltf['nodes'][target_node]['translation'] = list(first_value)
            elif target_path == 'rotation':
                first_value = struct.unpack_from('<4f', bin_data, offset)
                gltf['nodes'][target_node]['rotation'] = list(first_value)
            elif target_path == 'scale':
                first_value = struct.unpack_from('<3f', bin_data, offset)
                gltf['nodes'][target_node]['scale'] = list(first_value)
```

**Result**: All animated parts (flaps, slats, spoilers, gear, doors, etc.) now render in correct positions for static display. The node_36 rotation is preserved and the animations compensate for it.

**Compatibility**: Safe for all MSFS models:
- **FSLTL models**: May have animations that benefit from baking
- **AIG models**: Critical fix for correct rendering
- **Models without animations**: No-op, no animations to bake

### Steering Animation Neutral Position (Fixed)

**Problem**: Front landing gear steering wheels render rotated 90 degrees sideways, clipping through the fuselage, instead of pointing straight forward.

**Root Cause**: Steering animations (e.g., `custom_anim_C_WHEEL_LR`) have their neutral/straight-ahead position at a middle keyframe, not at frame 0:
- **Frame 0**: Quaternion `[0, 0.707, 0, 0.707]` = 90° left turn
- **Frame 1**: Quaternion `[0, 0, 0, 1]` = IDENTITY = straight forward (neutral)
- **Frame 2**: Quaternion `[0, -0.707, 0, 0.707]` = 90° right turn

This is different from extension/retraction animations where frame 0 is the correct neutral position.

**Investigation**:
```
Analysis of custom_anim_C_WHEEL_LR (3 keyframes):
  Frame 0 (t=100s): 90° from identity (wheel turned left)
  Frame 1 (t=150s):  0° from identity (wheel straight) ← NEUTRAL
  Frame 2 (t=200s): 90° from identity (wheel turned right)

Landing gear extension (c_gear) has no identity keyframe:
  Frame 0: 189° from identity (rotated for extension mechanism)
  All frames are far from identity - this is correct behavior
```

**Fix**: For rotation channels, scan all keyframes to find the one closest to identity quaternion `[0,0,0,1]`. If a near-identity keyframe exists (angle < 5°), use that instead of frame 0:

```python
# For rotations, find the keyframe closest to identity quaternion
if target_path == 'rotation' and keyframe_count > 1:
    min_angle = float('inf')
    best_frame = 0

    for i in range(keyframe_count):
        quat = struct.unpack_from('<4f', bin_data, frame_offset)
        # Angle from identity = 2 * acos(w)
        angle = 2 * math.acos(max(-1.0, min(1.0, quat[3])))

        if angle < min_angle:
            min_angle = angle
            best_frame = i

    # Use identity frame if close enough (< 5°)
    if min_angle < 0.087:  # 5 degrees in radians
        keyframe_to_use = best_frame
```

**Result**:
- **Steering wheels**: Point straight forward (identity quaternion used)
- **Landing gear**: Still use frame 0 (no identity keyframe exists)
- **Other animations**: Automatically select correct neutral position

**Compatibility**: Safe for all animations:
- Animations with identity keyframes use the neutral position
- Animations without identity keyframes use frame 0 (existing behavior)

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
- The converter reads no `aircraft.cfg`. Every glTF buffer and image URI must be a single plain file name beside the glTF (no path separators, drive colon, URI scheme including `data:`, `.`/`..`, trailing dot or space, device names, or `< > " | ? *`); otherwise that livery fails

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

The converter keeps the glTF animation clips; the viewer picks which ones to play by name (`classifyAnimationClip` in `utils/gltfAnimationParser.ts`). Gear progress drives gear clips, and the surface controller (`utils/surfaceAnimationController.ts`) drives spoiler, reverser and wheel-spin clips.

- **Excluded first** (driven by nothing): any name containing `STEER`, `custom_anim_C_WHEEL_LR`, `c_wheel` and `c_wheel_key`, `custom_anim_ROTATION_VELOCITY_BODY_Y_*`, `custom_anim_{LEFT,RIGHT,CENTER}_WHEEL_RPM_*`, `fx_tire_contactPoint_*`, `custom_anim_GROUND_VELOCITY_*` and `spoiler_UTT787_aileron`.
- **Wheel spin**: `custom_anim_{CENTER,LEFT,RIGHT}_WHEEL_ROTATION_ANGLE_*`, `WHEEL_ROLL_{center,left,right}`, `{c,l,r}_tire` with the suffixes `_anim`, `_blurred_key`, `_still_key`, `_roll` or `_key`, `center_tire_roll`, `tire_anim` and `GEAR_{Center,Left,Right}_Tire`.
- **Spoiler**: `custom_anim_SPOILERS_{LEFT,RIGHT}_POSITION_*`, `{l,r}_spoiler_key`, `SPOILERS` (also spelled `SPOLIERS`, with an optional `_left` or `_right`), `HANDLING_Spoilers_{Ground,l,r}`, `*_Spoiler_{L,R,LR}[n]`, `Spoiler_{L,R}n`, `spoiler_Q_new`, the `TFS_777`, `TFS_A380` and `UTT_787` spoiler sets, and `AIA_Fokker_TailSpeedBrake`.
- **Reverser**: `custom_anim_REV_THRUST`, `reverse_thrust`, `REVERSER` and `REVERSERS`, `thrust_rev_n`, `engine_rev` and `custom_anim_TURB_ENG_REVERSE_NOZZLE_PERCENT_*`.
- **Gear**: every other clip with `GEAR` in its name (case-insensitive).

The patterns are an allowlist checked against the converted FSLTL and AIG models, so a new model family adds its names to the pattern lists in `gltfAnimationParser.ts`.

A wheel-spin clip plays only when every rotation track turns exactly one revolution (within 4 degrees), monotonic about one axis with no half-turn step; a clip that does not is left out. A wheel clip that targets a node a gear clip of the same model moves is dropped and logged once, since the two would overwrite each other's pose.
