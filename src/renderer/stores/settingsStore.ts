import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { QUALITY_LEVELS, SETTINGS_PRESETS } from '@/constants'
import type {
  BuildingEffects,
  QualityLevel,
  QualityValues,
  SettingsPreset,
  ShownQualityLevel,
  WeatherQualityPreset,
} from '@/types'
import { checkedBuildingShadows, flatBuildingShadows, withBuildingShadows } from '@/utils/buildingShadows'
import { isBuildings3D, withBuildings3D } from '@/utils/buildings3D'
import { defaultSettingsPreset, presetApplied } from '@/utils/devicePreset'
import { matchQualityLevel, type QualitySettingsGroups, qualityValuesOf, withQualityValues } from '@/utils/qualityLevel'
import { isInsetContext, isTauri, pageStorage } from '@/utils/tauriApi'
import { isWeatherQualityPreset } from '@/utils/weatherStage'
import type {
  AdvancedSettings,
  AircraftSettings,
  Buildings3D,
  CameraSettings,
  CesiumSettings,
  FSLTLSettings,
  GraphicsSettings,
  InsetGraphicsSettings,
  MemorySettings,
  RealTrafficSettings,
  UISettings,
  VnasSettings,
  WeatherSettings,
} from '../types/settings'
import { DEFAULT_INSET_GRAPHICS_SETTINGS, DEFAULT_SETTINGS } from '../types/settings'

/**
 * This device's preset, asked once per page: a window that crosses a width limit
 * changes neither the defaults nor what Settings calls changed.
 */
const DEVICE_PRESET = SETTINGS_PRESETS[defaultSettingsPreset()]

/**
 * The graphics quality level a new install starts at, and the one a reset gives it:
 * High in the desktop app, whatever touch screen the machine reports, since the app
 * runs only on desktops; in a remote browser, the device preset's level
 * (`SETTINGS_PRESETS`): High on a desktop, Medium on an iPad or tablet, Low on a
 * phone. Outside a browser (a test run in Node), where there is no device to ask,
 * it is High.
 *
 * @returns The quality level a new or reset install takes
 */
export function defaultQualityLevel(): QualityLevel {
  return DEVICE_PRESET.level
}

/**
 * The settings as they stand untouched at a quality level: the level's values, this
 * device's replay length, and `DEFAULT_SETTINGS` for the rest. A new install and a
 * reset take them at the default level; Settings compares a setting with them to
 * tell whether the user changed it.
 *
 * @param level - The quality level whose values to take
 * @returns The settings groups at that level
 */
export function settingsAtLevel(level: QualityLevel): typeof DEFAULT_SETTINGS {
  const groups = withQualityValues(DEFAULT_SETTINGS, QUALITY_LEVELS[level])
  const { maxReplayDurationMinutes } = DEVICE_PRESET
  return { ...DEFAULT_SETTINGS, ...groups, memory: { ...groups.memory, maxReplayDurationMinutes } }
}

/** What an import writes: its groups, and the quality level when the settings then match one */
export function withImportedLevel(
  state: QualitySettingsGroups,
  imported: Partial<typeof DEFAULT_SETTINGS>,
): Partial<typeof DEFAULT_SETTINGS> & { chosenQualityLevel?: QualityLevel } {
  const level = matchQualityLevel({ ...state, ...imported })
  return level === 'custom' ? imported : { ...imported, chosenQualityLevel: level }
}

/**
 * The weather stage quality a new install starts at, and the one a reset or a
 * settings migration gives it: the default quality level's.
 *
 * @returns The `weather.stageQuality` a new or reset install takes
 */
export function defaultWeatherQuality(): WeatherQualityPreset {
  return QUALITY_LEVELS[defaultQualityLevel()].weather.stageQuality
}

/**
 * The building detail a new install starts at, and the one a reset or a settings
 * migration gives it: the default quality level's.
 *
 * @returns The `cesium.buildingEffects` a new or reset install takes
 */
export function defaultBuildingEffects(): BuildingEffects {
  return QUALITY_LEVELS[defaultQualityLevel()].cesium.buildingEffects
}

/**
 * Extended SettingsStore interface with preset support
 */
interface SettingsStoreWithPresets {
  cesium: CesiumSettings
  graphics: GraphicsSettings
  camera: CameraSettings
  weather: WeatherSettings
  memory: MemorySettings
  aircraft: AircraftSettings
  ui: UISettings
  fsltl: FSLTLSettings
  realtraffic: RealTrafficSettings
  advanced: AdvancedSettings
  vnas: VnasSettings
  customQuality: QualityValues | null
  /** The level last applied or imported, never Custom; a single changed setting leaves it, so "changed" compares with it */
  chosenQualityLevel: QualityLevel

  updateCesiumSettings: (updates: Partial<CesiumSettings>) => void
  updateGraphicsSettings: (updates: Partial<GraphicsSettings>) => void
  updateCameraSettings: (updates: Partial<CameraSettings>) => void
  updateWeatherSettings: (updates: Partial<WeatherSettings>) => void
  updateMemorySettings: (updates: Partial<MemorySettings>) => void
  updateAircraftSettings: (updates: Partial<AircraftSettings>) => void
  updateUISettings: (updates: Partial<UISettings>) => void
  updateFSLTLSettings: (updates: Partial<FSLTLSettings>) => void
  updateRealTrafficSettings: (updates: Partial<RealTrafficSettings>) => void
  updateAdvancedSettings: (updates: Partial<AdvancedSettings>) => void
  updateVnasSettings: (updates: Partial<VnasSettings>) => void
  resetToDefaults: () => void
  importSettings: (json: string) => boolean
  applyPreset: (preset: SettingsPreset) => void
  applyQualityLevel: (level: ShownQualityLevel) => void
}

// biome-ignore lint/suspicious/noExplicitAny: migrations pass along arbitrary persisted state
type MigrationStep = (state: any) => any

