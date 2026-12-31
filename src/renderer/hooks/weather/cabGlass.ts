import * as Cesium from 'cesium'
import { CAB_GLASS_LOOK, KNOTS_TO_MS } from '@/constants'
import { lightningClock } from '@/hooks/useLightning'
import { BEAD_CELLS_MRAD, CAB_GLASS_FS, GLASS_FADE_CLIMB, GLASS_TIME_WRAP_S } from '@/hooks/weather/cabGlass.glsl'
import type { WeatherSettings, WindState } from '@/types'
import type { CabGlassHandle } from '@/types/harness'
import { RAIN_RATE_MM_H } from '@/utils/precipitationDrops'

/** Time the glass takes to get as wet as the rain makes it, and to dry, seconds */
const WETTING_S = 8
const DRYING_S = 30

/** Time constant of the wind that turns the streaks, seconds */
const WIND_EASE_S = 20

/** Power of the rain rate's share of heavy rain that gives the density */
const DENSITY_POWER = 0.45

/** Tangent of half the vertical view at which the drops have the look's `dropSize`: 60 degrees across a 16:9 picture */
const REFERENCE_VIEW = 0.325

const TURN = 2 * Math.PI

/** Turn of the streaks towards the wind, per metre a second of it, and the most it turns them */
const STREAK_TURN_PER_MS = 0.07
const STREAK_TURN_MAX = 0.8

/** Most errors WebGL can hold from before the copy: one a kind */
const GL_ERROR_KINDS = 8

/**
 * Whether the glass waits for the weather of the airport the viewer was moved to, so that the droplets of
 * the last airport's rain are not left on the next cab's glass.
 */
class GlassAirport {
  /** The last airport seen; undefined before the first step */
  private icao: string | null | undefined
  private fetchTimeMs = 0
  /** The fetch time the store has to leave behind, or null while the glass follows the weather */
  private staleFetchTimeMs: number | null = null

  get isWaiting(): boolean {
    return this.staleFetchTimeMs !== null
  }

  /**
   * An override of the weather ends the wait for good, as it does for lightning: what the store holds then is meant.
   *
   * @param airportIcao - The airport now, or null without one, which is no change
   * @param fetchTimeMs - The weather store's `lastFetchTime`
   * @param isOverridden - The weather store's `isDebugOverriding`
   * @returns Whether the viewer was moved to another airport since the last step
   */
  step(airportIcao: string | null, fetchTimeMs: number, isOverridden: boolean): boolean {
    const isSwitch = this.icao !== undefined && airportIcao !== null && airportIcao !== this.icao
    if (isSwitch) this.staleFetchTimeMs = this.fetchTimeMs
    if (this.icao === undefined || airportIcao !== null) this.icao = airportIcao
    if (isOverridden || (fetchTimeMs > 0 && fetchTimeMs !== this.staleFetchTimeMs)) this.staleFetchTimeMs = null
    this.fetchTimeMs = fetchTimeMs
    return isSwitch
  }
}

/** Whether the settings let droplets be drawn */
export function drawsGlass(
  weather: Pick<WeatherSettings, 'showWeatherEffects' | 'showPrecipitation' | 'showGlassDroplets' | 'stageQuality'>,
): boolean {
  const { showWeatherEffects, showPrecipitation, showGlassDroplets, stageQuality } = weather
  return showWeatherEffects && showPrecipitation && showGlassDroplets && stageQuality !== 'low'
}

/**
 * How wet a steady rain makes the glass.
 *
 * @param rateMmH - Rain rate of `dropTargets`, which counts drizzle and hail as rain and leaves out snow and ice pellets
 * @returns 0 without rain to 1 in heavy rain
 */
export function glassDensity(rateMmH: number): number {
  return Math.min(rateMmH / RAIN_RATE_MM_H.heavy, 1) ** DENSITY_POWER
}

/** How wet the glass is, on its way to a target */
export interface GlassRamp {
  /** 0 dry to 1 in heavy rain */
  wetness: number
  start: number
  target: number
  elapsedS: number
}

export function createGlassRamp(): GlassRamp {
  return { wetness: 0, start: 0, target: 0, elapsedS: 0 }
}

