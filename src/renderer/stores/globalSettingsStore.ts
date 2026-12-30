/**
 * Global Settings Store
 *
 * Manages settings that are stored on the host file system and shared across
 * all browsers/devices. Unlike the regular settingsStore (which uses browser
 * localStorage), these settings persist on the host PC and are accessible
 * from remote browser connections (e.g., iPad Safari).
 *
 * Settings stored here:
 * - Cesium Ion token (shared across all devices)
 * - FSLTL configuration (file paths only make sense on host)
 * - Default airport
 * - Remote access server configuration
 *
 * @see settingsStore - Local settings (per-browser)
 * @see tauriApi.globalSettings - Tauri commands for file I/O
 */

import { create } from 'zustand'
import { listVmrFiles } from '@/services/fsltlApi'
import { VIEWPORT_MIGRATION_KEY } from '@/stores/viewport/viewportMigrations'
import type {
  DatablockDirection,
  DatablockMode,
  DataSourceType,
  FSLTLTextureScale,
  GlobalDisplaySettings,
  GlobalDisplaySettingsUpdate,
  GlobalSettings,
  GlobalViewportSettings,
  InsetDisplaySettings,
  MSFSModelSettings,
  MSFSModelSource,
  RenderingBackend,
} from '@/types'
import {
  DEFAULT_GLOBAL_DISPLAY_SETTINGS,
  DEFAULT_GLOBAL_SETTINGS,
  DEFAULT_INSET_DISPLAY_SETTINGS,
  DEFAULT_MSFS_MODEL_SETTINGS,
  MSFS_CACHE_LIMIT,
} from '@/types'
import { globalSettingsApi, isTauri } from '@/utils/tauriApi'

// Key used to track if migration from localStorage has been done
const MIGRATION_KEY = 'globalSettingsMigrationDone'
// Migration key for display settings specifically (v2 migration)
const DISPLAY_MIGRATION_KEY = 'globalSettingsDisplayMigrationDone'

/**
 * Whether this page already ran a migration. An own mark of `retry` means the migration's save is
 * not known to have succeeded, so it must run again, whatever the viewport mark says; otherwise the
 * viewport migration's mark also proves the migrations here ran, even where an older version
 * removed their own marks.
 */
function alreadyMigrated(key: string): boolean {
  const mark = localStorage.getItem(key)
  if (mark === 'retry') {
    return false
  }
  return mark !== null || localStorage.getItem(VIEWPORT_MIGRATION_KEY) !== null
}

/**
 * Check if there are settings in localStorage that should be migrated
 * Returns the migrated settings or null if no migration needed
 */
function migrateFromLocalStorage(): Partial<GlobalSettings> | null {
  // Check if migration already done
  if (localStorage.getItem(MIGRATION_KEY)) {
    return null
  }

  try {
    // Read from the settings-store key (used by Zustand persist)
    const stored = localStorage.getItem('settings-store')
    if (!stored) {
      localStorage.setItem(MIGRATION_KEY, 'true')
      return null
    }

    const parsed = JSON.parse(stored)
    const state = parsed?.state

    if (!state) {
      localStorage.setItem(MIGRATION_KEY, 'true')
      return null
    }

    const migrated: Partial<GlobalSettings> = {}
    let hasMigration = false

    // Migrate cesiumIonToken
    if (state.cesium?.cesiumIonToken) {
      migrated.cesiumIonToken = state.cesium.cesiumIonToken
      hasMigration = true
      console.log('[GlobalSettings] Migrating cesiumIonToken from localStorage')
    }

    // Migrate FSLTL settings
    if (state.fsltl) {
      migrated.fsltl = {
        sourcePath: state.fsltl.sourcePath || null,
        outputPath: state.fsltl.outputPath || null,
        textureScale: state.fsltl.textureScale || '1k',
        enableFsltlModels: state.fsltl.enableFsltlModels ?? true,
      }
      if (state.fsltl.sourcePath || state.fsltl.outputPath) {
        hasMigration = true
        console.log('[GlobalSettings] Migrating FSLTL settings from localStorage')
      }
    }

    localStorage.setItem(MIGRATION_KEY, 'true')
    return hasMigration ? migrated : null
  } catch (error) {
    console.warn('[GlobalSettings] Migration from localStorage failed:', error)
    localStorage.setItem(MIGRATION_KEY, 'true')
    return null
  }
}

/**
 * Migrate display settings from local settingsStore to global settings
 * This handles the v2 migration where display settings become global
 */
function migrateDisplaySettings(): Partial<GlobalDisplaySettings> | null {
  // Check if migration already done
  if (alreadyMigrated(DISPLAY_MIGRATION_KEY)) {
    return null
  }

  try {
    const stored = localStorage.getItem('settings-store')
    if (!stored) {
      return null
    }

    const parsed = JSON.parse(stored)
    const state = parsed?.state

    if (!state?.aircraft) {
      return null
    }

    const aircraft = state.aircraft
    const migrated: Partial<GlobalDisplaySettings> = {}
    let hasMigration = false

    // Migrate display-related aircraft settings
    if (aircraft.leaderDistance !== undefined) {
      migrated.leaderDistance = aircraft.leaderDistance
      hasMigration = true
    }
    if (aircraft.defaultDatablockDirection !== undefined) {
      migrated.defaultDatablockDirection = aircraft.defaultDatablockDirection
      hasMigration = true
    }
    if (aircraft.datablockMode !== undefined) {
      migrated.datablockMode = aircraft.datablockMode
      hasMigration = true
    }
    if (aircraft.labelVisibilityDistance !== undefined) {
      migrated.labelVisibilityDistance = aircraft.labelVisibilityDistance
      hasMigration = true
    }
    if (aircraft.showGroundTraffic !== undefined) {
      migrated.showGroundTraffic = aircraft.showGroundTraffic
      hasMigration = true
    }
    if (aircraft.showAirborneTraffic !== undefined) {
      migrated.showAirborneTraffic = aircraft.showAirborneTraffic
      hasMigration = true
    }
    if (aircraft.autoAvoidOverlaps !== undefined) {
      migrated.autoAvoidOverlaps = aircraft.autoAvoidOverlaps
      hasMigration = true
    }

    if (hasMigration) {
      console.log('[GlobalSettings] Migrating display settings from localStorage:', Object.keys(migrated))
    }

    return hasMigration ? migrated : null
  } catch (error) {
    console.warn('[GlobalSettings] Display migration from localStorage failed:', error)
    return null
  }
}

