// @vitest-environment node
/**
 * The range test ahead of the interpolation: an aircraft that cannot be drawn within the data radius is skipped before
 * its drawn position is worked out, the aircraft within it are drawn where they were without the test, a skipped
 * aircraft comes back at its true place, and a followed aircraft is never dropped. Distances are north of the
 * reference; times are scenario seconds, and every report is received 500 ms after it was observed.
 */
import { expect, it, vi } from 'vitest'
import { SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import type {
  AircraftObservation,
  DrawRange,
  DynamicDelayState,
  TimelineInterpolationResult,
} from '@/types/aircraft-timeline'
import { calculateDistanceNM } from '@/utils/geoMath'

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

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const FRAME_MS = 1000 / 60
const REFERENCE = { latitude: 37.62, longitude: -122.38 }
const NM_PER_DEG_LAT = 60.04
const RECEIVE_LAG_MS = 500
const REPORT_S = 15
const REST_M = 2.469
const CS = 'AAL1'
const METADATA = { cid: 1, aircraftType: 'B738', transponder: '1200', departure: null, arrival: null }

type Report = Partial<AircraftObservation> & { nm: number; s: number }

function report({ nm, s, ...rest }: Report): AircraftObservation {
  const observedAt = T0 + s * 1000
  return {
    latitude: REFERENCE.latitude + nm / NM_PER_DEG_LAT,
    longitude: REFERENCE.longitude,
    altitude: 3000,
    heading: 0,
    groundspeed: 0,
    groundTrack: 0,
    headingIsTrue: true,
    onGround: null,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt,
    receivedAt: observedAt + RECEIVE_LAG_MS,
    source: 'vatsim',
    displayDelay: SOURCE_DISPLAY_DELAYS.vatsim,
    ...rest,
  }
}

function within(radiusNM: number, keepCallsigns: string[] = []): DrawRange {
  return { ...REFERENCE, radiusNM, keepCallsigns: new Set(keepCallsigns) }
}

function distanceNM(at: { latitude: number; longitude: number }): number {
  return calculateDistanceNM(REFERENCE.latitude, REFERENCE.longitude, at.latitude, at.longitude)
}

/** A fresh store graph, loaded in the order the app does (vnasStore registers a removal listener at module init). */
async function loadStores() {
  vi.resetModules()
  await import('@/stores/vnasStore')
  const { useAircraftTimelineStore: store } = await import('@/stores/aircraftTimelineStore')
  const { useReplayStore } = await import('@/stores/replayStore')
  const add = (o: AircraftObservation, callsign = CS) => store.getState().addObservation(callsign, o, METADATA)
  const setDelay = (delay: Partial<DynamicDelayState>) => {
    const delays = store.getState().dynamicDelays
    const current = delays.get(CS) as DynamicDelayState
    store.setState({ dynamicDelays: new Map(delays).set(CS, { ...current, ...delay }) })
  }
  const frame = (ms: number, range: DrawRange | null) => store.getState().getInterpolatedStates(T0 + ms, range)
  return { store, useReplayStore, add, setDelay, frame }
}
type Stores = Awaited<ReturnType<typeof loadStores>>

/** Case 1: one aircraft near the reference, one at Heathrow. */
async function runNearAndFar() {
  const { store, add, frame } = await loadStores()
  add(report({ nm: 0, s: 0, latitude: 37.72, longitude: -122.22 }), 'NEAR1')
  add(report({ nm: 0, s: 0, latitude: 51.47, longitude: -0.45 }), 'EGLL1')
  const drawn = [...frame(1000, within(100)).keys()]
  return { drawn, rendered: [...store.getState().lastRenderedPositions.keys()] }
}

/** Case 2: the distances of those of the stationary aircraft that are worked out. */
async function runStationary(distances: number[], radiusNM: number): Promise<string[]> {
  const { add, frame } = await loadStores()
  for (const nm of distances) add(report({ nm, s: 0 }), `AT${nm}`)
  return [...frame(1000, within(radiusNM)).keys()]
}

/** Case 3: outbound at 700 kt with a 38 s delay, a deliberate worst case above the 20 s delay cap. */
async function runFastOutbound() {
  const { add, setDelay, frame } = await loadStores()
  for (const [i, nm] of [8.5, 11.42, 14.33, 17.25].entries()) add(report({ nm, s: i * REPORT_S, groundspeed: 700 }))
  setDelay({ currentDelayMs: 38_000 })
  return frame(45_500, within(10)).get(CS)
}

/** Case 4: 600 kt from 40 NM south to 40 NM north; per frame, the drawn result. */
async function runThrough(range: DrawRange | null): Promise<(TimelineInterpolationResult | undefined)[]> {
  const { add, frame } = await loadStores()
  const drawn: (TimelineInterpolationResult | undefined)[] = []
  let next = 0
  for (let ms = 0; ms <= 480_000; ms += FRAME_MS) {
    if (ms >= next * REPORT_S * 1000 + RECEIVE_LAG_MS) {
      add(report({ nm: -40 + next * 2.5, s: next * REPORT_S, groundspeed: 600 }))
      next++
    }
    drawn.push(frame(ms, range).get(CS))
  }
  return drawn
}

/** Case 5: drawn at 5 NM, skipped out to 60 NM, then back at 6 and 5 NM. */
async function runLeaveAndReturn() {
  const { add, frame } = await loadStores()
  const reports = [5, 5, 5, 30, 60, 60, 60, 6, 5].map((nm, i) => report({ nm, s: i * REPORT_S }))
  const drawn: { ms: number; result: TimelineInterpolationResult | undefined }[] = []
  let next = 0
  for (let ms = 0; ms <= 135_000; ms += 100) {
    if (next < reports.length && T0 + ms >= reports[next].receivedAt) add(reports[next++])
    drawn.push({ ms, result: frame(ms, within(10)).get(CS) })
  }
  const skippedAt = drawn.findIndex((d, i) => i > 0 && !d.result && drawn[i - 1].result)
  const back = drawn.slice(skippedAt).find((d) => d.result)
  return { reports, lastBefore: drawn[skippedAt - 1]?.result, back: back?.result }
}

function delayOf({ store }: Stores): DynamicDelayState {
  return store.getState().dynamicDelays.get(CS) as DynamicDelayState
}

const UNSETTLED: Partial<DynamicDelayState> = {
  currentDelayMs: 17_000,
  targetDelayMs: 1150,
  extrapolationBumpMs: 200,
  lastAnchorOffsetMs: -900,
  lastDisplayTime: T0 - 17_000,
  lastDrawnPosition: { latitude: 37, longitude: -122, altitude: 3000, heading: 90 },
  dropHold: { point: report({ nm: 60, s: 0, source: 'vnas' }), since: T0 },
}

/** Cases 6 and 7: an unsettled delay state, a skipped frame, then a frame that draws the aircraft. */
async function runSettle() {
  const stores = await loadStores()
  stores.add(report({ nm: 60, s: 0 }))
  stores.setDelay(UNSETTLED)
  const before = delayOf(stores)
  const drawnOutOfRange = stores.frame(1000, within(10)).has(CS)
  const settled = delayOf(stores)
  const back = stores.frame(1000 + FRAME_MS, within(100)).get(CS)
  return { before, drawnOutOfRange, settled, back }
}

/** Case 8: three vNAS samples at rest, received while the aircraft is skipped. */
async function runParkedFar() {
  const { add, frame } = await loadStores()
  const { restingHeightSourceFor } = await import('@/utils/aircraft/restingHeight')
  let drawnFrames = 0
  for (let s = 0; s < 3; s++) {
    add(report({ nm: 30, s, source: 'vnas', displayDelay: SOURCE_DISPLAY_DELAYS.vnas, heightAboveGround: REST_M }))
    drawnFrames += frame(s * 1000 + 600, within(10)).size
  }
  return { drawnFrames, rest: restingHeightSourceFor(CS, 'B738') }
}

/** A vNAS sample of an aircraft standing at its resting height, 5 NM from the reference. */
function parkedVnas(s: number): AircraftObservation {
  return report({ nm: 5, s, source: 'vnas', heightAboveGround: REST_M })
}

/** An imported recording of one aircraft, drawn at the given seconds. */
async function runImported(observations: AircraftObservation[], radiusNM: number, atS: number[]) {
  const { store, useReplayStore, frame } = await loadStores()
  const lastReceivedAt = observations[observations.length - 1].receivedAt
  store
    .getState()
    .loadImportedTimelines([{ callsign: CS, observations, metadata: METADATA, lastSource: 'vatsim', lastReceivedAt }])
  useReplayStore.setState({ playbackMode: 'imported' })
  return atS.map((s) => frame(s * 1000, within(radiusNM)).get(CS))
}

/** The observed seconds each loader stores for samples recorded in the order 10, 12, 11, 13 s. */
async function runUnsortedLoads() {
  const { store } = await loadStores()
  const recorded = [10, 12, 11, 13]
  const storedSeconds = () =>
    store
      .getState()
      .timelines.get(CS)
      ?.observations.map((o) => (o.observedAt - T0) / 1000)
  const observations = recorded.map((s) => report({ nm: 5, s }))
  store
    .getState()
    .loadImportedTimelines([
      { callsign: CS, observations, metadata: METADATA, lastSource: 'vatsim', lastReceivedAt: T0 + 13_500 },
    ])
  const imported = storedSeconds()
  store.getState().loadReplaySnapshots(
    recorded.map((s) => {
      const timestamp = T0 + s * 1000
      const { latitude, longitude, altitude, groundspeed, heading } = report({ nm: 5, s })
      const state = { ...METADATA, callsign: CS, latitude, longitude, altitude, groundspeed, heading, timestamp }
      return { timestamp, vatsimTimestamp: timestamp, aircraftStates: [state], lastUpdateInterval: 1000 }
    }),
  )
  return { imported, snapshots: storedSeconds() }
}

/** Case 11: a buffer-replay frame skips an aircraft that a vNAS drop holds. */
async function runBufferReplaySkip() {
  const stores = await loadStores()
  stores.add(report({ nm: 60, s: 0 }))
  stores.setDelay(UNSETTLED)
  const before = delayOf(stores)
  stores.useReplayStore.setState({ playbackMode: 'replay' })
  const skipped = !stores.frame(1000, within(10)).has(CS)
  return { skipped, before, after: delayOf(stores) }
}

/** Case 12: the store writes of ten frames that skip an already settled aircraft. */
async function runSettledSkip() {
  const { store, add, frame } = await loadStores()
  add(report({ nm: 60, s: 0 }))
  frame(1000, within(10))
  const before = store.getState()
  let writes = 0
  const unsubscribe = store.subscribe(() => writes++)
  for (let i = 1; i <= 10; i++) frame(1000 + i * FRAME_MS, within(10))
  unsubscribe()
  return { writes, before, after: store.getState() }
}

/** Case 13: an aircraft beyond the range that is kept. */
async function runKept() {
  const { add, frame } = await loadStores()
  add(report({ nm: 60, s: 0 }))
  return frame(1000, within(10, [CS])).has(CS)
}

/** Cases 14 and 15: an aircraft at 60 NM drawn by the interpolation loop with a 10 NM radius. */
async function runLoop() {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(T0 + 1000)
    const { store, add } = await loadStores()
    const { useVatsimStore } = await import('@/stores/vatsimStore')
    const { useSettingsStore } = await import('@/stores/settingsStore')
    const { useViewportStore } = await import('@/stores/viewportStore')
    const { useAircraftInterpolation } = await import('@/hooks/useAircraftInterpolation')
    useSettingsStore.setState((s) => ({ memory: { ...s.memory, aircraftDataRadiusNM: 10 } }))
    useVatsimStore.setState({ referencePosition: REFERENCE })
    let calls = 0
    const interpolate = store.getState().getInterpolatedStates
    store.setState({
      getInterpolatedStates: (now, range) => {
        calls++
        return interpolate(now, range)
      },
    })
    add(report({ nm: 60, s: 0 }))
    // biome-ignore lint/correctness/useHookAtTopLevel: this is the interpolation singleton, driven outside React
    const map = useAircraftInterpolation()
    let frames = 0
    const drawnNext = () => {
      vi.setSystemTime(T0 + 1000 + ++frames * FRAME_MS)
      const cb = rafCallback
      rafCallback = null
      if (!cb) throw new Error('interpolation loop did not re-arm requestAnimationFrame')
      cb(0)
      return map.has(CS)
    }
    const { viewports } = useViewportStore.getState()
    const follow = (followingCallsign: string | null) => {
      const inset = { ...viewports[0], id: 'inset-1' }
      inset.cameraState = { ...inset.cameraState, followingCallsign }
      useViewportStore.setState({ viewports: [...viewports, inset] })
    }
    follow(CS)
    const followed = drawnNext()
    follow(null)
    const unfollowed = drawnNext()
    follow(CS)
    const followedAgain = drawnNext()
    useVatsimStore.setState({ referencePosition: null })
    calls = 0
    drawnNext()
    return { followed, unfollowed, followedAgain, withoutReference: { size: map.size, calls } }
  } finally {
    vi.useRealTimers()
  }
}