// ============================================================================
// MIGRATIONS WITH CUSTOM LOGIC
// ============================================================================
// Only explicit migrations are needed when:
// 1. Converting from flat to grouped structure (v1 → v2)
// 2. Renaming/splitting a field (v7: modelBrightness → builtin/fsltl)
// 3. Conditionally updating a value (v12: increase cache if user never changed it)
// 4. Changing defaults for existing users (v25: shadow/night defaults)
//
// For simple "add new setting with default value" changes:
// 1. Add the field to the interface in types/settings.ts
// 2. Add the default value to DEFAULT_SETTINGS in types/settings.ts
// 3. Bump the persist `version` below (in the store's options)
// That's it - the repair step merges defaults automatically.
// ============================================================================

/** Ordered [version, migration] steps; a stored state older than a version runs its step */
const MIGRATIONS: readonly (readonly [version: number, run: MigrationStep])[] = [
  [2, migrateFlatStructure],
  [7, migrateModelBrightness],
  [12, migrateTileCacheSize],
  [25, migrateShadowAndNightDefaults],
  [31, migrateHighQualityInsets],
  [32, migrateInsetGraphicsToggle],
  [39, migrateWeatherQuality],
  [40, migrateBuildingEffects],
  [42, migrateInsetTerrainAndCache],
  [45, migrateChosenQualityLevel],
  [46, dropSettingsModalPosition],
  [47, dropCameraNearPlane],
  [48, addShowAdvancedSettings],
  [49, migrateBuildings3D],
  [52, migrateBuildingShadows],
]

/**
 * Settings store with grouped structure
 *
 * Organizes settings into domain-specific groups for better discoverability:
 * - cesium: Globe, terrain, lighting, time
 * - graphics: Shadows, anti-aliasing, post-processing
 * - camera: FOV, speeds, sensitivity
 * - weather: Fog, clouds, visibility effects
 * - memory: Caching, data radius
 * - aircraft: Display modes, orientation emulation
 * - ui: Theme, panel visibility
 *
 * Migration: Old flat localStorage will be auto-converted to grouped structure
 * on first load. The migration preserves all user settings.
 *
 * @example
 * ```typescript
 * // Access grouped settings
 * const { cesium, graphics } = useSettingsStore()
 * console.log(cesium.terrainQuality)  // 1-5
 * console.log(graphics.enableShadows)  // boolean
 *
 * // Update settings (partial updates supported)
 * updateCesiumSettings({ terrainQuality: 4, enableLighting: true })
 * updateGraphicsSettings({ enableShadows: false })
 * ```
 */
/** The `ui` group `next` with the answered scenery prompts of `current`, which no reset or import brings back */
function keepingSceneryAnswers(next: typeof DEFAULT_SETTINGS.ui, current: typeof DEFAULT_SETTINGS.ui) {
  const { sceneryBannerDismissed, sceneryAnnounced } = current
  return { ...next, sceneryBannerDismissed, sceneryAnnounced }
}

