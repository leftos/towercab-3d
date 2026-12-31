import * as Cesium from 'cesium'
import { useEffect, useRef } from 'react'
import { lightningStrength } from '@/hooks/useLightning'
import { CabGlass, drawsGlass, type GlassWeather } from '@/hooks/weather/cabGlass'
import { PRECIPITATION_FS, PRECIPITATION_VS } from '@/hooks/weather/precipitation.glsl'
import { rainShare } from '@/hooks/weather/rainShare'
import { useAirportStore } from '@/stores/airportStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useWeatherStore } from '@/stores/weatherStore'
import type { PrecipitationState } from '@/types'
import { cabBoundsOf, cabMiddle } from '@/utils/cabBounds'
import { seededRandom } from '@/utils/lightning'
import {
  createDropRamp,
  createDropWind,
  DROP_CLASSES,
  type DropTargets,
  dropFrameSeconds,
  dropTargets,
  insetDropShare,
  MAX_DROPS,
  rainDropDiameterMm,
  rainFallSpeed,
  snowFallSpeed,
  stepDropRamp,
  stepDropWind,
} from '@/utils/precipitationDrops'
import { getTowerPosition } from '@/utils/towerHeight'
import { weatherLevel } from '@/utils/weatherLight'
import { weatherStageQuality } from '@/utils/weatherStage'

/** Sizes of the three boxes of drops round the camera, metres */
const BOX_SIZES_M = [24, 40, 72] as const

/** The dry cylinder round the middle of the tower cab: radius, and reach below and above the tower viewpoint, metres */
const CAB_RADIUS_M = 7
const CAB_BELOW_M = 6
const CAB_ABOVE_M = 5

/** Level distance the cab's middle moves before the drops' axes are set up again, metres */
const MIDDLE_TOLERANCE_M = 0.01

/** Colour a full flash adds to the drops, 0 to 1 */
const FLASH_COLOR = [0.8, 0.87, 1.0] as const

/** Without an airport, distance the camera moves before the drops' axes are set up again, metres */
const FREE_FRAME_REACH_M = 20_000

/** Seed of the drops' places in their boxes, the same in every run */
const PLACEMENT_SEED = 12345

/** How one kind of drop looks */
interface DropLook {
  /** Time a drop's streak covers, seconds */
  exposureS: number
  /** Share by which sizes vary round their class */
  sizeVariation: number
  /** Narrowest a drop is drawn, pixels */
  minWidthPx: number
  /** Opacity, 0 to 1 */
  alpha: number
  /** Power of the drop's share of the pixels it is widened to */
  coveragePower: number
  /** Sideways sway, metres */
  swayM: number
  /** How much darker the edge of a flake is, 0 to 1 */
  rim: number
  /** Colour in daylight, 0 to 1 */
  color: readonly [number, number, number]
  /** Share of the colour left at night, 0 to 1 */
  nightLevel: number
  /** Diameter of a class, metres */
  diameterM: (rateMmH: number, dropClass: number) => number
  /** Fall speed of a class, metres a second */
  fallMs: (rateMmH: number, dropClass: number) => number
}

const RAIN_LOOK: DropLook = {
  exposureS: 1 / 30,
  sizeVariation: 0,
  minWidthPx: 1.4,
  alpha: 0.6,
  coveragePower: 0.35,
  swayM: 0,
  rim: 0,
  color: [0.8, 0.84, 0.9],
  nightLevel: 0.3,
  diameterM: (rateMmH, dropClass) => rainDropDiameterMm(rateMmH, dropClass) / 1000,
  fallMs: (rateMmH, dropClass) => rainFallSpeed(rainDropDiameterMm(rateMmH, dropClass)),
}

/** Mean diameter of a snow flake, metres */
const SNOW_FLAKE_DIAMETER_M = 0.022

