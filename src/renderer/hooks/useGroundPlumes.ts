import * as Cesium from 'cesium'
import { useEffect } from 'react'
import { WEATHER_DAYLIGHT_END_SINE, WEATHER_DAYLIGHT_START_SINE } from '@/constants'
import { GROUND_PLUME_FS, GROUND_PLUME_VS } from '@/hooks/weather/groundPlume.glsl'
import { useSettingsStore } from '@/stores/settingsStore'
import { useWeatherStore } from '@/stores/weatherStore'
import type { GroundPlumeRun, GroundPlumesHandle } from '@/types/harness'
import { type Puff, puffsOf } from '@/utils/groundPlumes/puffs'
import { createRun, KT_MS, type RunStep, ramp, stepAt } from '@/utils/groundPlumes/run'
import { seededRandom } from '@/utils/lightning'
import { aircraftModelHeading } from '@/utils/modelOrientation'
import { stageFogDensity, stageFogTint } from '@/utils/weatherStage'

/** Distance between two heights of the ground read along the runway, metres */
const GROUND_STEP_M = 50
const GROUND_REACH_M = 3500
const NOISE_SIZE = 256
const PLUME_SEED = 787
/** Height of the test aircraft's origin above its wheels, metres */
const MODEL_ORIGIN_M = 2.6
/** Optical depth of the stage's fog over the visibility distance */
const FOG_EXTINCTION = Math.log(20)

interface GpuResource {
  destroy(): void
}

interface DrawCommand {
  instanceCount: number
}

interface PlumeProgram extends GpuResource {
  readonly allUniforms: object | undefined
}

/** Cesium's renderer classes: exported by the engine, absent from its types */
interface PrivateEngine {
  Buffer: { createVertexBuffer(options: object): unknown }
  BufferUsage: { STATIC_DRAW: number }
  DrawCommand: new (options: object) => DrawCommand
  Pass: { OVERLAY: number }
  RenderState: { fromCache(options: object): unknown }
  Sampler: new (options: object) => unknown
  ShaderProgram: { fromCache(options: object): PlumeProgram }
  ShaderSource: new (options: object) => unknown
  Texture: new (options: object) => GpuResource & { generateMipmap(): void }
  VertexArray: new (options: object) => GpuResource
}

const engine = Cesium as unknown as PrivateEngine

interface PrivateFrameState {
  passes: { render: boolean; pick: boolean }
  commandList: DrawCommand[]
  useLogDepth: boolean
  context: { uniformState: { sunDirectionWC: Cesium.Cartesian3 } }
}

interface PlumeGpu {
  vertexArray: GpuResource
  program: PlumeProgram
  noise: GpuResource
  command: DrawCommand
}

/** One octave of value noise that repeats after `cells` cells */
function noiseOctave(cells: number, random: () => number): (u: number, v: number) => number {
  const values = Float32Array.from({ length: cells * cells }, random)
  const at = (x: number, y: number): number => values[(y % cells) * cells + (x % cells)]
  return (u, v) => {
    const x = Math.floor(u * cells)
    const y = Math.floor(v * cells)
    const fx = ramp(0, 1, u * cells - x)
    const fy = ramp(0, 1, v * cells - y)
    const near = at(x, y) + (at(x + 1, y) - at(x, y)) * fx
    const far = at(x, y + 1) + (at(x + 1, y + 1) - at(x, y + 1)) * fx
    return near + (far - near) * fy
  }
}

/** Billowy noise that repeats: its value in red, its slope in green and blue */
function noisePixels(): Uint8Array {
  const random = seededRandom(PLUME_SEED)
  const octaves = [5, 11, 23, 47, 95].map((cells) => noiseOctave(cells, random))
  const heights = new Float32Array(NOISE_SIZE * NOISE_SIZE)
  for (let i = 0; i < heights.length; i++) {
    const u = (i % NOISE_SIZE) / NOISE_SIZE
    const v = Math.floor(i / NOISE_SIZE) / NOISE_SIZE
    heights[i] = octaves.reduce((sum, octave, index) => sum + octave(u, v) * 0.5 ** (index + 1), 0) / 0.96875
  }
  const pixels = new Uint8Array(heights.length * 4)
  const wrapped = (x: number, y: number): number =>
    heights[((y + NOISE_SIZE) % NOISE_SIZE) * NOISE_SIZE + ((x + NOISE_SIZE) % NOISE_SIZE)]
  for (let i = 0; i < heights.length; i++) {
    const x = i % NOISE_SIZE
    const y = Math.floor(i / NOISE_SIZE)
    pixels[i * 4] = 255 * heights[i]
    pixels[i * 4 + 1] = 127.5 + 127.5 * Math.max(Math.min((wrapped(x - 2, y) - wrapped(x + 2, y)) * 4, 1), -1)
    pixels[i * 4 + 2] = 127.5 + 127.5 * Math.max(Math.min((wrapped(x, y - 2) - wrapped(x, y + 2)) * 4, 1), -1)
    pixels[i * 4 + 3] = 255
  }
  return pixels
}

