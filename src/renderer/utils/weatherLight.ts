import * as Cesium from 'cesium'
import { NIGHT_BRIGHTNESS } from '@/constants/lighting'
import { lerp, smoothstep } from '@/utils/geoMath'
import { createHazeLight, type HazeLight, hazeColour, writeHazeLight } from '@/utils/haze'
import { LUMINANCE } from '@/utils/hazeStage.glsl'
import { groundShare, lightLevel } from '@/utils/naturalLight'
import { SUN_STEP_DEG } from '@/utils/naturalSky'
import {
  createCloudColours,
  createSkyColours,
  DAY_SKY_SUN_DEG,
  decode,
  encode,
  skyColourAt,
  writeCloudColours,
  writeSkyColours,
} from '@/utils/naturalSkyColours'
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
  /** The cover the wet ground's sheen goes by, 0 to 1 (`SheenCover`) */
  sheenCover: number
  /** The rain, drizzle and hail falling, on its way to the weather's rate, millimetres an hour */
  rainMmH: number
}

/** The colour wet ground and an overcast's underside go by without any fog */
const NO_FOG_TINT = stageFogTint(null)

const TOWARD = 1
const AWAY = 0
const DAY_SUN_SINE = Math.sin(Cesium.Math.toRadians(DAY_SKY_SUN_DEG))

// Light in fog is scattered many times, so it depends less on direction, and is less coloured, than the haze's.
const FOG_TOWARD_SHARE = 0.35
const FOG_GREY_SHARE = 0.5

// The wet ground mirrors the clear sky in full up to a few clouds and none of it from a broken deck on.
const SHEEN_CLEAR_COVER = 2 / 8
const SHEEN_GREY_COVER = 5 / 8
const SHEEN_GREY_RAIN_MM_H = 1
/** The most of the clear sky's colour the sheen takes in place of the fog's */
const SHEEN_MOST_SHARE = 0.5
/** Height at which the sky is taken for the sheen: what ground seen at a low angle mirrors, degrees */
const SHEEN_SKY_DEG = 10

const clearSky = new Cesium.Cartesian3()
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

/** How much of the clear sky the wet ground mirrors in place of the fog's colour, 0 to 1 */
function sheenShare(cover: number, rainMmH: number): number {
  const deck = (cover - SHEEN_CLEAR_COVER) / (SHEEN_GREY_COVER - SHEEN_CLEAR_COVER)
  const dry = 1 - Math.min(rainMmH / SHEEN_GREY_RAIN_MM_H, 1)
  return SHEEN_MOST_SHARE * (1 - smoothstep(Cesium.Math.clamp(deck, 0, 1))) * dry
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
  /** The sheen's cover, also while the light goes by a clear day */
  sheenCover: number
  rainMmH: number
}

/** Whether nothing but the sun and the clouds' cover that the fog's colours and the sheen go by has changed */
function isFogSame(next: Written, written: Written): boolean {
  const isColourSame = next.tint === written.tint && next.fogCover === written.fogCover
  return isColourSame && next.sheenCover === written.sheenCover && next.rainMmH === written.rainMmH
}

/** The light of one viewport's weather, worked out at the first uniform asked for in a frame, when the sun is in place */
export class ViewWeatherLight {
  /** Screen colours of the fog toward the sun and away from it, 0 to 1 */
  readonly fogToward = new Cesium.Cartesian3()
  readonly fogAway = new Cesium.Cartesian3()
  /** The same two for a fog without a tint of its own */
  readonly fogGreyToward = new Cesium.Cartesian3()
  readonly fogGreyAway = new Cesium.Cartesian3()
  /** Screen colours of the sky that wet ground mirrors toward the sun and away from it, 0 to 1 */
  readonly sheenToward = new Cesium.Cartesian3()
  readonly sheenAway = new Cesium.Cartesian3()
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
  private written: Written = {
    sunDeg: Number.NaN,
    tint: [0, 0, 0],
    fogCover: 0,
    cloudCover: 0,
    sheenCover: 0,
    rainMmH: 0,
  }
  private readonly sky = createSkyColours()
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
    const { rotation, fog, cloudCover, sheenCover, rainMmH } = this.inputs()
    // Without any fog drawn, nothing else in the view has its tint.
    const tint = fog.density > 0 ? fog.tint : NO_FOG_TINT
    const sunDeg = this.placeSun(rotation, context.uniformState.sunDirectionWC)
    if (this.scene.globe.enableLighting) {
      this.write({ sunDeg, tint, fogCover: fog.cover, cloudCover, sheenCover, rainMmH })
    } else {
      this.raiseSun()
      this.write({ sunDeg: DAY_SKY_SUN_DEG, tint, fogCover: 0, cloudCover: 0, sheenCover, rainMmH })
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
    if (isCloudsSame && isFogSame(next, written)) return
    // Within a step of the sun the colours stay those of one height, whatever else changes.
    if (!hasSunMoved) next.sunDeg = written.sunDeg
    this.written = next
    // An eased cover changes the fog in every frame, which the clouds do not follow.
    if (!isCloudsSame) this.writeClouds(this.written)
    if (hasSunMoved) writeSkyColours(next.sunDeg, this.sky)
    this.writeFog(this.written)
    this.writeSheen(this.written)
  }

  /** The fog's colours, turned toward the clear sky's as far as the clouds and the rain let it show */
  private writeSheen({ sheenCover, rainMmH }: Written): void {
    const share = sheenShare(sheenCover, rainMmH)
    skyColourAt(this.sky, 'toward', SHEEN_SKY_DEG, clearSky)
    Cesium.Cartesian3.lerp(this.fogToward, clearSky, share, this.sheenToward)
    skyColourAt(this.sky, 'away', SHEEN_SKY_DEG, clearSky)
    Cesium.Cartesian3.lerp(this.fogAway, clearSky, share, this.sheenAway)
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
