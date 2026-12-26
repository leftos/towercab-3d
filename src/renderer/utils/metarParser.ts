// Pure parsing of a METAR or SPECI report: present weather and wind from the raw text, visibility from the API's field

import { WEATHER_STAGE_NO_FOG_VISIBILITY_SM } from '@/constants'
import type {
  Convective,
  Obscuration,
  Precipitation,
  PrecipitationIntensity,
  PrecipitationType,
  WindState,
} from '@/types'

/** What the report says is happening at the station now */
interface PresentWeather {
  precipitation: Precipitation[]
  hasThunderstorm: boolean
}

/** Mapping of METAR precipitation codes to precipitation types */
const METAR_PRECIP_CODES: Record<string, PrecipitationType> = {
  RA: 'rain',
  SN: 'snow',
  DZ: 'drizzle',
  GR: 'hail',
  GS: 'hail',
  PL: 'ice',
  SG: 'snow',
  IC: 'snow',
  UP: 'unknown',
}

/**
 * One whole weather token: recent, or a sign and vicinity; descriptors; then precipitation codes with an optional
 * mist or fog after them, or one other phenomenon
 */
const WEATHER_TOKEN =
  /^(?:(RE)|([-+])?(VC)?)((?:MI|BC|PR|DR|BL|SH|TS|FZ)*)(?:((?:DZ|RA|SN|SG|IC|PL|GR|GS|UP)+)(BR|FG)?|(BR|FG|FU|VA|DU|SA|HZ|PY|PO|SQ|FC|SS|DS))?$/

/** The obscuration a weather token's phenomenon code reports */
const OBSCURATION_BY_CODE: Readonly<Record<string, Obscuration>> = {
  FG: 'fog',
  BR: 'mist',
  HZ: 'haze',
  DU: 'haze',
  SA: 'haze',
  SS: 'haze',
  DS: 'haze',
  FU: 'smoke',
  VA: 'smoke',
}

/** Order in which a report naming several kinds of obscuration picks one */
const OBSCURATION_PRIORITY: readonly Obscuration[] = ['smoke', 'haze', 'fog', 'mist']

