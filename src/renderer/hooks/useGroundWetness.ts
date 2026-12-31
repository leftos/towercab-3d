import type * as Cesium from 'cesium'
import { useEffect, useLayoutEffect, useState } from 'react'
import { WET_GROUND_LOOK, type WetGroundLook } from '@/constants'
import { useWeatherStore } from '@/stores/weatherStore'
import type { PrecipitationState } from '@/types'
import type { WetGroundHandle } from '@/types/harness'
import {
  type GroundWetness,
  groundRainRate,
  nextGroundWetness,
  type RainStep,
  type WetnessWeather,
} from '@/utils/groundWetness'
import { DROP_BUILD_UP_S, DROP_FRAME_MAX_S, DROP_THIN_OUT_S } from '@/utils/precipitationDrops'

/** A rain rate on its way to the weather's target, millimetres an hour */
export interface SplashRamp {
  /** Rate drawn this frame */
  rateMmH: number
  /** Rate the ramp started from */
  startMmH: number
  /** Rate the ramp is heading for */
  targetMmH: number
  elapsedS: number
  durationS: number
}

/**
 * A viewer's wet ground. `useGroundWetness` steps it in `preRender`; the weather
 * stage's uniform callbacks only read it, so the ramp goes on while the stage is out.
 */
export interface WetGround {
  /** The ground as the weather makes it, or null before the first frame */
  ground: GroundWetness | null
  weather: WetnessWeather
  /** When the ground was last stepped, or null before the first frame */
  steppedAtMs: number | null
  /** Whether wet ground is drawn (`weatherStageGates`) */
  enabled: boolean
  /** Set from the dev harness: a wetness held in place of the weather's */
  held: number | null
  look: WetGroundLook
  /** Set from the dev harness: whether rain splashes on the wet ground; on by default */
  splashes: boolean
  /** Rain rate the splashes ramp towards, millimetres an hour; set from the weather */
  splashTargetMmH: number
  /** The ramp the splash rate is drawn along, stepped in `preRender` */
  splashRamp: SplashRamp
  /** The ramp of all the rain, drizzle and hail, which greys what the wet ground mirrors; stepped with the first */
  rainRamp: SplashRamp
  /** Rain rate the splashes come at, millimetres an hour; 0 for precipitation that does not splash */
  readonly splashRateMmH: number
}

/** The rain rate that splashes: only rain splashes; drizzle, hail, unknown precipitation and snow or ice give none */
function splashingRainRate(precipitation: PrecipitationState): number {
  if (!precipitation.active) return 0
  return groundRainRate({ ...precipitation, types: precipitation.types.filter(({ type }) => type === 'rain') })
}

function createRamp(): SplashRamp {
  return { rateMmH: 0, startMmH: 0, targetMmH: 0, elapsedS: 0, durationS: 0 }
}

function createWetGround(): WetGround {
  return {
    ground: null,
    weather: { airportIcao: null, cameraPosition: null, fetchTimeMs: 0, hasWeather: false, rainRateMmH: 0 },
    steppedAtMs: null,
    enabled: false,
    held: null,
    look: WET_GROUND_LOOK,
    splashes: true,
    splashTargetMmH: 0,
    splashRamp: createRamp(),
    rainRamp: createRamp(),
    get splashRateMmH() {
      return this.splashRamp.rateMmH
    },
  }
}

function shownWetness(wetGround: WetGround): number {
  return wetGround.held ?? wetGround.ground?.wetness ?? 0
}

/**
 * The wetness to draw this frame.
 *
 * @param wetGround - The viewer's wet ground
 * @returns 0 (dry) to 1 (soaked); 0 while wet ground is not drawn
 */
export function drawnWetness(wetGround: WetGround): number {
  return wetGround.enabled ? shownWetness(wetGround) : 0
}

/**
 * The rain rate to draw splashes at this frame.
 *
 * @param wetGround - The viewer's wet ground
 * @returns Millimetres an hour; 0 while the splashes are turned off or wet ground is not drawn
 */
export function drawnSplashRate(wetGround: WetGround): number {
  return wetGround.splashes && wetGround.enabled ? wetGround.splashRateMmH : 0
}

/**
 * Steps a rain rate, the splashes' or all the rain's, towards the target the weather asks for: over DROP_BUILD_UP_S to
 * rise, over DROP_THIN_OUT_S to fall. A new target starts a new ramp from the rate drawn
 * now, so the rate never jumps. A frame counts for at most DROP_FRAME_MAX_S, as the drops do.
 *
 * @param ramp - Stepped in place
 * @param targetMmH - Rate the weather asks for now, millimetres an hour
 * @param dtS - Seconds since the last frame
 */
