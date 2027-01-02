import * as Cesium from 'cesium'
import { beforeEach, describe, expect, it, vi } from 'vitest'

/** Drives the lamps without a graphics card: fakes of Cesium's private renderer classes count what is built. */
vi.mock('react', async () => {
  const { reactFake } = await import('@/hooks/hookRenderer.testing')
  return { ...reactFake, default: reactFake }
})

const gpu = vi.hoisted(() => {
  class Resource {
    destroyed = 0
    constructor(readonly options: Record<string, unknown>) {}
    destroy(): void {
      this.destroyed++
    }
  }
  class FakeBuffer {
    writes: number[] = []
    constructor(readonly options: { sizeInBytes?: number; usage: number }) {}
    static createVertexBuffer(options: { usage: number }): FakeBuffer {
      const buffer = new FakeBuffer(options)
      if ('sizeInBytes' in options) state.buffers.push(buffer)
      return buffer
    }
    copyFromArrayView(view: Float32Array): void {
      this.writes.push(view.length)
    }
  }
  const state = {
    Resource,
    FakeBuffer,
    pass: {} as { OVERLAY?: number },
    buffers: [] as FakeBuffer[],
    vertexArrays: [] as Resource[],
    programs: [] as Resource[],
    shadersFail: false,
  }
  return state
})

vi.mock('cesium', async (importOriginal) => ({
  ...(await importOriginal<typeof Cesium>()),
  Buffer: gpu.FakeBuffer,
  BufferUsage: { STATIC_DRAW: 1, DYNAMIC_DRAW: 2 },
  DrawCommand: class {
    constructor(options: object) {
      Object.assign(this, options)
    }
  },
  Pass: gpu.pass,
  RenderState: { fromCache: (options: object) => options },
  ShaderProgram: {
    fromCache: (options: Record<string, unknown>) => {
      const program = Object.assign(new gpu.Resource(options), { allUniforms: gpu.shadersFail ? undefined : {} })
      gpu.programs.push(program)
      return program
    },
  },
  ShaderSource: class {},
  VertexArray: class extends gpu.Resource {
    constructor(options: Record<string, unknown>) {
      super(options)
      gpu.vertexArrays.push(this)
    }
  },
}))

const clock = vi.hoisted(() => ({ timestamp: 0 }))
vi.mock('@/hooks/useAircraftDataSource', () => ({ getAircraftDataSource: () => clock }))

import { hookState } from '@/hooks/hookRenderer.testing'
import { lampLayerOf, useLamps } from '@/hooks/useLamps'
import { LampLayer } from '@/utils/lamps/lampLayer'
import { LAMP_STRIDE, type PlacedLamp, packLamp } from '@/utils/lamps/lampMath'

const EYE = Cesium.Cartesian3.fromDegrees(-122.38, 37.62, 60)
const DEPTH = { name: 'scene depth' }
const LAMP: PlacedLamp = {
  look: { colour: [1, 1, 1], candela: 100, innerDeg: 180, outerDeg: 180, side: 1 },
  place: Cesium.Cartesian3.fromDegrees(-122.37, 37.62, 2),
  axis: { x: 1, y: 0, z: 0 },
  shiftS: 0,
  toleranceM: 0.5,
  group: 0,
  width: 1,
  haloM: 0,
}

interface Command {
  pass: number
  instanceCount: number
  uniformMap: Record<string, () => unknown>
  shaderProgram: unknown
}

function createFrame() {
  return {
    passes: { render: true, pick: false },
    commandList: [] as Command[],
    useLogDepth: true,
    context: {
      uniformState: { sunDirectionWC: Cesium.Cartesian3.normalize(EYE, new Cesium.Cartesian3()) },
      drawingBufferWidth: 1920,
      drawingBufferHeight: 1080,
    },
  }
}
type Frame = ReturnType<typeof createFrame>

