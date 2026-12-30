PROTOCOL: 1 overlay: none at docs/agents/explore.md, read CLAUDE.md; 2 README: none, docs/README.md does not exist; 3 Task Index: done (rows "How the scene is lit at night", "Change how clouds are lit", "What time the scene shows", "The light and shadow inside a scenery tower cab", sections "Hook Call Order" and "Environment-Map Lighting"); 4 design docs: done (grep of docs/plans, Linear issues and comments); 5 source: done (main checkout, CesiumJS engine 26.4.0 / cesium 1.146.0, tc3d-806 diff); 6 searched the tree for sun/night/atmosphere consumers no row lists.

# TC3D-185: how each layer gets its light today

Everything here is read from code. Nothing was run or measured in the app. S = X:/dev/towercab-3d/src/renderer/. E = X:/dev/towercab-3d/node_modules/.pnpm/@cesium+engine@26.4.0/node_modules/@cesium/engine/Source/.

## The findings that matter most

1. **Globe Lighting does not darken the ground at tower height.** The terrain is Cesium.Terrain.fromWorldTerrain() with no vertex normals (S hooks/useCesiumViewer.ts:210), so the ground takes ENABLE_DAYNIGHT_SHADING, whose sun term is mixed out by camera distance from the Earth's centre: fade is 0 until about 1.0e7 m (E Shaders/GlobeFS.glsl:377-437, Scene/Globe.js:264). What is left is imagery x czm_lightColor, which is white at every hour (Renderer/UniformState.js:1532-1552). So with Night-Time Darkening off (the default) the ground is at day brightness all night.
2. **The night curve gets brighter again after nautical dusk.** At the default intensity 0.7 the floor is 0.405, above NIGHT_BRIGHTNESS_TWILIGHT 0.3, so nightBrightness is 0.30 at -12 deg and 0.41 at -18 deg (S utils/nightBrightness.ts:53,66-70; constants/lighting.ts:44-54). This reaches ground, building ambient and cab. No test catches it.
3. **Model fog and the sky light on models are noon at every hour.** scene.atmosphere.dynamicLighting is left NONE, so the environment map and the fog on aircraft, cab, scenery and OSM buildings are lit from straight overhead (E Scene/Atmosphere.js:124, Shaders/Model/AtmosphereStageFS.glsl:48-50, Scene/DynamicEnvironmentMapManager.js:876-884). The globe's own fog is darkened by clamp(sin(sun), 0.03, 1) (GlobeFS.glsl:524-526), so ground and objects fog differently. scenery models and cab replace the sky light themselves; aircraft and OSM do not.
4. **Aircraft get half the direct light of everything else by day, and it never goes out at night.** useAircraftModels writes model.lightColor = (1,1,1), or up to 1.5 after sunset (S hooks/useAircraftModels.ts:305-314,558-563), over a scene light of intensity 2 (E Scene/SunLight.js:27). No horizon cut as surfaceLight has, so a set sun can light them from below.
5. **An imagery switch drops night darkening** until the value next moves by more than 0.001: imagerySwitch writes the provider's brightness on the new layer (S utils/imagerySwitch.ts:57) while useCesiumNightDarkening compares against its own last value (hooks/useCesiumNightDarkening.ts:93-96). At a constant night value it stays day bright.
6. Five different curves over five different spans: imagery (0 to -18 deg), lit windows (+2.9 to -6.9), direct sun on buildings (+2.9 to 0), weather (+5.7 to -11.5), cloud colours (+20 to -12).

## The pictures

6-sunset-step.jpg and 6-low-sun-klax.jpg are shadow comparisons: ON/OFF there is shadows, not night darkening. The dark patches in ON are building shadows; after sunset the shadow map switches off (S hooks/useCesiumLighting.ts:110) and the ON ground jumps to full brightness. The bright ground under an olive, starry sky in all OFF panels is finding 1 plus the sky below. The OSM walls and windows are already in night mode while the ground is not. The olive hue is not explained by code read here (single scattering without ozone is the likely cause: inference).

