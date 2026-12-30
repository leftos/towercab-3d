import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '@/types/settings'
import { checkedBuildingShadows, flatBuildingShadows, withBuildingShadows } from '@/utils/buildingShadows'

describe('withBuildingShadows', () => {
  it('gives a group without the old key back as the same object', () => {
    const graphics = { buildingShadows: true, msaaSamples: 4 }
    expect(withBuildingShadows(graphics)).toBe(graphics)
  })

  it.each<[unknown, unknown]>([
    [true, false],
    [false, true],
    [null, null],
    ['yes', 'yes'],
  ])('puts %j under the new key as %j, and the old key goes', (aircraftShadowsOnly, buildingShadows) => {
    const graphics = { aircraftShadowsOnly, msaaSamples: 4 }
    expect(withBuildingShadows(graphics)).toStrictEqual({ buildingShadows, msaaSamples: 4 })
  })

  it('keeps the new key where both stand, and the old key goes', () => {
    const graphics = { aircraftShadowsOnly: true, buildingShadows: true }
    expect(withBuildingShadows(graphics)).toStrictEqual({ buildingShadows: true })
  })

  it.each([undefined, null])('gives %s back', (graphics) => {
    expect(withBuildingShadows(graphics)).toBe(graphics)
  })
})

describe('checkedBuildingShadows', () => {
  const byDefault = DEFAULT_SETTINGS.graphics.buildingShadows

  it.each<[unknown, boolean]>([
    [true, true],
    [false, false],
    [null, byDefault],
    ['yes', byDefault],
    [undefined, byDefault],
  ])('reads %j as %s and keeps the other values', (buildingShadows, expected) => {
    const graphics = { buildingShadows, msaaSamples: 4 }
    expect(checkedBuildingShadows(graphics)).toStrictEqual({ buildingShadows: expected, msaaSamples: 4 })
  })
})

describe('flatBuildingShadows', () => {
  it.each<[unknown, unknown]>([
    [undefined, DEFAULT_SETTINGS.graphics.buildingShadows],
    [null, DEFAULT_SETTINGS.graphics.buildingShadows],
    [true, false],
    [false, true],
    ['yes', 'yes'],
  ])('of %j is %j', (aircraftShadowsOnly, expected) => {
    expect(flatBuildingShadows(aircraftShadowsOnly)).toBe(expected)
  })
})
