import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const gpu = vi.hoisted(() => {
  class Resource {
    destroyed = 0
    destroy(): void {
      this.destroyed++
    }
  }
  const state = { Resource, shadersFail: false, made: [] as Resource[], uploads: 0 }
  return state
})

vi.mock('cesium', async (importOriginal) => ({
  ...(await importOriginal<typeof Cesium>()),
  Buffer: {
    createVertexBuffer: ({ typedArray }: { typedArray: Float32Array }) => ({
      typedArray,
      copyFromArrayView: () => {
        gpu.uploads++
      },
    }),
  },
  BufferUsage: { STATIC_DRAW: 1 },
  DrawCommand: class {
    constructor(options: object) {
      Object.assign(this, options)
    }
  },
  Pass: { ENVIRONMENT: 0 },
  RenderState: { fromCache: (options: object) => options },
  ShaderProgram: {
    fromCache: () => {
      const program = Object.defineProperty(new gpu.Resource(), 'allUniforms', {
        get: () => {
          if (gpu.shadersFail) throw new Error('the shader does not link')
          return {}
        },
      })
      gpu.made.push(program)
      return program
    },
  },
  ShaderSource: class {},
  VertexArray: class extends gpu.Resource {
    constructor(options: object) {
      super()
      Object.assign(this, options)
      gpu.made.push(this)
    }
  },
}))

import { NaturalSky } from '@/utils/naturalSky'
import { BEFORE_TONEMAPPING, NATURAL_SKY_FS } from '@/utils/naturalSky.glsl'
import { createSkyColours, SKY_KNOTS, SKY_ROWS, writeSkyColours } from '@/utils/naturalSkyColours'
import { directionAt, limitingMagnitude, lookOf, NaturalStars } from '@/utils/naturalStars'
import { NATURAL_STARS_FS, NATURAL_STARS_VS } from '@/utils/naturalStars.glsl'
import type { CatalogueStar } from '@/utils/starCatalogue'
import { parseStarCatalogue } from '@/utils/starCatalogue'

// The web project has no Node types, so the module is typed here.
const fs = (await import(`node:${'fs'}`)) as { readFileSync(path: URL, encoding: 'utf8'): string }
const catalogue = parseStarCatalogue(
  JSON.parse(fs.readFileSync(new URL('../public/stars/bright-stars.json', import.meta.url), 'utf8')),
)
const SIRIUS = catalogue[0]
const POLARIS = catalogue.find((star) => star.declinationDeg > 89.2) as CatalogueStar
const NEW_YEAR = Cesium.JulianDate.fromIso8601('2027-01-01T00:00:00Z')

interface StarCommand {
  count: number
  uniformMap: Record<string, () => unknown>
  vertexArray: { attributes: { vertexBuffer: { typedArray: Float32Array } }[] }
}

/** Where a star stands over the turning Earth, as the shader turns it */
function overEarth(star: CatalogueStar, time: Cesium.JulianDate): Cesium.Cartesian3 {
  const turn = Cesium.Transforms.computeTemeToPseudoFixedMatrix(time) as Cesium.Matrix3
  return Cesium.Matrix3.multiplyByVector(turn, directionAt(star, time), new Cesium.Cartesian3())
}

const degreesBetween = (a: Cesium.Cartesian3, b: Cesium.Cartesian3) =>
  Cesium.Math.toDegrees(Cesium.Cartesian3.angleBetween(a, b))

function fakeOriginal() {
  return { show: true, update: vi.fn(), isDestroyed: () => false, destroy: vi.fn() }
}

interface FrameOptions {
  sunDeg?: number
  heightM?: number
  isRender?: boolean
  isLit?: boolean
  time?: Cesium.JulianDate
  mode?: Cesium.SceneMode
  isHdr?: boolean
}

