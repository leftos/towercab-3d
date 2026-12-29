// @vitest-environment node
/**
 * A parked vNAS aircraft through a vNAS silence. vNAS sends nothing while it stands still, and after 30 s of that
 * silence the timeline falls back to the mixed VATSIM list. The display delay counts only intervals that carry
 * cadence: two samples of one source, at most 30 s apart, and at most 3 s apart or moved across (2 kt for vNAS, 5 kt for
 * VATSIM). So its next vNAS samples show within the vNAS display delay however it stopped and whether or not VATSIM
 * reports it through the silence (TC3D-373: FDX772, a B77L at rest at 13.58 ft, shown 18 s late after resuming). An
 * aircraft VATSIM shows moving away from its last vNAS spot is drawn from VATSIM at VATSIM's delay.
 */
import { expect, it, vi } from 'vitest'
import {
  CONTACT_HOLD_MAX_ARM_STEP_M,
  DYNAMIC_DELAY_JITTER_BUFFER_MS,
  SOURCE_DISPLAY_DELAYS,
  VNAS_CADENCE_MS,
} from '@/constants/aircraft-timeline'
import type {
  AircraftDataSource,
  AircraftMetadata,
  AircraftObservation,
  DynamicDelayState,
  TimelineInterpolationResult,
} from '@/types/aircraft-timeline'
import type { PilotData } from '@/types/vatsim'
import { knotsToMps } from '@/utils/coordinates'
import { angleDifference } from '@/utils/geoMath'

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const FRAME_MS = 1000 / 60
const CS = 'FDX772'
const METADATA: AircraftMetadata = { cid: 1, aircraftType: 'B77L', transponder: '1200', departure: null, arrival: null }
const FT = 0.3048
const REST_FT = 13.58
const GROUND_M = 10
const LAT = 37.72
const LON = -122.22
const M_PER_DEG_LON = 111320 * Math.cos((LAT * Math.PI) / 180)
const VNAS_RECEIVE_LAG_MS = 80
const VATSIM_RECEIVE_LAG_MS = 500
const VATSIM_PERIOD_S = 15
const PARKED_S = 19
const TAXI_S = 30
const TAXI_KTS = 10
// Metres moved in each 1 s step of a stop the stop test misses: one 0 kt step after a 2.9 kt one
const MISSED_STOP_STEPS_M = [3, 2.5, 1.5, 0]
const RESUMED_AT_REST = 3
// VATSIM shows the aircraft taxiing away from its last vNAS spot from this scenario second, 100 m per report (13 kt)
const TAXI_AWAY_AT_S = 60
const TAXI_AWAY_STEP_M = 100
const TAXI_AWAY_KTS = 13
// The aircraft is drawn from VATSIM at VATSIM's delay from here on, so it lerps between reports
const TAXI_AWAY_CHECK_FROM_S = 120
const TAXI_AWAY_MAX_EXTRAPOLATING_SHARE = 0.1
const MPS_TO_KT = 1 / knotsToMps(1)
// vnasStore's groundspeed: the mean of the last 5 measured steps, seeded from the newest observation after a gap
const AVERAGED_STEPS = 5
const AVERAGE_RESEED_GAP_MS = 5000
// A keyboard stop: the last step before the silence is 4 m (7.8 kt), then 2 m of residual roll when vNAS resumes
const KEYBOARD_STOP_STEP_M = 4
const KEYBOARD_RESUMED_STEPS_M = [2, 0, 0]
// A taxi-queue crawl: 5 steps of 3 m (5.8 kt) and a sudden stop before each pause
const CRAWL_PAUSES_S = [4, 8, 12, 20, 6, 15, 10, 5]
const CRAWL_STEP_M = 3
const CRAWL_STEPS = 5
// Holding short: a 15 kt taxi, a firm stop the stop test misses, the hold, then 5 s of 15 kt taxi
const HOLD_TAXI_KTS = 15
const HOLD_STOP_STEPS_M = [4.5, 3, 1.5, 0]
const HOLD_GO_STEPS = 5
// VATSIM's first report after the stop, taken 6 s or 7 s before it (17-24 m short of the parked spot)
const STALE_VATSIM_FROM_S = 35
const VATSIM_MOVING_KTS = 20
const VATSIM_ONLY_REPORTS = 8
const TAXI_DROPOUT_KTS = 15
const TAXI_DROPOUT_MS = 4000
// A resumed sample shows at the 1150 ms 1 Hz target, plus a 200 ms extrapolation bump while drawn from VATSIM, less
// the 80 ms receive lag (about 1270 ms): under the 1500 ms vNAS source delay, so settling there fails
const RESUMED_MAX_LAG_MS = 1400
// A taxi at 7.7 m/s whose vNAS goes quiet for 60 s: a gap past the 30 s source fallback, moved across
const OUTAGE_TAXI_MPS = 7.7
const OUTAGE_BEFORE_S = 20
const OUTAGE_BACK_S = 80
const ONE_HZ_TARGET_MS = 1000 + DYNAMIC_DELAY_JITTER_BUFFER_MS
// A parked aircraft's still samples at vNAS's irregular 1-3 s gaps (TC3D-398)
const PARKED_GAPS_S = [1, 2, 3, 1, 1, 3, 2, 1, 3, 1]
const PARKED_GAPS_SILENCE_S = 60
const HOLD_SHORT_3_MIN_S = 180
// First seen parked with only VATSIM reports (TC3D-382), then vNAS from this scenario second
const FIRST_SEEN_VNAS_FROM_S = 62
const FIRST_SEEN_VNAS_SAMPLES = 10
// The stop test needs two still steps, so the third vNAS sample is the first that can show a stop
const FIRST_STOPPED_SAMPLE = 2
// The commonest real shape whose display delay settled near 3.2 s: 43 of run 4's 258 parked resumptions had a target
// of 2.9-3.4 s, each after still samples at irregular 1-5 s gaps and a 10-46 s silence, resumed at rest. SMX9750 at
// t 522.2 s (gaps 1, 3, 1, 4, 5 s, then 10 s of silence), delay.jsonl:
// [1793144845782,"SMX9750",3230,3030,[1123,2880,998],200]
const REAL_PARKED_GAPS_S = [1, 3, 1, 4, 5]
const REAL_PARKED_SILENCE_S = 10
// vNAS can repeat a moving aircraft's position: a gap this long counts at its length whether or not it moved
const REPEATED_GAP_S = 3

/** One sample `eastM` metres east of the origin at scenario second `t`; a vNAS one reads the resting height. */
function sample(source: AircraftDataSource, t: number, eastM = 0, groundspeed = 0): AircraftObservation {
  const observedAt = T0 + t * 1000
  return {
    latitude: LAT,
    longitude: LON + eastM / M_PER_DEG_LON,
    altitude: GROUND_M + REST_FT * FT,
    heading: 90,
    groundspeed,
    groundTrack: source === 'vnas' ? 90 : null,
    headingIsTrue: true,
    onGround: true,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt,
    receivedAt: observedAt + (source === 'vnas' ? VNAS_RECEIVE_LAG_MS : VATSIM_RECEIVE_LAG_MS),
    source,
    displayDelay: SOURCE_DISPLAY_DELAYS[source],
    ...(source === 'vnas' ? { heightAboveGround: REST_FT * FT } : {}),
  }
}

function eastOf(s: { longitude: number }): number {
  return (s.longitude - LON) * M_PER_DEG_LON
}

/** PARKED_S seconds of 1 Hz vNAS standing at the origin: a stop the stop test sees. */
function heldStop(): AircraftObservation[] {
  return Array.from({ length: PARKED_S + 1 }, (_, t) => sample('vnas', t))
}

/** A 10 kt taxi east, then a stop the stop test misses. */
function missedStop(): AircraftObservation[] {
  const taxiMps = knotsToMps(TAXI_KTS)
  const samples: AircraftObservation[] = []
  for (let t = 0; t <= TAXI_S; t++) samples.push(sample('vnas', t, taxiMps * t, TAXI_KTS))
  let east = taxiMps * TAXI_S
  MISSED_STOP_STEPS_M.forEach((step, i) => {
    east += step
    samples.push(sample('vnas', TAXI_S + 1 + i, east, step * 1.94))
  })
  return samples
}

interface Frame {
  now: number
  displayTime: number
  displayDelay: number
  isExtrapolating: boolean
  /** Metres east of the origin the aircraft is drawn */
  eastM: number
  /** The drawn heading (degrees) */
  heading: number
  /** The drawn height above ground (m), NaN without one */
  heightM: number
  /** The drawn altitude over the flat ground's (m) */
  altitudeM: number
  /** The drawn ground flag */
  onGround: boolean
  /** The last two heights the drawn height is settled from, without a resting height of its own */
  lastTwoHeights: TimelineInterpolationResult['lastTwoHeights']
  /** The drawn groundspeed (kt), ground track (degrees) and vertical rate (fpm) */
  groundspeed: number
  groundTrack: number | null
  verticalRate: number | null
}

/** Draws the frame at another instant, as a frame of the same loop would. */
type Redraw = (now: number) => Frame | undefined

/** The store a run feeds, for a scenario that moves its delay or prunes its samples between two frames. */
type RunStore = typeof import('@/stores/aircraftTimelineStore')['useAircraftTimelineStore']

/** The VATSIM store of a run, whose pilot list a source drop reads. */
type RunVatsimStore = typeof import('@/stores/vatsimStore')['useVatsimStore']

/** What VATSIM reports every 15 s: nothing, where vNAS last put the aircraft, or the aircraft taxiing away after TAXI_AWAY_AT_S. */
type VatsimTrack = 'none' | 'inPlace' | 'taxiesAway'

interface Scenario {
  stop: () => AircraftObservation[]
  silenceS: number
  vatsim: VatsimTrack
  /** vNAS samples at the parked spot after the silence, 1 Hz */
  resumed: number
}

interface Run {
  frames: Frame[]
  resumedSamples: AircraftObservation[]
}

/** VATSIM's reports for a track, every 15 s from scenario second 3 up to `endMs` after T0. */
function vatsimReports(track: VatsimTrack, stopSamples: AircraftObservation[], endMs: number): AircraftObservation[] {
  if (track === 'none') return []
  const parkedEastM = eastOf(stopSamples[stopSamples.length - 1])
  const reports: AircraftObservation[] = []
  for (let t = 3; t * 1000 <= endMs; t += VATSIM_PERIOD_S) {
    const vnasThen = stopSamples.filter((s) => s.observedAt <= T0 + t * 1000).pop()
    const inPlaceEastM = vnasThen ? eastOf(vnasThen) : parkedEastM
    if (track === 'taxiesAway' && t >= TAXI_AWAY_AT_S) {
      const step = Math.floor((t - TAXI_AWAY_AT_S) / VATSIM_PERIOD_S) + 1
      reports.push(sample('vatsim', t, parkedEastM + TAXI_AWAY_STEP_M * step, TAXI_AWAY_KTS))
    } else {
      reports.push(sample('vatsim', t, inPlaceEastM))
    }
  }
  return reports
}

/**
 * The stop's vNAS samples, `silenceS` seconds of vNAS silence, then `resumed` samples at the parked spot, with VATSIM
 * reporting along its track. Each frame interpolates the timeline, up to 30 s after the last resumed receipt (or after
 * the silence, with none).
 */
async function runParked({ stop, silenceS, vatsim: track, resumed }: Scenario): Promise<Run> {
  const stopSamples = stop()
  const last = stopSamples[stopSamples.length - 1]
  const lastT = (last.observedAt - T0) / 1000
  const resumedSamples = Array.from({ length: resumed }, (_, i) => sample('vnas', lastT + silenceS + i, eastOf(last)))
  const vnas = [...stopSamples, ...resumedSamples]
  // Long enough for a 15 s display delay to reach every resumed sample
  const endMs = (resumed > 0 ? resumedSamples[resumed - 1].receivedAt - T0 : (lastT + silenceS) * 1000) + 30_000
  const vatsim = vatsimReports(track, stopSamples, endMs)
  return { frames: await runFeeds(vnas, vatsim, endMs), resumedSamples }
}

/** The metadata a sample is fed with, when not METADATA */
const metadataFor = new Map<AircraftObservation, AircraftMetadata>()

/** Feeds vNAS (in receive order) and VATSIM's reports as they are received and interpolates each frame up to `endMs`. */
async function runFeeds(
  vnas: AircraftObservation[],
  vatsim: AircraftObservation[],
  endMs: number,
  onFrame?: (frame: Frame, redraw: Redraw, store: RunStore, vatsimStore: RunVatsimStore) => void,
  frameAtMs = (f: number) => f * FRAME_MS,
): Promise<Frame[]> {
  vi.resetModules()
  // vnasStore registers a removal listener at module init; loading it first resolves the store import cycle in the
  // same order the app does.
  await import('@/stores/vnasStore')
  const tl = await import('@/stores/aircraftTimelineStore')
  const store = tl.useAircraftTimelineStore
  const { useVatsimStore } = await import('@/stores/vatsimStore')

  const frames: Frame[] = []
  let nextVnas = 0
  let nextVatsim = 0
  for (let f = 0; frameAtMs(f) <= endMs; f++) {
    const now = T0 + frameAtMs(f)
    while (nextVnas < vnas.length && vnas[nextVnas].receivedAt <= now) {
      const obs = vnas[nextVnas++]
      store.getState().addObservation(CS, obs, metadataFor.get(obs) ?? METADATA)
    }
    const batch = []
    while (nextVatsim < vatsim.length && vatsim[nextVatsim].receivedAt <= now) {
      const observation = vatsim[nextVatsim++]
      batch.push({ callsign: CS, observation, metadata: metadataFor.get(observation) ?? METADATA })
    }
    if (batch.length > 0) store.getState().addObservationBatch(batch)
    const frame = redraw(now)
    if (!frame) continue
    frames.push(frame)
    onFrame?.(frame, redraw, store, useVatsimStore)
  }
  return frames

  function redraw(now: number): Frame | undefined {
    const result = store.getState().getInterpolatedStates(now, null).get(CS)
    if (!result) return undefined
    return {
      now,
      displayTime: result.displayTime,
      displayDelay: result.displayDelay,
      isExtrapolating: result.isExtrapolating,
      eastM: eastOf(result),
      heading: result.heading,
      heightM: result.heightAboveGround ?? Number.NaN,
      altitudeM: result.altitude - GROUND_M,
      onGround: result.onGround,
      lastTwoHeights: result.lastTwoHeights,
      groundspeed: result.groundspeed,
      groundTrack: result.groundTrack,
      verticalRate: result.verticalRate,
    }
  }
}

/**
 * The display-delay state after each sample is added in receive order, VATSIM by batch as the app does. A single vNAS
 * sample keeps the list mixed, so intervals between sources reach the statistics.
 */
