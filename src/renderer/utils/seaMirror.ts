import * as Cesium from 'cesium'
import { lerp, smoothstep } from '@/utils/geoMath'
import type { HazeInputs } from '@/utils/haze'
import { LUMINANCE } from '@/utils/hazeStage.glsl'
import { CLOUD_POWER } from '@/utils/naturalLight'
import { glowPowerAt, MAX_CAMERA_HEIGHT_M, SUN_STEP_DEG } from '@/utils/naturalSky'
import { createSkyColours, decode, type SkyColours, skyColourAt, writeSkyColours } from '@/utils/naturalSkyColours'
import {
  SEA_MIRROR_BODY,
  SEA_MIRROR_GLOBALS,
  SEA_SKY_HIGH_DEG,
  SEA_SKY_LOW_DEG,
  TERRAIN_MARK,
  TERRAIN_MARK_GLOBAL,
} from '@/utils/seaMirror.glsl'
import { waterMark } from '@/utils/waterMark'
import { coverShare } from '@/utils/weatherLight'

/** Sun height up to which the water mirrors all it can, and the one from which it mirrors nothing, degrees */
const FULL_SUN_DEG = 5
const NONE_SUN_DEG = 20

/** The sky that water mirrors at one sun height and cloud cover, as the shader reads it: linear light, 0 to 1 */
export interface SeaSky {
  /** The clear sky's screen colours at that sun height */
  readonly sky: SkyColours
  readonly towardLow: Cesium.Cartesian3
  readonly towardHigh: Cesium.Cartesian3
  readonly awayLow: Cesium.Cartesian3
  readonly awayHigh: Cesium.Cartesian3
  /** Power that narrows the glow round the sun's direction */
  glowPower: number
}

export function createSeaSky(): SeaSky {
  return {
    sky: createSkyColours(),
    towardLow: new Cesium.Cartesian3(),
    towardHigh: new Cesium.Cartesian3(),
    awayLow: new Cesium.Cartesian3(),
    awayHigh: new Cesium.Cartesian3(),
    glowPower: 1,
  }
}

/** Turns a screen colour into linear light, dimmed to a share and turned to grey */
function toCloudedLight(colour: Cesium.Cartesian3, share: number, greyness: number): void {
  const red = decode(colour.x)
  const green = decode(colour.y)
  const blue = decode(colour.z)
  const grey = LUMINANCE[0] * red + LUMINANCE[1] * green + LUMINANCE[2] * blue
  colour.x = share * lerp(red, grey, greyness)
  colour.y = share * lerp(green, grey, greyness)
  colour.z = share * lerp(blue, grey, greyness)
}

/**
 * Writes the sky that water mirrors for a sun height and a cloud cover
 *
 * @param sunDeg - Sun height, degrees
 * @param cloudCover - The part of the sky the clouds cover, 0 to 1
 * @param result - Written in place
 */
export function writeSeaSky(sunDeg: number, cloudCover: number, result: SeaSky): void {
  const { sky, towardLow, towardHigh, awayLow, awayHigh } = result
  writeSkyColours(sunDeg, sky)
  skyColourAt(sky, 'toward', SEA_SKY_LOW_DEG, towardLow)
  skyColourAt(sky, 'toward', SEA_SKY_HIGH_DEG, towardHigh)
  skyColourAt(sky, 'away', SEA_SKY_LOW_DEG, awayLow)
  skyColourAt(sky, 'away', SEA_SKY_HIGH_DEG, awayHigh)
  const share = coverShare(sunDeg, cloudCover)
  const greyness = cloudCover ** CLOUD_POWER
  for (const colour of [towardLow, towardHigh, awayLow, awayHigh]) toCloudedLight(colour, share, greyness)
  result.glowPower = glowPowerAt(sunDeg)
}

/** The fields of the scene and its globe that Cesium's types leave out */
interface PrivateScene {
  context: { uniformState: { sunDirectionWC: Cesium.Cartesian3 } }
  frameState: { frameNumber: number }
}
interface PrivateGlobe {
  _surfaceShaderSet?: { baseFragmentShaderSource?: { sources?: string[] } }
  _surface: { _tileProvider: { materialUniformMap: UniformMap | undefined } }
}

