import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  announceGroundChange,
  clearAllTerrainCaches,
  fineGroundHeight,
  hasFineTileIn,
  reloadGlobeTiles,
} from '@/utils/terrainCache'

interface FakeTile {
  level: number
  rectangle: Cesium.Rectangle
  data?: { renderedMesh?: unknown; vertexArray?: unknown }
}

/** A viewer whose frames the test draws: only the parts the terrain cache functions touch. */
function createViewer() {
  const state = { destroyed: false, groundHeight: undefined as number | undefined }
  const tiles: FakeTile[] = []
  const surface = {
    invalidateAllTiles: vi.fn(),
    forEachLoadedTile: (visit: (tile: FakeTile) => void) => {
      for (const tile of tiles) visit(tile)
    },
  }
  const globe = {
    tilesLoaded: true,
    terrainProvider: { name: 'terrain' },
    terrainProviderChanged: new Cesium.Event(),
    getHeight: vi.fn(() => state.groundHeight),
    _surface: surface,
  }
  const scene = { globe, postRender: new Cesium.Event(), requestRender: vi.fn() }
  const fake = { scene, isDestroyed: () => state.destroyed }
  return { viewer: fake as unknown as Cesium.Viewer, state, tiles, surface, globe, scene }
}

/** Starts a reload and tells whether it has resolved. */
function startReload(viewer: Cesium.Viewer) {
  const reload = { resolved: false }
  void reloadGlobeTiles(viewer).then(() => {
    reload.resolved = true
  })
  return reload
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('announceGroundChange', () => {
  it('raises terrainProviderChanged once with the current provider', () => {
    const { viewer, globe } = createViewer()
    const heard = vi.fn()
    globe.terrainProviderChanged.addEventListener(heard)

    announceGroundChange(viewer)

    expect(heard).toHaveBeenCalledTimes(1)
    expect(heard).toHaveBeenCalledWith(globe.terrainProvider)
  })

  it('does nothing on a destroyed viewer', () => {
    const { viewer, globe, state } = createViewer()
    const heard = vi.fn()
    globe.terrainProviderChanged.addEventListener(heard)
    state.destroyed = true

    announceGroundChange(viewer)

    expect(heard).not.toHaveBeenCalled()
  })
})

describe('reloadGlobeTiles', () => {
  it('invalidates the tiles, asks for a frame and keeps the terrain provider', () => {
    const { viewer, surface, scene, globe } = createViewer()
    const provider = globe.terrainProvider

    startReload(viewer)

    expect(surface.invalidateAllTiles).toHaveBeenCalledTimes(1)
    expect(scene.requestRender).toHaveBeenCalledTimes(1)
    expect(globe.terrainProvider).toBe(provider)
  })

  it('does not trust tilesLoaded before a frame has been drawn', async () => {
    const { viewer, scene } = createViewer()
    const reload = startReload(viewer)

    await vi.advanceTimersByTimeAsync(1000)
    expect(reload.resolved).toBe(false)

    scene.postRender.raiseEvent()
    await vi.advanceTimersByTimeAsync(100)
    expect(reload.resolved).toBe(true)
    expect(scene.postRender.numberOfListeners).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('waits for the tiles to load after the frame', async () => {
    const { viewer, scene, globe } = createViewer()
    const reload = startReload(viewer)
    globe.tilesLoaded = false
    scene.postRender.raiseEvent()

    await vi.advanceTimersByTimeAsync(500)
    expect(reload.resolved).toBe(false)

    globe.tilesLoaded = true
    await vi.advanceTimersByTimeAsync(100)
    expect(reload.resolved).toBe(true)
  })

  it.each([
    { name: 'no frame is drawn', drawFrame: false },
    { name: 'the tiles never finish loading', drawFrame: true },
  ])('resolves 2 s after the call when $name', async ({ drawFrame }) => {
    const { viewer, scene, globe } = createViewer()
    globe.tilesLoaded = false
    const reload = startReload(viewer)
    if (drawFrame) scene.postRender.raiseEvent()

    await vi.advanceTimersByTimeAsync(1999)
    expect(reload.resolved).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    expect(reload.resolved).toBe(true)
    expect(scene.postRender.numberOfListeners).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('resolves at once on a destroyed viewer, touching nothing', async () => {
    const { viewer, state, surface, scene } = createViewer()
    state.destroyed = true
    const reload = startReload(viewer)

    await vi.advanceTimersByTimeAsync(0)

    expect(reload.resolved).toBe(true)
    expect(surface.invalidateAllTiles).not.toHaveBeenCalled()
    expect(scene.requestRender).not.toHaveBeenCalled()
  })

  it('resolves at the next check when the viewer is destroyed meanwhile', async () => {
    const { viewer, state, scene } = createViewer()
    const reload = startReload(viewer)
    state.destroyed = true

    await vi.advanceTimersByTimeAsync(100)

    expect(reload.resolved).toBe(true)
    expect(scene.postRender.numberOfListeners).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('hasFineTileIn', () => {
  const airport = Cesium.Rectangle.fromDegrees(-118.43, 33.93, -118.38, 33.95)
  const over = Cesium.Rectangle.fromDegrees(-118.5, 33.9, -118.4, 34)
  const away = Cesium.Rectangle.fromDegrees(-100, 40, -99.9, 40.1)

  it.each([
    { name: 'a level 11 tile over the bounds', level: 11, rectangle: over, expected: true },
    { name: 'a level 10 tile over the bounds', level: 10, rectangle: over, expected: false },
    { name: 'a level 14 tile far away', level: 14, rectangle: away, expected: false },
  ])('is $expected for $name when level 11 is fine enough', ({ level, rectangle, expected }) => {
    const { viewer, tiles } = createViewer()
    tiles.push({ level, rectangle })
    expect(hasFineTileIn(viewer, airport, 11)).toBe(expected)
  })

  it('takes the level that is fine enough from its caller', () => {
    const { viewer, tiles } = createViewer()
    tiles.push({ level: 6, rectangle: over })
    expect([6, 7].map((level) => hasFineTileIn(viewer, airport, level))).toEqual([true, false])
  })

  it('is false for a globe without tiles', () => {
    expect(hasFineTileIn(createViewer().viewer, airport, 0)).toBe(false)
  })
})

describe('fineGroundHeight', () => {
  const point = Cesium.Cartographic.fromDegrees(-118.4, 33.94)
  const covering = Cesium.Rectangle.fromDegrees(-118.5, 33.9, -118.3, 34)
  const away = Cesium.Rectangle.fromDegrees(-100, 40, -99.9, 40.1)
  const mesh = { renderedMesh: {}, vertexArray: {} }

  function heightWith(tiles: FakeTile[], groundHeight: number | undefined): number | undefined {
    const { viewer, tiles: loaded, state } = createViewer()
    loaded.push(...tiles)
    state.groundHeight = groundHeight
    return fineGroundHeight(viewer, point)
  }

  it.each([
    { name: 'no loaded tiles', tiles: [] as FakeTile[], groundHeight: 44, expected: undefined },
    {
      name: 'a level 5 tile with a mesh',
      tiles: [{ level: 5, rectangle: covering, data: mesh }],
      groundHeight: 44,
      expected: undefined,
    },
    {
      name: 'a level 11 tile with a mesh',
      tiles: [{ level: 11, rectangle: covering, data: mesh }],
      groundHeight: 44,
      expected: 44,
    },
    {
      name: 'a level 16 tile with a mesh',
      tiles: [{ level: 16, rectangle: covering, data: mesh }],
      groundHeight: 44,
      expected: 44,
    },
    {
      name: 'a level 16 tile without a renderedMesh',
      tiles: [{ level: 16, rectangle: covering, data: {} }],
      groundHeight: 44,
      expected: undefined,
    },
    {
      name: 'a level 16 tile without data',
      tiles: [{ level: 16, rectangle: covering }],
      groundHeight: 44,
      expected: undefined,
    },
    {
      name: 'a level 16 tile with a mesh that does not contain the position',
      tiles: [{ level: 16, rectangle: away, data: mesh }],
      groundHeight: 44,
      expected: undefined,
    },
    {
      name: 'level 5 and level 16 tiles, both with a mesh',
      tiles: [
        { level: 5, rectangle: covering, data: mesh },
        { level: 16, rectangle: covering, data: mesh },
      ],
      groundHeight: 44,
      expected: 44,
    },
    {
      name: 'a level 16 tile with a mesh, when the globe has no height',
      tiles: [{ level: 16, rectangle: covering, data: mesh }],
      groundHeight: undefined,
      expected: undefined,
    },
    {
      name: 'a fill tile at level 13 over a real level 12 tile',
      tiles: [
        { level: 12, rectangle: covering, data: mesh },
        { level: 13, rectangle: covering, data: { renderedMesh: {} } },
      ],
      groundHeight: 44,
      expected: undefined,
    },
    {
      name: 'a real level 13 tile over a coarse level 5 tile',
      tiles: [
        { level: 5, rectangle: covering, data: { renderedMesh: {}, vertexArray: {} } },
        { level: 13, rectangle: covering, data: mesh },
      ],
      groundHeight: 44,
      expected: 44,
    },
    {
      name: 'a real level 12 tile alone',
      tiles: [{ level: 12, rectangle: covering, data: mesh }],
      groundHeight: 44,
      expected: 44,
    },
  ])('is $expected for $name', ({ tiles, groundHeight, expected }) => {
    expect(heightWith(tiles, groundHeight)).toBe(expected)
  })
})

describe('clearAllTerrainCaches', () => {
  it('reloads the globe and deletes the terrain caches on disk', async () => {
    const deleted: string[] = []
    const caches = {
      keys: async () => ['cesium-tiles', 'fonts'],
      delete: async (name: string) => deleted.push(name),
      open: async () => ({ keys: async () => [] }),
    }
    vi.stubGlobal('window', { caches })
    vi.stubGlobal('caches', caches)
    vi.spyOn(console, 'log').mockImplementation(() => {})
    const { viewer, surface, scene } = createViewer()

    const cleared = clearAllTerrainCaches(viewer)
    scene.postRender.raiseEvent()
    await vi.advanceTimersByTimeAsync(100)
    await cleared

    expect(surface.invalidateAllTiles).toHaveBeenCalledTimes(1)
    expect(deleted).toEqual(['cesium-tiles'])
  })
})

describe("Cesium's globe surface", () => {
  it('still has the private functions the terrain cache calls', () => {
    const globe = new Cesium.Globe()
    const surface = (globe as unknown as { _surface: Record<string, unknown> })._surface
    expect(surface.invalidateAllTiles).toBeTypeOf('function')
    expect(surface.forEachLoadedTile).toBeTypeOf('function')
  })
})
