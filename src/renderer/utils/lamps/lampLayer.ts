/**
 * Draws lamps over the finished picture, all with one command. Cesium has no public way to do so, so this uses private
 * classes and fields of its engine, as the rain does.
 */

import * as Cesium from 'cesium'
import { getAircraftDataSource } from '@/hooks/useAircraftDataSource'
import { drawnFog } from '@/utils/drawnFog'
import { sceneHaze } from '@/utils/haze'
import { eyeThresholdLux, FLASH_CLOCK_S, LAMP_STRIDE } from '@/utils/lamps/lampMath'
import { LAMP_FS, LAMP_VS } from '@/utils/lamps/lampShader.glsl'

interface GpuResource {
  destroy(): void
}
interface VertexBuffer {
  copyFromArrayView(view: Float32Array, offset: number): void
}
interface DrawCommand {
  instanceCount: number
}
interface PrivateEngine {
  Buffer: { createVertexBuffer(options: object): VertexBuffer }
  BufferUsage: { STATIC_DRAW: number; DYNAMIC_DRAW: number }
  DrawCommand: new (options: object) => DrawCommand
  Pass: { OVERLAY: number }
  RenderState: { fromCache(options: object): unknown }
  ShaderProgram: { fromCache(options: object): GpuResource & { allUniforms: object | undefined } }
  ShaderSource: new (options: object) => unknown
  VertexArray: new (options: object) => GpuResource
}
const engine = Cesium as unknown as PrivateEngine

interface PrivateContext {
  uniformState: { sunDirectionWC: Cesium.Cartesian3 }
  drawingBufferWidth: number
  drawingBufferHeight: number
}
interface PrivateFrame {
  passes: { render: boolean; pick: boolean }
  commandList: DrawCommand[]
  useLogDepth: boolean
  context: PrivateContext
}
interface PrivateScene {
  _view: { globeDepth: { depthStencilTexture: object | undefined } }
}

/** Least and most radius of a lamp's core and most radius of its glow, pixels at 1080 lines, and the glow's strength */
export const lampSize = new Cesium.Cartesian4(0.8, 3, 32, 0.7)

const QUAD = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])
const BYTES = Float32Array.BYTES_PER_ELEMENT
const DAY_SUN_DEG = 60
/** The lamps' numbers by attribute: index, offset and count */
const ATTRIBUTES = [
  [1, 0, 4],
  [2, 4, 4],
  [3, 8, 4],
  [4, 12, 4],
  [5, 16, 4],
  [6, 20, 2],
] as const

interface LampGpu {
  array: GpuResource
  program: GpuResource
  buffer: VertexBuffer
  capacity: number
  command: DrawCommand
}

/** Lays a lamp's core over the picture and adds its glow; the shader tests the depth itself */
function lampRenderState(): unknown {
  return engine.RenderState.fromCache({
    depthTest: { enabled: false },
    depthMask: false,
    blending: {
      enabled: true,
      equationRgb: Cesium.BlendEquation.ADD,
      equationAlpha: Cesium.BlendEquation.ADD,
      functionSourceRgb: Cesium.BlendFunction.ONE,
      functionDestinationRgb: Cesium.BlendFunction.ONE_MINUS_SOURCE_ALPHA,
      functionSourceAlpha: Cesium.BlendFunction.ZERO,
      functionDestinationAlpha: Cesium.BlendFunction.ONE,
    },
  })
}

function lampProgram(context: PrivateContext, logDepth: boolean) {
  const defines = logDepth ? ['LOG_DEPTH'] : []
  const program = engine.ShaderProgram.fromCache({
    context,
    vertexShaderSource: new engine.ShaderSource({ defines, sources: [LAMP_VS] }),
    fragmentShaderSource: new engine.ShaderSource({ defines, sources: [LAMP_FS] }),
    attributeLocations: { corner: 0, place: 1, light: 2, axis: 3, beam: 4, extra: 5, tint: 6 },
  })
  if (!program.allUniforms) throw new Error('The lamp shader did not link')
  return program
}

