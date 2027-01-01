import type * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { StationGroundState } from '@/stores/weather/groundState'
import type { PrecipitationState } from '@/types'

/** Drives `useCesiumWeatherStages` without a DOM; renders again while the effects leave state changed. */
vi.mock('react', async () => {
  const { reactFake } = await import('@/hooks/hookRenderer.testing')
  return { ...reactFake, default: reactFake }
})

const settings = vi.hoisted(() => ({
  weather: {
    showWeatherEffects: true,
    showClouds: false,
    showFog: false,
    visibilityScale: 1,
    fogIntensity: 1,
    stageQuality: 'high' as string,
    showLightning: false,
    showPrecipitation: true,
  },
}))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (selector: (state: typeof settings) => unknown) => selector(settings),
}))

const weather = vi.hoisted(() => ({
  cloudLayers: [] as unknown[],
  currentMetar: null as { icaoId: string } | null,
  lastFetchTime: 0,
  isDebugOverriding: false,
  error: null as string | null,
  useInterpolation: false,
  interpolatedWeather: null,
  precipitation: { hasThunderstorm: false } as Partial<PrecipitationState>,
  wind: { direction: 0, speed: 0, gustSpeed: null, isVariable: false },
  cameraPosition: null,
  groundState: null as StationGroundState | null,
  heldGroundState: null as StationGroundState | null,
}))
vi.mock('@/stores/weatherStore', () => ({
  useWeatherStore: (selector: (state: typeof weather) => unknown) => selector(weather),
}))

vi.mock('@/stores/weatherStageStore', () => ({
  useWeatherStageStore: (selector: (state: { cameraOverride: null; testAircraft: null }) => unknown) =>
    selector({ cameraOverride: null, testAircraft: null }),
}))

vi.mock('@/stores/airportStore', () => ({
  useAirportStore: { getState: () => ({ currentAirport: null, towerHeight: 50, customTowerPosition: null }) },
}))

vi.mock('@/utils/cloudNoiseTexture', async () => (await import('@/hooks/weather/cloudNoise.testing')).cloudNoiseFake)

vi.mock('cesium', async (importOriginal) => {
  const actual = await importOriginal<typeof import('cesium')>()
  class FakeStage {
    name: string
    fragmentShader: string
    uniforms: Record<string, unknown>
    enabled = true
    constructor(options: { name: string; fragmentShader: string; uniforms: Record<string, unknown> }) {
      this.name = options.name
      this.fragmentShader = options.fragmentShader
      this.uniforms = options.uniforms
    }
    isDestroyed() {
      return false
    }
  }
  return { ...actual, PostProcessStage: FakeStage, sampleTerrainMostDetailed: async () => [{ height: 0 }] }
})

import { POOL_TOP_SHARE, WET_GROUND_LOOK } from '@/constants/weather'
import { hookState } from '@/hooks/hookRenderer.testing'
import { useCesiumWeatherStages } from '@/hooks/useCesiumWeatherStages'
import { wetGroundHandle } from '@/hooks/useGroundWetness'
import { weatherCompositeFs } from '@/hooks/weather/compositeStage.glsl'
import { WEATHER_STAGE_NAME } from '@/hooks/weather/createWeatherStage'
import { type FakeViewer, fakeViewer, OPTIONS } from '@/hooks/weather/stageViewer.testing'

interface Stage {
  name: string
  enabled: boolean
  uniforms: Record<string, () => unknown>
}

const water = (standingMm: number, wetness = 1, depthMm = 0): StationGroundState => ({
  stationIcao: 'KOAK',
  waterMm: depthMm / 10,
  depthMm,
  isLoose: false,
  wetness,
  standingMm,
})

let options = OPTIONS
let nowMs = 0

