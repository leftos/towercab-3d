import type * as Cesium from 'cesium'
import { useEffect, useLayoutEffect, useState } from 'react'
import { WET_GROUND_LOOK, type WetGroundLook } from '@/constants'
import { useWeatherStore } from '@/stores/weatherStore'
import type { WetGroundHandle } from '@/types/harness'
import { type GroundWetness, groundRainRate, nextGroundWetness, type WetnessWeather } from '@/utils/groundWetness'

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
}

function createWetGround(): WetGround {
  return {
    ground: null,
    weather: { airportIcao: null, cameraPosition: null, fetchTimeMs: 0, hasWeather: false, rainRateMmH: 0 },
    steppedAtMs: null,
    enabled: false,
    held: null,
    look: WET_GROUND_LOOK,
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

function stepFrame(wetGround: WetGround): void {
  const nowMs = performance.now()
  const dtS = wetGround.steppedAtMs === null ? 0 : (nowMs - wetGround.steppedAtMs) / 1000
  wetGround.steppedAtMs = nowMs
  wetGround.ground = nextGroundWetness(wetGround.ground, wetGround.weather, dtS)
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
    state: () => ({
      drawn: drawnWetness(wetGround),
      weather: wetGround.ground?.wetness ?? 0,
      held: wetGround.held,
      look: wetGround.look,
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
