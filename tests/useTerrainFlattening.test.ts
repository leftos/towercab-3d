import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useTerrainFlattening } from '@/hooks/useTerrainFlattening'
import { getFlatteningTerrainProvider, getHeightAndSlopeFromPolygons } from '@/terrain/FlatteningTerrainProvider'
import type { Runway } from '@/types/airport'
import type { FlatteningPolygon } from '@/types/terrain'
import { hookRenderer } from './setup/hookRenderer'

vi.mock('react', async () => {
  const { hookRenderer: renderer, hooks } = await import('./setup/hookRenderer')
  const useState = <T>(initial: T): [T, (next: T | ((previous: T) => T)) => void] => {
    const state = hooks.useRef(initial)
    const setState = (next: T | ((previous: T) => T)) => {
      const value = typeof next === 'function' ? (next as (previous: T) => T)(state.current) : next
      if (Object.is(value, state.current)) return
      state.current = value
      renderer.externalStoreChanged()
    }
    return [state.current, setState]
  }
  const api = { ...hooks, useState }
  return { ...api, default: api }
})

const stores = vi.hoisted(() => ({
  viewport: { refreshCamera: vi.fn() },
  settings: { memory: { inMemoryTileCacheSize: 500 } },
}))
vi.mock('@/stores/viewportStore', () => ({
  useViewportStore: (selector: (state: typeof stores.viewport) => unknown) => selector(stores.viewport),
}))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (selector: (state: typeof stores.settings) => unknown) => selector(stores.settings),
}))

/** The surface data: whether it is loaded, whether it covers the airport, and the end of its load. */
const surfaces = vi.hoisted(() => ({ loaded: true, hasData: true, finishLoad: () => {} }))
vi.mock('@/services/AirportSurfacesService', () => ({
  airportSurfacesService: {
    isLoaded: () => surfaces.loaded,
    hasAirportData: () => surfaces.loaded && surfaces.hasData,
    load: () =>
      new Promise<void>((resolve) => {
        surfaces.finishLoad = () => {
          surfaces.loaded = true
          resolve()
        }
      }),
  },
}))

const generate = vi.hoisted(() => vi.fn())
vi.mock('@/services/AirportPolygonService', () => ({ airportPolygonService: { generateRunwayPolygons: generate } }))

const AIRPORTS: Record<string, [lon: number, lat: number]> = { KLAX: [-118.4, 33.94], KJFK: [-73.78, 40.64] }
const SURFACE_HEIGHT = 100

/** One square on the airport: 1 m per runway, and 100 m more once the surface data is loaded. */
function polygonsFor(icao: string, runways: Runway[]) {
  const at = AIRPORTS[icao]
  if (!at) return { icao, polygons: [], bounds: [0, 0, 0, 0] }
  const bounds = [at[0] - 0.02, at[1] - 0.02, at[0] + 0.02, at[1] + 0.02]
  const [west, south, east, north] = bounds
  const polygon: FlatteningPolygon = {
    id: icao,
    vertices: [
      [west, south],
      [east, south],
      [east, north],
      [west, north],
      [west, south],
    ],
    elevation: runways.length + (surfaces.loaded ? SURFACE_HEIGHT : 0),
    blendDistance: 50,
    source: 'apron',
  }
  return { icao, polygons: [polygon], bounds }
}

function createProvider(): Cesium.CesiumTerrainProvider {
  return Object.assign(Object.create(Cesium.CesiumTerrainProvider.prototype), {
    _tilingScheme: new Cesium.GeographicTilingScheme(),
    requestTileGeometry: () => undefined,
  }) as Cesium.CesiumTerrainProvider
}

/** The height the provider's polygons give an airport's ground, or null outside all of them. */
function heightAt(provider: Cesium.TerrainProvider | undefined, icao = 'KLAX'): number | null {
  const [lon, lat] = AIRPORTS[icao]
  return provider ? (getHeightAndSlopeFromPolygons(provider, lon, lat, 0)?.height ?? null) : null
}

