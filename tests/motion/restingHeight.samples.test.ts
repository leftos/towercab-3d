// @vitest-environment node
/** Plays no flight: each case feeds its samples to the store itself. */
import { describe, expect, it, vi } from 'vitest'
import {
  DROP_CONTACT_EASE_MS,
  DROP_CONTACT_REST_DROP_HEIGHT_METERS,
  RESTING_HEIGHT_EASE_MS,
  RESTING_HEIGHT_MAX_SAMPLES_PER_CALLSIGN,
  RESTING_HEIGHT_SAMPLE_WINDOW,
} from '@/constants'
import type { AircraftDataSource, AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'
import type { PilotData } from '@/types/vatsim'
import { FT, LEARNED_TOUCHDOWN_LAG_MAX_S, frames, landingVnasSample, stoppedVnasSample, typed } from './restingHeightRig'

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => unknown) => {
      fn()
    },
    useState: <T>(v: T) => [v, () => {}],
  }
  return { ...api, default: api }
})

// Loaded here, where collection has no timeout (tests/setup/hookBudget.ts); vnasStore goes first, as in harness.ts.
await import('@/stores/vnasStore')
await import('@/stores/aircraftTimelineStore')

/** What `updateContact` reads of a frame with a height and nothing else, as these cases drive it. */
const heightOnly = (heightAboveGround: number, aircraftType: string | null, displayTime: number) => ({
  heightAboveGround,
  aircraftType,
  displayTime,
  settleRun: undefined,
  bracketStartStopped: false,
  displayAnchorOffsetMs: 0,
})

it.each([
  [0.5, 0.5],
  [1, 1],
])('the ease without a resting height is at the same progress %s of its time at 20 fps and at 40 fps', async (part, expected) => {
  const { transitionProgress } = await import('@/hooks/interpolation/clampTransition')
  const progressAt = (frameMs: number) => {
    const transition = { progress: 0, easeStartedAt: 0 }
    for (let t = frameMs; t <= part * DROP_CONTACT_EASE_MS; t += frameMs) {
      transition.progress = transitionProgress(transition, t)
    }
    return transition.progress
  }
  expect(progressAt(50), 'at 20 fps').toBeCloseTo(expected, 9)
  expect(progressAt(25), 'at 40 fps').toBeCloseTo(expected, 9)
})

it("an aircraft decides contact by its own resting height, not its type's", async () => {
  // No scenario flies this type, so the two aircraft below are the only ones to teach it
  const type = 'A20N'
  const metadata: AircraftMetadata = { cid: 1, aircraftType: type, transponder: '1200', departure: null, arrival: null }
  const store = (await import('@/stores/aircraftTimelineStore')).useAircraftTimelineStore.getState()
  for (let t = 0; t < 9; t++) store.addObservation('REST9', stoppedVnasSample(t, 9), metadata)
  for (let t = 0; t < 3; t++) store.addObservation('REST0', stoppedVnasSample(t, 0), metadata)
  const updateContact = (await import('@/hooks/interpolation/groundContact')).updateContact
  // 6 ft over its own 0 ft is out of contact; over the type's 9 ft (in force beside three 9s and three 0s) it is -3 ft, in it
  expect(updateContact('REST0', heightOnly(6 * FT, type, 0)), 'REST0 at a raw 6 ft').toBe(false)
  expect(updateContact('REST9', heightOnly(6 * FT, type, 0)), 'REST9 at a raw 6 ft').toBe(true)
})

/** A stationary sample at second `t` from `source`, reporting `heightFt`; only a vNAS sample reports a height. */
function stoppedSample(source: AircraftDataSource, t: number, heightFt = 0): AircraftObservation {
  const observation: AircraftObservation = { ...stoppedVnasSample(t, heightFt), source }
  if (source !== 'vnas') delete observation.heightAboveGround
  return observation
}

/** A vNAS sample at second `t` of an aircraft rolling too fast to be a resting-height sample. */
const rollingVnasSample = (t: number): AircraftObservation => ({ ...stoppedVnasSample(t, 0), groundspeed: 10 })

const timelineStore = async () => (await import('@/stores/aircraftTimelineStore')).useAircraftTimelineStore
const restOf = async (callsign: string, type: string | null) =>
  (await import('@/utils/aircraft/restingHeight')).restingHeightFor(callsign, type)
// NaN while none is learned, so a closeness check cannot pass on null
const learnedRestOf = async (callsign: string, type: string | null) => (await restOf(callsign, type)) ?? Number.NaN

/**
 * Teach a type 9 ft through its own callsign, so an aircraft of that type that forgets its own 0 ft reads 9 ft: three
 * 0 ft samples of the aircraft beside the teacher's three leave the type at 9 ft, the one of the two middle in force.
 */
async function teachType(type: string): Promise<void> {
  const store = await timelineStore()
  for (let t = 0; t < 9; t++) store.getState().addObservation(`TEACH${type}`, stoppedSample('vnas', t, 9), typed(type))
}

/**
 * Teach `type` a resting height of `ft` through parked samples that fill its sample window: enough aircraft named after
 * `teacher`, each giving the share of the window one callsign may hold.
 */
async function teachTypeAt(teacher: string, type: string, ft: number): Promise<void> {
  const store = await timelineStore()
  for (let i = 0; i < RESTING_HEIGHT_SAMPLE_WINDOW; i++) {
    const callsign = `${teacher}${Math.floor(i / RESTING_HEIGHT_MAX_SAMPLES_PER_CALLSIGN) + 1}`
    const t = i % RESTING_HEIGHT_MAX_SAMPLES_PER_CALLSIGN
    store.getState().addObservation(callsign, stoppedSample('vnas', t, ft), typed(type))
  }
}