/** The app's sky with the star layer beside it, drawn as the scene draws them: the sky is asked first */
function createLayers() {
  const originalSky = {
    show: true,
    setDynamicLighting: vi.fn(),
    update: () => ({}),
    isDestroyed: () => false,
    destroy: vi.fn(),
  }
  const known = { sun: true }
  const sky = new NaturalSky(originalSky as unknown as Cesium.SkyAtmosphere, {
    isSunKnown: () => known.sun,
    isSunShown: () => true,
    isHdr: () => false,
    airportElevationM: () => 0,
    showEngineSun: () => {},
  })
  const original = fakeOriginal()
  const stars = new NaturalStars(original as unknown as Cesium.SkyBox, sky.starView)
  const draw = ({
    sunDeg = -20,
    heightM = 100,
    isRender = true,
    isLit = true,
    time = NEW_YEAR,
    mode = Cesium.SceneMode.SCENE3D,
    isHdr = false,
  }: FrameOptions = {}) => {
    const sun = Cesium.Math.toRadians(sunDeg)
    const frame = {
      mode,
      time,
      passes: { render: isRender },
      camera: {
        positionWC: Cesium.Cartesian3.fromDegrees(0, 0, heightM),
        positionCartographic: Cesium.Cartographic.fromDegrees(0, 0, heightM),
        frustum: { fovy: 1 },
      } as unknown as Cesium.Camera,
      context: {
        uniformState: { sunDirectionWC: new Cesium.Cartesian3(Math.sin(sun), Math.cos(sun), 0) },
        drawingBufferHeight: 1080,
      },
    }
    sky.update(frame, { enableLighting: isLit } as Cesium.Globe)
    return stars.update(frame, isHdr) as StarCommand | undefined
  }
  return { draw, known, original, sky, stars }
}

function createLoadedLayers() {
  const layers = createLayers()
  layers.stars.setCatalogue(catalogue)
  return layers
}

let errors: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  gpu.shadersFail = false
  gpu.made.length = 0
  gpu.uploads = 0
  errors = vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  errors.mockRestore()
})

describe('limitingMagnitude', () => {
  it.each([
    [0.35, 0.658],
    [0.75, 2.179],
    [1, 3],
  ])('is right for the table figure %s', (share, limit) => {
    expect(limitingMagnitude(share)).toBeCloseTo(limit, 3)
  })

  it('shows no star at 0 and grows from there without a jump', () => {
    expect(limitingMagnitude(0)).toBe(Number.NEGATIVE_INFINITY)
    const limits = Array.from({ length: 101 }, (_, i) => limitingMagnitude(i / 100))
    for (let i = 1; i < limits.length; i++) expect(limits[i]).toBeGreaterThan(limits[i - 1])
    expect(limitingMagnitude(1e-6)).toBeLessThan(SIRIUS.magnitude)
  })
})

describe('directionAt', () => {
  it('moves a star along the ecliptic by the precession of 27 years', () => {
    const later = Cesium.JulianDate.addDays(new Cesium.JulianDate(2451545), 27 * 365.25, new Cesium.JulianDate())
    const start = { rightAscensionDeg: 0, declinationDeg: 0, magnitude: 1, colourIndex: 0 }
    const moved = directionAt(start, later)
    const degrees = degreesBetween(Cesium.Cartesian3.UNIT_X, moved)
    expect(degrees).toBeGreaterThan(0.37)
    expect(degrees).toBeLessThan(0.38)
    // The ecliptic is the equator turned by 23.44 degrees about the x axis.
    const tilt = Cesium.Math.toRadians(23.44)
    const offEcliptic = Math.asin(moved.z * Math.cos(tilt) - moved.y * Math.sin(tilt))
    expect(Math.abs(Cesium.Math.toDegrees(offEcliptic))).toBeLessThan(0.001)
    expect(moved.y).toBeGreaterThan(0)
  })

  it.each([0, 6, 12, 18])("keeps Polaris at the observer's latitude at %s hours", (hour) => {
    const time = Cesium.JulianDate.addHours(NEW_YEAR, hour, new Cesium.JulianDate())
    for (const latitude of [34, 61]) {
      const up = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(Cesium.Cartesian3.fromDegrees(-118, latitude))
      const altitude = 90 - degreesBetween(overEarth(POLARIS, time), up)
      expect(Math.abs(altitude - latitude)).toBeLessThan(1)
    }
  })

  /*
   * Sirius on 2027-01-01 at 0:00 UT, worked out by hand:
   * - Sidereal time at Greenwich: 9861.5 days after J2000, 280.4606 + 360.98564737 * 9861.5 = 100.422 degrees (mod 360).
   * - Place at J2000: right ascension 101.2872, declination -16.7161.
   * - Precession a year: 46.124 + 20.043 sin(ra) tan(dec) = 40.22 arcseconds in right ascension and
   *   20.043 cos(ra) = -3.92 in declination; over 27 years +0.3017 and -0.0294 degrees.
   * - Its own motion over 27 years: -0.004 and -0.009 degrees.
   * So it stands at right ascension 101.585 and declination -16.755, straight over 16.755 S and
   * 101.585 - 100.422 = 1.163 E.
   */
  it('puts Sirius over the place on the ground worked out by hand', () => {
    const longitude = Cesium.Math.toRadians(1.163)
    const latitude = Cesium.Math.toRadians(-16.755)
    const expected = new Cesium.Cartesian3(
      Math.cos(latitude) * Math.cos(longitude),
      Math.cos(latitude) * Math.sin(longitude),
      Math.sin(latitude),
    )
    expect(degreesBetween(overEarth(SIRIUS, NEW_YEAR), expected)).toBeLessThan(0.2)
  })
})