// Migration key for FSLTL to MSFS settings (v3 migration)
const MSFS_MIGRATION_KEY = 'globalSettingsMsfsMigrationDone'

/** How many times the MSFS cache folder has been chosen, so an older scan yields to a newer choice */
let cacheFolderChoices = 0

/** Record a new choice of the MSFS cache folder and return its count */
function chooseCacheFolder(): number {
  cacheFolderChoices += 1
  return cacheFolderChoices
}

/** Count the cache folder choice an update carries, if any, returning its count */
function cacheChoiceOf(updates: Partial<MSFSModelSettings>): number | undefined {
  return 'cacheDirectory' in updates ? chooseCacheFolder() : undefined
}

/** Whether a later folder choice has been made since `choice` was counted */
function choiceSuperseded(choice: number | undefined): boolean {
  return choice !== undefined && choice !== cacheFolderChoices
}

interface MsfsUpdatePlan {
  updates: Partial<MSFSModelSettings>
  scannedVmrFiles: string[] | undefined
}

/** Apply a later folder choice's precedence to this update, dropping its folder and scan when superseded */
function settledMsfsUpdate(
  updates: Partial<MSFSModelSettings>,
  choice: number | undefined,
  scannedVmrFiles: string[] | undefined,
): MsfsUpdatePlan {
  if (!choiceSuperseded(choice)) {
    return { updates, scannedVmrFiles }
  }
  const applied = { ...updates }
  delete applied.cacheDirectory
  return { updates: applied, scannedVmrFiles: undefined }
}

/**
 * The VMR files a folder holds, added to the list `existing` returns after the scan without
 * duplicates. Logs the files it adds.
 */
async function mergeVmrFilesFromFolder(folder: string, existing: () => string[]): Promise<string[]> {
  const vmrFiles = await listVmrFiles(folder)
  const current = existing()
  const existingVmrFiles = new Set(current)
  const newVmrFiles = vmrFiles.filter((f) => !existingVmrFiles.has(f))
  if (newVmrFiles.length > 0) {
    console.log('[GlobalSettings] Auto-detected VMR files:', newVmrFiles)
  }
  return [...current, ...newVmrFiles]
}

/**
 * Migrate old FSLTL settings to new MSFS model settings
 * - Copies outputPath from fsltl to msfsModels.cacheDirectory
 * - Auto-detects VMR files in the cache directory and adds to vmrFiles
 *
 * This enables smooth transition from batch-converted FSLTL models
 * to the new on-demand conversion system.
 */
async function migrateFsltlToMsfs(settings: GlobalSettings): Promise<Partial<MSFSModelSettings> | null> {
  // Skip in browser mode (MSFS features are host-only)
  if (!isTauri()) {
    return null
  }

  // Check if migration already done
  if (alreadyMigrated(MSFS_MIGRATION_KEY)) {
    return null
  }

  try {
    const updates: Partial<MSFSModelSettings> = {}
    let hasMigration = false

    // Migrate outputPath from deprecated fsltl to new msfsModels.cacheDirectory
    // Only if cacheDirectory isn't already set
    if (!settings.msfsModels.cacheDirectory && settings.fsltl.outputPath) {
      updates.cacheDirectory = settings.fsltl.outputPath
      hasMigration = true
      console.log('[GlobalSettings] Migrating FSLTL outputPath to MSFS cacheDirectory:', settings.fsltl.outputPath)
    }

    // Determine which directory to scan for VMR files
    const scanDir = updates.cacheDirectory || settings.msfsModels.cacheDirectory || settings.fsltl.outputPath

    // Auto-detect VMR files in the cache directory
    if (scanDir) {
      const existingVmrFiles = settings.msfsModels.vmrFiles || []
      const vmrFiles = await mergeVmrFilesFromFolder(scanDir, () => existingVmrFiles)
      if (vmrFiles.length > existingVmrFiles.length) {
        updates.vmrFiles = vmrFiles
        hasMigration = true
      }
    }

    return hasMigration ? updates : null
  } catch (error) {
    console.warn('[GlobalSettings] FSLTL to MSFS migration failed:', error)
    return null
  }
}

/**
 * Why the settings could not be read: the file or the host could not be reached just now, or the
 * file's content is not valid settings
 */
export type SettingsLoadFailure = 'unavailable' | 'damaged'

interface GlobalSettingsState extends GlobalSettings {
  /** Whether the store has been initialized (loaded from disk) */
  initialized: boolean

  /** Whether we're currently loading settings */
  loading: boolean

  /** Why the last read failed; null before the first read ends and after one succeeds */
  loadFailure: SettingsLoadFailure | null

  /** Whether the last start over with defaults could not write the settings file */
  startOverFailed: boolean

  /** Error message if loading failed; it can hold a path, so it is never shown */
  error: string | null

  /** Path to the global settings file (for diagnostics) */
  settingsFilePath: string | null

  // Actions
  /**
   * Initialize the store by loading settings from disk. When the read fails the store stays
   * uninitialized with `loadFailure` set, and calling this again retries.
   */
  initialize: () => Promise<void>

  /** Replace a damaged settings file with the defaults (desktop app only) */
  startOverWithDefaults: () => Promise<void>

  /** Update Cesium Ion token */
  setCesiumIonToken: (token: string) => Promise<void>

  /** Set the GPU rendering backend (desktop app, applied on next restart) */
  setRenderingBackend: (backend: RenderingBackend) => Promise<void>

  /** Update FSLTL configuration (deprecated, use updateMsfsModels) */
  updateFsltl: (updates: Partial<GlobalSettings['fsltl']>) => Promise<void>

  /** Update MSFS model configuration (on-the-fly conversion) */
  updateMsfsModels: (updates: Partial<MSFSModelSettings>) => Promise<void>

  /** Update airport configuration */
  updateAirports: (updates: Partial<GlobalSettings['airports']>) => Promise<void>

  /** Add an airport to favorites for the specified data source */
  addFavorite: (icao: string, source: DataSourceType) => Promise<void>

