// @vitest-environment node
/** The tugs a viewer draws: when their models load, which aircraft has one, how it looks and when all of it is forgotten. */
import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const settings = vi.hoisted(() => ({ isOn: true, brightness: 1 }))
/** What a browser fetches: an inset has neither until the hook asks */
const data = vi.hoisted(() => ({
  isLoaded: true,
  loadRunways: vi.fn(async () => {}),
  loadDimensions: vi.fn(async () => {}),
  runways: {} as Record<string, unknown[]>,
}))
/** How far ahead every model's nose wheel stands; a model at './broken.glb' cannot be read */
const nose = vi.hoisted(() => ({ wheelM: 15, rule: 1, isSteered: false }))

vi.mock('@/utils/aircraft/pushbackTug', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/aircraft/pushbackTug')>()
  return { ...actual, findPush: vi.fn(actual.findPush) }
})
vi.mock('react', async () => {
  const { reactFake } = await import('@/hooks/hookRenderer.testing')
  return { ...reactFake, default: reactFake }
})
vi.mock('@/hooks/useAircraftModels', () => ({ aircraftModelLoads: { track: () => {} } }))
vi.mock('@/utils/environmentMap', () => ({ keepSkyAboveEllipsoid: () => {}, neutralEnvironmentMapOptions: () => ({}) }))
vi.mock('@/stores/settingsStore', async () => {
  const { DEFAULT_SETTINGS } = await import('@/types/settings')
  const getState = () => ({
    ...DEFAULT_SETTINGS,
    graphics: {
      ...DEFAULT_SETTINGS.graphics,
      pushbackTugs: settings.isOn,
      builtinModelBrightness: settings.brightness,
    },
  })
  const useSettingsStore = (selector: (state: unknown) => unknown) => selector(getState())
  return { useSettingsStore: Object.assign(useSettingsStore, { getState, subscribe: () => () => {} }) }
})
vi.mock('@/services/RunwayService', () => ({
  runwayService: {
    isLoaded: () => data.isLoaded,
    loadRunways: data.loadRunways,
    getRunwaysWithCoordinates: (icao: string) => data.runways[icao] ?? [],
  },
}))
vi.mock('@/services/AircraftDimensionsService', () => {
  const lengths: Record<string, number> = { B738: 39.5, B77W: 73.9, C172: 8.3 }
  const getDimensions = (type: string) => (lengths[type] ? { length: lengths[type], wingspan: 30 } : null)
  return {
    aircraftDimensionsService: { isLoaded: () => data.isLoaded, load: data.loadDimensions, getDimensions },
  }
})
vi.mock('@/utils/gltfAnimationParser', () => {
  const end = (tip: number, along: number) => ({ tip, wheel: { along, across: 0, up: 0 }, rule: nose.rule })
  const reads = new Map<string, object>()
  // One second of the clip is one degree, and 90 s is straight ahead
  const sweep = { firstKeyTime: 0, neutralTime: 90, lastKeyTime: 180, firstKeyDeg: -90, lastKeyDeg: 90 }
  const read = (wheelM: number) => {
    const ends = { negative: end(-wheelM - 4, -wheelM), positive: end(20, 16) }
    return { noseWheel: { x: ends, z: ends, steering: nose.isSteered ? { clip: 'GEAR_STEER', ...sweep } : null } }
  }
  const getModelGroundData = (url: string) => {
    if (url === './broken.glb') throw new Error('broken model')
    const key = `${nose.wheelM} ${nose.rule} ${nose.isSteered}`
    if (!reads.has(key)) reads.set(key, read(nose.wheelM))
    return reads.get(key)
  }
  const parseAnimationSetFromUrl = async () => ({ animations: [], nodes: new Map() })
  const poseClip = (model: { wheelDeg: number }, _set: object, _clip: string, time: number) => {
    model.wheelDeg = time - sweep.neutralTime
  }
  return { getModelGroundData, parseAnimationSetFromUrl, poseClip }
})

import { TUG_DROP_FADE_MS } from '@/constants/pushbackTug'
import { hookState } from '@/hooks/hookRenderer.testing'
import { tugHandle, usePushbackTugs } from '@/hooks/usePushbackTugs'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { keepDropped } from '@/stores/droppedSamples'
import { useReplayStore } from '@/stores/replayStore'
import { drawnTimelines, keepDroppedRun } from '@/stores/timeline/recordedTimelines'
import type { AircraftObservation, AircraftTimeline } from '@/types/aircraft-timeline'
import type { DrawnAircraft } from '@/utils/aircraft/drawnAircraft'
import { findPush } from '@/utils/aircraft/pushbackTug'
import { performanceMonitor } from '@/utils/performanceMonitor'
import { TUG_MOVING_NODES } from '@/utils/tugModel'
import { TUG_POOL_SIZE } from '@/utils/tugPool'

const T0 = Date.UTC(2026, 0, 1, 12)
const LAT = 37.6
const LON = -122.4
const M_PER_DEG = 111_320
const M_PER_DEG_EAST = M_PER_DEG * Math.cos((LAT * Math.PI) / 180)
const SPEED_MPS = 1.39