const SNOW_LOOK: DropLook = {
  exposureS: 1 / 800,
  sizeVariation: 0.4,
  minWidthPx: 1.5,
  alpha: 0.95,
  coveragePower: 0.6,
  swayM: 0.25,
  rim: 0.3,
  color: [0.96, 0.97, 1],
  nightLevel: 0.4,
  diameterM: () => SNOW_FLAKE_DIAMETER_M,
  fallMs: (_rateMmH, dropClass) => snowFallSpeed(dropClass),
}

/** The part of Cesium's private draw command used here */
interface DrawCommand {
  instanceCount: number
}

interface GpuResource {
  destroy(): void
}

interface ShaderProgram extends GpuResource {
  /** Reading it links the program */
  readonly allUniforms: object | undefined
}

/** Cesium's renderer classes: exported by the engine, absent from its types */
interface PrivateEngine {
  Buffer: { createVertexBuffer(options: object): unknown }
  BufferUsage: { STATIC_DRAW: number }
  DrawCommand: new (options: object) => DrawCommand
  Pass: { OVERLAY: number | undefined }
  RenderState: { fromCache(options: object): unknown }
  Sampler: unknown
  ShaderProgram: { fromCache(options: object): ShaderProgram }
  ShaderSource: new (options: object) => unknown
  Texture: unknown
  VertexArray: new (options: object) => GpuResource
}

const engine = Cesium as unknown as PrivateEngine

interface PrivateContext {
  uniformState: { sunDirectionWC: Cesium.Cartesian3 }
  drawingBufferWidth: number
  drawingBufferHeight: number
  _gl: object
  createViewportQuadCommand: () => unknown
}

interface PrivateFrameState {
  passes: { render: boolean; pick: boolean }
  commandList: DrawCommand[]
  useLogDepth: boolean
  context: PrivateContext
}

interface PrivateScene {
  _view: { globeDepth: { depthStencilTexture: object | undefined } }
}

type Incomplete<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends object
    ? { [K in keyof T]?: Incomplete<T[K]> }
    : T

type PrivateFieldCheck = (scene: Incomplete<PrivateScene>, frame: Incomplete<PrivateFrameState>) => boolean

const engineField = (name: keyof PrivateEngine): [string, PrivateFieldCheck] => [
  `Cesium.${name}`,
  () => engine[name] !== undefined,
]

/** Every private field a frame reads, and whether it is there: all of them for the drops, and those only the cab glass needs */
const PRIVATE_FIELDS: Readonly<Record<'drops' | 'glass', ReadonlyArray<[string, PrivateFieldCheck]>>> = {
  drops: [
    engineField('Buffer'),
    engineField('BufferUsage'),
    engineField('DrawCommand'),
    engineField('Pass'),
    ['Cesium.Pass.OVERLAY', () => engine.Pass.OVERLAY !== undefined],
    engineField('RenderState'),
    engineField('ShaderProgram'),
    engineField('ShaderSource'),
    engineField('VertexArray'),
    ['frameState.passes', (_scene, frame) => frame.passes !== undefined],
    ['frameState.commandList', (_scene, frame) => frame.commandList !== undefined],
    ['frameState.useLogDepth', (_scene, frame) => frame.useLogDepth !== undefined],
    [
      'frameState.context.uniformState.sunDirectionWC',
      (_scene, frame) => frame.context?.uniformState?.sunDirectionWC !== undefined,
    ],
    ['frameState.context.drawingBufferWidth', (_scene, frame) => frame.context?.drawingBufferWidth !== undefined],
    ['frameState.context.drawingBufferHeight', (_scene, frame) => frame.context?.drawingBufferHeight !== undefined],
    [
      'scene._view.globeDepth.depthStencilTexture',
      // A new viewer has the field before it has the texture.
      (scene) => scene._view?.globeDepth !== undefined && 'depthStencilTexture' in scene._view.globeDepth,
    ],
  ],
  glass: [
    engineField('Sampler'),
    engineField('Texture'),
    ['frameState.context._gl', (_scene, frame) => frame.context?._gl !== undefined],
    [
      'frameState.context.createViewportQuadCommand',
      (_scene, frame) => frame.context?.createViewportQuadCommand !== undefined,
    ],
  ],
}

