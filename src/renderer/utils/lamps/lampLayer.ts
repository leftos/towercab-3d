/**
 * Draws lamps with their glow over the finished picture. Cesium has no public way to do so, so this uses private classes
 * and fields of its engine, as the rain does.
 */

import * as Cesium from 'cesium'
import { FOV_DEFAULT } from '@/constants'
import { getAircraftDataSource } from '@/hooks/useAircraftDataSource'
import { drawnFog } from '@/utils/drawnFog'
import { sceneHaze } from '@/utils/haze'
import {
  eyeThresholdLux,
  FLASH_CLOCK_S,
  frameStepS,
  LAMP_GROUPS,
  LAMP_STRIDE,
  type LampGroup,
  type PlacedLamp,
  packLamp,
  type Vector,
  viewGain,
} from '@/utils/lamps/lampMath'
import { LAMP_FS, LAMP_VS } from '@/utils/lamps/lampShader.glsl'

interface GpuResource {
  destroy(): void
}
interface VertexBuffer {
  copyFromArrayView(view: Float32Array, offset: number): void
}
interface ShaderProgram extends GpuResource {
  /** Reading it links the program */
  readonly allUniforms: object | undefined
}
interface DrawCommand {
  instanceCount: number
}

/** Cesium's renderer classes: exported by the engine, absent from its types */
interface PrivateEngine {
  Buffer: { createVertexBuffer(options: object): VertexBuffer }
  BufferUsage: { STATIC_DRAW: number; DYNAMIC_DRAW: number }
  DrawCommand: new (options: object) => DrawCommand
  Pass: { OVERLAY: number | undefined }
  RenderState: { fromCache(options: object): unknown }
  ShaderProgram: { fromCache(options: object): ShaderProgram }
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
  frameState: PrivateFrame
  _view: { globeDepth: { depthStencilTexture: object | undefined } }
}

const ENGINE_FIELDS = [
  'Buffer.createVertexBuffer',
  'Buffer.prototype.copyFromArrayView',
  'BufferUsage.STATIC_DRAW',
  'BufferUsage.DYNAMIC_DRAW',
  'DrawCommand',
  'Pass.OVERLAY',
  'RenderState.fromCache',
  'ShaderProgram.fromCache',
  'ShaderSource',
  'VertexArray',
]
const SCENE_FIELDS = [
  'frameState.passes',
  'frameState.commandList',
  'frameState.useLogDepth',
  'frameState.context.uniformState.sunDirectionWC',
  'frameState.context.drawingBufferWidth',
  'frameState.context.drawingBufferHeight',
  '_view.globeDepth',
]

const valueAt = (root: object, path: string): unknown =>
  path.split('.').reduce<unknown>((value, name) => (value as Record<string, unknown> | undefined)?.[name], root)

/** The first private field the lamps need that this Cesium lacks, or null */
function missingPrivateField(scene: Cesium.Scene): string | null {
  const inEngine = ENGINE_FIELDS.find((path) => valueAt(engine, path) === undefined)
  if (inEngine) return `Cesium.${inEngine}`
  const inScene = SCENE_FIELDS.find((path) => valueAt(scene, path) === undefined)
  if (inScene) return `scene.${inScene}`
  // A new viewer has the field before it has the texture.
  const { globeDepth } = (scene as unknown as PrivateScene)._view
  return 'depthStencilTexture' in globeDepth ? null : 'scene._view.globeDepth.depthStencilTexture'
}

/** Least and most radius of a lamp's core and most radius of its glow, pixels at 1080 lines, and the glow's strength */
const LAMP_SIZE = new Cesium.Cartesian4(0.8, 3, 32, 0.7)

const QUAD = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])
const BYTES = Float32Array.BYTES_PER_ELEMENT
/** Sun height while the scene is not lit by the sun, degrees */
const DAY_SUN_DEG = 60
/** Lamps a buffer has room for at first */
const LEAST_CAPACITY = 64

const LOCATIONS = { corner: 0, place: 1, light: 2, axis: 3, beam: 4, extra: 5, kind: 6 }
/** How many of a lamp's numbers each attribute after the corner takes, in their order */
const COMPONENTS = [4, 4, 4, 4, 4, 1]

type UniformMap = Record<string, () => unknown>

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

function lampProgram(context: PrivateContext): ShaderProgram {
  const defines = ['LOG_DEPTH']
  return engine.ShaderProgram.fromCache({
    context,
    vertexShaderSource: new engine.ShaderSource({ defines, sources: [LAMP_VS] }),
    fragmentShaderSource: new engine.ShaderSource({ defines, sources: [LAMP_FS] }),
    attributeLocations: LOCATIONS,
  })
}

