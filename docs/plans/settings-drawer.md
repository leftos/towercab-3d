# Settings drawer

Status: steps 1 (registry and row primitives), 2 (the drawer shell), 5 (search and the changed filter, TC3D-90) and 6 (the advanced switch, badges and read-only remote rows, TC3D-91) and 7 (the agent handle, TC3D-92) are done.

In step 4, General (TC3D-81), Connections (TC3D-82), Traffic & Labels (TC3D-83), Aircraft Models (TC3D-84), Scene (TC3D-85), Weather (TC3D-86), Developer (TC3D-89), Camera & Input (TC3D-87) and Storage & Replay (TC3D-88, with the one tile-cache control in Storage) are built from the registry.

In step 8 (TC3D-93) the export and import trees are built from the registry and About is a registry page; only Mods still hosts an old tab page. Its look is lane A of the working mock in [canvases/settings-drawer/index.html](canvases/settings-drawer/index.html), where the owner chose it over one big sheet, tags on the scene and typed commands.

Linear project `Settings drawer`, on the feature branch `feat/settings-drawer`. The seven-tab Settings modal becomes a resizable drawer on the right edge, built from a settings registry and shared row components. Mods moves to its own screen.

## Where it stands

- `SettingsDrawer.tsx` shows one category at a time, picked from `DrawerRail`: `CategoryPage` for the pages in `registry/pages.ts` (General, Connections, Traffic & Labels, Aircraft Models, Scene, Weather, Camera & Input, Storage & Replay, Developer, About), else the Mods tab page (`SettingsModsTab.tsx`).

  The rail during the migration lists the new categories beside the old ones (Aircraft & Labels is now Aircraft Models, Graphics & Weather is split into Scene and Weather). Its width persists in `ui.settingsDrawerWidth`.
- About 120 settings. Registry pages do not collapse; the sections of the Mods tab page are `CollapsibleSection`s, collapsed by default, and the open state is lost when the tab changes.
- The Mods tab page does not use the registry rows: it is hand-written JSX over `ControlsBar.css` classes, with `CollapsibleSection`, which nothing else uses.
- Export and import read the registry's `fileKeys`, plus `services/unregisteredSettings.ts` for the values with no row.
- Search covers every setting and panel of the registry pages, "Changed" lists the changed settings with a reset per section, "Show advanced" hides expert rows, and rows and section titles carry scope, Expert and restart tags.
- A page with more than two sections links to each, the rail has a dot on a category with a changed setting, and settings waiting for a restart (`settings/restartWait.ts`) get a Restart now button.
- The scene beside the drawer stays live for every category.
- In remote mode, registry pages show shared rows read-only and leave out `tauriOnly` items.
- The drawer is off the modal stack: camera shortcuts are blocked only while the focus is in it (`isSettingsFocused`).
- The drawer's rules and rail are tested (`drawerRules.test.ts`, `DrawerRail.test.ts`); `CategoryPage` and `DiagnosticPanel` have their own; the Mods tab page has no tests of its own beyond `tests/jsxNesting.test.ts`.

## Pain points it fixes

1. Every tab opens as a wall of collapsed headings; finding a setting means opening sections one by one.
2. Expert knobs (shadow depth bias, polygon offset factor and units, log depth buffer, HDR, FXAA) sit beside framerate and MSAA.
3. Misplaced settings: outlines, brightness and tint under Aircraft; Theme under Advanced; replay import/export under Performance; a "UI" section that holds only Aircraft Panel settings; the per-device YAAT Local URL inside the shared Configuration tab; read-only shortcut lists in Controls duplicating `KeyboardCheatsheet.tsx`.
4. One setting with two controls: in-memory tile cache (TC3D-78).
5. Inconsistent controls: three on/off/scope patterns (`.three-way-toggle`, `.button-group`, radios), two Main/Insets patterns, dependent settings sometimes hidden and sometimes disabled, unstyled selects, classes used but never defined (`.setting-row`, `.setting-label`, `.button-group`), inline hex colours, `alert()` for import errors.
6. Uneven units and hints: Leader Line Length has none, percentages shown over stored fractions, defaults written in prose ("Default: 170%").
7. Per-device settings with no control in the modal: `ui.dockRunwayPanel`, `ui.askToContributePositions`.

