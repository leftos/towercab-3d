/**
 * Which of an aircraft's lights are on, told from what it is doing since no feed reports a light switch, and the shift
 * that keeps aircraft from flashing together.
 */

import type { Runway } from '@/types/airport'
import { headingDifference } from '@/utils/aircraft/geoMath'
import { runwayUnder } from '@/utils/aircraft/runwayGeometry'

/** An aircraft not in contact flies from this speed, or at any speed if it hovers (kt) */
const AIRBORNE_FROM_KT = 30
/** The speed from which an aircraft moves (kt) */
const MOVING_FROM_KT = 2
/** An aircraft this fast on the ground is on a take-off or landing roll (kt) */
const ROLLING_FROM_KT = 40
/** How far past a runway's pavement still counts as on it (ft): more takes in hold lines and parallel taxiways */
const RUNWAY_MARGIN_FT = 40
/** Track and heading further apart than this is a move against the heading (degrees) */
const AGAINST_HEADING_OVER_DEG = 120
/** The fastest an aircraft is taken to move against its heading (kt) */
const AGAINST_HEADING_UP_TO_KT = 10
/** How long after its last move an aircraft still counts as moving, so that a wavering speed does not blink a light (ms) */
const STILL_MOVING_MS = 4000
/** How long after its last move an aircraft still counts as under way (ms) */
const RECENT_MOVE_MS = 5 * 60_000
/** A look this far past the one before has skipped time, whose moves are read from the recorded data (ms) */
const SKIPPED_OVER_MS = 2000
/** A time set back by more than this is a replay set back, not a clock being synchronised (ms) */
const SET_BACK_OVER_MS = 1000
/** The landing light comes on under this altitude, or under the height over the field where that is higher (m) */
const LANDING_LIGHT_ON_UNDER_M = 3048
const LANDING_LIGHT_OVER_FIELD_M = 1524
/** How far above where it comes on the landing light goes off (m) */
const LANDING_LIGHT_BAND_M = 61

export interface AircraftLights {
  beacon: boolean
  navigation: boolean
  strobe: boolean
  taxi: boolean
  landing: boolean
}

/** What is read of an aircraft to tell its lights */
export interface LightSubject {
  readonly callsign: string
  readonly isParked: boolean
  /** Whether it is a helicopter */
  readonly hovers: boolean
  /** Whether it touches the ground, or null where that is not known */
  readonly inContact: boolean | null
  readonly groundspeedKt: number
  /** Direction of movement (degrees true), or null while none is known */
  readonly track: number | null
  /** Direction the nose points (degrees true) */
  readonly heading: number
  /** Reported altitude (m) */
  readonly altitudeM: number
  readonly latitude: number
  readonly longitude: number
  /** The drawn data's time: the wall clock while live, the replay's in a replay */
  readonly timeMs: number
}

/** The lights but for the navigation ones, which go by night alone */
type Pattern = Readonly<Omit<AircraftLights, 'navigation'>>

const DARK: Pattern = { beacon: false, strobe: false, taxi: false, landing: false }
const BEACON_ONLY: Pattern = { beacon: true, strobe: false, taxi: false, landing: false }
const TAXIING: Pattern = { beacon: true, strobe: false, taxi: true, landing: false }
const AIRBORNE: Pattern = { beacon: true, strobe: true, taxi: false, landing: false }
const ACROSS_RUNWAY: Pattern = { beacon: true, strobe: true, taxi: true, landing: false }
/** Along a runway, or rolling */
const ALONG_RUNWAY: Pattern = { beacon: true, strobe: true, taxi: true, landing: true }

/** What is kept of a callsign between its looks */
interface Memory {
  seenMs: number
  movedMs: number | null
  /** Whether the last move of 2 kt or more was against the heading, or null where no look saw it */
  movedAgainst: boolean | null
  landingByHeight: boolean
  lights: AircraftLights
}

const newMemory = (): Memory => ({
  seenMs: Number.NEGATIVE_INFINITY,
  movedMs: null,
  movedAgainst: null,
  landingByHeight: true,
  lights: { navigation: false, ...DARK },
})

const isAirborne = ({ inContact, hovers, groundspeedKt }: LightSubject) =>
  (inContact === false && hovers) || (inContact !== true && groundspeedKt >= AIRBORNE_FROM_KT)

const isMovingAgainstHeading = ({ track, heading, groundspeedKt }: LightSubject) =>
  groundspeedKt <= AGAINST_HEADING_UP_TO_KT &&
  (track === null || Math.abs(headingDifference(heading, track)) > AGAINST_HEADING_OVER_DEG)

const msSinceMove = ({ movedMs }: Memory, timeMs: number) =>
  movedMs === null ? Number.POSITIVE_INFINITY : timeMs - movedMs

/** The pattern of an aircraft on the ground and on no runway that lights it */
function offRunwayPattern(subject: LightSubject, { movedAgainst }: Memory, sinceMoveMs: number): Pattern {
  // The track of a standing aircraft falls back to its heading, so the last move's direction outlasts the move
  if (sinceMoveMs <= STILL_MOVING_MS) return (movedAgainst ?? isMovingAgainstHeading(subject)) ? BEACON_ONLY : TAXIING
  return sinceMoveMs <= RECENT_MOVE_MS ? BEACON_ONLY : DARK
}