export const useSettingsStore = create<SettingsStoreWithPresets>()(
  persist(
    (set, get) => ({
      // DEFAULT_SETTINGS keeps existing users' values for migrations and import; only a new install or a reset writes the device's quality level.
      ...settingsAtLevel(defaultQualityLevel()),
      customQuality: null,
      chosenQualityLevel: defaultQualityLevel(),

      // ========================================================================
      // UPDATE FUNCTIONS (Group-based)
      // ========================================================================

      updateCesiumSettings: (updates: Partial<CesiumSettings>) =>
        set((state) => ({
          cesium: { ...state.cesium, ...updates },
        })),

      updateGraphicsSettings: (updates: Partial<GraphicsSettings>) =>
        set((state) => ({
          graphics: {
            ...state.graphics,
            ...updates,
            // Validate enum values
            ...(updates.msaaSamples !== undefined && {
              msaaSamples: [1, 2, 4, 8].includes(updates.msaaSamples)
                ? updates.msaaSamples
                : state.graphics.msaaSamples,
            }),
            ...(updates.shadowMapSize !== undefined && {
              shadowMapSize: [1024, 2048, 4096, 8192].includes(updates.shadowMapSize)
                ? updates.shadowMapSize
                : state.graphics.shadowMapSize,
            }),
            // Clamp numeric values
            ...(updates.shadowMaxDistance !== undefined && {
              shadowMaxDistance: Math.max(100, Math.min(20000, updates.shadowMaxDistance)),
            }),
            ...(updates.shadowDarkness !== undefined && {
              shadowDarkness: Math.max(0, Math.min(1, updates.shadowDarkness)),
            }),
            // Advanced shadow bias settings
            ...(updates.shadowDepthBias !== undefined && {
              shadowDepthBias: Math.max(0.00001, Math.min(0.01, updates.shadowDepthBias)),
            }),
            ...(updates.shadowPolygonOffsetFactor !== undefined && {
              shadowPolygonOffsetFactor: Math.max(0.1, Math.min(5.0, updates.shadowPolygonOffsetFactor)),
            }),
            ...(updates.shadowPolygonOffsetUnits !== undefined && {
              shadowPolygonOffsetUnits: Math.max(0.1, Math.min(10.0, updates.shadowPolygonOffsetUnits)),
            }),
            // Model brightness - separate sliders for built-in and FSLTL models
            ...(updates.builtinModelBrightness !== undefined && {
              builtinModelBrightness: Math.max(0.5, Math.min(3.0, updates.builtinModelBrightness)),
            }),
            ...(updates.fsltlModelBrightness !== undefined && {
              fsltlModelBrightness: Math.max(0.5, Math.min(3.0, updates.fsltlModelBrightness)),
            }),
          },
        })),

      updateCameraSettings: (updates: Partial<CameraSettings>) =>
        set((state) => ({
          camera: {
            ...state.camera,
            ...updates,
            // Clamp numeric values
            ...(updates.defaultFov !== undefined && {
              defaultFov: Math.max(10, Math.min(120, updates.defaultFov)),
            }),
            ...(updates.cameraSpeed !== undefined && {
              cameraSpeed: Math.max(1, Math.min(10, updates.cameraSpeed)),
            }),
            ...(updates.mouseSensitivity !== undefined && {
              mouseSensitivity: Math.max(0.1, Math.min(2.0, updates.mouseSensitivity)),
            }),
            ...(updates.joystickSensitivity !== undefined && {
              joystickSensitivity: Math.max(1, Math.min(10, updates.joystickSensitivity)),
            }),
          },
        })),

      updateWeatherSettings: (updates: Partial<WeatherSettings>) =>
        set((state) => ({
          weather: {
            ...state.weather,
            ...updates,
            // Clamp numeric values
            ...(updates.cloudOpacity !== undefined && {
              cloudOpacity: Math.max(0.3, Math.min(0.8, updates.cloudOpacity)),
            }),
            ...(updates.fogIntensity !== undefined && {
              fogIntensity: Math.max(0.5, Math.min(2.0, updates.fogIntensity)),
            }),
            ...(updates.visibilityScale !== undefined && {
              visibilityScale: Math.max(0.5, Math.min(2.0, updates.visibilityScale)),
            }),
            ...(updates.precipitationIntensity !== undefined && {
              precipitationIntensity: Math.max(0.5, Math.min(2.0, updates.precipitationIntensity)),
            }),
          },
        })),

      updateMemorySettings: (updates: Partial<MemorySettings>) =>
        set((state) => ({
          memory: {
            ...state.memory,
            ...updates,
            // Clamp numeric values
            ...(updates.inMemoryTileCacheSize !== undefined && {
              inMemoryTileCacheSize: Math.max(50, Math.min(5000, Math.round(updates.inMemoryTileCacheSize))),
            }),
            ...(updates.diskCacheSizeGB !== undefined && {
              diskCacheSizeGB: Math.max(0.1, Math.min(10, updates.diskCacheSizeGB)),
            }),
            ...(updates.aircraftDataRadiusNM !== undefined && {
              aircraftDataRadiusNM: Math.max(10, Math.min(500, Math.round(updates.aircraftDataRadiusNM))),
            }),
            ...(updates.maxReplayDurationMinutes !== undefined && {
              maxReplayDurationMinutes: Math.max(1, Math.min(60, Math.round(updates.maxReplayDurationMinutes))),
            }),
          },
        })),

      updateAircraftSettings: (updates: Partial<AircraftSettings>) =>
        set((state) => ({
          aircraft: {
            ...state.aircraft,
            ...updates,
            // Clamp numeric values
            ...(updates.labelVisibilityDistance !== undefined && {
              labelVisibilityDistance: Math.max(1, Math.min(100, updates.labelVisibilityDistance)),
            }),
            ...(updates.maxAircraftDisplay !== undefined && {
              maxAircraftDisplay: Math.max(10, Math.min(1000, updates.maxAircraftDisplay)),
            }),
            ...(updates.orientationIntensity !== undefined && {
              orientationIntensity: Math.max(0.25, Math.min(1.5, updates.orientationIntensity)),
            }),
            ...(updates.datablockFontSize !== undefined && {
              datablockFontSize: Math.max(8, Math.min(20, Math.round(updates.datablockFontSize))),
            }),
          },
        })),

      updateUISettings: (updates: Partial<UISettings>) =>
        set((state) => ({
          ui: { ...state.ui, ...updates },
        })),

      updateFSLTLSettings: (updates: Partial<FSLTLSettings>) =>
        set((state) => ({
          fsltl: { ...state.fsltl, ...updates },
        })),

      updateRealTrafficSettings: (updates: Partial<RealTrafficSettings>) =>
        set((state) => ({
          realtraffic: {
            ...state.realtraffic,
            ...updates,
            // Clamp radiusNm to valid range
            ...(updates.radiusNm !== undefined && {
              radiusNm: Math.max(10, Math.min(200, updates.radiusNm)),
            }),
          },
        })),

      updateAdvancedSettings: (updates: Partial<AdvancedSettings>) =>
        set((state) => ({
          advanced: { ...state.advanced, ...updates },
        })),

      updateVnasSettings: (updates: Partial<VnasSettings>) =>
        set((state) => ({
          vnas: { ...state.vnas, ...updates },
        })),

      // ========================================================================
      // RESET TO DEFAULTS
      // ========================================================================

      resetToDefaults: () =>
        set((state) => {
          const level = defaultQualityLevel()
          return {
            ...settingsAtLevel(level),
            ui: keepingSceneryAnswers(DEFAULT_SETTINGS.ui, state.ui),
            customQuality: null,
            chosenQualityLevel: level,
          }
        }),

      // ========================================================================
      // IMPORT
      // ========================================================================

      importSettings: (json: string) => {
        try {
          const imported = JSON.parse(json)

          // Validate it's an object
          if (typeof imported !== 'object' || imported === null) {
            return false
          }

          // If it's the old flat structure, migrate it
          if ('cesiumIonToken' in imported && !('cesium' in imported)) {
            const migrated = migrateOldSettings(imported)
            const ui = keepingSceneryAnswers(migrated.ui, get().ui)
            const graphics = checkedBuildingShadows(migrated.graphics)
            set(withImportedLevel(get(), { ...migrated, cesium: checkedBuildings3D(migrated.cesium), graphics, ui }))
            return true
          }

          // New grouped structure - validate and apply
          const updates: Partial<typeof DEFAULT_SETTINGS> = {}

          if (imported.cesium && typeof imported.cesium === 'object') {
            updates.cesium = checkedBuildings3D({ ...DEFAULT_SETTINGS.cesium, ...withBuildings3D(imported.cesium) })
          }
          if (imported.graphics && typeof imported.graphics === 'object') {
            const graphics = withoutCameraNearPlane(withBuildingShadows(imported.graphics))
            updates.graphics = checkedBuildingShadows({ ...DEFAULT_SETTINGS.graphics, ...graphics })
          }
          if (imported.camera && typeof imported.camera === 'object') {
            updates.camera = { ...DEFAULT_SETTINGS.camera, ...imported.camera }
          }
          if (imported.weather && typeof imported.weather === 'object') {
            updates.weather = {
              ...DEFAULT_SETTINGS.weather,
              ...imported.weather,
              stageQuality: isWeatherQualityPreset(imported.weather.stageQuality)
                ? imported.weather.stageQuality
                : defaultWeatherQuality(),
            }
          }
          if (imported.memory && typeof imported.memory === 'object') {
            updates.memory = { ...DEFAULT_SETTINGS.memory, ...imported.memory }
          }
          if (imported.aircraft && typeof imported.aircraft === 'object') {
            updates.aircraft = { ...DEFAULT_SETTINGS.aircraft, ...imported.aircraft }
          }
          if (imported.ui && typeof imported.ui === 'object') {
            updates.ui = { ...DEFAULT_SETTINGS.ui, ...imported.ui }
          }
          if (imported.fsltl && typeof imported.fsltl === 'object') {
            updates.fsltl = { ...DEFAULT_SETTINGS.fsltl, ...imported.fsltl }
          }
          if (imported.realtraffic && typeof imported.realtraffic === 'object') {
            updates.realtraffic = { ...DEFAULT_SETTINGS.realtraffic, ...imported.realtraffic }
          }
          if (imported.advanced && typeof imported.advanced === 'object') {
            updates.advanced = { ...DEFAULT_SETTINGS.advanced, ...imported.advanced }
          }
          if (imported.vnas && typeof imported.vnas === 'object') {
            updates.vnas = { ...DEFAULT_SETTINGS.vnas, ...imported.vnas }
          }

          const { ui } = get()
          set(withImportedLevel(get(), { ...updates, ui: keepingSceneryAnswers(updates.ui ?? ui, ui) }))
          return true
        } catch {
          return false
        }
      },

      // ========================================================================
      // QUALITY LEVELS
      // ========================================================================

      applyQualityLevel: (level: ShownQualityLevel) =>
        set((state) => {
          if (level === 'custom') {
            if (matchQualityLevel(state) !== 'custom' && state.customQuality) {
              return withQualityValues(state, state.customQuality)
            }
            return state
          }
          const values = QUALITY_LEVELS[level]
          const kept = matchQualityLevel(state) === 'custom' ? { customQuality: qualityValuesOf(state) } : {}
          return { ...withQualityValues(state, values), ...kept, chosenQualityLevel: level }
        }),

      // ========================================================================
      // PRESETS
      // ========================================================================

      applyPreset: (presetName: SettingsPreset) => {
        const preset = SETTINGS_PRESETS[presetName]
        if (!preset) return

        set((state) => {
          const next = presetApplied(state, presetName)
          const kept = matchQualityLevel(state) === 'custom' ? { customQuality: qualityValuesOf(state) } : {}
          return { ...next, ...kept, chosenQualityLevel: preset.level }
        })
      },
    }),
    {
      name: 'settings-store',
      storage: createJSONStorage(pageStorage),
      version: 52,
      migrate: (persistedState: unknown, version: number) => {
        // biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
        let state: any = persistedState

        for (const [targetVersion, run] of MIGRATIONS) {
          if (version < targetVersion) {
            state = run(state)
          }
        }

        return repairSettings(state) as SettingsStoreWithPresets
      },
    },
  ),
)

