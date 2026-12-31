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

import { drawnSplashRate, useGroundWetness, type WetGround, wetGroundHandle } from '@/hooks/useGroundWetness'
import { DROP_BUILD_UP_S, DROP_FRAME_MAX_S, DROP_THIN_OUT_S } from '@/utils/precipitationDrops'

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

  function render(airportIcao: string | null): WetGround {
    let wetGround: WetGround | undefined
    hooks.render(() => {
      wetGround = useGroundWetness(viewer, airportIcao).wetGround
    })
    if (!wetGround) throw new Error('the hook gave no wet ground')
    return wetGround
  }

  /** Steps frames DROP_FRAME_MAX_S apart, each counting as one frame, for `seconds` */
  function runFrames(seconds: number): void {
    const stepMs = DROP_FRAME_MAX_S * 1000
    for (let passed = 0; passed < seconds * 1000; passed += stepMs) {
      nowMs += stepMs
      frame()
    }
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
    weather.currentMetar = {}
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

  function splashRate(types: { type: string; intensity: string }[]): number {
    write({ active: types.length > 0, types: types.map((type) => ({ ...type, code: 'X' })), hasThunderstorm: false })
    const wetGround = render('KSFO')
    wetGround.enabled = true
    frame()
    runFrames(DROP_BUILD_UP_S)
    return drawnSplashRate(wetGround)
  }

  /** A view of `airportIcao` after its first frame */
  function viewAfterFirstFrame(airportIcao: string | null): { wetGround: WetGround; rate: () => number } {
    const wetGround = render(airportIcao)
    frame()
    return { wetGround, rate: () => wetGround.rainRamp.rateMmH }
  }

  /** One frame counted in full, of `airportIcao` with what the store holds now */
  function step(airportIcao: string | null): void {
    render(airportIcao)
    nowMs += DROP_FRAME_MAX_S * 1000
    frame()
  }

  it.each(['rain', 'drizzle', 'hail'])('ramps the rain rate up and down as %s starts and stops later', (type) => {
    write(DRY)
    const { rate } = viewAfterFirstFrame('KSFO')
    write({ active: true, types: [{ type, intensity: 'heavy', code: 'X' }], hasThunderstorm: false })
    step('KSFO')
    const first = rate()
    runFrames(DROP_BUILD_UP_S)
    const full = rate()
    expect(first).toBeGreaterThan(0)
    expect(first).toBeCloseTo((full * DROP_FRAME_MAX_S) / DROP_BUILD_UP_S, 9)
    write(DRY)
    step('KSFO')
    expect(rate()).toBeCloseTo(full * (1 - DROP_FRAME_MAX_S / DROP_THIN_OUT_S), 9)
    runFrames(DROP_THIN_OUT_S)
    expect(rate()).toBe(0)
  })

  it('has the rain of the first weather at once when the app starts', () => {
    expect(viewAfterFirstFrame('KSFO').rate()).toBe(12)
  })

  it('has the rain of a first weather that comes after the view at once', () => {
    Object.assign(weather, { currentMetar: null, lastFetchTime: 0, precipitation: DRY })
    const { rate } = viewAfterFirstFrame('KSFO')
    expect(rate()).toBe(0)
    weather.currentMetar = {}
    write(HEAVY_RAIN)
    step('KSFO')
    expect(rate()).toBe(12)
  })

  it('drops the rain at once at another airport and has its weather at once', () => {
    const { rate } = viewAfterFirstFrame('KSFO')
    step('KOAK')
    expect(rate()).toBe(0)
    step('KOAK')
    expect(rate()).toBe(0)
    write(HEAVY_RAIN)
    step('KOAK')
    expect(rate()).toBe(12)
  })

  it('ramps the rain out with a cleared store and has the next weather at once', () => {
    const { rate } = viewAfterFirstFrame('KSFO')
    Object.assign(weather, { currentMetar: null, lastFetchTime: 0, precipitation: DRY })
    step('KSFO')
    expect(rate()).toBeCloseTo(12 * (1 - DROP_FRAME_MAX_S / DROP_THIN_OUT_S), 9)
    weather.currentMetar = {}
    write(HEAVY_RAIN)
    step('KSFO')
    expect(rate()).toBe(12)
  })

  it('holds the rain through a camera jump without an airport and has the next weather at once', () => {
    const { rate } = viewAfterFirstFrame(null)
    weather.cameraPosition = { lat: 33.94, lon: -118.4 }
    weather.precipitation = DRY
    step(null)
    step(null)
    expect(rate()).toBe(12)
    write(DRY)
    step(null)
    expect(rate()).toBe(0)
  })

  it('has the splashes on by default and reports the switch', () => {
    render('KSFO')
    expect(wetGroundHandle(viewer).state().splashes).toBe(true)
    wetGroundHandle(viewer).setSplashes(false)
    expect(wetGroundHandle(viewer).state().splashes).toBe(false)
    wetGroundHandle(viewer).setSplashes(true)
    expect(wetGroundHandle(viewer).state().splashes).toBe(true)
  })

  it.each([
    ['light rain', [{ type: 'rain', intensity: 'light' }], 1],
    ['moderate rain', [{ type: 'rain', intensity: 'moderate' }], 4],
    ['heavy rain', [{ type: 'rain', intensity: 'heavy' }], 12],
    ['drizzle alone', [{ type: 'drizzle', intensity: 'heavy' }], 0],
    ['snow', [{ type: 'snow', intensity: 'heavy' }], 0],
    ['ice pellets', [{ type: 'ice', intensity: 'heavy' }], 0],
    ['hail alone', [{ type: 'hail', intensity: 'heavy' }], 0],
    ['unknown precipitation alone', [{ type: 'unknown', intensity: 'heavy' }], 0],
    [
      'light rain with heavy hail',
      [
        { type: 'rain', intensity: 'light' },
        { type: 'hail', intensity: 'heavy' },
      ],
      1,
    ],
    [
      'drizzle and snow',
      [
        { type: 'drizzle', intensity: 'light' },
        { type: 'snow', intensity: 'light' },
      ],
      0,
    ],
    [
      'rain and drizzle',
      [
        { type: 'rain', intensity: 'moderate' },
        { type: 'drizzle', intensity: 'moderate' },
      ],
      4,
    ],
    ['no precipitation', [], 0],
  ])('gives %s its splash rate', (_name, types, rate) => {
    expect(splashRate(types)).toBe(rate)
  })

  it('builds the splash rate up from dry over 4 s and holds it', () => {
    const wetGround = render('KSFO')
    wetGround.enabled = true
    frame()
    expect(drawnSplashRate(wetGround)).toBe(0)
    runFrames(2)
    expect(drawnSplashRate(wetGround)).toBe(6)
    runFrames(2)
    expect(drawnSplashRate(wetGround)).toBe(12)
    runFrames(2)
    expect(drawnSplashRate(wetGround)).toBe(12)
  })

  it('thins the splash rate out from heavy rain to none over 5 s', () => {
    const wetGround = render('KSFO')
    wetGround.enabled = true
    frame()
    runFrames(DROP_BUILD_UP_S)
    expect(drawnSplashRate(wetGround)).toBe(12)
    write(DRY)
    render('KSFO')
    runFrames(2.5)
    expect(drawnSplashRate(wetGround)).toBe(6)
    runFrames(2.5)
    expect(drawnSplashRate(wetGround)).toBe(0)
  })

  it('turns from the rate drawn when the target changes half way, without a jump', () => {
    const wetGround = render('KSFO')
    wetGround.enabled = true
    frame()
    runFrames(2)
    expect(drawnSplashRate(wetGround)).toBe(6)
    write({ active: true, types: [{ type: 'rain', intensity: 'light', code: '-RA' }], hasThunderstorm: false })
    render('KSFO')
    nowMs += DROP_FRAME_MAX_S * 1000
    frame()
    expect(drawnSplashRate(wetGround)).toBeCloseTo(6 - ((6 - 1) * DROP_FRAME_MAX_S) / DROP_THIN_OUT_S, 9)
    runFrames(DROP_THIN_OUT_S - DROP_FRAME_MAX_S)
    expect(drawnSplashRate(wetGround)).toBe(1)
  })

  it('counts one frame of 60 s as DROP_FRAME_MAX_S', () => {
    const wetGround = render('KSFO')
    wetGround.enabled = true
    frame()
    nowMs += 60_000
    frame()
    expect(DROP_FRAME_MAX_S).toBe(0.25)
    expect(drawnSplashRate(wetGround)).toBeCloseTo((12 * DROP_FRAME_MAX_S) / DROP_BUILD_UP_S, 9)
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
