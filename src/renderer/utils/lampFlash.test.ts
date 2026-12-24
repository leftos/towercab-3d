import { describe, expect, it } from 'vitest'
import { lampLit, markFlashingMaterial } from '@/utils/lampFlash'

describe('lampLit', () => {
  it('lights the lamp for the first half of each period', () => {
    const rate = 30
    expect(lampLit(0, rate)).toBe(true)
    expect(lampLit(999, rate)).toBe(true)
    expect(lampLit(1000, rate)).toBe(false)
    expect(lampLit(1999, rate)).toBe(false)
    expect(lampLit(2000, rate)).toBe(true)
  })
})

describe('markFlashingMaterial', () => {
  it('marks the named material only, and marking twice changes nothing', () => {
    const gltf = {
      materials: [
        { name: 'obstruction_light', emissiveFactor: [1, 0.05, 0.02] },
        { name: 'obstruction_light', emissiveFactor: [0.5, 0.5, 0.5] },
        { name: 'glass', emissiveFactor: [0.2, 0.3, 0.4] },
      ],
    }
    expect(markFlashingMaterial(gltf, 'obstruction_light')).toBe(true)
    expect(gltf.materials).toEqual([
      { name: 'obstruction_light', emissiveFactor: [-1, -0.05, -0.02] },
      { name: 'obstruction_light', emissiveFactor: [-0.5, -0.5, -0.5] },
      { name: 'glass', emissiveFactor: [0.2, 0.3, 0.4] },
    ])
    const marked = structuredClone(gltf)
    expect(markFlashingMaterial(gltf, 'obstruction_light')).toBe(true)
    expect(gltf).toEqual(marked)
  })

  it('reports a name the model does not have, and a material that gives no light', () => {
    const withoutFactor = { name: 'lamp' }
    const dark = { name: 'lamp', emissiveFactor: [0, 0, 0] }
    expect(markFlashingMaterial({ materials: [{ name: 'glass', emissiveFactor: [1, 1, 1] }] }, 'lamp')).toBe(false)
    expect(markFlashingMaterial({ materials: [withoutFactor] }, 'lamp')).toBe(false)
    expect(markFlashingMaterial({ materials: [dark] }, 'lamp')).toBe(false)
    expect(markFlashingMaterial({}, 'lamp')).toBe(false)
    expect(withoutFactor).toEqual({ name: 'lamp' })
    expect(dark).toEqual({ name: 'lamp', emissiveFactor: [0, 0, 0] })
  })
})