## Decisions

| Question | Decision |
|---|---|
| Scope | Registry, row primitives and a new information architecture. Custom panels stay hand-written. |
| Container | A drawer docked to the right edge. The scene stays visible and takes the mouse, for every category. |
| Navigation | An icon rail (`lucide-react` icons, tooltips) beside one scrolling page per category; search above both. |
| Width | Resizable by dragging the drawer's left edge; width persisted per device in `settingsStore.ui`, replacing `settingsModalPosition`. Full width on narrow screens. |
| Keyboard | The drawer leaves the modal stack. Camera shortcuts work unless focus is in a drawer control; Escape closes the drawer. |
| Expert knobs | Hidden behind one "Show advanced" switch at the top of the drawer, per device. Search still finds them and offers to reveal. |
| Remote browsers | Shared settings render read-only with a "set on the host" badge, never hidden. |
| Cross-cutting | Search, reset per row and per section, a "changed from default" filter, scope and restart badges, an agent handle. |
| Changed | A setting is marked as changed against the chosen Graphics Quality level; one that no level sets, against its default. |
| Mods | Its own screen opened from the controls bar. MSFS model sources and cache stay in the drawer. |
| Rollout | Registry and primitives, then the shell, then one category per commit, then the cross-cutting features, then deleting the old code. The app is usable after every commit. |

## Design

### Registry

One `SettingDef` per setting, in `components/UI/settings/registry/<category>.ts`:

