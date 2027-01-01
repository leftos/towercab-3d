import * as Cesium from 'cesium'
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
    showClouds: true,
    showFog: true,
    visibilityScale: 1,
    fogIntensity: 1,
    stageQuality: 'high' as string,
    showLightning: true,
    showPrecipitation: true,
  },
}))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (selector: (state: typeof settings) => unknown) => selector(settings),
}))

const weather = vi.hoisted(() => ({
  cloudLayers: [] as unknown[],
  currentMetar: null as { icaoId: string; visib?: number } | null,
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
    textureScale: number | undefined
    uniforms: Record<string, unknown>
    enabled = true
    destroyed = false
    constructor(options: {
      name: string
      fragmentShader: string
      textureScale?: number
      uniforms: Record<string, unknown>
    }) {
      this.name = options.name
      this.fragmentShader = options.fragmentShader
      this.textureScale = options.textureScale
      this.uniforms = options.uniforms
    }
    isDestroyed() {
      return this.destroyed
    }
  }
  class FakeComposite {
    name: string
    stages: FakeStage[]
    enabled = true
    constructor(options: { name: string; stages: FakeStage[] }) {
      this.name = options.name
      this.stages = options.stages
    }
  }
  return {
    ...actual,
    PostProcessStage: FakeStage,
    PostProcessStageComposite: FakeComposite,
    sampleTerrainMostDetailed: async () => [{ height: 0 }],
  }
})

import { hookState } from '@/hooks/hookRenderer.testing'
import { useCesiumWeatherStages } from '@/hooks/useCesiumWeatherStages'
import { lightningHandle } from '@/hooks/useLightning'
import { cloudNoise } from '@/hooks/weather/cloudNoise.testing'
import { cloudStageFs } from '@/hooks/weather/cloudStage.glsl'
import { WEATHER_STAGE_NAME } from '@/hooks/weather/createWeatherStage'
import { type FakeViewer, fakeViewer, OPTIONS } from '@/hooks/weather/stageViewer.testing'
import { createHazeStage, type HazeInputs } from '@/utils/haze'
import { displayFactor, groundShare, groundTint, hdrFactor } from '@/utils/naturalLight'
import { snowShare } from '@/utils/snowLook'
import { towerSnow } from '@/utils/towerSnow'
import { waterMark } from '@/utils/waterMark'

/** A stage or a pass of one, as the Cesium fakes above keep it */
interface Pass {
  name: string
  fragmentShader: string
  textureScale?: number
  uniforms: Record<string, unknown>
}
type Stage = Pass & { enabled: boolean; stages?: Pass[] }

const LAYER = { altitude: 1000, coverage: 0.6875, type: 'BKN' }
const DRY: StationGroundState = {
  stationIcao: 'KOAK',
  waterMm: 0,
  depthMm: 0,
  isLoose: false,
  wetness: 0,
  standingMm: 0,
}
const snowOf = (depthMm: number): StationGroundState => ({ ...DRY, waterMm: depthMm / 10, depthMm })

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

/** Renders, lets the terrain sample arrive and renders again */
async function settle(viewer: FakeViewer): Promise<void> {
  render(viewer)
  for (let i = 0; i < 10; i++) await Promise.resolve()
  render(viewer)
}

/** Draws a frame `ms` later */
function frame(viewer: FakeViewer, ms = 16): void {
  nowMs += ms
  viewer.scene.frameState.frameNumber++
  viewer.scene.preRender.raiseEvent()
}

const sceneOf = (viewer: FakeViewer) => viewer.scene as unknown as Cesium.Scene

function stageOf(viewer: FakeViewer): Stage {
  const found = (viewer.scene.postProcessStages.list as Stage[]).filter(({ name }) => name === WEATHER_STAGE_NAME)
  expect(found).toHaveLength(1)
  return found[0]
}

const passesOf = (stage: Stage): Pass[] => stage.stages ?? [stage]

/** The pass that draws over the scene: the last one */
const compositeOf = (viewer: FakeViewer) => passesOf(stageOf(viewer)).at(-1) as Pass

/** A uniform of the composite, as Cesium would read it now */
function uniform(viewer: FakeViewer, name: string): unknown {
  const read = compositeOf(viewer).uniforms[name]
  if (typeof read !== 'function') throw new Error(`the composite has no ${name}`)
  return read()
}

