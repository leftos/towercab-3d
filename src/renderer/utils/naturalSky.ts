import * as Cesium from 'cesium'
import { DISC_EDGE_DEG, NATURAL_SKY_FS, NATURAL_SKY_VS } from '@/utils/naturalSky.glsl'
import {
  createSkyColours,
  DAY_SKY_SUN_DEG,
  HEIGHT_OFFSET_DEG,
  SKY_KNOT_HEIGHTS,
  SKY_KNOTS,
  writeSkyColours,
} from '@/utils/naturalSkyColours'

export interface GpuResource {
  destroy(): void
}

export interface ShaderProgram extends GpuResource {
  /** Reading it links the program */
  readonly allUniforms: object | undefined
}

/** Cesium's renderer classes: exported by the engine, absent from its types */
interface PrivateEngine {
  Buffer: { createVertexBuffer(options: object): unknown }
  BufferUsage: { STATIC_DRAW: number }
  DrawCommand: new (options: object) => object
  Pass: { ENVIRONMENT: number | undefined }
  RenderState: { fromCache(options: object): unknown }
  ShaderProgram: { fromCache(options: object): ShaderProgram }
  ShaderSource: new (options: object) => unknown
  VertexArray: new (options: object) => GpuResource
}

/** CesiumJS with its renderer classes, for what the app draws in the sky */
export const engine = Cesium as unknown as PrivateEngine

const ENGINE_FIELDS = [
  'Buffer',
  'BufferUsage',
  'DrawCommand',
  'Pass',
  'RenderState',
  'ShaderProgram',
  'ShaderSource',
  'VertexArray',
] as const satisfies readonly (keyof PrivateEngine)[]

interface PrivateFrameState {
  mode: Cesium.SceneMode
  passes: { render: boolean }
  camera: Cesium.Camera
  context: { uniformState: { sunDirectionWC: Cesium.Cartesian3 }; drawingBufferHeight: number }
}

/** What a sky asks its viewer in every frame, so that a change shows in the next one */
export interface SkySource {
  /** Whether the sun's height is known; until then CesiumJS's own sky is drawn */
  isSunKnown(): boolean
  /** Whether the sun's disc is drawn; without it there is no light round it either */
  isSunShown(): boolean
  /** The selected airport's elevation above mean sea level, metres, or null without an airport */
  airportElevationM(): number | null
  /** Shows or hides CesiumJS's own sun, which goes with CesiumJS's own sky */
  showEngineSun(shown: boolean): void
  /** Whether the frame is drawn in high dynamic range */
  isHdr(): boolean
}

/** What the sky of a frame says of the stars, which are drawn after it is asked and before it is drawn */
export interface StarView {
  /** The colour table's figure for the stars, 0 to 1; 0 in a frame that does not draw this sky */
  readonly share: number
  /** Straight up from the camera */
  readonly up: Cesium.Cartesian3
  /** Degrees the horizon lies below the level, beyond what a tower sees */
  readonly horizonDipDeg: number
  /** Screen colour of the sky behind the stars: at 45 degrees up, on the side away from the sun */
  readonly skyColour: Cesium.Cartesian3
}

/** CesiumJS's sky with the methods its scene calls, which its types leave out */
interface SceneSky {
  show: boolean
  setDynamicLighting(lighting: number): void
  update(frame: PrivateFrameState, globe: Cesium.Globe | undefined): object | undefined
  isDestroyed(): boolean
  destroy(): void
}

/**
 * Above this height CesiumJS's own sky is drawn, metres
 *
 * It lies above every height a camera of the app reaches, so that no view changes its sky as it climbs: the highest is
 * the top-down view, at most `TOPDOWN_ALTITUDE_MAX` (50 km) over the ground.
 */
export const MAX_CAMERA_HEIGHT_M = 60_000

/** How far below the level a tower's own horizon lies, which the colours already count in, degrees */
const TOWER_DIP_DEG = 0.4

/** Where the sky's colours hold the one at 45 degrees up on the side away from the sun */
const BEHIND_STARS = SKY_KNOTS + SKY_KNOT_HEIGHTS.indexOf(Math.log2(45 + HEIGHT_OFFSET_DEG))

/** Power that narrows the glow: with the sun up, and once it is well down */
const GLOW_POWER_DAY = 2
const GLOW_POWER_DUSK = 3.5
const GLOW_DAY_SUN_DEG = 10
const GLOW_DUSK_SUN_DEG = -6

/**
 * The sun's disc: its radius, degrees, and the least radius it is drawn with, pixels at the middle of the view. The
 * radius is larger than the real sun's, which is only a dot in a normal view.
 */
const DISC_RADIUS_DEG = 0.65
const DISC_MIN_RADIUS_PX = 2.5

