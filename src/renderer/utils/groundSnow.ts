// How much snow water, snow depth and water lies on the ground, reckoned from the weather reports of the last day

import type { Precipitation, PrecipitationIntensity } from '@/types'
import { DRYING_S, steadyWetness } from '@/utils/groundWetness'
import { parseGroundRemarks, parsePresentWeather, parseTemperature, parseWind } from '@/utils/metarParser'
import { RAIN_RATE_MM_H } from '@/utils/precipitationDrops'

const HOUR_MS = 3_600_000
const HOUR_S = 3600

/** Longest time a report's conditions hold without a next one; also the longest step */
const HOLD_MS = 75 * 60_000

/** Water of falling snow, millimetres an hour */
const SNOW_RATE_MM_H: Readonly<Record<PrecipitationIntensity, number>> = { light: 0.6, moderate: 1.75, heavy: 3.5 }

/** Water of drizzle, millimetres an hour */
const DRIZZLE_RATE_MM_H: Readonly<Record<PrecipitationIntensity, number>> = { light: 0.1, moderate: 0.3, heavy: 0.5 }

/** Densities are in grams per cubic centimetre, which is millimetres of water per millimetre of depth */
const PELLET_DENSITY = 0.4
const MEASURED_DENSITY_WITHOUT_SNOW = 0.2

/** Melt without rain, millimetres of water per degree above freezing and hour */
const DRY_MELT_MM_PER_DEGREE_H = 0.11

/** Time in which standing water drains to 1/e, hours */
const DRAIN_H = 0.5

/** What a measured amount has over the measured hours below this is rounding, millimetres */
const LEAST_LEFTOVER_MM = 0.001

const KMH_PER_KNOT = 1.852
const MM_PER_INCH = 25.4

/** One weather report of a station */
export interface WeatherReport {
  /** Observation time (epoch ms) */
  obsTime: number
  /** Raw METAR or SPECI */
  rawOb: string
  /** Temperature the report data gives, degrees Celsius; used where the raw text gives none */
  tempC: number | null
}

/** What lies on the ground */
export interface GroundState {
  /** Water held in the lying snow, millimetres */
  waterMm: number
  /** Snow depth, millimetres */
  depthMm: number
  /** Whether the top of the snow is dry and can be blown about */
  isLoose: boolean
  /** How wet the ground is, 0 (dry) to 1 (soaked) */
  wetness: number
  /** Standing water, millimetres */
  standingMm: number
}

/** Water falling, millimetres an hour, by what it does on the ground */
interface Rates {
  rain: number
  snow: number
  pellets: number
}

const NOTHING_FALLS: Readonly<Rates> = { rain: 0, snow: 0, pellets: 0 }

interface Reading {
  timeMs: number
  rates: Rates
  tempC: number | null
  windKmh: number
  isSpecial: boolean
  hourlyMm: number | null
  periodMm: number | null
  depthMm: number | null
}

/** A stretch of time with one set of conditions, one hour at most */
interface Segment {
  startMs: number
  endMs: number
  rates: Rates
  tempC: number | null
  windKmh: number
  /** Whether an amount has set what fell */
  isMeasured: boolean
}

/** A measured amount of water and the time it fell in */
interface Amount {
  startMs: number
  endMs: number
  waterMm: number
}

function isCorrected({ rawOb }: WeatherReport): boolean {
  return /\bCOR\b/.test(rawOb.split(' RMK ')[0])
}

/** The reports up to now, oldest first, one for each time: a corrected one, else the later in the list */
function reportsUpTo(reports: readonly WeatherReport[], now: number): WeatherReport[] {
  const byTime = new Map<number, WeatherReport>()
  for (const report of reports) {
    if (report.obsTime > now) continue
    const held = byTime.get(report.obsTime)
    if (held && isCorrected(held) && !isCorrected(report)) continue
    byTime.set(report.obsTime, report)
  }
  return [...byTime.values()].sort((a, b) => a.obsTime - b.obsTime)
}