// A push from 10 s to 30 s: the tug fades in over the second from 9.5 s, is hitched to 55 s, lets go to 61 s and is gone
// at 81 s
const APPEARING = 10
const HITCHED = 20
const LEAVING = 70
const OVER = 90

/**
 * Samples of an aircraft heading north that stands for 10 s and is pushed south until 30 s, or that stands throughout.
 * A turn is the rate at which the push turns it to its right, in degrees a second.
 */
function samplesOf(northM: number, isPushed: boolean, count = 101, turn = 0): AircraftObservation[] {
  return Array.from({ length: count }, (_, s) => {
    const pushedS = isPushed ? Math.min(20, Math.max(0, s - 10)) : 0
    const half = Cesium.Math.toRadians(turn * pushedS) / 2
    const backM = (pushedS * SPEED_MPS * Math.sin(half)) / (half || 1) || pushedS * SPEED_MPS
    const latitude = LAT + (northM - backM * Math.cos(half)) / M_PER_DEG
    return {
      latitude,
      longitude: LON - (backM * Math.sin(half)) / (M_PER_DEG * Math.cos(Cesium.Math.toRadians(latitude))),
      altitude: 3,
      heading: turn * pushedS,
      groundspeed: 0,
      groundTrack: null,
      headingIsTrue: true,
      onGround: true,
      pitch: null,
      roll: null,
      verticalRate: null,
      observedAt: T0 + s * 1000,
      receivedAt: T0 + s * 1000,
      source: 'vnas',
      displayDelay: 0,
    }
  })
}

/** An aircraft's model, with the angle its nose wheel was last turned to, or null while it never was */
const fakeAircraftModel = () => ({ ready: true, isDestroyed: () => false, wheelDeg: null as number | null })

interface FakeModel {
  url: string
  ready: boolean
  show: boolean
  modelMatrix: Cesium.Matrix4
  color: Cesium.Color
  colorBlendAmount: number
  nodes: Map<string, Cesium.Matrix4>
  destroy: ReturnType<typeof vi.fn>
}

/** A model that copies the colour and the node matrices it is given, as CesiumJS does */
function fakeModel(url: string): FakeModel {
  const nodes = new Map<string, Cesium.Matrix4>()
  let color = Cesium.Color.clone(Cesium.Color.WHITE)
  return {
    url,
    ready: true,
    show: false,
    modelMatrix: Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY),
    get color() {
      return color
    },
    set color(value) {
      color = Cesium.Color.clone(value)
    },
    colorBlendAmount: 0,
    nodes,
    destroy: vi.fn(),
    ...{
      imageBasedLighting: new Cesium.ImageBasedLighting(),
      update: () => {},
      getNode: (name: string) => ({
        set matrix(value: Cesium.Matrix4) {
          nodes.set(name, Cesium.Matrix4.clone(value))
        },
      }),
    },
  }
}

interface Load {
  url: string
  land: () => FakeModel
  fail: () => void
}
const loads: Load[] = []
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

function fakeViewer() {
  const state = { isDestroyed: false }
  const inScene = new Set<FakeModel>()
  const preRender = new Cesium.Event()
  const scene = {
    preRender,
    highDynamicRange: false,
    primitives: { add: (model: FakeModel) => inScene.add(model), remove: (model: FakeModel) => inScene.delete(model) },
    globe: { getHeight: vi.fn(() => 0), tilesLoaded: true },
  }
  const camera = { positionWC: Cesium.Cartesian3.fromDegrees(LON, LAT, 10) }
  const viewer = { scene, camera, isDestroyed: () => state.isDestroyed }
  return { ...viewer, state, inScene, shown: () => [...inScene].filter(({ show }) => show) }
}

/** The aircraft the frame shows, as useAircraftModels would say, and what the view asks for */
const drawnRef = { current: new Map<string, DrawnAircraft>() }
const view = { viewer: fakeViewer(), airportIcao: 'KSFO' }

interface Plane {
  callsign: string
  type?: string
  northM?: number
  isPushed?: boolean
  turn?: number
  url?: string
}
let planes: Plane[] = []
/** The model each aircraft is drawn with */
const aircraftModels = new Map<string, ReturnType<typeof fakeAircraftModel>>()
function aircraftModel(callsign: string) {
  const model = aircraftModels.get(callsign) ?? fakeAircraftModel()
  aircraftModels.set(callsign, model)
  return model
}

function timelineOf({ callsign, type = 'B738', northM = 0, isPushed = true, turn = 0 }: Plane): AircraftTimeline {
  const observations = samplesOf(northM, isPushed, 101, turn)
  const metadata = { cid: 0, aircraftType: type, transponder: '', departure: '', arrival: '' }
  return { callsign, observations, metadata, lastSource: 'vnas', lastReceivedAt: T0, lastListedAt: null }
}

/** Puts the aircraft into the store, as their feed would */
function fly(...flown: Plane[]) {
  planes = flown
  const timelines = new Map(flown.map((plane) => [plane.callsign, timelineOf(plane)]))
  useAircraftTimelineStore.setState({ timelines })
}

