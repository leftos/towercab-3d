# Sky and light

The sky, the haze and the sea the app draws of its own, how day, dusk and night light the ground, buildings, scenery, cab and aircraft, sun shadows, the environment maps, glowing lamps, and which depth textures a frame offers. Clouds, fog and rain are in [weather.md](weather.md); the facade shader's own night windows are in [buildings.md](buildings.md). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Read the frame's depth (what each depth texture holds) | `hooks/useCesiumPrecipitation.ts` → `hooks/weather/cabGlass.ts` → `hooks/weather/cloudStage.glsl.ts` → `hooks/useLabelOcclusion.ts` → `hooks/useSnowCover.ts` → `hooks/weather/snowCover.glsl.ts` | "Reading the Frame's Depth" below |
| What the sky shows (colours, sun, moon, stars, and what hides them) | `hooks/useNaturalSky.ts` → `utils/naturalSky.ts` → `utils/naturalSky.glsl.ts` → `utils/naturalSkyColours.ts` → `utils/naturalStars.ts` and `utils/starCatalogue.ts` (stars) → `components/CesiumViewer/CesiumViewer.tsx` (the effect that hides the stars under an overcast) → `hooks/weather/cloudStage.glsl.ts` → `hooks/useNaturalSky.test.ts`, `utils/naturalSky.test.ts`, `utils/naturalSkyColours.test.ts` | "The Sky" below |
| How far hills and buildings fade into the distance (haze, engine fog) | `hooks/useHaze.ts` → `utils/haze.ts` → `utils/hazeStage.glsl.ts` → `utils/naturalSkyColours.ts` → `hooks/useCesiumWeather.ts` → `utils/weatherStage.ts` (`sceneFogValues`) → `utils/haze.test.ts`, `hooks/useHaze.test.ts` | "The Haze" below |
| Draw on water (the sea's colour, the terrain's water mask) | `hooks/useCesiumViewer.ts` → `terrain/FlatteningTerrainProvider.ts` → `terrain/paintedWaterProvider.ts` → `terrain/waterPaint.ts` → `hooks/useSeaMirror.ts` → `utils/seaMirror.ts` → `utils/seaMirror.glsl.ts` → `utils/naturalSkyColours.ts` → `hooks/useHaze.ts` → `utils/seaMirror.test.ts` | "The Sea" below |
| How day, dusk and night light each layer (ground, buildings, scenery, cab, aircraft), how dark the night gets (Night brightness), or where the OSM buildings' sky light is taken from | `hooks/useSunElevation.ts` → `constants/lighting.ts` → `utils/naturalLight.ts` → `hooks/useNaturalLight.ts` → `utils/moonLight.ts` → `utils/surfaceLight.ts` → `utils/sceneryLight.ts` → `utils/facadeNight.ts` → `hooks/useBuildingNightLight.ts` → `hooks/useAircraftModels.ts` → `hooks/useBuildingSky.ts` → `utils/environmentMap.ts` (`holdSkyAt`) → `utils/naturalLight.test.ts`, `hooks/useNaturalLight.test.ts`, `utils/surfaceLight.test.ts`, `utils/sceneryLight.test.ts`, `utils/facadeNight.test.ts`, `hooks/useBuildingNightLight.test.ts`, `tests/modelPool.test.ts`, `tests/buildingSkyFrame.test.ts` | "Environment-Map Lighting" below; [osm-facade-art-direction.md](../osm-facade-art-direction.md), "Night" |
| Sun shadow strength and who receives shadows | `utils/shadowDarkness.ts` → `hooks/useCesiumLighting.ts` → `components/CesiumViewer/CesiumViewer.tsx` (`cabShadowDarkness`) → `utils/cabShadow.ts` → `hooks/useSceneryModels.ts` (`shadowMode`) → `hooks/useBuildingSky.ts` (`useBuildingShadowMode`) → `hooks/useAircraftModels.ts` → `utils/shadowDarkness.test.ts`, `hooks/useCesiumLighting.test.ts`, `tests/cabShadow.test.ts` | "Step 3" below |
| The light and shadow inside a scenery tower cab | `utils/sceneryLight.ts` (`applyCabLight`, `SceneryShaders.cabShaderFor`) → `utils/cabShadow.ts` → `hooks/useSceneryModels.ts` (`shadowMode`, `lightModel`, `applyCabs`) → `utils/cabView.ts` → `constants/lighting.ts` → `hooks/useCesiumLighting.ts` → `utils/shadowDarkness.ts` (`cabShadowDarkness`) → `components/CesiumViewer/CesiumViewer.tsx` → `utils/naturalLight.ts` (`cabShare`) → `utils/shadowDarkness.test.ts` → `utils/sceneryLight.test.ts` → `tests/cabShadow.test.ts` → `tests/useSceneryModels.test.ts` | "Environment-Map Lighting" below; "Step 4c" in [scenery-and-cab.md](scenery-and-cab.md) |
| What time the scene shows (sun, fixed time, the building lights' local hour) | `components/CesiumViewer/CesiumViewer.tsx` (time effect) → `hooks/useSunElevation.ts` → `types/airport.ts` (`tz`) → `hooks/useBuildingLitHour.ts` → `utils/localHour.ts` → `hooks/useInsetStoreSync.ts` | "OSM Buildings Facades" in [buildings.md](buildings.md) |
| Glowing lamps (size and glow, beams, flashes, what hides them, light thrown on surfaces), or lamps staged by hand | `utils/lamps/lampMath.ts` → `utils/lamps/lampShader.glsl.ts` → `utils/lamps/lampLayer.ts` → `hooks/useLamps.ts` → `components/CesiumViewer/CesiumViewer.tsx` → `utils/harnessLamps.ts` → `types/harness.ts` → `utils/drawnFog.ts` → `utils/lamps/lampMath.test.ts` → `utils/lamps/lampLayer.test.ts` | "The Lamps" below |

## The Light Outside

One value drives the brightness of every layer: the light outside on flat ground, `lightOutside` (`utils/naturalLight.ts`), worked out from the sun's height and the drawn cloud cover. `lightLevel` is its fourth root over that of a fully lit day (`FULL_DAY_LUX`), capped at 1, since the eye adapts.

The clear-sky light is the fit of Table 9.34.1 of the *Explanatory Supplement to the Astronomical Almanac* (1992) (`LIGHT_ROWS`), plus the light of the night sky, and no longer changes below -18 degrees.

Under a full overcast it is 0.3 of the clear sky's light with the sun at 10 degrees or lower and 0.2 from 30 degrees up, blended between (`OVERCAST_SHARE`, the app's own design). A partial cover takes its part by the cover to the power `CLOUD_POWER` (Kasten and Czeplak, 1980).

