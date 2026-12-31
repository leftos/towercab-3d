import * as Cesium from 'cesium'
import { useEffect } from 'react'
import { HAS_DEV_TOOLS } from '@/constants/devTools'
import { useWeatherStageStore } from '@/stores/weatherStageStore'
import { aircraftModelHeading } from '@/utils/modelOrientation'

/**
 * Dev-only drive aids for the stage: a fixed camera pose and a fixed test aircraft from `weatherStageStore`, so occlusion
 * cases can be framed without live traffic or the app's camera modes. Set from `window.__tc3d.weatherStage`.
 *
 * Mount after `useCesiumCamera`, so the override's `preRender` listener runs
 * after the app's and its pose wins each frame.
 *
 * @param viewer - Main viewport's Cesium viewer, or null to do nothing
 */
export function useWeatherStageDriveAids(viewer: Cesium.Viewer | null): void {
  const cameraOverride = useWeatherStageStore((state) => state.cameraOverride)
  const testAircraft = useWeatherStageStore((state) => state.testAircraft)

  useEffect(() => {
    if (!HAS_DEV_TOOLS || !viewer || viewer.isDestroyed() || !cameraOverride) return
    const { lat, lon, heightM, heading, pitch } = cameraOverride
    const destination = Cesium.Cartesian3.fromDegrees(lon, lat, heightM)
    const orientation = { heading: Cesium.Math.toRadians(heading), pitch: Cesium.Math.toRadians(pitch), roll: 0 }
    return viewer.scene.preRender.addEventListener(() => {
      viewer.camera.setView({ destination, orientation })
    })
  }, [viewer, cameraOverride])

  useEffect(() => {
    if (!HAS_DEV_TOOLS || !viewer || viewer.isDestroyed() || !testAircraft) return
    let model: Cesium.Model | null = null
    let cancelled = false
    const position = Cesium.Cartesian3.fromDegrees(testAircraft.lon, testAircraft.lat, testAircraft.heightM)
    const hpr = new Cesium.HeadingPitchRoll(aircraftModelHeading(testAircraft.heading, 0), 0, 0)
    Cesium.Model.fromGltfAsync({
      url: './b738.glb',
      modelMatrix: Cesium.Transforms.headingPitchRollToFixedFrame(position, hpr),
    })
      .then((loaded) => {
        if (cancelled || viewer.isDestroyed()) {
          loaded.destroy()
          return
        }
        model = viewer.scene.primitives.add(loaded) as Cesium.Model
      })
      .catch((error) => console.error('[WeatherStage] Test aircraft failed to load:', error))
    return () => {
      cancelled = true
      if (model && !viewer.isDestroyed()) {
        viewer.scene.primitives.remove(model)
      }
    }
  }, [viewer, testAircraft])
}
