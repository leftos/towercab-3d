import * as Cesium from 'cesium'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('react', async () => {
  const { reactFake } = await import('@/hooks/hookRenderer.testing')
  return { ...reactFake, default: reactFake }
})

const state = vi.hoisted(() => ({ current: {} as Record<string, unknown> }))
vi.mock('@/stores/measureStore', () => ({
  useMeasureStore: <T>(selector: (snapshot: Record<string, unknown>) => T): T => selector(state.current),
}))

const ground = vi.hoisted(() => ({ lines: [] as { scene: unknown; look: Record<string, unknown> }[] }))
vi.mock('@/utils/groundLine', () => ({
  addGroundLine: (scene: unknown, look: Record<string, unknown>) => {
    const line = { scene, look }
    ground.lines.push(line)
    return () => ground.lines.splice(ground.lines.indexOf(line), 1)
  },
}))

import MeasuringTool from '@/components/UI/MeasuringTool'
import { hookState } from '@/hooks/hookRenderer.testing'

const point = (lon: number) => ({
  cartesian: Cesium.Cartesian3.fromDegrees(lon, 39),
  cartographic: { latitude: 39, longitude: lon, height: 0 },
})
const [A, B, C] = [-104, -104.01, -104.02].map(point)
const measured = (id: string) => ({ id, point1: A, point2: B, distanceMeters: 860 })
const IDLE = { isActive: true, measurements: [], pendingPoint: null, previewPoint: null, previewDistance: null }

function fakeViewer() {
  const entities: Cesium.Entity.ConstructorOptions[] = []
  return {
    entities: {
      list: entities,
      add(entity: Cesium.Entity.ConstructorOptions) {
        entities.push(entity)
        return entity
      },
      remove: (entity: Cesium.Entity.ConstructorOptions) => entities.splice(entities.indexOf(entity), 1),
    },
    scene: { name: 'scene' },
    isDestroyed: () => false,
  }
}

function render(viewer: ReturnType<typeof fakeViewer>, changes: Record<string, unknown>): void {
  state.current = { ...IDLE, ...changes }
  hookState.begin()
  MeasuringTool({ cesiumViewer: viewer as unknown as Cesium.Viewer })
  hookState.runEffects()
}

const ids = (viewer: ReturnType<typeof fakeViewer>) => viewer.entities.list.map(({ id }) => id)

beforeEach(() => {
  hookState.reset()
  ground.lines.length = 0
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
})

describe('what the measuring tool draws on the globe', () => {
  it('draws a measured distance as a dashed ground line with its points and its label', () => {
    const viewer = fakeViewer()
    render(viewer, { measurements: [measured('a')] })
    const [{ scene, look }] = ground.lines
    expect(scene).toBe(viewer.scene)
    expect(look).toEqual({
      positions: [A.cartesian, B.cartesian],
      width: 3,
      color: Cesium.Color.CYAN,
      dashLength: 16,
    })
    expect(ids(viewer)).toEqual(['measure_a_p1', 'measure_a_p2', 'measure_a_label'])
    expect(viewer.entities.list.some(({ polyline }) => polyline)).toBe(false)
  })

  it('keeps a drawn distance when another comes, and takes away the one removed', () => {
    const viewer = fakeViewer()
    render(viewer, { measurements: [measured('a')] })
    const [first] = ground.lines
    render(viewer, { measurements: [measured('a'), measured('b')] })
    expect(ground.lines).toHaveLength(2)
    expect(ground.lines[0]).toBe(first)
    render(viewer, { measurements: [measured('b')] })
    expect(ground.lines).toHaveLength(1)
    expect(ground.lines[0]).not.toBe(first)
    expect(ids(viewer)).toEqual(['measure_b_p1', 'measure_b_p2', 'measure_b_label'])
  })

  it('draws the preview from the first point, follows the pointer, and goes with it', () => {
    const viewer = fakeViewer()
    render(viewer, { pendingPoint: A })
    expect(ids(viewer)).toEqual(['measure_pending_point'])
    expect(ground.lines).toEqual([])
    render(viewer, { pendingPoint: A, previewPoint: B, previewDistance: 860 })
    expect(ground.lines.map(({ look }) => look)).toEqual([
      {
        positions: [A.cartesian, B.cartesian],
        width: 2,
        color: Cesium.Color.YELLOW.withAlpha(0.7),
        dashLength: 12,
      },
    ])
    expect(ids(viewer)).toEqual(['measure_pending_point', 'measure_preview_label'])
    render(viewer, { pendingPoint: A, previewPoint: C, previewDistance: 1720 })
    expect(ground.lines.map(({ look }) => look.positions)).toEqual([[A.cartesian, C.cartesian]])
    render(viewer, {})
    expect([ground.lines, ids(viewer)]).toEqual([[], []])
  })

  it('takes everything away with the tool', () => {
    const viewer = fakeViewer()
    render(viewer, { measurements: [measured('a')], pendingPoint: A, previewPoint: B, previewDistance: 860 })
    hookState.unmount()
    expect([ground.lines, ids(viewer)]).toEqual([[], []])
  })
})
