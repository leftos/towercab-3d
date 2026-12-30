import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const cesiumState = vi.hoisted(() => ({
  viewerOptions: [] as Array<Record<string, unknown>>,
  globes: [] as Array<Record<string, unknown>>,
  fromWorldTerrain: vi.fn(() => ({})),
  poolSize: 0,
  fromGltfAsync: vi.fn(),
  addPrimitive: vi.fn(),
  keepSkyAboveEllipsoid: vi.fn(),
}))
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
vi.mock('@/utils/environmentMap', () => ({
  keepSkyAboveEllipsoid: cesiumState.keepSkyAboveEllipsoid,
  neutralEnvironmentMapOptions: () => ({}),
}))
vi.mock('../constants/rendering', () => ({
  get AIRCRAFT_POOL_SIZE() {
    return cesiumState.poolSize
  },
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
      primitives: { add: cesiumState.addPrimitive },
    }
    screenSpaceEventHandler = { removeInputAction: () => {} }
    shadowMap = {}
    imageryLayers = { length: 0 }
    creditDisplay = {}
    constructor(_container: unknown, options: Record<string, unknown>) {
      cesiumState.viewerOptions.push(options)
      cesiumState.globes.push(this.scene.globe)
    }
    isDestroyed() {
      return false
    }
    destroy() {}
  }
  return {
    Viewer: FakeViewer,
    Terrain: { fromWorldTerrain: cesiumState.fromWorldTerrain },
    Color: FakeColor,
    ScreenSpaceEventType: { LEFT_CLICK: 0, LEFT_DOUBLE_CLICK: 1 },
    ShadowMode: { DISABLED: 0, ENABLED: 1, RECEIVE_ONLY: 3 },
    ColorBlendMode: { MIX: 0 },
    Matrix4: { IDENTITY: {} },
    Model: { fromGltfAsync: cesiumState.fromGltfAsync },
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
  cesiumState.globes.length = 0
  cesiumState.fromWorldTerrain.mockClear()
  reactState.cleanups.length = 0
  cesiumState.poolSize = 0
  cesiumState.fromGltfAsync.mockReset()
  cesiumState.addPrimitive.mockReset()
  cesiumState.keepSkyAboveEllipsoid.mockReset()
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

describe('useCesiumViewer water', () => {
  it("asks for the terrain's water mask and keeps CesiumJS's own water off", () => {
    useCesiumViewer({ current: {} as HTMLDivElement }, 'main', viewerSettings(false))

    expect(cesiumState.fromWorldTerrain).toHaveBeenCalledExactlyOnceWith({ requestWaterMask: true })
    expect(cesiumState.globes[0].showWaterEffect).toBe(false)
  })
})

describe('useCesiumViewer model pool refs', () => {
  it('sets up the sky light of a pool model before the scene gets it', async () => {
    const loaded = { update: () => {}, ready: true, show: false }
    cesiumState.poolSize = 1
    cesiumState.fromGltfAsync.mockResolvedValue(loaded)

    useCesiumViewer({ current: {} as HTMLDivElement }, 'main', viewerSettings(false))
    await new Promise((resolve) => setTimeout(resolve, 0))

    const { keepSkyAboveEllipsoid, addPrimitive } = cesiumState
    expect(keepSkyAboveEllipsoid).toHaveBeenCalledExactlyOnceWith(loaded)
    expect(addPrimitive).toHaveBeenCalledExactlyOnceWith(loaded)
    expect(keepSkyAboveEllipsoid.mock.invocationCallOrder[0]).toBeLessThan(addPrimitive.mock.invocationCallOrder[0])
  })

  it('owns the FSLTL flags with the other pool maps and clears them on cleanup', () => {
    const { modelPoolRefs } = useCesiumViewer({ current: {} as HTMLDivElement }, 'main', viewerSettings(false))
    modelPoolRefs.modelPoolIsFsltl.current.set(0, true)
    modelPoolRefs.modelPoolUrls.current.set(0, './a320.glb')

    for (const cleanup of reactState.cleanups) cleanup()

    expect(modelPoolRefs.modelPoolIsFsltl.current.size).toBe(0)
    expect(modelPoolRefs.modelPoolUrls.current.size).toBe(0)
  })
})
