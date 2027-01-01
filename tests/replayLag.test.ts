import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Tauri-shaped window before the store modules load, as in dropPlayback.test.ts
vi.hoisted(() => {
  const saved = new Map<string, string>()
  const localStorage = {
    getItem: (name: string) => saved.get(name) ?? null,
    setItem: (name: string, value: string) => saved.set(name, value),
    removeItem: (name: string) => saved.delete(name),
  }
  const tauri = { invoke: async () => null }
  globalThis.window = { __TAURI_INTERNALS__: tauri, localStorage } as unknown as Window & typeof globalThis
})

// Cuts the import cycle airportStore closes, as in dropPlayback.test.ts
vi.mock('../src/renderer/stores/airportStore', () => ({
  useAirportStore: { getState: () => ({ currentAirport: null }) },
}))

import { PRUNE_INTERVAL, SOURCE_DISPLAY_DELAYS } from '../src/renderer/constants/aircraft-timeline'
import { getAircraftDataSource } from '../src/renderer/hooks/useAircraftDataSource'
import { useAircraftTimelineStore } from '../src/renderer/stores/aircraftTimelineStore'
import { loggedLags } from '../src/renderer/stores/displayLagLog'
import type { HeldUpdate } from '../src/renderer/stores/heldUpdates'
import { isLoneMovingReport } from '../src/renderer/stores/recordedObservations'
import { useReplayStore } from '../src/renderer/stores/replayStore'
import { useSettingsStore } from '../src/renderer/stores/settingsStore'
import type { AircraftDataSource, DrawRange } from '../src/renderer/types/aircraft-timeline'

// Seconds from T0 and metres east of the origin; frame k is drawn VNAS_LAG_MS after tenth k of a second
const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const FLOWN = 'FLOWN1'
const M_PER_DEG_LON = 111320 * Math.cos((37.7 * Math.PI) / 180)
const MPS_TO_KT = 1 / 0.514444
const FLOWN_MPS = 75
const VNAS_LAG_MS = 80
const VATSIM_LAG_S = 20
const MAX_LAG_OFF_MS = 50
const MAX_PLACE_OFF_M = 10
const SETTLED_AFTER_S = 10

const flown = (s: number) => s * FLOWN_MPS
const timeOfFrame = (frame: number) => T0 + frame * 100 + VNAS_LAG_MS

/** Metres covered `s` seconds after an aircraft starts from a stand at 2.5 m/s2 up to `topMps`. */
const rollOut = (s: number, topMps: number) => {
  const rollS = Math.min(Math.max(s, 0), topMps / 2.5)
  return 1.25 * rollS ** 2 + Math.max(0, s - topMps / 2.5) * topMps
}

type EastAt = (s: number) => number

/** The update of source `source` observed at second `s` on a flight, received `lagMs` later. */
function updateOf(eastAt: EastAt, source: AircraftDataSource, s: number, lagMs: number): HeldUpdate {
  const mps = eastAt(s + 0.5) - eastAt(s - 0.5)
  const isOnGround = source === 'vnas' && mps < 1
  const observation = {
    latitude: 37.7,
    longitude: -122.2 + eastAt(s) / M_PER_DEG_LON,
    altitude: 900,
    heading: 90,
    groundspeed: mps * MPS_TO_KT,
    groundTrack: 90,
    headingIsTrue: true,
    onGround: isOnGround,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: T0 + s * 1000,
    receivedAt: T0 + s * 1000 + lagMs,
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
    ...(isOnGround ? { heightAboveGround: 0 } : {}),
  }
  const metadata = { cid: 1234567, aircraftType: 'B738', transponder: '1200', departure: null, arrival: null }
  return { callsign: FLOWN, observation, metadata }
}

const vnas = (s: number, eastAt: EastAt = flown) => [updateOf(eastAt, 'vnas', s, VNAS_LAG_MS)]

/** The report received at second `s`, `lagS` after it was observed; none between polls. */
const vatsim = (s: number, eastAt: EastAt = flown, lagS = VATSIM_LAG_S) =>
  s % 15 === 0 ? [updateOf(eastAt, 'vatsim', s - lagS, lagS * 1000)] : []

