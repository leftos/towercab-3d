/**
 * The requests to the Aviation Weather API and the station reports they brought. Stations are asked for by the box
 * around a place, and a box answers every later question about a place whose surroundings it holds.
 */

import { invoke } from '@tauri-apps/api/core'
import {
  AVIATION_WEATHER_URL,
  METAR_BOX_HALF_SIDE_NM,
  METAR_BOX_MAX_AGE_MS,
  METAR_BOX_MAX_ENTRIES,
  METAR_RATE_LIMIT_HOLD_MS,
  METAR_SHARED_REQUEST_MAX_AGE_MS,
} from '@/constants'
import type { MetarData } from '@/services/MetarService'
import { boxContains, type GeoBox, metarBoxes } from '@/utils/metarBox'
import { type RawReport, readReport } from '@/utils/metarReport'
import { isTauri } from '@/utils/tauriApi'

/** The message of `fetchUrl` and of the desktop app's `fetch_url` command for a rate limit */
const RATE_LIMITED = /HTTP error: (429|503)\b/

/** The latest report known of a station */
export interface StationReport {
  metar: MetarData
  /** Null for an entry that gives no place */
  lat: number | null
  lon: number | null
  /** When the request that brought it was made, epoch ms */
  askedAt: number
}

export interface StationsAnswer {
  stations: StationReport[]
  /** False when an answer was full, so that stations may be missing */
  isComplete: boolean
}

interface BoxAnswer {
  box: GeoBox
  askedAt: number
  icaos: string[]
  isComplete: boolean
}

interface PendingBox {
  box: GeoBox
  askedAt: number
  answer: Promise<BoxAnswer>
}

/**
 * Fetch a URL using Tauri backend (bypasses CORS) or CORS proxy in browser mode
 */
async function fetchUrl(url: string): Promise<string> {
  if (isTauri()) return await invoke<string>('fetch_url', { url })

  const response = await fetch(`/api/proxy?url=${encodeURIComponent(url)}`)
  if (!response.ok) {
    throw new Error(`HTTP error: ${response.status}`)
  }
  return await response.text()
}

export class MetarBoxCache {
  private readonly stations = new Map<string, StationReport>()
  private held: BoxAnswer[] = []
  private pending: PendingBox[] = []
  private holdEnd = 0
  private hasWarnedOfFullAnswer = false

  /**
   * The stations of the boxes around a place, which reach at least the radius given; those farther away are among them
   *
   * @param halfSideNM - How far a box reaches when one must be asked for
   * @throws When a request that is needed fails or is held off
   */
  async stationsAround(
    lat: number,
    lon: number,
    radiusNM: number,
    halfSideNM: number = METAR_BOX_HALF_SIDE_NM,
  ): Promise<StationsAnswer> {
    const known = metarBoxes(lat, lon, radiusNM).map((box) => this.find(box))
    const answers = await Promise.all(
      known.every((answer) => answer !== null)
        ? known
        : metarBoxes(lat, lon, Math.max(radiusNM, halfSideNM)).map((box) => this.find(box) ?? this.askBox(box)),
    )
    return { stations: this.stationsOf(answers), isComplete: answers.every((answer) => answer.isComplete) }
  }

  /** The stations of the held boxes a place lies in, which may not reach all around it */
  stationsHeldAt(lat: number, lon: number): StationReport[] {
    const places = metarBoxes(lat, lon, 0)
    return this.stationsOf(
      this.held.filter(({ box, askedAt }) => isFresh(askedAt) && places.some((place) => boxContains(box, place))),
    )
  }

  /** When requests are made again after a rate limit, epoch ms; a time gone by when none are held off */
  get heldOffUntil(): number {
    return this.holdEnd
  }

  /** The latest report known of a station, of any age */
  station(icao: string): StationReport | null {
    return this.stations.get(icao) ?? null
  }

  /**
   * Ask for one station's latest report by its id
   *
   * @returns Null when the API has none
   */
  async askStation(icao: string): Promise<StationReport | null> {
    const askedAt = Date.now()
    const [raw] = await this.ask(`ids=${icao}&format=json`)
    return raw ? this.keep(icao, raw, askedAt) : null
  }

