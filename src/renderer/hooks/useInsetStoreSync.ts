/**
 * Hook to synchronize SharedWorker data to local stores in inset iframes
 *
 * This hook populates the inset's local Zustand stores with data received
 * from the main app via SharedWorker. Since iframes have their own JavaScript
 * context, they have their own store instances that need to be populated.
 *
 * Syncs:
 * - globalSettingsStore: Cesium Ion token, imagery provider settings
 * - settingsStore: Graphics, cesium, aircraft, weather settings
 * - weatherStore: METAR and fog data
 * - insetSceneryStore: the current airport's scenery
 *
 * Note: Aircraft observations are handled by useSharedWorkerConsumer which
 * feeds them to the timeline store (via enableObservationAutoFeed) for
 * interpolation by useAircraftInterpolation.
 */

import { useEffect, useRef } from 'react'
import { useInsetSceneryStore } from '@/stores/insetSceneryStore'
import { groundStateEqual } from '@/stores/weather/groundState'
import { precipitationEqual, useWeatherStore } from '@/stores/weatherStore'
import type { PrecipitationState } from '@/types'
import { useAirportStore } from '../stores/airportStore'
import { useGlobalSettingsStore } from '../stores/globalSettingsStore'
import { useSettingsStore } from '../stores/settingsStore'
import type {
  SerializedAirport,
  SerializedImagery,
  SerializedSettings,
  SerializedWeather,
} from '../types/shared-worker'

/**
 * Precipitation a payload without it counts as, and the value of each member a payload's precipitation
 * lacks. The SharedWorker outlives a page reload and can replay weather cached by an older build.
 */
const DRY_PRECIPITATION: PrecipitationState = { active: false, types: [], hasThunderstorm: false, blowingSnow: null }

/** The payload's precipitation, its own object unless a member is missing: readers take a new object as a new report */
function readPrecipitation(sent: PrecipitationState | undefined): PrecipitationState {
  return sent?.blowingSnow === undefined ? { ...DRY_PRECIPITATION, ...sent } : sent
}

// Re-export isInsetContext from tauriApi for backward compatibility
export { isInsetContext } from '../utils/tauriApi'

interface UseInsetStoreSyncOptions {
  settings: SerializedSettings | null
  weather: SerializedWeather | null
  cesiumToken: string | null
  imagery: SerializedImagery | null
  airport: SerializedAirport | null
}

/**
 * Holds the scenery of the airport received, or null without an airport or scenery.
 *
 * Every message brings a new copy, and a new object reloads the models, so an equal one is dropped: the
 * airport is sent again on each tower height change.
 */
function useScenerySync(airport: SerializedAirport | null): void {
  useEffect(() => {
    const scenery = airport?.scenery ?? null
    const held = useInsetSceneryStore.getState().scenery
    if (JSON.stringify(held) !== JSON.stringify(scenery)) {
      useInsetSceneryStore.setState({ scenery })
    }
  }, [airport])
}

/**
 * Writes the weather received into the inset's weather store.
 *
 * Like the precipitation, a ground state counts as none in a payload without the field, and the store keeps its own
 * object while every value is equal.
 */
function useWeatherSync(weather: SerializedWeather | null): void {
  useEffect(() => {
    if (!weather) return

    // Update fog density, cloud layers, wind, precipitation, ground state and minimal METAR carrying visibility
    const receivedPrecipitation = readPrecipitation(weather.precipitation)
    const { precipitation: ownPrecipitation, groundState: ownGroundState } = useWeatherStore.getState()
    const receivedGroundState = weather.groundState ?? null
    useWeatherStore.setState({
      fogDensity: weather.fogDensity,
      cloudLayers: weather.cloudLayers.map((layer) => ({
        altitude: layer.altitude,
        coverage: layer.coverage,
        type: layer.type,
        convective: layer.convective,
      })),
      wind: weather.wind,
      // Keep the store's own object while the value is unchanged: readers take a new object as a new report
      precipitation: precipitationEqual(ownPrecipitation, receivedPrecipitation)
        ? ownPrecipitation
        : receivedPrecipitation,
      groundState: groundStateEqual(ownGroundState, receivedGroundState) ? ownGroundState : receivedGroundState,
      // Set minimal METAR with the visibility this inset's weather stage draws fog from
      // Only the visib, skyObscured and obscuration fields are needed
      currentMetar: {
        icaoId: '',
        visib: weather.visibility,
        skyObscured: weather.skyObscured,
        obscuration: weather.obscuration,
        clouds: [],
        fltCat: 'VFR',
        obsTime: Date.now(),
        rawOb: '',
        precipitation: [],
        hasThunderstorm: false,
        blowingSnow: null,
        wind: { direction: 0, speed: 0, gustSpeed: null, isVariable: false },
      },
    })
  }, [weather])
}

