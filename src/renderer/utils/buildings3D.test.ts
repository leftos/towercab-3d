import { describe, expect, it } from 'vitest'
import type { Buildings3D } from '@/types/settings'
import { buildingsInView, isBuildings3D, withBuildings3D } from '@/utils/buildings3D'

describe('isBuildings3D', () => {
  it.each<[unknown, boolean]>([
    ['all', true],
    ['cab', true],
    ['off', true],
    [true, false],
    [false, false],
    [null, false],
    ['on', false],
    [undefined, false],
  ])('of %j is %s', (value, expected) => {
    expect(isBuildings3D(value)).toBe(expected)
  })
})

describe('withBuildings3D', () => {
  it('gives a group without the old key back as the same object', () => {
    const cesium = { buildings3D: 'cab', terrainQuality: 3 }
    expect(withBuildings3D(cesium)).toBe(cesium)
  })

  it.each<[unknown, unknown]>([
    [true, 'all'],
    [false, 'off'],
    [null, null],
    ['yes', 'yes'],
  ])('puts %j under the new key as %j, and the old key goes', (show3DBuildings, buildings3D) => {
    expect(withBuildings3D({ show3DBuildings, terrainQuality: 3 })).toStrictEqual({ buildings3D, terrainQuality: 3 })
  })

  it('keeps the new key where both stand, and the old key goes', () => {
    expect(withBuildings3D({ show3DBuildings: true, buildings3D: 'cab' })).toStrictEqual({ buildings3D: 'cab' })
  })

  it.each([undefined, null])('gives %s back', (cesium) => {
    expect(withBuildings3D(cesium)).toBe(cesium)
  })
})

describe('buildingsInView', () => {
  it.each<[Buildings3D, string, boolean, boolean, Buildings3D]>([
    ['all', 'the main view', false, true, 'all'],
    ['all', 'the main view', false, false, 'all'],
    ['all', 'an inset', true, true, 'all'],
    ['all', 'an inset', true, false, 'off'],
    ['cab', 'the main view', false, true, 'cab'],
    ['cab', 'the main view', false, false, 'cab'],
    ['cab', 'an inset', true, true, 'off'],
    ['cab', 'an inset', true, false, 'off'],
    ['off', 'the main view', false, true, 'off'],
    ['off', 'the main view', false, false, 'off'],
    ['off', 'an inset', true, true, 'off'],
    ['off', 'an inset', true, false, 'off'],
  ])('of %s in %s (inset %s, insets switch %s) is %s', (mode, _view, isInset, insetBuildings, expected) => {
    expect(buildingsInView(mode, isInset, insetBuildings)).toBe(expected)
  })
})
