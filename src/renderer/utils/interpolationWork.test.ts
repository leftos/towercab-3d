import { afterEach, expect, it, vi } from 'vitest'

const page = vi.hoisted(() => ({ now: 1000, frames: [] as Array<() => void>, run: () => {} }))

vi.mock('react', () => {
  const api = { useState: <T>(initial: T) => [initial, () => {}], useEffect: (effect: () => unknown) => void effect() }
  return { ...api, default: api }
})

// The first thing a run of the interpolation loop reads: here it takes the time a test gives it, and throws.
vi.mock('@/hooks/useAircraftDataSource', () => ({ getAircraftDataSource: () => page.run() }))

// First, since the stores import each other in a ring: entered elsewhere, vnasStore uses the timeline store before it is set up.
import '@/stores/vnasStore'
import { useAircraftInterpolation } from '@/hooks/useAircraftInterpolation'
import { readInterpolationWork } from '@/utils/interpolationWork'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('holds the time of the latest run of the interpolation loop, which goes on after a run that throws', () => {
  vi.stubGlobal('requestAnimationFrame', (callback: () => void) => page.frames.push(callback))
  vi.spyOn(performance, 'now').mockImplementation(() => page.now)
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  const runTaking = (ms: number) => {
    page.run = () => {
      page.now += ms
      throw new Error('bad frame')
    }
    const frame = page.frames.shift()
    if (!frame) throw new Error('the loop asked for no frame')
    frame()
  }

  // The mocked React runs the hook's effects at once, which starts the loop.
  useAircraftInterpolation()
  expect(readInterpolationWork()).toBe(0)

  runTaking(7)
  expect(readInterpolationWork()).toBe(7)
  runTaking(4)
  expect(readInterpolationWork()).toBe(4)

  expect(logged).toHaveBeenCalledTimes(2)
  expect(page.frames).toHaveLength(1)
})
