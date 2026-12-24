/**
 * useBuildingLitHour Hook
 *
 * Sets the building shader's local hour uniform: the fixed-time slider's hour while fixed time is
 * on, else the airport's civil hour at Cesium's clock time, falling back to the camera's longitude.
 */

import type * as Cesium from 'cesium'
import { Math as CesiumMath, JulianDate } from 'cesium'
import { useEffect } from 'react'
import { SUN_POSITION_UPDATE_INTERVAL } from '@/constants'
import { localHour } from '@/utils/localHour'

/** Clock jumps larger than this (seconds) recompute the lit hour at once, as useSunElevation does. */
const CLOCK_JUMP_THRESHOLD_SECONDS = 60

/** An airport's time zone and longitude: enough to read its local hour. */
export interface BuildingLitHourPlace {
  /** IANA time zone name; empty falls back to the longitude */
  tz: string
  /** Longitude in degrees, east positive */
  lon: number
}

export interface BuildingLitHourClock {
  /** Selected airport, or null to use the camera's longitude with no time zone */
  airport: BuildingLitHourPlace | null
  /** Slider hour while fixed time is on with an airport selected, else null */
  fixedHour: number | null
}

function hourAt(viewer: Cesium.Viewer, airport: BuildingLitHourPlace | null, fixedHour: number | null): number {
  if (fixedHour !== null) return fixedHour
  const date = JulianDate.toDate(viewer.clock.currentTime)
  if (airport) return localHour(date, airport)
  const longitude = CesiumMath.toDegrees(viewer.camera.positionCartographic.longitude)
  return localHour(date, { tz: '', lon: longitude })
}

interface LitHourState {
  lastHour: number | null
}

function applyLitHour(state: LitHourState, shader: Cesium.CustomShader, hour: number): void {
  if (hour === state.lastHour) return
  shader.setUniform('u_localHour', hour)
  state.lastHour = hour
}

function clockJumped(current: Cesium.JulianDate, previous: Cesium.JulianDate): boolean {
  return Math.abs(JulianDate.secondsDifference(current, previous)) > CLOCK_JUMP_THRESHOLD_SECONDS
}

/**
 * Feeds the OSM buildings tileset's facade shader the local hour that decides which windows are lit.
 *
 * The hour is applied at once when the tileset, the airport or the fixed hour changes, then on
 * scene.postRender at most once per SUN_POSITION_UPDATE_INTERVAL, and at once when Cesium's clock
 * jumps by more than a minute.
 *
 * @param viewer - Cesium viewer (null during initialization)
 * @param tileset - OSM buildings tileset, or null while it loads
 * @param clock - Selected airport and the fixed-time slider's hour, or null when real time runs
 */
export function useBuildingLitHour(
  viewer: Cesium.Viewer | null,
  tileset: Cesium.Cesium3DTileset | null,
  clock: BuildingLitHourClock,
): void {
  const { airport, fixedHour } = clock

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !tileset || tileset.isDestroyed()) return
    const shader = tileset.customShader
    if (!shader) return

    const state: LitHourState = { lastHour: null }
    applyLitHour(state, shader, hourAt(viewer, airport, fixedHour))
    let lastUpdate = Date.now()
    let lastClockTime = JulianDate.clone(viewer.clock.currentTime)

    const onPostRender = (): void => {
      if (viewer.isDestroyed() || tileset.isDestroyed()) return
      const now = Date.now()
      const clockTime = viewer.clock.currentTime
      if (!clockJumped(clockTime, lastClockTime) && now - lastUpdate < SUN_POSITION_UPDATE_INTERVAL) return
      lastUpdate = now
      lastClockTime = JulianDate.clone(clockTime)
      applyLitHour(state, shader, hourAt(viewer, airport, fixedHour))
    }

    const removeListener = viewer.scene.postRender.addEventListener(onPostRender)
    return () => {
      removeListener()
    }
  }, [viewer, tileset, airport, fixedHour])
}