function render() {
  hookState.begin()
  const { viewer, airportIcao } = view
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  usePushbackTugs({
    viewer: viewer as unknown as Cesium.Viewer,
    drawnRef,
    outsideLight: { sunHeight: null, cloudCover: 0, nightFloor: 0.16 },
    airportIcao,
  })
  hookState.runEffects()
}

/** One frame at a second of the samples, showing all aircraft but those left out */
function frame(
  second: number,
  { without = [] as string[], isStandIn = false, displayMs = null as number | null } = {},
) {
  drawnRef.current.clear()
  const timelines = drawnTimelines(useAircraftTimelineStore.getState().timelines)
  for (const { callsign, url = './b738.glb' } of planes) {
    const sample = timelines.get(callsign)?.observations[second]
    if (!sample || without.includes(callsign)) continue
    const { latitude, longitude, heading } = sample
    const placement = { rotationOffset: 0, scale: { x: 1, y: 1, z: 1 } }
    const drawn = {
      model: aircraftModel(callsign) as unknown as Cesium.Model,
      url,
      placement,
      latitude,
      longitude,
      heading,
      altitudeM: 3,
      displayTime: displayMs ?? sample.observedAt,
      isStandIn,
    }
    drawnRef.current.set(callsign, drawn)
  }
  view.viewer.scene.preRender.raiseEvent()
}

/** A frame whose loads all land, and the same frame again with the models there */
async function loadedFrame(second: number) {
  frame(second)
  const landed = loads.splice(0).map((load) => load.land())
  await settle()
  frame(second)
  return landed
}

const heightOf = ({ modelMatrix }: FakeModel) =>
  Cesium.Cartographic.fromCartesian(Cesium.Matrix4.getTranslation(modelMatrix, new Cesium.Cartesian3())).height

/** How far north of the aircraft's stand a tug is drawn, in metres */
function northOf({ modelMatrix }: FakeModel): number {
  const place = Cesium.Cartographic.fromCartesian(Cesium.Matrix4.getTranslation(modelMatrix, new Cesium.Cartesian3()))
  return (Cesium.Math.toDegrees(place.latitude) - LAT) * M_PER_DEG
}

const lookOf = ({ modelMatrix, color, nodes }: FakeModel) => ({
  matrix: Cesium.Matrix4.toArray(modelMatrix),
  opacity: color.alpha,
  nodes: Object.fromEntries([...nodes].map(([name, matrix]) => [name, Cesium.Matrix4.toArray(matrix)])),
})

/** The look of the one tug a viewer that sees the instant first would draw */
async function firstLook(second: number) {
  hookState.unmount()
  hookState.reset()
  view.viewer = fakeViewer()
  render()
  await loadedFrame(second)
  const look = lookOf(view.viewer.shown()[0])
  hookState.unmount()
  hookState.reset()
  view.viewer = fakeViewer()
  return look
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(Cesium.Model, 'fromGltfAsync').mockImplementation(({ url }) => {
    const { promise, resolve, reject } = Promise.withResolvers<Cesium.Model>()
    const land = () => {
      const model = fakeModel(String(url))
      resolve(model as unknown as Cesium.Model)
      return model
    }
    loads.push({ url: String(url), land, fail: () => reject(new Error('no such file')) })
    return promise
  })
  Object.assign(settings, { isOn: true, brightness: 1 })
  Object.assign(data, { isLoaded: true, runways: {} })
  Object.assign(view, { viewer: fakeViewer(), airportIcao: 'KSFO' })
  Object.assign(nose, { wheelM: 15, rule: 1, isSteered: false })
  aircraftModels.clear()
  loads.length = 0
  vi.mocked(findPush).mockClear()
  useReplayStore.setState({ playbackMode: 'live' })
  useAircraftTimelineStore.getState().clear()
})

afterEach(() => {
  hookState.unmount()
  hookState.reset()
  vi.restoreAllMocks()
  data.loadRunways.mockClear()
  data.loadDimensions.mockClear()
})

