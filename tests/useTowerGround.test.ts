import * as Cesium from 'cesium'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// A Tauri-shaped window before the store modules load: choosing an airport reads it
vi.hoisted(() => {
  const localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  const tauri = { __TAURI_INTERNALS__: { invoke: async () => null } }
  globalThis.window = { ...tauri, localStorage } as unknown as Window & typeof globalThis
})

/** Drives useTowerGround without a DOM: effects run after each render and are cleaned up when their deps change. */
const hookState = vi.hoisted(() => {
  type Slot = { deps?: unknown[]; cleanup?: (() => void) | undefined }
  const slots: Slot[] = []
  const pending: Array<() => void> = []
  let index = 0
  return {
    begin() {
      index = 0
    },
    useEffect(fn: () => (() => void) | undefined, deps: unknown[]) {
      slots[index] ??= {}
      const slot = slots[index++]
      if (slot.deps?.every((value, i) => Object.is(value, deps[i]))) return
      slot.deps = deps
      pending.push(() => {
        slot.cleanup?.()
        slot.cleanup = fn() ?? undefined
      })
    },
    runEffects() {
      for (const run of pending.splice(0)) run()
    },
    unmount() {
      for (const slot of slots.splice(0)) slot.cleanup?.()
      pending.length = 0
    },
  }
})
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>()
  return { ...actual, useEffect: hookState.useEffect }
})

const mods = vi.hoisted(() => ({ getDefaultCamera: vi.fn(), getScenery: vi.fn() }))
vi.mock('@/services/ModService', () => ({
  modService: { ...mods, get3dPosition: () => undefined, get2dPosition: () => undefined, getTowerModel: () => undefined },
  getCameraPositionFromManifest: () => null,
}))
vi.mock('@/hooks/useRemoteObservations', () => ({ requestRemoteAirportChange: () => {} }))

// Heights over sea level become ellipsoidal heights by a fixed undulation.
const GEOID_UNDULATION = -33
vi.mock('@/services/GeoidService', () => ({
  geoidService: { mslToEllipsoidal: (_lat: number, _lon: number, msl: number) => msl + GEOID_UNDULATION },
}))

const sampleSpy = vi.hoisted(() => vi.fn())
vi.mock('cesium', async (importOriginal) => {
  const actual = await importOriginal<typeof import('cesium')>()
  return { ...actual, sampleTerrainMostDetailed: sampleSpy }
})

import { useTowerGround } from '@/hooks/useTowerGround'
import { useAirportStore } from '@/stores/airportStore'
import { useViewportStore } from '@/stores/viewportStore'
import type { Airport } from '@/types/airport'
import type { LoadedScenery, View3dPosition } from '@/types/mod'
import { getTowerPosition } from '@/utils/towerHeight'

function airport(icao: string, lat: number, lon: number, elevation: number): Airport {
  return { icao, iata: '', name: icao, city: '', state: '', country: 'US', elevation, lat, lon, tz: '' }
}

const KMRY = airport('KMRY', 36.587, -121.843, 257)
const KSFO = airport('KSFO', 37.619, -122.375, 13)
const CAMERA: View3dPosition = { lat: 36.5865, lon: -121.8451, height: -7.4, heightAboveGround: 18.1, heading: 90 }
const TOWER = { lat: 36.58652, lon: -121.84508 }
const OFFSETS = { positionOffsetX: 10, positionOffsetY: -20, positionOffsetZ: 5 }

/** The camera and scenery of each airport that has them. */
let cameras: Record<string, View3dPosition> = {}
let sceneries: Record<string, LoadedScenery> = {}

function scenery(icao: string, place: { lat: number; lon: number }): LoadedScenery {
  const names = { id: 'tower', modId: icao, key: `${icao}/tower`, isTower: true, isCab: false }
  const model = { ...names, modelUrl: 't.glb', ...place, height: 0, rotation: 0, scale: 1, replacesKeys: [] }
  const terminal = { ...model, id: 'terminal', key: `${icao}/terminal`, isTower: false, lat: place.lat + 0.01 }
  const lists = { models: [terminal, model], removesKeys: [], replacedByTowerMod: [] }
  return { icao, modId: icao, official: true, cameraPosition: null, groundPlace: place, ...lists }
}

function fakeViewer(terrainProvider: unknown) {
  const globe = { getHeight: vi.fn(() => 999), terrainProviderChanged: new Cesium.Event() }
  return { terrainProvider, isDestroyed: () => false, scene: { globe } }
}
type FakeViewer = ReturnType<typeof fakeViewer>

