import * as Cesium from 'cesium'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Drives `useLabelOcclusion` without a DOM or a graphics card: react's hooks are replaced by a minimal
 * renderer that keeps refs and effect deps by call order, and Cesium's private renderer classes by fakes
 * that count what is built and destroyed.
 */
const hookState = vi.hoisted(() => {
  interface Slot {
    deps?: unknown[]
    cleanup?: (() => void) | undefined
    ref?: { current: unknown }
  }
  const slots: Slot[] = []
  let effects: Array<() => void> = []
  let index = 0
  const depsChanged = (a: unknown[] | undefined, b: unknown[] | undefined) =>
    !a || !b || a.some((value, i) => !Object.is(value, b[i]))
  const slot = (): Slot => {
    if (!slots[index]) slots[index] = {}
    return slots[index++]
  }
  return {
    begin() {
      index = 0
      effects = []
    },
    runEffects() {
      for (const run of effects.splice(0)) run()
    },
    unmount() {
      for (const target of slots.splice(0)) target.cleanup?.()
    },
    useRef(initial: unknown) {
      const target = slot()
      target.ref ??= { current: initial }
      return target.ref
    },
    useCallback(fn: unknown) {
      const target = slot()
      target.ref ??= { current: fn }
      return target.ref.current
    },
    useEffect(fn: () => (() => void) | undefined, deps?: unknown[]) {
      const target = slot()
      if (!depsChanged(target.deps, deps)) return
      target.deps = deps
      effects.push(() => {
        target.cleanup?.()
        target.cleanup = fn() ?? undefined
      })
    },
  }
})
vi.mock('react', () => ({
  useRef: hookState.useRef,
  useCallback: hookState.useCallback,
  useEffect: hookState.useEffect,
}))

const gpu = vi.hoisted(() => {
  class Resource {
    destroyed = 0
    constructor(readonly options: unknown = null) {
      gpu.resources.push(this)
    }
    destroy(): void {
      this.destroyed++
    }
  }
  const gpu = {
    Resource,
    resources: [] as Resource[],
    fences: [] as (Resource & { signaled: boolean })[],
    shaderFails: false,
    Sync: undefined as unknown,
  }
  return gpu
})

vi.mock('cesium', async (importOriginal) => ({
  ...(await importOriginal<typeof Cesium>()),
  Buffer: {
    createVertexBuffer: (options: object) => Object.assign(new gpu.Resource(options), { copyFromArrayView: () => {} }),
  },
  BufferUsage: { STREAM_DRAW: 1 },
  DrawCommand: class {
    constructor(options: object) {
      Object.assign(this, options)
    }
  },
  Framebuffer: gpu.Resource,
  Pass: { OVERLAY: 14, CESIUM_3D_TILE: 6 },
  RenderState: { fromCache: (options: object) => options },
  ShaderProgram: {
    fromCache: (options: object) =>
      Object.defineProperty(new gpu.Resource(options), 'allUniforms', {
        get() {
          if (gpu.shaderFails) throw new Error('the shader does not compile')
          return {}
        },
      }),
  },
  ShaderSource: class {},
  get Sync() {
    return gpu.Sync
  },
  Texture: gpu.Resource,
  VertexArray: gpu.Resource,
}))

const Fence = {
  create: () => {
    const fence = Object.assign(new gpu.Resource(), {
      signaled: false,
      getStatus: () => (fence.signaled ? Cesium.WebGLConstants.SIGNALED : Cesium.WebGLConstants.UNSIGNALED),
    })
    gpu.fences.push(fence)
    return fence
  },
}

const stores = vi.hoisted(() => ({
  settings: { aircraft: { hideOccludedLabels: true } },
  airport: { currentAirport: { icao: 'KSFO' } },
}))
vi.mock('@/stores/settingsStore', () => ({
  useSettingsStore: (selector: (state: typeof stores.settings) => unknown) => selector(stores.settings),
}))
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: (selector: (state: typeof stores.airport) => unknown) => selector(stores.airport),
}))

import { useLabelOcclusion } from '@/hooks/useLabelOcclusion'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { useReplayStore } from '@/stores/replayStore'

interface Primitive {
  update(frame: unknown): void
  destroy(): void
}

const HIDDEN = [255, 255, 0, 255]
const SEEN = [255, 0, 0, 255]

let primitives: Primitive[]
let viewer: ReturnType<typeof createViewer>
let context: ReturnType<typeof createContext>
let viewerDestroyed: boolean
let useLogDepth: boolean
let isTopDown: boolean
let nowMs: number
/** The pixel each sample gets on the graphics card */
let result: number[]
/** The reads sent, and whether the pixels of each were taken */
let reads: (InstanceType<typeof gpu.Resource> & { isTaken: boolean })[]
let warnings: ReturnType<typeof vi.spyOn>
let isHidden: (callsign: string) => boolean

