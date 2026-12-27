// @vitest-environment node
/** The contact rule of the types that hover, at its limits. Heights in feet, samples 1 s apart unless said. */
import { describe, expect, it } from 'vitest'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import {
  type HoverContact,
  type HoverMemory,
  hoverContactAfter,
  hoverContactAt,
  hoverContactInSilence,
  hoverHeightShare,
  hoverMemoryAt as readHoverMemory,
} from '@/utils/aircraft/hoverContact'

const FT = 0.3048

/** No change of type */
const NEVER = Number.NEGATIVE_INFINITY

/** The rule after samples of these heights, after which the aircraft stands or not. */
function contactOf(heightsFt: number[], speedKts = 0, stepMs = 1000, stands = false): HoverContact {
  let contact: HoverContact | null = null
  heightsFt.forEach((ft, i) => {
    contact = hoverContactAfter(contact, { at: i * stepMs, height: ft * FT, speedKts, stands, moved: false }, NEVER)
  })
  if (contact === null) throw new Error('contactOf() needs at least one height')
  return contact
}

const restFt = (contact: HoverContact) => (contact.rest === null ? null : contact.rest / FT)

/** The memory of an aircraft that never stands still. */
function hoverMemoryAt(
  previous: HoverMemory | null,
  observations: AircraftObservation[],
  displayTime: number,
  samplesFrom: number,
): HoverMemory | null {
  const bounds = { samplesFrom, typeFrom: NEVER }
  return readHoverMemory(previous, observations, displayTime, bounds, () => ({ stands: false, moved: false }))
}

const observe = (heightsFt: (number | undefined)[]) =>
  heightsFt.map((ft, i) => ({
    observedAt: i * 1000,
    groundspeed: 0,
    heightAboveGround: ft === undefined ? undefined : ft * FT,
  })) as AircraftObservation[]

describe('the first sample', () => {
  it.each([
    [16, 4.9, true],
    [16.1, 0, false],
    [3, 5, false],
  ])('at %s ft and %s kt: in contact is %s', (ft, kt, expected) => {
    expect(contactOf([ft], kt).inContact).toBe(expected)
  })
})

describe('confirming a resting height', () => {
  it('takes a run of 5 s, not one of 4', () => {
    expect(restFt(contactOf([3, 3, 3, 3, 3], 12))).toBeNull()
    expect(restFt(contactOf([3, 3, 3, 3, 3, 3], 12))).toBeCloseTo(3, 9)
  })

  it('takes 3 samples, not 2 far apart', () => {
    expect(restFt(contactOf([3, 3], 0, 10_000))).toBeNull()
    expect(restFt(contactOf([3, 3, 3], 0, 10_000))).toBeCloseTo(3, 9)
  })

  it('takes the second-lowest of a run moving 0.25 ft, and none of one moving more', () => {
    expect(restFt(contactOf([3, 3.25, 3.1, 3.2, 3.2, 3.2]))).toBeCloseTo(3.1, 9)
    expect(restFt(contactOf([3, 3.3, 3.1, 3.2, 3.2, 3.2]))).toBeNull()
  })

  it('takes none over 16 ft', () => {
    expect(restFt(contactOf([16.1, 16.1, 16.1, 16.1, 16.1, 16.1]))).toBeNull()
  })

  it('moves to a steady run up to 1.5 ft over it, never to a higher one', () => {
    const steady = (ft: number) => [3, 3, 3, 3, 3, 3, 10, ft, ft, ft, ft, ft, ft]
    expect(restFt(contactOf(steady(4.4)))).toBeCloseTo(4.4, 9)
    expect(contactOf(steady(4.4)).inContact).toBe(true)
    expect(restFt(contactOf(steady(4.6)))).toBeCloseTo(3, 9)
    expect(contactOf(steady(4.6)).inContact).toBe(false)
  })

  it('takes none more than 1.5 ft over the lowest height read, until it is steady for 30 s', () => {
    const steady = (samples: number) => contactOf([3, ...Array<number>(samples).fill(9)])
    expect(restFt(steady(30))).toBeNull()
    expect(restFt(steady(31))).toBeCloseTo(9, 9)
    expect(restFt(contactOf([3, 10, 4.4, 4.4, 4.4, 4.4, 4.4, 4.4]))).toBeCloseTo(4.4, 9)
  })

  it('follows the height down in contact, also when that is not steady', () => {
    expect(restFt(contactOf([3, 3, 3, 3, 3, 3, 2.6, 2.2, 2.6, 2.2, 2.6, 2.2]))).toBeCloseTo(2.2, 9)
  })
})

