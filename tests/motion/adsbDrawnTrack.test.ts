// @vitest-environment node
/**
 * When live writes down which of two aircraft of one callsign it draws, an ADS-B one or one of another source: at its frames
 * and at each change of the timelines.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import type { AircraftDataSource, AircraftMetadata, AircraftObservation, AircraftTimeline } from '@/types/aircraft-timeline'

/** Whether the page is an inset, and how often its address was read for that */
const page = vi.hoisted(() => ({ isInset: false, reads: 0 }))
vi.mock('@/utils/tauriApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tauriApi')>()),
  isInsetContext: () => {
    page.reads++
    return page.isInset
  },
}))

// vnasStore loads first so the store import cycle resolves in the order the app resolves it.
await import('@/stores/vnasStore')
const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
const { drawnTrackOf } = await import('@/stores/drawnTrackLog')
const { takeOlderUpdates } = await import('@/stores/olderUpdates')
const { noteDrawnAircraft, noteDrawnFrame } = await import('@/stores/timeline/drawnSamples')
const { stretchesOf } = await import('@/stores/recordedObservations')
const { useReplayStore } = await import('@/stores/replayStore')

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const NAME = 'BOTH1'
const METADATA: AircraftMetadata = { cid: 1, aircraftType: 'B738', transponder: '1200', departure: null, arrival: null }

const store = () => useAircraftTimelineStore.getState()
const atMs = (seconds: number) => T0 + Math.round(seconds * 1000)

/** A standing aircraft's sample received at a second of this PC's clock, `feedS` by the feed's */
function sampleAt(source: AircraftDataSource, t: number, feedS = t): AircraftObservation {
  const observedAt = atMs(source === 'vnas' ? t : feedS)
  return {
    latitude: 37.72,
    longitude: source === 'adsb' ? -122.22 : -121.22,
    altitude: 0,
    heading: 90,
    groundspeed: 0,
    groundTrack: 90,
    headingIsTrue: true,
    onGround: source === 'adsb' ? true : null,
    ...(source === 'vnas' ? { heightAboveGround: 0 } : {}),
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt,
    receivedAt: atMs(t),
    ...(source === 'adsb' ? { answeredAt: observedAt } : {}),
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
  }
}

function report(source: AircraftDataSource, t: number, feedS = t): void {
  vi.setSystemTime(atMs(t))
  store().addObservationBatch([{ callsign: NAME, observation: sampleAt(source, t, feedS), metadata: METADATA }])
}

function frame(t: number): void {
  vi.setSystemTime(atMs(t))
  store().getInterpolatedStates(atMs(t), null)
}

function prune(t: number): void {
  vi.setSystemTime(atMs(t))
  store().pruneStaleAircraft()
}

function remove(t: number): void {
  vi.setSystemTime(atMs(t))
  store().removeAircraft(NAME)
}

function drop(source: AircraftDataSource, t: number): void {
  vi.setSystemTime(atMs(t))
  store().dropSourceObservations(source, [NAME])
}

const setMode = (playbackMode: 'live' | 'replay') => useReplayStore.setState({ playbackMode })

/** What is written down, as [second, source]. */
const written = () => drawnTrackOf(NAME).map(({ at, source }) => [(at - T0) / 1000, source])

/** How many times the callsign was there: by what is written down, and by its recorded list. */
function presences(): { track: number; list: number } {
  const track = drawnTrackOf(NAME)
  const starts = track.filter(({ source }, i) => source !== null && (i === 0 || track[i - 1].source === null))
  const recorded = store().getRecordedTimelines().get(NAME)
  return { track: starts.length, list: stretchesOf(recorded?.observations ?? []).length }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)
  page.isInset = false
  setMode('live')
  store().clear()
})

afterEach(() => {
  setMode('live')
  vi.useRealTimers()
})

