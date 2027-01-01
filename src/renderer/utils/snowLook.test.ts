import { describe, expect, it } from 'vitest'
import { snowLook, snowShare } from '@/utils/snowLook'

describe('snowShare', () => {
  it('is nothing without snow, grows with the depth and closes', () => {
    expect(snowShare(0)).toBe(0)
    expect(snowShare(5)).toBeCloseTo(Math.tanh(5 / 14), 10)
    expect(snowShare(30)).toBeGreaterThan(0.95)
    expect(snowShare(200)).toBeCloseTo(1, 6)
  })
})

describe('snowLook', () => {
  it.each([1, 5, 30])('is that of a thin cover at %s mm', (depthMm) => {
    expect(snowLook(depthMm)).toEqual({ keep: 0.22, drift: 0.07, steeper: 0 })
  })

  it('hides the imagery, drifts and covers steeper ground at 200 mm', () => {
    const { keep, drift, steeper } = snowLook(200)
    expect(keep).toBeCloseTo(0.06, 10)
    expect(drift).toBeCloseTo(0.16, 10)
    expect(steeper).toBeGreaterThan(0)
  })

  it('changes no further above 200 mm', () => {
    expect(snowLook(1500)).toEqual(snowLook(200))
  })

  it('changes one way only from 30 to 200 mm', () => {
    const looks = [30, 40, 60, 100, 150, 200].map(snowLook)
    for (const [index, look] of looks.slice(1).entries()) {
      expect(look.keep).toBeLessThan(looks[index].keep)
      expect(look.drift).toBeGreaterThan(looks[index].drift)
      expect(look.steeper).toBeGreaterThan(looks[index].steeper)
    }
  })
})