Ground, terrain, buildings, scenery and aircraft take the same share, `groundShare`: the night floor plus `lightLevel` times the rest. No layer of these has a curve of its own. The cab's share follows the ground's (`cabShare`), and haze, clouds, fog and rain reckon what a cover takes from the same light ([weather-clouds.md](weather-clouds.md)).

The sky's colours go by the sun's height in `SKY_ROWS` ("The Sky").

Lamps and windows do not dim with the light outside. Those of buildings, scenery, aircraft and pushback tugs come on by the sun's height alone (`facadeNightAt`, and `facadeNight` in the facade shader), and the darkening scene makes them stand out.

The night floor is the Night brightness setting. At its default the ground keeps about 17% of its daylight at night. That is far lighter than an unlit airfield really is, because the app draws no runway or apron lights: much darker, asphalt goes black and a dark aircraft on a runway is lost.

## The Sky

The app draws its own sky in place of CesiumJS's. `useNaturalSky` puts a `NaturalSky` (`utils/naturalSky.ts`) in `scene.skyAtmosphere`, whose `update` returns its own draw command, with the shaders in `utils/naturalSky.glsl.ts`. The sun's disc is part of it. It is drawn after the stars and before the moon, the ground and the weather.

`SKY_ROWS` (`utils/naturalSkyColours.ts`), colours by sun height, is the one home of the sky's colour, of the clouds' lit and shade colours and of how far the stars have come out.

The stars are the app's own too: `NaturalStars` (`utils/naturalStars.ts`, shaders in `utils/naturalStars.glsl.ts`) stands in `scene.skyBox`, so the scene draws it before the sky and the overcast effect in `CesiumViewer.tsx` hides it by `show`. It draws the stars brighter than magnitude 3 as one point each, the brightest first as the night falls, none under 10 degrees. Where CesiumJS's own sky is drawn, no star is.

