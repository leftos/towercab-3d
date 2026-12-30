import * as Cesium from 'cesium'
import type { GpuResource, ShaderProgram, StarView } from '@/utils/naturalSky'
import { createSkyProgram, createSkyRenderState, engine, requireEngine, requireLinked } from '@/utils/naturalSky'
import { NATURAL_STARS_FS, NATURAL_STARS_VS } from '@/utils/naturalStars.glsl'
import type { CatalogueStar } from '@/utils/starCatalogue'

interface VertexBuffer {
  copyFromArrayView(values: Float32Array): void
}

interface PrivateFrameState {
  mode: Cesium.SceneMode
  passes: { render: boolean }
  time: Cesium.JulianDate
  context: object
}

/** CesiumJS's star box with the methods its scene calls, which its types leave out */
interface SceneSkyBox {
  show: boolean
  destroy(): void
}

/** Magnitude the faintest star seen has at full night, and the one it starts from as the first stars come */
const FAINTEST_MAGNITUDE = 3
const FIRST_MAGNITUDE = -1.5
const LIMIT_POWER = 0.7

/** Screen brightness at the middle of the faintest star, how much each magnitude adds, and the most any star has */
const FAINTEST_PEAK = 0.26
const PEAK_PER_MAGNITUDE = 1.45
const MOST_PEAK = 0.85

/** Reach of a star's dot, pixels */
const FAINTEST_SIGMA_PX = 0.8
const BRIGHTEST_SIGMA_PX = 1.2

/** Colour indexes between which a star is white, and those at which its tint is full */
const BLUE = { fromIndex: -0.1, fullIndex: -0.3, tint: new Cesium.Cartesian3(0.88, 0.94, 1) }
const ORANGE = { fromIndex: 0.8, fullIndex: 1.8, tint: new Cesium.Cartesian3(1, 0.88, 0.74) }

/** The stars' places are worked out again when the clock has moved by more than this */
const PRECESS_EVERY_DAYS = 180

const J2000 = new Cesium.JulianDate(2451545, 0, Cesium.TimeStandard.TAI)
const DAYS_PER_CENTURY = 36525
const FLOATS_PER_STAR = 8
const PLACE_FLOATS = 3

/**
 * The magnitude up to which stars are seen
 *
 * @param share - The colour table's figure for the stars, 0 to 1
 * @returns The limit, or minus infinity when no star is seen
 */
export function limitingMagnitude(share: number): number {
  if (share <= 0) return Number.NEGATIVE_INFINITY
  return FIRST_MAGNITUDE + (FAINTEST_MAGNITUDE - FIRST_MAGNITUDE) * share ** LIMIT_POWER
}

/**
 * Turns a place on the axes of J2000 to the axes of a date, by the slow turn of the Earth's own axis
 *
 * The angles are those of the IAU 1976 precession, good to an arcsecond over the years the app shows.
 *
 * @param star - The place
 * @param time - The date
 * @returns The direction on the mean equator and equinox of the date
 */
export function directionAt(star: CatalogueStar, time: Cesium.JulianDate): Cesium.Cartesian3 {
  const t = Cesium.JulianDate.daysDifference(time, J2000) / DAYS_PER_CENTURY
  const arc = (first: number, second: number, third: number) =>
    Cesium.Math.toRadians((((third * t + second) * t + first) * t) / 3600)
  const zeta = arc(2306.2181, 0.30188, 0.017998)
  const z = arc(2306.2181, 1.09468, 0.018203)
  const theta = arc(2004.3109, -0.42665, -0.041833)
  const from = Cesium.Math.toRadians(star.rightAscensionDeg) + zeta
  const declination = Cesium.Math.toRadians(star.declinationDeg)
  const level = Math.cos(declination)
  const a = level * Math.sin(from)
  const b = Math.cos(theta) * level * Math.cos(from) - Math.sin(theta) * Math.sin(declination)
  const c = Math.sin(theta) * level * Math.cos(from) + Math.cos(theta) * Math.sin(declination)
  return new Cesium.Cartesian3(b * Math.cos(z) - a * Math.sin(z), b * Math.sin(z) + a * Math.cos(z), c)
}

