import { create } from 'zustand'
import { createGroundHistory } from '@/stores/weather/groundHistory'
import type { StationGroundState } from '@/stores/weather/groundState'
import { calculateDistanceNM } from '@/utils/geoMath'
import { toCloudLayers, visibilityToFogDensity } from '@/utils/metarDerived'
import {
  INTERPOLATION_POSITION_THRESHOLD_DEG,
  NEAREST_METAR_THROTTLE,
  POSITION_CHANGE_THRESHOLD,
  WEATHER_REFRESH_INTERVAL,
} from '../constants'
import { type MetarData, type MetarPosition, metarService } from '../services/MetarService'
import type { CloudLayer, DistancedMetar, InterpolatedWeather, PrecipitationState, WindState } from '../types'
import { interpolateWeather } from '../utils/weatherInterpolation'

interface WeatherState {
  // Current weather data
  currentMetar: MetarData | null
  lastFetchTime: number
  isLoading: boolean
  error: string | null

  // Derived weather effects
  fogDensity: number // 0 to ~0.0003, computed from visibility
  cloudLayers: CloudLayer[] // Processed cloud data

  // Precipitation and wind state (for particle effects)
  precipitation: PrecipitationState
  wind: WindState

  /** Snow and water on the ground, from the last day's reports of the airport whose weather is held; else null */
  groundState: StationGroundState | null
  /** A state that is read in its place, as `groundStateInForce` does; clearing the weather keeps it */
  heldGroundState: StationGroundState | null

  // Camera position for nearest METAR mode
  cameraPosition: { lat: number; lon: number } | null
  useNearestMetar: boolean // true when using position-based weather instead of airport METAR

  // Weather interpolation state
  nearbyMetars: DistancedMetar[] // Nearby METAR stations with distance
  interpolatedWeather: InterpolatedWeather | null // Interpolated weather from nearby stations
  lastInterpolationPosition: { lat: number; lon: number } | null // Position used for last interpolation
  lastInterpolationTime: number // Timestamp of last interpolation fetch
  useInterpolation: boolean // true when using interpolated weather

  // Auto-refresh state
  refreshIntervalId: ReturnType<typeof setInterval> | null

  // Debug override mode - when true, METAR updates don't overwrite precipitation/wind/clouds
  isDebugOverriding: boolean

  // Actions
  /** With the airport's position, the reports of the stations around it are fetched along with its own */
  fetchWeather: (icao: string, position?: MetarPosition) => Promise<void>
  fetchNearestWeather: (lat: number, lon: number) => Promise<void>
  fetchInterpolatedWeather: (lat: number, lon: number) => Promise<void>
  updateCameraPosition: (lat: number, lon: number) => void
  startAutoRefresh: (icao: string, position?: MetarPosition) => void
  startNearestAutoRefresh: () => void
  startInterpolatedAutoRefresh: () => void
  stopAutoRefresh: () => void
  clearWeather: () => void
  setUseInterpolation: (useInterpolation: boolean) => void
  /** Holds a ground state in place of the one worked out; null lets go of it */
  holdGroundState: (state: StationGroundState | null) => void

  // Debug overrides (for development)
  setDebugOverriding: (isOverriding: boolean) => void
  setPrecipitation: (precipitation: PrecipitationState) => void
  setWind: (wind: WindState) => void
  setCloudLayers: (cloudLayers: CloudLayer[]) => void
}

/**
 * Build precipitation state from METAR data
 */
function parsePrecipitationState(metar: MetarData): PrecipitationState {
  return {
    active: metar.precipitation.length > 0,
    types: metar.precipitation,
    hasThunderstorm: metar.hasThunderstorm,
    blowingSnow: metar.blowingSnow,
  }
}

/** Default precipitation state (no precipitation) */
const DEFAULT_PRECIPITATION: PrecipitationState = {
  active: false,
  types: [],
  hasThunderstorm: false,
  blowingSnow: null,
}