function lampVertexArray(context: PrivateContext, lamps: VertexBuffer): GpuResource {
  const float = { componentDatatype: Cesium.ComponentDatatype.FLOAT }
  const quad = engine.Buffer.createVertexBuffer({ context, typedArray: QUAD, usage: engine.BufferUsage.STATIC_DRAW })
  let offset = 0
  const perLamp = COMPONENTS.map((componentsPerAttribute, i) => {
    const offsetInBytes = offset * BYTES
    offset += componentsPerAttribute
    return {
      index: i + 1,
      vertexBuffer: lamps,
      componentsPerAttribute,
      offsetInBytes,
      strideInBytes: LAMP_STRIDE * BYTES,
      instanceDivisor: 1,
      ...float,
    }
  })
  const corner = { index: 0, vertexBuffer: quad, componentsPerAttribute: 2, instanceDivisor: 0, ...float }
  return new engine.VertexArray({ context, attributes: [corner, ...perLamp] })
}

/** What both buffers are drawn with */
interface LampDrawing {
  context: PrivateContext
  program: ShaderProgram
  renderState: unknown
  uniforms: UniformMap
}

interface BufferGpu {
  vertexArray: GpuResource
  buffer: VertexBuffer
  capacity: number
  command: DrawCommand
}

/** Lamps that are written together and drawn with one command */
class LampBuffer {
  count = 0
  /** The place the lamps' places are counted from, earth-fixed: near them or the camera, for a float's sake */
  readonly origin = new Cesium.Cartesian3()
  private data = new Float32Array(0)
  private isStale = false
  private gpu: BufferGpu | null = null
  private readonly toEye = new Cesium.Matrix4()
  private readonly camera = new Cesium.Cartesian3()

  constructor(private readonly usage: 'STATIC_DRAW' | 'DYNAMIC_DRAW') {}

  /** Makes room for the lamps and takes those that `fill` writes */
  write(count: number, capacity: number, fill: (data: Float32Array) => void): void {
    if (capacity * LAMP_STRIDE > this.data.length) this.data = new Float32Array(capacity * LAMP_STRIDE)
    this.count = count
    this.isStale = true
    if (count > 0) fill(this.data)
  }

  get capacity(): number {
    return this.data.length / LAMP_STRIDE
  }

  /** The command that draws the lamps as the camera stands now */
  commandFor(camera: Cesium.Camera, drawing: LampDrawing): DrawCommand {
    if (this.gpu && this.gpu.capacity < this.capacity) this.release()
    this.gpu ??= this.build(drawing)
    const { buffer, command } = this.gpu
    if (this.isStale) buffer.copyFromArrayView(this.data.subarray(0, this.count * LAMP_STRIDE), 0)
    this.isStale = false
    Cesium.Matrix4.multiplyByTranslation(camera.viewMatrix, this.origin, this.toEye)
    Cesium.Cartesian3.subtract(camera.positionWC, this.origin, this.camera)
    command.instanceCount = this.count
    return command
  }

  release(): void {
    this.gpu?.vertexArray.destroy()
    this.gpu = null
  }

  private build({ context, program, renderState, uniforms }: LampDrawing): BufferGpu {
    const { capacity } = this
    const usage = engine.BufferUsage[this.usage]
    const sizeInBytes = this.data.byteLength
    const buffer = engine.Buffer.createVertexBuffer({ context, sizeInBytes, usage })
    const vertexArray = lampVertexArray(context, buffer)
    const command = new engine.DrawCommand({
      owner: this,
      primitiveType: Cesium.PrimitiveType.TRIANGLE_STRIP,
      vertexArray,
      count: 4,
      instanceCount: 1,
      cull: false,
      occlude: false,
      // After every post-process stage, so haze and fog never grey a lamp.
      pass: engine.Pass.OVERLAY,
      shaderProgram: program,
      renderState,
      uniformMap: { ...uniforms, u_toEye: () => this.toEye, u_camera: () => this.camera },
    })
    this.isStale = true
    return { vertexArray, buffer, capacity, command }
  }
}

/**
 * The lamps of one viewer, as a Cesium primitive: a buffer of fixed ones, written once, and one of moving ones, written
 * in each frame, which are drawn over them. Places and directions are earth-fixed.
 *
 * Haze and fog dim each lamp by its own distance. None is drawn in the top-down view, without a logarithmic depth
 * buffer or while the scene picks. Clouds hide none: whoever places a lamp in or above a drawn layer dims it or leaves it
 * out. Put it before what is to be drawn over the lamps in `scene.primitives`.
 */
export class LampLayer {
  /** Called in each drawn frame with the sun's height in degrees, once the camera stands, to write the moving lamps */
  writeFrame: ((sunDeg: number) => void) | null = null
  private readonly fixed = new LampBuffer('STATIC_DRAW')
  private readonly moving = new LampBuffer('DYNAMIC_DRAW')
  private readonly groupGain: number[] = new Array(LAMP_GROUPS).fill(1)
  private drawing: LampDrawing | null = null
  private failed = false
  private destroyed = false
  private sunDeg = DAY_SUN_DEG
  private lastMs: number | null = null
  private timeS = 0
  private stepS = 0
  private readonly up = new Cesium.Cartesian3()
  private readonly viewport = new Cesium.Cartesian2()