/**
 * Outside the desktop app, stores an untouched first default right after creation,
 * so the device it was computed for does not move it on a later load. In the desktop
 * app the defaults do not depend on the device, and `globalSettingsStore` reads a
 * stored settings-store as an old install's, so nothing is written there. An inset leaves
 * the first defaults to the main window.
 */
function storeFirstDefaults(): void {
  if (typeof window === 'undefined' || isInsetContext()) return
  try {
    if (typeof window.localStorage === 'undefined' || isTauri()) return
    if (window.localStorage.getItem('settings-store') !== null) return
    useSettingsStore.setState({})
  } catch (error) {
    console.warn('[Settings] First defaults were not stored:', error)
  }
}

storeFirstDefaults()

/** v1 → v2: Convert flat structure to grouped structure */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function migrateFlatStructure(state: any): any {
  console.log('[Settings] Migrating from flat structure (v1) to grouped structure (v2)')
  return migrateOldSettings(state)
}

/** v6 → v7: Split modelBrightness into separate builtin/fsltl settings */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function migrateModelBrightness(state: any): any {
  console.log('[Settings] Migrating v6 to v7: splitting model brightness into built-in and FSLTL')
  const oldBrightness = state.graphics?.modelBrightness ?? 1.0
  return {
    ...state,
    graphics: {
      ...state.graphics,
      builtinModelBrightness: oldBrightness,
      fsltlModelBrightness: DEFAULT_SETTINGS.graphics.fsltlModelBrightness,
    },
  }
}

/** v11 → v12: Increase default tile cache, but preserve user's value if they lowered it */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function migrateTileCacheSize(state: any): any {
  console.log('[Settings] Migrating v11 to v12: increasing default tile cache size')
  const currentCache = state.memory?.inMemoryTileCacheSize ?? 500
  // Only increase if user was at or above the old default (500)
  if (currentCache >= 500) {
    return {
      ...state,
      memory: { ...state.memory, inMemoryTileCacheSize: 2000 },
    }
  }
  return state
}

/** v24 → v25: Change defaults for existing users (shadow/night darkening) */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function migrateShadowAndNightDefaults(state: any): any {
  console.log('[Settings] Migrating v24 to v25: changing shadow and night darkening defaults')
  return {
    ...state,
    graphics: {
      ...state.graphics,
      aircraftShadowsOnly: true,
      enableNightDarkening: false,
    },
  }
}

/** v30 → v31: Convert highQualityInsets boolean to insetGraphics object */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function migrateHighQualityInsets(state: any): any {
  console.log('[Settings] Migrating v30 to v31: converting highQualityInsets to insetGraphics settings')
  const hadHighQuality = state.graphics?.highQualityInsets ?? false
  // If user had highQualityInsets enabled, convert to "match main viewport" settings
  const insetGraphics: InsetGraphicsSettings = hadHighQuality
    ? {
        enabled: true,
        buildings: true,
        shadows: true,
        silhouettes: true,
        msaa: 'match',
        terrain: 'match',
        cache: 'match',
        preloadTiles: true,
        maxFramerate: 'match',
      }
    : DEFAULT_INSET_GRAPHICS_SETTINGS

  const migrated = {
    ...state,
    graphics: {
      ...state.graphics,
      insetGraphics,
    },
  }
  // Remove old highQualityInsets property
  delete migrated.graphics.highQualityInsets
  return migrated
}