/** Default wind state (calm) */
const DEFAULT_WIND: WindState = {
  direction: 0,
  speed: 0,
  gustSpeed: null,
  isVariable: false,
}

/** How far a nearest-station request searches, and so how far from its place such weather still applies */
const NEAREST_METAR_RADIUS_NM = 100

/** What the weather held belongs to, or null when it belongs to nothing */
type WeatherOwner =
  | { kind: 'airport'; icao: string }
  | { kind: 'nearest' | 'interpolated'; lat: number; lon: number }
  | null

/** The fields of a store that holds no weather */
function noWeather() {
  return {
    currentMetar: null,
    lastFetchTime: 0,
    fogDensity: 0,
    cloudLayers: [],
    precipitation: DEFAULT_PRECIPITATION,
    wind: DEFAULT_WIND,
    groundState: null,
    nearbyMetars: [],
    interpolatedWeather: null,
  } satisfies Partial<WeatherState>
}

/**
 * What a request that found no weather for its place drops. A debug override keeps its effects and
 * their fetch time, so that the ground stays wet under its rain.
 */
function droppedWeather(isDebugOverriding: boolean): Partial<WeatherState> {
  if (!isDebugOverriding) return noWeather()
  const { currentMetar, fogDensity, groundState, nearbyMetars, interpolatedWeather } = noWeather()
  return { currentMetar, fogDensity, groundState, nearbyMetars, interpolatedWeather }
}

/**
 * Compare two cloud layer arrays for equality
 * Uses tolerance for floating point values
 */
function cloudLayersEqual(a: CloudLayer[], b: CloudLayer[]): boolean {
  if (a.length !== b.length) return false
  return a.every(
    (layer, i) =>
      Math.abs(layer.altitude - b[i].altitude) < 10 &&
      Math.abs(layer.coverage - b[i].coverage) < 0.05 &&
      layer.type === b[i].type &&
      layer.convective === b[i].convective,
  )
}

/**
 * Compare two wind states for equality
 */
function windEqual(a: WindState, b: WindState): boolean {
  return (
    a.direction === b.direction && a.speed === b.speed && a.gustSpeed === b.gustSpeed && a.isVariable === b.isVariable
  )
}

/**
 * Compare two precipitation states for equality
 */
export function precipitationEqual(a: PrecipitationState, b: PrecipitationState): boolean {
  if (a.active !== b.active) return false
  if (a.hasThunderstorm !== b.hasThunderstorm) return false
  if (a.blowingSnow !== b.blowingSnow) return false
  if (a.types.length !== b.types.length) return false
  return a.types.every((t, i) => t.code === b.types[i].code)
}

/**
 * Check if two interpolated weather results are effectively the same
 * Used to skip state updates when values haven't meaningfully changed
 */
function interpolatedWeatherEqual(a: InterpolatedWeather, b: InterpolatedWeather): boolean {
  return (
    Math.abs(a.visibility - b.visibility) < 0.1 &&
    a.skyObscured === b.skyObscured &&
    a.obscuration === b.obscuration &&
    Math.abs(a.fogDensity - b.fogDensity) < 0.0001 &&
    cloudLayersEqual(a.cloudLayers, b.cloudLayers) &&
    windEqual(a.wind, b.wind) &&
    precipitationEqual(a.precipitation, b.precipitation)
  )
}

interface InterpolatedAnswer {
  nearbyMetars: DistancedMetar[]
  interpolated: InterpolatedWeather
  lat: number
  lon: number
  now: number
}

function shouldSkipInterpolationFetch(state: WeatherState, lat: number, lon: number, now: number): boolean {
  const lastPosition = state.lastInterpolationPosition
  if (!lastPosition) return false

  const latDiff = Math.abs(lat - lastPosition.lat)
  const lonDiff = Math.abs(lon - lastPosition.lon)
  if (latDiff >= INTERPOLATION_POSITION_THRESHOLD_DEG || lonDiff >= INTERPOLATION_POSITION_THRESHOLD_DEG) {
    return false
  }

  return now - state.lastInterpolationTime < WEATHER_REFRESH_INTERVAL
}

