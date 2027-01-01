/**
 * Weather interpolation utilities
 *
 * Implements inverse distance weighting (IDW) for blending weather data
 * from multiple METAR stations based on distance from camera position.
 */

import {
  CLOUD_ALTITUDE_BAND_FEET,
  CLOUD_CEILING_COVERAGE_THRESHOLD,
  INTERPOLATION_DISTANCE_POWER,
  INTERPOLATION_MIN_WEIGHT,
} from '@/constants'
import type {
  CloudLayer,
  Convective,
  DistancedMetar,
  InterpolatedWeather,
  InterpolationSource,
  Obscuration,
  PrecipitationState,
  WindState,
} from '@/types'

const DEG_TO_RAD = Math.PI / 180
const RAD_TO_DEG = 180 / Math.PI

/**
 * Calculate inverse distance weighting weights
 *
 * Uses the formula: weight_i = (1/d_i^p) / sum(1/d_j^p)
 * where d is distance and p is the power parameter.
 *
 * @param distances Array of distances in nautical miles
 * @param power Exponent for distance (default: 2 = inverse square)
 * @returns Normalized weights that sum to 1
 */
export function calculateIDWWeights(distances: number[], power: number = INTERPOLATION_DISTANCE_POWER): number[] {
  if (distances.length === 0) return []
  if (distances.length === 1) return [1]

  // Handle zero distance (camera exactly at station)
  const zeroIndex = distances.indexOf(0)
  if (zeroIndex !== -1) {
    return distances.map((_, i) => (i === zeroIndex ? 1 : 0))
  }

  // Calculate raw weights: 1/d^p
  const rawWeights = distances.map((d) => 1 / d ** power)
  const totalWeight = rawWeights.reduce((sum, w) => sum + w, 0)

  // Normalize to sum to 1
  return rawWeights.map((w) => w / totalWeight)
}

/**
 * Interpolate weather from multiple METAR stations
 *
 * Uses inverse distance weighting for all numeric values:
 * - Visibility: weighted average
 * - Sky obscured: from the nearest station
 * - Fog density: weighted average
 * - Cloud layers: grouped by altitude band, coverage averaged, CB and TCU as a layer of their own
 * - Wind: vector average for direction, scalar average for speed
 * - Precipitation: from nearest station with active precipitation
 *
 * @param metars Array of METAR data with distances
 * @param options Optional configuration
 * @returns Interpolated weather values
 */
export function interpolateWeather(
  metars: DistancedMetar[],
  options?: {
    power?: number
    minWeight?: number
  },
): InterpolatedWeather | null {
  if (metars.length === 0) return null

  const power = options?.power ?? INTERPOLATION_DISTANCE_POWER
  const minWeight = options?.minWeight ?? INTERPOLATION_MIN_WEIGHT

  // Calculate weights
  const distances = metars.map((m) => m.distanceNM)
  const weights = calculateIDWWeights(distances, power)

  // Filter out stations with negligible weight
  const significantStations = metars.filter((_, i) => weights[i] >= minWeight)
  const significantWeights = weights.filter((w) => w >= minWeight)

  // Re-normalize filtered weights
  const weightSum = significantWeights.reduce((sum, w) => sum + w, 0)
  const normalizedWeights = significantWeights.map((w) => w / weightSum)

  // Build source station info
  const sourceStations: InterpolationSource[] = significantStations.map((m, i) => ({
    icao: m.icao,
    distanceNM: m.distanceNM,
    weight: normalizedWeights[i],
  }))

  // Interpolate visibility (weighted average)
  const visibility = significantStations.reduce((sum, m, i) => sum + m.visibility * normalizedWeights[i], 0)

  // Select sky obscured and obscuration (from nearest station)
  const skyObscured = selectSkyObscured(significantStations)
  const obscuration = selectObscuration(significantStations)

  // Interpolate fog density (weighted average)
  const fogDensity = significantStations.reduce((sum, m, i) => sum + m.fogDensity * normalizedWeights[i], 0)

  // Interpolate cloud layers
  const cloudLayers = interpolateCloudLayers(significantStations, normalizedWeights)

  // Select precipitation (from nearest station with active precip) and blowing snow (from nearest station)
  const precipitation = {
    ...selectPrecipitation(significantStations),
    blowingSnow: selectBlowingSnow(significantStations),
  }

  // Interpolate wind (vector average for direction)
  const wind = interpolateWind(significantStations, normalizedWeights)

  return {
    visibility,
    skyObscured,
    obscuration,
    fogDensity,
    cloudLayers,
    precipitation,
    wind,
    sourceStations,
    calculatedAt: Date.now(),
  }
}

