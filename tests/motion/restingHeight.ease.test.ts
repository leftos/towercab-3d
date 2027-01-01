// @vitest-environment node
/** Plays no flight: the drawn-height ease against display time, over samples each case feeds to the store itself. */
import { describe, expect, it, vi } from 'vitest'
import { DROP_CONTACT_EASE_MS, DROP_CONTACT_SEEK_MS } from '@/constants'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import { EASED_ERR_MAX_M, frames, landingVnasSample, typed } from './restingHeightRig'

vi.mock('react', () => {
  const api = {
    useEffect: (fn: () => unknown) => {
      fn()
    },
    useState: <T>(v: T) => [v, () => {}],
  }
  return { ...api, default: api }
})

// The drawn-height ease against display time that goes back (TC3D-362). Each scenario draws an unlearned type on 1 Hz
// moving vNAS samples through the interpolation loop, in buffer replay so that the display time is the test's to set.
const EASE_TYPE = 'C5M'
const EASE_T0 = Date.UTC(2026, 0, 1, 12, 0, 0)
const EASE_FRAME_MS = 1000 / 60
const EASE_REPLAY_SPAN_MS = 600_000
const EASE_HELD_MAX_M = 0.01
const EASE_JOIN_MAX_M = 0.001
// Frames into an ease, 0.5 s of its 1 s
const EASE_MID_FRAMES = 30
// Ground that rises this much a frame from contact on, so that the clamped target moves during the ease
const EASE_RISE_M = 0.05
// An arrival that comes to rest at 12 ft
const EASE_ARRIVAL_FT = [60, 45, 32, 22, 14, 12, 12, 12, 12, 12, 12, 12, 12, 12]
// As `EASE_ARRIVAL_FT`, climbing away as soon as it is in contact
const EASE_BOUNCE_FT = [60, 45, 32, 22, 14, 12, 12, 12, 90, 130, 160, 190]
// Airborne at 60 ft for 150 s, then as `EASE_BOUNCE_FT`
const EASE_LONG_FT = [...Array.from({ length: 150 }, () => 60), ...EASE_BOUNCE_FT]

interface EaseFrame {
  /** Display time (ms after EASE_T0) */
  time: number
  height: number
  inContact: boolean | null
  /** Whether the drawn height heads for the ground more than the reported height (`groundBlendWeight` over 0.5) */
  clamped: boolean
}

/** A loaded app drawing one aircraft. */
interface EaseApp {
  /** Draw a frame at the clock `now` over flat terrain at `groundM` */
  frame: (now: number, groundM?: number) => EaseFrame | undefined
  /** Feed the samples received by `now` */
  feed: (now: number) => void
  /** Enter buffer replay, the clock at display time 0 */
  enterReplay: () => void
  /** Draw a replay frame at display time `ms` */
  replayAt: (ms: number, groundM?: number) => EaseFrame
}

/** Samples 1 s apart from second 0, one per height. */
const oneHz = (heightsFt: number[]) => heightsFt.map((ft, i) => landingVnasSample(i, ft))

