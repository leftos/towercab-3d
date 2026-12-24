# Graphics quality presets, plus Custom

Design for TC3D-501. One Graphics quality choice sets every graphics setting, and reads Custom once one is changed by hand. The rulings are on the issue and win over the map below: High, Medium and Ultra turn 3D buildings on (Medium at reduced detail) and Low turns them off; outlines and HDR are off at every level; the maximum frame rate and the replay buffer are set by no level; Custom remembers the last hand-made set; an existing user's settings are never changed; everything but MSAA applies live.

Open: how far Ultra goes, asked with a rendered comparison and measured costs.

## Graphics quality presets plus Custom: map and proposal



All paths are under `X:/dev/towercab-3d`; `src/renderer/` is omitted below.

## Answer in brief

Add `QUALITY_LEVELS` (low, medium, high, ultra) over the QUALITY keys, derive the shown level with a pure function, and define the device presets as a level plus the replay length. High equals `DEFAULT_SETTINGS`, so an untouched desktop reads High and changes nothing.

## 1. Inventory

UI tabs: "G&W" = Graphics & Weather (`components/UI/SettingsGraphicsWeatherTab.tsx`), "Perf" = `SettingsPerformanceTab.tsx`, "A&L" = `SettingsAircraftLabelsTab.tsx`. Defaults: `DEFAULT_SETTINGS` (`types/settings.ts`). Preset column is desktop/iPad/phone from `stores/settingsStore.ts:42-101`; "-" means not set. "Reload": "live" or what it takes. Cost "unmeasured" means nothing found says.

