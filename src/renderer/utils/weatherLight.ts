import * as Cesium from 'cesium'
import { NIGHT_BRIGHTNESS } from '@/constants/lighting'
import { lerp } from '@/utils/geoMath'
import { createHazeLight, type HazeLight, hazeColour, writeHazeLight } from '@/utils/haze'
import { LUMINANCE } from '@/utils/hazeStage.glsl'
import { groundShare, lightLevel } from '@/utils/naturalLight'
import { SUN_STEP_DEG } from '@/utils/naturalSky'
import { createCloudColours, DAY_SKY_SUN_DEG, decode, encode, writeCloudColours } from '@/utils/naturalSkyColours'
import { type FogTint, stageFogTint } from '@/utils/weatherStage'

/**
 * The light on the clouds, the METAR fog and the wet ground, from the one light outside and the sky's table.
 *
 * `useCesiumWeatherStages` hands it to the shaders of the weather stage, which only mix the colours toward and away from
 * the sun by where a pixel looks.
 */

/** What a view's weather is lit by, asked once a frame */
export interface WeatherLightInputs {
  /** From earth-fixed axes to the east-north-up frame the stage draws in */
  rotation: Cesium.Matrix3
  /**
   * The fog as it is drawn: its density, 0 for none, its colour by day, 0 to 1, and the part of the sky hidden to it,
   * 0 to 1, 1 with the sky obscured
   */
  fog: { density: number; tint: FogTint; cover: number }
  /** The part of the sky the clouds cover, 0 to 1 */
  cloudCover: number
}

/** The colour wet ground and an overcast's underside go by without any fog */
const NO_FOG_TINT = stageFogTint(null)

const TOWARD = 1
const AWAY = 0
const DAY_SUN_SINE = Math.sin(Cesium.Math.toRadians(DAY_SKY_SUN_DEG))

// Light in fog is scattered many times, so it depends less on direction, and is less coloured, than the haze's.
const FOG_TOWARD_SHARE = 0.35
const FOG_GREY_SHARE = 0.5

const fogNow = new Cesium.Cartesian3()
const fogByDay = new Cesium.Cartesian3()
const hazeAway = new Cesium.Cartesian3()

/** The haze's linear light in one direction, `facing` as `hazeColour` takes it */
function hazeLinear(haze: HazeLight, facing: number, result: Cesium.Cartesian3): Cesium.Cartesian3 {
  hazeColour(haze, facing, result)
  return Cesium.Cartesian3.fromElements(decode(result.x), decode(result.y), decode(result.z), result)
}

/** The linear light the fog toward the sun takes of a haze: mixed with that away from it, and half way to grey */
function fogTowardLinear(haze: HazeLight, result: Cesium.Cartesian3): Cesium.Cartesian3 {
  hazeLinear(haze, AWAY, hazeAway)
  hazeLinear(haze, TOWARD, result)
  Cesium.Cartesian3.midpoint(result, hazeAway, hazeAway)
  Cesium.Cartesian3.lerp(hazeAway, result, FOG_TOWARD_SHARE, result)
  const grey = LUMINANCE[0] * result.x + LUMINANCE[1] * result.y + LUMINANCE[2] * result.z
  result.x = lerp(result.x, grey, FOG_GREY_SHARE)
  result.y = lerp(result.y, grey, FOG_GREY_SHARE)
  result.z = lerp(result.z, grey, FOG_GREY_SHARE)
  return result
}

/** Writes the fog's colour: its tint, with each channel's light changed as that of `now` has from that of `day` */
function writeFogColour(
  tint: FogTint,
  now: Cesium.Cartesian3,
  day: Cesium.Cartesian3,
  result: Cesium.Cartesian3,
): void {
  result.x = encode((decode(tint[0]) * now.x) / day.x)
  result.y = encode((decode(tint[1]) * now.y) / day.y)
  result.z = encode((decode(tint[2]) * now.z) / day.z)
}