describe('which aircraft of a callsign live writes down', () => {
  it('is none while no ADS-B sample came', () => {
    report('vnas', 0)
    report('vatsim', 5)
    frame(6)
    prune(10)
    expect(written()).toEqual([])
  })

  it('starts at the first ADS-B sample, with the other aircraft while that has its turn', () => {
    report('vnas', 0)
    report('vnas', 1)
    report('adsb', 10)
    frame(30)
    frame(31)
    expect(written()).toEqual([
      [10, 'other'],
      [31, 'adsb'],
    ])
  })

  it('changes at the first sample of another source', () => {
    report('adsb', 0)
    frame(5)
    report('vnas', 10)
    expect(written()).toEqual([
      [0, 'adsb'],
      [10, 'other'],
    ])
  })

  it('changes at the drop of ADS-B', () => {
    report('vnas', 0)
    report('vnas', 1)
    report('adsb', 2)
    frame(40)
    drop('adsb', 50)
    expect(written()).toEqual([
      [2, 'other'],
      [40, 'adsb'],
      [50, 'other'],
    ])
  })

  it('changes at the drop of the other source', () => {
    report('adsb', 0)
    report('vnas', 10)
    drop('vnas', 15)
    expect(written()).toEqual([
      [0, 'adsb'],
      [10, 'other'],
      [15, 'adsb'],
    ])
  })

  it('ends at a removal and starts at the return', () => {
    report('adsb', 0)
    remove(10)
    frame(12)
    report('vnas', 20)
    expect(written()).toEqual([
      [0, 'adsb'],
      [10, null],
      [20, 'other'],
    ])
    expect(presences()).toEqual({ track: 2, list: 2 })
  })

  it('ends at the prune that takes the aircraft out', () => {
    report('adsb', 0)
    prune(290)
    prune(310)
    expect(written()).toEqual([
      [0, 'adsb'],
      [310, null],
    ])
  })

  it('is what holds after a change at the time of a frame', () => {
    report('adsb', 0)
    frame(10)
    report('vnas', 10)
    frame(10)
    drop('vnas', 10)
    expect(written()).toEqual([[0, 'adsb']])
  })

  it('goes on in a hidden window, a turn that only time ends at the next prune', () => {
    report('adsb', 0)
    report('vnas', 5)
    for (const t of [10, 20, 30, 40]) prune(t)
    expect(written()).toEqual([
      [0, 'adsb'],
      [5, 'other'],
      [40, 'adsb'],
    ])
  })

  it('keeps what was before a replay when that is released, and has what was held in it at its own times', () => {
    report('adsb', 0)
    report('vnas', 10)
    frame(41)
    const before = written()
    setMode('replay')
    frame(45)
    report('vnas', 50)
    drop('vnas', 60)
    remove(70)
    expect(written()).toEqual(before)
    vi.setSystemTime(atMs(80))
    setMode('live')
    store().releaseHeldUpdates()
    expect(written()).toEqual([...before, [50, 'other'], [60, 'adsb'], [70, null]])
  })

  it('has a turn among updates held for longer than the timelines keep samples', () => {
    report('adsb', 0)
    setMode('replay')
    for (let t = 5; t <= 700; t += 5) report('adsb', t)
    report('vnas', 100.5)
    for (let t = 705; t <= 900; t += 5) report('adsb', t)
    vi.setSystemTime(atMs(901))
    setMode('live')
    store().releaseHeldUpdates()
    const [first, turn] = written()
    expect([first, turn]).toEqual([
      [0, 'adsb'],
      [100.5, 'other'],
    ])
  })

  it('has as many presences as the list after a removal and a return on a clock set back between them', () => {
    report('adsb', 0)
    remove(100)
    report('adsb', 60, 105)
    expect(written()).toEqual([
      [0, 'adsb'],
      [59.999, null],
      [60, 'adsb'],
    ])
    expect(presences()).toEqual({ track: 2, list: 2 })
  })

  it('has as many presences as the list when a report received before the prune is admitted after it', () => {
    report('adsb', 0)
    prune(310)
    const observation = sampleAt('adsb', 309.995)
    store().addObservationBatch([{ callsign: NAME, observation, metadata: METADATA }])
    expect(written()).toEqual([
      [0, 'adsb'],
      [309.994, null],
      [309.995, 'adsb'],
    ])
    expect(presences()).toEqual({ track: 2, list: 2 })
  })

  it('has the change of a single added sample too', () => {
    vi.setSystemTime(atMs(0))
    store().addObservation(NAME, sampleAt('adsb', 0), METADATA)
    vi.setSystemTime(atMs(10))
    store().addObservation(NAME, sampleAt('vnas', 10), METADATA)
    expect(written()).toEqual([
      [0, 'adsb'],
      [10, 'other'],
    ])
  })

  it('is nothing in an inset', () => {
    page.isInset = true
    report('adsb', 0)
    frame(1)
    report('vnas', 10)
    remove(20)
    expect(written()).toEqual([])
  })

  it('is forgotten when the timelines are cleared', () => {
    report('adsb', 0)
    store().clear()
    expect(written()).toEqual([])
  })
})