function missingPrivateField(
  part: keyof typeof PRIVATE_FIELDS,
  scene: PrivateScene,
  frame: PrivateFrameState,
): string | null {
  for (const [name, isThere] of PRIVATE_FIELDS[part]) {
    if (!isThere(scene as Incomplete<PrivateScene>, frame as Incomplete<PrivateFrameState>)) return name
  }
  return null
}

/** Where a value sits in a box that repeats every `size` */
function wrap(value: number, size: number): number {
  return ((value % size) + size) % size
}

/** The drops of one kind: how many, how they move and the uniforms only they have */
class DropField {
  readonly ramp = createDropRamp()
  /** Drops to draw this frame */
  count = 0
  command: DrawCommand | null = null
  /** Velocity, metres a second, and diameter, metres, of each class */
  readonly classes = Array.from({ length: DROP_CLASSES }, () => new Cesium.Cartesian4())
  /** Offset of each box and class, metres */
  readonly offsets = Array.from({ length: BOX_SIZES_M.length * DROP_CLASSES }, () => new Cesium.Cartesian3())
  readonly color = new Cesium.Cartesian3()
  readonly shape: Cesium.Cartesian4
  readonly coverage: Cesium.Cartesian2
  private readonly fallenM = new Float64Array(DROP_CLASSES)

  constructor(readonly look: DropLook) {
    this.shape = new Cesium.Cartesian4(look.exposureS, look.sizeVariation, look.minWidthPx, look.alpha)
    this.coverage = new Cesium.Cartesian2(look.coveragePower, look.swayM)
  }

  fall(dtS: number, eastMs: number, northMs: number): void {
    const { look, ramp } = this
    for (let k = 0; k < DROP_CLASSES; k++) {
      const fallMs = look.fallMs(ramp.rateMmH, k)
      this.fallenM[k] += fallMs * dtS
      const diameterM = look.diameterM(ramp.rateMmH, k)
      Cesium.Cartesian4.fromElements(eastMs, northMs, -fallMs, diameterM, this.classes[k])
    }
  }

  /** Puts the boxes round the camera, so that the drops keep their place in the world as it moves */
  place(camera: Cesium.Cartesian3, driftEastM: number, driftNorthM: number): void {
    for (let b = 0; b < BOX_SIZES_M.length; b++) {
      const size = BOX_SIZES_M[b]
      for (let k = 0; k < DROP_CLASSES; k++) {
        const offset = this.offsets[b * DROP_CLASSES + k]
        offset.x = wrap(driftEastM - camera.x, size)
        offset.y = wrap(driftNorthM - camera.y, size)
        offset.z = wrap(-this.fallenM[k] - camera.z, size)
      }
    }
  }

  light(dayLevel: number, flash: number): void {
    const { color, nightLevel } = this.look
    const level = nightLevel + (1 - nightLevel) * dayLevel
    this.color.x = Math.min(color[0] * level + FLASH_COLOR[0] * flash, 1)
    this.color.y = Math.min(color[1] * level + FLASH_COLOR[1] * flash, 1)
    this.color.z = Math.min(color[2] * level + FLASH_COLOR[2] * flash, 1)
  }
}

type AirportState = ReturnType<typeof useAirportStore.getState>

/**
 * The east-north-up axes the drops fall in: at the middle of the cab round the tower viewpoint, or at the
 * viewpoint without one, and without an airport near the camera
 */
export class DropAxes {
  readonly up = new Cesium.Cartesian3()
  readonly enuToFixedRotation = new Cesium.Matrix3()
  readonly fixedToEnu = new Cesium.Matrix4()
  /** Whether the axes stand at a tower, with a cab to keep dry */
  atTower = false
  private readonly origin = new Cesium.Cartesian3()
  private readonly viewpoint = new Cesium.Cartesian3()
  private readonly viewpointUp = new Cesium.Cartesian3()
  private readonly middle = new Cesium.Cartesian3()
  private readonly enuToFixed = new Cesium.Matrix4()
  private isSet = false
  private airport: AirportState['currentAirport'] = null
  private towerHeight: AirportState['towerHeight'] | null = null
  private customPosition: AirportState['customTowerPosition'] | null = null

