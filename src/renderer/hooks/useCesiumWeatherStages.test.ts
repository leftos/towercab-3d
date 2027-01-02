import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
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
  currentMetar: null as {
    icaoId: string
    visib?: number
    skyObscured?: boolean
    obscuration?: 'fog' | 'mist' | 'haze' | 'smoke' | null
  } | null,
  lastFetchTime: 0,
  isDebugOverriding: false,
  error: null as string | null,
  useInterpolation: false,
  interpolatedWeather: null as {
    visibility?: number
    skyObscured?: boolean
    obscuration?: 'fog' | 'mist' | 'haze' | 'smoke' | null
  } | null,
  precipitation: { hasThunderstorm: false } as Partial<PrecipitationState>,
  wind: { direction: 0, speed: 0, gustSpeed: null as number | null, isVariable: false },
  cameraPosition: null as { lat: number; lon: number } | null,
}))
vi.mock('@/stores/weatherStore', () => ({
  useWeatherStore: (selector: (state: typeof weather) => unknown) => selector(weather),
}))

vi.mock('@/stores/weatherStageStore', () => ({
  useWeatherStageStore: (selector: (state: { cameraOverride: null; testAircraft: null }) => unknown) =>
    selector({ cameraOverride: null, testAircraft: null }),
}))

const airport = vi.hoisted(() => ({
  currentAirport: null as object | null,
  towerHeight: 50,
  customTowerPosition: null,
}))
vi.mock('@/stores/airportStore', () => ({ useAirportStore: { getState: () => airport } }))

vi.mock('@/utils/cloudNoiseTexture', async () => (await import('@/hooks/weather/cloudNoise.testing')).cloudNoiseFake)

const cesiumFakes = vi.hoisted(() => ({
  created: [] as Array<{ name: string; textureScale?: number; uniforms?: Record<string, () => unknown> }>,
  sampleTerrainMostDetailed: vi.fn(async () => [{ height: 0 }]),
}))

vi.mock('cesium', async (importOriginal) => {
  const actual = await importOriginal<typeof import('cesium')>()
  class FakeStage {
    name: string
    textureScale: number | undefined
    uniforms: Record<string, () => unknown>
    enabled = true
    constructor(options: { name: string; textureScale?: number; uniforms: Record<string, () => unknown> }) {
      this.name = options.name
      this.textureScale = options.textureScale
      this.uniforms = options.uniforms
      cesiumFakes.created.push(this)
    }
  }
  class FakeComposite {
    name: string
    enabled = true
    constructor(options: { name: string }) {
      this.name = options.name
      cesiumFakes.created.push(this)
    }
  }
  return {
    ...actual,
    PostProcessStage: FakeStage,
    PostProcessStageComposite: FakeComposite,
    sampleTerrainMostDetailed: cesiumFakes.sampleTerrainMostDetailed,
  }
})

import { KNOTS_TO_MS, STATUTE_MILES_TO_METERS, WEATHER_STAGE_GROUND_BLEND_MS, WET_GROUND_LOOK } from '@/constants'
import { CLOUD_NOISE, CLOUD_NOISE_RETRY_MS, WEATHER_STAGE_FOG_EASE_MS, WET_GROUND_SPLASHES } from '@/constants/weather'
import { hookState } from '@/hooks/hookRenderer.testing'
import { useCesiumWeatherStages, useDrawnFogSource } from '@/hooks/useCesiumWeatherStages'
import { wetGroundHandle } from '@/hooks/useGroundWetness'
import { lightningHandle, lightningStrength, type MainLightning } from '@/hooks/useLightning'
import { cloudNoise } from '@/hooks/weather/cloudNoise.testing'
import { splashCellOffset, WEATHER_STAGE_NAME } from '@/hooks/weather/createWeatherStage'
import { noiseOriginAt } from '@/hooks/weather/mainDrift'
import { rainShare } from '@/hooks/weather/rainShare'
import { type FakeViewer, fakeViewer, OPTIONS } from '@/hooks/weather/stageViewer.testing'
import { createCloudDrift } from '@/utils/cloudDrift'
import { stormsWithin } from '@/utils/cloudNoise'
import { drawnFog } from '@/utils/drawnFog'
import { DROP_BUILD_UP_S, DROP_FRAME_MAX_S, DROP_THIN_OUT_S } from '@/utils/precipitationDrops'
import { getTowerPosition } from '@/utils/towerHeight'
import { stageFogDensity } from '@/utils/weatherStage'

let options = OPTIONS

/** One render of the hook, with the effects it queued, and whether they left state changed. */
function renderOnce(viewer: FakeViewer): { result: boolean; dirty: boolean } {
  hookState.begin()
  hookState.clear()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  const result = useCesiumWeatherStages(viewer as unknown as Cesium.Viewer, options)
  hookState.runLayoutEffects()
  hookState.runEffects()
  return { result, dirty: hookState.isDirty() }
}

/** Re-renders while the effects leave state changed. */
function settle(viewer: FakeViewer): boolean {
  let rendered = renderOnce(viewer)
  for (let pass = 0; rendered.dirty && pass < 10; pass++) rendered = renderOnce(viewer)
  if (rendered.dirty) throw new Error('the weather stage hook did not settle')
  return rendered.result
}

