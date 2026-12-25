import type * as Cesium from 'cesium'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** React's hooks for one mounted component: state by call order, layout effects on every render, effects on the first */
const hooks = vi.hoisted(() => {
  let states: unknown[] = []
  let index = 0
  let isMounted = false
  return {
    reset() {
      states = []
      isMounted = false
    },
    render(run: () => void) {
      index = 0
      run()
      isMounted = true
    },
    useState(initial: () => unknown) {
      const at = index++
      if (!(at in states)) states[at] = typeof initial === 'function' ? initial() : initial
      return [states[at], () => {}]
    },
    useEffect(run: () => void) {
      if (!isMounted) run()
    },
  }
})
vi.mock('react', () => ({
  useState: hooks.useState,
  useEffect: hooks.useEffect,
  useLayoutEffect: (run: () => void) => run(),
}))

const DRY = { active: false, types: [] as unknown[], hasThunderstorm: false }
const HEAVY_RAIN = { active: true, types: [{ type: 'rain', intensity: 'heavy', code: '+RA' }], hasThunderstorm: false }

const weather = vi.hoisted(() => ({
  precipitation: {} as unknown,
  lastFetchTime: 0,
  currentMetar: {} as unknown,
  interpolatedWeather: null,
  cameraPosition: null as { lat: number; lon: number } | null,
}))
vi.mock('@/stores/weatherStore', () => ({
  useWeatherStore: (select: (state: typeof weather) => unknown) => select(weather),
}))

import { useGroundWetness, wetGroundHandle } from '@/hooks/useGroundWetness'

describe('useGroundWetness', () => {
  let nowMs = 0
  let frame = () => {}
  const viewer = {
    isDestroyed: () => false,
    scene: {
      preRender: {
        addEventListener: (step: () => void) => {
          frame = step
          return () => {}
        },
      },
    },
  } as unknown as Cesium.Viewer
  const wetness = () => wetGroundHandle(viewer).state().weather

  function render(airportIcao: string | null): void {
    hooks.render(() => useGroundWetness(viewer, airportIcao))
  }

  function write(precipitation: unknown): void {
    weather.precipitation = precipitation
    weather.lastFetchTime += 1000
  }

  beforeEach(() => {
    hooks.reset()
    nowMs = 5000
    vi.spyOn(performance, 'now').mockImplementation(() => nowMs)
    weather.cameraPosition = { lat: 37.62, lon: -122.38 }
    write(HEAVY_RAIN)
    return () => vi.restoreAllMocks()
  })

  it('counts the time a minimised window drew no frames', () => {
    render('KSFO')
    frame()
    expect(wetness()).toBeCloseTo(1, 3)
    write(DRY)
    render('KSFO')
    nowMs += 1_800_000
    frame()
    expect(wetness()).toBe(0)
    write(HEAVY_RAIN)
    render('KSFO')
    nowMs += 1_800_000
    frame()
    expect(wetness()).toBeCloseTo(1, 3)
  })

  it('takes the camera position from the store: a jump holds the ground until the next weather', () => {
    render(null)
    frame()
    weather.cameraPosition = { lat: 33.94, lon: -118.4 }
    weather.precipitation = DRY
    render(null)
    nowMs += 60_000
    frame()
    expect(wetness()).toBeCloseTo(1, 3)
    write(DRY)
    render(null)
    nowMs += 16
    frame()
    expect(wetness()).toBe(0)
  })
})
