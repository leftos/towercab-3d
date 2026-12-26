import { describe, expect, it } from 'vitest'
import { CLOUD_LIGHT_COLORS } from '@/constants/weather'
import { cloudLightAt } from '@/utils/cloudLight'

type Rgb = readonly [number, number, number]

function lightAt(elevationDeg: number): { sun: Rgb; sky: Rgb } {
  const { sun, sky } = cloudLightAt(elevationDeg, { sun: { x: 0, y: 0, z: 0 }, sky: { x: 0, y: 0, z: 0 } })
  return { sun: [sun.x, sun.y, sun.z], sky: [sky.x, sky.y, sky.z] }
}

function expectLight(elevationDeg: number, sun: Rgb, sky: Rgb): void {
  const light = lightAt(elevationDeg)
  for (const i of [0, 1, 2]) {
    expect(light.sun[i], `sun channel ${i} at ${elevationDeg}`).toBeCloseTo(sun[i], 9)
    expect(light.sky[i], `sky channel ${i} at ${elevationDeg}`).toBeCloseTo(sky[i], 9)
  }
}

describe('cloudLightAt', () => {
  it.each<[number, Rgb, Rgb]>([
    [-12, [1.0, 0.98, 0.95], [0.62, 0.66, 0.7]],
    [-6, [0.9, 0.85, 0.87], [0.58, 0.63, 0.71]],
    [-3, [1.0, 0.8, 0.7], [0.58, 0.62, 0.7]],
    [0, [1.12, 0.87, 0.63], [0.6, 0.63, 0.69]],
    [4, [1.02, 0.89, 0.73], [0.59, 0.64, 0.71]],
    [10, [1.0, 0.95, 0.87], [0.59, 0.65, 0.72]],
    [20, [1.0, 0.98, 0.95], [0.58, 0.65, 0.73]],
  ])('gives the colours of the row at %d degrees', (elevationDeg, sun, sky) => {
    expect(CLOUD_LIGHT_COLORS).toHaveLength(7)
    expectLight(elevationDeg, sun, sky)
  })

  it('gives the mean of two rows halfway between them', () => {
    expectLight(2, [1.07, 0.88, 0.68], [0.595, 0.635, 0.7])
  })

  it.each([-12, -40, -90])('holds the night colours at %d degrees', (elevationDeg) => {
    expectLight(elevationDeg, [1.0, 0.98, 0.95], [0.62, 0.66, 0.7])
  })

  it.each([20, 90])('holds the colours of the high sun at %d degrees', (elevationDeg) => {
    expectLight(elevationDeg, [1.0, 0.98, 0.95], [0.58, 0.65, 0.73])
  })

  it('moves no channel by more than 0.01 over a tenth of a degree', () => {
    let previous = lightAt(-90)
    for (let tenths = -899; tenths <= 900; tenths++) {
      const next = lightAt(tenths / 10)
      for (const side of ['sun', 'sky'] as const)
        for (const i of [0, 1, 2])
          expect(Math.abs(next[side][i] - previous[side][i]), `${side} ${i} at ${tenths / 10}`).toBeLessThanOrEqual(
            0.01,
          )
      previous = next
    }
  })

  it('writes into the target it is given', () => {
    const target = { sun: { x: 0, y: 0, z: 0 }, sky: { x: 0, y: 0, z: 0 } }
    const { sun, sky } = target
    expect(cloudLightAt(0, target)).toBe(target)
    expect(target.sun).toBe(sun)
    expect(target.sky).toBe(sky)
  })
})