describe('when tugs are loaded', () => {
  it('does no work, loads no model and reads no file while the setting is off', () => {
    settings.isOn = false
    data.isLoaded = false
    fly({ callsign: 'AAL1' })
    render()
    frame(HITCHED)
    expect(view.viewer.scene.preRender.numberOfListeners).toBe(0)
    expect(loads).toHaveLength(0)
    expect(data.loadRunways).not.toHaveBeenCalled()
    expect(data.loadDimensions).not.toHaveBeenCalled()
  })

  it('reads the runways and dimensions at the first push and draws no tug before they are there', async () => {
    data.isLoaded = false
    fly({ callsign: 'AAL1', isPushed: false })
    render()
    frame(HITCHED)
    expect(data.loadRunways).not.toHaveBeenCalled()

    fly({ callsign: 'AAL1' })
    frame(HITCHED)
    frame(HITCHED)
    expect(data.loadRunways).toHaveBeenCalledOnce()
    expect(data.loadDimensions).toHaveBeenCalledOnce()
    expect(loads).toHaveLength(0)

    data.isLoaded = true
    await loadedFrame(HITCHED)
    expect(view.viewer.shown()).toHaveLength(1)
  })

  it('loads a model at the first push and uses it again for a later one', async () => {
    fly({ callsign: 'AAL1' }, { callsign: 'AAL2', northM: 200 }, { callsign: 'N172', type: 'C172', northM: 400 })
    render()
    frame(5)
    expect(loads).toHaveLength(0)
    frame(HITCHED, { without: ['AAL2'] })
    expect(loads.map(({ url }) => url)).toEqual(['./tug-towbar.glb'])
    loads[0].land()
    await settle()
    frame(HITCHED, { without: ['AAL2'] })
    expect(view.viewer.shown()).toHaveLength(1)

    frame(HITCHED, { without: ['AAL1'] })
    expect(view.viewer.shown()).toHaveLength(1)
    expect(northOf(view.viewer.shown()[0])).toBeGreaterThan(190)
    expect(loads).toHaveLength(1)
  })

  it('draws both kinds from the same slots', async () => {
    fly({ callsign: 'AAL1' }, { callsign: 'UAL1', type: 'B77W', northM: 200 })
    render()
    await loadedFrame(HITCHED)
    const urls = view.viewer.shown().map(({ url }) => url)
    expect(urls.sort()).toEqual(['./tug-towbar.glb', './tug-towbarless.glb'])
  })

  it('logs a failed load once, goes on drawing the others and tries again at the next push', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    fly({ callsign: 'AAL1' })
    render()
    frame(HITCHED)
    loads[0].fail()
    await settle()
    frame(HITCHED)
    frame(HITCHED + 1)
    expect(warn).toHaveBeenCalledOnce()
    expect(loads).toHaveLength(1)

    frame(OVER)
    loads.length = 0
    await loadedFrame(HITCHED)
    expect(view.viewer.shown()).toHaveLength(1)
  })
})

describe('what the tugs cost', () => {
  it('ends its timer when a frame of the tugs throws', () => {
    const end = vi.spyOn(performanceMonitor, 'endTimer')
    fly({ callsign: 'AAL1' })
    render()
    Object.defineProperty(view.viewer.scene.globe, 'tilesLoaded', {
      get: () => {
        throw new Error('no globe')
      },
    })
    expect(() => frame(HITCHED)).toThrow('no globe')
    expect(end).toHaveBeenCalledWith('tugUpdate')
  })
})

describe('which aircraft has a tug drawn', () => {
  it('leaves out the farthest from the camera past the size of the pool, and draws it once another ends', async () => {
    const pushed = Array.from({ length: TUG_POOL_SIZE + 1 }, (_, i) => ({ callsign: `AAL${i}`, northM: i * 100 }))
    // The farthest comes first, so that the order of the aircraft does not decide
    fly(...pushed.toReversed())
    render()
    await loadedFrame(HITCHED)
    const farthest = () => Math.max(...view.viewer.shown().map(northOf))
    expect(view.viewer.shown()).toHaveLength(TUG_POOL_SIZE)
    expect(farthest()).toBeLessThan((TUG_POOL_SIZE - 1) * 100 + 50)

    frame(HITCHED, { without: ['AAL3'] })
    expect(view.viewer.shown()).toHaveLength(TUG_POOL_SIZE)
    expect(farthest()).toBeGreaterThan(TUG_POOL_SIZE * 100 - 50)
  })

  it('hides the tug of an aircraft the frame does not show, and brings it back as the clock says', async () => {
    fly({ callsign: 'AAL1' })
    const expected = await firstLook(LEAVING)
    render()
    await loadedFrame(HITCHED)
    frame(HITCHED + 1, { without: ['AAL1'] })
    expect(view.viewer.shown()).toHaveLength(0)
    frame(LEAVING)
    expect(lookOf(view.viewer.shown()[0])).toEqual(expected)
  })

  it('draws none while the aircraft is shown by a model that stands in for its own', async () => {
    fly({ callsign: 'AAL1' })
    render()
    frame(HITCHED, { isStandIn: true })
    expect(loads).toHaveLength(0)
    await loadedFrame(HITCHED)
    expect(view.viewer.shown()).toHaveLength(1)
  })

  it('draws the others when one aircraft throws, and logs that once', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    fly({ callsign: 'BAD1', url: './broken.glb' }, { callsign: 'AAL1', northM: 200 })
    render()
    await loadedFrame(HITCHED)
    expect(view.viewer.shown()).toHaveLength(1)
    expect(northOf(view.viewer.shown()[0])).toBeGreaterThan(190)
    expect(error).toHaveBeenCalledOnce()
  })
})