  /** Remove an airport from favorites for the specified data source */
  removeFavorite: (icao: string, source: DataSourceType) => Promise<void>

  /** Update server configuration */
  updateServer: (updates: Partial<GlobalSettings['server']>) => Promise<void>

  /** Update viewport settings (camera positions, bookmarks) */
  updateViewports: (updates: Partial<GlobalViewportSettings>) => Promise<void>

  /** Set entire viewport settings (for bulk updates from viewportStore) */
  setViewports: (viewports: GlobalViewportSettings) => Promise<void>

  /** Update RealTraffic settings (data source, license key, radius) */
  updateRealTraffic: (updates: Partial<GlobalSettings['realtraffic']>) => Promise<void>

  /** Update imagery provider settings */
  updateImagery: (updates: Partial<GlobalSettings['imagery']>) => Promise<void>

  /** Update display settings (datablocks, labels, filtering - synced across devices) */
  updateDisplay: (updates: GlobalDisplaySettingsUpdate) => Promise<void>

  /** Update disabled mods list */
  updateDisabledMods: (disabledMods: string[]) => Promise<void>

  /** Reset to default settings */
  resetToDefaults: () => Promise<void>

  /** Get current settings (without actions) */
  getSettings: () => GlobalSettings

  /** Refresh settings from disk/server (used for sync) */
  refresh: () => Promise<void>
}

/** An error's name, or unknown error for anything else; a thrown value's text is never used */
function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown error'
}

/**
 * Save settings to disk via Tauri or HTTP API
 * In remote browser mode, saves via HTTP which updates the host settings
 *
 * Until a read has succeeded the store holds defaults, so nothing is saved: a save sends every
 * setting and would replace the user's.
 */
async function saveSettings(settings: GlobalSettings): Promise<void> {
  if (!useGlobalSettingsStore.getState().initialized) {
    console.warn('[GlobalSettings] Not saved: the settings have not been read yet')
    return
  }
  try {
    await globalSettingsApi.write(settings)
    completeRetryMark(DISPLAY_MIGRATION_KEY)
    completeRetryMark(MSFS_MIGRATION_KEY)
  } catch (error) {
    console.error(`[GlobalSettings] Failed to save settings: ${errorName(error)}`)
    throw error
  }
}

interface MsfsUpdateResult {
  previousMsfsModels: MSFSModelSettings
  newMsfsModels: MSFSModelSettings
}

/** The model-setting saves still running, each removed once its part through the save ends */
const msfsUpdateSaves = new Set<Promise<MsfsUpdateResult>>()

/**
 * Resolves once no model-setting save is running, whether each saved or failed; one that starts
 * during the wait counts too
 */
export async function msfsUpdatesSaved(): Promise<void> {
  while (msfsUpdateSaves.size > 0) await Promise.allSettled([...msfsUpdateSaves])
}

/** Applies a model-setting change to the store and saves it, giving the models before and after */
async function saveMsfsUpdate(updates: Partial<MSFSModelSettings>): Promise<MsfsUpdateResult> {
  const choice = cacheChoiceOf(updates)
  const before = useGlobalSettingsStore.getState()
  const scannedVmrFiles = await scanVmrFilesForUpdate(updates, before.msfsModels.cacheDirectory)
  const state = useGlobalSettingsStore.getState()
  const plan = settledMsfsUpdate(updates, choice, scannedVmrFiles)
  const newMsfsModels: MSFSModelSettings = {
    ...state.msfsModels,
    ...plan.updates,
    // Validate texture scale
    textureScale: (updates.textureScale && ['full', '2k', '1k', '512'].includes(updates.textureScale)
      ? updates.textureScale
      : state.msfsModels.textureScale) as FSLTLTextureScale,
    // Validate priority array
    priority: updates.priority
      ? updates.priority.filter((s): s is MSFSModelSource => s === 'fsltl' || s === 'aig')
      : state.msfsModels.priority,
    // Validate cache limit (null for unlimited, or 500-20480 MB)
    cacheLimitMB:
      updates.cacheLimitMB === null
        ? null
        : updates.cacheLimitMB !== undefined
          ? Math.max(MSFS_CACHE_LIMIT.MIN_MB, Math.min(MSFS_CACHE_LIMIT.MAX_MB, updates.cacheLimitMB))
          : state.msfsModels.cacheLimitMB,
    // Ensure vmrFiles is always an array
    vmrFiles: plan.scannedVmrFiles ?? plan.updates.vmrFiles ?? state.msfsModels.vmrFiles,
  }
  useGlobalSettingsStore.setState({ msfsModels: newMsfsModels })
  await saveSettings(useGlobalSettingsStore.getState().getSettings())
  return { previousMsfsModels: state.msfsModels, newMsfsModels }
}

/** Fill in the defaults for every setting the stored ones lack, nested objects included */
function mergeWithDefaults(settings: GlobalSettings): GlobalSettings {
  return {
    ...DEFAULT_GLOBAL_SETTINGS,
    ...settings,
    imagery: {
      ...DEFAULT_GLOBAL_SETTINGS.imagery,
      ...settings.imagery,
      cesiumAdjustments: {
        ...DEFAULT_GLOBAL_SETTINGS.imagery.cesiumAdjustments,
        ...settings.imagery?.cesiumAdjustments,
      },
      googleAdjustments: {
        ...DEFAULT_GLOBAL_SETTINGS.imagery.googleAdjustments,
        ...settings.imagery?.googleAdjustments,
      },
    },
    msfsModels: { ...DEFAULT_MSFS_MODEL_SETTINGS, ...settings.msfsModels },
    fsltl: { ...DEFAULT_GLOBAL_SETTINGS.fsltl, ...settings.fsltl },
    airports: { ...DEFAULT_GLOBAL_SETTINGS.airports, ...settings.airports },
    server: { ...DEFAULT_GLOBAL_SETTINGS.server, ...settings.server },
    realtraffic: { ...DEFAULT_GLOBAL_SETTINGS.realtraffic, ...settings.realtraffic },
    viewports: {
      ...DEFAULT_GLOBAL_SETTINGS.viewports,
      ...settings.viewports,
      airportConfigs: settings.viewports?.airportConfigs ?? DEFAULT_GLOBAL_SETTINGS.viewports.airportConfigs,
      orbitSettings: settings.viewports?.orbitSettings ?? DEFAULT_GLOBAL_SETTINGS.viewports.orbitSettings,
    },
    display: { ...DEFAULT_GLOBAL_DISPLAY_SETTINGS, ...settings.display },
  }
}

