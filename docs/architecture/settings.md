# Settings

What is saved, where and by which window: device settings, settings shared with remote browsers, quality levels and device presets, migrations, settings files, and the Settings drawer with its registry, search and restart handling. Adding a setting goes through the `add-setting` skill. Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| What a device gets by default (quality levels and the Graphics quality choice, Custom, device presets and prompt) | `utils/deviceDetection.ts` → `constants/qualityLevels.ts` → `utils/qualityLevel.ts` → `utils/devicePreset.ts` → `stores/settingsStore.ts` → `components/UI/DeviceOptimizationPrompt.tsx` → `components/UI/settings/GraphicsQualitySelect.tsx` → `components/UI/settings/registry/scene.ts` → `stores/settingsStore.test.ts` | "Settings Persistence Flow" below |
| The Settings drawer shell, or what blocks camera keys and closes on Escape | `components/UI/SettingsDrawer.tsx` → `components/UI/settings/drawerRules.ts` → `components/UI/settings/drawerHooks.ts` → `components/UI/settings/SearchField.tsx` → `stores/uiFeedbackStore.ts` → `App.tsx` → `hooks/useCameraInput.ts` → `components/UI/CommandInput.tsx` → `components/UI/ReplayControls.tsx` | "Settings drawer shell" below |
| Add or change a row of the Settings drawer | `components/UI/settings/registry/types.ts` → `registry/defineSetting.ts` → `registry/index.ts` (and the category file beside it) → `components/UI/settings/settingAccess.ts` → `settingFormat.ts` → `pageRules.ts` → `CategoryPage.tsx` → `SettingRow.tsx` → `SettingTags.tsx` → `SettingControls.tsx` → `SettingsDrawer.css` → `registry/index.test.ts`, `SettingRow.test.ts` | "Settings registry and rows" below |
| Settings search, the Changed filter, or where a result leads | `components/UI/SettingsDrawer.tsx` → `components/UI/settings/drawerView.ts` → `settingSearch.ts` → `ResultsPage.tsx` → `changedFilter.ts` → `changedHooks.ts` → `pageRules.ts` → `drawerHooks.ts` (`useDrawerPlace`) → `MarkedText.tsx` → `settingSearch.test.ts`, `drawerView.test.ts`, `changedFilter.test.ts`, `ResultsPage.test.ts` | "Settings drawer search and filter" below |
| A setting that needs a restart, or how the app restarts | `components/UI/settings/restartWait.ts` → `components/UI/settings/changedHooks.ts` (`useWaitingIds`) → `components/UI/SettingsDrawer.tsx` and `settings/SettingRow.tsx` (the buttons) → `services/UpdateService.ts` → `stores/realTrafficStore.ts` (`signOut`) → `stores/globalSettingsStore.ts` (`msfsUpdatesSaved`) → `src-tauri/src/lib.rs` (`restart_app`, `wait_for_previous_app`, `joined_webview2_args`) → `components/UI/settings/restartWait.test.ts` | "Settings waiting for a restart" below |
| Rename or remove a per-device setting | `types/settings.ts` → `stores/settingsStore.ts` (the clamp, `migrateOldSettings`, `importSettings`, `MIGRATIONS` and the persist `version`) → `stores/nightSettingsMigration.ts` (a removal's migration step) → `components/UI/settings/registry/` → `services/unregisteredSettings.ts` → `services/flatFileKeys.ts` → `services/settingsFileContents.ts` → `stores/settingsStore.test.ts` | "Settings Persistence Flow" below |
| Change what settings export or import writes | `components/UI/settings/registry/` (`fileKeys`, `registry/fileKeys.test.ts`) → `services/unregisteredSettings.ts` → `services/settingsFileLeaves.ts` → `services/SettingsTreeBuilder.ts` → `services/ExportImportService.ts` → `stores/settingsStore.ts` (`importSettings`, the Electron settings) → `services/settingsFileContents.ts` → `services/settingsImport.ts` → `services/airportParts.ts` → `services/airportChecks.ts` → `components/UI/ExportWizardModal.tsx` → `components/UI/ImportModal.tsx` → `tests/exportImportService.test.ts` | "Settings Persistence Flow" below |
| What is saved, what a save sends, where and by which window, what is shared between devices or stays on one, and how other open pages hear of a save | `utils/tauriApi.ts` (`pageStorage`, `isInsetContext`, `globalSettingsApi`) → `App.tsx` (bookmark address) → `utils/urlParams.ts` → `stores/viewportStore.ts` → `stores/viewport/deviceViews.ts` → `stores/viewport/viewStorage.ts` → `stores/viewport/globalSettingsSync.ts` → `stores/viewport/viewportMigrations.ts` → `src-tauri/src/settings.rs` (`GlobalAirportViewportConfig`, `FIELD_CLASSES`) → `src-tauri/src/settings/changes.rs` (`with_changes`, `merge_remote_write`) → `services/airportParts.ts` → `stores/globalSettingsStore.ts` → `stores/hostSettings.ts` → `stores/settingsChanges.ts` → `stores/viewport/sharedAirports.ts` → `tests/settingsChanges.test.ts` → `src-tauri/src/settings/news.rs` → `src-tauri/src/server/presence.rs` → `hooks/usePresenceWebSocket.ts` → `services/sharedAirportNews.ts` → `tests/sharedAirportNews.test.ts` → `stores/settingsStore.ts` → `stores/aircraftFilterStore.ts` → `components/Viewport/InsetCesiumViewer.tsx` → `components/InsetApp.tsx` → `stores/viewportStore.insetPersistence.test.ts` | "Settings Persistence Flow" below, [inset-architecture.md](../inset-architecture.md), "Persistence" |

## Settings Persistence Flow

**Local Settings (graphics, UI preferences - per browser/device):**
```
User changes setting in SettingsDrawer
    ↓
settingsStore updaters (updateGraphicsSettings, updateUISettings, ...)
    ↓ [Zustand persist middleware]
localStorage.setItem('settings-store', ...)
    ↓ [on page reload]
localStorage.getItem('settings-store')
    ↓
settingsStore (rehydrated)
    ↓
Hooks observe changes via useSettingsStore()
    ↓
Apply settings to Cesium
```

**Which page writes:** `settingsStore` (`settings-store`), `viewportStore` (`viewport-store`) and `aircraftFilterStore` (`aircraft-filter-store`) persist through `pageStorage` (`utils/tauriApi.ts`). An inset shares `localStorage` with the main window, so there `pageStorage` reads and never writes.

`viewport-store` holds each airport's views, insets, defaults, bookmarks and label position, the orbit settings and the current airport. The views and insets stay on the device, and the rest is shared ([camera-and-viewports.md](camera-and-viewports.md), "Views Each Device Keeps").

The main page starts with no current airport (`currentAirportIcao` is null until one is picked), so picking one saves nothing over the last airport's views; an inset keeps the stored airport, which it reads its label position by.

**Quality levels:** `QUALITY_LEVELS` (`constants/qualityLevels.ts`) holds every value the Low, Medium, High and Ultra levels set, the 3D buildings setting (`cesium.buildings3D`) included; the maximum frame rates, the replay length, the inset buildings switch and the cab-from-outside switch belong to no level. No level sets `buildings3D` to `cab`, so that value reads as `custom`.

The shown level is not stored: `matchQualityLevel` (`utils/qualityLevel.ts`) compares the settings with each level and reads `custom` when none matches.

What is stored is `chosenQualityLevel`, the level a setting is compared with to tell whether it was changed: applying a level or a device preset writes it, never as Custom, and changing a single setting or picking `custom` leaves it. A stored state without it gets the level its values match, else the device's default level (`migrateChosenQualityLevel`).

`applyQualityLevel` writes a level, first keeping a Custom set as the persisted `customQuality`, which picking `custom` writes back. Export leaves `customQuality` and `chosenQualityLevel` out. Import does not touch `customQuality`, and writes `chosenQualityLevel` when the settings then match a level (`withImportedLevel`). A reset clears `customQuality` and sets `chosenQualityLevel` to the default level.

`GraphicsQualitySelect`, at the top of the Scene page, shows the matched level and calls `applyQualityLevel`.

**Level costs:** on an RTX 4090 at 1080p in tower view, a frame took 8.9 ms at High, 11.6 ms at Ultra and 42.6 ms with everything at its highest. Outlines are off at every level for their GPU cost, and HDR because its cost is unmeasured and it can band. A later setting that changes drawing cost, such as a render resolution, joins `QUALITY_LEVELS`.

**Device presets:** `SETTINGS_PRESETS` in `constants/qualityLevels.ts` gives each device class a quality level and a replay length (`deviceSettingsPreset`: desktop without touch, High; `ipad` for every iPad and any other touch device not classed `mobile`, Medium; `mobile` for phones, Android tablets and low-end touch devices other than iPads, Low).

`applyPreset` writes both through `presetApplied` (`utils/devicePreset.ts`), leaving `cesium.buildings3D` as it was, writes the preset's level to `chosenQualityLevel`, and keeps a Custom set as `applyQualityLevel` does.

`DeviceOptimizationPrompt` offers a touch device's browser its preset, listing what it sets (`presetChangesList`). When its delay ends, `devicePromptChoice` shows it only if `presetWouldChange`; in the desktop app, or when nothing would change, it sets `deviceOptimizationPromptDismissed` without showing, so `TouchOnboarding`, which waits on that flag, follows.

A new or reset install takes `defaultSettingsPreset` (desktop in the desktop app, else the device's preset): its level (`defaultQualityLevel`), 3D buildings setting included, and its replay length, with that level as `chosenQualityLevel`. The device's preset is read once per page (`DEVICE_PRESET`), so a window that crosses a width limit keeps the same defaults.

`DEFAULT_SETTINGS` is what migrations and import merge over, so an existing user keeps their values; a migration that adds building detail or weather quality takes them from the same level (`defaultBuildingEffects`, `defaultWeatherQuality`). Outside the desktop app, `storeFirstDefaults` writes a new install's defaults to `localStorage` at once, so they do not change between visits.

**Migrations:** `MIGRATIONS` in `settingsStore.ts` is the ordered table of named migration functions; a stored state older than an entry's version runs it, and `repairSettings` runs last, filling missing fields from the defaults and replacing a `weather.stageQuality` that is no preset with `defaultWeatherQuality` and a `cesium.buildings3D` that is none of its values with the default.

`importSettings`, which brings in the Electron version's settings (`MigrationService`), does the same for an imported weather quality. An older `show3DBuildings` switch, stored, kept for Custom or imported, is turned into `cesium.buildings3D` by `withBuildings3D` (`utils/buildings3D.ts`).

The older `aircraftShadowsOnly` switch becomes its opposite, `graphics.buildingShadows`, through `utils/buildingShadows.ts` (`withBuildingShadows`; an imported value that is neither on nor off takes the default). A stored state whose switch was on gets `buildingShadows` on only where a quality level then matches.

**Settings files:** `ExportImportService` writes a version 3 file holding only what was ticked: device settings in `localSettings`, shared ones in `globalSettings`, per-airport data in `airports`. The version stays 3 because the registry decides only which paths are written, not the layout, so version 3 files already saved keep importing. `settingsFileContents.ts` reads versions 1 to 3 into the current stores' paths.

The export and import trees come from `settingsGroups` (`settingsFileLeaves.ts`): each drawer category's sections, from the registry's `fileKeys`, then the values with no row (`unregisteredSettings.ts`). A file holds the ticked settings shared with remote browsers as well as the device's own, so a backup carries what the user set.

Settings marked `'machine'` (the rendering backend, the YAAT Local address, the server settings) are in no file, because they fit one PC's hardware and network. Keys and tokens are in no file either, so that a file can be passed on.

An import never writes `server.allowNonLocalClients`: a file must not be able to open the server to devices outside the local network.

`importTickedSettings` (`settingsImport.ts`) writes only the ticked values the file holds, each checked first; an invalid one is left out and counted, and a shared one that cannot be saved is put back. The traffic source stays as it is when the file asks for RealTraffic and there is no license key.

An airport's "View layout" part is this device's own views.

`airportParts.ts` imports the ticked parts of every airport in the file, each checked by `airportChecks.ts`. Nothing is imported until the shared settings have loaded.

The scenery answers, `ui.sceneryBannerDismissed` and `ui.sceneryAnnounced`, stay on the device: no file holds them, and a reset and an import both keep them (`keepingSceneryAnswers`), since they record what this device's user was asked.

**When the settings file cannot be read at start:** `initializeGlobalSettings` resolves only after a good read, so nothing after the first loading step runs. Until then `saveSettings` writes nothing, no migration runs, and `LoadingScreen` shows `SettingsFailureCard`: "Try again", and for a damaged file on the desktop "Start over with defaults".

The host tells the two causes apart (`SettingsReadError` in `settings.rs`: `unavailable` or `damaged`); a remote browser only learns that the read failed. After a good read nothing stops the start: a listener or migration that throws is logged.

A one-time migration out of the page's storage runs only if it can record that it ran; otherwise it would put old values over newer ones at every start.

**Display and MSFS model migrations:** `applyDisplayMigration` and `applyMsfsMigration` in `globalSettingsStore.ts` run once per page, on the desktop. A migration with something to save marks itself `retry` before the save and `true` after a successful one, and does not run if page storage refuses the `retry` mark. A `retry` mark runs it again at the next start, unless a later successful save from `saveSettings`, or the MSFS migration's save, completes it first.

A page with the viewport migration's mark and no mark of a migration's own counts as migrated. Neither the start's automatic repair nor the Repair button (both `repairSettingsMigration`) clears these marks. The repair recovers empty FSLTL paths from the page's `settings-store`, with the cache folder they name (when none is set) and its VMR files, in one write.

**Choosing a cache folder:** on the desktop `updateMsfsModels` scans a newly chosen folder and adds its VMR files to `msfsModels.vmrFiles`; the folder chosen last wins over a scan still running.

**Leader distance on disk:** `serialize_leader_distance` (`settings.rs`) writes a whole `display.leaderDistance` as a JSON integer, so a build that reads the field as an integer still reads the file.

**Global Settings (cesiumIonToken, FSLTL paths, bookmarks - shared across devices):**
```
Tauri Mode (Desktop):
  User changes Cesium token → globalSettingsStore.setCesiumIonToken()
      ↓
  saveToHost() → globalSettingsApi.write() → Tauri command: write_global_settings { settings, changes }
      ↓
  Host merges the changes into global-settings.json (app data dir)
      ↓ [on next app start or remote client connect]
  File read: read_global_settings
      ↓
  globalSettingsStore initialized

Remote Mode (Browser):
  User changes Cesium token → globalSettingsStore.setCesiumIonToken()
      ↓
  HTTP PATCH: /api/global-settings (the changes)
      ↓
  Host PC Tauri backend merges them (host-owned fields kept) into global-settings.json
```

**What a save sends:** `stores/hostSettings.ts` keeps what the host holds as far as the page knows, from the last good read plus each acknowledged save, and `saveToHost` sends only what differs from it (`changesSince`). A failed save's changes go with the next one. A list goes whole, and null deletes only a bookmark slot.

The page's store changes at once, before the save; the response does not update it. Other pages see the change when they reload, except bookmarks, default views and label positions (below). The desktop stores the whole `settings` only for a missing or damaged file.

**Airport data saved elsewhere:** after a save that holds `viewports.airportConfigs`, the host (`settings/news.rs`) sends each browser `airports_changed` over the presence socket, and after a browser's save also the desktop page the event `shared-airports-changed`. A browser reads the settings again at each open of the socket too. The page (`services/sharedAirportNews.ts`) takes only the airports, keeps what it has not sent, and moves no camera; an inset reads nothing.

The merge rule exists twice, in `settings/changes.rs` and in `stores/settingsChanges.ts` with `viewport/sharedAirports.ts` (`withAcknowledged`, which the dev API uses too), and `tests/fixtures/settings-changes.json` holds both to it.

The traffic source, RealTraffic radius and parked limit (`realtraffic.dataSource`, `radiusNm`, `maxParkedAircraft`) are the host's own: a remote write keeps the host's values (`merge_remote_write` in `settings/changes.rs`), so a browser cannot change them.

### Settings drawer shell

`SettingsDrawer.tsx`, mounted by `ControlsBar`, is docked at the right edge: an icon rail (`settings/DrawerRail.tsx`, whose `DRAWER_CATEGORIES` lists the categories) beside a search field (`settings/SearchField.tsx`), the "Show advanced" switch and "Changed" button (`settings/DrawerOptions.tsx`), and the body: the current category's page, search results or the changed settings.

The rail puts a dot on a category that holds a changed setting (`changedCategories` in `settings/changedFilter.ts`; About never has one). The header holds the restart button while a setting waits for a restart.

`settings/drawerRules.ts` holds the pure width and Escape rules, `settings/drawerHooks.ts` the focus, Escape, shortcut and resize handling.

- **Input:** the drawer is not on the modal stack. `useDrawerFocus` keeps `uiFeedbackStore.isSettingsFocused` true while a control in it has the focus, and `isInputBlocked()` includes it; the replay keys and the `.` command check it directly.
- **Escape:** `useDrawerEscape` listens in the capture phase and calls `preventDefault` when it closes the drawer, so `useCameraInput` does not also stop following. Only with the focus in the drawer does it also stop the key's propagation; from elsewhere an open search, menu or popover closes with the drawer.

  An element marked `data-owns-escape` (an inset's name field, the map credits' lightbox, a filled search field, which Escape clears) keeps the key while focused. Repeats of a held Escape do nothing, in the drawer and the camera.
- **Opening:** `settingsOpenRequested` makes `ControlsBar` open the drawer, and `useDrawerShortcut` focuses the rail (the search field while results or the changed settings are shown) and acknowledges.
- **Import and export:** the General page asks with `uiFeedbackStore.requestSettingsTransfer`; `ControlsBar` opens the import or export modal, acknowledges, and reports an import's outcome through `showSettingsTransferMessage`, which the page shows as a line.
- **Keyboard shortcuts:** the Camera & input page asks with `uiFeedbackStore.requestOpenCheatsheet`; `App.tsx` opens `KeyboardCheatsheet` and acknowledges, and the sheet gives the focus back when it closes.
- **Restart:** a change to a `restart: true` setting raises no dialog; see "Settings waiting for a restart" below.
- **Replay and diagnostic files:** `useReplayFileImport` (`settings/panels/useReplayFileImport.ts`) opens them for the Storage & replay and Developer panels. The timeline store's loaders (`loadImportedTimelines`, `loadReplaySnapshots`) sort each aircraft's samples by observed time, since an older recording can hold a late one where it arrived. An aircraft whose file has tracks keeps its samples as they are ("Saved files and instant replays" in [aircraft-replay.md](aircraft-replay.md)).

  Why a file could not be used goes to `uiFeedbackStore.fileImportMessages`, which the panel shows as a line, even if it was closed while the file was read.
- **Width:** stored per device as `ui.settingsDrawerWidth` (`settingsStore`) and clamped when drawn. While the drawer is open beside the scene, the `--drawer-w` token holds the drawn width, and a `settings-drawer-width` window event follows each change for code that reads the token. A drawer that fills the window hides the panels, tools and tips it would cover (`SettingsDrawer.css`).

### Settings registry and rows

The rows of the Settings drawer ([plans/archive/settings-drawer.md](../plans/archive/settings-drawer.md)) are built from a registry. `CategoryPage.tsx` draws the pages listed in `registry/pages.ts` (`REGISTRY_PAGES`: General, Connections, Traffic & datablocks, Aircraft models, Scene, Weather, Camera & input, Storage & replay and Developer).

About is a registry page (`registry/about.ts`, `settings/panels/AboutPanel.tsx`). A new setting goes into its category's registry file.

`components/UI/settings/registry/` has one file of titled sections per category, and `SETTINGS` in `index.ts` is the flat list. A section's `items` are settings and `PanelItem`s (hand-written components, such as `DiagnosticPanel`, listed so a search can find them), which `SETTINGS` leaves out. 

A panel marked `tauriOnly` is left out in a remote browser, as is a section with nothing left to show. A panel marked `unlabelled` has its label written above it in search results.

A panel's action button that can become unavailable, by its own press included, is `settings/ActionButton.tsx`, which stays focusable (`aria-disabled`) so the focus stays in the drawer. The MSFS model panels and the imagery provider run their actions through `runPanelAction` (`settings/panels/panelAction.ts`), so an error shows in the panel whose action failed.

The Connections panels save through `trySave` (same file), which shows "Could not save ..." and leaves the value due for another try.

A token or key is a panel, never a registry entry, so it stays out of settings files, reset and the Changed view; `registry/fileKeys.test.ts` ("names no key or token") pins that no entry writes one. The panel is a `SecretSaveRow` or the license panel around `SecretInput`: dots with Show and Hide, no reset, never counted as changed. `settings/trafficSource.ts` switches the traffic with the data source, and `settings/remoteServer.ts` starts and stops the server and syncs the tray.

An entry is made by `deviceSetting` (`settingsStore`, with an optional Main view/Insets `pair` from `deviceInsetValue`) or `sharedSetting` (`globalSettingsStore`), with `get` written before `set` so that the compiler checks the setter and the control against the value's type.

Each entry names its `fileKeys`: the dotted paths under which a settings file holds it (a Main view/Insets pair names the main view's first), or `'machine'` for a setting of one machine. The field is required, so that no new setting is left out of settings files by omission. `registry/fileKeys.test.ts` checks the paths against what the entry writes.

`SettingRow` draws one entry with the controls of `SettingControls.tsx`; `settingAccess.ts` reads and writes it, and reports a failed save. A row counts as changed against `referenceSettings`: the values at `chosenQualityLevel` (`settingsAtLevel`) for a device setting, `DEFAULT_GLOBAL_SETTINGS` for a shared one. Reset writes that value.

The `axes` control draws the Invert X and Invert Y switches of one `AxisInvertSettings` value, and `settingAccess.ts` compares it flag by flag. A row whose `dependsOn` is unmet is disabled with its `reason`, a fixed text or a function of the settings. In a remote browser, `shownRowState` draws a shared row read-only (`isReadOnly` in `pageRules.ts`).

`pageContent` (`pageRules.ts`) decides what a page shows. While `ui.showAdvancedSettings` (per device, off by default) is off, settings marked `advanced` are left out and counted by the "Show {n} advanced settings here" button at the page's end. A changed one stays shown, and `useKeptIds` (`changedHooks.ts`) keeps its row in view after a reset.

A page that shows more than two sections starts with a link to each (`SectionLinks` in `CategoryPage.tsx`); `goToSection` scrolls the section to the top of the page and focuses its title. Search results and the Changed view have no such links.

`SettingTags.tsx` holds the tags. A section title names the scope of most of its rows (`sectionScope`): All devices, This device, or in a remote browser Set on the host PC. A row of the other scope carries its own tag. Advanced rows carry the Advanced tag, and `restart` rows Needs restart.

### Settings drawer search and filter

`drawerView.ts` holds what fills the drawer: typing shows search results, "Changed {n}" shows the changed settings, and choosing a category goes back to its page. `catalog` (`settingSearch.ts`) lists every setting and panel of the registry pages that this device has.

`searchSettings` needs every typed word to match the label, keywords, section, category or hint (a panel by label and keywords only), best first, with advanced matches listed apart. `ResultsPage.tsx` draws both views with live rows, grouped under a "Category / Section" link; in search results and the Changed view only shared rows carry a scope tag.

The link leads to the group's first item on its page, which `useDrawerPlace` scrolls to, focuses and highlights; an advanced item turns "Show advanced" on. The Changed view gives each group a Reset section button (`changedFilter.ts`), which skips settings only the host PC may change, and keeps a reset row until the view is left.

A slider with a `format` function writes its value with it, as Local time does (`formatTimeHour`). `SegmentedControl` can mark one option `unavailable`, with its reason, as Graphics quality does for Custom. `ActiveRendererPanel` (`settings/panels/`) shows the renderer that `performanceMonitor` reports, under Graphics backend.

### Settings waiting for a restart

`settings/restartWait.ts` lists the `restart: true` settings that differ from the value the running app started with, so a setting put back to that value stops waiting. While any waits, the drawer header has a "… waits for a restart. Restart now" button and each waiting row a line with "Restart now". Nothing waits in a remote browser or an inset frame.

The start values are taken when the module loads, the shared ones once `globalSettingsStore` has initialized. They are kept in session storage, so a reload of the page does not move them; a secret's start value is kept in memory only.

`restartNow` runs these steps, and a press while it runs joins it:

1. Sign RealTraffic out (`realTrafficStore.signOut`, waiting at most 3 s), then wait at most 10 s for running model-settings saves (`msfsUpdatesSaved`). Both repeat while a sign-out found a session, since the user can connect again during the wait. A late sign-out clears only the session it names (`RealTrafficService`).
2. Flush the pending camera and inset sync (`flushPendingGlobalSync`) and save what the host does not have yet of the shared settings (`saveToHost`).
3. Call the host command `restart_app` (`restartApp` in `UpdateService.ts`, which the update notification uses too).

A save that does not finish, a failed write or a failed restart shows "Could not restart the app". RealTraffic is then signed in again in the background, only if it was signed out here, is still the chosen source and is still disconnected.

On the host (`src-tauri/src/lib.rs`), `restart_app` calls `request_restart`, not `restart`, so that `RunEvent::Exit` runs and the window-state plugin saves the window's place and size. On Windows it first sets `TC3D_PREVIOUS_APP_PID`.

The new app reads and removes that variable and waits up to 10 s for the old process to end before it sets up WebView2, which refuses to create a window while the old app runs. It drops an inherited `--use-angle` flag (`joined_webview2_args`), so the Graphics backend setting decides.

## Contracts

### Stores

The [index](../architecture.md) lists every store with its area.

```
globalSettingsStore (shared across devices)
├─ cesiumIonToken: string
├─ msfsModels: { communityPath, enableFsltl, enableAig, priority, textureScale, cacheDirectory, cacheLimitMB }
├─ airports: { defaultIcao, recentAirports }
├─ viewports: { airportConfigs, orbitSettings, lastAirportIcao }
├─ Persisted in: Tauri file system (global-settings.json)
├─ Synced via: HTTP API in remote mode
└─ Used by:
     ├─ CesiumViewer (Ion token)
     ├─ viewportStore (bookmarks, default views, airport label positions)
     ├─ MSFSModelConversionService (MSFS paths, cache settings)
     └─ ModelMatchingPanel (model settings UI)
```

```
settingsStore
├─ Terrain quality (1-5)
├─ Graphics settings (shadows, fog, MSAA, etc.)
├─ Display settings (datablock mode, label distance, etc.)
└─ Used by:
     ├─ useCesiumViewer (viewer initialization)
     ├─ useTerrainQuality (quality setting)
     ├─ useCesiumLighting (shadow settings)
     ├─ useCesiumWeather (weather effect toggles)
     └─ All components (various display settings)
```

## File map

- `components/UI/SettingsDrawer.tsx`: docked settings drawer
- `components/UI/ExportWizardModal.tsx`, `components/UI/ImportModal.tsx`: settings files
- `components/UI/settings/CategoryPage.tsx`: pages built from registry/
- `components/UI/settings/DrawerRail.tsx`: the categories
- `components/UI/settings/SearchField.tsx`, `components/UI/settings/DrawerOptions.tsx`, `components/UI/settings/drawerView.ts`: search field, switch, what fills the drawer
- `components/UI/settings/ResultsPage.tsx`, `components/UI/settings/settingSearch.ts`, `components/UI/settings/changedFilter.ts`, `components/UI/settings/changedHooks.ts`: search and Changed views
- `components/UI/settings/pageRules.ts`, `components/UI/settings/SettingRow.tsx`, `components/UI/settings/SettingTags.tsx`: what a page shows, rows and their tags
- `components/UI/settings/registry/`: one file of settings per category
- `components/UI/settings/panels/`: hand-written rows; AboutPanel.tsx is the version and map data credits
- `stores/globalSettingsStore.ts`: shared across devices
- `stores/hostSettings.ts`, `stores/settingsChanges.ts`: what the host holds, and what a save sends it
- `stores/settingsStore.ts`: local per-browser settings
- `services/ExportImportService.ts`, `services/SettingsTreeBuilder.ts`, `services/settingsFile*.ts`: settings files
- `services/UpdateService.ts`: app update checking and the app restart
- `utils/remoteMode.ts`: Tauri vs browser detection, API base URL
- `utils/tauriApi.ts`: unified API for Tauri commands and HTTP
- `types/exportImport.ts`: settings backup/restore
- `types/settings.ts`: grouped settings interfaces

## Tests

- The `*.test.ts` files in `components/UI/settings/` and `components/UI/settings/registry/`: rows, search, the Changed view, file keys and restarts.
- `stores/settingsStore.test.ts`, `tests/exportImportService.test.ts` and `tests/globalSettingsStore.*.test.ts`: migrations, settings files, and reading and writing the shared settings.