describe('what is said of the tugs', () => {
  const tugs = () => tugHandle(view.viewer as unknown as Cesium.Viewer)

  it('lists a hitched tug with its kind, its source and the length of its bar', async () => {
    fly({ callsign: 'AAL1' })
    render()
    await loadedFrame(HITCHED)
    expect(tugs().state()).toMatchObject([
      { callsign: 'AAL1', phase: 'hitched', kind: 'towBar', source: 'vnas', isDrawn: true, noseWheelRule: 1 },
    ])
    expect(tugs().state()[0].barLengthM).toBeGreaterThan(0)
    expect(tugs().why('AAL1')).toEqual({ hasTug: true, reason: null })
  })

  it('has nothing to list while the setting is off', () => {
    settings.isOn = false
    fly({ callsign: 'AAL1' })
    render()
    frame(HITCHED)
    expect(tugs().state()).toEqual([])
    expect(tugs().why('AAL1')).toEqual({ hasTug: false, reason: 'settingOff' })
  })

  it('lists the push past the number of tugs drawn, as not drawn', async () => {
    const count = TUG_POOL_SIZE + 1
    fly(...Array.from({ length: count }, (_, i) => ({ callsign: `AAL${i}`, northM: i * 100 })))
    render()
    await loadedFrame(HITCHED)
    const listed = tugs().state()
    expect(listed).toHaveLength(count)
    expect(listed.filter(({ isDrawn }) => !isDrawn).map(({ callsign }) => callsign)).toEqual([`AAL${TUG_POOL_SIZE}`])
  })

  it('says a push waits for its model while a stand-in shows the aircraft', () => {
    fly({ callsign: 'AAL1' })
    render()
    frame(HITCHED, { isStandIn: true })
    expect(tugs().state()).toEqual([])
    expect(tugs().why('AAL1')).toEqual({ hasTug: false, reason: 'modelLoading' })
  })

  it('keeps the rule of the nose that a tug which has let go is placed by', async () => {
    fly({ callsign: 'AAL1' })
    render()
    await loadedFrame(HITCHED)
    frame(LEAVING)
    Object.assign(nose, { wheelM: 12, rule: 2 })
    frame(LEAVING)
    expect(tugs().state()).toMatchObject([{ phase: 'leaving', noseWheelRule: 1 }])
  })

  it('judges a push as its tug is tracked: the drop of a feed that gave none does not end it', () => {
    const timeline = timelineOf({ callsign: 'AAL1' })
    const { observations } = timeline
    // After the last backward step but one, so that no later step starts a push anew
    const droppedAt = T0 + 29_500
    const other = { ...observations[29], observedAt: droppedAt, receivedAt: droppedAt, source: 'vatsim' as const }
    const mixed = [
      ...observations.slice(0, 30),
      { ...other, sourceEnd: { at: droppedAt + 100, gone: false } },
      ...observations.slice(30),
    ]
    planes = [{ callsign: 'AAL1' }]
    useAircraftTimelineStore.setState({ timelines: new Map([['AAL1', { ...timeline, observations: mixed }]]) })
    render()
    frame(40, { isStandIn: true })
    expect(tugs().why('AAL1')).toEqual({ hasTug: false, reason: 'modelLoading' })
  })

  it('says the tug of a dropped feed is over, not that no feed shows pushes', async () => {
    const whole = timelineOf({ callsign: 'AAL1' })
    const before = { ...whole, observations: whole.observations.slice(0, HITCHED + 1) }
    planes = [{ callsign: 'AAL1' }]
    useAircraftTimelineStore.setState({ timelines: new Map([['AAL1', before]]) })
    render()
    await loadedFrame(HITCHED)
    const droppedAt = T0 + HITCHED * 1000
    keepDroppedRun(before, 'vnas', droppedAt)
    const stoodAt = before.observations[HITCHED]
    const observations = whole.observations.map((sample) => ({
      ...sample,
      latitude: stoodAt.latitude,
      source: 'vatsim' as const,
    }))
    useAircraftTimelineStore.setState({
      timelines: new Map([['AAL1', { ...before, observations, lastSource: 'vatsim' }]]),
    })
    frame(HITCHED, { displayMs: droppedAt + TUG_DROP_FADE_MS * 2 })
    expect(tugs().why('AAL1')).toEqual({ hasTug: false, reason: 'notNow' })
  })

  it('answers that the setting is off once the drawing of the viewer is gone', async () => {
    fly({ callsign: 'AAL1' })
    render()
    await loadedFrame(HITCHED)
    hookState.unmount()
    expect(tugs().state()).toEqual([])
    expect(tugs().why('AAL1')).toEqual({ hasTug: false, reason: 'settingOff' })
  })
})

