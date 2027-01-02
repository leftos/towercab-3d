# Scenery and the tower cab

Scenery mods: finding and reading them, the official scenery store and its offers, drawing an airport's models and hiding the buildings they replace, and the tower cab with its wizard. The camera that stands in the cab is in [camera-and-viewports.md](camera-and-viewports.md), and the cab's light in [sky-and-light.md](sky-and-light.md). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| The tower cab | `utils/sceneryManifest.ts` (role `cab`) → `services/ModService.ts` (`getScenery`, `usedCab`, `hasDefaultCameraInCab`) → `services/sceneryResolution.ts` (`combineWithCab`) → `hooks/useAirportScenery.ts` → `hooks/useCabInUse.ts` (whether "Back to cab" is offered) → `stores/viewportStore.ts` (`goToCab`) → `hooks/useSceneryModels.ts` → `utils/cabView.ts` (`isInsideCab`, `cabParts`) → `utils/groundedModel.ts` (`addGroundedModel`) → `utils/towerHeight.ts` (`resolveGroundHeight`) → `utils/modelOrientation.ts` (`towerModelMatrix`) → `utils/sceneryLight.ts` (`applyCabLight`) → `utils/naturalLight.ts` (`cabShare`) | "Step 4c" below |
| Move a cab in the app (Reposition) | `components/UI/mods/ModItems.tsx` → `hooks/useTowerPositioningStart.ts` → `stores/towerPositioningStore.ts` → `hooks/useCameraInput.ts` → `hooks/cabWizardPlacement.ts` with `hooks/useSceneryModels.ts` → `components/UI/TowerPositioningOverlay.tsx` → `services/cabPlacementSave.ts` | "Step 4c" below; [MODDING.md](../../MODDING.md#repositioning-a-tower-cab-in-app) |
| Scenery mods (manifest, discovery, registry, default camera, Mods and Scenery screen) | `utils/sceneryManifest.ts` → `types/mod.ts` → `services/ModService.ts` (`getScenery`, `getDefaultCamera`, `subscribe`, `reloadOfficialScenery`) → `services/sceneryResolution.ts` (`resolveScenery`) → `services/sceneryChanges.ts` → `stores/airportStore.ts` (`selectAirport`, `followDefaultCamera`) → `hooks/useAirportScenery.ts` → `src-tauri/src/mods.rs` with `scripts/dev/mods.ts` → `components/UI/ModsModal.tsx` → `components/UI/mods/` → `utils/modsScreen.ts`; the modder's checker: `src-tauri/resources/check_scenery.py` → `scripts/scenery/test_check_scenery.py`, with `tests/fixtures/scenery-manifest-cases.json`, read by its tests and by `tests/sceneryManifest.test.ts` | [MODDING.md](../../MODDING.md) |
| Name a mod that does not load under Errors | `src-tauri/src/mods.rs` → `src-tauri/src/server/mods.rs` → `scripts/dev/mods.ts` → `utils/tauriApi.ts` (`ManifestProblem`) → `utils/manifestProblems.ts` → `services/ModService.ts` (`loadDiscoveredMod`, `modError`) → `utils/modsScreen.ts` (`modErrorEntries`) → `components/UI/mods/ModErrorsPage.tsx`; the modder's checker, `src-tauri/resources/check_scenery.py`, reads manifests on its own | [MODDING.md](../../MODDING.md#important-notes) |
| How a mod model's file becomes a URL | `utils/tauriApi.ts` (`convertToAssetUrlSync`) → `hooks/useSceneryModels.ts` → `services/ModService.ts` → `services/CustomVMRService.ts` → `src-tauri/src/server/mods.rs` → `tests/convertToAssetUrlSync*.test.ts` | [remote-server.md](../remote-server.md) |
| Follow or command an official scenery change | `src-tauri/src/scenery/commands.rs` → `src-tauri/src/lib.rs` → `src-tauri/src/server/presence.rs` (`relay_changes`) → `hooks/usePresenceWebSocket.ts` → `services/sceneryChanges.ts` → `services/ModService.ts` (`reloadOfficialScenery`, `staleOfficialScenery`) → `stores/airportStore.ts` (`followDefaultCamera`) → `stores/viewportStore.ts` (`turnMainViewIfUnmoved`, `clearEyeOffsets`) → `hooks/useCesiumCamera.ts` (`takeOff`, `land`) → `services/SettingsSharedWorkerService.ts` → `hooks/useInsetStoreSync.ts` → `tests/viewportStore.defaultCamera.test.ts` | "Step 4c" below |
| Drawing scenery models, what 3D buildings draws, hiding the buildings they replace, their day and night light, scenery in insets, a scenery model's failure reaching Errors, from an inset too | `utils/buildings3D.ts` → `utils/sceneryManifest.ts` (`replaces`, `replacesParts`, `removes`) with `src-tauri/resources/check_scenery.py` → `services/sceneryResolution.ts` → `hooks/useSceneryModels.ts` → `utils/groundedModel.ts` → `utils/sceneryHiding.ts` → `utils/buildingStyle.ts` (`setHiddenBuildings`) → `utils/buildingPartHiding.ts` → `utils/buildingBaseLookup.ts` (reads the tiles the parts are found in) → `utils/sceneryLight.ts` → `utils/cabView.ts` → `services/ModService.ts` (`getInsetScenery`, `reportSceneryModelError`, `forwardSceneryErrors`, `listSceneryError`) → `hooks/useInsetStoreSync.ts` → `stores/insetSceneryStore.ts` → `hooks/useSharedWorkerConsumer.ts` → `workers/shared-data.worker.ts` → `services/SettingsSharedWorkerService.ts` → `utils/modsScreen.ts` → `components/UI/mods/ModErrorsPage.tsx` → `tests/sceneryOnDemand.test.ts`, `tests/modService.insetErrors.test.ts`, `workers/shared-data.worker.test.ts` | "Step 4c" below; [inset-architecture.md](../inset-architecture.md) |
| Animate or gate part of a scenery model | `utils/sceneryLight.ts` → `hooks/useSceneryModels.ts` → `hooks/useLampFlash.ts` → `utils/lampFlash.ts` → `utils/groundedModel.ts` → `tests/useSceneryModels.test.ts` | "Step 4c" below |
| Add a model role that draws by its own rule | `types/mod.ts` → `services/ModService.ts` → `hooks/useSceneryModels.ts` → `utils/cabView.ts` → `utils/sceneryLight.ts` | "Step 4c" below |
| Official scenery on the host (signed list, downloads, install, cancel, remove, sweep, status, the window's commands, lake and river files) | `src-tauri/src/scenery/mod.rs` → `list.rs` → `store.rs` → `water.rs` → `fetch.rs` → `commands.rs` → `tests.rs` → `water_tests.rs` → `test_support.rs`, all in that folder; for the lake and river files also `src-tauri/src/server/water.rs` → `src-tauri/src/server/mod.rs` → `scripts/dev/devApi.ts` → `tests/devApi.water.test.ts` → `utils/waterShapes.ts` → `scripts/scenery/publish/water.ts`; then `services/SceneryService.ts` → `services/SceneryService.test.ts` | "Official Scenery Store" below |
| Offer or show official scenery in the UI | `services/SceneryService.ts` → `stores/sceneryStore.ts` → `utils/sceneryCards.ts` → `utils/modsScreen.ts` → `hooks/useSceneryPictures.ts` → `components/UI/ModsModal.tsx` → `components/UI/mods/`; the offers: `utils/sceneryOffers.ts` → `hooks/useSceneryOfferGate.ts` → `components/UI/SceneryBanner.tsx` → `components/UI/ScenerySplash.tsx` → `components/UI/AirportSelector.tsx`; tests: `utils/sceneryOffers.test.ts`, `hooks/useSceneryOfferGate.test.ts`, `components/UI/SceneryBanner.test.ts`, `components/UI/ScenerySplash.test.ts`, `components/UI/dialogModalStack.test.ts`, `tests/sceneryStore.test.ts`, `tests/sceneryCards.test.ts`, `tests/sceneryFocus.test.ts`, `tests/modsScreen.test.ts`, `tests/useSceneryPictures.test.ts` | "Official Scenery Store" below |
| Publish official scenery, and the lake and river files with its list | `scripts/scenery/publish.ts` → `scripts/scenery/publish/` → `src-tauri/src/scenery/list.rs` → `tests/publishScenery*.test.ts` | [scenery-publishing.md](../scenery-publishing.md) |
| Run or check a headless Blender job for a scenery model | `scripts/scenery/blender-job.ps1` → `.gate/toolchain.toml` → `scripts/scenery/common/` | [agents/modeller.md](../agents/modeller.md) |
| Move or add official scenery files, or see them in dev | `scenery/{ICAO}/` → `scripts/scenery/{airport}/` with `scripts/scenery/common/manifest.py` → `scripts/scenery/dev-store.ts` → `scripts/dev/mods.ts` → `scripts/dev/devApi.ts` → `src-tauri/src/mods.rs` → `src-tauri/src/scenery/store.rs` | [agents/modeller.md](../agents/modeller.md) |
| Add a tower cab to an airport's official scenery | `docs/modelling/README.md` → `docs/modelling/briefs/koak-cab.md` → `scripts/scenery/koak/cab_cut.py` → `scripts/scenery/koak/cab.py` → `scripts/scenery/common/cab_*.py` → `scripts/scenery/koak/tower.py` → `scripts/scenery/common/manifest.py` → `scripts/scenery/publish/checks.ts` (`cabOf`) → `CREDITS.md` | [modelling/README.md](../modelling/README.md#bringing-in-another-authors-tower-cab) |

## Official Scenery Store

`src-tauri/src/scenery/` is the host's store for official airport scenery, which is published as releases of `leftos/towercab-3d-scenery`, apart from app releases; [scenery-publishing.md](../scenery-publishing.md) says how to publish one. The app sweeps it at start, before a window or an HTTP request can read it, mod discovery lists its installed airports, and the commands in `commands.rs` work on it. The desktop window's Official scenery page uses those commands, all but `scenery_water`.

The same store keeps the [lake and river files](#lakes-and-rivers-on-the-host), which are no part of an airport's scenery.

`SceneryStore` is the root folder and the locks on it, and needs no key. A `Publisher` holds the public key that lists are signed with and a `ScenerySource`; `HttpSource` is the HTTPS client that implements the trait. A refresh, an install, a card and a water file take a `Publisher`. Nothing updates by itself.

**The list** is one file: a `minisign` signature followed by the JSON whose exact bytes it signs. The JSON holds the list's `release`, a counter of publications, and its `airports`, each with a `code`, `name`, `version`, `format`, `files` (`name`, `size`, `sha256`), for its picture a `card` (`size`, `sha256`) and, for an airport with a tower cab, a `cab` (`{}`, or `{author}`).

The JSON may also hold a `water` section, which the publisher writes for the lake and river files ([scenery-publishing.md](../scenery-publishing.md#lakes-and-rivers)). A bad section never refuses the list (`read_section` in `water.rs`).

A section that does not parse, or has release 0 or a format other than `WATER_FORMAT`, counts as none. An airport's entry counts as none when its code, size (at most `MAX_WATER_BYTES`) or checksum is invalid, when it ends past the archive, or when its code was already listed.

The signature is checked before the JSON is parsed, and the saved list is verified again every time it is read; a damaged one counts as none.

An airport's `version` is three numbers of up to four digits without leading zeros (`SceneryVersion` in `version.rs`), compared as numbers. A file is downloaded from `https://github.com/leftos/towercab-3d-scenery/releases/download/{ICAO}-v{version}/{file}`, with no prefix on the file's name.

`0.0.0` is the dev copy, which `scripts/scenery/dev-store.ts` puts in the store by hand: it is valid on disk, refused in a list and older than every listed version.

An airport's `format` says what it takes to draw its files, and this app draws format 1 (`DRAWN_FORMAT`). One with a higher format stays in the list, reported as `needsNewerApp`, and an install of it is refused; its `files` are not read at all, so a newer layout does not cost the app the rest of the list.

A fetch of the list that is not complete after `LIST_TIMEOUT` (30 s) is given up as `unavailable`. A fetched list is refused whole, and the saved one stays, when:
- it is larger than `MAX_LIST_BYTES`, or its signature is missing, legacy, made with another key or does not match the bytes;
- its JSON does not parse, or its release is lower than the saved list's (at an equal release the saved list is kept);
- an airport code is not three or four capitals or digits, or is listed twice, an airport's version is missing, malformed or `0.0.0`, or its format is zero;
- the files of an airport in a format the app draws are not exactly one `manifest.json` and at least one `.glb` named in lower-case letters, digits and hyphens, or a name is listed twice;
- a code or a read file's model name is a Windows device name, its size is zero or above `MAX_FILE_BYTES`, or its checksum is not lower-case hex SHA-256.

**Folders** under the root:

```
list.txt                     the last accepted list, whole, with its signature
files/{ICAO}/{version}/      one version of an airport
cards/{ICAO}-{sha256}.webp   the card picture of a listed airport, installed or not
water/{ICAO}.json.gz         the lakes and rivers around an airport, the last that were fetched
```

The installed version of an airport is the highest version folder that holds a `manifest.json`, so finding it needs no network and no list. A folder whose name is not exactly a version is ignored and left alone. An install fetches the manifest last, as `manifest.json.part`, and renames it once every file has its listed size and SHA-256 and is flushed to disk. A failed install deletes its folder, and an older installed version stays.

Removing an airport deletes its manifests, oldest first, then its folders. The sweep keeps each airport's installed version and deletes other versions, empty airport folders, temporary files and superseded cards. A link or junction in place of a store folder is neither followed nor deleted.

**Cards:** an airport's picture for its card is `card.webp` in its release, a name the list does not give. A `card` that is malformed, larger than `MAX_CARD_BYTES` or without a valid checksum is logged and counts as none, and the list stays valid. It is read whatever the airport's `format`.

**Cab:** the publisher takes `cab` from the manifest's model with role `"cab"`, and `author` from that model (1 to 60 characters once trimmed, on one line). A malformed `cab` is logged by the host and counts as none, and the list stays valid. An unchanged airport keeps its published entry, so it gains a `cab` only with a raised version. The card says "Includes the tower cab", with ", by {author}" when named (`cabNote` in `utils/sceneryCards.ts`).

`scenery_card` answers the path of the picture the saved list names, which `sceneryCard` in `SceneryService.ts` turns into an asset address. When it is not on disk it is fetched into memory, never past its listed size, checked against size and SHA-256, and written through a `.part` file.

Only the sweep at start deletes cards, so a path once answered stays good until the app ends: a refresh deletes none, and removing an airport leaves its card. The sweep deletes `.part` files and the cards the saved list does not name. Without a list it can read and trust it keeps every whole card.

**Locks:** an install takes the one download lock, then its airport's lock; a removal takes its airport's lock alone, so it waits for no other airport's download. The list lock is held from before the list is fetched until it is saved, never together with the others. Each airport's card and each airport's water file have a lock of their own, which only calls for that file wait for. A water call also waits for a running refresh, and lets the list lock go before it takes its own.

Finding the installed version and reading status take none, and neither does the sweep, which runs before anything else can write.

**Cancel:** a cancel is heard while an install waits for its turn and downloads, until just before the manifest is renamed; after that the version is installed. A cancelled install deletes its folder. Removing an airport cancels that airport's install first.

**Status** needs the disk alone, and counts the saved list as none without a key. It holds every airport that is listed or installed (`code`, `name`, `installedVersion`, `listedVersion`, `listedSize`, `updateAvailable`, `needsNewerApp`, `hasCard`, `cab`: `{author}` with `author` null when unnamed, or null without a cab), the queued and running `downloads`, and how `store` and `list` could be read: `ok`, `none` or `unreadable`.

An update is offered, and an install downloads, only when the listed version is higher than the installed one.

**Commands** (`commands.rs`) are `scenery_status`, `scenery_refresh`, `scenery_install` (which also updates), `scenery_cancel`, `scenery_remove`, `scenery_card` and `scenery_water`. A failure reaches the page as `{kind, message}`. A second install of an airport whose install is queued or running is refused as `alreadyDownloading`.

`PUBLIC_KEY` holds the key the lists are signed with; a build without one answers `notAvailable` to refresh, install, card and water.

**Events:** `scenery-changed` (`{code}`) is sent only when an install renamed a manifest or a removal deleted one. `scenery-progress` (`{code, progress, doneBytes, totalBytes}`) is sent every 5 percent of a download and at its end.

`scenery-download-ended` (`{code, error}`) is sent once for every install the host took on, after it has let go of it and before any `scenery-changed` of it. `error` is null when the listed version or a newer one is installed; a download that fails after its cancel ends as `cancelled`. A refused second install sends none.

Whenever `scenery-changed` is sent, browsers on the network are told too, over the presence socket (`docs/remote-sockets.md`, "Presence Tracking").

The commands are the desktop window's alone: no HTTP route runs them, though `GET /api/water/:icao` gives browsers what `scenery_water` answers ([remote-server.md](../remote-server.md)). The page calls them through `services/SceneryService.ts`, which also cancels an install the host does not know of yet, and in a remote browser fails every call as `notAvailable`.

### Lakes and rivers on the host

`scenery_water(code)` and `GET /api/water/:icao` both call `SceneryHost::water`, which answers the JSON text of an airport's water file, or nothing when there is none. The page asks through `services/waterService.ts`, the command on the desktop and the route in a browser ([Lakes and rivers](terrain-and-imagery.md#lakes-and-rivers-usewatershapes-after-step-2a)).

The release and the airport's place in the archive come from the saved list; a water call fetches no list. The file is the entry's byte range of `water.bin` in the release `water-{N}`, and only status 206 is taken, since a server that ignores the range answers 200 with the whole archive.

The fetched bytes are checked against the listed size and SHA-256, unpacked (to at most `MAX_UNPACKED_BYTES`) and written through a `.part` file.

A kept file with the listed checksum is answered without a fetch. When the listed file cannot be had, an older kept one is answered in its place. An airport the list gives no water is answered from its kept file, when there is one. The sweep deletes only `.part` files here, and removing an airport leaves its water.

In debug builds, `TC3D_WATER_DIR` names a folder of `water-{ICAO}.json.gz` files as `build-water.py` cuts them, which is read in place of the list and the download.

**In the page:** `stores/sceneryStore.ts` owns the scenery calls, so closing the screen changes no download. The app starts it and fetches the list at each start, and the Official scenery page fetches it again when the screen opens. The page is `components/UI/mods/OfficialSceneryPage.tsx`, its card and page states and its focus rule are in `utils/sceneryCards.ts`, and `hooks/useSceneryPictures.ts` gets the pictures.

**Offers** (desktop only): `components/UI/SceneryBanner.tsx` offers the selected airport's scenery and follows the download started there, `components/UI/ScenerySplash.tsx` tells of official scenery, and `AirportSelector` marks airports that have it listed or installed. What each shows is decided in `utils/sceneryOffers.ts` (`sceneryBannerView`, `scenerySplashDecision`, `hasOfficialScenery`).

`useSceneryOfferGate` (`isOfferClear`) holds back the banner and the splash until the first-start prompts are done, and while a modal, controls bar screen, the airport picker, a command input or the tower positioning wizard is open.

`ui.sceneryBannerDismissed` holds the airports answered "Don't ask again", and `ui.sceneryAnnounced` those the user has been told of (null until the first splash is decided). "Not now" on the banner is kept in memory until the app ends.

A status answer that an ended or changed install overtook is dropped and read again. An install this page asked for ends by its own call; any other, such as one found at the host after a reload, ends by `scenery-download-ended`.

## Contracts

### Stores

The [index](../architecture.md) lists every store with its area.

```
towerPositioningStore (the positioning wizard, not persisted)
├─ step, the mod and cab it is on, the cab's offsets and rotation, the camera to save, the ground under the cab, isSaving
└─ Used by:
     ├─ useCameraInput (wizard keys)
     ├─ TowerPositioningOverlay (panel and save)
     └─ useSceneryModels and cabWizardPlacement (the cab it moves)
```

```
sceneryStore (desktop only, not persisted; see "Official Scenery Store")
├─ airports, jobs, failures, removals, refreshState
└─ Used by:
     ├─ OfficialSceneryPage (cards and their actions)
     ├─ ModsButton and ModsModal (number of updates)
     └─ SceneryBanner, ScenerySplash and AirportSelector (scenery offers and the picker's mark)
```

### Hook steps

Where each step stands in the order is in the [index](../architecture.md), "Hook Call Order".

#### Step 4c: useSceneryModels

useSceneryModels(viewer, { scenery, buildings, ... }), returning a getter for the dev harness' `scenery`

- Called after step 8's useCesiumCamera and useWeatherStageDriveAids, not here, so the preRender listener that shows a cab reads this frame's camera; useAgentHarness is called after it
- useTowerGround(viewer, mainScenery, customTowerPosition), called at this point in the order, stands a camera with heightAboveGround on the terrain at the scenery's groundPlace ("Tower Point and Saved Offsets" in [camera-and-viewports.md](camera-and-viewports.md))
- Draws the airport scenery's models as far as the viewport draws 3D buildings (`buildingsInView`, `utils/buildings3D.ts`: all of them, the tower and cab models alone, or none; an inset draws all or none); the main window reads modService.getScenery through useAirportScenery, an inset reads insetSceneryStore
- Loads the tower and cab models in one effect and the others in a second, so a change between all and the tower cab alone reloads neither the tower nor the cab; with 3D buildings off, the cab the positioning wizard moves is loaded alone while the wizard is on it
- Loading and ground placement go through addGroundedModel (utils/groundedModel.ts): base on resolveGroundHeight (utils/towerHeight.ts: terrain sample, globe tile, else field elevation), sampled again on every terrainProviderChanged (the newest sample wins, a failed one keeps the ground); orientation through utils/modelOrientation.ts (shared with aircraft)
- The opaque parts of scenery models other than the tower, the cab and those with `takesSnow` false are drawn in Cesium's 3D Tiles pass (`inSceneDepth`, through the private `opaquePass` load option), so the globe depth copy holds them, they hide labels and lying snow covers them ("Reading the Frame's Depth" in [sky-and-light.md](sky-and-light.md)); the rest are drawn with the aircraft
- A cab is loaded with its airport and shown while the camera is inside it (isInsideCab in utils/cabView.ts: its bounding sphere plus CAB_VIEW_MARGIN_M), and from outside too with cesium.showCabFromOutside while the scenery's tower can be drawn (a cab with no tower needs none); the cab the positioning wizard moves is drawn from everywhere (main view only); a loaded cab that is not shown keeps its replaced buildings hidden
- The wizard's cab is loaded through addWizardCab (hooks/cabWizardPlacement.ts), which reads towerPositioningStore for its position and matrix, so its offsets move it without reloading the glTF

  It reports the terrain under the cab to the store, samples it again on leaving Step 1 and on closing, and puts a cancelled cab back on its old ground

- A save (services/cabPlacementSave.ts) writes the manifest through utils/cabPlacementEdit.ts, or a copy under temp-manifests in the app data folder when the mod's folder cannot be written

  After a save into the mod, modService.reloadUserScenery reads it again and airportStore.followDefaultCamera takes its camera without turning the view

- cabParts (utils/cabView.ts) also picks the tower's glass: the preRender listener shows its cab_glass_clear node while the cab is drawn from outside, else its cab_glass node, and neither while the camera is inside, so the sun comes in through the windows, with no reload; an inset passes the setting as off
- getScenery adds the cab of a user's scenery mod holding only a cab to the user's other scenery without one, else to the official; getInsetScenery leaves every cab out
- Scenery is loaded on demand. At start the app reads one manifest per installed airport and no model. Only the shown airport's models are requested, and a switch destroys them, one still loading when it lands

  So the number of airports must change neither the start by more than its manifests nor the memory in use. Code that keeps a reference to a scenery model past its airport breaks this rule

- Cesium's draw lists are such a reference: each pass's command count restarts every frame but its array never shortens, so commands past the count keep a removed model and its memory alive

  So removing a model (utils/groundedModel.ts) asks for a frame and, after the next one, cuts each list to its count through the private _defaultView.frustumCommandsList; if that field is missing it logs once

- tests/sceneryOnDemand.test.ts pins the on-demand rule; docs/plans/canvases/tc3d-540-scenery-memory/measure.mjs measures start time, memory and airport switches
- Follows the mod registry: modService.subscribe and getRegistryVersion announce the end of loadMods, which gives every caller one promise, each official-scenery re-read that changed it, and each reloadUserScenery; useSceneryModels, the Mods and Scenery screen and the insets' airport follow it too

  The default camera is read at selection, at a reset, after a wizard save and on an official scenery change (services/sceneryChanges.ts): the desktop window hears the scenery-changed event, a browser the presence socket's notice

- A first install of official scenery (not an update or a removal) also turns the main 3D view to its heading if the camera is unmoved since the airport's selection (viewportStore cameraAtSelection), judged on landing when it arrives during a flight (mainFlight, whose kind says which: to the airport, or back from a followed aircraft); insets keep theirs
- Hides OSM buildings through setHiddenBuildings (utils/buildingStyle.ts): removed ones once the scenery is drawn, replaced ones once their model can draw; the parts a model names in replacesParts go to setHiddenBuildingParts (utils/buildingPartHiding.ts), also once it can draw ("Hiding one part of a building" in [buildings.md](buildings.md))
- Lit by applySceneryLight: it darkens with the ground (lightFactors, utils/naturalLight.ts), with its own greyed day sky and ground bounce blended into a night sky in the ground's colour as the lamps come on ("Environment-Map Lighting" in [sky-and-light.md](sky-and-light.md)), reflections dimmed further at night, and shared CustomShaders (one steady, one per flashing rate) fade in the glTF emissive channel after dusk (utils/sceneryLight.ts)

  While snow lies, towers and the models it covers take snow shaders of their own ("Drawing the snow" in [weather-ground.md](weather-ground.md))
- A cab is lit by applyCabLight instead: that sky with more ground bounce (CAB_DAY_BOUNCE), brightened by CAB_SKY_GAIN and darkening faster than the ground (cabShare), the sun's direct light out at the horizon and reflections cut at night. Its CustomShaders are its own (SceneryShaders.cabShaderFor) and carry CAB_SHADOW_MARKER; without a flashingLight the shader only holds the shadow darkness uniform, so the emissive light shows day and night
- CesiumViewer.tsx passes cabShadowDarkness (utils/shadowDarkness.ts) to useSceneryModels, which sets it on every cab shader (SceneryShaders.setCabShadow) as CAB_SHADOW_DARKNESS_UNIFORM
- A flashingLight material is marked in the glTF as it loads (utils/lampFlash.ts), and useLampFlash switches it by the wall clock on postUpdate, asking for a frame when a lamp changes at night
- Models only cast shadows, while Building shadows is on outside the top-down view (castShadows); a cab always receives them too, and also casts while the camera is inside it (shadowMode, applied each frame by applyCabs where it differs); a failed model (modService.reportSceneryModelError) or a flashing material that gives no light (reportSceneryFlashingLightMissing) is listed under Errors on the Mods and Scenery screen

  An inset lists none of these itself: it sends each to the main window, which lists it ("Airport Scenery" in [inset-architecture.md](../inset-architecture.md))

## File map

- `components/UI/ModsModal.tsx`: Mods and Scenery screen
- `components/UI/mods/`: its button, pages and mod cards
- `stores/insetSceneryStore.ts`: the airport scenery an inset received
- `stores/sceneryStore.ts`: official scenery: airports, installs, removals; desktop only, not persisted
- `services/ModService.ts`: custom model loading
- `services/sceneryResolution.ts`: what is drawn of a parsed scenery manifest, and how a cab-only mod is combined
- `utils/buildingPartHiding.ts`: which features of a tile the hidden building parts are
- `types/mod.ts`: modding system types, manifest formats

## Tests

- `tests/scenery*.test.ts`, `tests/modsScreen.test.ts`, `tests/useSceneryModels.test.ts`, `tests/useSceneryPictures.test.ts` and `tests/publishScenery*.test.ts`, with the `*.test.ts` files beside `utils/`, `hooks/`, `services/` and `components/UI/`.
- `src-tauri/src/scenery/tests.rs`: the store on the host.
- `scripts/scenery/test_check_scenery.py`: the modder's checker.