/** Renders the hook as the main view does, with what the store and the registry hold now. */
function render(viewer: FakeViewer): void {
  const { currentAirport, customTowerPosition } = useAirportStore.getState()
  hookState.begin()
  const drawn = currentAirport ? (sceneries[currentAirport.icao] ?? null) : null
  useTowerGround(viewer as unknown as Cesium.Viewer, drawn, customTowerPosition)
  hookState.runEffects()
}

async function flush() {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

/** Answers every sample with ground `msl` metres over sea level. */
function groundAt(msl: number): void {
  sampleSpy.mockImplementation(async (_provider: unknown, [at]: Cesium.Cartographic[]) => [
    new Cesium.Cartographic(at.longitude, at.latitude, msl + GEOID_UNDULATION),
  ])
}

/** Holds every sample until its `answer` is called with a ground over sea level. */
function heldSamples(): Array<{ answer: (msl: number) => void }> {
  const held: Array<{ answer: (msl: number) => void }> = []
  sampleSpy.mockImplementation(
    () =>
      new Promise((resolve) => {
        held.push({ answer: (msl) => resolve([new Cesium.Cartographic(0, 0, msl + GEOID_UNDULATION)]) })
      }),
  )
  return held
}

function changeTerrain(viewer: FakeViewer): void {
  viewer.scene.globe.terrainProviderChanged.raiseEvent(viewer.terrainProvider)
}

/** The eye's height over sea level, as every reader of the store gets it. */
function eyeHeight(): number {
  const { currentAirport, towerHeight, customTowerPosition } = useAirportStore.getState()
  if (!currentAirport) throw new Error('no airport on screen')
  expect(towerHeight).toBe(customTowerPosition?.height)
  return getTowerPosition(currentAirport, towerHeight, customTowerPosition ?? undefined).height - GEOID_UNDULATION
}

const EYE_BY_FIELD = KMRY.elevation * 0.3048 - 7.4

beforeEach(() => {
  hookState.unmount()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  cameras = { KMRY: CAMERA }
  sceneries = { KMRY: scenery('KMRY', TOWER) }
  mods.getDefaultCamera.mockReset().mockImplementation((icao: string) => cameras[icao.toUpperCase()] ?? null)
  mods.getScenery.mockReset().mockImplementation((icao: string) => sceneries[icao.toUpperCase()] ?? null)
  sampleSpy.mockReset()
  useAirportStore.getState().deselectAirport()
  useAirportStore.setState({
    airports: new Map([
      ['KMRY', KMRY],
      ['KSFO', KSFO],
    ]),
  })
  useAirportStore.getState().selectAirport('KMRY')
})

describe('useTowerGround', () => {
  it('stands the eye on the ground sampled under the tower model', async () => {
    groundAt(52.83)
    render(fakeViewer({}))
    expect(eyeHeight()).toBeCloseTo(EYE_BY_FIELD, 6)
    await flush()

    expect(eyeHeight()).toBeCloseTo(52.83 + 18.1, 6)
    const [at] = sampleSpy.mock.calls[0][1] as Cesium.Cartographic[]
    expect(Cesium.Math.toDegrees(at.latitude)).toBeCloseTo(TOWER.lat, 9)
    expect(Cesium.Math.toDegrees(at.longitude)).toBeCloseTo(TOWER.lon, 9)
  })

  it('follows a new ground, leaving a moved view its offsets, heading and pitch', async () => {
    const viewer = fakeViewer({})
    groundAt(52.83)
    render(viewer)
    await flush()
    const [main] = useViewportStore.getState().viewports
    const moved = { ...main, cameraState: { ...main.cameraState, ...OFFSETS, heading: 123, pitch: -7 } }
    useViewportStore.setState({ viewports: [moved] })

    groundAt(66.72)
    changeTerrain(viewer)
    await flush()

    expect(eyeHeight()).toBeCloseTo(66.72 + 18.1, 6)
    expect(useViewportStore.getState().viewports[0]).toBe(moved)
  })

  it('leaves an unmoved view unmoved, so a first install still turns it', async () => {
    groundAt(66.72)
    render(fakeViewer({}))
    await flush()
    expect(eyeHeight()).toBeCloseTo(66.72 + 18.1, 6)

    cameras.KMRY = { ...CAMERA, heading: 200 }
    useAirportStore.getState().followDefaultCamera('KMRY', { turnIfUnmoved: true })

    expect(useViewportStore.getState().viewports[0].cameraState.heading).toBe(200)
  })

  it.each([
    ['fails', () => sampleSpy.mockRejectedValue(new Error('tile request failed'))],
    ['has no height', () => sampleSpy.mockResolvedValue([{ longitude: 0, latitude: 0, height: undefined }])],
  ])('keeps the height over the field when the first sample %s', async (_name, answer) => {
    answer()
    render(fakeViewer({}))
    await flush()

    expect(sampleSpy).toHaveBeenCalledTimes(1)
    expect(eyeHeight()).toBeCloseTo(EYE_BY_FIELD, 6)
  })

  it('keeps the ground it has when a later sample fails', async () => {
    const viewer = fakeViewer({})
    groundAt(66.72)
    render(viewer)
    await flush()

    sampleSpy.mockRejectedValue(new Error('tile request failed'))
    changeTerrain(viewer)
    await flush()

    expect(eyeHeight()).toBeCloseTo(66.72 + 18.1, 6)
  })

  it('takes no ground from the bare ellipsoid, and samples once terrain arrives', async () => {
    groundAt(66.72)
    const viewer = fakeViewer(new Cesium.EllipsoidTerrainProvider())
    render(viewer)
    changeTerrain(viewer)
    await flush()
    expect(sampleSpy).not.toHaveBeenCalled()
    expect(eyeHeight()).toBeCloseTo(EYE_BY_FIELD, 6)

    viewer.terrainProvider = {} as Cesium.EllipsoidTerrainProvider
    changeTerrain(viewer)
    await flush()
    expect(eyeHeight()).toBeCloseTo(66.72 + 18.1, 6)
  })

  it.each([
    ['before', false],
    ['after', true],
  ])('drops a sample of the airport left behind, landing %s the next render', async (_name, rendered) => {
    cameras.KSFO = { lat: 37.6, lon: -122.3, height: 62, heightAboveGround: 63, heading: 0 }
    sceneries.KSFO = scenery('KSFO', { lat: 37.6, lon: -122.3 })
    const samples = heldSamples()
    const viewer = fakeViewer({})
    render(viewer)

    useAirportStore.getState().selectAirport('KSFO')
    if (rendered) render(viewer)
    samples[0].answer(66.72)
    await flush()

    expect(eyeHeight()).toBeCloseTo(KSFO.elevation * 0.3048 + 62, 6)
    expect(useAirportStore.getState().towerGround).toBeNull()
  })

  it('lets the newest sample stand when an older one ends last', async () => {
    const samples = heldSamples()
    const viewer = fakeViewer({})
    render(viewer)
    changeTerrain(viewer)

    samples[1].answer(66.72)
    await flush()
    samples[0].answer(52.83)
    await flush()

    expect(eyeHeight()).toBeCloseTo(66.72 + 18.1, 6)
  })

  it('samples nothing for a camera without a height above ground', async () => {
    const { heightAboveGround: _dropped, ...byField } = CAMERA
    cameras.KMRY = byField
    useAirportStore.getState().selectAirport('KMRY')
    groundAt(66.72)
    const viewer = fakeViewer({})
    render(viewer)
    changeTerrain(viewer)
    await flush()

    expect(sampleSpy).not.toHaveBeenCalled()
    expect(viewer.scene.globe.terrainProviderChanged.numberOfListeners).toBe(0)
    expect(useAirportStore.getState().customTowerPosition).toBe(byField)
  })

  describe('a scenery update under a view the user moved', () => {
    const { heightAboveGround: _dropped, ...BY_FIELD } = CAMERA

    /** Shows KMRY with this camera, standing on ground 66.72 where it follows one, under a moved view. */
    async function showMoved(viewer: FakeViewer, camera: View3dPosition) {
      cameras.KMRY = camera
      useAirportStore.getState().selectAirport('KMRY')
      groundAt(66.72)
      render(viewer)
      await flush()
      const [main] = useViewportStore.getState().viewports
      const moved = { ...main, cameraState: { ...main.cameraState, ...OFFSETS, heading: 123, pitch: -7 } }
      useViewportStore.setState({ viewports: [moved] })
      return moved
    }

    function update(camera: View3dPosition): void {
      cameras.KMRY = camera
      useAirportStore.getState().followDefaultCamera('KMRY', { turnIfUnmoved: false })
    }

    it('keeps the view when the height above ground is added, the eye moving once the ground is known', async () => {
      const viewer = fakeViewer({})
      const moved = await showMoved(viewer, BY_FIELD)

      update(CAMERA)
      expect(eyeHeight()).toBeCloseTo(EYE_BY_FIELD, 6)
      render(viewer)
      await flush()

      expect(eyeHeight()).toBeCloseTo(66.72 + 18.1, 6)
      expect(useViewportStore.getState().viewports[0]).toBe(moved)
    })

    it('keeps the view when the height above ground is removed, the eye standing at its height', async () => {
      const viewer = fakeViewer({})
      const moved = await showMoved(viewer, CAMERA)
      expect(eyeHeight()).toBeCloseTo(66.72 + 18.1, 6)

      update(BY_FIELD)
      render(viewer)

      expect(eyeHeight()).toBeCloseTo(EYE_BY_FIELD, 6)
      expect(useViewportStore.getState().viewports[0]).toBe(moved)
    })

    it('uses no ground from before the height above ground was removed when it comes back', async () => {
      const viewer = fakeViewer({})
      await showMoved(viewer, CAMERA)
      const samples = heldSamples()
      changeTerrain(viewer)

      update(BY_FIELD)
      samples[0].answer(70)
      await flush()
      update(CAMERA)

      expect(eyeHeight()).toBeCloseTo(EYE_BY_FIELD, 6)
    })

    it('keeps the view and the ground in use when only the tower model moves, until the new sample', async () => {
      const viewer = fakeViewer({})
      const moved = await showMoved(viewer, CAMERA)
      const samples = heldSamples()

      sceneries.KMRY = scenery('KMRY', { lat: TOWER.lat + 0.000009, lon: TOWER.lon })
      update({ ...CAMERA })
      render(viewer)
      await flush()
      expect(samples).toHaveLength(1)
      expect(eyeHeight()).toBeCloseTo(66.72 + 18.1, 6)
      expect(useViewportStore.getState().viewports[0]).toBe(moved)

      samples[0].answer(66.5)
      await flush()
      expect(eyeHeight()).toBeCloseTo(66.5 + 18.1, 6)
      expect(useViewportStore.getState().viewports[0]).toBe(moved)
    })
  })

  it('samples under the cab of a cab alone, and under the tower where there is one', async () => {
    const full = scenery('KMRY', TOWER)
    const [, towerModel] = full.models
    const cabPlace = { lat: TOWER.lat + 0.002, lon: TOWER.lon + 0.002 }
    const cab = { ...towerModel, ...cabPlace, id: 'cab', key: 'KMRY/cab', isTower: false, isCab: true }
    const sampledLat = (call: number) =>
      Cesium.Math.toDegrees((sampleSpy.mock.calls[call][1] as Cesium.Cartographic[])[0].latitude)
    sceneries.KMRY = { ...full, groundPlace: cabPlace, models: [cab] }
    groundAt(66.72)
    const viewer = fakeViewer({})
    render(viewer)
    await flush()
    expect(sampleSpy).toHaveBeenCalledTimes(1)
    expect(sampledLat(0)).toBeCloseTo(cabPlace.lat, 9)

    cameras.KMRY = { ...CAMERA }
    useAirportStore.getState().followDefaultCamera('KMRY', { turnIfUnmoved: false })
    expect(eyeHeight()).toBeCloseTo(66.72 + 18.1, 6)
    expect(useAirportStore.getState().towerGround).not.toBeNull()

    sceneries.KMRY = { ...full, models: [cab, towerModel] }
    render(viewer)
    await flush()
    expect(sampledLat(1)).toBeCloseTo(TOWER.lat, 9)
  })

  it("samples at the scenery's ground place, not under any model", async () => {
    const place = { lat: TOWER.lat + 0.002, lon: TOWER.lon + 0.002 }
    sceneries.KMRY = { ...scenery('KMRY', TOWER), groundPlace: place }
    groundAt(66.72)
    render(fakeViewer({}))
    await flush()

    const [at] = sampleSpy.mock.calls[0][1] as Cesium.Cartographic[]
    expect(Cesium.Math.toDegrees(at.latitude)).toBeCloseTo(place.lat, 9)
    expect(Cesium.Math.toDegrees(at.longitude)).toBeCloseTo(place.lon, 9)
    useAirportStore.getState().followDefaultCamera('KMRY', { turnIfUnmoved: false })
    expect(eyeHeight()).toBeCloseTo(66.72 + 18.1, 6)
    expect(useAirportStore.getState().towerGround).not.toBeNull()
  })

  it('samples nothing where the scenery has no ground place, the eye keeping its height over the field', async () => {
    sceneries.KMRY = { ...scenery('KMRY', TOWER), groundPlace: null }
    groundAt(66.72)
    render(fakeViewer({}))
    await flush()

    expect(sampleSpy).not.toHaveBeenCalled()
    expect(eyeHeight()).toBeCloseTo(EYE_BY_FIELD, 6)
  })

  it('stops listening when it unmounts', () => {
    groundAt(66.72)
    const viewer = fakeViewer({})
    render(viewer)
    expect(viewer.scene.globe.terrainProviderChanged.numberOfListeners).toBe(1)

    hookState.unmount()

    expect(viewer.scene.globe.terrainProviderChanged.numberOfListeners).toBe(0)
  })
})