describe('lookOf', () => {
  const look = (magnitude: number, colourIndex: number) =>
    lookOf({ rightAscensionDeg: 0, declinationDeg: 0, magnitude, colourIndex })

  it('draws a brighter star brighter and wider, from 0.8 to 1.2 pixels', () => {
    expect(look(3, 0.3).sigmaPx).toBeCloseTo(0.8, 6)
    expect(look(-1.5, 0.3).sigmaPx).toBeCloseTo(1.2, 6)
    const peaks = [3, 2, 1, 0].map((magnitude) => look(magnitude, 0.3).colour.x)
    expect(peaks).toEqual([...peaks].sort((a, b) => a - b))
    for (const star of catalogue) expect(lookOf(star).colour.x).toBeLessThan(1)
  })

  it('leaves most stars white, a blue one bluish and an orange one warm', () => {
    const white = look(2, 0.3).colour
    expect(white.x).toBe(white.z)
    const blue = look(2, -0.25).colour
    expect(blue.z).toBeGreaterThan(blue.x)
    const orange = look(2, 1.6).colour
    expect(orange.x).toBeGreaterThan(orange.z)
  })
})

type Colour = [number, number, number]

/** The sky's screen colour at 45 degrees up, on the side away from the sun */
function skyBehindStars(sunDeg: number): Colour {
  const sky = createSkyColours()
  writeSkyColours(sunDeg, sky)
  const { x, y, z } = sky.colours[2 * SKY_KNOTS - 2]
  return [x, y, z]
}

/** A figure of the shader's own text */
function shaderFigure(name: string): number {
  const found = new RegExp(`const float ${name} = ([\\d.]+);`).exec(BEFORE_TONEMAPPING)
  return Number(found?.[1])
}

const GAMMA = 2.2
const MOST_SEEN = shaderFigure('MOST_SEEN')
const START = shaderFigure('START')
const DESATURATION = shaderFigure('DESATURATION')
const ROOM = 1 - START
const mapped = (colour: Colour, change: (value: number) => number) => colour.map(change) as Colour

/** The shader's gamma and beforeTonemapping, line by line */
function toHdr(screen: Colour): Colour {
  const seen = mapped(screen, (value) => value ** GAMMA)
  const seenPeak = Math.max(...seen)
  const newPeak = Math.min(seenPeak, MOST_SEEN)
  let colour = mapped(seen, (value) => (value * newPeak) / Math.max(seenPeak, 1e-4))
  if (newPeak > START) {
    const peak = (ROOM * ROOM) / (1 - newPeak) - ROOM + START
    const grey = 1 - 1 / (DESATURATION * (peak - newPeak) + 1)
    colour = mapped(colour, (value) => (Math.max((value - newPeak * grey) / (1 - grey), 0) * peak) / newPeak)
  }
  const low = Math.min(...colour)
  return mapped(colour, (value) => value + (low < 0.04 ? Math.sqrt(low / 6.25) - low : 0.04))
}

