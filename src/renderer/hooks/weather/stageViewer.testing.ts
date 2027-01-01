import * as Cesium from 'cesium'
import type { WeatherStagesOptions } from '@/hooks/useCesiumWeatherStages'

/** A viewer with what the weather stage's hooks read of one, its camera over KOAK */
export function fakeViewer() {
  const noHeight = (_cartographic: Cesium.Cartographic): number | undefined => undefined
  const stages = {
    list: [] as unknown[],
    add(stage: unknown) {
      this.list.push(stage)
      return stage
    },
    remove(stage: unknown) {
      const index = this.list.indexOf(stage)
      if (index >= 0) this.list.splice(index, 1)
    },
    get(index: number) {
      return this.list[index]
    },
    get length() {
      return this.list.length
    },
  }
  return {
    isDestroyed: () => false,
    terrainProvider: {},
    camera: {
      positionWC: Cesium.Cartesian3.fromDegrees(-122.2208, 37.7213, 60),
      directionWC: Cesium.Cartesian3.normalize(
        Cesium.Cartesian3.negate(Cesium.Cartesian3.fromDegrees(-122.2208, 37.7213, 60), new Cesium.Cartesian3()),
        new Cesium.Cartesian3(),
      ),
      get positionCartographic(): Cesium.Cartographic {
        return Cesium.Cartographic.fromCartesian(this.positionWC) ?? new Cesium.Cartographic()
      },
      heading: 0,
      frustum: { fovy: Math.PI / 4, aspectRatio: 1.5 },
    },
    scene: {
      context: {
        defaultTexture: { name: 'white' } as object,
        uniformState: {
          sunDirectionWC: new Cesium.Cartesian3(0, 0, 1),
          globeDepthTexture: undefined as object | undefined,
        },
      },
      mode: Cesium.SceneMode.SCENE3D,
      light: { color: new Cesium.Color(1, 1, 1) },
      highDynamicRange: false,
      postProcessStages: stages,
      preRender: new Cesium.Event(),
      terrainProviderChanged: new Cesium.Event(),
      logarithmicDepthBuffer: true,
      frameState: { frameNumber: 0 },
      globe: { enableLighting: true, getHeight: noHeight },
    },
  }
}

export type FakeViewer = ReturnType<typeof fakeViewer>

/** The stage's options in the main 3D view at KOAK */
export const OPTIONS: WeatherStagesOptions = {
  airportIcao: 'KOAK',
  refLat: 37.7213,
  refLon: -122.2208,
  airportElevationM: 9,
  followedCallsign: null,
  interpolatedAircraft: new Map(),
  viewMode: '3d',
  isInset: false,
  insetAreaShare: null,
  cloudCover: 0,
}