/** A viewer with Cesium's own rule for terrainProviderChanged; `announced` is KLAX's height at each raise. */
function createViewer(initial?: Cesium.TerrainProvider) {
  const state = { destroyed: false, provider: initial }
  const tiles: Array<{ level: number; rectangle: Cesium.Rectangle }> = []
  const invalidateAllTiles = vi.fn()
  const terrainProviderChanged = new Cesium.Event()
  const announced: Array<number | null> = []
  terrainProviderChanged.addEventListener(() => announced.push(heightAt(state.provider)))
  const postRender = new Cesium.Event()
  const globe = {
    tilesLoaded: true,
    terrainProviderChanged,
    get terrainProvider() {
      return state.provider
    },
    _surface: {
      invalidateAllTiles,
      forEachLoadedTile: (visit: (tile: (typeof tiles)[number]) => void) => {
        for (const tile of tiles) visit(tile)
      },
    },
  }
  const fake = {
    scene: { globe, postRender, requestRender: () => {} },
    get terrainProvider() {
      return state.provider
    },
    isDestroyed: () => state.destroyed,
  }
  return {
    viewer: fake as unknown as Cesium.Viewer,
    state,
    announced,
    invalidateAllTiles,
    terrainProviderChanged,
    addTile(level: number, icao = 'KLAX', rectangle?: Cesium.Rectangle) {
      const [lon, lat] = AIRPORTS[icao]
      const area = rectangle ?? Cesium.Rectangle.fromDegrees(lon - 0.1, lat - 0.1, lon + 0.1, lat + 0.1)
      tiles.push({ level, rectangle: area })
    },
    setProvider(provider: Cesium.TerrainProvider) {
      state.provider = provider
      terrainProviderChanged.raiseEvent(provider)
    },
    /** Draws a frame and lets the pending reload see its tiles loaded. */
    async finishReload() {
      postRender.raiseEvent()
      await vi.advanceTimersByTimeAsync(100)
    },
  }
}
type FakeViewer = ReturnType<typeof createViewer>

const RUNWAYS = [{}, {}] as Runway[]
const props = {
  viewers: [] as FakeViewer[],
  currentAirportIcao: null as string | null,
  runways: RUNWAYS,
  enabled: true,
  blendDistance: 50,
}
let mounted = false
let rendering = false
let renderAgain = false

/** Renders every viewport's hook until no state changes any more, as React would. */
function render(change: Partial<typeof props> = {}) {
  Object.assign(props, change)
  renderAgain = true
  if (!mounted || rendering) return
  rendering = true
  while (renderAgain) {
    renderAgain = false
    hookRenderer.begin()
    for (const { viewer } of props.viewers) useTerrainFlattening({ ...props, viewer })
    for (const run of hookRenderer.pending.splice(0)) run()
  }
  rendering = false
}

function mount(viewers: FakeViewer[], change: Partial<typeof props> = {}) {
  mounted = true
  render({ viewers, ...change })
}

function unmount() {
  mounted = false
  hookRenderer.unmount()
}

/** Unmounts the last viewport's hook alone. */
function unmountLast() {
  const next = vi.spyOn(hookRenderer, 'next')
  render()
  const slots = next.mock.results.map((result) => result.value as ReturnType<typeof hookRenderer.next>)
  next.mockRestore()
  for (const slot of slots.slice(slots.length - slots.length / props.viewers.length)) {
    slot.cleanup?.()
    slot.cleanup = undefined
  }
  props.viewers = props.viewers.slice(0, -1)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'log').mockImplementation(() => {})
  generate.mockReset().mockImplementation(polygonsFor)
  stores.viewport.refreshCamera.mockReset()
  Object.assign(surfaces, { loaded: true, hasData: true })
  Object.assign(props, { viewers: [], currentAirportIcao: null, runways: RUNWAYS, enabled: true, blendDistance: 50 })
  hookRenderer.setRender(() => render())
})

