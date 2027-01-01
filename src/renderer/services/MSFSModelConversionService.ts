/**
 * MSFS Model Conversion Service
 *
 * Handles on-the-fly conversion of FSLTL and AIG aircraft models from MSFS format
 * (GLTF + DDS textures) to standard GLB format that can be rendered by Cesium.
 *
 * ## Key Features
 * - Auto-detect FSLTL and AIG installations from Community folder
 * - Convert models on-demand when first needed (~1.5-2 seconds per model)
 * - Memory cache for converted model URLs (cleared on app close)
 * - Optional disk cache with configurable size limit and LRU eviction
 * - Parse aircraft.cfg to find model variants and texture directories
 *
 * ## Conversion Flow
 * 1. resolveSourceModel() - Find source GLTF + textures for a model
 * 2. convertModel() - Invoke Python converter via Tauri sidecar
 * 3. getCachedModel() - Get converted GLB path (memory or disk cache)
 *
 * @see AircraftModelService - Uses this for FSLTL/AIG model lookup
 */

import {
  askHostToConvert,
  ConversionFailures,
  HostPause,
  MAX_REFUSAL_RETRIES,
  refusalDelaySeconds,
} from '@/services/conversionFailures'
import { FailedModelLoads } from '@/services/failedModelLoads'
import { type CachedGlbInfo, listRemoteModels, loadListPatiently } from '@/services/hostModelCache'
import { CacheGeneration } from '@/services/modelCacheGeneration'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import type { MSFSModelSettings, MSFSModelSource } from '@/types'
import {
  airlineFallback,
  buildModelIndex,
  type MatchCandidate,
  type ModelIndex,
  matchCandidates,
  registrationModel,
} from '@/utils/aircraft/matchModel'
import { isTauri } from '@/utils/tauriApi'
import { aircraftDimensionsService } from './AircraftDimensionsService'

// =============================================================================
// Types
// =============================================================================

/** Information about a source model before conversion */
export interface SourceModelInfo {
  /** Source type (fsltl or aig) */
  source: MSFSModelSource
  /** Model name - display name from aircraft.cfg title */
  modelName: string
  /** Folder name - actual folder name (e.g., "FSLTL_A320_BAW_IAE") */
  folderName: string
  /** Full path to the aircraft folder (e.g., C:\...\SimObjects\Airplanes\FSLTL_A320_BAW_IAE) */
  aircraftFolderPath: string
  /** Path to the GLTF file */
  gltfPath: string
  /** Paths to texture directories */
  textureDirs: string[]
  /** Aircraft type code (e.g., "B738") - ICAO type designator */
  aircraftType: string
  /** Airline code (e.g., "AAL"), "ZZZZ" for generic white livery, or null for private aircraft */
  airlineCode: string | null
  /** Aircraft registration (e.g., "N100VE") - for private aircraft matching by exact callsign */
  atcId: string | null
}

/** Result of a model conversion */
export interface ConversionResult {
  /** Whether conversion succeeded */
  success: boolean
  /** Path to converted GLB file (if success) */
  glbPath?: string
  /** Object URL for the GLB (for in-memory cache) */
  blobUrl?: string
  /** Error message (if failed) */
  error?: string
  /** File size in bytes */
  fileSize?: number
}

/** Conversion status for tracking in-progress conversions */
export interface ConversionStatus {
  /** Model is currently being converted */
  converting: boolean
  /** Promise that resolves when conversion completes */
  promise?: Promise<ConversionResult>
  /** Timestamp when conversion started */
  startedAt?: number
}

/** Cache entry for converted models */
interface CacheEntry {
  /** Path or blob URL to the converted GLB */
  path: string
  /** File size in bytes */
  fileSize: number
  /** Last access time (for LRU eviction) */
  lastAccessed: number
  /** Whether this is a disk-cached file */
  isDiskCache: boolean
  /** Whether the model was converted in this session, or found on disk at start or by a lookup */
  origin: 'converted' | 'found'
}

/** Detection result for MSFS installations */
export interface MSFSDetectionResult {
  /** FSLTL installation found */
  fsltlFound: boolean
  /** Path to FSLTL base folder */
  fsltlPath?: string
  /** Number of FSLTL models available */
  fsltlModelCount?: number
  /** AIG installation found */
  aigFound: boolean
  /** Path to AIG base folder */
  aigPath?: string
  /** Number of AIG models available */
  aigModelCount?: number
}

/** What `convert_msfs_model` answers */
type HostConversion =
  | { success: true; outputPath: string; fileSize: number; durationMs: number }
  | { success: false; error: string; durationMs: number }

/** One source model as `GET /api/msfs/index` sends it: no folder or path fields, which stay on the host */
interface RemoteModel {
  modelName: string
  aircraftType: string
  airlineCode: string | null
  atcId: string | null
}

/** One answer of the host's model index */
interface RemoteModelIndex {
  fsltl: Map<string, SourceModelInfo>
  aig: Map<string, SourceModelInfo>
  /** False while the host has yet to list an enabled source */
  complete: boolean
}

/** What came of asking the host for its model index once */
interface RemoteIndexAnswer {
  /** Null when the index could not be read */
  index: RemoteModelIndex | null
  /** Whether a later answer may say more: the host is still listing, or it failed to answer */
  askAgain: boolean
}

/** What names a converted model */
type ConvertedName = Pick<SourceModelInfo, 'modelName' | 'source'>

/** Whether a conversion has been answered, or is to be asked for again */
type ConversionOutcome = 'done' | 'retry'

/** A conversion waiting for a free slot */
interface QueuedConversion {
  sourceInfo: SourceModelInfo
  resolve: (result: ConversionResult | Promise<ConversionResult>) => void
  aircraftPosition?: { lat: number; lon: number }
  /** Times the host has refused this conversion for load so far */
  refusals: number
}

/** A conversion the host was asked for */
interface RunningConversion extends QueuedConversion {
  /** The cache generation the host was asked in */
  generation: number
}

// =============================================================================
// Constants
// =============================================================================

/**
 * Converter version - must match CONVERTER_VERSION in convert_fsltl_batch.py
 * Increment this when converter logic changes to invalidate old cached GLB files
 * Version history:
 *   1: Initial version with source metadata embedding
 *   2: Added animation baking for MSFS models (fixes misaligned flaps, slats, gear, etc.)
 *   3: Fixed steering animations by using identity quaternion frame instead of frame 0
 *   4: Fixed model.cfg parsing to read GLTF filename from XML (fixes wrong engine variant textures)
 *   5: Fixed base_container resolution for FSLTL freighter variants (e.g., B77LF, B744F)
 *   6: Added --no-discovery mode; Rust now handles model.cfg parsing (fixes wrong engine variant for liveries)
 *   7: FROST materials (MSFS 2024 GeoDecalFrosted) made fully transparent instead of magenta
 *   8: Exclude cargo/attachment GTLFs from model selection; fix single-digit LOD matching
 *   9: The app hands over a JSON job; output names are a sanitized title plus a hash of it
 *  10: Each material draws its own part of a mesh, normals stay, see-through parts stay see-through, frost is left out
 */
