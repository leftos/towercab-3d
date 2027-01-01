/**
 * Writes a replay file of made-up pushbacks at KSFO, to look at the pushback tugs with or to time them.
 *
 *     node scripts/dev/tugs/pushReplay.ts <scene> <out.json>
 *
 * Scenes: `flights`, five aircraft with a different push each, and `twenty`, twenty pushes at once.
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { errorText, isMainModule } from '../stills/browser.ts'

/** A vNAS sample, with the fields a replay file keeps of it */
export interface PushSample {
  latitude: number
  longitude: number
  altitude: number
  heading: number
  groundspeed: number
  groundTrack: null
  headingIsTrue: true
  onGround: true
  heightAboveGround: number
  pitch: null
  roll: null
  verticalRate: null
  observedAt: number
  receivedAt: number
  source: 'vnas'
  displayDelay: number
}

/** One aircraft as a version 2 replay file keeps it */
export interface PushTimeline {
  callsign: string
  observations: PushSample[]
  metadata: { cid: number; aircraftType: string; transponder: string; departure: null; arrival: null }
  lastSource: 'vnas'
  lastReceivedAt: number
}

/** A version 2 replay file */
export interface PushReplay {
  version: 2
  exportDate: string
  appVersion: string
  airport: string
  timelines: PushTimeline[]
}

/** A stretch of movement: metres a second along the nose (negative is backward) and degrees a second turned clockwise */
export interface Leg {
  seconds: number
  mps?: number
  turn?: number
}

/** An aircraft that stands at a place on its heading, then moves over its legs */
export interface PushFlight {
  callsign: string
  type: string
  latitude: number
  longitude: number
  heading: number
  legs: Leg[]
}

const AIRPORT = 'KSFO'
const START_MS = Date.UTC(2027, 0, 1, 20, 0, 0)
/** The ramp's height above the ellipsoid, in metres */
const RAMP_HEIGHT_M = -28.34
const DISPLAY_DELAY_MS = 1500
const TRANSIT_MS = 80
const KNOTS_PER_MPS = 3600 / 1852
const M_PER_DEG_LAT = 111320
const DEG = Math.PI / 180

const STAND_BEFORE_S = 10
const STAND_AFTER_S = 60
const PUSH_MPS = -1.39
const TAXI_MPS = 4
const TURN_DEG_S = 3

const back = (seconds: number, turn = 0): Leg => ({ seconds, mps: PUSH_MPS, turn })
const stand = (seconds: number): Leg => ({ seconds })
/** A push that turns the aircraft by 90 degrees: to the right as its pilot sees it with sign 1, to the left with -1 */
const quarterTurn = (sign: 1 | -1): Leg[] => [back(10), back(30, sign * TURN_DEG_S), back(5)]

/** The place some metres from another, along a compass bearing */
export function placeFrom(
  { latitude, longitude }: { latitude: number; longitude: number },
  bearing: number,
  metres: number,
): { latitude: number; longitude: number } {
  return {
    latitude: latitude + (metres * Math.cos(bearing * DEG)) / M_PER_DEG_LAT,
    longitude: longitude + (metres * Math.sin(bearing * DEG)) / (M_PER_DEG_LAT * Math.cos(latitude * DEG)),
  }
}

const WEST_RAMP = { latitude: 37.618844, longitude: -122.392559 }
const EAST_RAMP = { latitude: 37.618851, longitude: -122.383844 }
/** The bearing of the row the stands of the east ramp are in */
const EAST_ROW = 14

/** Five aircraft, each with another kind of push */
export function flightsScene(): PushFlight[] {
  const onEastRamp = (metres: number) => ({ ...placeFrom(EAST_RAMP, EAST_ROW, metres), heading: 284 })
  return [
    { callsign: 'UAL926', type: 'B77W', ...WEST_RAMP, heading: 196, legs: [back(40)] },
    { callsign: 'UAL1838', type: 'B738', ...onEastRamp(0), legs: quarterTurn(1) },
    { callsign: 'UAL512', type: 'A320', ...onEastRamp(80), legs: quarterTurn(-1) },
    { callsign: 'SKW5402', type: 'CRJ7', ...onEastRamp(200), legs: [back(20), stand(20), back(20)] },
    {
      callsign: 'ASA331',
      type: 'B738',
      ...placeFrom(WEST_RAMP, 106, 150),
      heading: 196,
      legs: [...quarterTurn(-1), stand(5), { seconds: 15, mps: TAXI_MPS }],
    },
  ]
}