function createViewer() {
  const postRender = new Cesium.Event()
  return {
    isDestroyed: () => viewerDestroyed,
    camera: { positionWC: new Cesium.Cartesian3(), viewMatrix: Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY) },
    scene: {
      postRender,
      primitives: {
        add: (primitive: Primitive) => primitives.push(primitive),
        remove(primitive: Primitive) {
          primitives.splice(primitives.indexOf(primitive), 1)
          primitive.destroy()
        },
      },
      _view: { globeDepth: { _copyDepthFramebuffer: { getColorTexture: () => ({}) } } } as object | undefined,
    },
  }
}

function createContext() {
  return {
    webgl2: true,
    drawingBufferWidth: 1920,
    drawingBufferHeight: 1080,
    readPixelsToPBO: ((area: { width: number; height: number }) => {
      const bytes = Array.from({ length: area.width * area.height }, () => result).flat()
      const read = Object.assign(new gpu.Resource(), {
        isTaken: false,
        getBufferData(into: Uint8Array) {
          read.isTaken = true
          into.set(bytes)
        },
      })
      reads.push(read)
      return read
    }) as unknown,
  }
}

const aircraft = (callsign: string) => ({
  callsign,
  aircraftType: 'B738',
  interpolatedLongitude: -122.38,
  interpolatedLatitude: 37.62,
  interpolatedAltitude: 0,
  interpolatedHeading: 90,
})
const interpolated = new Map([
  ['UAL1', aircraft('UAL1')],
  ['UAL2', aircraft('UAL2')],
])

function render(): void {
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  isHidden = useLabelOcclusion(viewer as never, interpolated as never, isTopDown)
  hookState.runEffects()
}

/** Draws one frame, asks after both aircraft as the label loop does, and says whether the first is hidden */
function frame(): boolean {
  nowMs += 100
  const commandList: unknown[] = []
  const passes = { render: true, pick: false }
  for (const primitive of primitives) primitive.update({ passes, commandList, useLogDepth, context })
  viewer.scene.postRender.raiseEvent()
  isHidden('UAL2')
  return isHidden('UAL1')
}

/** Lets the graphics card finish every read sent */
function finishReads(): void {
  for (const fence of gpu.fences) fence.signaled = true
}

/** Draws frames whose reads finish at once for a second, and says whether the first aircraft is hidden after it */
function second(): boolean {
  let hidden = false
  for (let i = 0; i < 10; i++) {
    hidden = frame()
    finishReads()
  }
  return hidden
}

beforeEach(() => {
  hookState.unmount()
  gpu.resources.length = 0
  gpu.fences.length = 0
  gpu.shaderFails = false
  gpu.Sync = Fence
  stores.settings = { aircraft: { hideOccludedLabels: true } }
  stores.airport = { currentAirport: { icao: 'KSFO' } }
  primitives = []
  reads = []
  viewerDestroyed = false
  useLogDepth = true
  isTopDown = false
  nowMs = 0
  result = HIDDEN
  viewer = createViewer()
  context = createContext()
  useReplayStore.setState({ playbackMode: 'live', isPlaying: false, currentIndex: 0, segmentProgress: 0 })
  vi.restoreAllMocks()
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs)
  warnings = vi.spyOn(console, 'warn').mockImplementation(() => {})
  render()
})

