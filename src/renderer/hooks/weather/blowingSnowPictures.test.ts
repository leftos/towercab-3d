import { describe, expect, it } from 'vitest'
import { BLOWING_SNOW } from '@/constants/weather'
import { paintGroups, paintGusts, type SnowPicture } from '@/hooks/weather/blowingSnowPictures'

const PICTURES: [name: string, paint: () => SnowPicture, mean: number][] = [
  ['gusts', paintGusts, BLOWING_SNOW.gustMean],
  ['groups', paintGroups, BLOWING_SNOW.groupMean],
]

/** Mean difference between the first channel of texels and that of their neighbours one step on, by column or row */
function stepsAt({ size, texels }: SnowPicture, isAlong: boolean): number[] {
  const at = (x: number, y: number) => texels[((y % size) * size + (x % size)) * 2]
  return Array.from({ length: size }, (_, line) => {
    let sum = 0
    for (let i = 0; i < size; i++) {
      sum += isAlong ? Math.abs(at(line + 1, i) - at(line, i)) : Math.abs(at(i, line + 1) - at(i, line))
    }
    return sum / size
  })
}

describe.each(PICTURES)('the picture of the %s', (_name, paint, mean) => {
  const picture = paint()

  it.each([
    ['left edge meets its right', true],
    ['top meets its bottom', false],
  ])('tiles: its %s', (_edges, isAlong) => {
    const steps = stepsAt(picture, isAlong)
    const seam = steps[picture.size - 1]
    expect(seam).toBeLessThanOrEqual(Math.max(...steps.slice(0, -1)))
    expect(seam).toBeGreaterThan(0)
  })

  it('has the mean it is scaled to', () => {
    let sum = 0
    for (let i = 0; i < picture.texels.length; i += 2) sum += picture.texels[i]
    expect(sum / (picture.texels.length / 2) / 255).toBeCloseTo(mean, 2)
  })

  it('comes out the same twice', () => {
    expect(paint().texels).toEqual(picture.texels)
  })

  it('has clear ground and full snow in it', () => {
    let [least, most] = [255, 0]
    for (let i = 0; i < picture.texels.length; i += 2) {
      least = Math.min(least, picture.texels[i])
      most = Math.max(most, picture.texels[i])
    }
    expect(least).toBe(0)
    expect(most).toBeGreaterThan(220)
  })
})

describe('the gust picture', () => {
  it('wavers by both sides of the middle in its second channel, never at once', () => {
    const { size, texels } = paintGusts()
    let [least, most, steepest] = [255, 0, 0]
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const value = texels[(y * size + x) * 2 + 1]
        least = Math.min(least, value)
        most = Math.max(most, value)
        steepest = Math.max(steepest, Math.abs(texels[(y * size + ((x + 1) % size)) * 2 + 1] - value))
      }
    }
    expect(least).toBeLessThan(100)
    expect(most).toBeGreaterThan(155)
    expect(steepest).toBeLessThan(30)
  })
})
