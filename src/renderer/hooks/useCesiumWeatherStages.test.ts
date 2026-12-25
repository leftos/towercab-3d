import * as Cesium from 'cesium'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { WeatherStagesOptions } from '@/hooks/useCesiumWeatherStages'
import type { PrecipitationState } from '@/types'

/**
 * Drives `useCesiumWeatherStages` without a DOM: react's hooks are replaced by a minimal
 * renderer that keeps refs, state and effect deps by call order, runs effects after each
 * render, and re-renders while the effects leave state changed.
 */
const hookState = vi.hoisted(() => {
  interface Slot {
    deps?: unknown[]
    cleanup?: (() => void) | undefined
    ref?: { current: unknown }
    value?: unknown
    hasValue?: boolean
    set?: (next: unknown) => void
  }
  const slots: Slot[] = []
  let effects: Array<() => void> = []
  let layoutEffects: Array<() => void> = []
  let index = 0
  let dirty = false
  const depsChanged = (a: unknown[] | undefined, b: unknown[] | undefined) =>
    !a || !b || a.length !== b.length || a.some((value, i) => !Object.is(value, b[i]))
  const slot = (): Slot => {
    if (!slots[index]) slots[index] = {}
    return slots[index++]
  }
  const register = (target: Slot, fn: () => (() => void) | undefined, deps: unknown[] | undefined) => {
    if (!depsChanged(target.deps, deps)) return
    target.deps = deps
    const run = () => {
      target.cleanup?.()
      target.cleanup = fn() ?? undefined
    }
    return run
  }
  return {
    begin() {
      index = 0
      effects = []
      layoutEffects = []
    },
    clear() {
      dirty = false
    },
    isDirty: () => dirty,
    runLayoutEffects() {
      const queued = layoutEffects.splice(0)
      for (const run of queued) run()
    },
    runEffects() {
      const queued = effects.splice(0)
      for (const run of queued) run()
    },
    reset() {
      slots.length = 0
      index = 0
      effects = []
      layoutEffects = []
      dirty = false
    },
    unmount() {
      for (const target of slots) {
        target.cleanup?.()
        target.cleanup = undefined
      }
    },
    useRef<T>(initial: T): { current: T } {
      const target = slot()
      if (!target.ref) target.ref = { current: initial }
      return target.ref as { current: T }
    },
    useState<T>(initial: T | (() => T)): [T, (next: T | ((previous: T) => T)) => void] {
      const target = slot()
      if (!target.hasValue) {
        target.hasValue = true
        target.value = typeof initial === 'function' ? (initial as () => T)() : initial
      }
      if (!target.set) {
        target.set = (next: unknown) => {
          const value = typeof next === 'function' ? (next as (previous: unknown) => unknown)(target.value) : next
          if (Object.is(value, target.value)) return
          target.value = value
          dirty = true
        }
      }
      return [target.value as T, target.set as (next: T | ((previous: T) => T)) => void]
    },
    useEffect(fn: () => (() => void) | undefined, deps?: unknown[]) {
      const run = register(slot(), fn, deps)
      if (run) effects.push(run)
    },
    useLayoutEffect(fn: () => (() => void) | undefined, deps?: unknown[]) {
      const run = register(slot(), fn, deps)
      if (run) layoutEffects.push(run)
    },
  }
})

vi.mock('react', () => {
  const api = {
    useRef: <T>(initial: T) => hookState.useRef(initial),
    useState: <T>(initial: T | (() => T)) => hookState.useState(initial),
    useEffect: (fn: () => (() => void) | undefined, deps?: unknown[]) => hookState.useEffect(fn, deps),
    useLayoutEffect: (fn: () => (() => void) | undefined, deps?: unknown[]) => hookState.useLayoutEffect(fn, deps),
  }
  return { ...api, default: api }
})