/**
 * Land `callsign` of `type` on 1 Hz vNAS samples from second `fromS`, driving `updateContact` once per sample with the
 * frame the timeline store draws at its instant (`getInterpolatedState`): the settle run and the last two heights
 * ending at the sample.
 *
 * @returns Per sample, whether it is in contact and what is taken off its drawn height before any ease (m)
 */
async function landOnSamples(
  callsign: string,
  type: string,
  heightsFt: number[],
  fromS: number,
): Promise<{ inContact: boolean; offset: number }[]> {
  const store = await timelineStore()
  const { restOffsetTarget } = await import('@/hooks/interpolation/restOffset')
  const { updateContact } = await import('@/hooks/interpolation/groundContact')
  const drawnAt = (now: number) => store.getState().getInterpolatedState(callsign, now)
  return heightsFt.map((ft, i) => {
    const observation = landingVnasSample(fromS + i, ft)
    store.getState().addObservation(callsign, observation, typed(type))
    // Display time trails the clock by the display delay, which a frame drawn at the sample's instant measures
    const lag = observation.observedAt - (drawnAt(observation.observedAt)?.displayTime ?? Number.NaN)
    const frame = drawnAt(observation.observedAt + lag)
    if (frame === null || frame.displayTime !== observation.observedAt) {
      throw new Error(`${callsign} is not drawn at its sample ${fromS + i} s in (display time ${frame?.displayTime})`)
    }
    const inContact = updateContact(callsign, frame) === true
    const target = restOffsetTarget(callsign, frame)
    return { inContact, offset: target.rest * target.share }
  })
}

// QXE504's landing (tc3d246 live round 4): an E75L whose own simulator rests at 0.24 ft, while other E75Ls taught
// 6.78 ft
const QXE504_FT = [14.96, 8.5, 5.43, 2.87, 1.07, 0.77, 0.54]
const E75L_TYPE_REST_FT = 6.78
// An A320 resting at 9.1 ft lands, touching down on the 9.1 ft sample 3 s in
const A320_LANDING_FT = [20, 15, 11, 9.1, 9.2, 9.1]

describe("a resting height learned only from the aircraft's type (TC3D-397)", () => {
  it('lets an aircraft resting elsewhere enter contact only once it settles, and is not taken off its drawn height', async () => {
    const store = await timelineStore()
    for (let t = 0; t < 9; t++) {
      store.getState().addObservation('TEACHE75L', stoppedSample('vnas', t, E75L_TYPE_REST_FT), typed('E75L'))
    }
    const samples = await landOnSamples('QXE504', 'E75L', QXE504_FT, 0)
    // 8.5 and 5.43 ft are under the type's 6.78 ft plus the 3 ft entry
    expect(samples[1].inContact, 'in contact at 8.5 ft').toBe(false)
    expect(samples[2].inContact, 'in contact at 5.43 ft').toBe(false)
    // 0.77 and 0.54 ft are 0.23 ft apart but not within 1 ft of 6.78 ft, so lane B's settle on 2.87-0.54 ft enters
    expect(samples[samples.length - 1].inContact, 'in contact at the last sample, 0.54 ft').toBe(true)
    expect(samples[1].offset, 'taken off the drawn height at 8.5 ft (m)').toBe(0)
    expect(samples[2].offset, 'taken off the drawn height at 5.43 ft (m)').toBe(0)
  })

  it(`lets an aircraft resting at it enter contact within ${LEARNED_TOUCHDOWN_LAG_MAX_S} s of touchdown`, async () => {
    await teachType('A320')
    // Touchdown on the 9.1 ft sample, 3 s in
    const samples = await landOnSamples('ROLL397', 'A320', A320_LANDING_FT, 0)
    const first = samples.findIndex((s) => s.inContact)
    expect(first, 'a sample in contact').toBeGreaterThanOrEqual(0)
    expect(first - 3, 'seconds from touchdown to contact').toBeLessThanOrEqual(LEARNED_TOUCHDOWN_LAG_MAX_S)
    expect(samples[samples.length - 1].offset / FT, 'taken off the drawn height once settled (ft)').toBeCloseTo(9, 9)
  })

  it('drops a confirmation when the type changes, until two of its own samples confirm the new type', async () => {
    await teachTypeAt('SWAPTEACHA', 'A320', 9)
    await teachTypeAt('SWAPTEACHB', 'B77L', 13.6)
    const landed = await landOnSamples('SWAP397', 'A320', A320_LANDING_FT, 0)
    expect(landed[landed.length - 1].offset / FT, 'taken off as a confirmed A320 (ft)').toBeCloseTo(9, 9)
    // The simulator swaps to a B77L on the runway, still resting at 9.1 ft, then lifts off past 15 ft
    const swapped = await landOnSamples('SWAP397', 'B77L', [9.1, 15, 13.5, 13.6], A320_LANDING_FT.length)
    expect(swapped[0].offset / FT, 'taken off at 9.1 ft as a B77L (ft)').toBeLessThanOrEqual(9.1 + 1e-6)
    // 15 ft is 1.4 ft over the B77L's 13.6 ft but 5.9 ft over the 9.1 ft it rested at
    expect(swapped[1].inContact, 'in contact at 15 ft as a B77L').toBe(false)
    expect(swapped[1].offset / FT, 'taken off at 15 ft as a B77L (ft)').toBeLessThanOrEqual(9.1 + 1e-6)
    expect(swapped[3].offset / FT, 'taken off once 13.5 and 13.6 ft confirm the B77L (ft)').toBeCloseTo(13.6, 9)
  })

  it("drops a confirmation when other aircraft of the type move the type's resting height over 1 ft", async () => {
    await teachTypeAt('MOVETEACHA', 'A320', 9)
    const landed = await landOnSamples('MOVE397', 'A320', A320_LANDING_FT, 0)
    expect(landed[landed.length - 1].offset / FT, 'taken off as a confirmed A320 (ft)').toBeCloseTo(9, 9)
    await teachTypeAt('MOVETEACHB', 'A320', 11)
    expect(await learnedRestOf('NONE397', 'A320'), "the A320's resting height after the move (m)").toBeCloseTo(11 * FT, 9)
    const rolling = await landOnSamples('MOVE397', 'A320', [9.1, 9.1], A320_LANDING_FT.length)
    // Its own 9.1 ft samples are 1.9 ft under the A320's 11 ft, so they confirm nothing
    for (const [i, s] of rolling.entries()) {
      expect(s.offset / FT, `taken off at its ${i + 1}th 9.1 ft sample after the move (ft)`).toBeLessThanOrEqual(9.1 + 1e-6)
    }
  })

  it("drops a confirmation when the type changes to one whose resting height is within 1 ft of the confirmed one", async () => {
    await teachTypeAt('KEYTEACHA', 'A320', 9)
    await teachTypeAt('KEYTEACHB', 'A21N', 9.8)
    const landed = await landOnSamples('KEY397', 'A320', A320_LANDING_FT, 0)
    expect(landed[landed.length - 1].offset / FT, 'taken off as a confirmed A320 (ft)').toBeCloseTo(9, 9)
    // The A21N's 9.8 ft is 0.8 ft over the A320's confirmed 9 ft; its own 8.6 ft samples are 1.2 ft under it
    const swapped = await landOnSamples('KEY397', 'A21N', [8.6, 8.6], A320_LANDING_FT.length)
    for (const [i, s] of swapped.entries()) {
      expect(s.offset / FT, `taken off at its ${i + 1}th 8.6 ft sample as an A21N (ft)`).toBeLessThanOrEqual(9.2 + 1e-6)
    }
  })
})

