import * as Cesium from 'cesium'
import { useEffect, useLayoutEffect, useState } from 'react'
import { groundStateInForce } from '@/stores/weather/groundState'
import { useWeatherStore } from '@/stores/weatherStore'
import { hazeUniforms, sceneHaze } from '@/utils/haze'
import { displayFactor, undoHdrFactor } from '@/utils/naturalLight'
import { SNOW_SLOPE, SNOW_WHITE, snowLook, snowShare } from '@/utils/snowLook'
import { setTowerSnow } from '@/utils/towerSnow'

/** The snow of one viewer, read by the weather stage's uniform callbacks */
export interface SnowCover {
  depthMm: number
  /** Whether the stage draws it (`weatherStageGates`) */
  enabled: boolean
}

/** What CesiumJS's types leave out of a scene */
interface PrivateScene {
  context: { defaultTexture: object; uniformState: { globeDepthTexture?: object } }
}

/** The uniforms of `SNOW_COVER` */
export function snowUniforms(scene: Cesium.Scene, snow: SnowCover) {
  const { context } = scene as unknown as PrivateScene
  const amounts = new Cesium.Cartesian4()
  const slope = new Cesium.Cartesian2()
  const light = new Cesium.Cartesian3()
  const groundLight = (channel: number) => (scene.highDynamicRange ? displayFactor(undoHdrFactor(channel)) : channel)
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
    // The scene's light is the ground's share and tint already (`useNaturalLight`).
    u_snowLight: () => {
      const { red, green, blue } = scene.light.color
      const [r, g, b] = SNOW_WHITE
      return Cesium.Cartesian3.fromElements(r * groundLight(red), g * groundLight(green), b * groundLight(blue), light)
    },
    // White stands for no ground at all.
    u_groundDepth: () => context.uniformState.globeDepthTexture ?? context.defaultTexture,
    u_cesiumFogOn: () => (scene.fog.enabled && scene.fog.renderable ? 1 : 0),
    u_hazeOn: () => (sceneHaze(scene)?.isDrawn() ? 1 : 0),
    ...hazeUniforms(() => sceneHaze(scene)?.haze),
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