// The scenarios run at the top level, where collection has no timeout (tests/setup/hookBudget.ts).
const nearAndFar = await runNearAndFar()
const stationary10 = await runStationary([19.5, 20.5], 10)
const stationary100 = await runStationary([109.5, 110.5], 100)
const fastOutbound = await runFastOutbound()
const throughAll = await runThrough(null)
const throughRanged = await runThrough(within(10))
const leaveAndReturn = await runLeaveAndReturn()
const settle = await runSettle()
const parkedFar = await runParkedFar()
const importedLeaves = await runImported([report({ nm: 5, s: 0 }), report({ nm: 500, s: 7200 })], 100, [0, 7200])
const importedParked = await runImported(
  [0, 1, 2, 3].map(parkedVnas).concat(report({ nm: 40, s: 243, source: 'vnas', heightAboveGround: 1000 })),
  10,
  [123],
)
const importedCrosses = await runImported([report({ nm: -40, s: 0 }), report({ nm: 40, s: 600 })], 10, [300])
const unsortedLoads = await runUnsortedLoads()
const bufferReplaySkip = await runBufferReplaySkip()
const settledSkip = await runSettledSkip()
const kept = await runKept()
const loop = await runLoop()

it('only the aircraft in range is worked out and stored', () => {
  expect(nearAndFar).toEqual({ drawn: ['NEAR1'], rendered: ['NEAR1'] })
})