`public/stars/bright-stars.json` holds them, a part of the HYG database under CC BY-SA 4.0 (`scripts/shipping/data-generation/build-bright-stars.py`). Keep the table out of the source files, whose licence is another, and keep the credit on the About page and in CREDITS.md. Its directions are of J2000; the page turns them to the date, since the matrix of CesiumJS's star box holds the Earth's turning alone. If the file cannot be read, no star is drawn and the console says so.

With Day and night light off the sky of `DAY_SKY_SUN_DEG` is drawn at every hour. An overcast, with clouds drawn or switched off, takes away the sun's disc and the light round it. With HDR on, the brightest colours near the sun are dimmed below the table on purpose (`beforeTonemapping`), so that orange does not turn yellow.

From high up the horizon lies lower. The glow and the sky's colours count it from the camera's height over the selected airport's elevation, so that a tower at a high airport sees the sky of one at sea level; the disc's setting counts it from the height over the ellipsoid. The terrain's height is not read: `globe.tilesLoaded` is always true inside the sky's update, so a coarse tile's height would stay.

CesiumJS's own sky is drawn while the sun's height is unknown, outside the 3D scene mode, above `MAX_CAMERA_HEIGHT_M`, and when ours cannot be built, which logs "[NaturalSky] The sky could not be built, so CesiumJS's own is drawn". CesiumJS's sun (`scene.sun`) is shown only in the frames that draw that sky, and never under an overcast; `NaturalSky.update` decides it once a frame. The renderer classes it needs are private to CesiumJS.

## The Haze

Far ground, hills, buildings and aircraft fade into a haze of the app's own, a post-process stage (`utils/haze.ts`, shader in `utils/hazeStage.glsl.ts`) that every viewport draws. CesiumJS's fog cannot do it: it takes no colour by direction and is darkened after sunset, which left far hills black against the glow.

The haze has the colour of the sky's lowest row (`SKY_ROWS`) in the direction of view, at 0.7 of its light by day and 0.55 from sunset on. Clouds turn it grey and darker. It covers half of what lies 20 km away over level ground and thins with height over the airport's elevation. Pixels that show the sky keep their colour.

It is light and not weather, so it draws with weather effects or Cesium fog off too. It does not draw in the top-down view, above `MAX_CAMERA_HEIGHT_M`, before the sun's height is known or without a logarithmic depth buffer. `drawnFog` and the hiding of labels know the METAR fog alone, never the haze.

CesiumJS keeps its fog to load less far terrain, but does not draw it (`scene.fog.renderable`), unless METAR visibility tunes it or the haze cannot draw in this viewer. That flag stays put when the view changes, since CesiumJS rebuilds every model's draw commands when it flips.

## The Sea

Water mirrors some of the evening sky. `useCesiumViewer` asks the world terrain for its water mask (Cesium ion sends it with every tile anyway, so it is no extra download) and makes the globe with `showWaterEffect` off. `useSeaMirror`, called from `useHaze` with the same inputs, replaces the body of CesiumJS's `computeWaterColor` in the globe's shader text, and only then switches `showWaterEffect` on, so CesiumJS's own blue water never shows.

Water takes about a fifth to a third of its colour from the sky (`skyColourAt` in `utils/naturalSkyColours.ts`), more toward the horizon and none when seen from more than 45 degrees above. The mirror is at full strength with the sun 5 degrees up or lower and gone from 20 degrees up. Clouds dim the mirrored sky and turn it grey; Night brightness does not change it. It is off with Day and night light off, in the top-down view, above `MAX_CAMERA_HEIGHT_M` and before the sun's height is known.

The selected airport's lakes and rivers are painted into the mask ([Lakes and rivers](terrain-and-imagery.md#lakes-and-rivers-usewatershapes-after-step-2a)). The shader reads the mask twice, once for the mirror and once for the snow's mark. `LAKE_MASK` (`terrain/waterPaint.ts`) is the sea's value, so a painted lake mirrors the sky and is shut to snow; that one constant decides whether lakes mirror the sky. On a blurred shore the mark reaches further out than the mirror.