const TWENTY_FROM = { latitude: 37.6195, longitude: -122.3925 }
const TWENTY_COLUMNS = 5
const TWENTY_SPACING_M = 60
/** Types by turns, so that both kinds of tug are there */
const TWENTY_TYPES = ['B738', 'B763', 'A320', 'B789']

/** Twenty aircraft in four rows, all pushed at once; every other one turns, to the one side and the other by turns */
export function twentyScene(): PushFlight[] {
  return Array.from({ length: 20 }, (_, i) => {
    const column = i % TWENTY_COLUMNS
    const row = Math.floor(i / TWENTY_COLUMNS)
    const inRow = placeFrom(TWENTY_FROM, 106, column * TWENTY_SPACING_M)
    const turn = i % 2 === 0 ? 0 : TURN_DEG_S * (i % 4 === 1 ? 1 : -1)
    return {
      callsign: `UAL${701 + i}`,
      type: TWENTY_TYPES[(column + row) % TWENTY_TYPES.length],
      ...placeFrom(inRow, 16, row * TWENTY_SPACING_M),
      heading: 196,
      legs: [back(20), back(30, turn)],
    }
  })
}

/** The scenes by name */
export const SCENES: Record<string, () => PushFlight[]> = { flights: flightsScene, twenty: twentyScene }

const secondsOf = (legs: Leg[]): number => legs.reduce((sum, { seconds }) => sum + seconds, 0)

interface Pose {
  latitude: number
  longitude: number
  heading: number
}

function sampleAt(second: number, { latitude, longitude, heading }: Pose, mps: number): PushSample {
  const observedAt = START_MS + second * 1000
  return {
    latitude,
    longitude,
    altitude: RAMP_HEIGHT_M,
    heading,
    groundspeed: Math.abs(mps) * KNOTS_PER_MPS,
    groundTrack: null,
    headingIsTrue: true,
    onGround: true,
    heightAboveGround: 0,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt,
    receivedAt: observedAt + TRANSIT_MS,
    source: 'vnas',
    displayDelay: DISPLAY_DELAY_MS,
  }
}

/**
 * The samples of a flight, one a second: it stands 10 s, moves over its legs, then stands until the end.
 *
 * Args:
 *   flight: The flight.
 *   lengthS: How many seconds the samples cover.
 */
export function flightSamples({ latitude, longitude, heading, legs }: PushFlight, lengthS: number): PushSample[] {
  const moves = [stand(STAND_BEFORE_S), ...legs].flatMap((leg) => Array.from({ length: leg.seconds }, () => leg))
  let pose: Pose = { latitude, longitude, heading }
  const samples = [sampleAt(0, pose, 0)]
  for (let second = 1; second <= lengthS; second++) {
    const { mps = 0, turn = 0 } = moves[second - 1] ?? stand(1)
    const turned = (pose.heading + turn + 360) % 360
    pose = { ...placeFrom(pose, turned, mps), heading: turned }
    samples.push(sampleAt(second, pose, mps))
  }
  return samples
}

/**
 * The replay file of some flights. All their samples end together, at the earliest 60 s after the last one has stopped.
 *
 * Args:
 *   flights: The flights.
 */
export function pushReplay(flights: PushFlight[]): PushReplay {
  const lengthS = STAND_BEFORE_S + Math.max(...flights.map(({ legs }) => secondsOf(legs))) + STAND_AFTER_S
  return {
    version: 2,
    exportDate: new Date(START_MS).toISOString(),
    appVersion: 'pushReplay',
    airport: AIRPORT,
    timelines: flights.map((flight) => ({
      callsign: flight.callsign,
      observations: flightSamples(flight, lengthS),
      metadata: { cid: 0, aircraftType: flight.type, transponder: '', departure: null, arrival: null },
      lastSource: 'vnas',
      lastReceivedAt: START_MS + lengthS * 1000 + TRANSIT_MS,
    })),
  }
}

/** Writes the scene the arguments name; returns the exit code. */
export function main(args: string[]): number {
  const [name, out] = args
  const scene = Object.hasOwn(SCENES, name ?? '') ? SCENES[name] : undefined
  if (!scene || !out || args.length !== 2) {
    console.error(`usage: node scripts/dev/tugs/pushReplay.ts <${Object.keys(SCENES).join('|')}> <out.json>`)
    return 1
  }
  const replay = pushReplay(scene())
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, `${JSON.stringify(replay)}\n`)
  console.log(`${out}: ${replay.timelines.length} aircraft`)
  return 0
}

if (isMainModule(import.meta.url)) {
  try {
    process.exitCode = main(process.argv.slice(2))
  } catch (error) {
    console.error(`pushReplay: ${errorText(error)}`)
    process.exitCode = 1
  }
}