type SettingsRead =
  | { failure: null; settings: GlobalSettings; settingsFilePath: string }
  | { failure: SettingsLoadFailure; message: string }

/** The text of an error thrown by the settings API; the host's read error carries it as `message` */
function errorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'message' in error) {
    return String(error.message)
  }
  return String(error)
}

/** Set state on the load path; a listener that throws is logged, since the new state is already stored */
function setLoadState(partial: Partial<GlobalSettingsState>): void {
  try {
    useGlobalSettingsStore.setState(partial)
  } catch (error) {
    console.error('[GlobalSettings] A listener failed:', errorMessage(error))
  }
}

/** Only the host can say that the file is damaged; every other error may pass */
function readFailureOf(error: unknown): SettingsLoadFailure {
  const damaged = typeof error === 'object' && error !== null && 'kind' in error && error.kind === 'damaged'
  return damaged ? 'damaged' : 'unavailable'
}

/** Read the settings from disk (or the HTTP API in browser mode), reporting a failure instead of throwing */
async function readSettings(): Promise<SettingsRead> {
  try {
    const settingsFilePath = await globalSettingsApi.getPath()
    const settings = await globalSettingsApi.read()
    return { failure: null, settings, settingsFilePath }
  } catch (error) {
    const message = errorMessage(error)
    console.error('[GlobalSettings] Failed to load:', message)
    return { failure: readFailureOf(error), message }
  }
}

/**
 * Save the outcome of one migration, reporting whether the write succeeded. A failure is logged:
 * the migrated values stay in use, unsaved.
 */
async function saveMigrated(settings: GlobalSettings, what: string): Promise<boolean> {
  try {
    await globalSettingsApi.write(settings)
    console.log(`[GlobalSettings] Migrated ${what}, saved to disk`)
    return true
  } catch (error) {
    console.error(`[GlobalSettings] Failed to save the migrated ${what}:`, errorMessage(error))
    return false
  }
}

/** Run one migration step; a throw counts as nothing to migrate, so the steps after it still run */
async function runMigration<T>(what: string, step: () => T | Promise<T>): Promise<T | null> {
  try {
    return await step()
  } catch (error) {
    console.error(`[GlobalSettings] Failed to migrate ${what}:`, errorMessage(error))
    return null
  }
}

/**
 * Record a migration's mark, reporting whether the page storage accepted it. A refusal is logged.
 */
function recordMigration(key: string, mark: 'true' | 'retry'): boolean {
  try {
    localStorage.setItem(key, mark)
    return true
  } catch (error) {
    console.warn(`[GlobalSettings] Could not record the migration ${key}:`, errorMessage(error))
    return false
  }
}

/**
 * Complete a migration whose save is not known to have succeeded once a later save wrote the
 * migrated state. A page storage that refuses must not make the save fail.
 */
function completeRetryMark(key: string): void {
  try {
    if (localStorage.getItem(key) === 'retry') {
      localStorage.setItem(key, 'true')
    }
  } catch (error) {
    console.warn(`[GlobalSettings] Could not complete the migration ${key}:`, errorMessage(error))
  }
}

/** Run the display migration step and record its outcome; a retry mark that cannot be written skips it */
async function applyDisplayMigration(settings: GlobalSettings): Promise<GlobalSettings> {
  const display = await runMigration('display settings', migrateDisplaySettings)
  if (!display) {
    recordMigration(DISPLAY_MIGRATION_KEY, 'true')
    return settings
  }
  if (!recordMigration(DISPLAY_MIGRATION_KEY, 'retry')) {
    return settings
  }
  const migrated = { ...settings, display: { ...settings.display, ...display } }
  if (await saveMigrated(migrated, 'display settings')) {
    recordMigration(DISPLAY_MIGRATION_KEY, 'true')
  }
  return migrated
}

/**
 * Run the MSFS model migration step and record its outcome: it copies `outputPath` to
 * `cacheDirectory` for pre-converted model reuse and finds the VMR files there.
 */
async function applyMsfsMigration(settings: GlobalSettings): Promise<GlobalSettings> {
  const msfsModels = await runMigration('MSFS model settings', () => migrateFsltlToMsfs(settings))
  if (!msfsModels) {
    recordMigration(MSFS_MIGRATION_KEY, 'true')
    return settings
  }
  if (!recordMigration(MSFS_MIGRATION_KEY, 'retry')) {
    return settings
  }
  const migrated = { ...settings, msfsModels: { ...settings.msfsModels, ...msfsModels } }
  if (await saveMigrated(migrated, 'MSFS model settings')) {
    recordMigration(MSFS_MIGRATION_KEY, 'true')
    completeRetryMark(DISPLAY_MIGRATION_KEY)
  }
  return migrated
}

/**
 * Move settings an older version kept in localStorage or under other names to where they belong now,
 * on the host only: a remote browser's load never writes to the host's settings
 */
async function migrateSettings(loaded: GlobalSettings): Promise<GlobalSettings> {
  if (!isTauri()) {
    return loaded
  }
  let settings = loaded

  // Only when the settings file is new or empty
  const needsMigration = !settings.cesiumIonToken && !settings.fsltl.sourcePath
  const migrated = needsMigration
    ? await runMigration('Cesium Ion token and FSLTL settings', migrateFromLocalStorage)
    : null
  if (migrated) {
    settings = {
      ...settings,
      cesiumIonToken: migrated.cesiumIonToken || settings.cesiumIonToken,
      fsltl: migrated.fsltl || settings.fsltl,
    }
    await saveMigrated(settings, 'Cesium Ion token and FSLTL settings')
  }

  settings = await applyDisplayMigration(settings)
  settings = await applyMsfsMigration(settings)
  return settings
}

/** Put the outcome of a read in the store: the settings, migrated, or why there are none */
async function storeRead(read: SettingsRead): Promise<void> {
  if (read.failure) {
    setLoadState({ loading: false, loadFailure: read.failure, error: read.message })
    return
  }
  const settings = await migrateSettings(mergeWithDefaults(read.settings))
  setLoadState({
    ...settings,
    initialized: true,
    loading: false,
    loadFailure: null,
    error: null,
    settingsFilePath: read.settingsFilePath,
  })
  for (const resolve of waiting.splice(0)) {
    resolve()
  }
  console.log('[GlobalSettings] Loaded from:', read.settingsFilePath)
}