it('the margin past the radius is 10 NM whatever the radius', () => {
  expect(stationary10, 'radius 10 NM').toEqual(['AT19.5'])
  expect(stationary100, 'radius 100 NM').toEqual(['AT109.5'])
})

it('a fast aircraft drawn within the radius is kept while its newest report is beyond it', () => {
  expect(fastOutbound).toBeDefined()
  const nm = distanceNM(fastOutbound as TimelineInterpolationResult)
  expect(nm).toBeGreaterThan(9.5)
  expect(nm).toBeLessThan(10.2)
})

it('an aircraft crossing the radius is drawn on every frame where it is drawn without a range', () => {
  let compared = 0
  let missing = 0
  let worstDeg = 0
  for (const [i, all] of throughAll.entries()) {
    if (!all || distanceNM(all) > 10) continue
    compared++
    const ranged = throughRanged[i]
    if (!ranged) {
      missing++
      continue
    }
    const offDeg = Math.max(Math.abs(ranged.latitude - all.latitude), Math.abs(ranged.longitude - all.longitude))
    worstDeg = Math.max(worstDeg, offDeg)
  }
  expect(compared).toBeGreaterThan(6000)
  expect(throughRanged.filter((r) => !r).length, 'frames skipped').toBeGreaterThan(6000)
  expect(missing, 'frames within the radius that were skipped').toBe(0)
  expect(worstDeg).toBeLessThanOrEqual(1e-9)
})

