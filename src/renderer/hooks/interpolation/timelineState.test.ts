import { beforeEach, describe, expect, it } from 'vitest'

// First, since the stores import each other in a ring: entered elsewhere, vnasStore uses the timeline store before it is set up.
import '@/stores/vnasStore'
import {
  clearTimelineRates,
  setTimelineFrameTime,
  timelineToInterpolatedState,
} from '@/hooks/interpolation/timelineState'
import type { TimelineInterpolationResult } from '@/types/aircraft-timeline'

const START = 1_000_000
const FRAME_MS = 50

type Sample = Partial<TimelineInterpolationResult> & { callsign: string }

/** An airborne aircraft at 200 kt with no height above ground, no reported attitude and no reported vertical rate. */
const resultOf = (sample: Sample): TimelineInterpolationResult => ({
  latitude: 40,
  longitude: -73,
  altitude: 1000,
  heading: 90,
  groundspeed: 200,
  groundTrack: null,
  reportedGroundspeed: 200,
  onGround: false,
  reportedAirborne: true,
  heightAboveGround: null,
  sourceGroundHeight: null,
  sourceGroundIsCurrent: false,
  settleRun: undefined,
  lastTwoHeights: undefined,
  raisedRestInput: undefined,
  bracketStartStopped: false,
  displayAnchorOffsetMs: 0,
  heldAtDrop: false,
  isRedrawn: false,
  isFromAdsb: false,
  pitch: null,
  roll: null,
  verticalRate: null,
  cid: 1,
  aircraftType: 'B738',
  transponder: '1200',
  departure: null,
  arrival: null,
  source: 'vatsim',
  displayDelay: 0,
  isExtrapolating: false,
  observationAge: 0,
  observationCount: 2,
  displayTime: START,
  ...sample,
})

/** One frame: the aircraft converted in turn, then its time kept, as the loop does. Gives what each is drawn with. */
function frame(now: number, samples: Sample[], orientationEnabled = true) {
  const drawn = samples.map((sample) => {
    const state = timelineToInterpolatedState(resultOf(sample), now, orientationEnabled, 1, false)
    return {
      heading: state.interpolatedHeading,
      verticalRate: state.verticalRate,
      turnRate: state.turnRate,
      acceleration: state.acceleration,
      pitch: state.interpolatedPitch,
      roll: state.interpolatedRoll,
    }
  })
  setTimelineFrameTime(now)
  return drawn
}

beforeEach(() => {
  clearTimelineRates()
  setTimelineFrameTime(0)
})

describe('two aircraft converted in turn in one frame', () => {
  const emulated = (i: number): Sample => ({
    callsign: 'EMUL',
    altitude: 1000 + i,
    heading: 90 + i * 0.2,
    groundspeed: 200 + i * 0.1,
  })
  const broadcast = (i: number): Sample => ({
    callsign: 'CAST',
    source: 'broadcast',
    pitch: 3.5 + i,
    roll: -12 - i,
    altitude: 3000 - i * 2,
    heading: 270 - i * 0.1,
  })

  /** The last of three frames; the broadcast aircraft joins on the last, so it has no rates yet. */
  const lastFrame = (samplesAt: (i: number) => Sample[]) => {
    let drawn: ReturnType<typeof frame> = []
    for (let i = 0; i < 3; i++) drawn = frame(START + i * FRAME_MS, samplesAt(i))
    return drawn
  }

  it('does not carry anything of one over to the other', () => {
    const [first, second] = lastFrame((i) => (i < 2 ? [emulated(i)] : [emulated(i), broadcast(i)]))
    expect(first).toEqual({
      heading: 90.39999999999998,
      verticalRate: 333,
      turnRate: 1.1099999999999368,
      acceleration: 0.5549999999999684,
      pitch: 4.456521739130435,
      roll: 1,
    })
    expect(second).toEqual({
      heading: 269.79999999999995,
      verticalRate: 0,
      turnRate: 0,
      acceleration: 0,
      pitch: 5.5,
      roll: -14,
    })
  })

  it('draws them the same whichever comes first', () => {
    const inTurn = lastFrame((i) => [emulated(i), broadcast(i)])
    clearTimelineRates()
    setTimelineFrameTime(0)
    const reversed = lastFrame((i) => [broadcast(i), emulated(i)])
    expect(reversed).toEqual([inTurn[1], inTurn[0]])
    expect(inTurn[1]).toEqual({
      heading: 269.79999999999995,
      verticalRate: -666,
      turnRate: -0.5550000000001262,
      acceleration: 0,
      pitch: 5.5,
      roll: -14,
    })
  })
})

it('goes on from the pitch and roll it had when the emulation is turned off and on again', () => {
  const at = (i: number): Sample => ({ callsign: 'OFFON', verticalRate: i * 1000, heading: 90 + i * 0.2 })
  const drawn = [true, true, true, false, false, true].map((enabled, i) => {
    const [state] = frame(START + i * FRAME_MS, [at(i)], enabled)
    return { pitch: state?.pitch, roll: state?.roll }
  })
  expect(drawn).toEqual([
    { pitch: 3.9565217391304346, roll: 0 },
    { pitch: 4.206521739130435, roll: 0.5 },
    { pitch: 4.456521739130435, roll: 1 },
    { pitch: 0, roll: 0 },
    { pitch: 0, roll: 0 },
    { pitch: 4.706521739130435, roll: 1.5 },
  ])
})

describe.each([
  { frameMs: 0, pitch: 4.456521739130435, roll: 1 },
  { frameMs: 100, pitch: 3.9565217391304346, roll: 0 },
  { frameMs: 150, pitch: 3.948695652173913, roll: 0 },
])('a frame $frameMs ms after the last', ({ frameMs, pitch, roll }) => {
  it('is drawn with no rates and leaves the smoothed ones as they were', () => {
    const at = (i: number): Sample => ({
      callsign: 'GAP',
      altitude: 1000 + i,
      heading: 90 + i * 0.2,
      groundspeed: 200 + i * 0.1,
    })
    for (let i = 0; i < 3; i++) frame(START + i * FRAME_MS, [at(i)])
    const gapAt = START + 2 * FRAME_MS + frameMs

    expect(frame(gapAt, [at(6)])).toEqual([
      { heading: 91.2, verticalRate: 0, turnRate: 0, acceleration: 0, pitch, roll },
    ])
    expect(frame(gapAt + FRAME_MS, [at(7)])).toMatchObject([
      { verticalRate: 463.04999999999995, turnRate: 1.5434999999999122, acceleration: 0.7717499999999561 },
    ])
  })
})

it.each([
  { from: 359.5, to: 10, onGround: true, headings: [359.5, 0.5, 1.5, 2.5] },
  { from: 0.5, to: 350, onGround: true, headings: [0.5, 359.5, 358.5, 357.5] },
  { from: 359.9, to: 10, onGround: false, headings: [359.9, 0.19999999999998863, 0.5, 0.8000000000000114] },
  { from: 0.1, to: 350, onGround: false, headings: [0.10000000000002274, 359.8, 359.5, 359.20000000000005] },
])(
  'turns the short way across north from $from towards $to, on the ground: $onGround',
  ({ from, to, onGround, headings }) => {
    const at = (heading: number): Sample => ({ callsign: 'NORTH', heading, onGround })
    const drawn = [from, to, to, to].map((heading, i) => frame(START + i * FRAME_MS, [at(heading)])[0]?.heading)
    expect(drawn).toEqual(headings)
  },
)