async function delayStateAfter(samples: AircraftObservation[], metadata = METADATA): Promise<DynamicDelayState> {
  vi.resetModules()
  await import('@/stores/vnasStore')
  const tl = await import('@/stores/aircraftTimelineStore')
  const store = tl.useAircraftTimelineStore
  for (const s of [...samples].sort((a, b) => a.receivedAt - b.receivedAt)) {
    if (s.source === 'vatsim') store.getState().addObservationBatch([{ callsign: CS, observation: s, metadata }])
    else store.getState().addObservation(CS, s, metadata)
  }
  const state = store.getState().dynamicDelays.get(CS)
  if (!state) throw new Error(`${CS} has no display-delay state`)
  return state
}

/**
 * A 1 Hz vNAS track of per-second steps (m) from `startEastM`, its first sample at scenario second `startS + 1`; each
 * sample reports its own step's speed.
 */
function track(startS: number, startEastM: number, stepsM: number[]): AircraftObservation[] {
  let east = startEastM
  return stepsM.map((step, i) => {
    east += step
    return sample('vnas', startS + i + 1, east, Math.abs(step) * MPS_TO_KT)
  })
}

/**
 * VATSIM every 15 s from scenario second `startS` up to `endS`, where the vNAS track put the aircraft `staleS` seconds
 * before each report (a snapshot taken mid-stop sits short of the parked spot).
 */
function vatsimAlong(vnas: AircraftObservation[], startS: number, endS: number, staleS: number): AircraftObservation[] {
  const reports: AircraftObservation[] = []
  for (let t = startS; t <= endS; t += VATSIM_PERIOD_S) {
    const then = vnas.filter((s) => s.observedAt <= T0 + (t - staleS) * 1000).pop()
    reports.push(sample('vatsim', t, then ? eastOf(then) : 0))
  }
  return reports
}

/** The vNAS samples with vnasStore's groundspeed in place of their own: the mean of the last 5 measured steps. */
function withAveragedGroundspeeds(vnas: AircraftObservation[], vatsim: AircraftObservation[]): AircraftObservation[] {
  const byReceipt = [...vnas, ...vatsim].sort((a, b) => a.receivedAt - b.receivedAt)
  const steps: number[] = []
  const averaged: AircraftObservation[] = []
  let previous: AircraftObservation | null = null
  let newest: AircraftObservation | null = null
  for (const o of byReceipt) {
    if (o.source !== 'vnas') {
      newest = o
      continue
    }
    const gapMs = previous ? o.observedAt - previous.observedAt : Number.POSITIVE_INFINITY
    let groundspeed = newest?.groundspeed ?? 0
    if (previous && gapMs > 0 && gapMs < AVERAGE_RESEED_GAP_MS) {
      steps.push((Math.abs(eastOf(o) - eastOf(previous)) / (gapMs / 1000)) * MPS_TO_KT)
      if (steps.length > AVERAGED_STEPS) steps.shift()
      groundspeed = steps.reduce((a, b) => a + b, 0) / steps.length
    }
    const withSpeed = { ...o, groundspeed }
    averaged.push(withSpeed)
    previous = withSpeed
    newest = withSpeed
  }
  return averaged
}

interface Feeds {
  vnas: AircraftObservation[]
  vatsim: AircraftObservation[]
  /** The vNAS samples after the silence, which must show within the vNAS display delay */
  checked: AircraftObservation[]
}

/** Runs the feeds up to 30 s after the last vNAS receipt. */
async function runChecked(feeds: Feeds): Promise<Run> {
  const endMs = feeds.vnas[feeds.vnas.length - 1].receivedAt - T0 + 30_000
  return { frames: await runFeeds(feeds.vnas, feeds.vatsim, endMs), resumedSamples: feeds.checked }
}

/**
 * The missed stop with vnasStore's averaged groundspeeds, whose 5-step mean lags the stop, then `silenceS` of silence
 * and 3 samples at rest.
 */
function averagedMissedStop(silenceS: number, withVatsim: boolean): Feeds {
  const stop = missedStop()
  const last = stop[stop.length - 1]
  const resumed = track((last.observedAt - T0) / 1000 + silenceS - 1, eastOf(last), [0, 0, 0])
  const raw = [...stop, ...resumed]
  const lastS = (resumed[resumed.length - 1].observedAt - T0) / 1000
  const vatsim = withVatsim ? vatsimAlong(raw, 3, lastS + 30, 0) : []
  const vnas = withAveragedGroundspeeds(raw, vatsim)
  return { vnas, vatsim, checked: vnas.slice(-resumed.length) }
}

/** A 10 kt taxi whose last step is 4 m, `silenceS` of silence, then 2 m of residual roll and rest. */
function keyboardStop(silenceS: number): Feeds {
  const taxiMps = knotsToMps(TAXI_KTS)
  const taxi = Array.from({ length: TAXI_S + 1 }, (_, t) => sample('vnas', t, taxiMps * t, TAXI_KTS))
  const stop = track(TAXI_S, taxiMps * TAXI_S, [KEYBOARD_STOP_STEP_M])
  const resumed = track(TAXI_S + silenceS, eastOf(stop[0]), KEYBOARD_RESUMED_STEPS_M)
  return { vnas: [...taxi, ...stop, ...resumed], vatsim: [], checked: resumed }
}

/** A taxi-queue crawl: per burst 5 steps of 3 m, then a sudden stop and a 4-20 s pause. */
function suddenStopCrawl(withVatsim: boolean): Feeds {
  const vnas: AircraftObservation[] = [sample('vnas', 0)]
  let fromPause = 0
  for (const [k, pause] of CRAWL_PAUSES_S.entries()) {
    const last = vnas[vnas.length - 1]
    const startS = (last.observedAt - T0) / 1000 + (k === 0 ? 0 : pause - 1)
    if (k === 1) fromPause = vnas.length
    vnas.push(...track(startS, eastOf(last), Array(CRAWL_STEPS).fill(CRAWL_STEP_M)))
  }
  const lastS = (vnas[vnas.length - 1].observedAt - T0) / 1000
  return { vnas, vatsim: withVatsim ? vatsimAlong(vnas, 3, lastS, 0) : [], checked: vnas.slice(fromPause) }
}

/**
 * A 15 kt taxi, a firm stop the stop test misses, a hold of `holdS`, then 5 s of 15 kt taxi; VATSIM every 15 s from
 * `vatsimFromS`, `staleS` behind the vNAS track.
 */
function holdShort(holdS: number, vatsimFromS: number, staleS: number): Feeds {
  const taxiMps = knotsToMps(HOLD_TAXI_KTS)
  const taxi = track(-1, 0, Array(TAXI_S + 1).fill(taxiMps))
  const stop = track(TAXI_S, eastOf(taxi[taxi.length - 1]), HOLD_STOP_STEPS_M)
  const last = stop[stop.length - 1]
  const go = track((last.observedAt - T0) / 1000 + holdS - 1, eastOf(last), Array(HOLD_GO_STEPS).fill(taxiMps))
  const vnas = [...taxi, ...stop, ...go]
  const lastS = (go[go.length - 1].observedAt - T0) / 1000
  return { vnas, vatsim: vatsimAlong(vnas, vatsimFromS, lastS + 30, staleS), checked: go }
}

/**
 * A held stop, still samples at `gapsS` (s) apart, `silenceS` of silence, then 3 samples at rest; no VATSIM. The
 * resumed samples are checked.
 */
function parkedGaps(gapsS: number[], silenceS: number): Feeds {
  const parked = heldStop()
  let t = (parked[parked.length - 1].observedAt - T0) / 1000
  const still = gapsS.map((gap) => {
    t += gap
    return sample('vnas', t)
  })
  const resumed = Array.from({ length: RESUMED_AT_REST }, (_, i) => sample('vnas', t + silenceS + i))
  return { vnas: [...parked, ...still, ...resumed], vatsim: [], checked: resumed }
}

/**
 * First seen parked with only VATSIM reports every 15 s, then 1 Hz vNAS at the same spot from FIRST_SEEN_VNAS_FROM_S;
 * VATSIM reports throughout. The vNAS samples from the first that can show a stop are checked.
 */
function firstSeenParked(): Feeds {
  const vnas = Array.from({ length: FIRST_SEEN_VNAS_SAMPLES }, (_, i) => sample('vnas', FIRST_SEEN_VNAS_FROM_S + i))
  const lastS = FIRST_SEEN_VNAS_FROM_S + FIRST_SEEN_VNAS_SAMPLES - 1
  const vatsim = Array.from({ length: Math.floor(lastS / VATSIM_PERIOD_S) + 1 }, (_, i) =>
    sample('vatsim', i * VATSIM_PERIOD_S),
  )
  return { vnas, vatsim, checked: vnas.slice(FIRST_STOPPED_SAMPLE) }
}

/** Milliseconds from a sample's receipt to the first frame whose displayed instant reaches it. */
function receiptToDisplayMs(frames: Frame[], s: AircraftObservation): number {
  const shown = frames.find((f) => f.displayTime >= s.observedAt)
  if (!shown) throw new Error(`sample observed at +${s.observedAt - T0} ms was never displayed`)
  return shown.now - s.receivedAt
}

function expectResumedWithinVnasDelay(run: Run): void {
  expect(run.resumedSamples.length, 'resumed samples').toBeGreaterThan(0)
  for (const s of run.resumedSamples) {
    const lag = receiptToDisplayMs(run.frames, s)
    expect(lag, `sample at +${(s.observedAt - T0) / 1000} s shown ${lag.toFixed(0)} ms after receipt`).toBeLessThanOrEqual(
      RESUMED_MAX_LAG_MS,
    )
  }
}

/** Once the display delay first reaches the resumed-sample limit, it never rises over it again. */
function expectDelaySettledWithinLimit(run: Run): void {
  const settled = run.frames.findIndex((f) => f.displayDelay <= RESUMED_MAX_LAG_MS)
  expect(settled, 'first frame within the limit').toBeGreaterThanOrEqual(0)
  const worst = run.frames.slice(settled).reduce((w, f) => (f.displayDelay > w.displayDelay ? f : w))
  expect(worst.displayDelay, `display delay at +${((worst.now - T0) / 1000).toFixed(2)} s`).toBeLessThanOrEqual(
    RESUMED_MAX_LAG_MS,
  )
}

// The scenarios run at the top level, where collection has no timeout (tests/setup/hookBudget.ts).
const vatsimLongSilence = await runParked({ stop: heldStop, silenceS: 150, vatsim: 'inPlace', resumed: RESUMED_AT_REST })
const missedStopNoVatsim = await runParked({ stop: missedStop, silenceS: 150, vatsim: 'none', resumed: RESUMED_AT_REST })
const missedStopVatsim = await runParked({ stop: missedStop, silenceS: 150, vatsim: 'inPlace', resumed: RESUMED_AT_REST })
const missedStopShortSilence = await runParked({ stop: missedStop, silenceS: 20, vatsim: 'none', resumed: RESUMED_AT_REST })
const taxiesAwayOnVatsim = await runParked({ stop: heldStop, silenceS: 180, vatsim: 'taxiesAway', resumed: 0 })
const vatsimShortSilence = await runParked({ stop: heldStop, silenceS: 25, vatsim: 'inPlace', resumed: RESUMED_AT_REST })
const noVatsimLongSilence = await runParked({ stop: heldStop, silenceS: 150, vatsim: 'none', resumed: RESUMED_AT_REST })
const averagedMissedStopVatsim = await runChecked(averagedMissedStop(150, true))
const averagedMissedStopShortSilence = await runChecked(averagedMissedStop(20, false))
const keyboardStopShortSilence = await runChecked(keyboardStop(20))
const keyboardStopLongSilence = await runChecked(keyboardStop(150))
const crawlVatsim = await runChecked(suddenStopCrawl(true))
const crawlNoVatsim = await runChecked(suddenStopCrawl(false))
const holdShort25 = await runChecked(holdShort(25, 3, 0))
const holdShort60 = await runChecked(holdShort(60, 3, 0))
const holdShort120 = await runChecked(holdShort(120, 3, 0))
const holdShortStaleVatsim6 = await runChecked(holdShort(120, STALE_VATSIM_FROM_S, 6))
const holdShortStaleVatsim7 = await runChecked(holdShort(120, STALE_VATSIM_FROM_S, 7))
const parkedIrregular = await runChecked(parkedGaps(PARKED_GAPS_S, PARKED_GAPS_SILENCE_S))
const holdShort3Min = await runChecked(holdShort(HOLD_SHORT_3_MIN_S, 3, 0))
const firstSeenParkedOnVatsim = await runChecked(firstSeenParked())
const realParkedShape = await runChecked(parkedGaps(REAL_PARKED_GAPS_S, REAL_PARKED_SILENCE_S))
// A 10 kt taxi VATSIM reported first, taken over by 1 Hz vNAS at TAKEOVER_S; its delay, falling from VATSIM's at the
// 100 ms/s limit, is still about 10 s when it stops at STOP_S, then stands still to STOPPED_UNTIL_S (TC3D-398)
const TAKEOVER_S = 60
const STOP_S = 111
const STOPPED_UNTIL_S = 130
// A frame's step may exceed one frame of taxi speed by this much: the delay falling at 100 ms/s plays it at 1.1x
const TAKEOVER_STEP_MARGIN = 1.5
// A one-frame fall of the delay over this is a snap, not the rate limit
const SNAP_MIN_MS = 100
const takeoverMps = knotsToMps(TAXI_KTS)
const takeoverVnas = [
  ...Array.from({ length: STOP_S - TAKEOVER_S + 1 }, (_, i) => {
    const t = TAKEOVER_S + i
    return sample('vnas', t, takeoverMps * t, TAXI_KTS)
  }),
  ...Array.from({ length: STOPPED_UNTIL_S - STOP_S }, (_, i) => sample('vnas', STOP_S + 1 + i, takeoverMps * STOP_S)),
]
const takeoverVatsim = Array.from({ length: Math.floor(STOPPED_UNTIL_S / VATSIM_PERIOD_S) + 1 }, (_, i) => {
  const t = i * VATSIM_PERIOD_S
  return sample('vatsim', t, takeoverMps * Math.min(t, STOP_S), t < STOP_S ? TAXI_KTS : 0)
})
const takeoverStop = takeoverVnas[STOP_S - TAKEOVER_S]
const takenOverTaxi = await runFeeds(takeoverVnas, takeoverVatsim, takeoverStop.receivedAt - T0 + 30_000)
// A 10 kt taxi whose vNAS repeats the last position after a 3 s gap: a moving aircraft, not a stop
const repeatTaxiMps = knotsToMps(TAXI_KTS)
const repeatedOnTaxi = await delayStateAfter([
  ...Array.from({ length: TAXI_S + 1 }, (_, t) => sample('vnas', t, repeatTaxiMps * t, TAXI_KTS)),
  sample('vnas', TAXI_S + REPEATED_GAP_S, repeatTaxiMps * TAXI_S, TAXI_KTS),
])
// The same gap for a B738 that stood still first, so its resting height is known and the repeated sample is on the ground
const B738: AircraftMetadata = { ...METADATA, aircraftType: 'B738' }
const RESTED_S = 5
const restedTaxiEndM = repeatTaxiMps * TAXI_S
const restedThenRepeated = [
  ...Array.from({ length: RESTED_S }, (_, t) => sample('vnas', t)),
  ...Array.from({ length: TAXI_S + 1 }, (_, t) => sample('vnas', RESTED_S + t, repeatTaxiMps * t, TAXI_KTS)),
  sample('vnas', RESTED_S + TAXI_S + REPEATED_GAP_S, restedTaxiEndM, TAXI_KTS),
]
const movesOn = sample('vnas', RESTED_S + TAXI_S + REPEATED_GAP_S + 1, restedTaxiEndM + repeatTaxiMps, TAXI_KTS)
const restedOnRepeat = await delayStateAfter(restedThenRepeated, B738)
const restedMovesOn = await delayStateAfter([...restedThenRepeated, movesOn], B738)
// Moving samples, so only the change of source and the 30 s bound leave their intervals out
const vatsimToVnas = [sample('vatsim', 0, 0, 20), sample('vatsim', 15, 150, 20), sample('vnas', 50, 500, 20)]
const vatsimToVnasIntervals = (await delayStateAfter(vatsimToVnas)).intervalHistory
const vnasToVatsim = [sample('vatsim', 0, 0, 20), sample('vnas', 5, 50, 20), sample('vatsim', 40, 400, 20)]
const vnasToVatsimIntervals = (await delayStateAfter(vnasToVatsim)).intervalHistory
const vatsimMovingMps = knotsToMps(VATSIM_MOVING_KTS)
const vatsimOnlyMoving = await delayStateAfter(
  Array.from({ length: VATSIM_ONLY_REPORTS }, (_, i) => {
    const t = i * VATSIM_PERIOD_S
    return sample('vatsim', t, vatsimMovingMps * t, VATSIM_MOVING_KTS)
  }),
)
const dropoutMps = knotsToMps(TAXI_DROPOUT_KTS)
const dropoutAfterS = 20
const beforeDropoutS = Array.from({ length: dropoutAfterS + 1 }, (_, t) => t)
const afterDropoutS = [0, 1, 2, 3].map((i) => dropoutAfterS + TAXI_DROPOUT_MS / 1000 + i)
const taxiDropout = await delayStateAfter(
  [...beforeDropoutS, ...afterDropoutS].map((t) => sample('vnas', t, dropoutMps * t, TAXI_DROPOUT_KTS)),
)
const outageSeconds = [
  ...Array.from({ length: OUTAGE_BEFORE_S + 1 }, (_, t) => t),
  ...[0, 1, 2].map((i) => OUTAGE_BACK_S + i),
]
const movingOutage = await delayStateAfter(
  outageSeconds.map((t) => sample('vnas', t, OUTAGE_TAXI_MPS * t, OUTAGE_TAXI_MPS * MPS_TO_KT)),
)
const outageGapMs = (OUTAGE_BACK_S - OUTAGE_BEFORE_S) * 1000
const mixedMps = knotsToMps(TAXI_DROPOUT_KTS)
const mixedFeed: [AircraftDataSource, number][] = [
  ['vatsim', 0],
  ['vnas', 5],
  ['vatsim', 20],
]
const mixedMoving = await delayStateAfter(
  mixedFeed.map(([source, t]) => sample(source, t, mixedMps * t, TAXI_DROPOUT_KTS)),
)

