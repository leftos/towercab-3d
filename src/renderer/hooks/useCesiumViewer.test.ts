import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const cesiumState = vi.hoisted(() => ({ viewerOptions: [] as Array<Record<string, unknown>> }))
const reactState = vi.hoisted(() => ({ cleanups: [] as Array<() => void> }))

// Run the hook's effects at once: the repo has no React renderer for tests.
vi.mock('react', () => ({
  useRef: <T>(initial: T) => ({ current: initial }),
  useState: <T>(initial: T) => [initial, () => {}] as const,
  useEffect: (effect: () => (() => void) | undefined) => {
    const cleanup = effect()
    if (cleanup) reactState.cleanups.push(cleanup)
  },
}))

vi.mock('@/hooks/useViewportGraphics', () => ({ useViewportGraphics: () => {} }))
vi.mock('@/utils/devIonServer', () => ({ setIonAccessToken: () => {} }))
vi.mock('@/utils/mapCredits', () => ({
  creditContainerFor: () => ({}),
  guardCreditLightbox: () => {},
  setMapCreditSource: () => {},
}))
vi.mock('@/utils/shadowDarkness', () => ({ toCesiumShadowDarkness: () => 0.1 }))
vi.mock('@/utils/silhouetteStage', () => ({ attachSilhouetteStage: () => () => {} }))
vi.mock('@/utils/viewportGraphics', () => ({
  resolveViewportGraphics: () => ({
    msaaSamples: 1,
    fxaa: false,
    hdr: false,
    ambientOcclusion: false,
    tileCacheSize: 100,
    terrainScreenSpaceError: 16,
    preloadTiles: false,
    outlines: false,
  }),
}))
vi.mock('@/utils/cesiumToneMapping', () => ({}))
vi.mock('@/utils/cesiumDebugPatch', () => ({ applyCesiumDebugPatch: () => {} }))
vi.mock('@/utils/environmentMap', () => ({ neutralEnvironmentMapOptions: () => ({}) }))
vi.mock('../constants/rendering', () => ({
  AIRCRAFT_POOL_SIZE: 0,
  getModelColorRgb: () => [1, 1, 1],
  getModelColorBlendAmount: () => 0,
}))
vi.mock('cesium', () => {
  class FakeColor {
    readonly kind = 'color'
    static fromCssColorString() {
      return {}
    }
  }
  class FakeViewer {
    scene = {
      globe: {},
      fog: {},
      screenSpaceCameraController: {},
      postProcessStages: { fxaa: {}, ambientOcclusion: {} },
      primitives: { add: () => {} },
    }
    screenSpaceEventHandler = { removeInputAction: () => {} }
    shadowMap = {}
    imageryLayers = { length: 0 }
    creditDisplay = {}
    constructor(_container: unknown, options: Record<string, unknown>) {
      cesiumState.viewerOptions.push(options)
    }
    isDestroyed() {
      return false
    }
    destroy() {}
  }
  return {
    Viewer: FakeViewer,
    Terrain: { fromWorldTerrain: () => ({}) },
    Color: FakeColor,
    ScreenSpaceEventType: { LEFT_CLICK: 0, LEFT_DOUBLE_CLICK: 1 },
    ShadowMode: { DISABLED: 0, ENABLED: 1, RECEIVE_ONLY: 3 },
    ColorBlendMode: { MIX: 0 },
    Matrix4: { IDENTITY: {} },
    Model: { fromGltfAsync: () => new Promise(() => {}) },
  }
})

import { type CesiumViewerSettings, useCesiumViewer } from '@/hooks/useCesiumViewer'

function viewerSettings(isInset: boolean): CesiumViewerSettings {
  return {
    cesiumIonToken: 'test-token',
    isInset,
    insetGraphics: { shadows: false },
    enableLighting: true,
    enableLogDepth: false,
    enableGroundAtmosphere: false,
    enableShadows: false,
    shadowMapSize: 2048,
    shadowMaxDistance: 1000,
    shadowDarkness: 0.5,
    shadowSoftness: false,
    shadowFadingEnabled: false,
    shadowNormalOffset: 0,
    modelBrightness: 1,
  } as unknown as CesiumViewerSettings
}

beforeEach(() => {
  cesiumState.viewerOptions.length = 0
  reactState.cleanups.length = 0
  vi.stubGlobal('document', {})
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useCesiumViewer render loop option', () => {
  it('turns Cesium own render loop off for an inset viewer', () => {
    useCesiumViewer({ current: {} as HTMLDivElement }, 'inset', viewerSettings(true))

    expect(cesiumState.viewerOptions).toHaveLength(1)
    expect(cesiumState.viewerOptions[0].useDefaultRenderLoop).toBe(false)
  })

  it('keeps Cesium own render loop on for the main viewer', () => {
    useCesiumViewer({ current: {} as HTMLDivElement }, 'main', viewerSettings(false))

    expect(cesiumState.viewerOptions).toHaveLength(1)
    expect(cesiumState.viewerOptions[0].useDefaultRenderLoop).toBe(true)
  })
})

describe('useCesiumViewer model pool refs', () => {
  it('owns the FSLTL flags with the other pool maps and clears them on cleanup', () => {
    const { modelPoolRefs } = useCesiumViewer({ current: {} as HTMLDivElement }, 'main', viewerSettings(false))
    modelPoolRefs.modelPoolIsFsltl.current.set(0, true)
    modelPoolRefs.modelPoolUrls.current.set(0, './a320.glb')

    for (const cleanup of reactState.cleanups) cleanup()

    expect(modelPoolRefs.modelPoolIsFsltl.current.size).toBe(0)
    expect(modelPoolRefs.modelPoolUrls.current.size).toBe(0)
  })
})