function render(viewer: FakeViewer): void {
  for (let pass = 0; pass < 10; pass++) {
    hookState.begin()
    hookState.clear()
    // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
    useCesiumWeatherStages(viewer as unknown as Cesium.Viewer, options)
    hookState.runLayoutEffects()
    hookState.runEffects()
    if (!hookState.isDirty()) return
  }
  throw new Error('the weather stage hook did not settle')
}

/** Draws a frame some seconds later and renders what it changed, with the terrain sample in */
async function frame(viewer: FakeViewer, seconds = 0.016): Promise<void> {
  render(viewer)
  nowMs += seconds * 1000
  viewer.scene.frameState.frameNumber++
  viewer.scene.preRender.raiseEvent()
  render(viewer)
  for (let i = 0; i < 10; i++) await Promise.resolve()
  render(viewer)
}

const stageOf = (viewer: FakeViewer) =>
  (viewer.scene.postProcessStages.list as Stage[]).find(({ name }) => name === WEATHER_STAGE_NAME)

/** A uniform of the stage, as Cesium would read it now */
function uniform(viewer: FakeViewer, name: string): unknown {
  const read = stageOf(viewer)?.uniforms[name]
  if (!read) throw new Error(`no stage has ${name}`)
  return read()
}

const pools = (viewer: FakeViewer) => uniform(viewer, 'u_pools') as Cesium.Cartesian3
const look = (viewer: FakeViewer) => uniform(viewer, 'u_wetLook') as Cesium.Cartesian4
const handle = (viewer: FakeViewer) => wetGroundHandle(viewer as unknown as Cesium.Viewer)

beforeEach(() => {
  hookState.unmount()
  hookState.reset()
  const main: { parent?: object } = {}
  main.parent = main
  vi.stubGlobal('window', main)
  nowMs = 100000
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  options = OPTIONS
  Object.assign(settings.weather, { showWeatherEffects: true, stageQuality: 'high', showPrecipitation: true })
  Object.assign(weather, {
    currentMetar: { icaoId: 'KOAK' },
    precipitation: { active: false, types: [], hasThunderstorm: false },
    groundState: null,
    heldGroundState: null,
  })
  weather.lastFetchTime += 1000
})