/** A station's layer, the station's index and its weight */
interface StationLayer {
  layer: CloudLayer
  station: number
  weight: number
}

/** Rounding that the weights of stations that hold just half may fall short by */
const WEIGHT_ROUNDING = 1e-9

/** The weight of the stations that report any of these layers, each counted once */
function stationWeight(layers: readonly StationLayer[]): number {
  const weights = new Map(layers.map(({ station, weight }) => [station, weight]))
  return [...weights.values()].reduce((sum, weight) => sum + weight, 0)
}

/** CB when the stations reporting CB hold at least half the band's weight, else TCU when those of either do, else none */
function bandConvective(layers: readonly StationLayer[]): Convective | null {
  const half = stationWeight(layers) / 2 - WEIGHT_ROUNDING
  if (stationWeight(layers.filter(({ layer }) => layer.convective === 'CB')) >= half) return 'CB'
  if (stationWeight(layers.filter(({ layer }) => layer.convective !== null)) >= half) return 'TCU'
  return null
}

/** The average of a value over layers by the weight of their stations, exact where all hold the same value */
function weightedMean(layers: readonly StationLayer[], value: (layer: CloudLayer) => number): number {
  const weightSum = layers.reduce((sum, { weight }) => sum + weight, 0)
  const first = value(layers[0].layer)
  return first + layers.reduce((sum, { layer, weight }) => sum + (value(layer) - first) * weight, 0) / weightSum
}

/** The METAR cover code nearest under a coverage */
function coverType(coverage: number): string {
  if (coverage >= 0.875) return 'OVC'
  if (coverage >= CLOUD_CEILING_COVERAGE_THRESHOLD) return 'BKN'
  return coverage >= 0.375 ? 'SCT' : 'FEW'
}

/** One layer of the weighted average altitude and coverage of these */
function averagedLayer(layers: readonly StationLayer[], convective: Convective | null): CloudLayer {
  const altitude = weightedMean(layers, (layer) => layer.altitude)
  const coverage = weightedMean(layers, (layer) => layer.coverage)
  return { altitude, coverage: Math.min(1, Math.max(0, coverage)), type: coverType(coverage), convective }
}

/**
 * The layers one altitude band is drawn as. Where the band is CB or TCU, the storms and the other layers are a
 * layer each, the storms first. Where it is neither, it is one layer, and the storm of a station that also reports
 * another layer in the band is left out of it.
 */
function bandLayers(layers: readonly StationLayer[]): CloudLayer[] {
  const verdict = bandConvective(layers)
  const plain = layers.filter(({ layer }) => layer.convective === null)
  if (verdict === null) {
    const plainStations = new Set(plain.map(({ station }) => station))
    const counted = layers.filter(({ layer, station }) => layer.convective === null || !plainStations.has(station))
    return [averagedLayer(counted, null)]
  }
  const storms = averagedLayer(
    layers.filter(({ layer }) => layer.convective !== null),
    verdict,
  )
  return plain.length === 0 ? [storms] : [storms, averagedLayer(plain, null)]
}

/** The layers of all stations by altitude band, so that slightly different altitudes count as one */
function bandsByAltitude(metars: DistancedMetar[], weights: number[]): StationLayer[][] {
  const bandSizeMeters = CLOUD_ALTITUDE_BAND_FEET * 0.3048
  const bands = new Map<number, StationLayer[]>()
  metars.forEach((m, station) => {
    m.cloudLayers.forEach((layer) => {
      const bandKey = Math.round(layer.altitude / bandSizeMeters) * bandSizeMeters
      const band = bands.get(bandKey) ?? []
      bands.set(bandKey, [...band, { layer, station, weight: weights[station] }])
    })
  })
  return [...bands.values()]
}

/** Interpolate cloud layers from multiple stations, lowest first (`bandLayers`) */
function interpolateCloudLayers(metars: DistancedMetar[], weights: number[]): CloudLayer[] {
  return bandsByAltitude(metars, weights)
    .flatMap(bandLayers)
    .sort((a, b) => a.altitude - b.altitude)
}

