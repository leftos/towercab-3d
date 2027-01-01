// METAR weather service
// Answers weather by airport, by nearest station and for interpolation, from one cache of station reports

import { INTERPOLATION_RADIUS_NM, INTERPOLATION_STATION_COUNT, METAR_FALLBACK_MAX_AGE_MS } from '@/constants'
import { MetarBoxCache, type StationReport } from '@/services/metarBoxCache'
import type { Convective, DistancedMetar, Obscuration, Precipitation, PrecipitationState, WindState } from '@/types'
import { calculateDistanceNM } from '@/utils/geoMath'
import type { WeatherReport } from '@/utils/groundSnow'
import { toDistancedMetar } from '@/utils/metarReport'

/** How long a report asked for by id is given again without a request */
const STATION_MAX_AGE_MS = 60_000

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
  blowingSnow: PrecipitationState['blowingSnow'] // Snow the wind has lifted (DRSN or BLSN), or null for none
  wind: WindState // Parsed wind data
}

/** A place in decimal degrees */
export interface MetarPosition {
  lat: number
  lon: number
}

interface NearbyStation extends MetarPosition {
  metar: MetarData
  distanceNM: number
}

/** The stations within the radius of a place, nearest first */
function nearestFirst(stations: StationReport[], place: MetarPosition, radiusNM: number): NearbyStation[] {
  return stations
    .flatMap(({ metar, lat, lon }) => {
      if (lat === null || lon === null) return []
      return [{ metar, lat, lon, distanceNM: calculateDistanceNM(place.lat, place.lon, lat, lon) }]
    })
    .filter(({ distanceNM }) => distanceNM <= radiusNM)
    .sort((a, b) => a.distanceNM - b.distanceNM)
}

class MetarService {
  private readonly cache = new MetarBoxCache()

  /** When requests are made again after a rate limit, epoch ms; a time gone by when none are held off */
  get heldOffUntil(): number {
    return this.cache.heldOffUntil
  }

  /**
   * Fetch METAR for an airport
   *
   * @param position - Where the airport is: its report then comes with those of the stations around it, and is asked for
   *   by id only when it is not among them
   * @returns When the request fails, the last report known if it was asked for within the hour; null when there is none
   */
  async fetchMetar(icao: string, position?: MetarPosition): Promise<MetarData | null> {
    const normalizedIcao = icao.toUpperCase()

    try {
      const station =
        (position && (await this.stationInBox(normalizedIcao, position))) ?? (await this.stationById(normalizedIcao))
      if (!station) console.warn(`No METAR data available for ${normalizedIcao}`)
      return station?.metar ?? null
    } catch (error) {
      console.warn(`Failed to fetch METAR for ${normalizedIcao}:`, error)
      const known = this.cache.station(normalizedIcao)
      return known && Date.now() - known.askedAt <= METAR_FALLBACK_MAX_AGE_MS ? known.metar : null
    }
  }

  /**
   * Fetch one station's METARs and SPECIs of the last 24 hours, newest first as the API sends them; not cached
   *
   * @returns An empty list when the API has no data (an empty body)
   * @throws When the request fails or is held off after a rate limit, or the reply is not a list
   */
  async fetchHistory(icao: string): Promise<WeatherReport[]> {
    const entries = await this.cache.ask(`ids=${icao.toUpperCase()}&format=json&hours=24`)
    return entries.flatMap(({ obsTime, rawOb, temp }) =>
      rawOb && obsTime ? [{ obsTime: obsTime * 1000, rawOb, tempC: typeof temp === 'number' ? temp : null }] : [],
    )
  }

  /**
   * Fetch the METAR of the station nearest to given coordinates
   *
   * @param latitude Latitude in decimal degrees
   * @param longitude Longitude in decimal degrees
   * @param maxDistanceNM Maximum search radius in nautical miles (default: 100)
   * @returns Null when no station is within the radius, or the request fails and no held box has one
   */
  async fetchNearestMetar(latitude: number, longitude: number, maxDistanceNM: number = 100): Promise<MetarData | null> {
    const place = { lat: latitude, lon: longitude }
    let nearby: NearbyStation[]
    try {
      nearby = await this.stationsWithin(place, maxDistanceNM)
    } catch (error) {
      console.warn(`Failed to fetch nearest METAR:`, error)
      nearby = nearestFirst(this.cache.stationsHeldAt(latitude, longitude), place, maxDistanceNM)
    }
    return nearby[0]?.metar ?? null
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
    try {
      const nearby = await this.stationsWithin({ lat: latitude, lon: longitude }, maxDistanceNM)
      return nearby
        .slice(0, maxStations)
        .map(({ metar, lat, lon, distanceNM }) => toDistancedMetar(metar, lat, lon, distanceNM))
    } catch (error) {
      console.warn(`Failed to fetch nearest METARs:`, error)
      return []
    }
  }

  /**
   * Get cached METAR without fetching
   */
  getCachedMetar(icao: string): MetarData | null {
    return this.cache.station(icao.toUpperCase())?.metar ?? null
  }

  /**
   * Clear one station's report, or all reports and boxes
   */
  clearCache(icao?: string): void {
    this.cache.clear(icao?.toUpperCase())
  }

  private async stationInBox(icao: string, { lat, lon }: MetarPosition): Promise<StationReport | undefined> {
    const { stations } = await this.cache.stationsAround(lat, lon, INTERPOLATION_RADIUS_NM)
    return stations.find(({ metar }) => metar.icaoId.toUpperCase() === icao)
  }

  private async stationById(icao: string): Promise<StationReport | null> {
    const known = this.cache.station(icao)
    if (known && Date.now() - known.askedAt < STATION_MAX_AGE_MS) return known
    return await this.cache.askStation(icao)
  }

  private async stationsWithin(place: MetarPosition, radiusNM: number): Promise<NearbyStation[]> {
    let answer = await this.cache.stationsAround(place.lat, place.lon, radiusNM)
    // Which stations a full answer leaves out is not known: a smaller box may hold them all
    if (!answer.isComplete) {
      try {
        answer = await this.cache.stationsAround(place.lat, place.lon, radiusNM, radiusNM)
      } catch (error) {
        console.warn('Failed to fetch a smaller METAR box, going on with a full answer that may miss stations:', error)
      }
    }
    const nearby = nearestFirst(answer.stations, place, radiusNM)
    if (nearby.length === 0) {
      console.warn(`No METAR stations within ${radiusNM}nm of ${place.lat.toFixed(2)}, ${place.lon.toFixed(2)}`)
    }
    return nearby
  }
}

// Export singleton instance
export const metarService = new MetarService()
export default metarService