afterEach(() => {
  hookState.unmount()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the weather stage with pools on the ground', () => {
  it('draws nothing for pools on ground whose film is dry', async () => {
    weather.groundState = water(12, 0)
    const viewer = fakeViewer()
    await frame(viewer)
    expect(stageOf(viewer)).toBeUndefined()
  })

  it.each([
    [0.5, 0.22, 0.4],
    [4, 0.4032, 0.7926],
    [12, 0.5, 1],
  ])('hands the shader %s mm as a share of %s and a shine of %s', async (standingMm, share, shine) => {
    weather.groundState = water(standingMm)
    const viewer = fakeViewer()
    await frame(viewer)
    expect(pools(viewer).x).toBeCloseTo(share, 4)
    expect(pools(viewer).z - pools(viewer).y).toBeCloseTo(0.2, 9)
    expect(look(viewer).w).toBeCloseTo(shine, 4)
  })

  it("has today's puddles and shine with a full film and no water", async () => {
    weather.groundState = water(0)
    const viewer = fakeViewer()
    await frame(viewer)
    expect([uniform(viewer, 'u_wetness'), pools(viewer).x, look(viewer).w]).toEqual([1, 0, WET_GROUND_LOOK.puddles])
  })

  it.each([
    ['precipitation is off', () => Object.assign(settings.weather, { showPrecipitation: false })],
    ['the quality is low', () => Object.assign(settings.weather, { stageQuality: 'low' })],
    ['the view is top-down', () => Object.assign(options, { viewMode: 'topdown' })],
    ['the view is an inset', () => Object.assign(options, { isInset: true, insetAreaShare: 0.04 })],
  ])('has no pools while %s', async (_reason, turnOff) => {
    options = { ...OPTIONS }
    weather.groundState = water(12)
    const viewer = fakeViewer()
    await frame(viewer)
    expect(pools(viewer).x).toBe(POOL_TOP_SHARE)
    turnOff()
    await frame(viewer)
    expect(stageOf(viewer)).toBeUndefined()
    expect(handle(viewer).state().standingMm).toEqual({ drawn: 0, weather: 12, held: null })
  })

  it('leaves the puddles to the film of the rain where no state is known', async () => {
    const types = [{ type: 'rain' as const, intensity: 'heavy' as const, code: '+RA' }]
    weather.precipitation = { active: true, types, hasThunderstorm: false }
    const viewer = fakeViewer()
    await frame(viewer)
    expect(uniform(viewer, 'u_wetness')).toBeCloseTo(1, 3)
    expect(pools(viewer).x).toBe(0)
  })

  it('has the pools under lying snow too, which is drawn over them', async () => {
    weather.groundState = water(4, 1, 30)
    const viewer = fakeViewer()
    await frame(viewer)
    expect(uniform(viewer, 'u_snow')).toMatchObject({ x: 30 })
    expect(pools(viewer).x).toBeGreaterThan(0.3)
    const source = weatherCompositeFs({ clouds: false, snow: true, blowingSnow: null })
    const main = source.slice(source.indexOf('void main('))
    expect(main.indexOf('wetGround(')).toBeGreaterThan(0)
    expect(main.indexOf('wetGround(')).toBeLessThan(main.search(/snow/i))
  })

  it('holds the standing water from the dev handle and lets a look from it set the shine', async () => {
    weather.groundState = water(1)
    const viewer = fakeViewer()
    await frame(viewer)
    const own = pools(viewer).x
    handle(viewer).hold(1, 12)
    await frame(viewer)
    expect([pools(viewer).x, look(viewer).w]).toEqual([POOL_TOP_SHARE, 1])
    expect(handle(viewer).state()).toMatchObject({ standingMm: { drawn: 12, weather: 1, held: 12 } })

    handle(viewer).setLook({ ...WET_GROUND_LOOK, puddles: 0.1 })
    await frame(viewer)
    expect(look(viewer).w).toBe(0.1)

    handle(viewer).hold(null)
    handle(viewer).setLook(null)
    await frame(viewer)
    expect(pools(viewer).x).toBe(own)
    expect(look(viewer).w).toBeGreaterThan(WET_GROUND_LOOK.puddles)
    expect(handle(viewer).state()).toMatchObject({ standingMm: { held: null } })
  })
})

describe('the pools in the composite shader', () => {
  const source = weatherCompositeFs({ clouds: false, snow: false, blowingSnow: null })
  const puddles = source.slice(source.indexOf('float puddles('), source.indexOf('// Screen position of a point'))

  it('keeps the puddles of a film as they are, from a noise of 0.54 to 0.74 and 0.22 of far ground', () => {
    expect(source).toContain('const float PUDDLE_FROM = 0.54;')
    expect(source).toContain('const float PUDDLE_TO = 0.74;')
    expect(source).toContain('const float PUDDLE_SHARE = 0.22;')
    expect(puddles).toContain('float film = mix(smoothstep(PUDDLE_FROM, PUDDLE_TO, n), PUDDLE_SHARE, far);')
  })

  it('grows the pools out of the same noise, with their share as the mean of far ground', () => {
    expect(puddles).toContain('max(film, mix(smoothstep(u_pools.y, u_pools.z, n), u_pools.x, far))')
    expect(puddles.match(/valueNoise\(/g)).toHaveLength(2)
    expect(source.match(/= puddles\(/g)).toHaveLength(1)
  })

  it('weights the pools by the film, so that ground whose film is dry has none', () => {
    const ground = source.slice(source.indexOf('vec3 wetGround('))
    expect(ground).toContain('float pool = puddles(p, dist, down) * u_wetLook.w * u_wetness;')
    expect(source).toContain('if (u_wetness > 0.0 && dist > 6.0 && dist < SKY_DISTANCE) {')
  })
})