/** Run `script` against a fresh app that has `callsign`'s `samples` to feed. */
async function easeApp<T>(callsign: string, samples: AircraftObservation[], script: (app: EaseApp) => T): Promise<T> {
  vi.resetModules()
  await import('@/stores/vnasStore')
  const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
  const { useVatsimStore } = await import('@/stores/vatsimStore')
  const { useReplayStore } = await import('@/stores/replayStore')
  const hook = {
    ...(await import('@/hooks/useAircraftInterpolation')),
    ...(await import('@/hooks/interpolation/terrainHeight')),
  }
  const previousRaf = globalThis.requestAnimationFrame
  let armed: ((t: number) => void) | null = null
  ;(globalThis as Record<string, unknown>).requestAnimationFrame = (cb: (t: number) => void) => {
    armed = cb
    return 1
  }
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(EASE_T0)
    useVatsimStore.setState({ referencePosition: { latitude: 37.72, longitude: -122.22 } })
    // biome-ignore lint/correctness/useHookAtTopLevel: this is the interpolation singleton, driven outside React
    const map = hook.useAircraftInterpolation()
    let fed = 0
    let start = Number.NaN
    const feed = (now: number) => {
      while (fed < samples.length && samples[fed].receivedAt <= now) {
        useAircraftTimelineStore.getState().addObservation(callsign, samples[fed++], typed(EASE_TYPE))
      }
    }
    const frame = (now: number, groundM = 0): EaseFrame | undefined => {
      vi.setSystemTime(now)
      const flat = { height: groundM, slopeDegrees: 0, latitude: 37.72, longitude: -122.22, paired: null }
      hook.setInterpolationTerrainData(new Map([[callsign, flat]]), 0)
      const cb = armed
      armed = null
      if (!cb) throw new Error('interpolation loop did not re-arm requestAnimationFrame')
      cb(0)
      const entry = map.get(callsign)
      if (entry === undefined) return undefined
      const { interpolatedAltitude: height, inContact, groundBlendWeight } = entry
      return { time: entry.displayTime - EASE_T0, height, inContact, clamped: groundBlendWeight > 0.5 }
    }
    const enterReplay = () => {
      const now = Math.max(Date.now(), samples[samples.length - 1].receivedAt)
      vi.setSystemTime(now)
      feed(now)
      useReplayStore.setState({ playbackMode: 'replay' }) // Drawn time trails the source's clock by the replay's fixed lag
      const probe = useAircraftTimelineStore.getState().getInterpolatedStates(now, null).get(callsign)
      start = EASE_T0 + (now - (probe?.displayTime ?? Number.NaN))
      const snapshot = (timestamp: number) => ({ ...replaySnapshotBase, timestamp, vatsimTimestamp: timestamp })
      useReplayStore.setState({
        playbackMode: 'replay',
        snapshots: [snapshot(start), snapshot(start + EASE_REPLAY_SPAN_MS)],
        currentIndex: 0,
      })
    }
    const replayAt = (ms: number, groundM = 0) => {
      useReplayStore.setState({ segmentProgress: ms / EASE_REPLAY_SPAN_MS })
      const drawn = frame(Date.now(), groundM)
      if (drawn === undefined) throw new Error(`${callsign} is not drawn at ${ms} ms`)
      return drawn
    }
    return script({ frame, feed, enterReplay, replayAt })
  } finally {
    useReplayStore.setState({ playbackMode: 'live', snapshots: [], currentIndex: 0, segmentProgress: 0 })
    globalThis.requestAnimationFrame = previousRaf
    vi.useRealTimers()
  }
}

const replaySnapshotBase = { aircraftStates: [], lastUpdateInterval: 15000 }
// Replay frames start while the arrival is still airborne
const EASE_FROM_MS = 2000

/**
 * Draw replay frames a frame apart until contact is `inContact`.
 *
 * @returns The frames, the last the first in that contact
 */
function drawUntil(app: EaseApp, inContact: boolean, fromMs: number): EaseFrame[] {
  const drawn: EaseFrame[] = []
  for (let i = 0; drawn[drawn.length - 1]?.inContact !== inContact; i++) {
    if (i > 3000) throw new Error(`contact was never ${inContact}`)
    drawn.push(app.replayAt(fromMs + i * EASE_FRAME_MS))
  }
  return drawn
}

/** Draw `count` replay frames a frame apart after display time `afterMs`. */
const drawOn = (app: EaseApp, afterMs: number, count: number) =>
  Array.from({ length: count }, (_, i) => app.replayAt(afterMs + (i + 1) * EASE_FRAME_MS))

/**
 * Draw the arrival to mid-way through its ease into contact.
 *
 * @returns The frame the ease starts on and the last one drawn
 */
function midEase(app: EaseApp) {
  app.enterReplay()
  const startFrame = drawUntil(app, true, EASE_FROM_MS).at(-1) as EaseFrame
  const mid = drawOn(app, startFrame.time, EASE_MID_FRAMES).at(-1) as EaseFrame
  return { startFrame, mid }
}

const rewoundInside = await easeApp('BACK1', oneHz(EASE_ARRIVAL_FT), (app) => {
  const { startFrame, mid } = midEase(app)
  const backMs = startFrame.time - 500
  const back = app.replayAt(backMs)
  const after = drawOn(app, backMs, 90)
  return { startFrame, mid, back, after }
})

