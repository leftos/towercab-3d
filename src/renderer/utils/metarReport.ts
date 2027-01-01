/** Reads the station reports of the Aviation Weather API */

import type { MetarCloudLayer, MetarData } from '@/services/MetarService'
import type { DistancedMetar } from '@/types'
import { toCloudLayers, visibilityToFogDensity } from '@/utils/metarDerived'
import {
  parseConvectiveClouds,
  parseObscuration,
  parsePresentWeather,
  parseSkyObscured,
  parseVisibilitySM,
  parseWind,
} from '@/utils/metarParser'

/** The fields read of one entry of the API's answer */
export interface RawReport {
  icaoId?: string
  lat?: number
  lon?: number
  visib?: unknown
  clouds?: unknown
  fltCat?: string
  /** Epoch seconds */
  obsTime?: number
  /** Degrees Celsius */
  temp?: number
  rawOb?: string
}

/**
 * Read one entry of the API's answer
 *
 * @param fallbackIcao - The station of an entry that names none
 * @param now - The observation time of an entry that gives none, epoch ms
 */
export function readReport(raw: RawReport, fallbackIcao: string, now: number): MetarData {
  const rawOb = raw.rawOb || ''
  const { precipitation, hasThunderstorm, blowingSnow } = parsePresentWeather(rawOb)
  return {
    icaoId: raw.icaoId || fallbackIcao,
    visib: parseVisibilitySM(raw.visib),
    skyObscured: parseSkyObscured(rawOb),
    obscuration: parseObscuration(rawOb),
    clouds: parseClouds(raw.clouds, rawOb),
    fltCat: raw.fltCat || 'VFR',
    obsTime: raw.obsTime ? raw.obsTime * 1000 : now,
    rawOb,
    precipitation,
    hasThunderstorm,
    blowingSnow,
    wind: parseWind(rawOb),
  }
}

/** A station's report with its place and distance, and the fog density and cloud layers that interpolation reads */
export function toDistancedMetar(metar: MetarData, lat: number, lon: number, distanceNM: number): DistancedMetar {
  return {
    icao: metar.icaoId,
    lat,
    lon,
    distanceNM,
    visibility: metar.visib,
    skyObscured: metar.skyObscured,
    obscuration: metar.obscuration,
    fogDensity: visibilityToFogDensity(metar.visib),
    cloudLayers: toCloudLayers(metar.clouds),
    precipitation: {
      active: metar.precipitation.length > 0,
      types: metar.precipitation,
      hasThunderstorm: metar.hasThunderstorm,
      blowingSnow: metar.blowingSnow,
    },
    wind: metar.wind,
    rawMetar: metar.rawOb,
    obsTime: metar.obsTime,
  }
}

/**
 * Parse cloud layers array, carrying each layer's convective suffix from the raw report
 */
function parseClouds(clouds: unknown, rawOb: string): MetarCloudLayer[] {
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