const CONVERTER_VERSION = 11

/** How long a remote browser waits before it asks again for a model index it does not have in full */
const REMOTE_INDEX_RETRY_MS = 10_000

/** How long a remote browser goes on asking after the first answer */
const REMOTE_INDEX_RETRY_LIMIT_MS = 15 * 60_000

/**
 * A source's models by name. The host converts a remote's model by its name, so the paths are empty;
 * each entry gets its own array, so no two models share one.
 */
function remoteSourceModels(source: MSFSModelSource, models: RemoteModel[]): Map<string, SourceModelInfo> {
  return new Map(
    models.map((model) => [
      model.modelName,
      {
        source,
        modelName: model.modelName,
        folderName: '',
        aircraftFolderPath: '',
        gltfPath: '',
        textureDirs: [],
        aircraftType: model.aircraftType,
        airlineCode: model.airlineCode,
        atcId: model.atcId,
      },
    ]),
  )
}

/** Whether two source maps hold the same model names */
function sameNames(a: Map<string, SourceModelInfo>, b: Map<string, SourceModelInfo>): boolean {
  return a.size === b.size && [...a.keys()].every((name) => b.has(name))
}

// =============================================================================
// Service Class
// =============================================================================

class MSFSModelConversionServiceClass {
  /** Memory cache: modelKey -> CacheEntry */
  private memoryCache = new Map<string, CacheEntry>()

  /** Conversion status per model (prevents duplicate conversions) */
  private conversionStatus = new Map<string, ConversionStatus>()

  /** Models not to convert for now */
  private failures = new ConversionFailures(() => Date.now())

  /** Addresses of converted models that did not load when last tried */
  private failedLoads = new FailedModelLoads()

  /** A remote browser's wait for a host that cannot be reached or stays busy */
  private hostPause = new HostPause(() => Date.now())

  /** Which drop of the converted models the ones in memory came after */
  private generation = new CacheGeneration()

  /** Total size of cached models in bytes */
  private totalCacheSize = 0

  /** Maximum concurrent conversions: the host converts one at a time per remote browser */
  private readonly MAX_CONCURRENT = isTauri() ? 2 : 1

  /** Current number of active conversions */
  private activeConversions = 0

  /** Queue of pending conversion requests */
  private conversionQueue: QueuedConversion[] = []

  /** Current camera position for distance-based queue prioritization */
  private cameraPosition: { lat: number; lon: number } | null = null

  /** Last detection result */
  private lastDetection: MSFSDetectionResult | null = null

  /** FSLTL model index: modelName -> SourceModelInfo */
  private fsltlModels = new Map<string, SourceModelInfo>()

  /** AIG model index: modelName -> SourceModelInfo */
  private aigModels = new Map<string, SourceModelInfo>()

  /** Lookup maps over the two model maps, with the source settings they were built from */
  private builtIndex: { settingsKey: string; index: ModelIndex } | null = null

  /** Initialization promise - allows multiple callers to await the same initialization */
  private initPromise: Promise<void> | null = null

  /** Whether this browser is asking again for an incomplete model index; one loop at a time */
  private refreshingRemoteIndex = false

  /** Whether initialization has completed (for stats/diagnostics) */
  private initCompleted = false

  // ===========================================================================
  // INITIALIZATION
  // ===========================================================================

  /**
   * Initialize the service by detecting MSFS installations
   * @param onProgress Optional callback to report progress during initialization (status, percentage 0-100)
   */
  async initialize(onProgress?: (status: string, progress?: number) => void): Promise<void> {
    // If initialization already started, return the existing promise
    // This ensures React StrictMode double-invocations await the same initialization
    if (this.initPromise) {
      return this.initPromise
    }

    // Create and store the initialization promise
    this.initPromise = this.doInitialize(onProgress)
    return this.initPromise
  }

  /**
   * Internal initialization logic
   */
  private async doInitialize(onProgress?: (status: string, progress?: number) => void): Promise<void> {
    const settings = useGlobalSettingsStore.getState().msfsModels
    console.log('[MSFSConversion] Initialize settings:', {
      cacheDirectory: settings.cacheDirectory,
      communityPath: settings.communityPath,
      isTauri: isTauri(),
    })

    // In remote browser mode, fetch model index from host
    if (!isTauri()) {
      onProgress?.('Getting the list of aircraft models from the host PC...', 0)
      await this.fetchRemoteModelIndex()
      onProgress?.('List of aircraft models loaded', 100)
      console.log('[MSFSConversion] Service initialized (remote mode)')
      return
    }

    // First, load any pre-cached models from disk (makes them immediately available)
    // This phase is ~30% of MSFS init
    onProgress?.('Loading converted aircraft models...', 0)
    await this.loadCachedModels((status) => {
      onProgress?.(status, 15)
    })
    onProgress?.('Converted aircraft models loaded', 30)

    // Then detect MSFS installations for on-demand conversion
    // This phase is ~70% of MSFS init
    // Only index enabled sources to avoid unnecessary scanning
    if (settings.communityPath) {
      await this.detectInstallationsSelective(
        settings.communityPath,
        settings.enableFsltl,
        settings.enableAig,
        (status, subProgress) => {
          // Map sub-progress (0-100) to 30-100 range
          const progress = 30 + Math.round((subProgress ?? 50) * 0.7)
          onProgress?.(status, progress)
        },
      )
    }

    this.initCompleted = true
    console.log('[MSFSConversion] Service initialized')
  }

  /**
   * Drop model matches computed from an older MSFS model index or holding addresses of cleared files
   *
   * Imported dynamically: AircraftModelService imports this module.
   */
  private async clearModelMatchCache(cause: 'index changed' | 'files cleared'): Promise<void> {
    const { aircraftModelService } = await import('./AircraftModelService')
    if (cause === 'files cleared') aircraftModelService.convertedFilesCleared()
    else aircraftModelService.clearCache()
  }

  /**
   * Fetch model index and already-converted models from remote host (for browser mode). Returns
   * after the first index answer; an incomplete or failed one is asked for again in the background.
   */
  private async fetchRemoteModelIndex(): Promise<void> {
    const { index, askAgain } = await this.readRemoteModelIndex()
    if (index) this.applyRemoteModelIndex(index)
    await this.loadRemoteConvertedModels()

    // After the converted-models fetch, so a frame resolved in that window sees the new
    // memory cache too. A cached match must not outlive the index it was computed from.
    if (index) await this.clearModelMatchCache('index changed')
    if (askAgain) this.startRemoteIndexRefresh()
  }

