// Mod loading service for custom aircraft, tower and scenery models

import { TOPDOWN_ALTITUDE_DEFAULT, VNAS_RANGE_TO_ALTITUDE_MULTIPLIER } from '../constants/camera'
import { useGlobalSettingsStore } from '../stores/globalSettingsStore'
import type {
  AircraftModManifest,
  CustomTowerPosition,
  LegacyTowerPosition,
  LoadedMod,
  LoadedScenery,
  LoadedSceneryModel,
  ModRegistry,
  RawView3dPosition,
  ResolvedView2dPosition,
  SceneryModManifest,
  TowerModManifest,
  View2dPosition,
  View3dPosition,
  ViewOrigin,
} from '../types/mod'
import {
  convertLegacyToNewFormat,
  getModelFormat,
  isLegacyTowerPosition,
  isSupportedModelFormat,
  SUPPORTED_MODEL_FORMATS,
} from '../types/mod'
import { osmBuildingKeys, parseSceneryManifest } from '../utils/sceneryManifest'
import { convertToAssetUrlSync, type DiscoveredMod, joinPath, modApi } from '../utils/tauriApi'
import { customVMRService } from './CustomVMRService'

/** What to do about official scenery with an error; downloading it over an equal version would change nothing */
const OFFICIAL_SCENERY_FIX = 'Remove it and download it again.'

/** The airport of official scenery, from the host's id for it (`mods/.official/ksfo`); null for any other mod */
function officialAirport({ id, official }: DiscoveredMod): string | null {
  return official === true ? id.slice(id.lastIndexOf('/') + 1).toUpperCase() : null
}

/** The path of each official airport in the host's list, by airport code */
function officialPaths(mods: readonly DiscoveredMod[]): Map<string, string> {
  const paths = new Map<string, string>()
  for (const modInfo of mods) {
    const airport = officialAirport(modInfo)
    if (airport !== null) paths.set(airport, modInfo.path)
  }
  return paths
}

/**
 * Tower placement result with position source information
 */
export interface TowerPlacement {
  lat: number
  lon: number
  height: number // height offset above terrain in meters
  rotation: number // model rotation in degrees (0=north)
  source: 'manifest' | 'tower-positions' | 'airport-center'
}

/**
 * Get model position from manifest with backward compatibility
 * Handles both new modelPosition format and deprecated position/heightOffset fields
 */
function getModelPositionFromManifest(manifest: TowerModManifest): {
  lat: number
  lon: number
  height: number
  rotation: number
} | null {
  // New format: modelPosition
  if (manifest.modelPosition?.lat !== undefined && manifest.modelPosition?.lon !== undefined) {
    return {
      lat: manifest.modelPosition.lat,
      lon: manifest.modelPosition.lon,
      height: manifest.modelPosition.height ?? 0,
      rotation: manifest.modelPosition.rotation ?? 0,
    }
  }

  // Deprecated format: position + heightOffset
  if (manifest.position?.lat !== undefined && manifest.position?.lon !== undefined) {
    return {
      lat: manifest.position.lat,
      lon: manifest.position.lon,
      height: manifest.heightOffset ?? 0,
      rotation: 0,
    }
  }

  return null
}

/**
 * Get camera position from manifest with backward compatibility
 * Handles both new cameraPosition format and deprecated cabPosition/cabHeading fields
 */
export function getCameraPositionFromManifest(manifest: TowerModManifest): {
  lat: number
  lon: number
  height: number
  heading: number
} | null {
  // New format: cameraPosition with height
  if (
    manifest.cameraPosition?.lat !== undefined &&
    manifest.cameraPosition?.lon !== undefined &&
    manifest.cameraPosition?.height !== undefined
  ) {
    return {
      lat: manifest.cameraPosition.lat,
      lon: manifest.cameraPosition.lon,
      height: manifest.cameraPosition.height,
      heading: manifest.cameraPosition.heading ?? 0,
    }
  }

  // Deprecated format: cabPosition (with aglHeight) + cabHeading
  if (
    manifest.cabPosition?.lat !== undefined &&
    manifest.cabPosition?.lon !== undefined &&
    manifest.cabPosition?.aglHeight !== undefined
  ) {
    return {
      lat: manifest.cabPosition.lat,
      lon: manifest.cabPosition.lon,
      height: manifest.cabPosition.aglHeight,
      heading: manifest.cabHeading ?? 0,
    }
  }

  return null
}

/** A scenery mod's models and camera, with the URLs and keys drawing them needs */
function resolveScenery(
  manifest: SceneryModManifest,
  modInfo: Pick<DiscoveredMod, 'id' | 'path' | 'official'>,
): LoadedScenery {
  const models = manifest.models.map((model) => ({
    id: model.id,
    modId: modInfo.id,
    key: `${modInfo.id}/${model.id}`,
    isTower: model.role === 'tower',
    isCab: model.role === 'cab',
    // Use joinPath to handle OS-specific separators for Tauri asset protocol
    modelUrl: joinPath(modInfo.path, model.modelFile),
    ...model.position,
    scale: model.scale,
    replacesKeys: osmBuildingKeys(model.replaces),
    ...(model.flashingLight && { flashingLight: model.flashingLight }),
  }))
  const groundModel = models.find((model) => model.isTower) ?? models.find((model) => model.isCab)
  return {
    icao: manifest.airport,
    modId: modInfo.id,
    official: modInfo.official === true,
    models,
    cameraPosition: manifest.cameraPosition ?? null,
    removesKeys: osmBuildingKeys(manifest.removes),
    groundPlace: groundModel ? { lat: groundModel.lat, lon: groundModel.lon } : null,
    replacedByTowerMod: [],
  }
}

/** Whether a scenery mod holds nothing but a tower cab, and so is combined with others */
function isCabOnly(scenery: LoadedScenery): boolean {
  return scenery.models.every((model) => model.isCab)
}