async function flush(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

/** Settles the effects that only run once the terrain sample resolves. */
async function renderSettled(viewer: FakeViewer): Promise<boolean> {
  let result = settle(viewer)
  await flush()
  result = settle(viewer)
  await flush()
  return result
}

/** The cloud pass is the only stage created with a texture scale */
function cloudTextures(): number[] {
  return cesiumFakes.created.flatMap((stage) => (stage.textureScale === undefined ? [] : [stage.textureScale]))
}

/** What the store's fetch writes when a station's METAR arrives */
function writeMetar(icaoId: string, hasThunderstorm: boolean): void {
  weather.currentMetar = { icaoId }
  weather.lastFetchTime += 1000
  weather.precipitation = { hasThunderstorm }
}

/** The main window as the top window it is: its own parent */
function stubMainWindow(): void {
  const main: { parent?: object } = {}
  main.parent = main
  vi.stubGlobal('window', main)
}

afterEach(() => {
  hookState.unmount()
  vi.unstubAllGlobals()
})

beforeEach(() => {
  hookState.unmount()
  stubMainWindow()
  hookState.reset()
  cloudNoise.reset()
  cesiumFakes.created.length = 0
  options = OPTIONS
  Object.assign(settings.weather, {
    stageQuality: 'high',
    showWeatherEffects: true,
    showClouds: true,
    showFog: true,
    showLightning: true,
    showPrecipitation: true,
    visibilityScale: 1,
  })
  writeMetar('KOAK', false)
  weather.isDebugOverriding = false
  weather.error = null
  weather.cameraPosition = null
  weather.useInterpolation = false
  weather.interpolatedWeather = null
  weather.cloudLayers = []
  weather.wind = { direction: 0, speed: 0, gustSpeed: null, isVariable: false }
})

describe('useCesiumWeatherStages', () => {
  it('gives the main view the cloud pass resolution of its quality preset', async () => {
    weather.cloudLayers = [{ altitude: 1000, coverage: 0.6875, type: 'BKN' }]
    const viewer = fakeViewer()
    await renderSettled(viewer)
    expect(cloudTextures()).toEqual([0.5])

    settings.weather.stageQuality = 'low'
    await renderSettled(viewer)
    expect(cloudTextures()).toEqual([0.5, 0.25])
  })
})

describe('useCesiumWeatherStages cloud upsample', () => {
  const depthAware = () =>
    cesiumFakes.created.findLast((created) => created.uniforms && 'cloudTexture' in created.uniforms)?.uniforms

  it('holds the clouds to the scene at High alone, following the preset live', async () => {
    weather.cloudLayers = [{ altitude: 1000, coverage: 0.6875, type: 'BKN' }]
    const viewer = fakeViewer()
    const read: unknown[] = []
    await renderSettled(viewer)
    const first = depthAware()?.u_depthAwareUpsample
    read.push(first?.())
    for (const preset of ['medium', 'low', 'high'] as const) {
      settings.weather.stageQuality = preset
      await renderSettled(viewer)
      read.push(first?.())
    }
    expect(read).toEqual([1, 0, 0, 1])
  })
})

describe('useCesiumWeatherStages cloud noise', () => {
  const cloudPass = () => cesiumFakes.created.findLast((created) => created.textureScale !== undefined)
  const uniform = (name: string) => cloudPass()?.uniforms?.[name]?.()
  const composite = () =>
    cesiumFakes.created.findLast((created) => created.name === WEATHER_STAGE_NAME) as { enabled: boolean } | undefined

  beforeEach(() => {
    weather.cloudLayers = [{ altitude: 1000, coverage: 0.6875, type: 'BKN' }]
  })

  it('gives each layer slot the form its cloud type is drawn with', async () => {
    weather.cloudLayers = [
      { altitude: 900, coverage: 0.1875, type: 'FEW', convective: 'CB' },
      { altitude: 3900, coverage: 0.6875, type: 'BKN', convective: null },
    ]
    await renderSettled(fakeViewer())
    const layers = [uniform('u_layer0'), uniform('u_layer1')] as Cesium.Cartesian4[]
    expect(layers[0].y).toBeCloseTo(0.95 * 3000, 6)
    expect(layers[1].y).toBe(450)
    const shape = uniform('u_formShape') as Cesium.Matrix4
    const cells = uniform('u_formCells') as Cesium.Matrix4
    // A matrix holds a layer a column: the first column is slot 0's.
    expect(shape[0]).toBeGreaterThan(0)
    expect(shape[4]).toBe(0)
    expect(cells[0]).toBeGreaterThan(0)
    expect([cells[3], cells[7]]).toEqual([0, 0])
  })

  it('tells the cloud pass which layer is cumulonimbus', async () => {
    weather.cloudLayers = [
      { altitude: 300, coverage: 0.4375, type: 'SCT', convective: null },
      { altitude: 1200, coverage: 0.1875, type: 'FEW', convective: 'CB' },
      { altitude: 1300, coverage: 0.1875, type: 'FEW', convective: 'TCU' },
    ]
    await renderSettled(fakeViewer())
    expect(uniform('u_formStorm')).toEqual(new Cesium.Cartesian4(0, 1, 0, 0))
  })

  describe('held forms', () => {
    const covered = (coverage: number) => [
      { altitude: 900, coverage, type: coverage >= 0.625 ? 'BKN' : 'SCT', convective: null },
    ]
    /** Whether the first layer is drawn as clouds that stand apart (cumulus) */
    const apart = () => (uniform('u_formShape') as Cesium.Matrix4)[0] > 0

    async function heldCumulus(): Promise<FakeViewer> {
      const viewer = fakeViewer()
      weather.cloudLayers = covered(0.62)
      await renderSettled(viewer)
      weather.cloudLayers = covered(0.63)
      settle(viewer)
      expect(apart()).toBe(true)
      return viewer
    }

    it.each([false, true])('holds a form just past its limit (inset: %s)', async (isInset) => {
      options = { ...OPTIONS, isInset, insetAreaShare: isInset ? 0.6 : null }
      const viewer = await heldCumulus()
      weather.cloudLayers = covered(0.67)
      settle(viewer)
      expect(apart()).toBe(false)
    })

    it.each([
      [
        'the debug override is set',
        () => {
          weather.isDebugOverriding = true
        },
      ],
      [
        'the airport changes',
        () => {
          options = { ...options, airportIcao: 'KSFO' }
        },
      ],
    ])('drops it when %s', async (_case, change) => {
      const viewer = await heldCumulus()
      change()
      settle(viewer)
      expect(apart()).toBe(false)
    })

    it('drops it when the clouds are switched off', async () => {
      const viewer = await heldCumulus()
      settings.weather.showClouds = false
      settle(viewer)
      settings.weather.showClouds = true
      settle(viewer)
      expect(apart()).toBe(false)
    })
  })

  it('gives the cloud pass the noise cubes and the cell map', async () => {
    await renderSettled(fakeViewer())
    expect(uniform('u_layerCount')).toBe(1)
    expect(uniform('u_shapeNoise')).toBe(cloudNoise.made[0].shape)
    expect(uniform('u_detailNoise')).toBe(cloudNoise.made[0].detail)
    expect(uniform('u_cellMap')).toBe(cloudNoise.made[0].cells)
    expect(uniform('u_stormMap')).toBe(cloudNoise.made[0].storms)
  })

  it('draws no clouds until the noise is there, while the fog goes on', async () => {
    cloudNoise.loaded = 'pending'
    writeMetar('KOAK', false)
    weather.currentMetar = { icaoId: 'KOAK', visib: 2 }
    const viewer = fakeViewer()
    expect(await renderSettled(viewer)).toBe(true)
    expect(composite()?.enabled).toBe(true)
    expect(cloudPass()).toBeUndefined()

    cloudNoise.arrive({})
    await renderSettled(viewer)
    expect(uniform('u_layerCount')).toBe(1)
    expect(uniform('u_shapeNoise')).toBe(cloudNoise.made[0].shape)
  })

  it('draws no clouds when the noise cannot be had, while the fog goes on', async () => {
    cloudNoise.loaded = null
    weather.currentMetar = { icaoId: 'KOAK', visib: 2 }
    expect(await renderSettled(fakeViewer())).toBe(true)
    expect(composite()?.enabled).toBe(true)
    expect(cloudPass()).toBeUndefined()
    expect(cloudNoise.made).toHaveLength(0)
  })

  it('leaves the stage off when clouds without noise are all there is to draw', async () => {
    cloudNoise.loaded = null
    await renderSettled(fakeViewer())
    expect(composite()?.enabled).toBe(false)
  })

  it('keeps the textures when the stage is added again to stay last or rebuilt for another preset', async () => {
    const viewer = fakeViewer()
    await renderSettled(viewer)
    const shape = uniform('u_shapeNoise')
    const first = composite()
    viewer.scene.postProcessStages.add({ name: 'added later' })
    viewer.scene.preRender.raiseEvent()
    await renderSettled(viewer)
    expect(composite()).not.toBe(first)
    settings.weather.stageQuality = 'low'
    await renderSettled(viewer)
    expect(cloudPass()?.textureScale).toBe(0.25)
    expect(uniform('u_shapeNoise')).toBe(shape)
    expect(cloudNoise.made).toHaveLength(1)
    expect(cloudNoise.made[0].destroyed).toBe(false)
  })

  it('tears the edges at High and Medium, not at Low', async () => {
    const viewer = fakeViewer()
    await renderSettled(viewer)
    expect(uniform('u_erosion')).toBe(CLOUD_NOISE.erosion)
    settings.weather.stageQuality = 'medium'
    await renderSettled(viewer)
    expect(uniform('u_erosion')).toBe(CLOUD_NOISE.erosion)
    settings.weather.stageQuality = 'low'
    await renderSettled(viewer)
    expect(uniform('u_erosion')).toBe(0)
  })

  it('frees the textures with the view, and makes none for a view gone before the noise came', async () => {
    await renderSettled(fakeViewer())
    hookState.unmount()
    expect(cloudNoise.made.map((textures) => textures.destroyed)).toEqual([true])

    hookState.reset()
    cloudNoise.reset()
    cloudNoise.loaded = 'pending'
    await renderSettled(fakeViewer())
    hookState.unmount()
    cloudNoise.arrive({})
    expect(cloudNoise.made).toHaveLength(0)
  })

  it('gives a viewer swapped in its own cloud pass and frees the old textures', async () => {
    cloudNoise.loaded = 'pending'
    const first = fakeViewer()
    await renderSettled(first)
    cloudNoise.arrive({})
    await renderSettled(first)
    expect(uniform('u_shapeNoise')).toBe(cloudNoise.made[0].shape)

    const second = fakeViewer()
    renderOnce(second)
    // The second load resolves before React renders the cleared noise, as the window's kept load does.
    cloudNoise.arrive({})
    await renderSettled(second)
    expect(cloudNoise.made[0].destroyed).toBe(true)
    expect(uniform('u_shapeNoise')).toBe(cloudNoise.made[1].shape)
  })

  describe('after a failed load', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      cloudNoise.loaded = null
      return () => vi.useRealTimers()
    })

    it('draws the clouds once a later load succeeds, without a reload', async () => {
      const viewer = fakeViewer()
      await renderSettled(viewer)
      expect(cloudPass()).toBeUndefined()
      cloudNoise.loaded = {}
      await vi.advanceTimersByTimeAsync(CLOUD_NOISE_RETRY_MS)
      await renderSettled(viewer)
      expect(cloudNoise.loads).toBe(2)
      expect(uniform('u_shapeNoise')).toBe(cloudNoise.made[0].shape)
    })

    it('asks no more once the view is gone', async () => {
      await renderSettled(fakeViewer())
      hookState.unmount()
      await vi.advanceTimersByTimeAsync(CLOUD_NOISE_RETRY_MS * 2)
      expect(cloudNoise.loads).toBe(1)
    })

    it('does not retry when the graphics card takes no 3D texture', async () => {
      cloudNoise.loaded = {}
      cloudNoise.textureless = true
      await renderSettled(fakeViewer())
      await vi.advanceTimersByTimeAsync(CLOUD_NOISE_RETRY_MS * 2)
      expect(cloudNoise.loads).toBe(1)
    })

    it('makes no textures for a viewer destroyed while a retry is fetching', async () => {
      const viewer = fakeViewer()
      await renderSettled(viewer)
      cloudNoise.loaded = 'pending'
      await vi.advanceTimersByTimeAsync(CLOUD_NOISE_RETRY_MS)
      expect(cloudNoise.loads).toBe(2)
      viewer.isDestroyed = () => true
      cloudNoise.arrive({})
      expect(cloudNoise.made).toHaveLength(0)
    })
  })
})

describe('useCesiumWeatherStages cloud light', () => {
  /** Puts the sun this many degrees above the horizon of the airport, in the west. */
  function setSun(viewer: FakeViewer, elevationDeg: number): void {
    const elevation = Cesium.Math.toRadians(elevationDeg)
    const place = Cesium.Cartesian3.fromDegrees(OPTIONS.refLon ?? 0, OPTIONS.refLat ?? 0)
    const toFixed = Cesium.Transforms.eastNorthUpToFixedFrame(place)
    const enu = new Cesium.Cartesian3(-Math.cos(elevation), 0, Math.sin(elevation))
    Cesium.Matrix4.multiplyByPointAsVector(toFixed, enu, viewer.scene.context.uniformState.sunDirectionWC)
  }

  function expectLight(lit: readonly number[], shade: readonly number[]): void {
    const pass = cesiumFakes.created.findLast((created) => created.textureScale !== undefined)
    // Both are read before either is checked, as a draw does.
    const drawn = [pass?.uniforms?.u_cloudLitToward?.(), pass?.uniforms?.u_cloudShade?.()] as Cesium.Cartesian3[]
    for (const [i, expected] of [lit, shade].entries()) {
      expect(Cesium.Cartesian3.equalsEpsilon(drawn[i], Cesium.Cartesian3.fromArray([...expected]), 0, 0.005)).toBe(true)
    }
  }

  beforeEach(() => {
    weather.cloudLayers = [{ altitude: 1000, coverage: 0.6875, type: 'BKN' }]
  })

  it.each([
    ['at noon', 60, [1.0, 0.98, 0.95], [0.58, 0.65, 0.73]],
    ['at sunset', 0, [0.998, 0.775, 0.648], [0.51, 0.524, 0.587]],
    ['at night', -30, [0.209, 0.174, 0.153], [0.108, 0.106, 0.118]],
  ])('gives the cloud pass the colours of the lit and the shadow side %s', async (_when, elevationDeg, lit, shade) => {
    const viewer = fakeViewer()
    setSun(viewer, elevationDeg)
    await renderSettled(viewer)
    expectLight(lit, shade)
  })

  it('follows the sun after the stage is added again to stay last', async () => {
    const viewer = fakeViewer()
    setSun(viewer, 60)
    await renderSettled(viewer)
    const passes = cloudTextures().length
    viewer.scene.postProcessStages.add({ name: 'added later' })
    viewer.scene.preRender.raiseEvent()
    await renderSettled(viewer)
    expect(cloudTextures().length).toBeGreaterThan(passes)
    setSun(viewer, 0)
    viewer.scene.frameState.frameNumber++
    expectLight([0.998, 0.775, 0.648], [0.51, 0.524, 0.587])
  })
})