async function loadSettings(): Promise<void> {
  await storeRead(await readSettings())
}

/** Replace a damaged settings file with the defaults, unless one more read shows it is no longer damaged */
async function startOver(): Promise<void> {
  const read = await readSettings()
  if (read.failure !== 'damaged') {
    await storeRead(read)
    return
  }
  try {
    // The host copies the damaged file aside before it writes
    await globalSettingsApi.write(DEFAULT_GLOBAL_SETTINGS)
  } catch (error) {
    const message = errorMessage(error)
    console.error('[GlobalSettings] Failed to start over with defaults:', message)
    setLoadState({ loading: false, loadFailure: 'damaged', error: message, startOverFailed: true })
    return
  }
  await loadSettings()
}

/** The load or start over that is running, if any */
let running: Promise<void> | null = null

/** Calls waiting for the first good read to reach the store */
const waiting: (() => void)[] = []

/**
 * Run `work` unless the settings are already read. While a load or start over runs, a second call
 * waits for that one instead of starting another.
 */
function runAlone(work: () => Promise<void>): Promise<void> {
  if (useGlobalSettingsStore.getState().initialized) {
    return Promise.resolve()
  }
  if (!running) {
    setLoadState({ loading: true, error: null, startOverFailed: false })
    running = (async () => {
      let failure: string | null = null
      try {
        await work()
      } catch (error) {
        failure = errorMessage(error)
        console.error('[GlobalSettings] Failed to load:', failure)
      }
      running = null
      const state = useGlobalSettingsStore.getState()
      if (!state.initialized && state.loadFailure === null) {
        setLoadState({ loadFailure: 'unavailable', error: failure ?? state.error, loading: false })
      } else {
        setLoadState({ loading: false })
      }
    })()
  }
  return running
}

/** Resolves once the settings have been read, at once when they already are */
function settingsRead(): Promise<void> {
  if (useGlobalSettingsStore.getState().initialized) {
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    waiting.push(resolve)
  })
}