it('a parked vNAS aircraft that VATSIM reports shows its first vNAS samples after 150 s of silence within the vNAS display delay (TC3D-373)', () => {
  expectResumedWithinVnasDelay(vatsimLongSilence)
})

it('a parked vNAS aircraft whose stop the stop test misses keeps its display delay within the vNAS one after 150 s of silence (TC3D-373)', () => {
  const resumedAt = missedStopNoVatsim.resumedSamples[0].receivedAt
  const after = missedStopNoVatsim.frames.filter((f) => f.now >= resumedAt)
  expect(after.length, 'frames after vNAS resumes').toBeGreaterThan(60)
  const worst = after.reduce((w, f) => (f.displayDelay > w.displayDelay ? f : w))
  expect(worst.displayDelay, `display delay at +${((worst.now - T0) / 1000).toFixed(2)} s`).toBeLessThanOrEqual(SOURCE_DISPLAY_DELAYS.vnas)
  expectResumedWithinVnasDelay(missedStopNoVatsim)
})

it('missed stop with VATSIM in place: first vNAS samples after 150 s within the vNAS delay (TC3D-373)', () => {
  expectResumedWithinVnasDelay(missedStopVatsim)
})

it('missed stop: first vNAS samples after a 20 s silence within the vNAS delay (TC3D-373)', () => {
  expectResumedWithinVnasDelay(missedStopShortSilence)
})

it('a stopped vNAS aircraft that VATSIM then shows taxiing away is drawn between VATSIM reports, not extrapolated (TC3D-373)', () => {
  const checked = taxiesAwayOnVatsim.frames.filter((f) => f.now >= T0 + TAXI_AWAY_CHECK_FROM_S * 1000)
  expect(checked.length, `frames from +${TAXI_AWAY_CHECK_FROM_S} s`).toBeGreaterThan(60)
  const extrapolating = checked.filter((f) => f.isExtrapolating).length
  expect(extrapolating, `frames extrapolating of ${checked.length}`).toBeLessThan(checked.length * TAXI_AWAY_MAX_EXTRAPOLATING_SHARE)
})

it('a parked vNAS aircraft that VATSIM reports shows its first vNAS samples after a 25 s silence within the vNAS display delay', () => {
  expectResumedWithinVnasDelay(vatsimShortSilence)
})

it('a parked vNAS aircraft with no VATSIM shows its first vNAS samples after 150 s of silence within the vNAS display delay', () => {
  expectResumedWithinVnasDelay(noVatsimLongSilence)
})

it('an interval over 30 s from a VATSIM report to a vNAS sample does not count toward the display delay', () => {
  expect(vatsimToVnasIntervals, 'intervals kept in the statistics').not.toContain(
    vatsimToVnas[2].receivedAt - vatsimToVnas[1].receivedAt,
  )
})

it('an interval over 30 s from a vNAS sample to a VATSIM report does not count toward the display delay', () => {
  expect(vnasToVatsimIntervals, 'intervals kept in the statistics').not.toContain(
    vnasToVatsim[2].receivedAt - vnasToVatsim[1].receivedAt,
  )
})

it('missed stop, averaged groundspeeds, VATSIM in place: first vNAS samples after 150 s within the vNAS delay (TC3D-373)', () => {
  expectResumedWithinVnasDelay(averagedMissedStopVatsim)
})

it('missed stop, averaged groundspeeds: first vNAS samples after a 20 s silence within the vNAS delay (TC3D-373)', () => {
  expectResumedWithinVnasDelay(averagedMissedStopShortSilence)
})

it('a keyboard stop (last step 4 m) shows its first vNAS samples after a 20 s silence within the vNAS display delay (TC3D-373)', () => {
  expectResumedWithinVnasDelay(keyboardStopShortSilence)
})

it('a keyboard stop (last step 4 m) shows its first vNAS samples after 150 s of silence within the vNAS display delay (TC3D-373)', () => {
  expectResumedWithinVnasDelay(keyboardStopLongSilence)
})

it('crawl at 3 m steps, sudden stops, VATSIM: every vNAS sample after a pause within the vNAS delay (TC3D-373)', () => {
  expectResumedWithinVnasDelay(crawlVatsim)
})

it('crawl at 3 m steps, sudden stops: every vNAS sample after a pause within the vNAS delay (TC3D-373)', () => {
  expectResumedWithinVnasDelay(crawlNoVatsim)
})

it('an aircraft holding short for 25 s after a firm stop, with VATSIM, shows its taxi on within the vNAS display delay (TC3D-373)', () => {
  expectResumedWithinVnasDelay(holdShort25)
})

it('an aircraft holding short for 60 s after a firm stop, with VATSIM, shows its taxi on within the vNAS display delay (TC3D-373)', () => {
  expectResumedWithinVnasDelay(holdShort60)
})

it('an aircraft holding short for 120 s after a firm stop, with VATSIM, shows its taxi on within the vNAS display delay (TC3D-373)', () => {
  expectResumedWithinVnasDelay(holdShort120)
})

it('a VATSIM report taken 6 s before the stop, 17 m short, does not raise the delay of the vNAS burst after a 120 s hold (TC3D-373)', () => {
  expectResumedWithinVnasDelay(holdShortStaleVatsim6)
})

it('a VATSIM report taken 7 s before the stop, 24 m short, does not raise the delay of the vNAS burst after a 120 s hold (TC3D-373)', () => {
  expectResumedWithinVnasDelay(holdShortStaleVatsim7)
})

it('a parked aircraft with still samples 1-3 s apart keeps its display delay within 1.4 s and shows its samples after 60 s of silence within it (TC3D-398)', () => {
  expectDelaySettledWithinLimit(parkedIrregular)
  expectResumedWithinVnasDelay(parkedIrregular)
})

it('an aircraft holding short for 3 min, with VATSIM every 15 s, shows its taxi on within the vNAS display delay (TC3D-398 B3)', () => {
  expectResumedWithinVnasDelay(holdShort3Min)
})

it('an aircraft first seen parked on VATSIM alone shows its vNAS samples within the vNAS display delay once they show a stop (TC3D-382)', () => {
  expectResumedWithinVnasDelay(firstSeenParkedOnVatsim)
})

it("run 4's commonest parked shape that settled near 3.2 s (SMX9750) keeps its delay within 1.4 s and shows its resumed samples within it (TC3D-398)", () => {
  expectDelaySettledWithinLimit(realParkedShape)
  expectResumedWithinVnasDelay(realParkedShape)
})

it('a taxiing aircraft whose vNAS repeats a position after a 3 s gap counts that gap at its length (TC3D-398)', () => {
  const gapMs = REPEATED_GAP_S * 1000
  expect(repeatedOnTaxi.intervalHistory, 'intervals kept in the statistics').toContain(gapMs)
  expect(repeatedOnTaxi.targetDelayMs, 'target display delay').toBe(gapMs + DYNAMIC_DELAY_JITTER_BUFFER_MS)
})

it('a taxiing B738 with a known resting height is stopped while its newest sample repeats after 3 s; the gap counts once it moves on', () => {
  expect(restedOnRepeat.targetDelayMs, 'target display delay on the repeated sample').toBe(ONE_HZ_TARGET_MS)
  expect(restedMovesOn.targetDelayMs, 'target display delay on the next moving sample').toBe(
    REPEATED_GAP_S * 1000 + DYNAMIC_DELAY_JITTER_BUFFER_MS,
  )
})

it('a taxi taken over from VATSIM (delay ~10 s) that stops never jumps forward; the snap waits until the drawn instant reaches the stop sample (TC3D-398)', () => {
  const fromStop = takenOverTaxi.filter((f) => f.now >= takeoverStop.receivedAt)
  expect(fromStop[0]?.displayDelay, 'display delay when the stop sample arrives').toBeGreaterThan(9000)
  const frameOfTaxiM = takeoverMps * (FRAME_MS / 1000)
  const steps = fromStop.slice(1).map((f, i) => ({ f, stepM: Math.abs(f.eastM - fromStop[i].eastM) }))
  const worst = steps.reduce((w, s) => (s.stepM > w.stepM ? s : w))
  expect(
    worst.stepM,
    `step at +${((worst.f.now - T0) / 1000).toFixed(2)} s (one frame of taxi ${frameOfTaxiM.toFixed(3)} m)`,
  ).toBeLessThanOrEqual(frameOfTaxiM * TAKEOVER_STEP_MARGIN)
  const snaps = fromStop.slice(1).filter((f, i) => fromStop[i].displayDelay - f.displayDelay > SNAP_MIN_MS)
  expect(snaps.length, 'snaps of the delay').toBeGreaterThan(0)
  const early = snaps.filter((f) => f.displayTime < takeoverStop.observedAt)
  expect(early.length, 'snaps before the drawn instant reaches the stop sample').toBe(0)
})

it('a VATSIM-only aircraft moving at 20 kt keeps its display delay at its 15 s cadence', () => {
  expect(vatsimOnlyMoving.targetDelayMs, 'target display delay').toBe(VATSIM_PERIOD_S * 1000 + DYNAMIC_DELAY_JITTER_BUFFER_MS)
})

it('a 60 s vNAS outage while taxiing at 7.7 m/s does not count toward the display delay once vNAS returns', () => {
  expect(movingOutage.intervalHistory, 'intervals kept in the statistics').not.toContain(outageGapMs)
  expect(movingOutage.targetDelayMs, 'target display delay').toBe(ONE_HZ_TARGET_MS)
})

it('moving reports that alternate VATSIM, vNAS, VATSIM leave no interval in the statistics', () => {
  expect(mixedMoving.intervalHistory, 'intervals kept in the statistics').toEqual([])
})

it('a 4 s vNAS dropout while taxiing at 15 kt counts toward the display delay', () => {
  expect(taxiDropout.intervalHistory, 'intervals kept in the statistics').toContain(TAXI_DROPOUT_MS)
  expect(taxiDropout.targetDelayMs, 'target display delay').toBe(TAXI_DROPOUT_MS + DYNAMIC_DELAY_JITTER_BUFFER_MS)
})