/**
 * Wets the glass over WETTING_S or dries it over DRYING_S. A new target starts a new ramp from the
 * wetness now, so it never jumps.
 *
 * @param ramp - Stepped in place
 * @param target - The density the weather asks for, 0 to 1
 * @param dtS - Seconds since the last step
 */
export function stepGlassRamp(ramp: GlassRamp, target: number, dtS: number): void {
  if (target !== ramp.target) {
    ramp.start = ramp.wetness
    ramp.target = target
    ramp.elapsedS = 0
  }
  if (ramp.wetness === target) return
  const durationS = target > ramp.start ? WETTING_S : DRYING_S
  ramp.elapsedS = Math.min(ramp.elapsedS + dtS, durationS)
  const t = ramp.elapsedS / durationS
  ramp.wetness = ramp.start * (1 - t) + target * t
}

/**
 * How much of the droplets is left where the view is steep, since a cab has no window there.
 *
 * @param climb - Tangent of the angle of a line of sight above (or, negative, below) the horizon
 * @returns 1 in level views to 0 in steep ones
 */
export function glassFade(climb: number): number {
  const { start, end } = GLASS_FADE_CLIMB
  const t = Cesium.Math.clamp((Math.abs(climb) - start) / (end - start), 0, 1)
  return 1 - t * t * (3 - 2 * t)
}

/**
 * A bound on how level a line of sight in the view can be.
 *
 * @param elevation - Of the middle of the view, radians
 * @param tanX - Tangent of half the horizontal view
 * @param tanY - Tangent of half the vertical view
 * @returns Tangent of an angle to the horizon that no line of sight goes under
 */
export function leastSteepClimb(elevation: number, tanX: number, tanY: number): number {
  return Math.tan(Math.max(Math.abs(elevation) - Math.atan(Math.hypot(tanX, tanY)), 0))
}

/**
 * Scale of the drops against the look, so that they keep their share of the picture at every zoom.
 *
 * @param halfViewTan - Tangent of half the vertical view
 */
export function dropScale(halfViewTan: number): number {
  return (CAB_GLASS_LOOK.dropSize * halfViewTan) / REFERENCE_VIEW
}

/** Whole number of cells round the glass, which closes the pattern without a seam */
export function cellsRound(cellMrad: number, scale: number): number {
  return Math.max(Math.round(TURN / (0.001 * cellMrad * scale)), 1)
}

/** Cell widths of the shader's lattices at scale 1: the three layers of beads, then the streaks' columns */
export const GLASS_CELLS_MRAD = [...BEAD_CELLS_MRAD, CAB_GLASS_LOOK.streakColumnMrad] as const
const STREAKS = BEAD_CELLS_MRAD.length

/** The cells of one layer round the glass. A bearing lies at `bearing / TURN * count + offset`. */
export interface GlassLattice {
  readonly cellMrad: number
  /** Cells round the glass; 0 before the first step */
  count: number
  offset: number
  /** Where the middle of the view lies, counted on past a full turn */
  centre: number
  /** First of the `count` cells that have a number of their own: the pattern's join, behind the camera */
  base: number
}

export function createLattice(cellMrad: number): GlassLattice {
  return { cellMrad, count: 0, offset: 0, centre: 0, base: 0 }
}

/**
 * Follows the camera with a layer's cells. While it turns at one zoom, every cell in view stays where
 * it is on the glass; as the zoom changes, the cells grow or shrink about the middle of the view.
 *
 * @param lattice - Stepped in place
 * @param azimuth - Bearing of the middle of the view, radians
 * @param scale - From `dropScale`
 * @param behind - How far back from the middle of the view the join lies, radians of the bearing that the lattice follows
 */
export function stepLattice(lattice: GlassLattice, azimuth: number, scale: number, behind: number): void {
  const count = cellsRound(lattice.cellMrad, scale)
  if (lattice.count === 0) lattice.count = count
  const middle = (azimuth * lattice.count) / TURN + lattice.offset
  lattice.centre = middle + lattice.count * Math.round((lattice.centre - middle) / lattice.count)
  if (count !== lattice.count) {
    lattice.count = count
    lattice.offset = lattice.centre - (azimuth * count) / TURN
  }
  lattice.base = Math.floor(lattice.centre - (behind * count) / TURN)
}