export const useGlobalSettingsStore = create<GlobalSettingsState>()((set, get) => ({
  // Initial state (will be overwritten by initialize)
  ...DEFAULT_GLOBAL_SETTINGS,
  initialized: false,
  loading: false,
  loadFailure: null,
  startOverFailed: false,
  error: null,
  settingsFilePath: null,

  initialize: () => runAlone(loadSettings),

  startOverWithDefaults: async () => {
    if (!isTauri()) {
      console.error('[GlobalSettings] Only the desktop app can start over with default settings')
      return
    }
    await runAlone(startOver)
  },

  setCesiumIonToken: async (token: string) => {
    // Update state first, then save all current state
    set({ cesiumIonToken: token })
    await saveSettings(get().getSettings())
  },

  setRenderingBackend: async (backend: RenderingBackend) => {
    set({ renderingBackend: backend })
    await saveSettings(get().getSettings())
  },

  updateFsltl: async (updates: Partial<GlobalSettings['fsltl']>) => {
    const state = get()
    const newFsltl = {
      ...state.fsltl,
      ...updates,
      // Validate texture scale
      textureScale: (updates.textureScale && ['full', '2k', '1k', '512'].includes(updates.textureScale)
        ? updates.textureScale
        : state.fsltl.textureScale) as FSLTLTextureScale,
    }
    set({ fsltl: newFsltl })
    await saveSettings(get().getSettings())
  },

  updateMsfsModels: async (updates: Partial<MSFSModelSettings>) => {
    const saving = saveMsfsUpdate(updates)
    msfsUpdateSaves.add(saving)
    let saved: MsfsUpdateResult
    try {
      saved = await saving
    } finally {
      msfsUpdateSaves.delete(saving)
    }
    const { previousMsfsModels, newMsfsModels } = saved

    // Invalidate aircraft model cache when MSFS settings change
    // This ensures aircraft are re-matched with the new settings
    const { aircraftModelService } = await import('@/services/AircraftModelService')
    aircraftModelService.clearCache()

    // Trigger on-demand indexing if a source is being enabled
    const { MSFSModelConversionService } = await import('@/services/MSFSModelConversionService')
    const { useIndexingStore } = await import('@/stores/indexingStore')

    if (updates.enableFsltl === true && previousMsfsModels.enableFsltl === false) {
      // FSLTL being enabled - index it if not already indexed
      console.log('[GlobalSettings] FSLTL enabled, indexing on-demand')
      const indexingStore = useIndexingStore.getState()
      indexingStore.startIndexing('fsltl')

      MSFSModelConversionService.indexSourceOnDemand('fsltl', (progress, status) => {
        useIndexingStore.getState().updateProgress(progress, status)
        console.log('[GlobalSettings] FSLTL indexing:', `${Math.round(progress)}%`, status)
      })
        .then((success) => {
          if (success) {
            useIndexingStore.getState().finishIndexing()
          } else {
            useIndexingStore.getState().cancel()
          }
        })
        .catch((err) => {
          console.error('[GlobalSettings] Failed to index FSLTL on-demand:', err)
          useIndexingStore.getState().cancel()
        })
    }

    if (updates.enableAig === true && previousMsfsModels.enableAig === false) {
      // AIG being enabled - index it if not already indexed
      console.log('[GlobalSettings] AIG enabled, indexing on-demand')
      const indexingStore = useIndexingStore.getState()
      indexingStore.startIndexing('aig')

      MSFSModelConversionService.indexSourceOnDemand('aig', (progress, status) => {
        useIndexingStore.getState().updateProgress(progress, status)
        console.log('[GlobalSettings] AIG indexing:', `${Math.round(progress)}%`, status)
      })
        .then((success) => {
          if (success) {
            useIndexingStore.getState().finishIndexing()
          } else {
            useIndexingStore.getState().cancel()
          }
        })
        .catch((err) => {
          console.error('[GlobalSettings] Failed to index AIG on-demand:', err)
          useIndexingStore.getState().cancel()
        })
    }

    // Dispatch event so useAircraftModels hook can clear model pool URLs
    window.dispatchEvent(
      new CustomEvent('msfs-settings-changed', {
        detail: { newMsfsModels, previousMsfsModels },
      }),
    )
  },

  updateAirports: async (updates: Partial<GlobalSettings['airports']>) => {
    const state = get()
    const newAirports = { ...state.airports, ...updates }
    set({ airports: newAirports })
    await saveSettings(get().getSettings())
  },

  addFavorite: async (icao: string, source: DataSourceType) => {
    const state = get()
    const currentFavorites =
      source === 'vatsim' ? (state.airports.vatsimFavorites ?? []) : (state.airports.realtrafficFavorites ?? [])

    // Avoid duplicates
    if (currentFavorites.includes(icao)) return

    const newFavorites = [...currentFavorites, icao]
    const newAirports =
      source === 'vatsim'
        ? { ...state.airports, vatsimFavorites: newFavorites }
        : { ...state.airports, realtrafficFavorites: newFavorites }
    set({ airports: newAirports })
    await saveSettings(get().getSettings())
  },

  removeFavorite: async (icao: string, source: DataSourceType) => {
    const state = get()
    const currentFavorites =
      source === 'vatsim' ? (state.airports.vatsimFavorites ?? []) : (state.airports.realtrafficFavorites ?? [])

    const newFavorites = currentFavorites.filter((f) => f !== icao)
    const newAirports =
      source === 'vatsim'
        ? { ...state.airports, vatsimFavorites: newFavorites }
        : { ...state.airports, realtrafficFavorites: newFavorites }
    set({ airports: newAirports })
    await saveSettings(get().getSettings())
  },

  updateServer: async (updates: Partial<GlobalSettings['server']>) => {
    const state = get()
    const newServer = {
      ...state.server,
      ...updates,
      // Validate port range
      port: updates.port !== undefined ? Math.max(1024, Math.min(65535, Math.round(updates.port))) : state.server.port,
    }
    set({ server: newServer })
    await saveSettings(get().getSettings())
  },

  updateViewports: async (updates: Partial<GlobalViewportSettings>) => {
    const state = get()
    const newViewports: GlobalViewportSettings = {
      ...state.viewports,
      ...updates,
      // Deep merge airportConfigs if provided
      airportConfigs: updates.airportConfigs
        ? { ...state.viewports.airportConfigs, ...updates.airportConfigs }
        : state.viewports.airportConfigs,
      // Deep merge orbitSettings if provided
      orbitSettings: updates.orbitSettings
        ? { ...state.viewports.orbitSettings, ...updates.orbitSettings }
        : state.viewports.orbitSettings,
    }
    set({ viewports: newViewports })
    await saveSettings(get().getSettings())
  },

  setViewports: async (viewports: GlobalViewportSettings) => {
    set({ viewports })
    await saveSettings(get().getSettings())
  },

  updateRealTraffic: async (updates: Partial<GlobalSettings['realtraffic']>) => {
    const state = get()
    const newRealTraffic = {
      ...state.realtraffic,
      ...updates,
      // Validate dataSource
      dataSource: (updates.dataSource && ['vatsim', 'realtraffic'].includes(updates.dataSource)
        ? updates.dataSource
        : state.realtraffic.dataSource) as DataSourceType,
      // Validate radiusNm (10-200)
      radiusNm:
        updates.radiusNm !== undefined ? Math.max(10, Math.min(200, updates.radiusNm)) : state.realtraffic.radiusNm,
      // Validate maxParkedAircraft (0-200)
      maxParkedAircraft:
        updates.maxParkedAircraft !== undefined
          ? Math.max(0, Math.min(200, updates.maxParkedAircraft))
          : state.realtraffic.maxParkedAircraft,
    }
    set({ realtraffic: newRealTraffic })
    await saveSettings(get().getSettings())
  },

  updateImagery: async (updates: Partial<GlobalSettings['imagery']>) => {
    const state = get()
    const newImagery = {
      ...state.imagery,
      ...updates,
      // Validate provider
      provider: (updates.provider && ['cesium', 'google'].includes(updates.provider)
        ? updates.provider
        : state.imagery.provider) as GlobalSettings['imagery']['provider'],
      // Deep merge adjustments if provided
      cesiumAdjustments: updates.cesiumAdjustments
        ? { ...state.imagery.cesiumAdjustments, ...updates.cesiumAdjustments }
        : state.imagery.cesiumAdjustments,
      googleAdjustments: updates.googleAdjustments
        ? { ...state.imagery.googleAdjustments, ...updates.googleAdjustments }
        : state.imagery.googleAdjustments,
    }
    set({ imagery: newImagery })
    await saveSettings(get().getSettings())
  },

  updateDisplay: async (updates: GlobalDisplaySettingsUpdate) => {
    const state = get()
    // Handle nested inset object - merge instead of replace
    const currentInset = state.display.inset ?? DEFAULT_INSET_DISPLAY_SETTINGS
    const updatedInset: InsetDisplaySettings = updates.inset
      ? {
          ...currentInset,
          ...updates.inset,
          // Validate visibilityMargin (0.0-0.3)
          visibilityMargin:
            updates.inset.visibilityMargin !== undefined
              ? Math.max(0, Math.min(0.3, updates.inset.visibilityMargin))
              : currentInset.visibilityMargin,
        }
      : currentInset

    const newDisplay: GlobalDisplaySettings = {
      ...state.display,
      ...updates,
      // Validate leaderDistance (0.5-5)
      leaderDistance:
        updates.leaderDistance !== undefined
          ? Math.max(0.5, Math.min(5, updates.leaderDistance))
          : state.display.leaderDistance,
      // Validate defaultDatablockDirection (1-9, excluding 5)
      defaultDatablockDirection:
        updates.defaultDatablockDirection !== undefined
          ? updates.defaultDatablockDirection >= 1 && updates.defaultDatablockDirection <= 9
            ? (updates.defaultDatablockDirection as DatablockDirection)
            : state.display.defaultDatablockDirection
          : state.display.defaultDatablockDirection,
      // Validate datablockMode
      datablockMode:
        updates.datablockMode && ['full', 'airline', 'none'].includes(updates.datablockMode)
          ? (updates.datablockMode as DatablockMode)
          : state.display.datablockMode,
      // Validate labelVisibilityDistance (1-100)
      labelVisibilityDistance:
        updates.labelVisibilityDistance !== undefined
          ? Math.max(1, Math.min(100, updates.labelVisibilityDistance))
          : state.display.labelVisibilityDistance,
      // Use properly merged inset settings
      inset: updatedInset,
    }
    set({ display: newDisplay })
    await saveSettings(get().getSettings())
  },

  updateDisabledMods: async (disabledMods: string[]) => {
    set({ disabledMods })
    await saveSettings(get().getSettings())
  },

  resetToDefaults: async () => {
    chooseCacheFolder()
    set({ ...DEFAULT_GLOBAL_SETTINGS })
    await saveSettings(DEFAULT_GLOBAL_SETTINGS)
  },

  getSettings: (): GlobalSettings => {
    const state = get()
    return {
      cesiumIonToken: state.cesiumIonToken,
      renderingBackend: state.renderingBackend,
      imagery: state.imagery,
      msfsModels: state.msfsModels,
      fsltl: state.fsltl,
      airports: state.airports,
      server: state.server,
      realtraffic: state.realtraffic,
      viewports: state.viewports,
      display: state.display,
      disabledMods: state.disabledMods,
    }
  },

  refresh: async () => {
    try {
      // Reload settings from disk/server
      set(mergeWithDefaults(await globalSettingsApi.read()))
      console.log('[GlobalSettings] Refreshed from server')
    } catch (error) {
      console.error('[GlobalSettings] Failed to refresh:', error)
    }
  },
}))