function createViewer() {
  const list: unknown[] = []
  return {
    list,
    isDestroyed: () => false,
    camera: {
      positionWC: EYE,
      viewMatrix: Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY),
      frustum: new Cesium.PerspectiveFrustum({ fov: Cesium.Math.toRadians(60), aspectRatio: 1 }),
    },
    scene: {
      frameState: createFrame() as Partial<Frame>,
      _view: { globeDepth: { depthStencilTexture: DEPTH } } as { globeDepth?: object },
      globe: { enableLighting: true },
      primitives: {
        add: (primitive: unknown, index: number) => list.splice(index, 0, primitive),
        remove: (primitive: { destroy(): void }) => {
          list.splice(list.indexOf(primitive), 1)
          primitive.destroy()
        },
      },
    },
  }
}

let viewer: ReturnType<typeof createViewer>
let isTopDown: boolean
let errors: ReturnType<typeof vi.spyOn>

const asCesium = () => viewer as unknown as Cesium.Viewer
const createLayer = () => new LampLayer(asCesium(), () => isTopDown)

function draw(layer: LampLayer, changes: Partial<Frame> = {}): Command[] {
  const frame = { ...createFrame(), ...changes }
  layer.update(frame as never)
  return frame.commandList
}

function writeMoving(layer: LampLayer, count: number): void {
  layer.writeMovingLamps(count, (data, origin) => {
    for (let i = 0; i < count; i++) packLamp(data, i, LAMP, origin)
  })
}