/** What one reported precipitation lets fall; null for ice crystals, which add nothing */
function ratesOfOne({ code, intensity }: Precipitation): Rates | null {
  switch (code.slice(-2)) {
    case 'SN':
      return { ...NOTHING_FALLS, snow: SNOW_RATE_MM_H[intensity] }
    case 'SG':
      return { ...NOTHING_FALLS, snow: SNOW_RATE_MM_H.light }
    case 'PL':
    case 'GS':
      return { ...NOTHING_FALLS, pellets: SNOW_RATE_MM_H[intensity] }
    case 'DZ':
      return { ...NOTHING_FALLS, rain: DRIZZLE_RATE_MM_H[intensity] }
    case 'IC':
      return null
    default:
      return { ...NOTHING_FALLS, rain: RAIN_RATE_MM_H[intensity] }
  }
}

function totalRate({ rain, snow, pellets }: Rates): number {
  return rain + snow + pellets
}

function scaleRates({ rain, snow, pellets }: Rates, factor: number): Rates {
  return { rain: rain * factor, snow: snow * factor, pellets: pellets * factor }
}

/** What a report says is falling; each of a mix counts for its share */
function ratesOf(rawOb: string): Rates {
  const falling = parsePresentWeather(rawOb)
    .precipitation.map(ratesOfOne)
    .filter((rates): rates is Rates => rates !== null)
  const sum = falling.reduce<Rates>(
    (total, { rain, snow, pellets }) => ({
      rain: total.rain + rain,
      snow: total.snow + snow,
      pellets: total.pellets + pellets,
    }),
    NOTHING_FALLS,
  )
  return scaleRates(sum, 1 / Math.max(falling.length, 1))
}

/** What each report says; a report without a temperature keeps the last known one */
function readingsOf(reports: WeatherReport[]): Reading[] {
  let lastTempC: number | null = null
  return reports.map(({ obsTime, rawOb, tempC }) => {
    lastTempC = parseTemperature(rawOb) ?? tempC ?? lastTempC
    const { hourlyMm, periodMm, depthIn, snincrDepthIn } = parseGroundRemarks(rawOb)
    const inches = depthIn ?? snincrDepthIn
    return {
      timeMs: obsTime,
      rates: ratesOf(rawOb),
      tempC: lastTempC,
      windKmh: parseWind(rawOb).speed * KMH_PER_KNOT,
      isSpecial: rawOb.startsWith('SPECI'),
      hourlyMm,
      periodMm,
      depthMm: inches === null ? null : inches * MM_PER_INCH,
    }
  })
}

/**
 * The hourly amounts of the reports that are not specials. Each is the water since the last such report, or of one
 * hour where that one is further back than a report holds.
 */
function hourlyAmounts(readings: Reading[]): Amount[] {
  const amounts: Amount[] = []
  let previousMs = Number.NEGATIVE_INFINITY
  for (const { timeMs, hourlyMm, isSpecial } of readings) {
    if (isSpecial) continue
    const startMs = timeMs - previousMs <= HOLD_MS ? previousMs : timeMs - HOUR_MS
    if (hourlyMm !== null) amounts.push({ startMs, endMs: timeMs, waterMm: hourlyMm })
    previousMs = timeMs
  }
  return amounts
}

/** The amounts of six hours, at reports nearest 00, 06, 12 or 18 UTC, and of three hours, at those between */
function periodAmounts(readings: Reading[]): Amount[] {
  return readings.flatMap(({ timeMs, periodMm }) => {
    if (periodMm === null) return []
    const hours = Math.round(timeMs / (3 * HOUR_MS)) % 2 === 0 ? 6 : 3
    return [{ startMs: timeMs - hours * HOUR_MS, endMs: timeMs, waterMm: periodMm }]
  })
}

/** The segments from a report to the next, cut where a measured amount's time starts */
function segmentsOf(reading: Reading, nextMs: number, cuts: number[]): Segment[] {
  const { timeMs, tempC, windKmh } = reading
  const holdEndMs = Math.min(timeMs + HOLD_MS, nextMs)
  const inside = cuts.filter((cut) => cut > timeMs && cut < nextMs)
  const points = [...new Set([timeMs, holdEndMs, nextMs, ...inside])].sort((a, b) => a - b)
  const segments: Segment[] = []
  for (let i = 1; i < points.length; i++) {
    const rates = points[i - 1] < holdEndMs ? reading.rates : NOTHING_FALLS
    for (let startMs = points[i - 1]; startMs < points[i]; startMs += HOUR_MS) {
      const endMs = Math.min(startMs + HOUR_MS, points[i])
      segments.push({ startMs, endMs, rates, tempC, windKmh, isMeasured: false })
    }
  }
  return segments
}