/** Lamps in one frame of axes, as a Cesium primitive */
export class LampLayer {
  show = true
  /** From the lamps' axes to the earth's; set it with setFrame */
  private readonly toFixed = Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY)
  private readonly fromFixed = Cesium.Matrix4.clone(Cesium.Matrix4.IDENTITY)
  /** LAMP_STRIDE numbers a lamp */
  data = new Float32Array(0)
  count = 0
  /** Share of their light the lamps that can be turned down have */
  step = 1
  hasStopBars = false
  /** How many times their light the lamps that are helped along have */
  dayGain = 1
  isTopDown = false
  /** Writes the lamps of a frame before it is drawn, for lamps that move */
  fill: ((sunDeg: number) => void) | null = null
  private isStale = false
  private gpu: LampGpu | null = null
  private failed = false
  private destroyed = false
  private sunDeg = DAY_SUN_DEG
  private readonly toEye = new Cesium.Matrix4()
  private readonly camera = new Cesium.Cartesian3()
  private readonly up = new Cesium.Cartesian3()
  private readonly viewport = new Cesium.Cartesian2()

  constructor(private readonly viewer: Cesium.Viewer) {}

  setFrame(toFixed: Cesium.Matrix4): void {
    Cesium.Matrix4.clone(toFixed, this.toFixed)
    Cesium.Matrix4.inverseTransformation(toFixed, this.fromFixed)
  }

  /** Has the lamps in `data` sent to the graphics card */
  changed(count: number): void {
    this.count = count
    this.isStale = true
  }

  update(frame: PrivateFrame): void {
    if (!this.show || this.failed || !frame.passes.render || frame.passes.pick) return
    try {
      this.draw(frame)
    } catch (error) {
      this.failed = true
      console.error('[Lamps] Drawing the lamps failed, so none are drawn:', error)
      this.release()
    }
  }

  isDestroyed(): boolean {
    return this.destroyed
  }

  destroy(): void {
    this.destroyed = true
    this.release()
  }

  private draw(frame: PrivateFrame): void {
    this.prepare(frame.context)
    this.fill?.(this.sunDeg)
    if (this.count === 0 || !frame.useLogDepth || !this.depthTexture()) return
    const gpu = this.gpuFor(frame)
    if (this.isStale) gpu.buffer.copyFromArrayView(this.data.subarray(0, this.count * LAMP_STRIDE), 0)
    this.isStale = false
    this.place()
    gpu.command.instanceCount = this.count
    frame.commandList.push(gpu.command)
  }

  private prepare(context: PrivateContext): void {
    const { camera, scene } = this.viewer
    this.viewport.x = context.drawingBufferWidth
    this.viewport.y = context.drawingBufferHeight
    Cesium.Cartesian3.normalize(camera.positionWC, this.up)
    const sine = Cesium.Cartesian3.dot(this.up, context.uniformState.sunDirectionWC)
    this.sunDeg = scene.globe.enableLighting ? Cesium.Math.toDegrees(Cesium.Math.asinClamped(sine)) : DAY_SUN_DEG
  }

  /** Finds the camera in the lamps' axes, which a fill may just have moved */
  private place(): void {
    const { camera } = this.viewer
    Cesium.Matrix4.multiplyTransformation(camera.viewMatrix, this.toFixed, this.toEye)
    Cesium.Matrix4.multiplyByPoint(this.fromFixed, camera.positionWC, this.camera)
    Cesium.Matrix4.multiplyByPointAsVector(this.fromFixed, this.up, this.up)
  }

  private depthTexture(): object | undefined {
    return (this.viewer.scene as unknown as PrivateScene)._view.globeDepth.depthStencilTexture
  }

  private gpuFor(frame: PrivateFrame): LampGpu {
    if (this.gpu && this.gpu.capacity >= this.count) return this.gpu
    this.release()
    const { context } = frame
    const capacity = Math.max(64, Math.floor(this.data.length / LAMP_STRIDE))
    const usage = this.fill ? engine.BufferUsage.DYNAMIC_DRAW : engine.BufferUsage.STATIC_DRAW
    const strideInBytes = LAMP_STRIDE * BYTES
    const buffer = engine.Buffer.createVertexBuffer({ context, sizeInBytes: capacity * strideInBytes, usage })
    const float = { componentDatatype: Cesium.ComponentDatatype.FLOAT }
    const quad = engine.Buffer.createVertexBuffer({ context, typedArray: QUAD, usage: engine.BufferUsage.STATIC_DRAW })
    const array = new engine.VertexArray({
      context,
      attributes: [
        { index: 0, vertexBuffer: quad, componentsPerAttribute: 2, instanceDivisor: 0, ...float },
        ...ATTRIBUTES.map(([index, offset, componentsPerAttribute]) => ({
          index,
          vertexBuffer: buffer,
          componentsPerAttribute,
          offsetInBytes: offset * BYTES,
          strideInBytes,
          instanceDivisor: 1,
          ...float,
        })),
      ],
    })
    const program = lampProgram(context, frame.useLogDepth)
    const command = new engine.DrawCommand({
      owner: this,
      primitiveType: Cesium.PrimitiveType.TRIANGLE_STRIP,
      vertexArray: array,
      count: 4,
      instanceCount: 1,
      cull: false,
      occlude: false,
      pass: engine.Pass.OVERLAY,
      shaderProgram: program,
      renderState: lampRenderState(),
      uniformMap: this.uniformMap(),
    })
    this.isStale = true
    this.gpu = { array, program, buffer, capacity, command }
    return this.gpu
  }

  private uniformMap(): Record<string, () => unknown> {
    const haze = () => sceneHaze(this.viewer.scene)
    const fog = () => (this.isTopDown ? null : drawnFog())
    return {
      u_toEye: () => this.toEye,
      u_camera: () => this.camera,
      u_up: () => this.up,
      u_viewport: () => this.viewport,
      u_depth: () => this.depthTexture(),
      u_time: () => (getAircraftDataSource().timestamp / 1000) % FLASH_CLOCK_S,
      u_threshold: () => eyeThresholdLux(this.sunDeg),
      u_step: () => this.step,
      u_dayGain: () => this.dayGain,
      u_lowVisibility: () => (this.hasStopBars ? 1 : 0),
      u_flat: () => (this.isTopDown ? 1 : 0),
      u_hazeOn: () => (haze()?.isDrawn() ? 1 : 0),
      u_hazeHeight: () => haze()?.haze.current().cameraHeightM ?? 0,
      u_visibility: () => 1 / (fog()?.densityPerMeter ?? Number.POSITIVE_INFINITY),
      u_fogExtinction: () => fog()?.extinction ?? 0,
      u_fogHeightScale: () => fog()?.heightScaleM ?? 1,
      u_fogHeight: () => fog()?.cameraHeightM ?? 0,
      u_size: () => lampSize,
    }
  }

  private release(): void {
    this.gpu?.array.destroy()
    this.gpu?.program.destroy()
    this.gpu = null
  }
}
