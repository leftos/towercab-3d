import type * as Cesium from 'cesium'
import { describe, expect, it, vi } from 'vitest'
import { type CesiumLightingSettings, useCesiumLighting } from '@/hooks/useCesiumLighting'
import { DEFAULT_SETTINGS } from '@/types/settings'
import { toCesiumShadowDarkness } from '@/utils/shadowDarkness'

// Run the hook's effect at once: the repo has no React renderer for tests, and the effect is the behaviour under test.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: (effect: () => void) => effect(),
}))

const DEFAULT_FAKE_SHADOW_MAP = {
  _terrainBias: {},
  _primitiveBias: {},
  debugCreateRenderStates: () => {},
  dirty: false,
}

function fakeViewer(shadowMap: Record<string, unknown> = DEFAULT_FAKE_SHADOW_MAP): Cesium.Viewer {
  return {
    isDestroyed: () => false,
    scene: { globe: {} },
    shadows: false,
    terrainShadows: undefined,
    shadowMap,
  } as unknown as Cesium.Viewer
}

interface ShadowMapValues {
  softShadows: boolean
  size: number
  maximumDistance: number
  darkness: number
  fadingEnabled: boolean
  normalOffset: boolean
}

function setterBackedShadowMap(initial: ShadowMapValues): Record<string, unknown> {
  const shadowMap: Record<string, unknown> = {
    _terrainBias: {},
    _primitiveBias: {},
    debugCreateRenderStates: () => {},
    dirty: false,
  }
  for (const key of Object.keys(initial) as Array<keyof ShadowMapValues>) {
    let value: unknown = initial[key]
    Object.defineProperty(shadowMap, key, {
      enumerable: true,
      get: () => value,
      set: (next: unknown) => {
        const changed = value !== next
        value = next
        shadowMap.dirty = changed
      },
    })
  }
  return shadowMap
}

function settings(
  sunElevationDeg: number | null,
  viewMode: '3d' | 'topdown' = '3d',
  insetShadows?: boolean,
): CesiumLightingSettings {
  const g = DEFAULT_SETTINGS.graphics
  return {
    isInset: insetShadows !== undefined,
    insetGraphics: insetShadows === undefined ? g.insetGraphics : { ...g.insetGraphics, shadows: insetShadows },
    viewMode,
    enableLighting: true,
    enableGroundAtmosphere: true,
    enableShadows: true,
    shadowMapSize: g.shadowMapSize,
    shadowMaxDistance: g.shadowMaxDistance,
    shadowDarkness: g.shadowDarkness,
    shadowSoftness: g.shadowSoftness,
    shadowFadingEnabled: g.shadowFadingEnabled,
    shadowNormalOffset: g.shadowNormalOffset,
    aircraftShadowsOnly: false,
    shadowDepthBias: g.shadowDepthBias,
    shadowPolygonOffsetFactor: g.shadowPolygonOffsetFactor,
    shadowPolygonOffsetUnits: g.shadowPolygonOffsetUnits,
    sunElevationDeg,
  }
}

describe('useCesiumLighting sun shadows', () => {
  it('turns sun shadows off once the sun is below the horizon', () => {
    const viewer = fakeViewer()
    useCesiumLighting(viewer, settings(-30))
    expect(viewer.shadows).toBe(false)
  })

  it('turns sun shadows off below the horizon in the top-down view too', () => {
    const viewer = fakeViewer()
    useCesiumLighting(viewer, settings(-30, 'topdown'))
    expect(viewer.shadows).toBe(false)
  })

  it('keeps sun shadows on while the sun is up', () => {
    const viewer = fakeViewer()
    useCesiumLighting(viewer, settings(30))
    expect(viewer.shadows).toBe(true)
  })

  it('keeps the shadow setting while the sun elevation is not known yet', () => {
    const viewer = fakeViewer()
    useCesiumLighting(viewer, settings(null))
    expect(viewer.shadows).toBe(true)
  })

  it('turns sun shadows off below the horizon in an inset viewport that has shadows enabled', () => {
    const viewer = fakeViewer()
    useCesiumLighting(viewer, settings(-30, '3d', true))
    expect(viewer.shadows).toBe(false)
  })

  it('keeps sun shadows on by day in an inset viewport that has shadows enabled', () => {
    const viewer = fakeViewer()
    useCesiumLighting(viewer, settings(30, '3d', true))
    expect(viewer.shadows).toBe(true)
  })

  it('keeps the shadow map dirty when soft shadows change in the top-down view', () => {
    const topDown = settings(30, 'topdown')
    const shadowMap = setterBackedShadowMap({
      softShadows: !topDown.shadowSoftness,
      size: topDown.shadowMapSize,
      maximumDistance: topDown.shadowMaxDistance,
      darkness: toCesiumShadowDarkness(topDown.shadowDarkness),
      fadingEnabled: topDown.shadowFadingEnabled,
      normalOffset: topDown.shadowNormalOffset,
    })
    const viewer = fakeViewer(shadowMap)
    useCesiumLighting(viewer, topDown)
    expect(shadowMap.softShadows).toBe(topDown.shadowSoftness)
    expect(shadowMap.dirty).toBe(true)
  })
})

/**
 * Height in meters below which a part of an aircraft casts nothing on the ground: the bias CesiumJS's receive
 * shader takes off a terrain pixel's depth (ShadowMapShader.js), over a light volume `lightRangeM` deep.
 */
function lostShadowHeightM(viewer: Cesium.Viewer, eyeDistanceM: number, lightRangeM: number, sunElevationDeg: number) {
  const { depthBias } = (viewer.shadowMap as unknown as { _terrainBias: { depthBias: number } })._terrainBias
  return depthBias * Math.max(eyeDistanceM * 0.01, 1) * lightRangeM * Math.sin((sunElevationDeg * Math.PI) / 180)
}

describe('useCesiumLighting ground shadow bias', () => {
  const cesiumDefault = () => ({ ...DEFAULT_FAKE_SHADOW_MAP, _terrainBias: { depthBias: 0.0001 }, _primitiveBias: {} })

  it.each(['3d', 'topdown'] as const)('keeps the ground shadow of an aircraft 1000 m away (%s)', (viewMode) => {
    const viewer = fakeViewer(cesiumDefault())
    useCesiumLighting(viewer, { ...settings(16, viewMode), aircraftShadowsOnly: true })
    expect(lostShadowHeightM(viewer, 1000, 12_700, 16)).toBeLessThan(1)
  })

  it('keeps the depth bias setting on ground that shadows itself', () => {
    const shadowMap = cesiumDefault()
    useCesiumLighting(fakeViewer(shadowMap), { ...settings(16), aircraftShadowsOnly: false })
    expect(shadowMap._terrainBias.depthBias).toBe(DEFAULT_SETTINGS.graphics.shadowDepthBias)
  })
})