/** A vNAS sample of second `s` from a host whose clock was set back by `stepS` since. */
function vnasSteppedBack(s: number, stepS: number): HeldUpdate[] {
  const [{ observation, ...rest }] = vnas(s)
  return [{ ...rest, observation: { ...observation, observedAt: observation.observedAt - stepS * 1000 } }]
}

/** The vNAS sample of a second, and VATSIM's report beside it, which live refuses while it is the older one. */
const listed = (s: number, eastAt: EastAt = flown) => [...vatsim(s, eastAt), ...vnas(s, eastAt)]

const store = () => useAircraftTimelineStore.getState()
const replay = () => useReplayStore.getState()

/** Drops the aircraft's vNAS samples, for the report polled last, or for good when VATSIM does not list it. */
function dropVnas(s: number, isListed: boolean): void {
  const seed = isListed ? vatsim(s - (s % 15))[0] : null
  store().applySourceDrops([{ callsign: FLOWN, source: 'vnas', seed, at: Date.now() }])
}

interface Drawn {
  frame: number
  /** Display time (ms) */
  displayTime: number
  east: number
  /** Whether it is worked out from one moving report alone */
  isLone: boolean
}

interface Scene {
  untilS: number
  feed: (s: number) => HeldUpdate[]
  /** What else happens in a second, after its updates and before its first frame */
  event?: (s: number) => void
  /** Whether live draws in a second; it always does when absent */
  isDrawing?: (s: number) => boolean
  range?: DrawRange
}

function drawNow(frame: number, range: DrawRange | null): Drawn | null {
  const state = store().getInterpolatedStates(getAircraftDataSource().timestamp, range).get(FLOWN)
  if (!state) return null
  const isLone = isLoneMovingReport(state.observationCount, state.reportedGroundspeed) && !state.heldAtDrop
  return { frame, displayTime: state.displayTime, east: (state.longitude + 122.2) * M_PER_DEG_LON, isLone }
}

/**
 * Runs a scene from second `fromS`, 10 frames a second, and gives what each live frame drew: as in the app, no aircraft
 * from one moving report alone, unless the frame before drew it.
 */
function runLive({ untilS, feed, event, isDrawing = () => true, range }: Scene, fromS = 0): Drawn[] {
  const drawn: Drawn[] = []
  let wasDrawn = false
  for (let s = fromS; s <= untilS; s++) {
    vi.setSystemTime(timeOfFrame(s * 10))
    const updates = feed(s)
    if (updates.length > 0) store().addObservationBatch(updates)
    if (s % 15 === 0) replay().addSnapshot(new Map(), T0 + s * 1000, 15_000)
    if (s % (PRUNE_INTERVAL / 1000) === 0) store().pruneStaleAircraft()
    event?.(s)
    if (!isDrawing(s)) continue
    for (let frame = s * 10; frame < s * 10 + 10; frame++) {
      vi.setSystemTime(timeOfFrame(frame))
      const live = drawNow(frame, range ?? null)
      const isDrawn = live !== null && (wasDrawn || !live.isLone)
      if (isDrawn) drawn.push(live)
      wasDrawn = isDrawn
    }
  }
  return drawn
}

/** Puts the open buffer replay at the time of a frame, and draws it. */
function drawnAt(frame: number): Drawn | null {
  const { snapshots } = replay()
  const at = timeOfFrame(frame)
  const next = snapshots.findIndex((snapshot) => snapshot.timestamp > at)
  const index = next === -1 ? snapshots.length - 1 : Math.max(0, next - 1)
  const [from, to] = [snapshots[index].timestamp, snapshots[index + 1]?.timestamp ?? Number.POSITIVE_INFINITY]
  useReplayStore.setState({ currentIndex: index, segmentProgress: (at - from) / (to - from) })
  return drawNow(frame, null)
}

/** The frames a replay can be put at. */
function framesOnBar(): { first: number; last: number } {
  const { snapshots } = replay()
  const frameAt = (timestamp: number) => (timestamp - T0 - VNAS_LAG_MS) / 100
  return { first: frameAt(snapshots[0].timestamp), last: frameAt(snapshots[snapshots.length - 1].timestamp) }
}