On a CesiumJS update, check `utils/seaMirror.ts`, which also reaches private globe and frame fields. The same patch marks terrain in the scene's alpha, after the statement that calls `computeDayColor` (`TERRAIN_MARK`). When that statement or `computeWaterColor` is not found exactly once, one `[seaMirror]` console error names the CesiumJS version and the sea draws as before; water and terrain then go unmarked for the [drawn snow](weather-ground.md#drawing-the-snow).

## The Lamps

Glowing lamps have one renderer, `LampLayer` (`utils/lamps/lampLayer.ts`), a primitive each viewport gets from `useLamps`. It draws in CesiumJS's overlay pass, after every post-process stage, so it dims each lamp by the haze and the METAR fog itself (`HAZE_TRANSMITTANCE`, and `FOG_TRANSMITTANCE` of `cloudStage.glsl.ts` with what `drawnFog` gives). Only the development harness fills it (`utils/harnessLamps.ts`).

It holds a fixed buffer, written once (`setFixedLamps`), and a moving one drawn over it, which `writeFrame` writes in each drawn frame (`writeMovingLamps`). Each lamp is in one of eight groups with a gain of its own (`setGroupGain`). A lamp is drawn where the light reaching the eye is over the least it sees at the sun's height (`eyeThresholdLux`), and its size and glow grow with it.

- The shader tests the scene's depth itself, with a tolerance per lamp (`toleranceM`): how far something may stand before it, or, below 0, how far the drawn ground may be off in height.
- A flashing lamp goes by the traffic data's clock, and each flash is lit in at least one drawn frame (`isFlashLit`).
- Thrown light (`packThrownLight`) adds colour to whatever the picture shows within its radius.
- Clouds hide no lamp: whoever places one in or above a drawn layer dims it or leaves it out.
- No lamp is drawn in the top-down view, without a logarithmic depth buffer or while the scene picks.

## Reading the Frame's Depth

Two depth pictures of a frame are read, and they differ in what they hold.

| Depth | Holds | Read by |
|-------|-------|---------|
| Scene depth: `globeDepth.depthStencilTexture`, and a post-process stage's `depthTexture` | Terrain, 3D Tiles and the opaque parts of every model, aircraft included; 1.0 where nothing is drawn | `hooks/useCesiumPrecipitation.ts` (drops), `hooks/weather/cabGlass.ts` (droplets), `hooks/weather/cloudStage.glsl.ts`, `hooks/weather/compositeStage.glsl.ts`, `hooks/weather/snowCover.glsl.ts` and `hooks/weather/blowingSnow.glsl.ts` (snow), `utils/lamps/lampShader.glsl.ts` |
| Globe depth copy: the colour texture of `globeDepth._copyDepthFramebuffer`, packed, 0 where nothing is drawn | What is drawn before the other models: terrain, 3D buildings and the scenery models other than the tower, the cab and those with `takesSnow` false; no aircraft | `hooks/useLabelOcclusion.ts`, `hooks/weather/snowCover.glsl.ts` and `hooks/weather/blowingSnow.glsl.ts` (through `hooks/useSnowCover.ts`) |

## Environment-Map Lighting

Cesium lights OSM buildings and aircraft models from a dynamic environment map whose ground hemisphere defaults to an olive. TowerCab 3D passes a neutral grey instead, as `environmentMapOptions` at creation (setting `groundColor` afterwards does not rebuild a computed map).

That environment map is a day sky at every hour, and its blue light leaves shaded walls dark. A scenery model and the OSM buildings tileset are instead given a copy of their own map's harmonics as their sky light (`applySceneryLight`, `utils/sceneryLight.ts`), greyed by `SCENERY_SKY_GREY` with a neutral ground bounce of `SCENERY_DAY_BOUNCE`: full on undersides, half on walls, none on roofs.

The copy blends into a night sky, a grey in the ground's colour (`groundTint`), as the lamps come on, and reflections are cut toward `SCENERY_NIGHT_REFLECTION`. By day reflections keep CesiumJS's sky, so glass stays blue, and a model or tileset whose map is not built yet is given a plain copy of CesiumJS's default harmonics.

`watchSkyMap` (`utils/sceneryLight.ts`) writes the light again each time CesiumJS rebuilds a map, for scenery models (`watchHarmonics` in `hooks/useSceneryModels.ts`) and for the tileset (`useBuildingNightLight`).

Each target keeps one coefficient array from the first write and it is edited in place, never set back to undefined: a tile captures the array when its draw commands are built.

