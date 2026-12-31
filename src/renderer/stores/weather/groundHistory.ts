/**
 * The weather reports of the last day of an airport's station, asked for as a history and added to by each report that
 * comes, and the ground state worked out from them.
 *
 * The module imports no store.
 */
import { type MetarData, metarService } from '@/services/MetarService'
import type { StationGroundState } from '@/stores/weather/groundState'
import { groundStateFrom, type WeatherReport } from '@/utils/groundSnow'

/** How far back the reports kept go: as far as a history does */
const KEPT_MS = 24 * 3_600_000

/** The reports known of a station */
interface StationReports {
  reports: WeatherReport[]
  /** Whether a request for the history has ended, if only by failing; until then the reports say too little */
  isAnswered: boolean
}

export interface GroundHistory {
  /** Asks for an airport's history; a later request, or the airport's weather being dropped, makes its answer void */
  ask: (airport: string) => void
  /** Adds an airport's report to its station's, drops any other station's, and gives the state now */
  hold: (airport: string, metar: MetarData) => StationGroundState | null
  /** Drops the station held and all reports but those of the airport given, which may still get its report */
  release: (airport: string | null) => void
}

/** The reports with one more, without those too old by now; the same ones when the report is among them already */
function withReport(reports: WeatherReport[], report: WeatherReport): WeatherReport[] {
  const isKnown = reports.some(({ obsTime, rawOb }) => obsTime === report.obsTime && rawOb === report.rawOb)
  if (isKnown || !report.rawOb) return reports
  const oldest = Date.now() - KEPT_MS
  return [...reports, report].filter(({ obsTime }) => obsTime >= oldest)
}

/** A history in place of the reports known, but for those newer than its newest; an empty one says nothing new */
function withHistory(reports: WeatherReport[], history: WeatherReport[]): WeatherReport[] {
  if (history.length === 0) return reports
  const newest = Math.max(...history.map(({ obsTime }) => obsTime))
  return [...history, ...reports.filter(({ obsTime }) => obsTime > newest)]
}

/** The state now, or null when the reports give none; one that cannot be read must not fail the weather report */
function stateNow(icao: string, reports: WeatherReport[]): StationGroundState | null {
  try {
    const state = groundStateFrom(reports, Date.now())
    return state && { stationIcao: icao, ...state }
  } catch (error) {
    console.warn(`Failed to work out the ground state of ${icao} from its reports:`, error)
    return null
  }
}

/**
 * Keeps the reports of the station whose weather is held
 *
 * @param write - Takes the state worked out when a history has come for that station, or has failed to
 */
export function createGroundHistory(write: (state: StationGroundState | null) => void): GroundHistory {
  let latestRequest = 0
  let askedFor: string | null = null
  let heldStation: string | null = null
  const stations = new Map<string, StationReports>()

  function known(icao: string): StationReports {
    return stations.get(icao) ?? { reports: [], isAnswered: false }
  }

  function keepOnly(icao: string | null): void {
    for (const station of [...stations.keys()]) {
      if (station !== icao) stations.delete(station)
    }
  }

  async function request(icao: string): Promise<void> {
    const id = ++latestRequest
    const history = await metarService.fetchHistory(icao).catch((error: unknown) => {
      console.warn(`Failed to fetch the METAR history of ${icao}:`, error)
      return []
    })
    if (id !== latestRequest) return
    const reports = withHistory(known(icao).reports, history)
    stations.set(icao, { reports, isAnswered: true })
    if (heldStation === icao) write(stateNow(icao, reports))
  }

  return {
    ask: (airport) => {
      const icao = airport.toUpperCase()
      if (icao !== askedFor) keepOnly(heldStation)
      askedFor = icao
      void request(icao)
    },
    hold: (airport, { obsTime, rawOb }) => {
      const icao = airport.toUpperCase()
      heldStation = icao
      keepOnly(icao)
      const { reports: before, isAnswered } = known(icao)
      const reports = withReport(before, { obsTime, rawOb, tempC: null })
      stations.set(icao, { reports, isAnswered })
      return isAnswered ? stateNow(icao, reports) : null
    },
    release: (airport) => {
      const icao = airport?.toUpperCase() ?? null
      heldStation = null
      keepOnly(icao)
      if (icao !== null && icao === askedFor) return
      askedFor = null
      ++latestRequest
    },
  }
}
