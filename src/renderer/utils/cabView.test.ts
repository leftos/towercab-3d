import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import { cabParts, isInsideCab } from '@/utils/cabView'

const bounds = new Cesium.BoundingSphere(new Cesium.Cartesian3(100, 200, 300), 4)
const beyond = (meters: number) => new Cesium.Cartesian3(100 + bounds.radius + meters, 200, 300)

describe('isInsideCab', () => {
  it('is true inside the sphere and a little outside it, false further out', () => {
    expect(isInsideCab(bounds.center, bounds)).toBe(true)
    expect(isInsideCab(beyond(0.4), bounds)).toBe(true)
    expect(isInsideCab(beyond(0.6), bounds)).toBe(false)
  })
})

describe('cabParts', () => {
  it.each([
    [true, false, { cab: true, darkGlass: true, clearGlass: false }],
    [true, true, { cab: true, darkGlass: true, clearGlass: false }],
    [false, false, { cab: false, darkGlass: true, clearGlass: false }],
    [false, true, { cab: true, darkGlass: false, clearGlass: true }],
  ])('with the camera inside %s and the setting %s', (isInside, fromOutside, parts) => {
    expect(cabParts({ isInside, fromOutside })).toEqual(parts)
  })
})