describe('how a tug looks', () => {
  it('draws a tug from above in the colours it has in 3D', async () => {
    fly({ callsign: 'AAL1' })
    render()
    const [tug] = await loadedFrame(HITCHED)
    for (const channel of [tug.color.red, tug.color.green, tug.color.blue]) expect(channel).toBeCloseTo(0.95, 12)
    expect(tug.colorBlendAmount).toBeCloseTo(0.15, 12)
  })

  it('takes its opacity from the phase it is in', async () => {
    fly({ callsign: 'AAL1' })
    render()
    const [tug] = await loadedFrame(APPEARING)
    expect(tug.color.alpha).toBeCloseTo(0.5, 6)
    frame(HITCHED)
    expect(tug.color.alpha).toBe(1)
  })

  it('has the poses of its aircraft in the first frame after another one had its slot', async () => {
    fly({ callsign: 'AAL1', northM: 200 })
    const expected = await firstLook(HITCHED)
    fly({ callsign: 'DAL1' }, { callsign: 'AAL1', northM: 200 })
    render()
    frame(LEAVING, { without: ['AAL1'] })
    const tug = loads[0].land()
    await settle()
    frame(LEAVING, { without: ['AAL1'] })
    expect(lookOf(tug)).not.toEqual(expected)
    frame(HITCHED, { without: ['DAL1'] })
    expect(tug.show).toBe(true)
    expect([...tug.nodes.keys()].sort()).toEqual([...TUG_MOVING_NODES.towBar].sort())
    expect(lookOf(tug)).toEqual(expected)
  })

  it('stands on the ground under it, at most 1 m from that under the aircraft, and asks for it after a move', async () => {
    fly({ callsign: 'AAL1' })
    render()
    const { getHeight } = view.viewer.scene.globe
    getHeight.mockReturnValueOnce(8).mockReturnValueOnce(8.4)
    const [tug] = await loadedFrame(HITCHED)
    frame(HITCHED)
    expect(getHeight).toHaveBeenCalledTimes(2)
    expect(heightOf(tug)).toBeCloseTo(3 - 0.4, 3)
    getHeight.mockReturnValueOnce(20).mockReturnValueOnce(8)
    frame(HITCHED + 1)
    expect(getHeight).toHaveBeenCalledTimes(4)
    expect(heightOf(tug)).toBeCloseTo(4, 3)
  })

  it('stands right in the first frame with all tiles there, and asks for no ground after it while it stands', async () => {
    fly({ callsign: 'AAL1' })
    render()
    const { globe } = view.viewer.scene
    globe.tilesLoaded = false
    globe.getHeight.mockReturnValueOnce(9).mockReturnValueOnce(8)
    const [tug] = await loadedFrame(HITCHED)
    expect(heightOf(tug)).toBeCloseTo(4, 3)
    globe.getHeight.mockReturnValueOnce(8.5).mockReturnValueOnce(8)
    for (let i = 0; i < 10; i++) frame(HITCHED)
    expect(globe.getHeight).toHaveBeenCalledTimes(4)
    expect(heightOf(tug)).toBeCloseTo(3.5, 3)

    globe.tilesLoaded = true
    globe.getHeight.mockReturnValueOnce(8.2).mockReturnValueOnce(8)
    frame(HITCHED)
    expect(heightOf(tug)).toBeCloseTo(3.2, 3)
    for (let i = 0; i < 100; i++) frame(HITCHED)
    expect(globe.getHeight).toHaveBeenCalledTimes(6)
  })
})

describe('how the nose wheels follow a tug', () => {
  const wheelDeg = (callsign = 'AAL1') => aircraftModel(callsign).wheelDeg
  const tugs = () => tugHandle(view.viewer as unknown as Cesium.Viewer).state()

  /** The angle of an aircraft's wheel at a second, once the clips of its model are read */
  async function steeredFrame(second: number, callsign = 'AAL1') {
    frame(second)
    await settle()
    frame(second)
    return wheelDeg(callsign) ?? Number.NaN
  }

  /** From the aircraft's nose to the line from its nose wheel to the pin, positive to the right */
  function barAngle(second: number): number {
    const aircraft = samplesOf(0, true, 101, 3)[second]
    const [pin] = tugs()
    const ahead = Cesium.Math.toRadians(aircraft.heading)
    const northM = (pin.latitude - aircraft.latitude) * M_PER_DEG - nose.wheelM * Math.cos(ahead)
    const eastM = (pin.longitude - aircraft.longitude) * M_PER_DEG_EAST - nose.wheelM * Math.sin(ahead)
    return Cesium.Math.toDegrees(Cesium.Math.negativePiToPi(Math.atan2(eastM, northM) - ahead))
  }

  beforeEach(() => {
    nose.isSteered = true
    fly({ callsign: 'AAL1', turn: 3 })
  })

  it('turns the nose wheel to the angle of the bar, and of the low tug', async () => {
    render()
    const towed = await steeredFrame(HITCHED)
    expect(Math.abs(towed)).toBeGreaterThan(10)
    expect(towed).toBeCloseTo(barAngle(HITCHED), 0)

    fly({ callsign: 'UAL1', type: 'B77W', turn: 3 })
    const carried = await steeredFrame(HITCHED, 'UAL1')
    expect(Math.abs(carried)).toBeGreaterThan(10)
    expect(carried).toBeCloseTo(tugs()[0].angleToAircraftDeg, 6)
  })

  it('holds the same angle at an instant however it was reached', async () => {
    render()
    const expected = await steeredFrame(HITCHED)
    for (const second of [OVER, 5, 15, LEAVING, HITCHED]) frame(second)
    expect(wheelDeg()).toBeCloseTo(expected, 9)
  })

  it('keeps the angle while the tug drives off and straightens it as the tug fades', async () => {
    render()
    const held = await steeredFrame(40)
    expect(Math.abs(held)).toBeGreaterThan(10)
    frame(LEAVING)
    expect(wheelDeg()).toBeCloseTo(held, 9)
    frame(80)
    const [{ opacity }] = tugs()
    expect(opacity).toBeLessThan(1)
    expect(wheelDeg()).toBeCloseTo(held * opacity, 9)
    frame(OVER)
    expect(wheelDeg()).toBe(0)
  })

  it('straightens the model an aircraft leaves behind and turns the one it changes to', async () => {
    render()
    const expected = await steeredFrame(HITCHED)
    const left = aircraftModel('AAL1')
    aircraftModels.set('AAL1', fakeAircraftModel())
    expect(await steeredFrame(HITCHED)).toBeCloseTo(expected, 9)
    expect(left.wheelDeg).toBe(0)

    const destroyed = aircraftModel('AAL1')
    destroyed.isDestroyed = () => true
    aircraftModels.set('AAL1', fakeAircraftModel())
    expect(await steeredFrame(HITCHED)).toBeCloseTo(expected, 9)
    expect(destroyed.wheelDeg).toBeCloseTo(expected, 9)
  })

  it('turns the wheel of a push past the number of tugs drawn', async () => {
    const callsigns = Array.from({ length: TUG_POOL_SIZE + 1 }, (_, i) => `AAL${i}`)
    fly(...callsigns.map((callsign, i) => ({ callsign, northM: i * 100, turn: 3 })))
    render()
    const expected = await steeredFrame(HITCHED)
    expect(Math.abs(expected)).toBeGreaterThan(10)
    for (const callsign of callsigns) expect(wheelDeg(callsign)).toBeCloseTo(expected, 3)
  })

  it('straightens the wheels when the setting goes off', async () => {
    render()
    expect(Math.abs(await steeredFrame(HITCHED))).toBeGreaterThan(10)
    settings.isOn = false
    render()
    expect(wheelDeg()).toBe(0)
  })

  it('leaves a model without a steering clip alone', async () => {
    nose.isSteered = false
    render()
    await steeredFrame(HITCHED)
    expect(tugs()).toHaveLength(1)
    expect(wheelDeg()).toBeNull()
  })
})