## Layer table

"Sun (hook)" = useSunElevation: sun from Cesium's clock at the CAMERA position, recomputed every 30 s, on a clock jump over 60 s or a camera jump (S hooks/useSunElevation.ts:107-131), applied from the page thread on React effects. "Sun (shader)" = czm_sunDirectionWC, per frame on the GPU.

| Layer | File, symbol | Driver | Curve and breakpoints | Colours | Settings | Where |
|---|---|---|---|---|---|---|
| Sky | Cesium SkyAtmosphere, untouched by the app (only ModelPreviewModal hides it) | Sun (shader): globe.enableLighting and dynamicAtmosphereLighting give SCENE_LIGHT = sun (E Scene/DynamicAtmosphereLightingType.js:43-53, Scene.js:3743-3749) | Physical single scattering; lightIntensity 50, Rayleigh (5.5,13,28.4)e-6, Mie 21e-6, heights 10 km / 3.2 km, g 0.9; PBR neutral tone map | computed | Globe Lighting (off: lit as noon everywhere), HDR | GPU per vertex per frame |
| Stars | Cesium skyBox; S components/CesiumViewer/CesiumViewer.tsx:383-400 | none: constant brightness | hidden only under coverage >= 0.95; otherwise show through wherever sky alpha is low (E Shaders/SkyAtmosphereFS.glsl:55) | texture | none | GPU |
| Sun disc, moon | Cesium Sun, Moon; same effect | astronomy | hidden under OVC; moon lit by the sun | - | Show Moon | GPU |
| Scene light | scene.light = SunLight, never set by the app (read by S utils/surfaceLight.ts:24, sceneryLight.ts:336) | sun direction | white, intensity 2 at every height | white | none | - |
| Ground imagery | S hooks/useCesiumNightDarkening.ts, utils/nightBrightness.ts nightBrightness, calculateTargetGamma; base layer 0 only | Sun (hook) | off: 1 always. On: smoothstep 1 (>=0) to 0.6 (-6) to 0.3 (-12) to floor 0.15+(1-i)x0.85 (-18). Gamma 1 to 1.15 (-3) to 1 (-6) | grey scale only, no warming | Night-Time Darkening (default OFF, needs Globe Lighting), Darkening Intensity 0.7 | page writes layer uniform; GPU draws |
| Terrain / globe lighting | S hooks/useCesiumLighting.ts:117-120; E GlobeFS.glsl:431-437 | Sun (shader) | no effect at tower height (finding 1) | white | Globe Lighting (on) | GPU |
| Ground atmosphere and globe fog | globe.showGroundAtmosphere; S hooks/useCesiumWeather.ts (scene.fog) | Sun (shader) | the far-view blend is mixed out near the ground (fade 0), so the setting likely changes nothing at tower height (inference from GlobeFS.glsl:519-564). Fog colour x clamp(sin sun,0.03,1) | atmosphere colour | Ground Atmosphere, Cesium fog, weather effects | GPU |
| OSM buildings, direct | S utils/nightBrightness.ts surfaceLight, hooks/useBuildingNightLight.ts | Sun (hook) | smoothstep on sin: 0 at 0 deg, 1 at +2.87 deg | white | Globe Lighting | page sets tileset.lightColor |
| OSM buildings, ambient | same | Sun (hook) | 1, or nightBrightness when darkening on | environment map: day blue sky, grey ground #6E6E6E (utils/environmentMap.ts) | Darkening, intensity | same |
| OSM lit windows and facade night | S utils/facadeShader.ts:1430-1433 facadeNight; 1694-1767 | Sun (shader), per fragment up | smoothstep on sin +0.05 to -0.12 (+2.9 to -6.9 deg); glass reflection swaps to #0E1219; low-sun warm glass below 8 deg (#E3B48C, :1581-1582) | LIT warm/cool mix | none; share of lit windows by local hour (hooks/useBuildingLitHour.ts) | GPU per frame |
| Scenery models | S utils/sceneryLight.ts applySceneryLight, SceneryShaders; hooks/useSceneryModels.ts:506-515 | Sun (hook) | surfaceLight, plus glow = facadeNightAt: emissive 0 to 1, sky blends to grey night sky (0.158 side, 0.2 above), reflections 1 to 0.1 | day sky greyed 50% + bounce 0.06 | Globe Lighting, Darkening | page (uniforms, harmonics) |
| Tower cab | sceneryLight.ts:372-393 applyCabLight | Sun (hook) | direct = nightBrightness x horizon fade; ambient = cabAmbient(factor) (keeps up to 1.75x factor); sky gain by day over 0 to 10 deg; emissive always on unless flashing | sky with bounce 0.17 | Darkening, intensity | page |
| Aircraft | S hooks/useAircraftModels.ts:305-314,558-563 | Sun (hook) | lightColor 1 at 0 deg rising linearly to aircraftNightVisibility 1.5 at -18; only with darkening on and 3D view; ambient untouched (day sky) | white | Darkening, Aircraft Night Visibility. Not gated on Globe Lighting, unlike the imagery | page per frame |
| Labels, datablocks | S utils/datablockDraw.ts, hooks/useCesiumLabels.ts | none | constant | fixed | label settings | 2D canvas |
| Silhouettes | S utils/silhouetteStage.ts | none | constant | fixed | outlines | GPU |
| Clouds | S hooks/weather/cloudStage.glsl.ts daylight :88, cloudLight :516; utils/cloudLight.ts; constants/weather.ts:576-584 CLOUD_LIGHT_COLORS | brightness: Sun (shader), anchor up; colour: same uniform read on the page per frame (useCesiumWeatherStages.ts:503-517) | x (0.08+0.92 x smoothstep(sin,-0.2,0.1)): -11.5 to +5.7 deg. Colour rows -12,-6,-3,0,4,10,20 deg | sun 1.12,0.87,0.63 at 0; sky about 0.6,0.63,0.69; low-sun scattering fade sin 0 to -0.1 | weather effects, clouds, quality | GPU, colour lookup on page |
| Fog, mist, haze, smoke | cloudStage.glsl.ts fogColor :98-105; constants/weather.ts:639-647 | Sun (shader) | tint x (0.08+0.92 x daylight); glow (1,0.72,0.42) x 0.15, in from -6.9 to 0 deg, out 3.4 to 20.5 deg | per-obscuration tint | visibility scale, fog intensity | GPU |
| Rain, snow | S hooks/useCesiumPrecipitation.ts:267-270,612-615 | Sun (shader uniform read on page), same daylight curve | rain x (0.3+0.7 day), snow x (0.4+0.6 day); additive as day falls (:664) | (0.8,0.84,0.9), (0.96,0.97,1) | precipitation | level on page per frame, GPU draws |
| Cab glass drops | hooks/weather/cabGlass.glsl.ts:200-206 | the picture itself | glint sampled from top of the frame, so follows the drawn sky | - | glass droplets | GPU |
| Wet ground | cloudStage.glsl.ts:1129-1152 wetGround | daylight() | darkening x (0.5 to 1); sheen = fogColor (not the sky); mirrors the on-screen picture | fog colour | weather effects | GPU |
| Lightning | cloudStage.glsl.ts:452, 1187-1199 | daylight() | surface gain 2.2 night to 0.5 day; cloud glow 1 to 0.55 | (0.8,0.87,1) | lightning | GPU |
| Sun shadows | S hooks/useCesiumLighting.ts:110 | Sun (hook) | main: on at >=0, off below (a step). tc3d-806 (uncommitted): darkness x clamp(elevation/3) (utils/shadowDarkness.ts sunShadowStrength) | - | shadow settings | page |