// A parked aircraft's next vNAS sample after a 60 s silence VATSIM reports in place: 30 m east, its heading 30° off
const RAMP_SILENCE_S = 60
const RAMP_STEP_M = 30
const RAMP_HEADING = 120
const RAMP_MID_TOLERANCE_M = 0.75
const RAMP_HEADING_TOLERANCE_DEG = 2
const RAMP_HEIGHT_TOLERANCE = 0.05
const HELD_TOLERANCE_M = 0.01
// The resumed sample reads FDX772's first burst height; the stopped one a lagging averaged groundspeed and a stale
// track opposite its heading
const RAMP_BURST_FT = 24.5
const RAMP_BURST = { altitude: GROUND_M + RAMP_BURST_FT * FT, heightAboveGround: RAMP_BURST_FT * FT, heading: RAMP_HEADING }
const STOPPED_LAGGING_KTS = 2
const STOPPED_STALE_TRACK = 270
// VATSIM shows the parked aircraft moving away past the contact hold's arm step (600 m by t = 138 s), then vNAS
// resumes here, farther on
const MOVED_RESUME_S = 140
const MOVED_RESUME_EAST_M = 700
// VATSIM shows the parked aircraft moving 50 m during a silence over 30 s, then vNAS resumes farther on
const SHORT_MOVE_M = 50
const SHORT_MOVE_AT_S = 48
const SHORT_MOVE_RESUME_S = 80
const SHORT_MOVE_RESUME_EAST_M = 80
// A step back to a display time before the ramp's start
const STEP_BELOW_MS = 1000
// vNAS names another type for the parked aircraft (a simulator swap) this long after the resumed sample is received,
// before the ramp starts: its own resting height is forgotten
const TYPE_CHANGE_AFTER_RESUMED_MS = 70
const SWAPPED_TYPE = 'B772'
// A stopped sample and a moving one 1500 ms later: held over the first 500 ms, then ramped over the last cadence
const LONG_BOUNDARY_MS = 1500
// Display time steps back this far from a frame 3/4 into the last cadence
const STEP_BACK_FROM_MS = VNAS_CADENCE_MS / 4
const STEP_BACK_MS = 300
// A stopped sample and a moving one a cadence later, 10 m apart
const BOUNDARY_STEP_M = 10
const BOUNDARY_TOLERANCE = 0.01

/**
 * The parked stop and its next sample after RAMP_SILENCE_S, 30 m east at RAMP_BURST_FT, with VATSIM in place through the
 * silence.
 */
function rampFeeds(): { vnas: AircraftObservation[]; vatsim: AircraftObservation[]; next: AircraftObservation; endMs: number } {
  const stop = heldStop()
  const lastT = (stop[stop.length - 1].observedAt - T0) / 1000
  stop[stop.length - 1] = { ...stop[stop.length - 1], groundspeed: STOPPED_LAGGING_KTS, groundTrack: STOPPED_STALE_TRACK }
  const next = { ...sample('vnas', lastT + RAMP_SILENCE_S, RAMP_STEP_M), ...RAMP_BURST }
  const endMs = next.receivedAt - T0 + 30_000
  return { vnas: [...stop, next], vatsim: vatsimReports('inPlace', stop, endMs), next, endMs }
}

/** A drawn value (east metres by default) at display time `displayTime`, lerped between the two frames around it. */
function eastAtDisplayTime(frames: Frame[], displayTime: number, key: 'eastM' | 'heading' | 'heightM' = 'eastM'): number {
  const i = frames.findIndex((f) => f.displayTime >= displayTime)
  if (i <= 0) throw new Error(`no frames around display time +${displayTime - T0} ms`)
  const [a, b] = [frames[i - 1], frames[i]]
  const span = b.displayTime - a.displayTime
  return span > 0 ? a[key] + ((b[key] - a[key]) * (displayTime - a.displayTime)) / span : b[key]
}

const ramp = rampFeeds()
const parkedRamp = await runFeeds(ramp.vnas, ramp.vatsim, ramp.endMs)
const movedStop = heldStop()
const movedResumed = [0, 1, 2].map((i) => sample('vnas', MOVED_RESUME_S + i, MOVED_RESUME_EAST_M))
const movedEndMs = movedResumed[2].receivedAt - T0 + 30_000
const movedVatsim = vatsimReports('taxiesAway', movedStop, movedEndMs)
const movedOnVatsim = await runFeeds([...movedStop, ...movedResumed], movedVatsim, movedEndMs)
const shortMoveResumed = [0, 1, 2].map((i) => sample('vnas', SHORT_MOVE_RESUME_S + i, SHORT_MOVE_RESUME_EAST_M))
const shortMoveEndMs = shortMoveResumed[2].receivedAt - T0 + 30_000
const shortMoveVatsim = Array.from({ length: Math.floor(shortMoveEndMs / 1000 / VATSIM_PERIOD_S) + 1 }, (_, i) => {
  const t = 3 + i * VATSIM_PERIOD_S
  return sample('vatsim', t, t >= SHORT_MOVE_AT_S ? SHORT_MOVE_M : 0)
})
const shortMoveOnVatsim = await runFeeds([...heldStop(), ...shortMoveResumed], shortMoveVatsim, shortMoveEndMs)
let steppedBack: Frame | undefined
let steppedBelow: Frame | undefined
const forwardBeforeStep: Frame[] = []
await runFeeds(ramp.vnas, ramp.vatsim, ramp.endMs, (frame, redraw) => {
  if (steppedBack) return
  forwardBeforeStep.push(frame)
  if (frame.displayTime < ramp.next.observedAt - STEP_BACK_FROM_MS) return
  steppedBack = redraw(frame.now - STEP_BACK_MS)
  steppedBelow = redraw(frame.now - STEP_BELOW_MS)
})
const boundaryVnas = [...heldStop(), ...[1, 2, 3].map((i) => sample('vnas', PARKED_S + i, BOUNDARY_STEP_M * i, 19.4))]
const boundary = await runFeeds(boundaryVnas, [], boundaryVnas[boundaryVnas.length - 1].receivedAt - T0 + 5000)
// A repeat of the resumed sample naming the new type: too close to the resumed one to be stored, its type is taken
const typeChange = { ...ramp.next, receivedAt: ramp.next.receivedAt + TYPE_CHANGE_AFTER_RESUMED_MS }
metadataFor.set(typeChange, { ...METADATA, aircraftType: SWAPPED_TYPE })
const typeChangeInHold = await runFeeds([...ramp.vnas, typeChange], ramp.vatsim, ramp.endMs)
const longBoundaryVnas = [
  ...heldStop(),
  ...[1, 2, 3].map((i) => sample('vnas', PARKED_S + (LONG_BOUNDARY_MS / 1000) * i, BOUNDARY_STEP_M * i, 19.4)),
]
const longBoundary = await runFeeds(longBoundaryVnas, [], longBoundaryVnas[longBoundaryVnas.length - 1].receivedAt - T0 + 5000)

// The resumed sample received this late: inside its own ramp, and with less than a frame of it left
const LATE_MS = 650
const LATEST_MS = 1210
const EASE_TURN_DEG_PER_S = 12
const EASE_CLIMB_MPS = (4000 * FT) / 60
const EASE_MIN_MS = 1000
const EASE_MAX_DISTANCE_M = 150
const EASE_RUN_AFTER_MS = 20_000
const STILL_RECEIVED_APART_MS = 110

/** The resumed sample's own values in a late run; east in metres, height in feet above ground. */
interface LateSample {
  lateMs?: number
  heading?: number
  heightFt?: number
  eastM?: number
  /** More samples at the same spot, observed this long after the resumed one and received one after another */
  stillAfterMs?: number[]
  /** One more sample, observed and received this long after the resumed one, at another heading */
  turnsOn?: { afterMs: number; receivedAfterMs: number; heading: number }
  /** VATSIM's reports; none by default */
  vatsim?: AircraftObservation[]
  /** How long the run goes on after the resumed sample is received */
  runAfterMs?: number
}

interface LateRun {
  next: AircraftObservation
  /** The last frame before the resumed sample was received */
  before: Frame
  /** The frames from the first one that draws the resumed sample on */
  eased: Frame[]
}

/**
 * The parked stop and its next sample as `rampFeeds` has them, that sample received late. With VATSIM silent the last
 * frame before it drew the aircraft parked at its stopped sample; else from VATSIM's newest report.
 */
async function runLate(
  sampled: LateSample,
  onEased?: (elapsedMs: number, frame: Frame, redraw: Redraw, store: RunStore) => void,
): Promise<LateRun> {
  const { lateMs = LATE_MS, heading = RAMP_HEADING, heightFt = RAMP_BURST_FT, eastM = RAMP_STEP_M } = sampled
  const { stillAfterMs = [], turnsOn, vatsim = [], runAfterMs = EASE_RUN_AFTER_MS } = sampled
  const feeds = rampFeeds()
  const next: AircraftObservation = {
    ...feeds.next,
    longitude: LON + eastM / M_PER_DEG_LON,
    altitude: GROUND_M + heightFt * FT,
    heightAboveGround: heightFt * FT,
    heading,
    receivedAt: feeds.next.observedAt + lateMs,
  }
  const still = stillAfterMs.map((ms, i) => ({
    ...next,
    observedAt: next.observedAt + ms,
    receivedAt: next.receivedAt + STILL_RECEIVED_APART_MS * (i + 1),
  }))
  const turned = turnsOn && {
    ...next,
    observedAt: next.observedAt + turnsOn.afterMs,
    receivedAt: next.receivedAt + turnsOn.receivedAfterMs,
    heading: turnsOn.heading,
  }
  let firstNow: number | undefined
  const frames = await runFeeds(
    [...feeds.vnas.slice(0, -1), next, ...still, ...(turned ? [turned] : [])],
    vatsim,
    next.receivedAt - T0 + runAfterMs,
    (frame, redraw, store) => {
      if (frame.now < next.receivedAt) return
      firstNow ??= frame.now
      onEased?.(frame.now - firstNow, frame, redraw, store)
    },
  )
  const from = frames.findIndex((f) => f.now >= next.receivedAt)
  return { next, before: frames[from - 1], eased: frames.slice(from) }
}

/** The fastest turn between two frames (degrees a second), from `before` on. */
function fastestTurn(frames: Frame[]): number {
  const turns = frames.slice(1).map((f, i) => (Math.abs(angleDifference(frames[i].heading, f.heading)) * 1000) / (f.now - frames[i].now))
  return Math.max(...turns)
}

/**
 * Checks each frame against a heading and a height that leave 90 degrees and REST_FT at the first frame and close at a
 * constant rate over `turnMs` and `climbMs`, within one frame of that rate, and one more per takeover by another sample.
 */
function expectEased({ next, before, eased }: LateRun, turnMs: number, climbMs: number, takeovers = 0): void {
  const slackMs = FRAME_MS * (1 + takeovers)
  const restM = REST_FT * FT
  const turnDeg = angleDifference(next.heading, 90) * -1
  const climbM = (next.heightAboveGround ?? Number.NaN) - restM
  expect(eased[0].displayTime, 'display time of the first frame, before the late sample').toBeLessThan(next.observedAt)
  expect(eased[eased.length - 1].displayTime, 'display time of the last frame, past the late sample').toBeGreaterThan(next.observedAt)
  for (const f of eased) {
    const elapsedMs = f.now - eased[0].now
    const at = `+${elapsedMs.toFixed(0)} ms`
    const turned = turnDeg * Math.min(1, elapsedMs / turnMs)
    const climbed = restM + climbM * Math.min(1, elapsedMs / climbMs)
    const climbTolerance = (Math.abs(climbM) * slackMs) / climbMs + 1e-6
    const offDeg = Math.abs(angleDifference(90 + turned, f.heading))
    expect(offDeg, `degrees off the ease ${at}`).toBeLessThanOrEqual((Math.abs(turnDeg) * slackMs) / turnMs + 1e-6)
    expect(Math.abs(f.heightM - climbed), `height off the ease ${at} (m)`).toBeLessThanOrEqual(climbTolerance)
    expect(Math.abs(f.altitudeM - climbed), `altitude off the ease ${at} (m)`).toBeLessThanOrEqual(climbTolerance)
  }
  expect(fastestTurn([before, ...eased]), 'fastest turn (degrees a second)').toBeLessThanOrEqual(EASE_TURN_DEG_PER_S + 1e-6)
}

/** Checks that a frame draws the own heading and height above ground of a bracket that moves over its last `spanMs`. */
function expectOwnValues(frame: Frame, next: AircraftObservation, spanMs = VNAS_CADENCE_MS): void {
  const t = Math.min(1, Math.max(0, 1 - (next.observedAt - frame.displayTime) / spanMs))
  const restM = REST_FT * FT
  expect(frame.heading, 'the bracket\'s own heading').toBeCloseTo(90 + t * angleDifference(90, next.heading), 6)
  expect(frame.heightM, 'the bracket\'s own height above ground').toBeCloseTo(restM + t * ((next.heightAboveGround ?? 0) - restM), 6)
}

/** The largest change of a drawn value between two frames that follow one another. */
function largestStep(frames: Frame[], key: 'heading' | 'heightM' | 'altitudeM'): number {
  return Math.max(...frames.slice(1).map((f, i) => Math.abs(f[key] - frames[i][key])))
}

const lateRun = await runLate({})
const latestRun = await runLate({ lateMs: LATEST_MS })
const lateHeadings = [
  { ...(await runLate({ heading: 95 })), heading: 95, turnMs: 1000 },
  { ...(await runLate({ heading: 180 })), heading: 180, turnMs: 7500 },
  { ...(await runLate({ heading: 270 })), heading: 270, turnMs: 15_000 },
]
// Low enough over its resting height to park at the last of two still samples, before the heading has closed
const PARKS_HEIGHT_FT = 18
const PARKS_AFTER_MS = 2 * VNAS_CADENCE_MS
const PARKS_STILL_MS = [VNAS_CADENCE_MS, PARKS_AFTER_MS]
// Two brackets and the parked sample take the ease over, each from what the frame before drew: a frame later each
const PARKS_TAKEOVERS = 3
const lateParks = await runLate({ lateMs: LATEST_MS, heightFt: PARKS_HEIGHT_FT, stillAfterMs: PARKS_STILL_MS })
const lateHigh = await runLate({ heightFt: REST_FT + 99 })
const lateTooHigh = await runLate({ heightFt: REST_FT + 101 })
const lateNear = await runLate({ eastM: EASE_MAX_DISTANCE_M - 1 })
const lateFar = await runLate({ eastM: EASE_MAX_DISTANCE_M + 1 })
// The type change again with VATSIM silent, so the last frame before the resumed sample drew the aircraft parked
const parkedTypeChange = await runFeeds([...ramp.vnas, typeChange], [], ramp.endMs)
// The frame loop jumps this far inside the ease: well past the 2 s of a frame that follows another
const LOOP_JUMP_MS = 20_000
const JUMP_AT_MS = 300
// Without its hold the bracket's own values change over the whole silence, so a jump back lands in the middle of them
let jumpedInBracket: Frame | undefined
await runFeeds([...ramp.vnas, typeChange], [], typeChange.receivedAt - T0 + 2 * JUMP_AT_MS, (frame, redraw) => {
  if (frame.now >= typeChange.receivedAt + JUMP_AT_MS) jumpedInBracket ??= redraw(frame.now - LOOP_JUMP_MS)
})
// Display time steps back this far inside the ease, while host time goes on
const DISPLAY_STEP_BACK_MS = 1000
let delayStepped = false
const lateSteppedBack = await runLate({}, (elapsedMs, _frame, _redraw, store) => {
  if (delayStepped || elapsedMs < JUMP_AT_MS) return
  delayStepped = true
  store.setState((s) => {
    const state = s.dynamicDelays.get(CS) as DynamicDelayState
    const stepped = { ...state, currentDelayMs: state.currentDelayMs + DISPLAY_STEP_BACK_MS }
    return { dynamicDelays: new Map(s.dynamicDelays).set(CS, stepped) }
  })
})