function interpolatedAnswerUpdate(state: WeatherState, answer: InterpolatedAnswer): Partial<WeatherState> {
  const { nearbyMetars, interpolated, lat, lon, now } = answer
  const stored = state.interpolatedWeather
  const stillShowingInterpolation =
    stored !== null &&
    interpolatedWeatherEqual(interpolated, stored) &&
    state.precipitation === stored.precipitation &&
    state.cloudLayers === stored.cloudLayers

  if (stillShowingInterpolation) {
    return {
      cameraPosition: { lat, lon },
      lastFetchTime: now,
      isLoading: false,
    }
  }

  const base: Partial<WeatherState> = {
    nearbyMetars,
    interpolatedWeather: interpolated,
    cameraPosition: { lat, lon },
    lastFetchTime: now,
    isLoading: false,
    error: null,
  }

  if (state.isDebugOverriding) {
    return { ...base, fogDensity: interpolated.fogDensity }
  }

  return {
    ...base,
    fogDensity: interpolated.fogDensity,
    cloudLayers: interpolated.cloudLayers,
    precipitation: interpolated.precipitation,
    wind: interpolated.wind,
  }
}

export const useWeatherStore = create<WeatherState>((set, get) => {
  let latestRequest = 0
  /** The newest request made when the refresh was last stopped; one that fails later is not asked again */
  let stoppedRequest = 0
  let retryTimer: ReturnType<typeof setTimeout> | null = null
  let heldFor: WeatherOwner = null
  const groundHistory = createGroundHistory((groundState) => set({ groundState }))

  /**
   * Records that a request gave no weather; unless what is held is of the same place, it is dropped too.
   * `airport` is the one the request was for, null for a request by place.
   */
  function failRequest(isSamePlace: boolean, airport: string | null, error: string): void {
    if (isSamePlace) {
      set({ isLoading: false, error })
      return
    }
    heldFor = null
    groundHistory.release(airport)
    set({ ...droppedWeather(get().isDebugOverriding), isLoading: false, error })
  }

  function endRetry(): void {
    if (retryTimer) clearTimeout(retryTimer)
    retryTimer = null
  }

  /** Makes every request in flight void, and the retry that waits for one */
  function nextRequest(): number {
    endRetry()
    return ++latestRequest
  }

  /** While a rate limit holds requests off, sets the one retry for the moment it ends */
  function retryAfterHold(ask: () => void): void {
    endRetry()
    const wait = metarService.heldOffUntil - Date.now()
    if (wait <= 0) return
    retryTimer = setTimeout(() => {
      retryTimer = null
      ask()
    }, wait)
  }

  /** Asks for the weather of the camera's place in the mode now on; `asked` is used while no camera place is known */
  function askForPlace(asked: { lat: number; lon: number } | null): void {
    const { cameraPosition, useInterpolation, useNearestMetar, fetchInterpolatedWeather, fetchNearestWeather } = get()
    const place = cameraPosition ?? asked
    if (!place) return
    if (useInterpolation) {
      // The attempt that was held off must not keep this one waiting for a refresh interval
      set({ lastInterpolationTime: 0 })
      void fetchInterpolatedWeather(place.lat, place.lon)
    } else if (useNearestMetar) {
      void fetchNearestWeather(place.lat, place.lon)
    }
  }

  /** After a request that gave no weather: `ask` runs once a rate limit's hold is over, if its refresh still runs */
  function retryFailed(request: number, ask: () => void): void {
    if (request > stoppedRequest) {
      retryAfterHold(ask)
    } else if (get().refreshIntervalId) {
      retryAfterHold(() => askForPlace(null))
    }
  }

  function isHeldForAirport(icao: string): boolean {
    return heldFor?.kind === 'airport' && heldFor.icao === icao.toUpperCase()
  }

  function isHeldNear(lat: number, lon: number): boolean {
    if (heldFor === null || heldFor.kind === 'airport') return false
    return calculateDistanceNM(heldFor.lat, heldFor.lon, lat, lon) <= NEAREST_METAR_RADIUS_NM
  }

  function releaseDroppedAttempt(attemptPosition: { lat: number; lon: number }, attemptTime: number): void {
    const state = get()
    if (!state.useInterpolation) return
    const stillRecorded =
      state.lastInterpolationPosition === attemptPosition && state.lastInterpolationTime === attemptTime
    if (!stillRecorded) return
    // A superseded request writes nothing, except forgetting its own attempt: otherwise a
    // dropped answer holds off the next interpolation fetch for a full refresh interval.
    set({ lastInterpolationPosition: null })
  }

  return {
    // Initial state
    currentMetar: null,
    lastFetchTime: 0,
    isLoading: false,
    error: null,
    fogDensity: 0,
    cloudLayers: [],
    precipitation: DEFAULT_PRECIPITATION,
    wind: DEFAULT_WIND,
    groundState: null,
    heldGroundState: null,
    cameraPosition: null,
    useNearestMetar: false,
    nearbyMetars: [],
    interpolatedWeather: null,
    lastInterpolationPosition: null,
    lastInterpolationTime: 0,
    useInterpolation: false,
    refreshIntervalId: null,
    isDebugOverriding: false,

    fetchWeather: async (icao: string, position?: MetarPosition) => {
      const request = nextRequest()
      const askAgain = () => void get().fetchWeather(icao, position)
      set({ isLoading: true, error: null, useNearestMetar: false })
      groundHistory.ask(icao)

      try {
        const metar = await metarService.fetchMetar(icao, position)
        if (request !== latestRequest) return

        if (metar) {
          heldFor = { kind: 'airport', icao: icao.toUpperCase() }
          const groundState = groundHistory.hold(icao, metar)
          const state = get()
          // When debug override is active, only update METAR data, fog density and ground state
          // Don't overwrite precipitation, wind, or cloud layers
          if (state.isDebugOverriding) {
            set({
              groundState,
              currentMetar: metar,
              lastFetchTime: Date.now(),
              isLoading: false,
              error: null,
              fogDensity: visibilityToFogDensity(metar.visib),
            })
          } else {
            const newPrecip = parsePrecipitationState(metar)
            set({
              groundState,
              currentMetar: metar,
              lastFetchTime: Date.now(),
              isLoading: false,
              error: null,
              fogDensity: visibilityToFogDensity(metar.visib),
              cloudLayers: toCloudLayers(metar.clouds),
              precipitation: newPrecip,
              wind: metar.wind,
            })
          }
        } else {
          failRequest(isHeldForAirport(icao), icao, 'No METAR data available')
          retryFailed(request, askAgain)
        }
      } catch (error) {
        if (request !== latestRequest) return
        failRequest(isHeldForAirport(icao), icao, error instanceof Error ? error.message : 'Failed to fetch weather')
        retryFailed(request, askAgain)
      }
    },

    fetchNearestWeather: async (lat: number, lon: number) => {
      const request = nextRequest()
      const askAgain = () => askForPlace({ lat, lon })
      set({ isLoading: true, error: null, useNearestMetar: true })

      try {
        const metar = await metarService.fetchNearestMetar(lat, lon, NEAREST_METAR_RADIUS_NM)
        if (request !== latestRequest) return

        if (metar) {
          heldFor = { kind: 'nearest', lat, lon }
          groundHistory.release(null)
          const state = get()
          // When debug override is active, only update METAR data and fog density
          // Don't overwrite precipitation, wind, or cloud layers
          if (state.isDebugOverriding) {
            set({
              groundState: null,
              currentMetar: metar,
              lastFetchTime: Date.now(),
              isLoading: false,
              error: null,
              fogDensity: visibilityToFogDensity(metar.visib),
              cameraPosition: { lat, lon },
            })
          } else {
            set({
              groundState: null,
              currentMetar: metar,
              lastFetchTime: Date.now(),
              isLoading: false,
              error: null,
              fogDensity: visibilityToFogDensity(metar.visib),
              cloudLayers: toCloudLayers(metar.clouds),
              precipitation: parsePrecipitationState(metar),
              wind: metar.wind,
              cameraPosition: { lat, lon },
            })
          }
        } else {
          failRequest(isHeldNear(lat, lon), null, 'No nearby METAR stations')
          retryFailed(request, askAgain)
        }
      } catch (error) {
        if (request !== latestRequest) return
        const message = error instanceof Error ? error.message : 'Failed to fetch nearest weather'
        failRequest(isHeldNear(lat, lon), null, message)
        retryFailed(request, askAgain)
      }
    },

    fetchInterpolatedWeather: async (lat: number, lon: number) => {
      const now = Date.now()
      if (shouldSkipInterpolationFetch(get(), lat, lon, now)) return

      const attemptPosition = { lat, lon }
      const request = nextRequest()
      const askAgain = () => askForPlace(attemptPosition)
      set({
        isLoading: true,
        error: null,
        useInterpolation: true,
        lastInterpolationPosition: attemptPosition,
        lastInterpolationTime: now,
      })

      try {
        const nearbyMetars = await metarService.fetchNearestMetars(lat, lon)
        if (request !== latestRequest) {
          releaseDroppedAttempt(attemptPosition, now)
          return
        }
        if (!get().useInterpolation) {
          set({ isLoading: false })
          return
        }

        if (nearbyMetars.length > 0) {
          const interpolated = interpolateWeather(nearbyMetars)
          if (interpolated) {
            heldFor = { kind: 'interpolated', lat, lon }
            groundHistory.release(null)
            const update = interpolatedAnswerUpdate(get(), { nearbyMetars, interpolated, lat, lon, now })
            set({ ...update, groundState: null })
          }
        } else {
          set({
            isLoading: false,
            error: 'No nearby METAR stations for interpolation',
          })
          retryFailed(request, askAgain)
        }
      } catch (error) {
        if (request !== latestRequest) {
          releaseDroppedAttempt(attemptPosition, now)
          return
        }
        set({
          isLoading: false,
          error: error instanceof Error ? error.message : 'Failed to fetch interpolated weather',
        })
        retryFailed(request, askAgain)
      }
    },

    updateCameraPosition: (lat: number, lon: number) => {
      const state = get()
      const oldPos = state.cameraPosition

      // Write only a moved position: every write re-renders the components that select it
      if (!oldPos || oldPos.lat !== lat || oldPos.lon !== lon) {
        set({ cameraPosition: { lat, lon } })
      }

      // Handle interpolation mode
      if (state.useInterpolation) {
        // Interpolation handles its own throttling in fetchInterpolatedWeather
        state.fetchInterpolatedWeather(lat, lon)
        return
      }

      // Handle nearest METAR mode (legacy)
      if (!state.useNearestMetar) {
        return
      }

      // Check if position changed enough to warrant a new fetch
      if (oldPos) {
        const latDiff = Math.abs(lat - oldPos.lat)
        const lonDiff = Math.abs(lon - oldPos.lon)

        if (latDiff < POSITION_CHANGE_THRESHOLD && lonDiff < POSITION_CHANGE_THRESHOLD) {
          // Position hasn't changed much, no need to refetch
          return
        }
      }

      // Throttle fetches - only fetch if last fetch was > NEAREST_METAR_THROTTLE ms ago
      const timeSinceLastFetch = Date.now() - state.lastFetchTime
      if (timeSinceLastFetch > NEAREST_METAR_THROTTLE) {
        state.fetchNearestWeather(lat, lon)
      }
    },

    startAutoRefresh: (icao: string, position?: MetarPosition) => {
      const state = get()

      // Clear any existing interval
      if (state.refreshIntervalId) {
        clearInterval(state.refreshIntervalId)
      }

      // Start new refresh interval
      const intervalId = setInterval(() => {
        get().fetchWeather(icao, position)
      }, WEATHER_REFRESH_INTERVAL)

      set({ refreshIntervalId: intervalId, useNearestMetar: false })
    },

    startNearestAutoRefresh: () => {
      const state = get()

      // Clear any existing interval
      if (state.refreshIntervalId) {
        clearInterval(state.refreshIntervalId)
      }

      // Start new refresh interval for nearest METAR
      const intervalId = setInterval(() => {
        const currentState = get()
        if (currentState.cameraPosition && currentState.useNearestMetar) {
          currentState.fetchNearestWeather(currentState.cameraPosition.lat, currentState.cameraPosition.lon)
        }
      }, WEATHER_REFRESH_INTERVAL)

      set({ refreshIntervalId: intervalId, useNearestMetar: true })
      retryAfterHold(() => askForPlace(null))
    },

    startInterpolatedAutoRefresh: () => {
      const state = get()

      // Clear any existing interval
      if (state.refreshIntervalId) {
        clearInterval(state.refreshIntervalId)
      }

      // Start new refresh interval for interpolated weather
      const intervalId = setInterval(() => {
        const currentState = get()
        if (currentState.cameraPosition && currentState.useInterpolation) {
          // Force refetch by clearing last interpolation time
          set({ lastInterpolationTime: 0 })
          currentState.fetchInterpolatedWeather(currentState.cameraPosition.lat, currentState.cameraPosition.lon)
        }
      }, WEATHER_REFRESH_INTERVAL)

      set({ refreshIntervalId: intervalId, useInterpolation: true, useNearestMetar: false })
      retryAfterHold(() => askForPlace(null))
    },

    stopAutoRefresh: () => {
      endRetry()
      stoppedRequest = latestRequest
      const state = get()
      if (state.refreshIntervalId) {
        clearInterval(state.refreshIntervalId)
        set({ refreshIntervalId: null })
      }
    },

    clearWeather: () => {
      nextRequest()
      heldFor = null
      groundHistory.release(null)
      const state = get()
      if (state.refreshIntervalId) {
        clearInterval(state.refreshIntervalId)
      }
      set({
        ...noWeather(),
        isLoading: false,
        error: null,
        cameraPosition: null,
        useNearestMetar: false,
        lastInterpolationPosition: null,
        lastInterpolationTime: 0,
        useInterpolation: false,
        refreshIntervalId: null,
      })
    },

    setUseInterpolation: (useInterpolation: boolean) => {
      const entering = useInterpolation && !get().useInterpolation
      if (entering) {
        set({ useInterpolation, useNearestMetar: false, lastInterpolationPosition: null })
        return
      }
      set({ useInterpolation, useNearestMetar: false })
    },

    holdGroundState: (heldGroundState: StationGroundState | null) => {
      set({ heldGroundState })
    },

    // Debug overrides - allow dev panel to set weather state directly
    setDebugOverriding: (isOverriding: boolean) => {
      set({ isDebugOverriding: isOverriding })
      // When clearing override, restore weather data from current METAR; without any weather, none stays
      if (!isOverriding) {
        const { currentMetar, interpolatedWeather } = get()
        if (currentMetar) {
          set({
            cloudLayers: toCloudLayers(currentMetar.clouds),
            precipitation: parsePrecipitationState(currentMetar),
            wind: currentMetar.wind,
          })
        } else if (!interpolatedWeather) {
          set({ lastFetchTime: 0, cloudLayers: [], precipitation: DEFAULT_PRECIPITATION, wind: DEFAULT_WIND })
        }
      }
    },

    setPrecipitation: (precipitation: PrecipitationState) => {
      set({ precipitation })
    },

    setWind: (wind: WindState) => {
      set({ wind })
    },

    setCloudLayers: (cloudLayers: CloudLayer[]) => {
      set({ cloudLayers })
    },
  }
})
