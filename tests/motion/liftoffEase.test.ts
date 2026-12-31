// @vitest-environment node
/**
 * Leaving the ground, an aircraft is drawn climbing at its own rate: what is left between the runway height it was drawn
 * at and the height it heads for closes over frame time in proportion to its size, while that height is followed.
 */
import { describe, expect, it, vi } from 'vitest'
import type { HeightPass, TerrainCorrectionState } from '@/hooks/interpolation/frameState'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import { type FrameRecord, runScenario, type ScenarioOptions } from './harness'

vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useEffect: (fn: () => void) => {
    fn()
  },
  useState: <T>(initial: T) => [initial, () => {}],
}))

const FPM_TO_MPS = 0.3048 / 60
/**
 * Contact ends 1.5 m up, over terrain drawn 9.4 m low: a smoothstep over 3 s closes those 10.9 m at 1.5 x 10.9 / 3 =
 * 5.45 m/s at most, and a straight line between two 1 Hz samples is off the climb by at most 2 m/s (CLIMB_TOLERANCE_MPS
 * in liftoffClimb.test.ts)
 */
const CLIMB_OVER_TRUE_MAX_MPS = 8
const WATCHED_BEFORE_S = 1
const WATCHED_AFTER_S = 10
/**
 * The fastest a VATSIM aircraft is drawn climbing as its contact ends (m/s): the height it heads for climbs at up to
 * 16 m/s there because of the departure blend, and the ease may add little to it. An ease that chases that height from
 * a fixed one climbs at 27 m/s
 */
const VATSIM_CLIMB_MAX_MPS = 18
/** How long after its contact ends a VATSIM aircraft's climb is watched */
const VATSIM_WATCHED_S = 0.5
/** The drawn terrain this far off where the reported altitude puts the ground (m) */
const DISAGREEMENT_M = -9.4

/** The frames of DEP1 from 1 s before its contact ends to 10 s after. */
async function liftoffFrames(options: Pick<ScenarioOptions, 'fps' | 'useVnas' | 'terrainOffsetM'>): Promise<FrameRecord[]> {
  const { frames } = await runScenario({ vnasFirst: true, durationS: 270, ...options })
  const drawn = frames.get('DEP1') ?? []
  const left = drawn.findIndex((f, i) => i > 0 && drawn[i - 1].inContact === true && f.inContact === false)
  const leftAt = drawn[left]?.frameTime ?? Number.NaN
  return drawn.filter((f) => f.frameTime >= leftAt - WATCHED_BEFORE_S && f.frameTime <= leftAt + WATCHED_AFTER_S)
}

/** The fastest drawn climb, and the most a drawn climb is over the true rate (m/s). */
function climbPeaks(drawn: FrameRecord[]): { peak: number; over: number } {
  let peak = Number.NEGATIVE_INFINITY
  let over = Number.NEGATIVE_INFINITY
  for (let i = 1; i < drawn.length; i++) {
    const climb = (drawn[i].agl - drawn[i - 1].agl) / (drawn[i].frameTime - drawn[i - 1].frameTime)
    peak = Math.max(peak, climb)
    over = Math.max(over, climb - drawn[i].truth.vs * FPM_TO_MPS)
  }
  return { peak, over }
}

const RUNS = [
  { name: 'vNAS over terrain 9.4 m low', fps: 30, useVnas: true, terrainOffsetM: DISAGREEMENT_M },
  { name: 'vNAS over terrain 9.4 m low', fps: 60, useVnas: true, terrainOffsetM: DISAGREEMENT_M },
  { name: 'vNAS over terrain 9.4 m low', fps: 144, useVnas: true, terrainOffsetM: DISAGREEMENT_M },
]
const liftoffs: { name: string; fps: number; drawn: FrameRecord[] }[] = []
for (const { name, ...options } of RUNS) liftoffs.push({ name, fps: options.fps, drawn: await liftoffFrames(options) })
const vatsimLiftoff = await liftoffFrames({ fps: 60, useVnas: false, terrainOffsetM: 0 })

it.each(liftoffs)('$name at $fps fps: the climb after liftoff does not surge', ({ fps, drawn }) => {
  expect(drawn.length, 'frames round the liftoff').toBeGreaterThan(fps * (WATCHED_BEFORE_S + WATCHED_AFTER_S) - 3)
  const { peak, over } = climbPeaks(drawn)
  expect(over, `fastest drawn climb ${peak.toFixed(1)} m/s; most over the true rate (m/s)`).toBeLessThanOrEqual(
    CLIMB_OVER_TRUE_MAX_MPS,
  )
})