type UniformMap = Record<string, () => unknown>

/** The mirror of one viewport, worked out at the first uniform the globe asks for in a frame, when the sun is in place */
class ViewSeaMirror {
  readonly light = createSeaSky()
  readonly sunAround = new Cesium.Cartesian2(1, 0)
  /** How much the water mirrors, 0 to 1 */
  strength = 0
  private frameNumber = Number.NaN
  private writtenSunDeg = Number.NaN
  private writtenCover = Number.NaN
  private readonly enuToFixed = new Cesium.Matrix4()
  private readonly ecefToEnu = new Cesium.Matrix3()
  private readonly sunEnu = new Cesium.Cartesian3()
  private readonly scene: Cesium.Scene
  private readonly inputs: () => HazeInputs

  constructor(scene: Cesium.Scene, inputs: () => HazeInputs) {
    this.scene = scene
    this.inputs = inputs
  }

  current(): this {
    const { context, frameState } = this.scene as unknown as PrivateScene
    if (frameState.frameNumber === this.frameNumber) return this
    this.frameNumber = frameState.frameNumber
    const inputs = this.inputs()
    this.strength = 0
    if (!this.canMirror(inputs)) return this
    const sunDeg = this.placeSun(context.uniformState.sunDirectionWC)
    this.strength = 1 - smoothstep((sunDeg - FULL_SUN_DEG) / (NONE_SUN_DEG - FULL_SUN_DEG))
    if (this.strength > 0) this.writeLight(sunDeg, inputs.cloudCover)
    return this
  }

  private canMirror({ sunElevation, viewMode }: HazeInputs): boolean {
    const { camera, globe } = this.scene
    return (
      sunElevation !== null &&
      viewMode !== 'topdown' &&
      globe.enableLighting &&
      camera.positionCartographic.height <= MAX_CAMERA_HEIGHT_M
    )
  }

  /** Finds the sun's level direction and returns its height, degrees */
  private placeSun(sunDirectionWC: Cesium.Cartesian3): number {
    Cesium.Transforms.eastNorthUpToFixedFrame(this.scene.camera.positionWC, Cesium.Ellipsoid.WGS84, this.enuToFixed)
    Cesium.Matrix4.getMatrix3(this.enuToFixed, this.ecefToEnu)
    Cesium.Matrix3.transpose(this.ecefToEnu, this.ecefToEnu)
    const sun = Cesium.Matrix3.multiplyByVector(this.ecefToEnu, sunDirectionWC, this.sunEnu)
    const level = Math.hypot(sun.x, sun.y)
    // Right under the sun no direction is toward it, and nothing is mirrored then.
    if (level > Cesium.Math.EPSILON6) Cesium.Cartesian2.fromElements(sun.x / level, sun.y / level, this.sunAround)
    return Cesium.Math.toDegrees(Math.asin(Cesium.Math.clamp(sun.z, -1, 1)))
  }

  private writeLight(sunDeg: number, cloudCover: number): void {
    if (cloudCover === this.writtenCover && Math.abs(sunDeg - this.writtenSunDeg) < SUN_STEP_DEG) return
    writeSeaSky(sunDeg, cloudCover, this.light)
    this.writtenSunDeg = sunDeg
    this.writtenCover = cloudCover
  }
}

const FUNCTION_NAME = 'computeWaterColor'
const PARAMETERS = [
  'vec3 positionEyeCoordinates',
  'vec2 textureCoordinates',
  'mat3 enuToEye',
  'vec4 imageryColor',
  'float maskValue',
  'float fade',
]

/** The start of the function's definition, up to and with its opening brace, however a build spaces it */
const DEFINITION = new RegExp(
  `vec4\\s+${FUNCTION_NAME}\\s*\\(\\s*${PARAMETERS.join(',').replaceAll(' ', '\\s+').replaceAll(',', '\\s*,\\s*')}\\s*\\)\\s*\\{`,
  'g',
)

