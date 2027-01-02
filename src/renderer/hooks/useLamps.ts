import type * as Cesium from 'cesium'
import { type RefObject, useEffect, useRef, useState } from 'react'
import { aircraftDimensionsService } from '@/services/AircraftDimensionsService'
import { useWeatherStore } from '@/stores/weatherStore'
import type { Runway } from '@/types/airport'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import type { DrawnAircraft } from '@/utils/aircraft/drawnAircraft'
import { AircraftLampFill } from '@/utils/lamps/aircraftLampFill'
import { beaconTrial } from '@/utils/lamps/aircraftLampTable'
import { lampsOfAirport, placeAirportLamps } from '@/utils/lamps/airportLampFill'
import { LampLayer, lampSize } from '@/utils/lamps/lampLayer'
import { airportLightSetting } from '@/utils/lamps/lampMath'
import { effectiveVisibilitySM } from '@/utils/weatherStage'

/** Visibility taken while none is reported, statute miles */
const CLEAR_SM = 10

interface LampOptions {
  drawnRef: RefObject<Map<string, DrawnAircraft>>
  interpolatedAircraft: ReadonlyMap<string, InterpolatedAircraftState>
  runways: readonly Runway[]
  airportIcao: string | null
  isTopDown: boolean
  sunElevation: number | null
}

interface LampLayers {
  airport: LampLayer
  aircraft: LampLayer
  size: Cesium.Cartesian4
  beacon: typeof beaconTrial
  /** How often the airport's lights were put on the ground */
  placed: number
}

/** Draws the lights of the airport and of the aircraft. Call it after the hooks that draw rain and aircraft. */
export function useLamps(viewer: Cesium.Viewer | null, options: LampOptions): void {
  const { airportIcao, isTopDown, sunElevation } = options
  const optionsRef = useRef(options)
  optionsRef.current = options
  const [layers, setLayers] = useState<LampLayers | null>(null)

  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return
    void aircraftDimensionsService.load()
    const made: LampLayers = {
      airport: new LampLayer(viewer),
      aircraft: new LampLayer(viewer),
      size: lampSize,
      beacon: beaconTrial,
      placed: 0,
    }
    const inputs = () => {
      const { interpolatedAircraft: aircraft, drawnRef, runways } = optionsRef.current
      return { aircraft, drawn: drawnRef.current, runways }
    }
    const fill = new AircraftLampFill(made.aircraft, viewer, inputs)
    made.aircraft.fill = (sunDeg) => fill.fill(sunDeg)
    // First in the list, so the drops on the glass are drawn over them.
    viewer.scene.primitives.add(made.aircraft, 0)
    viewer.scene.primitives.add(made.airport, 0)
    Object.assign(window, { __lamps: made })
    setLayers(made)
    return () => {
      setLayers(null)
      if (viewer.isDestroyed()) return
      viewer.scene.primitives.remove(made.aircraft)
      viewer.scene.primitives.remove(made.airport)
    }
  }, [viewer])

  useEffect(() => {
    if (!viewer || viewer.isDestroyed() || !layers) return
    let newest = 0
    const place = async () => {
      const mine = ++newest
      layers.airport.changed(0)
      layers.placed = 0
      const lamps = airportIcao ? await lampsOfAirport(airportIcao) : []
      if (lamps.length === 0 || mine !== newest || viewer.isDestroyed()) return
      await placeAirportLamps(layers.airport, lamps, viewer.terrainProvider, () => mine === newest)
      if (mine === newest) layers.placed = lamps.length
    }
    const placeLogged = () => {
      place().catch((error) => console.error('[Lamps] Could not place the airport lights:', error))
    }
    placeLogged()
    const stop = viewer.scene.globe.terrainProviderChanged.addEventListener(placeLogged)
    return () => {
      newest = -1
      stop()
    }
  }, [viewer, layers, airportIcao])

  const visibilitySM = useWeatherStore((state) =>
    effectiveVisibilitySM({
      metarSM: state.currentMetar?.visib,
      useInterpolation: state.useInterpolation,
      interpolatedSM: state.interpolatedWeather?.visibility,
    }),
  )
  useEffect(() => {
    if (!layers) return
    const setting = airportLightSetting(sunElevation ?? 90, visibilitySM ?? CLEAR_SM)
    layers.airport.show = setting.isOn
    layers.airport.step = setting.step
    layers.airport.hasStopBars = setting.hasStopBars
    layers.airport.dayGain = setting.dayGain
    layers.aircraft.dayGain = setting.dayGain
    layers.airport.isTopDown = isTopDown
    layers.aircraft.isTopDown = isTopDown
  }, [layers, isTopDown, sunElevation, visibilitySM])
}