| UI name (tab) | key | type, range | default | presets | cost | reload | ruling |
|---|---|---|---|---|---|---|---|
| Graphics Backend (G&W) | global renderingBackend | auto,d3d11,d3d9,gl,vulkan | d3d11 | - | software fallback risk on gl/vulkan | app restart | HOST: shared, restart-bound |
| MSAA Samples main (G&W) | graphics.msaaSamples | 1,2,4,8 | 4 | 4/2/1 | unmeasured | restart (dialog) | QUALITY: GPU cost |
| FXAA (G&W) | graphics.enableFxaa | bool | true | T/T/F | unmeasured | viewer re-creation | QUALITY: GPU cost |
| HDR (G&W) | graphics.enableHdr | bool | false | -/-/F | unmeasured; banding hint | viewer re-creation | QUALITY: phone preset sets it |
| Logarithmic Depth Buffer (G&W) | graphics.enableLogDepth | bool | true | - | unmeasured | viewer re-creation | TASTE: off removes clouds and fog (USER_GUIDE) |
| Ambient Occlusion (HBAO) (G&W) | graphics.enableAmbientOcclusion | bool | false | F/F/F | unmeasured; banding | viewer re-creation | QUALITY: GPU effect |
| Aircraft Outlines On / Main Only / Off (A&L) | graphics.enableAircraftSilhouettes | bool | false | -/F/F | ~20% GPU on high-end (code comment, UI hint) | off to on: viewer re-creation; on to off live | QUALITY: costly |
| Show 3D Buildings (OSM) (G&W) | cesium.show3DBuildings + insetGraphics.buildings | bool, three-way | false | F/F/F | unmeasured | live main | TASTE: settled, user's switch |
| Building Quality (G&W, shown when buildings on) | cesium.buildingQuality | low,medium,high | low | - | SSE 24/16/8, tile cache 0/256/512 MiB (CesiumViewer) | live (tileset reloads) | QUALITY |
| (not yet) full or reduced buildings | cesium.buildingEffects | full,reduced | per TC3D-167 | - | unmeasured | per TC3D-167 | QUALITY |
| Terrain Quality main (G&W) | cesium.terrainQuality | 1..5 | 3 | 3/2/1 | SSE 16/8/4/2/1; 5 "slower" (useTerrainQuality) | live (cache flush) | QUALITY |
| Tile Caching main (G&W select) / In-Memory Tile Cache (Perf slider) | memory.inMemoryTileCacheSize | 50..5000 | 2000 | 2000/500/200 | RAM; effective 10x | live | QUALITY |
| Disk Cache Size (Perf) | memory.diskCacheSizeGB | 0.1..10 | 2 | - | no reader found in renderer or src-tauri | live | TASTE: storage |
| Aircraft Data Radius (Perf) | memory.aircraftDataRadiusNM | 10..500 | 100 | - | unmeasured | live | TASTE: which traffic is seen |
| Replay Buffer Duration (Perf) | memory.maxReplayDurationMinutes | 1..60 | 15 | 15/5/3 | ~160 KB/min at 100 aircraft | live | TASTE: not drawing (decision 8) |
| Max Aircraft Count (Perf) | aircraft.maxAircraftDisplay | 10..1000 | 200 | - | unmeasured | live | TASTE: operational |
| Visibility Range, datablock mode, ground labels, traffic toggles, leader, direction, overlap avoidance, font size (A&L) | aircraft.* and global display.* (inset datablock settings too) | various | various | - | unmeasured | live | TASTE / HOST (display is shared) |
| Orientation emulation and intensity (A&L) | aircraft.orientationEmulation, orientationIntensity | bool; 0.25..1.5 | true; 1.0 | - | unmeasured | live | TASTE |
| Built-in brightness, tint, FSLTL brightness (A&L) | graphics.builtinModelBrightness, builtinModelTintColor, fsltlModelBrightness | 0.5..3; enum; 0.5..3 | 1.7; lightBlue; 1.0 | - | none known | live | TASTE: look |
| Max Framerate main (G&W) | graphics.maxFramerate | 30,60,120,144,0 | 60 | - | caps GPU use and heat | live | TASTE: display (decision 5) |
| Max Framerate insets | insetGraphics.maxFramerate | those or match | match | - | unmeasured | live | TASTE: with main |
| MSAA insets | insetGraphics.msaa | low(2),medium(4),match | low | - | unmeasured | inset re-creation | QUALITY |
| Terrain Quality insets | insetGraphics.terrain | low,medium,match | low | - | SSE 16/12; see finding 2 | inset re-creation | QUALITY |
| Tile Caching insets | insetGraphics.cache | minimal(50),standard(200),match | minimal | - | RAM; see finding 2 | inset re-creation | QUALITY |
| Preload tiles (insets) | insetGraphics.preloadTiles | bool | false | - | "Low-Medium" bandwidth and memory (comment) | inset re-creation | QUALITY |
| Shadows On / Main Only / Off (G&W) | graphics.enableShadows + insetGraphics.shadows | bool, bool | true; false | T/F/F; - | "High" for insets (comment) | live | QUALITY both |
| Outlines in insets | insetGraphics.silhouettes | bool | false | - | "Medium-High" (comment) | inset re-creation | QUALITY |
| Aircraft Shadows Only (G&W) | graphics.aircraftShadowsOnly | bool | true | - | less terrain self-shadow cost | live | QUALITY |
| Shadow Map Size (G&W) | graphics.shadowMapSize | 1024..8192 | 2048 | 2048/1024/1024 | unmeasured | live | QUALITY |
| Shadow distance (G&W) | graphics.shadowMaxDistance | 100..20000 | 10000 | - | unmeasured | live | QUALITY |
| Soft shadows (G&W) | graphics.shadowSoftness | bool | true | - | unmeasured (PCF) | live | QUALITY |
| Darkness, fading, normal offset, depth bias, polygon offset factor and units (G&W) | graphics.shadowDarkness, shadowFadingEnabled, shadowNormalOffset, shadowDepthBias, shadowPolygonOffsetFactor, shadowPolygonOffsetUnits | various | 0.3, false, true, 0.0004, 1.1, 4.0 | - | none known | live | TASTE: tuning |
| Camera Near Plane (G&W) | graphics.cameraNearPlane | 0.1..10 | 0.1 | - | none: effect commented out | no effect | TASTE: dead control |
| Ground atmosphere, moon (G&W) | graphics.enableGroundAtmosphere, showMoon | bool | true, true | - | unmeasured | live | TASTE: look |
| Night darkening, intensity, aircraft night visibility (G&W) | graphics.enableNightDarkening, nightDarkeningIntensity, aircraftNightVisibility | bool; 0..1; 1..3 | false; 0.7; 1.5 | - | unmeasured | live (see TC3D-486) | TASTE: look |
| Time mode, fixed hour, lighting (G&W) | cesium.timeMode, fixedTimeHour, enableLighting | enum, 0..24, bool | real, 12, true | - | unmeasured | live | TASTE |
| Terrain flattening, blend distance (G&W) | cesium.enableTerrainFlattening, terrainBlendDistance | bool; 25..100 | true; 50 | - | unmeasured | live | TASTE: correctness |
| Weather quality (G&W) | weather.stageQuality | low,medium,high | high (device-dependent) | high/medium/low | GPU +1.2-2.7 / +0.9-1.5 / +0.7-0.9 ms on RTX 4090; iPad see TC3D-150 (`docs/plans/canvases/cesium-weather-stage/README.md`) | live | QUALITY |
| Enable Weather Effects, Cesium Fog, Babylon Fog, Show Cloud Layers, Show Precipitation, Show Lightning, Interpolate (G&W) | weather.showWeatherEffects, showCesiumFog, showBabylonFog, showClouds, showPrecipitation, showLightning, enableWeatherInterpolation | bool | all true | - | stage adds at most 1.4 ms median CPU; rain up to 50,000 particles (TC3D-331) | live | TASTE: the weather picture; Babylon fog also hides labels |
| Cloud Opacity, Fog Intensity, Visibility Scale (G&W) | weather.cloudOpacity, fogIntensity, visibilityScale | 0.3..0.8; 0.5..2; 0.5..2 | 0.5; 1; 1 | - | none known | live | TASTE |
| Precipitation Intensity (G&W) | weather.precipitationIntensity | 0.5..2 | 1.0 | - | scales particle count | live | TASTE: TC3D-331 caps by tier |
| Imagery provider and adjustments | global imagery.* | enum, sliders | cesium | - | unmeasured | live | HOST: shared, keys |
| MSFS texture scale | global msfsModels.textureScale | full,2k,1k,512 | 1k | - | disk and texture memory (type comment) | reconversion | HOST |