it('VATSIM: the climb does not surge as contact ends', () => {
  const left = vatsimLiftoff.findIndex((f, i) => i > 0 && vatsimLiftoff[i - 1].inContact === true && f.inContact === false)
  expect(left, 'the frame contact ends on').toBeGreaterThan(0)
  const until = vatsimLiftoff[left].frameTime + VATSIM_WATCHED_S
  const watched = vatsimLiftoff.slice(left - 1).filter((f) => f.frameTime <= until)
  expect(watched.length, 'frames watched').toBeGreaterThan(30)
  expect(climbPeaks(watched).peak, 'fastest drawn climb (m/s)').toBeLessThanOrEqual(VATSIM_CLIMB_MAX_MPS)
})

// The store graph loads at the top level, where collection runs it with no timeout (tests/setup/hookBudget.ts).
await import('@/stores/vnasStore')
const { applyCorrectedHeight } = await import('@/hooks/interpolation/clampTransition')
const { sharedTerrainStateRef } = await import('@/hooks/interpolation/frameState')
const { handlePlaybackModeChange } = await import('@/hooks/interpolation/playbackMode')

const CALLSIGN = 'EASE1'
const START_MS = 10_000
/** The share of its way each frame moves an ease that runs by the frame */
const FRAME_EASE_SHARE = 0.07
const smoothstep = (x: number) => x * x * (3 - 2 * x)

interface DrawnFrame {
  /** Frame time (ms) */
  ms: number
  /** Display time (ms); the frame time when omitted */
  displayMs?: number
  /** The height the aircraft heads for (m) */
  target: number
  clamped: boolean
  /** The source's height above ground (m); none when omitted */
  heightAboveGround?: number
  /** The height on the sampled terrain (m); no sample when omitted */
  onTerrain?: number
}

/** An aircraft last drawn at `height`, on the ground when `clamped`, of a type with no resting height known. */
function aircraftAt(height: number, clamped: boolean) {
  const state: TerrainCorrectionState = {
    smoothedTerrainHeight: 0,
    prevClampState: clamped,
    transition: null,
    prevCorrectedHeight: height,
    lastFrameAt: null,
  }
  const draw = (frame: DrawnFrame): number => {
    const entry = {
      timestamp: frame.ms,
      displayTime: frame.displayMs ?? frame.ms,
      inContact: frame.clamped,
      heightAboveGround: frame.heightAboveGround ?? null,
      aircraftType: 'ZZZZ',
    } as InterpolatedAircraftState
    const pass = {
      targetHeight: frame.target,
      shouldClampToTerrain: frame.clamped,
      restOffset: 0,
      groundBlendWeight: frame.clamped ? 1 : 0,
      sampledTerrainHeight: frame.onTerrain,
      terrainClampedHeight: frame.onTerrain ?? 0,
    } as HeightPass
    applyCorrectedHeight(CALLSIGN, entry, state, pass)
    return entry.interpolatedAltitude
  }
  return { state, draw, airborne: (ms: number, target: number) => draw({ ms, target, clamped: false }) }
}

/** An aircraft that left the ground at START_MS with 4 m to close, which takes 2 s. */
function leftGround() {
  const aircraft = aircraftAt(0, true)
  expect(aircraft.airborne(START_MS, 4), 'drawn as it leaves the ground').toBe(0)
  return aircraft
}
/** Where `leftGround`'s aircraft is drawn `ms` after it left the ground, headed for `target`. */
const easedAt = (ms: number, target: number) => target - 4 * (1 - smoothstep(ms / 2000))