/** How a star is drawn once it is whole */
export interface StarLook {
  /** Screen colour at the middle of the dot */
  readonly colour: Cesium.Cartesian3
  /** Reach of the dot, pixels */
  readonly sigmaPx: number
}

/**
 * The look of a star, by its magnitude and its colour index
 *
 * @param star - The star
 * @returns Its colour and size
 */
export function lookOf({ magnitude, colourIndex }: CatalogueStar): StarLook {
  const { tint, fromIndex, fullIndex } = colourIndex < ORANGE.fromIndex ? BLUE : ORANGE
  const tinted = Cesium.Math.clamp((colourIndex - fromIndex) / (fullIndex - fromIndex), 0, 1)
  const peak = Math.min(FAINTEST_PEAK * PEAK_PER_MAGNITUDE ** (FAINTEST_MAGNITUDE - magnitude), MOST_PEAK)
  const colour = Cesium.Cartesian3.lerp(Cesium.Cartesian3.ONE, tint, tinted, new Cesium.Cartesian3())
  Cesium.Cartesian3.multiplyByScalar(colour, peak, colour)
  const bright = (FAINTEST_MAGNITUDE - magnitude) / (FAINTEST_MAGNITUDE - FIRST_MAGNITUDE)
  const sigmaPx = Cesium.Math.lerp(FAINTEST_SIGMA_PX, BRIGHTEST_SIGMA_PX, Cesium.Math.clamp(bright, 0, 1))
  return { colour, sigmaPx }
}

/**
 * A few clear stars, drawn from a table in the place of CesiumJS's star pictures.
 *
 * It stands in `scene.skyBox`, so the scene draws it before the sky, the moon, the ground and the weather. It is drawn
 * only under the app's own sky, which the scene asks first in every frame. The star box it replaces is kept, never drawn
 * and destroyed with this one by the scene.
 */
export class NaturalStars {
  private readonly original: SceneSkyBox
  private readonly view: StarView
  private catalogue: readonly CatalogueStar[] = []
  private vertices = new Float32Array(0)
  private brightest = Number.POSITIVE_INFINITY
  private placedAt: Cesium.JulianDate | null = null
  private buffer: VertexBuffer | null = null
  private vertexArray: GpuResource | null = null
  private program: ShaderProgram | null = null
  private command: object | null = null
  private limit = Number.NEGATIVE_INFINITY
  private isHdr = false
  private hasFailed = false
  private destroyed = false

  /**
   * @param original - The star box to stand in for
   * @param view - What the sky of the same frame says of the stars
   */
  constructor(original: Cesium.SkyBox, view: StarView) {
    this.original = original as unknown as SceneSkyBox
    this.view = view
  }

  get show(): boolean {
    return this.original.show
  }

  set show(value: boolean) {
    this.original.show = value
  }

  /**
   * Gives the layer its stars; until then it draws none
   *
   * @param catalogue - The stars
   */
  setCatalogue(catalogue: readonly CatalogueStar[]): void {
    this.freeGpu()
    this.catalogue = catalogue
    this.brightest = Math.min(...catalogue.map((star) => star.magnitude))
    this.placedAt = null
    this.vertices = new Float32Array(catalogue.length * FLOATS_PER_STAR)
    for (const [index, star] of catalogue.entries()) {
      const { colour, sigmaPx } = lookOf(star)
      const look = [star.magnitude, colour.x, colour.y, colour.z, sigmaPx]
      this.vertices.set(look, index * FLOATS_PER_STAR + PLACE_FLOATS)
    }
  }