Not rows: `insetGraphics.enabled` is left over from the v32 migration and has no control; camera, UI and data-source settings draw nothing differently in quality terms. TC3D-12's render resolution (`resolutionScale`) should join as QUALITY when it lands.

## Findings that shape the feature (read, not run)

1. **FXAA, HDR, log depth, AO apply only when the viewer is created** (`hooks/useCesiumViewer.ts:283-286`, effect deps at `:506` are token, isInset, viewportId); no other writer of these scene flags exists in the main view. The outline stage is created only if outlines were on at creation (`useCesiumViewer.ts:293-330`). The UI only warns for MSAA and backend.
2. **Inset terrain and cache settings look overridden.** `useCesiumViewer.ts` sets them at creation, then `useTerrainQuality` (`components/CesiumViewer/CesiumViewer.tsx:294`, no inset guard) and the effect at `:592` set the main view's values. Needs an app check before filing; if true, those two QUALITY rows do nothing until fixed.
3. **Today's presets switch 3D buildings off** on all three devices, against the settled rule; TC3D-167 removes it.
4. **Phone tile cache 200 has no option** in the G&W select (500/1000/2000/4000): TC3D-78. Low makes it visible to more users.
5. **Selective import resets unselected keys**: export keeps only selected keys (`services/ExportImportService.ts:109-137`), and `importSettings` merges each group over defaults (`settingsStore.ts:~405-440`). `insetGraphics` and `buildingQuality` are not in `SettingsTreeBuilder`'s lists, so importing graphics or cesium resets them. The level then shows whatever results.

## 2. Proposed table