/** CesiumJS's czm_pbrNeutralTonemapping and its gamma after it, line by line */
function onScreen(light: Colour): Colour {
  const low = Math.min(...light)
  const offset = low < 0.08 ? low - 6.25 * low * low : 0.04
  let colour = mapped(light, (value) => value - offset)
  const peak = Math.max(...colour)
  if (peak >= 0.76) {
    const newPeak = 1 - (0.24 * 0.24) / (peak + 0.24 - 0.76)
    const grey = 1 - 1 / (0.15 * (peak - newPeak) + 1)
    colour = mapped(colour, (value) => {
      const pressed = (value * newPeak) / peak
      return pressed + (newPeak - pressed) * grey
    })
  }
  return mapped(colour, (value) => value ** (1 / GAMMA))
}

describe('a star in high dynamic range', () => {
  it('is told in every frame, with the colour of that frame behind it', () => {
    const { draw } = createLoadedLayers()
    for (const sunDeg of [-12, -18, -10.5]) {
      const { uniformMap } = draw({ sunDeg, isHdr: true }) as StarCommand
      expect(uniformMap.u_isHdr()).toBe(true)
      const { x, y, z } = uniformMap.u_skyColour() as Cesium.Cartesian3
      for (const [channel, value] of skyBehindStars(sunDeg).entries()) {
        expect([x, y, z][channel], `${sunDeg} degrees, channel ${channel}`).toBeCloseTo(value, 4)
      }
    }
    expect(draw({ isHdr: false })?.uniformMap.u_isHdr()).toBe(false)
  })

  it("is worked out by the sky shader's own lines", () => {
    expect(NATURAL_SKY_FS).toContain(BEFORE_TONEMAPPING)
    expect(NATURAL_STARS_FS).toContain(BEFORE_TONEMAPPING)
    expect(NATURAL_STARS_FS).toContain('return beforeTonemapping(pow(screen, vec3(czm_gamma)));')
    expect(NATURAL_STARS_FS).toContain(
      'if (u_isHdr) color = toHdr(min(u_skyColour + color, 1.0)) - toHdr(u_skyColour);',
    )
  })

  it.each([
    [-12, 0.15],
    [-12, 0.4],
    [-12, 0.8],
    [-18, 0.15],
    [-18, 0.4],
    [-18, 0.8],
  ])('is seen as without it over the sky of %s degrees, with a colour of %s', (sunDeg, star) => {
    const sky = skyBehindStars(sunDeg)
    const both = mapped(sky, (value) => Math.min(value + star, 1))
    const before = toHdr(sky)
    const after = toHdr(both)
    const light = before.map((value, channel) => value + (after[channel] - value)) as Colour
    // The shared lines dim a colour whose brightest channel is over their limit, here only 0.8 at -12 degrees.
    const dimmed = Math.min(1, MOST_SEEN ** (1 / GAMMA) / Math.max(...both))
    for (const [channel, value] of onScreen(light).entries()) {
      expect(Math.abs(value - both[channel] * dimmed), `channel ${channel}`).toBeLessThan(0.01)
    }
    expect(dimmed < 1).toBe(sunDeg === -12 && star === 0.8)
  })
})