/** A late run whose oldest samples are pruned after the first frame at each of `atMs` into the ease. */
async function runPruned(atMs: number[]): Promise<LateRun> {
  const left = [...atMs]
  return runLate({}, (elapsedMs, _frame, _redraw, store) => {
    if (left.length === 0 || elapsedMs < left[0]) return
    left.shift()
    store.setState((s) => {
      const timeline = s.timelines.get(CS)
      if (!timeline) throw new Error('no timeline to prune')
      return { timelines: new Map(s.timelines).set(CS, { ...timeline, observations: timeline.observations.slice(1) }) }
    })
  })
}
const latePruned = await runPruned([JUMP_AT_MS])

// A taxi VATSIM showed first, so its vNAS samples are stored seconds before display time reaches them: a stop, then a
// sample 3 s later that another type's name keeps from ramping, until vNAS names the first type again
const FLIP_VATSIM_S = [3, 18, 33]
const FLIP_TAXI_S = [36, 37, 38, 39, 40, 41, 42, 43, 44]
// Three of the first type, enough to learn its resting height, then the one that names the other type
const FLIP_STOP_S = [45, 46, 47, 48]
const FLIP_NEXT_S = 51
const FLIP_TAXI_MPS = 5
const FLIP_STOP_EAST_M = 222
const FLIP_DRAWN_HEADING = 100
const FLIP_RUN_END = T0 + FLIP_NEXT_S * 1000 + EASE_RUN_AFTER_MS

/** The frames of a bracket that starts to ramp once vNAS names the first type again, received at `renamedAt`. */
async function runRampStarts(renamedAt: number): Promise<Frame[]> {
  const taxiKts = FLIP_TAXI_MPS * MPS_TO_KT
  const taxi = FLIP_TAXI_S.map((t) => sample('vnas', t, FLIP_TAXI_MPS * t, taxiKts))
  const stop = FLIP_STOP_S.map((t) => sample('vnas', t, FLIP_STOP_EAST_M))
  const next = { ...sample('vnas', FLIP_NEXT_S, FLIP_STOP_EAST_M + BOUNDARY_STEP_M), ...RAMP_BURST }
  const renamed = { ...next, receivedAt: renamedAt }
  const swapped = { ...METADATA, aircraftType: SWAPPED_TYPE }
  metadataFor.set(stop[stop.length - 1], swapped)
  metadataFor.set(next, swapped)
  const vatsim = FLIP_VATSIM_S.map((t) => sample('vatsim', t, FLIP_TAXI_MPS * t, taxiKts))
  return runFeeds([...taxi, ...stop, next, renamed], vatsim, FLIP_RUN_END - T0)
}
const withoutRamp = await runRampStarts(FLIP_RUN_END + 1000)
const rampStartsAt = withoutRamp.find((f) => f.heading >= FLIP_DRAWN_HEADING)?.now ?? Number.NaN
const rampStarts = await runRampStarts(rampStartsAt)

// VATSIM draws the aircraft 50 m on at another heading, then the last sample of its stop arrives, long after it was taken
const LATE_STOP_RECEIVED_S = 103
const lateStop = { ...sample('vnas', PARKED_S + 1), receivedAt: T0 + LATE_STOP_RECEIVED_S * 1000 }
// A report between two 15 s ones, stored before display time reaches the one before it: no gap opens on the way to it
const LATE_STOP_EXTRA_REPORT_S = 88
const turnedVatsim = [...shortMoveVatsim, sample('vatsim', LATE_STOP_EXTRA_REPORT_S, SHORT_MOVE_M)]
  .sort((a, b) => a.observedAt - b.observedAt)
  .map((r) => ({ ...r, heading: RAMP_HEADING }))
const parksOffVatsim = await runFeeds([...heldStop(), lateStop], turnedVatsim, (LATE_STOP_RECEIVED_S + 10) * 1000)

// The same with VATSIM reporting the aircraft in place, which draws it from a report 200 ms later: less of a ramp is left
const LATEST_ON_VATSIM_MS = LATEST_MS + 200
const lateOnVatsim = await runLate({ vatsim: ramp.vatsim })
const latestOnVatsim = await runLate({ lateMs: LATEST_ON_VATSIM_MS, vatsim: ramp.vatsim })
const VATSIM_HEADING = 100
// With no report after this the last one is over 15 s old when the sample arrives; one from the second before leaves its
// own gap open, which the bracket takes over
const VATSIM_LAST_REPORT_S = 70
const turnedInPlace = ramp.vatsim.map((r) => ({ ...r, heading: VATSIM_HEADING }))
const turnedLongAgo = turnedInPlace.filter((r) => r.observedAt < T0 + VATSIM_LAST_REPORT_S * 1000)
const onTimeOffVatsim = await runLate({ lateMs: VNAS_RECEIVE_LAG_MS, vatsim: turnedLongAgo })
const onTimeOffNewVatsim = await runLate({ lateMs: VNAS_RECEIVE_LAG_MS, vatsim: turnedInPlace })
// VATSIM's last report in place comes under a second before the late sample, and display time is still on the way to it
const NEW_REPORT_S = 78.6
const reportedJustBefore = [
  ...ramp.vatsim.filter((r) => r.observedAt < T0 + VATSIM_LAST_REPORT_S * 1000),
  sample('vatsim', NEW_REPORT_S),
]
const lateOnNewVatsim = await runLate({ vatsim: reportedJustBefore })
// Its last report is behind display time when vNAS resumes, so the aircraft is drawn from that report alone
const MOVED_LAST_REPORT_S = 130
const turnedMovedVatsim = movedVatsim
  .filter((r) => r.observedAt < T0 + MOVED_LAST_REPORT_S * 1000)
  .map((r) => ({ ...r, heading: VATSIM_HEADING }))
const movedOnTurnedVatsim = await runFeeds([...movedStop, ...movedResumed], turnedMovedVatsim, movedEndMs)

// A taxi whose samples turn and climb by another amount each second
const TURNING_S = 20
const TURNING_CHECK_FROM_S = 10
const turningTaxi = Array.from({ length: TURNING_S + 1 }, (_, t) => {
  const riseM = 0.1 * (t % 3)
  const s = sample('vnas', t, knotsToMps(TAXI_KTS) * t, TAXI_KTS)
  return { ...s, heading: 90 + 8 * t + (t % 2), altitude: s.altitude + riseM, heightAboveGround: REST_FT * FT + riseM }
})
const turning = await runFeeds(turningTaxi, [], TURNING_S * 1000)

// Samples a little over a cadence apart, so the bracket after the stop ramps from a few ms past the stopped sample
const ON_TIME_APART_MS = 1003
const ON_TIME_MOVES = 5
// Each a frame and a twelfth on from the last, so the samples fall elsewhere between frames and on other uneven frames
const ON_TIME_OFFSETS = 12
// A frame comes up to this long after its even time, so the ones around a sample are not a whole second apart
const ON_TIME_FRAME_JITTER_MS = 14
const unevenFrameAtMs = (f: number) => f * FRAME_MS + ON_TIME_FRAME_JITTER_MS * Math.abs(Math.sin(f * f))
const HOVERING_TYPE = 'R22'
const HOVERING_REST_FT = 3
const HOVERING_CLIMB_FT = 9
const PUSHBACK_M = 2
const PUSHBACK_TURN_DEG = 5

/** What an aircraft that leaves its stop does from one sample to the next. */
interface OnTimeMove {
  type: string
  restFt: number
  eastM: number
  turnDeg: number
  climbFt: number
}

/** The vNAS sample at scenario second `t` of an aircraft `moves` samples on from its stop. */
function movedSample({ type, restFt, eastM, turnDeg, climbFt }: OnTimeMove, moves: number, t: number): AircraftObservation {
  const heightM = (restFt + climbFt * moves) * FT
  const s = sample('vnas', t, eastM * moves, moves > 0 ? eastM * MPS_TO_KT : 0)
  const moved = { ...s, heading: 90 + turnDeg * moves, altitude: GROUND_M + heightM, heightAboveGround: heightM }
  metadataFor.set(moved, { ...METADATA, aircraftType: type })
  return moved
}

/** A stop and the samples after it, each received on time, and the frames drawn; `offsetMs` shifts samples against frames. */
async function runOnTimeMove(move: OnTimeMove, offsetMs: number) {
  const samples = Array.from({ length: PARKED_S + 1 + ON_TIME_MOVES }, (_, i) => {
    const moves = Math.max(0, i - PARKED_S)
    return movedSample(move, moves, (offsetMs + (i - moves) * 1000 + moves * ON_TIME_APART_MS) / 1000)
  })
  return { samples, frames: await runFeeds(samples, [], samples[samples.length - 1].receivedAt - T0 + 1000, undefined, unevenFrameAtMs) }
}

const pushback: OnTimeMove = { type: 'B77L', restFt: REST_FT, eastM: PUSHBACK_M, turnDeg: PUSHBACK_TURN_DEG, climbFt: 0 }
const liftOff: OnTimeMove = { type: HOVERING_TYPE, restFt: HOVERING_REST_FT, eastM: 0, turnDeg: 0, climbFt: HOVERING_CLIMB_FT }
const onTimeMoves: { name: string; move: OnTimeMove; runs: Awaited<ReturnType<typeof runOnTimeMove>>[] }[] = []
for (const { name, move } of [
  { name: 'pushback', move: pushback },
  { name: 'helicopter lifting off', move: liftOff },
]) {
  const runs = []
  for (let i = 0; i < ON_TIME_OFFSETS; i++) runs.push(await runOnTimeMove(move, i * FRAME_MS * (1 + 1 / ON_TIME_OFFSETS)))
  onTimeMoves.push({ name, move, runs })
}

// vNAS names the first type again before the ramp, after the other one
const TYPE_BACK_AFTER_RESUMED_MS = 150
const typeBack = { ...ramp.next, receivedAt: ramp.next.receivedAt + TYPE_BACK_AFTER_RESUMED_MS }
const typeChangeAndBack = await runFeeds([...ramp.vnas, typeChange, typeBack], ramp.vatsim, ramp.endMs)

// The first type again once the ease to the later sample is nearly over, with VATSIM silent
const LATE_TYPE_BACK_MS = TYPE_CHANGE_AFTER_RESUMED_MS + 900
const lateTypeBack = { ...ramp.next, receivedAt: ramp.next.receivedAt + LATE_TYPE_BACK_MS }
const typeBackNearEnd = await runFeeds([...ramp.vnas, typeChange, lateTypeBack], [], ramp.endMs)

// VATSIM's altitude of the parked aircraft, over vNAS's own
const VATSIM_HIGH_FT = 18
const highVatsim = ramp.vatsim.map((r) => ({ ...r, altitude: r.altitude + VATSIM_HIGH_FT * FT }))
const lateOffHighVatsim = await runLate({ vatsim: highVatsim })

/** A parked helicopter whose altitude VATSIM reports high through a silence, and its next sample in place, on time. */
async function runParkedHelicopter(): Promise<{ frames: Frame[]; next: AircraftObservation }> {
  const heightM = HOVERING_REST_FT * FT
  const atRest = (t: number) => ({ ...sample('vnas', t), altitude: GROUND_M + heightM, heightAboveGround: heightM })
  const vnas = [...heldStop().map((_, t) => atRest(t)), atRest(PARKED_S + RAMP_SILENCE_S)]
  const high = highVatsim.map((r) => ({ ...r, altitude: GROUND_M + heightM + VATSIM_HIGH_FT * FT }))
  for (const s of [...vnas, ...high]) metadataFor.set(s, { ...METADATA, aircraftType: HOVERING_TYPE })
  const next = vnas[vnas.length - 1]
  return { frames: await runFeeds(vnas, high, next.receivedAt - T0 + 10_000), next }
}
const parkedHelicopter = await runParkedHelicopter()

// Parked at the last still sample with most of a turn left, then a sample a cadence later that turns on
const TURNS_ON_FROM = 180
const TURNS_ON_TO = 210
const turnsOnOnceParked = await runLate({
  lateMs: LATEST_MS,
  heading: TURNS_ON_FROM,
  heightFt: PARKS_HEIGHT_FT,
  stillAfterMs: PARKS_STILL_MS,
  turnsOn: { afterMs: PARKS_AFTER_MS + VNAS_CADENCE_MS, receivedAfterMs: PARKS_AFTER_MS + 200, heading: TURNS_ON_TO },
})

// The same moves after a silence, the first sample already one move on from the stop, on as many shifts against the frames
const RESUMED_MOVES = 4
const RESUMED_PHASES = 4
const FIRST_LATE_MS = 500
const VATSIM_OFF_FT = 2
const VATSIM_OFF_DEG = 1
// How much faster than its samples an aircraft may be drawn, or this much over them where that is more
const FOLLOWS_MAX_SHARE = 1.25
const FOLLOWS_OVER_FT_PER_S = 0.5
const FOLLOWS_OVER_DEG_PER_S = 1
// A sample received 500 ms late leaves about 28% of its move open when display time reaches it, and closing that with the
// next move takes 1.28 times the samples' rate
const FOLLOWS_LATE_MAX_SHARE = 1.35
const STANDS_MAX_MS = 200
// Drawn under this share of the samples' rate, an aircraft stands still
const STANDS_SHARE = 0.05

/** What a silence before the moves was like: how far off VATSIM had the aircraft (silent without), and the first sample's lag. */
interface ResumeCase {
  vatsimOff?: { ft: number; deg: number }
  firstLateMs: number
}

interface ResumedRun {
  samples: AircraftObservation[]
  frames: Frame[]
}

/** A stop, a silence of RAMP_SILENCE_S and the samples of a move after it, and the frames drawn. */
async function runResumedMove(move: OnTimeMove, { vatsimOff, firstLateMs }: ResumeCase, offsetMs: number): Promise<ResumedRun> {
  const stop = Array.from({ length: PARKED_S + 1 }, (_, t) => movedSample(move, 0, t))
  const resumeS = PARKED_S + RAMP_SILENCE_S + offsetMs / 1000
  const samples = Array.from({ length: RESUMED_MOVES }, (_, i) => movedSample(move, i + 1, resumeS + (i * ON_TIME_APART_MS) / 1000))
  samples[0].receivedAt = samples[0].observedAt + firstLateMs
  const parked = stop[PARKED_S]
  const vatsim = vatsimOff
    ? vatsimReports('inPlace', stop, resumeS * 1000).map((r) => {
        const off = { ...r, altitude: parked.altitude + vatsimOff.ft * FT, heading: parked.heading + vatsimOff.deg }
        metadataFor.set(off, { ...METADATA, aircraftType: move.type })
        return off
      })
    : []
  const endMs = samples[RESUMED_MOVES - 1].receivedAt - T0 + 2000
  return { samples, frames: await runFeeds([...stop, ...samples], vatsim, endMs) }
}

