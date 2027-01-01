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
  wind: { direction: 270, speed: 20, gustSpeed: null as number | null, isVariable: false },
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

const textures = vi.hoisted(() => ({ made: [] as object[], destroyed: [] as object[] }))

vi.mock('cesium', async (importOriginal) => {
  const actual = await importOriginal<typeof import('cesium')>()
  class FakeTexture {
    constructor() {
      textures.made.push(this)
    }
    destroy() {
      textures.destroyed.push(this)
    }
  }
  class FakeSampler {}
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
  return {
    ...actual,
    PostProcessStage: FakeStage,
    PostProcessStageComposite: class {
      name: string
      stages: FakeStage[]
      enabled = true
      constructor({ name, stages }: { name: string; stages: FakeStage[] }) {
        this.name = name
        this.stages = stages
      }
    },
    Texture: FakeTexture,
    Sampler: FakeSampler,
    sampleTerrainMostDetailed: async () => [{ height: 0 }],
  }
})

import { KNOTS_TO_MS } from '@/constants'
import { BLOWING_SNOW, type BlowingSnowKind } from '@/constants/weather'
import { hookState } from '@/hooks/hookRenderer.testing'
import { useCesiumWeatherStages } from '@/hooks/useCesiumWeatherStages'
import { cloudStageFs } from '@/hooks/weather/cloudStage.glsl'
import { WEATHER_STAGE_NAME } from '@/hooks/weather/createWeatherStage'
import { type FakeViewer, fakeViewer, OPTIONS } from '@/hooks/weather/stageViewer.testing'
import { waterMark } from '@/utils/waterMark'

interface Stage {
  name: string
  enabled: boolean
  fragmentShader: string
  uniforms: Record<string, () => unknown>
}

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
async function frame(viewer: FakeViewer, seconds = 0.1): Promise<void> {
  render(viewer)
  nowMs += seconds * 1000
  viewer.scene.frameState.frameNumber++
  viewer.scene.preRender.raiseEvent()
  render(viewer)
  for (let i = 0; i < 10; i++) await Promise.resolve()
  render(viewer)
}

const report = (blowingSnow: BlowingSnowKind | null) => {
  weather.precipitation = { active: false, types: [], hasThunderstorm: false, blowingSnow }
}
const stageOf = (viewer: FakeViewer) =>
  (viewer.scene.postProcessStages.list as Stage[]).find(({ name }) => name === WEATHER_STAGE_NAME)
const isDrawn = (viewer: FakeViewer) => {
  const stage = stageOf(viewer)
  return stage?.enabled === true && stage.fragmentShader.includes('= blowingSnow(')
}

/** A uniform of the stage, as Cesium would read it now */
function uniform<T>(viewer: FakeViewer, name: string): T {
  const read = stageOf(viewer)?.uniforms[name]
  if (!read) throw new Error(`no stage has ${name}`)
  return read() as T
}

beforeEach(() => {
  hookState.unmount()
  hookState.reset()
  const main: { parent?: object } = {}
  main.parent = main
  vi.stubGlobal('window', main)
  nowMs = 100000
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs)
  vi.spyOn(console, 'log').mockImplementation(() => {})
  options = { ...OPTIONS }
  Object.assign(settings.weather, {
    showWeatherEffects: true,
    showClouds: false,
    showFog: false,
    stageQuality: 'high',
    showPrecipitation: true,
  })
  Object.assign(weather, {
    cloudLayers: [],
    currentMetar: { icaoId: 'KOAK' },
    wind: { direction: 270, speed: 20, gustSpeed: null, isVariable: false },
    groundState: null,
  })
  report(null)
  weather.lastFetchTime += 1000
  textures.made.length = 0
  textures.destroyed.length = 0
})

