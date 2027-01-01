// @vitest-environment node
/** The lamps and beacon of the tugs: how far their light shows through the day, and when the beacon is lit. */
import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** The pool's models and what was done with its shader, in the order it happened */
const pool = vi.hoisted(() => ({ shader: null as Cesium.CustomShader | null, model: {}, ended: [] as string[] }))

vi.mock('react', async () => {
  const { reactFake } = await import('@/hooks/hookRenderer.testing')
  return { ...reactFake, default: reactFake }
})
vi.mock('@/hooks/useAircraftModels', () => ({ aircraftModelLoads: { track: () => {} } }))
vi.mock('@/stores/settingsStore', async () => {
  const { DEFAULT_SETTINGS } = await import('@/types/settings')
  const state = { ...DEFAULT_SETTINGS, graphics: { ...DEFAULT_SETTINGS.graphics, pushbackTugs: true } }
  const useSettingsStore = (selector: (held: unknown) => unknown) => selector(state)
  return { useSettingsStore: Object.assign(useSettingsStore, { getState: () => state, subscribe: () => () => {} }) }
})
vi.mock('@/services/RunwayService', () => ({ runwayService: { isLoaded: () => false } }))
vi.mock('@/services/AircraftDimensionsService', () => ({ aircraftDimensionsService: { isLoaded: () => false } }))
vi.mock('@/stores/timeline/recordedTimelines', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/stores/timeline/recordedTimelines')>()
  return { ...actual, drawnTimelines: (timelines: unknown) => timelines }
})
vi.mock('@/utils/aircraft/pushbackTug', () => ({ hasBackwardStep: () => true, tugKindFor: () => 'towBar' }))
vi.mock('@/utils/gltfAnimationParser', () => ({ getModelGroundData: () => undefined }))
vi.mock('@/utils/noseWheelSteering', () => ({
  NoseWheels: class {
    steer() {}
    endFrame() {}
    straightenAll() {}
  },
}))
vi.mock('@/utils/tugTracker', () => ({
  createTugTracker: () => ({
    update: () => ({ kind: 'towBar', placement: { opacity: 1 }, pose: {} }),
    keepOnly: () => {},
  }),
}))
vi.mock('@/utils/tugReport', () => ({ pinPlace: () => {} }))
vi.mock('@/utils/tugModel', () => ({ createNodePoses: () => ({}), nodePoses: () => ({}), tugModelMatrix: () => {} }))
vi.mock('@/utils/tugPool', () => ({
  TUG_POOL_SIZE: 24,
  poseTugNodes: () => {},
  TugPool: class {
    constructor(_viewer: unknown, _track: unknown, shader: Cesium.CustomShader) {
      pool.shader = shader
    }
    modelFor = () => pool.model
    keepOnly() {}
    release() {}
    endPush() {}
    destroy() {
      pool.ended.push('models')
    }
  },
}))

import { hookState } from '@/hooks/hookRenderer.testing'
import { usePushbackTugs } from '@/hooks/usePushbackTugs'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { useReplayStore } from '@/stores/replayStore'
import type { AircraftTimeline } from '@/types/aircraft-timeline'
import type { DrawnAircraft } from '@/utils/aircraft/drawnAircraft'
import { LAMP_ON_UNIFORM, NIGHT_GLOW_UNIFORM } from '@/utils/sceneryLight'

const T0 = Date.UTC(2026, 0, 1, 12)
const RECORDING_MS = 10_000
const preRender = new Cesium.Event()
const viewer = {
  scene: { preRender, highDynamicRange: false, globe: { getHeight: () => 0, tilesLoaded: true } },
  isDestroyed: () => false,
} as unknown as Cesium.Viewer
const aircraft = { latitude: 37.6, longitude: -122.4, altitudeM: 3 } as DrawnAircraft
const drawnRef = { current: new Map([['AAL1', aircraft]]) }

/** Draws one frame with the sun at a height, null with Day and night light off */
function frame(sunHeight: number | null) {
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer, one render per call
  usePushbackTugs({
    viewer,
    drawnRef,
    outsideLight: { sunHeight, cloudCover: 0, nightFloor: 0.16 },
    airportIcao: 'KSFO',
  })
  hookState.runEffects()
  preRender.raiseEvent()
}

const uniform = (name: string) => pool.shader?.uniforms[name].value

/** Scrubs an opened recording to a time after its start */
function scrubTo(ms: number) {
  useReplayStore.setState({
    playbackMode: 'imported',
    importedTimeRange: { start: T0, end: T0 + RECORDING_MS },
    segmentProgress: ms / RECORDING_MS,
  })
}

beforeEach(() => {
  pool.shader = null
  pool.ended = []
  pool.model = { show: false, imageBasedLighting: new Cesium.ImageBasedLighting() }
  useReplayStore.setState({ playbackMode: 'live' })
  const timeline = { observations: [], metadata: { aircraftType: 'B738' } } as unknown as AircraftTimeline
  useAircraftTimelineStore.setState({ timelines: new Map([['AAL1', timeline]]) })
})

afterEach(() => {
  hookState.unmount()
  hookState.reset()
  vi.restoreAllMocks()
})

describe("the tugs' lamps through the day", () => {
  it('shows no light by day or with Day and night light off, and light after dusk', () => {
    frame(30)
    expect(uniform(NIGHT_GLOW_UNIFORM)).toBe(0)
    frame(-12)
    expect(uniform(NIGHT_GLOW_UNIFORM)).toBeGreaterThan(0)
    frame(null)
    expect(uniform(NIGHT_GLOW_UNIFORM)).toBe(0)
  })
})

describe("the tugs' beacon", () => {
  it('flashes once a second by the clock of the recording, and shows the same again after a scrub', () => {
    const litAt = (ms: number) => {
      scrubTo(ms)
      frame(-12)
      return uniform(LAMP_ON_UNIFORM)
    }
    expect([litAt(200), litAt(700), litAt(1200), litAt(1700)]).toEqual([1, 0, 1, 0])
    expect([litAt(700), litAt(200)]).toEqual([0, 1])
  })

  it('goes by the wall clock while live', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(T0 + 700)
    frame(-12)
    expect(uniform(LAMP_ON_UNIFORM)).toBe(0)
    now.mockReturnValue(T0 + 1200)
    frame(-12)
    expect(uniform(LAMP_ON_UNIFORM)).toBe(1)
  })
})

describe("the tugs' shader", () => {
  it('is destroyed once, after the models', () => {
    frame(-12)
    const shader = pool.shader
    if (!shader) throw new Error('the pool was given no shader')
    vi.spyOn(shader, 'destroy').mockImplementation(() => {
      pool.ended.push('shader')
    })
    hookState.unmount()
    expect(pool.ended).toEqual(['models', 'shader'])
  })
})