  /**
   * @param viewer - The viewer the lamps are drawn in
   * @param isTopDown - Whether the view looks straight down
   */
  constructor(
    private readonly viewer: Cesium.Viewer,
    private readonly isTopDown: () => boolean,
  ) {
    const missing = missingPrivateField(viewer.scene)
    if (missing === null) return
    this.failed = true
    console.error(`[Lamps] Cesium's private field ${missing} is missing, so no lamps are drawn`)
  }

  /** Replaces the fixed lamps */
  setFixedLamps(lamps: readonly PlacedLamp[]): void {
    const { fixed } = this
    if (lamps.length === 0) fixed.release()
    else Cesium.Cartesian3.clone(lamps[0].place as Cesium.Cartesian3, fixed.origin)
    fixed.write(lamps.length, lamps.length, (data) => {
      for (const [index, lamp] of lamps.entries()) packLamp(data, index, lamp, fixed.origin)
    })
  }

  /**
   * Replaces the moving lamps
   *
   * @param count - How many there are, thrown light among them
   * @param fill - Packs each of them into the buffer, counted from the origin it is given
   */
  writeMovingLamps(count: number, fill: (data: Float32Array, origin: Vector) => void): void {
    const { moving } = this
    let capacity = Math.max(moving.capacity, LEAST_CAPACITY)
    while (capacity < count) capacity *= 2
    Cesium.Cartesian3.clone(this.viewer.camera.positionWC, moving.origin)
    moving.write(count, capacity, (data) => fill(data, moving.origin))
  }

  /** Sets how many times their light the lamps of a group have; 0 puts them out */
  setGroupGain(group: LampGroup, gain: number): void {
    this.groupGain[group] = gain
  }

  update(frame: PrivateFrame): void {
    if (this.failed || !frame.passes.render || frame.passes.pick) return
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

  private draw({ context, useLogDepth, commandList }: PrivateFrame): void {
    this.stepClock()
    if (this.isTopDown() || !useLogDepth || !this.depthTexture()) return
    this.prepare(context)
    this.writeFrame?.(this.sunDeg)
    for (const lamps of [this.fixed, this.moving]) {
      if (lamps.count > 0) commandList.push(lamps.commandFor(this.viewer.camera, this.drawingFor(context)))
    }
  }

  private stepClock(): void {
    const { timestamp } = getAircraftDataSource()
    this.stepS = frameStepS(timestamp, this.lastMs)
    this.lastMs = timestamp
    this.timeS = (timestamp / 1000) % FLASH_CLOCK_S
  }

  private prepare(context: PrivateContext): void {
    const { camera, scene } = this.viewer
    this.viewport.x = context.drawingBufferWidth
    this.viewport.y = context.drawingBufferHeight
    Cesium.Cartesian3.normalize(camera.positionWC, this.up)
    const sine = Cesium.Cartesian3.dot(this.up, context.uniformState.sunDirectionWC)
    this.sunDeg = scene.globe.enableLighting ? Cesium.Math.toDegrees(Cesium.Math.asinClamped(sine)) : DAY_SUN_DEG
  }

  private drawingFor(context: PrivateContext): LampDrawing {
    if (this.drawing) return this.drawing
    const program = lampProgram(context)
    // Held before it is linked, so that a shader that fails is freed.
    this.drawing = { context, program, renderState: lampRenderState(), uniforms: this.uniforms() }
    if (!program.allUniforms) throw new Error('The lamp shader did not link')
    return this.drawing
  }

  private depthTexture(): object | undefined {
    return (this.viewer.scene as unknown as PrivateScene)._view.globeDepth.depthStencilTexture
  }

  /** The app and the binoculars write the field of view here; the frustum's `fovy` depends on the window's shape */
  private fovDeg(): number {
    const { frustum } = this.viewer.camera
    const fov = frustum instanceof Cesium.PerspectiveFrustum ? frustum.fov : undefined
    return fov === undefined ? FOV_DEFAULT : Cesium.Math.toDegrees(fov)
  }

  private uniforms(): UniformMap {
    const haze = () => sceneHaze(this.viewer.scene)
    return {
      u_up: () => this.up,
      u_viewport: () => this.viewport,
      // Read as the command is drawn: Cesium replaces the texture after `update` when the view is resized.
      u_depth: () => this.depthTexture(),
      u_time: () => this.timeS,
      u_frameStep: () => this.stepS,
      u_threshold: () => eyeThresholdLux(this.sunDeg),
      u_viewGain: () => viewGain(this.fovDeg()),
      u_groupGain: () => this.groupGain,
      u_hazeOn: () => (haze()?.isDrawn() ? 1 : 0),
      u_hazeHeight: () => haze()?.haze.current().cameraHeightM ?? 0,
      u_visibility: () => 1 / (drawnFog()?.densityPerMeter ?? Number.POSITIVE_INFINITY),
      u_fogExtinction: () => drawnFog()?.extinction ?? 0,
      u_fogHeightScale: () => drawnFog()?.heightScaleM ?? 1,
      u_fogHeight: () => drawnFog()?.cameraHeightM ?? 0,
      u_size: () => LAMP_SIZE,
    }
  }

  private release(): void {
    this.fixed.release()
    this.moving.release()
    this.drawing?.program.destroy()
    this.drawing = null
  }
}