describe('useCesiumWeatherStages noise place', () => {
  const START = { lat: 47, lon: -122 }
  /** Just over the distance at which a followed aircraft takes the anchor with it */
  const STEP_M = 5010
  const M_PER_DEG_LAT = 111195

  const cloudPass = () => cesiumFakes.created.findLast((created) => created.textureScale !== undefined)
  const uniform = <T>(name: string): T => {
    const read = cloudPass()?.uniforms?.[name]
    if (!read) throw new Error(`the cloud pass has no ${name}`)
    return read() as T
  }

  /** The frame on the ground at a position, and the noise place its uniforms give a point of it */
  function frameAt(lat: number, lon: number) {
    const toFixed = Cesium.Transforms.eastNorthUpToFixedFrame(Cesium.Cartesian3.fromDegrees(lon, lat, 0))
    const fromFixed = Cesium.Matrix4.inverseTransformation(toFixed, new Cesium.Matrix4())
    const east = Cesium.Cartesian3.clone(uniform<Cesium.Cartesian3>('u_noiseEast'))
    const north = Cesium.Cartesian3.clone(uniform<Cesium.Cartesian3>('u_noiseNorth'))
    const at = Cesium.Cartesian2.clone(uniform<Cesium.Cartesian2>('u_noisePlace'))
    const place = (p: Cesium.Cartesian3) => ({
      x: Cesium.Cartesian3.dot(east, p) + at.x,
      y: Cesium.Cartesian3.dot(north, p) + at.y,
    })
    return {
      place,
      toEcef: (p: Cesium.Cartesian3) => Cesium.Matrix4.multiplyByPoint(toFixed, p, new Cesium.Cartesian3()),
      placeOfEcef: (x: Cesium.Cartesian3) =>
        place(Cesium.Matrix4.multiplyByPoint(fromFixed, x, new Cesium.Cartesian3())),
    }
  }

  async function follow(viewer: FakeViewer, lat: number, lon: number): Promise<void> {
    options = {
      ...OPTIONS,
      airportIcao: '',
      followedCallsign: 'TEST1',
      interpolatedAircraft: new Map([['TEST1', { interpolatedLatitude: lat, interpolatedLongitude: lon }]]) as never,
    }
    await renderSettled(viewer)
  }

  const POINTS = [
    new Cesium.Cartesian3(0, 0, 0),
    new Cesium.Cartesian3(7000, 7000, 3000),
    new Cesium.Cartesian3(-10000, 0, 1500),
    new Cesium.Cartesian3(0, -10000, 3000),
  ]

  beforeEach(() => {
    weather.cloudLayers = [{ altitude: 1000, coverage: 0.6875, type: 'BKN' }]
  })

  it('is the position in the frame at the origin of the noise', async () => {
    await follow(fakeViewer(), START.lat, START.lon)
    const origin = frameAt(START.lat, START.lon)
    for (const p of POINTS) {
      expect(origin.place(p).x).toBeCloseTo(p.x, 6)
      expect(origin.place(p).y).toBeCloseTo(p.y, 6)
    }
  })

  it.each([
    ['east', 1, 0],
    ['north', 0, 1],
    ['north-east', Math.SQRT1_2, Math.SQRT1_2],
  ])('keeps every point of the sky at its place through re-anchors to the %s', async (_way, eastShare, northShare) => {
    const viewer = fakeViewer()
    await follow(viewer, START.lat, START.lon)
    let previous = frameAt(START.lat, START.lon)
    for (let step = 1; step <= 9; step++) {
      const lat = START.lat + (northShare * step * STEP_M) / M_PER_DEG_LAT
      const lon = START.lon + (eastShare * step * STEP_M) / (M_PER_DEG_LAT * Math.cos(Cesium.Math.toRadians(lat)))
      await follow(viewer, lat, lon)
      const next = frameAt(lat, lon)
      for (const p of POINTS) {
        const point = next.toEcef(p)
        const [was, is] = [previous.placeOfEcef(point), next.placeOfEcef(point)]
        expect(Math.hypot(is.x - was.x, is.y - was.y)).toBeLessThan(0.01)
      }
      previous = next
    }
  })
})

describe('useCesiumWeatherStages cloud drift', () => {
  function uniform(name: string): Cesium.Cartesian4 {
    const stage = cesiumFakes.created.findLast((created) => created.uniforms?.[name])
    if (!stage?.uniforms) throw new Error(`no stage has ${name}`)
    return stage.uniforms[name]() as Cesium.Cartesian4
  }

  it('drifts each deck at its wind-eased speed and shear on the flash clock', async () => {
    weather.wind = { direction: 270, speed: 25, gustSpeed: null, isVariable: false }
    weather.cloudLayers = [
      { altitude: 1000, coverage: 0.6875, type: 'BKN' },
      { altitude: 3000, coverage: 0.6875, type: 'BKN' },
    ]
    const viewer = fakeViewer()
    await renderSettled(viewer)
    const clock = lightningHandle(viewer as unknown as Cesium.Viewer)
    clock.setClock(0)
    viewer.scene.preRender.raiseEvent()
    settle(viewer)
    clock.setClock(60000)
    viewer.scene.preRender.raiseEvent()
    settle(viewer)

    // Closed form from rest over 60 s with a 20 s ease and a 3,000 m shear top.
    const eased = 25 * KNOTS_TO_MS * (60 - 20 * (1 - Math.exp(-60 / 20)))
    const expectedAt = (baseM: number) => -eased * (1 + Math.min(baseM / 3000, 1))
    const eastX = uniform('u_layerDriftX').x
    const eastY = uniform('u_layerDriftX').y
    const northX = uniform('u_layerDriftY').x
    const northY = uniform('u_layerDriftY').y
    expect(Math.abs(eastX - expectedAt(1000))).toBeLessThan(1)
    expect(Math.abs(eastY - expectedAt(3000))).toBeLessThan(1)
    expect(Math.abs(northX)).toBeLessThan(1e-6)
    expect(Math.abs(northY)).toBeLessThan(1e-6)

    viewer.scene.preRender.raiseEvent()
    settle(viewer)
    viewer.scene.preRender.raiseEvent()
    settle(viewer)
    expect(uniform('u_layerDriftX').x).toBeCloseTo(eastX, 9)
    expect(uniform('u_layerDriftX').y).toBeCloseTo(eastY, 9)
    expect(uniform('u_layerDriftY').x).toBeCloseTo(northX, 9)
    expect(uniform('u_layerDriftY').y).toBeCloseTo(northY, 9)
  })
})

describe('useCesiumWeatherStages rain share', () => {
  let viewer: FakeViewer
  const shareAt = (heightM: number) => {
    viewer.camera.positionWC = Cesium.Cartesian3.fromDegrees(-122.2208, 37.7213, heightM)
    return rainShare(viewer as unknown as Cesium.Viewer, true)
  }

  it('is none above an overcast, whole at its base and without clouds, and gone with the viewer', async () => {
    weather.cloudLayers = [{ altitude: 1000, coverage: 1, type: 'OVC' }]
    viewer = fakeViewer()
    await renderSettled(viewer)
    expect([shareAt(1000), shareAt(1700)]).toEqual([1, 0])
    settings.weather.showClouds = false
    settle(viewer)
    expect(shareAt(1700)).toBe(1)
    settings.weather.showClouds = true
    settle(viewer)
    expect(shareAt(1700)).toBe(0)
    hookState.unmount()
    expect(shareAt(1700)).toBe(1)
  })

  it('counts a ceiling above the four drawn layers', async () => {
    const few = [300, 600, 900, 1200].map((altitude) => ({ altitude, coverage: 0.1875, type: 'FEW' }))
    weather.cloudLayers = [...few, { altitude: 1829, coverage: 1, type: 'OVC' }]
    viewer = fakeViewer()
    await renderSettled(viewer)
    expect([shareAt(1829), shareAt(2500)]).toEqual([1, 0])
    settings.weather.showClouds = false
    settle(viewer)
    expect(shareAt(2500)).toBe(1)
  })
})