| Setting (key) | Low | Medium | High | Ultra |
|---|---|---|---|---|
| graphics.msaaSamples | 1 | 2 | 4 | 8 |
| graphics.enableFxaa | false | true | true | true |
| graphics.enableHdr | false | false + | false + | false |
| graphics.enableAmbientOcclusion | false | false | false | false |
| graphics.enableAircraftSilhouettes | false | false | false + | false |
| graphics.enableShadows | false | false | true | true |
| graphics.shadowMapSize | 1024 | 1024 | 2048 | 4096 |
| graphics.shadowMaxDistance (m) | 10000 + | 10000 + | 10000 + | 10000 |
| graphics.shadowSoftness | true + | true + | true + | true |
| graphics.aircraftShadowsOnly | true + | true + | true + | true |
| graphics.insetGraphics.msaa | match * | low + | low + | medium |
| graphics.insetGraphics.terrain | low + | low + | low + | medium |
| graphics.insetGraphics.cache | minimal + | minimal + | minimal + | standard |
| graphics.insetGraphics.preloadTiles | false + | false + | false + | true |
| graphics.insetGraphics.shadows | false + | false + | false + | true |
| graphics.insetGraphics.silhouettes | false + | false + | false + | false |
| cesium.terrainQuality | 1 | 2 | 3 | 4 |
| cesium.buildingQuality | low + | low + | low + | high |
| cesium.buildingEffects (TC3D-167) | reduced | reduced | full + | full |
| weather.stageQuality | low | medium | high | high |
| memory.inMemoryTileCacheSize | 200 | 500 | 2000 | 4000 |

Low is compared with today's phone preset, Medium with the iPad preset, High with the desktop preset. `*` differs from what that device gets today. `+` today's preset does not set the key and the value equals the default, so a default install sees no change. Ultra has no counterpart today. `buildingEffects` does not exist in the code yet. The one `*` (Low inset MSAA) keeps insets from running 2x over a 1x main view.

Rows that only matter while another is on (shadow size while shadows are off) still count towards the level, so the label stays a pure comparison. The buildings switch, its inset half and every TASTE row are never written.

## 3. How Custom works

**Recommendation: derive.** `matchQualityLevel(settings): 'low'|'medium'|'high'|'ultra'|'custom'` compares exactly the table's keys (insetGraphics keys one by one). Nothing is stored, no settings version bump for it, and no writer needs to know about it. The select shows the level, with "Custom" as a read-only entry.

`applyQualityLevel(level)` writes graphics, cesium, weather and memory. It must deep-merge `insetGraphics`: today's `applyPreset` is a shallow spread, which would replace the whole object and lose `buildings` and `maxFramerate`. `SETTINGS_PRESETS` becomes device to level (desktop high, iPad medium, phone low) plus `maxReplayDurationMinutes`; `defaultWeatherQuality` reads through it.

| Writer | Where | Effect on the derived level |
|---|---|---|
| Tab controls | G&W, Perf, A&L (the only UI callers of the update functions) | a QUALITY key changed by hand reads Custom; changing it back restores the name; TASTE keys never do |
| `SettingsTreeBuilder` | builds export and import trees only; writes nothing | none; its missing keys matter for import (finding 5) |
| Device prompt | `DeviceOptimizationPrompt.tsx`, `applyPreset` | reads Medium or Low; its bullet list and "Keep Desktop Settings" text need updating |
| Migrations | `migrate` (v39 sets weather quality), `migrateOldSettings`, `services/MigrationService.ts` (Electron import) | whatever the values give |
| Import | `importSettings` via `ExportImportService.ts` | whatever the values give; see finding 5; an invalid `stageQuality` reads Custom (TC3D-309) |
| Reset | `resetToDefaults` | desktop: High; iPad or phone remote: desktop graphics with device weather, so Custom unless reset applies the device level (decision 2) |
| Insets | `hooks/useInsetStoreSync.ts:91-96` copies the main window's settings into the inset's store | same values; the inset shows no settings UI. It persists to the same origin's storage, which a derived level does not care about |
| Remote browsers | own localStorage; `settingsStore` is not synced from the host | each device has its own level; only the backend and other global settings are the host's |
| Agent harness | `window.__tc3d.stores.settings` (`hooks/useAgentHarness.ts:46`) | dev only, same as any write |

**What an existing user sees after the update.** No values change. Desktop with untouched quality settings: High. Desktop with outlines on or any other QUALITY key changed: Custom. iPad that applied the prompt and changed nothing: Medium, given TC3D-167 leaves it on reduced buildings. Phone likewise: Low (an iPad mini that took the phone preset also reads Low). iPad or phone that dismissed the prompt: Custom (decision 2). Anyone who switched an iPad preset device to full buildings: Custom.