/** A frame as `updateContact` reads it, its last two heights (ft) the pair a type resting height settles on. */
const typeFrame = (
  heightFt: number,
  aircraftType: string,
  displayTime: number,
  lastTwoFt: [number, number],
  anchorOffsetMs = 0,
) => ({
  heightAboveGround: heightFt * FT,
  aircraftType,
  displayTime,
  settleRun: undefined,
  bracketStartStopped: false,
  displayAnchorOffsetMs: anchorOffsetMs,
  lastTwoHeights: { previous: lastTwoFt[0] * FT, newest: lastTwoFt[1] * FT },
})

/** What is taken off an aircraft's drawn reported height before any ease (m): `restOffsetTarget`. */
async function restOffsetFor(callsign: string, type: string, heightFt: number): Promise<number> {
  const { restOffsetTarget } = await import('@/hooks/interpolation/restOffset')
  const target = restOffsetTarget(callsign, { heightAboveGround: heightFt * FT, aircraftType: type })
  return target.rest * target.share
}

describe('a confirmed type resting height and a seek', () => {
  it('keeps it on a frame whose display time and anchor offset move together by 3 s', async () => {
    const type = 'A325'
    await teachTypeAt('ANCHORTEACH', type, 9)
    const { updateContact } = await import('@/hooks/interpolation/groundContact')
    const callsign = 'ANCHOR397'
    expect(updateContact(callsign, typeFrame(9.1, type, 0, [9.1, 9.1])), 'in contact at rest').toBe(true)
    expect(await restOffsetFor(callsign, type, 9.1), 'confirmed at rest: the type resting height (m)').toBeCloseTo(
      9 * FT,
      9,
    )
    // One frame 3 s on: display time and its anchor offset moved together, so it is no seek; the pair settles on nothing
    expect(updateContact(callsign, typeFrame(12, type, 3000, [15, 16], 3000)), 'in contact at 12 ft').toBe(true)
    expect(await restOffsetFor(callsign, type, 12), 'kept through the anchor-corrected move (m)').toBeCloseTo(9 * FT, 9)
    // One ordinary step after the anchor move: the kept confirmation holds the moved anchor offset
    expect(updateContact(callsign, typeFrame(12, type, 3100, [15, 16], 3000)), 'in contact a step on').toBe(true)
    expect(await restOffsetFor(callsign, type, 12), 'kept a step after the move (m)').toBeCloseTo(9 * FT, 9)
  })

  it('drops it on a frame whose display time alone moves by 3 s', async () => {
    const type = 'A326'
    await teachTypeAt('SEEKTEACH', type, 9)
    const { updateContact } = await import('@/hooks/interpolation/groundContact')
    const callsign = 'SEEK397'
    expect(updateContact(callsign, typeFrame(9.1, type, 0, [9.1, 9.1])), 'in contact at rest').toBe(true)
    expect(await restOffsetFor(callsign, type, 9.1), 'confirmed at rest: the type resting height (m)').toBeCloseTo(
      9 * FT,
      9,
    )
    // Display time alone moves 3 s on with the anchor offset unmoved: a seek. At 60 ft raw out of contact, under the
    // 100 ft drop height, nothing is taken off only if the seek dropped the confirmation
    expect(updateContact(callsign, typeFrame(60, type, 3000, [60, 60])), 'out of contact at 60 ft raw').toBe(false)
    expect(await restOffsetFor(callsign, type, 60), 'dropped by the seek (m)').toBe(0)
  })
})