describe('what this costs aircraft without ADS-B samples', () => {
  const OTHERS = Array.from({ length: 50 }, (_, i) => `OTHER${i}`)

  /** How often the page's address is read in a frame, in a prune and in a release of held updates, with these aircraft */
  function readsWith(callsigns: string[]): { frame: number; prune: number; release: number } {
    store().clear()
    setMode('live')
    const add = (t: number) => {
      vi.setSystemTime(atMs(t))
      store().addObservationBatch(
        callsigns.map((callsign) => ({ callsign, observation: sampleAt('vatsim', t), metadata: METADATA })),
      )
    }
    const readsOf = (run: () => void) => {
      page.reads = 0
      run()
      return page.reads
    }
    for (const t of [0, 15, 30]) add(t)
    const inFrame = readsOf(() => frame(31))
    const inPrune = readsOf(() => prune(32))
    setMode('replay')
    for (const t of [45, 60, 75]) add(t)
    setMode('live')
    const inRelease = readsOf(() => store().releaseHeldUpdates())
    expect(store().timelines.size).toBe(callsigns.length)
    return { frame: inFrame, prune: inPrune, release: inRelease }
  }

  it("reads the page's address as often with 50 of them as with none", () => {
    expect(readsWith(OTHERS)).toEqual(readsWith([]))
  })

  it('looks at no list of them in a frame, nor at a change', () => {
    let reads = 0
    const timelines = new Map(
      OTHERS.map((callsign) => {
        const timeline = { callsign, metadata: METADATA, lastSource: 'vatsim', lastReceivedAt: atMs(0), lastListedAt: null }
        const observations = [sampleAt('vatsim', 0)]
        const get = () => {
          reads++
          return observations
        }
        return [callsign, Object.defineProperty(timeline, 'observations', { get }) as unknown as AircraftTimeline]
      }),
    )
    noteDrawnFrame(timelines, new Map(), atMs(1))
    for (const timeline of timelines.values()) noteDrawnAircraft(timeline, atMs(1), undefined)
    expect(reads).toBe(0)
  })

  it('copies no list of theirs for each update of a release', () => {
    /** How often a timeline's list is gone through while so many older updates of it are taken in */
    const passesWith = (older: number): number => {
      let passes = 0
      const observations = [sampleAt('vatsim', 0)]
      observations[Symbol.iterator] = function () {
        passes++
        return Array.prototype.values.call(this)
      }
      const delay = { currentDelayMs: 0, targetDelayMs: 0, lastUpdateTime: 0, intervalHistory: [], extrapolationBumpMs: 0 }
      const held = { callsign: NAME, metadata: METADATA, lastSource: 'vatsim' as const, lastListedAt: null }
      const timeline: AircraftTimeline = { ...held, observations, lastReceivedAt: atMs(0) }
      const times = [...Array.from({ length: older }, (_, i) => i + 1), 1000, 1015]
      const updates = times.map((t) => ({ callsign: NAME, observation: sampleAt('vatsim', t), metadata: METADATA }))
      const { newer } = takeOlderUpdates({ timeline, dynamicDelay: delay }, updates, {
        admit: (state) => state,
        isRefused: () => false,
        lastOfSource: () => null,
        mergeMetadata: () => ({ metadata: METADATA }),
        recordRest: () => {},
        movesOn: () => true,
        delayAfter: (state) => state.targetDelayMs === 0 ? state : { ...state, targetDelayMs: 0 },
        keepPruned: () => {},
        noteDrawn: () => {},
      })
      expect(newer.length).toBe(2)
      return passes
    }
    expect(passesWith(40)).toBe(passesWith(4))
  })
})