  update(cameraWC: Cesium.Cartesian3, bounds: Cesium.BoundingSphere | null): void {
    const state = useAirportStore.getState()
    if (state.currentAirport) this.followTower(state, state.currentAirport, bounds)
    else this.followCamera(cameraWC)
  }

  private followTower(
    state: AirportState,
    airport: NonNullable<AirportState['currentAirport']>,
    bounds: Cesium.BoundingSphere | null,
  ): void {
    const { towerHeight, customTowerPosition } = state
    const isSameTower = this.airport === airport && this.towerHeight === towerHeight
    const isSame = this.atTower && isSameTower && this.customPosition === customTowerPosition
    if (!isSame) this.placeViewpoint(state, airport)
    const middle = cabMiddle(this.viewpoint, this.viewpointUp, bounds, this.middle)
    if (isSame && Cesium.Cartesian3.distance(middle, this.origin) <= MIDDLE_TOLERANCE_M) return
    Cesium.Cartesian3.clone(middle, this.origin)
    this.atTower = true
    this.setAxes()
  }

  private placeViewpoint(state: AirportState, airport: NonNullable<AirportState['currentAirport']>): void {
    const { towerHeight, customTowerPosition } = state
    this.airport = airport
    this.towerHeight = towerHeight
    this.customPosition = customTowerPosition
    const { longitude, latitude, height } = getTowerPosition(airport, towerHeight, customTowerPosition ?? undefined)
    Cesium.Cartesian3.fromDegrees(longitude, latitude, height, undefined, this.viewpoint)
    Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(this.viewpoint, this.viewpointUp)
  }

  private followCamera(cameraWC: Cesium.Cartesian3): void {
    const isNear = this.isSet && Cesium.Cartesian3.distance(cameraWC, this.origin) < FREE_FRAME_REACH_M
    if (!this.atTower && isNear) return
    Cesium.Cartesian3.clone(cameraWC, this.origin)
    this.atTower = false
    this.setAxes()
  }

  private setAxes(): void {
    Cesium.Transforms.eastNorthUpToFixedFrame(this.origin, undefined, this.enuToFixed)
    Cesium.Matrix4.inverseTransformation(this.enuToFixed, this.fixedToEnu)
    Cesium.Matrix4.getMatrix3(this.enuToFixed, this.enuToFixedRotation)
    Cesium.Matrix3.getColumn(this.enuToFixedRotation, 2, this.up)
    this.isSet = true
  }
}

/**
 * Finds the camera in the drops' axes, and the dry cylinder round their origin: the middle of the cab the
 * viewer's scenery holds round the tower viewpoint, or the viewpoint without one.
 *
 * @param axes - Brought up to date for this camera
 * @param viewer - The viewer whose camera is placed
 * @param cameraEnu - Receives the camera's place in the axes, metres
 * @param cab - Receives the cab's radius, its reach below and above, metres, and 1 while the camera is inside it, else 0
 */
export function placeCab(
  axes: DropAxes,
  viewer: Cesium.Viewer,
  cameraEnu: Cesium.Cartesian3,
  cab: Cesium.Cartesian4,
): void {
  const cameraWC = viewer.camera.positionWC
  axes.update(cameraWC, cabBoundsOf(viewer))
  Cesium.Matrix4.multiplyByPoint(axes.fixedToEnu, cameraWC, cameraEnu)
  const inCab =
    axes.atTower &&
    Math.hypot(cameraEnu.x, cameraEnu.y) < CAB_RADIUS_M &&
    cameraEnu.z > -CAB_BELOW_M &&
    cameraEnu.z < CAB_ABOVE_M
  Cesium.Cartesian4.fromElements(CAB_RADIUS_M, CAB_BELOW_M, CAB_ABOVE_M, inCab ? 1 : 0, cab)
}

