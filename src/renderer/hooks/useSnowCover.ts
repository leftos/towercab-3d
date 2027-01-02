import * as Cesium from 'cesium'
import { useEffect, useLayoutEffect, useState } from 'react'
import { BLOWING_SNOW, type BlowingSnowKind } from '@/constants/weather'
import { type Lightning, lightningNow } from '@/hooks/useLightning'
import { type PavementMaskHolder, pavementUniforms } from '@/hooks/usePavementMask'
import { createSnowPictures, destroySnowPictures, type SnowPictures } from '@/hooks/weather/blowingSnowPictures'
import { type CloudFrame, cameraInFrame } from '@/hooks/weather/rainShare'
import { groundStateInForce } from '@/stores/weather/groundState'
import { useWeatherStore } from '@/stores/weatherStore'
import type { WindState } from '@/types'
import { hazeUniforms, sceneHaze } from '@/utils/haze'
import { displayFactor, undoHdrFactor } from '@/utils/naturalLight'
import { createSnowDrift, dropFrameSeconds, type SnowDrift, stepSnowDrift } from '@/utils/precipitationDrops'
import { SNOW_SLOPE, SNOW_WHITE, snowLook, snowShare } from '@/utils/snowLook'
import { setTowerSnow } from '@/utils/towerSnow'

/** The snow lying in one viewer, read by the weather stage's uniform callbacks */
export interface SnowCover {
  depthMm: number
  /** Whether the stage draws it (`weatherStageGates`) */
  enabled: boolean
}

/** The snow the wind carries over the ground of one viewer, read by the weather stage's uniform callbacks */
export interface BlowingSnow {
  /** What the stage draws (`weatherStageGates`), null for none */
  kind: BlowingSnowKind | null
  drift: SnowDrift
  /** On this viewer's context while there is a kind to draw; null too where they cannot be made */
  pictures: SnowPictures | null
}

/** Seed of the gusts, the same in every run */
const DRIFT_SEED = 999

/** What CesiumJS's types leave out of a scene */
interface PrivateScene {
  context: { defaultTexture: object; uniformState: { globeDepthTexture?: object } }
}

/** The uniforms of `SNOW_LIGHT` */
export function snowLightUniforms(scene: Cesium.Scene) {
  const { context } = scene as unknown as PrivateScene
  const light = new Cesium.Cartesian3()
  const groundLight = (channel: number) => (scene.highDynamicRange ? displayFactor(undoHdrFactor(channel)) : channel)
  return {
    // The scene's light is the ground's share and tint already (`useNaturalLight`).
    u_snowLight: () => {
      const { red, green, blue } = scene.light.color
      const [r, g, b] = SNOW_WHITE
      return Cesium.Cartesian3.fromElements(r * groundLight(red), g * groundLight(green), b * groundLight(blue), light)
    },
    // White stands for no ground at all.
    u_groundDepth: () => context.uniformState.globeDepthTexture ?? context.defaultTexture,
    u_hazeOn: () => (sceneHaze(scene)?.isDrawn() ? 1 : 0),
    ...hazeUniforms(() => sceneHaze(scene)?.haze),
  }
}

/**
 * The uniforms of `SNOW_COVER`
 *
 * @param pavement - The mask of the pavement that is cleared
 * @param frame - Reads the stage's frame
 */
export function snowUniforms(
  scene: Cesium.Scene,
  snow: SnowCover,
  pavement: PavementMaskHolder,
  frame: () => CloudFrame,
) {
  const amounts = new Cesium.Cartesian4()
  const slope = new Cesium.Cartesian2()
  return {
    u_snow: () => {
      const depthMm = snow.enabled ? snow.depthMm : 0
      const { keep, drift } = snowLook(depthMm)
      return Cesium.Cartesian4.fromElements(depthMm, snowShare(depthMm), keep, drift, amounts)
    },
    u_snowSlope: () => {
      const { steeper } = snowLook(snow.depthMm)
      return Cesium.Cartesian2.fromElements(SNOW_SLOPE[0] - steeper, SNOW_SLOPE[1] - steeper, slope)
    },
    u_cesiumFogOn: () => (scene.fog.enabled && scene.fog.renderable ? 1 : 0),
    ...pavementUniforms(scene, pavement, frame),
  }
}

/** Height of the ground under the camera in the stage's frame, meters; the last one known where the globe has none */
function groundUnderCamera(viewer: Cesium.Viewer, frame: () => CloudFrame): () => number {
  const camera = new Cesium.Cartesian3()
  let groundM = 0
  return () => {
    const place = viewer.camera.positionCartographic
    const heightM = viewer.scene.globe.getHeight(place)
    if (heightM !== undefined) groundM = cameraInFrame(frame(), viewer.camera, camera).z - (place.height - heightM)
    return groundM
  }
}

