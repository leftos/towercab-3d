import { describe, expect, it } from 'vitest'
import { binocularFrame, frameRadius } from '@/utils/binocularFrame'

/** Dark enough to be seen as frame rather than picture */
const SEEN_AS_DARK = 0.675

/** The radius over half the height, and the darkness at the corner, the middles of two edges, an eighth in and the centre */
const SHAPES: [string, number, number, number, number[]][] = [
  ['a desktop window', 480, 270, 0.9308, [0.8709, 0.7241, 0.6729, 0.4196, 0]],
  ['a phone on its side', 422, 195, 1.1159, [0.8738, 0.4933, 0.7805, 0.2563, 0]],
  ['a phone upright', 195, 422, 1.1159, [0.8738, 0.4933, 0.7805, 0.2563, 0]],
]

describe.each(SHAPES)('the frame for %s', (_name, width, height, radius, darkness) => {
  const alpha = binocularFrame(width, height)

  it('has fields of the size that leaves a tenth of the window dark', () => {
    expect(Math.abs(frameRadius(width / height) - radius)).toBeLessThan(0.01)
    const dark = alpha.filter((value) => value > SEEN_AS_DARK * 255).length / alpha.length
    expect(Math.abs(dark - 0.1)).toBeLessThan(0.01)
  })

  it('is as dark as the drawing it was chosen from', () => {
    const points = [
      [0, 0],
      [Math.floor(width / 2), 0],
      [0, Math.floor(height / 2)],
      [Math.floor(width / 8), Math.floor(height / 8)],
      [Math.floor(width / 2), Math.floor(height / 2)],
    ]
    points.forEach(([x, y], i) => {
      expect(Math.abs(alpha[y * width + x] / 255 - darkness[i])).toBeLessThan(0.03)
    })
  })

  it('is the same on both sides, top and bottom', () => {
    const [x, y] = [7, 11]
    const corner = alpha[y * width + x]
    expect(alpha[y * width + (width - 1 - x)]).toBe(corner)
    expect(alpha[(height - 1 - y) * width + x]).toBe(corner)
  })
})