/** The share of its light under a clear sky that the sky keeps under a cover, whatever the Night Brightness setting */
export function coverShare(sunDeg: number, cloudCover: number): number {
  const floor = NIGHT_BRIGHTNESS.default
  return groundShare(sunDeg, cloudCover, floor) / groundShare(sunDeg, 0, floor)
}

/** How much daylight a clear sky gives, 0 to 1, with a sun above a day's counted as that */
function dayLevel(sunDeg: number): number {
  return lightLevel({ sunHeight: Math.min(sunDeg, DAY_SKY_SUN_DEG), cloudCover: 0 })
}

/**
 * The day's share under a cover, as far as there is day: the share at a day's height at full day, and 1 with the sun
 * down, so that dividing it out brightens nothing at night
 */
function dayNorm(day: number, cloudCover: number): number {
  return lerp(1, coverShare(DAY_SKY_SUN_DEG, cloudCover), day)
}

/**
 * How much daylight there is for the rain, the snow, the wet ground and the flashes: 1 from a day's sun up under any
 * cover
 *
 * @param sunHeight - The sun's height in degrees, or null before it is known
 * @param cloudCover - The part of the sky the clouds cover, 0 to 1
 * @returns The level of `lightLevel` over that of a day's sun under the same cover
 */
export function weatherLevel(sunHeight: number | null, cloudCover: number): number {
  if (sunHeight === null) return 1
  const held = Math.min(sunHeight, DAY_SKY_SUN_DEG)
  return lightLevel({ sunHeight: held, cloudCover }) / lightLevel({ sunHeight: DAY_SKY_SUN_DEG, cloudCover })
}

/** The scene's fields that Cesium's types leave out */
interface PrivateScene {
  context: { uniformState: { sunDirectionWC: Cesium.Cartesian3 } }
  frameState: { frameNumber: number }
}

/** What the colours were last worked out for */
interface Written {
  sunDeg: number
  tint: FogTint
  fogCover: number
  cloudCover: number
}

/** The light of one viewport's weather, worked out at the first uniform asked for in a frame, when the sun is in place */
export class ViewWeatherLight {
  /** Screen colours of the fog toward the sun and away from it, 0 to 1 */
  readonly fogToward = new Cesium.Cartesian3()
  readonly fogAway = new Cesium.Cartesian3()
  /** The same two for a fog without a tint of its own */
  readonly fogGreyToward = new Cesium.Cartesian3()
  readonly fogGreyAway = new Cesium.Cartesian3()
  readonly clouds = createCloudColours()
  /** The sun's direction the clouds are lit from */
  readonly sunDirection = new Cesium.Cartesian3()
  /** The sun's level direction, east and north */
  readonly sunAround = new Cesium.Cartesian2(1, 0)
  /** Power that narrows the glow round that direction */
  glowPower = 1
  /** How much daylight there is, from `weatherLevel` */
  level = 1
  private frameNumber = Number.NaN
  private day = 1
  private written: Written = { sunDeg: Number.NaN, tint: [0, 0, 0], fogCover: 0, cloudCover: 0 }
  private readonly haze = createHazeLight()
  private readonly hazeByDay = createHazeLight()
  private readonly scene: Cesium.Scene
  private readonly inputs: () => WeatherLightInputs

  /**
   * @param scene - The scene the weather is drawn in
   * @param inputs - Asked in every frame, so that a change shows in the next one
   */
  constructor(scene: Cesium.Scene, inputs: () => WeatherLightInputs) {
    this.scene = scene
    this.inputs = inputs
  }

  /** The light of the frame being drawn */
  current(): this {
    const { context, frameState } = this.scene as unknown as PrivateScene
    if (frameState.frameNumber === this.frameNumber) return this
    this.frameNumber = frameState.frameNumber
    const { rotation, fog, cloudCover } = this.inputs()
    // Without any fog drawn, nothing else in the view has its tint.
    const tint = fog.density > 0 ? fog.tint : NO_FOG_TINT
    const sunDeg = this.placeSun(rotation, context.uniformState.sunDirectionWC)
    if (this.scene.globe.enableLighting) {
      this.write({ sunDeg, tint, fogCover: fog.cover, cloudCover })
    } else {
      this.raiseSun()
      this.write({ sunDeg: DAY_SKY_SUN_DEG, tint, fogCover: 0, cloudCover: 0 })
    }
    return this
  }