/** The statement that lays a tile's imagery together */
const DAY_COLOUR = /vec4\s+color\s*=\s*computeDayColor\s*\([^;]*\)\s*;/g

/** Index of the brace that closes a block, or -1 when none does; `start` is just after the opening one */
function closingBrace(text: string, start: number): number {
  let depth = 1
  for (let i = start; i < text.length; i++) {
    if (text[i] === '{') depth++
    else if (text[i] === '}') depth--
    if (depth === 0) return i
  }
  return -1
}

/** A shader text with the mark on terrain, or null unless the statement it follows is there exactly once */
function withTerrainMark(text: string): string | null {
  if ([...text.matchAll(DAY_COLOUR)].length !== 1) return null
  return TERRAIN_MARK_GLOBAL + text.replace(DAY_COLOUR, (statement) => statement + TERRAIN_MARK)
}

/** A shader text with the mirror in the place of CesiumJS's water, or null unless the function is there exactly once */
function withMirror(text: string): string | null {
  const definitions = [...text.matchAll(DEFINITION)]
  if (definitions.length !== 1) return null
  const start = definitions[0].index
  const bodyStart = start + definitions[0][0].length
  const end = closingBrace(text, bodyStart)
  if (end < 0) return null
  return text.slice(0, start) + SEA_MIRROR_GLOBALS + text.slice(start, bodyStart) + SEA_MIRROR_BODY + text.slice(end)
}

/**
 * Puts the mirror in the place of CesiumJS's own water in the globe's shader, and the mark on its terrain
 *
 * @param sources - The parts of the shader's text, changed in place; left unchanged, with one error logged, unless the
 *   function that colours the water and the statement the mark follows are there exactly once,
 *   in one part. Parts that have the mirror already stay as they are.
 * @returns Whether the shader has the mirror
 */
export function patchWaterShader(sources: string[] | undefined): boolean {
  if (sources?.some((text) => text.includes(SEA_MIRROR_BODY))) return true
  const patched =
    sources?.map((text) => {
      const mirrored = withMirror(text)
      return mirrored === null ? null : withTerrainMark(mirrored)
    }) ?? []
  if (!sources || patched.filter((text) => text !== null).length !== 1) {
    const { VERSION } = Cesium as unknown as { VERSION: string }
    console.error(
      `[seaMirror] The globe shader of CesiumJS ${VERSION} has no single ${FUNCTION_NAME} to replace or place for the terrain mark`,
    )
    return false
  }
  for (const [i, text] of patched.entries()) sources[i] = text ?? sources[i]
  return true
}

/**
 * Makes a globe's water mirror the sky, once CesiumJS's water effect is switched on
 *
 * CesiumJS writes the globe's shader text and its map of extra uniforms anew only when the globe is given a material,
 * which this app never does, so both last as long as the viewer.
 *
 * @param scene - The scene of the globe
 * @param inputs - Asked in every frame, so that a change shows in the next one
 * @returns Whether the globe's shader could be changed; when not, the water effect must stay off
 */
export function addSeaMirror(scene: Cesium.Scene, inputs: () => HazeInputs): boolean {
  const globe = scene.globe as unknown as PrivateGlobe
  if (!patchWaterShader(globe._surfaceShaderSet?.baseFragmentShaderSource?.sources)) return false
  const mirror = new ViewSeaMirror(scene, inputs)
  const tiles = globe._surface._tileProvider
  tiles.materialUniformMap = {
    ...tiles.materialUniformMap,
    u_waterMark: () => waterMark(scene),
    u_seaMirror: () => mirror.current().strength,
    u_seaTowardLow: () => mirror.current().light.towardLow,
    u_seaTowardHigh: () => mirror.current().light.towardHigh,
    u_seaAwayLow: () => mirror.current().light.awayLow,
    u_seaAwayHigh: () => mirror.current().light.awayHigh,
    u_seaSunAround: () => mirror.current().sunAround,
    u_seaGlowPower: () => mirror.current().light.glowPower,
  }
  return true
}
