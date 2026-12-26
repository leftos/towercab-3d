import * as Cesium from 'cesium'
import { useEffect, useLayoutEffect, useState } from 'react'
import { useWeatherStore } from '@/stores/weatherStore'
import type { LightningHandle } from '@/types/harness'
import {
  type Flash,
  flashStrength,
  type LightningTimeline,
  type LightningView,
  NO_LIGHTNING,
  NO_STORM_REPORT,
  nextStormReport,
  type RandomSource,
  type StormReport,
  seededRandom,
  stepLightning,
  steppedReport,
  stormInput,
} from '@/utils/lightning'

/**
 * A viewer's lightning. `useLightning` steps it in `preRender`; the weather
 * stage's uniform callbacks only read it, so re-adding the stage changes nothing.
 */
export interface Lightning {
  timeline: LightningTimeline
  /** Strength of the flash this frame, 0 for none */
  strength: number
  /** World position of the flash in progress, level with the camera when it started; its height comes from the layers */
  position: Cesium.Cartesian3
  /** Moves the place of a new flash into a cloud where there is one to hold it; set by the weather stage */
  intoCloud: (position: Cesium.Cartesian3) => void
  /** Whether flashes are drawn (`weatherStageGates`) */
  enabled: boolean
  /** The weather store's thunderstorm report, as far as it belongs to where the viewer is */
  report: StormReport
  /** Set from the dev harness: a flash to start on the next frame, and a clock held still */
  request: { bearingDeg: number | null } | null
  clockMs: number | null
  random: RandomSource
}

function createLightning(): Lightning {
  return {
    timeline: NO_LIGHTNING,
    strength: 0,
    position: new Cesium.Cartesian3(),
    intoCloud: () => {},
    enabled: false,
    report: NO_STORM_REPORT,
    request: null,
    clockMs: null,
    random: seededRandom(Math.random() * 2 ** 32),
  }
}

/**
 * Time the flashes and the cloud drift run on: `performance.now()`, or the time
 * the dev harness holds.
 *
 * @param lightning - The viewer's lightning
 */
export function lightningNow(lightning: Lightning): number {
  return lightning.clockMs ?? performance.now()
}

function cameraView(camera: Cesium.Camera): LightningView {
  const { fovy, aspectRatio } = camera.frustum as Cesium.PerspectiveFrustum
  return {
    headingDeg: Cesium.Math.toDegrees(camera.heading),
    horizontalFovDeg: Cesium.Math.toDegrees(2 * Math.atan(Math.tan((fovy ?? 0) / 2) * (aspectRatio ?? 1))),
  }
}

/** Fixes the flash in the world, so that neither turning nor following an aircraft drags it along */
function placeFlash(lightning: Lightning, flash: Flash, camera: Cesium.Camera): void {
  const bearing = Cesium.Math.toRadians(flash.bearingDeg)
  const east = Math.sin(bearing) * flash.distanceM
  const north = Math.cos(bearing) * flash.distanceM
  const enuToFixed = Cesium.Transforms.eastNorthUpToFixedFrame(camera.positionWC)
  Cesium.Matrix4.multiplyByPoint(enuToFixed, new Cesium.Cartesian3(east, north, 0), lightning.position)
  lightning.intoCloud(lightning.position)
}

function stepFrame(lightning: Lightning, camera: Cesium.Camera): void {
  const nowMs = lightningNow(lightning)
  const previous = lightning.timeline
  const { report, enabled, request, random } = lightning
  const view = () => cameraView(camera)
  const next = stepLightning(previous, { ...stormInput(report, nowMs), enabled, request, view, random })
  lightning.timeline = next
  lightning.report = steppedReport(report, nowMs)
  lightning.request = null
  if (next.flash && next.flash !== previous.flash) placeFlash(lightning, next.flash, camera)
  lightning.strength = next.flash ? flashStrength(next.flash, nowMs) : 0
}

/** The lightning of each mounted viewer */
const lightningByViewer = new WeakMap<Cesium.Viewer, Lightning>()