/** How far the sun sinks, after the last of its disc has set, until the disc is no longer drawn, degrees */
const DISC_GONE_OVER_DEG = 0.1

/** Screen colour of the disc with the sun on the horizon, and once it is up */
const DISC_LOW = new Cesium.Cartesian3(1, 0.97, 0.82)
const DISC_HIGH = new Cesium.Cartesian3(1, 1, 0.98)

/** Strength of the light round the sun's disc, and the sun heights over a tower's horizon it comes in between, degrees */
const HALO_STRENGTH = 0.8
const HALO_FROM_SUN_DEG = -1
const HALO_FULL_SUN_DEG = 1

/** Screen colour of that light with the sun on the horizon, and once it is up */
const HALO_LOW = new Cesium.Cartesian3(1, 0.86, 0.58)
const HALO_HIGH = new Cesium.Cartesian3(1, 0.99, 0.95)
const HALO_HIGH_SUN_DEG = 10

/** Reach of that light's faint outer part and its share of the strength, at a low sun and by day */
const HALO_WIDE_LOW = { reachDeg: 8, share: 0.25 }
const HALO_WIDE_DAY = { reachDeg: 12, share: 0.5 }
const HALO_DAY_FROM_SUN_DEG = 5

/** Sun height changes smaller than this keep the colours, degrees */
export const SUN_STEP_DEG = 0.001

function smoothstep(from: number, to: number, value: number): number {
  const t = Cesium.Math.clamp((value - from) / (to - from), 0, 1)
  return t * t * (3 - 2 * t)
}

/**
 * The power that narrows the glow round the sun's direction
 *
 * @param sunDeg - Sun height the sky is drawn for, degrees
 * @returns The exponent of the share of the way round toward the sun, larger for a narrower glow
 */
export function glowPowerAt(sunDeg: number): number {
  const dusk = 1 - smoothstep(GLOW_DUSK_SUN_DEG, GLOW_DAY_SUN_DEG, sunDeg)
  return Cesium.Math.lerp(GLOW_POWER_DAY, GLOW_POWER_DUSK, dusk)
}

/** Degrees the horizon lies below the level at a height */
function horizonDipDeg(heightM: number): number {
  const radiusM = Cesium.Ellipsoid.WGS84.maximumRadius
  return Cesium.Math.toDegrees(Math.acos(radiusM / (radiusM + Math.max(heightM, 0))))
}

function createVertexArray(context: object): GpuResource {
  const typedArray = new Float32Array([-1, -1, 3, -1, -1, 3])
  return new engine.VertexArray({
    context,
    attributes: [
      {
        index: 0,
        vertexBuffer: engine.Buffer.createVertexBuffer({ context, typedArray, usage: engine.BufferUsage.STATIC_DRAW }),
        componentsPerAttribute: 2,
        componentDatatype: Cesium.ComponentDatatype.FLOAT,
      },
    ],
  })
}

/**
 * Checks that CesiumJS still has every private field used here
 *
 * @throws {Error} When one is missing
 */
export function requireEngine(): void {
  const missing = ENGINE_FIELDS.find((name) => engine[name] === undefined)
  if (missing) throw new Error(`Cesium's private field ${missing} is missing`)
}

/**
 * Makes a shader program for something drawn in the sky
 *
 * @param context - The scene's context
 * @param vertexShader - Its vertex shader
 * @param fragmentShader - Its fragment shader
 * @param attributeLocations - The number of each vertex attribute
 * @returns The program, not linked yet
 */
export function createSkyProgram(
  context: object,
  vertexShader: string,
  fragmentShader: string,
  attributeLocations: Record<string, number>,
): ShaderProgram {
  // The sky has no depth of its own. Without this Cesium adds a depth test that throws its pixels away.
  const defines = ['LOG_DEPTH_READ_ONLY']
  return engine.ShaderProgram.fromCache({
    context,
    vertexShaderSource: new engine.ShaderSource({ defines, sources: [vertexShader] }),
    fragmentShaderSource: new engine.ShaderSource({ defines, sources: [fragmentShader] }),
    attributeLocations,
  })
}

/**
 * Links a program now: at the first draw a shader that fails would stop the whole view
 *
 * @param program - The program
 * @throws {Error} When it does not link
 */
export function requireLinked(program: ShaderProgram): void {
  if (!program.allUniforms) throw new Error('ShaderProgram.allUniforms is missing, so the shader cannot be checked')
}

/** Draws behind everything, adding to what lies there by the shader's alpha */
export function createSkyRenderState(): unknown {
  return engine.RenderState.fromCache({
    depthTest: { enabled: false },
    depthMask: false,
    blending: Cesium.BlendingState.PRE_MULTIPLIED_ALPHA_BLEND,
  })
}