function hoursOf({ startMs, endMs }: Segment): number {
  return (endMs - startMs) / HOUR_MS
}

function waterOf(segments: Segment[]): number {
  return segments.reduce((sum, segment) => sum + totalRate(segment.rates) * hoursOf(segment), 0)
}

/** Share out water over segments with precipitation in force, as their estimates have it, all of one kind */
function spread(segments: Segment[], waterMm: number, kind: Rates): void {
  const estimatedMm = waterOf(segments)
  for (const segment of segments) {
    const rate = (totalRate(segment.rates) * waterMm) / estimatedMm
    segment.rates = scaleRates(kind, rate / totalRate(kind))
  }
}

/** Add water to segments as they have it, each keeping its own kind; nothing where they have none */
function addToMeasured(segments: Segment[], waterMm: number): void {
  const heldMm = waterOf(segments)
  if (heldMm <= 0) return
  for (const segment of segments) segment.rates = scaleRates(segment.rates, 1 + waterMm / heldMm)
}

/** The last precipitation in force in an amount's time, the report still holding at its start included */
function kindIn(readings: Reading[], { startMs, endMs }: Amount): Rates | null {
  const last = readings.findLast(({ timeMs, rates }, i) => {
    const holdEndMs = Math.min(timeMs + HOLD_MS, readings[i + 1]?.timeMs ?? endMs)
    return timeMs <= endMs && (timeMs >= startMs || holdEndMs > startMs) && totalRate(rates) > 0
  })
  return last?.rates ?? null
}

/** An amount's water for the share of its time the reports cover, from the first report on */
function coveredWaterMm({ startMs, endMs, waterMm }: Amount, firstMs: number): number {
  return (waterMm * (endMs - Math.max(startMs, firstMs))) / (endMs - startMs)
}

/**
 * Make what falls in an amount's time add up to it, and mark that as measured; what an earlier amount has set is left
 * as it is. What is left goes to the other segments with precipitation in force, else to the measured ones; a dry
 * segment gets none. With no precipitation reported in its time the amount is ignored.
 */
function applyAmount(segments: Segment[], readings: Reading[], amount: Amount): void {
  const kind = kindIn(readings, amount)
  if (!kind) return
  const within = segments.filter((segment) => segment.startMs >= amount.startMs && segment.endMs <= amount.endMs)
  const free = within.filter((segment) => !segment.isMeasured)
  const measured = within.filter((segment) => segment.isMeasured)
  const overMm = coveredWaterMm(amount, readings[0].timeMs) - waterOf(measured)
  const leftMm = overMm < LEAST_LEFTOVER_MM ? 0 : overMm
  const falling = free.filter((segment) => totalRate(segment.rates) > 0)
  if (falling.length > 0) spread(falling, leftMm, kind)
  else addToMeasured(measured, leftMm)
  for (const segment of free) segment.isMeasured = true
}

/** Density of new snow (SNOW-17) */
function newSnowDensity(tempC: number): number {
  return 0.05 + 0.0017 * Math.max(tempC + 15, 0) ** 1.5
}

/** Settle the lying snow (SNOW-17): compaction under its own weight and of fresh grains */
function settle(pack: GroundState, tempC: number, hours: number): void {
  if (pack.waterMm <= 0) return
  const density = pack.waterMm / pack.depthMm
  const snowC = Math.min(tempC, 0)
  const load = 0.026 * hours * Math.exp(0.08 * snowC - 21 * density) * (pack.waterMm / 10)
  const wetFactor = tempC < 0 ? 1 : 2
  const grains = 0.005 * wetFactor * hours * Math.exp(0.1 * snowC - 23 * Math.max(0, density - 0.15))
  pack.depthMm = pack.waterMm / (density * (Math.expm1(load) / load) * Math.exp(grains))
}

function addSnow(pack: GroundState, { snow, pellets }: Rates, tempC: number, hours: number): void {
  pack.waterMm += (snow + pellets) * hours
  pack.depthMm += (snow * hours) / newSnowDensity(tempC) + (pellets * hours) / PELLET_DENSITY
}

