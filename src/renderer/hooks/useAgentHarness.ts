import * as Cesium from 'cesium'
import { useEffect } from 'react'
import { SETTINGS } from '@/components/UI/settings/registry'
import { createSettingsHandle } from '@/components/UI/settings/settingsHandle'
import { GLOBE_VIEW_HEIGHT } from '@/constants'
import { HAS_DEV_TOOLS } from '@/constants/devTools'
import { aircraftModelLoads, isAircraftModelPoolReady } from '@/hooks/useAircraftModels'
import { wetGroundHandle } from '@/hooks/useGroundWetness'
import { lightningHandle } from '@/hooks/useLightning'
import { pavementMaskHandle } from '@/hooks/usePavementMask'
import { tugHandle } from '@/hooks/usePushbackTugs'
import { cabGlassHandle } from '@/hooks/weather/cabGlass'
import { WEATHER_STAGE_NAME } from '@/hooks/weather/createWeatherStage'
import { groundSnowHandle } from '@/hooks/weather/groundSnowHandle'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { useAirportStore } from '@/stores/airportStore'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useReplayStore } from '@/stores/replayStore'
import { useWeatherStageStore } from '@/stores/weatherStageStore'
import type { AgentHarness, InterpolatedAircraftState } from '@/types'
import type { SceneryHandle, WeatherStageHandle } from '@/types/harness'
import { lastRecordedPhase } from '@/utils/aircraft/flightPhaseDetector'
import { groundRainRate, steadyWetness } from '@/utils/groundWetness'
import { getHarnessAircraft, listHarnessAircraft } from '@/utils/harnessAircraft'
import { cloudCoverage, visibilityToFogDensity } from '@/utils/metarDerived'
import { performanceMonitor } from '@/utils/performanceMonitor'
import { getTowerPosition } from '@/utils/towerHeight'
import { useSettingsStore } from '../stores/settingsStore'
import { useViewportStore } from '../stores/viewportStore'
import { useWeatherStore } from '../stores/weatherStore'

/** The cloud and fog stage's drive aids and state, for a viewer. */
function weatherStageHandle(viewer: Cesium.Viewer): WeatherStageHandle {
  return {
    set: ({ camera, testAircraft }) => {
      const state = useWeatherStageStore.getState()
      useWeatherStageStore.setState({
        cameraOverride: camera === undefined ? state.cameraOverride : camera,
        testAircraft: testAircraft === undefined ? state.testAircraft : testAircraft,
      })
    },
    info: () => {
      const stages = viewer.scene.postProcessStages
      const stageNames: string[] = []
      let stage: { enabled: boolean } | null = null
      for (let i = 0; i < stages.length; i++) {
        const current = stages.get(i)
        stageNames.push(current.name)
        if (current.name === WEATHER_STAGE_NAME) stage = current
      }
      return {
        stageInScene: stage !== null,
        stageEnabled: stage?.enabled ?? false,
        stageNames,
        // Scene.numberOfFrustums is a getter Cesium leaves out of its type declarations.
        numberOfFrustums: (viewer.scene as unknown as { numberOfFrustums: number }).numberOfFrustums,
        logDepth: viewer.scene.logarithmicDepthBuffer,
      }
    },
  }
}

/**
 * Installs the dev-only `window.__tc3d` agent test harness.
 *
 * The global exposes the Cesium viewer and the viewport/weather/settings store hooks, plus `camera`, `lookAt`,
 * `project`, `perf`, `insetTurns` and `aircraft` helpers and the `weatherStage`, `lightning`, `wetGround`, `groundSnow`,
 * `pavementMask`, `scenery` and `tugs` handles. Agent-driven tests use it to inspect and drive the running app through
 * the `tauri-app` and `playwright` MCP servers.
 *
 * The whole body sits behind `HAS_DEV_TOOLS`, so Vite drops it from a release.
 *
 * @param viewer - Cesium viewer of the main viewport, or null before it exists
 * @param getScenery - Getter for the scenery models' state, from `useSceneryModels`
 * @param interpolatedAircraft - The aircraft as drawn, from `useAircraftInterpolation`; read on each `aircraft` call
 */