## Curves together

Sun height in degrees. OFF = Night-Time Darkening off (default), ON = on at 0.7. 1 = day value. Factors are each layer's multiplier, not screen luminance. Computed from the formulas.

| Layer | 10 | 5 | 2 | 0 | -2 | -4 | -6 | -9 | -12 | -18 |
|---|---|---|---|---|---|---|---|---|---|---|
| Ground imagery, OFF | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| Ground imagery, ON | 1 | 1 | 1 | 1 | .90 | .70 | .60 | .45 | .30 | .41 |
| Imagery gamma, ON | 1 | 1 | 1 | 1 | 1.08 | 1.08 | 1 | 1 | 1 | 1 |
| Globe fog colour factor (both) | .17 | .09 | .03 | .03 | .03 | .03 | .03 | .03 | .03 | .03 |
| OSM and scenery direct (both) | 1 | 1 | .78 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| OSM and scenery ambient, OFF | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| OSM and scenery ambient, ON | 1 | 1 | 1 | 1 | .90 | .70 | .60 | .45 | .30 | .41 |
| Lit windows, scenery glow (both) | 0 | 0 | .02 | .21 | .50 | .79 | .98 | 1 | 1 | 1 |
| Cab ambient, OFF | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| Cab ambient, ON | 1 | 1 | 1 | 1 | .92 | .83 | .80 | .74 | .53 | .71 |
| Aircraft direct (of scene's 1), OFF | .5 | .5 | .5 | .5 | .5 | .5 | .5 | .5 | .5 | .5 |
| Aircraft direct (of scene's 1), ON | .5 | .5 | .5 | .5 | .53 | .56 | .58 | .63 | .67 | .75 |
| Clouds, fog, stage haze (both) | 1 | 1 | .89 | .76 | .61 | .45 | .30 | .13 | .08 | .08 |
| Rain (both) | 1 | 1 | .92 | .82 | .70 | .58 | .47 | .34 | .30 | .30 |
| Shadow strength, main | 1 | 1 | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 0 |
| Shadow strength, tc3d-806 | 1 | 1 | .67 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Stars, tower-view sky | constant texture; visibility set by the sky's own alpha (not computed) | | | | | | | | | |

Where they part: OFF, from +2 deg down the sky, clouds and walls darken while ground, ambient and aircraft do not. ON, at 0 deg the ground is still 1.0 while clouds are .76 and windows are lit; at -9 ground .45 against clouds .13; from -12 to -18 ground, buildings and cab brighten.

## Night-Time Darkening: why off by default

cde39218 (2025-12-27) added it ON at 70%. 281f2b02 (2025-12-27, "Change default settings for shadows and night darkening") turned it off with the shadow defaults, and added the v24-to-v25 migration that forces it off for existing users (S stores/settingsStore.ts:576-587). The commit message states no reason; no doc found states one. It was bundled with a performance change for shadows. Default today: S types/settings.ts:2036. TC3D-59 (E3-d) says: on by default with a settings migration once E3 lands.

## What CesiumJS 1.146 offers

- SkyAtmosphere (E Scene/SkyAtmosphere.js:62-156): atmosphereLightIntensity 50, Rayleigh and Mie coefficients, scale heights, anisotropy, hue/saturation/brightness shift, perFragmentAtmosphere false (on when there is no globe). Single scattering, Rayleigh + Mie, no ozone, no multiple scattering (Shaders/AtmosphereCommon.glsl).
- Steps: max 16 primary and 4 light, but inside the atmosphere (our case) 16-12 = 4 primary and 4-2 = 2 light (AtmosphereCommon.glsl:73-74).
- Globe has its own copy of the parameters (atmosphereLightIntensity 10, atmosphereHue/Saturation/BrightnessShift), lambertDiffuseMultiplier, vertexShadowDarkness, lightingFadeOut/InDistance and nightFadeOut/InDistance (lowering these brings day/night shading to tower range; E3-a), dynamicAtmosphereLighting (true), ...FromSun (false).
- scene.atmosphere (Scene/Atmosphere.js): a third copy, intensity 10, dynamicLighting NONE / SCENE_LIGHT / SUNLIGHT; drives model and tileset fog and environment maps. SUNLIGHT also makes env maps rebuild on clock change (maximumSecondsDifference 1 h).
- scene.light: any DirectionalLight or SunLight with color and intensity; lightColor is normalised to max 1 for LDR consumers (the globe), lightColorHdr keeps intensity. Dimming intensity below 1 darkens the globe; above 1 does not change it.
- HDR: scene.highDynamicRange (app default off, setting enableHdr); tonemapper PBR_NEUTRAL, postProcessStages.exposure 1; auto exposure disabled. With HDR off, sky, globe fog and models tone map in their own shaders; imagery is not tone mapped.
- Per model: DynamicEnvironmentMapManager atmosphereScatteringIntensity 2, brightness, saturation, groundColor.

## What the app patches

utils/cesiumToneMapping.ts replaces one line of czm_pbrNeutralTonemapping in ShaderSource._czmBuiltinsAndUniforms, before the first viewer (pinned by tests/cesiumFogColour.test.ts). utils/cabShadow.ts wraps ShadowMapShader.createShadowReceiveFragmentShader. The building lookup wraps BatchTexturePipelineStage.process. Cesium sits in pnpm, with no patchedDependencies found in package.json.

## Where a custom sky could be drawn

1. Own post-process stage over pixels at sky distance, added before the weather composite so clouds, lightning glow and the wet mirror sit on it. It cannot reuse the weather stage (disabled with nothing to draw). It paints over stars, sun disc and moon unless it blends by sky alpha or draws them itself. Ground fog, model fog and env maps keep Cesium's colours.
2. Change SkyAtmosphere's shader. AtmosphereCommon / SkyAtmosphereFS are module imports of SkyAtmosphere.js, not the built-in table, so the tone-mapping method does not reach them; it needs a ShaderProgram wrap or a bundler/pnpm patch. The built-ins czm_computeScattering / czm_computeGroundAtmosphereScattering ARE in the table (CzmBuiltins.js), but they serve model fog and the env map only, so sky and globe (AtmosphereCommon) would part from them.
3. Own sky primitive with scene.skyAtmosphere.show = false: a DrawCommand in the environment pass (private renderer, as precipitation already uses). Keeps draw order stars, sky, scene. Same fog/env-map caveat.
4. Cheapest: parameters only (brightness/saturation/hue shift, coefficients including an absorption-like tweak, perFragmentAtmosphere). No ozone term exists to set.

Which stages read the sky's colour: none samples it as a light input. The weather composite blends over colorTexture (sky included) and its wet mirror reflects on-screen sky (cloudStage.glsl.ts:1147-1150); cabGlass samples the frame's top row for its glint and refracts the picture. Clouds use CLOUD_LIGHT_COLORS, fog and sheen use fixed tints: none follows the drawn sky. A new sky therefore needs cloud rows and fog tints derived from the same source.

## Consumer inventory

useSunElevation: 1 non-test call, CesiumViewer.tsx:345. Its value goes to 5 consumers: useCesiumLighting (:354, shadows on/off), useCesiumNightDarkening (:371, imagery), useAircraftModels (:451, night boost), useSceneryModels (:537, light, glow, cab; also the dev harness scenery state), useBuildingNightLight (:764). computeSunElevationDeg: only the hook and useSunElevation.test.ts.
nightBrightness(): 2 non-test call sites: useCesiumNightDarkening.ts:89, and nightBrightness.ts:88 inside cabNightFactor. cabNightFactor is read by surfaceLight (:125: OSM via useBuildingNightLight, scenery via applySceneryLight, cab direct) and by applyCabLight (sceneryLight.ts:388). Count from a grep of src, tests and scripts in this run.
Not on either path (own sun read): facadeNight, weather stage daylight/cloudLightAt, precipitation, Cesium sky/globe.

Time source: CesiumViewer.tsx:657-681. Fixed mode uses mean solar time from the TOWER's longitude; the hook measures at the camera. Insets run CesiumViewer too (InsetApp.tsx:507).

## Open items that overlap

| Item | Verdict | Why |
|---|---|---|
| TC3D-59 Cesium night lighting (E3) | swallowed | it is one lever of the model. Note: its premise "dim scene.light" also dims the globe only below intensity 1, and its lit-globe-at-tower-range needs the fade distances |
| TC3D-58 aircraft shaders (E2) | split: night boost half swallowed; tint and emissive glow left alone | finding 4 has to be settled by the design either way |
| TC3D-71 airport lighting | left alone, needs 185 first | Linear: 185 blocks 71. The design should reserve how lights read against its night level |
| TC3D-509 night sky on cab and aircraft | swallowed | same as finding 3; cab part is partly done by applyCabLight on main, aircraft not |
| TC3D-558 OSM sky map at the Earth's centre | needed first (or done as the first step) | OSM ambient depends on wall bearing today (0.145 N to 0.050 S, the issue's measurement), so any tuned night ambient on buildings would be tuned on a wrong base |
| TC3D-606 wet sheen takes clearing sky | left alone, after 185 | needs a sky colour source; 185 should provide one |
| TC3D-752 overcast wall light | left alone, after 185 | cloud-cover axis, not sun height; same code (sceneryLight.ts), so order them |
| TC3D-751 scenery tone while own sky is missing | left alone | loading race; touches the same writeSky path, so avoid running in parallel |

Related, not asked: TC3D-166 done (lit windows by hour, design builds on it); TC3D-147 cancelled into 185; TC3D-126 named in 185's description; TC3D-626 (stale weather) unrelated to curves.

## Sites the build would touch, in Task Index order

hooks/useSunElevation.ts; utils/nightBrightness.ts; utils/surfaceLight.ts; hooks/useBuildingNightLight.ts; hooks/useCesiumNightDarkening.ts; utils/imagerySwitch.ts; hooks/useAircraftModels.ts; utils/facadeShader.ts; hooks/useCesiumLighting.ts; utils/sceneryLight.ts; utils/environmentMap.ts; hooks/useCesiumViewer.ts; components/CesiumViewer/CesiumViewer.tsx; constants/lighting.ts and weather.ts; hooks/weather/cloudStage.glsl.ts; utils/cloudLight.ts; hooks/useCesiumWeatherStages.ts; hooks/useCesiumPrecipitation.ts; hooks/useViewportGraphics.ts (HDR); settings: types/settings.ts, stores/settingsStore.ts (migration), components/UI/settings/registry/scene.ts, qualityLevels.ts. Docs: docs/architecture.md (rows and "Environment-Map Lighting", "OSM Buildings Facades"), docs/osm-facade-art-direction.md "Night", docs/scenery-art-direction.md (paint ranges), docs/inset-architecture.md, USER_GUIDE.md, CHANGELOG.md.

## DEPENDS ON

- tc3d-806 (worktree X:/dev/towercab-3d.wt/tc3d-806): uncommitted changes to useCesiumLighting.ts, shadowDarkness.ts, constants/lighting.ts, CesiumViewer.tsx, useSceneryModels.ts, settings files, docs/architecture.md. Land it first.
- TC3D-558 before tuning building ambient.
- Owner-agreed target look per twilight stage with reference photos, which TC3D-185's description requires before building.
- TC3D-495 (showcase video) and TC3D-71 wait on this.

## BRANCH

feat/natural-light. Evidence: the model spans at least ground, sky, buildings, models, aircraft and weather, each with its own curve today; landing one layer alone moves it away from the others, which is the complaint. It needs several steps (curve, layers, sky, settings migration). The owner ruled it ships in vNext and the cut waits, so a branch costs no release slot; it must be rebased over tc3d-806 and other lighting work.

## OPEN DECISIONS

1. One curve where: a CPU uniform from one sun source fed to every layer (eased, since the hook steps every 30 s), or the same function in each shader from czm_sunDirectionWC. Also which position (camera or tower).
2. Ground: keep imagery brightness/colour (cheap, base layer only) or lower Globe lighting fade distances / dim scene.light (affects everything, no warming by itself).
3. Darkening as a setting: always on, on by default with a migration, or kept as intensity only. And what Globe Lighting off should mean.
4. Sky: Cesium parameters only, or a custom sky (options above). The olive dusk and stars at sunset cannot be fixed by a brightness curve alone. Cost on iPad is unmeasured.
5. Stars and moon: fade by sun height (skyBox has no brightness control; show is on/off).
6. Night floor: how dark, monotone, and one floor for all layers or per layer (cab keeps more today by design).
7. Fog and env map: set scene.atmosphere.dynamicLighting = SUNLIGHT (rebuild cost unmeasured) or write sky light ourselves as sceneryLight does.
8. Aircraft day light: move to the scene's intensity 2 (changes the day look) or keep.
9. HDR and exposure: in or out of the model (default off, so it cannot be relied on).
10. What is lit at night at an airport (floodlights, apron): in this item or TC3D-71.

## AT-RISK TESTS

- S utils/nightBrightness.test.ts (curve, floor, facadeNight, surfaceLight horizon cut; "matches the imagery darkening curve").
- S hooks/useBuildingNightLight.test.ts.
- S utils/sceneryLight.test.ts; tests/useSceneryModels.test.ts (glow = facadeNightAt, night sky values, cab factors, cabShadow source lines).
- S hooks/weather/cloudStage.glsl.test.ts (daylight sines -0.2/0.1, shadowColor and FOG_GREY text, sun-up smoothstep(-0.1,0.0)).
- S utils/cloudLight.test.ts (7 rows, 0.01 per tenth of a degree).
- S hooks/useCesiumPrecipitation.test.ts (daylight sines).
- S hooks/useCesiumWeatherStages.test.ts (sun, sky, tint uniforms).
- S utils/facadeShader.test.ts (facadeNight call line).
- S hooks/useCesiumLighting.test.ts, utils/shadowDarkness.test.ts (806), hooks/useCesiumViewer.test.ts, useViewportGraphics.test.ts.
- S components/UI/settings/registry/scene.test.ts; tests/stillsCompare.test.ts (night preset: lighting on, darkening on, 0.7); settings store migration tests.
- tests/cesiumFogColour.test.ts; hooks/useSunElevation.test.ts.
- No test found for useCesiumNightDarkening's gamma or the aircraft night boost.

## DOC DRIFT

- S components/UI/settings/registry/scene.ts:396 ("Globe Lighting ... Affects day/night cycle") vs E Shaders/GlobeFS.glsl:377-437: hint is wrong at tower height (read from code, not measured). Owner: the registry text and USER_GUIDE.md.
- USER_GUIDE.md:1076 ("With it on, their ambient light dims as much as the ground does") is true; it omits that past -12 deg both brighten again. The code is what is wrong (nightBrightness floor).
- Otherwise none found: the architecture text on environment maps and horizon fade matches the code.

## TASK INDEX GAP

Widen "How the scene is lit at night (buildings, cab, aircraft, imagery)" in docs/architecture.md to "How day, dusk and night light each layer (sky, ground, buildings, models, aircraft, weather)", adding after the current files: components/CesiumViewer/CesiumViewer.tsx (sky box, sun, moon) -> utils/imagerySwitch.ts -> hooks/weather/cloudStage.glsl.ts (daylight) -> utils/cloudLight.ts -> constants/weather.ts -> hooks/useCesiumPrecipitation.ts -> utils/cesiumToneMapping.ts.

## MISSING ENTRY POINT

No docs/README.md, so no doc index or glossary. docs/architecture.md exists with a Task Index.