afterEach(() => {
  hookState.unmount()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('blowing snow in the weather stage', () => {
  it('leaves the stage out and makes no picture while nothing is reported', async () => {
    const viewer = fakeViewer()
    await frame(viewer)
    expect(stageOf(viewer)).toBeUndefined()
    expect(textures.made).toHaveLength(0)
  })

  it.each([
    ['drifting snow in the main view', 'drifting', {}, {}],
    ['blowing snow in the main view', 'blowing', {}, {}],
    ['blowing snow in an inset', 'blowing', { isInset: true, insetAreaShare: 0.04 }, {}],
    ['drifting snow from above', 'drifting', { viewMode: 'topdown' }, {}],
    ['blowing snow at low quality', 'blowing', {}, { stageQuality: 'low' }],
  ] as const)('brings the stage in on a clear day for %s', async (_case, kind, view, chosen) => {
    Object.assign(options, view)
    Object.assign(settings.weather, chosen)
    report(kind)
    const viewer = fakeViewer()
    await frame(viewer)
    expect(isDrawn(viewer)).toBe(true)
    expect(textures.made).toHaveLength(2)
    expect(waterMark(viewer.scene as unknown as Cesium.Scene)).toBe(1)
  })

  it.each([{ showPrecipitation: false }, { showWeatherEffects: false }])('draws none with %o', async (off) => {
    Object.assign(settings.weather, off)
    report('blowing')
    const viewer = fakeViewer()
    await frame(viewer)
    expect(stageOf(viewer)).toBeUndefined()
    expect(textures.made).toHaveLength(0)
  })

  it('has the light and the haze of lying snow while none lies, and both snows where it does', async () => {
    report('blowing')
    const viewer = fakeViewer()
    await frame(viewer)
    expect(uniform<Cesium.Cartesian3>(viewer, 'u_snowLight').x).toBeGreaterThan(0.5)
    expect(uniform(viewer, 'u_hazeOn')).toBe(0)
    expect(uniform(viewer, 'u_groundDepth')).toBe(viewer.scene.context.defaultTexture)
    expect(stageOf(viewer)?.uniforms.u_snow).toBeUndefined()

    weather.groundState = { stationIcao: 'KOAK', waterMm: 3, depthMm: 30, isLoose: true, wetness: 0, standingMm: 0 }
    await frame(viewer)
    expect(uniform(viewer, 'u_snow')).toMatchObject({ x: 30 })
    expect(isDrawn(viewer)).toBe(true)
  })

  it('gives the clouds the low sky of blowing snow, and rebuilds them without it for drifting snow', async () => {
    settings.weather.showClouds = true
    weather.cloudLayers = [{ altitude: 1000, coverage: 1, type: 'OVC' }]
    const viewer = fakeViewer()
    const passes = () => (stageOf(viewer) as unknown as { stages: Stage[] }).stages
    report('blowing')
    await frame(viewer)
    await frame(viewer)
    const [clouds, composite] = passes()
    expect(clouds.fragmentShader).toBe(cloudStageFs('blowing'))
    expect(clouds.uniforms.u_snowLight()).toEqual(composite.uniforms.u_snowLight())

    report('drifting')
    await frame(viewer)
    expect(passes()[0].fragmentShader).toBe(cloudStageFs(null))
    expect(passes()[0].uniforms.u_snowLight).toBeUndefined()
    expect(passes()[1].fragmentShader).toContain('= blowingSnow(')
  })

  it('builds the stage once more for another kind, with the same pictures', async () => {
    report('drifting')
    const viewer = fakeViewer()
    await frame(viewer)
    const first = stageOf(viewer)
    const add = vi.spyOn(viewer.scene.postProcessStages, 'add')
    report('blowing')
    await frame(viewer)
    await frame(viewer)
    expect(add).toHaveBeenCalledTimes(1)
    expect(stageOf(viewer)).not.toBe(first)
    expect(textures.made).toHaveLength(2)
    expect(textures.destroyed).toHaveLength(0)
  })

  it('ends with the report, the fog going on without it, and frees the pictures', async () => {
    settings.weather.showFog = true
    Object.assign(weather, { currentMetar: { icaoId: 'KOAK', visib: 3 } })
    report('blowing')
    const viewer = fakeViewer()
    await frame(viewer)
    expect(isDrawn(viewer)).toBe(true)
    report(null)
    await frame(viewer)
    expect(stageOf(viewer)?.enabled).toBe(true)
    expect(isDrawn(viewer)).toBe(false)
    expect(textures.destroyed).toEqual(textures.made)
    expect(waterMark(viewer.scene as unknown as Cesium.Scene)).toBe(0)
  })

  it('frees the pictures with the view', async () => {
    report('drifting')
    await frame(fakeViewer())
    hookState.unmount()
    expect(textures.destroyed).toEqual(textures.made)
  })

  it('is carried downwind on the flash clock, each picture by its share, while nothing falls', async () => {
    report('drifting')
    const viewer = fakeViewer()
    await frame(viewer)
    const before = { ...uniform<Cesium.Cartesian4>(viewer, 'u_blowGone') }
    for (let i = 0; i < 10; i++) await frame(viewer)
    const gone = uniform<Cesium.Cartesian4>(viewer, 'u_blowGone')
    const { speeds } = BLOWING_SNOW.drifting
    expect(gone.x - before.x).toBeCloseTo(20 * KNOTS_TO_MS * speeds.gusts, 6)
    expect(gone.z - before.z).toBeCloseTo(20 * KNOTS_TO_MS * speeds.groups, 6)
    const axes = uniform<Cesium.Cartesian4>(viewer, 'u_blowAxes')
    expect(axes.x).toBeCloseTo(1, 9)
    expect(axes.y).toBeCloseTo(0, 9)
  })

  it('stands still in a calm, without an error', async () => {
    const error = vi.spyOn(console, 'error')
    weather.wind = { direction: 0, speed: 0, gustSpeed: null, isVariable: false }
    report('blowing')
    const viewer = fakeViewer()
    for (let i = 0; i < 5; i++) await frame(viewer)
    expect(isDrawn(viewer)).toBe(true)
    expect(uniform(viewer, 'u_blowGone')).toMatchObject({ x: 0, y: 0, z: 0, w: 0 })
    expect(error).not.toHaveBeenCalled()
  })

  it('takes the height of the ground under the camera, and keeps the last one where none is known', async () => {
    report('blowing')
    const viewer = fakeViewer()
    viewer.scene.globe.getHeight = () => 10
    await frame(viewer)
    const height = uniform<number>(viewer, 'u_blowGround')
    const camera = uniform<Cesium.Cartesian3>(viewer, 'u_camPosEnu')
    expect(height).toBeCloseTo(camera.z - 50, 3)
    viewer.scene.globe.getHeight = () => undefined
    expect(uniform(viewer, 'u_blowGround')).toBe(height)
  })
})