/** What makes the hook forget, each going back to the same aircraft at the same airport */
const EVENTS: [string, () => void][] = [
  [
    'the setting goes off',
    () => {
      settings.isOn = false
      render()
    },
  ],
  [
    'the airport changes',
    () => {
      view.airportIcao = 'KOAK'
      render()
    },
  ],
  [
    'the viewer is replaced',
    () => {
      view.viewer.state.isDestroyed = true
      view.viewer = fakeViewer()
      render()
    },
  ],
  ['the timelines are cleared', () => useAircraftTimelineStore.getState().clear()],
  [
    'a file is opened',
    () => useAircraftTimelineStore.getState().loadImportedTimelines([timelineOf({ callsign: 'DAL9' })]),
  ],
]

describe('what is forgotten', () => {
  it.each(EVENTS)('hides the tugs at once and draws them afresh after %s', async (_event, happen) => {
    fly({ callsign: 'AAL1' })
    nose.wheelM = 12
    const expected = await firstLook(LEAVING)
    nose.wheelM = 15
    render()
    await loadedFrame(LEAVING)
    const before = lookOf(view.viewer.shown()[0])
    // A tug that has let go keeps the nose it had for as long as it is remembered
    nose.wheelM = 12
    frame(LEAVING)
    expect(lookOf(view.viewer.shown()[0])).toEqual(before)

    happen()
    expect(view.viewer.shown()).toHaveLength(0)
    Object.assign(settings, { isOn: true })
    render()
    fly({ callsign: 'AAL1' })
    view.viewer.scene.globe.getHeight.mockClear()
    await loadedFrame(LEAVING)
    expect(lookOf(view.viewer.shown()[0])).toEqual(expected)
    expect(view.viewer.scene.globe.getHeight).toHaveBeenCalled()
  })

  it('removes every model from the scene when the setting goes off in a push', async () => {
    fly({ callsign: 'AAL1' }, { callsign: 'UAL1', type: 'B77W', northM: 200 })
    render()
    await loadedFrame(HITCHED)
    expect(view.viewer.inScene.size).toBe(2)
    settings.isOn = false
    render()
    expect(view.viewer.inScene.size).toBe(0)
  })

  it('asks the runways of the new airport', async () => {
    const end = (lat: number) => ({ ident: '', lat, lon: LON, headingTrue: 0, elevationFt: 0, displacedThresholdFt: 0 })
    data.runways.KOAK = [{ lowEnd: end(LAT - 0.01), highEnd: end(LAT + 0.01), lengthFt: 8000, widthFt: 150 }]
    fly({ callsign: 'AAL1' })
    render()
    await loadedFrame(HITCHED)
    expect(view.viewer.shown()).toHaveLength(1)
    view.airportIcao = 'KOAK'
    render()
    await loadedFrame(HITCHED)
    expect(view.viewer.shown()).toHaveLength(0)
  })

  it('remembers the tugs when an instant replay starts and ends', async () => {
    fly({ callsign: 'AAL1' })
    render()
    await loadedFrame(LEAVING)
    const before = lookOf(view.viewer.shown()[0])
    nose.wheelM = 12
    for (const playbackMode of ['replay', 'live'] as const) {
      useReplayStore.setState({ playbackMode })
      frame(LEAVING)
      expect(lookOf(view.viewer.shown()[0])).toEqual(before)
    }
  })

  it('adds no model to a viewer destroyed while it loaded', async () => {
    fly({ callsign: 'AAL1' })
    render()
    frame(HITCHED)
    view.viewer.state.isDestroyed = true
    hookState.unmount()
    const model = loads[0].land()
    await settle()
    expect(model.destroy).toHaveBeenCalledOnce()
    expect(view.viewer.inScene.size).toBe(0)
  })
})