// Rest at 9.1 ft, a 10 ft/s climb through 100 ft to 139 ft and back down, then rest at 9.1 ft again (1 Hz samples, ft)
const TYPE_REST_SAMPLES_FT = [9.1, 9.1, 9.1, 9.1]
const TYPE_CLIMB_UP_FT = [19, 29, 39, 49, 59, 69, 79, 89, 99, 109, 119, 129, 139]
const TYPE_CLIMB_DOWN_FT = TYPE_CLIMB_UP_FT.slice(0, -1).reverse()
const TYPE_CLIMB_FT = [...TYPE_REST_SAMPLES_FT, ...TYPE_CLIMB_UP_FT, ...TYPE_CLIMB_DOWN_FT, ...TYPE_REST_SAMPLES_FT]
// Sample index of the first and the second rest sample after the descent, whose pair confirms the type's height again
const TYPE_REST_AGAIN_INDEX = TYPE_REST_SAMPLES_FT.length + TYPE_CLIMB_UP_FT.length + TYPE_CLIMB_DOWN_FT.length

// 140 kt east along the 37.72 degree parallel, in degrees of longitude a second, so no bracket starts stopped
const MOVING_LONGITUDE_DEG_PER_S = (140 * 1852) / 3600 / (111_320 * Math.cos((37.72 * Math.PI) / 180))

/** A moving vNAS sample at second `t` reporting `heightFt` above ground, at 1000 m up so no ground blend applies. */
function movingSample(t: number, heightFt: number): AircraftObservation {
  return {
    ...stoppedVnasSample(t, heightFt),
    longitude: -122.22 + t * MOVING_LONGITUDE_DEG_PER_S,
    groundspeed: 140,
    altitude: 1000 + heightFt * FT,
  }
}

// Drawn frames come at least this far apart (ms)
const LOOP_FRAME_MS = Math.ceil(1000 / 60)

/** A frame of the interpolation loop: its drawn time, raw height (ft), what is taken off the reported height (m). */
interface DrawnRestFrame {
  time: number
  rawFt: number
  offsetM: number
  inContact: boolean | null
}

/**
 * Draw an aircraft live at 60 Hz over 1 Hz moving vNAS samples `heightsFt`, its type taught 9 ft first, to 3 s past
 * the last sample. Returns the frames the loop draws.
 */
async function drawTypeClimb(callsign: string, type: string, heightsFt: number[]): Promise<DrawnRestFrame[]> {
  vi.resetModules()
  const { recordRestingSample } = await import('@/utils/aircraft/restingHeight')
  for (let i = 0; i < 3; i++) recordRestingSample(`${type}TEACH`, type, 9 * FT, 0, 'vnas')
  await import('@/stores/vnasStore')
  const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
  const { useVatsimStore } = await import('@/stores/vatsimStore')
  const { useAircraftInterpolation } = await import('@/hooks/useAircraftInterpolation')
  const previousRaf = globalThis.requestAnimationFrame
  let armed: ((t: number) => void) | null = null
  ;(globalThis as Record<string, unknown>).requestAnimationFrame = (cb: (t: number) => void) => {
    armed = cb
    return 1
  }
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    useVatsimStore.setState({ referencePosition: { latitude: 37.72, longitude: -122.22 } })
    // biome-ignore lint/correctness/useHookAtTopLevel: this is the interpolation singleton, driven outside React
    const map = useAircraftInterpolation()
    const samples = heightsFt.map((ft, i) => movingSample(i, ft))
    const metadata = typed(type)
    const store = useAircraftTimelineStore.getState()
    const base = Date.UTC(2026, 0, 1, 12, 0, 0)
    const end = base + samples.length * 1000 + 3000
    const recs: DrawnRestFrame[] = []
    let fed = 0
    for (let i = 0; base + Math.round((i * 1000) / 60) <= end; i++) {
      const now = base + Math.round((i * 1000) / 60)
      vi.setSystemTime(now)
      while (fed < samples.length && samples[fed].receivedAt <= now) {
        store.addObservation(callsign, samples[fed++], metadata)
      }
      const cb = armed
      armed = null
      if (!cb) throw new Error('interpolation loop did not re-arm requestAnimationFrame')
      cb(0)
      const entry = map.get(callsign)
      if (entry === undefined) continue
      const raw = entry.heightAboveGround
      recs.push({
        time: entry.displayTime - base,
        rawFt: raw === null ? Number.NaN : raw / FT,
        offsetM: entry.reportedAltitude - entry.interpolatedAltitude,
        inContact: entry.inContact,
      })
    }
    return recs
  } finally {
    globalThis.requestAnimationFrame = previousRaf
    vi.useRealTimers()
  }
}