const resumedMoves: { name: string; move: OnTimeMove; maxShare: number; runs: ResumedRun[] }[] = []
for (const { name, move, resume, maxShare = FOLLOWS_MAX_SHARE } of [
  {
    name: 'helicopter VATSIM had 2 ft high',
    move: liftOff,
    resume: { vatsimOff: { ft: VATSIM_OFF_FT, deg: 0 }, firstLateMs: VNAS_RECEIVE_LAG_MS },
  },
  {
    name: 'pushback VATSIM had a degree off',
    move: pushback,
    resume: { vatsimOff: { ft: 0, deg: VATSIM_OFF_DEG }, firstLateMs: VNAS_RECEIVE_LAG_MS },
  },
  {
    name: 'helicopter whose first sample is late',
    move: liftOff,
    resume: { firstLateMs: FIRST_LATE_MS },
    maxShare: FOLLOWS_LATE_MAX_SHARE,
  },
  {
    name: 'pushback whose first sample is late',
    move: pushback,
    resume: { firstLateMs: FIRST_LATE_MS },
    maxShare: FOLLOWS_LATE_MAX_SHARE,
  },
]) {
  const runs = []
  for (let i = 0; i < RESUMED_PHASES; i++) runs.push(await runResumedMove(move, resume, (i * FRAME_MS) / RESUMED_PHASES))
  resumedMoves.push({ name, move, maxShare, runs })
}

// Parked again with most of a turn left, then a sample a minute later, within a cadence's turn of the drawn heading
const WAITS_MINUTE_MS = 60_000
const WAITS_FOR_AFTER_MS = PARKS_AFTER_MS + WAITS_MINUTE_MS
const WAITS_RECEIVED_AFTER_MS = PARKS_AFTER_MS + 200
const WAITS_TO = 125
const waitsForLater = await runLate({
  lateMs: LATEST_MS,
  heading: TURNS_ON_FROM,
  heightFt: PARKS_HEIGHT_FT,
  stillAfterMs: PARKS_STILL_MS,
  turnsOn: { afterMs: WAITS_FOR_AFTER_MS, receivedAfterMs: WAITS_RECEIVED_AFTER_MS, heading: WAITS_TO },
  runAfterMs: WAITS_FOR_AFTER_MS + 5000,
})

// A parked helicopter's late sample, 11 ft up, and what happens this long into the ease to it
const LATE_HOVER_FT = 14
const LATE_HOVER_SILENCE_S = 3
const INTO_EASE_MS = 300
const LATE_HOVER_RUN_AFTER_MS = 5000
// Received this late, display time reaches the sample before INTO_EASE_MS have passed
const LATE_HOVER_PASSED_MS = 1100

interface HoverRun {
  /** From the last frame before the change on */
  frames: Frame[]
  next: AircraftObservation
}

/** The late sample of a parked helicopter: the stop's samples, that one, and what `change` does to them or the run. */
function lateHover(lateMs: number): { stop: AircraftObservation[]; next: AircraftObservation } {
  const hover: OnTimeMove = { ...liftOff, climbFt: LATE_HOVER_FT - HOVERING_REST_FT }
  const stop = Array.from({ length: PARKED_S + 1 }, (_, t) => movedSample(hover, 0, t))
  const next = movedSample(hover, 1, PARKED_S + LATE_HOVER_SILENCE_S)
  next.receivedAt = next.observedAt + lateMs
  return { stop, next }
}

/** Ends the aircraft's vNAS on a frame, VATSIM's pilot list holding a report of it 5 s older than `next`. */
function dropVnas(next: AircraftObservation, now: number, store: RunStore, vatsimStore: RunVatsimStore): void {
  const pilot: PilotData = {
    cid: 1,
    name: 'Test Pilot',
    callsign: CS,
    server: 'USA-WEST',
    pilot_rating: 0,
    latitude: LAT,
    longitude: LON,
    altitude: (GROUND_M + HOVERING_REST_FT * FT) / FT,
    groundspeed: 0,
    transponder: '1200',
    heading: 90,
    qnh_i_hg: 29.92,
    qnh_mb: 1013,
    flight_plan: null,
    logon_time: '2026-01-01T00:00:00Z',
    last_updated: '2026-01-01T00:00:00Z',
  }
  vi.useFakeTimers({ toFake: ['Date'], now })
  try {
    vatsimStore.setState({
      allPilots: [pilot],
      lastVatsimTimestamp: next.observedAt - 5000,
      isPolling: true,
      lastUpdate: new Date(now),
    })
    store.getState().dropSourceObservations('vnas', [CS])
  } finally {
    vi.useRealTimers()
  }
}

/** The late helicopter whose vNAS ends INTO_EASE_MS into the ease. */
async function runHoverDropped(lateMs: number): Promise<HoverRun> {
  const { stop, next } = lateHover(lateMs)
  const dropAt = next.receivedAt + INTO_EASE_MS
  let dropped = false
  const endMs = next.receivedAt - T0 + LATE_HOVER_RUN_AFTER_MS
  const frames = await runFeeds([...stop, next], [], endMs, (frame, _redraw, store, vatsimStore) => {
    if (dropped || frame.now < dropAt) return
    dropped = true
    dropVnas(next, frame.now, store, vatsimStore)
  })
  return { frames: frames.slice(frames.findIndex((f) => f.now >= dropAt)), next }
}
const hoverDroppedPast = await runHoverDropped(LATE_HOVER_PASSED_MS)
const hoverDroppedBefore = await runHoverDropped(LATE_MS)

const NOT_HOVERING_TYPE = 'C172'

/** The late helicopter that vNAS names a type that does not hover INTO_EASE_MS into the ease, then the samples of `then`. */
async function runHoverRenamed(then: (next: AircraftObservation) => AircraftObservation[] = () => []): Promise<HoverRun> {
  const { stop, next } = lateHover(LATE_HOVER_PASSED_MS)
  const renamed = { ...next, receivedAt: next.receivedAt + INTO_EASE_MS }
  metadataFor.set(renamed, { ...METADATA, aircraftType: NOT_HOVERING_TYPE })
  const frames = await runFeeds([...stop, next, renamed, ...then(next)], [], next.receivedAt - T0 + LATE_HOVER_RUN_AFTER_MS)
  return { frames: frames.slice(frames.findIndex((f) => f.now >= renamed.receivedAt) - 1), next }
}
const hoverRenamed = await runHoverRenamed()
// Named the first type again while the ease from the change is open: parked at the late sample once more
const hoverRenamedBack = await runHoverRenamed((next) => {
  const back = { ...next, receivedAt: next.receivedAt + 2 * INTO_EASE_MS }
  metadataFor.set(back, { ...METADATA, aircraftType: HOVERING_TYPE })
  return [back]
})

/** The renamed helicopter with one more sample a cadence on, at `heightFt`, received while the ease from the change is open. */
async function runHoverRenamedOn(heightFt: number): Promise<{ frames: Frame[]; later: AircraftObservation }> {
  const later = { ...sample('vnas', PARKED_S + LATE_HOVER_SILENCE_S + 1), altitude: GROUND_M + heightFt * FT, heightAboveGround: heightFt * FT }
  metadataFor.set(later, { ...METADATA, aircraftType: NOT_HOVERING_TYPE })
  const { frames } = await runHoverRenamed((next) => {
    later.receivedAt = next.receivedAt + INTO_EASE_MS + STILL_RECEIVED_APART_MS
    return [later]
  })
  return { frames, later }
}
const RENAMED_ON_FT = [LATE_HOVER_FT, LATE_HOVER_FT + 2, LATE_HOVER_FT + 9]
const hoversRenamedOn: { heightFt: number; frames: Frame[]; later: AircraftObservation }[] = []
for (const heightFt of RENAMED_ON_FT) hoversRenamedOn.push({ heightFt, ...(await runHoverRenamedOn(heightFt)) })

/** Checks that a value is never drawn faster than `fastest` (a second), and never stands still while its samples move. */
function expectFollows(checked: Frame[], valueOf: (f: Frame) => number, ratePerS: number, fastest: number): void {
  let standsMs = 0
  let longestMs = 0
  for (const [i, f] of checked.slice(1).entries()) {
    const spanMs = f.now - checked[i].now
    const drawnPerS = ((valueOf(f) - valueOf(checked[i])) * 1000) / spanMs
    expect(drawnPerS, `rate at +${(f.now - checked[0].now).toFixed(0)} ms (a second)`).toBeLessThanOrEqual(fastest + 1e-6)
    standsMs = drawnPerS < ratePerS * STANDS_SHARE ? standsMs + spanMs : 0
    longestMs = Math.max(longestMs, standsMs)
  }
  expect(longestMs, 'longest stretch standing still (ms)').toBeLessThanOrEqual(STANDS_MAX_MS)
}

it.each(resumedMoves)('draws a $name after a silence no faster than its samples and without a halt', ({ move, maxShare, runs }) => {
  for (const { samples, frames } of runs) {
    const [first] = samples
    const last = samples[RESUMED_MOVES - 1]
    const checked = frames.filter(
      (f) => f.now >= first.receivedAt && f.displayTime >= first.observedAt - VNAS_CADENCE_MS && f.displayTime <= last.observedAt,
    )
    expect(checked.length, 'frames checked').toBeGreaterThan(200)
    const turnPerS = (move.turnDeg * 1000) / ON_TIME_APART_MS
    const climbPerS = (move.climbFt * 1000) / ON_TIME_APART_MS
    const fastestTurnPerS = Math.max(turnPerS * maxShare, turnPerS + FOLLOWS_OVER_DEG_PER_S)
    const fastestClimbPerS = Math.max(climbPerS * maxShare, climbPerS + FOLLOWS_OVER_FT_PER_S)
    if (turnPerS > 0) expectFollows(checked, (f) => f.heading, turnPerS, fastestTurnPerS)
    if (climbPerS === 0) continue
    expectFollows(checked, (f) => f.heightM / FT, climbPerS, fastestClimbPerS)
    expectFollows(checked, (f) => f.altitudeM / FT, climbPerS, fastestClimbPerS)
  }
})

it('waits with an open turn in a hold of a minute and closes it over the last cadence', () => {
  const { next, eased } = waitsForLater
  const laterAt = next.observedAt + WAITS_FOR_AFTER_MS
  const arrived = eased.filter((f) => f.now >= next.receivedAt + WAITS_RECEIVED_AFTER_MS)
  const held = arrived.filter((f) => f.displayTime <= laterAt - VNAS_CADENCE_MS)
  expect(held.length, 'frames held').toBeGreaterThan(3000)
  const heldHeading = held[0].heading
  expect(heldHeading, 'heading held, short of the later sample\'s').toBeLessThan(WAITS_TO - 3)
  for (const f of held) expect(f.heading, `heading held at +${(f.now - held[0].now).toFixed(0)} ms`).toBeCloseTo(heldHeading, 6)
  const frameTurn = ((WAITS_TO - heldHeading) * FRAME_MS) / VNAS_CADENCE_MS
  const halfway = eastAtDisplayTime(arrived, laterAt - VNAS_CADENCE_MS / 2, 'heading')
  expect(Math.abs(halfway - (heldHeading + WAITS_TO) / 2), 'degrees off halfway').toBeLessThanOrEqual(frameTurn + 1e-6)
  const end = arrived.find((f) => f.displayTime >= laterAt + FRAME_MS) as Frame
  expect(end.heading, 'heading at the later sample').toBeCloseTo(WAITS_TO, 6)
})

it.each([
  { name: 'once display time has passed the late sample', run: hoverDroppedPast },
  { name: 'before display time reaches the late sample', run: hoverDroppedBefore },
])('keeps a helicopter\'s height above ground with its altitude when vNAS ends in the ease, $name', ({ run }) => {
  for (const f of run.frames) {
    const at = `+${(f.now - run.frames[0].now).toFixed(0)} ms`
    expect(Math.abs(f.heightM - f.altitudeM) / FT, `height above ground off the altitude ${at} (ft)`).toBeLessThanOrEqual(1e-6)
  }
})

it('steps no height above ground when vNAS ends in the ease of a helicopter past its late sample', () => {
  const { frames } = hoverDroppedPast
  const frameClimbM = ((LATE_HOVER_FT - HOVERING_REST_FT) * FT * FRAME_MS) / EASE_MIN_MS
  expect(frames[0].heightM / FT, 'height above ground at the drop, inside the ease (ft)').toBeLessThan(LATE_HOVER_FT - 3)
  expect(largestStep(frames, 'heightM'), 'largest step of the height above ground (m)').toBeLessThanOrEqual(frameClimbM + 1e-6)
})

it.each(hoversRenamedOn)('steps no height above ground when a sample at $heightFt ft comes in the ease from a type change', (run) => {
  const { heightFt, frames, later } = run
  const at = frames.findIndex((f) => f.now >= later.receivedAt)
  const checked = frames.slice(at - 1)
  const [before, first] = checked
  const spanMs = later.observedAt - first.displayTime
  expect(spanMs, 'time from the first frame to the sample (ms)').toBeGreaterThan(EASE_MIN_MS / 2)
  // The bracket climbs from the late sample, and what the drawn height is off it closes until display time is at its end
  const bracketFtPerMs = (heightFt - LATE_HOVER_FT) / VNAS_CADENCE_MS
  const offFt = heightFt - bracketFtPerMs * spanMs - before.heightM / FT
  expect(offFt, 'height off the bracket (ft)').toBeGreaterThan(3)
  for (const [i, f] of checked.slice(1).entries()) {
    const stepFt = (f.heightM - checked[i].heightM) / FT
    // The bracket moves with display time, which gains on host time while the delay falls; the gap closes on host time
    const mostFt = (offFt * (f.now - checked[i].now)) / spanMs + bracketFtPerMs * (f.displayTime - checked[i].displayTime)
    expect(stepFt, `step at +${(f.now - first.now).toFixed(0)} ms (ft)`).toBeLessThanOrEqual(mostFt + 1e-6)
  }
  const last = checked[checked.length - 1]
  expect(last.heightM / FT, 'height above ground in the end (ft)').toBeCloseTo(heightFt, 6)
})

