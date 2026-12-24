// Pure parsing of the present weather and wind in a raw METAR or SPECI report

import type { Precipitation, PrecipitationIntensity, PrecipitationType, WindState } from '@/types'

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
  /^(?:(RE)|([-+])?(VC)?)((?:MI|BC|PR|DR|BL|SH|TS|FZ)*)(?:((?:DZ|RA|SN|SG|IC|PL|GR|GS|UP)+)(?:BR|FG)?|BR|FG|FU|VA|DU|SA|HZ|PY|PO|SQ|FC|SS|DS)?$/

/** One whole wind token: direction, speed, optional gust, unit */
const WIND_TOKEN = /^(VRB|\d{3})(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)$/

/** The first of these ends the observation: remarks or a forecast follow */
const BODY_END = /^(?:RMK|TEMPO|BECMG|NOSIG)$/

const MPS_TO_KNOTS = 1.94384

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
