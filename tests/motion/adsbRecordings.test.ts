// @vitest-environment node
/**
 * Which of two aircraft of one callsign is drawn, an ADS-B one and one of another source far from it: a buffer replay, a
 * saved file and a file cut at any time draw the one live drew. Random stories compare every frame, and each fault they
 * showed has a row of its own.
 *
 * Time is in seconds. ADS-B answers take no time.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PRUNE_INTERVAL, SOURCE_DISPLAY_DELAYS } from '@/constants/aircraft-timeline'
import type { AircraftDataSource, AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'
import type { PilotData } from '@/types/vatsim'

// The store graph loads cold at the top level, where collection runs it with no timeout (tests/setup/hookBudget.ts).
// vnasStore loads first so the store import cycle resolves in the order the app resolves it.
await import('@/stores/vnasStore')
const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
const { useReplayStore } = await import('@/stores/replayStore')
const { useVatsimStore } = await import('@/stores/vatsimStore')
const { isLoneMovingReport, samplesFrom } = await import('@/stores/recordedObservations')
const { exportDiagnostic } = await import('@/services/DiagnosticService')

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const NAME = 'BOTH1'
const LAT = 37.72
const ADSB_LON = -122.22
/** The other aircraft is some 90 km away */
const OTHER_LON = -121.22
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
const MPS_PER_KT = 0.514444
const PRUNE_EVERY_S = PRUNE_INTERVAL / 1000
/** The oldest a position is when it is received (s) */
const MAX_AGE_S = 8

/** Time between two of VATSIM's lists (s) */
const LIST_EVERY_S = 15

/** Which aircraft a frame draws, if any */
type Drawn = 'adsb' | 'other' | null

type StoryEvent =
  | { t: number; kind: 'report'; source: AircraftDataSource; ageS: number; kts: number; eastM: number }
  | { t: number; kind: 'list'; isListed: boolean; ageS: number }
  | { t: number; kind: 'drop'; source: AircraftDataSource }
  | { t: number; kind: 'remove' }

interface Story {
  events: StoryEvent[]
  endS: number
}

/** What live drew in the frame of each second. */
interface LiveFrame {
  drawn: Drawn
  /** Whether the newest sample of the drawn aircraft has it moving, or it is held where a drop left it */
  isMoving: boolean
  /** Which one, if any, moves and has a single report: left out, unless one of the callsign was drawn before */
  lone: Drawn
  /** When the newest sample of the drawn aircraft was observed (s) */
  newestAtS: number
  /** The moment drawn (s) */
  displayS: number
  /** When its timeline began (s), after the one before it was removed; 0 for the first */
  returnedAtS: number
}

const METADATA: AircraftMetadata = { cid: 1, aircraftType: 'B738', transponder: '1200', departure: null, arrival: null }

function observationOf(event: Extract<StoryEvent, { kind: 'report' }>): AircraftObservation {
  const { t, source, ageS, kts, eastM } = event
  const receivedAt = T0 + Math.round(t * 1000)
  return {
    latitude: LAT,
    longitude: (source === 'adsb' ? ADSB_LON : OTHER_LON) + eastM / M_PER_DEG_LON,
    altitude: 0,
    heading: 90,
    groundspeed: kts,
    groundTrack: source === 'vatsim' ? null : 90,
    headingIsTrue: true,
    onGround: source === 'adsb' ? true : null,
    ...(source === 'vnas' ? { heightAboveGround: 0 } : {}),
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt: receivedAt - Math.round(ageS * 1000),
    receivedAt,
    ...(source === 'adsb' ? { answeredAt: receivedAt } : {}),
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
  }
}

/** The callsign's entry in the VATSIM pilot list */
const PILOT = {
  cid: 1,
  name: 'Test Pilot',
  callsign: NAME,
  server: 'USA-WEST',
  pilot_rating: 0,
  latitude: LAT,
  longitude: OTHER_LON,
  altitude: 0,
  groundspeed: 15,
  transponder: '1200',
  heading: 90,
  qnh_i_hg: 29.92,
  qnh_mb: 1013,
  flight_plan: null,
  logon_time: '2026-01-01T00:00:00Z',
  last_updated: '2026-01-01T00:00:00Z',
} as PilotData