describe('useCesiumWeatherStages lightning', () => {
  let nowMs = 0

  beforeEach(() => {
    nowMs = 100000
    vi.spyOn(performance, 'now').mockImplementation(() => nowMs)
    return () => vi.restoreAllMocks()
  })

  /** Draws a frame `ms` later and renders what it changed. */
  function frame(viewer: FakeViewer, ms = 0): void {
    nowMs += ms
    viewer.scene.preRender.raiseEvent()
    settle(viewer)
  }

  const weatherStage = (viewer: FakeViewer) =>
    viewer.scene.postProcessStages.list.find((stage) => (stage as { name: string }).name === WEATHER_STAGE_NAME) as
      | { enabled: boolean }
      | undefined

  /** Uniform of the newest stage that has it, as Cesium would read it now */
  function uniform(name: string): unknown {
    const stage = cesiumFakes.created.findLast((created) => created.uniforms?.[name])
    if (!stage?.uniforms) throw new Error(`no stage has ${name}`)
    return stage.uniforms[name]()
  }

  const flashPos = () => Cesium.Cartesian3.clone(uniform('u_flashPos') as Cesium.Cartesian3)

  /** A viewer with neither clouds nor fog, in a storm, with a flash just started to the east */
  async function litViewer(): Promise<FakeViewer> {
    Object.assign(settings.weather, { showClouds: false, showFog: false })
    writeMetar('KOAK', true)
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer)
    await renderSettled(viewer)
    frame(viewer, 16)
    lightningHandle(viewer as unknown as Cesium.Viewer).trigger(90)
    frame(viewer, 16)
    return viewer
  }

  it('keeps the stage enabled through the storm with no clouds and no fog, so no flash rebuilds its shaders', async () => {
    const viewer = await litViewer()
    expect(weatherStage(viewer)?.enabled).toBe(true)
    expect(uniform('u_flash')).toBe(1)
    expect(uniform('u_skyGlowPeak')).toBe(0.35)

    frame(viewer, 2000)
    expect(uniform('u_flash')).toBe(0)
    expect(weatherStage(viewer)?.enabled).toBe(true)

    frame(viewer, 12000)
    expect(uniform('u_flash')).toBe(1)
    expect(weatherStage(viewer)?.enabled).toBe(true)
  })

  it('keeps the flash in place while the camera moves and turns', async () => {
    const viewer = await litViewer()
    const before = flashPos()
    expect(before.x).toBeGreaterThan(1900)
    viewer.camera.positionWC = Cesium.Cartesian3.fromDegrees(-122.21, 37.73, 200)
    viewer.camera.heading = 2
    frame(viewer, 50)
    expect(uniform('u_flash')).toBeGreaterThan(0)
    expect(Cesium.Cartesian3.distance(flashPos(), before)).toBeLessThan(0.001)
  })

  it('neither restarts nor moves the flash when the stage is added again to stay last', async () => {
    const viewer = await litViewer()
    const before = flashPos()
    const first = weatherStage(viewer)
    viewer.scene.postProcessStages.add({ name: 'added later' })
    frame(viewer, 110)
    expect(weatherStage(viewer)).not.toBe(first)
    expect(weatherStage(viewer)?.enabled).toBe(true)
    expect(uniform('u_flash')).toBeLessThan(0.999)
    expect(flashPos()).toEqual(before)
  })

  it('disables the stage in a storm while lightning is off and there is no cloud and no fog', async () => {
    const viewer = await litViewer()
    Object.assign(settings.weather, { showLightning: false, showFog: true })
    settle(viewer)
    frame(viewer, 16)
    expect(weatherStage(viewer)?.enabled).toBe(false)
  })

  it('keeps the flash through a stage rebuilt for another quality preset', async () => {
    const viewer = await litViewer()
    settings.weather.showClouds = true
    weather.cloudLayers = [{ altitude: 1000, coverage: 0.6875, type: 'BKN' }]
    settle(viewer)
    const before = flashPos()
    const first = weatherStage(viewer)
    settings.weather.stageQuality = 'low'
    settle(viewer)
    frame(viewer, 110)
    expect(weatherStage(viewer)).not.toBe(first)
    expect(uniform('u_flash')).toBeCloseTo(Math.exp(-126 / 110), 1)
    expect(uniform('u_flash')).toBeLessThan(0.999)
    expect(flashPos()).toEqual(before)
  })

  it('takes the stage out once the storm has been over for the cessation delay', async () => {
    const viewer = await litViewer()
    writeMetar('KOAK', false)
    settle(viewer)
    frame(viewer, 16)
    frame(viewer, 7900)
    expect(weatherStage(viewer)).toBeDefined()
    frame(viewer, 200)
    expect(weatherStage(viewer)).toBeUndefined()
  })

  it('lights the drawn layer from inside, without the sky glow under a broken deck', async () => {
    writeMetar('KOAK', true)
    weather.cloudLayers = [{ altitude: 1000, coverage: 0.6875, type: 'BKN' }]
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer)
    expect(uniform('u_skyGlowPeak')).toBe(0)
    expect(flashPos().z).toBeCloseTo(1000 + 0.45 * 450, 6)
  })

  it('moves the flash into the middle of a cumulonimbus near its bearing', async () => {
    writeMetar('KOAK', true)
    weather.cloudLayers = [{ altitude: 900, coverage: 0.4375, type: 'SCT', convective: 'CB' }]
    // A map on which every point is the middle of the strongest storm.
    cloudNoise.loaded = { storms: new Uint8Array(512 ** 2 * 2).fill(255) }
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer)
    frame(viewer, 1100)
    frame(viewer, 16)
    lightningHandle(viewer as unknown as Cesium.Viewer).trigger(180)
    frame(viewer, 16)
    expect(uniform('u_flash')).toBeGreaterThan(0)
    const { x, y, z } = flashPos()
    const place = uniform('u_noisePlace') as Cesium.Cartesian2
    const at = { x: (x + place.x) / 16000, y: (y + place.y) / 16000 }
    expect(stormsWithin(new Uint8Array(512 ** 2 * 2).fill(255), at, 0.5, 0.001)).toHaveLength(1)
    expect(Math.abs(Cesium.Math.toDegrees(Math.atan2(x, y)) - 180)).toBeLessThan(30)
    expect(Math.hypot(x, y)).toBeLessThan(20000)
    expect(z).toBeCloseTo(900 + 0.45 * 8000, 6)
  })

  it('leaves the flash where it was meant when no cumulonimbus is near its bearing', async () => {
    writeMetar('KOAK', true)
    weather.cloudLayers = [{ altitude: 900, coverage: 0.4375, type: 'SCT', convective: 'CB' }]
    // A map without a storm.
    cloudNoise.loaded = { storms: new Uint8Array(512 ** 2 * 2) }
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer)
    frame(viewer, 1100)
    frame(viewer, 16)
    lightningHandle(viewer as unknown as Cesium.Viewer).trigger(90)
    frame(viewer, 16)
    const { x, y } = flashPos()
    expect(Cesium.Math.toDegrees(Math.atan2(x, y))).toBeCloseTo(90, 1)
  })

  it('keeps the flash among the four drawn layers under an overcast fifth', async () => {
    writeMetar('KOAK', true)
    weather.cloudLayers = [
      { altitude: 457, coverage: 0.4375, type: 'SCT' },
      { altitude: 914, coverage: 0.4375, type: 'SCT' },
      { altitude: 1524, coverage: 0.4375, type: 'SCT' },
      { altitude: 2438, coverage: 0.4375, type: 'SCT' },
      { altitude: 7620, coverage: 1, type: 'OVC' },
    ]
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer)
    expect(uniform('u_skyGlowPeak')).toBe(0.35)
    expect(flashPos().z).toBeCloseTo(2438 + 0.45 * 350, 6)
  })

  const lightning = (viewer: FakeViewer) => lightningHandle(viewer as unknown as Cesium.Viewer).state()

  /** Draws `seconds` of frames; whether the storm was ever active, and how many frames a flash lit */
  function watch(viewer: FakeViewer, seconds: number): { stormy: boolean; litFrames: number } {
    let stormy = false
    let litFrames = 0
    for (let i = 0; i < seconds * 10; i++) {
      frame(viewer, 100)
      const { stormActive, strength } = lightning(viewer)
      stormy ||= stormActive
      if (strength > 0) litFrames++
    }
    return { stormy, litFrames }
  }
  const CALM = { stormy: false, litFrames: 0 }

  function switchTo(viewer: FakeViewer, airportIcao: string | null): void {
    options = { ...options, airportIcao }
    settle(viewer)
  }

  /** Delivers a METAR and draws the next frame */
  function deliver(viewer: FakeViewer, icaoId: string, hasThunderstorm: boolean): void {
    writeMetar(icaoId, hasThunderstorm)
    settle(viewer)
    frame(viewer, 16)
  }

  it('shows no storm and no flash after switching from a storm to a clear airport', async () => {
    const viewer = await litViewer()
    switchTo(viewer, 'KSFO')
    frame(viewer, 16)
    expect(uniform('u_flash')).toBe(0)
    expect(watch(viewer, 20)).toEqual(CALM)
    deliver(viewer, 'KSFO', false)
    expect(lightning(viewer).stormActive).toBe(false)
    expect(watch(viewer, 30)).toEqual(CALM)
  })

  it('flashes again without the onset delay after switching from storm to storm', async () => {
    const viewer = await litViewer()
    switchTo(viewer, 'KSFO')
    expect(watch(viewer, 3)).toEqual(CALM)
    deliver(viewer, 'KSFO', true)
    expect(lightning(viewer).stormActive).toBe(true)
    expect(watch(viewer, 13).litFrames).toBeGreaterThan(0)
  })

  it('starts the storm without the onset delay after switching from a clear airport', async () => {
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer)
    switchTo(viewer, 'KSFO')
    expect(watch(viewer, 3)).toEqual(CALM)
    deliver(viewer, 'KSFO', true)
    expect(lightning(viewer).stormActive).toBe(true)
  })

  it('takes only the last airport after two switches before a METAR arrives', async () => {
    const viewer = await litViewer()
    switchTo(viewer, 'KSFO')
    frame(viewer, 100)
    switchTo(viewer, 'KSJC')
    deliver(viewer, 'KSFO', true)
    expect(watch(viewer, 20)).toEqual(CALM)
    deliver(viewer, 'KSJC', true)
    expect(lightning(viewer).stormActive).toBe(true)
  })

  it('waits for a new METAR after switching away and back before one arrives', async () => {
    const viewer = await litViewer()
    switchTo(viewer, 'KSFO')
    switchTo(viewer, 'KOAK')
    expect(watch(viewer, 20)).toEqual(CALM)
    deliver(viewer, 'KOAK', false)
    expect(watch(viewer, 20)).toEqual(CALM)
  })

  it("ignores the old airport's METAR arriving after the new one's", async () => {
    const viewer = await litViewer()
    switchTo(viewer, 'KSFO')
    deliver(viewer, 'KSFO', false)
    deliver(viewer, 'KOAK', true)
    expect(watch(viewer, 20)).toEqual(CALM)
  })

  it.each([true, false])('takes a cached METAR written in the same tick as the switch (storm: %s)', async (stormy) => {
    const viewer = await litViewer()
    writeMetar('KSFO', stormy)
    switchTo(viewer, 'KSFO')
    frame(viewer, 16)
    expect(lightning(viewer)).toMatchObject({ stormActive: stormy, strength: 0 })
    expect(watch(viewer, 13).litFrames > 0).toBe(stormy)
  })

  it('has no storm after a failed fetch, until the next one succeeds', async () => {
    const viewer = await litViewer()
    switchTo(viewer, 'KSFO')
    weather.error = 'Failed to fetch weather'
    settle(viewer)
    expect(watch(viewer, 400)).toEqual(CALM)
    deliver(viewer, 'KSFO', true)
    expect(lightning(viewer).stormActive).toBe(true)
  })

  const HERE = { lat: 37.72, lon: -122.22 }
  const FAR = { lat: 38.72, lon: -122.22 }

  it('drops the storm on a camera jump, for at most the 5 minutes to the next weather refresh', async () => {
    weather.cameraPosition = HERE
    const viewer = await litViewer()
    frame(viewer, 20000)
    lightningHandle(viewer as unknown as Cesium.Viewer).trigger(90)
    frame(viewer, 16)
    expect(uniform('u_flash')).toBe(1)
    weather.cameraPosition = FAR
    settle(viewer)
    frame(viewer, 16)
    expect(uniform('u_flash')).toBe(0)
    expect(watch(viewer, 299)).toEqual(CALM)
    frame(viewer, 1000)
    expect(lightning(viewer).stormActive).toBe(true)
  })

  it('flashes again once the wait after a camera jump is over', async () => {
    weather.cameraPosition = HERE
    const viewer = await litViewer()
    frame(viewer, 20000)
    lightningHandle(viewer as unknown as Cesium.Viewer).trigger(90)
    frame(viewer, 16)
    expect(uniform('u_flash')).toBe(1)
    weather.cameraPosition = FAR
    settle(viewer)
    frame(viewer, 16)
    expect(uniform('u_flash')).toBe(0)
    expect(watch(viewer, 299)).toEqual(CALM)
    frame(viewer, 1000)
    expect(lightning(viewer).stormActive).toBe(true)
    expect(watch(viewer, 13).litFrames).toBeGreaterThan(0)
  })

  it('takes interpolated weather written with the camera jump at once', async () => {
    weather.cameraPosition = HERE
    options = { ...OPTIONS, airportIcao: null }
    const viewer = await litViewer()
    weather.currentMetar = null
    weather.cameraPosition = FAR
    weather.precipitation = { hasThunderstorm: true }
    settle(viewer)
    frame(viewer, 20000)
    expect(lightning(viewer)).toMatchObject({ stormActive: true, strength: 0 })
  })

  it('ends the wait after a camera jump on a write that changed only the fetch time', async () => {
    weather.cameraPosition = HERE
    options = { ...OPTIONS, airportIcao: null }
    const viewer = await litViewer()
    weather.cameraPosition = FAR
    settle(viewer)
    frame(viewer, 16)
    expect(lightning(viewer).stormActive).toBe(false)
    weather.lastFetchTime += 1000
    settle(viewer)
    frame(viewer, 16)
    expect(lightning(viewer).stormActive).toBe(true)
  })

  it('keeps the new storm while the camera still flies to its airport', async () => {
    weather.cameraPosition = HERE
    const viewer = await litViewer()
    switchTo(viewer, 'KSFO')
    deliver(viewer, 'KSFO', true)
    weather.cameraPosition = FAR
    settle(viewer)
    frame(viewer, 16)
    expect(lightning(viewer).stormActive).toBe(true)
  })

  it('takes a storm set in the debug panel at an airport without a METAR', async () => {
    const viewer = await litViewer()
    switchTo(viewer, 'KSFO')
    weather.precipitation = { hasThunderstorm: true }
    weather.isDebugOverriding = true
    settle(viewer)
    frame(viewer, 16)
    expect(lightning(viewer).stormActive).toBe(true)
  })

  it('ends a storm set in the debug panel once it is cleared at an airport without a METAR', async () => {
    const viewer = await litViewer()
    switchTo(viewer, 'KSFO')
    frame(viewer, 16)
    weather.isDebugOverriding = true
    weather.precipitation = { hasThunderstorm: true }
    settle(viewer)
    frame(viewer, 16)
    expect(lightning(viewer).stormActive).toBe(true)
    weather.isDebugOverriding = false
    weather.precipitation = { hasThunderstorm: true }
    settle(viewer)
    frame(viewer, 16)
    frame(viewer, 7900)
    expect(lightning(viewer).stormActive).toBe(true)
    frame(viewer, 200)
    expect(lightning(viewer).stormActive).toBe(false)
  })

  it('ends the storm when the store is cleared at an airport', async () => {
    const viewer = await litViewer()
    weather.currentMetar = null
    weather.precipitation = { hasThunderstorm: false }
    settle(viewer)
    frame(viewer, 16)
    frame(viewer, 7900)
    expect(lightning(viewer).stormActive).toBe(true)
    frame(viewer, 200)
    expect(lightning(viewer).stormActive).toBe(false)
  })

  it('leaves no listener behind on unmount', async () => {
    const viewer = await litViewer()
    hookState.unmount()
    expect(viewer.scene.preRender.numberOfListeners).toBe(0)
  })
  /**
   * Opens an inset under `parent`. A main viewer rendered before stays as it was:
   * its hook is dropped without cleanup, so what it published stays readable.
   */
  async function openInset(parent: object = window): Promise<FakeViewer> {
    hookState.reset()
    options = { ...OPTIONS, isInset: true }
    vi.stubGlobal('window', { parent })
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer)
    await renderSettled(viewer)
    frame(viewer, 16)
    return viewer
  }

  /** A main window that publishes whatever `published` holds when read */
  function publisher(change: Partial<MainLightning> = {}) {
    const position = Cesium.Cartesian3.fromDegrees(-122.19, 37.7213, 9)
    const published: MainLightning = { stormActive: true, strength: 1, position, ...change }
    return { published, main: { __mainLightning: () => published } }
  }

  const published = () => {
    const read = window.__mainLightning
    if (!read) throw new Error('nothing is published')
    return read()
  }

  it('keeps no storm of its own in an inset, whatever its weather store reports', async () => {
    writeMetar('KOAK', true)
    const viewer = await openInset({})
    expect(watch(viewer, 400)).toEqual(CALM)
  })

  it('publishes a flash that fades on the main clock though the main view draws no more frames', async () => {
    await litViewer()
    expect(published()).toMatchObject({ stormActive: true, strength: 1 })
    nowMs += 110
    expect(published().strength).toBeGreaterThan(0)
    expect(published().strength).toBeLessThan(1)
    nowMs += 2000
    expect(published().strength).toBe(0)
  })

  it('goes dark and leaves the storm in an inset when the main storm ends mid-flash', async () => {
    const storm = publisher({ strength: 0.6 })
    const viewer = await openInset(storm.main)
    expect(uniform('u_flash')).toBe(0.6)
    expect(lightning(viewer).stormActive).toBe(true)

    Object.assign(storm.published, { stormActive: false, strength: 0 })
    frame(viewer, 16)
    expect(uniform('u_flash')).toBe(0)
    expect(lightning(viewer).stormActive).toBe(false)
  })

  it('lights neither clouds nor drops in an inset with lightning off', async () => {
    settings.weather.showLightning = false
    const viewer = await openInset(publisher().main)
    expect(lightning(viewer).stormActive).toBe(true)
    expect(uniform('u_flash')).toBe(0)
    expect(lightningStrength(viewer as unknown as Cesium.Viewer)).toBe(0)
  })

  it('draws on without flashes when the main window publishes no storm', async () => {
    const viewer = await openInset({})
    frame(viewer, 16)
    expect(lightning(viewer)).toMatchObject({ stormActive: false, strength: 0 })
    expect(uniform('u_flash')).toBe(0)
  })

  it("keeps the flash's place in an inset while its own camera moves", async () => {
    await litViewer()
    const inMain = flashPos()
    const viewer = await openInset()
    expect(weatherStage(viewer)?.enabled).toBe(true)
    const before = flashPos()
    expect(before.x).toBeCloseTo(inMain.x, 6)
    expect(before.y).toBeCloseTo(inMain.y, 6)

    viewer.camera.positionWC = Cesium.Cartesian3.fromDegrees(-122.21, 37.73, 200)
    viewer.camera.heading = 2
    frame(viewer, 50)
    expect(uniform('u_flash')).toBeGreaterThan(0)
    expect(Cesium.Cartesian3.distance(flashPos(), before)).toBeLessThan(0.001)
  })

  it("drifts an inset's clouds on its own clock while the main clock is held", async () => {
    weather.cloudLayers = [{ altitude: 1000, coverage: 0.6875, type: 'BKN' }]
    weather.wind = { direction: 270, speed: 25, gustSpeed: null, isVariable: false }
    const main = await litViewer()
    lightningHandle(main as unknown as Cesium.Viewer).setClock(nowMs)
    settings.weather.showClouds = true
    const viewer = await openInset()
    const drifted = () => (uniform('u_layerDriftX') as Cesium.Cartesian4).x
    const before = drifted()
    frame(viewer, 30000)
    expect(Math.abs(drifted() - before)).toBeGreaterThan(1)
  })

  describe("an inset's copy of the main drift", () => {
    const offset = () => [
      (uniform('u_layerDriftX') as Cesium.Cartesian4).x,
      (uniform('u_layerDriftY') as Cesium.Cartesian4).x,
    ]

    beforeEach(() => {
      weather.cloudLayers = [{ altitude: 1000, coverage: 0.6875, type: 'BKN' }]
    })

    /** A main window that publishes a deck moved 1,000 m east and 500 m south */
    function driftPublisher() {
      const drift = createCloudDrift()
      Object.assign(drift, { offsetEastM: [1000, 0, 0, 0], offsetNorthM: [-500, 0, 0, 0], directionDeg: 270 })
      Object.assign(drift, { basesM: [1000, 0, 0, 0], active: [true, false, false, false] })
      return { drift, main: { __mainCloudDrift: () => ({ drift, noiseOrigin: null }) } }
    }

    it('is taken at the first frame with layers', async () => {
      const [{ drift, main }, layers] = [driftPublisher(), weather.cloudLayers]
      weather.cloudLayers = []
      const viewer = await openInset(main)
      drift.offsetEastM[0] = 2000
      weather.cloudLayers = layers
      settle(viewer)
      frame(viewer, 16)
      expect(offset()).toEqual([2000, -500])
    })

    it('gives the clouds a direction to move in when the wind is variable', async () => {
      weather.wind = { direction: 0, speed: 25, gustSpeed: null, isVariable: true }
      const viewer = await openInset(driftPublisher().main)
      const start = offset()[0]
      frame(viewer, 30000)
      expect(offset()[0]).toBeLessThan(start - 100)
    })

    it("puts the noise where the main view's is", async () => {
      options = { ...OPTIONS, refLat: 37.75 }
      const main = fakeViewer()
      await renderSettled(main)
      options = OPTIONS
      await renderSettled(main)
      const inMain = Cesium.Cartesian2.clone(uniform('u_noisePlace') as Cesium.Cartesian2)
      expect(inMain.y).toBeLessThan(-3000)
      await openInset()
      const inInset = uniform('u_noisePlace') as Cesium.Cartesian2
      expect(Cesium.Cartesian2.distance(inInset, inMain)).toBeLessThan(1e-6)
    })

    it('holds the time a main view has been top-down', async () => {
      weather.wind = { direction: 270, speed: 25, gustSpeed: null, isVariable: false }
      const main = fakeViewer()
      await renderSettled(main)
      frame(main)
      options = { ...OPTIONS, viewMode: 'topdown' }
      settle(main)
      frame(main, 60000)
      await openInset()
      // Closed form from rest over 60 s with a 20 s ease, sheared at 1,000 of 3,000 m.
      const expected = -25 * KNOTS_TO_MS * (60 - 20 * (1 - Math.exp(-3))) * (4 / 3)
      expect(Math.abs(offset()[0] - expected)).toBeLessThan(1)
    })

    it("moves a layer that arrived while the main view was top-down as the main view's return does", async () => {
      const layers = weather.cloudLayers
      weather.cloudLayers = []
      weather.wind = { direction: 270, speed: 25, gustSpeed: null, isVariable: false }
      const main = fakeViewer()
      await renderSettled(main)
      frame(main)
      options = { ...OPTIONS, viewMode: 'topdown' }
      settle(main)
      weather.cloudLayers = layers
      settle(main)
      frame(main, 600000)
      const held = hookState.suspend()
      const inset = await openInset()
      frame(inset, 60000)
      const inInset = offset()
      hookState.resume(held)
      options = OPTIONS
      settle(main)
      frame(main)
      expect(offset()[0]).toBeLessThan(-8000)
      expect(inInset[0]).toBeCloseTo(offset()[0], 6)
      expect(inInset[1]).toBeCloseTo(offset()[1], 6)
    })

    /** Opens an inset beside a main view and gives what draws a frame of both and what renders the main one */
    async function openBeside(main: FakeViewer) {
      let held = hookState.suspend()
      const inset = await openInset()
      const insetOptions = options
      return {
        both(ms: number) {
          nowMs += ms
          main.scene.preRender.raiseEvent()
          inset.scene.preRender.raiseEvent()
        },
        renderInset: () => settle(inset),
        renderMain(mainOptions: typeof options) {
          const heldInset = hookState.suspend()
          hookState.resume(held)
          options = mainOptions
          settle(main)
          held = hookState.suspend()
          hookState.resume(heldInset)
          options = insetOptions
        },
      }
    }

    it.each([
      ['top-down from its start', { ...OPTIONS, viewMode: 'topdown' as const }],
      ['top-down for a while', OPTIONS],
    ])('stays with a main view that was %s, through a turn of the wind', async (_case, start) => {
      weather.wind = { direction: 270, speed: 20, gustSpeed: null, isVariable: false }
      options = start
      const main = fakeViewer()
      await renderSettled(main)
      frame(main)
      const { both, renderInset, renderMain } = await openBeside(main)
      renderMain({ ...OPTIONS, viewMode: 'topdown' })
      both(900000)
      weather.wind = { ...weather.wind, direction: 360 }
      renderInset()
      renderMain({ ...OPTIONS, viewMode: 'topdown' })
      both(900000)
      const [eastM, northM] = offset()
      renderMain(OPTIONS)
      both(0)
      expect(eastM).toBeLessThan(-8000)
      expect(northM).toBeGreaterThan(8000)
      expect(offset()[0]).toBeCloseTo(eastM, 6)
      expect(offset()[1]).toBeCloseTo(northM, 6)
    })

    it("takes the noise origin with the drift, though the main view's moved since the inset's first frame", async () => {
      const layers = weather.cloudLayers
      weather.cloudLayers = []
      const { drift } = driftPublisher()
      const originAt = (lat: number) => noiseOriginAt({ key: 'airport:KOAK', lat, lon: OPTIONS.refLon as number }, 0)
      const published = { drift, noiseOrigin: originAt(37.73) }
      const viewer = await openInset({ __mainCloudDrift: () => published })
      published.noiseOrigin = originAt(37.75)
      weather.cloudLayers = layers
      settle(viewer)
      frame(viewer, 16)
      const northM = Cesium.Cartesian3.distance(published.noiseOrigin.point, originAt(OPTIONS.refLat as number).point)
      expect((uniform('u_noisePlace') as Cesium.Cartesian2).y).toBeCloseTo(-northM, 0)
      expect(offset()).toEqual([1000, -500])
    })

    it('is taken once, whatever becomes of the main drift or the airport', async () => {
      const { drift, main } = driftPublisher()
      const viewer = await openInset(main)
      drift.offsetEastM[0] = 9000
      frame(viewer, 16)
      expect(offset()).toEqual([1000, -500])
      options = { ...options, airportIcao: 'KSFO', refLat: 37.6155, refLon: -122.38 }
      await renderSettled(viewer)
      frame(viewer, 16)
      expect(offset()).toEqual([1000, -500])
    })
  })

  it('makes flashes for insets while the main view is top-down, and stays dark itself', async () => {
    options = { ...OPTIONS, viewMode: 'topdown' }
    const viewer = await litViewer()
    expect(published().strength).toBe(1)
    expect(lightningStrength(viewer as unknown as Cesium.Viewer)).toBe(0)
  })

  it.each([
    ['lightning', { showLightning: false }],
    ['weather effects', { showWeatherEffects: false }],
  ])('makes no flash at all with %s off', async (_setting, change) => {
    Object.assign(settings.weather, change)
    writeMetar('KOAK', true)
    const viewer = fakeViewer()
    await renderSettled(viewer)
    let brightest = 0
    for (let i = 0; i < 300; i++) {
      frame(viewer, 100)
      brightest = Math.max(brightest, published().strength)
    }
    expect(published().stormActive).toBe(true)
    expect(brightest).toBe(0)
  })
})