  /** Called by the scene once a frame, after its sky; what it returns is drawn as the stars */
  update(frame: PrivateFrameState, useHdr: boolean): object | undefined {
    if (!this.isDrawn(frame)) return undefined
    this.limit = limitingMagnitude(this.view.share)
    if (this.limit <= this.brightest) return undefined
    this.isHdr = useHdr
    const hasMoved = this.place(frame.time)
    if (!this.command) return this.build(frame.context)
    if (hasMoved) this.buffer?.copyFromArrayView(this.vertices)
    return this.command
  }

  isDestroyed(): boolean {
    return this.destroyed
  }

  /** Called by the scene as it goes: the star box this one replaced goes with it */
  destroy(): void {
    this.release()
    this.original.destroy()
  }

  /** Frees what is on the graphics card and leaves the star box this one replaced alone */
  release(): void {
    this.freeGpu()
    this.destroyed = true
  }

  private isDrawn(frame: PrivateFrameState): boolean {
    return this.show && !this.hasFailed && frame.passes.render && frame.mode === Cesium.SceneMode.SCENE3D
  }

  /** Works out where the stars stand at a time, and says whether that changed anything */
  private place(time: Cesium.JulianDate): boolean {
    if (this.placedAt && Math.abs(Cesium.JulianDate.daysDifference(time, this.placedAt)) <= PRECESS_EVERY_DAYS) {
      return false
    }
    for (const [index, star] of this.catalogue.entries()) {
      Cesium.Cartesian3.pack(directionAt(star, time), this.vertices as unknown as number[], index * FLOATS_PER_STAR)
    }
    this.placedAt = Cesium.JulianDate.clone(time)
    return true
  }

  private freeGpu(): void {
    this.vertexArray?.destroy()
    this.program?.destroy()
    this.vertexArray = null
    this.buffer = null
    this.program = null
    this.command = null
  }

  private createVertexArray(context: object): GpuResource {
    const buffer = engine.Buffer.createVertexBuffer({
      context,
      typedArray: this.vertices,
      usage: engine.BufferUsage.STATIC_DRAW,
    })
    this.buffer = buffer as VertexBuffer
    const attribute = (index: number, componentsPerAttribute: number, offset: number) => ({
      index,
      vertexBuffer: buffer,
      componentsPerAttribute,
      componentDatatype: Cesium.ComponentDatatype.FLOAT,
      offsetInBytes: offset * Float32Array.BYTES_PER_ELEMENT,
      strideInBytes: FLOATS_PER_STAR * Float32Array.BYTES_PER_ELEMENT,
    })
    const attributes = [attribute(0, 3, 0), attribute(1, 1, 3), attribute(2, 3, 4), attribute(3, 1, 7)]
    return new engine.VertexArray({ context, attributes })
  }

  private build(context: object): object | undefined {
    try {
      requireEngine()
      this.vertexArray = this.createVertexArray(context)
      this.program = createSkyProgram(context, NATURAL_STARS_VS, NATURAL_STARS_FS, {
        star: 0,
        magnitude: 1,
        colour: 2,
        sigma: 3,
      })
      requireLinked(this.program)
      this.command = new engine.DrawCommand({
        owner: this,
        primitiveType: Cesium.PrimitiveType.POINTS,
        vertexArray: this.vertexArray,
        count: this.catalogue.length,
        cull: false,
        occlude: false,
        pass: engine.Pass.ENVIRONMENT,
        shaderProgram: this.program,
        renderState: createSkyRenderState(),
        uniformMap: {
          u_up: () => this.view.up,
          u_horizonDip: () => this.view.horizonDipDeg,
          u_limitingMagnitude: () => this.limit,
          u_isHdr: () => this.isHdr,
          u_skyColour: () => this.view.skyColour,
        },
      })
      return this.command
    } catch (error) {
      this.hasFailed = true
      this.freeGpu()
      console.error('[NaturalStars] The stars could not be built, so none is drawn', error)
      return undefined
    }
  }
}