const EASE_SEEK_BACK_MS = 5000
const exitSeek = await easeApp('BACK2', oneHz(EASE_BOUNCE_FT), (app) => {
  app.enterReplay()
  const entry = drawUntil(app, true, EASE_FROM_MS).at(-1) as EaseFrame
  const startFrame = drawUntil(app, false, entry.time + EASE_FRAME_MS).at(-1) as EaseFrame
  const mid = drawOn(app, startFrame.time, EASE_MID_FRAMES).at(-1) as EaseFrame
  const backMs = startFrame.time - EASE_SEEK_BACK_MS
  return { mid, back: app.replayAt(backMs), backMs }
})
// The same instant at first sight, which draws the target
const exitTarget = await easeApp('BACK2', oneHz(EASE_BOUNCE_FT), (app) => {
  app.enterReplay()
  return app.replayAt(exitSeek.backMs)
})

const EASE_REPLAY_ENTRY_MS = 10_000
const enteredReplay = await easeApp('BACK3', oneHz(EASE_LONG_FT), (app) => {
  const drawn: EaseFrame[] = []
  let contactAt = Number.NaN
  for (let now = EASE_T0; !(drawn.at(-1)?.time! >= contactAt + 500); now += EASE_FRAME_MS) {
    if (now - EASE_T0 > EASE_LONG_FT.length * 1000 + 30_000) throw new Error('never left contact')
    app.feed(now)
    const frame = app.frame(now)
    if (frame === undefined) continue
    if (Number.isNaN(contactAt) && drawn.at(-1)?.inContact === true && frame.inContact === false) contactAt = frame.time
    drawn.push(frame)
  }
  const mid = drawn.at(-1) as EaseFrame
  app.enterReplay()
  return { mid, replay: app.replayAt(EASE_REPLAY_ENTRY_MS) }
})
const replayTarget = await easeApp('BACK3', oneHz(EASE_LONG_FT), (app) => {
  app.enterReplay()
  return app.replayAt(EASE_REPLAY_ENTRY_MS)
})

const paused = await easeApp('BACK4', oneHz(EASE_ARRIVAL_FT), (app) => {
  const { mid } = midEase(app)
  const held = Array.from({ length: 5 }, () => {
    vi.setSystemTime(Date.now() + 2000)
    return app.replayAt(mid.time)
  })
  return { mid, held }
})

// The last sample at rest comes 0.5 s after the one before, so the climb away starts inside the ease into contact
const EASE_FLIP = [
  ...oneHz([60, 45, 32, 22, 14, 12, 12]),
  landingVnasSample(6.5, 12),
  ...[90, 130, 160, 190].map((ft, i) => landingVnasSample(7.5 + i, ft)),
]

const flippedBack = await easeApp('BACK5', EASE_FLIP, (app) => {
  app.enterReplay()
  const into = drawUntil(app, true, EASE_FROM_MS)
  const contactAt = (into.at(-1) as EaseFrame).time
  const drawn = [into.at(-1) as EaseFrame]
  for (let i = 1; drawn.at(-1)?.clamped === true; i++) {
    if (i > 3000) throw new Error('the clamp to the ground was never left')
    drawn.push(app.replayAt(contactAt + i * EASE_FRAME_MS, i * EASE_RISE_M))
  }
  return { contactAt, before: drawn.at(-2) as EaseFrame, first: drawn.at(-1) as EaseFrame }
})

// An arrival at rest just over the 16 ft of an entry, then under it: once in contact, it stays so over either height
const EASE_STEP_DOWN_FT = [...Array.from({ length: 10 }, () => 18), ...Array.from({ length: 8 }, () => 14.5)]
// The same heights at one position, which keeps the drawn position out of the case
const EASE_STEP_DOWN = oneHz(EASE_STEP_DOWN_FT).map((sample) => ({ ...sample, longitude: -122.22 }))
// Frames into the ease before the first step back
const EASE_EARLY_FRAMES = 20
const EASE_STEP_BACK_MS = 500
// The first step back lands this far before the start, so no step lands on the limit itself
const EASE_STEP_PAST_MS = 100