  /**
   * Make one request of the METAR API; a rate limit makes every request of the next minute fail at once
   *
   * @returns The entries of the answer; none for an empty body
   * @throws When the request fails or is held off, or the answer is not a list
   */
  async ask(query: string): Promise<RawReport[]> {
    if (Date.now() < this.holdEnd) {
      throw new Error(`METAR request held off after a rate limit: ${query}`)
    }
    const body = await fetchUrl(`${AVIATION_WEATHER_URL}?${query}`).catch((error: unknown) => {
      if (RATE_LIMITED.test(String(error))) this.holdEnd = Date.now() + METAR_RATE_LIMIT_HOLD_MS
      throw error
    })
    if (!body.trim()) return []

    const data: unknown = JSON.parse(body)
    if (!Array.isArray(data)) {
      throw new Error(`METAR answer is not a list of reports: ${query}`)
    }
    return data.filter((entry) => typeof entry === 'object' && entry !== null)
  }

  /** Forget one station's report, or everything */
  clear(icao?: string): void {
    if (icao) {
      this.stations.delete(icao)
      return
    }
    this.stations.clear()
    this.held = []
    this.pending = []
    this.holdEnd = 0
    this.hasWarnedOfFullAnswer = false
  }

  /** The answer, held or on its way, of a box that holds the one given */
  private find(box: GeoBox): Promise<BoxAnswer> | null {
    const held = this.held.find((answer) => isFresh(answer.askedAt) && boxContains(answer.box, box))
    if (held) return Promise.resolve(held)
    return this.pending.find((request) => isShared(request) && boxContains(request.box, box))?.answer ?? null
  }

  private askBox(box: GeoBox): Promise<BoxAnswer> {
    const askedAt = Date.now()
    const answer = this.loadBox(box, askedAt).finally(() => {
      this.pending = this.pending.filter((request) => request.answer !== answer)
    })
    this.pending = [...this.pending.filter(isShared), { box, askedAt, answer }]
    return answer
  }

  private async loadBox(box: GeoBox, askedAt: number): Promise<BoxAnswer> {
    const bounds = [box.south, box.west, box.north, box.east].map((degrees) => degrees.toFixed(4)).join(',')
    const entries = await this.ask(`bbox=${bounds}&format=json`)
    const icaos = entries.flatMap((raw) => {
      if (!raw.icaoId) return []
      const icao = raw.icaoId.toUpperCase()
      this.keep(icao, raw, askedAt)
      return [icao]
    })
    const answer = { box, askedAt, icaos, isComplete: entries.length < METAR_BOX_MAX_ENTRIES }
    if (answer.isComplete) {
      this.hold(answer)
    } else {
      this.warnOfFullAnswer(bounds)
    }
    return answer
  }

  /** Holds an answer, the one asked for last first, unless one asked for later holds its whole box */
  private hold(answer: BoxAnswer): void {
    const fresh = this.held.filter(({ askedAt }) => isFresh(askedAt))
    const isOutdated = fresh.some(({ box, askedAt }) => askedAt > answer.askedAt && boxContains(box, answer.box))
    this.held = isOutdated ? fresh : [...fresh, answer].sort((a, b) => b.askedAt - a.askedAt)
  }

  private warnOfFullAnswer(bounds: string): void {
    if (this.hasWarnedOfFullAnswer) return
    this.hasWarnedOfFullAnswer = true
    console.warn(`METAR box ${bounds} gave a full answer of ${METAR_BOX_MAX_ENTRIES} reports: stations may be missing`)
  }

  /** Keeps a station's report unless the one known was asked for later, and gives the one that stays */
  private keep(icao: string, raw: RawReport, askedAt: number): StationReport {
    const known = this.stations.get(icao)
    if (known && known.askedAt > askedAt) return known
    const report = {
      metar: readReport(raw, icao, askedAt),
      lat: typeof raw.lat === 'number' ? raw.lat : null,
      lon: typeof raw.lon === 'number' ? raw.lon : null,
      askedAt,
    }
    this.stations.set(icao, report)
    return report
  }

  private stationsOf(answers: BoxAnswer[]): StationReport[] {
    const icaos = new Set(answers.flatMap((answer) => answer.icaos))
    return [...icaos].flatMap((icao) => this.stations.get(icao) ?? [])
  }
}

/** Whether a later question may still wait on a request on its way */
function isShared({ askedAt }: PendingBox): boolean {
  return Date.now() - askedAt < METAR_SHARED_REQUEST_MAX_AGE_MS
}

function isFresh(askedAt: number): boolean {
  return Date.now() - askedAt < METAR_BOX_MAX_AGE_MS
}