describe('useCesiumWeatherStages drawn fog', () => {
  let nowMs = 0

  beforeEach(() => {
    nowMs = 100000
    vi.spyOn(performance, 'now').mockImplementation(() => nowMs)
    return () => vi.restoreAllMocks()
  })

  /** Draws a frame `ms` later and renders what it changed. */
  function frame(viewer: FakeViewer, ms = 0): void {
    nowMs += ms
    viewer.scene.preRender.raiseEvent()
    settle(viewer)
  }

  function reportVisibility(visib: number): void {
    weather.currentMetar = { icaoId: 'KOAK', visib }
  }

  function reportMetar(visib: number, skyObscured: boolean): void {
    weather.currentMetar = { icaoId: 'KOAK', visib, skyObscured }
  }

  function fogHeightScale(): number {
    const stage = cesiumFakes.created.findLast((created) => created.uniforms?.u_fogHeightScale)
    if (!stage?.uniforms) throw new Error('no stage has u_fogHeightScale')
    return stage.uniforms.u_fogHeightScale() as number
  }

  it('raises the fog height scale to the visibility when the sky is obscured', async () => {
    reportMetar(0.5, true)
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer, 0)
    expect(fogHeightScale()).toBeCloseTo(400, 9)
    frame(viewer, 3000)
    expect(fogHeightScale()).toBeCloseTo((400 + 0.5 * STATUTE_MILES_TO_METERS) / 2, 9)
    frame(viewer, 3000)
    expect(fogHeightScale()).toBeCloseTo(0.5 * STATUTE_MILES_TO_METERS, 9)
  })

  it('applies a visibility scale change to the drawn height at once with an obscured sky', async () => {
    reportMetar(0.5, true)
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer, 6000)
    expect(fogHeightScale()).toBeCloseTo(0.5 * STATUTE_MILES_TO_METERS, 9)

    settings.weather.visibilityScale = 2
    settle(viewer)
    frame(viewer, 0)
    expect(fogHeightScale()).toBeCloseTo(0.5 * STATUTE_MILES_TO_METERS * 2, 9)
  })

  it('keeps the preset fog height scale when the sky is not obscured', async () => {
    reportMetar(0.5, false)
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer, 0)
    expect(fogHeightScale()).toBe(400)
    frame(viewer, 6000)
    expect(fogHeightScale()).toBe(400)
  })

  it('takes the interpolated sky obscuration while interpolation is on', async () => {
    weather.useInterpolation = true
    weather.currentMetar = { icaoId: 'KOAK', visib: 0.5, skyObscured: false }
    weather.interpolatedWeather = { visibility: 0.5, skyObscured: true }
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer, 6000)
    expect(fogHeightScale()).toBeCloseTo(0.5 * STATUTE_MILES_TO_METERS, 9)
  })

  it('falls back to the METAR sky obscuration while interpolation has no result', async () => {
    weather.useInterpolation = true
    weather.interpolatedWeather = null
    reportMetar(0.5, true)
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer, 6000)
    expect(fogHeightScale()).toBeCloseTo(0.5 * STATUTE_MILES_TO_METERS, 9)
  })

  it('publishes the eased density, partway through and at the end of the ease', async () => {
    reportVisibility(2)
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer, 0)
    const target = stageFogDensity(2, 1)
    expect(drawnFog()).toBeNull()

    frame(viewer, 3000)
    const halfway = drawnFog()
    expect(halfway?.densityPerMeter).toBeGreaterThan(0)
    expect(halfway?.densityPerMeter).toBeLessThan(target)
    expect(halfway?.cameraPosition).toBe(viewer.camera.positionWC)

    frame(viewer, 3000)
    expect(drawnFog()?.densityPerMeter).toBeCloseTo(target, 12)
  })

  it('publishes no fog at 10 SM', async () => {
    reportVisibility(10)
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer, 6000)
    expect(drawnFog()).toBeNull()
  })

  it('publishes no fog at once when the fog setting is switched off', async () => {
    reportVisibility(2)
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer, 6000)
    expect(drawnFog()).not.toBeNull()

    settings.weather.showFog = false
    settle(viewer)
    expect(drawnFog()).toBeNull()
  })

  it('publishes no fog at once when the view switches to top-down', async () => {
    reportVisibility(2)
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer, 6000)
    expect(drawnFog()).not.toBeNull()

    options = { ...options, viewMode: 'topdown' }
    settle(viewer)
    expect(drawnFog()).toBeNull()
  })

  it('publishes no fog and reads no camera once the viewer is destroyed', async () => {
    reportVisibility(2)
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer, 6000)
    expect(drawnFog()).not.toBeNull()

    viewer.isDestroyed = () => true
    Object.defineProperty(viewer, 'camera', {
      get() {
        throw new Error('camera read on a destroyed viewer')
      },
    })
    expect(() => drawnFog()).not.toThrow()
    expect(drawnFog()).toBeNull()
  })

  it('releases the drawn fog on unmount', async () => {
    reportVisibility(2)
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer, 6000)
    expect(drawnFog()?.densityPerMeter).toBeCloseTo(stageFogDensity(2, 1), 12)
    hookState.unmount()
    expect(drawnFog()).toBeNull()
  })

  it('carries the fog colour toward and away from the sun on both passes', async () => {
    weather.cloudLayers = [{ altitude: 1000, coverage: 0.6875, type: 'BKN' }]
    weather.currentMetar = { icaoId: 'KOAK', visib: 2, skyObscured: false, obscuration: 'haze' }
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer, 6000)

    const cloudPass = cesiumFakes.created.find((created) => created.uniforms && 'u_layer0' in created.uniforms)
    const compositePass = cesiumFakes.created.find((created) => created.uniforms && 'cloudTexture' in created.uniforms)
    for (const stage of [cloudPass, compositePass]) {
      const uniforms = stage?.uniforms
      if (!uniforms) throw new Error('stage has no uniforms')
      for (const colour of [uniforms.u_fogToward?.(), uniforms.u_fogAway?.()] as Cesium.Cartesian3[]) {
        expect(Cesium.Cartesian3.equalsEpsilon(colour, new Cesium.Cartesian3(0.7, 0.66, 0.58), 0, 1e-9)).toBe(true)
      }
      expect(uniforms.u_lightLevel?.()).toBe(1)
    }
  })
})