**The buildings' sky is held at the airport.** CesiumJS writes the tileset's centre into its environment map manager before every render, and for a tileset whose centre lies below the ground it looks the map up in Earth-centred axes. `holdSkyAt` (`utils/environmentMap.ts`) gives the manager a `position` accessor of its own that ignores those writes, and sets the tileset's private `_initialClippingPlanesOriginMatrix` to the east-north-up frame of the place.

`useBuildingSky` (`hooks/useBuildingSky.ts`) holds it at the airport's ground. Without an airport it is the ground below the camera, checked after each rendered frame and moved once the camera is `CAMERA_SKY_STEP_METERS` (50 km) from where it was made.

A CesiumJS without those private parts makes `holdSkyAt` throw, naming its version; `tests/buildingSkyFrame.test.ts` pins the CesiumJS lines relied on.

**A model's sky never lies below the ellipsoid.** CesiumJS makes a model's map at the model's centre, and its radiance shader puts a place below the ellipsoid on it, where rays to the sky count as hitting the ground: at KSFO, 29 m below, models came out too dark. `keepSkyAboveEllipsoid` (`utils/environmentMap.ts`) lifts such a place to 5 m above it, on every grounded model, pooled aircraft and pushback tug as it loads. A new kind of model in the main scene needs the call too.

Aircraft get the same kind of copy with numbers of their own, so that white paint looks white by day: a stronger sun (`AIRCRAFT_DAY_LIGHT`), a greyer sky (`AIRCRAFT_SKY_GREY`), more ground bounce (`AIRCRAFT_DAY_BOUNCE`) and a day sky brightened by `AIRCRAFT_SKY_GAIN`; the night sky is the scenery's (`applyAircraftLight`, written every frame, so they need no `watchSkyMap`). A pushback tug takes the aircraft's light.

A scenery cab gets the scenery copy with the stronger ground bounce of `CAB_DAY_BOUNCE`, brightened by `CAB_SKY_GAIN` (`applyCabLight`), and darkens faster than the ground (`cabShare`).

**In a scenery cab, shadow takes the sun's light alone.** CesiumJS darkens the whole colour of a pixel in shadow, the sky's light and the light of a screen included. `utils/cabShadow.ts` wraps CesiumJS's private `ShadowMapShader.createShadowReceiveFragmentShader` before the first viewer is made, and in a shader that carries `CAB_SHADOW_MARKER` it moves the shadow onto the sun's part. Every other shader stays as CesiumJS made it.

A marked shader also takes its darkness from its own uniform, `CAB_SHADOW_DARKNESS_UNIFORM`, not from the shadow map. `cabShadowDarkness` (`utils/shadowDarkness.ts`) gives the Shadow darkness setting itself with Day and night light on, where the cab's direct light already carries the sun's share, and takes that share off with Day and night light off. With Early shadow fading on, it also fades the shadow over the sun's last 6 degrees, as CesiumJS fades the shadow map's.

The edit looks for exact lines of `ShadowMapShader.js` and `LightingStageFS.glsl` in `@cesium/engine`. Where a new version lacks one, the cab keeps CesiumJS's shadow and one `[cabShadow]` error is logged; `tests/useSceneryModels.test.ts` runs the edit on CesiumJS's real text, so it goes red with such an upgrade.

The colour is `ENVIRONMENT_MAP_GROUND_COLOR` in `constants/lighting.ts`, wrapped by `neutralEnvironmentMapOptions()` in `utils/environmentMap.ts`. Creation sites: `createOsmBuildingsAsync` in `CesiumViewer.tsx`, `Model.fromGltfAsync` in `useCesiumViewer.ts`, `useAircraftModels.ts`, `utils/tugPool.ts` and `utils/groundedModel.ts` (tower cab and scenery), and `ModelPreviewModal.tsx`. A new tileset or model creation site must pass the same options.

**Tone mapping is patched at start.** `utils/cesiumToneMapping.ts`, which `useCesiumViewer.ts` imports for its effect, changes one line of CesiumJS's built-in `czm_pbrNeutralTonemapping` before the first viewer is made. Without it, rounding takes nearly black fog colours below zero around sunset and sunrise, the gamma step turns them into NaN, and distant ground is drawn yellow.

