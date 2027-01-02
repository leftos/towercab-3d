# TowerCab 3D - Modding Guide

This guide explains how to create custom aircraft and scenery mods for TowerCab 3D.

## Overview

TowerCab 3D supports loading custom 3D models in multiple formats. You can create:
- **Aircraft models**: Add custom aircraft models with airline-specific liveries
- **Scenery**: Add an airport's tower cab, the outside of its buildings, or both (see [Scenery Mods](#scenery-mods))

Additionally, TowerCab 3D can automatically use models from:
- **FSLTL (FS Live Traffic Liveries)**: High-quality airline liveries for MSFS
- **AIG (AI Ground)**: Additional AI traffic models for MSFS

FSLTL and AIG models are converted on-demand when aircraft appear. See the **Settings > Aircraft models** tab to configure model sources and priorities.

### Supported Formats

| Format | Extension | Recommended | Notes |
|--------|-----------|-------------|-------|
| glTF Binary | `.glb` | ✅ Best | Smallest file size, fastest loading |
| glTF | `.gltf` | ✅ Good | JSON format with separate assets |
| Collada | `.dae` | Good | Native SketchUp export format |
| Wavefront OBJ | `.obj` | Good | Universal format, widely supported |
| STL | `.stl` | Limited | Geometry only, no textures/materials |

A scenery mod takes only `.glb` and `.gltf`.

## File Structure

Mods are placed in the `mods` folder in the application directory. TowerCab 3D recursively scans for `manifest.json` files, so you can organize mods however you prefer:

### Traditional Structure

```
mods/
├── aircraft/
│   ├── B738/
│   │   ├── model.glb
│   │   └── manifest.json
│   └── A320/
│       ├── model.glb
│       └── manifest.json
└── scenery/
    ├── KJFK/
    │   ├── tower.glb
    │   └── manifest.json
    └── EGLL/
        ├── cab.glb
        └── manifest.json
```

### Git Repository Structure

You can clone GitHub repositories directly into the mods folder:

```
mods/
├── community-scenery/          # Git repo
│   ├── .git/
│   ├── KJFK/
│   │   ├── manifest.json
│   │   └── tower.glb
│   └── KLAX/
│       ├── manifest.json
│       └── cab.glb
├── my-aircraft-pack/           # Git repo
│   ├── .git/
│   ├── boeing/
│   │   └── 737-800/
│   │       ├── manifest.json
│   │       └── model.glb
│   └── airbus/
│       └── a320/
│           ├── manifest.json
│           └── model.glb
└── single-cab-mod/             # Git repo (single mod)
    ├── .git/
    ├── manifest.json
    └── cab.glb
```

## Using Git Repositories for Mods

TowerCab 3D makes it easy to use mods shared on GitHub:

### Cloning a Mod Repository

```bash
cd path/to/mods
git clone https://github.com/username/scenery-mod.git
```

The mod will be loaded automatically on next app restart.

### Updating All Mods

Use the included PowerShell script to update all git repositories in your mods folder:

```powershell
.\resources\update-mods.ps1
```

Run it from the folder the app is installed in (Windows only). This finds all git repos in the mods folder and runs `git pull` on each.

### Creating Your Own Mod Repository

1. Create a new folder in `mods/` with your mod content
2. Initialize git: `git init`
3. Add your manifest.json and model files
4. Push to GitHub: `git remote add origin https://github.com/you/my-mod.git && git push -u origin main`

Share the repository URL with others so they can clone it!

### Important Notes