it.each([
  { name: 'a type that does not hover', run: hoverRenamed },
  { name: 'such a type and then the first again', run: hoverRenamedBack },
])('steps no height above ground when vNAS names $name in the ease to a late sample', ({ run }) => {
  const { frames, next } = run
  const frameClimbM = ((LATE_HOVER_FT - HOVERING_REST_FT) * FT * FRAME_MS) / EASE_MIN_MS
  expect(frames[0].displayTime, 'display time at the change, past the late sample').toBeGreaterThan(next.observedAt)
  expect(frames[0].heightM / FT, 'height above ground at the change, inside the ease (ft)').toBeLessThan(LATE_HOVER_FT - 3)
  expect(largestStep(frames, 'heightM'), 'largest step of the height above ground (m)').toBeLessThanOrEqual(frameClimbM + 1e-6)
  expect(largestStep(frames, 'altitudeM'), 'largest step of the altitude (m)').toBeLessThanOrEqual(frameClimbM + 1e-6)
  const last = frames[frames.length - 1]
  expect(last.heightM / FT, 'height above ground in the end (ft)').toBeCloseTo(LATE_HOVER_FT, 6)
})

it.each(onTimeMoves)('draws a $name on its brackets\' own heading and height when its samples come on time', ({ move, runs }) => {
  let startsInRamp = 0
  for (const { samples, frames } of runs) {
    const stopped = samples[PARKED_S]
    const checked = frames.filter((f) => f.displayTime > stopped.observedAt && f.displayTime < samples[samples.length - 1].observedAt)
    expect(checked.length, 'frames checked').toBeGreaterThan(200)
    if (checked[0].displayTime > samples[PARKED_S + 1].observedAt - VNAS_CADENCE_MS) startsInRamp++
    for (const f of checked) {
      const after = samples.findIndex((s) => s.observedAt > f.displayTime)
      const moves = after - 1 - PARKED_S + (f.displayTime - samples[after - 1].observedAt) / ON_TIME_APART_MS
      const at = `+${(f.displayTime - stopped.observedAt).toFixed(0)} ms`
      const frameShare = FRAME_MS / ON_TIME_APART_MS
      const offDeg = Math.abs(f.heading - (90 + move.turnDeg * moves))
      expect(offDeg, `degrees off the samples ${at}`).toBeLessThanOrEqual(move.turnDeg * frameShare + 1e-6)
      const offFt = Math.abs(f.heightM / FT - (move.restFt + move.climbFt * moves))
      expect(offFt, `height off the samples ${at} (ft)`).toBeLessThanOrEqual(move.climbFt * frameShare + 1e-6)
    }
  }
  expect(startsInRamp, 'frame offsets whose first frame lands in the ramp').toBeGreaterThanOrEqual(3)
})

it.each([
  { name: 'another type', frames: typeChangeInHold },
  { name: 'another type and then the first again', frames: typeChangeAndBack },
])('steps nothing when vNAS names $name before the ramp, VATSIM reporting in place', ({ frames }) => {
  const checked = frames.slice(frames.findIndex((f) => f.now >= typeChange.receivedAt) - 1)
  const frameClimbM = ((RAMP_BURST_FT - REST_FT) * FT * FRAME_MS) / EASE_MIN_MS
  expect(largestStep(checked, 'heightM'), 'largest step of the height above ground (m)').toBeLessThanOrEqual(frameClimbM + 1e-6)
  expect(largestStep(checked, 'altitudeM'), 'largest step of the altitude (m)').toBeLessThanOrEqual(frameClimbM + 1e-6)
  expect(fastestTurn(checked), 'fastest turn (degrees a second)').toBeLessThanOrEqual(EASE_TURN_DEG_PER_S + 1e-6)
  const last = checked[checked.length - 1]
  expect(last.heading, 'heading in the end').toBeCloseTo(RAMP_HEADING, 6)
  expect(last.heightM, 'height above ground in the end').toBeCloseTo(RAMP_BURST_FT * FT, 6)
})

it('closes what is left of the height over a second when the first type is named again near the end of the ease', () => {
  const at = typeBackNearEnd.findIndex((f) => f.now >= lateTypeBack.receivedAt)
  const before = typeBackNearEnd[at - 1]
  const leftM = RAMP_BURST_FT * FT - before.heightM
  expect(leftM, 'height left at the change (m)').toBeGreaterThan(0.1)
  const step = largestStep(typeBackNearEnd.slice(at - 1), 'heightM')
  expect(step, 'largest step of the height above ground after it (m)').toBeLessThanOrEqual((leftM * FRAME_MS) / EASE_MIN_MS + 1e-6)
})

it('keeps a parked helicopter at its height above ground when VATSIM had its altitude 18 ft high and vNAS resumes', () => {
  const { frames, next } = parkedHelicopter
  const silent = frames.filter((f) => f.now < next.receivedAt).pop() as Frame
  const highM = (HOVERING_REST_FT + VATSIM_HIGH_FT) * FT
  expect(silent.altitudeM, 'altitude VATSIM drew over the ground (m)').toBeCloseTo(highM, 6)
  for (const f of frames.filter((f) => f.displayTime > T0 + PARKED_S * 1000)) {
    const at = `+${((f.now - T0) / 1000).toFixed(2)} s`
    expect(Math.abs(f.heightM / FT - HOVERING_REST_FT), `ft off its height ${at}`).toBeLessThanOrEqual(0.1)
  }
})

it('eases the height above ground from the parked one to a late sample when VATSIM had the altitude 18 ft high', () => {
  const { before, eased } = lateOffHighVatsim
  const restM = REST_FT * FT
  const climbM = (RAMP_BURST_FT - REST_FT) * FT
  const frameClimbM = (climbM * FRAME_MS) / EASE_MIN_MS
  expect(before.altitudeM, 'altitude on VATSIM over the ground (m)').toBeCloseTo(restM + VATSIM_HIGH_FT * FT, 6)
  expect(eased[0].heightM, 'height above ground of the first frame (m)').toBeCloseTo(restM, 6)
  expect(largestStep(eased, 'heightM'), 'largest step of the height above ground (m)').toBeLessThanOrEqual(frameClimbM + 1e-6)
  expect(largestStep([before, ...eased], 'altitudeM'), 'largest step of the altitude (m)').toBeLessThanOrEqual(frameClimbM + 1e-6)
})

it('turns on within the limit to a sample that comes while the turn goes on at the parked one', () => {
  const { next, before, eased } = turnsOnOnceParked
  const turnedAt = next.receivedAt + PARKS_AFTER_MS + 200
  const parked = eased.filter((f) => f.now < turnedAt).pop() as Frame
  expect(parked.displayTime, 'display time before the last sample came').toBeGreaterThan(next.observedAt + PARKS_AFTER_MS)
  expect(parked.isExtrapolating, 'extrapolated before the last sample came').toBe(false)
  expect(parked.heading, 'heading before the last sample came').toBeLessThan(TURNS_ON_FROM - 45)
  expect(fastestTurn([before, ...eased]), 'fastest turn (degrees a second)').toBeLessThanOrEqual(EASE_TURN_DEG_PER_S + 1e-6)
  expect(eased[eased.length - 1].heading, 'heading in the end').toBeCloseTo(TURNS_ON_TO, 6)
})

it('eases heading and height from VATSIM\'s report in place to a sample received inside its ramp', () => {
  expect(lateOnVatsim.before.heightM, 'height above ground on VATSIM').toBeNaN()
  expectEased(lateOnVatsim, 2500, EASE_MIN_MS)
})

it('eases them the same way from VATSIM\'s report when less than a frame of the ramp is left', () => {
  const { next, before, eased } = latestOnVatsim
  expect(before.heightM, 'height above ground on VATSIM').toBeNaN()
  expect(next.observedAt - eased[0].displayTime, 'ms of the ramp left at the first frame').toBeLessThanOrEqual(FRAME_MS)
  expectEased(latestOnVatsim, 2500, EASE_MIN_MS)
})

it('eases them the same way when VATSIM\'s report came within the last second', () => {
  const { next, before } = lateOnNewVatsim
  const report = reportedJustBefore[reportedJustBefore.length - 1]
  expect(next.receivedAt - report.receivedAt, 'ms from the report to the sample').toBeLessThan(1000)
  expect(before.displayTime, 'display time before the sample, on the way to the report').toBeLessThan(report.observedAt)
  expect(before.heightM, 'height above ground on VATSIM').toBeNaN()
  expectEased(lateOnNewVatsim, 2500, EASE_MIN_MS)
})

it.each([
  { name: 'over 15 s old', run: onTimeOffVatsim },
  { name: 'from the second before', run: onTimeOffNewVatsim },
])('holds the heading VATSIM drew in place until the ramp starts, then turns on to the later sample, its report $name', ({ run }) => {
  const { next, before, eased } = run
  expect(before.heading, 'heading on VATSIM').toBeCloseTo(VATSIM_HEADING, 6)
  const held = eased.filter((f) => f.displayTime <= next.observedAt - VNAS_CADENCE_MS)
  expect(held.length, 'frames held before the ramp').toBeGreaterThan(5)
  for (const f of held) expect(f.heading, 'heading held').toBeCloseTo(VATSIM_HEADING, 6)
  expect(Math.min(...eased.map((f) => f.heading)), 'the least heading').toBeGreaterThanOrEqual(VATSIM_HEADING - 1e-6)
  expect(fastestTurn([before, ...eased]), 'fastest turn (degrees a second)').toBeLessThanOrEqual(EASE_TURN_DEG_PER_S + 1e-6)
  expect(eased[eased.length - 1].heading, 'heading in the end').toBeCloseTo(RAMP_HEADING, 6)
})

it('steps no heading in the first frame of a bracket over 150 m from where VATSIM drew it, heading 10 degrees off the stop', () => {
  const from = movedOnTurnedVatsim.findIndex((f) => f.now >= movedResumed[0].receivedAt)
  const [before, first] = movedOnTurnedVatsim.slice(from - 1)
  expect(MOVED_RESUME_EAST_M - before.eastM, 'metres to the later sample').toBeGreaterThan(EASE_MAX_DISTANCE_M)
  expect(before.heading, 'heading on VATSIM').toBeCloseTo(VATSIM_HEADING, 6)
  expect(first.heading, 'heading of the first frame').toBeCloseTo(before.heading, 6)
})

it('draws a turning taxi on its brackets\' own heading and height', () => {
  const checked = turning.filter((f) => f.displayTime >= T0 + TURNING_CHECK_FROM_S * 1000)
  expect(checked.length, 'frames checked').toBeGreaterThan(300)
  for (const f of checked) {
    const after = turningTaxi.find((s) => s.observedAt > f.displayTime) as AircraftObservation
    const before = turningTaxi[turningTaxi.indexOf(after as (typeof turningTaxi)[number]) - 1]
    const t = (f.displayTime - before.observedAt) / (after.observedAt - before.observedAt)
    const heightM = before.heightAboveGround + t * ((after.heightAboveGround ?? 0) - before.heightAboveGround)
    expect(f.heading, 'heading').toBeCloseTo(before.heading + t * (after.heading - before.heading), 6)
    expect(f.heightM, 'height above ground').toBeCloseTo(heightM, 6)
  }
})

it('eases heading and height from the parked ones to a sample received inside its ramp', () => {
  expectEased(lateRun, 2500, EASE_MIN_MS)
})

it('eases heading and height the same way when a hundredth of the ramp is left, the position arriving with it', () => {
  expectEased(latestRun, 2500, EASE_MIN_MS)
  const { next, eased } = latestRun
  expect(next.observedAt - eased[0].displayTime, 'ms of the ramp left at the first frame').toBeLessThanOrEqual(FRAME_MS)
  const arrived = eased.find((f) => f.displayTime >= next.observedAt) as Frame
  expect(Math.abs(arrived.eastM - RAMP_STEP_M), 'metres off the late sample at its display time').toBeLessThanOrEqual(HELD_TOLERANCE_M)
})

it.each(lateHeadings)('turns to a late sample at $heading degrees over $turnMs ms', (run) => {
  expectEased(run, run.turnMs, EASE_MIN_MS)
})

it('goes on with the ease through the brackets to more samples and once parked there', () => {
  expectEased(lateParks, 2500, EASE_MIN_MS, PARKS_TAKEOVERS)
  const parked = lateParks.eased.find((f) => f.displayTime >= lateParks.next.observedAt + PARKS_AFTER_MS) as Frame
  expect(parked.now - lateParks.eased[0].now, 'ms into the ease when it parks').toBeLessThan(2500)
  expect(parked.isExtrapolating, 'extrapolated once parked').toBe(false)
})

it('climbs 99 ft to a late sample at 4,000 ft/min', () => {
  expectEased(lateHigh, 2500, (99 * FT * 1000) / EASE_CLIMB_MPS)
})

it('draws a late sample 101 ft up at its height at once, the heading still eased', () => {
  const { next, before, eased } = lateTooHigh
  const heightM = next.heightAboveGround ?? Number.NaN
  for (const f of eased) {
    expect(f.heightM, 'height above ground').toBeCloseTo(heightM, 6)
    expect(f.altitudeM, 'altitude over the ground').toBeCloseTo(heightM, 6)
  }
  expect(eased[0].heading, 'heading of the first frame').toBeCloseTo(90, 6)
  expect(fastestTurn([before, ...eased]), 'fastest turn (degrees a second)').toBeLessThanOrEqual(EASE_TURN_DEG_PER_S + 1e-6)
})

it('eases to a late sample 149 m away', () => {
  expectEased(lateNear, 2500, EASE_MIN_MS)
})

it('draws the bracket\'s own heading and height at once for a late sample 151 m away', () => {
  const inBracket = lateFar.eased.filter((f) => f.displayTime <= lateFar.next.observedAt)
  expect(inBracket.length, 'frames in the ramp').toBeGreaterThan(10)
  for (const f of inBracket) expectOwnValues(f, lateFar.next)
})

// A climb of the late sample's height over the last cadence, and the most a frame may report
const RAMP_CLIMB_FPM = (RAMP_BURST_FT - REST_FT) * 60
const RAMP_MAX_FPM = 700
// Low enough to park without a resting height, and reported too fast to teach the aircraft one
const UNLEARNED_FT = 2
const UNLEARNED_KTS = 10

const unlearnedStop = heldStop().map((s) => ({
  ...s,
  heightAboveGround: UNLEARNED_FT * FT,
  groundspeed: UNLEARNED_KTS,
}))
const unlearnedHold = await runFeeds([...unlearnedStop, ramp.next], [], ramp.endMs)