function expectOnePass(stage: Stage): void {
  expect(stage.stages).toBeUndefined()
  expect(stage.textureScale).toBeUndefined()
  expect(stage.fragmentShader).not.toContain('cloudTexture')
  expect(stage.uniforms).not.toHaveProperty('cloudTexture')
}

function expectTwoPasses(stage: Stage): void {
  expect(passesOf(stage)).toHaveLength(2)
  const [clouds, composite] = passesOf(stage)
  expect(clouds.fragmentShader).toBe(cloudStageFs(null))
  expect(composite.fragmentShader).toContain('uniform sampler2D cloudTexture;')
  expect(composite.uniforms.cloudTexture).toBe(clouds.name)
}

const drawsSnow = (pass: Pass) => /snow/i.test(pass.fragmentShader)

beforeEach(() => {
  hookState.unmount()
  hookState.reset()
  cloudNoise.reset()
  const main: { parent?: object } = {}
  main.parent = main
  vi.stubGlobal('window', main)
  nowMs = 100000
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  options = OPTIONS
  Object.assign(settings.weather, {
    showWeatherEffects: true,
    showClouds: true,
    showFog: true,
    stageQuality: 'high',
    showLightning: true,
    showPrecipitation: true,
  })
  Object.assign(weather, {
    cloudLayers: [],
    currentMetar: { icaoId: 'KOAK' },
    precipitation: { hasThunderstorm: false },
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

function writeRain(): void {
  const types = [{ type: 'rain' as const, intensity: 'heavy' as const, code: '+RA' }]
  weather.precipitation = { active: true, types, hasThunderstorm: false }
}

describe('the weather stage with snow on the ground', () => {
  it.each([
    ['the 3D view', {}, 'high'],
    ['the top-down view', { viewMode: 'topdown' as const }, 'high'],
    ['an inset', { isInset: true, insetAreaShare: 0.04 }, 'high'],
    ['low quality', {}, 'low'],
  ])('is there for the snow alone in %s', async (_where, change, stageQuality) => {
    Object.assign(settings.weather, { showClouds: false, showFog: false, stageQuality })
    options = { ...OPTIONS, ...change }
    weather.groundState = snowOf(30)
    const viewer = fakeViewer()
    await settle(viewer)
    frame(viewer)
    expect(stageOf(viewer).enabled).toBe(true)
    expectOnePass(stageOf(viewer))
    expect(drawsSnow(compositeOf(viewer))).toBe(true)
    expect(uniform(viewer, 'u_snow')).toMatchObject({ x: 30 })
  })

  it('draws the snow alone in the top-down view under rain and clouds', async () => {
    options = { ...OPTIONS, viewMode: 'topdown' }
    weather.cloudLayers = [LAYER]
    weather.currentMetar = { icaoId: 'KOAK', visib: 1 }
    weather.groundState = snowOf(30)
    writeRain()
    const viewer = fakeViewer()
    await settle(viewer)
    frame(viewer, 6000)
    expect(stageOf(viewer).enabled).toBe(true)
    expectOnePass(stageOf(viewer))
    expect(uniform(viewer, 'u_snow')).toMatchObject({ x: 30 })
    for (const off of ['u_wetness', 'u_visibility', 'u_flash', 'u_splashRate']) expect(uniform(viewer, off)).toBe(0)
  })

  it('is rebuilt as snow comes and goes, and has nothing of the snow without it', async () => {
    const viewer = fakeViewer()
    await settle(viewer)
    const before = stageOf(viewer)
    expect(drawsSnow(compositeOf(viewer))).toBe(false)

    weather.groundState = snowOf(5)
    await settle(viewer)
    const snowy = stageOf(viewer)
    expect(snowy).not.toBe(before)
    expect(drawsSnow(compositeOf(viewer))).toBe(true)

    weather.groundState = snowOf(12)
    await settle(viewer)
    expect(stageOf(viewer)).toBe(snowy)

    weather.groundState = DRY
    await settle(viewer)
    expect(stageOf(viewer)).not.toBe(snowy)
    expect(drawsSnow(compositeOf(viewer))).toBe(false)
    expect(Object.keys(compositeOf(viewer).uniforms).filter((name) => /snow|haze|groundDepth/i.test(name))).toEqual([])
  })
})

describe('the passes of the weather stage', () => {
  it('is one pass without a layer, and one without the noise', async () => {
    const clear = fakeViewer()
    await settle(clear)
    expectOnePass(stageOf(clear))
    hookState.unmount()
    hookState.reset()

    cloudNoise.loaded = 'pending'
    weather.cloudLayers = [LAYER]
    const noiseless = fakeViewer()
    await settle(noiseless)
    expectOnePass(stageOf(noiseless))
    cloudNoise.arrive({})
    await settle(noiseless)
    expectTwoPasses(stageOf(noiseless))
  })

  it('is rebuilt with two passes when a layer arrives, and with one when it goes', async () => {
    const viewer = fakeViewer()
    await settle(viewer)
    expectOnePass(stageOf(viewer))
    weather.cloudLayers = [LAYER]
    await settle(viewer)
    expectTwoPasses(stageOf(viewer))
    expect(stageOf(viewer).enabled).toBe(true)
    weather.cloudLayers = []
    await settle(viewer)
    expectOnePass(stageOf(viewer))
  })

  it.each([
    ['clouds and snow', [LAYER], 30],
    ['a clear sky', [], 0],
  ])('rebuilds nothing for a new report of the same weather under %s', async (_weather, layers, depthMm) => {
    weather.cloudLayers = layers
    weather.groundState = snowOf(depthMm)
    const viewer = fakeViewer()
    await settle(viewer)
    const before = stageOf(viewer)
    weather.cloudLayers = layers.map((layer) => ({ ...layer }))
    weather.currentMetar = { icaoId: 'KOAK' }
    weather.lastFetchTime += 1000
    weather.groundState = snowOf(depthMm)
    await settle(viewer)
    expect(stageOf(viewer)).toBe(before)
  })

  it('is rebuilt for another resolution only while it has a cloud pass', async () => {
    const viewer = fakeViewer()
    await settle(viewer)
    const clear = stageOf(viewer)
    settings.weather.stageQuality = 'low'
    await settle(viewer)
    expect(stageOf(viewer)).toBe(clear)

    weather.cloudLayers = [LAYER]
    await settle(viewer)
    const cloudy = stageOf(viewer)
    settings.weather.stageQuality = 'high'
    await settle(viewer)
    expect(stageOf(viewer)).not.toBe(cloudy)
    expect(passesOf(stageOf(viewer))[0].textureScale).toBe(0.5)
  })

  it('stays last, enabled and with the fog easing on through a rebuild', async () => {
    const viewer = fakeViewer()
    await settle(viewer)
    weather.currentMetar = { icaoId: 'KOAK', visib: 1 }
    await settle(viewer)
    frame(viewer, 500)
    const visibilityM = uniform(viewer, 'u_visibility') as number
    expect(visibilityM).toBeGreaterThan(0)
    const before = stageOf(viewer)

    viewer.scene.postProcessStages.add({ name: 'another stage' })
    weather.groundState = snowOf(30)
    weather.cloudLayers = [LAYER]
    await settle(viewer)
    const after = stageOf(viewer)
    expect(after).not.toBe(before)
    expect(viewer.scene.postProcessStages.list.at(-1)).toBe(after)
    expect(after.enabled).toBe(true)
    expect(uniform(viewer, 'u_visibility')).toBe(visibilityM)
    frame(viewer, 500)
    expect(uniform(viewer, 'u_visibility')).toBeLessThan(visibilityM)
  })

  it('is disabled after a rebuild that leaves it nothing to draw', async () => {
    weather.groundState = snowOf(30)
    const viewer = fakeViewer()
    await settle(viewer)
    expect(stageOf(viewer).enabled).toBe(true)
    weather.groundState = DRY
    await settle(viewer)
    expect(stageOf(viewer).enabled).toBe(false)
  })
})

describe('one pass alone', () => {
  beforeEach(() => {
    settings.weather.showClouds = false
  })

  it('draws fog', async () => {
    weather.currentMetar = { icaoId: 'KOAK', visib: 1 }
    const viewer = fakeViewer()
    await settle(viewer)
    frame(viewer, 6000)
    expectOnePass(stageOf(viewer))
    expect(stageOf(viewer).enabled).toBe(true)
    expect(uniform(viewer, 'u_visibility')).toBeGreaterThan(0)
  })

  it('draws wet ground', async () => {
    writeRain()
    const viewer = fakeViewer()
    await settle(viewer)
    frame(viewer)
    await settle(viewer)
    frame(viewer)
    expectOnePass(stageOf(viewer))
    expect(stageOf(viewer).enabled).toBe(true)
    expect(uniform(viewer, 'u_wetness')).toBeGreaterThan(0)
  })

  it('draws lightning', async () => {
    weather.precipitation = { hasThunderstorm: true }
    const viewer = fakeViewer()
    await settle(viewer)
    frame(viewer)
    await settle(viewer)
    frame(viewer)
    lightningHandle(viewer as unknown as Cesium.Viewer).trigger(90)
    frame(viewer)
    expectOnePass(stageOf(viewer))
    expect(stageOf(viewer).enabled).toBe(true)
    expect(uniform(viewer, 'u_flash')).toBeGreaterThan(0)
    expect(uniform(viewer, 'u_skyGlowPeak')).toBeGreaterThan(0)
  })
})

describe('the snow on the towers of a viewport', () => {
  it.each([
    ['the 3D view', {}],
    ['the top-down view', { viewMode: 'topdown' as const }],
    ['an inset', { isInset: true, insetAreaShare: 0.04 }],
  ])('has the share of open ground that the snow covers in %s, and goes with it', async (_where, change) => {
    options = { ...OPTIONS, ...change }
    weather.groundState = snowOf(5)
    const viewer = fakeViewer()
    await settle(viewer)
    expect(towerSnow(sceneOf(viewer))).toBe(snowShare(5))
    weather.groundState = snowOf(200)
    await settle(viewer)
    expect(towerSnow(sceneOf(viewer))).toBe(snowShare(200))
    weather.groundState = DRY
    await settle(viewer)
    expect(towerSnow(sceneOf(viewer))).toBe(0)
  })

  it.each(['showPrecipitation', 'showWeatherEffects'] as const)('is none with %s off', async (setting) => {
    settings.weather[setting] = false
    weather.groundState = snowOf(30)
    const viewer = fakeViewer()
    await settle(viewer)
    expect(towerSnow(sceneOf(viewer))).toBe(0)
  })
})

describe('the uniforms of the snow', () => {
  async function snowyViewer(): Promise<FakeViewer> {
    weather.groundState = snowOf(30)
    const viewer = fakeViewer()
    await settle(viewer)
    frame(viewer)
    return viewer
  }

  it('takes the depth of the state in force, a held one first', async () => {
    const viewer = await snowyViewer()
    const depth = () => (uniform(viewer, 'u_snow') as Cesium.Cartesian2).x
    expect(depth()).toBe(30)
    weather.heldGroundState = snowOf(200)
    await settle(viewer)
    expect(depth()).toBe(200)
    weather.heldGroundState = null
    await settle(viewer)
    expect(depth()).toBe(30)
  })

  it("binds the globe's depth copy, and white in a frame without one", async () => {
    const viewer = await snowyViewer()
    const { context } = viewer.scene
    expect(uniform(viewer, 'u_groundDepth')).toBe(context.defaultTexture)
    const copy = { name: 'globe depth' }
    context.uniformState.globeDepthTexture = copy
    expect(uniform(viewer, 'u_groundDepth')).toBe(copy)
    context.uniformState.globeDepthTexture = undefined
    expect(uniform(viewer, 'u_groundDepth')).toBe(context.defaultTexture)
  })

  it.each([
    [true, true, 1],
    [true, false, 0],
    [false, true, 0],
  ])("knows that CesiumJS's fog is drawn with enabled %s and renderable %s", async (enabled, renderable, drawn) => {
    const viewer = await snowyViewer()
    Object.assign(viewer.scene, { fog: { enabled, renderable } })
    expect(uniform(viewer, 'u_cesiumFogOn')).toBe(drawn)
  })

  /** The snow's colour with the scene's light as `useNaturalLight` writes it for a sun height */
  function snowLightAt(viewer: FakeViewer, sunDeg: number, hdr: boolean): number[] {
    const share = groundShare(sunDeg, 0, 0.1)
    const [red, green, blue] = groundTint(sunDeg).map((channel) => {
      const linear = Math.min(1, channel * share)
      return hdr ? hdrFactor(linear) : displayFactor(linear)
    })
    viewer.scene.highDynamicRange = hdr
    viewer.scene.light.color = new Cesium.Color(red, green, blue)
    const { x, y, z } = uniform(viewer, 'u_snowLight') as Cesium.Cartesian3
    return [x, y, z]
  }

  it('darkens and tints from day to night with the light of the scene', async () => {
    const viewer = await snowyViewer()
    const [day, dusk, night] = [40, -2, -30].map((sunDeg) => snowLightAt(viewer, sunDeg, false))
    for (const channel of [0, 1, 2]) {
      expect(day[channel]).toBeGreaterThan(0.8)
      expect(dusk[channel]).toBeLessThan(day[channel])
      expect(night[channel]).toBeLessThan(dusk[channel])
      expect(night[channel]).toBeGreaterThan(0)
    }
    const { color } = viewer.scene.light
    expect(night[0] / night[2]).toBeCloseTo(((day[0] / day[2]) * color.red) / color.blue, 1)
  })

  it('is as bright in high dynamic range as without', async () => {
    const viewer = await snowyViewer()
    for (const sunDeg of [40, 0, -30]) {
      const [plain, hdr] = [false, true].map((isHdr) => snowLightAt(viewer, sunDeg, isHdr))
      for (const [channel, value] of plain.entries()) expect(hdr[channel]).toBeCloseTo(value, 6)
    }
  })

  it("reads the haze stage's own haze, and none before that stage is there and once it is gone", async () => {
    const viewer = await snowyViewer()
    Object.assign(viewer.scene, { camera: viewer.camera })
    expect(uniform(viewer, 'u_hazeOn')).toBe(0)

    const inputs: HazeInputs = { sunElevation: 0, cloudCover: 0.5, airportElevationM: 9, viewMode: '3d' }
    const haze = createHazeStage(sceneOf(viewer), () => inputs) as unknown as Pass & { destroyed: boolean }
    expect(uniform(viewer, 'u_hazeOn')).toBe(1)
    const names = Object.keys(haze.uniforms).filter((name) => name.startsWith('u_haze'))
    expect(names).toHaveLength(7)
    for (const name of names) {
      expect(haze.fragmentShader).toContain(` ${name};`)
      expect(uniform(viewer, name)).toEqual((haze.uniforms[name] as () => unknown)())
    }

    inputs.viewMode = 'topdown'
    expect(uniform(viewer, 'u_hazeOn')).toBe(0)
    inputs.viewMode = '3d'
    haze.destroyed = true
    expect(uniform(viewer, 'u_hazeOn')).toBe(0)
    for (const name of names) expect(() => uniform(viewer, name)).not.toThrow()
  })
})

describe('the mark on water', () => {
  it('is there only while snow is drawn, and gone after unmount', async () => {
    const viewer = fakeViewer()
    const scene = sceneOf(viewer)
    await settle(viewer)
    frame(viewer)
    expect(waterMark(scene)).toBe(0)

    weather.groundState = snowOf(30)
    await settle(viewer)
    frame(viewer)
    expect(waterMark(scene)).toBe(1)

    settings.weather.showPrecipitation = false
    await settle(viewer)
    frame(viewer)
    expect(waterMark(scene)).toBe(0)

    settings.weather.showPrecipitation = true
    await settle(viewer)
    frame(viewer)
    expect(waterMark(scene)).toBe(1)
    hookState.unmount()
    expect(waterMark(scene)).toBe(0)
  })

  it('is not there while the stage has no place to draw at', async () => {
    options = { ...OPTIONS, airportIcao: null, refLat: null, refLon: null }
    weather.groundState = snowOf(30)
    const viewer = fakeViewer()
    await settle(viewer)
    frame(viewer)
    expect(stageOf(viewer).enabled).toBe(false)
    expect(waterMark(sceneOf(viewer))).toBe(0)
  })
})
