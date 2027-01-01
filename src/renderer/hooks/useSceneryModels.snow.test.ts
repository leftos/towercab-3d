import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('react', async () => {
  const { reactFake } = await import('@/hooks/hookRenderer.testing')
  const fake = { ...reactFake, useCallback: <T>(fn: T) => fn }
  return { ...fake, default: fake }
})
vi.mock('@/services/GeoidService', () => ({ geoidService: { mslToEllipsoidal: () => 0 } }))
vi.mock('@/utils/tauriApi', () => ({ convertToAssetUrlSync: (path: string) => path }))
vi.mock('@/services/ModService', () => ({ modService: { reportSceneryModelError: vi.fn() } }))

const fromGltfAsync = vi.hoisted(() => vi.fn())
vi.mock('cesium', async (importOriginal) => ({
  ...(await importOriginal<typeof import('cesium')>()),
  Model: { fromGltfAsync },
  sampleTerrainMostDetailed: async () => [{ height: 5 }],
}))

import { hookState } from '@/hooks/hookRenderer.testing'
import { type UseSceneryModelsOptions, useSceneryModels } from '@/hooks/useSceneryModels'
import type { LoadedSceneryModel } from '@/types/mod'
import { TOWER_SNOW_UNIFORM } from '@/utils/sceneryLight'
import { setTowerSnow } from '@/utils/towerSnow'

/** The load options a model was asked for with, and what the hook writes on it */
interface FakeModel {
  url: string
  opaquePass?: number
  customShader: Cesium.CustomShader
}

function fakeModel(load: FakeModel) {
  return {
    ...load,
    imageBasedLighting: { imageBasedLightingFactor: new Cesium.Cartesian2(1, 1) },
    environmentMapManager: new Cesium.DynamicEnvironmentMapManager(),
    boundingSphere: new Cesium.BoundingSphere(new Cesium.Cartesian3(1000, 0, 0), 5),
    show: true,
    ready: true,
    getNode: () => undefined,
    destroy: () => {},
    isDestroyed: () => false,
    readyEvent: new Cesium.Event(),
    errorEvent: new Cesium.Event(),
  }
}

function fakeViewer(drawsApart = true) {
  return {
    terrainProvider: {},
    isDestroyed: () => false,
    camera: { positionWC: new Cesium.Cartesian3() },
    scene: {
      _view: { oit: { isSupported: () => drawsApart } },
      primitives: { add: vi.fn(), remove: vi.fn() },
      globe: { getHeight: () => undefined, terrainProviderChanged: new Cesium.Event() },
      preRender: new Cesium.Event(),
      postRender: new Cesium.Event(),
      postUpdate: new Cesium.Event(),
      requestRender: vi.fn(),
    },
  }
}
type FakeViewer = ReturnType<typeof fakeViewer>

function sceneryModel(id: string, changes: Partial<LoadedSceneryModel> = {}): LoadedSceneryModel {
  const place = { lat: 39.86, lon: -104.67, height: 0, rotation: 0, scale: 1 }
  const kind = { isTower: id === 'tower', isCab: id === 'cab' }
  return { id, modId: 'm', key: `m/${id}`, modelUrl: id, replacesKeys: [], ...place, ...kind, ...changes }
}

const LAMP = { material: 'lamp', flashesPerMinute: 30 }

function optionsWith(models: LoadedSceneryModel[]): UseSceneryModelsOptions {
  const scenery = {
    icao: 'KDEN',
    modId: 'm',
    official: false,
    models,
    cameraPosition: null,
    groundPlace: null,
    removesKeys: [],
  }
  return {
    scenery,
    buildings: 'all',
    fieldElevationFt: 0,
    buildingsTileset: null,
    light: { sunHeight: 30, cloudCover: 0, nightFloor: 0.16 },
    castShadows: true,
    cabShadowDarkness: 0.5,
    cabFromOutside: false,
    positionedCab: null,
  }
}

const sceneOf = (viewer: FakeViewer) => viewer.scene as unknown as Cesium.Scene

