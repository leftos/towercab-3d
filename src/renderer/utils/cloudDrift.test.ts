import { describe, expect, it } from 'vitest'
import { KNOTS_TO_MS } from '@/constants'
import type { WindState } from '@/types'
import { type CloudDriftLayer, cloudDriftShear, createCloudDrift, stepCloudDrift } from '@/utils/cloudDrift'

const STILL: WindState = { direction: 0, speed: 0, gustSpeed: null, isVariable: false }

function wind(direction: number, speed: number, isVariable = false): WindState {
  return { direction, speed, gustSpeed: null, isVariable }
}

/** Four layer slots at the given bases, active from slot 0 up to the last base given, none of them a storm */
function decks(...bases: number[]): CloudDriftLayer[] {
  return Array.from({ length: 4 }, (_, slot) => ({
    baseM: bases[slot] ?? 0,
    active: slot < bases.length,
    isStorm: false,
  }))
}

/** A layer of one of the two kinds, and its base in meters */
type Placed = readonly [kind: 'storm' | 'deck', baseM: number]

/** Four layer slots holding these layers from slot 0 up */
function placed(layers: readonly Placed[]): CloudDriftLayer[] {
  return decks(...layers.map(([, baseM]) => baseM)).map((slot, at) => ({
    ...slot,
    isStorm: layers[at]?.[0] === 'storm',
  }))
}

const FOUR_AT_GROUND = decks(0, 0, 0, 0)

function step(
  state: ReturnType<typeof createCloudDrift>,
  reported: WindState,
  dtS: number,
  layers: CloudDriftLayer[] = FOUR_AT_GROUND,
): void {
  stepCloudDrift(state, reported, layers, dtS)
}

function expectRelativelyClose(actual: number, expected: number): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(Math.abs(expected) * 1e-6)
}

