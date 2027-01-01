---
paths:
  - "src/renderer/**/*.css"
  - "src/renderer/components/**"
  - "src/renderer/stores/**"
  - "src/renderer/hooks/**"
  - "src/renderer/types/**"
  - "src/renderer/constants/**"
  - "src/renderer/services/**"
  - "src/renderer/utils/**"
  - "src/renderer/App.tsx"
---

# Renderer UI, stores and imports

## Design tokens

All shared colours, spacing and typography are CSS custom properties in the `:root` block of `src/renderer/assets/styles/global.css`. When adding or editing CSS, prefer tokens over literals:

- **Colours:** `--accent`, `--accent-warn`, `--accent-danger`, `--accent-ok`, `--accent-pending`
- **Surfaces:** `--bg-app`, `--bg-panel`, `--bg-panel-strong`, `--bg-overlay`
- **White-alpha (borders, hover states, subtle backgrounds):** `--white-a05`, `--white-a08`, `--white-a10`, `--white-a15`, `--white-a20`, `--white-a30`
- **Text:** `--text-primary`, `--text-secondary`, `--text-tertiary`, `--text-muted`
- **Layout:** `--topbar-h`, `--controls-h` (and `-compact`/`-mobile` responsive variants)
- **Radii / effects:** `--radius-sm/md/lg`, `--blur`, `--blur-strong`
- **Fonts:** `--font-sans`, `--font-mono`

Component-specific one-off colours (such as the mod card background in `ModsModal.css`) may stay literals when they match no semantic token. Never add a `var(--xxx)` reference that `:root` does not define: it silently resolves to an inherited or unset value. Never put an inline `<style>{...}</style>` block in a `.tsx` file; create a sibling `.css` file and import it.

## Modals and cross-component triggers

- **A modal registers with the modal stack:** `useUIFeedbackStore.pushModal()` on open and `popModal()` on close. `App.tsx` and the other global keyboard handlers gate on `isInputBlocked()`, true while any modal is open, `CommandInput` is active or the focus is in the settings drawer (`isSettingsFocused`), so a modal that skips this lets camera shortcuts fire under it. A modal mounted only while it is open calls `useModalRegistration(onClose)`, which does both and closes it on Escape.
- **The settings drawer (`SettingsDrawer`) is not a modal** and stays off the modal stack: the scene beside it is live. Its rules for focus, Escape and width are in `components/UI/settings/drawerHooks.ts` and `drawerRules.ts`; something docked at the right edge offsets itself by `var(--drawer-w)`. A new control that needs Escape for itself is marked `data-owns-escape`. A drawer action button that can become unavailable is `settings/ActionButton.tsx` (`aria-disabled`, not `disabled`), so a press that turns it off keeps the focus in the drawer.
- **The screens of the controls bar share `uiFeedbackStore.barScreen`** (Settings, Mods and Scenery), so opening one closes the other.
- **A global handler drives state another component owns through a request/acknowledge pair on `uiFeedbackStore`** (`settingsOpenRequested` with `requestOpenSettings()` and `acknowledgeOpenSettings()`: `ControlsBar` opens the settings drawer, which takes the focus and acknowledges), as `clearTerrainCacheRequested` does.
- **No React Portals.** Modals mount inline; a backdrop uses `position: fixed` with `role="presentation"` and `onClick={onClose}`, and a `// biome-ignore lint/a11y/noStaticElementInteractions: modal overlay backdrop` comment. `KeyboardCheatsheet` is the pattern to copy: its Escape handler and its `pushModal` / `popModal` registration.

## Stores and imports

- `viewportStore` holds all camera state for every viewport; there is no `cameraStore`.
- Some stores import each other in a circle, so a call one makes into another at module top level can throw before the other has loaded. Register for removed aircraft through `stores/aircraftRemovalListeners.ts`, which imports nothing; keep it that way. `stores/heldUpdates.ts`, the live updates and source drops held during a buffer replay, and `stores/droppedSamples.ts`, the samples source drops stripped, import no store either.
- `settingsStore` is per-browser, `globalSettingsStore` is shared across devices through the Rust backend: pick deliberately when adding a setting (the `add-setting` skill).
- A persisted store takes `storage: createJSONStorage(pageStorage)` (`utils/tauriApi.ts`): an inset shares `localStorage` with the main window and must not write it.
- `remoteStatusStore` holds observation freshness and health for remote-browser clients, updated by `useRemoteObservations`.
- `towerPositioningStore` holds the state of the wizard that moves a scenery mod's cab (model and camera steps).
- `datablockPositionStore` holds per-aircraft label position overrides (session only); the airport's label position is in `viewportStore`.
- Types live in `types/`, one file per domain, re-exported by `types/index.ts`: `import type { ... } from '@/types'`. `types/settings.ts` holds both `Settings` (per-browser) and `GlobalSettings` (shared).
- Constants live in `constants/`, grouped by domain and re-exported by `constants/index.ts` (`import { ... } from '@/constants'`), named in `SCREAMING_SNAKE_CASE` (`FOV_DEFAULT`, `ORBIT_DISTANCE_MAX`).