/** Millimetres of water an hour that melt, with the rain on snow formula while rain falls */
function meltRate({ tempC, windKmh, rates }: Segment): number {
  if (tempC === null || tempC <= 0) return 0
  if (rates.rain === 0) return DRY_MELT_MM_PER_DEGREE_H * tempC
  return ((1.33 + 0.239 * windKmh + 0.0126 * rates.rain * 24) * tempC + 2.3) / 24
}

/** Melt the lying snow and return the water it gave, millimetres */
function melt(pack: GroundState, segment: Segment): number {
  const meltedMm = Math.min(pack.waterMm, meltRate(segment) * hoursOf(segment))
  if (meltedMm <= 0) return 0
  pack.depthMm *= (pack.waterMm - meltedMm) / pack.waterMm
  pack.waterMm -= meltedMm
  return meltedMm
}

function isLooseAfter(pack: GroundState, { tempC, rates }: Segment): boolean {
  if (pack.waterMm <= 0 || rates.rain > 0 || rates.pellets > 0) return false
  if (tempC !== null && tempC > 0) return false
  return pack.isLoose || (rates.snow > 0 && tempC !== null && tempC < 0)
}

/** Wet the ground and fill the standing water with the rain and the melt of a segment */
function wet(pack: GroundState, segment: Segment, meltedMm: number): void {
  const hours = hoursOf(segment)
  const { rain } = segment.rates
  const inflowMmH = rain + meltedMm / hours
  const isFreezing = segment.tempC !== null && segment.tempC < 0
  const drying = pack.wetness - (hours * HOUR_S) / DRYING_S
  pack.wetness = isFreezing && rain === 0 ? 0 : Math.max(steadyWetness(inflowMmH), drying)
  const kept = Math.exp(-hours / DRAIN_H)
  pack.standingMm = isFreezing ? 0 : pack.standingMm * kept + inflowMmH * DRAIN_H * (1 - kept)
}

/** One step: settle, add, melt */
function advance(pack: GroundState, segment: Segment): void {
  const tempC = segment.tempC ?? 0
  settle(pack, tempC, hoursOf(segment))
  addSnow(pack, segment.rates, tempC, hoursOf(segment))
  const meltedMm = melt(pack, segment)
  pack.isLoose = isLooseAfter(pack, segment)
  wet(pack, segment, meltedMm)
}

/** Take a measured depth for the summed one, at the density of the sum */
function applyDepth(pack: GroundState, depthMm: number): void {
  const density = pack.depthMm > 0 ? pack.waterMm / pack.depthMm : MEASURED_DENSITY_WITHOUT_SNOW
  pack.depthMm = depthMm
  pack.waterMm = depthMm * density
  pack.isLoose = pack.isLoose && depthMm > 0
}

/**
 * What lies on the ground now, from the reports of one station over the last day
 *
 * The ground is bare and dry before the first report. A report's conditions hold until the next one, 75 minutes at
 * most; after that nothing falls, and the last temperature goes on melting. Measured amounts and depths in the remarks
 * replace the estimates.
 *
 * @param reports - The station's reports, in any order
 * @param now - Time to reckon to (epoch ms); later reports are left out
 * @returns Null when no report is left, which says nothing about the ground
 */
export function groundStateFrom(reports: readonly WeatherReport[], now: number): GroundState | null {
  const readings = readingsOf(reportsUpTo(reports, now))
  if (readings.length === 0) return null

  const amounts = [...hourlyAmounts(readings), ...periodAmounts(readings)]
  const cuts = amounts.map((amount) => amount.startMs)
  const runs = readings.map((reading, i) => ({
    depthMm: reading.depthMm,
    segments: segmentsOf(reading, readings[i + 1]?.timeMs ?? now, cuts),
  }))
  const segments = runs.flatMap((run) => run.segments)
  for (const amount of amounts) applyAmount(segments, readings, amount)

  const pack: GroundState = { waterMm: 0, depthMm: 0, isLoose: false, wetness: 0, standingMm: 0 }
  for (const run of runs) {
    if (run.depthMm !== null) applyDepth(pack, run.depthMm)
    for (const segment of run.segments) advance(pack, segment)
  }
  return pack
}