interface Apart {
  /** The spans of seconds with a frame that does not draw the aircraft */
  absent: string[]
  /** The spans of seconds with a frame whose display time is over 50 ms from live's */
  lag: string[]
  /** The spans of seconds with a frame that has the aircraft over 10 m from where live drew it */
  place: string[]
}

/** Seconds in rising order as spans, such as `3-7`. */
function spansOf(secondsOff: Iterable<number>): string[] {
  const spans: [number, number][] = []
  for (const s of secondsOff) {
    const last = spans.at(-1)
    if (last && s === last[1] + 1) last[1] = s
    else spans.push([s, s])
  }
  return spans.map(([from, to]) => `${from}-${to}`)
}

/**
 * Opens a buffer replay and compares it with every frame live drew. Display time is on the vNAS host's clock, so it has
 * moved by `movedMs` in the frames up to the second a step of that clock showed in.
 */
function apartFromLive(live: Drawn[], movedMs: (s: number) => number = () => 0): Apart {
  replay().seekTo(0)
  const { first, last } = framesOnBar()
  const lag = new Set<number>()
  const place = new Set<number>()
  const absent = new Set<number>()
  for (const { frame, displayTime, east } of live) {
    if (frame < first || frame > last) continue
    const s = Math.floor(frame / 10)
    const back = drawnAt(frame)
    if (!back) {
      absent.add(s)
      continue
    }
    if (Math.abs(back.displayTime - displayTime - movedMs(s)) > MAX_LAG_OFF_MS) lag.add(s)
    if (Math.abs(back.east - east) > MAX_PLACE_OFF_M) place.add(s)
  }
  return { absent: spansOf(absent), lag: spansOf(lag), place: spansOf(place) }
}

/** Plays the buffer replay over the whole bar at 10 frames a second, and gives the frames drawn. */
function played(): Drawn[] {
  const { first, last } = framesOnBar()
  const frames: Drawn[] = []
  for (let frame = first; frame <= last; frame++) {
    const drawn = drawnAt(frame)
    if (drawn) frames.push(drawn)
  }
  return frames
}

/** The seconds in which display time runs backwards from one played frame to the next. */
const secondsGoingBack = (frames: Drawn[]) =>
  frames.flatMap(({ frame, displayTime }, i) =>
    i > 0 && displayTime < frames[i - 1].displayTime - 0.01 ? [frame / 10] : [],
  )