/** Whether the other aircraft has a sample from a moment on: an older report only says that it is still listed */
function hasNewerOther(observedAt: number): boolean {
  const observations = useAircraftTimelineStore.getState().timelines.get(NAME)?.observations ?? []
  return observations.some((sample) => sample.source !== 'adsb' && sample.observedAt >= observedAt)
}

function apply(event: StoryEvent): void {
  const store = useAircraftTimelineStore.getState()
  const now = T0 + Math.round(event.t * 1000)
  vi.setSystemTime(now)
  if (event.kind === 'report') {
    store.addObservationBatch([{ callsign: NAME, observation: observationOf(event), metadata: METADATA }])
  } else if (event.kind === 'list') {
    const lastVatsimTimestamp = now - Math.round(event.ageS * 1000)
    const allPilots = event.isListed ? [PILOT] : []
    useVatsimStore.setState({ allPilots, lastVatsimTimestamp, isPolling: true, lastUpdate: new Date(now) })
    if (event.isListed && (event.ageS <= MAX_AGE_S || hasNewerOther(lastVatsimTimestamp)))
      apply({ t: event.t, kind: 'report', source: 'vatsim', ageS: event.ageS, kts: 15, eastM: 0 })
  } else if (event.kind === 'drop') {
    store.dropSourceObservations(event.source, [NAME])
  } else {
    store.removeAircraft(NAME)
  }
}

/** Whether the frame before drew the aircraft */
let wasDrawn = false

function frameAt(t: number): Omit<LiveFrame, 'returnedAtS'> {
  const now = T0 + Math.round(t * 1000)
  vi.setSystemTime(now)
  const result = useAircraftTimelineStore.getState().getInterpolatedStates(now, null).get(NAME)
  // The drawing hook leaves out one that has a single report and moves, unless it drew it in the frame before
  const isLone = result && isLoneMovingReport(result.observationCount, result.reportedGroundspeed)
  wasDrawn = result !== undefined && (!isLone || result.heldAtDrop || wasDrawn)
  if (!result) return { drawn: null, isMoving: false, lone: null, newestAtS: 0, displayS: t }
  const isAdsb = Math.abs(result.longitude - ADSB_LON) < Math.abs(result.longitude - OTHER_LON)
  const aircraft = isAdsb ? 'adsb' : 'other'
  const stored = useAircraftTimelineStore.getState().timelines.get(NAME)?.observations
  const newest = stored?.findLast(({ source }) => (source === 'adsb') === isAdsb)
  const times = { newestAtS: ((newest?.observedAt ?? 0) - T0) / 1000, displayS: (result.displayTime - T0) / 1000 }
  if (!wasDrawn) return { drawn: null, isMoving: true, lone: aircraft, ...times }
  const isMoving = (newest?.groundspeed ?? 0) >= 1 || result.heldAtDrop
  return { drawn: aircraft, isMoving, lone: isLone ? aircraft : null, ...times }
}

/** Plays a story live, with a frame at each event and one to compare each second, pruned as the app does */
function playLive({ events, endS }: Story): LiveFrame[] {
  const waiting = [...events].sort((a, b) => a.t - b.t)
  const frames: LiveFrame[] = []
  const isThere = () => useAircraftTimelineStore.getState().timelines.has(NAME)
  let wasRemoved = false
  let returnedAtS = 0
  wasDrawn = false
  for (let t = 0; t <= endS; t++) {
    for (let next = waiting[0]; next && next.t <= t; next = waiting[0]) {
      waiting.shift()
      const wasThere = isThere()
      apply(next)
      if (!wasThere && isThere() && wasRemoved) returnedAtS = next.t
      wasRemoved ||= wasThere && !isThere()
      frameAt(next.t)
    }
    vi.setSystemTime(T0 + t * 1000)
    if (t % PRUNE_EVERY_S === 0) {
      const wasThere = isThere()
      useAircraftTimelineStore.getState().pruneStaleAircraft()
      wasRemoved ||= wasThere && !isThere()
    }
    frames.push({ ...frameAt(t), returnedAtS })
  }
  return frames
}