/**
 * Synchronize SharedWorker data to local stores
 *
 * @param options - Data received from SharedWorker via useSharedWorkerConsumer
 */
export function useInsetStoreSync({ settings, weather, cesiumToken, imagery, airport }: UseInsetStoreSyncOptions) {
  const initializedRef = useRef(false)
  useScenerySync(airport)

  // Sync Cesium Ion token to globalSettingsStore
  useEffect(() => {
    if (cesiumToken) {
      const store = useGlobalSettingsStore.getState()
      if (store.cesiumIonToken !== cesiumToken) {
        // Directly set the token without calling the async setter
        useGlobalSettingsStore.setState({ cesiumIonToken: cesiumToken })
      }
    }
  }, [cesiumToken])

  // Sync imagery settings to globalSettingsStore
  // This ensures insets use the same imagery provider as the main app
  useEffect(() => {
    if (!imagery) return

    const currentImagery = useGlobalSettingsStore.getState().imagery
    // Only update if imagery settings have changed
    if (
      currentImagery.provider !== imagery.provider ||
      currentImagery.googleMapsApiKey !== imagery.googleMapsApiKey ||
      currentImagery.cesiumAdjustments !== imagery.cesiumAdjustments ||
      currentImagery.googleAdjustments !== imagery.googleAdjustments
    ) {
      useGlobalSettingsStore.setState({
        imagery: {
          provider: imagery.provider,
          googleMapsApiKey: imagery.googleMapsApiKey,
          cesiumAdjustments: imagery.cesiumAdjustments,
          googleAdjustments: imagery.googleAdjustments,
        },
      })
    }
  }, [imagery])

  // Sync settings to settingsStore
  useEffect(() => {
    if (!settings) return

    const store = useSettingsStore.getState()

    // Update settings groups directly since they match the store types
    store.updateGraphicsSettings(settings.graphics)
    store.updateCesiumSettings(settings.cesium)
    store.updateAircraftSettings(settings.aircraft)
    store.updateWeatherSettings(settings.weather)
    store.updateCameraSettings(settings.camera)
    store.updateMemorySettings(settings.memory)
    store.updateUISettings(settings.ui)

    // Sync global display settings (datablocks, labels, inset settings)
    if (settings.display) {
      const currentDisplay = useGlobalSettingsStore.getState().display
      // Only update if display settings have changed
      if (JSON.stringify(currentDisplay) !== JSON.stringify(settings.display)) {
        useGlobalSettingsStore.setState({ display: settings.display })
      }
    }
  }, [settings])

  useWeatherSync(weather)

  // Sync airport to airportStore
  useEffect(() => {
    if (!airport) return

    // Create airport object matching Airport interface
    // Non-essential fields (iata, city, state, country) use defaults since they're not needed for
    // the inset's rendering; position, elevation and time zone come from the main app, the time
    // zone because the building lights follow the airport's local hour
    const airportData = {
      icao: airport.icao,
      iata: '',
      name: airport.name,
      city: '',
      state: '',
      country: '',
      lat: airport.latitude,
      lon: airport.longitude,
      elevation: airport.elevation,
      tz: airport.tz,
    }

    // Update airport store with received airport
    useAirportStore.setState({
      currentAirport: airportData,
      towerHeight: airport.towerHeight,
    })
  }, [airport])

  // Mark as initialized once we have essential data
  useEffect(() => {
    if (cesiumToken && !initializedRef.current) {
      initializedRef.current = true

      // Initialize the globalSettingsStore as if it loaded from disk
      // This prevents the "not initialized" checks from blocking
      useGlobalSettingsStore.setState({ initialized: true })
    }
  }, [cesiumToken])

  return {
    isReady: !!cesiumToken && initializedRef.current,
  }
}

export default useInsetStoreSync
