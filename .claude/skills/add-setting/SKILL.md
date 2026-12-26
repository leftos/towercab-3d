---
name: add-setting
description: Add a new app setting (per-browser via settingsStore, or global via globalSettingsStore + Rust bridge). Walks through type definition, default value, version bump, UI control placement, and Rust struct sync — making sure the easy-to-miss steps aren't missed.
---

# Add a New Setting

TowerCab 3D has two distinct settings systems with different procedures. Pick the right one before scaffolding edits.

## Step 1: Determine which type

Ask the user (or infer from context) which kind of setting this is:

| Type | Use when… | Stored where | Persists across devices? |
|------|-----------|--------------|--------------------------|
| **Per-browser** (Settings) | User's UI/graphics/camera preferences for *this* browser/device | `localStorage` via Zustand persist | No — local to the device |
| **Global** (GlobalSettings) | Cesium token, MSFS paths, bookmarks, datablock positions | Rust backend → disk JSON | Yes — synced across devices |

If unsure, default to per-browser. Global is for things that *must* be shared (like the user's API tokens or hand-placed bookmarks).

## Step 2 (Per-browser): Simple path

For most cases, only these four edits are needed — the migration system's "repair step" auto-merges new fields with `DEFAULT_SETTINGS`:

1. Add the field to the relevant interface in `src/renderer/types/settings.ts` (e.g., `CesiumSettings`, `GraphicsSettings`, `CameraSettings`, `WeatherSettings`, `UISettings`).
2. Add the default value to `DEFAULT_SETTINGS` in the same file.
3. Increment the `version` number in `src/renderer/stores/settingsStore.ts`.
4. Add an entry to the category's file in `components/UI/settings/registry/`: `general.ts`, `connections.ts`, `labels.ts`, `models.ts`, `scene.ts`, `weather.ts`, `camera.ts`, `storage.ts` or `developer.ts`. The entry names its `fileKeys` (see below).

**You DO need a custom migration only if:**
- Renaming an existing field (the repair step doesn't migrate values)
- Changing defaults for existing users
- Conditional migration logic

A migration is a named function in `src/renderer/stores/settingsStore.ts`, listed in the ordered `MIGRATIONS` table as `[version, function]`, where `version` is the persist `version` you bump to. A stored state older than that version runs it, and `repairSettings` runs after the whole table.
```typescript
// In MIGRATIONS, after the last entry
[newVersion, migrateNewFieldName],

// With the other migration functions
function migrateNewFieldName(state: any): any {
  const oldValue = state.graphics?.oldFieldName ?? 1.0
  return { ...state, graphics: { ...state.graphics, newFieldName: oldValue } }
}
```

## Step 2 (Global): Five-edit path with Rust bridge

This is the path with the well-known footgun. **Skipping step 4 silently drops the field on save.**

1. Add the field to `GlobalSettings` (or a nested interface) in `src/renderer/types/settings.ts`.
2. Update `DEFAULT_GLOBAL_SETTINGS` in the same file.
3. Add an updater function in `src/renderer/stores/globalSettingsStore.ts` (e.g., `setMyNewField(value)`).
4. **CRITICAL: Update the Rust struct in `src-tauri/src/settings.rs`.**
   - Add the field with snake_case naming (or `#[serde(rename = "camelCaseName")]`).
   - Mark optional fields with `#[serde(default)]` so legacy settings files still load.
   - Match the TS type: `string` → `String`, `number` → `f64` or `i64`, `boolean` → `bool`, optional → `Option<T>`.
   - Class the field in `FIELD_CLASSES` (public, host-owned, host-private or secret) and, if not public, in `remote_view` / `merge_remote_write`; host-private (a path on the host) is blanked in the remote view and kept on a remote write. A test fails until every JSON path is classed.
5. Add a `sharedSetting` entry to the category's file in `components/UI/settings/registry/` (`restart: true` if it applies only after a restart). Its `fileKeys` are required (see below). A setting the Mods screen owns gets its control in `SettingsModsTab.tsx`; a value with no registry entry that a settings file should hold goes into `services/unregisteredSettings.ts`.

After editing, `pnpm run typecheck` (TS) and `cargo check` in `src-tauri/` (Rust) will both surface mistakes, but the silent-drop bug only fails at runtime when a user saves and reloads.

### `fileKeys`

Every entry names the dotted path of each value it writes, as a settings file holds it (`['graphics.enableShadows']`; a Main/Insets pair names the main view's key first), and export and import read them from there.

Use `'machine'` for a setting of one machine that no file holds, and add its id to `MACHINE_ONLY` in `registry/fileKeys.test.ts`, which proves every entry's keys. Keys and tokens are panels, never entries with `fileKeys`.

### Registry flags

- `advanced: true`: an expert setting, tagged Expert and left off its page while "Show advanced" is off, unless it is changed. Search still finds it.
- `restart: true`: applies only after a restart; the row is tagged Needs restart, and while it differs from the value the app started with, the drawer header and the row offer Restart now (`settings/restartWait.ts`).
- `scope` comes from the helper (`deviceSetting` is `device`, `sharedSetting` is `shared`): it decides the All devices or This device tag, and a shared row is read-only in a remote browser.
- `unlabelled: true` (a `PanelItem`): for a panel that shows its label nowhere, or not always as a heading, so search results write it above the panel.

## Step 3: Verify

- Run `pnpm run typecheck` to verify TS-side correctness.
- For global settings, run `cd src-tauri && cargo check` to verify Rust-side correctness.
- For migrations, manually load a settings file from a previous version and verify the new field gets its default.
- Optional: invoke the `tauri-settings-bridge-reviewer` agent to diff the TS interface against the Rust struct.

## Common mistakes to call out

- Forgetting to bump `version` in `settingsStore.ts` after adding a per-browser field — existing users' settings will never get the new default.
- Forgetting `#[serde(default)]` in Rust — legacy settings files fail to deserialize entirely.
- Mismatched serde rename — Rust field exists, but `#[serde(rename = "xxx")]` doesn't match the TS field name, so the field round-trips through `null`.
- Adding the entry to the wrong category — when in doubt, check which registry file holds the related settings.