it('reports the climb of a ramp over a whole cadence however late its sample is received', () => {
  const rates = latestRun.eased.map((f) => Math.abs(f.verticalRate ?? 0))
  expect(Math.max(...rates), 'fastest vertical rate, received late (fpm)').toBeLessThanOrEqual(RAMP_MAX_FPM)
  const moving = parkedRamp.filter((f) => f.eastM > 1 && f.displayTime < ramp.next.observedAt)
  expect(moving.length, 'moving frames of the ramp received on time').toBeGreaterThan(10)
  for (const f of moving) expect(f.verticalRate, 'vertical rate, received on time (fpm)').toBeCloseTo(RAMP_CLIMB_FPM, 3)
})

it('moves to a sample received inside its ramp from the parked spot over the rest of the ramp', () => {
  const { next, eased } = lateRun
  const start = eased[0].displayTime
  const inRamp = eased.filter((f) => f.displayTime <= next.observedAt)
  expect(inRamp.length, 'frames in the ramp').toBeGreaterThan(10)
  for (const f of inRamp) {
    const expected = (RAMP_STEP_M * (f.displayTime - start)) / (next.observedAt - start)
    expect(Math.abs(f.eastM - expected), 'metres off the way from the parked spot').toBeLessThanOrEqual(HELD_TOLERANCE_M)
  }
})

it('settles an aircraft without a resting height of its own from its parked samples while its bracket is held', () => {
  const held = unlearnedHold.filter((f) => f.now >= ramp.next.receivedAt && f.displayTime < ramp.next.observedAt - VNAS_CADENCE_MS)
  expect(held.length, 'frames held').toBeGreaterThan(5)
  for (const f of held) {
    expect(f.groundspeed, 'groundspeed while held').toBe(0)
    expect(f.lastTwoHeights, 'heights read while held').toEqual({
      newest: UNLEARNED_FT * FT,
      previous: UNLEARNED_FT * FT,
    })
  }
})

it('holds the drawn position when a bracket starts to ramp, then moves on to the later sample', () => {
  const nextAt = T0 + FLIP_NEXT_S * 1000
  const from = rampStarts.findIndex((f) => f.now >= rampStartsAt)
  const before = rampStarts[from - 1]
  for (const f of rampStarts.slice(from).filter((f) => f.displayTime <= nextAt - VNAS_CADENCE_MS)) {
    expect(Math.abs(f.eastM - before.eastM), 'metres from the spot drawn at the change').toBeLessThanOrEqual(HELD_TOLERANCE_M)
  }
  const arrived = rampStarts.find((f) => f.displayTime >= nextAt) as Frame
  const nextEastM = FLIP_STOP_EAST_M + BOUNDARY_STEP_M
  expect(Math.abs(arrived.eastM - nextEastM), 'metres off the later sample').toBeLessThanOrEqual(HELD_TOLERANCE_M)
})

it('steps neither heading nor height when vNAS names another type before the ramp', () => {
  const from = parkedTypeChange.findIndex((f) => f.now >= typeChange.receivedAt)
  const frames = parkedTypeChange.slice(from - 1)
  const climbM = (RAMP_BURST_FT - REST_FT) * FT
  expect(fastestTurn(frames), 'fastest turn (degrees a second)').toBeLessThanOrEqual(EASE_TURN_DEG_PER_S + 1e-6)
  for (const key of ['heightM', 'altitudeM'] as const) {
    expect(largestStep(frames, key), `largest step of ${key} (m)`).toBeLessThanOrEqual((climbM * FRAME_MS) / EASE_MIN_MS + 1e-6)
    expect(frames[frames.length - 1][key], `${key} in the end`).toBeCloseTo(RAMP_BURST_FT * FT, 6)
  }
  expect(frames[frames.length - 1].heading, 'heading in the end').toBeCloseTo(RAMP_HEADING, 6)
})

it('holds the drawn heading and height when a bracket starts to ramp, then goes on to the later sample', () => {
  const rampFrom = T0 + FLIP_NEXT_S * 1000 - VNAS_CADENCE_MS
  const from = rampStarts.findIndex((f) => f.now >= rampStartsAt)
  const drawn = withoutRamp.find((f) => f.now >= rampStartsAt) as Frame
  expect(drawn.displayTime, 'display time of the change, before the ramp').toBeLessThan(rampFrom - FRAME_MS)
  const before = rampStarts[from - 1]
  const held = rampStarts.slice(from).filter((f) => f.displayTime <= rampFrom)
  expect(held.length, 'frames held before the ramp').toBeGreaterThan(10)
  for (const f of held) {
    expect(f.heading, 'heading held').toBeCloseTo(before.heading, 6)
    expect(f.altitudeM, 'altitude held').toBeCloseTo(before.altitudeM, 6)
    expect(f.heightM, 'height above ground held').toBeCloseTo(before.heightM, 6)
  }
  const frames = rampStarts.slice(from - 1)
  expect(Math.min(...frames.map((f) => f.heading)), 'the least heading').toBeGreaterThanOrEqual(before.heading - 1e-6)
  expect(fastestTurn(frames), 'fastest turn (degrees a second)').toBeLessThanOrEqual(EASE_TURN_DEG_PER_S + 1e-6)
  const last = frames[frames.length - 1]
  expect(last.heading, 'heading in the end').toBeCloseTo(RAMP_HEADING, 6)
  expect(last.heightM, 'height above ground in the end').toBeCloseTo(RAMP_BURST_FT * FT, 6)
})

it('turns an aircraft VATSIM drew between two reports to the stopped sample it parks at', () => {
  const from = parksOffVatsim.findIndex((f) => f.now >= lateStop.receivedAt)
  const before = parksOffVatsim[from - 1]
  const eased = parksOffVatsim.slice(from)
  expect(before.isExtrapolating, 'extrapolated from a report').toBe(false)
  expect(before.heading, 'heading VATSIM drew').toBeCloseTo(RAMP_HEADING, 6)
  expect(eased[0].isExtrapolating, 'extrapolated once parked').toBe(false)
  for (const f of eased) {
    const elapsedMs = f.now - eased[0].now
    const expected = RAMP_HEADING - (RAMP_HEADING - 90) * Math.min(1, elapsedMs / 2500)
    expect(Math.abs(f.heading - expected), `degrees off the turn +${elapsedMs.toFixed(0)} ms`).toBeLessThanOrEqual(0.2 + 1e-6)
  }
})

it('draws the reports\' own heading and height at once when the frame loop jumps 20 s inside the ease', () => {
  if (!jumpedInBracket) throw new Error('no frame after the jump in the bracket')
  expect(jumpedInBracket.heading, 'heading in the middle of the bracket').toBeGreaterThan(100)
  expectOwnValues(jumpedInBracket, ramp.next, RAMP_SILENCE_S * 1000)
})

it('never turns or climbs back when display time steps back below the ramp inside the ease', () => {
  const { next, eased } = lateSteppedBack
  expect(eased.some((f, i) => i > 0 && f.displayTime < eased[i - 1].displayTime - DISPLAY_STEP_BACK_MS / 2), 'display time stepped back').toBe(true)
  expect(eased.some((f) => f.displayTime < next.observedAt - VNAS_CADENCE_MS), 'a frame below the ramp').toBe(true)
  expectEased(lateSteppedBack, 2500, EASE_MIN_MS)
})

it('goes on with the ease when the samples it is anchored to are pruned', () => {
  expectEased(latePruned, 2500, EASE_MIN_MS)
})

/** Each frame from the last one before `resumedAt` on that is drawn closer to the stopped spot than the frame before. */
function framesPulledBack(frames: Frame[], resumedAt: number): string[] {
  const first = frames.findIndex((f) => f.now >= resumedAt)
  if (first <= 0) throw new Error('no frame before the resume')
  const checked = frames.slice(first - 1)
  expect(checked.length, 'frames from the resume').toBeGreaterThan(60)
  return checked
    .slice(1)
    .filter((f, i) => f.eastM < checked[i].eastM)
    .map((f) => `+${((f.now - T0) / 1000).toFixed(3)} s: ${f.eastM.toFixed(2)} m`)
}

it('holds a parked vNAS aircraft through the silence and moves only over the last cadence', () => {
  const { next } = ramp
  const held = parkedRamp.filter((f) => f.now >= next.receivedAt && f.displayTime <= next.observedAt - VNAS_CADENCE_MS)
  expect(held.length, 'frames drawn from the new sample\'s arrival up to its last cadence').toBeGreaterThan(0)
  const parked = parkedRamp.filter((f) => f.now < next.receivedAt).pop()
  if (!parked) throw new Error('no frame before the new sample arrived')
  for (const f of held) {
    const at = `at display +${((f.displayTime - T0) / 1000).toFixed(3)} s`
    expect(Math.abs(f.eastM), `metres from the stopped spot ${at}`).toBeLessThanOrEqual(HELD_TOLERANCE_M)
    expect(f.heading, `heading ${at}`).toBeCloseTo(90, 6)
    expect(f.heightM, `height above ground ${at}`).toBeCloseTo(REST_FT * FT, 6)
    expect(f.onGround, `ground flag ${at}`).toBe(parked.onGround)
    expect(f.groundspeed, `groundspeed ${at}`).toBe(0)
    expect(f.groundTrack, `ground track ${at}`).toBeNull()
    expect(f.verticalRate, `vertical rate ${at}`).toBe(0)
  }
  const halfway = next.observedAt - VNAS_CADENCE_MS / 2
  const restM = REST_FT * FT
  const midHeading = eastAtDisplayTime(parkedRamp, halfway, 'heading')
  expect(Math.abs(midHeading - (90 + RAMP_HEADING) / 2), 'degrees off halfway').toBeLessThanOrEqual(RAMP_HEADING_TOLERANCE_DEG)
  const burstM = RAMP_BURST_FT * FT
  const midHeight = eastAtDisplayTime(parkedRamp, halfway, 'heightM')
  expect(Math.abs(midHeight / ((restM + burstM) / 2) - 1), 'height share off halfway').toBeLessThanOrEqual(
    RAMP_HEIGHT_TOLERANCE,
  )
  const endHeading = eastAtDisplayTime(parkedRamp, next.observedAt, 'heading')
  expect(Math.abs(endHeading - RAMP_HEADING), 'degrees off the new sample').toBeLessThanOrEqual(RAMP_HEADING_TOLERANCE_DEG)
  const endHeight = eastAtDisplayTime(parkedRamp, next.observedAt, 'heightM')
  expect(Math.abs(endHeight / burstM - 1), 'height share off the new sample').toBeLessThanOrEqual(RAMP_HEIGHT_TOLERANCE)
  const mid = eastAtDisplayTime(parkedRamp, next.observedAt - VNAS_CADENCE_MS / 2)
  expect(Math.abs(mid - RAMP_STEP_M / 2), 'metres off halfway, half a cadence before the new sample').toBeLessThanOrEqual(
    RAMP_MID_TOLERANCE_M,
  )
  const end = eastAtDisplayTime(parkedRamp, next.observedAt)
  expect(Math.abs(end - RAMP_STEP_M), 'metres off the new sample at its display time').toBeLessThanOrEqual(RAMP_MID_TOLERANCE_M)
})

it('never pulls an aircraft VATSIM showed moving back to its stopped spot when vNAS resumes', () => {
  const inSilence = movedVatsim.filter((r) => r.observedAt < movedResumed[0].observedAt)
  const farthest = Math.max(...inSilence.map(eastOf))
  expect(farthest, 'metres VATSIM showed it moving').toBeGreaterThanOrEqual(CONTACT_HOLD_MAX_ARM_STEP_M)
  expect(framesPulledBack(movedOnVatsim, movedResumed[0].receivedAt), 'far move: frames pulled back').toEqual([])
  expect(framesPulledBack(shortMoveOnVatsim, shortMoveResumed[0].receivedAt), '50 m move: frames pulled back').toEqual([])
})

it('draws the same parked-bracket state when display time steps back inside the ramp', () => {
  if (!steppedBack) throw new Error('display time never reached the last cadence')
  const rampFrom = ramp.next.observedAt - VNAS_CADENCE_MS
  expect(steppedBack.displayTime, 'stepped-back display time').toBeGreaterThan(rampFrom)
  const forward = eastAtDisplayTime(forwardBeforeStep, steppedBack.displayTime)
  expect(Math.abs(steppedBack.eastM - forward), 'metres from the forward frame at that display time').toBeLessThanOrEqual(
    HELD_TOLERANCE_M,
  )
  if (!steppedBelow) throw new Error('no frame stepped back below the ramp')
  expect(steppedBelow.displayTime, 'display time stepped below the ramp').toBeLessThan(rampFrom)
  expect(Math.abs(steppedBelow.eastM), 'metres from the start spot below the ramp').toBeLessThanOrEqual(HELD_TOLERANCE_M)
})

it('never draws a parked aircraft behind its stopped spot when vNAS names another type before the ramp', () => {
  const from = typeChangeInHold.findIndex((f) => f.now >= typeChange.receivedAt)
  expect(from, 'frames after the type change').toBeGreaterThan(0)
  // The change lands before the ramp, and the restarted reconciliation moves the aircraft on from its stopped spot
  const beforeRamp = typeChangeInHold.slice(from).filter((f) => f.displayTime < ramp.next.observedAt - VNAS_CADENCE_MS)
  expect(beforeRamp.length, 'frames after the type change before the ramp').toBeGreaterThan(0)
  expect(
    beforeRamp.some((f) => f.eastM > 0),
    'a frame before the ramp drawn ahead of the stopped spot',
  ).toBe(true)
  const behind = typeChangeInHold
    .slice(from - 1)
    .filter((f) => f.eastM < -1e-6)
    .map((f) => `+${((f.now - T0) / 1000).toFixed(3)} s: ${f.eastM.toFixed(2)} m`)
  expect(behind, 'frames drawn behind the stopped spot').toEqual([])
  expect(framesPulledBack(typeChangeInHold, typeChange.receivedAt), 'frames moving backwards').toEqual([])
})

it('keeps the whole-bracket lerp for a stopped-to-moving bracket of one cadence', () => {
  const mid = eastAtDisplayTime(boundary, T0 + PARKED_S * 1000 + VNAS_CADENCE_MS / 2)
  expect(Math.abs(mid / (BOUNDARY_STEP_M / 2) - 1), 'share off halfway').toBeLessThanOrEqual(BOUNDARY_TOLERANCE)
  // A 1500 ms bracket ramps: at its middle a quarter of the way through the last cadence, not halfway
  const longMid = eastAtDisplayTime(longBoundary, T0 + PARKED_S * 1000 + LONG_BOUNDARY_MS / 2)
  const rampShare = (LONG_BOUNDARY_MS / 2 - (LONG_BOUNDARY_MS - VNAS_CADENCE_MS)) / VNAS_CADENCE_MS
  expect(Math.abs(longMid / (BOUNDARY_STEP_M * rampShare) - 1), '1500 ms bracket: share off the ramp').toBeLessThanOrEqual(
    BOUNDARY_TOLERANCE,
  )
})