- `id` (stable, dotted: `scene.shadows.mapSize`), `label`, `hint`, `keywords`.
- `scope: 'device' | 'shared'`, which picks `settingsStore` or `globalSettingsStore`.
- `get(settings)` and `set(store, value)`: typed accessors, never string paths, so the compiler checks every entry; an entry writes `get` before `set`. `set` receives the whole store, and the promise it returns is watched for a failed save.
- The default of a device setting is `get` of the settings at the chosen quality level, which holds the device's own default where no level sets the value; of a shared one, `get(DEFAULT_GLOBAL_SETTINGS)`. Defaults are never written twice.
- `control`: `toggle`, `slider` (min, max, step, unit, display scale such as fraction-to-percent), `select` (options), `segmented` (options; covers On / Main Only / Off), or `text`. A hand-written component is not a `SettingDef` but a `PanelItem`, below.
- `pair`: a Main/Insets pair renders as one row with two controls; the inset half comes from `deviceInsetValue`.
- `restart`, `advanced`, `tauriOnly`, `dependsOn` (a predicate over both stores' values plus the reason shown when the row is disabled, a fixed text or a function of those values; dependent rows are disabled, never hidden).

A `SettingSection` is a `title` and its `items` in order, each a `SettingDef` or a `PanelItem` (`kind: 'panel'`, `id`, `label`, `keywords`, `Component`), listed so that search finds it; a token or key is a panel, with Show and Hide, no reset, and no changed state. Each category file exports its sections in order; `registry/index.ts` builds the flat list that search, reset, the agent handle and the export tree read.

### Row primitives

`SettingRow` (label, tags, hint, reset button when changed) wraps `ToggleControl`, `SliderControl`, `SelectControl`, `SegmentedControl`, `TextControl`, `PairControl`. Styles in a new `SettingsDrawer.css` using `global.css` tokens only.

### Shell

`SettingsDrawer.tsx` holds: rail, search field, advanced switch, the category page with sticky section headers. The open request stays the `settingsOpenRequested` pair on `uiFeedbackStore`. Keyboard: an `isSettingsFocused` flag (set on focus-in, cleared on focus-out within the drawer) joins `isInputBlocked()` in place of the modal-stack entry. A change to the graphics backend shows a Restart now button in the header and under its row, with no dialog; MSAA applies live and needs none.

### Information architecture

- General: auto-switch to nearest airport, aircraft panel (show, dock side, reset position, runway panel dock), updates, repair settings, import/export.
- Connections: Cesium token, imagery provider and adjustments, traffic source, RealTraffic, vNAS (YAAT Local URL with a device badge), remote browser server.
- Traffic & Labels: visibility, display limits (max aircraft, data radius), datablocks, inset datablocks.
- Aircraft Models: orientation, brightness, tint, outlines, MSFS models panel.
- Scene: picture quality, buildings, terrain, lighting and atmosphere, shadows.
- Weather: METAR, fog, clouds, precipitation, lightning.
- Camera & Input: sensitivity, orbit lag, an invert-axes table; the shortcut lists become a link to the cheatsheet.
- Storage & Replay: one tile-cache control, clear terrain cache, replay buffer, replay import/export.
- Developer: debug logs, coordinate overlay, diagnostics import and clear.

### Mods screen

`SettingsModsTab.tsx` becomes `ModsModal.tsx`, opened from a controls-bar button, on the modal stack like any modal. The tower Position button still hands off to the positioning wizard.

### Agent handle

`window.__tc3d.settings` in dev builds (`settingsHandle.ts`, typed in `types/harness.ts`): `list()`, `get(id)`, `set(id, value, view?)` and `reset(id)` over the registry's settings, reading and writing through `settingAccess.ts`. An entry carries the label, scope, kind, value, inset value, changed state, blocked reason and whether it is a secret.

- `set` validates the value against the control's range or options; a slider whose min and step are whole takes whole numbers only. `view` is `'main'` (the default) or `'inset'`, the inset half of a Main/Insets pair.
- `set` and `reset` throw when the value is refused or could not be saved.
- A secret's values are always null, and it has no reset.
- An inset frame refuses all four calls. A remote browser refuses to set or reset shared and desktop-only settings.

## Steps

Each step is one issue and one commit on `feat/settings-drawer`.

1. TC3D-76 (done): add `lucide-react`, whose peer range covers React 19. Registry types, row primitives, `SettingsDrawer.css`. Tests: every id unique; every default inside its range and options; primitives show reset only when changed and reset writes the default.
2. TC3D-79 (done): drawer shell with rail, resize and keyboard rules, hosting the old tab bodies under a temporary rail. Settings migration: drop `settingsModalPosition`, add the drawer width (the advanced switch arrives with step 6).
3. TC3D-80: the Mods screen, built on `feat/custom-scenery` as the Mods and Scenery screen, since the scenery download needs it; this branch gets it from `main`.
4. TC3D-81 to TC3D-89 (all done): one per category (General, Connections, Traffic & Labels, Aircraft Models, Scene, Weather, Camera & Input, Storage & Replay, Developer), each moving its rows to the registry and deleting the migrated JSX. Storage & Replay (TC3D-88) removes the duplicate tile-cache control unless TC3D-78 fixed it on `main` first.
5. TC3D-90 (done): search and the changed-from-default filter.
6. TC3D-91 (done): the advanced switch, scope and restart badges, remote read-only.
7. TC3D-92 (done): the agent handle.
8. TC3D-93: `SettingsTreeBuilder` reads the registry; delete the old tabs, `CollapsibleSection` if unused and the dead `ControlsBar.css` classes. Done: the registry trees and the About page. Waiting for the Mods screen from `main` (step 3): deleting the Mods tab, `CollapsibleSection` and the `ControlsBar.css` classes only they use.
9. TC3D-94: docs: `docs/architecture.md` Settings section (with TC3D-77), the `add-setting` skill (a new setting is a registry entry), USER_GUIDE, `docs/testing/keyboard-nav.md`, CHANGELOG, glossary entries for registry, drawer and rail.

## Risks

- The feature branch lives through about 17 commits while `main` keeps changing the same tabs (new settings, fixes such as TC3D-78). Rebase it onto `main` between steps, and port any setting added on `main` into the registry when its category migrates.
- A slider with focus takes arrow keys; the focus rule must cover range inputs and selects, or arrows move both the slider and the camera.
- The drawer covers the right part of the scene; the label canvas and the aircraft panel when docked right need checking against it.