describe('useDrawnFogSource', () => {
  it('releases the source on cleanup while the stage stays enabled', () => {
    const viewer = fakeViewer()
    const refs = {
      stage: { current: { enabled: true } },
      frame: { current: null },
      inputs: { current: { fogExtinction: 3 } },
      fog: { current: { density: stageFogDensity(2, 1) } },
    } as unknown as Parameters<typeof useDrawnFogSource>[2]
    hookState.begin()
    hookState.clear()
    useDrawnFogSource(viewer as unknown as Cesium.Viewer, true, refs)
    hookState.runLayoutEffects()
    hookState.runEffects()
    expect(drawnFog()?.densityPerMeter).toBe(stageFogDensity(2, 1))

    hookState.unmount()
    expect(drawnFog()).toBeNull()
  })
})

describe('useCesiumWeatherStages wet ground', () => {
  let nowMs = 0

  beforeEach(() => {
    nowMs = 100000
    vi.spyOn(performance, 'now').mockImplementation(() => nowMs)
    Object.assign(settings.weather, { showClouds: false, showFog: false })
    return () => vi.restoreAllMocks()
  })

  function writeRain(intensity: 'light' | 'moderate' | 'heavy' | null): void {
    writeMetar('KOAK', false)
    const types = intensity ? [{ type: 'rain' as const, intensity, code: 'RA' }] : []
    weather.precipitation = { active: types.length > 0, types, hasThunderstorm: false }
  }

  /** Draws `seconds` frames of one second and renders what they changed */
  function run(viewer: FakeViewer, seconds: number): void {
    for (let i = 0; i < seconds; i++) {
      nowMs += 1000
      viewer.scene.preRender.raiseEvent()
      settle(viewer)
    }
  }

  /** Runs frames until the splash ramp has run its course: each frame counts DROP_FRAME_MAX_S at most */
  function rampSplashes(viewer: FakeViewer, seconds: number): void {
    run(viewer, Math.ceil(seconds / DROP_FRAME_MAX_S))
  }

  const stageOf = (viewer: FakeViewer) =>
    viewer.scene.postProcessStages.list.find((stage) => (stage as { name: string }).name === WEATHER_STAGE_NAME) as
      | { enabled: boolean }
      | undefined

  function uniform(name: string): unknown {
    const stage = cesiumFakes.created.findLast((created) => created.uniforms?.[name])
    if (!stage?.uniforms) throw new Error(`no stage has ${name}`)
    return stage.uniforms[name]()
  }

  const handle = (viewer: FakeViewer) => wetGroundHandle(viewer as unknown as Cesium.Viewer)

  async function viewerIn(intensity: 'light' | 'moderate' | 'heavy' | null): Promise<FakeViewer> {
    writeRain(intensity)
    const viewer = fakeViewer()
    await renderSettled(viewer)
    run(viewer, 1)
    await renderSettled(viewer)
    return viewer
  }

  /** A dry airport where heavy rain has gone on for 30 s */
  async function halfWetViewer(): Promise<FakeViewer> {
    const viewer = await viewerIn(null)
    writeRain('heavy')
    settle(viewer)
    run(viewer, 30)
    await renderSettled(viewer)
    return viewer
  }

  it('brings the stage in for rain with clouds and fog off, at once wet where it already rains', async () => {
    const viewer = await viewerIn('heavy')
    expect(stageOf(viewer)?.enabled).toBe(true)
    expect(uniform('u_wetness')).toBeCloseTo(1, 3)
  })

  it('gives the shader the cab the camera is in, and none outside it or without an airport', async () => {
    const viewer = await viewerIn('heavy')
    expect(uniform('u_cab')).toMatchObject({ w: 0 })
    const koak = { icao: 'KOAK', lat: 37.7213, lon: -122.2208, elevation: 9 }
    airport.currentAirport = koak
    const { longitude, latitude, height } = getTowerPosition(koak as never, airport.towerHeight)
    viewer.camera.positionWC = Cesium.Cartesian3.fromDegrees(longitude, latitude, height + 2)
    expect(uniform('u_cab')).toMatchObject({ x: 7, y: 6, z: 5, w: 1 })
    expect((uniform('u_camFromTower') as Cesium.Cartesian3).z).toBeCloseTo(2, 3)
    viewer.camera.positionWC = Cesium.Cartesian3.fromDegrees(longitude, latitude, height + 20)
    expect(uniform('u_cab')).toMatchObject({ w: 0 })
    airport.currentAirport = null
  })

  it('leaves the stage out when it is dry and nothing else is drawn', async () => {
    expect(stageOf(await viewerIn(null))).toBeUndefined()
  })

  it('ramps when rain starts, without a render per frame', async () => {
    const viewer = await halfWetViewer()
    expect(uniform('u_wetness')).toBeCloseTo(0.5, 6)
    hookState.clear()
    nowMs += 1000
    viewer.scene.preRender.raiseEvent()
    expect(hookState.isDirty()).toBe(false)
    expect(uniform('u_wetness')).toBeCloseTo(31 / 60, 6)
  })

  it.each([
    ['precipitation is off', () => Object.assign(settings.weather, { showPrecipitation: false })],
    ['the quality is low', () => Object.assign(settings.weather, { stageQuality: 'low' })],
    ['the view is top-down', () => Object.assign(options, { viewMode: 'topdown' })],
  ])('goes at once while %s and comes back where the ramp has got to', async (_reason, turnOff) => {
    options = { ...OPTIONS }
    const viewer = await halfWetViewer()
    turnOff()
    settle(viewer)
    expect(uniform('u_wetness')).toBe(0)
    expect(stageOf(viewer)).toBeUndefined()
    run(viewer, 10)

    Object.assign(settings.weather, { showPrecipitation: true, stageQuality: 'high' })
    options = { ...OPTIONS }
    await renderSettled(viewer)
    expect(stageOf(viewer)?.enabled).toBe(true)
    expect(uniform('u_wetness')).toBeCloseTo(40 / 60, 6)
  })

  it('takes the stage out once the ground has dried', async () => {
    const viewer = await viewerIn('light')
    writeRain(null)
    settle(viewer)
    run(viewer, 300)
    expect(stageOf(viewer)).toBeDefined()
    run(viewer, 70)
    expect(stageOf(viewer)).toBeUndefined()
  })

  it('holds the wetness and the look from the dev handle, and lets both go', async () => {
    const viewer = await viewerIn('light')
    const look = { darken: 0.1, sheen: 0.2, mirror: 0.3, puddles: 0.4 }
    handle(viewer).hold(0.25)
    handle(viewer).setLook(look)
    run(viewer, 1)
    expect(uniform('u_wetness')).toBe(0.25)
    expect(uniform('u_wetLook')).toMatchObject({ x: 0.1, y: 0.2, z: 0.3, w: 0.4 })
    expect(handle(viewer).state()).toMatchObject({ drawn: 0.25, held: 0.25, look })

    handle(viewer).hold(null)
    handle(viewer).setLook(null)
    run(viewer, 1)
    expect(uniform('u_wetness')).toBeCloseTo(0.6, 2)
    expect(handle(viewer).state()).toMatchObject({ held: null, look: WET_GROUND_LOOK })
  })

  it('draws splashes by default until the dev handle turns them off, and none while off', async () => {
    const viewer = await viewerIn('heavy')
    rampSplashes(viewer, DROP_BUILD_UP_S)
    expect(uniform('u_splashRate')).toBe(12)
    handle(viewer).setSplashes(false)
    expect(uniform('u_splashRate')).toBe(0)
    handle(viewer).setSplashes(true)
    expect(uniform('u_splashRate')).toBe(12)
  })

  it.each([
    ['light', 1],
    ['moderate', 4],
    ['heavy', 12],
  ] as const)('splashes at the rate of %s rain, %d mm/h', async (intensity, rate) => {
    const viewer = await viewerIn(intensity)
    rampSplashes(viewer, DROP_BUILD_UP_S)
    expect(uniform('u_splashRate')).toBe(rate)
  })

  it('draws no splashes while wet ground is gated off, however wet it is held', async () => {
    const viewer = await viewerIn('heavy')
    handle(viewer).hold(1)
    Object.assign(settings.weather, { showPrecipitation: false })
    settle(viewer)
    expect(uniform('u_splashRate')).toBe(0)
  })

  it('stops the splashes with the rain, while the ground is still wet', async () => {
    const viewer = await viewerIn('heavy')
    rampSplashes(viewer, DROP_BUILD_UP_S)
    expect(uniform('u_splashRate')).toBe(12)
    writeRain(null)
    settle(viewer)
    rampSplashes(viewer, DROP_THIN_OUT_S)
    expect(uniform('u_wetness')).toBeGreaterThan(0.9)
    expect(uniform('u_splashRate')).toBe(0)
  })

  it('gives the shader the terrain height where the view line reaches the ground, and whether it is known', async () => {
    const viewer = await viewerIn('heavy')
    rampSplashes(viewer, DROP_BUILD_UP_S)
    viewer.scene.globe.getHeight = vi.fn(() => 10)
    viewer.camera.positionWC = Cesium.Cartesian3.fromDegrees(-122.2208, 37.7213, 14)
    const enuToFixed = Cesium.Transforms.eastNorthUpToFixedFrame(Cesium.Cartesian3.fromDegrees(-122.2208, 37.7213, 0))
    const fixedToEnu = Cesium.Matrix4.inverseTransformation(enuToFixed, new Cesium.Matrix4())
    const cameraZ = Cesium.Matrix4.multiplyByPoint(fixedToEnu, viewer.camera.positionWC, new Cesium.Cartesian3()).z
    const known = uniform('u_splashGround') as Cesium.Cartesian2
    expect(known.y).toBe(1)
    expect(known.x).toBeCloseTo(cameraZ - 4, 6)

    viewer.scene.globe.getHeight = vi.fn(() => undefined)
    expect(uniform('u_splashGround')).toMatchObject({ x: 0, y: 0 })
    viewer.scene.globe.getHeight = vi.fn(() => Number.NaN)
    expect(uniform('u_splashGround')).toMatchObject({ x: 0, y: 0 })
    const getHeight = vi.fn(() => 10)
    viewer.scene.globe.getHeight = getHeight
    viewer.camera.positionWC = Cesium.Cartesian3.ZERO
    viewer.camera.directionWC = Cesium.Cartesian3.ZERO
    expect(uniform('u_splashGround')).toMatchObject({ x: 0, y: 0 })
    expect(getHeight).not.toHaveBeenCalled()
  })

  it('adds the frame’s ground shift to the splash ground while the frame blends to another ground', async () => {
    cesiumFakes.sampleTerrainMostDetailed.mockResolvedValueOnce([{ height: 10 }])
    const viewer = await viewerIn('heavy')
    rampSplashes(viewer, DROP_BUILD_UP_S)
    viewer.scene.globe.getHeight = vi.fn(() => 0)
    viewer.scene.terrainProviderChanged.raiseEvent()
    await renderSettled(viewer)
    const ground = () => uniform('u_splashGround') as Cesium.Cartesian2
    const cameraHeight = viewer.camera.positionCartographic.height
    expect(ground().y).toBe(1)
    expect(ground().x).toBeCloseTo((uniform('u_camPosEnu') as Cesium.Cartesian3).z - cameraHeight, 6)
    nowMs += WEATHER_STAGE_GROUND_BLEND_MS / 2
    expect(ground().y).toBe(1)
    expect(ground().x).toBeCloseTo((uniform('u_camPosEnu') as Cesium.Cartesian3).z - cameraHeight, 6)
  })

  it('samples the terrain 12 m along the view line, north and level, and straight down', async () => {
    const viewer = await viewerIn('heavy')
    rampSplashes(viewer, DROP_BUILD_UP_S)
    const camera = viewer.camera
    const at = Cesium.Cartesian3.fromDegrees(-122.2208, 37.7213, 14)
    camera.positionWC = at
    const anchorToFixed = Cesium.Transforms.eastNorthUpToFixedFrame(
      Cesium.Cartesian3.fromDegrees(-122.2208, 37.7213, 0),
    )
    const frameToEnu = Cesium.Matrix4.inverseTransformation(anchorToFixed, new Cesium.Matrix4())
    const groundM = 10
    const expectedX = (point: Cesium.Cartesian3) => {
      const z = Cesium.Matrix4.multiplyByPoint(frameToEnu, point, new Cesium.Cartesian3()).z
      const height = Cesium.Cartographic.fromCartesian(point)?.height ?? Number.NaN
      return z - (height - groundM)
    }
    const asked: Cesium.Cartographic[] = []
    viewer.scene.globe.getHeight = (cartographic: Cesium.Cartographic): number | undefined => {
      asked.push(Cesium.Cartographic.clone(cartographic, new Cesium.Cartographic()))
      return groundM
    }
    const pointAlong = (direction: Cesium.Cartesian3) =>
      Cesium.Cartesian3.add(
        at,
        Cesium.Cartesian3.multiplyByScalar(direction, 12, new Cesium.Cartesian3()),
        new Cesium.Cartesian3(),
      )
    const local = Cesium.Transforms.eastNorthUpToFixedFrame(at)
    const north = Cesium.Matrix4.multiplyByPointAsVector(local, new Cesium.Cartesian3(0, 1, 0), new Cesium.Cartesian3())

    camera.directionWC = north
    const levelPoint = pointAlong(north)
    const level = uniform('u_splashGround') as Cesium.Cartesian2
    expect(level.y).toBe(1)
    expect(level.x).toBeCloseTo(expectedX(levelPoint), 6)
    expect(asked).toHaveLength(1)
    expect(Cesium.Cartesian3.distance(Cesium.Cartographic.toCartesian(asked[0]), at)).toBeCloseTo(12, 5)
    expect(asked[0].latitude).toBeGreaterThan(camera.positionCartographic.latitude)
    expect(asked[0].longitude).toBeCloseTo(camera.positionCartographic.longitude, 9)

    const down = Cesium.Matrix4.multiplyByPointAsVector(local, new Cesium.Cartesian3(0, 0, -1), new Cesium.Cartesian3())
    camera.directionWC = down
    asked.length = 0
    const downPoint = pointAlong(down)
    const below = uniform('u_splashGround') as Cesium.Cartesian2
    expect(below.y).toBe(1)
    expect(below.x).toBeCloseTo(expectedX(downPoint), 6)
    expect(asked).toHaveLength(1)
    expect(asked[0].latitude).toBeCloseTo(camera.positionCartographic.latitude, 9)
    expect(asked[0].longitude).toBeCloseTo(camera.positionCartographic.longitude, 9)
    expect(asked[0].height).toBeCloseTo(camera.positionCartographic.height - 12, 6)
  })

  it('gives no splash ground and asks the globe nothing while no splashes are drawn', async () => {
    const viewer = await viewerIn('heavy')
    rampSplashes(viewer, DROP_BUILD_UP_S)
    writeRain(null)
    settle(viewer)
    rampSplashes(viewer, DROP_THIN_OUT_S)
    const getHeight = vi.fn((): number | undefined => 10)
    viewer.scene.globe.getHeight = getHeight
    expect(uniform('u_splashGround')).toMatchObject({ x: 0, y: 0 })
    expect(getHeight).not.toHaveBeenCalled()
  })

  it('runs the splashes on the flash clock, wrapped to whole splash periods', async () => {
    const viewer = await viewerIn('heavy')
    const wrapS = WET_GROUND_SPLASHES.periodS * WET_GROUND_SPLASHES.wrapPeriods
    const at = (ms: number) => {
      lightningHandle(viewer as unknown as Cesium.Viewer).setClock(ms)
      return uniform('u_splashTime') as number
    }
    expect(at(1500)).toBeCloseTo(1.5, 6)
    expect(at(wrapS * 1000 * 7 + 1500)).toBeCloseTo(1.5, 6)
    for (const ms of [0, wrapS * 1000 - 0.001, wrapS * 1000, 8.64e7 * 30, -1e-9, -250]) {
      expect(at(ms)).toBeGreaterThanOrEqual(0)
      expect(at(ms)).toBeLessThan(wrapS)
    }
  })

  it('gives the shader the camera’s horizontal offset from the noise origin, wrapped to a cell wrap', async () => {
    const viewer = await viewerIn('heavy')
    const wrap = WET_GROUND_SPLASHES.cellM * WET_GROUND_SPLASHES.cellWrap
    const nearZero = (value: number) => Math.min(value, wrap - value)
    const at = () => uniform('u_splashOffset') as Cesium.Cartesian2
    const anchor = Cesium.Transforms.eastNorthUpToFixedFrame(Cesium.Cartesian3.fromDegrees(-122.2208, 37.7213, 0))
    const cameraAt = (eastM: number, northM: number) =>
      Cesium.Matrix4.multiplyByPoint(anchor, new Cesium.Cartesian3(eastM, northM, 60), new Cesium.Cartesian3())
    expect(nearZero(at().x)).toBeLessThan(1e-6)
    expect(nearZero(at().y)).toBeLessThan(1e-6)
    viewer.camera.positionWC = cameraAt(20, 0)
    expect(at().x).toBeCloseTo(20, 6)
    expect(nearZero(at().y)).toBeLessThan(1e-6)
    viewer.camera.positionWC = cameraAt(0, 50_000)
    const far = splashCellOffset({ x: 0, y: 50_000, z: 0 }, new Cesium.Cartesian2())
    const less = splashCellOffset({ x: 0, y: 50_000 - 162 * wrap, z: 0 }, new Cesium.Cartesian2())
    expect(Math.abs(at().x - far.x)).toBeLessThan(1e-6)
    expect(Math.abs(at().y - far.y)).toBeLessThan(1e-6)
    expect(Math.abs(at().y - less.y)).toBeLessThan(1e-6)
    expect(at().x).toBeGreaterThanOrEqual(0)
    expect(at().x).toBeLessThan(wrap)
    expect(at().y).toBeGreaterThanOrEqual(0)
    expect(at().y).toBeLessThan(wrap)
  })

  it('greys the sheen at once in a rainy first weather and eases it with the cover', async () => {
    options = { ...OPTIONS, cloudCover: 0.1875 }
    const viewer = await viewerIn('light')
    handle(viewer).hold(1)
    const gapIn = (ms: number) => {
      nowMs += ms
      viewer.scene.preRender.raiseEvent()
      viewer.scene.frameState.frameNumber++
      return (uniform('u_sheenAway') as Cesium.Cartesian3).z - (uniform('u_fogAway') as Cesium.Cartesian3).z
    }
    expect(gapIn(0)).toBe(0)
    writeRain(null)
    settle(viewer)
    rampSplashes(viewer, DROP_THIN_OUT_S)
    const dry = gapIn(0)
    expect(Math.abs(dry)).toBeGreaterThan(0.005)
    options = { ...OPTIONS, cloudCover: 0.6875 }
    settle(viewer)
    expect(gapIn(0)).toBeCloseTo(dry, 9)
    expect(gapIn(WEATHER_STAGE_FOG_EASE_MS / 2)).toBeCloseTo(dry / 2, 9)
    expect(gapIn(WEATHER_STAGE_FOG_EASE_MS / 2)).toBeCloseTo(0, 9)
  })

  it('has no handle for a viewer it does not run for', () => {
    expect(() => handle(fakeViewer())).toThrow('no wet ground runs for this viewer')
  })
})