/** The wind as it turns the streaks */
export interface StreakWind {
  /** Bearing the wind blows towards, radians; 0 without wind */
  towards: number
  /** How strongly the streaks turn to it with their height on the glass */
  turn: number
}

/**
 * @param wind - Towards east (x) and north (y), metres a second
 * @param result - Filled in and returned
 */
export function streakWind(wind: { x: number; y: number }, result: StreakWind): StreakWind {
  const speed = Math.hypot(wind.x, wind.y)
  result.towards = speed > 0 ? Math.atan2(wind.x, wind.y) : 0
  result.turn = Math.min(STREAK_TURN_PER_MS * speed, STREAK_TURN_MAX)
  return result
}

/**
 * The bearing that labels the streak through a point of the glass, so that streaks follow the flow
 * lines of the wind: they run together where it blows to, apart where it comes from, and never cross.
 * `runnerAt` in `cabGlass.glsl.ts` has the same formula; change both together.
 *
 * @param bearing - Of the point, radians
 * @param latitude - Its Mercator latitude on the glass, radians
 * @param towards - From `streakWind`
 * @param turn - From `streakWind`
 * @returns Rises with the bearing and goes once round the glass with it; the bearing itself at latitude 0
 */
export function streakBearing(bearing: number, latitude: number, towards: number, turn: number): number {
  const off = Cesium.Math.negativePiToPi(bearing - towards)
  const grow = Math.exp(-turn * latitude)
  return bearing + 2 * Math.atan2(Math.sin(off / 2) * grow, Math.cos(off / 2)) - off
}

/** Mercator latitude on the glass past which no drop is drawn */
const GLASS_LATITUDE_MAX = Math.asinh(GLASS_FADE_CLIMB.end)

/** Where the streaks' columns lie for a view */
export interface ViewStreaks {
  /** Label bearing of the middle of the view, radians */
  azimuth: number
  /** How far the label of the bearing behind the camera lies back from it, radians */
  behind: number
}

/**
 * @param azimuth - Bearing of the middle of the view, radians
 * @param latitude - Its Mercator latitude on the glass, radians. Past the drawn glass, the columns are placed as at
 *   its edge: the label bearing grows without bound towards straight up and down, and would bring the join into view.
 * @param wind - From `streakWind`
 * @param result - Filled in and returned
 */
export function viewStreaks(
  azimuth: number,
  latitude: number,
  { towards, turn }: StreakWind,
  result: ViewStreaks,
): ViewStreaks {
  const drawn = Cesium.Math.clamp(latitude, -GLASS_LATITUDE_MAX, GLASS_LATITUDE_MAX)
  result.azimuth = streakBearing(azimuth, drawn, towards, turn)
  // The label rises with the bearing and gains one turn a round, so this lies between 0 and one turn.
  result.behind = result.azimuth - streakBearing(azimuth - Math.PI, drawn, towards, turn)
  return result
}

/** Where the pattern of drops lies on the glass, kept from frame to frame */
export class GlassPattern {
  scale = 0
  /** Cells round the glass, their offset round it and up it, and the first cell, of each lattice */
  readonly uniform = GLASS_CELLS_MRAD.map(() => new Cesium.Cartesian4())
  private lattices = GLASS_CELLS_MRAD.map(createLattice)

  /** Forgets where the drops were, so that offsets do not add up from one rain to the next */
  reset(): void {
    if (this.scale === 0) return
    this.scale = 0
    this.lattices = GLASS_CELLS_MRAD.map(createLattice)
    for (const uniform of this.uniform) Cesium.Cartesian4.clone(Cesium.Cartesian4.ZERO, uniform)
  }