/** What a recording draws in the frame of each second, by that second */
function playFrom(fromS: number, endS: number): Drawn[] {
  wasDrawn = false
  const frames: Drawn[] = []
  for (let t = fromS; t <= endS; t++) frames[t] = frameAt(t).drawn
  return frames
}

function openReplay(): void {
  useReplayStore.setState({ playbackMode: 'replay' })
  useAircraftTimelineStore.getState().clearInterpolationState()
}

/** The text of a file saved with its start at a second, or with all of it */
function savedText(startS: number): string {
  const { getRecordedTimelines } = useAircraftTimelineStore.getState()
  const saved = [...getRecordedTimelines().values()].map(({ lagTrack: _, drawnWhole: __, ...timeline }) => ({
    ...timeline,
    observations: samplesFrom(timeline.observations, T0 + startS * 1000),
  }))
  return JSON.stringify(saved)
}

function openFile(text: string): void {
  useReplayStore.setState({ playbackMode: 'imported' })
  useAircraftTimelineStore.getState().loadImportedTimelines(JSON.parse(text))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  reset()
})

afterEach(() => {
  useReplayStore.setState({ playbackMode: 'live' })
  vi.useRealTimers()
})

function reset(): void {
  vi.setSystemTime(T0)
  useReplayStore.setState({ playbackMode: 'live' })
  useVatsimStore.setState({ allPilots: [], isPolling: false, lastUpdate: null })
  useAircraftTimelineStore.getState().clear()
}

type Random = () => number

