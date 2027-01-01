import * as Cesium from 'cesium'
import { NIGHT_BRIGHTNESS } from '@/constants/lighting'
import type { ViewMode } from '@/types'
import { lerp, smoothstep } from '@/utils/geoMath'
import { HAZE_STAGE_FS, LUMINANCE } from '@/utils/hazeStage.glsl'
import { CLOUD_POWER, groundShare } from '@/utils/naturalLight'
import { glowPowerAt, MAX_CAMERA_HEIGHT_M, SUN_STEP_DEG } from '@/utils/naturalSky'
import {
  createSkyColours,
  DAY_SKY_SUN_DEG,
  decode,
  encode,
  SKY_KNOTS,
  type SkyColours,
  writeSkyColours,
} from '@/utils/naturalSkyColours'

/** The haze's light as a share of that of the sky low down behind it: from sunset on, and by day */
const DUSK_SHARE = 0.55
const DAY_SHARE = 0.7

/** Sun height from which the haze has its share of the day, degrees */
const DAY_SHARE_SUN_DEG = 2

/** The haze's light at one sun height and cloud cover, as the shader reads it */
export interface HazeLight {
  /** The sky's colours at that sun height */
  readonly sky: SkyColours
  /** Screen colour of the sky at the horizon toward the sun, 0 to 1 */
  readonly toward: Cesium.Cartesian3
  /** Screen colour of the sky at the horizon away from the sun, 0 to 1 */
  readonly away: Cesium.Cartesian3
  /** Power that narrows the glow round the sun's direction */
  glowPower: number
  /** The haze's linear light over that of the sky */
  share: number
  /** How far clouds turn it grey, 0 to 1 */
  greyness: number
}

export function createHazeLight(): HazeLight {
  const sky = createSkyColours()
  return { sky, toward: sky.colours[0], away: sky.colours[SKY_KNOTS], glowPower: 1, share: 0, greyness: 0 }
}

/**
 * Writes the haze's light for a sun height and a cloud cover
 *
 * @param sunDeg - Sun height, degrees
 * @param cloudCover - The part of the sky the clouds cover, 0 to 1
 * @param result - Written in place
 */
export function writeHazeLight(sunDeg: number, cloudCover: number, result: HazeLight): void {
  writeSkyColours(sunDeg, result.sky)
  result.glowPower = glowPowerAt(sunDeg)
  const clear = lerp(DUSK_SHARE, DAY_SHARE, smoothstep(sunDeg / DAY_SHARE_SUN_DEG))
  // The sky keeps its light whatever the Night Brightness setting
  const floor = NIGHT_BRIGHTNESS.default
  result.share = (clear * groundShare(sunDeg, cloudCover, floor)) / groundShare(sunDeg, 0, floor)
  result.greyness = cloudCover ** CLOUD_POWER
}

/**
 * The haze's colour in one direction, as the shader draws it
 *
 * @param light - From `writeHazeLight`
 * @param facing - How far the direction is turned toward the sun round the horizon: 1 toward it, 0 away from it
 * @param result - Screen colour, 0 to 1, written in place
 * @returns `result`
 */
export function hazeColour(light: HazeLight, facing: number, result: Cesium.Cartesian3): Cesium.Cartesian3 {
  Cesium.Cartesian3.lerp(light.away, light.toward, facing ** light.glowPower, result)
  const red = decode(result.x)
  const green = decode(result.y)
  const blue = decode(result.z)
  const grey = LUMINANCE[0] * red + LUMINANCE[1] * green + LUMINANCE[2] * blue
  result.x = encode(light.share * lerp(red, grey, light.greyness))
  result.y = encode(light.share * lerp(green, grey, light.greyness))
  result.z = encode(light.share * lerp(blue, grey, light.greyness))
  return result
}

/** What a viewport's haze follows */
export interface HazeInputs {
  /** The sun's height in degrees, or null before it is known */
  sunElevation: number | null
  /** The part of the sky the clouds cover, 0 to 1 */
  cloudCover: number
  /** The selected airport's elevation, metres, or null without an airport */
  airportElevationM: number | null
  viewMode: ViewMode
}

/** Whether a scene can draw the haze at all: the 3D globe with a logarithmic depth buffer */
export function canDrawHaze(scene: Cesium.Scene): boolean {
  return scene.logarithmicDepthBuffer && scene.mode === Cesium.SceneMode.SCENE3D
}

/**
 * Whether the haze is drawn: in the 3D view of a scene that can draw it, once the sun's height is known, from no higher
 * than our own sky is drawn from
 */
export function isHazeDrawn(scene: Cesium.Scene, { sunElevation, viewMode }: HazeInputs): boolean {
  return (
    sunElevation !== null &&
    viewMode !== 'topdown' &&
    canDrawHaze(scene) &&
    scene.camera.positionCartographic.height <= MAX_CAMERA_HEIGHT_M
  )
}

