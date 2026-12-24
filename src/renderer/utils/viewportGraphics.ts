import type { CesiumViewerSettings } from '@/hooks/useCesiumViewer'
import type { InsetCachePreset, InsetMsaaPreset, InsetTerrainPreset } from '@/types'

/** Graphics flags resolved for one viewport (main or inset). */
export interface ViewportGraphics {
  msaaSamples: number
  fxaa: boolean
  hdr: boolean
  ambientOcclusion: boolean
  preloadTiles: boolean
  outlines: boolean
  /** Cesium's globe.maximumScreenSpaceError: lower loads more detailed terrain */
  terrainScreenSpaceError: number
  /** Cesium's globe.tileCacheSize, in tiles */
  tileCacheSize: number
}

type ViewportGraphicsSettings = Pick<
  CesiumViewerSettings,
  | 'msaaSamples'
  | 'enableFxaa'
  | 'enableHdr'
  | 'enableAmbientOcclusion'
  | 'enableAircraftSilhouettes'
  | 'insetGraphics'
  | 'terrainQuality'
  | 'inMemoryTileCacheSize'
>

function insetMsaaSamples(preset: InsetMsaaPreset, mainMsaaSamples: number): number {
  switch (preset) {
    case 'low':
      return 2
    case 'medium':
      return 4
    case 'match':
      return mainMsaaSamples
  }
}

/**
 * Maps terrain quality (1-5) to Cesium's maximumScreenSpaceError
 * Lower error = higher quality but more tiles to load
 */
function getScreenSpaceError(quality: number): number {
  const qualityMap: Record<number, number> = {
    1: 16, // Low - fast loading, blurry at distance
    2: 8, // Medium - balanced
    3: 4, // High - good quality
    4: 2, // Very High - excellent quality (Cesium default)
    5: 1, // Ultra - maximum quality, slower
  }
  return qualityMap[quality] ?? 4
}

// An imported settings file can lack the inset terrain and cache presets, so anything
// that names no fixed value follows the main view.
function insetTerrainError(preset: InsetTerrainPreset, mainError: number): number {
  if (preset === 'low') return 16
  if (preset === 'medium') return 12
  return mainError
}

function insetTileCacheSize(preset: InsetCachePreset, mainSize: number): number {
  if (preset === 'minimal') return 50
  if (preset === 'standard') return 200
  return mainSize
}

/**
 * Resolves the graphics flags one viewport uses from the shared app settings.
 *
 * @param settings - Graphics settings fields the viewports read
 * @param isInset - Whether this viewport is an inset
 * @returns The resolved flags for the viewport
 */
export function resolveViewportGraphics(settings: ViewportGraphicsSettings, isInset: boolean): ViewportGraphics {
  const { insetGraphics, inMemoryTileCacheSize } = settings
  const mainTerrainError = getScreenSpaceError(settings.terrainQuality)
  return {
    msaaSamples: isInset ? insetMsaaSamples(insetGraphics.msaa, settings.msaaSamples) : settings.msaaSamples,
    fxaa: settings.enableFxaa,
    hdr: settings.enableHdr,
    ambientOcclusion: settings.enableAmbientOcclusion,
    preloadTiles: isInset ? insetGraphics.preloadTiles : true,
    outlines: settings.enableAircraftSilhouettes && (!isInset || insetGraphics.silhouettes),
    terrainScreenSpaceError: isInset ? insetTerrainError(insetGraphics.terrain, mainTerrainError) : mainTerrainError,
    tileCacheSize: isInset ? insetTileCacheSize(insetGraphics.cache, inMemoryTileCacheSize) : inMemoryTileCacheSize,
  }
}