export function useAgentHarness(
  viewer: Cesium.Viewer | null,
  getScenery: () => SceneryHandle,
  interpolatedAircraft: ReadonlyMap<string, InterpolatedAircraftState>,
): void {
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return

    if (HAS_DEV_TOOLS) {
      const harness: AgentHarness = {
        viewer,
        stores: {
          viewport: useViewportStore,
          weather: useWeatherStore,
          settings: useSettingsStore,
          airport: useAirportStore,
          replay: useReplayStore,
          aircraftTimeline: useAircraftTimelineStore,
          weatherStage: useWeatherStageStore,
          globalSettings: useGlobalSettingsStore,
        },
        helpers: {
          cloudCoverage,
          visibilityToFogDensity,
          steadyWetness,
          groundRainRate,
          getTowerPosition,
          globeViewHeight: GLOBE_VIEW_HEIGHT,
          EllipsoidTerrainProvider: Cesium.EllipsoidTerrainProvider,
          Cesium3DTileset: Cesium.Cesium3DTileset,
          Model: Cesium.Model,
        },
        build: { nodeEnv: import.meta.env.PROD ? 'production' : 'development', hasDevServer: import.meta.env.DEV },
        settings: createSettingsHandle(SETTINGS),
        camera: {
          get: () => {
            const { heading, pitch, fov, followMode, followingCallsign } = useViewportStore
              .getState()
              .getActiveCameraState()
            return { heading, pitch, fov, followMode, followingCallsign }
          },
          set: ({ heading, pitch, fov }) => {
            const { setHeading, setPitch, setFov } = useViewportStore.getState()
            if (heading !== undefined) setHeading(heading)
            if (pitch !== undefined) setPitch(pitch)
            if (fov !== undefined) setFov(fov)
          },
        },
        lookAt: (lat, lon, altitudeFt) => {
          useViewportStore.getState().lookAtPosition(lat, lon, altitudeFt)
        },
        project: (lat, lon, heightM) => {
          const position = Cesium.Cartesian3.fromDegrees(lon, lat, heightM)
          // Returns CSS pixels relative to the top-left of the Cesium canvas.
          const windowPosition = Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, position)
          if (!windowPosition) return null
          const rect = viewer.canvas.getBoundingClientRect()
          return { x: windowPosition.x + rect.left, y: windowPosition.y + rect.top }
        },
        perf: () => ({
          current: performanceMonitor.getMetrics(),
          window: performanceMonitor.getFrameWindow(),
        }),
        insetTurns: () => window.__insetTurns?.state() ?? null,
        aircraft: {
          list: () => listHarnessAircraft(interpolatedAircraft, lastRecordedPhase),
          get: (callsign) => getHarnessAircraft(interpolatedAircraft, callsign, lastRecordedPhase),
          modelLoads: aircraftModelLoads.count,
          modelPoolReady: isAircraftModelPoolReady,
          modelRetries: aircraftModelLoads.retries,
        },
        weatherStage: weatherStageHandle(viewer),
        groundSnow: groundSnowHandle,
        get lightning() {
          return lightningHandle(viewer)
        },
        get wetGround() {
          return wetGroundHandle(viewer)
        },
        get pavementMask() {
          return pavementMaskHandle(viewer)
        },
        get cabGlass() {
          return cabGlassHandle(viewer)
        },
        get scenery() {
          return getScenery()
        },
        get tugs() {
          return tugHandle(viewer)
        },
      }

      window.__tc3d = harness

      return () => {
        if (window.__tc3d === harness) delete window.__tc3d
      }
    }
  }, [viewer, getScenery, interpolatedAircraft])
}