describe('a confirmed type resting height on a climb and a contact hold', () => {
  it('keeps it out of contact at 60 ft raw', async () => {
    const type = 'A328'
    await teachTypeAt('SIXTYTEACH', type, 9)
    const { updateContact } = await import('@/hooks/interpolation/groundContact')
    const callsign = 'SIXTY397'
    expect(updateContact(callsign, typeFrame(9.1, type, 0, [9.1, 9.1])), 'in contact at rest').toBe(true)
    expect(updateContact(callsign, typeFrame(60, type, 1000, [9.1, 60])), 'out of contact at 60 ft raw').toBe(false)
    expect(await restOffsetFor(callsign, type, 60), 'taken off at 60 ft raw: the whole type height (m)').toBeCloseTo(
      9 * FT,
      9,
    )
  })

  it('keeps it while a contact hold holds the aircraft in contact at 150 ft', async () => {
    const type = 'A329'
    await teachTypeAt('HOLDTEACH', type, 9)
    const { updateContact } = await import('@/hooks/interpolation/groundContact')
    const callsign = 'HOLD397'
    expect(updateContact(callsign, typeFrame(9.1, type, 0, [9.1, 9.1])), 'in contact at rest').toBe(true)
    // A stopped bracket's exit starts a contact hold, which keeps it in contact past 100 ft
    const burst = { ...typeFrame(150, type, 1000, [9.1, 150]), bracketStartStopped: true }
    expect(updateContact(callsign, burst), 'held in contact at 150 ft').toBe(true)
    expect(await restOffsetFor(callsign, type, 150), 'kept through the hold: the whole type height (m)').toBeCloseTo(
      9 * FT,
      9,
    )
    const held = { ...typeFrame(150, type, 1166, [150, 150]), bracketStartStopped: true }
    expect(updateContact(callsign, held), 'still held a frame on').toBe(true)
    expect(await restOffsetFor(callsign, type, 150), 'still kept a frame on (m)').toBeCloseTo(9 * FT, 9)
  })

  it('drops it above 100 ft out of contact, easing it out over 0.25 s, and confirms it again at rest', async () => {
    const recs = await drawTypeClimb('CLIMB397', 'A327', TYPE_CLIMB_FT)
    const restM = 9 * FT
    const drop = recs.findIndex((r) => r.rawFt > DROP_CONTACT_REST_DROP_HEIGHT_METERS / FT)
    expect(drop, 'a frame above 100 ft raw').toBeGreaterThan(0)
    const sixty = recs.slice(0, drop).filter((r) => r.rawFt >= 55 && r.rawFt <= 65)
    expect(sixty.length, 'frames climbing through 60 ft raw').toBeGreaterThan(30)
    for (const r of sixty) {
      expect(r.inContact, `in contact at ${r.rawFt.toFixed(1)} ft raw`).toBe(false)
      expect(r.offsetM, `taken off at ${r.rawFt.toFixed(1)} ft raw: the confirmed height (m)`).toBeCloseTo(restM, 6)
    }
    // The frame above 100 ft out of contact drops it: that frame still takes off all of it, then it eases out
    const dropped = recs[drop]
    expect(dropped.inContact, 'in contact above 100 ft raw').toBe(false)
    expect(dropped.offsetM, 'taken off on the drop frame: still the confirmed height (m)').toBeCloseTo(restM, 6)
    const during = recs.slice(drop).filter((r) => r.time - dropped.time <= RESTING_HEIGHT_EASE_MS)
    let largestStep = 0
    for (let i = 1; i < during.length; i++) {
      largestStep = Math.max(largestStep, Math.abs(during[i].offsetM - during[i - 1].offsetM))
    }
    expect(largestStep, `largest step ${largestStep.toFixed(4)} m while easing out`).toBeLessThanOrEqual(
      (restM * LOOP_FRAME_MS) / RESTING_HEIGHT_EASE_MS + 1e-6,
    )
    const eased = recs.filter(
      (r) => r.time - dropped.time >= RESTING_HEIGHT_EASE_MS && r.time < TYPE_REST_AGAIN_INDEX * 1000,
    )
    expect(eased.length, 'frames once eased and before the aircraft is back at rest').toBeGreaterThan(120)
    const off = eased.reduce((m, r) => Math.max(m, Math.abs(r.offsetM)), 0)
    expect(off, `taken off once eased: ${off.toFixed(6)} m`).toBeLessThanOrEqual(1e-6)
    // Two samples back at rest confirm the type resting height again
    const from = (TYPE_REST_AGAIN_INDEX + 1) * 1000 + RESTING_HEIGHT_EASE_MS
    const again = recs.filter((r) => r.time >= from)
    expect(again.length, 'frames after the two rest samples and the ease').toBeGreaterThan(120)
    const gone = again.reduce((m, r) => Math.max(m, Math.abs(r.offsetM - restM)), 0)
    expect(gone, `taken off again at rest: ${gone.toFixed(6)} m off the type height`).toBeLessThanOrEqual(1e-6)
    expect(again.filter((r) => r.inContact === true).length, 'frames in contact again at rest').toBe(again.length)
  })
})

