import type * as CesiumTypes from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Runway } from '@/types/airport'
import type { AptDatAirport } from '@/types/airportSurfaces'
import type { MaskAnswer, MaskRequest } from '@/utils/pavementMask'

vi.mock('react', async () => {
  const { reactFake } = await import('@/hooks/hookRenderer.testing')
  return { ...reactFake, default: reactFake }
})

const { made, FakeWorker, FakeTexture } = vi.hoisted(() => {
  class FakeWorker {
    terminated = 0
    request: MaskRequest | null = null
    onmessage: ((event: { data: MaskAnswer }) => void) | null = null
    onerror: ((event: { message: string }) => void) | null = null
    constructor() {
      made.workers.push(this)
    }
    postMessage(request: MaskRequest) {
      this.request = request
    }
    terminate() {
      this.terminated++
    }
    /** Answers with a mask of a few cells */
    answer() {
      const mask = { minX: -80, minY: -90, sizeM: 6, cells: 4, texels: new Uint16Array(32) }
      this.onmessage?.({ data: { mask, workerMs: 7 } })
    }
  }
  class FakeTexture {
    destroyed = 0
    constructor() {
      if (made.textureFails) throw new Error('no memory')
      made.textures.push(this)
    }
    destroy() {
      this.destroyed++
    }
  }
  const made = { workers: [] as FakeWorker[], textures: [] as FakeTexture[], textureFails: false }
  return { made, FakeWorker, FakeTexture }
})
vi.mock('@/utils/pavementMask.worker?worker', () => ({ default: FakeWorker }))
vi.mock('cesium', async (importOriginal) => ({
  ...(await importOriginal<typeof import('cesium')>()),
  Texture: FakeTexture,
  Sampler: class {},
}))

const data = vi.hoisted(() => ({
  runways: {} as Record<string, unknown[]>,
  surfaces: {} as Record<string, unknown>,
  load: async (): Promise<void> => {},
}))
vi.mock('@/services/RunwayService', () => ({
  runwayService: {
    loadRunways: async () => {},
    getRunwaysWithCoordinates: (icao: string) => data.runways[icao] ?? [],
  },
}))
vi.mock('@/services/AirportSurfacesService', () => ({
  airportSurfacesService: { load: () => data.load(), getAirportData: (icao: string) => data.surfaces[icao] },
}))

import * as Cesium from 'cesium'
import { hookState } from '@/hooks/hookRenderer.testing'
import {
  type PavementMaskHolder,
  pavementMaskCap,
  pavementMaskHandle,
  pavementUniforms,
  usePavementMask,
} from '@/hooks/usePavementMask'

const end = (lon: number) => ({ lat: 40, lon, elevationFt: 0 })
const runway = (surface: string) =>
  ({ lowEnd: end(-100), highEnd: end(-99.98), widthFt: 150, surface }) as unknown as Runway
const square: [number, number][] = [
  [-100, 40],
  [-99.99, 40],
  [-99.99, 40.01],
]
const surfaces = (...letters: string[]) =>
  ({ n: 'Test', e: 200, p: letters.map((s) => ({ s, v: square })) }) as unknown as AptDatAirport

function fakeViewer() {
  return {
    destroyed: false,
    isDestroyed: vi.fn(() => false),
    scene: { context: { defaultTexture: { name: 'white' } } },
  }
}
type FakeViewer = ReturnType<typeof fakeViewer>
const asViewer = (viewer: FakeViewer) => viewer as unknown as CesiumTypes.Viewer

interface View {
  viewer: FakeViewer
  icao: string | null
  isWanted: boolean
}

function render({ viewer, icao, isWanted }: View): PavementMaskHolder {
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer, one render per call
  const holder = usePavementMask(asViewer(viewer), icao, isWanted, 4096)
  hookState.runEffects()
  return holder
}

/** Lets the promises of a build run on */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

const KAAA = 'KAAA'
const KBBB = 'KBBB'
let view: View
let logged: ReturnType<typeof vi.spyOn>

/** Starts a build and lets it come to its worker */
async function startBuild(): Promise<PavementMaskHolder> {
  const holder = render(view)
  await settle()
  return holder
}