  /**
   * @param azimuth - Bearing of the middle of the view, radians
   * @param streakAzimuth - Its label bearing from `streakBearing`, which the streaks' columns follow
   * @param streakBehind - How far the label of the bearing behind the camera lies back from it, radians
   * @param latitude - Its Mercator latitude on the glass, radians
   * @param scale - From `dropScale`
   */
  follow(azimuth: number, streakAzimuth: number, streakBehind: number, latitude: number, scale: number): void {
    const oldScale = this.scale || scale
    for (let i = 0; i < this.lattices.length; i++) {
      const lattice = this.lattices[i]
      const uniform = this.uniform[i]
      const oldCount = lattice.count
      stepLattice(lattice, i === STREAKS ? streakAzimuth : azimuth, scale, i === STREAKS ? streakBehind : Math.PI)
      // Cells are square, and the streaks' height is counted in scales.
      if (i === STREAKS) uniform.z += latitude * (1 / oldScale - 1 / scale)
      else if (oldCount > 0) uniform.z += (latitude * (oldCount - lattice.count)) / TURN
      uniform.x = lattice.count
      uniform.y = lattice.offset
      uniform.w = lattice.base
    }
    this.scale = scale
  }
}

interface CopyTexture {
  width: number
  height: number
  copyFromFramebuffer(): void
  generateMipmap(): void
  destroy(): void
}

interface GlassCommand {
  shaderProgram: { readonly allUniforms: object | undefined; destroy(): void }
  execute(context: object, passState: object): void
}

/** Cesium's renderer classes and context calls used here: exported by the engine, absent from its types */
interface PrivateEngine {
  Pass: { OVERLAY: number }
  RenderState: { fromCache(options: object): unknown }
  Sampler: new (options: object) => unknown
  ShaderSource: new (options: object) => unknown
  Texture: new (options: object) => CopyTexture
}

interface PrivateContext {
  _gl: { getError(): number }
  drawingBufferWidth: number
  drawingBufferHeight: number
  createViewportQuadCommand(fragmentShader: unknown, overrides: object): GlassCommand
}

interface GlassFrame {
  commandList: unknown[]
  useLogDepth: boolean
  context: object
}

/** Where the glass is, kept up to date by the owner of the drops */
export interface CabPlace {
  readonly enuToEye: Cesium.Matrix3
  readonly cameraEnu: Cesium.Cartesian3
  /** The cab's radius, its reach below and above, metres, and 1 while the camera is inside it, else 0 */
  readonly cab: Cesium.Cartesian4
  readonly depthTexture: () => object | undefined
}

/** What the glass is stepped with each frame */
export interface GlassWeather {
  /** Whether droplets are drawn at all; off dries the glass at once */
  isOn: boolean
  /** Rain rate, millimetres an hour; 0 without rain */
  rateMmH: number
  /** The weather store's wind */
  wind: WindState
  airportIcao: string | null
  /** The weather store's `lastFetchTime`: moves with every weather written, 0 once the store is cleared */
  fetchTimeMs: number
  /** The weather store's `isDebugOverriding` */
  isOverridden: boolean
}

const glassByViewer = new WeakMap<Cesium.Viewer, CabGlass>()

/**
 * The dev harness's handle on the droplets on a viewer's cab glass.
 *
 * @param viewer - The main view's viewer, drawing precipitation
 * @throws Error when it has no glass: an inset, or weather effects or precipitation switched off
 */
export function cabGlassHandle(viewer: Cesium.Viewer): CabGlassHandle {
  const glass = glassByViewer.get(viewer)
  if (!glass) throw new Error('TowerCab agent harness: this viewer draws no precipitation, so it has no cab glass')
  return {
    hold: (wetness) => {
      glass.held = wetness
    },
    state: () => glass.state(),
  }
}

/**
 * The rain droplets on the tower cab glass: a pass that bends a copy of the finished picture. When it
 * fails, it logs why and draws nothing from then on; the rain and snow go on.
 */
export class CabGlass {
  /** Wetness the dev harness holds, or null for the weather's */
  held: number | null = null
  private readonly ramp = createGlassRamp()
  private readonly airport = new GlassAirport()
  private readonly pattern = new GlassPattern()
  private readonly wind = new Cesium.Cartesian2(Number.NaN, 0)
  private readonly turning: StreakWind = { towards: 0, turn: 0 }
  private readonly windUniform = new Cesium.Cartesian2()
  private readonly columns: ViewStreaks = { azimuth: 0, behind: 0 }
  private readonly beads = new Cesium.Cartesian3(
    CAB_GLASS_LOOK.smallBeads,
    CAB_GLASS_LOOK.mediumBeads,
    CAB_GLASS_LOOK.largeBeads,
  )
  private readonly streaks = new Cesium.Cartesian2(CAB_GLASS_LOOK.streaks, CAB_GLASS_LOOK.streakHeadMrad)
  private isOn = false
  private failed = false
  /** Wetness in this frame's picture */
  private drawn = 0
  private command: GlassCommand | null = null
  private logDepth = false
  private picture: CopyTexture | null = null