function createNoise(context: object): GpuResource {
  const texture = new engine.Texture({
    context,
    source: { width: NOISE_SIZE, height: NOISE_SIZE, arrayBufferView: noisePixels() },
    pixelFormat: Cesium.PixelFormat.RGBA,
    sampler: new engine.Sampler({
      wrapS: Cesium.WebGLConstants.REPEAT,
      wrapT: Cesium.WebGLConstants.REPEAT,
      minificationFilter: Cesium.TextureMinificationFilter.LINEAR_MIPMAP_LINEAR,
      magnificationFilter: Cesium.TextureMagnificationFilter.LINEAR,
    }),
  })
  texture.generateMipmap()
  return texture
}

/** The puffs as instance attributes, in the order they are drawn */
function createVertexArray(context: object, puffs: readonly Puff[], groundAt: (x: number) => number): GpuResource {
  const random = seededRandom(PLUME_SEED + 1)
  const columns = [0, 1, 2, 3].map(() => new Float32Array(puffs.length * 4))
  puffs.forEach((puff, i) => {
    const groundM = groundAt(puff.x)
    columns[0].set([puff.x, puff.y, puff.z, puff.birth], i * 4)
    columns[1].set([puff.vx, puff.vy, puff.vz, puff.lifeS], i * 4)
    columns[2].set([puff.fromM, puff.toM, puff.alpha, random()], i * 4)
    columns[3].set([puff.tauS, puff.gravity, groundM, puff.shade], i * 4)
  })
  const attribute = (index: number, typedArray: Float32Array, componentsPerAttribute: number) => ({
    index,
    vertexBuffer: engine.Buffer.createVertexBuffer({ context, typedArray, usage: engine.BufferUsage.STATIC_DRAW }),
    componentsPerAttribute,
    componentDatatype: Cesium.ComponentDatatype.FLOAT,
    instanceDivisor: index === 0 ? 0 : 1,
  })
  const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])
  return new engine.VertexArray({
    context,
    attributes: [attribute(0, quad, 2), ...columns.map((column, i) => attribute(i + 1, column, 4))],
  })
}

