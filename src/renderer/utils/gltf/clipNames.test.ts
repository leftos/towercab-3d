import { describe, expect, it } from 'vitest'
import { classifyAnimationClip, isCentreWheelClip } from '@/utils/gltf/clipNames'

describe('the clips of the Twin Otter', () => {
  it.each([
    ['Wheel_L_Roll', false],
    ['Wheel_R_Roll', false],
    ['Wheel_F_Roll', true],
  ])('%s turns a wheel, on the centreline: %s', (name, onCentreline) => {
    expect(classifyAnimationClip(name)).toBe('wheelSpin')
    expect(isCentreWheelClip(name)).toBe(onCentreline)
  })

  it('no motion drives its steering clip', () => {
    expect(classifyAnimationClip('Steering')).toBeNull()
  })
})