/** Opens a file that holds the one aircraft, as importing it does */
function openFile() {
  useAircraftTimelineStore.getState().loadImportedTimelines([timelineOf({ callsign: 'AAL1' })])
  useReplayStore.setState({ playbackMode: 'imported' })
}

/** An instant replay of an aircraft the live store has no more */
function replayGoneAircraft() {
  const { observations, metadata } = timelineOf({ callsign: 'AAL1' })
  planes = [{ callsign: 'AAL1' }]
  const latest = { metadata, lastSource: 'vnas' as const, lastReceivedAt: T0, sourceDroppedAt: null }
  keepDropped('AAL1', { observations, ...latest }, null)
  useReplayStore.setState({ playbackMode: 'replay' })
}

describe('what another recording takes away', () => {
  it('forgets an instant replay of an empty live store when a file with the same callsign is opened', async () => {
    fly({ callsign: 'AAL1' })
    nose.wheelM = 12
    const expected = await firstLook(LEAVING)
    useAircraftTimelineStore.getState().clear()
    nose.wheelM = 15
    replayGoneAircraft()
    render()
    await loadedFrame(LEAVING)
    expect(view.viewer.shown()).toHaveLength(1)

    nose.wheelM = 12
    openFile()
    await loadedFrame(LEAVING)
    expect(lookOf(view.viewer.shown()[0])).toEqual(expected)
  })

  it('forgets the tugs of a file when it is closed', async () => {
    fly({ callsign: 'AAL1' })
    nose.wheelM = 12
    const expected = await firstLook(LEAVING)
    nose.wheelM = 15
    render()
    openFile()
    await loadedFrame(LEAVING)

    nose.wheelM = 12
    useReplayStore.getState().clearImportedReplay()
    await loadedFrame(LEAVING)
    expect(lookOf(view.viewer.shown()[0])).toEqual(expected)
  })
})

describe('which aircraft is searched for a push', () => {
  const standing = Array.from({ length: 100 }, (_, i) => ({ callsign: `AAL${i}`, northM: i * 100 }))

  /** Puts the aircraft into the store with an hour of samples each, and counts the walks over each list */
  function flyAnHour(pushed: string | null) {
    const flown = standing.map((plane) => ({ ...plane, isPushed: plane.callsign === pushed }))
    const timelines = new Map(
      flown.map((plane) => {
        const observations = samplesOf(plane.northM, plane.isPushed, 3600)
        return [plane.callsign, { ...timelineOf(plane), observations }]
      }),
    )
    planes = flown
    useAircraftTimelineStore.setState({ timelines })
    return new Map(
      [...timelines].map(([callsign, { observations }]) => [callsign, vi.spyOn(observations, Symbol.iterator)]),
    )
  }

  /** Sixty frames over one second of playback */
  function playOneSecond() {
    for (let i = 0; i < 60; i++) frame(HITCHED, { displayMs: T0 + HITCHED * 1000 + (i * 1000) / 60 })
  }

  /** One walk for each feed that shows pushes */
  const ONE_LOOK = 2

  it('searches none of the standing ones and walks each recording once', () => {
    const walks = flyAnHour(null)
    render()
    playOneSecond()
    expect(findPush).not.toHaveBeenCalled()
    expect([...walks.values()].map((walk) => walk.mock.calls.length)).toEqual(standing.map(() => ONE_LOOK))
  })

  it('searches only the one that was pushed', () => {
    const walks = flyAnHour('AAL7')
    render()
    playOneSecond()
    const searched = vi.mocked(findPush).mock.calls.map(([samples]) => samples[0].latitude)
    expect(searched.length).toBeGreaterThan(0)
    expect(new Set(searched)).toEqual(new Set([LAT + 700 / M_PER_DEG]))
    expect(walks.get('AAL8')?.mock.calls).toHaveLength(ONE_LOOK)
  })

  it('goes on asking about a pushed aircraft that a vNAS drop leaves with VATSIM samples, so that its tug fades', async () => {
    const whole = timelineOf({ callsign: 'AAL1' })
    const before = { ...whole, observations: whole.observations.slice(0, HITCHED + 1) }
    planes = [{ callsign: 'AAL1' }]
    useAircraftTimelineStore.setState({ timelines: new Map([['AAL1', before]]) })
    render()
    await loadedFrame(HITCHED)
    const droppedAt = T0 + HITCHED * 1000
    keepDroppedRun(before, 'vnas', droppedAt)
    const stoodAt = before.observations[HITCHED]
    const observations = whole.observations.map((sample) => ({
      ...sample,
      latitude: stoodAt.latitude,
      source: 'vatsim' as const,
    }))
    useAircraftTimelineStore.setState({
      timelines: new Map([['AAL1', { ...before, observations, lastSource: 'vatsim' }]]),
    })

    frame(HITCHED, { displayMs: droppedAt + TUG_DROP_FADE_MS / 2 })
    expect(view.viewer.shown()).toHaveLength(1)
    const opacity = view.viewer.shown()[0].color.alpha
    expect(opacity).toBeGreaterThan(0)
    expect(opacity).toBeLessThan(1)
  })
})
