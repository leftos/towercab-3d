# Buildings

The OSM buildings: how one is typed from its tags, the lookup or its shape, how its walls are measured, and how the facade shader draws its windows by day and night. What light falls on them is in [sky-and-light.md](sky-and-light.md); which ones an airport's scenery hides is in [scenery-and-cab.md](scenery-and-cab.md). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| Add a facade class, or type a building from new OSM tags or a new lookup source | `utils/buildingStyle.ts` (`FacadeClass`, `CLASS_RULES`) → `utils/facadeShader.ts` (`FACADE_GRAMMARS`, `FACADE_LIGHTS`, `WALL_TONES`, `facadeLook`) → `types/buildingTypes.ts` → `services/BuildingTypeService.ts` → `scripts/shipping/data-generation/build-building-types.py` (`FILTER_EXPRESSIONS`, `OUTLINE_KEYS`, `TYPING_KEYS`, `JOIN_TIERS`), `faa_obstacles.py` and `overture_places.py` beside it → `utils/buildingStyle.test.ts`, `utils/facadeShader.test.ts`, `scripts/shipping/data-generation/test_build_building_types.py` | "OSM Buildings Facades" below, [building-type-lookup.md](../building-type-lookup.md) |
| Change the building shape fallback (hangar, garage, house), the aerodrome fences, or when buildings restyle | `utils/buildingStyle.ts` → `utils/airportBuildingTyping.ts` → `services/AerodromeService.ts` → `utils/buildingBaseLookup.ts` (the drain) → `components/CesiumViewer/CesiumViewer.tsx` → `utils/buildingStyle.test.ts` → `utils/airportBuildingTyping.test.ts` | "OSM Buildings Facades" below; `docs/building-type-lookup.md` |
| Change the lake and river files cut per towered airport from OSM (a hand run; the app draws none of them yet) | `scripts/shipping/data-generation/build-water.py` (its docstring holds the command, options, folders and file format; `BANDS`, `FILTER_EXPRESSIONS`, `LEFT_OUT_WATER`) → `data_common.py` beside it (the planet filter and the extracts, shared with the building lookup) → `scripts/shipping/data-generation/test_build_water.py`, `osm_fixtures.py` beside it | - |
| Change the building floor-line lookup (read-back, skip rules, lookup texture) | `utils/buildingBaseLookup.ts` → `utils/buildingGeometryRead.ts` → `utils/buildingFaces.ts` → `utils/facadeShader.ts` → `components/CesiumViewer/CesiumViewer.tsx` → `utils/buildingBaseLookup.test.ts` → `utils/buildingLookupFakes.test-support.ts` | "OSM Buildings Facades" below |
| Change how wall faces link into runs, or what closed, longest or the run band do to the look | `utils/buildingFaces.ts` → `constants/rendering.ts` → `utils/facadeFit.ts` → `utils/facadeShader.ts` → `utils/buildingFaces.test.ts` → `utils/facadeFit.test.ts` → `utils/facadeShader.test.ts` | "OSM Buildings Facades" below |
| Change how one part of a building is hidden | `utils/buildingPartHiding.ts` → `utils/buildingBaseLookup.ts` (the drain) → `utils/buildingGeometryRead.ts` → `utils/buildingStyle.ts` (`BuildingShow`) → `utils/buildingPartHiding.test.ts` | "Hiding one part of a building" below |
| How many windows are lit, how bright and what colour | `utils/facadeShader.ts` (`FACADE_LIGHTS`) → `utils/facadeFit.ts` (`litShareAt`) → `constants/lighting.ts` → `utils/facadeNight.ts` → `hooks/useBuildingLitHour.ts` → `utils/facadeFit.test.ts` | [osm-facade-art-direction.md](../osm-facade-art-direction.md), "Night"; "OSM Buildings Facades" below |

## OSM Buildings Facades