/**
 * Hook to get RealTraffic settings
 */
export function useRealTrafficSettings(): GlobalSettings['realtraffic'] {
  return useGlobalSettingsStore((state) => state.realtraffic)
}

/**
 * Initialize global settings store
 * Should be called early in app startup. Resolves only once the settings have been read, so after
 * a failed read it waits for a retry that succeeds.
 */
export async function initializeGlobalSettings(): Promise<void> {
  await useGlobalSettingsStore.getState().initialize()
  await settingsRead()

  // A remote browser's load never writes to the host's settings
  if (!isTauri()) {
    return
  }

  // Automatically attempt to recover any settings that may have been
  // lost during previous upgrades. This is safe to run because it only
  // recovers data when current values are empty/missing.
  const result = await repairSettingsMigration()
  if (result.recovered.length > 0) {
    console.log('[GlobalSettings] Auto-recovered settings:', result.recovered)
  }
}

/**
 * Hook to get just the Cesium Ion token
 * Convenient for components that only need the token
 */
export function useCesiumIonToken(): string {
  return useGlobalSettingsStore((state) => state.cesiumIonToken)
}

/**
 * Hook to get just the FSLTL settings (deprecated, use useMsfsModelSettings)
 */
export function useFsltlSettings(): GlobalSettings['fsltl'] {
  return useGlobalSettingsStore((state) => state.fsltl)
}

/**
 * Hook to get MSFS model settings (on-the-fly conversion)
 */
export function useMsfsModelSettings(): MSFSModelSettings {
  return useGlobalSettingsStore((state) => state.msfsModels)
}

/**
 * Hook to check if global settings are initialized
 */
export function useGlobalSettingsInitialized(): boolean {
  return useGlobalSettingsStore((state) => state.initialized)
}

/**
 * Hook to get viewport settings
 */
export function useViewportSettings(): GlobalViewportSettings {
  return useGlobalSettingsStore((state) => state.viewports)
}

/**
 * The VMR list after scanning a newly chosen cache folder, or undefined when this update does not
 * scan one. The current folder is checked before the scan; the list to merge into is read after it.
 */
async function scanVmrFilesForUpdate(
  updates: Partial<MSFSModelSettings>,
  currentFolder: string | null,
): Promise<string[] | undefined> {
  const folder = updates.cacheDirectory
  if (updates.vmrFiles !== undefined || !folder || folder === currentFolder || !isTauri()) {
    return undefined
  }
  try {
    return await mergeVmrFilesFromFolder(folder, () => {
      return useGlobalSettingsStore.getState().msfsModels.vmrFiles ?? []
    })
  } catch (error) {
    console.error('[GlobalSettings] Failed to scan VMR files in the new cache folder:', errorMessage(error))
    return undefined
  }
}

/** The FSLTL settings an older version kept in the page's settings store. */
interface LocalFsltlSettings {
  sourcePath?: string
  outputPath?: string
  textureScale?: string
  enableFsltlModels?: boolean
}

/** A cache folder choice the repair made, with the count it took when it chose */
interface FolderChoice {
  folder: string
  choice: number
}

/** Whether an FSLTL settings block names any path. */
function hasFsltlPath(paths: { sourcePath?: string | null; outputPath?: string | null }): boolean {
  return Boolean(paths.sourcePath || paths.outputPath)
}

/** The FSLTL settings recovered from the page storage, merged into the stored ones. */
function recoveredFsltlSettings(
  localFsltl: LocalFsltlSettings,
  stored: GlobalSettings['fsltl'],
): GlobalSettings['fsltl'] {
  const localTextureScale = localFsltl.textureScale || '1k'
  const textureScale = ['full', '2k', '1k', '512'].includes(localTextureScale)
  return {
    ...stored,
    sourcePath: localFsltl.sourcePath || null,
    outputPath: localFsltl.outputPath || null,
    textureScale: (textureScale ? localTextureScale : stored.textureScale) as FSLTLTextureScale,
    enableFsltlModels: localFsltl.enableFsltlModels ?? true,
  }
}

/** The repair's cache folder choice, counted so an older scan yields to it */
function repairFolderChoice(outputPath: string | null, currentFolder: string | null): FolderChoice | null {
  if (!outputPath || currentFolder) {
    return null
  }
  return { folder: outputPath, choice: chooseCacheFolder() }
}

/** The MSFS model settings after the repair's folder choice, unless a later folder choice superseded it */
function recoveredMsfsModels(
  stored: MSFSModelSettings,
  folderChoice: FolderChoice | null,
  scannedVmrFiles: string[] | undefined,
): MSFSModelSettings {
  if (!folderChoice || choiceSuperseded(folderChoice.choice)) {
    return stored
  }
  return { ...stored, cacheDirectory: folderChoice.folder, vmrFiles: scannedVmrFiles ?? stored.vmrFiles }
}