/** Premultiplied colour over the finished picture; the shader tests the depth itself */
function createRenderState(): unknown {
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

function createProgram(context: object, logDepth: boolean): PlumeProgram {
  const defines = logDepth ? ['LOG_DEPTH'] : []
  const program = engine.ShaderProgram.fromCache({
    context,
    vertexShaderSource: new engine.ShaderSource({ defines, sources: [GROUND_PLUME_VS] }),
    fragmentShaderSource: new engine.ShaderSource({ defines, sources: [GROUND_PLUME_FS] }),
    attributeLocations: { corner: 0, born: 1, motion: 2, size: 3, nature: 4 },
  })
  if (!program.allUniforms) throw new Error('the ground plume shader cannot be checked')
  return program
}

/** A staged run: the aircraft's steps, the puffs they leave and the runway's axes */
class StagedRun {
  readonly run: RunStep[]
  readonly puffs: Puff[]
  readonly runToFixed: Cesium.Matrix4
  readonly wind = new Cesium.Cartesian2()
  private readonly grounds: number[]
  private readonly headingDeg: number
  private readonly scratch = new Cesium.Cartesian3()

  constructor(viewer: Cesium.Viewer, options: GroundPlumeRun) {
    const { from, to } = options
    const origin = Cesium.Cartesian3.fromDegrees(from.lon, from.lat, 0)
    const east = Cesium.Math.toRadians(to.lon - from.lon) * Math.cos(Cesium.Math.toRadians(from.lat))
    const heading = Math.atan2(east, Cesium.Math.toRadians(to.lat - from.lat))
    this.headingDeg = Cesium.Math.toDegrees(heading)
    const enu = Cesium.Transforms.eastNorthUpToFixedFrame(origin)
    const turn = Cesium.Matrix3.fromRotationZ(Math.PI / 2 - heading)
    this.runToFixed = Cesium.Matrix4.multiplyByMatrix3(enu, turn, new Cesium.Matrix4())
    this.grounds = this.readGround(viewer)
    const blowsTo = Cesium.Math.toRadians(options.windFromDeg + 180) - heading
    this.wind.x = Math.cos(blowsTo) * options.windKt * KT_MS
    this.wind.y = -Math.sin(blowsTo) * options.windKt * KT_MS
    this.run = createRun(options.run, options.startM)
    this.puffs = puffsOf(this.run, options, options.run === 'taxi', seededRandom(PLUME_SEED))
    this.sortFarFirst(viewer)
  }

  /** Heights of the ground along the runway in its own axes, so that the curve of the globe is in them */
  private readGround(viewer: Cesium.Viewer): number[] {
    const fixedToRun = Cesium.Matrix4.inverseTransformation(this.runToFixed, new Cesium.Matrix4())
    const grounds: number[] = []
    for (let x = 0; x <= GROUND_REACH_M; x += GROUND_STEP_M) {
      const place = Cesium.Cartesian3.fromElements(x, 0, 0)
      const at = Cesium.Cartographic.fromCartesian(Cesium.Matrix4.multiplyByPoint(this.runToFixed, place, place))
      const height = viewer.scene.globe.getHeight(at)
      if (height === undefined) throw new Error(`the ground ${x} m along the runway is not loaded`)
      const ground = Cesium.Cartesian3.fromRadians(at.longitude, at.latitude, height)
      grounds.push(Cesium.Matrix4.multiplyByPoint(fixedToRun, ground, ground).z)
    }
    return grounds
  }

  readonly groundAt = (x: number): number => {
    const place = Math.min(Math.max(x / GROUND_STEP_M, 0), this.grounds.length - 1.001)
    const index = Math.floor(place)
    return this.grounds[index] + (this.grounds[index + 1] - this.grounds[index]) * (place - index)
  }

  private sortFarFirst(viewer: Cesium.Viewer): void {
    const fixedToRun = Cesium.Matrix4.inverseTransformation(this.runToFixed, new Cesium.Matrix4())
    const eye = Cesium.Matrix4.multiplyByPoint(fixedToRun, viewer.camera.positionWC, new Cesium.Cartesian3())
    const far = (puff: Puff): number => Math.hypot(puff.x - eye.x, puff.y - eye.y)
    this.puffs.sort((a, b) => far(b) - far(a))
  }

  /** The middle of the aircraft at a time, its wheels on the ground, in the globe's axes */
  placeAt(t: number, result: Cesium.Cartesian3): Cesium.Cartesian3 {
    const step = stepAt(this.run, t)
    Cesium.Cartesian3.fromElements(step.x, 0, this.groundAt(step.x) + step.h, this.scratch)
    return Cesium.Matrix4.multiplyByPoint(this.runToFixed, this.scratch, result)
  }

  matrixAt(t: number): Cesium.Matrix4 {
    const { pitchDeg } = stepAt(this.run, t)
    const hpr = new Cesium.HeadingPitchRoll(
      aircraftModelHeading(this.headingDeg, 0),
      -Cesium.Math.toRadians(pitchDeg),
      0,
    )
    const place = this.placeAt(t, new Cesium.Cartesian3())
    const up = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(place, this.scratch)
    Cesium.Cartesian3.add(place, Cesium.Cartesian3.multiplyByScalar(up, MODEL_ORIGIN_M, up), place)
    return Cesium.Transforms.headingPitchRollToFixedFrame(place, hpr)
  }
}

/** The staged clouds of one viewer, as a Cesium primitive */
class GroundPlumePrimitive {
  private staged: StagedRun | null = null
  private gpu: PlumeGpu | null = null
  private model: Cesium.Model | null = null
  private isShown = true
  private heldS: number | null = null
  private startedMs = 0
  private timeS = 0
  private failed = false
  private destroyed = false
  private readonly runToEye = new Cesium.Matrix4()
  private readonly upEye = new Cesium.Cartesian3()
  private readonly sunEye = new Cesium.Cartesian3()
  private readonly sunColor = new Cesium.Cartesian3()
  private readonly ambient = new Cesium.Cartesian3()
  private readonly fogColor = new Cesium.Cartesian3()
  private fogPerM = 0

  constructor(private readonly viewer: Cesium.Viewer) {}

  readonly handle: GroundPlumesHandle = {
    play: (options) => {
      this.releaseGpu()
      this.failed = false
      this.staged = new StagedRun(this.viewer, options)
      this.model = this.findModel()
      this.startedMs = performance.now()
      this.timeS = this.staged.run[0].t
      return { from: this.timeS, to: this.staged.run[this.staged.run.length - 1].t, puffs: this.staged.puffs.length }
    },
    hold: (seconds) => {
      this.heldS = seconds
    },
    show: (isShown) => {
      this.isShown = isShown
    },
    aircraftAt: (seconds) => {
      if (!this.staged) throw new Error('no run is staged')
      const { x, y, z } = this.staged.placeAt(seconds, new Cesium.Cartesian3())
      const step = stepAt(this.staged.run, seconds)
      return { x, y, z, step }
    },
    state: () => ({ timeS: this.timeS, failed: this.failed, hasModel: this.model !== null }),
  }

  /** The test aircraft: the last model added to the scene */
  private findModel(): Cesium.Model | null {
    const { primitives } = this.viewer.scene
    for (let i = primitives.length - 1; i >= 0; i--) {
      const item = primitives.get(i)
      if (item instanceof Cesium.Model) return item
    }
    return null
  }

  update(frame: PrivateFrameState): void {
    const { staged } = this
    if (!staged || this.failed || !frame.passes.render || frame.passes.pick) return
    try {
      this.timeS = this.heldS ?? staged.run[0].t + (performance.now() - this.startedMs) / 1000
      if (this.model && !this.model.isDestroyed()) this.model.modelMatrix = staged.matrixAt(this.timeS)
      if (!this.isShown || !this.depthTexture()) return
      this.gpu ??= this.buildGpu(frame, staged)
      this.prepare(frame, staged)
      frame.commandList.push(this.gpu.command)
    } catch (error) {
      this.failed = true
      console.error('[GroundPlumes] Drawing the clouds behind aircraft failed, so none is drawn:', error)
      this.releaseGpu()
    }
  }

  isDestroyed(): boolean {
    return this.destroyed
  }

  destroy(): void {
    this.destroyed = true
    this.releaseGpu()
  }

  private depthTexture(): object | undefined {
    const scene = this.viewer.scene as unknown as { _view: { globeDepth?: { depthStencilTexture?: object } } }
    return scene._view.globeDepth?.depthStencilTexture
  }

  private prepare(frame: PrivateFrameState, staged: StagedRun): void {
    const { viewMatrix } = this.viewer.camera
    Cesium.Matrix4.multiplyTransformation(viewMatrix, staged.runToFixed, this.runToEye)
    Cesium.Matrix4.multiplyByPointAsVector(this.runToEye, Cesium.Cartesian3.UNIT_Z, this.upEye)
    const sun = frame.context.uniformState.sunDirectionWC
    Cesium.Matrix4.multiplyByPointAsVector(viewMatrix, sun, this.sunEye)
    this.light(Cesium.Cartesian3.dot(this.sunEye, this.upEye))
  }

  /** Colours of the light at this height of the sun and under these clouds, and the fog in front */
  private light(sunSine: number): void {
    const { cloudLayers, currentMetar } = useWeatherStore.getState()
    const { showBabylonFog, fogIntensity, visibilityScale } = useSettingsStore.getState().weather
    const cover = cloudLayers.reduce((most, layer) => Math.max(most, layer.coverage), 0)
    const day = ramp(WEATHER_DAYLIGHT_START_SINE, WEATHER_DAYLIGHT_END_SINE, sunSine)
    const sun = ramp(-0.03, 0.12, sunSine) * (1 - 0.85 * ramp(0.5, 0.9, cover))
    const high = ramp(0, 0.3, sunSine)
    const white = this.snowWhite(sunSine, cover)
    // Without the sun the sky lights the cloud from all sides.
    const shade = white * (0.78 + 0.3 * (1 - sun))
    Cesium.Cartesian3.fromElements(
      (0.92 + 0.03 * (1 - sun)) * shade,
      0.985 * shade,
      (1.07 - 0.04 * cover) * shade,
      this.ambient,
    )
    const warm = 0.85 * white * sun
    Cesium.Cartesian3.fromElements(
      (0.42 - 0.06 * high) * warm,
      (0.28 + 0.08 * high) * warm,
      (0.16 + 0.18 * high) * warm,
      this.sunColor,
    )
    const tint = stageFogTint(null)
    const fogLevel = 0.08 + 0.92 * day
    Cesium.Cartesian3.fromElements(tint[0] * fogLevel, tint[1] * fogLevel, tint[2] * fogLevel, this.fogColor)
    const density = showBabylonFog ? stageFogDensity(Number(currentMetar?.visib ?? 10), visibilityScale) : 0
    this.fogPerM = density * FOG_EXTINCTION * fogIntensity
  }

  /** How bright level snow is: it follows the darkening of the imagery at night, as the snow cover does */
  private snowWhite(sunSine: number, cover: number): number {
    const { imageryLayers } = this.viewer
    const imagery = imageryLayers.length > 0 ? imageryLayers.get(0).brightness : 1
    const height = Cesium.Math.clamp(sunSine / 0.25, 0, 1)
    const night = Cesium.Math.clamp((1 - imagery) / 0.6, 0, 1)
    return 0.87 * imagery * (0.84 + 0.16 * height + 0.35 * night) * (1 - 0.12 * cover)
  }

  private buildGpu(frame: PrivateFrameState, staged: StagedRun): PlumeGpu {
    const { context, useLogDepth } = frame
    const program = createProgram(context, useLogDepth)
    const vertexArray = createVertexArray(context, staged.puffs, staged.groundAt)
    const noise = createNoise(context)
    const command = new engine.DrawCommand({
      owner: this,
      primitiveType: Cesium.PrimitiveType.TRIANGLE_STRIP,
      vertexArray,
      count: 4,
      instanceCount: staged.puffs.length,
      cull: false,
      occlude: false,
      pass: engine.Pass.OVERLAY,
      shaderProgram: program,
      renderState: createRenderState(),
      uniformMap: {
        u_time: () => this.timeS,
        u_wind: () => staged.wind,
        u_runToEye: () => this.runToEye,
        u_upEye: () => this.upEye,
        u_depth: () => this.depthTexture(),
        u_noise: () => noise,
        u_sunEye: () => this.sunEye,
        u_sunColor: () => this.sunColor,
        u_ambient: () => this.ambient,
        u_fogColor: () => this.fogColor,
        u_fogPerM: () => this.fogPerM,
      },
    })
    return { program, vertexArray, noise, command }
  }

  private releaseGpu(): void {
    const { gpu } = this
    this.gpu = null
    gpu?.vertexArray.destroy()
    gpu?.program.destroy()
    gpu?.noise.destroy()
  }
}

const plumesByViewer = new WeakMap<Cesium.Viewer, GroundPlumePrimitive>()

/**
 * The staged clouds of a viewer, for the test hook.
 *
 * @throws Error for a viewer without them
 */
export function groundPlumesHandle(viewer: Cesium.Viewer): GroundPlumesHandle {
  const primitive = plumesByViewer.get(viewer)
  if (!primitive) throw new Error('TowerCab agent harness: this viewer has no ground plumes')
  return primitive.handle
}

/**
 * Draws the snow, mist and spray that one staged aircraft throws up, after the weather stage and before the rain.
 *
 * @param viewer - Cesium viewer of this viewport
 * @param isOff - Whether the view draws none: an inset or the top-down view
 */
export function useGroundPlumes(viewer: Cesium.Viewer | null, isOff: boolean): void {
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || isOff) return
    const primitive = new GroundPlumePrimitive(viewer)
    viewer.scene.primitives.add(primitive)
    plumesByViewer.set(viewer, primitive)
    return () => {
      plumesByViewer.delete(viewer)
      if (!viewer.isDestroyed()) viewer.scene.primitives.remove(primitive)
    }
  }, [viewer, isOff])
}