To change how a building is typed, read `utils/buildingStyle.ts` (`classify`, `storeysAndWall`, the shape rules), `utils/buildingTags.ts`, `utils/buildingBaseLookup.ts` (`getTileFeatureStats`, the drain), `utils/buildingFaces.ts` (the face table), the tileset and airport effects in `CesiumViewer.tsx`, `utils/airportBuildingTyping.ts` (the airport effect's settle logic and `fenceArea`), `services/BuildingTypeService.ts` (the lookup), `services/AerodromeService.ts`, and the tests `utils/buildingStyle.test.ts`, `utils/buildingBaseLookup.test.ts`, `utils/buildingFaces.test.ts`, `utils/airportBuildingTyping.test.ts` and `services/BuildingTypeService.test.ts`; the lookup's data and build are in `scripts/shipping/data-generation/build-building-types.py` and `docs/building-type-lookup.md`; for how windows are fitted to a wall, `utils/facadeFit.ts` and `utils/facadeShader.ts`.

Where the viewport draws all 3D buildings (`buildingsInView`, `utils/buildings3D.ts`), the buildings effect in `CesiumViewer.tsx` creates the OSM Buildings tileset (`createOsmBuildingsAsync`) and sets both `tileset.customShader = createFacadeShader()` and the building style through `applyBuildingStyle(tileset)`. The facades have no on/off setting of their own; they ride the tileset. OSM `building:colour` tints (Cesium's default `cesium#color` style) no longer show.

`useBuildingShadowMode` (`hooks/useBuildingSky.ts`) sets `tileset.shadows`, cast only or off (Building shadows, off in the top-down view), so a change of the setting loads no building again.

`utils/buildingStyle.ts` builds a `Cesium3DTileStyle` whose colour (a `StyleExpression` subclass reading each tag once per feature) packs the building's facade class (from `building`, `amenity`, `aeroway`, `service`, `tower:type` and the other tags in `CLASS_RULES`; red holds the class alone), storeys and a wall-height bucket into the RGB channels, each 228-255 with alpha 1 (near white, so no feature turns translucent). Styled content with no feature evaluates to white. `utils/facadeShader.ts` reads the colour back in the custom shader through `selectedFeatureIdStage()` and decodes it. `applyBuildingStyle` sets the tileset's colour blend to MIX at amount 0, so the packed colour itself is not multiplied into the lit result. The class picks the facade grammar and a wall palette; the hash (`featureHash`, a fraction of the building's latitude and longitude) is not packed but read from the tile's lookup texture (below) and picks one of four palette entries, so neighbours differ. A tile with no lookup yet draws its buildings in colour variant 0.

The same style's `show` hides the buildings and building parts that `setHiddenBuildings` names and the features found for `setHiddenBuildingParts` ("Hiding one part of a building" below), both for the airport's scenery (`hooks/useSceneryModels.ts`).

Lookup hint: `scripts/shipping/data-generation/build-building-types.py` writes `src/renderer/public/building-types/<ICAO>.json` for each towered airport (OSM tag sets keyed `w<id>`/`r<id>`, or `pw<id>`/`pr<id>` for a building part, a hint per building from a grouping-relation outline, a POI node in the footprint, a site area, an FAA Digital Obstacle File row (`faa_obstacles.py`: tanks, silos, hangars, control towers), a confident Overture Maps place in the footprint (`overture_places.py`) or a cargo name; no landuse priors) and `index.json` (`_meta`, the airports, the attribution).

`services/BuildingTypeService.ts` loads the index once (shared by `load` and `loadAttribution`, and a malformed airport or attribution list makes both reject) and the selected airport's file; `setBuildingTypeLookup` hands it to `buildingStyle.ts`. When a feature's own tags classify as GENERIC, `classifyFeature` classifies the lookup's hint tags for its element key (`elementKey`) instead; a part first tries what it has of its own ("Parts and control towers" below). The data is ODbL, with its licence, its README and the Overture places licence texts beside it.

Parts and control towers: a building part is classed first by its own `part#` control tower tags (the tag list of the first `CLASS_RULES` rule), then by the lookup's hint under its part key (`pw<id>` for a way, `pr<id>` for a relation, from `part#elementType` and `part#elementId`), and only then by its inherited, unprefixed tags and its parent's hint.

A part whose own `part#building:part` or `part#building` is `bridge` skips its part-key hint: in a terminal it is a bridge whatever its height tags say, and in any other parent it takes the parent's class. `man_made=tower` alone never makes a control tower, because it marks any mast.

The build script, not the app, types a tower's shaft (`building=tower_shaft` under the part key), because the app cannot see a part's siblings. It takes the untyped part under a tagged cab part, or, in a control tower mapped as a `type=building` relation with no tagged part, every untyped part below the highest top. The committed lookup data gains these entries only when it is next regenerated.

The data scripts' tests need `osmium` and `shapely`, and skip the osmium-tool smoke test when the tool is missing: `uv run --no-project --python 3.12 --with osmium --with shapely python -m unittest discover -s scripts/shipping/data-generation -p "test_*.py" -v`.

Shape fallback: a building whose own tags and lookup hint both leave GENERIC is typed by footprint shape from its tile's stats (`getTileFeatureStats`), by where its point (`cesium#latitude`/`cesium#longitude`) lies against the aerodrome fences. The fence is three-state (`FenceSide`: INSIDE the selected airport's boundary, OUTSIDE every loaded fence, or NEITHER, which is no position or another airport's fence), built by `fenceArea` in `utils/airportBuildingTyping.ts`. `fenceArea` returns null for a selected airport without a loaded boundary, which turns the shape fallback and its per-tile restyle off. The hangar and garage rules fire on INSIDE only. The hangar rule runs first: area at least `SHAPE_HANGAR_MIN_AREA_M2` (1,500 m²), `cesium#estimatedHeight` at most 20 m, storeys of 2 or fewer or untagged (a negative storey count counts as 0), and no tagged `min_height` or `building:min_level` above 0, since a hangar stands on the ground, gives HANGAR. Then area at least 1,000 m² with 4-8 storeys gives GARAGE, the storeys being tagged levels less `building:min_level`, or those counted from a tagged height (`heightStoreys`): round((height less `min_height`) / 3 m), less a `building:min_level` above 0 when no `min_height` is tagged, at least 0. The house rule fires on OUTSIDE only: an untyped `building=yes` that is not a part, with a footprint of `SHAPE_HOUSE_MIN_AREA_M2` to `SHAPE_HOUSE_MAX_AREA_M2` (50-400 m²), at most 2 storeys (tagged levels, else round((height less `min_height`) / 3 m), else `cesium#estimatedHeight` at most 8 m), and none of `name`, `shop`, `office`, `amenity`, `craft`, `tourism`, `leisure`, `healthcare`, `club`, `brand`, `operator`, gives HOUSE. The thresholds are the `SHAPE_*` constants in `buildingStyle.ts`. The class order is therefore own tags, lookup hint, shape, GENERIC; a building part puts what it has of its own ahead of these (above).

A shape-typed hangar or garage is a guess: a fire station inside the fence gets hangar walls (Oakland Fire Station No. 22, KSFO's United Cargo shed). Headless, KSFO had 9 and KOAK 10 buildings typed HANGAR and none GARAGE, nearly all untagged buildings of 1,500 m² or more at the 3 m default height.

The area test is set by `setShapeFallbackArea(area | null)` and the lookup by `setBuildingTypeLookup` in `buildingStyle.ts`; the airport effect in `CesiumViewer.tsx` runs `startAirportBuildingTyping`, which sets both and restyles once when the airport's lookup load settles (a failed load counts as no lookup; a superseded or unmounted effect applies nothing). Each window, main or inset iframe, holds its own area and lookup; only the main window's viewer clears them. It also loads the boundaries beside the lookup with every airport, so a failed load is tried again. An airport change restyles the whole tileset (`makeStyleDirty`), and so do boundaries that arrive after it was applied, when the airport has one: the area, null until then, is made and set first. A building draws generic until its tile's stats exist; `attachBuildingLookup`'s drain then restyles each tile a pass built, through the private `content.applyStyle(tileset.style)` (guarded, one console error per failing tile), while the fallback is on. `attachBuildingLookup` takes a required `restyleWhen` predicate for this (`isShapeFallbackOn`). `tagValueNumber`, `isBuildingPart` and the element keys (`elementKey`, `ownPartKey`) live in the leaf module `utils/buildingTags.ts`, so `buildingBaseLookup.ts` and `buildingPartHiding.ts` do not import `buildingStyle.ts`.

`services/AerodromeService.ts` loads the bundled aerodrome boundaries once (the Tauri resource `resources/aerodromes.json.gz`, or `/api/aerodromes` in a remote browser; a failed load rethrows and the next call retries) and answers `fenceOf(icao)` (the airport's inside test, or null without a loaded boundary) and `containsAny(lon, lat)` (inside any loaded fence). `containsAny` tests only the boundaries listed under the place's one-degree cell, in an index built on the first question after a load. Both check a cached bounding box first, and are inside when the point lies in some polygon's outer ring and in none of that polygon's holes (each hole belongs to its own outer ring, so an island inside another polygon's hole counts as inside).

A feature is a building part when it carries its own `part#elementId` (`isBuildingPart`); a part reads only its own `part#` tags for levels and height, never its parent building's. Height: a tagged `height` (the `part#` forms for a building part) less `min_height` and less a tagged roof; else, for a non-part, `cesium#estimatedHeight` less `min_height`. A building part with no tagged `part#height` has an unknown height (code 0) and uses the grammar's default storey. Tag numbers accept only a whole or decimal number with an optional `m` (one decimal comma allowed); `4;5` and `30 ft` count as absent. A tagged `roof:height` that is negative or at or above the total is ignored, and one leaving less than one 3 m storey is capped. Storeys are `building:levels` less `building:min_level`; the wall height packs in 2 m buckets, saturating at 54 m.

Classes come from `CLASS_RULES` in `buildingStyle.ts`, in priority order; the earlier rule wins when tags name two:

- control towers (`aeroway=tower`/`control_tower`, `building=control_tower`, `service=aircraft_control`, `tower:type=aircraft_control`/`air_traffic_control`/`airport_control`): grey concrete with narrow window strips, a dark catwalk band and a glazed blue-green cab, dark at night;
- tower shafts (`building=tower_shaft`, a lookup hint for the part under a cab): the same concrete and strips with no cab, dark at night;
- bridges (`building=bridge`, ahead of `aeroway=terminal`, and a part tagged `bridge` in a terminal): the terminal look, a skybridge where the wall is under 6 m;
- terminals (`building=terminal`/`transportation`/`train_station`, `aeroway=terminal`): a glass curtain wall, a skybridge only on a part under 6 m standing `RAISED_PART_M` or more above the ground;
- fire stations (`building=fire_station`, `amenity=fire_station`): apparatus doors;
- hotels (`building=hotel`/`motel`, `tourism=hotel`/`motel`): a window per room;
- parking garages (`building=parking`/`staircase`, `amenity=parking`, `parking=multi-storey`): open slab bands with no lit windows;
- hangars (hangar, industrial, manufacture, factory, `aeroway=hangar`): door panels and ribbed cladding with no windows, their panel seams and ribs box-filtered over the pixel footprint;
- warehouses (`building=warehouse`): tilt-up panels and dock doors;
- tanks (`building=storage_tank`/`tank`/`silo`, `man_made=storage_tank`/`silo`), carports (`building=carport`), static caravans (`building=static_caravan`) and canopies (`building=roof`/`canopy`): their own looks;
- domestic garages and sheds (`building=garage`/`garages`/`shed`/`hut`/`service`): a plain wall;
- houses (house, residential, detached, semidetached_house, terrace, bungalow, dormitory, cabin): small punched windows;
- retail (retail, supermarket, kiosk): storefronts;
- offices (office, commercial, hospital, clinic, college, university, mixed_use): continuous window bands;
- schools and civic buildings (`building=school`/`kindergarten`/`civic`/`public`/`government`/`library`/`community_centre`, `amenity=school`/`kindergarten`/`library`/`townhall`/`community_centre`/`courthouse`): the generic window grid and palette, with their own night lit shares;
- everything else, apartments included: the generic window grid.

Each class has its own look in `facadeShader.ts`, drawn on the fitted grid: framed, recessed windows with sills and mullions, glass, grime and contact darkening on grounded parts only (a part standing `RAISED_PART_M` above the building's ground gets none), and a per-building tint jitter (`tintFactor`, a second hash of the lookup hash) on the wall tone.

A roof (a normal within `FACADE_ROOF_COS` of up) gets no facade: it keeps the tiles' diffuse colour times `FACADE_ROOF_SHADE`.

Fire stations draw apparatus doors on their longest run and on an open run facing away from it (`doorRun`, `DOOR_OPPOSITE_COS`, `DOOR_OPPOSITE_SHARE`). House walls blank some whole bays and always keep one (`houseBayBlank`). Wall tones and brick are lightened (`WALL_LIGHTEN`). Static caravans get a day fill (`CARAVAN_DAY_FILL`): Cesium with HDR off applies a tonemap whose toe crushes a shaded white wall, so without the fill a shaded caravan reads grey.

At night each class lights a share of its windows that follows the local hour: `FACADE_LIGHTS` holds the share at each of `LIT_KNOT_HOURS`, and `litShareAt` (`utils/facadeFit.ts`, mirrored by the shader's `facadeLitShare`) runs linearly between them.

The lit windows cluster in `groupBays` along a row, in a warm, neutral and cool mix with some curtained (`windowLit`, `litGlow`), and a window goes dark at once, with no fade.

A distant lit pane glows by its share of the pixel (`paneCover`), boosted by `LIT_DISTANT_BOOST` once under a pixel; the far tint glows by the hour's share and the mean lit colour (`litMeanLinear`), unboosted. Safety lights (garage strips, canopies, hangar and dock lamps, the terminal wall light) ignore the hour; windows and shop signs follow it.

The hour is the `u_localHour` uniform, set by `useBuildingLitHour`: while fixed time is on with an airport selected, the slider's hour, which is sun time; otherwise the airport's civil hour, daylight saving included (`utils/localHour.ts`). Without a time zone or an airport it is the longitude's hour, the camera's longitude when no airport is selected. Insets get the airport's `tz` through `SerializedAirport`.

When tags name two classes, the earlier rule in `CLASS_RULES` wins. Live shader uniforms are `u_fade`, `u_fadeStart`, `u_fadeEnd`, `u_glassMean` and `u_localHour`.

Building detail (`cesium.buildingEffects`, `full` or `reduced`) sets `u_fade` through `useBuildingEffects`. At `reduced`, distant walls fade to the flat tint without windows by day; the fade eases out as night comes on (`facadeNight`), so nights look the same at both.

Night light on the tileset: `useBuildingNightLight` calls `applySceneryLight`, which also gives the sky and reflections of "Environment-Map Lighting" ([sky-and-light.md](sky-and-light.md)), and applies `lightFactors` with `groundShare` (`utils/naturalLight.ts`) through `applySurfaceLight` (`utils/surfaceLight.ts`). A model takes its light from there, never from `scene.light`, which holds the ground's darkness.

The sun's direct light follows the sun's own part of the light on flat ground (`sunShare`), none at and below the horizon or under a full overcast, so it cannot light walls through the earth, and takes the ground's colour (`groundTint`). The ambient factor, which can pass 1, makes up the rest of the layer's share.

The facade shader adds light that no factor of CesiumJS reaches, so the hook tells it the light outside (`applyFacadeLight`, `utils/facadeLight.ts`): `u_dayShare`, the ground's share, scales the glass's reflection of the day sky and the day fills of caravans and canopies, and `u_nightOn` is 0 without a sun height, when no window is lit and the reflected sky takes no warm tint.

A scenery model's windows and lamps glow at `SCENERY_WINDOW_GLOW` of what its file holds, the level of the OSM buildings' windows. A light whose green is under `SCENERY_WINDOW_MIN_GREEN` of its red counts as a red lamp and keeps its strength, and so do flashing lamps and cabs.

With Day and night light off, or before the sun elevation is known, every factor is 1, the sky stays the day sky, reflections stay whole and scenery lamps stay dark. Emissive lit windows are not scaled, and no window of an OSM building is lit. `applySurfaceLight` always assigns `lightColor`, even at full light, because flipping it between defined and undefined rebuilds the draw commands of every drawn tile.

Grid and fade constants are `FACADE_*` in `constants/rendering.ts`, lit-window constants `LIT_*` in `utils/facadeFit.ts` and the per-class shares `FACADE_LIGHTS` in `utils/facadeShader.ts`.

The ground-hemisphere lighting is `utils/environmentMap.ts` with `constants/lighting.ts` ("Environment-Map Lighting" in [sky-and-light.md](sky-and-light.md)). Tests: `utils/buildingStyle.test.ts`, `utils/buildingTags.test.ts`, `utils/facadeShader.test.ts`, `utils/buildingBaseLookup.test.ts`, `utils/buildingPartHiding.test.ts`, `utils/environmentMap.test.ts`. Design and options: `docs/plans/osm-buildings.md`; regression captures: `docs/plans/canvases/osm-facades/`.

Floor lines start at each building's own ground. The ion tiles carry no base height, and a tile's model origin can sit on the ellipsoid tens of kilometres away, so `utils/buildingBaseLookup.ts` measures it: when a tile loads (`attachBuildingLookup`, called beside `applyBuildingStyle`), it reads the tile's vertex and index buffers back once (`readTileGeometry` in `utils/buildingGeometryRead.ts`; WebGL2 only; a primitive's vertex count is the largest of its position and feature-id `count`s and its largest index plus one, since a Draco-decoded attribute keeps its glTF accessor's shorter `count`), takes each feature's lowest vertex along local up, and builds a per-tile two-row float lookup texture keyed by feature id (`LOOKUP_ROW_GROUND`, `LOOKUP_ROW_TOP`; the shader reads a row through `glslBuildingLookupRead(id, row)`). Row 0 holds the lowest vertex in model coordinates and the metres from the building's ground to it (a raised part's `min_height`). Row 1 holds an unused first channel (written 0), the hash (`featureHash`, also `TileFeatureStats.hash`), the feature's first face index and its face count in the tile's face table (0, 0 when it has none).

A tile is left without a lookup when any of its primitives cannot be read (among the reasons: an index `count` that does not match its buffer's size, an attribute that would run past its buffer, a runtime node with no primitive list) or when its primitives are drawn in different model frames. A tile with no primitives, as the tileset's empty root tile has none, is skipped without a log line. A tile is also left without one when its Cesium model lacks a private field the read uses ("Footguns" below). Vertices and triangles that are not finite are left out of the measurements and the face table.

The face table is a second per-tile float texture, built by `utils/buildingFaces.ts`: three RGBA32F texels per face (plane n,d; s0,s1,u0,L; the run's highest h0, the run's lowest h1, the run's first face index, 0), in rows whose width is a multiple of 3. Faces come per feature from its wall triangles, sorted strong first then largest first and grouped into planes within 0.05 m; runs chain faces into walls (below). A building keeps at most 256 faces (whole runs, longest first) and a tile 65,536 (features in id order). A face stops at the lower of its two end tops (`Face.endTop`, `capAtEnds`), so a gable end holds no rows above its eave. The tiles extrude walls along the ellipsoid normal while a feature's up is geocentric, so wall edges lean about 0.19 degrees from up in the Bay Area; a tolerance for a wall's top grows with height by `FACE_LEAN_SLOPE` (`endTops`), and tall leaning walls keep their full height. Runs link faces by their foot ends (`Face.foot0`, `foot1`): `footEnds` takes the lean out of every vertex, so the link limit is the same at any height. `TileFeatureStats` carries `up`, `north`, `lean`, `faceFirst` and `faceCount` for them.

A run chains faces end to end (`linkFaces`) across turns of at most `RUN_TURN_DEG`, smallest turn first. A link whose faces' tops differ by more than `FACE_TOP_JUMP_M` is kept only where one side's run is narrower than `RUN_STEP_MIN_M`, or the higher side's is narrower than `RUN_STEP_HIGH_MIN_M` (`rejoinStepped`). A rejoined run keeps one row band for all its faces, so its rows stay under the lowest of their tops.

A chain still open may close into a loop through turns up to `RUN_CLOSE_TURN_DEG` between faces whose tops do not differ that much (`closeLoops`, `keepsLoop`): at most `RUN_CLOSE_SHARE_MAX` of its joints that wide, no face over `RUN_CLOSE_FACE_SHARE_MAX` of its length, and the building within the face cap. With two or more wide joints, each run joined also keeps nearly its window band (`RUN_CLOSE_BOTTOM_M`, `RUN_CLOSE_TOP_M`) and stays on its side of `TOWER_STRIP_MIN_M`.

So a round control tower closes into one loop and draws the four window strips of a closed run (`facadeTowerStrips`), not one.

A custom shader has no per-tile uniform, so `installBuildingLookupStage()` wraps Cesium's private `BatchTexturePipelineStage.process`, which adds the `tc3d_buildingLookup` sampler and the `TC3D_BUILDING_LOOKUP` define to each tile's fragment shader and binds that tile's texture. The shader reads it only for a feature id inside the texture's width; any other id keeps the no-lookup defaults.

The same stage binds the face table as the fragment sampler `tc3d_buildingFaces` (WebGL2; a tile with no table gets a shared 3 by 1 zero texture); the facade shader reads it (below).

Builds run in `scene.postRender` under a per-frame budget (`BUILDING_LOOKUP_BUILD_BUDGET_MS`, 4 ms), and a tile builds across frames in steps: read-back, collect wall triangles (1,000 source triangles per step), group them into planes, link runs and caps, publish.

A grouping step sorts and groups wall triangles building by building, up to 1,000 triangles or at most 16,000 plane tests; a building over 1,000 is sorted in a step of its own, and a triangle's scan carries on in the next step. Linking finds the faces that may follow a face through a grid of face starts. A linking step ends after the building that passes 1,000 units of work (wall triangles read, faces linked, candidate pairs examined, and the links and faces looked at to rejoin stepped runs and close loops).

The budget is checked before every step, on the clock passed to `attachBuildingLookup` as its required fifth argument `now` (`CesiumViewer.tsx` passes `() => performance.now()`), and a tile's stats and textures appear only on its publishing render. The building lookup's build budget runs on that clock; tests pass a fixed or hand-advanced clock, never a `performance.now` spy. Textures are released as tiles unload.

A tile whose lookup is not built yet, or is skipped (too many features for the texture limit, unreadable geometry, a missing private model field, mixed model frames, no primitives, a build error, WebGL1), binds a 1 by 2 texture of `emptyLookupTexels()`, made by the same texture factory as built tiles (ground offset -1, hash 0, face range 0) and shows the flat far tint with no floor lines, in colour variant 0. Base, roof and footprint area stay on the CPU, through `getTileFeatureStats`.

Window fitting: the shader matches each wall fragment to its face in the building's slice of the face table (`facadeFace`: the stored face normal gives the along-wall coordinate, the first match wins, the loop is bounded by the 256-face cap) and fits whole windows to the face's run (`facadeFit`). A wall fragment that matches no face, or a tile whose table has no faces, draws plain wall: no windows, slab lines or hangar seams. Across the run, bays n = max(1, round(span / class bay)), with a `FACADE_PIER_M` (0.6 m) pier at each end of an open run and none on a closed loop (periodic), so windows cross the creases inside a run. Rows are fixed first from the wall height (the run's lowest face top less its highest face bottom; `fittedRows`): from the packed level count when the class uses levels, at least ceil(wall / 6 m) and at most the rows that fit at 2.4 m between two thinnest bands (`STOREY_MAX_M`, `STOREY_MIN_M`, `BAND_MIN_M`), at least 1. Then the base band (`FACADE_BASE_BAND_M`, 0.4 m) and parapet (`FACADE_PARAPET_M`, 0.8 m) shrink in proportion, each to no less than `BAND_MIN_M`, before a row is dropped (`fittedBands`), so a short wall keeps a row; a wall under `WALL_MIN_M` draws no openings. Every floor and round takes `FIT_EPS_M` so float32 fits the same rows as doubles. Each run fits on its own, so rows do not continue across stacked building parts. Slab lines and hangar seams follow the fitted grid and draw only inside it. The lit and glass pattern hashes the cell and the run's identity (its first face index), so walls do not repeat each other's pattern. `utils/facadeFit.ts` holds the TypeScript twins (`matchFace`, `fitOpening`, `windowHashes`) that the shader's GLSL mirrors line for line; `utils/facadeFit.test.ts` runs them and `utils/facadeShader.test.ts` pins the GLSL bodies.

The window picks clamp the row at 0 (`pickId`, `cellSeeds`, `groupSeed`), so a lit entry door's foot in the base band takes the ground row's light.

Console lines from `[buildingBaseLookup]`: `a building tile has unreadable primitives (...)` and `a building tile's primitives use different frames` (each once per tileset), `a tile has N features, more than the texture limit`, `a building tile's Cesium model is missing private field <field> (Cesium <version>)` (once per tileset), `WebGL1 cannot read buffers back`. Each ends `show no floor lines and get no shape types`: such a tile has no footprint stats, so the shape rules never type its buildings.

A tileset also logs once `a building tile has more wall faces than the face table holds; N of its features keep none, and their walls show no windows`.

A build that throws logs an error naming the tile (`the building lookup or face table build failed for tile <url>; its facades show no floor lines and get no shape types`).

## Hiding one part of a building

An OSM outline that covers several buildings can be drawn as several features with one id and equal tags, so only the geometry tells them apart. `utils/buildingPartHiding.ts` takes each wanted part as a building key and a place (`setHiddenBuildingParts`). It names every feature of that key, its own `part#` key included, whose upward faces hold the place, followed along the ellipsoid normal. `BuildingShow` hides those features (`isInHiddenPart`).

The building lookup finds them, since it reads the geometry: in each tile as its build starts, and, when the list of parts changes, again in the tiles read before, within the same per-frame budget. A tile is read again only when it holds a feature of a wanted building. While parts are wanted, the drain restyles the tiles it built or found a part in, whether or not the shape fallback is on.

A tile not read yet, or left without a lookup, shows the building whole. Console lines: `[buildingPartHiding] the place <lat>, <lon> lies in no part of the OSM building <id>`, once per part, after a pass leaves no tile waiting; `[buildingBaseLookup] looking for building parts to hide failed for tile <url>`.

## Contracts

### Hook steps

Where each step stands in the order is in the [index](../architecture.md), "Hook Call Order".

#### Then: useBuildingNightLight

useBuildingNightLight(viewer, buildingsTileset, outsideLight)

- Lights the OSM Buildings tileset as scenery models are lit, again whenever CesiumJS rebuilds its environment map (see "OSM Buildings Facades")

#### Then: useBuildingLitHour

useBuildingLitHour(viewer, buildingsTileset, { airport, fixedHour })

- Sets the facade shader's local hour, which decides how many windows are lit (see "OSM Buildings Facades")

#### Then: useBuildingEffects

useBuildingEffects(buildingsTileset, buildingEffects)

- Sets the facade shader's distance fade from the building detail setting (see "OSM Buildings Facades")

## Footguns

- The lookup depends on private Cesium names (`BatchTexturePipelineStage.process`, `ShaderDestination`, `Texture`, `Sampler`, the tile content's `_model`, the model's `_sceneGraph._runtimeNodes`, a runtime primitive's `drawCommand` and the GPU buffer fields). The bind side is checked at startup: `installBuildingLookupStage()` throws, naming the Cesium version, when a name is missing. On the read side, a missing `_model`, `_sceneGraph`, `_runtimeNodes` or `drawCommand` logs the field and the Cesium version once per tileset and drops the tile; the GPU buffer fields are not checked by name, so a Cesium upgrade that renames one shows no floor lines, with at most the warnings above. Hiding building parts rests on the same read, and its restyle on the private `content.applyStyle`. Re-check `utils/buildingBaseLookup.ts` and `utils/buildingGeometryRead.ts` on every Cesium upgrade.

## Tests

- The `*.test.ts` files beside `utils/` and `services/`, named in the first paragraph of "OSM Buildings Facades".
- `scripts/shipping/data-generation/test_*.py`: the data-generation scripts, the lookup's build and the water files among them.