export function stepSplashRamp(ramp: SplashRamp, targetMmH: number, dtS: number): void {
  if (targetMmH !== ramp.targetMmH) {
    ramp.startMmH = ramp.rateMmH
    ramp.targetMmH = targetMmH
    ramp.elapsedS = 0
    ramp.durationS = targetMmH > ramp.rateMmH ? DROP_BUILD_UP_S : DROP_THIN_OUT_S
  }
  if (ramp.durationS === 0) return
  const seconds = Math.min(Math.max(dtS, 0), DROP_FRAME_MAX_S)
  ramp.elapsedS = Math.min(ramp.elapsedS + seconds, ramp.durationS)
  if (ramp.elapsedS >= ramp.durationS) {
    ramp.rateMmH = ramp.targetMmH
    return
  }
  const t = ramp.elapsedS / ramp.durationS
  ramp.rateMmH = ramp.startMmH * (1 - t) + ramp.targetMmH * t
}

/** Steps the ramp of the rain as the ground's frame says: at once, along the ramp, or not at all */
function stepRain(ramp: SplashRamp, { mmH, atOnce }: RainStep, dtS: number): void {
  if (mmH === null) return
  if (atOnce) Object.assign(ramp, { rateMmH: mmH, startMmH: mmH, targetMmH: mmH, elapsedS: 0, durationS: 0 })
  else stepSplashRamp(ramp, mmH, dtS)
}

function stepFrame(wetGround: WetGround): void {
  const nowMs = performance.now()
  const dtS = wetGround.steppedAtMs === null ? 0 : (nowMs - wetGround.steppedAtMs) / 1000
  wetGround.steppedAtMs = nowMs
  wetGround.ground = nextGroundWetness(wetGround.ground, wetGround.weather, dtS)
  stepSplashRamp(wetGround.splashRamp, wetGround.splashTargetMmH, dtS)
  stepRain(wetGround.rainRamp, wetGround.ground.rain, dtS)
}

/** The wet ground of each mounted viewer */
const wetGroundByViewer = new WeakMap<Cesium.Viewer, WetGround>()

/**
 * The dev harness's handle on a viewer's wet ground.
 *
 * @param viewer - A viewer that `useGroundWetness` runs for
 * @throws Error when it runs for no such viewer
 */
export function wetGroundHandle(viewer: Cesium.Viewer): WetGroundHandle {
  const wetGround = wetGroundByViewer.get(viewer)
  if (!wetGround) throw new Error('TowerCab agent harness: no wet ground runs for this viewer')
  return {
    hold: (wetness) => {
      wetGround.held = wetness
    },
    setLook: (look) => {
      wetGround.look = look ?? WET_GROUND_LOOK
    },
    setSplashes: (on) => {
      wetGround.splashes = on
    },
    state: () => ({
      drawn: drawnWetness(wetGround),
      weather: wetGround.ground?.wetness ?? 0,
      held: wetGround.held,
      look: wetGround.look,
      splashes: wetGround.splashes,
    }),
  }
}

/**
 * Wets and dries the ground of one viewer with the weather store's rain, stepped in
 * `preRender` by `nextGroundWetness` with no timers, whether or not the ground is drawn.
 *
 * Mount before the weather stage's own `preRender` listeners, so they read this frame's wetness.
 *
 * @param viewer - Cesium viewer of this viewport
 * @param airportIcao - The current airport, or null without one
 * @returns The viewer's wet ground, the same object for the hook's lifetime, and whether the
 *   ground is wet at all, which changes only when it turns wet or dry
 */
export function useGroundWetness(
  viewer: Cesium.Viewer | null,
  airportIcao: string | null,
): { wetGround: WetGround; groundWet: boolean } {
  const precipitation = useWeatherStore((state) => state.precipitation)
  const fetchTimeMs = useWeatherStore((state) => state.lastFetchTime)
  const hasWeather = useWeatherStore((state) => state.currentMetar !== null || state.interpolatedWeather !== null)
  const cameraPosition = useWeatherStore((state) => state.cameraPosition)
  const [wetGround] = useState(createWetGround)
  const [groundWet, setGroundWet] = useState(false)

  useLayoutEffect(() => {
    const rainRateMmH = groundRainRate(precipitation)
    wetGround.weather = { airportIcao, cameraPosition, fetchTimeMs, hasWeather, rainRateMmH }
    wetGround.splashTargetMmH = splashingRainRate(precipitation)
  }, [wetGround, airportIcao, cameraPosition, fetchTimeMs, hasWeather, precipitation])

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    wetGroundByViewer.set(viewer, wetGround)
    const removeStep = viewer.scene.preRender.addEventListener(() => {
      stepFrame(wetGround)
      setGroundWet(shownWetness(wetGround) > 0)
    })
    return () => {
      removeStep()
      wetGroundByViewer.delete(viewer)
    }
  }, [viewer, wetGround])

  return { wetGround, groundWet }
}