/**
 * The uniforms of `blowingSnowGlsl`
 *
 * @param blowing - The snow, with its pictures made
 * @param frame - Reads the stage's frame
 */
export function blowingSnowUniforms(viewer: Cesium.Viewer, blowing: BlowingSnow, frame: () => CloudFrame) {
  const axes = new Cesium.Cartesian4()
  const gone = new Cesium.Cartesian4()
  const goneBefore = new Cesium.Cartesian4()
  const { fromElements } = Cesium.Cartesian4
  const picture = (name: keyof SnowPictures) => () => {
    if (!blowing.pictures) throw new Error(`[BlowingSnow] Stage drawn without the picture of the ${name}`)
    return blowing.pictures[name]
  }
  return {
    u_blowAxes: () => {
      const { pattern, before } = blowing.drift
      return fromElements(pattern.axis[0], pattern.axis[1], before.axis[0], before.axis[1], axes)
    },
    u_blowGone: () => {
      const { gustsM, groupsM } = blowing.drift.pattern
      return fromElements(gustsM[0], gustsM[1], groupsM[0], groupsM[1], gone)
    },
    u_blowGoneBefore: () => {
      const { gustsM, groupsM } = blowing.drift.before
      return fromElements(gustsM[0], gustsM[1], groupsM[0], groupsM[1], goneBefore)
    },
    u_blowTurned: () => blowing.drift.turned,
    u_blowGround: groundUnderCamera(viewer, frame),
    u_blowGusts: picture('gusts'),
    u_blowGroups: picture('groups'),
  }
}

/**
 * Holds the snow of one viewer
 *
 * @returns The snow, the same object for the hook's lifetime, and its depth in millimetres, 0 for none
 */
export function useSnowCover(): { snow: SnowCover; snowDepthMm: number } {
  const depthMm = useWeatherStore((state) => groundStateInForce(state)?.depthMm ?? 0)
  const [snow] = useState<SnowCover>(() => ({ depthMm: 0, enabled: false }))
  useLayoutEffect(() => {
    snow.depthMm = depthMm
  }, [snow, depthMm])
  return { snow, snowDepthMm: depthMm }
}

/**
 * Lays the snow of one viewer on its control towers, which its weather stage leaves clean
 *
 * @param depthMm - Snow depth in millimetres, 0 where the viewer draws none
 */
export function useSnowOnTowers(viewer: Cesium.Viewer | null, depthMm: number): void {
  useEffect(() => {
    if (viewer && !viewer.isDestroyed()) setTowerSnow(viewer.scene, snowShare(depthMm))
  }, [viewer, depthMm])
}

/** What `useBlowingSnow` works on: the snow, the clock it runs on and the wind that carries it */
interface BlowingSnowRefs {
  readonly blowing: BlowingSnow
  readonly lightning: Lightning
  readonly wind: { current: WindState }
}

/** Snow of a viewer that carries none yet */
export function createBlowingSnow(): BlowingSnow {
  return { kind: null, drift: createSnowDrift(DRIFT_SEED), pictures: null }
}

/**
 * Keeps the snow the wind carries over the ground of one viewer while the stage draws it: its pictures on the viewer's
 * context, made at the first report, and its drift, stepped before every frame on the clock of the flashes. Call it before
 * the effect that builds the stage, which reads whether there are pictures.
 *
 * @param refs - The snow, stepped in place, with its clock and the wind
 * @param kind - What the stage draws (`weatherStageGates`), null for none
 */
export function useBlowingSnow(
  viewer: Cesium.Viewer | null,
  refs: BlowingSnowRefs,
  kind: BlowingSnowKind | null,
): void {
  const { blowing } = refs
  const isOn = Boolean(kind)
  useLayoutEffect(() => {
    blowing.kind = kind
  }, [blowing, kind])
  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !isOn) return
    const pictures = createSnowPictures(viewer)
    blowing.pictures = pictures
    blowing.drift = createSnowDrift(DRIFT_SEED)
    let lastMs = lightningNow(refs.lightning)
    const stop = viewer.scene.preRender.addEventListener(() => {
      const nowMs = lightningNow(refs.lightning)
      const { kind: drawn, drift } = blowing
      if (drawn) stepSnowDrift(drift, refs.wind.current, BLOWING_SNOW[drawn].speeds, dropFrameSeconds(nowMs - lastMs))
      lastMs = nowMs
    })
    return () => {
      stop()
      blowing.pictures = null
      if (pictures) destroySnowPictures(viewer, pictures)
    }
  }, [viewer, refs, blowing, isOn])
}