/**
 * Strength of a viewer's flash this frame, for what draws outside the weather stage.
 *
 * @param viewer - Cesium viewer of a viewport
 * @returns 0 to 1; 0 between flashes, with lightning off and when `useLightning` does not run for the viewer
 */
export function lightningStrength(viewer: Cesium.Viewer): number {
  return lightningByViewer.get(viewer)?.strength ?? 0
}

/** Milliseconds on a viewer's lightning clock, for what else moves with the weather; see `lightningNow` */
export function lightningClock(viewer: Cesium.Viewer): number {
  const lightning = lightningByViewer.get(viewer)
  return lightning ? lightningNow(lightning) : performance.now()
}

/**
 * The dev harness's handle on a viewer's lightning.
 *
 * @param viewer - A viewer that `useLightning` runs for
 * @throws Error when it runs for no such viewer, or on a trigger while no flashes are drawn
 */
export function lightningHandle(viewer: Cesium.Viewer): LightningHandle {
  const lightning = lightningByViewer.get(viewer)
  if (!lightning) throw new Error('TowerCab agent harness: no lightning runs for this viewer')
  return {
    trigger: (bearingDeg) => {
      if (!lightning.enabled || !lightning.timeline.storm.active) {
        throw new Error('TowerCab agent harness: no flash is drawn without an active storm, or with lightning off')
      }
      lightning.request = { bearingDeg }
    },
    state: () => {
      const { storm, flash, nextStartMs } = lightning.timeline
      return {
        stormActive: storm.active,
        strength: lightning.strength,
        bearingDeg: flash?.bearingDeg ?? null,
        nextInMs: nextStartMs === null ? null : nextStartMs - lightningNow(lightning),
      }
    },
    setClock: (ms) => {
      lightning.clockMs = ms
    },
  }
}

/**
 * Runs the thunderstorm and its flashes for one viewer, stepped in `preRender`
 * by `stepLightning` with no timers. A storm follows the weather store's
 * thunderstorm report after its onset and cessation delays. An airport change or
 * a camera jump ends it at once, and the first weather written afterwards for the
 * new place applies without a delay (`nextStormReport`).
 *
 * Mount before the weather stage's own `preRender` listeners, so they read this frame's strength.
 *
 * @param viewer - Cesium viewer of this viewport
 * @param airportIcao - The current airport, or null without one
 * @returns The viewer's lightning, the same object for the hook's lifetime, and whether the storm is active
 */
export function useLightning(
  viewer: Cesium.Viewer | null,
  airportIcao: string | null,
): { lightning: Lightning; stormActive: boolean } {
  const precipitation = useWeatherStore((state) => state.precipitation)
  const fetchTimeMs = useWeatherStore((state) => state.lastFetchTime)
  const overridden = useWeatherStore((state) => state.isDebugOverriding)
  const stationIcao = useWeatherStore((state) => state.currentMetar?.icaoId ?? null)
  const cameraPosition = useWeatherStore((state) => state.cameraPosition)
  const [lightning] = useState(createLightning)
  const [stormActive, setStormActive] = useState(false)

  // One effect for the place and the weather: a switch and its first weather can come in one render.
  useLayoutEffect(() => {
    const { hasThunderstorm } = precipitation
    const write = { precipitation, fetchTimeMs, overridden }
    const weather = { airportIcao, cameraPosition, stationIcao, hasThunderstorm, write }
    lightning.report = nextStormReport(lightning.report, weather, lightningNow(lightning))
  }, [lightning, airportIcao, cameraPosition, stationIcao, precipitation, fetchTimeMs, overridden])

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    lightningByViewer.set(viewer, lightning)
    const removeStep = viewer.scene.preRender.addEventListener(() => {
      stepFrame(lightning, viewer.camera)
      setStormActive(lightning.timeline.storm.active)
    })
    return () => {
      removeStep()
      lightningByViewer.delete(viewer)
    }
  }, [viewer, lightning])

  return { lightning, stormActive }
}