afterEach(() => {
  unmount()
  hookRenderer.reset()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('an airport on terrain that is there', () => {
  it('sets the polygons and announces once, without a reload, when the globe holds no fine tile there', () => {
    const view = createViewer(createProvider())
    mount([view])
    expect(view.announced).toEqual([])

    render({ currentAirportIcao: 'KLAX' })

    expect(view.announced).toEqual([102])
    expect(view.invalidateAllTiles).not.toHaveBeenCalled()
  })

  it('reloads, then refreshes the camera, when the globe holds a level 11 tile over the airport', async () => {
    const view = createViewer(createProvider())
    view.addTile(11)
    mount([view])

    render({ currentAirportIcao: 'KLAX' })
    expect(view.invalidateAllTiles).toHaveBeenCalledTimes(1)
    expect(view.announced).toEqual([102])
    expect(stores.viewport.refreshCamera).not.toHaveBeenCalled()

    await view.finishReload()
    expect(stores.viewport.refreshCamera).toHaveBeenCalledTimes(1)
    expect(view.announced).toEqual([102])
  })

  it('does not reload for a level 10 tile there or a level 14 tile far away', () => {
    const view = createViewer(createProvider())
    view.addTile(10)
    view.addTile(14, 'KJFK')
    mount([view], { currentAirportIcao: 'KLAX' })

    expect(view.announced).toEqual([102])
    expect(view.invalidateAllTiles).not.toHaveBeenCalled()
  })

  it('reloads for a level 14 tile wholly outside the bounds but within the blend strip', () => {
    const view = createViewer(createProvider())
    const [lon, lat] = AIRPORTS.KLAX
    const gapRadians = 90 / Cesium.Ellipsoid.WGS84.maximumRadius
    const west = Cesium.Math.toRadians(lon + 0.02) + gapRadians / Math.cos(Cesium.Math.toRadians(lat))
    const tileDegrees = 180 / 2 ** 14
    const south = Cesium.Math.toRadians(lat - tileDegrees / 2)
    const justOutside = new Cesium.Rectangle(
      west,
      south,
      west + Cesium.Math.toRadians(tileDegrees),
      south + Cesium.Math.toRadians(tileDegrees),
    )
    view.addTile(14, 'KLAX', justOutside)
    mount([view], { currentAirportIcao: 'KLAX' })

    expect(view.announced).toEqual([102])
    expect(view.invalidateAllTiles).toHaveBeenCalledTimes(1)
  })
})

describe('a terrain provider that comes later', () => {
  it('is flattened when it arrives after the airport, without a warning before', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const view = createViewer()
    view.addTile(11)
    mount([view], { currentAirportIcao: 'KLAX' })
    expect(view.announced).toEqual([])

    view.setProvider(createProvider())

    // The arrival itself, on raw ground, then the one announcement
    expect(view.announced).toEqual([null, 102])
    expect(view.invalidateAllTiles).toHaveBeenCalledTimes(1)
    expect(warn).not.toHaveBeenCalled()
  })

  it('is flattened when it replaces another real one', () => {
    const view = createViewer(createProvider())
    mount([view], { currentAirportIcao: 'KLAX' })
    view.announced.length = 0

    view.setProvider(createProvider())

    expect(view.announced).toEqual([null, 102])
    expect(view.invalidateAllTiles).not.toHaveBeenCalled()
  })

  it('gets the tile cache size read before it came', () => {
    const provider = createProvider()
    const setTileCacheSize = vi.spyOn(getFlatteningTerrainProvider(provider), 'setTileCacheSize')
    const view = createViewer()
    mount([view])

    view.setProvider(provider)

    expect(setTileCacheSize).toHaveBeenLastCalledWith(500)
  })
})

describe('data that comes late', () => {
  it('sets the polygons again when the runways come', () => {
    const view = createViewer(createProvider())
    mount([view], { currentAirportIcao: 'KLAX', runways: [] })
    expect(view.announced).toEqual([100])
    view.addTile(11)

    render({ runways: RUNWAYS })

    expect(view.announced).toEqual([100, 102])
    expect(view.invalidateAllTiles).toHaveBeenCalledTimes(1)
  })

  it('sets the polygons again when the surface data has loaded', async () => {
    surfaces.loaded = false
    const view = createViewer(createProvider())
    mount([view], { currentAirportIcao: 'KLAX' })
    expect(view.announced).toEqual([2])
    view.addTile(11)

    surfaces.finishLoad()
    await vi.advanceTimersByTimeAsync(0)

    expect(view.announced).toEqual([2, 102])
    expect(view.invalidateAllTiles).toHaveBeenCalledTimes(1)
  })
})

describe('a change that leaves the ground alone', () => {
  it.each([
    { name: 'with surface data', hasData: true },
    { name: 'without surface data', hasData: false },
  ])('keeps the polygons when the blend distance changes at an airport $name', ({ hasData }) => {
    surfaces.hasData = hasData
    const view = createViewer(createProvider())
    view.addTile(11)
    mount([view], { currentAirportIcao: 'KLAX' })
    view.invalidateAllTiles.mockClear()

    render({ blendDistance: 80 })

    expect(generate).toHaveBeenCalledTimes(1)
    expect(view.announced).toEqual([102])
    expect(view.invalidateAllTiles).not.toHaveBeenCalled()
  })

  it('does not answer an announcement by somebody else', () => {
    const view = createViewer(createProvider())
    view.addTile(11)
    mount([view], { currentAirportIcao: 'KLAX' })
    view.invalidateAllTiles.mockClear()

    view.terrainProviderChanged.raiseEvent(view.state.provider)

    expect(generate).toHaveBeenCalledTimes(1)
    expect(view.announced).toEqual([102, 102])
    expect(view.invalidateAllTiles).not.toHaveBeenCalled()
  })
})

describe('clearing', () => {
  it('clears and reloads when flattening is switched off, and sets again when it is switched on', async () => {
    const view = createViewer(createProvider())
    mount([view], { currentAirportIcao: 'KLAX' })

    render({ enabled: false })
    expect(view.announced).toEqual([102, null])
    expect(view.invalidateAllTiles).toHaveBeenCalledTimes(1)
    await view.finishReload()
    expect(stores.viewport.refreshCamera).toHaveBeenCalledTimes(1)

    render({ enabled: true })
    expect(view.announced).toEqual([102, null, 102])
    expect(view.invalidateAllTiles).toHaveBeenCalledTimes(1)
  })

  it('clears and reloads when there is no airport any more', () => {
    const view = createViewer(createProvider())
    mount([view], { currentAirportIcao: 'KLAX' })

    render({ currentAirportIcao: null })

    expect(view.announced).toEqual([102, null])
    expect(view.invalidateAllTiles).toHaveBeenCalledTimes(1)
  })

  it('clears without a reload for an airport without polygons, and announces only the first time', () => {
    const view = createViewer(createProvider())
    view.addTile(11)
    mount([view], { currentAirportIcao: 'KLAX' })
    view.invalidateAllTiles.mockClear()

    render({ currentAirportIcao: 'NONE' })
    expect(view.announced).toEqual([102, null])
    render({ currentAirportIcao: 'BARE' })
    expect(view.announced).toEqual([102, null])
    expect(view.invalidateAllTiles).not.toHaveBeenCalled()
  })
})

describe('several viewers', () => {
  it('flattens each on its own provider, and one that unmounts leaves the other', () => {
    const main = createViewer(createProvider())
    const inset = createViewer(createProvider())
    mount([main, inset], { currentAirportIcao: 'KLAX' })
    expect(main.announced).toEqual([102])
    expect(inset.announced).toEqual([102])

    unmountLast()

    expect(heightAt(inset.state.provider)).toBeNull()
    expect(heightAt(main.state.provider)).toBe(102)
    expect(main.announced).toEqual([102])
  })
})

describe('the end', () => {
  it.each([
    { name: 'the hook is unmounted', destroy: false },
    { name: 'the viewer is destroyed', destroy: true },
  ])('clears the polygons and leaves the camera alone when $name during a reload', async ({ destroy }) => {
    const view = createViewer(createProvider())
    view.addTile(11)
    mount([view], { currentAirportIcao: 'KLAX' })
    expect(view.invalidateAllTiles).toHaveBeenCalledTimes(1)

    if (destroy) {
      view.state.destroyed = true
      await vi.advanceTimersByTimeAsync(2000)
      expect(stores.viewport.refreshCamera).not.toHaveBeenCalled()
    }
    unmount()
    await view.finishReload()
    await vi.advanceTimersByTimeAsync(2000)

    expect(heightAt(view.state.provider)).toBeNull()
    expect(view.announced).toEqual([102])
    expect(view.terrainProviderChanged.numberOfListeners).toBe(1)
    expect(stores.viewport.refreshCamera).not.toHaveBeenCalled()
  })
})