const settings = vi.hoisted(() => ({
  weather: {
    showWeatherEffects: true,
    showClouds: true,
    showBabylonFog: true,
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

import { KNOTS_TO_MS, STATUTE_MILES_TO_METERS, WET_GROUND_LOOK } from '@/constants'
import { useCesiumWeatherStages, useDrawnFogSource, WEATHER_STAGE_NAME } from '@/hooks/useCesiumWeatherStages'
import { wetGroundHandle } from '@/hooks/useGroundWetness'
import { lightningHandle } from '@/hooks/useLightning'
import { drawnFog } from '@/utils/drawnFog'
import { getTowerPosition } from '@/utils/towerHeight'
import { stageFogDensity } from '@/utils/weatherStage'

function fakeViewer() {
  const stages = {
    list: [] as unknown[],
    add(stage: unknown) {
      this.list.push(stage)
      return stage
    },
    remove(stage: unknown) {
      const index = this.list.indexOf(stage)
      if (index >= 0) this.list.splice(index, 1)
    },
    get(index: number) {
      return this.list[index]
    },
    get length() {
      return this.list.length
    },
  }
  return {
    isDestroyed: () => false,
    terrainProvider: {},
    camera: {
      positionWC: Cesium.Cartesian3.fromDegrees(-122.2208, 37.7213, 60),
      heading: 0,
      frustum: { fovy: Math.PI / 4, aspectRatio: 1.5 },
    },
    scene: {
      postProcessStages: stages,
      preRender: new Cesium.Event(),
      terrainProviderChanged: new Cesium.Event(),
      logarithmicDepthBuffer: true,
      globe: { getHeight: () => undefined },
    },
  }
}

const OPTIONS: WeatherStagesOptions = {
  airportIcao: 'KOAK',
  refLat: 37.7213,
  refLon: -122.2208,
  airportElevationM: 9,
  followedCallsign: null,
  interpolatedAircraft: new Map(),
  viewMode: '3d',
  isInset: false,
  insetAreaShare: null,
}

let options = OPTIONS

type FakeViewer = ReturnType<typeof fakeViewer>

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

beforeEach(() => {
  hookState.unmount()
  hookState.reset()
  cesiumFakes.created.length = 0
  options = OPTIONS
  Object.assign(settings.weather, {
    stageQuality: 'high',
    showClouds: true,
    showBabylonFog: true,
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
    const viewer = fakeViewer()
    await renderSettled(viewer)
    expect(cloudTextures()).toEqual([0.5])

    settings.weather.stageQuality = 'low'
    await renderSettled(viewer)
    expect(cloudTextures()).toEqual([0.5, 0.25])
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
    Object.assign(settings.weather, { showClouds: false, showBabylonFog: false })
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
    Object.assign(settings.weather, { showLightning: false, showBabylonFog: true })
    settle(viewer)
    frame(viewer, 16)
    expect(weatherStage(viewer)?.enabled).toBe(false)
  })

  it('keeps the flash through a stage rebuilt for another quality preset', async () => {
    const viewer = await litViewer()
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

    settings.weather.showBabylonFog = false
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

  it('carries the fog tint and glow on both passes', async () => {
    weather.currentMetar = { icaoId: 'KOAK', visib: 2, skyObscured: false, obscuration: 'haze' }
    const viewer = fakeViewer()
    await renderSettled(viewer)
    frame(viewer, 6000)

    const cloudPass = cesiumFakes.created.find((created) => created.uniforms && 'u_layer0' in created.uniforms)
    const compositePass = cesiumFakes.created.find((created) => created.uniforms && 'cloudTexture' in created.uniforms)
    for (const stage of [cloudPass, compositePass]) {
      expect(stage).toBeDefined()
      const uniforms = stage?.uniforms
      if (!uniforms) throw new Error('stage has no uniforms')
      expect(uniforms.u_fogTint).toBeTypeOf('function')
      expect(uniforms.u_fogGlow).toBeTypeOf('function')
      const tint = uniforms.u_fogTint() as Cesium.Cartesian3
      expect([tint.x, tint.y, tint.z]).toEqual([0.7, 0.66, 0.58])
      expect(uniforms.u_fogGlow()).toBe(0.15)
    }
  })
})

describe('useDrawnFogSource', () => {
  it('releases the source on cleanup while the stage stays enabled', () => {
    const viewer = fakeViewer()
    const refs = {
      stage: { current: { enabled: true } },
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
    Object.assign(settings.weather, { showClouds: false, showBabylonFog: false })
    return () => vi.restoreAllMocks()
  })

  function writeRain(intensity: 'light' | 'heavy' | null): void {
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

  async function viewerIn(intensity: 'light' | 'heavy' | null): Promise<FakeViewer> {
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

  it('has no handle for a viewer it does not run for', () => {
    expect(() => handle(fakeViewer())).toThrow('no wet ground runs for this viewer')
  })
})
