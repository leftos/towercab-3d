// @vitest-environment node
/**
 * What the interpolation loop draws of an aircraft on the frame it is redrawn at another place: nothing of its turn,
 * bank or height before that is left.
 *
 * Time is in seconds from the last ADS-B position before the silence. ADS-B answers take no time and positions are 1 s old.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import type { AircraftDataSource, AircraftObservation } from '@/types/aircraft-timeline'
import { angleDifference } from '@/utils/geoMath'

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => unknown) => {
      fn()
    },
    useState: <T>(v: T) => [v, () => {}],
  }
  return { ...api, default: api }
})

// The interpolation loop re-arms itself through requestAnimationFrame; each loop frame runs the armed callback once
let rafCallback: ((t: number) => void) | null = null
;(globalThis as Record<string, unknown>).requestAnimationFrame = (cb: (t: number) => void) => {
  rafCallback = cb
  return 1
}
;(globalThis as Record<string, unknown>).cancelAnimationFrame = () => {}

// The store graph loads cold at the top level, where collection runs it with no timeout (tests/setup/hookBudget.ts).
// vnasStore loads first so the store import cycle resolves in the order the app resolves it.
await import('@/stores/vnasStore')
const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
const { useReplayStore } = await import('@/stores/replayStore')
const { useVatsimStore } = await import('@/stores/vatsimStore')
const { useAircraftInterpolation } = await import('@/hooks/useAircraftInterpolation')
const { setInterpolationTerrainData } = await import('@/hooks/interpolation/terrainHeight')

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const FPS = 20
const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
const NAME = 'BACK1'
const METADATA = { cid: 1, aircraftType: 'B738', transponder: '', departure: null, arrival: null }

interface Sample {
  t: number
  eastM: number
  heading: number
  kts: number
  heightM: number
  source?: AircraftDataSource
}

interface Drawn {
  t: number
  eastM: number
  heading: number
  roll: number
  heightM: number
}

function observationOf({ t, eastM, heading, kts, heightM, source = 'adsb' }: Sample): AircraftObservation {
  const receivedAt = T0 + (t + (source === 'adsb' ? 1 : 0)) * 1000
  return {
    latitude: LAT,
    longitude: LON + eastM / M_PER_DEG_LON,
    altitude: heightM,
    heading,
    groundspeed: kts,
    groundTrack: heading,
    headingIsTrue: true,
    onGround: heightM === 0,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: T0 + t * 1000,
    receivedAt,
    ...(source === 'adsb' ? { answeredAt: receivedAt } : {}),
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
  }
}

const drawnMap = useAircraftInterpolation()

/** Runs the loop's frames from one second to another, over flat terrain at 0 m, feeding the samples as they are received. */
function draw(samples: Sample[], fromS: number, toS: number): Drawn[] {
  const waiting = samples.map(observationOf)
  const frames: Drawn[] = []
  for (let f = fromS * FPS; f <= toS * FPS; f++) {
    const t = f / FPS
    const now = T0 + Math.round(t * 1000)
    vi.setSystemTime(now)
    for (let next = waiting[0]; next && next.receivedAt <= now; next = waiting[0]) {
      waiting.shift()
      useAircraftTimelineStore.getState().addObservation(NAME, next, METADATA)
    }
    const before = drawnMap.get(NAME)
    const place = { latitude: before?.interpolatedLatitude ?? LAT, longitude: before?.interpolatedLongitude ?? LON }
    setInterpolationTerrainData(new Map([[NAME, { height: 0, slopeDegrees: 0, ...place, paired: null }]]), 0)
    const frame = rafCallback
    rafCallback = null
    if (!frame) throw new Error('interpolation loop did not re-arm requestAnimationFrame')
    frame(now)
    const entry = drawnMap.get(NAME)
    if (!entry) continue
    frames.push({
      t,
      eastM: (entry.interpolatedLongitude - LON) * M_PER_DEG_LON,
      heading: entry.interpolatedHeading,
      roll: entry.interpolatedRoll,
      heightM: entry.interpolatedAltitude,
    })
  }
  return frames
}

function drawnAt(frames: Drawn[], t: number): Drawn {
  const frame = frames.find((one) => one.t === t)
  if (!frame) throw new Error(`not drawn at ${t} s`)
  return frame
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)
  useReplayStore.setState({ playbackMode: 'live' })
  useVatsimStore.setState({ referencePosition: { latitude: LAT, longitude: LON } })
  useAircraftTimelineStore.getState().clear()
  // One frame with no aircraft lets go of what the test before left
  draw([], -10, -10)
})

afterEach(() => {
  useReplayStore.setState({ playbackMode: 'live' })
  vi.useRealTimers()
})

const HEIGHT_M = 304.8
const MPS_PER_KT = 0.514444
const stood: Sample[] = [-4, -2, 0].map((t) => ({ t, eastM: 0, heading: 90, kts: 0, heightM: 0 }))
/** Back in the air 3 km to the west on its way west */
const flown: Sample[] = [120, 122, 124, 126].map((t) => ({
  t,
  eastM: -3000 - (t - 120) * 150 * MPS_PER_KT,
  heading: 270,
  kts: 150,
  heightM: HEIGHT_M,
}))

/** The frame it is redrawn on has the heading it flies on with, no bank and its height at once */
function expectRedrawn(frames: Drawn[]): void {
  expect(drawnAt(frames, 120.95).eastM).toBeCloseTo(0, 1)
  const redrawn = drawnAt(frames, 121)
  expect(redrawn.eastM).toBeCloseTo(-2900, 0)
  expect(redrawn.roll).toBe(0)
  expect(redrawn.heightM).toBeGreaterThan((HEIGHT_M * 116) / 120 - 0.1)
  const after = frames.filter(({ t }) => t >= 121)
  expect(after.filter(({ heading, roll }) => Math.abs(angleDifference(heading, 270)) > 1e-6 || Math.abs(roll) > 1e-6)).toEqual([])
  expect(Math.min(...after.map(({ heightM }) => heightM))).toBeGreaterThan((HEIGHT_M * 116) / 120 - 0.1)
}

describe('an aircraft redrawn after its silence', () => {
  it('has its new heading and height at once, and no bank', () => {
    expectRedrawn(draw([...stood, ...flown], -3, 130))
  })

  it('has them in a buffer replay too', () => {
    draw([...stood, ...flown], -3, 130)
    useReplayStore.setState({ playbackMode: 'replay' })
    useAircraftTimelineStore.getState().clearInterpolationState()
    // Without snapshots a replay frame is drawn at the system time
    expectRedrawn(draw([], 110, 128))
  })
})

describe('an aircraft another source takes over from adsb', () => {
  it('has the heading of the other source at once, and no bank', () => {
    const adsb: Sample[] = [-4, -2, 0, 2, 4, 6, 8].map((t) => ({ t, eastM: 0, heading: 90, kts: 0, heightM: 0 }))
    const vnas: Sample[] = [10, 11, 12].map((t) => ({
      t,
      eastM: -3000,
      heading: 270,
      kts: 150,
      heightM: HEIGHT_M,
      source: 'vnas',
    }))
    const frames = draw([...adsb, ...vnas], -3, 13)
    expect(drawnAt(frames, 9.95).heading).toBeCloseTo(90, 6)
    for (const frame of frames.filter(({ t }) => t >= 10)) {
      expect(frame.heading).toBeCloseTo(270, 6)
      expect(frame.roll).toBe(0)
      expect(frame.heightM).toBeCloseTo(HEIGHT_M, 1)
    }
  })
})