/**
 * The VMR files of a recovered cache folder, or undefined when the scan fails. The list to merge
 * into is read after the scan.
 */
async function scanRecoveredVmrFiles(folder: string): Promise<string[] | undefined> {
  try {
    return await mergeVmrFilesFromFolder(folder, () => {
      return useGlobalSettingsStore.getState().msfsModels.vmrFiles ?? []
    })
  } catch (error) {
    console.error('[GlobalSettings] Failed to scan VMR files in the recovered cache folder:', errorMessage(error))
    return undefined
  }
}

/**
 * Recover the FSLTL paths from the page storage's state, with the MSFS cache folder they name and
 * its VMR files when that folder is empty, setting both and saving once. Returns whether paths
 * were recovered. The state merged into is read after the VMR scan.
 */
async function recoverFsltlPaths(localFsltl: LocalFsltlSettings): Promise<boolean> {
  const initial = useGlobalSettingsStore.getState()
  if (!hasFsltlPath(localFsltl) || hasFsltlPath(initial.fsltl)) {
    return false
  }

  const folderChoice = repairFolderChoice(localFsltl.outputPath || null, initial.msfsModels.cacheDirectory)
  let scannedVmrFiles: string[] | undefined
  if (folderChoice && isTauri()) {
    scannedVmrFiles = await scanRecoveredVmrFiles(folderChoice.folder)
  }

  const store = useGlobalSettingsStore.getState()
  const fsltl = recoveredFsltlSettings(localFsltl, store.fsltl)
  const msfsModels = recoveredMsfsModels(store.msfsModels, folderChoice, scannedVmrFiles)
  useGlobalSettingsStore.setState({ fsltl, msfsModels })
  await saveSettings(useGlobalSettingsStore.getState().getSettings())
  return true
}

/**
 * Repair settings by re-running the migrations that can still recover them
 *
 * This clears the localStorage settings migration flag and the old viewport migration flag, and
 * attempts to recover settings from localStorage that may not have been properly migrated to
 * global settings. The display and MSFS model migrations run once per page, so their flags stay
 * set and a repair cannot copy old local settings over the saved ones again.
 *
 * Call this if settings were lost during an upgrade.
 * Returns a summary of what was recovered.
 */
export async function repairSettingsMigration(): Promise<{
  recovered: string[]
  errors: string[]
}> {
  const recovered: string[] = []
  const errors: string[] = []

  // The empty token and paths of a store that has read nothing are not lost settings
  if (!useGlobalSettingsStore.getState().initialized) {
    console.warn('[RepairSettings] Not repaired: the settings have not been read yet')
    return { recovered, errors: ['the settings are not loaded yet; try again in a moment'] }
  }

  console.log('[RepairSettings] Starting settings repair...')

  try {
    // Clear the migration keys that still have a recovery to re-run. The display and MSFS model
    // migrations run once per page, so their keys stay set.
    const migrationKeys = ['globalSettingsMigrationDone', 'viewport-store-global-migration-v1']
    for (const key of migrationKeys) {
      localStorage.removeItem(key)
    }
    console.log('[RepairSettings] Cleared migration keys')

    // Read settings from localStorage
    const settingsStoreRaw = localStorage.getItem('settings-store')
    if (settingsStoreRaw) {
      try {
        const parsed = JSON.parse(settingsStoreRaw)
        const state = parsed?.state

        if (state) {
          const store = useGlobalSettingsStore.getState()

          // Recover Cesium Ion token (only if current is empty)
          if (state.cesium?.cesiumIonToken && !store.cesiumIonToken) {
            await store.setCesiumIonToken(state.cesium.cesiumIonToken)
            recovered.push('Cesium Ion token')
          }

          // Recover FSLTL settings (only if current paths are empty)
          if (state.fsltl && (await recoverFsltlPaths(state.fsltl))) {
            recovered.push('FSLTL folders')
          }
        }
      } catch (e) {
        errors.push(`the settings saved in this app could not be read (${e})`)
      }
    }

    // Read viewport store
    const viewportStoreRaw = localStorage.getItem('viewport-store')
    if (viewportStoreRaw) {
      try {
        const parsed = JSON.parse(viewportStoreRaw)
        const state = parsed?.state

        if (state?.airportViewportConfigs && Object.keys(state.airportViewportConfigs).length > 0) {
          recovered.push(`camera views (airports: ${Object.keys(state.airportViewportConfigs).length})`)
        }
      } catch (e) {
        errors.push(`the camera views saved in this app could not be read (${e})`)
      }
    }

    if (recovered.length === 0) {
      console.log('[RepairSettings] No settings found to recover in localStorage')
    } else {
      console.log('[RepairSettings] Recovered:', recovered)
    }

    if (errors.length > 0) {
      console.error('[RepairSettings] Errors:', errors)
    }
  } catch (e) {
    errors.push(`the repair stopped (${e})`)
    console.error('[RepairSettings] Failed:', e)
  }

  return { recovered, errors }
}

/**
 * Hook to get display settings (synced across devices)
 */
export function useDisplaySettings(): GlobalDisplaySettings {
  return useGlobalSettingsStore((state) => state.display)
}

/**
 * Hook to get specific display setting values
 * More efficient than useDisplaySettings when only one value is needed
 */
export function useLeaderDistance(): number {
  return useGlobalSettingsStore((state) => state.display.leaderDistance)
}

export function useDatablockMode(): DatablockMode {
  return useGlobalSettingsStore((state) => state.display.datablockMode)
}

export function useLabelVisibilityDistance(): number {
  return useGlobalSettingsStore((state) => state.display.labelVisibilityDistance)
}

export function useShowGroundTraffic(): boolean {
  return useGlobalSettingsStore((state) => state.display.showGroundTraffic)
}

export function useShowAirborneTraffic(): boolean {
  return useGlobalSettingsStore((state) => state.display.showAirborneTraffic)
}

export function useAutoAvoidOverlaps(): boolean {
  return useGlobalSettingsStore((state) => state.display.autoAvoidOverlaps)
}

export function useDefaultDatablockDirection(): DatablockDirection {
  return useGlobalSettingsStore((state) => state.display.defaultDatablockDirection)
}
