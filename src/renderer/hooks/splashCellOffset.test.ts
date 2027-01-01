import * as Cesium from 'cesium'
import { describe, expect, it } from 'vitest'
import { WET_GROUND_SPLASHES } from '@/constants/weather'
import { splashCellOffset } from '@/hooks/weather/createWeatherStage'

describe('splashCellOffset', () => {
  it('wraps the splash offset into one cell wrap, so 50 km and 50 km less whole wraps give the same uniform', () => {
    const wrap = WET_GROUND_SPLASHES.cellM * WET_GROUND_SPLASHES.cellWrap
    const at = (x: number, y: number) => splashCellOffset({ x, y, z: 0 }, new Cesium.Cartesian2())
    const far = at(50_000, -50_000)
    const near = at(50_000 - 162 * wrap, -50_000 + 3 * wrap)
    expect(Math.abs(far.x - near.x)).toBeLessThan(1e-6)
    expect(Math.abs(far.y - near.y)).toBeLessThan(1e-6)
    expect(at(0, 0).x).toBe(0)
    expect(at(0, 0).y).toBe(0)
    expect(at(wrap, wrap).x).toBe(0)
    expect(at(wrap, wrap).y).toBe(0)
    for (const [x, y] of [
      [0, 0],
      [wrap, wrap],
      [50_000, -50_000],
      [-0.1, -wrap * 2.5],
    ] as const) {
      const offset = at(x, y)
      expect(offset.x).toBeGreaterThanOrEqual(0)
      expect(offset.x).toBeLessThan(wrap)
      expect(offset.y).toBeGreaterThanOrEqual(0)
      expect(offset.y).toBeLessThan(wrap)
    }
    expect(at(-0.1, 0).x).toBeCloseTo(wrap - 0.1, 9)
  })
})