/** A scenery without its cab models, with the buildings they replace among the removed ones */
function withoutCab(scenery: LoadedScenery): LoadedScenery {
  const replaced = scenery.models.filter((model) => model.isCab).flatMap((model) => model.replacesKeys)
  return {
    ...scenery,
    models: scenery.models.filter((model) => !model.isCab),
    removesKeys: [...new Set([...scenery.removesKeys, ...replaced])],
  }
}

/** A scenery without its own cab, with the cab of a package that holds nothing else */
function combineWithCab(base: LoadedScenery, cab: LoadedScenery): LoadedScenery {
  const rest = withoutCab(base)
  return {
    ...rest,
    models: [...rest.models, ...cab.models],
    removesKeys: [...new Set([...rest.removesKeys, ...cab.removesKeys])],
    cameraPosition: cab.cameraPosition ?? base.cameraPosition,
    groundPlace: cab.cameraPosition ? cab.groundPlace : base.groundPlace,
    replacedByTowerMod: [],
  }
}

/** The view origin of a position file's view3d, or undefined when it has none that can be used */
function parseViewOrigin(icao: string, raw: RawView3dPosition['viewOrigin']): ViewOrigin | undefined {
  if (raw === undefined) return undefined
  const { lat, lon, aglHeight } = raw ?? {}
  if (typeof lat === 'number' && typeof lon === 'number' && typeof aglHeight === 'number') {
    return { lat, lon, height: aglHeight }
  }
  console.warn(`Invalid viewOrigin for ${icao}: missing required fields (lat, lon, aglHeight); saved views may shift`)
  return undefined
}

/**
 * Mod loading error information
 */
export interface ModError {
  path: string
  error: string
  /** What the user can do about it, or null when the error does not tell */
  fix: string | null
  type: DiscoveredMod['modType']
  /** The airport of official scenery that could not be read, which names it in place of its version's folder */
  airport?: string
}

/** What to do about an aircraft or tower manifest that names no model file the app can read */
const MODEL_FILE_TYPES = SUPPORTED_MODEL_FORMATS.join(', ')
const MODEL_FILE_FIX = `Set modelFile in manifest.json to a model file of one of these types: ${MODEL_FILE_TYPES}.`

/**
 * Git repository info for mods loaded from git repos
 */
export interface ModGitInfo {
  isGitRepo: boolean
  repoName: string | null
}

/**
 * Tower mod information for the Mods UI
 */
export interface TowerModInfo {
  /** How `disabledMods` names the mod (`DiscoveredMod.id`) */
  id: string
  path: string
  icao: string
  manifest: TowerModManifest
  /** Whether the mod was registered at this startup; a disabled mod is listed but not registered */
  enabled: boolean
  placement: TowerPlacement | null
  gitInfo?: ModGitInfo
}

/**
 * Aircraft mod information for the Mods UI
 */
export interface AircraftModInfo {
  /** How `disabledMods` names the mod (`DiscoveredMod.id`) */
  id: string
  path: string
  aircraftTypes: string[]
  manifest: AircraftModManifest
  /** Whether the mod was registered at this startup; a disabled mod is listed but not registered */
  enabled: boolean
  gitInfo?: ModGitInfo
}

/**
 * Scenery mod information for the Mods UI
 */
export interface SceneryModInfo {
  /** How `disabledMods` names the mod (`DiscoveredMod.id`) */
  id: string
  path: string
  icao: string
  manifest: SceneryModManifest
  /** Whether this is official scenery, not the user's own mod */
  official: boolean
  /** Whether the mod was registered at this startup; a disabled mod is listed but not registered */
  enabled: boolean
  gitInfo?: ModGitInfo
}

/**
 * Complete mod loading result for the Mods UI
 */
export interface ModLoadingResult {
  towers: TowerModInfo[]
  aircraft: AircraftModInfo[]
  scenery: SceneryModInfo[]
  vmrFiles: string[]
  towerPositions: {
    builtin: number
    custom: string[] // ICAO codes with custom positions
  }
  errors: ModError[]
  /** What failed when the load itself did, so mods can be missing without an error of their own; null else */
  loadFailure: string | null
}

/** What re-reading an airport's official scenery did to the scenery registered for it */
export type SceneryChange = 'none' | 'installed' | 'changed' | 'removed'