it('an aircraft back in range is drawn between its own reports, not from where it was last drawn', () => {
  const { reports, lastBefore, back } = leaveAndReturn
  expect(distanceNM(lastBefore as TimelineInterpolationResult), 'drawn before the skip').toBeCloseTo(5, 1)
  expect(back).toBeDefined()
  const { displayTime, latitude } = back as TimelineInterpolationResult
  const after = reports.findIndex((o) => o.observedAt >= displayTime)
  expect(after, 'the bracket').toBeGreaterThan(0)
  const ends = [reports[after - 1].latitude, reports[after].latitude]
  expect(latitude).toBeGreaterThanOrEqual(Math.min(...ends) - 1e-9)
  expect(latitude).toBeLessThanOrEqual(Math.max(...ends) + 1e-9)
})

it('a live skip settles the delay state', () => {
  const { before, drawnOutOfRange, settled } = settle
  expect(drawnOutOfRange).toBe(false)
  expect(settled).toEqual({
    currentDelayMs: 1150,
    targetDelayMs: 1150,
    extrapolationBumpMs: 0,
    intervalHistory: before.intervalHistory,
    lastUpdateTime: before.lastUpdateTime,
  })
})

it('the first frame back in range draws with the settled delay', () => {
  expect(settle.back?.displayDelay).toBe(1150)
})