describe('stepCloudDrift', () => {
  it.each([
    [0, 0, 1],
    [90, 1, 0],
    [180, 0, -1],
    [270, -1, 0],
  ])('grows the offset along a wind from %i degrees', (direction, eastSign, northSign) => {
    const state = createCloudDrift()
    step(state, wind(direction, 10), 10)
    const east = state.offsetEastM[0]
    const north = state.offsetNorthM[0]
    if (eastSign === 0) {
      expect(Math.abs(east)).toBeLessThan(1e-6)
      expect(Math.sign(north)).toBe(northSign)
    } else {
      expect(Math.sign(east)).toBe(eastSign)
      expect(Math.abs(north)).toBeLessThan(1e-6)
    }
  })

  it('turns from 350 to 010 through north, never through south', () => {
    const state = createCloudDrift()
    step(state, wind(350, 20), 60)
    for (let i = 0; i < 400; i++) {
      step(state, wind(10, 20), 1)
      expect(state.northMs).toBeGreaterThan(0)
      expect(Math.abs(Math.atan2(state.eastMs, state.northMs))).toBeLessThan(Math.PI / 9)
    }
    expect(state.eastMs).toBeCloseTo(Math.sin(Math.PI / 18) * 20 * KNOTS_TO_MS, 6)
    expect(state.northMs).toBeCloseTo(Math.cos(Math.PI / 18) * 20 * KNOTS_TO_MS, 6)
  })

  it('keeps the offset continuous across a wind change and reaches the new speed', () => {
    const state = createCloudDrift()
    step(state, wind(270, 10), 120)
    const eastBefore = state.offsetEastM[0]
    step(state, wind(90, 20), 1)
    const eastStep = state.offsetEastM[0] - eastBefore
    expect(Math.abs(eastStep)).toBeLessThan(10 * KNOTS_TO_MS)
    for (let i = 0; i < 600; i++) {
      step(state, wind(90, 20), 1)
    }
    expect(state.eastMs).toBeCloseTo(20 * KNOTS_TO_MS, 6)
    expect(state.northMs).toBeCloseTo(0, 6)
  })

  it('keeps the last known direction for a variable wind with a speed', () => {
    const state = createCloudDrift()
    step(state, wind(270, 10), 30)
    for (let i = 0; i < 400; i++) {
      step(state, wind(0, 15, true), 1)
    }
    expect(state.eastMs).toBeCloseTo(-15 * KNOTS_TO_MS, 6)
    expect(state.northMs).toBeCloseTo(0, 6)
  })

  it('holds still under a variable wind before any direction is known', () => {
    const state = createCloudDrift()
    for (let i = 0; i < 60; i++) {
      step(state, wind(0, 15, true), 1)
    }
    expect(state.directionDeg).toBeNull()
    expect(state.eastMs).toBe(0)
    expect(state.northMs).toBe(0)
    expect(state.offsetEastM[0]).toBe(0)
    expect(state.offsetNorthM[0]).toBe(0)
  })

  it('eases to a stop under calm and remembers the direction for a later variable report', () => {
    const state = createCloudDrift()
    step(state, wind(270, 10), 60)
    for (let i = 0; i < 600; i++) {
      step(state, STILL, 1)
    }
    expect(Math.hypot(state.eastMs, state.northMs)).toBeLessThan(1e-6)
    const eastAtRest = state.offsetEastM[0]
    step(state, STILL, 60)
    expect(state.offsetEastM[0]).toBeCloseTo(eastAtRest, 6)
    expect(state.directionDeg).toBe(270)
    for (let i = 0; i < 600; i++) {
      step(state, wind(0, 10, true), 1)
    }
    expect(state.eastMs).toBeCloseTo(-10 * KNOTS_TO_MS, 6)
    expect(state.northMs).toBeCloseTo(0, 6)
  })

  it('matches one 600 s step to 600 steps of 1 s, applying each slot its own shear', () => {
    const layers = decks(0, 1500, 3000, 9000)
    const oneStep = createCloudDrift()
    const many = createCloudDrift()
    step(oneStep, wind(270, 25), 600, layers)
    for (let i = 0; i < 600; i++) {
      step(many, wind(270, 25), 1, layers)
    }
    for (let slot = 0; slot < 4; slot++) {
      expectRelativelyClose(oneStep.offsetEastM[slot], many.offsetEastM[slot])
      expectRelativelyClose(oneStep.offsetNorthM[slot], many.offsetNorthM[slot])
    }
    expectRelativelyClose(oneStep.eastMs, many.eastMs)
    expectRelativelyClose(oneStep.northMs, many.northMs)
    expect(oneStep.offsetEastM[1] / oneStep.offsetEastM[0]).toBeCloseTo(1.5, 9)
    expect(oneStep.offsetEastM[2] / oneStep.offsetEastM[0]).toBeCloseTo(2, 9)
  })

  it('keeps a deck offset when its base moves and uses the new base shear from then on', () => {
    const state = createCloudDrift()
    step(state, wind(270, 20), 60, decks(1000))
    const eastBefore = state.offsetEastM[0]
    const northBefore = state.offsetNorthM[0]

    const reference = createCloudDrift()
    reference.eastMs = state.eastMs
    reference.northMs = state.northMs
    reference.directionDeg = state.directionDeg
    step(reference, wind(270, 20), 10, decks(0))

    step(state, wind(270, 20), 0, decks(1100))
    expect(state.offsetEastM[0]).toBe(eastBefore)
    expect(state.offsetNorthM[0]).toBe(northBefore)

    step(state, wind(270, 20), 10, decks(1100))
    expect(state.offsetEastM[0] - eastBefore).toBeCloseTo(cloudDriftShear(1100) * reference.offsetEastM[0], 6)
    expect(state.offsetNorthM[0] - northBefore).toBeCloseTo(cloudDriftShear(1100) * reference.offsetNorthM[0], 6)
  })

  it('keeps the offsets of surviving decks when a layer appears below them and goes again', () => {
    const state = createCloudDrift()
    step(state, wind(270, 20), 3600, decks(1000, 4000))
    const at1000 = { east: state.offsetEastM[0], north: state.offsetNorthM[0] }
    const at4000 = { east: state.offsetEastM[1], north: state.offsetNorthM[1] }

    step(state, wind(270, 20), 0, decks(500, 1000, 4000))
    expect(state.offsetEastM[1]).toBe(at1000.east)
    expect(state.offsetNorthM[1]).toBe(at1000.north)
    expect(state.offsetEastM[2]).toBe(at4000.east)
    expect(state.offsetNorthM[2]).toBe(at4000.north)

    step(state, wind(270, 20), 0, decks(1000, 4000))
    expect(state.offsetEastM[0]).toBe(at1000.east)
    expect(state.offsetNorthM[0]).toBe(at1000.north)
    expect(state.offsetEastM[1]).toBe(at4000.east)
    expect(state.offsetNorthM[1]).toBe(at4000.north)
  })

  it.each<[string, Placed[], number[], Placed[], number[]]>([
    [
      'a storm and a deck that both move',
      [
        ['storm', 600],
        ['deck', 680],
      ],
      [1000, 400],
      [
        ['storm', 650],
        ['deck', 690],
      ],
      [1000, 400],
    ],
    [
      'a storm and a deck that swap slots',
      [
        ['storm', 600],
        ['deck', 600],
      ],
      [1000, 400],
      [
        ['deck', 600],
        ['storm', 610],
      ],
      [400, 1000],
    ],
    [
      'two that swap slots at one base',
      [
        ['storm', 600],
        ['deck', 600],
      ],
      [1000, 400],
      [
        ['deck', 600],
        ['storm', 600],
      ],
      [400, 1000],
    ],
    [
      'a new storm beside a deck',
      [['deck', 680]],
      [400],
      [
        ['storm', 650],
        ['deck', 690],
      ],
      [400, 400],
    ],
    ['a deck after only a storm', [['storm', 600]], [1000], [['deck', 610]], [1000]],
    [
      'two decks',
      [
        ['deck', 600],
        ['deck', 1500],
      ],
      [1000, 400],
      [
        ['deck', 610],
        ['deck', 1490],
      ],
      [1000, 400],
    ],
  ])('hands on the offsets by kind, then by base: %s', (_case, before, offsets, after, expected) => {
    const state = createCloudDrift()
    step(state, STILL, 0, placed(before))
    offsets.forEach((offsetM, slot) => {
      state.offsetEastM[slot] = offsetM
    })

    step(state, STILL, 0, placed(after))

    expect(state.offsetEastM.slice(0, after.length)).toEqual(expected)
  })

  it('keeps a finite offset when every layer is gone and one returns', () => {
    const state = createCloudDrift()
    step(state, wind(270, 20), 3600, decks(1000, 4000))
    expect(() => step(state, wind(270, 20), 0, decks())).not.toThrow()
    expect(() => step(state, wind(270, 20), 0, decks(1500))).not.toThrow()
    expect(Number.isFinite(state.offsetEastM[0])).toBe(true)
    expect(Number.isFinite(state.offsetNorthM[0])).toBe(true)
  })

  it('changes nothing over a zero-second step', () => {
    const state = createCloudDrift()
    step(state, wind(270, 20), 12)
    const east = state.offsetEastM[0]
    const north = state.offsetNorthM[0]
    const eastMs = state.eastMs
    const northMs = state.northMs
    step(state, wind(270, 20), 0)
    expect(state.offsetEastM[0]).toBe(east)
    expect(state.offsetNorthM[0]).toBe(north)
    expect(state.eastMs).toBeCloseTo(eastMs, 12)
    expect(state.northMs).toBeCloseTo(northMs, 12)
  })

  it('speeds a deck up linearly from the ground to twice the wind at 3,000 m', () => {
    expect(cloudDriftShear(0)).toBe(1)
    expect(cloudDriftShear(1500)).toBe(1.5)
    expect(cloudDriftShear(3000)).toBe(2)
    expect(cloudDriftShear(9000)).toBe(2)
    expect(cloudDriftShear(-200)).toBe(1)
  })
})
