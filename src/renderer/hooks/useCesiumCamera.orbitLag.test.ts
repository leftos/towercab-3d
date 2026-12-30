import type * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InterpolatedAircraftState } from '@/types/vatsim'

/** One render: every ref is new, every memo is computed and every effect runs once. */
vi.mock('react', () => ({
  useRef: <T>(initial: T) => ({ current: initial }),
  useState: <T>(initial: T) => [initial, () => {}],
  useMemo: <T>(compute: () => T) => compute(),
  useCallback: <T>(fn: T) => fn,
  useEffect: (fn: () => void) => {
    fn()
  },
}))

vi.mock('cesium', () => ({
  Cartesian3: {
    fromDegrees: (longitude: number, latitude: number, height: number) => ({ longitude, latitude, height }),
  },
  Cartographic: { fromDegrees: () => ({}) },
  Math: { toRadians: (degrees: number) => degrees, toDegrees: (radians: number) => radians },
  PerspectiveFrustum: class {},
}))

vi.mock('@/hooks/useCameraInput', () => ({ useCameraInput: () => {} }))

const stores = vi.hoisted(() => ({ viewport: {} as Record<string, unknown> }))
const fakeStore = vi.hoisted(() => (read: () => Record<string, unknown>) => {
  const hook = <T>(selector: (state: Record<string, unknown>) => T): T => selector(read())
  return Object.assign(hook, { getState: read, setState: () => {} })
})
vi.mock('@/stores/airportStore', () => ({ useAirportStore: fakeStore(() => ({ currentAirport: null })) }))
vi.mock('@/stores/viewportStore', () => ({ useViewportStore: fakeStore(() => stores.viewport) }))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: fakeStore(() => ({ camera: { orbitCameraLag: 50 } })),
}))

import { noteInterpolationFrame } from '@/hooks/interpolation/interpolationClock'
import { useCesiumCamera } from '@/hooks/useCesiumCamera'
import { createDefaultCameraState } from '@/stores/viewport/viewportHelpers'

const CLIMB_M_PER_S = 15
/** How far the camera's place behind a steady climb may move from frame to frame (m): under a tenth of a pixel at 140 m */
const STEADY_WITHIN_M = 0.01

interface Follow {
  /** Works out the aircraft at `ms`, draws it `late` ms after that, and gives how far the camera lags the climb (m) */
  draw: (ms: number, late?: number) => number
  /** Draws the last worked out aircraft again at `ms` and gives the lag (m) */
  redraw: (ms: number) => number
  /** Draws the frame `frame` of a replay playing at `speed`, its callback run `late` ms after its time, and gives the lag (m) */
  play: (frame: number, speed: number, late: number) => number
}

/** An orbit camera on a climbing aircraft */
function followClimb(): Follow {
  const aircraft = {
    interpolatedLatitude: 33.94,
    interpolatedLongitude: -118.4,
    interpolatedAltitude: 0,
    interpolatedHeading: 263,
  } as InterpolatedAircraftState
  const cameraState = {
    ...createDefaultCameraState(),
    followingCallsign: 'CPA881',
    followMode: 'orbit' as const,
    orbitPitch: 0,
    orbitDistance: 140,
  }
  stores.viewport = { viewports: [{ id: 'main', cameraState }], beginMainFlight: () => {}, checkMainFlight: () => {} }
  const frames: Array<() => void> = []
  let cameraHeight = 0
  const viewer = {
    isDestroyed: () => false,
    scene: {
      screenSpaceCameraController: {},
      globe: { getHeight: () => undefined, _surface: { forEachLoadedTile: () => {} } },
      preRender: { addEventListener: (frame: () => void) => frames.push(frame), removeEventListener: () => {} },
    },
    camera: {
      frustum: {},
      setView: ({ destination }: { destination: { height: number } }) => {
        cameraHeight = destination.height
      },
      flyTo: () => {},
    },
  }
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the fake react above, one render per call
  useCesiumCamera(viewer as unknown as Cesium.Viewer, 'main', new Map([['CPA881', aircraft]]))
  const redraw = (ms: number): number => {
    vi.setSystemTime(ms)
    vi.spyOn(performance, 'now').mockReturnValue(ms)
    for (const frame of frames) frame()
    return aircraft.interpolatedAltitude - cameraHeight
  }
  return {
    draw: (ms, late = 0) => {
      vi.spyOn(performance, 'now').mockReturnValue(ms)
      noteInterpolationFrame({ time: ms, replaySpeed: null })
      aircraft.interpolatedAltitude = 1000 + (CLIMB_M_PER_S * ms) / 1000
      aircraft.timestamp = ms
      aircraft.displayTime = ms
      return redraw(ms + late)
    },
    redraw,
    play: (frame, speed, late) => {
      const now = frame * FRAME_MS + late
      const time = frame * FRAME_MS * speed
      vi.spyOn(performance, 'now').mockReturnValue(now)
      noteInterpolationFrame({ time, replaySpeed: speed })
      aircraft.interpolatedAltitude = 1000 + (CLIMB_M_PER_S * time) / 1000
      return redraw(now)
    },
  }
}

const FRAME_MS = 1000 / 60

describe('the orbit camera behind a steady climb', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('stays where it is when a frame is drawn again at the same time', () => {
    const { draw } = followClimb()
    let lag = 0
    for (let frame = 1; frame <= 120; frame++) lag = draw(frame * FRAME_MS)

    expect(Math.abs(draw(120 * FRAME_MS) - lag)).toBeLessThan(STEADY_WITHIN_M)
  })

  it('keeps its place when the draw comes early or late against the aircraft', () => {
    const { draw } = followClimb()
    let lag = 0
    for (let frame = 1; frame <= 120; frame++) lag = draw(frame * FRAME_MS)
    const lags = [3, 0, 3, 3, 0].map((late, index) => draw((121 + index) * FRAME_MS, late))

    for (const jittered of lags) expect(jittered).toBeCloseTo(lag, 6)
  })

  it('stays where it is when one worked out aircraft is drawn twice', () => {
    const { draw, redraw } = followClimb()
    let lag = 0
    for (let frame = 1; frame <= 120; frame++) lag = draw(frame * FRAME_MS)

    expect(redraw(120 * FRAME_MS + 8)).toBeCloseTo(lag, 6)
  })

  it('keeps its place in a fast replay whose frame callback runs late', () => {
    const { play } = followClimb()
    let lag = 0
    for (let frame = 1; frame <= 120; frame++) lag = play(frame, 4, 0)
    const lags = [4, 0, 4, 4, 0].map((late, index) => play(121 + index, 4, late))

    for (const jittered of lags) expect(jittered).toBeCloseTo(lag, 6)
  })

  it('keeps its place when frames are dropped', () => {
    const { draw } = followClimb()
    let ms = 0
    for (let frame = 1; frame <= 120; frame++) {
      ms += FRAME_MS
      draw(ms)
    }
    const lags = [1, 2, 1, 3, 1, 1, 2, 1].map((dropped) => {
      ms += dropped * FRAME_MS
      return draw(ms)
    })

    expect(Math.max(...lags) - Math.min(...lags)).toBeLessThan(STEADY_WITHIN_M)
  })
})