  /**
   * @param viewer - The viewer the droplets are drawn in
   * @param place - Where the glass is
   * @param missingField - Names a private field of Cesium that the glass needs and a frame lacks, or null
   */
  constructor(
    private readonly viewer: Cesium.Viewer,
    private readonly place: CabPlace,
    private readonly missingField: (frame: GlassFrame) => string | null,
  ) {
    glassByViewer.set(viewer, this)
  }

  /** Wetness to draw, 0 to 1 */
  get wetness(): number {
    return this.isOn && !this.failed ? (this.held ?? this.ramp.wetness) : 0
  }

  state(): ReturnType<CabGlassHandle['state']> {
    return { drawn: this.drawn, weather: this.ramp.wetness, held: this.held, inCab: this.place.cab.w > 0 }
  }

  /**
   * Wets and dries the glass for one frame, and frees what it holds once it is dry.
   *
   * @param weather - Settings, rain, wind and airport now
   * @param dtS - Seconds since the last step
   */
  step(weather: GlassWeather, dtS: number): void {
    this.drawn = 0
    this.isOn = weather.isOn
    const isSwitch = this.airport.step(weather.airportIcao, weather.fetchTimeMs, weather.isOverridden)
    if (isSwitch) this.pattern.reset()
    if (isSwitch || !weather.isOn) Object.assign(this.ramp, DRY)
    if (weather.isOn) stepGlassRamp(this.ramp, this.airport.isWaiting ? 0 : glassDensity(weather.rateMmH), dtS)
    this.easeWind(weather.wind, dtS)
    if (this.wetness > 0) return
    this.release()
    this.pattern.reset()
  }

  /** Adds the pass to the frame. Push it after the drops: overlay commands run in the order they were pushed. */
  draw(frame: GlassFrame): void {
    if (this.wetness === 0 || this.place.cab.w === 0 || !this.followView()) return
    try {
      if (!this.command || this.logDepth !== frame.useLogDepth) this.build(frame)
      frame.commandList.push(this.command)
      this.drawn = this.wetness
    } catch (error) {
      this.fail(error)
    }
  }

  release(): void {
    this.command?.shaderProgram.destroy()
    this.command = null
    this.picture?.destroy()
    this.picture = null
  }

  /** Frees everything for good */
  destroy(): void {
    this.release()
    if (glassByViewer.get(this.viewer) === this) glassByViewer.delete(this.viewer)
  }

  private fail(error: unknown): void {
    this.failed = true
    this.drawn = 0
    console.error('[CabGlass] Drawing the droplets on the tower cab glass failed, so none are drawn:', error)
    this.release()
  }

  private easeWind(wind: WindState, dtS: number): void {
    const from = Cesium.Math.toRadians(wind.direction)
    const speed = wind.speed * KNOTS_TO_MS
    const isFirst = Number.isNaN(this.wind.x)
    const ease = isFirst ? 1 : 1 - Math.exp(-dtS / WIND_EASE_S)
    const x = isFirst ? 0 : this.wind.x
    this.wind.x = x + (-Math.sin(from) * speed - x) * ease
    this.wind.y += (-Math.cos(from) * speed - this.wind.y) * ease
    const { towards, turn } = streakWind(this.wind, this.turning)
    Cesium.Cartesian2.fromElements(towards, turn, this.windUniform)
  }