It logs an error when a CesiumJS update has moved that line. The patch goes once CesiumJS clamps the value itself; its pull request 14125, with a plain ternary for the offset, cures the fault on Metal but not on Direct3D 11.

## Contracts

### Hook steps

Where each step stands in the order is in the [index](../architecture.md), "Hook Call Order".

#### Step 3: useSunElevation, then useCesiumLighting

useSunElevation(viewer) (sun from Cesium's clock, geodetic up), then useCesiumLighting(viewer, lightingSettings)

- Sun elevation is computed first and passed in as lightingSettings.sunElevationDeg (null until known)
- Configures sun position and lighting
- Sets up shadow maps (size, distance, darkness)
- The ground only receives shadows, casting none, and takes no depth bias: CesiumJS scales the bias with distance, which would cut the lower parts of far shadows away
- Shadow darkness comes from sunShadowDarkness (utils/shadowDarkness.ts), in an effect of its own that rebuilds nothing: a shadow takes away only the sun's own part of the light (sunShare), so it softens as the sun sinks or clouds come, and is none at the horizon or under an overcast. The Shadow darkness setting is the value by day; Day and night light off changes nothing in it
- A scenery tower cab's shader does not take this value: it has its own darkness, from cabShadowDarkness ("Step 4c" in [scenery-and-cab.md](scenery-and-cab.md))
- Sun shadows are off while sunElevationDeg is below the horizon (null keeps them on)
- Updates runtime when settings change

#### Step 3a: useNaturalLight

useNaturalLight(viewer, outsideLight, hdr) (hooks/useNaturalLight.ts)

- outsideLight is the sun's height (null with Day and night light off), the greatest drawn cloud cover (0 with weather effects or clouds off) and the night floor (utils/naturalLight.ts)
- The night floor is Night brightness (`graphics.nightBrightness`, range `NIGHT_BRIGHTNESS` in constants/lighting.ts): ground, buildings, scenery and aircraft follow it; sky, haze, clouds, fog and rain do not, and the cab ends at its own night level
- Darkens and tints the ground through scene.light, which CesiumJS multiplies globe pixels by; with HDR on the factor makes up for the tone mapping
- The moon's material cancels the scene light's colour (utils/moonLight.ts), so it does not dim with the ground

#### Step 3c: useNaturalSky

useNaturalSky(viewer, sunElevation, isOvercast, airportElevationM) (hooks/useNaturalSky.ts)

- Stands a NaturalSky in scene.skyAtmosphere and puts CesiumJS's sky back when it ends ("The Sky")

#### Step 4c: useHaze

useHaze(viewer, { sunElevation, cloudCover, airportElevationM, viewMode, isFogTuned }) (hooks/useHaze.ts)

- Adds the haze's post-process stage once, before the outlines and the weather stage, and alone writes scene.fog.renderable ("The Haze")
- Calls useSeaMirror with the same inputs, which changes the globe's water shader and switches globe.showWaterEffect on ("The Sea")

#### After step 5: useLamps

useLamps(viewer, isTopDown) (hooks/useLamps.ts)

- Adds the `LampLayer` first in `scene.primitives`, so the drops on the cab glass are drawn over the lamps; `lampLayerOf(viewer)` finds it ("The Lamps")

#### After the buildings effects: useBuildingShadowMode, then useBuildingSky

useBuildingShadowMode(buildingsTileset, buildingsCastShadows), then useBuildingSky(viewer, buildingsTileset, currentAirport) (hooks/useBuildingSky.ts)

- Holds the tileset's sky light at the airport's ground, else below the camera ("Environment-Map Lighting")

## Footguns

- `FlatteningTerrainProvider` must keep the water mask on the tiles it levels. Without it, CesiumJS borrows the wrong piece of a coarser tile's mask and draws runways as water.
- `utils/lamps/lampLayer.ts` draws with CesiumJS's private renderer classes and fields. Where a version lacks one, no lamp is drawn and one `[Lamps]` error names it; its test runs on fakes, so check `ENGINE_FIELDS` and `SCENE_FIELDS` on a CesiumJS update.

## Tests

- The `*.test.ts` files beside `utils/` and `hooks/`: the colours, the haze, the sea and each layer's light.
- `tests/buildingSkyFrame.test.ts`, `tests/cabShadow.test.ts` and `tests/useSceneryModels.test.ts`: the CesiumJS lines the patches rely on.