## 4. Files, tests, overlaps, dispatches

**Files.** New `constants/qualityLevels.ts`, `utils/qualityLevel.ts` (+ test); `stores/settingsStore.ts`; `types/settings.ts` (`QualityLevel`, store interface); `components/UI/SettingsGraphicsWeatherTab.tsx`, `ControlsBar.css`; `components/UI/DeviceOptimizationPrompt.tsx`; `utils/deviceDetection.ts` (comment only); `docs/architecture.md`, `USER_GUIDE.md` ("Device Optimization", "Graphics & Weather Tab"), `CHANGELOG.md`.

**Tests that pin today's presets** (`stores/settingsStore.test.ts`): `SETTINGS_PRESETS weather quality`, `applyPreset`, the `defaultWeatherQuality` device cases, `resetToDefaults`, `settings migration to version 39`. Nothing tests the prompt or the settings tabs. `hooks/useCesiumLighting.test.ts` uses default shadow values only. New tests: High equals defaults on every table key; each level round-trips through apply and match; a TASTE change keeps the name; apply keeps inset buildings and framerate.

**Overlaps.**
- TC3D-167: hard dependency (see DEPENDS ON). Its `buildingEffects` default for existing installs decides what they read.
- TC3D-331: rain and snow tier should follow `weather.stageQuality`, so it needs no new table row; if it adds a sibling key, add it to the table.
- TC3D-350: classification only; with it an iPad mini's prompt offers Medium. No code overlap beyond the test file.
- TC3D-314: tests and persists the device default in the same store and test file; run it before or after, not alongside.
- TC3D-309: splits `migrate` and cleans invalid `stageQuality`; same file.
- Settings drawer (TC3D-76..94): the level becomes a registry entry (a `panel` or select in Scene, TC3D-85); TC3D-88/TC3D-78 removes the duplicate cache control; TC3D-93 makes `SettingsTreeBuilder` read the registry. It lives on a feature branch, so a control added to the old tab now must be ported.
- TC3D-12: `resolutionScale` joins the table.

**Dispatches** (each at most four steps and six files):
1. Table and matching. Files: `constants/qualityLevels.ts`, `utils/qualityLevel.ts`, `utils/qualityLevel.test.ts`, `types/settings.ts`. Steps: types; table; match; tests.
2. Store. Files: `stores/settingsStore.ts`, `stores/settingsStore.test.ts`, `utils/deviceDetection.ts`. Steps: `applyQualityLevel` with deep merge; presets defined from levels; reset per decision 2; tests.
3. UI. Files: `SettingsGraphicsWeatherTab.tsx`, `ControlsBar.css`, `DeviceOptimizationPrompt.tsx`. Steps: Graphics quality select with Custom; restart notice on level change; prompt wording; app check on desktop and an emulated iPad.
4. Docs. Files: `USER_GUIDE.md`, `CHANGELOG.md`, `docs/architecture.md`. Steps: guide; changelog; settings Task Index row and inset drift fix.

Separate items, ahead of 3 if decision 6(a): live FXAA/HDR/AO/outlines (`useCesiumViewer.ts`); verify and fix inset terrain/cache (`CesiumViewer.tsx`); selective import merge (`settingsStore.ts`).

## DEPENDS ON

TC3D-167 (In Progress, worktree `X:/dev/towercab-3d.wt/tc3d-167`) is a hard dependency: it adds `cesium.buildingEffects`, removes `show3DBuildings` from the presets, and edits the same store, types, prompt and tests. Soft: TC3D-309 (splits `migrate`, cleans invalid `stageQuality`, which would otherwise read Custom). Recommended before release: the viewer-creation fix in open decision 6.

## BRANCH

Main, cut after TC3D-167 lands, one feature worktree for dispatches 1-4. Not `feat/settings-drawer`.

## OPEN DECISIONS

1. **Is the level compared or stored?** (changes what the user sees) (a) Recommended: derived by comparing QUALITY keys with each level. Worst case: a later change to the table turns existing users to Custom. (b) Stored level, set to Custom by every writer. Worst case: import, migration or reset misses the mark and the label says High over other values. (c) Stored and re-applied on update. Worst case: an update changes a user's graphics unasked.