/**
 * v31 → v32: Remove insetGraphics.enabled master toggle - now individual settings control insets directly.
 * If enabled was false, ensure all individual settings are set to minimal (main viewport only)
 */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function migrateInsetGraphicsToggle(state: any): any {
  console.log('[Settings] Migrating v31 to v32: removing insetGraphics.enabled master toggle')
  const insetGraphics = state.graphics?.insetGraphics
  if (!(insetGraphics && !insetGraphics.enabled)) return state
  // User had "performance mode" - set all individual settings to minimal
  return {
    ...state,
    graphics: {
      ...state.graphics,
      insetGraphics: {
        ...insetGraphics,
        buildings: false,
        shadows: false,
        silhouettes: false,
        msaa: 'low',
        terrain: 'low',
        cache: 'minimal',
        preloadTiles: false,
        maxFramerate: 60, // Reasonable default for performance mode
      },
    },
  }
}

/**
 * v38 → v39: Weather stage quality preset for this device's class (iPad Medium, phone Low, desktop High;
 * the desktop app stays High, whatever touch screen the machine reports)
 */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function migrateWeatherQuality(state: any): any {
  const stageQuality = defaultWeatherQuality()
  console.log(`[Settings] Migrating v38 to v39: weather quality ${stageQuality} for this device`)
  return { ...state, weather: { ...state.weather, stageQuality } }
}

/**
 * Gives a persisted state this device's default building detail: the v39 → v40 migration.
 */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function migrateBuildingEffects(state: any): any {
  const buildingEffects = defaultBuildingEffects()
  console.log(`[Settings] Migrating v39 to v40: building effects ${buildingEffects} for this device`)
  return { ...state, cesium: { ...state.cesium, buildingEffects } }
}

/**
 * v41 → v42: Insets used the main view's terrain detail and tile cache whatever their own settings said.
 * Now that those settings work, Match Main keeps the picture as it was.
 */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function migrateInsetTerrainAndCache(state: any): any {
  console.log('[Settings] Migrating v41 to v42: inset terrain and tile cache match the main view')
  return {
    ...state,
    graphics: {
      ...state.graphics,
      insetGraphics: { ...state.graphics?.insetGraphics, terrain: 'match', cache: 'match' },
    },
  }
}

/**
 * v44 → v45: The chosen quality level, which was not stored: the level the values match once
 * repaired, or this device's default level for a mix of the user's own.
 */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function migrateChosenQualityLevel(state: any): any {
  // The levels name the 3D buildings and their shadows as today's settings do, which this state gets at later steps
  const today = stateWithBuildingShadows({ ...state, cesium: withBuildings3D(state.cesium) })
  const shown = matchQualityLevel(repairSettings(today))
  const chosenQualityLevel = shown === 'custom' ? defaultQualityLevel() : shown
  console.log(`[Settings] Migrating v44 to v45: chosen quality level ${chosenQualityLevel}`)
  return { ...state, chosenQualityLevel }
}

/** v45 → v46: The settings window became a docked drawer, so its stored position goes; the repair step adds the width */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function dropSettingsModalPosition(state: any): any {
  console.log('[Settings] Migrating v45 to v46: settings window position removed')
  const { settingsModalPosition: _position, ...ui } = state.ui ?? {}
  return { ...state, ui }
}

/** A stored or exported graphics group without the camera near plane, which older versions had as a setting */
// biome-ignore lint/suspicious/noExplicitAny: migration and import handle arbitrary state
function withoutCameraNearPlane(oldGraphics: any): any {
  const { cameraNearPlane: _near, ...graphics } = oldGraphics ?? {}
  return graphics
}

/** v46 → v47: The camera near plane is no setting any more, since nothing read it */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function dropCameraNearPlane(state: any): any {
  console.log('[Settings] Migrating v46 to v47: camera near plane removed')
  return { ...state, graphics: withoutCameraNearPlane(state.graphics) }
}

/** v47 → v48: The settings drawer leaves its advanced settings out until this device asks for them */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function addShowAdvancedSettings(state: any): any {
  console.log('[Settings] Migrating v47 to v48: advanced settings left out of the settings drawer')
  return { ...state, ui: { showAdvancedSettings: false, ...state.ui } }
}

/** The cesium values with the default for a 3D Buildings value that is none of the setting's */
function checkedBuildings3D<T extends { buildings3D?: unknown }>(cesium: T): T & { buildings3D: Buildings3D } {
  const { buildings3D } = cesium
  return { ...cesium, buildings3D: isBuildings3D(buildings3D) ? buildings3D : DEFAULT_SETTINGS.cesium.buildings3D }
}

/** The set kept for Custom with its 3D buildings switch turned into today's setting; no repair step checks it later */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function keptSetWithBuildings3D(kept: any): any {
  if (typeof kept !== 'object' || kept === null) return kept
  return { ...kept, cesium: checkedBuildings3D({ ...withBuildings3D(kept.cesium) }) }
}

/** v48 → v49: The 3D buildings switch became a choice of three: on is All, and off stays Off */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function migrateBuildings3D(state: any): any {
  console.log('[Settings] Migrating v48 to v49: 3D buildings are all, the tower cab only or off')
  const migrated = { ...state, cesium: withBuildings3D(state.cesium) }
  return 'customQuality' in state
    ? { ...migrated, customQuality: keptSetWithBuildings3D(state.customQuality) }
    : migrated
}

/** A state with its older switch as building shadows: on where it was off or where a quality level then matches */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function stateWithBuildingShadows(state: any): any {
  if (!('aircraftShadowsOnly' in (state.graphics ?? {}))) return state
  const { aircraftShadowsOnly, ...graphics } = state.graphics
  const on = { ...state, graphics: { ...graphics, buildingShadows: true } }
  if (aircraftShadowsOnly === false || matchQualityLevel(repairSettings(on)) !== 'custom') return on
  return { ...state, graphics: { ...graphics, buildingShadows: false } }
}