describe('contact', () => {
  it('is left over 1.5 ft above the resting height and entered below 0.5 ft', () => {
    const standing = contactOf([3, 3, 3, 3, 3, 3])
    expect(hoverContactAt(standing, 4.4 * FT)).toBe(true)
    expect(hoverContactAt(standing, 4.6 * FT)).toBe(false)
    const hovering = { ...standing, inContact: false }
    expect(hoverContactAt(hovering, 3.6 * FT)).toBe(false)
    expect(hoverContactAt(hovering, 3.4 * FT)).toBe(true)
  })

  it('on the first sample alone outlasts any speed, and ends over 1.5 ft above it', () => {
    const taxi = { speedKts: 25, stands: false, moved: false }
    const rolling = hoverContactAfter(contactOf([3]), { at: 1000, height: 3 * FT, ...taxi }, NEVER)
    expect(rolling.inContact).toBe(true)
    expect(hoverContactAfter(rolling, { at: 8000, height: 4.6 * FT, ...taxi }, NEVER).inContact).toBe(false)
  })

  it('on the first sample alone outlasts a change over a silence of more than 5 s', () => {
    expect(contactOf([3, 3.8], 0, 6000).inContact).toBe(true)
    expect(contactOf([3, 3.8], 0, 5000).inContact).toBe(false)
  })
})

describe('a silence', () => {
  const landed = contactOf([9, 7, 5, 3], 0, 1000, true)
  const LANDED_MS = 3000

  it('after a sample the aircraft stands after confirms its height once it is 5 s long', () => {
    expect(hoverContactInSilence(landed, LANDED_MS + 4900, NEVER)).toBe(landed)
    const silent = hoverContactInSilence(landed, LANDED_MS + 5000, NEVER)
    expect(restFt(silent)).toBeCloseTo(3, 9)
    expect(silent.inContact).toBe(true)
  })

  it('after a sample the aircraft does not stand after, or over 16 ft, tells nothing', () => {
    const moving = contactOf([9, 7, 5, 3])
    expect(hoverContactInSilence(moving, 60_000, NEVER)).toBe(moving)
    const high = contactOf([40, 30, 16.1], 0, 1000, true)
    expect(hoverContactInSilence(high, 60_000, NEVER)).toBe(high)
  })

  it('confirms a height far over the lowest read only once it is 30 s long', () => {
    const hovering = contactOf([3, 9], 0, 1000, true)
    expect(restFt(hoverContactInSilence(hovering, 30_900, NEVER))).toBeNull()
    expect(restFt(hoverContactInSilence(hovering, 31_000, NEVER))).toBeCloseTo(9, 9)
  })

  it('keeps the resting height it confirmed whatever the sample that ends it reads, which decides contact', () => {
    const still = { speedKts: 0, stands: true, moved: false }
    const ended = (ft: number) =>
      hoverContactAfter(landed, { at: LANDED_MS + 20_000, height: ft * FT, ...still }, NEVER)
    expect(restFt(ended(3.2))).toBeCloseTo(3, 9)
    expect(ended(3.2).inContact).toBe(true)
    expect(restFt(ended(9))).toBeCloseTo(3, 9)
    expect(ended(9).inContact).toBe(false)
  })
})

describe('the memory at a display time', () => {
  const heights = [3, 3, undefined, 3, 3, 3, 3, 9, 9.5, 9, 9.5]
  const observations = observe(heights)

  it('is null without a height', () => {
    expect(hoverMemoryAt(null, observe([undefined]), 5000, 0)).toBeNull()
  })

  it('reads the first sample before its time and none after the display time', () => {
    expect(hoverMemoryAt(null, observations, -1000, 0)?.lastAt).toBe(0)
    expect(hoverMemoryAt(null, observations, 6500, 0)?.lastAt).toBe(6000)
  })

  it('is the same read at once as read frame by frame', () => {
    let played = hoverMemoryAt(null, observations, -500, 0)
    for (let time = -480; time <= 11_000; time += 16) {
      played = hoverMemoryAt(played, observations, time, 0)
      expect(played).toEqual(hoverMemoryAt(null, observations, time, 0))
    }
  })

  it('leaves out the samples of another type', () => {
    expect(hoverMemoryAt(null, observations, 11_000, 7000)?.firstAt).toBe(7000)
  })
})

it('the height above ground decides the drawn height up to 100 ft, none of it from 300 ft', () => {
  expect([40, 100, 200, 300, 400].map((ft) => hoverHeightShare(ft * FT))).toEqual([1, 1, expect.closeTo(0.5, 9), 0, 0])
})