/** Renders the hook and lets its models land. */
async function draw(viewer: FakeViewer, models: LoadedSceneryModel[]): Promise<void> {
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer, one render per call
  useSceneryModels(viewer as unknown as Cesium.Viewer, optionsWith(models))
  hookState.runEffects()
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

/** The model with this id in the viewer's scene. */
function drawn(viewer: FakeViewer, id: string): FakeModel {
  const model = viewer.scene.primitives.add.mock.calls
    .map(([added]) => added as FakeModel)
    .find(({ url }) => url === id)
  if (!model) throw new Error(`${id} is not in the scene`)
  return model
}

const snowOn = ({ customShader }: FakeModel) => customShader.uniforms[TOWER_SNOW_UNIFORM]?.value

beforeEach(() => {
  hookState.reset()
  fromGltfAsync.mockReset().mockImplementation(async (load: FakeModel) => fakeModel(load))
})

afterEach(() => {
  hookState.unmount()
})

describe('which scenery stands in the depth that the snow is drawn by', () => {
  it('holds every model but the tower, the cab and those that take no snow', async () => {
    const viewer = fakeViewer()
    const clean = sceneryModel('tug', { takesSnow: false })
    const said = sceneryModel('hangar', { takesSnow: true })
    await draw(viewer, [sceneryModel('tower'), sceneryModel('cab'), sceneryModel('terminal'), said, clean])
    const inDepth = (id: string) => 'opaquePass' in drawn(viewer, id)
    expect(['tower', 'cab', 'terminal', 'hangar', 'tug'].map(inDepth)).toEqual([false, false, true, true, false])
  })
})

describe('snow on the control tower', () => {
  const ALL = [sceneryModel('tower'), sceneryModel('cab'), sceneryModel('terminal')]

  it('comes, changes and goes on the tower alone, which without it draws as other scenery does', async () => {
    const viewer = fakeViewer()
    await draw(viewer, ALL)
    const [tower, cab, terminal] = ['tower', 'cab', 'terminal'].map((id) => drawn(viewer, id))
    const bare = tower.customShader
    expect(bare).toBe(terminal.customShader)

    setTowerSnow(sceneOf(viewer), 0.9)
    expect([tower, cab, terminal].map(snowOn)).toEqual([0.9, undefined, undefined])
    const white = tower.customShader
    viewer.scene.requestRender.mockClear()
    setTowerSnow(sceneOf(viewer), 0.4)
    expect(tower.customShader).toBe(white)
    expect(snowOn(tower)).toBe(0.4)
    expect(viewer.scene.requestRender).toHaveBeenCalled()

    setTowerSnow(sceneOf(viewer), 0)
    expect(tower.customShader).toBe(bare)
  })

  it('is there from the first frame of a tower loaded under snow, also with a lamp', async () => {
    const viewer = fakeViewer()
    setTowerSnow(sceneOf(viewer), 0.9)
    await draw(viewer, [sceneryModel('tower', { flashingLight: LAMP })])
    expect(snowOn(drawn(viewer, 'tower'))).toBe(0.9)
  })

  it('reaches a tower whose file was still loading as the snow came', async () => {
    const viewer = fakeViewer()
    let land = () => {}
    fromGltfAsync.mockImplementation(
      (load: FakeModel) =>
        new Promise((resolve) => {
          land = () => resolve(fakeModel(load))
        }),
    )
    await draw(viewer, [sceneryModel('tower')])
    setTowerSnow(sceneOf(viewer), 0.9)
    land()
    for (let i = 0; i < 10; i++) await Promise.resolve()
    expect(snowOn(drawn(viewer, 'tower'))).toBe(0.9)
  })

  it('stays off the tower of another viewport', async () => {
    const [main, inset] = [fakeViewer(), fakeViewer()]
    setTowerSnow(sceneOf(main), 0.9)
    await draw(inset, ALL)
    expect(snowOn(drawn(inset, 'tower'))).toBeUndefined()
  })
})

describe('the lamps of scenery that the snow lies on', () => {
  const marks = ({ customShader }: FakeModel) => customShader.fragmentShaderText.includes('material.alpha')
  const IDS = ['tower', 'cab', 'terminal', 'tug']
  const models = () => [
    sceneryModel('tower'),
    sceneryModel('cab'),
    sceneryModel('terminal', { flashingLight: LAMP }),
    sceneryModel('tug', { takesSnow: false }),
  ]

  it('are marked while it lies, and as before when it is gone', async () => {
    const viewer = fakeViewer()
    await draw(viewer, models())
    const [tower, cab, terminal, tug] = IDS.map((id) => drawn(viewer, id))
    const bare = terminal.customShader
    expect([tower, cab, terminal, tug].map(marks)).toEqual([false, false, false, false])
    setTowerSnow(sceneOf(viewer), 0.9)
    expect([tower, cab, terminal, tug].map(marks)).toEqual([false, false, true, false])
    setTowerSnow(sceneOf(viewer), 0)
    expect(terminal.customShader).toBe(bare)
  })

  it('are marked from the first frame of a model loaded under snow', async () => {
    const viewer = fakeViewer()
    setTowerSnow(sceneOf(viewer), 0.9)
    await draw(viewer, models())
    expect(IDS.map((id) => marks(drawn(viewer, id)))).toEqual([false, false, true, false])
  })

  it('stay unmarked where a see-through material cannot be told from an opaque one', async () => {
    const viewer = fakeViewer(false)
    setTowerSnow(sceneOf(viewer), 0.9)
    await draw(viewer, models())
    expect(marks(drawn(viewer, 'terminal'))).toBe(false)
  })
})