/** v51 → v52: Aircraft Shadows Only became Building Shadows; the set kept for Custom takes the opposite of its switch */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function migrateBuildingShadows(state: any): any {
  console.log('[Settings] Migrating v51 to v52: building shadows replace aircraft shadows only')
  const { customQuality: kept } = state
  const customQuality = kept && { ...kept, graphics: withBuildingShadows(kept.graphics) }
  return { ...stateWithBuildingShadows(state), ...(kept && { customQuality }) }
}

// ============================================================================
// REPAIR STEP: Fills missing settings from the defaults
// ============================================================================
/** The string entries of a stored array, or null when the stored value is not an array */
function stringsOf(value: unknown): string[] | null {
  return Array.isArray(value) ? value.filter((entry) => typeof entry === 'string') : null
}

// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary persisted state
function repairSettings(state: any): any {
  return {
    ...state,
    cesium: checkedBuildings3D({ ...DEFAULT_SETTINGS.cesium, ...state.cesium }),
    graphics: {
      ...DEFAULT_SETTINGS.graphics,
      ...state.graphics,
      // Deep merge nested objects that may have new fields
      insetGraphics: { ...DEFAULT_INSET_GRAPHICS_SETTINGS, ...state.graphics?.insetGraphics },
    },
    camera: { ...DEFAULT_SETTINGS.camera, ...state.camera },
    weather: {
      ...DEFAULT_SETTINGS.weather,
      ...state.weather,
      stageQuality: isWeatherQualityPreset(state.weather?.stageQuality)
        ? state.weather.stageQuality
        : defaultWeatherQuality(),
    },
    memory: { ...DEFAULT_SETTINGS.memory, ...state.memory },
    fsltl: { ...DEFAULT_SETTINGS.fsltl, ...state.fsltl },
    aircraft: { ...DEFAULT_SETTINGS.aircraft, ...state.aircraft },
    ui: {
      ...DEFAULT_SETTINGS.ui,
      ...state.ui,
      sceneryBannerDismissed: stringsOf(state.ui?.sceneryBannerDismissed) ?? [],
      sceneryAnnounced: stringsOf(state.ui?.sceneryAnnounced),
    },
    realtraffic: { ...DEFAULT_SETTINGS.realtraffic, ...state.realtraffic },
    advanced: { ...DEFAULT_SETTINGS.advanced, ...state.advanced },
    vnas: { ...DEFAULT_SETTINGS.vnas, ...state.vnas },
  }
}

/**
 * The 3D Buildings value for the switch of a flat state: the default for a missing one. A value that was neither on
 * nor off is passed on as it is, for the caller to replace or an import to refuse.
 */
function flatBuildings3D(show3DBuildings: unknown): Buildings3D {
  if (show3DBuildings === undefined || show3DBuildings === null) return DEFAULT_SETTINGS.cesium.buildings3D
  return withBuildings3D({ show3DBuildings })?.buildings3D as Buildings3D
}

/**
 * Migrate old flat settings structure to new grouped structure
 *
 * Preserves all user settings during migration from v1 (flat) to v2 (grouped).
 * This function is called automatically on first load after upgrading.
 *
 * @param oldSettings - Old flat settings object from localStorage
 * @returns New grouped settings object
 */