/** Each case below flies its own callsign and types, which no scenario teaches. */
describe("a vNAS aircraft's type while VATSIM files another", () => {
  it('a vNAS/VATSIM type flip keeps the vNAS type and its own resting height', async () => {
    const store = await timelineStore()
    const typeOf = () => store.getState().timelines.get('WAT2918')?.metadata.aircraftType ?? null
    for (let t = 0; t < 9; t++) store.getState().addObservation('B77LREST', stoppedSample('vnas', t, 13.6), typed('B77L'))
    await teachType('B77W')
    for (let t = 0; t < 3; t++) store.getState().addObservation('WAT2918', stoppedSample('vnas', t, 0), typed('B77W'))
    for (let t = 3; t <= 60; t++) {
      if (t % 15 === 0) {
        const observation = stoppedSample('vatsim', t + 0.5)
        store.getState().addObservationBatch([{ callsign: 'WAT2918', observation, metadata: typed('B77L') }])
      } else {
        store.getState().addObservation('WAT2918', rollingVnasSample(t), typed('B77W'))
      }
      expect(typeOf(), `the type at ${t} s`).toBe('B77W')
      expect(await learnedRestOf('WAT2918', typeOf()), `its resting height at ${t} s`).toBeCloseTo(0, 9)
    }
    const { updateContact } = await import('@/hooks/interpolation/groundContact')
    // Over its own 0 ft, 6 ft is out of contact; over B77W's 9 ft it would be -3 ft, in contact
    expect(updateContact('WAT2918', heightOnly(6 * FT, typeOf(), 0)), 'WAT2918 at a raw 6 ft').toBe(false)
  })

  it("vNAS samples feed the vNAS type's pool while VATSIM reports another type", async () => {
    const store = await timelineStore()
    store.getState().addObservation('POOL370', stoppedSample('vnas', 0, 7), typed('B744'))
    const observation = stoppedSample('vatsim', 0.5)
    store.getState().addObservationBatch([{ callsign: 'POOL370', observation, metadata: typed('B748') }])
    for (let t = 1; t < 3; t++) store.getState().addObservation('POOL370', stoppedSample('vnas', t, 7), typed(null))
    expect(await restOf('NONE370', 'B744'), "the vNAS type's").toBeCloseTo(7 * FT, 9)
    expect(await restOf('NONE370', 'B748'), "the flight-plan type's").toBeNull()
  })

  it('a vNAS sim swap forgets the resting height', async () => {
    const store = await timelineStore()
    const fileB762 = (t: number) => {
      const observation = stoppedSample('vatsim', t)
      store.getState().addObservationBatch([{ callsign: 'SWAP370', observation, metadata: typed('B762') }])
    }
    fileB762(0)
    for (let t = 1; t < 4; t++) store.getState().addObservation('SWAP370', stoppedSample('vnas', t, 0), typed('B762'))
    expect(await learnedRestOf('SWAP370', 'B762'), 'before the swap').toBeCloseTo(0, 9)
    store.getState().addObservation('SWAP370', stoppedSample('vnas', 4, 0), typed('B763'))
    expect(await restOf('SWAP370', 'B763'), 'after the swap').toBeNull()
    fileB762(4.5)
    expect(store.getState().timelines.get('SWAP370')?.metadata.aircraftType, 'the drawn type').toBe('B763')
    expect(await restOf('SWAP370', 'B763'), 'after the next flight plan').toBeNull()
  })

  it('a VATSIM refile while vNAS reports forgets nothing and keeps the drawn type', async () => {
    const store = await timelineStore()
    const file = (t: number, type: string) => {
      const observation = stoppedSample('vatsim', t)
      store.getState().addObservationBatch([{ callsign: 'REFILE370', observation, metadata: typed(type) }])
    }
    await teachType('A332')
    file(0, 'A332')
    for (let t = 1; t < 4; t++) store.getState().addObservation('REFILE370', stoppedSample('vnas', t, 0), typed('A332'))
    file(4, 'A333')
    expect(store.getState().timelines.get('REFILE370')?.metadata.aircraftType, 'the drawn type').toBe('A332')
    expect(await learnedRestOf('REFILE370', 'A332'), 'its resting height').toBeCloseTo(0, 9)
  })

  it('a VATSIM refile after vNAS has gone silent forgets nothing and keeps the vNAS type', async () => {
    const store = await timelineStore()
    const file = (t: number, type: string) => {
      const observation = stoppedSample('vatsim', t)
      store.getState().addObservationBatch([{ callsign: 'STALE370', observation, metadata: typed(type) }])
    }
    await teachType('A342')
    file(0, 'A342')
    for (let t = 1; t < 4; t++) store.getState().addObservation('STALE370', stoppedSample('vnas', t, 0), typed('A342'))
    file(15, 'A342')
    file(40, 'A343')
    expect(store.getState().timelines.get('STALE370')?.metadata.aircraftType, 'the drawn type').toBe('A342')
    expect(await learnedRestOf('STALE370', 'A342'), 'its resting height').toBeCloseTo(0, 9)
  })

  it('a VATSIM refile of an aircraft vNAS never named forgets and draws the new type', async () => {
    const store = await timelineStore()
    const file = (t: number, type: string) => {
      const observation = stoppedSample('vatsim', t)
      store.getState().addObservationBatch([{ callsign: 'UNNAMED370', observation, metadata: typed(type) }])
    }
    await teachType('A346')
    file(0, 'A346')
    for (let t = 1; t < 4; t++) store.getState().addObservation('UNNAMED370', stoppedSample('vnas', t, 0), typed(null))
    expect(await learnedRestOf('UNNAMED370', 'A346'), 'before the refile').toBeCloseTo(0, 9)
    file(4, 'A345')
    expect(store.getState().timelines.get('UNNAMED370')?.metadata.aircraftType, 'the drawn type').toBe('A345')
    expect(await restOf('UNNAMED370', 'A345'), 'after the refile').toBeNull()
  })

  it('vNAS going silent keeps the vNAS type and its resting height while VATSIM files another', async () => {
    const store = await timelineStore()
    const typeOf = () => store.getState().timelines.get('QUIET370')?.metadata.aircraftType ?? null
    const file = (t: number) => {
      const observation = stoppedSample('vatsim', t)
      store.getState().addObservationBatch([{ callsign: 'QUIET370', observation, metadata: typed('A359') }])
    }
    await teachType('A35K')
    file(0)
    for (let t = 1; t < 4; t++) store.getState().addObservation('QUIET370', stoppedSample('vnas', t, 0), typed('A35K'))
    // The last vNAS sample is at 3 s, so the last batch arrives after 62 s of vNAS silence
    for (let t = 15; t <= 65; t += 10) {
      file(t)
      expect(typeOf(), `the drawn type at ${t} s`).toBe('A35K')
      expect(await learnedRestOf('QUIET370', typeOf()), `its resting height at ${t} s`).toBeCloseTo(0, 9)
    }
  })

  it("the second source's first appearance with another type is not a change", async () => {
    const store = await timelineStore()
    await teachType('B39M')
    for (let t = 0; t < 3; t++) store.getState().addObservation('FIRST370', stoppedSample('vnas', t, 0), typed('B39M'))
    const observation = stoppedSample('vatsim', 3)
    store.getState().addObservationBatch([{ callsign: 'FIRST370', observation, metadata: typed('B38M') }])
    expect(store.getState().timelines.get('FIRST370')?.metadata.aircraftType, 'the drawn type').toBe('B39M')
    expect(await learnedRestOf('FIRST370', 'B39M'), 'its resting height').toBeCloseTo(0, 9)
  })

  it('a placeholder between two vNAS types keeps the drawn type through it', async () => {
    const store = await timelineStore()
    await teachType('E170')
    for (let t = 0; t < 3; t++) store.getState().addObservation('UNKN370', stoppedSample('vnas', t, 0), typed('E170'))
    store.getState().addObservation('UNKN370', stoppedSample('vnas', 3, 0), typed('UNKN'))
    expect(store.getState().timelines.get('UNKN370')?.metadata.aircraftType, 'the drawn type').toBe('E170')
    expect(await learnedRestOf('UNKN370', 'E170'), 'its resting height').toBeCloseTo(0, 9)
  })

  it('a placeholder between two vNAS types forgets the resting height at the second type', async () => {
    const store = await timelineStore()
    for (let t = 0; t < 3; t++) store.getState().addObservation('SWAP2370', stoppedSample('vnas', t, 0), typed('E190'))
    store.getState().addObservation('SWAP2370', stoppedSample('vnas', 3, 0), typed('UNKN'))
    store.getState().addObservation('SWAP2370', stoppedSample('vnas', 4, 0), typed('E195'))
    expect(store.getState().timelines.get('SWAP2370')?.metadata.aircraftType, 'the drawn type').toBe('E195')
    expect(await restOf('SWAP2370', 'E195'), 'its resting height').toBeNull()
  })

  it('VATSIM and RealTraffic types alternating on an aircraft vNAS never named forget nothing', async () => {
    const store = await timelineStore()
    const typeOf = () => store.getState().timelines.get('MIXED370')?.metadata.aircraftType ?? null
    const report = (source: AircraftDataSource, t: number, type: string) => {
      const observation = stoppedSample(source, t)
      store.getState().addObservationBatch([{ callsign: 'MIXED370', observation, metadata: typed(type) }])
    }
    await teachType('B37M')
    await teachType('B3XM')
    report('vatsim', 0, 'B37M')
    for (let t = 1; t < 4; t++) store.getState().addObservation('MIXED370', stoppedSample('vnas', t, 0), typed(null))
    // vNAS never names a type here, so each source's report is compared with that source's own last type only
    for (let t = 40; t < 46; t++) {
      if (t % 2 === 0) report('realtraffic', t, 'B3XM')
      else report('vatsim', t, 'B37M')
      expect(typeOf(), `the drawn type at ${t} s`).toBe(t % 2 === 0 ? 'B3XM' : 'B37M')
      expect(await learnedRestOf('MIXED370', typeOf()), `its resting height at ${t} s`).toBeCloseTo(0, 9)
    }
  })

  it("vNAS naming its first type after VATSIM's is not a change", async () => {
    const store = await timelineStore()
    await teachType('CRJ9')
    const observation = stoppedSample('vatsim', 0)
    store.getState().addObservationBatch([{ callsign: 'LATE370', observation, metadata: typed('CRJ7') }])
    for (let t = 1; t < 4; t++) store.getState().addObservation('LATE370', stoppedSample('vnas', t, 0), typed(null))
    store.getState().addObservation('LATE370', rollingVnasSample(4), typed('CRJ9'))
    expect(store.getState().timelines.get('LATE370')?.metadata.aircraftType, 'the drawn type').toBe('CRJ9')
    expect(await learnedRestOf('LATE370', 'CRJ9'), 'its resting height').toBeCloseTo(0, 9)
  })

  it('a vNAS drop of an aircraft VATSIM still lists keeps the vNAS type and its resting height', async () => {
    const store = await timelineStore()
    const { useVatsimStore } = await import('@/stores/vatsimStore')
    await teachType('B78X')
    for (let t = 0; t < 3; t++) store.getState().addObservation('KEEP370', stoppedSample('vnas', t, 0), typed('B78X'))
    const flightPlan = { aircraft_short: 'B789' } as PilotData['flight_plan']
    const pilot = { callsign: 'KEEP370', cid: 1, latitude: 37.72, longitude: -122.22, altitude: 30, heading: 90 }
    useVatsimStore.setState({
      allPilots: [{ ...pilot, groundspeed: 0, transponder: '1200', flight_plan: flightPlan } as PilotData],
      lastVatsimTimestamp: stoppedVnasSample(10, 0).observedAt,
      isPolling: true,
      lastUpdate: new Date(),
    })
    try {
      store.getState().dropSourceObservations('vnas', ['KEEP370'])
      const kept = store.getState().timelines.get('KEEP370')
      expect(kept?.observations.map((o) => o.source), 'the kept timeline').toEqual(['vatsim'])
      expect(kept?.metadata.aircraftType, 'the drawn type').toBe('B78X')
      expect(await learnedRestOf('KEEP370', 'B78X'), 'its resting height').toBeCloseTo(0, 9)
    } finally {
      useVatsimStore.setState({ allPilots: [], lastVatsimTimestamp: 0, isPolling: false, lastUpdate: null })
    }
  })

  it('a callsign dropped with its vNAS feed and seen again forgets the type vNAS named', async () => {
    const store = await timelineStore()
    for (let t = 0; t < 3; t++) store.getState().addObservation('DROP370', stoppedSample('vnas', t, 0), typed('B788'))
    store.getState().dropSourceObservations('vnas', ['DROP370'])
    expect(store.getState().timelines.has('DROP370'), 'its timeline').toBe(false)
    expect(await restOf('DROP370', null), 'its resting height').toBeNull()
    store.getState().addObservation('DROP370', stoppedSample('vnas', 10, 0), typed(null))
    expect(store.getState().timelines.get('DROP370')?.metadata.aircraftType, 'the drawn type').toBeNull()
  })

  it('a single vNAS sample is relayed with the type vNAS named, not the drawn one', async () => {
    const { registerBroadcastCallbacks } = await import('@/stores/aircraftTimelineStore')
    const store = await timelineStore()
    const relayed: (string | null)[] = []
    registerBroadcastCallbacks(
      (observations) => {
        for (const o of observations) if (o.callsign === 'RELAY370') relayed.push(o.metadata.aircraftType)
      },
      () => {},
    )
    try {
      const observation = stoppedSample('vatsim', 0)
      store.getState().addObservationBatch([{ callsign: 'RELAY370', observation, metadata: typed('B752') }])
      store.getState().addObservation('RELAY370', stoppedSample('vnas', 1, 0), typed(null))
      expect(store.getState().timelines.get('RELAY370')?.metadata.aircraftType, 'the drawn type').toBe('B752')
      expect(relayed, 'the relayed types').toEqual(['B752', null])
    } finally {
      registerBroadcastCallbacks(
        () => {},
        () => {},
      )
    }
  })
})