const steppedBack = await easeApp('BACK6', EASE_STEP_DOWN, (app) => {
  app.enterReplay()
  const startFrame = drawUntil(app, true, EASE_FROM_MS).at(-1) as EaseFrame
  const mid = drawOn(app, startFrame.time, EASE_EARLY_FRAMES).at(-1) as EaseFrame
  const steps = Array.from({ length: 13 }, (_, i) => {
    const beforeStartMs = EASE_STEP_PAST_MS + i * EASE_STEP_BACK_MS
    return { beforeStartMs, frame: app.replayAt(startFrame.time - beforeStartMs) }
  })
  return { mid, steps }
})
// The same ease run to its end, on the target it headed for
const steppedTarget = await easeApp('BACK6', EASE_STEP_DOWN, (app) => {
  app.enterReplay()
  const startFrame = drawUntil(app, true, EASE_FROM_MS).at(-1) as EaseFrame
  return drawOn(app, startFrame.time, 90).at(-1) as EaseFrame
})

describe('the ease when display time goes back inside it (TC3D-362)', () => {
  it('in steps of 500 ms: holds up to 2 s before its first start, then draws the target', () => {
    const { mid, steps } = steppedBack
    const target = steppedTarget
    expect(Math.abs(mid.height - target.height), 'mid-ease, off the target (m)').toBeGreaterThan(EASED_ERR_MAX_M)
    for (const { beforeStartMs, frame } of steps) {
      expect(frame.inContact, `in contact ${beforeStartMs} ms before the start`).toBe(true)
      const expected = beforeStartMs <= DROP_CONTACT_SEEK_MS ? mid.height : target.height
      const off = Math.abs(frame.height - expected)
      expect(off, `off ${beforeStartMs} ms before the start (m)`).toBeLessThanOrEqual(EASE_HELD_MAX_M)
    }
  })

  it('by 500 ms before its start: holds the drawn height on that frame and eases anew over 1 s', () => {
    const { startFrame, mid, back, after } = rewoundInside
    const target = (after.at(-1) as EaseFrame).height
    expect(Math.abs(mid.height - target), 'mid-ease, still off the target (m)').toBeGreaterThan(EASED_ERR_MAX_M)
    expect(Math.abs(back.height - mid.height), 'moved on the step back (m)').toBeLessThanOrEqual(EASE_HELD_MAX_M)
    expect(back.time, 'stepped back before the start').toBeLessThan(startFrame.time)
    const soon = after[9]
    expect(Math.abs(soon.height - target), 'off the target 10 frames on (m)').toBeLessThan(Math.abs(back.height - target))
    const done = after.find((f) => f.time >= back.time + DROP_CONTACT_EASE_MS) as EaseFrame
    expect(Math.abs(done.height - target), 'off the target 1 s on (m)').toBeLessThanOrEqual(EASED_ERR_MAX_M)
  })

  it('by 5 s before its start: draws the target on that frame', () => {
    const { mid, back } = exitSeek
    expect(Math.abs(mid.height - exitTarget.height), 'mid-ease, off the target (m)').toBeGreaterThan(EASED_ERR_MAX_M)
    expect(back.inContact, 'out of contact on either side of the seek').toBe(false)
    expect(Math.abs(back.height - exitTarget.height), 'off the target (m)').toBeLessThanOrEqual(EASE_HELD_MAX_M)
  })

  it('by entering buffer replay minutes back: draws the target on the first replay frame', () => {
    const { mid, replay } = enteredReplay
    expect(mid.time - replay.time, 'display time gone back (ms)').toBeGreaterThan(120_000)
    expect(Math.abs(mid.height - replayTarget.height), 'mid-ease, off the target (m)').toBeGreaterThan(EASED_ERR_MAX_M)
    expect(Math.abs(replay.height - replayTarget.height), 'off the target (m)').toBeLessThanOrEqual(EASE_HELD_MAX_M)
  })

  it('runs on display time: the height holds while it is paused and the clock goes on', () => {
    const { mid, held } = paused
    expect(Math.max(...held.map((f) => Math.abs(f.height - mid.height))), 'moved while paused (m)').toBeLessThan(1e-9)
  })

  it('restarted by contact flipping back, starts from the height drawn on the frame before', () => {
    const { contactAt, before, first } = flippedBack
    expect(first.time - contactAt, 'clamp left inside the ease (ms)').toBeLessThan(DROP_CONTACT_EASE_MS)
    expect(Math.abs(first.height - before.height), 'jump at the restart (m)').toBeLessThanOrEqual(EASE_JOIN_MAX_M)
  })
})
