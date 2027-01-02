/** Reads what the performance monitor tells of the setup, the scene, the settings and the memory. */

import type * as Cesium from 'cesium'
import { sharedInterpolatedStates } from '@/hooks/interpolation/frameState'
import { MAIN_VIEW_TILE_FACTOR } from '@/hooks/useCesiumViewer'
import { WEATHER_STAGE_NAME } from '@/hooks/weather/createWeatherStage'
import { rainShare } from '@/hooks/weather/rainShare'
import { useAirportStore } from '@/stores/airportStore'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useViewportStore } from '@/stores/viewportStore'
import { useWeatherStore } from '@/stores/weatherStore'
import type { FSLTLTextureScale, TerrainQuality } from '@/types/settings'
import { performanceMonitor } from '@/utils/performanceMonitor'
import type { PerformanceFacts, SceneEffect } from '@/utils/performanceReport'
import { dropTargets } from '@/utils/precipitationDrops'
import { isRemoteMode } from '@/utils/remoteMode'
import { weatherStageQuality } from '@/utils/weatherStage'

/** The settings drawer's words for the values */
const TERRAIN_WORDS: Record<TerrainQuality, string> = { 1: 'low', 2: 'medium', 3: 'high', 4: 'very high', 5: 'ultra' }
const TEXTURE_WORDS: Record<FSLTLTextureScale, string> = { full: '4K', '2k': '2K', '1k': '1K', '512': '512 px' }

/** What browsers tell of themselves beyond the DOM types */
interface BrowserNavigator {
  userAgent: string
  userAgentData?: { brands: readonly { brand: string; version: string }[] }
}

const BRANDS = [
  ['Edge', 'Microsoft Edge'],
  ['Chrome', 'Google Chrome'],
  ['Chrome', 'Chromium'],
] as const

/** In this order, since Edge names Chrome too, and both name Safari */
const USER_AGENT_PATTERNS = [
  ['Edge', /\bEdg(?:A|iOS)?\/(\d+)/],
  ['Firefox', /\b(?:Firefox|FxiOS)\/(\d+)/],
  ['Chrome', /\b(?:Chrome|CriOS)\/(\d+)/],
  ['Safari', /\bVersion\/(\d+)\S* .*Safari\//],
] as const

/**
 * The browser engine's name and major version.
 *
 * @param browser - The page's `navigator`
 * @returns Such as "Edge 150", or null for a browser it does not know
 */
export function browserName({ userAgent, userAgentData }: BrowserNavigator): string | null {
  for (const [name, brand] of BRANDS) {
    const found = userAgentData?.brands.find((entry) => entry.brand === brand)
    if (found) return `${name} ${Number.parseInt(found.version, 10)}`
  }
  for (const [name, pattern] of USER_AGENT_PATTERNS) {
    const version = pattern.exec(userAgent)?.[1]
    if (version) return `${name} ${version}`
  }
  return null
}

function readPageMemory(): PerformanceFacts['pageMemory'] {
  const { memory } = performance as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }
  return memory ? { usedBytes: memory.usedJSHeapSize, limitBytes: memory.jsHeapSizeLimit } : null
}

/** The map tiles the globe holds; Cesium counts them in a private field, without which there is no fact */
function readMapTiles({ scene }: Cesium.Viewer): PerformanceFacts['mapTiles'] {
  const { _surface: surface } = scene.globe as unknown as { _surface?: { _tileReplacementQueue?: { count?: number } } }
  const held = surface?._tileReplacementQueue?.count
  return held === undefined ? null : { held, limit: scene.globe.tileCacheSize * MAIN_VIEW_TILE_FACTOR }
}

function readCameraHeight({ camera, scene }: Cesium.Viewer): number | null {
  const ground = scene.globe.getHeight(camera.positionCartographic)
  return ground === undefined ? null : camera.positionCartographic.height - ground
}

/** A post-process stage, or a composite of several */
interface StageLike {
  name: string
  enabled: boolean
  /** The uniforms it draws with; the public `uniforms` reads undefined for one given as a function */
  _actualUniforms?: Record<string, unknown>
  length?: number
  get?: (index: number) => StageLike
}

function stagesOf(stages: Pick<StageLike, 'length' | 'get'>): StageLike[] {
  return Array.from({ length: stages.length ?? 0 }, (_, index) => stages.get?.(index)).filter((stage) => !!stage)
}