/** The quad and the drops' random places, shared by rain and snow */
function createVertexArray(context: PrivateContext): GpuResource {
  const random = seededRandom(PLACEMENT_SEED)
  const seeds = new Float32Array(MAX_DROPS * 4)
  const props = new Float32Array(MAX_DROPS * 3)
  for (let i = 0; i < MAX_DROPS; i++) {
    for (let j = 0; j < 4; j++) seeds[i * 4 + j] = random()
    props[i * 3] = Math.floor(random() * DROP_CLASSES)
    props[i * 3 + 1] = i % BOX_SIZES_M.length
    props[i * 3 + 2] = random() * 2 * Math.PI
  }
  const attribute = (index: number, typedArray: Float32Array, componentsPerAttribute: number, perDrop: boolean) => ({
    index,
    vertexBuffer: engine.Buffer.createVertexBuffer({ context, typedArray, usage: engine.BufferUsage.STATIC_DRAW }),
    componentsPerAttribute,
    componentDatatype: Cesium.ComponentDatatype.FLOAT,
    instanceDivisor: perDrop ? 1 : 0,
  })
  const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])
  return new engine.VertexArray({
    context,
    attributes: [attribute(0, quad, 2, false), attribute(1, seeds, 4, true), attribute(2, props, 3, true)],
  })
}

function createShaderProgram(context: PrivateContext, logDepth: boolean): ShaderProgram {
  const defines = logDepth ? ['LOG_DEPTH'] : []
  return engine.ShaderProgram.fromCache({
    context,
    vertexShaderSource: new engine.ShaderSource({ defines, sources: [PRECIPITATION_VS] }),
    fragmentShaderSource: new engine.ShaderSource({ defines, sources: [PRECIPITATION_FS] }),
    attributeLocations: { corner: 0, seed: 1, props: 2 },
  })
}

/**
 * Compiles and links a program now. Left to itself Cesium does so at the first draw, where a
 * shader that fails stops the whole view.
 *
 * @throws Error when the shader does not compile or link, or Cesium no longer links on this read
 */