  /** Brings the pattern up to date with the camera; false when the whole view is too steep for a window */
  private followView(): boolean {
    const { enuToEye } = this.place
    const { fovy, aspectRatio } = this.viewer.camera.frustum as Cesium.PerspectiveFrustum
    const tanY = Math.tan((fovy ?? 0) / 2)
    // The camera looks along its negative z axis, the third row of the rotation.
    const east = -enuToEye[2]
    const north = -enuToEye[5]
    const up = -enuToEye[8]
    if (glassFade(leastSteepClimb(Math.asin(Cesium.Math.clamp(up, -1, 1)), tanY * (aspectRatio ?? 1), tanY)) === 0) {
      return false
    }
    const level = Math.max(Math.hypot(east, north), 1e-4)
    const azimuth = Math.atan2(east, north)
    const latitude = Math.asinh(up / level)
    const columns = viewStreaks(azimuth, latitude, this.turning, this.columns)
    this.pattern.follow(azimuth, columns.azimuth, columns.behind, latitude, dropScale(tanY))
    return true
  }

  private build(frame: GlassFrame): void {
    this.release()
    const missing = this.missingField(frame)
    if (missing !== null) throw new Error(`Cesium's private field ${missing} is missing`)
    const engine = Cesium as unknown as PrivateEngine
    const context = frame.context as PrivateContext
    const command = context.createViewportQuadCommand(
      new engine.ShaderSource({ defines: frame.useLogDepth ? ['LOG_DEPTH'] : [], sources: [CAB_GLASS_FS] }),
      {
        owner: this,
        pass: engine.Pass.OVERLAY,
        renderState: engine.RenderState.fromCache({
          depthTest: { enabled: false },
          depthMask: false,
          blending: Cesium.BlendingState.PRE_MULTIPLIED_ALPHA_BLEND,
        }),
        uniformMap: this.uniformMap(),
      },
    )
    // Held before the shader is linked, so that a shader that fails is freed.
    this.command = command
    this.logDepth = frame.useLogDepth
    if (!command.shaderProgram.allUniforms) throw new Error('ShaderProgram.allUniforms is missing')
    // The canvas holds the drops only once their commands have run, so it is copied as this one runs.
    const drawQuad = command.execute.bind(command)
    command.execute = (executeContext, passState) => {
      // An error thrown here would stop the whole view.
      try {
        this.copyCanvas(executeContext as PrivateContext)
        drawQuad(executeContext, passState)
      } catch (error) {
        this.fail(error)
      }
    }
  }

  private copyCanvas(context: PrivateContext): void {
    const { drawingBufferWidth: width, drawingBufferHeight: height } = context
    if (this.picture?.width === width && this.picture.height === height) {
      this.picture.copyFromFramebuffer()
      this.picture.generateMipmap()
      return
    }
    this.picture?.destroy()
    this.picture = null
    const engine = Cesium as unknown as PrivateEngine
    // WebGL reports a refused copy only when asked, and asking waits for the graphics card, so only a new picture's is.
    for (let i = 0; i < GL_ERROR_KINDS && context._gl.getError() !== 0; i++);
    this.picture = new engine.Texture({
      context,
      width,
      height,
      // The canvas has no alpha, and WebGL refuses a copy into a format that has more channels.
      pixelFormat: Cesium.PixelFormat.RGB,
      sampler: new engine.Sampler({ minificationFilter: Cesium.TextureMinificationFilter.LINEAR_MIPMAP_LINEAR }),
    })
    this.picture.copyFromFramebuffer()
    this.picture.generateMipmap()
    const code = context._gl.getError()
    if (code !== 0) throw new Error(`WebGL refused the copy of the canvas with error ${code}`)
  }

  private uniformMap(): Record<string, () => unknown> {
    const { place } = this
    return {
      u_picture: () => this.picture,
      u_depth: () => place.depthTexture(),
      u_enuToEye: () => place.enuToEye,
      u_camRel: () => place.cameraEnu,
      u_cab: () => place.cab,
      u_time: () => (lightningClock(this.viewer) / 1000) % GLASS_TIME_WRAP_S,
      u_wind: () => this.windUniform,
      u_wetness: () => this.wetness,
      u_scale: () => this.pattern.scale,
      u_lattices: () => this.pattern.uniform,
      u_beads: () => this.beads,
      u_streaks: () => this.streaks,
    }
  }
}

const DRY: Readonly<GlassRamp> = createGlassRamp()