describe('the ease of a liftoff', () => {
  it.each([
    { gapM: 0.2, lastsMs: 250 },
    { gapM: 4, lastsMs: 2000 },
    { gapM: 10, lastsMs: 3000 },
    { gapM: 30, lastsMs: 3000 },
  ])('closes $gapM m over $lastsMs ms while it follows a climbing target', ({ gapM, lastsMs }) => {
    const { airborne } = aircraftAt(0, true)
    const targetAt = (ms: number) => gapM + ms / 100
    for (const part of [0, 0.25, 0.5, 0.75, 0.99, 1, 1.5]) {
      const ms = part * lastsMs
      const left = part < 1 ? gapM * (1 - smoothstep(part)) : 0
      expect(airborne(START_MS + ms, targetAt(ms)), `drawn ${ms} ms on`).toBeCloseTo(targetAt(ms) - left, 9)
    }
  })

  it('closes a gap from above too', () => {
    const { airborne } = aircraftAt(4, true)
    expect(airborne(START_MS, 0)).toBe(4)
    expect(airborne(START_MS + 1000, 1)).toBeCloseTo(3, 9)
    expect(airborne(START_MS + 2000, 2)).toBe(2)
  })

  it('does not run over a gap of more than 30 m, which closes by the frame', () => {
    const { airborne } = aircraftAt(0, true)
    expect(airborne(START_MS, 30.01)).toBeCloseTo(30.01 * FRAME_EASE_SHARE, 9)
    expect(airborne(START_MS, 30.01)).toBeCloseTo(30.01 * FRAME_EASE_SHARE * 2, 9)
  })

  it('does not run without a resting height known, which eases over 1 s', () => {
    const { draw } = aircraftAt(0, true)
    const frame = { target: 6, clamped: false, heightAboveGround: 6 }
    expect(draw({ ...frame, ms: START_MS })).toBe(0)
    expect(draw({ ...frame, ms: START_MS + 500 })).toBeCloseTo(3, 9)
    expect(draw({ ...frame, ms: START_MS + 1000 })).toBeCloseTo(6, 9)
  })

  it('starts from the last drawn height while a touchdown ease runs, toward the same target too', () => {
    const { draw, airborne } = aircraftAt(4, false)
    draw({ ms: START_MS - 20, target: 0, clamped: true })
    const last = draw({ ms: START_MS - 10, target: 0, clamped: true })
    expect(last, 'part-way down').toBeCloseTo(4 * (1 - 2 * FRAME_EASE_SHARE), 9)
    const lastsMs = last * 500
    expect(airborne(START_MS, 0), '10 ms into the ease').toBeCloseTo(last * (1 - smoothstep(10 / lastsMs)), 9)
    expect(airborne(START_MS - 10 + lastsMs / 2, 0), 'half-way').toBeCloseTo(last / 2, 9)
  })

  it('ends on contact, which eases down by the frame from the last drawn height', () => {
    const { draw, airborne } = leftGround()
    const last = airborne(START_MS + 1000, 5)
    expect(last).toBeCloseTo(easedAt(1000, 5), 9)
    const down = [1, 2, 3].map((i) => draw({ ms: START_MS + 1000 + i, target: 0, clamped: true }))
    down.forEach((height, i) => {
      expect(height, `frame ${i + 1} in contact`).toBeCloseTo(last * (1 - (i + 1) * FRAME_EASE_SHARE), 9)
    })
  })

  it.each([1, 500, 1000])('is dropped once time is %i ms before its start, and stays so', (beforeMs) => {
    const { airborne } = leftGround()
    expect(airborne(START_MS + 1000, 4)).toBeCloseTo(2, 9)
    expect(airborne(START_MS - beforeMs, 3), 'drawn on the step back').toBe(3)
    expect(airborne(START_MS + 100, 3), 'forward again').toBe(3)
  })

  it('runs on frame time, whatever display time does: back inside it, still and forward', () => {
    const { draw } = leftGround()
    const frames = [
      { ms: 1500, displayMs: 0 },
      { ms: 500, displayMs: 1500 },
      { ms: 500, displayMs: 1900 },
      { ms: 0, displayMs: -900 },
      { ms: 1900, displayMs: 100 },
    ]
    for (const { ms, displayMs } of frames) {
      const height = draw({ ms: START_MS + ms, displayMs: START_MS + displayMs, target: 4, clamped: false })
      expect(height, `drawn ${ms} ms on`).toBeCloseTo(easedAt(ms, 4), 9)
    }
    expect(draw({ ms: START_MS + 2000, displayMs: START_MS, target: 4, clamped: false }), 'at its end').toBe(4)
  })

  it.each([16, 600, 2000])('is %i ms old at once when time steps that far across the liftoff, then stands still', (stepMs) => {
    const { draw, airborne } = aircraftAt(0, true)
    draw({ ms: START_MS, target: 0, clamped: true })
    // 10 m take 3 s
    const drawn = 10 * smoothstep(stepMs / 3000)
    for (const frame of ['first', 'second', 'third']) {
      expect(airborne(START_MS + stepMs, 10), `${frame} frame`).toBeCloseTo(drawn, 9)
    }
  })

  it.each([1, 2000])('does not run when time steps %i ms back from the ground into the air', (backMs) => {
    const { draw, airborne } = aircraftAt(0, true)
    draw({ ms: START_MS, target: 0, clamped: true })
    expect(airborne(START_MS - backMs, 4), 'on the step back').toBe(4)
    expect(airborne(START_MS - backMs, 4), 'on the next frame').toBe(4)
  })

  it.each([5000, -5000])('goes on when the source switches and display time jumps by %i ms', (jumpMs) => {
    const { draw, airborne } = leftGround()
    airborne(START_MS + 500, 4)
    const switched = { displayMs: START_MS + 516 + jumpMs, target: 5.5, clamped: false, heightAboveGround: 5.5 }
    expect(draw({ ...switched, ms: START_MS + 516 }), 'on the switch').toBeCloseTo(easedAt(516, 5.5), 9)
    const later = draw({ ...switched, ms: START_MS + 1500, displayMs: START_MS + 1500 + jumpMs })
    expect(later, 'after the switch').toBeCloseTo(easedAt(1500, 5.5), 9)
  })

  it.each([5000, -5000])('starts toward the new target when the source switches by %i ms as contact ends', (jumpMs) => {
    const { draw } = aircraftAt(0, true)
    draw({ ms: START_MS, target: 0, clamped: true })
    for (const ms of [16, 1000]) {
      const frame = { ms: START_MS + ms, displayMs: START_MS + ms + jumpMs, target: 4, clamped: false }
      expect(draw(frame), `drawn ${ms} ms on`).toBeCloseTo(easedAt(ms, 4), 9)
    }
  })

  it('never draws under the terrain, nor under a target below it, when the target falls over sampled terrain', () => {
    const { draw } = leftGround()
    const falling = { clamped: false, onTerrain: 0.5 }
    expect(draw({ ...falling, ms: START_MS + 100, target: 1 }), 'target over the terrain').toBe(0.5)
    expect(draw({ ...falling, ms: START_MS + 200, target: -1 }), 'target under the terrain').toBe(-1)
    const above = draw({ ...falling, ms: START_MS + 1500, target: 4 })
    expect(above, 'over the terrain again').toBeCloseTo(easedAt(1500, 4), 9)
  })

  it('has no floor when the target falls without a terrain sample', () => {
    const { airborne } = leftGround()
    expect(airborne(START_MS + 100, 1)).toBeCloseTo(easedAt(100, 1), 9)
  })

  it('is dropped on entering replay', () => {
    handlePlaybackModeChange('live')
    const { state, airborne } = leftGround()
    sharedTerrainStateRef.current.set(CALLSIGN, state)
    expect(airborne(START_MS + 1000, 4)).toBeCloseTo(easedAt(1000, 4), 9)
    handlePlaybackModeChange('replay')
    expect(airborne(START_MS + 1000, 4)).toBe(4)
    sharedTerrainStateRef.current.delete(CALLSIGN)
    handlePlaybackModeChange('live')
  })

  it('is dropped on leaving replay', () => {
    handlePlaybackModeChange('replay')
    const { state, airborne } = leftGround()
    sharedTerrainStateRef.current.set(CALLSIGN, state)
    handlePlaybackModeChange('imported')
    expect(airborne(START_MS + 1000, 4)).toBe(4)
    sharedTerrainStateRef.current.delete(CALLSIGN)
    handlePlaybackModeChange('live')
  })
})