describe('NaturalStars', () => {
  it('draws every star of the table in one draw at full night', () => {
    const { draw, original } = createLoadedLayers()
    const command = draw()
    expect(command?.count).toBe(172)
    expect(command?.uniformMap.u_limitingMagnitude()).toBe(3)
    expect(original.update).not.toHaveBeenCalled()
  })

  it.each([20, 0, -3, -6])('draws no star with the sun at %s degrees', (sunDeg) => {
    expect(createLoadedLayers().draw({ sunDeg })).toBeUndefined()
  })

  it('brings the stars in after the last row of the sky without any', () => {
    const lastStarless = SKY_ROWS.filter((row) => row.stars === 0).at(-1)
    const { draw } = createLoadedLayers()
    expect(draw({ sunDeg: lastStarless?.sunDeg })).toBeUndefined()
    expect(draw({ sunDeg: -9 })?.uniformMap.u_limitingMagnitude()).toBeCloseTo(0.658, 2)
  })

  it.each([20, -9, -30])('draws no star with Globe Lighting off and the sun at %s degrees', (sunDeg) => {
    expect(createLoadedLayers().draw({ sunDeg, isLit: false })).toBeUndefined()
  })

  it("draws no star over CesiumJS's own sky", () => {
    const { draw, known } = createLoadedLayers()
    expect(draw()).toBeDefined()
    expect(draw({ heightM: 70_000 })).toBeUndefined()
    known.sun = false
    expect(draw()).toBeUndefined()
  })

  it('draws nothing when it is hidden, by the star box it stands in for too', () => {
    const { draw, original, stars } = createLoadedLayers()
    stars.show = false
    expect(original.show).toBe(false)
    expect(draw()).toBeUndefined()
    stars.show = true
    expect(draw()).toBeDefined()
  })

  it('draws nothing outside the picture, in a flat map and before its table has come', () => {
    const { draw, stars } = createLayers()
    expect(draw()).toBeUndefined()
    const madeForSky = gpu.made.length
    stars.setCatalogue(catalogue)
    expect(draw({ isRender: false })).toBeUndefined()
    expect(draw({ mode: Cesium.SceneMode.SCENE2D })).toBeUndefined()
    expect(gpu.made).toHaveLength(madeForSky)
    expect(draw()).toBeDefined()
    expect(gpu.made).toHaveLength(madeForSky + 2)
  })

  it('works out the places again only when the clock has moved by more than 180 days', () => {
    const { draw } = createLoadedLayers()
    const at = (days: number) => Cesium.JulianDate.addDays(NEW_YEAR, days, new Cesium.JulianDate())
    const { typedArray } = draw()?.vertexArray.attributes[0].vertexBuffer ?? { typedArray: new Float32Array(8) }
    const first = typedArray.slice(0, 3)
    draw({ time: at(180) })
    draw({ time: at(-180) })
    expect(gpu.uploads).toBe(0)
    draw({ time: at(3650) })
    draw({ time: at(3651) })
    expect(gpu.uploads).toBe(1)
    expect(typedArray.slice(0, 3)).not.toEqual(first)
    const sirius = directionAt(SIRIUS, at(3650))
    expect(typedArray[0]).toBeCloseTo(sirius.x, 6)
    expect(typedArray[2]).toBeCloseTo(sirius.z, 6)
  })

  it('logs a shader that does not link once and draws no star and no picture of CesiumJS', () => {
    gpu.shadersFail = true
    const { draw, original } = createLoadedLayers()
    errors.mockClear()
    // The sky's own shader fails here too, so the star layer is given a sky of its own.
    const view = { share: 1, up: Cesium.Cartesian3.UNIT_X, horizonDipDeg: 0, skyColour: Cesium.Cartesian3.ZERO }
    const stars = new NaturalStars(original as unknown as Cesium.SkyBox, view)
    stars.setCatalogue(catalogue)
    const frame = { mode: Cesium.SceneMode.SCENE3D, passes: { render: true }, time: NEW_YEAR, context: {} }
    expect(stars.update(frame, false)).toBeUndefined()
    expect(stars.update(frame, false)).toBeUndefined()
    expect(errors).toHaveBeenCalledTimes(1)
    expect(gpu.made.map((resource) => resource.destroyed)).toEqual([1, 1])
    expect(original.update).not.toHaveBeenCalled()
    expect(draw()).toBeUndefined()
  })

  it('compiles all of its shader when it is built', () => {
    expect(NATURAL_STARS_VS).not.toMatch(/#\s*(if|elif|else)/)
    expect(NATURAL_STARS_FS).not.toMatch(/#\s*(if|elif|else)/)
  })

  it('destroys the star box it stands in for with the scene, and leaves it alone when it is released', () => {
    const first = createLoadedLayers()
    first.stars.release()
    expect(first.original.destroy).not.toHaveBeenCalled()
    const second = createLoadedLayers()
    expect(second.stars.isDestroyed()).toBe(false)
    second.stars.destroy()
    expect(second.stars.isDestroyed()).toBe(true)
    expect(second.original.destroy).toHaveBeenCalledTimes(1)
  })
})