/**
 * Select precipitation from nearest station with active precipitation
 *
 * Precipitation types don't interpolate well (you can't have "half rain"),
 * so we use the precipitation from the nearest station that has any.
 */
function selectPrecipitation(metars: DistancedMetar[]): PrecipitationState {
  // Find nearest station with active precipitation
  const withPrecip = metars.filter((m) => m.precipitation.active)

  if (withPrecip.length > 0) {
    // Already sorted by distance
    return withPrecip[0].precipitation
  }

  // Check for thunderstorm even without precipitation
  const withThunderstorm = metars.find((m) => m.precipitation.hasThunderstorm)
  if (withThunderstorm) {
    return withThunderstorm.precipitation
  }

  // No precipitation at any station
  return {
    active: false,
    types: [],
    hasThunderstorm: false,
    blowingSnow: null,
  }
}

/** The station nearest the camera among those with significant weight */
function nearestStation(metars: DistancedMetar[]): DistancedMetar | undefined {
  let nearest: DistancedMetar | undefined
  for (const metar of metars) {
    if (!nearest || metar.distanceNM < nearest.distanceNM) nearest = metar
  }
  return nearest
}

/**
 * Whether the nearest station reports an obscured sky.
 */
function selectSkyObscured(metars: DistancedMetar[]): boolean {
  return nearestStation(metars)?.skyObscured ?? false
}

/**
 * The obscuration the nearest station reports, or null when none does.
 */
function selectObscuration(metars: DistancedMetar[]): Obscuration | null {
  return nearestStation(metars)?.obscuration ?? null
}

/**
 * The blowing snow the nearest station reports, or null when it reports none.
 */
function selectBlowingSnow(metars: DistancedMetar[]): PrecipitationState['blowingSnow'] {
  return nearestStation(metars)?.precipitation.blowingSnow ?? null
}

/**
 * Interpolate wind direction and speed
 *
 * Uses vector averaging for direction to properly handle wrap-around
 * (e.g., 350° and 10° should average to 0°, not 180°).
 *
 * Speed and gust are simple weighted averages. A calm station has no direction:
 * it counts in the speed, but not in the direction average and not in whether
 * the blend is variable. The blend is variable when at least one station has
 * wind and every station with wind is variable.
 */
function interpolateWind(metars: DistancedMetar[], weights: number[]): WindState {
  if (metars.length === 0) {
    return { direction: 0, speed: 0, gustSpeed: null, isVariable: false }
  }

  const withWind = metars.filter((m) => m.wind.speed > 0)
  const variable = withWind.length > 0 && withWind.every((m) => m.wind.isVariable)

  // Vector average for direction
  // Convert to unit vectors, weight, sum, convert back
  let xSum = 0
  let ySum = 0

  metars.forEach((m, i) => {
    // Skip calm and variable winds in direction calculation
    if (m.wind.speed > 0 && !m.wind.isVariable) {
      const rad = m.wind.direction * DEG_TO_RAD
      xSum += weights[i] * Math.sin(rad)
      ySum += weights[i] * Math.cos(rad)
    }
  })

  // If every station with wind is variable, use the nearest such station's reported direction
  let direction: number
  if (variable) {
    direction = withWind[0].wind.direction
  } else {
    direction = Math.atan2(xSum, ySum) * RAD_TO_DEG
    if (direction < 0) direction += 360
  }

  // Weighted average for speed
  const speed = metars.reduce((sum, m, i) => sum + m.wind.speed * weights[i], 0)

  // Weighted average for gust (only from stations with gusts)
  // Preserve original indices while filtering for cleaner weight lookup
  const gustData = metars
    .map((m, i) => ({ station: m, weight: weights[i] }))
    .filter((d) => d.station.wind.gustSpeed !== null)

  let gustSpeed: number | null = null
  if (gustData.length > 0) {
    const gustWeightSum = gustData.reduce((sum, d) => sum + d.weight, 0)
    gustSpeed = gustData.reduce((sum, d) => sum + (d.station.wind.gustSpeed ?? 0) * d.weight, 0) / gustWeightSum
  }

  return {
    direction: Math.round(direction),
    speed: Math.round(speed),
    gustSpeed: gustSpeed !== null ? Math.round(gustSpeed) : null,
    isVariable: variable,
  }
}
