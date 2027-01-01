import type * as Cesium from 'cesium'
import { describe, expect, it, vi } from 'vitest'
import { followTowerSnow, setTowerSnow, towerSnow } from '@/utils/towerSnow'

const scene = () => ({}) as Cesium.Scene

describe('the snow on the towers of a scene', () => {
  it('is none until it is set, and each scene has its own', () => {
    const [main, inset] = [scene(), scene()]
    expect(towerSnow(main)).toBe(0)
    setTowerSnow(main, 0.9)
    expect(towerSnow(main)).toBe(0.9)
    expect(towerSnow(inset)).toBe(0)
  })

  it('tells a follower what holds, then each change, until it stops', () => {
    const main = scene()
    setTowerSnow(main, 0.5)
    const heard = vi.fn()
    const stop = followTowerSnow(main, heard)
    setTowerSnow(main, 0.5)
    setTowerSnow(main, 0)
    stop()
    setTowerSnow(main, 1)
    expect(heard.mock.calls).toEqual([[0.5], [0]])
  })
})