it('an aircraft parked out of range still learns its own resting height', () => {
  expect(parkedFar.drawnFrames).toBe(0)
  expect(parkedFar.rest?.source).toBe('own')
  expect(parkedFar.rest?.meters).toBeCloseTo(REST_M, 6)
})

it('imported playback tests the place at display time, not the newest report', () => {
  const [atStart, atEnd] = importedLeaves
  expect(atStart).toBeDefined()
  expect(atEnd).toBeUndefined()
})

it('imported playback keeps a parked vNAS aircraft in place through a silence that ends far away', () => {
  const [midway] = importedParked
  expect(midway).toBeDefined()
  expect(distanceNM(midway as TimelineInterpolationResult)).toBeCloseTo(5, 1)
})

it('imported playback keeps an aircraft whose track crosses the range between two far reports', () => {
  const [midway] = importedCrosses
  expect(midway).toBeDefined()
  expect(distanceNM(midway as TimelineInterpolationResult)).toBeLessThan(0.5)
})

it('both loaders order a recording by observed time', () => {
  expect(unsortedLoads).toEqual({ imported: [10, 11, 12, 13], snapshots: [10, 11, 12, 13] })
})

it('a buffer-replay skip leaves the live delay state untouched', () => {
  expect(bufferReplaySkip.skipped).toBe(true)
  expect(bufferReplaySkip.before.dropHold).toBeDefined()
  expect(bufferReplaySkip.after).toBe(bufferReplaySkip.before)
})

it('skipping a settled aircraft does not write the store', () => {
  const { writes, before, after } = settledSkip
  expect(writes).toBe(0)
  expect(after.dynamicDelays).toBe(before.dynamicDelays)
  expect(after.lastRenderedPositions).toBe(before.lastRenderedPositions)
  expect(after.reconciliationStates).toBe(before.reconciliationStates)
  expect(after.lastKnownHeadings).toBe(before.lastKnownHeadings)
})

it('a kept aircraft is worked out beyond the range', () => {
  expect(kept).toBe(true)
})

it('an aircraft a viewport follows is drawn beyond the radius until it is no longer followed', () => {
  expect(loop.followed).toBe(true)
  expect(loop.unfollowed).toBe(false)
  expect(loop.followedAgain).toBe(true)
})

it('without a reference position nothing is worked out or drawn', () => {
  expect(loop.withoutReference).toEqual({ size: 0, calls: 0 })
})