function linkProgram(program: ShaderProgram): void {
  if (!program.allUniforms) throw new Error('ShaderProgram.allUniforms is missing, so the shader cannot be checked')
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

/** What is on the graphics card while there are drops */
interface DropGpu {
  vertexArray: GpuResource
  program: ShaderProgram | null
  logDepth: boolean
}

/**
 * The rain and snow of one viewer, as a Cesium primitive: `scene.primitives` calls `update`
 * once a frame, and `destroy` when it is removed or the scene goes.
 */
class PrecipitationPrimitive {
  private readonly rain = new DropField(RAIN_LOOK)
  private readonly snow = new DropField(SNOW_LOOK)
  private readonly fields = [this.rain, this.snow]
  private readonly wind = createDropWind()
  private readonly axes = new DropAxes()
  private gpu: DropGpu | null = null
  private lastMs: number | null = null
  private timeS = 0
  /** Whether the weather has drops, also while the camera is above the clouds and none is drawn */
  private isRaining = false
  /** How much daylight there is, from `weatherLevel` */
  private dayLevel = 1
  private loggedMissing = false
  private failed = false
  private destroyed = false
  private targets: DropTargets | null = null
  private targetsOf: PrecipitationState | null = null
  private targetsSlider = 0
  private targetsShare = 0

  private readonly boxes = new Cesium.Cartesian3(...BOX_SIZES_M)
  private readonly cab = new Cesium.Cartesian4()
  private readonly cameraEnu = new Cesium.Cartesian3()
  private readonly enuToEye = new Cesium.Matrix3()
  private readonly viewport = new Cesium.Cartesian2()
  private readonly glass: CabGlass | null
  private readonly glassWeather: GlassWeather = {
    isOn: false,
    rateMmH: 0,
    wind: useWeatherStore.getState().wind,
    airportIcao: null,
    fetchTimeMs: 0,
    isOverridden: false,
  }

  /**
   * @param viewer - The viewer the drops are drawn in
   * @param view - What the viewport asks of its drops
   */
  constructor(
    private readonly viewer: Cesium.Viewer,
    private readonly view: PrecipitationView,
  ) {
    this.glass = view.isInset ? null : this.createGlass()
  }

  private createGlass(): CabGlass {
    const { viewer, enuToEye, cameraEnu, cab } = this
    return new CabGlass(viewer, { enuToEye, cameraEnu, cab, depthTexture: () => this.depthTexture() }, (frame) =>
      missingPrivateField('glass', viewer.scene as unknown as PrivateScene, frame as PrivateFrameState),
    )
  }

  update(frame: PrivateFrameState): void {
    if (this.failed || (frame.passes && (!frame.passes.render || frame.passes.pick))) return
    try {
      this.step()
      this.draw(frame)
    } catch (error) {
      this.failed = true
      console.error('[Precipitation] Drawing rain and snow failed, so none is drawn:', error)
      this.releaseGpu()
      this.glass?.release()
    }
  }

  isDestroyed(): boolean {
    return this.destroyed
  }

  destroy(): void {
    this.destroyed = true
    this.releaseGpu()
    this.glass?.destroy()
  }

  private currentTargets(): DropTargets {
    const { precipitation } = useWeatherStore.getState()
    const { precipitationIntensity: slider, stageQuality } = useSettingsStore.getState().weather
    const share = weatherStageQuality(stageQuality).precipitationShare * this.view.dropShare()
    if (
      !this.targets ||
      this.targetsOf !== precipitation ||
      this.targetsSlider !== slider ||
      this.targetsShare !== share
    ) {
      this.targets = dropTargets(precipitation, slider, share)
      this.targetsOf = precipitation
      this.targetsSlider = slider
      this.targetsShare = share
    }
    return this.targets
  }

  private step(): void {
    const nowMs = performance.now()
    const dtS = this.lastMs === null ? 0 : dropFrameSeconds(nowMs - this.lastMs)
    this.lastMs = nowMs
    const targets = this.currentTargets()
    stepDropRamp(this.rain.ramp, targets.rain, dtS)
    stepDropRamp(this.snow.ramp, targets.snow, dtS)
    const { wind } = useWeatherStore.getState()
    placeCab(this.axes, this.viewer, this.cameraEnu, this.cab)
    this.stepGlass(targets.rain.rateMmH, dtS)
    const rainCount = Math.round(this.rain.ramp.count)
    // One kind can thin out while the other builds up.
    const snowCount = Math.min(Math.round(this.snow.ramp.count), MAX_DROPS - rainCount)
    this.isRaining = rainCount + snowCount > 0
    const share = rainShare(this.viewer, targets.rain.count + targets.snow.count > 0)
    this.rain.count = Math.round(rainCount * share)
    this.snow.count = Math.round(snowCount * share)
    if (this.rain.count + this.snow.count === 0) return
    this.timeS += dtS
    stepDropWind(this.wind, wind, dtS, Math.random)
    for (const field of this.fields) {
      if (field.count > 0) field.fall(dtS, this.wind.eastMs, this.wind.northMs)
    }
  }

  private stepGlass(rateMmH: number, dtS: number): void {
    if (!this.glass) return
    const { wind, lastFetchTime, isDebugOverriding } = useWeatherStore.getState()
    this.glassWeather.isOn = drawsGlass(useSettingsStore.getState().weather)
    this.glassWeather.rateMmH = rateMmH
    this.glassWeather.wind = wind
    this.glassWeather.airportIcao = useAirportStore.getState().currentAirport?.icao ?? null
    this.glassWeather.fetchTimeMs = lastFetchTime
    this.glassWeather.isOverridden = isDebugOverriding
    this.glass.step(this.glassWeather, dtS)
  }

  private draw(frame: PrivateFrameState): void {
    const hasDrops = this.rain.count + this.snow.count > 0
    if (!this.isRaining) this.releaseGpu()
    if (!hasDrops && !this.glass?.wetness) return
    if (this.view.isHidden() || this.isFieldMissing(frame) || !this.depthTexture()) return
    this.prepare(frame.context)
    if (hasDrops) this.pushDrops(frame)
    this.glass?.draw(frame)
  }

  private pushDrops(frame: PrivateFrameState): void {
    this.buildGpu(frame)
    for (const field of this.fields) {
      if (field.count === 0 || !field.command) continue
      field.command.instanceCount = field.count
      frame.commandList.push(field.command)
    }
  }

  private isFieldMissing(frame: PrivateFrameState): boolean {
    const missing = missingPrivateField('drops', this.viewer.scene as unknown as PrivateScene, frame)
    if (missing === null) return false
    if (!this.loggedMissing) {
      this.loggedMissing = true
      console.error(`[Precipitation] Cesium's private field ${missing} is missing, so no rain or snow is drawn`)
    }
    return true
  }

  private depthTexture(): object | undefined {
    return (this.viewer.scene as unknown as PrivateScene)._view.globeDepth.depthStencilTexture
  }

  private prepare(context: PrivateContext): void {
    const { axes, cameraEnu, wind } = this
    const { camera } = this.viewer
    Cesium.Matrix4.getMatrix3(camera.viewMatrix, this.enuToEye)
    Cesium.Matrix3.multiply(this.enuToEye, axes.enuToFixedRotation, this.enuToEye)
    this.viewport.x = context.drawingBufferWidth
    this.viewport.y = context.drawingBufferHeight

    const sunSine = Cesium.Cartesian3.dot(context.uniformState.sunDirectionWC, axes.up)
    const sunDeg = Cesium.Math.toDegrees(Math.asin(Cesium.Math.clamp(sunSine, -1, 1)))
    const sunHeight = this.viewer.scene.globe.enableLighting ? sunDeg : null
    this.dayLevel = weatherLevel(sunHeight, this.view.cloudCover())
    const flash = lightningStrength(this.viewer)
    for (const field of this.fields) {
      field.place(cameraEnu, wind.offsetEastM, wind.offsetNorthM)
      field.light(this.dayLevel, flash)
    }
  }

  private buildGpu(frame: PrivateFrameState): void {
    const { context, useLogDepth } = frame
    if (this.gpu?.logDepth === useLogDepth) return
    this.releaseGpu()
    // Held before the shader is built, so that a shader that fails leaves nothing behind.
    this.gpu = { vertexArray: createVertexArray(context), program: null, logDepth: useLogDepth }
    this.gpu.program = createShaderProgram(context, useLogDepth)
    linkProgram(this.gpu.program)
    const renderState = createRenderState()
    for (const field of this.fields) {
      field.command = new engine.DrawCommand({
        owner: this,
        primitiveType: Cesium.PrimitiveType.TRIANGLE_STRIP,
        vertexArray: this.gpu.vertexArray,
        count: 4,
        instanceCount: 1,
        cull: false,
        occlude: false,
        // After every post-process stage, so fog and cloud never cover a drop.
        pass: engine.Pass.OVERLAY,
        shaderProgram: this.gpu.program,
        renderState,
        uniformMap: this.uniformMap(field),
      })
    }
  }

  private uniformMap(field: DropField): Record<string, () => unknown> {
    return {
      u_off: () => field.offsets,
      u_class: () => field.classes,
      u_boxes: () => this.boxes,
      u_enuToEye: () => this.enuToEye,
      u_camRel: () => this.cameraEnu,
      u_cab: () => this.cab,
      u_shape: () => field.shape,
      u_look: () => field.coverage,
      u_viewport: () => this.viewport,
      u_time: () => this.timeS,
      u_color: () => field.color,
      // At night the drops only add light, so they never draw darker than a lit apron.
      u_additive: () => 1 - this.dayLevel,
      u_rim: () => field.look.rim,
      // Read as the command is drawn: Cesium replaces the texture after `update` when the view is resized.
      u_depth: () => this.depthTexture(),
    }
  }

  private releaseGpu(): void {
    const { gpu } = this
    if (!gpu) return
    this.gpu = null
    for (const field of this.fields) field.command = null
    gpu.vertexArray.destroy()
    gpu.program?.destroy()
  }
}

/** What a viewport asks of its drops, read as they are drawn */
interface PrecipitationView {
  /** Whether the viewport is an inset, which has no droplets on the glass */
  isInset: boolean
  /** Whether the view draws no drops now; their number goes on changing meanwhile */
  isHidden: () => boolean
  /** Share of the weather quality's drops this viewport draws */
  dropShare: () => number
  /** The part of the sky the drawn clouds cover, 0 to 1 */
  cloudCover: () => number
}

/** What `useCesiumPrecipitation` needs to know of its viewport */
export interface PrecipitationOptions {
  /** Whether the viewport is an inset, which draws fewer drops the smaller it is and none on the glass */
  isInset: boolean
  /** The inset's area as a fraction of the main viewport's; null until the main window has sent it */
  insetAreaShare: number | null
  /** Whether the view looks straight down, where none is drawn */
  isTopDownView: boolean
  /** The part of the sky the drawn clouds cover, 0 to 1 (`greatestCover`) */
  cloudCover: number
}

/**
 * Draws the rain and snow of the METAR in the scene: streaks and flakes in boxes round the
 * camera, hidden by buildings, terrain and aircraft in front of them and left out inside the
 * tower cab. Drops fall at their real speed, drift with the wind and its gusts, and are lit by
 * lightning. While the camera is in the cab, rain also leaves droplets on its glass (`CabGlass`),
 * which outlast the last drop.
 *
 * None is drawn above the clouds it falls from, and fewer in their upper part (`rainShare`); the drops on the
 * glass are left alone.
 *
 * An inset draws the drops too, a share of them by its area (`insetDropShare`), and no droplets
 * on the glass.
 *
 * Reads `weatherStore` (precipitation and wind) every frame, and the settings
 * `showWeatherEffects`, `showPrecipitation`, `precipitationIntensity`, `showGlassDroplets` and `stageQuality`
 * (whose preset's `precipitationShare` scales the counts). The number of drops builds up and
 * thins out with the weather (`stepDropRamp`), also while the top-down view hides them; a
 * setting switched off removes them at once. What is on the graphics card is built with the
 * first drop and destroyed with the last.
 *
 * Cesium has no public way to draw instanced quads after the post-process stages, so this uses
 * private classes and fields of its engine. When one is missing it logs which and draws nothing; one
 * that only the glass needs stops the droplets alone.
 *
 * @param viewer - Cesium viewer of this viewport
 * @param options - Kind of viewport and view
 */
export function useCesiumPrecipitation(viewer: Cesium.Viewer | null, options: PrecipitationOptions): void {
  const { isInset, insetAreaShare, isTopDownView, cloudCover } = options
  const isOn = useSettingsStore((state) => state.weather.showWeatherEffects && state.weather.showPrecipitation)
  const isTopDownRef = useRef(isTopDownView)
  isTopDownRef.current = isTopDownView
  const cloudCoverRef = useRef(cloudCover)
  cloudCoverRef.current = cloudCover
  const dropShareRef = useRef(1)
  dropShareRef.current = isInset ? insetDropShare(insetAreaShare) : 1

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !isOn) return
    const primitive = new PrecipitationPrimitive(viewer, {
      isInset,
      isHidden: () => isTopDownRef.current,
      dropShare: () => dropShareRef.current,
      cloudCover: () => cloudCoverRef.current,
    })
    viewer.scene.primitives.add(primitive)
    return () => {
      // A destroyed viewer has destroyed its primitives.
      if (!viewer.isDestroyed()) viewer.scene.primitives.remove(primitive)
    }
  }, [viewer, isInset, isOn])
}