  /**
   * Ask the host for its model index once; a failure is logged
   */
  private async readRemoteModelIndex(): Promise<RemoteIndexAnswer> {
    try {
      const response = await fetch('/api/msfs/index')
      if (!response.ok) {
        console.warn('[MSFSConversion] Failed to fetch model index:', response.status)
        // A 404 comes from a server without the route, which has no host behind it
        return { index: null, askAgain: response.status >= 500 }
      }
      const data = (await response.json()) as { fsltl: RemoteModel[]; aig: RemoteModel[]; complete?: boolean }
      const index = {
        fsltl: remoteSourceModels('fsltl', data.fsltl),
        aig: remoteSourceModels('aig', data.aig),
        // An older host does not say, and never lists more later
        complete: data.complete ?? true,
      }
      return { index, askAgain: !index.complete }
    } catch (error) {
      console.warn('[MSFSConversion] Failed to fetch model index:', error)
      // A body that is not JSON is a web page from a dev server without the route, not a host
      return { index: null, askAgain: !(error instanceof SyntaxError) }
    }
  }

  /**
   * Replace both source maps with an answer's. Returns whether the set of model names changed.
   */
  private applyRemoteModelIndex(index: RemoteModelIndex): boolean {
    const changed = !sameNames(this.fsltlModels, index.fsltl) || !sameNames(this.aigModels, index.aig)
    this.replaceSourceModels('fsltl', index.fsltl)
    this.replaceSourceModels('aig', index.aig)
    if (changed) {
      this.failures.clear()
      console.log(
        `[MSFSConversion] Loaded ${index.fsltl.size + index.aig.size} models from remote (${index.fsltl.size} FSLTL, ${index.aig.size} AIG)${index.complete ? '' : ', host still listing'}`,
      )
    }
    return changed
  }

  /**
   * Ask again for the model index in the background, unless that is already going on
   */
  private startRemoteIndexRefresh(): void {
    if (this.refreshingRemoteIndex) return
    this.refreshingRemoteIndex = true
    this.refreshRemoteIndex(Date.now() + REMOTE_INDEX_RETRY_LIMIT_MS)
      .catch((error) => console.error('[MSFSConversion] Refreshing the model index failed:', error))
      .finally(() => {
        this.refreshingRemoteIndex = false
      })
  }

  /**
   * Ask for the model index at every interval until it is complete or `deadline` has come
   */
  private async refreshRemoteIndex(deadline: number): Promise<void> {
    while (Date.now() + REMOTE_INDEX_RETRY_MS <= deadline) {
      await new Promise((resolve) => setTimeout(resolve, REMOTE_INDEX_RETRY_MS))
      const { index } = await this.readRemoteModelIndex()
      if (!index) continue
      if (this.applyRemoteModelIndex(index)) await this.clearModelMatchCache('index changed')
      if (index.complete) return
    }
    console.warn('[MSFSConversion] The host has not sent its complete model list; reload the page to ask again')
  }

  /**
   * Load the host's already-converted models into the memory cache. Returns false when the host did not send them.
   */
  private async loadRemoteConvertedModels(): Promise<boolean> {
    const generation = this.generation.startList()
    const listed = await listRemoteModels()
    // The models were dropped since they were listed
    if (generation !== this.generation.current) {
      return this.generation.isListed || this.loadRemoteConvertedModels()
    }
    if (!listed) return false

    const loadedCount = listed.filter((model) => this.addListed(model)).length
    const skippedCount = listed.length - loadedCount

    // Count FSLTL vs AIG models for debugging
    const fsltlCount = Array.from(this.memoryCache.keys()).filter((k) => k.startsWith('fsltl_')).length
    const aigCount = Array.from(this.memoryCache.keys()).filter((k) => k.startsWith('aig_')).length
    console.log(
      `[MSFSConversion] Loaded ${loadedCount} pre-converted models from host cache`,
      `(${fsltlCount} FSLTL, ${aigCount} AIG)${skippedCount > 0 ? `, skipped ${skippedCount} outdated` : ''}`,
    )
    return true
  }

  /**
   * Take a listed model into memory, unless a lookup or a conversion already did. Returns false for one the
   * current converter did not write: an old or missing version, no embedded source and title, or damaged.
   */
  private addListed({ model_key: key, path, file_size: fileSize, converter_version: version }: CachedGlbInfo): boolean {
    if (key === null || version !== CONVERTER_VERSION) return false
    this.failures.onFile(key)
    if (!this.memoryCache.has(key)) {
      this.memoryCache.set(key, { path, fileSize, lastAccessed: Date.now(), isDiskCache: true, origin: 'found' })
      this.totalCacheSize += fileSize
    }
    return true
  }

  /**
   * Load the converted models in the host's cache folder into the memory cache, which makes them
   * immediately available, and delete the outdated ones. Returns false when the host did not send them.
   */
  private async loadCachedModels(onProgress?: (status: string) => void): Promise<boolean> {
    if (!isTauri()) return true

    try {
      await this.generation.deletionEnded()
      const generation = this.generation.startList()
      const { invoke } = await import('@tauri-apps/api/core')
      const cachedModels = await invoke<CachedGlbInfo[]>('list_converted_models')
      if (cachedModels.length === 0) {
        console.log('[MSFSConversion] No cached models found')
        return true
      }
      onProgress?.(`Loading converted aircraft models (${cachedModels.length})...`)

      let deletedCount = 0
      for (const cached of cachedModels) {
        // The models were dropped since they were listed
        if (generation !== this.generation.current) {
          return this.generation.isListed || this.loadCachedModels(onProgress)
        }
        if (this.addListed(cached)) continue
        await this.deleteOutdatedModel(cached)
        deletedCount++
      }

      console.log(
        `[MSFSConversion] Loaded ${cachedModels.length - deletedCount} cached models`,
        `(${Math.round(this.totalCacheSize / 1024 / 1024)}MB), outdated: ${deletedCount}`,
      )
      return true
    } catch (error) {
      console.warn('[MSFSConversion] Failed to load cached models:', error)
      return false
    }
  }

  /** Delete a model the current converter did not write; a failure is logged */
  private async deleteOutdatedModel(cached: CachedGlbInfo): Promise<void> {
    console.log(
      `[MSFSConversion] Deleting outdated model ${cached.file_name}`,
      `(version ${cached.converter_version ?? 'unknown'}, need ${CONVERTER_VERSION})`,
    )
    try {
      await this.deleteConvertedModel(cached.file_name)
    } catch (e) {
      console.warn(`[MSFSConversion] Failed to delete outdated model ${cached.file_name}:`, e)
    }
  }