/**
 * A clear sky drawn from a table of colours by the sun's height, in the place of CesiumJS's own.
 *
 * It stands in `scene.skyAtmosphere`, so the scene draws it after the stars and before the moon, the ground and the
 * weather. The sun's disc is part of it. The sky it replaces is kept: it is drawn while the sun's height is unknown,
 * above `MAX_CAMERA_HEIGHT_M` and when this one cannot be built, and is destroyed with this one by the scene. CesiumJS's
 * sun is shown only with that sky.
 */
export class NaturalSky implements SceneSky {
  private readonly original: SceneSky
  private readonly source: SkySource
  private vertexArray: GpuResource | null = null
  private program: ShaderProgram | null = null
  private command: object | null = null
  private hasFailed = false
  private destroyed = false
  private readonly sky = createSkyColours()
  private writtenSunDeg = Number.NaN
  private readonly up = new Cesium.Cartesian3()
  private readonly sunAround = new Cesium.Cartesian3(1, 0, 0)
  private readonly halo = new Cesium.Cartesian4()
  private readonly haloWide = new Cesium.Cartesian2()
  private readonly haloColour = new Cesium.Cartesian3()
  private readonly disc = new Cesium.Cartesian4()
  private readonly discColour = new Cesium.Cartesian3()
  private discRadius = 0
  private glowPower = GLOW_POWER_DAY
  private readonly stars = {
    share: 0,
    up: this.up,
    horizonDipDeg: 0,
    // Written in place with the rest of the table's colours.
    skyColour: this.sky.colours[BEHIND_STARS],
  }

  /**
   * @param original - The sky to stand in for
   * @param source - Asked in every frame
   */
  constructor(original: Cesium.SkyAtmosphere, source: SkySource) {
    this.original = original as unknown as SceneSky
    this.source = source
  }

  /** What this frame's sky says of the stars; the same object in every frame */
  get starView(): StarView {
    return this.stars
  }

  get show(): boolean {
    return this.original.show
  }

  set show(value: boolean) {
    this.original.show = value
  }

  setDynamicLighting(lighting: number): void {
    this.original.setDynamicLighting(lighting)
  }

  /** Called by the scene once a frame; what it returns is drawn as the sky */
  update(frame: PrivateFrameState, globe: Cesium.Globe | undefined): object | undefined {
    this.stars.share = 0
    const isOwnSky = this.isDrawn(frame)
    const command = isOwnSky && this.show && frame.passes.render ? this.build(frame.context) : null
    // A build that has just failed hands this very frame to CesiumJS's sky.
    const isEngineSky = !isOwnSky || this.hasFailed
    // The scene asks its sky before its sun, so no frame shows two suns or none.
    this.source.showEngineSun(isEngineSky && this.source.isSunShown())
    if (isEngineSky) return this.original.update(frame, globe)
    if (!command) return undefined
    this.prepare(frame, globe?.enableLighting ?? true)
    this.stars.share = this.sky.stars
    return command
  }

  isDestroyed(): boolean {
    return this.destroyed
  }

  /** Called by the scene as it goes: the sky this one replaced goes with it */
  destroy(): void {
    this.release()
    this.original.destroy()
  }

  /** Frees what is on the graphics card and leaves the sky this one replaced alone */
  release(): void {
    this.freeGpu()
    this.destroyed = true
  }

  private freeGpu(): void {
    this.vertexArray?.destroy()
    this.program?.destroy()
    this.vertexArray = null
    this.program = null
    this.command = null
  }

  private isDrawn(frame: PrivateFrameState): boolean {
    return (
      this.source.isSunKnown() &&
      !this.hasFailed &&
      frame.mode === Cesium.SceneMode.SCENE3D &&
      frame.camera.positionCartographic.height <= MAX_CAMERA_HEIGHT_M
    )
  }

  private build(context: object): object | null {
    if (this.command) return this.command
    try {
      requireEngine()
      this.vertexArray = createVertexArray(context)
      this.program = createSkyProgram(context, NATURAL_SKY_VS, NATURAL_SKY_FS, { corner: 0 })
      requireLinked(this.program)
      this.command = new engine.DrawCommand({
        owner: this,
        primitiveType: Cesium.PrimitiveType.TRIANGLES,
        vertexArray: this.vertexArray,
        count: 3,
        cull: false,
        occlude: false,
        pass: engine.Pass.ENVIRONMENT,
        shaderProgram: this.program,
        renderState: createSkyRenderState(),
        uniformMap: this.uniformMap(),
      })
    } catch (error) {
      this.hasFailed = true
      this.freeGpu()
      console.error("[NaturalSky] The sky could not be built, so CesiumJS's own is drawn", error)
    }
    return this.command
  }

