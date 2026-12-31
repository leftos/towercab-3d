import { describe, expect, it } from 'vitest'
import {
  formatStrength,
  frameOpacity,
  frameScale,
  keptFieldOfView,
  openingFov,
  startStrength,
  steppedProgress,
  strengthFov,
} from '@/utils/binoculars'

const FREE = { viewMode: '3d', followingCallsign: null, fov: 40, followZoom: 2 } as const

describe('the strength', () => {
  it.each([
    [7, 60 / 7],
    [20, 3],
    [3, 20],
  ])('of %s times is measured against the 60 degree view', (strength, fov) => {
    expect(strengthFov(strength)).toBeCloseTo(fov, 10)
  })

  it.each([
    ['the kept one in the normal view', 7, 60, 7],
    ['the kept one in a wide view', 7, 100, 7],
    ["the view's own where that is narrower", 7, 5, 12],
    ['20 at most', 7, 2, 20],
    ['3 at least', 1, 60, 3],
  ])('starts at %s', (_name, kept, fov, strength) => {
    expect(startStrength(kept, fov)).toBeCloseTo(strength, 10)
  })

  it.each([
    [7, '7x'],
    [6.98, '7x'],
    [7.46, '7.5x'],
    [20, '20x'],
    [12.34, '12.3x'],
  ])('%s is written %s', (strength, text) => {
    expect(formatStrength(strength)).toBe(text)
  })
})

describe('the field of view that is kept', () => {
  it.each([
    ['the free view', FREE, 40],
    ['a follow', { ...FREE, followingCallsign: 'UAL3' }, 30],
    ['the top-down view', { ...FREE, viewMode: 'topdown' as const }, 60],
  ])('is that of %s', (_name, camera, fov) => {
    expect(keptFieldOfView(camera)).toBe(fov)
  })
})

describe('the opening', () => {
  it('takes 150 ms of drawn time each way, and stops at its ends', () => {
    expect(steppedProgress(0, true, 75)).toBeCloseTo(0.5, 10)
    expect(steppedProgress(0.5, true, 500)).toBe(1)
    expect(steppedProgress(1, false, 75)).toBeCloseTo(0.5, 10)
    expect(steppedProgress(0.5, false, 500)).toBe(0)
  })

  it('narrows the view from the kept one to the zoomed one without turning back', () => {
    const shown = [0, 0.25, 0.5, 0.75, 1].map((eased) => openingFov(60, 3, eased))
    expect(shown[0]).toBe(60)
    expect(shown[4]).toBe(3)
    expect([...shown].sort((a, b) => b - a)).toEqual(shown)
  })

  it('closes the frame in from 2.4 times its size', () => {
    expect(frameScale(0)).toBeCloseTo(2.4, 10)
    expect(frameScale(1)).toBeCloseTo(1, 10)
    expect(frameOpacity(0)).toBe(0)
    expect(frameOpacity(1)).toBe(1)
  })
})