function sceneryChangeOf(wasRegistered: boolean, isRegistered: boolean): SceneryChange {
  if (wasRegistered) return isRegistered ? 'changed' : 'removed'
  return isRegistered ? 'installed' : 'none'
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function gitInfoOf({ isGitRepo, repoName }: DiscoveredMod): ModGitInfo {
  return { isGitRepo, repoName }
}

/** The error of a mod that could not be read; official scenery has a fix of its own */
function modError(modInfo: DiscoveredMod, error: string, fix: string | null): ModError {
  const airport = officialAirport(modInfo)
  const found = { path: modInfo.path, error, type: modInfo.modType }
  return airport === null ? { ...found, fix } : { ...found, fix: OFFICIAL_SCENERY_FIX, airport }
}

class ModService {
  private registry: ModRegistry = {
    aircraft: new Map(),
    towers: new Map(),
  }
  // Scenery by airport, the user's own apart from the official, so neither can overwrite the other
  private userScenery: Map<string, { scenery: LoadedScenery; path: string }> = new Map()
  private officialScenery: Map<string, { scenery: LoadedScenery; path: string }> = new Map()
  // The user's packages that hold only a tower cab, combined with the scenery above
  private cabScenery: Map<string, { scenery: LoadedScenery; path: string }> = new Map()
  private customTowerPositions: Map<string, CustomTowerPosition> = new Map()
  // Airports whose tower position is the user's own (mods/tower-positions/), not a bundled one
  private userTowerPositionIcaos: Set<string> = new Set()
  private loaded = false
  // The load that runs or has ended: every caller of `loadMods` awaits this one
  private loadPromise: Promise<void> | null = null
  // The last re-read of official scenery asked for; the next one waits for it, whether it succeeds or fails
  private lastReload: Promise<unknown> = Promise.resolve()
  // The re-read of each airport that has not reached the host's list yet; later asks share it
  private pendingReloads: Map<string, Promise<SceneryChange>> = new Map()
  // Goes up once each time a load ends or official scenery changes; listeners are told then
  private registryVersion = 0
  private registryListeners = new Set<() => void>()
  // The scenery built for a registered one while a tower mod stands in for its tower
  private sceneryWithTower = new WeakMap<LoadedScenery, LoadedScenery>()
  // The scenery combined from a registered one and a cab-only package
  private sceneryWithCab = new WeakMap<LoadedScenery, { cab: LoadedScenery; built: LoadedScenery }>()

  // Track loading results for Mods UI
  private loadingResult: ModLoadingResult = {
    towers: [],
    aircraft: [],
    scenery: [],
    vmrFiles: [],
    towerPositions: { builtin: 0, custom: [] },
    errors: [],
    loadFailure: null,
  }

  // Track disabled mods (mod ids, lowercased)
  private disabledMods: Set<string> = new Set()

  // Scenery model errors listed under Errors, by mod id, kind and model id
  private reportedSceneryModels: Set<string> = new Set()

  /**
   * Initialize mod loading
   * Scans the mods directory and loads all valid mods
   * @param disabledModIds - Ids (`DiscoveredMod.id`, e.g. `mods/aircraft/b738`) of the mods to list without
   * registering; defaults to the saved `disabledMods` from the global settings
   * @returns The load running or already ended; every caller gets the same promise, and a later call's ids
   * are ignored
   */
  loadMods(disabledModIds: string[] = useGlobalSettingsStore.getState().disabledMods): Promise<void> {
    this.loadPromise ??= this.runLoad(disabledModIds)
    return this.loadPromise
  }

  /** Loads all mods once, then announces the registry change, whether the load succeeded or failed */
  private async runLoad(disabledModIds: string[]): Promise<void> {
    // Store disabled mods for checking
    this.disabledMods = new Set(disabledModIds.map((id) => id.toLowerCase()))

    // Reset loading result
    this.loadingResult = {
      towers: [],
      aircraft: [],
      scenery: [],
      vmrFiles: [],
      towerPositions: { builtin: 0, custom: [] },
      errors: [],
      loadFailure: null,
    }

    try {
      // Load custom VMR files first (highest priority for model matching)
      await customVMRService.loadVMRFiles()
      const vmrStats = customVMRService.getStats()
      this.loadingResult.vmrFiles = customVMRService.getLoadedFiles()
      if (vmrStats.vmrFiles > 0) {
        console.log(`[ModService] Loaded ${vmrStats.vmrFiles} VMR file(s)`)
      }

      // Load custom tower positions FIRST (needed for tower mod placement fallback)
      await this.loadCustomTowerPositions()
      const view3dCount = [...this.customTowerPositions.values()].filter((p) => p.view3d).length
      const view2dCount = [...this.customTowerPositions.values()].filter((p) => p.view2d).length

      // Get list of user-custom tower positions (not bundled)
      const customIcaos = await modApi.getCustomTowerPositionIcaos()
      this.userTowerPositionIcaos = new Set(customIcaos.map((icao) => icao.toUpperCase()))

      this.loadingResult.towerPositions = {
        builtin: this.customTowerPositions.size,
        custom: customIcaos,
      }
      console.log(
        `[ModService] Loaded ${this.customTowerPositions.size} tower position(s) (view3d: ${view3dCount}, view2d: ${view2dCount})`,
      )

      // Discover and load all mods recursively (supports git repos at any depth)
      await this.loadAllDiscoveredMods()
      this.reportUnusedCabs()

      this.logLoadingResult()
    } catch (error) {
      console.error('[ModService] Failed to load mods:', error)
      this.loadingResult.loadFailure = `The mods could not be loaded: ${errorText(error)}`
    }
    this.loaded = true // Mark as loaded even on error to prevent retry loops
    this.announceRegistryChange()
  }

  /**
   * Reads one airport's official scenery again and registers it, or drops it when the host no longer has it
   * Calls run one after the other, behind the load of the mods; no other airport's scenery is touched
   * @param icao - Airport code, in any letter case
   * @returns What happened to the airport's registered scenery; 'none' also before the load of the mods starts,
   * since that load reads the scenery itself
   * @throws When the mods or the manifest cannot be read; the registered scenery then stays as it was
   */
  reloadOfficialScenery(icao: string): Promise<SceneryChange> {
    const airport = icao.toUpperCase()
    const pending = this.pendingReloads.get(airport)
    if (pending) return pending
    const reload = this.lastReload.then(() => this.runReload(airport))
    this.pendingReloads.set(airport, reload)
    this.lastReload = reload.catch(() => {
      // The caller gets the failure; it must not stop the next re-read
    })
    return reload
  }

  private async runReload(airport: string): Promise<SceneryChange> {
    if (!this.loadPromise) {
      this.pendingReloads.delete(airport)
      return 'none'
    }
    await this.loadPromise

    // The ask has reached the host's list; a later ask must read again
    this.pendingReloads.delete(airport)
    const discovered = await modApi.discoverAllMods()
    const modInfo = discovered.find((mod) => officialAirport(mod) === airport)
    const found = modInfo ? { modInfo, manifest: await modApi.readModManifest(modInfo.path) } : null

    // Nothing below waits, so no one sees the airport between its old state and its new one
    const wasRegistered = this.officialScenery.has(airport)
    const hadScenery = this.dropOfficialScenery(airport, found?.modInfo.path ?? null)
    if (!hadScenery && !found) return 'none'
    if (found) this.loadSceneryMod(found.manifest, found.modInfo, true, gitInfoOf(found.modInfo))
    this.sortOfficialRows()
    this.announceRegistryChange()
    return sceneryChangeOf(wasRegistered, this.officialScenery.has(airport))
  }

  /**
   * Reads one of the user's own scenery packages again, after the app changed its manifest
   * @param id - The package's mod id
   * @throws When no scenery mod of the user's own has that id, or its manifest cannot be read or is invalid; the
   * registered package then stays as it was
   */
  public async reloadUserScenery(id: string): Promise<void> {
    await this.loadPromise
    const row = this.loadingResult.scenery.find((mod) => !mod.official && mod.id === id)
    if (!row) throw new Error(`No scenery mod of the user's own is named ${id}`)
    const parsed = parseSceneryManifest(await modApi.readModManifest(row.path))
    if (!parsed.ok) throw new Error(parsed.errors.join('; '))

    // Nothing below waits, so no one sees the package between its old state and its new one
    const scenery = resolveScenery(parsed.manifest, row)
    if (row.enabled) {
      // A package that lost its airport to another is in neither map, and stays unused
      const held = [this.userScenery, this.cabScenery].flatMap((registry) =>
        [...registry].filter(([, entry]) => entry.scenery.modId === id).map(([icao]) => ({ registry, icao })),
      )
      for (const { registry, icao } of held) registry.delete(icao)
      if (held.length > 0) this.registerScenery(scenery, row.path)
    }
    const next = { ...row, icao: scenery.icao, manifest: parsed.manifest }
    this.loadingResult = {
      ...this.loadingResult,
      scenery: this.loadingResult.scenery.map((mod) => (mod === row ? next : mod)),
    }
    this.announceRegistryChange()
  }

  /**
   * Lists the official airports whose registered scenery differs from the host's, in either direction
   * Runs in the same queue as the re-reads, so it starts after every change applied before it
   * @returns The airport codes that differ; empty without a request before the load of the mods starts
   * @throws When the mods cannot be read; the registered scenery then stays as it was
   */
  staleOfficialScenery(): Promise<string[]> {
    if (!this.loadPromise) return Promise.resolve([])
    const stale = this.lastReload.then(() => this.runStaleCheck())
    this.lastReload = stale.catch(() => {
      // The caller gets the failure; it must not stop the next re-read
    })
    return stale
  }

  private async runStaleCheck(): Promise<string[]> {
    if (!this.loadPromise) return []
    await this.loadPromise
    const discovered = await modApi.discoverAllMods()
    const host = officialPaths(discovered)
    const known = this.knownOfficialPaths()
    const changedOrGone = [...known].filter(([airport, path]) => host.get(airport) !== path).map(([airport]) => airport)
    const added = [...host.keys()].filter((airport) => !known.has(airport))
    return [...changedOrGone, ...added]
  }

  /** The path of each official airport this page knows; a version with a bad manifest by the path of its error */
  private knownOfficialPaths(): Map<string, string> {
    const known = new Map([...this.officialScenery].map(([airport, entry]) => [airport, entry.path] as const))
    for (const error of this.loadingResult.errors) {
      if (error.airport && !known.has(error.airport)) known.set(error.airport, error.path)
    }
    return known
  }

  /** Puts the scenery rows in the host's order: the user's mods as they stand, then official scenery by airport */
  private sortOfficialRows(): void {
    const { scenery } = this.loadingResult
    const official = scenery.filter((mod) => mod.official).sort((a, b) => (a.icao < b.icao ? -1 : 1))
    this.loadingResult.scenery = [...scenery.filter((mod) => !mod.official), ...official]
  }

  /**
   * Forgets an airport's official scenery: its registration, its row, its errors and which of them were reported
   * @param newPath - Folder of the version that takes its place, or null when none does
   * @returns Whether there was anything to forget
   */
  private dropOfficialScenery(airport: string, newPath: string | null): boolean {
    const { scenery, errors } = this.loadingResult
    const isOld = (mod: SceneryModInfo) => mod.official && mod.icao === airport
    const modId = `mods/.official/${airport.toLowerCase()}`
    const paths = new Set([modId, newPath, ...scenery.filter(isOld).map((mod) => mod.path)])
    const next = {
      ...this.loadingResult,
      scenery: scenery.filter((mod) => !isOld(mod)),
      errors: errors.filter((error) => error.airport !== airport && !paths.has(error.path)),
    }
    const hadScenery = next.scenery.length < scenery.length || next.errors.length < errors.length

    this.loadingResult = next
    this.officialScenery.delete(airport)
    for (const key of [...this.reportedSceneryModels]) {
      if (JSON.parse(key)[0] === modId) this.reportedSceneryModels.delete(key)
    }
    return hadScenery
  }

  /**
   * Log what was loaded: disabled mods are listed on the Mods and Scenery screen but counted only when loaded
   */
  private logLoadingResult(): void {
    const loadedAircraft = this.loadingResult.aircraft.filter((mod) => mod.enabled)
    const loadedTowers = this.loadingResult.towers.filter((mod) => mod.enabled)
    const loadedScenery = this.loadingResult.scenery.filter((mod) => mod.enabled)
    if (loadedAircraft.length > 0) {
      console.log(`[ModService] Loaded ${loadedAircraft.length} aircraft mod(s)`)
    }
    if (loadedTowers.length > 0) {
      const towerDetails = loadedTowers
        .map((t) => {
          const p = t.placement
          const placementInfo = p
            ? `position: ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}, height: ${p.height}m, ` +
              `rotation: ${p.rotation}° from ${p.source}`
            : 'no position'
          return `  - ${t.icao}: ${t.manifest.name} (${placementInfo})`
        })
        .join('\n')
      console.log(`[ModService] Loaded ${loadedTowers.length} tower mod(s):\n${towerDetails}`)
    }
    if (loadedScenery.length > 0) {
      console.log(`[ModService] Loaded ${loadedScenery.length} scenery mod(s)`)
    }

    if (this.loadingResult.errors.length > 0) {
      console.warn(`[ModService] ${this.loadingResult.errors.length} mod loading error(s):`)
      for (const err of this.loadingResult.errors) {
        console.warn(`  - ${err.path}: ${err.error}`)
      }
    }
  }

  /**
   * Discover and load all mods recursively
   * Supports git repos at any folder depth within the mods directory
   */
  private async loadAllDiscoveredMods(): Promise<void> {
    try {
      // Use recursive discovery to find all mods
      const discovered = await modApi.discoverAllMods()

      for (const modInfo of discovered) {
        await this.loadDiscoveredMod(modInfo)
      }
    } catch (error) {
      console.warn('Failed to discover mods:', error)
      this.loadingResult.loadFailure = `The mods folder could not be read: ${errorText(error)}`
    }
  }

  /**
   * Read a discovered mod's manifest and load the mod by its type; a failure is listed under Errors
   */
  private async loadDiscoveredMod(modInfo: DiscoveredMod): Promise<void> {
    // A disabled mod is still listed on the Mods and Scenery screen, but its model is not registered.
    // Official scenery has no switch, so a saved id never hides it.
    const enabled = modInfo.official === true || !this.disabledMods.has(modInfo.id.toLowerCase())
    const gitInfo = gitInfoOf(modInfo)

    try {
      const manifest = await modApi.readModManifest(modInfo.path)

      if (modInfo.modType === 'aircraft') {
        await this.loadAircraftMod(manifest as AircraftModManifest, modInfo, enabled, gitInfo)
      } else if (modInfo.modType === 'tower') {
        await this.loadTowerMod(manifest as TowerModManifest, modInfo, enabled, gitInfo)
      } else {
        this.loadSceneryMod(manifest, modInfo, enabled, gitInfo)
      }
    } catch (error) {
      const errorMsg = errorText(error)
      const isManifestError = errorMsg.includes('manifest')
      const problem = isManifestError ? 'Missing or invalid manifest.json' : errorMsg
      const fix = isManifestError ? 'Check that manifest.json is in this folder and is written as valid JSON.' : null
      this.loadingResult.errors.push(modError(modInfo, problem, fix))
    }
  }

  /**
   * Validate and register a scenery mod
   * One bad entry refuses the whole mod; a disabled mod is listed for the Mods UI, but not registered
   */
  private loadSceneryMod(rawManifest: unknown, modInfo: DiscoveredMod, enabled: boolean, gitInfo: ModGitInfo): void {
    const parsed = parseSceneryManifest(rawManifest)
    if (!parsed.ok) {
      this.loadingResult.errors.push(
        modError(modInfo, parsed.errors.join('; '), 'Correct these entries in manifest.json.'),
      )
      return
    }

    const scenery = resolveScenery(parsed.manifest, modInfo)
    if (enabled) this.registerScenery(scenery, modInfo.path)

    this.loadingResult.scenery.push({
      id: modInfo.id,
      path: modInfo.path,
      icao: scenery.icao,
      manifest: parsed.manifest,
      official: scenery.official,
      enabled,
      gitInfo,
    })
  }

  /**
   * Register an airport's scenery; of two mods for one airport the later by id wins, and the clash is
   * listed under Errors. The id is the same on the desktop and in a remote browser; the path is not
   */
  private registerScenery(scenery: LoadedScenery, path: string): void {
    const registered = this.registryFor(scenery)
    const candidate = { scenery, path }
    const existing = registered.get(scenery.icao)
    if (!existing) {
      registered.set(scenery.icao, candidate)
      return
    }

    const [loser, winner] = existing.scenery.modId < scenery.modId ? [existing, candidate] : [candidate, existing]
    registered.set(scenery.icao, winner)
    this.loadingResult.errors.push({
      path: loser.path,
      error: `Two scenery mods for ${scenery.icao}: ${loser.path} and ${winner.path}. Using ${winner.path}`,
      fix: 'Keep one: delete the folder of the other, or switch it off in Your mods.',
      type: 'scenery',
    })
  }

  /** The map a scenery mod is registered in: official, the user's cab only, or the user's other */
  private registryFor(scenery: LoadedScenery): Map<string, { scenery: LoadedScenery; path: string }> {
    if (scenery.official) return this.officialScenery
    return isCabOnly(scenery) ? this.cabScenery : this.userScenery
  }

  /** Lists under Errors each cab package left out because the user's other scenery has its own cab */
  private reportUnusedCabs(): void {
    for (const [icao, { path }] of this.cabScenery) {
      const user = this.userScenery.get(icao)
      if (!user?.scenery.models.some((model) => model.isCab)) continue
      this.loadingResult.errors.push({
        path,
        error: `The scenery mod ${user.path} already has a tower cab for ${icao}, so this one is not used.`,
        fix: 'Switch one of the two off in Your mods.',
        type: 'scenery',
      })
    }
  }

  /**
   * Load and register an aircraft mod
   * A disabled mod is listed for the Mods UI, but its model is not registered
   */
  private async loadAircraftMod(
    manifest: AircraftModManifest,
    modInfo: DiscoveredMod,
    enabled: boolean,
    gitInfo?: ModGitInfo,
  ): Promise<void> {
    const basePath = modInfo.path
    if (!manifest.modelFile || !this.validateModelFile(manifest.modelFile)) {
      this.loadingResult.errors.push({
        path: basePath,
        error: 'Invalid or missing model file',
        fix: MODEL_FILE_FIX,
        type: 'aircraft',
      })
      return
    }

    if (enabled) {
      // Use joinPath to handle OS-specific separators for Tauri asset protocol
      const modelUrl = joinPath(basePath, manifest.modelFile)
      this.registerAircraftMod(manifest, modelUrl, basePath)
    }

    // Track for Mods UI
    this.loadingResult.aircraft.push({
      id: modInfo.id,
      path: basePath,
      aircraftTypes: manifest.aircraftTypes || [],
      manifest,
      enabled,
      gitInfo,
    })
  }

  /**
   * Load and register a tower mod
   * A disabled mod is listed for the Mods UI, but its model is not registered
   */
  private async loadTowerMod(
    manifest: TowerModManifest,
    modInfo: DiscoveredMod,
    enabled: boolean,
    gitInfo?: ModGitInfo,
  ): Promise<void> {
    const basePath = modInfo.path
    if (!manifest.modelFile || !this.validateModelFile(manifest.modelFile)) {
      this.loadingResult.errors.push({
        path: basePath,
        error: 'Invalid or missing model file',
        fix: MODEL_FILE_FIX,
        type: 'tower',
      })
      return
    }

    if (enabled) {
      // Use joinPath to handle OS-specific separators for Tauri asset protocol
      const modelUrl = joinPath(basePath, manifest.modelFile)
      this.registerTowerMod(manifest, modelUrl, basePath)
    }

    // Get the ICAO from the manifest's airports array (first one for display)
    // Fall back to folder name if airports array is empty
    const icao =
      manifest.airports?.[0]?.toUpperCase() || basePath.replace(/\\/g, '/').split('/').pop()?.toUpperCase() || 'UNKNOWN'

    // Compute placement for logging
    const placement = this.computeTowerPlacement(manifest, icao)

    // Track for Mods UI
    this.loadingResult.towers.push({
      id: modInfo.id,
      path: basePath,
      icao,
      manifest,
      enabled,
      placement,
      gitInfo,
    })
  }

  /**
   * Compute the final tower placement from manifest position or tower-positions fallback
   * Note: This method can be called before tower positions are loaded,
   * so it checks both the manifest and falls back to tower-positions
   */
  private computeTowerPlacement(manifest: TowerModManifest, icao: string): TowerPlacement | null {
    // First priority: manifest modelPosition (or deprecated position/heightOffset)
    const modelPos = getModelPositionFromManifest(manifest)
    if (modelPos) {
      return {
        lat: modelPos.lat,
        lon: modelPos.lon,
        height: modelPos.height,
        rotation: modelPos.rotation,
        source: 'manifest',
      }
    }

    // Second priority: tower-positions data (if loaded)
    // Note: tower-positions provides camera position, we use lat/lon for model placement
    // but height should be 0 (model at ground level) since aglHeight is for camera
    const customPos = this.customTowerPositions.get(icao.toUpperCase())
    if (customPos?.view3d) {
      return {
        lat: customPos.view3d.lat,
        lon: customPos.view3d.lon,
        height: 0, // Model at ground level, not at camera height
        rotation: 0,
        source: 'tower-positions',
      }
    }

    // No position available
    return null
  }

  /**
   * Load custom tower positions from mods/tower-positions/*.json files
   * Also reads legacy mods/tower-positions.json for backward compatibility
   */
  private async loadCustomTowerPositions(): Promise<void> {
    try {
      const json = await modApi.readTowerPositions()

      // json is an object mapping ICAO codes to position objects (new or legacy format)
      for (const [icao, rawPosition] of Object.entries(json)) {
        const parsed = rawPosition as CustomTowerPosition | LegacyTowerPosition

        // Check if it's legacy format (has lat/lon/aglHeight at top level)
        if (isLegacyTowerPosition(parsed)) {
          // Convert legacy format to new format
          const converted = convertLegacyToNewFormat(parsed)
          this.customTowerPositions.set(icao.toUpperCase(), converted)
        } else {
          // New format with view3d/view2d
          const position: CustomTowerPosition = {}

          // Validate and store view3d if present
          if (parsed.view3d) {
            const v3d = parsed.view3d as RawView3dPosition
            // Support both 'height' (new) and 'aglHeight' (deprecated) field names
            const height = v3d.height ?? v3d.aglHeight
            if (typeof v3d.lat === 'number' && typeof v3d.lon === 'number' && typeof height === 'number') {
              position.view3d = {
                lat: v3d.lat,
                lon: v3d.lon,
                height: height,
                heading: v3d.heading,
              }
              const viewOrigin = parseViewOrigin(icao, v3d.viewOrigin)
              if (viewOrigin) position.view3d.viewOrigin = viewOrigin
            } else {
              console.warn(`Invalid view3d for ${icao}: missing required fields (lat, lon, height)`)
            }
          }

          // Validate and store view2d if present
          if (parsed.view2d) {
            const v2d = parsed.view2d as View2dPosition
            // Compute altitude: use direct altitude if provided, otherwise convert from vNasRange
            let altitude: number | undefined
            if (typeof v2d.altitude === 'number') {
              altitude = v2d.altitude
            } else if (typeof v2d.vNasRange === 'number') {
              altitude = v2d.vNasRange * VNAS_RANGE_TO_ALTITUDE_MULTIPLIER
            }

            if (altitude !== undefined) {
              position.view2d = {
                lat: v2d.lat,
                lon: v2d.lon,
                altitude,
                vNasRange: v2d.vNasRange, // Preserve raw value for reference
                heading: v2d.heading,
              }
            } else {
              // view2d exists but has no altitude info - use heading only with default altitude
              if (typeof v2d.heading === 'number') {
                position.view2d = {
                  altitude: TOPDOWN_ALTITUDE_DEFAULT,
                  heading: v2d.heading,
                }
              }
            }
          }

          // Only add if we have at least one valid view
          if (position.view3d || position.view2d) {
            this.customTowerPositions.set(icao.toUpperCase(), position)
          } else {
            console.warn(`Invalid tower position for ${icao}: no valid view3d or view2d settings`)
          }
        }
      }
    } catch (error) {
      console.warn('Failed to load tower positions:', error)
      // Not a fatal error - app continues with defaults
    }
  }

  /**
   * Get custom tower position for a specific airport (full object with both views)
   */
  getCustomTowerPosition(icao: string): CustomTowerPosition | undefined {
    return this.customTowerPositions.get(icao.toUpperCase())
  }

  /**
   * Get 3D view position for a specific airport
   * Returns undefined if no 3D position is defined
   */
  get3dPosition(icao: string): View3dPosition | undefined {
    return this.customTowerPositions.get(icao.toUpperCase())?.view3d
  }

  /**
   * Get 2D view position for a specific airport
   * Returns undefined if no 2D position is defined
   * Note: altitude is always resolved (from direct value or vNasRange conversion)
   */
  get2dPosition(icao: string): ResolvedView2dPosition | undefined {
    return this.customTowerPositions.get(icao.toUpperCase())?.view2d
  }

  /**
   * Check if an airport has a custom tower position defined
   * @param viewType - Optional: check for specific view ('3d' or '2d'), or 'any' for either
   */
  hasCustomPosition(icao: string, viewType: '3d' | '2d' | 'any' = 'any'): boolean {
    const position = this.customTowerPositions.get(icao.toUpperCase())
    if (!position) return false

    switch (viewType) {
      case '3d':
        return position.view3d !== undefined
      case '2d':
        return position.view2d !== undefined
      default:
        return position.view3d !== undefined || position.view2d !== undefined
    }
  }

  /**
   * Get aircraft model for a specific aircraft type
   */
  getAircraftModel(aircraftType: string): LoadedMod<AircraftModManifest> | undefined {
    return this.registry.aircraft.get(aircraftType.toUpperCase())
  }

  /**
   * Get tower model for a specific airport
   */
  getTowerModel(icao: string): LoadedMod<TowerModManifest> | undefined {
    return this.registry.towers.get(icao.toUpperCase())
  }

  /**
   * Get the scenery to draw at an airport: the user's own mod whole, else the official one, with the cab of
   * a cab-only mod added where the user's scenery has no cab of its own
   * While a tower mod is registered for the airport, the scenery's own tower model and cab are left out and
   * the buildings the tower replaces are in `replacedByTowerMod`. The same registered scenery gives the same
   * object, so a registry change elsewhere reloads nothing
   */
  getScenery(icao: string): LoadedScenery | null {
    const key = icao.toUpperCase()
    const scenery = this.combinedScenery(key)
    if (!scenery) return null
    if (!this.registry.towers.has(key)) return scenery

    let built = this.sceneryWithTower.get(scenery)
    if (!built) {
      const rest = withoutCab(scenery)
      built = {
        ...rest,
        models: rest.models.filter((model) => !model.isTower),
        replacedByTowerMod: scenery.models.filter((model) => model.isTower).flatMap((model) => model.replacesKeys),
        groundPlace: null,
      }
      this.sceneryWithTower.set(scenery, built)
    }
    return built
  }

  /**
   * Get the cab of a package of the user's own while it is the one its airport draws
   * Null for official scenery, and for a package that is switched off, has no cab or lost its place to another one
   */
  usedCab(mod: SceneryModInfo): LoadedSceneryModel | null {
    if (mod.official) return null
    return this.getScenery(mod.icao)?.models.find((model) => model.isCab && model.modId === mod.id) ?? null
  }

  /**
   * Get an airport's scenery as an inset window draws it: a copy whose model URLs load in any window
   * Insets draw no tower mod, so the scenery keeps its own tower model even where a tower mod replaces it.
   * They draw no cab, but hide the buildings a cab replaces and those a cab-only mod removes
   */
  getInsetScenery(icao: string): LoadedScenery | null {
    const scenery = this.combinedScenery(icao.toUpperCase())
    if (!scenery) return null
    const copy = structuredClone(withoutCab(scenery))
    for (const model of copy.models) model.modelUrl = convertToAssetUrlSync(model.modelUrl)
    return copy
  }

  /** Whether a scenery mod of the user's own, other than a cab-only one, is registered for an airport */
  hasUserScenery(icao: string): boolean {
    return this.userScenery.has(icao.toUpperCase())
  }

  /** The scenery registered for an upper-case ICAO code: the user's own mod, else the official one */
  private registeredScenery(key: string): LoadedScenery | null {
    return (this.userScenery.get(key) ?? this.officialScenery.get(key))?.scenery ?? null
  }

  /** The cab-only mod's scenery to use at an airport: none where the user's other scenery has its own cab */
  private usableCab(key: string): LoadedScenery | null {
    if (this.userScenery.get(key)?.scenery.models.some((model) => model.isCab)) return null
    return this.cabScenery.get(key)?.scenery ?? null
  }

  /** The registered scenery with the usable cab-only mod, the same object while both stay the same */
  private combinedScenery(key: string): LoadedScenery | null {
    const base = this.registeredScenery(key)
    const cab = this.usableCab(key)
    if (!base || !cab) return base ?? cab

    let combined = this.sceneryWithCab.get(base)
    if (combined?.cab !== cab) {
      combined = { cab, built: combineWithCab(base, cab) }
      this.sceneryWithCab.set(base, combined)
    }
    return combined.built
  }

  /**
   * Get the default 3D camera for an airport, or null when nothing defines one
   *
   * First match wins: a tower mod's camera (or, for a tower mod without one, the tower-positions entry), the
   * camera of a cab-only mod that is used, the user's scenery, the user's own tower position, the official
   * scenery, the bundled tower position. The official scenery's camera counts only while that scenery is the one
   * drawn.
   */
  getDefaultCamera(icao: string): View3dPosition | null {
    const key = icao.toUpperCase()
    const towerPosition = this.get3dPosition(key) ?? null
    const towerMod = this.registry.towers.get(key)
    if (towerMod) return getCameraPositionFromManifest(towerMod.manifest) ?? towerPosition

    return this.usableCab(key)?.cameraPosition ?? this.baseCamera(key, towerPosition)
  }

  /** The default camera from the user's or official scenery and the tower position, without any cab-only mod */
  private baseCamera(key: string, towerPosition: View3dPosition | null): View3dPosition | null {
    const scenery = this.registeredScenery(key)
    const isUserPosition = towerPosition !== null && this.userTowerPositionIcaos.has(key)
    if (scenery?.official && isUserPosition) return towerPosition
    return scenery?.cameraPosition ?? towerPosition
  }

  /**
   * Register an aircraft mod
   */
  registerAircraftMod(manifest: AircraftModManifest, modelUrl: string, basePath: string): void {
    const loadedMod: LoadedMod<AircraftModManifest> = {
      manifest,
      modelUrl,
      basePath,
    }

    // Register for each aircraft type
    for (const aircraftType of manifest.aircraftTypes) {
      this.registry.aircraft.set(aircraftType.toUpperCase(), loadedMod)
    }
  }

  /**
   * Register a tower mod
   */
  registerTowerMod(manifest: TowerModManifest, modelUrl: string, basePath: string): void {
    const loadedMod: LoadedMod<TowerModManifest> = {
      manifest,
      modelUrl,
      basePath,
    }

    // Register for each airport
    for (const airport of manifest.airports) {
      this.registry.towers.set(airport.toUpperCase(), loadedMod)
    }
  }

  /**
   * Get all loaded aircraft mods
   */
  getAllAircraftMods(): Map<string, LoadedMod<AircraftModManifest>> {
    return this.registry.aircraft
  }

  /**
   * Get all loaded tower mods
   */
  getAllTowerMods(): Map<string, LoadedMod<TowerModManifest>> {
    return this.registry.towers
  }

  /**
   * Subscribe to registry changes: one call after the load ends, failed or not, and one after each re-read of
   * official scenery that changed it
   * @param listener - Called once per change, with the registry answering
   * @returns Unsubscribe function
   */
  subscribe = (listener: () => void): (() => void) => {
    this.registryListeners.add(listener)
    return () => {
      this.registryListeners.delete(listener)
    }
  }

  /**
   * A number that goes up once for each registry change, for `useSyncExternalStore`
   */
  getRegistryVersion = (): number => this.registryVersion

  /** Bumps the registry version and calls every listener; a listener that throws is logged and the rest still run */
  private announceRegistryChange(): void {
    this.registryVersion++
    for (const listener of [...this.registryListeners]) {
      try {
        listener()
      } catch (error) {
        console.error('[ModService] Registry listener failed:', error)
      }
    }
  }

  /**
   * Check if mods are loaded
   */
  isLoaded(): boolean {
    return this.loaded
  }

  /**
   * Get mod statistics
   */
  getStats(): { aircraftModels: number; towerModels: number } {
    return {
      aircraftModels: this.registry.aircraft.size,
      towerModels: this.registry.towers.size,
    }
  }

  /**
   * Validate a model file path
   * Returns true if the file has a supported format
   */
  validateModelFile(modelFile: string): boolean {
    return isSupportedModelFormat(modelFile)
  }

  /**
   * Get the format of a model file
   */
  getModelFormat(modelFile: string): string | null {
    return getModelFormat(modelFile)
  }

  /**
   * Get list of supported model formats
   */
  getSupportedFormats(): readonly string[] {
    return SUPPORTED_MODEL_FORMATS
  }

  /**
   * Get the final tower placement for rendering a tower model
   * Uses the fallback chain: manifest.modelPosition -> tower-positions -> null
   *
   * @param icao Airport ICAO code
   * @returns TowerPlacement with lat/lon/height/rotation and source, or null if no position available
   */
  getTowerPlacement(icao: string): TowerPlacement | null {
    const towerMod = this.registry.towers.get(icao.toUpperCase())
    if (!towerMod) return null

    const manifest = towerMod.manifest

    // First priority: manifest modelPosition (or deprecated position/heightOffset)
    const modelPos = getModelPositionFromManifest(manifest)
    if (modelPos) {
      return {
        lat: modelPos.lat,
        lon: modelPos.lon,
        height: modelPos.height,
        rotation: modelPos.rotation,
        source: 'manifest',
      }
    }

    // Second priority: tower-positions data
    // Note: tower-positions provides camera position, we use lat/lon for model placement
    // but height should be 0 (model at ground level) since aglHeight is for camera
    const customPos = this.customTowerPositions.get(icao.toUpperCase())
    if (customPos?.view3d) {
      return {
        lat: customPos.view3d.lat,
        lon: customPos.view3d.lon,
        height: 0, // Model at ground level, not at camera height
        rotation: 0,
        source: 'tower-positions',
      }
    }

    // No position available
    return null
  }

  /**
   * Get the mod loading result for the Mods management UI
   * Contains information about all loaded mods, VMR files, tower positions, and errors
   */
  getModLoadingResult(): ModLoadingResult {
    return this.loadingResult
  }

  /**
   * List a scenery model that failed to load under Errors on the Mods and Scenery screen
   * A model is listed once, however often its airport is selected again
   * @param modId - The scenery's mod id (`LoadedScenery.modId`)
   * @param modelId - The model's id in the manifest
   * @param error - What the load failed with
   */
  reportSceneryModelError(modId: string, modelId: string, error: unknown): void {
    this.reportSceneryError(modId, 'load', modelId, {
      error: `Model "${modelId}" failed to load: ${errorText(error)}`,
      fix: `Check the model file of "${modelId}": it may be missing or damaged.`,
    })
  }

  /**
   * List a scenery model whose flashing material it does not have under Errors on the Mods and Scenery screen
   * A model is listed once, however often its airport is selected again
   * @param modId - The scenery's mod id (`LoadedScenery.modId`)
   * @param modelId - The model's id in the manifest
   * @param material - Name of the material no material in the model gives light for
   */
  reportSceneryFlashingLightMissing(modId: string, modelId: string, material: string): void {
    this.reportSceneryError(modId, 'flashing', modelId, {
      error: `Model "${modelId}": no glowing material is named "${material}", so nothing flashes`,
      fix:
        `Name the glowing material "${material}" in the model file, ` +
        'or correct flashingLight.material in manifest.json.',
    })
  }

  /** Lists one scenery model error once, apart from errors of other kinds and other models. */
  private reportSceneryError(
    modId: string,
    kind: 'load' | 'flashing',
    modelId: string,
    { error, fix }: Pick<ModError, 'error' | 'fix'>,
  ): void {
    const key = JSON.stringify([modId, kind, modelId])
    if (this.reportedSceneryModels.has(key)) return
    this.reportedSceneryModels.add(key)

    const mod = this.loadingResult.scenery.find((info) => info.id === modId)
    const path = mod?.path ?? modId
    this.loadingResult.errors.push({ path, error, fix: mod?.official ? OFFICIAL_SCENERY_FIX : fix, type: 'scenery' })
  }
}

// Export singleton instance
export const modService = new ModService()
export default modService