/** The three eases of an aircraft that left the ground, each 500 ms on and part of the way up. */
const RUNNING_EASES = [
  { ease: 'the ease of a liftoff', target: 10, heightAboveGround: undefined },
  { ease: 'the ease by the frame', target: 40, heightAboveGround: undefined },
  { ease: 'the ease over 1 s', target: 6, heightAboveGround: 6 },
]
const SEEKS = [-2001, 2001].flatMap((seekMs) => [false, true].map((clamped) => ({ seekMs, clamped })))

describe('a step of over 2 s in time', () => {
  it.each(
    RUNNING_EASES.flatMap((running) => SEEKS.map((seek) => ({ ...running, ...seek }))),
  )('drops $ease and draws the target ($seekMs ms, in contact: $clamped)', (row) => {
    const { draw } = aircraftAt(0, true)
    const { target, heightAboveGround, clamped } = row
    draw({ ms: START_MS, target, clamped: false, heightAboveGround })
    const mid = draw({ ms: START_MS + 500, target, clamped: false, heightAboveGround })
    expect(mid, 'part of the way').toBeGreaterThan(0)
    expect(mid, 'part of the way').toBeLessThan(target)
    const sought = { ms: START_MS + 500 + row.seekMs, target: target + 2, clamped, heightAboveGround }
    expect(draw(sought), 'on the seek').toBe(target + 2)
    expect(draw({ ...sought, ms: sought.ms + 16 }), 'on the next frame').toBe(target + 2)
  })

  it.each([-2001, 2001])('starts no ease as contact ends, the source switches and the target falls (%i ms)', (seekMs) => {
    const { draw } = aircraftAt(0, true)
    draw({ ms: START_MS, target: 0, clamped: true, onTerrain: 0 })
    const sought = { ms: START_MS + seekMs, displayMs: START_MS + 5000, target: -3, clamped: false, onTerrain: 0 }
    expect(draw(sought), 'on the seek').toBe(-3)
    expect(draw({ ...sought, ms: sought.ms + 16 }), 'on the next frame').toBe(-3)
  })
})