  /** Have the host delete one converted model from its cache folder */
  private async deleteConvertedModel(fileName: string): Promise<void> {
    const { invoke } = await import('@tauri-apps/api/core')
    await invoke<void>('delete_converted_model', { fileName })
  }

  /**
   * Get current MSFS model settings
   */
  getSettings(): MSFSModelSettings {
    return useGlobalSettingsStore.getState().msfsModels
  }

  // ===========================================================================
  // DETECTION
  // ===========================================================================

  /**
   * Detect FSLTL and AIG installations from Community folder path
   * @param onProgress Optional callback to report progress (status, percentage 0-100)
   */
  async detectInstallations(
    communityPath: string,
    onProgress?: (status: string, progress?: number) => void,
  ): Promise<MSFSDetectionResult> {
    if (!isTauri()) {
      // In browser mode, we can't access the file system directly
      return { fsltlFound: false, aigFound: false }
    }

    try {
      const { invoke } = await import('@tauri-apps/api/core')

      onProgress?.('Searching the Community folder...', 0)
      const result = await invoke<MSFSDetectionResult>('detect_msfs_installations', {
        communityPath,
      })

      this.lastDetection = result
      console.log('[MSFSConversion] Detection result:', result)
      onProgress?.('Community folder searched', 20)

      // Calculate progress ranges based on what's found
      const hasFsltl = result.fsltlFound && result.fsltlPath
      const hasAig = result.aigFound && result.aigPath

      // Allocate 20-100% range: split evenly if both present
      let fsltlEnd = 100
      let aigStart = 20

      if (hasFsltl && hasAig) {
        fsltlEnd = 60 // 20-60 for FSLTL
        aigStart = 60 // 60-100 for AIG
      }

      // Build model indexes if found
      if (hasFsltl) {
        await this.buildFsltlIndex(result.fsltlPath!, (status, subPct) => {
          const pct = 20 + Math.round((subPct / 100) * (fsltlEnd - 20))
          onProgress?.(status, pct)
        })
        onProgress?.('FSLTL models read', fsltlEnd)
      }

      if (hasAig) {
        await this.buildAigIndex(result.aigPath!, (status, subPct) => {
          const pct = aigStart + Math.round((subPct / 100) * (100 - aigStart))
          onProgress?.(status, pct)
        })
        onProgress?.('AIG models read', 100)
      }

      return result
    } catch (error) {
      console.error('[MSFSConversion] Detection failed:', error)
      return { fsltlFound: false, aigFound: false }
    }
  }

  /**
   * Detect FSLTL and AIG installations, but only index enabled sources
   * Used at startup to avoid scanning disabled sources
   * @param onProgress Optional callback to report progress (status, percentage 0-100)
   */
  async detectInstallationsSelective(
    communityPath: string,
    enableFsltl: boolean,
    enableAig: boolean,
    onProgress?: (status: string, progress?: number) => void,
  ): Promise<MSFSDetectionResult> {
    if (!isTauri()) {
      return { fsltlFound: false, aigFound: false }
    }

    try {
      const { invoke } = await import('@tauri-apps/api/core')

      onProgress?.('Searching the Community folder...', 0)
      const result = await invoke<MSFSDetectionResult>('detect_msfs_installations', {
        communityPath,
      })

      this.lastDetection = result
      console.log('[MSFSConversion] Detection result:', result)
      onProgress?.('Community folder searched', 20)

      // Only index enabled sources
      const willIndexFsltl = enableFsltl && result.fsltlFound && result.fsltlPath
      const willIndexAig = enableAig && result.aigFound && result.aigPath

      // Allocate 20-100% range: split evenly if both will be indexed
      let fsltlEnd = 100
      let aigStart = 20

      if (willIndexFsltl && willIndexAig) {
        fsltlEnd = 60 // 20-60 for FSLTL
        aigStart = 60 // 60-100 for AIG
      }

      // Build model indexes only if enabled
      if (willIndexFsltl) {
        await this.buildFsltlIndex(result.fsltlPath!, (status, subPct) => {
          const pct = 20 + Math.round((subPct / 100) * (fsltlEnd - 20))
          onProgress?.(status, pct)
        })
        onProgress?.('FSLTL models read', fsltlEnd)
      } else if (!enableFsltl && result.fsltlFound) {
        onProgress?.('FSLTL is switched off', fsltlEnd)
      }

      if (willIndexAig) {
        await this.buildAigIndex(result.aigPath!, (status, subPct) => {
          const pct = aigStart + Math.round((subPct / 100) * (100 - aigStart))
          onProgress?.(status, pct)
        })
        onProgress?.('AIG models read', 100)
      } else if (!enableAig && result.aigFound) {
        onProgress?.('AIG is switched off', 100)
      }

      return result
    } catch (error) {
      console.error('[MSFSConversion] Detection failed:', error)
      return { fsltlFound: false, aigFound: false }
    }
  }

  /**
   * Index a source on-demand (when user enables it in settings)
   * Call this after user enables FSLTL or AIG in settings
   * @param source - 'fsltl' or 'aig'
   * @param onProgress Optional callback to report progress (progress: 0-100, status: string)
   */
  async indexSourceOnDemand(
    source: MSFSModelSource,
    onProgress?: (progress: number, status: string) => void,
  ): Promise<boolean> {
    if (!this.lastDetection) {
      console.warn('[MSFSConversion] Cannot index on-demand: detection not yet complete')
      return false
    }

    try {
      if (source === 'fsltl' && this.lastDetection.fsltlFound && this.lastDetection.fsltlPath) {
        onProgress?.(10, 'Reading FSLTL models...')
        await this.buildFsltlIndex(this.lastDetection.fsltlPath, (status, progress) => {
          // Map buildFsltlIndex progress (0-100) to our overall progress (10-95)
          const overallProgress = 10 + (progress ?? 50) * 0.85
          onProgress?.(overallProgress, status)
        })
        onProgress?.(100, 'FSLTL models read')
        console.log('[MSFSConversion] FSLTL indexed on-demand')
        return true
      } else if (source === 'aig' && this.lastDetection.aigFound && this.lastDetection.aigPath) {
        onProgress?.(10, 'Reading AIG models...')
        await this.buildAigIndex(this.lastDetection.aigPath, (status, progress) => {
          // Map buildAigIndex progress (0-100) to our overall progress (10-95)
          const overallProgress = 10 + (progress ?? 50) * 0.85
          onProgress?.(overallProgress, status)
        })
        onProgress?.(100, 'AIG models read')
        console.log('[MSFSConversion] AIG indexed on-demand')
        return true
      } else {
        console.warn(`[MSFSConversion] Source ${source} not available for on-demand indexing`)
        return false
      }
    } catch (error) {
      console.error(`[MSFSConversion] Failed to index ${source} on-demand:`, error)
      return false
    }
  }

