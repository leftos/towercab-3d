import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useWaterShapes } from '@/hooks/useWaterShapes'
import { COARSEST_PAINTED_LEVEL } from '@/terrain/paintedWaterProvider'
import type { WaterShape } from '@/utils/waterShapes'

/** The hook's one effect, as React keeps it between renders */
const effect = vi.hoisted(() => ({
  deps: undefined as readonly unknown[] | undefined,
  cleanup: undefined as (() => void) | undefined,
}))

vi.mock('react', () => ({
  useEffect: (run: () => (() => void) | undefined, deps: readonly unknown[]) => {
    if (effect.deps?.every((value, i) => Object.is(value, deps[i]))) return
    effect.cleanup?.()
    effect.deps = deps
    effect.cleanup = run()
  },
}))

const LEVEL = 12
const tilingScheme = new Cesium.GeographicTilingScheme()

/** A lake of a tenth of a degree round a place */
function lakeAt(lon: number, lat: number): WaterShape {
  const [minX, minY, maxX, maxY] = [lon - 0.05, lat - 0.05, lon + 0.05, lat + 0.05]
  return { minX, minY, maxX, maxY, rings: [Float64Array.of(minX, minY, maxX, minY, maxX, maxY, minX, maxY)] }
}
const MINNEAPOLIS = { lon: -93.3, lat: 44.9 }
const SEATTLE = { lon: -122.3, lat: 47.4 }
const MINNEAPOLIS_SHAPES = [lakeAt(-93.3, 44.9)]
const SEATTLE_SHAPES = [lakeAt(-122.3, 47.4)]
type Place = typeof MINNEAPOLIS

/** A provider whose every tile is all land */
function createProvider(): Cesium.CesiumTerrainProvider {
  return Object.assign(Object.create(Cesium.CesiumTerrainProvider.prototype), {
    _tilingScheme: tilingScheme,
    requestTileGeometry: () => Promise.resolve({ waterMask: new Uint8Array([0]) }),
  }) as Cesium.CesiumTerrainProvider
}

/** Whether the provider's tile over a place comes with a lake in it */
async function isPainted(provider: Cesium.CesiumTerrainProvider, { lon, lat }: Place): Promise<boolean> {
  const { x, y } = tilingScheme.positionToTileXY(Cesium.Cartographic.fromDegrees(lon, lat), LEVEL)
  const tile = await provider.requestTileGeometry(x, y, LEVEL)
  const mask: unknown = tile?.waterMask
  if (!(mask instanceof Uint8Array)) throw new Error('the tile came without a mask')
  return mask.length > 1
}

function createViewer(provider?: Cesium.TerrainProvider) {
  const state = { isDestroyed: false, provider }
  const tiles: Array<{ level: number; rectangle: Cesium.Rectangle }> = []
  const invalidateAllTiles = vi.fn()
  const terrainProviderChanged = new Cesium.Event()
  const globe = {
    tilesLoaded: true,
    terrainProviderChanged,
    _surface: {
      invalidateAllTiles,
      forEachLoadedTile: (visit: (tile: (typeof tiles)[number]) => void) => {
        for (const tile of tiles) visit(tile)
      },
    },
  }
  const fake = {
    isDestroyed: () => state.isDestroyed,
    get scene() {
      if (state.isDestroyed) throw new Error('the viewer is destroyed')
      return { globe, postRender: new Cesium.Event(), requestRender: () => {} }
    },
    get terrainProvider() {
      return state.provider
    },
  }
  return {
    viewer: fake as unknown as Cesium.Viewer,
    state,
    invalidateAllTiles,
    terrainProviderChanged,
    load({ lon, lat }: Place, level = LEVEL) {
      tiles.push({ level, rectangle: Cesium.Rectangle.fromDegrees(lon - 0.01, lat - 0.01, lon + 0.01, lat + 0.01) })
    },
    setProvider(next: Cesium.TerrainProvider) {
      state.provider = next
      terrainProviderChanged.raiseEvent(next)
    },
  }
}

function render(viewer: Cesium.Viewer | null, shapes: WaterShape[] | null) {
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useWaterShapes(viewer, shapes)
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  effect.cleanup?.()
  Object.assign(effect, { deps: undefined, cleanup: undefined })
  vi.useRealTimers()
})