/** The pattern of an aircraft on the ground */
function groundPattern(subject: LightSubject, runways: readonly Runway[] | null, memory: Memory): Pattern {
  const { latitude, longitude, heading, groundspeedKt, timeMs } = subject
  const sinceMoveMs = msSinceMove(memory, timeMs)
  const movedLately = sinceMoveMs <= RECENT_MOVE_MS
  // A parked flag can stay set after the aircraft has taxied off
  if (subject.isParked && !movedLately) return DARK
  if (groundspeedKt >= ROLLING_FROM_KT) return ALONG_RUNWAY
  const under = runways && runwayUnder(latitude, longitude, heading, runways, RUNWAY_MARGIN_FT)
  if (under === 'along') return ALONG_RUNWAY
  if (under === 'across' && movedLately) return ACROSS_RUNWAY
  return offRunwayPattern(subject, memory, sinceMoveMs)
}

/** Whether the drawn time has been set back behind the last look or the last move */
const isSetBack = ({ seenMs, movedMs }: Memory, timeMs: number) =>
  seenMs - timeMs > SET_BACK_OVER_MS || (movedMs !== null && movedMs - timeMs > SET_BACK_OVER_MS)

/** Brings the memory up to the subject's time */
function remember(memory: Memory, subject: LightSubject, airborne: boolean, fieldElevationM: number): void {
  const { timeMs, altitudeM, groundspeedKt } = subject
  memory.seenMs = timeMs
  if (groundspeedKt >= MOVING_FROM_KT) memory.movedAgainst = isMovingAgainstHeading(subject)
  if (airborne || groundspeedKt >= MOVING_FROM_KT) memory.movedMs = timeMs
  if (!airborne) return
  const onUnderM = Math.max(LANDING_LIGHT_ON_UNDER_M, fieldElevationM + LANDING_LIGHT_OVER_FIELD_M)
  if (altitudeM < onUnderM) memory.landingByHeight = true
  else if (altitudeM > onUnderM + LANDING_LIGHT_BAND_M) memory.landingByHeight = false
}

/** Sets the lights of each aircraft, remembering by callsign when it last moved */
export class LightStates {
  private readonly memories = new Map<string, Memory>()
  private readonly readLastMove: (callsign: string, timeMs: number) => number | null

  /**
   * @param readLastMove Answers the time of a callsign's last move at or before a time, as the recorded data has it (ms,
   *   on the clock of `LightSubject.timeMs`), or null where that data has none. A move is a ground speed of 2 kt or more,
   *   or being airborne. Asked at a callsign's first look, after its memory was forgotten, and where a look is more than
   *   2 s past the one before (a replay skipped on, back to live, a window that was in the background), never else. After
   *   such a jump nothing else is forgotten, and a later move in memory wins over an earlier or null answer.
   */
  constructor(readLastMove: (callsign: string, timeMs: number) => number | null) {
    this.readLastMove = readLastMove
  }

  /**
   * The lights that are on. The returned object is the callsign's own and is overwritten at its next call.
   *
   * @param subject The aircraft as drawn
   * @param runways The airport's runways, or null while they are not loaded
   * @param isNight Whether it is night, which the navigation lights go by
   * @param fieldElevationM The airport's elevation (m)
   * @returns The callsign's lights
   */
  of(
    subject: LightSubject,
    runways: readonly Runway[] | null,
    isNight: boolean,
    fieldElevationM: number,
  ): AircraftLights {
    const memory = this.recall(subject)
    const airborne = isAirborne(subject)
    remember(memory, subject, airborne, fieldElevationM)
    const { lights } = memory
    lights.navigation = isNight
    if (!airborne) return Object.assign(lights, groundPattern(subject, runways, memory))
    Object.assign(lights, AIRBORNE)
    lights.landing = memory.landingByHeight
    return lights
  }

  /**
   * The callsign's memory, begun anew from the recorded data at a first look and where the time has been set back, and
   * given the recorded data's last move where the time has skipped on
   */
  private recall({ callsign, timeMs }: LightSubject): Memory {
    let memory = this.memories.get(callsign)
    if (memory && !isSetBack(memory, timeMs)) {
      if (timeMs - memory.seenMs > SKIPPED_OVER_MS) this.readSkipped(memory, callsign, timeMs)
      return memory
    }
    if (!memory) {
      memory = newMemory()
      this.memories.set(callsign, memory)
    }
    memory.movedMs = this.readLastMove(callsign, timeMs)
    memory.movedAgainst = null
    memory.landingByHeight = true
    return memory
  }

  /** Takes the recorded data's last move where it is later than the one in memory, whose direction then no longer holds */
  private readSkipped(memory: Memory, callsign: string, timeMs: number): void {
    const readMs = this.readLastMove(callsign, timeMs)
    if (readMs === null || (memory.movedMs !== null && readMs <= memory.movedMs)) return
    memory.movedMs = readMs
    memory.movedAgainst = null
  }

  /** Forgets every callsign but these */
  keepOnly(callsigns: ReadonlySet<string>): void {
    for (const callsign of this.memories.keys()) {
      if (!callsigns.has(callsign)) this.memories.delete(callsign)
    }
  }
}

/**
 * How far into a flash period a callsign's flashes begin: a share of the period that is the callsign's own.
 *
 * @param callsign The aircraft's callsign
 * @param periodS The flash period (s)
 * @returns From 0 up to but not including the period (s)
 */
export function flashShiftS(callsign: string, periodS: number): number {
  // FNV-1a, 32 bit
  let hash = 0x811c9dc5
  for (let i = 0; i < callsign.length; i++) {
    hash = Math.imul(hash ^ callsign.charCodeAt(i), 0x01000193)
  }
  // murmur3's finalizer, so that a change in the last character alone moves the share far
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b)
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35)
  return (((hash ^ (hash >>> 16)) >>> 0) / 0x1_0000_0000) * periodS
}