beforeEach(() => {
  hookState.reset()
  for (const made of [gpu.buffers, gpu.vertexArrays, gpu.programs]) made.length = 0
  gpu.shadersFail = false
  gpu.pass.OVERLAY = 12
  clock.timestamp = 1_000_000
  isTopDown = false
  viewer = createViewer()
  vi.restoreAllMocks()
  errors = vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('LampLayer', () => {
  it('builds and draws nothing without lamps', () => {
    expect(draw(createLayer())).toEqual([])
    expect([gpu.buffers.length, gpu.programs.length]).toEqual([0, 0])
  })

  it('draws the fixed lamps, then the moving ones, over the finished picture and with one shader', () => {
    const layer = createLayer()
    writeMoving(layer, 2)
    layer.setFixedLamps([LAMP, LAMP, LAMP])
    const commands = draw(layer)
    expect(commands.map(({ pass, instanceCount }) => [pass, instanceCount])).toEqual([
      [12, 3],
      [12, 2],
    ])
    expect(gpu.programs).toHaveLength(1)
    expect(commands[0].uniformMap.u_depth()).toBe(DEPTH)
    expect(errors).not.toHaveBeenCalled()
  })

  it('sends the fixed lamps once and the moving ones each time they are written', () => {
    const layer = createLayer()
    layer.setFixedLamps([LAMP])
    layer.writeFrame = () => writeMoving(layer, 2)
    for (let i = 0; i < 3; i++) draw(layer)
    const [fixed, moving] = gpu.buffers
    expect(fixed.writes).toEqual([LAMP_STRIDE])
    expect(moving.writes).toEqual([2, 2, 2].map((count) => count * LAMP_STRIDE))
  })

  it('grows the moving buffer by doubling and never shrinks it', () => {
    const layer = createLayer()
    for (const count of [10, 100, 10, 200, 0, 256]) {
      writeMoving(layer, count)
      expect(draw(layer).map(({ instanceCount }) => instanceCount)).toEqual(count ? [count] : [])
    }
    const lamps = gpu.buffers.map(({ options }) => (options.sizeInBytes ?? 0) / 4 / LAMP_STRIDE)
    expect(lamps).toEqual([64, 128, 256])
    expect(gpu.vertexArrays.map(({ destroyed }) => destroyed)).toEqual([1, 1, 0])
  })

  it('takes the fixed lamps away', () => {
    const layer = createLayer()
    layer.setFixedLamps([LAMP])
    draw(layer)
    layer.setFixedLamps([])
    expect(draw(layer)).toEqual([])
    expect(gpu.vertexArrays[0].destroyed).toBe(1)
  })

  it.each([
    ['in a pick pass', { passes: { render: true, pick: true } }],
    ['in a pass that renders nothing', { passes: { render: false, pick: false } }],
    ['without a logarithmic depth buffer', { useLogDepth: false }],
  ])('draws nothing %s', (_name, changes) => {
    const layer = createLayer()
    layer.setFixedLamps([LAMP])
    expect(draw(layer, changes)).toEqual([])
    expect(draw(layer)).toHaveLength(1)
  })

  it('draws nothing in the top-down view', () => {
    const layer = createLayer()
    layer.setFixedLamps([LAMP])
    isTopDown = true
    expect(draw(layer)).toEqual([])
  })

  it('gives each group its gain', () => {
    const layer = createLayer()
    layer.setFixedLamps([LAMP])
    layer.setGroupGain(3, 0)
    layer.setGroupGain(7, 2.5)
    expect(draw(layer)[0].uniformMap.u_groupGain()).toEqual([1, 1, 1, 0, 1, 1, 1, 2.5])
  })

  it('takes the gain of the view from its field of view, whatever the shape of the window', () => {
    const layer = createLayer()
    layer.setFixedLamps([LAMP])
    const [command] = draw(layer)
    for (const aspectRatio of [0.6, 1.1, 2.4]) {
      viewer.camera.frustum.aspectRatio = aspectRatio
      expect(command.uniformMap.u_viewGain()).toBeCloseTo((16 / 9) ** 2, 9)
    }
    viewer.camera.frustum.fov = Cesium.Math.toRadians(10)
    expect(command.uniformMap.u_viewGain()).toBeGreaterThan(100)
  })

  it('tells the shader how long ago the last frame was', () => {
    const layer = createLayer()
    layer.setFixedLamps([LAMP])
    const stepS = (ms: number) => {
      clock.timestamp += ms
      return draw(layer)[0].uniformMap.u_frameStep()
    }
    expect([stepS(0), stepS(40), stepS(0), stepS(-500), stepS(9000)]).toEqual([0, 0.04, 0, 0, 0.1])
  })

  it.each([
    [
      'Cesium.Pass.OVERLAY',
      () => {
        delete gpu.pass.OVERLAY
      },
    ],
    [
      'scene._view.globeDepth.depthStencilTexture',
      () => {
        viewer.scene._view = { globeDepth: {} }
      },
    ],
    [
      'scene.frameState.useLogDepth',
      () => {
        delete viewer.scene.frameState.useLogDepth
      },
    ],
  ])('names a missing %s once and draws nothing', (field, remove) => {
    remove()
    const layer = createLayer()
    layer.setFixedLamps([LAMP])
    expect([...draw(layer), ...draw(layer)]).toEqual([])
    expect(errors).toHaveBeenCalledOnce()
    expect(String(errors.mock.calls[0][0])).toContain(field)
  })

  it('logs a shader that fails once, frees it and draws nothing', () => {
    gpu.shadersFail = true
    const layer = createLayer()
    layer.setFixedLamps([LAMP])
    expect([...draw(layer), ...draw(layer)]).toEqual([])
    expect(errors).toHaveBeenCalledOnce()
    expect(gpu.programs.map(({ destroyed }) => destroyed)).toEqual([1])
  })
})

describe('useLamps', () => {
  function render(isDown: boolean): void {
    hookState.begin()
    // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
    useLamps(asCesium(), isDown)
    hookState.runEffects()
  }

  it('puts the lamps before the primitives there are, follows the view and takes them away', () => {
    viewer.list.push('drops on the glass')
    render(false)
    const layer = lampLayerOf(asCesium())
    expect(viewer.list).toEqual([layer, 'drops on the glass'])
    layer?.setFixedLamps([LAMP])
    expect(draw(layer as LampLayer)).toHaveLength(1)
    render(true)
    expect(draw(layer as LampLayer)).toEqual([])
    hookState.unmount()
    expect(viewer.list).toEqual(['drops on the glass'])
    expect([lampLayerOf(asCesium()), layer?.isDestroyed()]).toEqual([null, true])
  })
})