/** One whole wind token: direction, speed, optional gust, unit */
const WIND_TOKEN = /^(VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/

/** The first of these ends the observation: remarks or a forecast follow */
const BODY_END = /^(?:RMK|TEMPO|BECMG|NOSIG)$/

/** One whole vertical visibility group: "VV002" or "VV///" when the height is not known */
const SKY_OBSCURED_TOKEN = /^VV(?:\d{3}|\/\/\/)$/

/** One whole cloud group with a convective suffix: "FEW020CB" or "SCT045TCU" */
const CONVECTIVE_CLOUD_TOKEN = /^(FEW|SCT|BKN|OVC)(\d{3})(CB|TCU)$/

const MPS_TO_KNOTS = 1.94384

/** A cloud group the raw report gives a convective suffix */
export interface ConvectiveCloud {
  /** Cover code the group reports (FEW, SCT, BKN or OVC) */
  cover: string
  /** Cloud base in feet above ground level */
  base: number
  /** Convective suffix the group carries */
  convective: Convective
}

/**
 * The tokens of the observation itself: after the station identifier, before any remarks or forecast.
 * The identifier is dropped by its position, since its letters can spell a weather group.
 */
function bodyTokens(rawOb: string): string[] {
  const tokens = rawOb.replace(/=\s*$/, '').split(/\s+/).filter(Boolean)

  let start = 0
  if (tokens[start] === 'METAR' || tokens[start] === 'SPECI') start++
  if (tokens[start] === 'COR') start++

  const body = tokens.slice(start + 1)
  const end = body.findIndex((token) => BODY_END.test(token))
  return end === -1 ? body : body.slice(0, end)
}

function intensityOf(sign: string): PrecipitationIntensity {
  if (sign === '-') return 'light'
  return sign === '+' ? 'heavy' : 'moderate'
}

/** One precipitation for each two-letter code in a run such as "RASN" */
function precipitationOf(sign: string, codes: string): Precipitation[] {
  const pairs = codes.match(/../g) ?? []
  return pairs.map((code) => ({
    type: METAR_PRECIP_CODES[code],
    intensity: intensityOf(sign),
    code: `${sign}${code}`,
  }))
}

/** Read one token; anything but a whole weather group gives nothing */
function parseWeatherToken(token: string): PresentWeather {
  const match = WEATHER_TOKEN.exec(token)
  if (!match || match[1]) return { precipitation: [], hasThunderstorm: false }

  const [, , sign = '', vicinity, descriptors, codes = ''] = match
  const isFalling = !vicinity && !/BL|DR/.test(descriptors)
  return {
    precipitation: isFalling ? precipitationOf(sign, codes) : [],
    hasThunderstorm: descriptors.includes('TS'),
  }
}

/**
 * Parse the precipitation and thunderstorm a raw METAR reports for the station now
 *
 * Reads whole weather groups in the observation, such as "-RA", "RASN", "TSFZRA" or "-RABR". Each precipitation's `code` is
 * the sign and the two letters ("-RA"); shower and freezing qualifiers are read but not kept.
 *
 * Refuses the station identifier, remarks, trend forecasts and recent weather ("RERA"). Weather in the vicinity gives
 * no precipitation, but "VCTS" sets the thunderstorm flag. Blowing and drifting snow give none: it is not falling.
 *
 * @param rawOb Raw METAR string
 */
export function parsePresentWeather(rawOb: string): PresentWeather {
  const groups = bodyTokens(rawOb).map(parseWeatherToken)
  return {
    precipitation: groups.flatMap((group) => group.precipitation),
    hasThunderstorm: groups.some((group) => group.hasThunderstorm),
  }
}

/**
 * Whether a raw METAR reports an obscured sky for the station now
 *
 * Reads a vertical visibility group in the observation: "VV002", or "VV///" when
 * the height is not known. The height is not kept.
 *
 * Refuses the station identifier, remarks and trend forecasts.
 *
 * @param rawOb Raw METAR string
 */
export function parseSkyObscured(rawOb: string): boolean {
  return bodyTokens(rawOb).some((token) => SKY_OBSCURED_TOKEN.test(token))
}

/** The convective cloud group one token reports, or null for anything else */
function convectiveCloudOfToken(token: string): ConvectiveCloud | null {
  const match = CONVECTIVE_CLOUD_TOKEN.exec(token)
  if (!match) return null
  const [, cover, height, suffix] = match
  return { cover, base: Number(height) * 100, convective: suffix as Convective }
}

/**
 * Parse the cloud groups a raw METAR gives a convective suffix (CB or TCU), in report order
 *
 * Reads whole cloud groups in the observation such as "FEW020CB" or "SCT045TCU". The base is in feet above
 * ground level. A group with no height ("FEW///TCU", "//////CB") gives nothing.
 *
 * Refuses the station identifier, remarks and trend forecasts.
 *
 * @param rawOb Raw METAR string
 */
export function parseConvectiveClouds(rawOb: string): ConvectiveCloud[] {
  return bodyTokens(rawOb)
    .map(convectiveCloudOfToken)
    .filter((group): group is ConvectiveCloud => group !== null)
}

/** The kind of obscuration one weather token reports, ignoring recent weather, vicinity and drifting */
function obscurationOfToken(token: string): Obscuration | null {
  const match = WEATHER_TOKEN.exec(token)
  if (!match) return null
  const [, recent, , vicinity, descriptors = '', , afterPrecipitation, phenomenon] = match
  if (recent || vicinity || descriptors.includes('DR')) return null
  const code = afterPrecipitation ?? phenomenon
  return code ? (OBSCURATION_BY_CODE[code] ?? null) : null
}

/**
 * Parse the kind of obscuration a raw METAR reports for the station now
 *
 * Reads the phenomenon groups FG (fog), BR (mist), HZ, DU, SA, SS and DS (haze), and FU and VA (smoke),
 * including a mist or fog after precipitation ("-RABR", "+SNFG"). Descriptors before a code do not change
 * its kind (MIFG and FZFG are fog, BLDU is haze). Recent weather ("REFG"), weather in the vicinity
 * ("VCFG"), drifting ("DRSA") and PO, SQ, FC and PY are not obscuration here. With several, smoke wins
 * over haze, haze over fog, and fog over mist.
 *
 * Refuses the station identifier, remarks and trend forecasts.
 *
 * @param rawOb Raw METAR string
 */
export function parseObscuration(rawOb: string): Obscuration | null {
  const kinds = new Set(bodyTokens(rawOb).map(obscurationOfToken))
  return OBSCURATION_PRIORITY.find((kind) => kinds.has(kind)) ?? null
}

/**
 * Parse the wind a raw METAR reports for the station now, in knots
 *
 * Reads a whole wind group in the observation: "28009KT", "28009G15KT", "VRB05KT" (direction 0, variable) or
 * "25005MPS" (converted to knots).
 *
 * Refuses a wind in the remarks or a trend forecast. A report with no wind group, or a missing one ("/////KT"),
 * gives calm.
 *
 * @param rawOb Raw METAR string
 */
export function parseWind(rawOb: string): WindState {
  for (const token of bodyTokens(rawOb)) {
    const match = WIND_TOKEN.exec(token)
    if (!match) continue

    const [, direction, speed, gust, unit] = match
    const toKnots = (value: string) => (unit === 'MPS' ? Math.round(Number(value) * MPS_TO_KNOTS) : Number(value))
    const isVariable = direction === 'VRB'
    return {
      direction: isVariable ? 0 : Number(direction),
      speed: toKnots(speed),
      gustSpeed: gust ? toKnots(gust) : null,
      isVariable,
    }
  }
  return { direction: 0, speed: 0, gustSpeed: null, isVariable: false }
}

/**
 * Parse the METAR API's `visib` field into statute miles
 *
 * Aviation Weather sends a number for most reports, "6+" for every report of 9999 (10 km or more) or CAVOK, and
 * "10+" for 10SM. A value ending in "+" is a lower bound, read here as unlimited: the visibility at which the
 * weather stage draws no fog. Non-finite numbers, unparseable strings, null and undefined give that same unlimited
 * visibility.
 *
 * @param visib The report's `visib` field as the API sends it
 */
export function parseVisibilitySM(visib: unknown): number {
  if (typeof visib === 'number' && Number.isFinite(visib)) return visib
  if (typeof visib === 'string') {
    const trimmed = visib.trim()
    if (trimmed.endsWith('+')) return WEATHER_STAGE_NO_FOG_VISIBILITY_SM
    if (trimmed !== '') {
      const num = Number(trimmed)
      if (Number.isFinite(num)) return num
    }
  }
  return WEATHER_STAGE_NO_FOG_VISIBILITY_SM
}