- The folder name doesn't matter - TowerCab 3D reads the `manifest.json` to determine mod type
- Mods are found at any depth of the `mods` folder, whatever the folders are named. A `manifest.json` lying directly in `mods` itself is not looked at
- Git repos can contain multiple mods at any folder depth
- The `manifest.json` file determines the mod type (in priority order):
  1. Explicit `"type": "aircraft"` or `"type": "scenery"` field (recommended; required for scenery)
  2. Presence of `aircraftTypes` field → aircraft mod
  3. `"type": "tower"`, or an `airports` field without a `type` → an old tower mod, which is only named under **Errors** (see [Turn an Old Tower Mod Into a Scenery Mod](#turn-an-old-tower-mod-into-a-scenery-mod))
- A manifest that cannot be read, is not JSON, starts with a byte order mark, has an unknown `type`, or has `models`, `airport` or `modelFile` and no type, is listed under **Errors** with its fix, even when switched off. One below a folder that is itself listed, as a mod or under **Errors**, is not listed, nor is other JSON without a type
- Restart TowerCab 3D after cloning new repos or updating mods

## Aircraft Mods

### Manifest Format

Create a `manifest.json` file in your aircraft mod folder:

```json
{
  "name": "Boeing 737-800",
  "author": "Your Name",
  "version": "1.0.0",
  "description": "Detailed Boeing 737-800 model",
  "type": "aircraft",
  "modelFile": "model.glb",
  "aircraftTypes": ["B738", "B737", "B73H"],
  "scale": 1.0,
  "rotationOffset": {
    "x": 0,
    "y": 0,
    "z": 0
  }
}
```

### Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `name` | string | Yes | Display name of the mod |
| `author` | string | Yes | Creator's name |
| `version` | string | Yes | Semantic version (e.g., "1.0.0") |
| `description` | string | No | Brief description |
| `type` | string | No | Explicit mod type: `"aircraft"` (recommended for clarity) |
| `modelFile` | string | Yes | Path to the 3D model file (relative to manifest) |
| `aircraftTypes` | string[] | Yes | ICAO aircraft type codes this model applies to |
| `scale` | number | Yes | Scale factor (1.0 = original size) |
| `rotationOffset` | object | No | Rotation adjustments in degrees |

### Aircraft Type Codes

Aircraft are matched using the ICAO type designator from the flight plan. Common examples:
- `B738` - Boeing 737-800
- `A320` - Airbus A320
- `B77W` - Boeing 777-300ER
- `A388` - Airbus A380-800
- `C172` - Cessna 172

One mod can match multiple aircraft types by listing them in `aircraftTypes`.

### Model Guidelines

1. **Orientation**: Nose along -Z and top up (in Blender: nose toward +Y, Z up; export with +Y Up). A model with its nose along +Z (Blender -Y) sets `rotationOffset.y` to 180
2. **Origin**: Place the origin at the aircraft's center
3. **Scale**: Model should be in meters (1 unit = 1 meter)
4. **File Size**: Keep models under 5MB for best performance
5. **Format**: GLB recommended; DAE and OBJ also supported

### Animation Clips

Only converted FSLTL and AIG models play animation clips; a custom mod model is drawn static. The viewer picks a clip by its glTF animation name: gear clips contain `GEAR`; spoiler clips are names like `l_spoiler_key`, `r_spoiler_key` or `custom_anim_SPOILERS_LEFT_POSITION_n`; reverser clips are names like `custom_anim_REV_THRUST`, `reverse_thrust` or `thrust_rev_n`; wheel-spin clips are names like `custom_anim_CENTER_WHEEL_ROTATION_ANGLE_n`, `WHEEL_ROLL_left` or `c_tire_anim`.

A wheel-spin clip must be exactly one revolution about a single axis, or it is not played, and it must not move a node a gear clip moves. Steering clips (any name containing `STEER`) are never played. The full list is in `docs/msfs-conversion-steps.md`, "Animation Clips the Viewer Drives".

## Scenery Mods

A scenery mod describes the models of one airport: a tower cab, the outside of buildings, or both. TowerCab 3D draws the models, hides the OSM (OpenStreetMap) buildings they replace or remove, and uses the camera position. The mod is listed on the **Mods and Scenery** screen, under **Your mods**.

### Manifest Format

```json
{
  "type": "scenery",
  "name": "JFK Scenery",
  "author": "Your Name",
  "version": "1.0.0",
  "airport": "KJFK",
  "models": [
    {
      "id": "tower",
      "role": "tower",
      "modelFile": "tower.glb",
      "position": { "lat": 40.6413, "lon": -73.7781, "height": 0, "rotation": 90 },
      "replaces": ["way/123"]
    }
  ],
  "removes": ["relation/456"],
  "cameraPosition": { "lat": 40.6413, "lon": -73.7781, "height": 97, "heading": 45 }
}
```

The OSM ids above are placeholders.

### Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `type` | string | Yes | `"scenery"`. It is never inferred from other fields |
| `name`, `author`, `version` | string | Yes | Non-empty text |
| `description` | string | No | Brief description |
| `airport` | string | Yes | One airport code, 3 or 4 letters or digits |
| `models` | object[] | Yes | At least one model |
| `models[].id` | string | Yes | Unique within the mod |
| `models[].role` | string | No | `"tower"` marks the control tower, `"cab"` the room inside it; at most one model of each |
| `models[].author` | string | No | Who made the model: 1 to 60 characters on one line, spaces at the ends not counted. Shown for the `"cab"` only |
| `models[].modelFile` | string | Yes | `.glb` or `.gltf` file inside the mod folder: a relative path with `/` separators and no `..` |
| `models[].scale` | number | No | Above 0 (default 1) |
| `models[].position` | object | Yes | `lat` and `lon` (required), `height` in meters above terrain and `rotation`, a clockwise turn in degrees: at 0 the model's +X axis faces north, and 90 turns it to face east (both default 0) |
| `models[].flashingLight` | object | No | A flashing obstruction light (see [Model Lighting](#model-lighting)): `material`, the name of a glTF material, and `flashesPerMinute`, above 0 and at most 60 (both required) |
| `models[].replaces` | string[] | No | OSM buildings the model stands in for, as `way/<number>` or `relation/<number>` |
| `models[].replacesParts` | object[] | No | Parts of OSM buildings the model stands in for, where one outline covers several: each has `id`, `lat` and `lon`, all required (see [How Scenery Draws](#how-scenery-draws)). Not allowed for a `"cab"` |
| `models[].takesSnow` | boolean | No | Whether snow lying on the ground also whitens the model (default `true`). Soft night glow does not keep snow off; a lamp does (strongest emissive channel above 0.65), except on a cut-out (`alphaMode` `MASK`) material, which takes snow in full. `false` keeps a vehicle or other small scenery clean; aircraft labels then no longer hide behind it. Not allowed for a `"tower"`, whose level faces turn white unless they glow at all, or a `"cab"`, which never does |
| `removes` | string[] | No | OSM buildings that no longer exist and that no model replaces, in the same form |
| `cameraPosition` | object | No | `lat`, `lon` and `height` above the field elevation in meters (required), `heightAboveGround` in meters above the ground under the `"tower"` model, or under the `"cab"` in a mod without one (optional, see [Place the camera](#4-place-the-camera)), `heading` (default 0) |

An OSM building can be named by one model's `replaces` or by `removes`, not by two models or by both. An id named whole in either cannot also be named in `replacesParts`, and `replacesParts` cannot list one building at one place twice. Models that share a `modelFile` and have a `flashingLight` must name the same `material`. One bad field refuses the whole mod, and **Errors** on the Mods and Scenery screen names each bad field.

### Three Kinds of Scenery Mod

#### A tower cab alone

A scenery mod whose only model has the role `"cab"`, the room the controller looks out from. The airport code and coordinates here are invented:

```json
{
  "type": "scenery",
  "name": "ZZZZ Tower Cab",
  "author": "Your Name",
  "version": "1.0.0",
  "airport": "ZZZZ",
  "models": [
    {
      "id": "cab",
      "role": "cab",
      "modelFile": "cab.glb",
      "position": { "lat": 40.0, "lon": -100.0, "height": 45, "rotation": 0 }
    }
  ],
  "cameraPosition": { "lat": 40.0, "lon": -100.0, "height": 47, "heading": 180 }
}
```

At an airport with official scenery, the official buildings stay and your cab takes the place of the official one. If you also have another scenery mod of your own there, the cab joins that one instead (see [Precedence](#precedence)).

#### Exteriors alone

The outside of buildings and no `"cab"`, as in `scenery/KRNO/manifest.json`, cut here to two of its models:

```json
{
  "type": "scenery",
  "name": "KRNO",
  "author": "TowerCab 3D",
  "version": "1.0.0",
  "airport": "KRNO",
  "models": [
    {
      "id": "tower",
      "role": "tower",
      "modelFile": "tower.glb",
      "position": { "lat": 39.4993464, "lon": -119.7628725, "height": 0, "rotation": 89 },
      "replaces": ["way/887026091", "way/887026092"]
    },
    {
      "id": "grand-sierra",
      "modelFile": "grand-sierra.glb",
      "position": { "lat": 39.5227314, "lon": -119.7795175, "height": 0, "rotation": 82.5 },
      "replaces": ["way/587088240"]
    }
  ]
}
```

At an airport with official scenery, a scenery mod of your own like this replaces the official one whole: nothing the official one holds is drawn, its cab and camera included.

#### A tower cab and exteriors

Both in one mod, as in `scenery/KOAK/manifest.json`, cut here to the tower and the cab:

```json
{
  "type": "scenery",
  "name": "KOAK",
  "author": "TowerCab 3D. Tower cab by DN",
  "version": "1.3.0",
  "airport": "KOAK",
  "models": [
    {
      "id": "tower",
      "role": "tower",
      "modelFile": "tower.glb",
      "position": { "lat": 37.7194786, "lon": -122.2219177, "height": 0, "rotation": 39.9 },
      "replaces": ["way/614131973", "way/468786425"]
    },
    {
      "id": "cab",
      "role": "cab",
      "modelFile": "cab.glb",
      "position": { "lat": 37.7194786, "lon": -122.2219177, "height": 66.74, "rotation": 19.2 }
    }
  ],
  "cameraPosition": { "lat": 37.7194786, "lon": -122.2219177, "height": 69.0, "heightAboveGround": 68.5, "heading": 160.7 }
}
```

At an airport with official scenery, a scenery mod of your own like this replaces the official one whole.

### How Scenery Draws

- With **3D buildings** at **All**, models are drawn in the main view, and in inset windows while **Buildings in insets** is on. At **Tower cab only**, only the `"tower"` and `"cab"` models are drawn, in the main view alone, and no OpenStreetMap buildings; at **Off**, none. Inset windows draw no `"cab"`
- Your models are loaded only while their airport is shown, and freed when you switch away. Installing scenery for many airports does not use more memory; each one adds only its `manifest.json` to the start. What counts is the size of one airport's models and textures
- A `"cab"` is drawn while the camera is inside it: within the sphere that bounds the loaded model, or at most 0.5 m outside it. With **Tower cab from outside** on, it is drawn from outside too, while the `"tower"` model can be drawn (a cab with no tower needs none), and the tower's [see-through glass](#5-build-the-tower-the-camera-stands-in) takes the place of its dark glass
- An id in `removes` hides its building as soon as the scenery is drawn. An id in `replaces` hides its building once the model can draw, so a damaged model file leaves the OSM building standing. A loaded cab keeps its `replaces` hidden while it is not shown. A cab that is left out (in insets, or for another cab) has its `replaces` hidden as if they were in `removes`
- An id hides a building with all its parts, or the one building part that has that id
- Where one OSM outline covers several buildings and the model stands in for only one of them, name that one in `replacesParts`: `"replacesParts": [{ "id": "relation/456", "lat": 40.6413, "lon": -73.7781 }]`. `id` is the whole building's id, as in `replaces`, and `lat` and `lon` are a place that must lie inside the part, seen from above

  The part that holds the place is hidden once the model can draw, and the rest of the building stays. The building is shown whole until the app has read the map tile that holds it, and stays so if it cannot read the tile. A place that lies in no part hides nothing and is reported in the console

  An app version that does not know `replacesParts` ignores it and draws the building inside the model
- A model that fails to load is listed under **Errors** on the Mods and Scenery screen as `Model "<id>" failed to load: <reason>`

### Model Lighting

- The glTF **emissive** channel means "lit at night": it is off by day and fades in after dusk, with the windows of the OSM buildings around the model; with Day and night light off it stays off. A `"cab"` is the exception: its emissive light shows by day and by night, unless it has a `flashingLight` The app draws it at 65% of the value in the file, the level of those windows; red lamps (green under 15% of red) and flashing lights keep all of it.
- A model's lamps burn steadily unless its `flashingLight` names their material, as in `"flashingLight": { "material": "...", "flashesPerMinute": 30 }`. At night that material's light is lit for the first half of each period and dark for the rest
- Lamps of one rate flash in step by the clock, in the main view and in insets
- The material must give light (an emissive factor above 0). Otherwise the model is still drawn, and **Errors** on the Mods and Scenery screen lists `Model "<id>": no glowing material is named "<material>", so nothing flashes`
- Red flashing obstruction lamps flash 30 times a minute (FAA AC 150/5345-43J, Table 3-5). Buildings normally carry steady red lights (FAA AC 70/7460-1N, section 5.7)
- Reflections on a model dim to a tenth at full night
- By day the sky's light on a scenery model is half greyed, with a neutral light from the ground on its walls and undersides, so shaded sides read about as bright as the 3D buildings beside them; reflections keep the blue sky
- After dusk that light gives way to a grey night sky in the ground's bluish colour, eased in with the lamps
- Direct sun and ambient light follow the same rule as on 3D buildings, except on a `"cab"`
- A `"cab"` is lit for the eye inside it: it gets more light from below than other scenery models, and its sky light is 2.2 times theirs. While Day and night light is on it darkens faster than the ground as the sun goes down, to about 7% of daylight. Direct sun ends at the horizon, and reflections are cut as on other scenery models
- While shadows are enabled and **Building shadows** is on, models cast shadows on the ground outside the top-down view. They take none, so no shadow of their own or a neighbour's lies on them. A `"cab"` is the exception: it always receives shadows, and casts them while the camera is inside it, whatever that setting says. A shadow in a `"cab"` takes away the sun's light alone: the light of the sky and of its screens stays

### Precedence

- Your own scenery mod replaces official scenery for its airport as a whole; the two are not merged, so a mod without a `"cab"` does not get the official one. A scenery mod in the mods folder counts as your own
- A cab-only mod (its only model has the role `"cab"`) is instead combined with your other scenery mod for the airport when that has no cab, else with the official scenery, whose cab it replaces; alone it is drawn alone. Where your other mod has its own cab, the cab-only mod is not used and is listed under **Errors**
- Of two cab-only mods, or two other scenery mods, of your own for one airport, the one with the later mod id (its folder path, lowercased) wins, and the clash is listed under **Errors**
- Where the scenery camera ranks among the other camera positions is in [Priority Order](#priority-order)

### Repositioning a Tower Cab (In-App)

The desktop app can move the `"cab"` of your own scenery mod and set the mod's camera, without editing the manifest by hand. It does not move the tower or any other model, and it is not offered for official scenery or in a remote browser.

1. Click **Mods and Scenery** in the controls bar and open **Your mods**
2. Find your mod under **Scenery** and click **Reposition**. The button is off while the mod is switched off or its cab is not the one in use
3. The app goes to the mod's airport if needed and opens a two-step wizard. The cab is drawn from everywhere while the wizard is open, also with **3D buildings** at **Off**

**Step 1 - Cab Positioning:**
- Use **WASD** or the arrow keys to move the cab, relative to the camera
- Use **Q/E** to lower or raise it and **Z/X** to rotate it
- Hold **Shift** for faster movement (10 m, 45°), **Ctrl** for fine movement (0.1 m, 1°)
- Press **Tab** to switch between cab controls and camera controls
- Press **R** to reset the cab to where it was
- Press **Enter** to go to Step 2, or **Escape** to cancel

On **Enter** the cab settles on the ground at its new place. Its `height` counts from the ground under it, so a height set by eye can shift by some metres when that ground is read.

**Step 2 - Camera Positioning:**
- Use the normal camera controls to fly to the default viewpoint
- The overlay shows the camera's latitude, longitude, height, heading and pitch; pitch is not saved
- Press **Enter** to save, or **Escape** to go back to Step 1

Saving writes only the cab's `position` and the mod's `cameraPosition` into `manifest.json`. `heightAboveGround` is written when the ground it counts from is known, and removed otherwise. In a mod without a `"tower"`, a save while the ground under the cab is still loading is refused with a message; press **Enter** again.

The app then reads the mod again at once, without a restart. If the mod's folder cannot be written, the new manifest goes to `temp-manifests` in the app's data folder, a message names the path, and the mod stays as it was.

### Making a scenery mod, step by step

#### 1. Start from the example

The KSFO scenery is a complete example to copy: <https://github.com/leftos/towercab-3d/tree/main/scenery/KSFO>. It holds `manifest.json`, the control tower in `tower.glb`, the room inside it in `cab.glb`, and a model for each landmark, such as `international-terminal.glb` (the `card.webp` picture beside them is not needed). To get it without Git, download the repository with **Code** > **Download ZIP** and take the `scenery/KSFO` folder out of it.

Copy the folder into the `mods` folder under a name of your own, such as `mods/MySFO`, and change `name` and `author` in its manifest. Your own scenery replaces the official scenery for that airport as a whole: a building you leave out of your mod is not filled in from the official one.

#### 2. Find the OSM ids of the buildings your model stands in for

1. Go to <https://www.openstreetmap.org> and zoom in on the airport
2. Choose the **Query features** tool (the arrow with a question mark) and click the building
3. Open the result: its page is headed **Way** or **Relation** with a number. In the manifest that is `way/<number>` or `relation/<number>`

An id is hidden whole. If your model covers a small part of a large outline and you name that outline, all of it goes, so model everything inside it or leave the id out. Where the tiles draw the outline's buildings as separate parts, `replacesParts` hides one of them alone (see [How Scenery Draws](#how-scenery-draws)).

In the KSFO example, the tower's `replaces` holds `way/462265110` and `way/554547693`, the two parts that make up the tower in OSM. `way/550704745` is in `removes`: a block that no longer stands.

#### 3. Set the origin, axes and scale

- One unit is one metre. In Blender, Z is up, and `scale` stays 1
- Put the origin in the middle of the building's footprint, at ground level
- Carry the walls on below ground as a skirt, so that sloping ground shows no gap: 3 m for a tower, 5 m for a large building. Where the ground under the building varies by more than 3 m, make the skirt that difference plus 2 m
- At `rotation` 0 the model's +X axis faces north, and `rotation` turns it clockwise. So a building whose long side runs along +X takes that side's compass bearing as its `rotation`
- Export as GLB with **+Y Up** on

#### 4. Place the camera

`cameraPosition.height` is the height of the controller's eye above the airport's field elevation, in metres. It is not the height of the top of the building.

The ground beside a tower can lie above or below the field elevation, and **Flattened airport runways** can move it. `cameraPosition.heightAboveGround` is optional: the eye's height in metres above the ground the app draws under your `"tower"` model (under your `"cab"` in a mod without a tower), which is the eye's height in that model plus its `position.height`.

Once the app knows that ground, `heightAboveGround` takes the place of `height`, with **Flattened airport runways** on or off and with 3D buildings off. Until then, and in a scenery with neither a `"tower"` nor a `"cab"` model, the camera stands at `height` above the field elevation, so give both numbers. A value that is not a number refuses the mod.

Set `height` to put the eye near the same place. At KSFO the ground lies about 1 m below the field elevation, so a `height` of 62 gives an eye about 63 m above the ground beside the tower.

#### 5. Build the tower the camera stands in

The camera sits inside your `"tower"` model. Make it a closed body with single-sided faces and opaque glass. The camera then sees out through the back of the faces, while people outside see the glass.

To let **Tower cab from outside** show your `"cab"` through the windows, give the tower's window panes twice, on two glTF nodes (two objects in Blender):

- `cab_glass`: the panes in a dark, opaque material
- `cab_glass_clear`: the same panes in a see-through material (alpha mode `BLEND`), also named `cab_glass_clear`

For example, in the `.gltf` JSON, leaving out what else the file holds:

```json
{
  "nodes": [
    { "name": "cab_glass", "mesh": 0 },
    { "name": "cab_glass_clear", "mesh": 1 }
  ],
  "meshes": [
    { "primitives": [{ "attributes": { "POSITION": 0 }, "material": 0 }] },
    { "primitives": [{ "attributes": { "POSITION": 0 }, "material": 1 }] }
  ],
  "materials": [
    { "name": "cab_glass" },
    { "name": "cab_glass_clear", "alphaMode": "BLEND", "pbrMetallicRoughness": { "baseColorFactor": [0.1, 0.12, 0.13, 0.25] } }
  ]
}
```

The app shows the clear node only while it draws the cab seen from outside, and the dark node otherwise, inset windows included. While the camera is inside the cab it shows neither, so the sun comes in through the windows. A tower without a `cab_glass` node keeps its opaque glass, and casts no shadow while the camera is inside the cab.

In Blender, turn on **Backface Culling** in each material's settings, or it is exported double-sided. A face turned inside out hangs in front of the controller's eye. The checker does not look for those, so check the view from the cab in the app. A double-sided or see-through material on the tower it does report, as an **ERROR**. The one see-through material it accepts is `cab_glass_clear`, with alpha mode `BLEND`, still single-sided.

It also reports as an **ERROR** that material on a node of another name, a `cab_glass_clear` node without a `cab_glass` node, either of the two inside the other, and more than one node of either name.

#### 6. Export tangents and keep within the budgets

A material with a normal map needs tangents in the file. In Blender's glTF export, tick **Data** > **Mesh** > **Tangents**, which is off to begin with. Blender needs a UV map for them, and may ask you to triangulate the mesh first.

For scenery, the checker warns above these budgets:

| What | Budget |
|------|--------|
| Triangles, `"tower"` model | 60,000 |
| Triangles, any other model | 150,000 |
| Size of each model's files together, the `"cab"` model aside | 5 MB |
| Size of the `"cab"` model's files together | 10 MB |
| Width and height of each texture | 2048 px |

A `"cab"` has the triangle budget of any other model and a larger file budget.

#### 7. Add a flashing lamp (optional)

KSFO has none, so here is a small manifest with one. The model needs a material named `Beacon` that has an emissive colour.

```json
{
  "type": "scenery",
  "name": "My Beacon",
  "author": "Your Name",
  "version": "1.0.0",
  "airport": "KJFK",
  "models": [
    {
      "id": "mast",
      "modelFile": "mast.glb",
      "position": { "lat": 40.6413, "lon": -73.7781 },
      "flashingLight": { "material": "Beacon", "flashesPerMinute": 30 }
    }
  ]
}
```

#### 8. Check the mod

A checker, `check_scenery.py`, is installed with the app. It needs Python 3.9 or newer and nothing else.

| System | Where the checker is |
|--------|----------------------|
| Windows | `resources\check_scenery.py` in the folder the app is installed in (by default `%LOCALAPPDATA%\TowerCab 3D`) |
| macOS | `TowerCab 3D.app/Contents/Resources/resources/check_scenery.py` |

Run it on your mod's folder. On Windows, in PowerShell:

```powershell
python "$env:LOCALAPPDATA\TowerCab 3D\resources\check_scenery.py" "$env:LOCALAPPDATA\TowerCab 3D\mods\MySFO"
```

On macOS, in Terminal:

```bash
app="/Applications/TowerCab 3D.app/Contents/Resources"
python3 "$app/resources/check_scenery.py" "$app/mods/MySFO"
```

The full form is `check_scenery.py [--strict] [folder ...]`. With no folder, it checks every scenery mod in the app's `mods` folder, and also reports any manifest there that gives the app no mod.

For each model it prints its size, triangles and file size, then what it found, or `OK` when there is no error or warning. These lines are from a small test mod with a fault of each kind:

```
ERROR Model "hangar": no glowing material is named "beacon", so nothing flashes
WARNING Model "hangar": image "walls" is 4096 x 4096 px, over the 2048 px limit
NOTE Model "hangar": image "sign" size not read: it is WebP
```

- **ERROR**: something is wrong and needs fixing
- **WARNING**: the mod may work, but something is over a budget or looks wrong
- **NOTE**: something the checker could not look at; it counts neither as an error nor as a warning

The checker exits with 0 when there is no error, 1 when there is one, and 2 when it was called wrongly or found nothing to check. With `--strict`, a warning also gives 1.

Without Python, Blender can run it. Put the checker's path in place of `{script}` and your mod's folder in place of `{folder}`. Anything for the checker, `--strict` included, goes after the `--`:

```
blender --background --factory-startup --python {script} -- {folder}
```

#### 9. See it in the app

Restart TowerCab 3D, open **Mods and Scenery** > **Your mods** and find your mod under **Scenery**. Look at the **Errors** page, then go to the airport and look at your models by day and by night, from the cab and from outside.

### Turn an Old Tower Mod Into a Scenery Mod

The app does not draw tower mods: a mod with `"type": "tower"`, or with `airports` and no `type`, is one entry on the **Errors** page, whether it is switched on or off. To bring its model back, rewrite it as a scenery mod that holds only a tower cab.

Keep the folder and the model file with its textures. Replace `manifest.json`; if you keep a copy of the old one, give the copy another name. An old manifest:

```json
{
  "type": "tower",
  "name": "My Tower",
  "author": "Your Name",
  "version": "1.0.0",
  "airports": ["ZZZZ"],
  "modelFile": "model.glb",
  "scale": 1.0,
  "modelPosition": { "lat": 40.0, "lon": -100.0, "height": 45, "rotation": 90 },
  "cameraPosition": { "lat": 40.0, "lon": -100.0, "height": 47, "heading": 180 }
}
```

The new one, beside it:

```json
{
  "type": "scenery",
  "name": "My Tower",
  "author": "Your Name",
  "version": "1.0.0",
  "airport": "ZZZZ",
  "models": [
    {
      "id": "cab",
      "role": "cab",
      "modelFile": "model.glb",
      "scale": 1.0,
      "position": { "lat": 40.0, "lon": -100.0, "height": 45, "rotation": 90 }
    }
  ],
  "cameraPosition": { "lat": 40.0, "lon": -100.0, "height": 47, "heading": 180 }
}
```

| Old field | Where its value goes |
|-----------|----------------------|
| `type`: `"tower"`, or none | `type`: `"scenery"`, always written |
| `name`, `author`, `version`, `description` | The same fields. `name`, `author` and `version` must not be empty |
| `airports` | `airport`, one code. A mod for several airports becomes one scenery mod for each, in a folder of its own with a copy of the model |
| `modelFile` | `models[].modelFile` |
| `scale` | `models[].scale` |
| `modelPosition`: `lat`, `lon`, `height`, `rotation` | `models[].position`, the same four numbers |
| `position`: `lat`, `lon` (older form of `modelPosition`) | `models[].position.lat` and `lon`, with `rotation` 0 |
| `heightOffset` (goes with `position`) | `models[].position.height` |
| `cameraPosition`: `lat`, `lon`, `height`, `heading` | `cameraPosition`, the same four numbers |
| `cabPosition`: `lat`, `lon`, `aglHeight` (older form of `cameraPosition`) | `cameraPosition.lat`, `lon` and `height` |
| `cabHeading` (goes with `cabPosition`) | `cameraPosition.heading` |
| `rotationOffset` | Nothing: it never turned a tower model. Use `position.rotation` |

Heights and rotation count the same way in both formats. `position.height` is in meters above the terrain under the model. `cameraPosition.height` is in meters above the airport's field elevation, also when it comes from `aglHeight`. `models[].id` and `models[].role` are new: write them as shown.

An old mod without `modelPosition` or `position` stood at the airport's tower position, which a scenery mod does not do. Copy `view3d.lat` and `view3d.lon` into `position`, with `height` and `rotation` 0. Take them from your `mods/tower-positions/{ICAO}.json`, or else from the bundled file, `tower-positions\{ICAO}.json` in the app's `resources` folder.

A scenery mod takes `.glb` and `.gltf` models only. Open a `.dae`, `.obj` or `.stl` model in Blender and export it as GLB first (see [Export Settings (Blender)](#export-settings-blender)).

A `"cab"` is drawn while the camera is inside it, and from outside only with **Tower cab from outside** on. If your model is a whole tower that people should see from outside, give it the role `"tower"` instead. The mod then replaces the airport's official scenery whole, and the tower has [rules of its own](#5-build-the-tower-the-camera-stands-in).

Check the folder with the [checker](#8-check-the-mod). It reports a folder that still holds an old tower manifest with one error. Then restart the app, and fine-tune a cab's place and the camera with [Repositioning a Tower Cab](#repositioning-a-tower-cab-in-app).

## Custom Tower Positions

TowerCab 3D includes bundled tower positions for **US airports** based on FAA obstruction data and, at the towers that public laser scans show clearly, on measurements of the cab itself. These provide accurate tower cab locations and heights, with default headings pointing toward the primary runway approach.

You can override or supplement these bundled positions by creating custom JSON files. This is useful for:
- Correcting inaccurate bundled positions
- Adding positions for airports not in the bundled data
- Customizing view settings for your preferences

### File Location and Format

Create individual JSON files for each airport in the `mods/tower-positions/` directory:

```
mods/
├── tower-positions/
│   ├── KJFK.json
│   ├── KLAX.json
│   └── EGLL.json
└── scenery/
    └── ...
```

Each file is named after the ICAO code (case-insensitive).

### Tower Position File Format

Each airport file supports separate 3D and top-down view settings:

```json
{
  "view3d": {
    "lat": 40.6413111,
    "lon": -73.7781234,
    "aglHeight": 97,
    "heading": 45
  },
  "view2d": {
    "lat": 40.6413111,
    "lon": -73.7781234,
    "altitude": 5000,
    "heading": 0
  }
}
```

Both `view3d` and `view2d` are optional. Your file replaces only the views it has: the other view still comes from the bundled file, if there is one.

A file that does not parse is ignored, and the app never replaces it: saving to it fails with an error message until you correct or remove it.

### 3D View Fields (`view3d`)

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `lat` | number | Yes | Latitude of the tower cab position (double precision) |
| `lon` | number | Yes | Longitude of the tower cab position (double precision) |
| `aglHeight` | number | Yes | Height above the airport's field elevation in meters. `height` is read as another name for it |
| `heading` | number | No | Default camera heading in degrees (0=north). Defaults to 0 |
| `viewOrigin` | object | No | `lat`, `lon` and `aglHeight` (all required, in meters for the height) of the point that moved or saved views count their offsets from. Without it they count from the position itself |

Bundled files have `viewOrigin` where the position was corrected by measurement, so that saved views keep their place. A file saved from the app has it too, so that views you moved before saving stay where they were.

### Top-Down View Fields (`view2d`)

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `lat` | number | No | Latitude of view center (without `lat` and `lon` the view centres on the tower position) |
| `lon` | number | No | Longitude of view center |
| `altitude` | number | Yes | Altitude above ground in meters (controls zoom, 500-50000) |
| `heading` | number | No | View rotation in degrees (0=north-up). Defaults to 0 |
| `viewOrigin` | object | No | `lat` and `lon` (both required) of the point that moved or saved views count their offsets from. Without it they count from the center |

### Saving Positions from the App

The easiest way to create position files is using the app:

1. Navigate to an airport and position the camera
2. Open the **Defaults** menu, hold **Shift** and click **Save tower position** to save to `mods/tower-positions/{ICAO}.json` (from a browser, the file is written on the host PC)
3. The current view mode (3D or top-down) is saved, and the file keeps its other view. The app asks before it replaces a saved position, a bundled one included
4. Repeat in both view modes to save both 3D and top-down positions

At an airport where a scenery mod or cab brings its own camera that comes before your position (see [Priority Order](#priority-order)), a notice names the mod after a 3D save.

### Fallback Behavior

A view counts as defined when your file, the legacy file or the bundled file has it.

- If only `view3d` is defined and you're in the top-down view: Uses 3D heading with default altitude
- If only `view2d` is defined and you're in 3D mode: Uses built-in 3D defaults
- If neither is defined: Uses built-in app defaults

### When Custom Positions Are Applied

Custom positions are applied as "app defaults" for the camera viewpoint:

1. **First visit to airport**: Custom position is used for that view mode
2. **Shift+Home reset**: Custom position for current view mode is restored
3. **User data takes priority**: User-saved defaults and auto-saved positions take precedence

### Priority Order

For camera position, the system uses this priority (highest to lowest):

1. **User-saved default** - Explicitly saved with "Save as default" in the **Defaults** menu
2. **Last position** - Auto-saved every 5 seconds
3. **Cab-only scenery** - `cameraPosition` from your cab-only scenery mod, when it is used (see [Precedence](#precedence))
4. **User scenery** - `cameraPosition` from your other scenery mod
5. **User tower-positions** - `view3d` from `mods/tower-positions/{ICAO}.json`; a file with only `view2d` does not count here
6. **Official scenery** - `cameraPosition` from official scenery, when no scenery mod of your own, other than a cab-only one, replaces it
7. **Bundled tower-positions** - Pre-installed data for US airports
8. **Estimated default** - Calculated based on airport classification

### Examples

**KJFK.json - JFK Tower with both views:**

```json
{
  "view3d": {
    "lat": 40.6413,
    "lon": -73.7781,
    "aglHeight": 97,
    "heading": 45
  },
  "view2d": {
    "altitude": 3000,
    "heading": 0
  }
}
```

**KLAX.json - LAX Tower with 3D only:**

```json
{
  "view3d": {
    "lat": 33.9416234,
    "lon": -118.4085567,
    "aglHeight": 84,
    "heading": 270
  }
}
```

**Determining heading values:**

- `0` or `360` = North (default)
- `90` = East
- `180` = South
- `270` = West

Use values between 0-360 for intermediate directions (e.g., `45` for northeast).

### Backward Compatibility

The legacy single-file format (`mods/tower-positions.json`) is still supported but deprecated. If both exist, individual files in `tower-positions/` take priority over entries in the legacy file, view by view.

### Contributing Tower Positions

You can easily share your tower positions with the community:

1. **From the app**: After saving with Shift+Click, you'll be asked if you want to share it on GitHub
2. **Type "yes"** to open your browser to GitHub's file creation page
3. **The file content is pre-filled** - just review and click "Propose new file"
4. GitHub will automatically create a fork and pull request for you

No Git knowledge required! The app handles everything for you.

**Tip**: Type "never" to disable this prompt permanently. You can re-enable it in Settings later.

**Manual contribution**: If you prefer, you can also:
1. Copy your `mods/tower-positions/{ICAO}.json` file. In the repository your file replaces the bundled one, so add to your copy any view it lacks. If the bundled file has `view3d.viewOrigin`, keep that one in your copy
2. Go to the [GitHub repository](https://github.com/leftos/towercab-3d)
3. Navigate to `contributions/tower-positions/`
4. Click "Add file" → "Upload files"
5. Submit a pull request

## Creating Models

### Recommended Tools

- **Blender** (free): Full-featured 3D modeling with excellent export options
- **SketchUp** (free/paid): Easy to use, great for buildings and towers
- **3ds Max** / **Maya**: Professional tools

### Export Settings (SketchUp)

SketchUp is excellent for creating towers and other buildings due to its intuitive building tools. A scenery mod takes GLB or glTF only, so use option 3 for scenery; the other two serve aircraft mods.

#### Option 1: Collada (.dae)

1. File → Export → 3D Model...
2. Select "COLLADA File (*.dae)" as the format
3. Click "Options..." and configure:
   - ✅ Export Two-Sided Faces
   - ✅ Export Edges (optional, for sharp edges)
   - ✅ Triangulate All Faces
   - ✅ Export Texture Maps
   - Export only: Current Selection (if exporting specific objects)
4. Save as `model.dae` in your mod folder

#### Option 2: OBJ (.obj) - Alternative Format

1. File → Export → 3D Model...
2. Select "OBJ File (*.obj)" as the format
3. Click "Options..." and configure:
   - ✅ Triangulate All Faces
   - ✅ Export Texture Maps
   - Swap YZ coordinates: Check if model appears sideways
4. Save as `model.obj` in your mod folder

#### Option 3: GLB via Blender (Best Quality)

For best results, convert SketchUp models to GLB:

1. Export from SketchUp as .dae (Collada)
2. Open Blender and import the .dae file (File → Import → Collada)
3. Adjust materials if needed
4. Export as .glb (File → Export → glTF 2.0)

#### SketchUp Tips

- **Scale**: SketchUp uses inches by default. Set units to Meters (Window → Model Info → Units)
- **Origin**: Position your model at the origin (0,0,0) for proper placement
- **Orientation**: The side that should face north at `rotation` 0 faces the red axis (+X), with blue (+Z) up
- **Textures**: Use simple, low-resolution textures for better performance
- **Components**: Flatten components before export (Edit → Component → Explode)

### Export Settings (Blender)

1. File → Export → glTF 2.0 (.glb/.gltf)
2. Settings:
   - Format: glTF Binary (.glb)
   - Include: Selected Objects (optional)
   - Transform: +Y Up
   - Geometry: Apply Modifiers
   - Compression: Draco (optional, for smaller files)

### Optimization Tips

1. **Polygon Count**: Keep under 10,000 triangles for aircraft; scenery has [budgets of its own](#6-export-tangents-and-keep-within-the-budgets)
2. **Textures**: Use power-of-2 dimensions (512x512, 1024x1024)
3. **Materials**: Use PBR materials for best results
4. **LOD**: Consider creating multiple detail levels for complex models

## Managing Mods

### The Mods and Scenery Screen

Click **Mods and Scenery** in the controls bar or the replay bar. In the desktop app, official scenery is on the **Official scenery** page, and **Your mods** shows the other installed mods and their status:

- **Scenery**: Lists scenery mods with their ICAO code, name, author, version, model count and tower cab (with the cab's author, when named); a mod holding only a cab shows no count, and a remote browser lists official scenery here too, with an **Official** badge
- **Aircraft models**: Lists all aircraft mods with their aircraft types
- **VMR files**: Shows loaded VMR files and rule counts
- **Tower positions**: Shows counts of bundled and custom tower positions
The screen's **Errors** page, with a count in the menu, lists mods that failed to load (a broken `manifest.json`, bad manifest fields, a model that fails to load, etc.), two scenery mods of your own for one airport that clash, a cab-only mod that is not used, an old tower mod, and a load that failed as a whole. Each entry gives the **Problem** and, where they are known, **Where** it is and **To fix it**.

### Enabling/Disabling Mods

You can disable individual mods on the Mods and Scenery screen. Official scenery cannot be disabled; the desktop app can remove it on the **Official scenery** page. To disable another mod:

1. Open **Mods and Scenery** > **Your mods**
2. Uncheck the checkbox next to any mod you want to disable
3. Click **Save changes**
4. Restart the application for changes to take effect

Disabled mods will be skipped during loading. This is useful for troubleshooting conflicts or temporarily disabling mods without deleting them.

## Testing Mods

1. Place your mod folder anywhere under `mods`, such as in `mods/aircraft` or `mods/scenery`
2. Restart TowerCab 3D
3. The application will load your mod automatically
4. Open **Mods and Scenery** to verify your mod was loaded correctly
5. Check its **Errors** page for any loading issues

## Troubleshooting

### Model Not Loading

- Verify `manifest.json` is valid JSON
- Check that `modelFile` path is correct
- Ensure the model file exists and is a valid format (.glb, .gltf, .dae, .obj, .stl)
- For OBJ files, ensure the .mtl material file is in the same folder

### Model Appears Wrong Size

- Adjust the `scale` value in manifest.json
- Check that your model is in meters

### Model Orientation Wrong

- Use `rotationOffset` to adjust rotation
- Values are in degrees (0-360)

### Model Not Matching Aircraft

- Verify `aircraftTypes` includes the correct ICAO codes
- Check that the folder name matches an aircraft type code

### SketchUp Export Issues

- **Model appears huge**: SketchUp defaults to inches; set Model Info → Units to Meters
- **Model is sideways**: Enable "Swap YZ coordinates" in OBJ export options, or adjust `rotationOffset` (aircraft) or `position.rotation` (scenery) in the manifest
- **Missing textures**: Ensure "Export Texture Maps" is checked; keep texture files in same folder
- **Dark or black model**: Enable "Export Two-Sided Faces" for Collada exports
- **Jagged edges**: Enable "Triangulate All Faces" in export options

## Examples

### Basic Aircraft Mod

```
mods/aircraft/B738/
├── model.glb
└── manifest.json
```

manifest.json:
```json
{
  "name": "Boeing 737-800",
  "author": "Community",
  "version": "1.0.0",
  "modelFile": "model.glb",
  "aircraftTypes": ["B738", "B737"],
  "scale": 0.01
}
```

## VMR Model matching Rules

For advanced users, VMR (Visual Model Rules) files allow you to define custom model matching rules. This is the same format used by Microsoft Flight Simulator for traffic liveries.

VMR files enable:
- Mapping specific airlines to specific livery models
- Creating type aliases (e.g., B38M MAX 8 uses your B738 model)
- Defining fallback alternatives for random selection

### Creating a VMR File

1. Create a file with `.vmr` extension in `mods/` or `mods/aircraft/`
2. Use XML format with `<ModelMatchRule>` elements
3. Reference model folders by name (folders in `mods/aircraft/`)
4. Restart the application to load new VMR rules

### VMR Format

```xml
<?xml version="1.0" encoding="utf-8"?>
<ModelMatchRuleSet>
  <!-- Base livery for B738 (no airline specified) -->
  <ModelMatchRule TypeCode="B738" ModelName="MyB738_Base" />

  <!-- Airline-specific liveries -->
  <ModelMatchRule CallsignPrefix="AAL" TypeCode="B738" ModelName="MyB738_American" />
  <ModelMatchRule CallsignPrefix="UAL" TypeCode="B738" ModelName="MyB738_United" />
  <ModelMatchRule CallsignPrefix="SWA" TypeCode="B738" ModelName="MyB738_Southwest" />

  <!-- Type alias: B38M (737 MAX 8) uses B738 model -->
  <ModelMatchRule TypeCode="B38M" ModelName="MyB738_Base" />

  <!-- Multiple alternatives (first available is used) -->
  <ModelMatchRule CallsignPrefix="DAL" TypeCode="B738" ModelName="MyB738_Delta_New//MyB738_Delta_Old" />
</ModelMatchRuleSet>
```

### Attributes

| Attribute | Required | Description |
|-----------|----------|-------------|
| `TypeCode` | Yes | ICAO aircraft type code (e.g., "B738", "A320", "CRJ9") |
| `ModelName` | Yes | Model folder name in `mods/aircraft/`. Use `//` to specify alternatives |
| `CallsignPrefix` | No | ICAO airline code (e.g., "AAL", "UAL"). Omit for default/base livery |

### Model matching Priority

VMR files in `mods/` are asked only when no FSLTL or AIG model matches the aircraft:

1. **FSLTL/AIG** - Every match among the installed models, in the order [USER_GUIDE.md](USER_GUIDE.md#model-matching) gives; VMR files imported in the settings take part here
2. **VMR in `mods/`** - Airline+type specific match
3. **VMR in `mods/`** - Type-only (base livery)
4. **Built-in** - Default models

**Note:** You can configure whether FSLTL or AIG takes priority in **Settings > Aircraft models > Model sources**.

### Example Folder Structure

```
mods/
├── my_liveries.vmr           # Your custom VMR rules
└── aircraft/
    ├── MyB738_Base/
    │   └── model.glb
    ├── MyB738_American/
    │   └── model.glb
    ├── MyB738_United/
    │   └── model.glb
    └── MyB738_Southwest/
        └── model.glb
```

### VMR Model Folders

Each model folder referenced in your VMR file should contain:
- A model file named `model.glb` (or other supported format)
- Optionally, a `manifest.json` for scale/rotation adjustments

**Minimal folder (just the model):**
```
MyB738_American/
└── model.glb
```

**With manifest for customization:**
```
MyB738_American/
├── model.glb
└── manifest.json
```

**manifest.json** (optional - used by VMR models for scale and rotation adjustments):
```json
{
  "name": "American Airlines B738",
  "author": "Your Name",
  "version": "1.0.0",
  "modelFile": "model.glb",
  "aircraftTypes": ["B738"],
  "scale": 1.0,
  "rotationOffset": {
    "x": 0,
    "y": 180,
    "z": 0
  }
}
```

**Manifest Fields for VMR Models:**
- `scale` (number): Scale factor applied to the model (1.0 = original size)
- `rotationOffset` (object): Rotation adjustments in degrees:
  - `x`: Pitch (nose up/down)
  - `y`: Yaw (heading rotation)
  - `z`: Roll (bank angle)

All other fields are informational and don't affect rendering. If `manifest.json` is missing, the model uses default scale (1.0) and no rotation offset.

### Tips

- Model folders only need a `model.glb` file - manifests are optional
- **Load Order**: VMR files are discovered and loaded alphabetically by filename. When multiple files define rules for the same aircraft type, the first file (alphabetically) takes priority. Within a single VMR file, rules are matched in order: airline-specific rules first, then type-only rules.
- **Multiple VMR files**: You can organize rules across multiple `.vmr` files. Use numeric prefixes if you need explicit priority (e.g., `00_base_models.vmr`, `10_overrides.vmr`)
- **Manifest Support**: Each model folder can optionally include a `manifest.json` with `scale` and `rotationOffset` properties for fine-tuning model appearance
- Use the F3 debug overlay to verify which model is being matched
- Airline codes are 3-letter ICAO codes (e.g., "AAL" not "AA")

### Common Airline Codes

| Code | Airline |
|------|---------|
| AAL | American Airlines |
| UAL | United Airlines |
| DAL | Delta Air Lines |
| SWA | Southwest Airlines |
| JBU | JetBlue Airways |
| ASA | Alaska Airlines |
| BAW | British Airways |
| DLH | Lufthansa |
| AFR | Air France |

## Community Resources

- Share your mods with the VATSIM community
- Report issues or request features on the project's GitHub page
- Join the discussion on VATSIM forums