  /**
   * Get last detection result
   */
  getDetectionResult(): MSFSDetectionResult | null {
    return this.lastDetection
  }

  // ===========================================================================
  // MODEL INDEXING
  // ===========================================================================

  /**
   * Build index of available FSLTL models
   */
  private async buildFsltlIndex(
    fsltlPath: string,
    onProgress?: (status: string, progress: number) => void,
  ): Promise<void> {
    if (!isTauri()) return

    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const { listen } = await import('@tauri-apps/api/event')

      onProgress?.('Reading FSLTL models...', 0)

      // Listen for progress events from Rust backend
      const unlisten = await listen<{ progress: number; processed: number; total: number }>(
        'msfs-indexing-progress',
        (event) => {
          const { progress, processed, total } = event.payload
          onProgress?.(`Reading FSLTL models (${processed} of ${total})...`, progress)
        },
      )

      try {
        const models = await invoke<SourceModelInfo[]>('list_fsltl_models', {
          basePath: fsltlPath,
        })

        this.setSourceModels('fsltl', new Map(models.map((model) => [model.modelName, model])))

        // A cached match computed from the previous index must not outlive it
        await this.clearModelMatchCache('index changed')

        onProgress?.(`FSLTL models found: ${models.length.toLocaleString()}`, 100)

        // Log sample model names to help debug matching
        const sampleNames = Array.from(this.fsltlModels.keys()).slice(0, 10)
        console.log(
          `[MSFSConversion] Indexed ${this.fsltlModels.size} FSLTL models, samples: ${sampleNames.join(', ')}`,
        )
      } finally {
        unlisten()
      }
    } catch (error) {
      console.error('[MSFSConversion] Failed to index FSLTL models:', error)
    }
  }

  /**
   * Build index of available AIG models
   */
  private async buildAigIndex(aigPath: string, onProgress?: (status: string, progress: number) => void): Promise<void> {
    if (!isTauri()) return

    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const { listen } = await import('@tauri-apps/api/event')

      onProgress?.('Reading AIG models...', 0)

      // Listen for progress events from Rust backend
      const unlisten = await listen<{ progress: number; processed: number; total: number }>(
        'msfs-indexing-progress',
        (event) => {
          const { progress, processed, total } = event.payload
          onProgress?.(`Reading AIG models (${processed} of ${total})...`, progress)
        },
      )

      try {
        const models = await invoke<SourceModelInfo[]>('list_aig_models', {
          basePath: aigPath,
        })

        this.setSourceModels('aig', new Map(models.map((model) => [model.modelName, model])))

        // A cached match computed from the previous index must not outlive it
        await this.clearModelMatchCache('index changed')

        onProgress?.(`AIG models found: ${models.length.toLocaleString()}`, 100)

        console.log(`[MSFSConversion] Indexed ${this.aigModels.size} AIG models`)
      } finally {
        unlisten()
      }
    } catch (error) {
      console.error('[MSFSConversion] Failed to index AIG models:', error)
    }
  }

  // ===========================================================================
  // MODEL RESOLUTION
  // ===========================================================================

  /**
   * The lookup maps over the enabled sources, built again after the models or the source settings change
   */
  private get modelIndex(): ModelIndex {
    const { priority, enableFsltl, enableAig } = this.getSettings()
    const settingsKey = JSON.stringify([priority, enableFsltl, enableAig])
    if (this.builtIndex?.settingsKey !== settingsKey) {
      const sources = priority
        .filter((source) => (source === 'fsltl' ? enableFsltl : enableAig))
        .map((source) => [...(source === 'fsltl' ? this.fsltlModels : this.aigModels).values()])
      this.builtIndex = { settingsKey, index: buildModelIndex(sources) }
    }
    return this.builtIndex.index
  }

  /** Replace one source's models from a new index, which can bring a mended file: nothing stays blocked */
  private setSourceModels(source: MSFSModelSource, models: Map<string, SourceModelInfo>): void {
    this.replaceSourceModels(source, models)
    this.failures.clear()
  }

  private replaceSourceModels(source: MSFSModelSource, models: Map<string, SourceModelInfo>): void {
    if (source === 'fsltl') this.fsltlModels = models
    else this.aigModels = models
    this.builtIndex = null
  }

  /**
   * Find source model info for a given model name
   * Checks enabled sources in priority order
   */
  resolveSourceModel(modelName: string): SourceModelInfo | null {
    return this.modelIndex.byName.get(modelName) ?? null
  }

  /**
   * The models to try for an aircraft, best first
   *
   * @param alternatives - Model names the user's rules give for the aircraft, in their order
   */
  matchCandidates(
    aircraftType: string,
    airlineCode: string | null,
    callsign: string | null | undefined,
    alternatives: string[],
  ): Generator<MatchCandidate> {
    const request = { aircraftType, airlineCode, callsign }
    return matchCandidates(request, this.modelIndex, alternatives, (type) =>
      aircraftDimensionsService.getDimensions(type),
    )
  }

  /** Whether an enabled source has a private livery of this type for this callsign */
  hasRegistration(aircraftType: string, callsign: string): boolean {
    return registrationModel(this.modelIndex, aircraftType, callsign) !== null
  }

  /**
   * Find an airline's model among common narrowbody types, for an aircraft of unknown type
   */
  findAirlineFallbackModel(airlineCode: string): SourceModelInfo | null {
    return airlineFallback(this.modelIndex, airlineCode)
  }

  // ===========================================================================
  // CAMERA POSITION (for distance-based queue prioritization)
  // ===========================================================================

  /**
   * Set the current camera position for distance-based queue prioritization.
   * Call this from a hook when the camera moves to ensure conversions are
   * prioritized for aircraft closest to the camera.
   */
  setCameraPosition(lat: number, lon: number): void {
    this.cameraPosition = { lat, lon }
  }

  /**
   * Calculate great-circle distance between two points in nautical miles.
   * Uses Haversine formula for accuracy.
   */
  private calculateDistanceNM(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 3440.065 // Earth's radius in nautical miles
    const dLat = ((lat2 - lat1) * Math.PI) / 180
    const dLon = ((lon2 - lon1) * Math.PI) / 180
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
    return R * c
  }

  // ===========================================================================
  // CONVERSION
  // ===========================================================================

  /**
   * Convert a model on-demand
   * Returns immediately if model is already cached
   * @param sourceInfo Source model information
   * @param aircraftPosition Optional position of the aircraft needing this model (for queue prioritization)
   */
  async convertModel(
    sourceInfo: SourceModelInfo,
    aircraftPosition?: { lat: number; lon: number },
  ): Promise<ConversionResult> {
    const modelKey = this.getModelKey(sourceInfo)

    const inMemory = this.fromMemory(modelKey)
    if (inMemory) return inMemory

    // Check if conversion is already in progress
    const status = this.conversionStatus.get(modelKey)
    if (status?.converting && status.promise) {
      return status.promise
    }

    // Record the conversion before the first await, so a second call for the same model joins it
    const promise = this.convertUncached(sourceInfo, modelKey, aircraftPosition)
    this.conversionStatus.set(modelKey, {
      converting: true,
      promise,
      startedAt: Date.now(),
    })
    return promise
  }

  /** The answer for a model that is in memory, else null */
  private fromMemory(modelKey: string): ConversionResult | null {
    const cached = this.memoryCache.get(modelKey)
    if (!cached) return null
    cached.lastAccessed = Date.now()
    return { success: true, glbPath: cached.path, fileSize: cached.fileSize }
  }

  /**
   * Answer from the disk cache when the model is there, else queue its conversion. A lookup the files
   * were cleared under is made again, and none is made while the host deletes them.
   */
  private async convertUncached(
    sourceInfo: SourceModelInfo,
    modelKey: string,
    aircraftPosition?: { lat: number; lon: number },
  ): Promise<ConversionResult> {
    if (this.generation.isDeleting) await this.generation.deletionEnded()
    const generation = this.generation.current

    // A remote browser has no lookup to wait for, so its conversion is queued at once
    const onDisk = isTauri() ? await this.checkDiskCache(sourceInfo, modelKey) : null
    if (generation !== this.generation.current) return this.convertUncached(sourceInfo, modelKey, aircraftPosition)
    if (onDisk) {
      this.addToCacheEntry(modelKey, onDisk.path, onDisk.file_size, 'found')
      this.conversionStatus.set(modelKey, { converting: false })
      return { success: true, glbPath: onDisk.path }
    }

    // Start new conversion (or queue if at max concurrent)
    return this.queueConversion(sourceInfo, aircraftPosition)
  }

  /**
   * Queue a conversion request
   * @param sourceInfo Source model information
   * @param aircraftPosition Optional position of the aircraft needing this model
   */
  private queueConversion(
    sourceInfo: SourceModelInfo,
    aircraftPosition?: { lat: number; lon: number },
  ): Promise<ConversionResult> {
    const modelKey = this.getModelKey(sourceInfo)

    const promise = new Promise<ConversionResult>((resolve) => {
      // Always queue first, then let processQueue() sort by distance and start
      // This ensures closer aircraft are prioritized even when there's capacity
      this.conversionQueue.push({ sourceInfo, resolve, aircraftPosition, refusals: 0 })
    })

    // Track conversion status
    this.conversionStatus.set(modelKey, {
      converting: true,
      promise,
      startedAt: Date.now(),
    })

    // Trigger queue processing (will sort by distance and start if capacity available)
    this.processQueue()

    return promise
  }

  /**
   * Execute a model conversion, unless a list named the model while it was queued
   */
  private async executeConversion(queued: QueuedConversion): Promise<void> {
    const modelKey = this.getModelKey(queued.sourceInfo)
    const inMemory = this.fromMemory(modelKey)
    if (inMemory) {
      this.conversionStatus.set(modelKey, { converting: false })
      queued.resolve(inMemory)
      return
    }
    this.activeConversions++
    const item: RunningConversion = { ...queued, generation: this.generation.current }
    // A conversion waiting to be asked for again is still in progress
    let outcome: ConversionOutcome = 'done'

    try {
      // In remote browser mode, use HTTP API
      outcome = isTauri()
        ? await this.executeHostConversion(item, modelKey)
        : await this.executeRemoteConversion(item, modelKey)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error(`[MSFSConversion] Failed to convert ${modelKey}:`, message)
      outcome = this.failConversion(item, modelKey, message)
    } finally {
      this.activeConversions--
      if (outcome === 'done') {
        this.conversionStatus.set(modelKey, { converting: false })
      }

      // Process next queued conversion
      this.processQueue()
    }
  }

  /**
   * Execute a model conversion on the host, which writes the GLB into its cache folder and names it
   */
  private async executeHostConversion(item: RunningConversion, modelKey: string): Promise<ConversionOutcome> {
    const { sourceInfo } = item
    const { invoke } = await import('@tauri-apps/api/core')
    const result = await invoke<HostConversion>('convert_msfs_model', {
      source: sourceInfo.source,
      folderName: sourceInfo.folderName,
      textureScale: this.getSettings().textureScale,
      // Pass the specific livery title to convert only this livery
      liveryTitle: sourceInfo.modelName,
      // Pass explicit GLTF path (critical for AIG shared models where GLTF
      // is in a different folder than the livery aircraft.cfg)
      gltfPath: sourceInfo.gltfPath,
      // Pass explicit texture directories from indexing (critical for AIG models
      // where multiple liveries share the same base model folder)
      textureDirs: sourceInfo.textureDirs,
    })

    if (!result.success) {
      console.warn(`[MSFSConversion] Conversion failed for ${modelKey} (${result.durationMs}ms): ${result.error}`)
      console.warn(`[MSFSConversion] Source: ${sourceInfo.source}, Folder: ${sourceInfo.folderName}`)
      return this.failConversion(item, modelKey, result.error)
    }
    if (this.askAgainIfLate(item, modelKey)) return 'retry'

    console.log(`[MSFSConversion] Converted ${modelKey} in ${result.durationMs}ms`)
    this.addToCacheEntry(modelKey, result.outputPath, result.fileSize, 'converted')
    this.failures.succeeded(modelKey)
    item.resolve({ success: true, glbPath: result.outputPath, fileSize: result.fileSize })
    return 'done'
  }

  /** Ask for a model anew, for the same callers, when the files were cleared since the host was asked */
  private askAgainIfLate(item: RunningConversion, modelKey: string): boolean {
    if (item.generation === this.generation.current) return false
    console.log(`[MSFSConversion] Cache cleared during the conversion of ${modelKey}; asking for it again`)
    item.resolve(this.convertUncached(item.sourceInfo, modelKey, item.aircraftPosition))
    return true
  }

  /** Answer the callers, and block the model unless the failure came too late or a list named the model meanwhile */
  private failConversion(item: RunningConversion, modelKey: string, error: string): ConversionOutcome {
    if (this.askAgainIfLate(item, modelKey)) return 'retry'
    const inMemory = this.fromMemory(modelKey)
    if (!inMemory) this.failures.record(modelKey)
    item.resolve(inMemory ?? { success: false, error })
    return 'done'
  }

  /**
   * Execute model conversion via remote HTTP API (for browser mode). Returns 'retry' when the
   * conversion is queued again; the caller frees the slot meanwhile. A paused host is sent nothing.
   */
  private async executeRemoteConversion(item: RunningConversion, modelKey: string): Promise<ConversionOutcome> {
    if (this.hostPause.endsAt() !== null) {
      item.resolve({ success: false, error: 'Host paused' })
      return 'done'
    }
    const answer = await askHostToConvert(item.sourceInfo.modelName, this.getSettings().textureScale)
    switch (answer.kind) {
      case 'refused':
        return this.handleRefusal(item, modelKey, answer.retryAfter)
      case 'unreachable': {
        const seconds = this.hostPause.unreachable()
        console.warn(`[MSFSConversion] No connection to the host (${answer.reason}); asking nothing for ${seconds}s`)
        item.resolve({ success: false, error: answer.reason })
        return 'done'
      }
      case 'failed':
        this.hostPause.answered()
        console.warn(`[MSFSConversion] Remote conversion failed for ${modelKey}: ${answer.error}`)
        return this.failConversion(item, modelKey, answer.error)
      case 'converted':
        this.hostPause.answered()
        if (this.askAgainIfLate(item, modelKey)) return 'retry'
        this.takeRemoteModel(item, modelKey, answer.outputPath)
        return 'done'
    }
  }

  private takeRemoteModel(item: QueuedConversion, modelKey: string, outputPath: string): void {
    console.log(`[MSFSConversion] Remote conversion succeeded for ${modelKey}`)

    // Build URL to the converted model (URL-encode to handle spaces and special characters)
    const modelUrl = `/api/msfs/${encodeURIComponent(outputPath)}`

    // Add to cache (remote files don't have local size info)
    this.memoryCache.set(modelKey, {
      path: modelUrl,
      fileSize: 0,
      lastAccessed: Date.now(),
      isDiskCache: true,
      origin: 'converted',
    })
    this.failures.succeeded(modelKey)
    item.resolve({ success: true, glbPath: modelUrl })
  }

  /**
   * The host refused a conversion for load: queue it again after `Retry-After` seconds, up to
   * MAX_REFUSAL_RETRIES times, then pause the host. A refusal never counts as a failure.
   */
  private handleRefusal(item: QueuedConversion, modelKey: string, retryAfter: string | null): ConversionOutcome {
    if (item.refusals >= MAX_REFUSAL_RETRIES) {
      console.warn(`[MSFSConversion] Host stayed busy for ${modelKey}; giving up for now`)
      this.hostPause.busy()
      item.resolve({ success: false, error: 'Host busy' })
      return 'done'
    }
    const delaySeconds = refusalDelaySeconds(retryAfter)
    console.info(`[MSFSConversion] Host busy for ${modelKey}; retrying in ${delaySeconds}s`)
    setTimeout(() => {
      this.conversionQueue.push({ ...item, refusals: item.refusals + 1 })
      this.processQueue()
    }, delaySeconds * 1000)
    return 'retry'
  }

  /**
   * Process items in the conversion queue.
   * Prioritizes aircraft closest to the camera when position data is available.
   * Continues processing while there's capacity and items in queue.
   * Starts nothing while the host deletes the converted files.
   */
  private processQueue(): void {
    if (this.generation.isDeleting) return

    // Sort queue by distance before processing (closest first)
    if (this.cameraPosition && this.conversionQueue.length > 1) {
      this.conversionQueue.sort((a, b) => {
        // Items without position go to the end
        if (!a.aircraftPosition && !b.aircraftPosition) return 0
        if (!a.aircraftPosition) return 1
        if (!b.aircraftPosition) return -1

        const distA = this.calculateDistanceNM(
          this.cameraPosition!.lat,
          this.cameraPosition!.lon,
          a.aircraftPosition.lat,
          a.aircraftPosition.lon,
        )
        const distB = this.calculateDistanceNM(
          this.cameraPosition!.lat,
          this.cameraPosition!.lon,
          b.aircraftPosition.lat,
          b.aircraftPosition.lon,
        )
        return distA - distB
      })
    }

    // Start conversions while we have capacity
    while (this.activeConversions < this.MAX_CONCURRENT && this.conversionQueue.length > 0) {
      const next = this.conversionQueue.shift()
      if (next) {
        this.executeConversion(next)
      }
    }
  }

  // ===========================================================================
  // CACHING
  // ===========================================================================

  /**
   * Get model key for cache lookups
   */
  private getModelKey(sourceInfo: SourceModelInfo): string {
    return `${sourceInfo.source}_${sourceInfo.modelName}`
  }

  /**
   * Add a model in the host's cache folder to the cache, evicting LRU entries if over limit
   */
  private addToCacheEntry(modelKey: string, path: string, fileSize: number, origin: CacheEntry['origin']): void {
    const entry: CacheEntry = {
      path,
      fileSize,
      lastAccessed: Date.now(),
      isDiskCache: true,
      origin,
    }

    this.forgetEntry(modelKey)
    this.memoryCache.set(modelKey, entry)
    this.totalCacheSize += fileSize

    this.enforceLimit()
  }

  /** Take a model out of memory and out of the size figure; its file stays */
  private forgetEntry(modelKey: string): void {
    this.totalCacheSize -= this.memoryCache.get(modelKey)?.fileSize ?? 0
    this.memoryCache.delete(modelKey)
  }

  /**
   * Enforce cache size limit using LRU eviction
   *
   * In a chosen folder the limit counts and evicts every model. In the default folder it counts and
   * evicts only models converted in this session, never one found on disk: all models loaded at start
   * have the same access time, so they would go in directory order, models on screen included.
   */
  private async enforceLimit(): Promise<void> {
    const settings = this.getSettings()
    if (settings.cacheLimitMB === null) return // Unlimited

    const limitBytes = settings.cacheLimitMB * 1024 * 1024

    // Get disk cache entries sorted by last access (oldest first)
    const diskEntries = Array.from(this.memoryCache.entries())
      .filter(([, entry]) => entry.isDiskCache && (settings.cacheDirectory || entry.origin === 'converted'))
      .sort((a, b) => a[1].lastAccessed - b[1].lastAccessed)

    // Evict oldest entries until under limit
    let currentSize = diskEntries.reduce((sum, [, e]) => sum + e.fileSize, 0)

    for (const [key, entry] of diskEntries) {
      if (currentSize <= limitBytes) break
      currentSize -= entry.fileSize

      // Evicted, cleared or converted again while the host deleted an earlier file
      if (this.memoryCache.get(key) !== entry) continue
      this.memoryCache.delete(key)
      this.totalCacheSize -= entry.fileSize

      try {
        await this.deleteConvertedModel(entry.path.slice(entry.path.search(/[^\\/]+$/)))
      } catch (e) {
        console.warn(`[MSFSConversion] Failed to delete cache file ${entry.path}:`, e)
      }

      console.log(`[MSFSConversion] Evicted ${key} from cache (LRU)`)
    }
  }

  /**
   * Find a model converted after the cache was loaded (by another process, or for a remote
   * browser): the host looks the GLB up by the name it gives it. An outdated GLB is a miss, so
   * the model is converted again over it.
   */
  private async checkDiskCache(sourceInfo: ConvertedName, modelKey: string): Promise<CachedGlbInfo | null> {
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      const cached = await invoke<CachedGlbInfo | null>('find_converted_model', {
        source: sourceInfo.source,
        liveryTitle: sourceInfo.modelName,
      })
      if (cached?.converter_version === CONVERTER_VERSION) return cached
    } catch (e) {
      console.warn(`[MSFSConversion] Failed to look up ${modelKey} in the disk cache:`, e)
    }

    return null
  }

  /**
   * Get cached model path (returns null if not cached)
   */
  getCachedModel(modelName: string, source: MSFSModelSource): string | null {
    return this.fromMemory(`${source}_${modelName}`)?.glbPath ?? null
  }

  /**
   * A converted model did not load. The first time it is worth one more load: the host is asked whether it
   * still has the file. A browser cannot ask that: it forgets a model a source lists, which the host then
   * converts or finds, and keeps the address of any other. The second time in a row the model counts as one
   * that failed to convert.
   *
   * @returns The lookup on the host, or null when there is none to wait for
   */
  modelLoadFailed(model: ConvertedName, address: string): Promise<void> | null {
    const modelKey = `${model.source}_${model.modelName}`
    if (this.failedLoads.failedAgain(address)) {
      this.forgetEntry(modelKey)
      this.failures.recordLoads(modelKey)
      return null
    }
    if (!isTauri()) {
      if (this.resolveSourceModel(model.modelName)) this.forgetEntry(modelKey)
      return null
    }
    this.forgetEntry(modelKey)
    return this.findAgain(model, modelKey)
  }

  /** Take a model back into memory when the host still has its file; nothing is converted */
  private async findAgain(model: ConvertedName, modelKey: string): Promise<void> {
    await this.generation.deletionEnded()
    const generation = this.generation.current
    const onDisk = await this.checkDiskCache(model, modelKey)
    if (!onDisk || generation !== this.generation.current) return
    this.addToCacheEntry(modelKey, onDisk.path, onDisk.file_size, 'found')
  }

  modelLoaded(address: string): void {
    this.failedLoads.succeeded(address)
  }

  /**
   * Check if a model is being converted
   */
  isConverting(modelName: string, source: MSFSModelSource): boolean {
    const modelKey = `${source}_${modelName}`
    return this.conversionStatus.get(modelKey)?.converting ?? false
  }

  /**
   * When the model may be converted again, or null when it may now: the end of its own block or, for
   * a model not yet converted, of the host's pause, whichever is later
   */
  conversionBlockedUntil(modelName: string, source: MSFSModelSource): number | null {
    const modelKey = `${source}_${modelName}`
    const own = this.failures.blockedUntil(modelKey)
    const pause = this.memoryCache.has(modelKey) ? null : this.hostPause.endsAt()
    return Math.max(own ?? 0, pause ?? 0) || null
  }

  /** How often the converted models were dropped, for telling a model converted since from the one before it */
  get cacheGeneration(): number {
    return this.generation.current
  }

  /**
   * Take the number the host gives the state of its model cache, undefined from a host that gives none. Another
   * one than the last says that the files were cleared or the folder changed: what the page knows of them is dropped.
   */
  hostGeneration(number: number | undefined): void {
    // A browser is greeted with the number that holds; the desktop window hears only of a change
    if (!this.generation.isNews(number, isTauri())) return
    this.startAnew().catch((error) => console.error('[MSFSConversion] Failed to list the models anew:', error))
  }

  /** Drop the converted models and list them anew, so that one named only by a rule has an address again */
  private async startAnew(): Promise<void> {
    const matchesCleared = this.dropAll()
    const generation = this.generation.current
    const isOver = () => generation !== this.generation.current
    const load = () => (isTauri() ? this.loadCachedModels() : this.loadRemoteConvertedModels())
    await Promise.all([matchesCleared, loadListPatiently(load, isOver)])
    // A match worked out before the list came passed over the models only the list names
    if (!isOver()) await this.clearModelMatchCache('index changed')
  }

  /** Forget every converted model and every failed conversion. Resolves once the model matches holding their addresses are gone too. */
  private dropAll(): Promise<void> {
    this.generation.raise()

    // Revoke blob URLs for memory-only cache
    for (const [, entry] of this.memoryCache) {
      if (!entry.isDiskCache && entry.path.startsWith('blob:')) {
        URL.revokeObjectURL(entry.path)
      }
    }
    this.memoryCache.clear()
    this.totalCacheSize = 0
    this.failures.clear()
    return this.clearModelMatchCache('files cleared')
  }

  /**
   * Drop all converted models, then have the host delete the files. They are dropped also when the host
   * fails part way, since it may have deleted any of the files by then.
   */
  async clearCache(): Promise<void> {
    const matchesCleared = this.dropAll()
    await this.generation.run(matchesCleared, () => this.deleteConvertedModels())
    this.processQueue()
    await matchesCleared
    console.log('[MSFSConversion] Cache cleared')
  }

  /** Have the host delete every converted model in its cache folder; a failure is logged */
  private async deleteConvertedModels(): Promise<void> {
    if (!isTauri()) return
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      this.hostGeneration(await invoke<number>('clear_converted_models'))
    } catch (error) {
      console.error('[MSFSConversion] Failed to clear disk cache:', error)
    }
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): {
    entryCount: number
    totalSizeMB: number
    limitMB: number | null
  } {
    const settings = this.getSettings()
    return {
      entryCount: this.memoryCache.size,
      totalSizeMB: Math.round((this.totalCacheSize / 1024 / 1024) * 100) / 100,
      limitMB: settings.cacheLimitMB,
    }
  }

  // ===========================================================================
  // MODEL LISTING
  // ===========================================================================

  /**
   * Get list of available models for a source
   */
  getAvailableModels(source: MSFSModelSource): SourceModelInfo[] {
    const models = source === 'fsltl' ? this.fsltlModels : this.aigModels
    return Array.from(models.values())
  }

  /**
   * Get count of available models
   */
  getModelCounts(): { fsltl: number; aig: number } {
    return {
      fsltl: this.fsltlModels.size,
      aig: this.aigModels.size,
    }
  }

  /**
   * Get combined service statistics
   */
  getStats(): {
    fsltlCount: number
    aigCount: number
    cacheCount: number
    isInitialized: boolean
  } {
    return {
      fsltlCount: this.fsltlModels.size,
      aigCount: this.aigModels.size,
      cacheCount: this.memoryCache.size,
      isInitialized: this.initCompleted,
    }
  }
}

// =============================================================================
// Singleton Instance
// =============================================================================

export const MSFSModelConversionService = new MSFSModelConversionServiceClass()