/** The scene's fields that Cesium's types leave out */
interface PrivateScene {
  context: { uniformState: { sunDirectionWC: Cesium.Cartesian3 } }
  frameState: { frameNumber: number }
}

/** The haze of one viewport, worked out at the first uniform the stage asks for in a frame, when the sun is in place */
export class ViewHaze {
  readonly light = createHazeLight()
  readonly ecefToEnu = new Cesium.Matrix3()
  readonly sunAround = new Cesium.Cartesian2(1, 0)
  cameraHeightM = 0
  private frameNumber = Number.NaN
  private writtenSunDeg = Number.NaN
  private writtenCover = Number.NaN
  private readonly enuToFixed = new Cesium.Matrix4()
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
    const { cloudCover, airportElevationM } = this.inputs()
    const { camera, globe } = this.scene
    // The elevation is above mean sea level and the camera's height over the ellipsoid, which differ by tens of metres:
    // little beside the height the haze thins over.
    this.cameraHeightM = camera.positionCartographic.height - (airportElevationM ?? 0)
    Cesium.Transforms.eastNorthUpToFixedFrame(camera.positionWC, Cesium.Ellipsoid.WGS84, this.enuToFixed)
    Cesium.Matrix4.getMatrix3(this.enuToFixed, this.ecefToEnu)
    Cesium.Matrix3.transpose(this.ecefToEnu, this.ecefToEnu)
    const sunDeg = this.placeSun(context.uniformState.sunDirectionWC)
    if (globe.enableLighting) this.writeLight(sunDeg, cloudCover)
    else this.writeLight(DAY_SKY_SUN_DEG, 0)
    return this
  }

  /** Finds the sun's level direction and returns its height, degrees */
  private placeSun(sunDirectionWC: Cesium.Cartesian3): number {
    const sun = Cesium.Matrix3.multiplyByVector(this.ecefToEnu, sunDirectionWC, this.sunEnu)
    const level = Math.hypot(sun.x, sun.y)
    // Right under the sun no direction is toward it; the day sky is the same all round.
    if (level > Cesium.Math.EPSILON6) Cesium.Cartesian2.fromElements(sun.x / level, sun.y / level, this.sunAround)
    return Cesium.Math.toDegrees(Math.asin(Cesium.Math.clamp(sun.z, -1, 1)))
  }

  private writeLight(sunDeg: number, cloudCover: number): void {
    if (cloudCover === this.writtenCover && Math.abs(sunDeg - this.writtenSunDeg) < SUN_STEP_DEG) return
    writeHazeLight(sunDeg, cloudCover, this.light)
    this.writtenSunDeg = sunDeg
    this.writtenCover = cloudCover
  }
}

const NO_LIGHT = createHazeLight()

/**
 * The uniforms of `HAZE_LIGHT`
 *
 * @param haze - Asked at each read; undefined gives a haze without light, for a shader that then draws none
 */
export function hazeUniforms(haze: () => ViewHaze | undefined) {
  const light = () => haze()?.current().light ?? NO_LIGHT
  return {
    u_hazeCameraHeight: () => haze()?.current().cameraHeightM ?? 0,
    u_hazeToward: () => light().toward,
    u_hazeAway: () => light().away,
    u_hazeSunAround: () => haze()?.current().sunAround ?? Cesium.Cartesian2.UNIT_X,
    u_hazeGlowPower: () => light().glowPower,
    u_hazeShare: () => light().share,
    u_hazeGreyness: () => light().greyness,
  }
}

/** A scene's haze, for a later stage that lays something over hazed ground */
interface SceneHaze {
  haze: ViewHaze
  /** Whether the haze is drawn in this frame */
  isDrawn: () => boolean
}

const hazes = new WeakMap<Cesium.Scene, SceneHaze & { stage: Cesium.PostProcessStage }>()

/** The haze of a scene; undefined before its stage is built and once CesiumJS has destroyed it */
export function sceneHaze(scene: Cesium.Scene): SceneHaze | undefined {
  const found = hazes.get(scene)
  return found?.stage.isDestroyed() ? undefined : found
}

/**
 * Builds the post-process stage that draws the haze, which `sceneHaze` finds from then on
 *
 * @param scene - The scene it will be added to
 * @param inputs - Asked in every frame, so that a change shows in the next one
 */
export function createHazeStage(scene: Cesium.Scene, inputs: () => HazeInputs): Cesium.PostProcessStage {
  const haze = new ViewHaze(scene, inputs)
  const stage = new Cesium.PostProcessStage({
    name: 'tc3d_haze',
    fragmentShader: HAZE_STAGE_FS,
    uniforms: { u_ecefToEnu: () => haze.current().ecefToEnu, ...hazeUniforms(() => haze) },
  })
  hazes.set(scene, { haze, isDrawn: () => isHazeDrawn(scene, inputs()), stage })
  return stage
}
