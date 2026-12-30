import { describe, expect, it } from 'vitest'
import { facadeNightAt } from '@/utils/facadeNight'

describe('facadeNightAt', () => {
  it('is 0 by day and 1 at night', () => {
    expect(facadeNightAt(10)).toBe(0)
    expect(facadeNightAt(-20)).toBe(1)
  })

  it('is halfway where the sun elevation sine is halfway along the curve', () => {
    const elevation = (Math.asin(-0.035) * 180) / Math.PI

    expect(facadeNightAt(elevation)).toBeCloseTo(0.5, 12)
  })
})