/** A stopped vNAS sample at second `t` and 9 ft whose groundspeed is a seed. */
const seededSample = (t: number): AircraftObservation => ({ ...stoppedSample('vnas', t, 9), groundspeedIsSeed: true })

describe('a sample whose groundspeed is only a seed', () => {
  /** Neither the aircraft nor another of its type has learned a resting height. */
  async function expectNothingLearned(callsign: string, type: string): Promise<void> {
    expect(await restOf(callsign, type), 'the aircraft').toBeNull()
    expect(await restOf('NONE753', type), 'its type').toBeNull()
  }

  async function expectNineFeetLearned(callsign: string, type: string): Promise<void> {
    expect(await learnedRestOf(callsign, type), 'the aircraft').toBeCloseTo(9 * FT, 9)
    expect(await learnedRestOf('NONE753', type), 'its type').toBeCloseTo(9 * FT, 9)
  }

  it('teaches nothing through addObservation', async () => {
    const store = await timelineStore()
    for (let t = 0; t < 3; t++) store.getState().addObservation('SEED753', seededSample(t), typed('BE20'))
    await expectNothingLearned('SEED753', 'BE20')

    for (let t = 3; t < 6; t++) store.getState().addObservation('SEED753', stoppedSample('vnas', t, 9), typed('BE20'))
    await expectNineFeetLearned('SEED753', 'BE20')
  })

  it('teaches nothing through addObservationBatch', async () => {
    const store = await timelineStore()
    const file753 = (observation: AircraftObservation) => {
      store.getState().addObservationBatch([{ callsign: 'BATCH753', observation, metadata: typed('GLF6') }])
    }
    for (let t = 0; t < 3; t++) file753(seededSample(t))
    await expectNothingLearned('BATCH753', 'GLF6')

    for (let t = 3; t < 6; t++) file753(stoppedSample('vnas', t, 9))
    await expectNineFeetLearned('BATCH753', 'GLF6')
  })

  it('teaches nothing through loadImportedTimelines', async () => {
    const store = await timelineStore()
    const load = (observations: AircraftObservation[]) => {
      const lastReceivedAt = observations[observations.length - 1].receivedAt
      const entry = { callsign: 'LOAD753', observations, metadata: typed('CL60'), lastSource: 'vnas' as const }
      store.getState().loadImportedTimelines([{ ...entry, lastReceivedAt }])
    }
    load([0, 1, 2].map(seededSample))
    await expectNothingLearned('LOAD753', 'CL60')

    load([3, 4, 5].map((t) => stoppedSample('vnas', t, 9)))
    await expectNineFeetLearned('LOAD753', 'CL60')
  })
})