2. **What do iPads and phones that never applied the prompt, and reset on them, show?** (changes what the user sees) Fresh or reset installs there get desktop graphics with Medium or Low weather. (a) Recommended: leave values alone and show Custom; reset in a remote browser applies the device's level. Worst case: an untouched install reads Custom. (b) Apply the device level to new installs and reset too. Worst case: a strong iPad starts below what it got before. (c) Leave reset as is as well. Worst case: "Reset to defaults" yields Custom.

3. **Does a level set aircraft outlines and HDR?** (changes what the user sees) (a) Recommended: yes, off at every level, as the iPad and phone presets do. Worst case: picking High or Ultra turns off outlines the user chose, and a desktop user with outlines on reads Custom. (b) Treat both as taste. Worst case: a phone on Low keeps a ~20% outline cost. (c) Outlines taste, HDR quality. Worst case: same outline cost.

4. **How far does Ultra go?** (changes what the user sees) (a) Recommended: the table (MSAA 8x, shadows 4096, terrain 4, buildings high, insets raised). Worst case: a mid-range card picks it and drops frames. (b) Also terrain 5 and terrain self-shadows (aircraftShadowsOnly false). Worst case: shadow banding, high memory, slow loads. (c) Only MSAA 8x and shadows 4096. Worst case: Ultra looks hardly different. All Ultra costs are unmeasured.

5. **Does a level touch max framerate (main and insets)?** (changes what the user sees) (a) Recommended: no, it matches the display and the device's heat. Worst case: "all graphics settings" reads as incomplete. (b) Low 30, others 60. Worst case: a 144 Hz user picking High drops to 60. (c) Low 30, others untouched. Worst case: leaving Low keeps 30.

6. **Settings that only apply at viewer creation (MSAA, FXAA, HDR, AO, outlines off to on, inset settings)?** (changes what the user sees) (a) Recommended: file and fix FXAA, HDR, AO and outlines to apply live, and show one restart notice for MSAA. Worst case: one more dispatch ahead of the feature. (b) Restart notice listing all of them. Worst case: picking a level looks like it did little until restart. (c) Ship as today. Worst case: the label says Low while the picture still pays High costs.

7. **Does Custom remember the hand-made values?** (changes what the user sees) (a) Recommended: no; Custom is a read-only label. Worst case: trying a level loses a tuned setup. (b) Save one Custom set and make it selectable. Worst case: a second home for every QUALITY key that import, migration and reset must learn.

8. **Does a level set the replay buffer length?** (a) Recommended: no; only the device prompt sets it. Worst case: a phone user picking Low keeps 15 minutes of replay in memory. (b) Yes (3/5/15/15). Worst case: shortening a buffer by hand reads Custom, and a level change trims replay history.

## DOC DRIFT

- `docs/architecture.md:395-398` and `:1121-1124` say insets have MSAA 2x, no shadows, no buildings, 50 tiles; these are user settings (`CesiumViewer.tsx:723`, `useCesiumViewer.ts:207-375`). Doc wrong; owner docs/architecture.md.
- `USER_GUIDE.md:733,741` describe the log depth setting as live; code applies it only at viewer creation (`useCesiumViewer.ts:283`). Code or guide; needs the app check.
- The Camera Near Plane control (G&W) has no effect (`CesiumViewer.tsx:~376-407`, effect commented out). Code wrong or the control should go.
- `types/settings.ts:825` describes a disk tile cache size nothing reads (search of renderer and src-tauri for `diskCache`). Code or comment wrong.

## TASK INDEX GAP

Row: "Add or change a setting, or a device preset" → `types/settings.ts` → `stores/settingsStore.ts` (`SETTINGS_PRESETS`, `migrate`, `importSettings`) → `components/UI/SettingsModal.tsx` and its tabs → `services/SettingsTreeBuilder.ts`, `services/ExportImportService.ts` → `hooks/useInsetStoreSync.ts` → `utils/deviceDetection.ts`, `components/UI/DeviceOptimizationPrompt.tsx` → `stores/settingsStore.test.ts`.

## MISSING ENTRY POINT

No `docs/README.md` (so no glossary or docs-owner index).