  /** Finds the sun and returns its height, degrees */
  private placeSun(rotation: Cesium.Matrix3, sunDirectionWC: Cesium.Cartesian3): number {
    const sun = Cesium.Matrix3.multiplyByVector(rotation, sunDirectionWC, this.sunDirection)
    Cesium.Cartesian3.normalize(sun, sun)
    const level = Math.hypot(sun.x, sun.y)
    // Right under the sun no direction is toward it; the day's colours are the same all round.
    if (level > Cesium.Math.EPSILON6) Cesium.Cartesian2.fromElements(sun.x / level, sun.y / level, this.sunAround)
    return Cesium.Math.toDegrees(Math.asin(Cesium.Math.clamp(sun.z, -1, 1)))
  }

  /** Lights the clouds from no lower than a day's sun, so that they are not lit from below with the sun down */
  private raiseSun(): void {
    const { sunDirection, sunAround } = this
    if (sunDirection.z >= DAY_SUN_SINE) return
    const level = Math.sqrt(1 - DAY_SUN_SINE ** 2)
    Cesium.Cartesian3.fromElements(sunAround.x * level, sunAround.y * level, DAY_SUN_SINE, sunDirection)
  }

  private write(next: Written): void {
    const { written } = this
    const hasSunMoved = !(Math.abs(next.sunDeg - written.sunDeg) < SUN_STEP_DEG)
    const isCloudsSame = !hasSunMoved && next.cloudCover === written.cloudCover
    if (isCloudsSame && next.tint === written.tint && next.fogCover === written.fogCover) return
    // Within a step of the sun the colours stay those of one height, whatever else changes.
    if (!hasSunMoved) next.sunDeg = written.sunDeg
    this.written = next
    // An eased cover changes the fog in every frame, which the clouds do not follow.
    if (!isCloudsSame) this.writeClouds(this.written)
    this.writeFog(this.written)
  }

  private writeClouds({ sunDeg, cloudCover }: Written): void {
    this.level = weatherLevel(sunDeg, cloudCover)
    this.day = dayLevel(sunDeg)
    // Against the day's share, so that by day the clouds are lit alike under any cover.
    const share = coverShare(Math.min(sunDeg, DAY_SKY_SUN_DEG), cloudCover) / dayNorm(this.day, cloudCover)
    writeCloudColours(sunDeg, share, this.clouds)
  }

  private writeFog({ sunDeg, tint, fogCover }: Written): void {
    // Held at the day's height and under the same cover, so that by day the fog keeps its tint whatever the clouds.
    writeHazeLight(Math.min(sunDeg, DAY_SKY_SUN_DEG), fogCover, this.haze)
    writeHazeLight(DAY_SKY_SUN_DEG, fogCover, this.hazeByDay)
    this.hazeByDay.share *= dayNorm(this.day, fogCover) / coverShare(DAY_SKY_SUN_DEG, fogCover)
    this.glowPower = this.haze.glowPower
    const toward = fogTowardLinear(this.haze, fogNow)
    const towardByDay = fogTowardLinear(this.hazeByDay, fogByDay)
    writeFogColour(tint, toward, towardByDay, this.fogToward)
    // An overcast's underside meets the fog far off, so it eases with the fog's cover and not at once with the clouds'.
    writeFogColour(NO_FOG_TINT, toward, towardByDay, this.fogGreyToward)
    const away = hazeLinear(this.haze, AWAY, fogNow)
    const awayByDay = hazeLinear(this.hazeByDay, AWAY, fogByDay)
    writeFogColour(tint, away, awayByDay, this.fogAway)
    writeFogColour(NO_FOG_TINT, away, awayByDay, this.fogGreyAway)
  }
}