/** The seconds, out of every fifth, a scrub finds the aircraft elsewhere than playing had it. */
function secondsScrubbedElsewhere(frames: Drawn[]): number[] {
  return frames
    .filter(({ frame }) => frame % 50 === 0)
    .flatMap((shown) => {
      replay().seekTo(replay().snapshots.length - 1)
      const back = drawnAt(shown.frame)
      return Math.abs((back?.displayTime ?? Number.NaN) - shown.displayTime) < 0.01 && back?.east === shown.east
        ? []
        : [shown.frame / 10]
    })
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  replay().clearImportedReplay()
  useReplayStore.setState({ playbackMode: 'live', isPlaying: false })
  replay().clearSnapshots()
  store().clear()
  useSettingsStore.setState((state) => ({ memory: { ...state.memory, maxReplayDurationMinutes: 15 } }))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

// Touchdown speed held for 60 s, then braked to a stand at 90 s
const landing = (s: number) => rollOut(90, FLOWN_MPS) - rollOut(90 - s, FLOWN_MPS)
// Taxies in to a stand at 120 s, and at 630 s taxies out for a minute and takes off
const turnaround = (s: number) =>
  rollOut(120, 10) - rollOut(120 - s, 10) + Math.min(rollOut(s - 630, 10), 600) + rollOut(s - 700, FLOWN_MPS)
// Taxies until it brakes to a stand 45 s after vNAS took over at 300 s
const taxiIn = (s: number) => rollOut(345, 10) - rollOut(345 - s, 10)

interface ComparedScene extends Scene {
  scene: string
  /** The spans of seconds after live's lag fell by seconds in one frame, which the replay spreads over as many */
  lagApart?: string[]
  /** The spans of seconds in which live stood or jumped for want of a sample the recording has, or the replay spreads its lag */
  elsewhere?: string[]
  /** The spans of seconds in which live drew an aircraft where it stood past its last sample */
  absent?: string[]
  movedMs?: (s: number) => number
}

// Live's own seconds: at the first vNAS sample it stands until display time, still behind by the reports' lag, comes to
// it, and the replay comes to it later (from second 1 of a listed flight, and after a change to vNAS); past the newest
// report it stands until the next
const SCENES: ComparedScene[] = [
  {
    scene: 'a first report 14 s later than the others',
    untilS: 900,
    feed: (s) => vatsim(s, flown, s === 0 ? VATSIM_LAG_S + 14 : VATSIM_LAG_S),
    lagApart: ['270-283'], // The late report left live's list: display time jumped by 14 s
    elsewhere: ['270-284'], // And live closed the gap by its own ease
  },
  {
    scene: 'a vNAS drop in flight with the first newer report 23 s later',
    untilS: 600,
    feed: (s) => (s <= 307 ? listed(s) : vatsim(s)),
    event: (s) => s === 307 && dropVnas(s, true),
    lagApart: ['1-22'],
    elsewhere: ['1-22'],
  },
  {
    scene: 'vNAS silent at 300 s and dropped at 480 s',
    untilS: 720,
    feed: (s) => (s <= 300 ? listed(s) : vatsim(s)),
    event: (s) => s === 480 && dropVnas(s, true),
    lagApart: ['1-22'],
    elsewhere: ['1-22', '341-359'], // Display time reached the end of what the reports give
  },
  {
    scene: 'leaving with a drop and back on VATSIM',
    untilS: 600,
    feed: (s) => (s <= 300 ? vnas(s) : s >= 390 ? vatsim(s) : []),
    event: (s) => s === 300 && dropVnas(s, false),
  },
  {
    scene: 'VATSIM, gone, and back on vNAS',
    untilS: 600,
    feed: (s) => (s <= 300 ? vatsim(s) : s >= 400 ? vnas(s) : []),
    absent: ['315-329'],
  },
  {
    scene: 'vNAS ending on a stand, 8 minutes on VATSIM, then taxi and takeoff',
    untilS: 885,
    feed: (s) => (s <= 150 ? listed(s, turnaround) : vatsim(s, turnaround)),
    lagApart: ['1-22', '125-127', '285-304'], // The second as it stops, the third as the first report leaves live's list
    elsewhere: ['1-21', '648-662'], // Rolling out, with the report of the stand as the newest
  },
  {
    scene: 'one lone vNAS sample among reports',
    untilS: 720,
    feed: (s) => [...vatsim(s), ...(s === 305 ? vnas(s) : [])],
    lagApart: ['585-604'], // The first report left live's list
    elsewhere: ['585-604'],
  },
  {
    scene: 'VATSIM, vNAS, and the host clock set back by 60 s',
    untilS: 780,
    feed: (s) => (s <= 300 ? vatsim(s) : s <= 600 ? vnas(s) : vnasSteppedBack(s, 60)),
    movedMs: (s) => (s <= 601 ? -60_000 : 0),
    lagApart: ['302-323'],
    elsewhere: ['302-323'],
  },
  {
    scene: 'a drop and a new connection, then the host clock set back by 60 s',
    untilS: 720,
    feed: (s) => {
      if (s > 300 && s < 340) return vatsim(s)
      return s <= 500 ? listed(s) : [...vatsim(s), ...vnasSteppedBack(s, 60)]
    },
    event: (s) => s === 300 && dropVnas(s, true),
    movedMs: (s) => (s <= 501 ? -60_000 : 0),
    lagApart: ['1-22', '341-362'],
    elsewhere: ['1-22', '341-362'],
  },
  {
    scene: 'VATSIM to vNAS, taxi, and a stop within a minute',
    untilS: 600,
    feed: (s) => (s <= 300 ? vatsim(s, taxiIn) : vnas(s, taxiIn)),
    lagApart: ['302-323', '355-363'], // The second as it stops
    elsewhere: ['302-322'],
  },
  {
    scene: 'a landing on vNAS, then VATSIM alone',
    untilS: 480,
    feed: (s) => (s <= 120 ? vnas(s, landing) : vatsim(s, landing)),
  },
  {
    scene: 'vNAS falling silent in flight',
    untilS: 660,
    feed: (s) => (s <= 300 ? vnas(s) : vatsim(s)),
    elsewhere: ['341-359'],
  },
  {
    scene: 'VATSIM, 2 minutes of vNAS, and VATSIM again',
    untilS: 660,
    feed: (s) => (s > 180 && s <= 300 ? vnas(s) : vatsim(s)),
    lagApart: ['182-203', '465-484'], // The second as a report leaves live's list
    elsewhere: ['182-203', '465-484'],
  },
]

describe('a buffer replay draws where and when live did', () => {
  it.each(SCENES)('over $scene', ({ lagApart, elsewhere, absent, movedMs, ...scene }) => {
    const live = runLive(scene)
    expect(live.length, 'live frames').toBeGreaterThan(1000)
    expect(apartFromLive(live, movedMs)).toEqual({ lag: lagApart ?? [], place: elsewhere ?? [], absent: absent ?? [] })
  })
})

/** The frames live drew from `SETTLED_AFTER_S` after second `sinceS` on, and those before second `untilS`. */
const awayFrom = (live: Drawn[], untilS: number, sinceS: number) =>
  live.filter(({ frame }) => frame < untilS * 10 || frame >= (sinceS + SETTLED_AFTER_S) * 10)

describe('over a stretch live did not draw, a buffer replay goes on forward, the same however it got there', () => {
  /** What is wrong with the replay of a stretch live did not draw from second `untilS` to `sinceS`. */
  const wrongOver = (live: Drawn[], untilS: number, sinceS: number) => {
    const { lag } = apartFromLive(awayFrom(live, untilS, sinceS))
    const frames = played()
    return { lag, back: secondsGoingBack(frames), scrubbed: secondsScrubbedElsewhere(frames), frames: frames.length > 0 }
  }
  const NOTHING = { lag: [], back: [], scrubbed: [], frames: true }

  it.each([
    { on: 'vNAS', feed: (s: number) => vnas(s) },
    { on: 'VATSIM', feed: (s: number) => vatsim(s) },
    { on: 'VATSIM, then vNAS', feed: (s: number) => (s < 400 ? vatsim(s) : vnas(s)) },
    { on: 'vNAS, then VATSIM', feed: (s: number) => (s < 400 ? vnas(s) : vatsim(s)) },
  ])('the window hidden for 3 minutes on $on', ({ feed }) => {
    const live = runLive({ untilS: 660, feed, isDrawing: (s) => s < 300 || s >= 480 })
    expect(wrongOver(live, 300, 480)).toEqual(NOTHING)
  })

  it('an aircraft beyond the draw range for 5 minutes', () => {
    const range = { latitude: 37.7, longitude: -122.2 + flown(1100) / M_PER_DEG_LON, radiusNM: 20, keepCallsigns: new Set<string>() }
    const live = runLive({ untilS: 660, feed: vatsim, range })
    const cameS = live[0].frame / 10
    expect(cameS, 'came into range').toBeGreaterThan(300)
    expect(wrongOver(live, 0, cameS)).toEqual(NOTHING)
  })

  it('8 minutes watched in a replay, then a second replay over them', () => {
    const feed = (s: number) => (s < 500 ? vatsim(s) : vnas(s))
    const before = runLive({ untilS: 300, feed })
    replay().seekTo(0)
    const written = loggedLags(FLOWN)
    runLive({ untilS: 780, feed, isDrawing: () => false }, 301)
    played()
    expect(loggedLags(FLOWN), 'written down while the replay was open').toEqual(written)
    replay().goLive()
    const after = runLive({ untilS: 870, feed }, 781)
    expect(wrongOver([...before, ...after], 301, 781)).toEqual(NOTHING)
  })

  it('a host clock set back by 60 s while a replay is watched', () => {
    const feed = (s: number) => (s <= 700 ? vnas(s) : vnasSteppedBack(s, 60))
    const before = runLive({ untilS: 300, feed })
    replay().seekTo(0)
    runLive({ untilS: 780, feed, isDrawing: () => false }, 301)
    replay().goLive()
    const after = runLive({ untilS: 870, feed }, 781)
    const live = awayFrom([...before, ...after], 301, 781)
    expect(apartFromLive(live, (s) => (s <= 300 ? -60_000 : 0))).toEqual({ lag: [], place: [], absent: [] })
    expect(secondsGoingBack(played())).toEqual([])
  })

  it('a replay opened before any live frame was drawn', () => {
    runLive({ untilS: 600, feed: (s) => (s < 200 || s > 400 ? vatsim(s) : vnas(s)), isDrawing: () => false })
    expect(wrongOver([], 0, 0)).toEqual(NOTHING)
  })
})

describe('an aircraft removed on vNAS and back on VATSIM 15 s later', () => {
  it.each([
    { how: 'in flight', eastAt: flown },
    { how: 'on its stand', eastAt: () => 40 },
  ])('is drawn at the display time live had from its return on: $how', ({ eastAt }) => {
    const live = runLive({
      untilS: 600,
      feed: (s) => (s <= 300 ? vnas(s, eastAt) : s >= 315 ? vatsim(s, eastAt) : []),
      event: (s) => s === 300 && dropVnas(s, false),
    })
    const lagsS = live.map(({ frame, displayTime }) => (timeOfFrame(frame) - displayTime) / 1000)
    const back = live.filter(({ frame }) => frame >= 3000)
    expect(lagsS[live.length - back.length - 1], 'lag at the removal (s)').toBeLessThan(2)
    expect(Math.max(...lagsS.slice(-back.length)), 'lag after the return (s)').toBeGreaterThan(36)
    expect(back.length, 'frames after the return').toBeGreaterThan(2000)
    expect(apartFromLive(back)).toEqual({ lag: [], place: [], absent: [] })
    const sourcesShown = (frame: number) => {
      drawnAt(frame)
      return [...new Set(store().getShownObservations(FLOWN)?.map((obs) => obs.source))]
    }
    expect(sourcesShown(2990), 'shown before it left').toEqual(['vnas'])
    expect(sourcesShown(3400), 'shown after its return').toEqual(['vatsim'])
  })
})

// The bar starts at second 2415: its newest 60 snapshots, one each 15 s, end at second 3300. Each aircraft turned 10 s
// before the place the first frame shows, 35 s behind on VATSIM
it.each([
  { on: 'vNAS', turnS: 2405, feed: (s: number) => vnas(s) },
  {
    // Polled 7 s after each snapshot
    on: 'VATSIM',
    turnS: 2370,
    feed: (s: number) => (s % 15 === 7 ? [updateOf(flown, 'vatsim', s - VATSIM_LAG_S, VATSIM_LAG_S * 1000)] : []),
  },
])('after 40 minutes in a replay, the first second of the bar has an aircraft where its $on samples put it', ({ turnS, feed }) => {
  const [openedS, backS] = [900, 3314]
  const placeAt = (s: number) => ({ east: flown(Math.min(s, turnS)), north: flown(Math.max(0, s - turnS)) })
  const turning = (s: number) =>
    feed(s).map(({ observation, ...rest }) => {
      const { east, north } = placeAt((observation.observedAt - T0) / 1000)
      const heading = north > 0 ? 0 : 90
      const place = { latitude: 37.7 + north / 111320, longitude: -122.2 + east / M_PER_DEG_LON }
      return { ...rest, observation: { ...observation, ...place, heading, groundTrack: heading } }
    })
  runLive({ untilS: openedS, feed: turning, isDrawing: (s) => s > openedS - 30 })
  replay().seekTo(0)
  runLive({ untilS: backS, feed: turning, isDrawing: () => false }, openedS + 1)
  replay().goLive()
  runLive({ untilS: backS, feed: () => [] }, backS)
  replay().seekTo(0)
  const { first } = framesOnBar()
  expect(first, 'the first frame of the bar').toBe(24_150)
  const off = Array.from({ length: 10 }, (_, i) => {
    drawnAt(first + i)
    const state = store().getInterpolatedState(FLOWN, getAircraftDataSource().timestamp)
    if (!state) return Number.NaN
    const { east, north } = placeAt((state.displayTime - T0) / 1000)
    return Math.hypot((state.longitude + 122.2) * M_PER_DEG_LON - east, (state.latitude - 37.7) * 111320 - north)
  })
  expect(off.filter((meters) => !(meters < 10))).toEqual([])
})