beforeEach(() => {
  hookState.reset()
  Object.assign(made, { workers: [], textures: [], textureFails: false })
  data.runways = { [KAAA]: [runway('ASPH')], [KBBB]: [runway('CON')] }
  data.surfaces = { [KAAA]: surfaces('a', 'g', 'c') }
  data.load = async () => {}
  view = { viewer: fakeViewer(), icao: KAAA, isWanted: true }
  logged = vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  hookState.unmount()
  for (const worker of made.workers) expect(worker.terminated).toBe(1)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('usePavementMask', () => {
  it('builds the mask in a worker, and has none until it is there', async () => {
    const holder = await startBuild()
    expect(holder.drawn).toBeNull()
    expect(holder.state).toMatchObject({ icao: KAAA, state: 'building' })
    made.workers[0].answer()
    await settle()
    expect(holder.drawn?.texture).toBe(made.textures[0])
    expect(holder.state).toMatchObject({ icao: KAAA, state: 'ready', cells: 4, cellM: 1.5, workerMs: 7 })
    expect(pavementMaskHandle(asViewer(view.viewer)).state()).toEqual(holder.state)
    hookState.unmount()
    expect(made.textures[0].destroyed).toBe(1)
    expect(holder.drawn).toBeNull()
  })

  it('makes one texture for the airport it ends on when another is picked while building', async () => {
    const holder = await startBuild()
    const late = made.workers[0]
    view.icao = KBBB
    await startBuild()
    late.answer()
    await settle()
    expect(made.textures).toHaveLength(0)
    expect(holder.state).toMatchObject({ icao: KBBB, state: 'building' })
    made.workers[1].answer()
    await settle()
    expect(holder.state).toMatchObject({ icao: KBBB, state: 'ready' })
    expect(made.textures).toHaveLength(1)
  })

  it('takes the last airport’s mask away at once, and destroys it once', async () => {
    const holder = await startBuild()
    made.workers[0].answer()
    await settle()
    view.icao = KBBB
    render(view)
    expect(holder.drawn).toBeNull()
    expect(made.textures[0].destroyed).toBe(1)
    hookState.unmount()
    expect(made.textures[0].destroyed).toBe(1)
  })

  it('drops the build when the mask is no longer wanted', async () => {
    const holder = await startBuild()
    view.isWanted = false
    render(view)
    made.workers[0].answer()
    await settle()
    expect(made.textures).toHaveLength(0)
    expect(holder.state).toMatchObject({ icao: null, state: 'none' })
  })

  it('starts no worker when it is dropped while the data loads', async () => {
    let loaded = () => {}
    data.load = () => new Promise((resolve) => (loaded = resolve))
    await startBuild()
    view.isWanted = false
    render(view)
    loaded()
    await settle()
    expect(made.workers).toHaveLength(0)
  })

  it('puts nothing on a viewer destroyed while building, and says no error', async () => {
    const holder = await startBuild()
    view.viewer.isDestroyed.mockReturnValue(true)
    made.workers[0].answer()
    await settle()
    expect(made.textures).toHaveLength(0)
    expect(holder.drawn).toBeNull()
    expect(logged).not.toHaveBeenCalled()
  })

  it('leaves the texture of a destroyed viewer to the viewer', async () => {
    await startBuild()
    made.workers[0].answer()
    await settle()
    view.viewer.isDestroyed.mockReturnValue(true)
    hookState.unmount()
    expect(made.textures[0].destroyed).toBe(0)
  })

  it('goes on without a mask after an error of the worker, which it logs once with the airport', async () => {
    const holder = await startBuild()
    made.workers[0].onerror?.({ message: 'out of memory' })
    await settle()
    expect(holder.drawn).toBeNull()
    expect(holder.state).toMatchObject({ icao: KAAA, state: 'failed' })
    expect(logged).toHaveBeenCalledTimes(1)
    expect(logged.mock.calls[0][0]).toContain(KAAA)
  })

  it.each([
    ['the data', () => (data.load = async () => Promise.reject(new Error('offline')))],
    ['the texture', () => (made.textureFails = true)],
  ])('goes on without a mask when %s cannot be had', async (_, breakIt) => {
    breakIt()
    const holder = await startBuild()
    made.workers[0]?.answer()
    await settle()
    expect(holder.drawn).toBeNull()
    expect(holder.state.state).toBe('failed')
    expect(logged).toHaveBeenCalledTimes(1)
  })

  it('has one mask after the double mount of StrictMode, whose first build is dropped', async () => {
    const holder = await startBuild()
    hookState.unmount()
    const slots = hookState.suspend()
    for (const slot of slots) slot.deps = undefined
    hookState.resume(slots)
    expect(await startBuild()).toBe(holder)
    for (const worker of made.workers) worker.answer()
    await settle()
    expect(made.workers).toHaveLength(2)
    expect(made.textures).toHaveLength(1)
    expect(holder.state.state).toBe('ready')
    hookState.unmount()
    expect(made.textures[0].destroyed).toBe(1)
  })

  it.each([
    ['no airport', { icao: null }],
    ['nothing that wants it', { isWanted: false }],
    ['an airport without runways and surfaces', { icao: 'KNIL' }],
  ])('builds nothing with %s', async (_, change) => {
    Object.assign(view, change)
    const holder = await startBuild()
    expect(made.workers).toHaveLength(0)
    expect(holder.state.state).toBe('none')
    expect(logged).not.toHaveBeenCalled()
  })
})

describe('what the worker is sent', () => {
  it('has the paved runways, and the asphalt and concrete surfaces alone', async () => {
    data.runways[KAAA] = [runway('ASPH-G'), runway('CON'), runway('TURF'), runway('GRVL'), runway('UNKNOWN')]
    await startBuild()
    const { request } = made.workers[0]
    expect(request?.runways).toHaveLength(2)
    expect(request?.pavements).toHaveLength(2)
    expect(request?.capCells).toBe(4096)
  })

  it('has runways alone for an airport without surfaces, in meters from the first end', async () => {
    view.icao = KBBB
    await startBuild()
    const { request } = made.workers[0]
    expect(request?.pavements).toEqual([])
    const [sent] = request?.runways ?? []
    // 0.02 degrees of longitude at 40 north
    expect(Math.abs(sent.halfLengthM * 2 - 1707)).toBeLessThan(3)
    expect(sent.x).toBeCloseTo(sent.halfLengthM, 0)
    expect(sent.halfWidthM).toBeCloseTo(22.86, 2)
  })
})

describe('the uniforms', () => {
  const frameAt = (lon: number, lat: number) => ({
    fixedToEnu: Cesium.Matrix4.inverseTransformation(
      Cesium.Transforms.eastNorthUpToFixedFrame(Cesium.Cartesian3.fromDegrees(lon, lat, 0)),
      new Cesium.Matrix4(),
    ),
    shiftStartM: 0,
    shiftStartMs: 0,
  })
  const uniformsOf = (holder: PavementMaskHolder, frame = frameAt(-100, 40)) =>
    pavementUniforms(view.viewer.scene as unknown as CesiumTypes.Scene, holder, () => frame)

  async function ready(): Promise<PavementMaskHolder> {
    const holder = await startBuild()
    made.workers[0].answer()
    await settle()
    return holder
  }

  it('bind the white texture of CesiumJS and say there is no mask until there is one, and again after it', async () => {
    const holder = await startBuild()
    const uniforms = uniformsOf(holder)
    const white = view.viewer.scene.context.defaultTexture
    expect([uniforms.u_pavementMask(), uniforms.u_pavementBox().w]).toEqual([white, 0])
    made.workers[0].answer()
    await settle()
    expect(uniforms.u_pavementMask()).toBe(made.textures[0])
    expect(uniforms.u_pavementBox()).toMatchObject({ x: -80, y: -90, z: 6, w: 1 })
    view.isWanted = false
    render(view)
    expect([uniforms.u_pavementMask(), uniforms.u_pavementBox().w]).toEqual([white, 0])
  })

  it('take a place of the stage’s frame to the mask’s, wherever the stage is anchored', async () => {
    const holder = await ready()
    for (const [lon, lat] of [
      [-100, 40],
      [-99.95, 40.03],
    ]) {
      const frame = frameAt(lon, lat)
      const highEnd = Cesium.Cartesian3.fromDegrees(-99.98, 40, 0)
      const inStage = Cesium.Matrix4.multiplyByPoint(frame.fixedToEnu, highEnd, new Cesium.Cartesian3())
      const toPavement = uniformsOf(holder, frame).u_toPavement()
      const inMask = Cesium.Matrix4.multiplyByPoint(toPavement, inStage, new Cesium.Cartesian3())
      const [sent] = made.workers[0].request?.runways ?? []
      expect(Math.hypot(inMask.x - sent.x - sent.halfLengthM * sent.alongX, inMask.y - sent.y * 2)).toBeLessThan(0.01)
    }
  })
})

describe('pavementMaskCap', () => {
  const onDevice = (host: object, maxTouchPoints: number) => {
    vi.stubGlobal('window', host)
    vi.stubGlobal('navigator', { maxTouchPoints })
  }

  it('is 4096 in the main view of the desktop app, and 2048 elsewhere', () => {
    onDevice({ __TAURI__: {} }, 0)
    expect([pavementMaskCap(false), pavementMaskCap(true)]).toEqual([4096, 2048])
    onDevice({ __TAURI__: {} }, 5)
    expect(pavementMaskCap(false)).toBe(2048)
    onDevice({}, 0)
    expect(pavementMaskCap(false)).toBe(2048)
  })
})