describe('useLabelOcclusion', () => {
  it('hides an aircraft that stays behind the scene, and shows it when it is seen again', () => {
    expect(frame()).toBe(true)
    expect(second()).toBe(true)
    result = SEEN
    expect(second()).toBe(false)
    expect(warnings).not.toHaveBeenCalled()
  })

  it('drops a read 1.2 s old and sends the next one', () => {
    frame()
    frame()
    nowMs += 1100
    finishReads()
    frame()
    expect(reads[0].isTaken).toBe(false)
    expect(reads[0].destroyed).toBe(1)
    expect(gpu.fences[0].destroyed).toBe(1)
    expect(reads).toHaveLength(2)
  })

  it('does not hold back, after the top-down view, an aircraft asked for in it', () => {
    isTopDown = true
    render()
    frame()
    frame()
    isTopDown = false
    render()
    expect(isHidden('UAL1')).toBe(false)
  })

  it.each<
    [string, Partial<ReturnType<typeof useReplayStore.getState>>, Partial<ReturnType<typeof useReplayStore.getState>>]
  >([
    ['from live to playing', { playbackMode: 'live' }, { playbackMode: 'replay', isPlaying: true }],
    ['from its end to its start', { playbackMode: 'imported', segmentProgress: 1 }, { segmentProgress: 0 }],
    ['back to an earlier snapshot', { playbackMode: 'replay', currentIndex: 5 }, { currentIndex: 2 }],
  ])('shows a hidden label when the replay goes %s', (_name, before, after) => {
    useReplayStore.setState(before)
    expect(second()).toBe(true)
    useReplayStore.setState(after)
    expect(frame()).toBe(false)
  })

  it('keeps a label hidden while the replay advances', () => {
    useReplayStore.setState({ playbackMode: 'replay', currentIndex: 3, segmentProgress: 0.9 })
    expect(second()).toBe(true)
    useReplayStore.setState({ currentIndex: 4, segmentProgress: 0 })
    expect(frame()).toBe(true)
  })

  it('has one read in flight and sends none until it is answered', () => {
    for (let i = 0; i < 5; i++) frame()
    expect(reads).toHaveLength(1)
    finishReads()
    frame()
    expect(reads).toHaveLength(2)
    expect(reads.map((read) => read.destroyed)).toEqual([1, 0])
    expect(gpu.fences.map((fence) => fence.destroyed)).toEqual([1, 0])
  })

  it('sends nothing when no label asks', () => {
    viewer.scene.postRender.raiseEvent()
    for (const primitive of primitives) {
      primitive.update({ passes: { render: true }, commandList: [], useLogDepth, context })
    }
    viewer.scene.postRender.raiseEvent()
    expect(reads).toHaveLength(0)
  })

  const changes: [string, () => void][] = [
    [
      'the view went top-down',
      () => {
        isTopDown = true
        render()
      },
    ],
    [
      'the view went top-down and back',
      () => {
        isTopDown = true
        render()
        isTopDown = false
        render()
      },
    ],
    [
      'the airport changed',
      () => {
        stores.airport = { currentAirport: { icao: 'KOAK' } }
        render()
      },
    ],
    [
      'the setting was switched off',
      () => {
        stores.settings = { aircraft: { hideOccludedLabels: false } }
        render()
      },
    ],
    ['the replay jumped', () => useAircraftTimelineStore.getState().clearInterpolationState()],
    [
      'the canvas changed its size',
      () => {
        context.drawingBufferWidth = 800
      },
    ],
  ]

  it.each(changes)('drops the late answer when %s', (_name, change) => {
    // A hidden answer sent at 0.2 s and one sent a second later: taken after the change, it would hide the label
    frame()
    frame()
    finishReads()
    nowMs += 1000
    expect(frame()).toBe(false)
    const late = reads[1]
    const fence = gpu.fences[1]
    change()
    finishReads()
    expect(frame()).toBe(false)
    expect(late.isTaken).toBe(false)
    expect(late.destroyed).toBe(1)
    expect(fence.destroyed).toBe(1)
  })

  it.each(changes)('shows a hidden label in the next frame when %s', (_name, change) => {
    expect(second()).toBe(true)
    change()
    expect(frame()).toBe(false)
  })

  it('destroys everything when the viewer is destroyed with a read in flight', () => {
    frame()
    frame()
    viewerDestroyed = true
    for (const primitive of primitives) primitive.destroy()
    finishReads()
    hookState.unmount()
    expect(reads).toHaveLength(1)
    expect(reads[0].destroyed).toBe(1)
    expect(gpu.fences[0].destroyed).toBe(1)
    expect(isHidden('UAL1')).toBe(false)
  })

  it('destroys everything on unmount and listens no more', () => {
    frame()
    frame()
    hookState.unmount()
    expect(primitives).toHaveLength(0)
    expect(viewer.scene.postRender.numberOfListeners).toBe(0)
    expect(reads[0].destroyed).toBe(1)
    expect(gpu.fences[0].destroyed).toBe(1)
  })

  it.each<[string, () => void]>([
    ['a class of the engine', () => (gpu.Sync = undefined)],
    ['the copied depth', () => (viewer.scene._view = undefined)],
    ['the way to read pixels', () => (context.readPixelsToPBO = undefined)],
    ['WebGL2', () => (context.webgl2 = false)],
    ['logarithmic depth', () => (useLogDepth = false)],
  ])('hides nothing and warns once without %s', (_name, take) => {
    take()
    expect(second()).toBe(false)
    expect(reads).toHaveLength(0)
    expect(warnings).toHaveBeenCalledTimes(1)
  })

  it('shows a hidden label when logarithmic depth is switched off', () => {
    expect(second()).toBe(true)
    useLogDepth = false
    expect(frame()).toBe(false)
  })

  it('hides nothing, warns once and lets the view draw on when the shader fails', () => {
    gpu.shaderFails = true
    expect(second()).toBe(false)
    expect(warnings).toHaveBeenCalledTimes(1)
    expect(gpu.resources.every((resource) => resource.destroyed <= 1)).toBe(true)
  })
})
