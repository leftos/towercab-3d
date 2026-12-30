import { describe, expect, it } from 'vitest'
import { type OrbitDraw, type OrbitLagState, orbitLag } from '@/utils/orbitLag'

const FRAME_MS = 1000 / 60
const CLIMB_M_PER_S = 15
const LAG = 50
/** The lag's time constant at LAG (ms): 0.505 of the way per frame at 60 a second */
const TAU_MS = -FRAME_MS / Math.log(1 - (1 - (LAG / 100) * 0.99))

const climbAt = (time: number): number => 1000 + (CLIMB_M_PER_S * time) / 1000
const climbDraw = (time: number): OrbitDraw => ({ time, angle: 90, altitude: climbAt(time) })

/** A state a little behind its targets, so a change of the smoothed values would show */
const BEHIND: OrbitLagState = { time: 1000, angleTarget: 100, altitudeTarget: 500, angle: 96, altitude: 498 }

/** Draws a steady climb at each of the times, starting on the target at time 0 */
function climbThrough(times: number[]): OrbitLagState {
  let state = orbitLag(null, climbDraw(0), LAG)
  for (const time of times) state = orbitLag(state, climbDraw(time), LAG)
  return state
}

/** The times of frames at an even rate over 2 s */
const evenTimes = (framesPerSecond: number): number[] =>
  Array.from({ length: 2 * framesPerSecond }, (_, frame) => ((frame + 1) * 1000) / framesPerSecond)

describe('orbitLag', () => {
  it('starts on the target on the first draw of a follow', () => {
    const state = orbitLag(null, { time: 5000, angle: 210, altitude: 320 }, LAG)

    expect(state).toEqual({ time: 5000, angleTarget: 210, altitudeTarget: 320, angle: 210, altitude: 320 })
  })

  it('stays unchanged when no time passed and the target is the same', () => {
    const state = orbitLag(BEHIND, { time: 1000, angle: 100, altitude: 500 }, LAG)

    expect(state).toEqual(BEHIND)
  })

  it('keeps the smoothed values and remembers a target that jumps with no time passed', () => {
    const state = orbitLag(BEHIND, { time: 1000, angle: 180, altitude: 900 }, LAG)

    expect(state).toEqual({ time: 1000, angleTarget: 180, altitudeTarget: 900, angle: 96, altitude: 498 })
  })

  it('takes time going backwards as no time passed and remembers the new time', () => {
    const state = orbitLag(BEHIND, { time: 400, angle: 180, altitude: 900 }, LAG)

    expect(state).toEqual({ time: 400, angleTarget: 180, altitudeTarget: 900, angle: 96, altitude: 498 })
  })

  it('reaches the same place behind an even climb however the time is cut into frames', () => {
    const uneven = [3, 40, 41, 250, 251.5, 600, 1000, 1016, 1700, 1999, 2000]
    const at60 = climbThrough(evenTimes(60)).altitude

    expect(climbThrough(evenTimes(30)).altitude).toBeCloseTo(at60, 6)
    expect(climbThrough(evenTimes(144)).altitude).toBeCloseTo(at60, 6)
    expect(climbThrough(uneven).altitude).toBeCloseTo(at60, 6)
  })

  it('is exactly on the target with no lag', () => {
    const later = orbitLag(BEHIND, { time: 1016, angle: 180, altitude: 900 }, 0)
    const sameTime = orbitLag(BEHIND, { time: 1000, angle: 180, altitude: 900 }, 0)

    expect([later.angle, later.altitude]).toEqual([180, 900])
    expect([sameTime.angle, sameTime.altitude]).toEqual([180, 900])
  })

  it('is finite and still catching up at full lag', () => {
    const state = orbitLag(BEHIND, { time: 1016, angle: 100, altitude: 500 }, 100)

    expect(state.angle).toBeGreaterThan(96)
    expect(state.angle).toBeLessThan(100)
    expect(state.altitude).toBeGreaterThan(498)
    expect(state.altitude).toBeLessThan(500)
  })

  it('is within the steady lag of the target after a pause of 10 s', () => {
    const state = orbitLag(climbThrough(evenTimes(60)), climbDraw(12000), LAG)
    const steadyLag = (CLIMB_M_PER_S * TAU_MS) / 1000

    expect(Math.abs(climbAt(12000) - state.altitude)).toBeLessThanOrEqual(steadyLag + 1e-6)
  })

  it('turns from 359 to 1 degree through 0', () => {
    const start = orbitLag(null, { time: 0, angle: 359, altitude: 0 }, LAG)
    const state = orbitLag(start, { time: FRAME_MS, angle: 1, altitude: 0 }, LAG)
    const turned = (state.angle - 359 + 360) % 360

    expect(turned).toBeGreaterThan(0)
    expect(turned).toBeLessThan(2)
  })

  it.each([
    ['with no time passed', 1000],
    ['with time passed', 1016],
  ])('makes for the target again after a draw that is not a number %s', (_when, time) => {
    const lost = orbitLag(BEHIND, { time, angle: Number.NaN, altitude: Number.NaN }, LAG)
    const next = orbitLag(lost, { time: time + 16, angle: 100, altitude: 500 }, LAG)

    expect(next.angle).toBeGreaterThan(96)
    expect(next.altitude).toBeGreaterThan(498)
  })

  it('does not keep a result that is not a number', () => {
    const lost = orbitLag(BEHIND, { time: 1016, angle: Number.NaN, altitude: Number.NaN }, LAG)
    const unstarted = orbitLag(null, { time: 0, angle: 10, altitude: Number.NaN }, LAG)
    const started = orbitLag(unstarted, { time: 16, angle: 10, altitude: 250 }, LAG)

    expect(lost).toEqual({ ...BEHIND, time: 1016 })
    expect(started.altitude).toBe(250)
  })
})
