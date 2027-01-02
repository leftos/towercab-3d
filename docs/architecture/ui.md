# User interface

The React components around the views: the top bar, the controls bar, the aircraft panel, search, the command input, dialogs and the measuring tool, and the modal stack they share. The Settings drawer is in [settings.md](settings.md), and the Mods and Scenery screen in [scenery-and-cab.md](scenery-and-cab.md). Back to the [index](../architecture.md).

## Tasks

Files are in the order to read them, under `src/renderer/` except `tests/`, `scripts/`, `src-tauri/`, `docs/` and `USER_GUIDE.md`, which are at the repo root.

| Task | Files, in order | Deep doc |
|---|---|---|
| A keyboard shortcut | `hooks/useCameraInput.ts` (camera) or `App.tsx` (global) → `components/UI/KeyboardCheatsheet.tsx` → `USER_GUIDE.md` (shortcuts section) | |

## Component Hierarchy

```
App.tsx (root)
├─ TopBar
│   ├─ AirportSelector (modal)
│   ├─ Zulu time display
│   └─ Connection status
│
├─ ViewportManager
│   ├─ Main CesiumViewer (always visible, full screen)
│   │   ├─ Cesium container
│   │   └─ Datablock canvas (labels and leader lines)
│   │
│   └─ Inset viewports (array, draggable/resizable)
│        └─ InsetCesiumViewer (delayed initialization)
│             └─ CesiumViewer (isInset=true)
│
├─ ControlsBar (bottom HUD)
│   ├─ Mode toggle (Main Controls / Replay Controls)
│   ├─ Main Controls Mode
│   │   ├─ Camera info (HDG/PIT/FOV or HDG/AGL)
│   │   ├─ View mode toggle (3D/TopDown)
│   │   ├─ Follow status display
│   │   ├─ Defaults menu (Back to cab where the default camera is in a cab, set and restore default)
│   │   └─ Add inset button
│   ├─ Replay Controls Mode (imported from ReplayControls.tsx)
│   │   ├─ Cab button (where the default camera is in a cab)
│   │   ├─ Playback controls (play/pause/step)
│   │   ├─ Timeline scrubber
│   │   └─ Speed selector
│   ├─ Mods and Scenery button (mods/ModsButton, in both modes; opens ModsModal)
│   ├─ Settings button (opens and closes SettingsDrawer, in both modes)
│   └─ Measure button
│
├─ SettingsDrawer (docked drawer: icon rail and one category page)
│   ├─ DrawerRail (the categories)
│   ├─ SearchField and DrawerOptions (Show advanced, Changed)
│   ├─ SearchPage or ChangedPage (ResultsPage.tsx, in place of the page)
│   └─ CategoryPage (the pages in registry/pages.ts: sections from settings/registry/)
│
├─ ExportWizardModal and ImportModal (opened from the General page; ControlsBar mounts them)
│
│   The About page (registry/about.ts) is a CategoryPage holding panels/AboutPanel.tsx:
│       ├─ App version
│       └─ Map data credits (utils/mapCredits.ts; the main view's own strip is Cesium's credit display, styled in CesiumViewer.css)
│
├─ ModsModal (Mods and Scenery screen: menu and page)
│   ├─ mods/OfficialSceneryPage (desktop only; a mods/SceneryCard per airport)
│   ├─ mods/YourModsPage (switches, Reposition, git repositories)
│   └─ mods/ModErrorsPage
│
├─ ContributeDialog (tower position contribution prompt)
│   └─ GitHub integration for sharing custom positions
│
├─ ReplaceTowerPositionDialog (asks before a save replaces a tower position)
│
├─ SceneryBanner (desktop only; offers the selected airport's official scenery)
│
├─ ScenerySplash (desktop only; tells of official scenery)
│
├─ AircraftPanel (right sidebar, collapsible)
│   ├─ Filter controls (search, airport traffic, distance)
│   └─ Aircraft list (sorted by distance)
│        └─ AircraftCard (click to follow, show route)
│
├─ GlobalSearchPanel (Ctrl+K, modal)
│   ├─ Search all VATSIM aircraft
│   └─ Teleport to aircraft or coordinates
│
├─ CommandInput (bottom, terminal-style)
│   ├─ Bookmark save/load (.XX syntax)
│   └─ Command history
│
└─ MeasuringTool (overlay when active)
    └─ Distance measurements on terrain
```

## UI Component Decomposition

### ControlsBar Refactoring

ControlsBar was refactored from a monolithic component into a modular system with a small orchestrator:

```
ControlsBar.tsx (main orchestrator)
    ├─ Imports specialized components based on mode
    ├─ Mode toggle state management
    └─ Delegates rendering to:
         ├─ ReplayControls.tsx
         │    ├─ Cab button (hooks/useCabInUse.ts)
         │    ├─ Playback controls (play/pause/step)
         │    ├─ Timeline scrubber with time display
         │    └─ Speed selector and LIVE button
         │
         ├─ ModsModal.tsx (Mods and Scenery screen)
         │    ├─ mods/OfficialSceneryPage.tsx (mods/SceneryCard.tsx; desktop only)
         │    ├─ mods/YourModsPage.tsx (mods/ModItems.tsx, mods/ModReposSection.tsx)
         │    └─ mods/ModErrorsPage.tsx
         │
         ├─ SettingsDrawer.tsx (category container)
         │    ├─ Docked drawer with an icon rail
         │    └─ Renders the current category's page; About is settings/panels/AboutPanel.tsx
         │         ├─ App version
         │         └─ Map data credits: Cesium ion logo, © OpenStreetMap contributors, the building-type ODbL line, the lines from building-types/index.json (BuildingTypeService.loadAttribution), then the credits Cesium collected
         │              for the terrain and imagery in use when the page opened (read once through utils/mapCredits.ts; the main viewer registers its CreditDisplay with setMapCreditSource in useCesiumViewer.ts)
         │
         ├─ ExportWizardModal.tsx and ImportModal.tsx (opened from the General page)
         │
         └─ ContributeDialog.tsx
              └─ GitHub contribution prompt for tower positions
```

**Utilities Created:**
- `utils/formatting.ts`: Shared time/angle formatting functions (`formatTime`, `formatAngle`)

**Key Changes:**
- FOV slider removed from controls bar (users use mouse wheel)
- Heading display no longer shows degree symbol (aviation convention)
- Settings are in a drawer, one page per category

**Benefits:**
- A much smaller main file
- Settings grouped by category for better UX
- Easier to locate and modify specific settings
- Reduced cognitive load for developers and AI agents
- Reusable formatting utilities

## Contracts

### Stores

The [index](../architecture.md) lists every store with its area.

```
uiFeedbackStore
├─ toasts: Toast[]
├─ notifications: Notification[]
├─ barScreen: 'settings' | 'mods' | null (the controls bar screen that is open, so Settings and Mods and Scenery are never open together)
├─ isSettingsFocused, openModalCount, isCommandInputActive → isInputBlocked()
├─ openModalCount (the modal stack: pushModal, popModal)
└─ Used by:
     ├─ ToastContainer (toast display)
     ├─ ControlsBar (opens and closes its screens)
     ├─ CommandInput (does not open over Mods and Scenery)
     ├─ useSceneryOfferGate (holds scenery offers back under an open modal or screen)
     └─ Various components (show feedback)
```

```
measureStore
├─ isActive: boolean
├─ measurements: Measurement[]
├─ pendingPoint: Point | null
└─ Used by:
     ├─ CesiumViewer (measuring mode handlers)
     └─ MeasuringTool (UI display)
```

```
indexingStore
├─ isIndexing: boolean
├─ progress: number (0-100)
├─ status: string
├─ source: the source being read (FSLTL or AIG), or null
└─ Used by:
     └─ InitializationOverlay (show MSFS indexing progress)
```

```
updateStore
├─ updateAvailable: boolean
├─ downloadProgress: number
├─ updateInfo: UpdateInfo | null
└─ Used by:
     ├─ UpdateNotification (update banner)
     └─ Settings General page (manual update check)
```

## File map

- `components/UI/ControlsBar.tsx`: main controls orchestrator
- `components/UI/ReplayControls.tsx`: replay UI mode
- `components/UI/ContributeDialog.tsx`
- `components/UI/ReplaceTowerPositionDialog.tsx`
- `stores/indexingStore.ts`: MSFS model indexing progress
- `stores/measureStore.ts`
- `stores/uiFeedbackStore.ts`
- `stores/updateStore.ts`
- `utils/copyText.ts`: puts a text on the clipboard, over plain http too (the performance monitor, the server addresses in Settings)
- `utils/formatting.ts`: time/angle formatting utilities

## Footguns

- A new dialog must register on the modal stack (`useModalRegistration`, or `pushModal` and `popModal` of `uiFeedbackStore`), or `SceneryBanner` and `ScenerySplash` lie over it, and camera keys and shortcuts act under it.

## Tests

- The `*.test.ts` files in `components/UI/`, with `components/UI/dialogModalStack.test.ts` and `tests/useModalRegistration.test.ts` for the modal stack.
- `docs/testing/keyboard-nav.md`: keyboard navigation.