describe('useWaterShapes', () => {
  it('leaves the provider and the tiles alone without shapes', () => {
    const provider = createProvider()
    const { requestTileGeometry } = provider
    const view = createViewer(provider)
    view.load(MINNEAPOLIS)
    render(view.viewer, null)
    render(view.viewer, [])
    expect(provider.requestTileGeometry).toBe(requestTileGeometry)
    expect(view.invalidateAllTiles).not.toHaveBeenCalled()
  })

  it('has the shapes painted, and the tiles loaded again that came before them', async () => {
    const provider = createProvider()
    const view = createViewer(provider)
    view.load(MINNEAPOLIS)
    render(view.viewer, MINNEAPOLIS_SHAPES)
    expect(await isPainted(provider, MINNEAPOLIS)).toBe(true)
    expect(view.invalidateAllTiles).toHaveBeenCalledTimes(1)
  })

  it.each([
    { name: 'lies elsewhere', place: SEATTLE, level: LEVEL, reloads: 0 },
    { name: 'is too coarse to be painted', place: MINNEAPOLIS, level: COARSEST_PAINTED_LEVEL - 1, reloads: 0 },
    { name: 'is just fine enough', place: MINNEAPOLIS, level: COARSEST_PAINTED_LEVEL, reloads: 1 },
  ])('loads the tiles again $reloads times when the one there is $name', ({ place, level, reloads }) => {
    const view = createViewer(createProvider())
    view.load(place, level)
    render(view.viewer, MINNEAPOLIS_SHAPES)
    expect(view.invalidateAllTiles).toHaveBeenCalledTimes(reloads)
  })

  it('changes to the shapes of another airport, and loads the tiles painted for the last one again', async () => {
    const provider = createProvider()
    const view = createViewer(provider)
    render(view.viewer, MINNEAPOLIS_SHAPES)
    view.load(MINNEAPOLIS)
    render(view.viewer, SEATTLE_SHAPES)
    expect(await isPainted(provider, MINNEAPOLIS)).toBe(false)
    expect(await isPainted(provider, SEATTLE)).toBe(true)
    expect(view.invalidateAllTiles).toHaveBeenCalledTimes(1)
  })

  it.each([
    { name: 'again when one was painted', place: MINNEAPOLIS, reloads: 1 },
    { name: 'no more when none was', place: SEATTLE, reloads: 0 },
  ])('forgets the shapes on null, and loads the tiles $name', async ({ place, reloads }) => {
    const provider = createProvider()
    const view = createViewer(provider)
    render(view.viewer, MINNEAPOLIS_SHAPES)
    view.load(place)
    render(view.viewer, null)
    expect(await isPainted(provider, MINNEAPOLIS)).toBe(false)
    expect(view.invalidateAllTiles).toHaveBeenCalledTimes(reloads)
  })

  it('follows the terrain that arrives after the shapes, and the one that replaces it', async () => {
    const [first, second] = [createProvider(), createProvider()]
    const view = createViewer(new Cesium.EllipsoidTerrainProvider())
    render(view.viewer, MINNEAPOLIS_SHAPES)
    view.setProvider(first)
    expect(await isPainted(first, MINNEAPOLIS)).toBe(true)
    view.setProvider(second)
    expect(await isPainted(first, MINNEAPOLIS)).toBe(false)
    expect(await isPainted(second, MINNEAPOLIS)).toBe(true)
  })

  it('does nothing when the ground changes under the same provider', () => {
    const provider = createProvider()
    const view = createViewer(provider)
    render(view.viewer, MINNEAPOLIS_SHAPES)
    view.load(MINNEAPOLIS)
    view.setProvider(provider)
    expect(view.invalidateAllTiles).not.toHaveBeenCalled()
  })

  it('leaves a viewer alone that was destroyed meanwhile', () => {
    const view = createViewer(createProvider())
    render(view.viewer, MINNEAPOLIS_SHAPES)
    view.load(MINNEAPOLIS)
    view.state.isDestroyed = true
    render(view.viewer, SEATTLE_SHAPES)
    render(view.viewer, null)
    expect(view.invalidateAllTiles).not.toHaveBeenCalled()
    expect(view.terrainProviderChanged.numberOfListeners).toBe(0)
  })
})