/** The drawn field of view in whole degrees, along the wider side of the picture */
function readFovDeg({ camera }: Cesium.Viewer): number | null {
  const { fov } = camera.frustum as { fov?: number }
  return fov === undefined ? null : Math.round((fov * 180) / Math.PI)
}

function isDrawingClouds({ scene }: Cesium.Viewer): boolean {
  const stage = stagesOf(scene.postProcessStages as unknown as StageLike).find(
    ({ name }) => name === WEATHER_STAGE_NAME,
  )
  if (!stage?.enabled) return false
  return [stage, ...stagesOf(stage)].some(({ _actualUniforms: uniforms }) => {
    const layerCount = uniforms?.u_layerCount
    return typeof layerCount === 'function' && layerCount() > 0
  })
}

/** Whether rain and snow fall in the picture, by the same targets and share as the drops are drawn by */
function readDrops(viewer: Cesium.Viewer): { rain: boolean; snow: boolean } {
  const { weather } = useSettingsStore.getState()
  const isTopDown = useViewportStore.getState().viewports[0].cameraState.viewMode === 'topdown'
  if (!weather.showWeatherEffects || !weather.showPrecipitation || isTopDown) return { rain: false, snow: false }
  const { precipitationShare } = weatherStageQuality(weather.stageQuality)
  const { precipitation } = useWeatherStore.getState()
  const targetsAt = (share: number) => dropTargets(precipitation, weather.precipitationIntensity, share)
  const unshared = targetsAt(precipitationShare)
  // Reading the share with rain said to fall moves where the drops' own loop ends it, so it is read only with rain
  if (unshared.rain.count + unshared.snow.count === 0) return { rain: false, snow: false }
  const targets = targetsAt(precipitationShare * rainShare(viewer, true))
  return { rain: targets.rain.count > 0, snow: targets.snow.count > 0 }
}

function readEffects(viewer: Cesium.Viewer | null): Record<SceneEffect, boolean | null> {
  const { cesium } = useSettingsStore.getState()
  const drops = viewer ? readDrops(viewer) : { rain: null, snow: null }
  return {
    buildings: cesium.buildings3D !== 'off',
    shadows: viewer ? viewer.shadows : null,
    clouds: viewer && isDrawingClouds(viewer),
    ...drops,
  }
}

function readSettings(): Pick<
  PerformanceFacts,
  'edgeSmoothing' | 'terrainQuality' | 'textureQuality' | 'mapTilesSetting'
> {
  const { cesium, graphics, memory } = useSettingsStore.getState()
  return {
    edgeSmoothing: graphics.msaaSamples === 1 ? 'off' : `${graphics.msaaSamples}x`,
    terrainQuality: TERRAIN_WORDS[cesium.terrainQuality],
    textureQuality: TEXTURE_WORDS[useGlobalSettingsStore.getState().msfsModels.textureScale],
    mapTilesSetting: memory.inMemoryTileCacheSize,
  }
}

/** The size the scene is drawn at, and the display's scale */
function readPicture(viewer: Cesium.Viewer | null): Pick<PerformanceFacts, 'drawnSize' | 'displayScalePercent'> {
  const ratio = window.devicePixelRatio
  return {
    drawnSize: viewer && { width: viewer.scene.drawingBufferWidth, height: viewer.scene.drawingBufferHeight },
    displayScalePercent: ratio > 0 ? Math.round(ratio * 100) : null,
  }
}

/** Reads every fact as it is now, from the stores, the browser and the main viewport's viewer. */
export function readPerformanceFacts(): PerformanceFacts {
  const viewer = performanceMonitor.getViewer()
  const { viewports } = useViewportStore.getState()
  return {
    version: APP_VERSION,
    app: isRemoteMode() ? 'remote browser' : 'desktop app',
    browser: browserName(navigator),
    views: viewports.length,
    ...readPicture(viewer),
    graphicsCard: performanceMonitor.getMetrics().gpuRenderer || null,
    airport: useAirportStore.getState().currentAirport?.icao ?? null,
    cameraHeightM: viewer && readCameraHeight(viewer),
    fovDeg: viewer && readFovDeg(viewer),
    aircraft: sharedInterpolatedStates.size,
    ...performanceMonitor.getDrawnCounts(),
    effects: readEffects(viewer),
    ...readSettings(),
    pageMemory: readPageMemory(),
    mapTiles: viewer && readMapTiles(viewer),
  }
}