// biome-ignore lint/suspicious/noExplicitAny: migration handles arbitrary old settings format
export function migrateOldSettings(oldSettings: any): typeof DEFAULT_SETTINGS {
  return {
    cesium: {
      cesiumIonToken: oldSettings.cesiumIonToken ?? DEFAULT_SETTINGS.cesium.cesiumIonToken,
      terrainQuality: oldSettings.terrainQuality ?? DEFAULT_SETTINGS.cesium.terrainQuality,
      enableLighting: oldSettings.enableLighting ?? DEFAULT_SETTINGS.cesium.enableLighting,
      buildings3D: flatBuildings3D(oldSettings.show3DBuildings),
      showCabFromOutside: DEFAULT_SETTINGS.cesium.showCabFromOutside,
      buildingQuality: oldSettings.buildingQuality ?? DEFAULT_SETTINGS.cesium.buildingQuality,
      buildingEffects: defaultBuildingEffects(),
      timeMode: oldSettings.timeMode ?? DEFAULT_SETTINGS.cesium.timeMode,
      fixedTimeHour: oldSettings.fixedTimeHour ?? DEFAULT_SETTINGS.cesium.fixedTimeHour,
      enableTerrainFlattening: oldSettings.enableTerrainFlattening ?? DEFAULT_SETTINGS.cesium.enableTerrainFlattening,
      terrainBlendDistance: oldSettings.terrainBlendDistance ?? DEFAULT_SETTINGS.cesium.terrainBlendDistance,
    },
    graphics: {
      msaaSamples: oldSettings.msaaSamples ?? DEFAULT_SETTINGS.graphics.msaaSamples,
      enableFxaa: oldSettings.enableFxaa ?? DEFAULT_SETTINGS.graphics.enableFxaa,
      enableHdr: oldSettings.enableHdr ?? DEFAULT_SETTINGS.graphics.enableHdr,
      enableLogDepth: oldSettings.enableLogDepth ?? DEFAULT_SETTINGS.graphics.enableLogDepth,
      enableGroundAtmosphere: oldSettings.enableGroundAtmosphere ?? DEFAULT_SETTINGS.graphics.enableGroundAtmosphere,
      showMoon: DEFAULT_SETTINGS.graphics.showMoon,
      enableAmbientOcclusion: oldSettings.enableAmbientOcclusion ?? DEFAULT_SETTINGS.graphics.enableAmbientOcclusion,
      enableAircraftSilhouettes:
        oldSettings.enableAircraftSilhouettes ?? DEFAULT_SETTINGS.graphics.enableAircraftSilhouettes,
      enableShadows: oldSettings.enableShadows ?? DEFAULT_SETTINGS.graphics.enableShadows,
      shadowMapSize: oldSettings.shadowMapSize ?? DEFAULT_SETTINGS.graphics.shadowMapSize,
      shadowMaxDistance: oldSettings.shadowMaxDistance ?? DEFAULT_SETTINGS.graphics.shadowMaxDistance,
      shadowDarkness: oldSettings.shadowDarkness ?? DEFAULT_SETTINGS.graphics.shadowDarkness,
      shadowSoftness: oldSettings.shadowSoftness ?? DEFAULT_SETTINGS.graphics.shadowSoftness,
      shadowFadingEnabled: oldSettings.shadowFadingEnabled ?? DEFAULT_SETTINGS.graphics.shadowFadingEnabled,
      shadowNormalOffset: oldSettings.shadowNormalOffset ?? DEFAULT_SETTINGS.graphics.shadowNormalOffset,
      buildingShadows: flatBuildingShadows(oldSettings.aircraftShadowsOnly),
      shadowDepthBias: oldSettings.shadowDepthBias ?? DEFAULT_SETTINGS.graphics.shadowDepthBias,
      shadowPolygonOffsetFactor:
        oldSettings.shadowPolygonOffsetFactor ?? DEFAULT_SETTINGS.graphics.shadowPolygonOffsetFactor,
      shadowPolygonOffsetUnits:
        oldSettings.shadowPolygonOffsetUnits ?? DEFAULT_SETTINGS.graphics.shadowPolygonOffsetUnits,
      builtinModelBrightness:
        oldSettings.builtinModelBrightness ??
        oldSettings.modelBrightness ??
        DEFAULT_SETTINGS.graphics.builtinModelBrightness,
      builtinModelTintColor: oldSettings.builtinModelTintColor ?? DEFAULT_SETTINGS.graphics.builtinModelTintColor,
      fsltlModelBrightness: oldSettings.fsltlModelBrightness ?? DEFAULT_SETTINGS.graphics.fsltlModelBrightness,
      enableNightDarkening: oldSettings.enableNightDarkening ?? DEFAULT_SETTINGS.graphics.enableNightDarkening,
      nightDarkeningIntensity: oldSettings.nightDarkeningIntensity ?? DEFAULT_SETTINGS.graphics.nightDarkeningIntensity,
      aircraftNightVisibility: oldSettings.aircraftNightVisibility ?? DEFAULT_SETTINGS.graphics.aircraftNightVisibility,
      maxFramerate: oldSettings.maxFramerate ?? DEFAULT_SETTINGS.graphics.maxFramerate,
      insetGraphics: oldSettings.highQualityInsets
        ? {
            enabled: true,
            buildings: true,
            shadows: true,
            silhouettes: true,
            msaa: 'match' as const,
            terrain: 'match' as const,
            cache: 'match' as const,
            preloadTiles: true,
            maxFramerate: 'match' as const,
          }
        : DEFAULT_SETTINGS.graphics.insetGraphics,
    },
    camera: {
      defaultFov: oldSettings.defaultFov ?? DEFAULT_SETTINGS.camera.defaultFov,
      cameraSpeed: oldSettings.cameraSpeed ?? DEFAULT_SETTINGS.camera.cameraSpeed,
      mouseSensitivity: oldSettings.mouseSensitivity ?? DEFAULT_SETTINGS.camera.mouseSensitivity,
      joystickSensitivity: oldSettings.joystickSensitivity ?? DEFAULT_SETTINGS.camera.joystickSensitivity,
      joystickCorner: oldSettings.joystickCorner ?? DEFAULT_SETTINGS.camera.joystickCorner,
      enableAutoAirportSwitch: oldSettings.enableAutoAirportSwitch ?? DEFAULT_SETTINGS.camera.enableAutoAirportSwitch,
      orbitCameraLag: oldSettings.orbitCameraLag ?? DEFAULT_SETTINGS.camera.orbitCameraLag,
      mouseInvert: DEFAULT_SETTINGS.camera.mouseInvert,
      mouseOrbitInvert: DEFAULT_SETTINGS.camera.mouseOrbitInvert,
      invertWheelZoom: DEFAULT_SETTINGS.camera.invertWheelZoom,
      touchInvert: DEFAULT_SETTINGS.camera.touchInvert,
      touchOrbitInvert: DEFAULT_SETTINGS.camera.touchOrbitInvert,
      keyboardInvert: DEFAULT_SETTINGS.camera.keyboardInvert,
      keyboardOrbitInvert: DEFAULT_SETTINGS.camera.keyboardOrbitInvert,
    },
    weather: {
      showWeatherEffects: oldSettings.showWeatherEffects ?? DEFAULT_SETTINGS.weather.showWeatherEffects,
      showCesiumFog: oldSettings.showCesiumFog ?? DEFAULT_SETTINGS.weather.showCesiumFog,
      showBabylonFog: oldSettings.showBabylonFog ?? DEFAULT_SETTINGS.weather.showBabylonFog,
      showClouds: oldSettings.showClouds ?? DEFAULT_SETTINGS.weather.showClouds,
      cloudOpacity: oldSettings.cloudOpacity ?? DEFAULT_SETTINGS.weather.cloudOpacity,
      fogIntensity: oldSettings.fogIntensity ?? DEFAULT_SETTINGS.weather.fogIntensity,
      visibilityScale: oldSettings.visibilityScale ?? DEFAULT_SETTINGS.weather.visibilityScale,
      showPrecipitation: oldSettings.showPrecipitation ?? DEFAULT_SETTINGS.weather.showPrecipitation,
      precipitationIntensity: oldSettings.precipitationIntensity ?? DEFAULT_SETTINGS.weather.precipitationIntensity,
      showGlassDroplets: DEFAULT_SETTINGS.weather.showGlassDroplets,
      showLightning:
        oldSettings.showLightning ?? oldSettings.weather?.showLightning ?? DEFAULT_SETTINGS.weather.showLightning,
      enableWeatherInterpolation:
        oldSettings.enableWeatherInterpolation ?? DEFAULT_SETTINGS.weather.enableWeatherInterpolation,
      stageQuality: defaultWeatherQuality(),
    },
    memory: {
      inMemoryTileCacheSize: oldSettings.inMemoryTileCacheSize ?? DEFAULT_SETTINGS.memory.inMemoryTileCacheSize,
      diskCacheSizeGB: oldSettings.diskCacheSizeGB ?? DEFAULT_SETTINGS.memory.diskCacheSizeGB,
      aircraftDataRadiusNM: oldSettings.aircraftDataRadiusNM ?? DEFAULT_SETTINGS.memory.aircraftDataRadiusNM,
      maxReplayDurationMinutes:
        oldSettings.maxReplayDurationMinutes ?? DEFAULT_SETTINGS.memory.maxReplayDurationMinutes,
    },
    aircraft: {
      labelVisibilityDistance: oldSettings.labelVisibilityDistance ?? DEFAULT_SETTINGS.aircraft.labelVisibilityDistance,
      maxAircraftDisplay: oldSettings.maxAircraftDisplay ?? DEFAULT_SETTINGS.aircraft.maxAircraftDisplay,
      showGroundTraffic: oldSettings.showGroundTraffic ?? DEFAULT_SETTINGS.aircraft.showGroundTraffic,
      showAirborneTraffic: oldSettings.showAirborneTraffic ?? DEFAULT_SETTINGS.aircraft.showAirborneTraffic,
      datablockMode: oldSettings.datablockMode ?? DEFAULT_SETTINGS.aircraft.datablockMode,
      orientationEmulation: oldSettings.orientationEmulation ?? DEFAULT_SETTINGS.aircraft.orientationEmulation,
      orientationIntensity: oldSettings.orientationIntensity ?? DEFAULT_SETTINGS.aircraft.orientationIntensity,
      pinFollowedAircraftToTop:
        oldSettings.pinFollowedAircraftToTop ?? DEFAULT_SETTINGS.aircraft.pinFollowedAircraftToTop,
      autoAvoidOverlaps: oldSettings.autoAvoidOverlaps ?? DEFAULT_SETTINGS.aircraft.autoAvoidOverlaps,
      leaderDistance: oldSettings.leaderDistance ?? DEFAULT_SETTINGS.aircraft.leaderDistance,
      defaultDatablockDirection:
        oldSettings.defaultDatablockDirection ?? DEFAULT_SETTINGS.aircraft.defaultDatablockDirection,
      datablockFontSize: oldSettings.datablockFontSize ?? DEFAULT_SETTINGS.aircraft.datablockFontSize,
      hideOccludedLabels: DEFAULT_SETTINGS.aircraft.hideOccludedLabels,
    },
    ui: {
      theme: oldSettings.theme ?? DEFAULT_SETTINGS.ui.theme,
      showAircraftPanel: oldSettings.showAircraftPanel ?? DEFAULT_SETTINGS.ui.showAircraftPanel,
      showMetarOverlay: oldSettings.showMetarOverlay ?? DEFAULT_SETTINGS.ui.showMetarOverlay,
      askToContributePositions: oldSettings.askToContributePositions ?? DEFAULT_SETTINGS.ui.askToContributePositions,
      deviceOptimizationPromptDismissed:
        oldSettings.deviceOptimizationPromptDismissed ?? DEFAULT_SETTINGS.ui.deviceOptimizationPromptDismissed,
      keyboardCheatsheetDismissed:
        oldSettings.keyboardCheatsheetDismissed ?? DEFAULT_SETTINGS.ui.keyboardCheatsheetDismissed,
      touchOnboardingCompleted: oldSettings.touchOnboardingCompleted ?? DEFAULT_SETTINGS.ui.touchOnboardingCompleted,
      sceneryBannerDismissed: DEFAULT_SETTINGS.ui.sceneryBannerDismissed,
      sceneryAnnounced: DEFAULT_SETTINGS.ui.sceneryAnnounced,
      aircraftPanelWidth: oldSettings.aircraftPanelWidth ?? DEFAULT_SETTINGS.ui.aircraftPanelWidth,
      aircraftPanelHeight: oldSettings.aircraftPanelHeight ?? DEFAULT_SETTINGS.ui.aircraftPanelHeight,
      aircraftPanelDockSide: oldSettings.aircraftPanelDockSide ?? DEFAULT_SETTINGS.ui.aircraftPanelDockSide,
      aircraftPanelEdgeDocked: oldSettings.aircraftPanelEdgeDocked ?? DEFAULT_SETTINGS.ui.aircraftPanelEdgeDocked,
      aircraftPanelPosition: oldSettings.aircraftPanelPosition ?? DEFAULT_SETTINGS.ui.aircraftPanelPosition,
      settingsDrawerWidth: DEFAULT_SETTINGS.ui.settingsDrawerWidth,
      showAdvancedSettings: DEFAULT_SETTINGS.ui.showAdvancedSettings,
      dockRunwayPanel: oldSettings.dockRunwayPanel ?? DEFAULT_SETTINGS.ui.dockRunwayPanel,
    },
    fsltl: {
      sourcePath: oldSettings.fsltl?.sourcePath ?? DEFAULT_SETTINGS.fsltl.sourcePath,
      outputPath: oldSettings.fsltl?.outputPath ?? DEFAULT_SETTINGS.fsltl.outputPath,
      textureScale: oldSettings.fsltl?.textureScale ?? DEFAULT_SETTINGS.fsltl.textureScale,
      enableFsltlModels: oldSettings.fsltl?.enableFsltlModels ?? DEFAULT_SETTINGS.fsltl.enableFsltlModels,
    },
    realtraffic: {
      dataSource: oldSettings.realtraffic?.dataSource ?? DEFAULT_SETTINGS.realtraffic.dataSource,
      licenseKey: oldSettings.realtraffic?.licenseKey ?? DEFAULT_SETTINGS.realtraffic.licenseKey,
      autoDetectLicense: oldSettings.realtraffic?.autoDetectLicense ?? DEFAULT_SETTINGS.realtraffic.autoDetectLicense,
      radiusNm: oldSettings.realtraffic?.radiusNm ?? DEFAULT_SETTINGS.realtraffic.radiusNm,
    },
    advanced: {
      enableInterpolationDebugLogs:
        oldSettings.advanced?.enableInterpolationDebugLogs ?? DEFAULT_SETTINGS.advanced.enableInterpolationDebugLogs,
      enableDebugCoordinateOverlay:
        oldSettings.advanced?.enableDebugCoordinateOverlay ?? DEFAULT_SETTINGS.advanced.enableDebugCoordinateOverlay,
    },
    vnas: DEFAULT_SETTINGS.vnas,
  }
}