/** Mulberry32: the same numbers for the same seed */
function randomOf(seed: number): Random {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

const between = (random: Random, from: number, to: number) => from + random() * (to - from)
const oneOf = <T>(random: Random, choices: T[]): T => choices[Math.floor(random() * choices.length)]
const toMs = (seconds: number) => Math.round(seconds * 1000) / 1000

/** Silences (s) on both sides of each limit there is */
const SILENCES: [number, number][] = [
  [6, 29],
  [31, 59],
  [60, 290],
  [295, 360],
]

/** The reports of a source: it moves and stands in turn, with a silence after some of these. */
function reportsOf(random: Random, source: 'adsb' | 'vnas', endS: number): StoryEvent[] {
  const reports: StoryEvent[] = []
  let eastM = 0
  let newestAt = Number.NEGATIVE_INFINITY
  let t = between(random, 0, 60)
  while (t < endS) {
    const kts = oneOf(random, [0, 15])
    const everyS = source === 'vnas' ? 1 : kts === 0 ? 5 : 2
    const until = t + between(random, 4, 50)
    for (; t < Math.min(until, endS); t += everyS) {
      const ageS = source === 'vnas' ? 0.08 : between(random, 0, MAX_AGE_S)
      // A source gives a position again only when it has a newer one
      if (t - ageS < newestAt + 0.3) continue
      eastM += Number.isFinite(newestAt) ? kts * MPS_PER_KT * (t - ageS - newestAt) : 0
      newestAt = t - ageS
      reports.push({ t: toMs(t), kind: 'report', source, ageS: toMs(ageS), kts, eastM: Math.round(eastM) })
    }
    if (random() < 0.7) t += between(random, ...oneOf(random, SILENCES))
  }
  return reports
}

/** The oldest a list gets (s): under the age at which live forgets a sample as soon as it has it */
const STUCK_LIST_S = 240

/**
 * VATSIM's list every 15 s, with the callsign or not in turn. In some stories its reports stay those of one moment from
 * some time on, up to STUCK_LIST_S, so that they only list an aircraft that has a newer sample.
 */
function listsOf(random: Random, endS: number): StoryEvent[] {
  const lists: StoryEvent[] = []
  const stuckAt = random() < 0.6 ? between(random, -60, endS / 2) : Number.POSITIVE_INFINITY
  let isListed = random() < 0.7
  for (let t = between(random, 0, LIST_EVERY_S); t < endS; t += LIST_EVERY_S) {
    if (random() < 0.08) isListed = !isListed
    const newAt = t - between(random, 0, MAX_AGE_S)
    const observedAt = t - stuckAt < STUCK_LIST_S ? Math.min(newAt, stuckAt) : newAt
    lists.push({ t: toMs(t), kind: 'list', isListed, ageS: toMs(t - observedAt) })
  }
  return lists
}

function storyOf(seed: number): Story {
  const random = randomOf(seed)
  const endS = 480
  const others = oneOf<AircraftDataSource[]>(random, [['vnas'], ['vnas', 'vatsim'], ['vnas', 'vatsim'], ['vatsim']])
  const events = reportsOf(random, 'adsb', endS)
  if (others.includes('vnas')) events.push(...reportsOf(random, 'vnas', endS))
  if (others.includes('vatsim')) events.push(...listsOf(random, endS))
  for (let drops = Math.floor(random() * 3); drops > 0; drops--) {
    const source = oneOf<AircraftDataSource>(random, ['adsb', ...others])
    events.push({ t: toMs(between(random, 5, endS)), kind: 'drop', source })
  }
  if (random() < 0.25) events.push({ t: toMs(between(random, 5, endS)), kind: 'remove' })
  return { events: events.sort((a, b) => a.t - b.t), endS }
}

/** A story as text: each run of a source's reports as one line. */
function printed({ events }: Story): string {
  const lines: { text: string; key: string; to: number; count: number }[] = []
  for (const event of events) {
    const isReport = event.kind === 'report'
    const key = isReport
      ? `${event.source} ${event.kts} kt`
      : event.kind === 'list'
        ? `list ${event.isListed ? 'names it' : 'without it'}`
        : event.kind === 'drop'
          ? `drop ${event.source}`
          : 'remove'
    const last = lines.findLast((line) => line.key.split(' ')[0] === key.split(' ')[0])
    const age = isReport || event.kind === 'list' ? ` (age ${event.ageS})` : ''
    if (last && last.key === key && event.t - last.to < 20 && event.kind !== 'drop') {
      last.to = event.t
      last.count++
      last.text = `${last.text.split(' .. ')[0]} .. ${event.t}${age} x${last.count}`
    } else lines.push({ text: `${key} at ${event.t}${age}`, key, to: event.t, count: 1 })
  }
  return lines.map(({ text }) => text).join('\n')
}

/**
 * Whether a recording's frame may draw what it does where live's frame of a second drew something else. These alone:
 * - The prune takes an aircraft up to PRUNE_INTERVAL after its end, which a recording may count from the end itself, and
 *   a replay is as far behind now as live was: one of them may still draw for as long what the other no longer does.
 * - A moving aircraft ends in a recording at its last sample, not where live carried it on to until the prune, and one
 *   held at a drop at that: once the moment the recording draws, `displayS`, is past it. Live can have gone over to the
 *   other one for the last PRUNE_INTERVAL.
 */
function isRuledEnd(drawn: Drawn, live: LiveFrame[], t: number, displayS: number): boolean {
  const frame = live[t]
  if (frame.drawn === null) {
    const last = live.findLastIndex((one, i) => i < t && (one.drawn ?? one.lone) !== null)
    if (last < 0 || (live[last].drawn ?? live[last].lone) !== drawn) return false
    return t - last <= Math.max(PRUNE_EVERY_S, last + 1 - live[last].displayS)
  }
  if (drawn !== null) return false
  const isLater = (one: LiveFrame, i: number) => i > t && one.returnedAtS !== frame.returnedAtS
  const turnEnd = live.findIndex((one, i) => isLater(one, i) || (i > t && one.drawn !== frame.drawn))
  const end = live.findIndex((one, i) => isLater(one, i) || (i > t && one.drawn === null))
  if (turnEnd < 0 || end < 0) return false
  const isMoving = frame.isMoving || live[turnEnd - 1].isMoving
  const isPastLastSample = isMoving && live[turnEnd - 1].newestAtS <= displayS
  return end - (isPastLastSample ? turnEnd : t) <= PRUNE_EVERY_S
}

/**
 * Whether a file may lack an aircraft that is back: a report of the return that was observed before the removal is left
 * out when there is a later one, which can be MAX_AGE_S old too and comes up to LIST_EVERY_S later.
 */
function isRuledReturn(drawn: Drawn, { returnedAtS }: LiveFrame, t: number): boolean {
  return drawn === null && returnedAtS > 0 && t - returnedAtS <= MAX_AGE_S + LIST_EVERY_S
}

/**
 * Whether a recording may differ over an aircraft that moves and has a single report. A file without ADS-B samples has it
 * from then on. Live has it only when the frame before drew one of the callsign, also one that was removed since or that a
 * file, by the times of observation, never had.
 */
function isRuledLone(drawn: Drawn, live: LiveFrame, isFile: boolean): boolean {
  if (live.lone === null) return false
  return live.drawn === null ? isFile && drawn === live.lone : drawn === null
}

/**
 * Whether live has only just drawn the aircraft: a VATSIM report inside a vNAS run is not recorded, so a recording has a
 * moving one from the second vNAS sample on, up to a second later.
 */
const isRuledStart = (drawn: Drawn, live: LiveFrame[], t: number) =>
  drawn === null && t > 0 && live[t - 1].drawn === null

const isSame = (drawn: Drawn, live: LiveFrame[], t: number, displayS: number) =>
  live[t].drawn === drawn || isRuledEnd(drawn, live, t, displayS) || isRuledStart(drawn, live, t)

/**
 * Whether a file may have an aircraft before live had it: alone in its presence it is there from when its first position was
 * true, not from its receipt, up to MAX_AGE_S later.
 */
const isRuledFirst = (drawn: Drawn, live: LiveFrame, later: LiveFrame) =>
  (live.drawn === null || later.returnedAtS !== live.returnedAtS) && (later.drawn ?? later.lone) === drawn

/** Whether a recording may draw no aircraft where live's frame of a second drew one, or one the recording may lack. */
const mayLack = (live: LiveFrame[], t: number, displayS: number) =>
  isSame(null, live, t, displayS) || isRuledLone(null, live[t], false)

/**
 * The seconds at which a recording draws another aircraft than live did, as spans. One that is drawn is the one live drew in
 * that second. None may be drawn in a file for up to MAX_AGE_S longer: it plays each sample at the time it was observed, so
 * a moving aircraft ends there earlier by the age of its last.
 */
function differences(shown: Drawn[], live: LiveFrame[], fromS: number, isFile: boolean): string[] {
  const spans: { from: number; to: number; text: string }[] = []
  const ageS = isFile ? MAX_AGE_S : 0
  for (let t = fromS; t < live.length - ageS; t++) {
    // A file is drawn at the moment it is played at
    const displayS = isFile ? t : live[t].displayS
    if (isSame(shown[t], live, t, displayS) || isRuledLone(shown[t], live[t], isFile)) continue
    const shifts = Array.from({ length: ageS + 1 }, (_, shift) => t + shift)
    if (shown[t] === null && shifts.some((at) => mayLack(live, at, displayS))) continue
    if (isFile && isRuledReturn(shown[t], live[t], t)) continue
    if (isFile && mayLack(live, t, displayS) && shifts.some((at) => isRuledFirst(shown[t], live[t], live[at]))) continue
    // Of an aircraft alone two copies stand at a file's start, 1 ms apart: the later one has its end, or is its second report
    if (t === fromS && (live[t].drawn === null || shown[t] === null)) continue
    const text = `${shown[t]} for ${live[t].drawn}`
    const last = spans.at(-1)
    if (last && last.to === t - 1 && last.text === text) last.to = t
    else spans.push({ from: t, to: t, text })
  }
  return spans.map(({ from, to, text }) => `${from} to ${to} s: ${text}`)
}

/** Every way a story's recordings draw another aircraft than live did. */
function faultsOf(story: Story, cuts: number[]): string[] {
  reset()
  const live = playLive(story)
  const files = [0, ...cuts].map((startS) => ({ startS, text: savedText(startS === 0 ? -1000 : startS) }))
  openReplay()
  const faults = differences(playFrom(0, story.endS), live, 0, false).map((text) => `replay: ${text}`)
  for (const { startS, text } of files) {
    openFile(text)
    const name = startS === 0 ? 'file' : `file from ${startS} s`
    const shown = playFrom(startS, story.endS)
    faults.push(...differences(shown, live, startS, true).map((one) => `${name}: ${one}`))
  }
  return faults
}

/** Reports of a source from one second to another, moving east when it has a speed */
function reports(
  source: 'adsb' | 'vnas',
  [fromS, toS, everyS]: [number, number, number],
  kts = 0,
  ageS = source === 'adsb' ? 1 : 0,
): StoryEvent[] {
  return Array.from({ length: Math.floor((toS - fromS) / everyS) + 1 }, (_, i) => ({
    t: fromS + i * everyS + ageS,
    kind: 'report' as const,
    source,
    ageS,
    kts,
    eastM: Math.round(i * everyS * kts * MPS_PER_KT),
  }))
}

/** VATSIM's list naming the callsign every 15 s, with reports of the moment `observedS`, or 2 s old without one */
const lists = (fromS: number, toS: number, observedS?: number): StoryEvent[] =>
  Array.from({ length: Math.floor((toS - fromS) / LIST_EVERY_S) + 1 }, (_, i) => {
    const t = fromS + i * LIST_EVERY_S
    return { t, kind: 'list' as const, isListed: true, ageS: observedS === undefined ? 2 : t - observedS }
  })

const drop = (t: number, source: AircraftDataSource): StoryEvent => ({ t, kind: 'drop', source })

interface Row {
  name: string
  events: StoryEvent[]
  /** What live draws at some seconds */
  live: [t: number, drawn: Drawn][]
  endS: number
  cuts: number[]
}

/** The stopped adsb aircraft whose last report is of 0 s, kept until 300 s */
const STOPPED = reports('adsb', [-1, 0, 1])

const ROWS: Row[] = [
  {
    name: 'a file cut while adsb is held has the listed vnas aircraft again when that is over',
    events: [...STOPPED, ...reports('vnas', [5, 20, 1]), ...lists(6, 400, -60)],
    live: [
      [40, 'other'],
      [200, 'adsb'],
      [299, 'adsb'],
      [310, 'other'],
      [395, 'other'],
    ],
    endS: 400,
    cuts: [30, 200, 290],
  },
  {
    name: 'a moving adsb aircraft that is dropped gives way at the drop',
    events: [
      ...reports('adsb', [0, 48, 2], 15),
      ...reports('vnas', [0, 10, 1]),
      ...lists(6, 120, -60),
      drop(50.5, 'adsb'),
    ],
    live: [
      [45, 'adsb'],
      [50, 'adsb'],
      [51, 'other'],
      [100, 'other'],
    ],
    endS: 120,
    cuts: [20, 49],
  },
  {
    name: 'adsb heard only while vnas reports is there once vnas is silent',
    events: [...reports('vnas', [0, 30, 1]), ...reports('adsb', [10, 25, 5])],
    live: [
      [59, 'other'],
      [61, 'adsb'],
      [320, 'adsb'],
      [340, null],
    ],
    endS: 345,
    cuts: [40, 100],
  },
  {
    name: 'a stopped adsb aircraft that is back with one report from before its removal is there',
    events: [
      ...reports('adsb', [0, 20, 5]),
      { t: 30.5, kind: 'remove' },
      ...reports('adsb', [28, 28, 1], 0, 5),
      ...reports('vnas', [100, 110, 1]),
    ],
    live: [
      [31, null],
      [60, 'adsb'],
      [99, 'adsb'],
      [105, 'other'],
      [150, 'adsb'],
    ],
    endS: 170,
    cuts: [15, 120],
  },
  {
    name: 'a moving vnas aircraft goes on to the end of its turn, not of its samples, when adsb follows',
    events: [...STOPPED, ...reports('vnas', [5, 20, 1], 15), { t: 200.5, kind: 'remove' }],
    live: [
      [45, 'other'],
      [55, 'adsb'],
      [199, 'adsb'],
      [205, null],
    ],
    endS: 215,
    cuts: [30, 100],
  },
  {
    name: 'the vatsim report a vnas drop adds counts from the drop, not from its receipt',
    events: [...STOPPED, ...reports('vnas', [5, 20, 1]), ...lists(6, 70, 10), drop(72.5, 'vnas')],
    live: [
      [60, 'adsb'],
      [71, 'adsb'],
      [80, 'other'],
      [95, 'other'],
      [100, 'adsb'],
      [280, 'adsb'],
    ],
    endS: 290,
    cuts: [55, 73],
  },
  {
    name: 'a vnas drop leaves the adsb samples newer than the vatsim report it adds',
    events: [...reports('adsb', [30, 60, 5]), ...reports('vnas', [40, 62, 1]), ...lists(6, 60, 5), drop(65.5, 'vnas')],
    live: [
      [70, 'other'],
      [85, 'adsb'],
      [350, 'adsb'],
      [375, null],
    ],
    endS: 380,
    cuts: [66, 200],
  },
  {
    name: 'a vatsim aircraft heard every 30 s is not interrupted by an older position',
    events: [
      ...STOPPED,
      { t: 5, kind: 'list', isListed: true, ageS: 8 },
      { t: 35, kind: 'list', isListed: true, ageS: 1 },
      { t: 64.9, kind: 'list', isListed: true, ageS: 8 },
    ],
    live: [
      [34, 'other'],
      [64, 'other'],
      [94, 'other'],
      [96, 'adsb'],
    ],
    endS: 120,
    cuts: [20],
  },
]

describe('an adsb aircraft and another under one callsign', () => {
  it.each(ROWS)('$name', ({ events, live, endS, cuts }) => {
    const frames = playLive({ events, endS })
    expect(live.map(([t]) => [t, frames[t].drawn])).toEqual(live)
    expect(faultsOf({ events, endS }, cuts)).toEqual([])
  })

  it('a diagnostic package has the listed vnas aircraft again once the silence of adsb is over', () => {
    const events = [...STOPPED, ...reports('vnas', [5, 20, 1]), ...lists(6, 340, -60)]
    const live = playLive({ events, endS: 340 })
    // Vite defines the app version at build time
    vi.stubGlobal('APP_VERSION', 'test')
    try {
      openFile(JSON.stringify(exportDiagnostic().timelines))
    } finally {
      vi.unstubAllGlobals()
    }
    // The live timeline forgets samples after 5 minutes, but for those it still draws from
    const shown = playFrom(290, 340)
    expect([shown[295], shown[305], shown[340]]).toEqual([live[295].drawn, live[305].drawn, live[340].drawn])
    expect([shown[295], shown[305]]).toEqual(['adsb', 'other'])
  })

  it('reports held for over 5 minutes during a replay leave the ends of the turns live would have had', () => {
    const events = [
      ...reports('vnas', [0, 5, 1]),
      ...reports('adsb', [0, 40, 2], 15),
      ...reports('adsb', [120, 140, 2], 15),
      ...reports('adsb', [640, 700, 2], 15),
      ...lists(6, 700, -60),
    ].sort((a, b) => a.t - b.t)
    const turnEnds = () =>
      [...useAircraftTimelineStore.getState().getRecordedTimelines().values()][0].observations
        .filter(({ source, sourceEnd }) => source === 'adsb' && sourceEnd)
        .map(({ observedAt, sourceEnd }) => [observedAt - T0, sourceEnd])
    for (const event of events) apply(event)
    const expected = turnEnds()
    reset()
    for (const event of events.filter(({ t }) => t <= 50)) apply(event)
    useReplayStore.setState({ playbackMode: 'replay' })
    for (const event of events.filter(({ t }) => t > 50)) apply(event)
    useReplayStore.setState({ playbackMode: 'live' })
    useAircraftTimelineStore.getState().releaseHeldUpdates()
    expect(expected.length).toBe(2)
    expect(turnEnds()).toEqual(expected)
  })
})

const STORIES = 240
const STORIES_PER_TEST = 20

describe('random stories of one callsign with an adsb aircraft and another', () => {
  const firstSeeds = Array.from({ length: STORIES / STORIES_PER_TEST }, (_, i) => 1 + i * STORIES_PER_TEST)

  it.each(firstSeeds)('every recording draws the aircraft live drew, seeds from %d on', (firstSeed) => {
    const faults: string[] = []
    for (let seed = firstSeed; seed < firstSeed + STORIES_PER_TEST; seed++) {
      const story = storyOf(seed)
      const random = randomOf(-seed)
      const cuts = [0, 0, 0].map(() => Math.round(between(random, 20, story.endS - 20)))
      const found = faultsOf(story, cuts)
      if (found.length > 0) faults.push(`seed ${seed}\n${found.join('\n')}\n${printed(story)}`)
    }
    expect(faults.join('\n\n')).toBe('')
  })
})