  private uniformMap(): Record<string, () => unknown> {
    return {
      u_colours: () => this.sky.colours,
      u_slopes: () => this.sky.slopes,
      u_up: () => this.up,
      u_sunAround: () => this.sunAround,
      u_glowPower: () => this.glowPower,
      u_halo: () => this.halo,
      u_haloWide: () => this.haloWide,
      u_disc: () => this.disc,
      u_discRadius: () => this.discRadius,
      u_horizonDip: () => this.stars.horizonDipDeg,
      u_isHdr: () => this.source.isHdr(),
    }
  }

  private prepare(frame: PrivateFrameState, isLit: boolean): void {
    const { camera, context } = frame
    const sun = context.uniformState.sunDirectionWC
    Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(camera.positionWC, this.up)
    const heightM = camera.positionCartographic.height
    // The elevation is above mean sea level and the camera's height over the ellipsoid: at KSFO the two differ by about
    // 30 m, which moves the dip by under 0.1 degrees.
    const overAirportM = heightM - (this.source.airportElevationM() ?? 0)
    this.stars.horizonDipDeg = Math.max(0, horizonDipDeg(overAirportM) - TOWER_DIP_DEG)

    const sine = Cesium.Math.clamp(Cesium.Cartesian3.dot(sun, this.up), -1, 1)
    const sunDeg = Cesium.Math.toDegrees(Math.asin(sine))
    Cesium.Cartesian3.multiplyByScalar(this.up, -sine, this.sunAround)
    Cesium.Cartesian3.add(this.sunAround, sun, this.sunAround)
    // Right under the sun no direction is toward it; the day sky is the same all round.
    if (Cesium.Cartesian3.magnitude(this.sunAround) > Cesium.Math.EPSILON6) {
      Cesium.Cartesian3.normalize(this.sunAround, this.sunAround)
    }

    const skySunDeg = isLit ? sunDeg : DAY_SKY_SUN_DEG
    this.placeHalo(sunDeg, skySunDeg)
    this.placeDisc(frame, sunDeg, skySunDeg, heightM)
    this.glowPower = glowPowerAt(skySunDeg)
    if (Math.abs(skySunDeg - this.writtenSunDeg) < SUN_STEP_DEG) return
    writeSkyColours(skySunDeg, this.sky)
    this.writtenSunDeg = skySunDeg
  }

  /** The light round the disc comes and goes with the drawn disc, in the colour and the reach of the drawn sky's hour */
  private placeHalo(sunDeg: number, skySunDeg: number): void {
    Cesium.Cartesian3.lerp(HALO_LOW, HALO_HIGH, smoothstep(0, HALO_HIGH_SUN_DEG, skySunDeg), this.haloColour)
    const day = smoothstep(HALO_DAY_FROM_SUN_DEG, DAY_SKY_SUN_DEG, skySunDeg)
    const reach = Cesium.Math.toRadians(Cesium.Math.lerp(HALO_WIDE_LOW.reachDeg, HALO_WIDE_DAY.reachDeg, day))
    this.haloWide.x = -0.5 / (reach * reach)
    this.haloWide.y = Cesium.Math.lerp(HALO_WIDE_LOW.share, HALO_WIDE_DAY.share, day)
    // A high camera sees further down than a tower, and the light stays with the sun that far.
    const rise = smoothstep(HALO_FROM_SUN_DEG, HALO_FULL_SUN_DEG, sunDeg + this.stars.horizonDipDeg)
    const strength = this.source.isSunShown() ? HALO_STRENGTH * rise : 0
    Cesium.Cartesian4.fromElements(this.haloColour.x, this.haloColour.y, this.haloColour.z, strength, this.halo)
  }

  /**
   * The ground hides the disc as it sets. Once all of it is below the camera's horizon it is no longer drawn, since
   * terrain is not drawn everywhere in front of it.
   */
  private placeDisc({ camera, context }: PrivateFrameState, sunDeg: number, skySunDeg: number, heightM: number): void {
    Cesium.Cartesian3.lerp(DISC_LOW, DISC_HIGH, smoothstep(0, HALO_HIGH_SUN_DEG, skySunDeg), this.discColour)
    const overHorizonDeg = sunDeg + horizonDipDeg(heightM)
    // Every view of the app is a perspective one.
    const { fovy } = camera.frustum as Cesium.PerspectiveFrustum & { fovy: number }
    const pixel = (2 * Math.tan(fovy / 2)) / context.drawingBufferHeight
    this.discRadius = Math.max(Cesium.Math.toRadians(DISC_RADIUS_DEG), DISC_MIN_RADIUS_PX * pixel)
    const setDeg = -(Cesium.Math.toDegrees(this.discRadius) + DISC_EDGE_DEG)
    const up = smoothstep(setDeg - DISC_GONE_OVER_DEG, setDeg, overHorizonDeg)
    const alpha = this.source.isSunShown() ? up : 0
    Cesium.Cartesian4.fromElements(this.discColour.x, this.discColour.y, this.discColour.z, alpha, this.disc)
  }
}
