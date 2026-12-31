// METAR weather service
// Handles fetching and parsing METAR data from Aviation Weather API

import { invoke } from '@tauri-apps/api/core'
import { INTERPOLATION_RADIUS_NM, INTERPOLATION_STATION_COUNT } from '@/constants'
import type { Convective, DistancedMetar, Obscuration, Precipitation, PrecipitationState, WindState } from '@/types'
import type { WeatherReport } from '@/utils/groundSnow'
import { toCloudLayers, visibilityToFogDensity } from '@/utils/metarDerived'
import {
  parseConvectiveClouds,
  parseObscuration,
  parsePresentWeather,
  parseSkyObscured,
  parseVisibilitySM,
  parseWind,
} from '@/utils/metarParser'
import { isTauri } from '@/utils/tauriApi'

const METAR_API_URL = 'https://aviationweather.gov/api/data/metar'

/**
 * Fetch a URL using Tauri backend (bypasses CORS) or CORS proxy in browser mode
 */
async function fetchUrl(url: string): Promise<string> {
  if (isTauri()) {
    // Use Tauri command (available in desktop mode)
    const response = await invoke<string>('fetch_url', { url })
    return response
  } else {
    // In browser mode, use the CORS proxy endpoint
    const proxyUrl = `/api/proxy?url=${encodeURIComponent(url)}`
    const response = await fetch(proxyUrl)
    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`)
    }
    return await response.text()
  }
}

export interface MetarCloudLayer {
  cover: string // SKC, FEW, SCT, BKN, OVC
  base: number // Altitude in feet AGL
  convective: Convective | null // CB (cumulonimbus) or TCU (towering cumulus) suffix, or null for none
}

export interface MetarData {
  icaoId: string
  visib: number // Visibility in statute miles
  skyObscured: boolean // Whether a vertical visibility group (VV) is present
  obscuration: Obscuration | null // Kind of obscuration the report gives, or null for none
  clouds: MetarCloudLayer[]
  fltCat: string // VFR, MVFR, IFR, LIFR
  obsTime: number // Observation timestamp (epoch ms)
  rawOb: string // Raw METAR string
  precipitation: Precipitation[] // Parsed precipitation types
  hasThunderstorm: boolean // Whether TS code is present
  wind: WindState // Parsed wind data
}

interface CachedMetar {
  data: MetarData
  fetchTime: number
}

interface NearestMetarCache {
  data: MetarData
  fetchTime: number
  lat: number
  lon: number
}

// Haversine distance calculation (duplicated from interpolation.ts for service isolation)
function haversineDistanceNM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 3440.065 // Earth radius in nautical miles
  const dLat = ((lat2 - lat1) * Math.PI) / 180
  const dLon = ((lon2 - lon1) * Math.PI) / 180
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return R * c
}

class MetarService {
  private cache: Map<string, CachedMetar> = new Map()
  private nearestCache: NearestMetarCache | null = null
  private nearestCacheGridSize = 0.1 // ~6nm grid for position caching
  private minFetchInterval = 60000 // 60 seconds minimum between fetches per ICAO
  private nearestFetchInterval = 60000 // 60 seconds minimum for nearest queries

  /**
   * Fetch METAR for an airport
   * Returns null if no data available or on error
   */
  async fetchMetar(icao: string): Promise<MetarData | null> {
    const normalizedIcao = icao.toUpperCase()
    const now = Date.now()

    // Check cache first
    const cached = this.cache.get(normalizedIcao)
    if (cached && now - cached.fetchTime < this.minFetchInterval) {
      return cached.data
    }

    try {
      const url = `${METAR_API_URL}?ids=${normalizedIcao}&format=json`
      const responseText = await fetchUrl(url)
      const data = JSON.parse(responseText)

      // API returns an array, take the first (most recent) observation
      if (!Array.isArray(data) || data.length === 0) {
        console.warn(`No METAR data available for ${normalizedIcao}`)
        return null
      }

      const raw = data[0]
      const rawOb = raw.rawOb || ''

      // Parse precipitation, wind and sky obscuration from raw METAR
      const { precipitation, hasThunderstorm } = parsePresentWeather(rawOb)
      const wind = parseWind(rawOb)
      const skyObscured = parseSkyObscured(rawOb)
      const obscuration = parseObscuration(rawOb)

      // Parse the response into our format
      const metar: MetarData = {
        icaoId: raw.icaoId || normalizedIcao,
        visib: parseVisibilitySM(raw.visib),
        skyObscured,
        obscuration,
        clouds: this.parseClouds(raw.clouds, rawOb),
        fltCat: raw.fltCat || 'VFR',
        obsTime: raw.obsTime ? new Date(raw.obsTime * 1000).getTime() : now,
        rawOb,
        precipitation,
        hasThunderstorm,
        wind,
      }

      // Cache the result
      this.cache.set(normalizedIcao, { data: metar, fetchTime: now })

      return metar
    } catch (error) {
      console.warn(`Failed to fetch METAR for ${normalizedIcao}:`, error)
      return cached?.data ?? null
    }
  }

  /**
   * Fetch one station's METARs and SPECIs of the last 24 hours, newest first as the API sends them; not cached
   *
   * @returns An empty list when the API has no data (an empty body)
   * @throws When the request fails or the reply is not a list
   */
  async fetchHistory(icao: string): Promise<WeatherReport[]> {
    const responseText = await fetchUrl(`${METAR_API_URL}?ids=${icao.toUpperCase()}&format=json&hours=24`)
    if (!responseText.trim()) return []

    const data: unknown = JSON.parse(responseText)
    if (!Array.isArray(data)) {
      throw new Error(`METAR history for ${icao} is not a list of reports`)
    }
    return data
      .filter((raw) => raw.rawOb && raw.obsTime)
      .map((raw) => ({
        obsTime: raw.obsTime * 1000,
        rawOb: raw.rawOb,
        tempC: typeof raw.temp === 'number' ? raw.temp : null,
      }))
  }

  /**
   * Fetch the nearest METAR to given coordinates
   * Uses Aviation Weather API's distance query feature
   * Returns the closest station's METAR within maxDistanceNM
   *
   * @param latitude Latitude in decimal degrees
   * @param longitude Longitude in decimal degrees
   * @param maxDistanceNM Maximum search radius in nautical miles (default: 100)
   */
  async fetchNearestMetar(latitude: number, longitude: number, maxDistanceNM: number = 100): Promise<MetarData | null> {
    const now = Date.now()

    // Round position to grid for cache lookup (~6nm grid)
    const roundedLat = Math.round(latitude / this.nearestCacheGridSize) * this.nearestCacheGridSize
    const roundedLon = Math.round(longitude / this.nearestCacheGridSize) * this.nearestCacheGridSize

    // Check cache - use cached result if within grid cell and not expired
    if (this.nearestCache) {
      const cachedLat = Math.round(this.nearestCache.lat / this.nearestCacheGridSize) * this.nearestCacheGridSize
      const cachedLon = Math.round(this.nearestCache.lon / this.nearestCacheGridSize) * this.nearestCacheGridSize

      if (
        cachedLat === roundedLat &&
        cachedLon === roundedLon &&
        now - this.nearestCache.fetchTime < this.nearestFetchInterval
      ) {
        return this.nearestCache.data
      }
    }

    try {
      // Aviation Weather API uses bbox parameter for geographic queries
      // bbox format: lat0,lon0,lat1,lon1 (SW corner to NE corner)
      // Calculate bounding box from center point and radius
      // 1 degree latitude ≈ 60 nautical miles
      // 1 degree longitude ≈ 60 * cos(latitude) nautical miles
      const latOffset = maxDistanceNM / 60
      const lonOffset = maxDistanceNM / (60 * Math.cos((latitude * Math.PI) / 180))

      const lat0 = (latitude - latOffset).toFixed(4)
      const lon0 = (longitude - lonOffset).toFixed(4)
      const lat1 = (latitude + latOffset).toFixed(4)
      const lon1 = (longitude + lonOffset).toFixed(4)

      const url = `${METAR_API_URL}?bbox=${lat0},${lon0},${lat1},${lon1}&format=json`
      const responseText = await fetchUrl(url)
      const data = JSON.parse(responseText)

      if (!Array.isArray(data) || data.length === 0) {
        console.warn(`No METAR stations within ${maxDistanceNM}nm of ${latitude.toFixed(2)}, ${longitude.toFixed(2)}`)
        return null
      }

      // Find the nearest station by calculating distance to each
      let nearestStation = data[0]
      let nearestDistance = Infinity

      for (const station of data) {
        if (typeof station.lat === 'number' && typeof station.lon === 'number') {
          const distance = haversineDistanceNM(latitude, longitude, station.lat, station.lon)
          if (distance < nearestDistance) {
            nearestDistance = distance
            nearestStation = station
          }
        }
      }

      const rawOb = nearestStation.rawOb || ''

      // Parse precipitation, wind and sky obscuration from raw METAR
      const { precipitation, hasThunderstorm } = parsePresentWeather(rawOb)
      const wind = parseWind(rawOb)
      const skyObscured = parseSkyObscured(rawOb)
      const obscuration = parseObscuration(rawOb)

      // Parse the response into our format
      const metar: MetarData = {
        icaoId: nearestStation.icaoId || 'UNKNOWN',
        visib: parseVisibilitySM(nearestStation.visib),
        skyObscured,
        obscuration,
        clouds: this.parseClouds(nearestStation.clouds, rawOb),
        fltCat: nearestStation.fltCat || 'VFR',
        obsTime: nearestStation.obsTime ? new Date(nearestStation.obsTime * 1000).getTime() : now,
        rawOb,
        precipitation,
        hasThunderstorm,
        wind,
      }

      // Cache the result with position
      this.nearestCache = {
        data: metar,
        fetchTime: now,
        lat: latitude,
        lon: longitude,
      }

      // Also cache by ICAO for future direct lookups
      this.cache.set(metar.icaoId, { data: metar, fetchTime: now })

      return metar
    } catch (error) {
      console.warn(`Failed to fetch nearest METAR:`, error)
      return this.nearestCache?.data ?? null
    }
  }

  /**
   * Fetch multiple nearest METARs for weather interpolation
   *
   * Returns up to maxStations METARs sorted by distance from the given coordinates.
   * Each result includes pre-computed fog density and cloud layers for interpolation.
   *
   * @param latitude Latitude in decimal degrees
   * @param longitude Longitude in decimal degrees
   * @param maxDistanceNM Maximum search radius in nautical miles (default: 100)
   * @param maxStations Maximum number of stations to return (default: 3)
   */
  async fetchNearestMetars(
    latitude: number,
    longitude: number,
    maxDistanceNM: number = INTERPOLATION_RADIUS_NM,
    maxStations: number = INTERPOLATION_STATION_COUNT,
  ): Promise<DistancedMetar[]> {
    const now = Date.now()

    try {
      // Calculate bounding box
      // 1 degree latitude ≈ 60 nautical miles
      // 1 degree longitude ≈ 60 * cos(latitude) nautical miles
      const latOffset = maxDistanceNM / 60
      const lonOffset = maxDistanceNM / (60 * Math.cos((latitude * Math.PI) / 180))

      const lat0 = (latitude - latOffset).toFixed(4)
      const lon0 = (longitude - lonOffset).toFixed(4)
      const lat1 = (latitude + latOffset).toFixed(4)
      const lon1 = (longitude + lonOffset).toFixed(4)

      const url = `${METAR_API_URL}?bbox=${lat0},${lon0},${lat1},${lon1}&format=json`
      const responseText = await fetchUrl(url)
      const data = JSON.parse(responseText)

      if (!Array.isArray(data) || data.length === 0) {
        console.warn(`No METAR stations within ${maxDistanceNM}nm of ${latitude.toFixed(2)}, ${longitude.toFixed(2)}`)
        return []
      }

      // Process all stations and calculate distances
      const stationsWithDistance: Array<{
        station: (typeof data)[0]
        distance: number
      }> = []

      for (const station of data) {
        if (typeof station.lat === 'number' && typeof station.lon === 'number') {
          const distance = haversineDistanceNM(latitude, longitude, station.lat, station.lon)
          if (distance <= maxDistanceNM) {
            stationsWithDistance.push({ station, distance })
          }
        }
      }

      // Sort by distance and take top N
      stationsWithDistance.sort((a, b) => a.distance - b.distance)
      const topStations = stationsWithDistance.slice(0, maxStations)

      // Convert to DistancedMetar format
      const results: DistancedMetar[] = topStations.map(({ station, distance }) => {
        const rawOb = station.rawOb || ''
        const { precipitation, hasThunderstorm } = parsePresentWeather(rawOb)
        const wind = parseWind(rawOb)
        const visibility = parseVisibilitySM(station.visib)
        const skyObscured = parseSkyObscured(rawOb)
        const obscuration = parseObscuration(rawOb)
        const metarClouds = this.parseClouds(station.clouds, rawOb)

        // Build MetarData for caching
        const metar: MetarData = {
          icaoId: station.icaoId || 'UNKNOWN',
          visib: visibility,
          skyObscured,
          obscuration,
          clouds: metarClouds,
          fltCat: station.fltCat || 'VFR',
          obsTime: station.obsTime ? new Date(station.obsTime * 1000).getTime() : now,
          rawOb,
          precipitation,
          hasThunderstorm,
          wind,
        }

        // Cache by ICAO for future direct lookups
        this.cache.set(metar.icaoId, { data: metar, fetchTime: now })

        // Build precipitation state
        const precipitationState: PrecipitationState = {
          active: precipitation.length > 0,
          types: precipitation,
          hasThunderstorm,
        }

        return {
          icao: metar.icaoId,
          lat: station.lat,
          lon: station.lon,
          distanceNM: distance,
          visibility,
          skyObscured,
          obscuration,
          fogDensity: visibilityToFogDensity(visibility),
          cloudLayers: toCloudLayers(metarClouds),
          precipitation: precipitationState,
          wind,
          rawMetar: rawOb,
          obsTime: metar.obsTime,
        }
      })

      return results
    } catch (error) {
      console.warn(`Failed to fetch nearest METARs:`, error)
      return []
    }
  }

  /**
   * Parse cloud layers array, carrying each layer's convective suffix from the raw report
   */
  private parseClouds(clouds: unknown, rawOb: string): MetarCloudLayer[] {
    if (!Array.isArray(clouds)) return []

    const convective = parseConvectiveClouds(rawOb)
    const used = new Set<number>()

    return clouds
      .filter(
        (c): c is { cover: string; base: number } =>
          typeof c === 'object' && c !== null && typeof c.cover === 'string' && typeof c.base === 'number',
      )
      .map((c) => {
        const cover = c.cover.toUpperCase()
        const index = convective.findIndex((g, i) => !used.has(i) && g.cover === cover && g.base === c.base)
        if (index !== -1) used.add(index)
        const match = index === -1 ? null : convective[index]
        return {
          cover,
          base: c.base,
          convective: match?.convective ?? null,
        }
      })
  }

  /**
   * Get cached METAR without fetching
   */
  getCachedMetar(icao: string): MetarData | null {
    const cached = this.cache.get(icao.toUpperCase())
    return cached?.data ?? null
  }

  /**
   * Clear cache for an airport
   */
  clearCache(icao?: string): void {
    if (icao) {
      this.cache.delete(icao.toUpperCase())
    } else {
      this.cache.clear()
    }
  }
}

// Export singleton instance
export const metarService = new MetarService()
export default metarService
