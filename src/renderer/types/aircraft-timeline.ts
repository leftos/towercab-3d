/**
 * Aircraft Timeline Types
 *
 * Unified data structures for per-aircraft observation timelines.
 * Supports interpolation across multiple data sources (VATSIM, vNAS, RealTraffic)
 * with source-appropriate display delays.
 */

/**
 * Data source identifier
 */
export type AircraftDataSource = 'vatsim' | 'vnas' | 'realtraffic' | 'adsb' | 'replay' | 'broadcast'

/**
 * Single position observation for an aircraft.
 * Represents a snapshot of where the aircraft was at a specific moment.
 */
export interface AircraftObservation {
  // Position
  latitude: number
  longitude: number
  altitude: number // meters

  // Movement
  heading: number // degrees, nose direction
  groundspeed: number // knots
  /**
   * Set when `groundspeed` is a seed, not measured from the source's position samples (vNAS sends no speed); absent
   * when it is measured. It says only how the speed came about.
   */
  groundspeedIsSeed?: true
  groundTrack: number | null // degrees, direction of travel (for extrapolation)

  /**
   * True if heading came from actual ADS-B data (true_heading field).
   * False if heading was derived from track or is a fallback value.
   * This is important for distinguishing:
   * - Pushback (slow, but real heading data) → trust the heading
   * - Parked with no data (slow, heading=0 fallback) → derive from position delta
   */
  headingIsTrue: boolean

  // Extended ADS-B data (from RealTraffic, null for VATSIM/vNAS)
  /**
   * On-ground flag from ADS-B transponder.
   * true = on ground, false = airborne, null = unknown.
   * Use this instead of groundspeed threshold when available.
   */
  onGround: boolean | null

  /**
   * Height above the ground under it, in metres, raw as the source reports it (vNAS: the simulator's AGL of the
   * aircraft's reference point, so an aircraft at rest reads its resting height, which varies by type and simulator).
   * Absent for VATSIM and RealTraffic; replay carries what was recorded. Slow vNAS samples from -3 to 16 ft (25 ft for
   * a very tall type, `VERY_TALL_TYPES`) of a type that is not a hovering type teach the aircraft's own resting height and
   * its type's; a sample with `groundspeedIsSeed` set teaches neither. The parked test and the flare use the height
   * over the aircraft's own, else its type's (`heightOverRest`), and the raw height while it has neither. Ground contact
   * and the drawn height use its own, else its type's once two consecutive samples of its own sit within 1 ft of it;
   * until then lane B decides contact.
   */
  heightAboveGround?: number

  /**
   * Pitch angle in degrees.
   * For broadcast source: pre-interpolated pitch from main app.
   * For other sources: null (calculated from vertical rate).
   * Positive = nose up, negative = nose down.
   */
  pitch: number | null

  /**
   * Bank/roll angle in degrees from ADS-B.
   * Positive = right bank, negative = left bank.
   * Use this directly instead of calculating from turn rate when available.
   */
  roll: number | null

  /**
   * Vertical rate in feet per minute from ADS-B (baro_rate).
   * Positive = climbing, negative = descending.
   * Use this instead of calculating from altitude deltas when available.
   */
  verticalRate: number | null

  // Timing
  /**
   * When this position was TRUE, in Unix epoch ms.
   * - VATSIM: server's `update_timestamp` (NTP-correct UTC).
   * - vNAS: Rust `SystemTime::now()` at UDP receipt on the host machine.
   * - RealTraffic: API `apiTimestamp` (server clock).
   *
   * All sources land in Unix epoch ms, but they come from different machines.
   * Cross-source bracketing (`findBracketingObservations`) assumes those clocks
   * are roughly NTP-synchronised: a timeline is ordered by this time, so a host with a
   * clock drifted by tens of seconds puts its samples in the wrong place among another
   * source's. This is intentional: defending against arbitrary clock skew would mean
   * discarding the per-source `observedAt` information that the displayDelay buffer
   * relies on for accurate interpolation.
   */
  observedAt: number
  /**
   * The feed's own time when it gave the answer this position came in, in Unix epoch ms: the same for every position of
   * an answer, however old. Set by the ADS-B adapter; the source's clock (`stores/timeline/sourceClock.ts`) reads it.
   */
  answeredAt?: number
  /** When we received this data (Date.now()) in ms since epoch */
  receivedAt: number
  /**
   * How long one round of the source's poller took when it gave this (ms): the time in which each of its airports has its
   * turn. Only RealTraffic and ADS-B reports carry it, once it is known.
   */
  roundMs?: number
  /**
   * How far behind the source's clock its aircraft were drawn when the window that polls received this (ms). Set by that
   * window's clock (`stores/timeline/sourceClock.ts`) on ADS-B samples, for the windows they are sent to and for what a
   * replay works out from a sample alone.
   */
  drawnDelayMs?: number

  /**
   * Set in a recording on the last sample of a run that a source drop or the aircraft's removal ended; no live timeline
   * holds it. `at` is the instant the run ended, on the clock of `observedAt`: past the sample for an aircraft that stood when it ended.
   * `gone` says that the aircraft was removed with it.
   */
  sourceEnd?: { at: number; gone: boolean }

  // Source
  source: AircraftDataSource

  /**
   * Display delay that was appropriate when this observation was created.
   * Used for interpolation to prevent position jumps when source changes.
   * Value in milliseconds.
   */
  displayDelay: number
}

/**
 * Metadata associated with an aircraft (non-positional data)
 */
export interface AircraftMetadata {
  cid: number
  aircraftType: string | null
  transponder: string
  departure: string | null
  arrival: string | null
  /**
   * True if this is a parked aircraft from RealTraffic parkedtraffic query.
   * Parked aircraft have been stationary for 10min-24h.
   */
  isParked?: boolean
}

/**
 * The metadata of an aircraft that ADS-B reports, kept apart from what every other source gives of the same callsign, since
 * under one callsign they are seldom one aircraft.
 */
export interface MetadataBySource {
  adsb?: AircraftMetadata
  others?: AircraftMetadata
}

/**
 * Merge aircraft metadata, preserving valuable data from VATSIM when vNAS provides positions.
 *
 * vNAS provides frequent position updates but lacks flight plan data (cid, transponder,
 * departure, arrival). VATSIM provides this data but only every 15 seconds.
 * This function ensures we keep VATSIM's flight plan data while using vNAS for positions.
 *
 * Priority rules:
 * - cid: Prefer non-zero (VATSIM provides real CID, vNAS always sends 0)
 * - transponder: Prefer non-empty (VATSIM provides squawk, vNAS sends '')
 * - departure/arrival: Prefer non-null (from VATSIM flight plan)
 * - aircraftType: Prefer non-null, incoming takes precedence if both exist
 * - isParked: Preserve existing value if incoming doesn't specify
 */
export function mergeAircraftMetadata(
  existing: AircraftMetadata | undefined,
  incoming: AircraftMetadata,
): AircraftMetadata {
  if (!existing) {
    return incoming
  }

  return {
    // Prefer non-zero CID (VATSIM provides real CID, vNAS sends 0)
    cid: incoming.cid !== 0 ? incoming.cid : existing.cid,

    // Prefer non-empty transponder (VATSIM provides squawk, vNAS sends '')
    transponder: incoming.transponder !== '' ? incoming.transponder : existing.transponder,

    // Prefer non-null departure/arrival (from VATSIM flight plan)
    departure: incoming.departure ?? existing.departure,
    arrival: incoming.arrival ?? existing.arrival,

    // Prefer non-null aircraftType, incoming takes precedence if both exist
    aircraftType: incoming.aircraftType ?? existing.aircraftType,

    // Preserve isParked if incoming doesn't specify
    isParked: incoming.isParked ?? existing.isParked,
  }
}

/**
 * State for dynamic display delay calculation per aircraft.
 * Tracks observation intervals to adaptively minimize delay while
 * ensuring enough buffer for interpolation.
 */
export interface DynamicDelayState {
  /** Currently applied delay (ms), smoothed toward target */
  currentDelayMs: number
  /** Target delay calculated from observation intervals (ms) */
  targetDelayMs: number
  /** Timestamp when last delay transition started (for rate limiting decreases) */
  lastUpdateTime: number
  /** Recent observation intervals (ms), used to calculate target delay */
  intervalHistory: number[]
  /**
   * Extra delay added when extrapolation was detected (ms).
   * This bumps the delay immediately when we had to extrapolate,
   * ensuring we don't extrapolate again on the next frame.
   * Decays over time as observations arrive reliably.
   */
  extrapolationBumpMs: number
  /**
   * A vNAS drop's hold: live only, absent when there is none. Never written to a replay export.
   */
  dropHold?: DropHold
  /**
   * The display-time anchor offset the last live frame drew with: its display time less its time, plus the delay the
   * next frame uses, so a backward anchor change is carried from it. Live only, absent until a live frame sets it; a
   * frame outside live playback leaves the whole delay state untouched. Never written to an export.
   */
  lastAnchorOffsetMs?: number
  /**
   * The offset of the source's clock (`stores/timeline/sourceClock.ts`) at the last live frame, when that frame drew the
   * aircraft by it; absent when it did not. Unlike `lastAnchorOffsetMs` a drop hold does not move it. Never written to
   * an export.
   */
  lastClockOffsetMs?: number
  /** The delay that frame drew the aircraft with behind that clock, set and absent as `lastClockOffsetMs` is */
  lastClockDelayMs?: number
  /**
   * The display time the last live frame drew with, where a drop freezes it. Live only, absent until a live frame sets
   * it; a frame outside live playback leaves it untouched. Never written to an export.
   */
  lastDisplayTime?: number
  /**
   * Where, and with what heading (degrees), the last live frame drew the aircraft: a new report's ease, a drop's hold
   * point and the ease toward it start here, never at a
   * position a buffer-replay frame drew. Live only, absent until a live frame sets it; a frame outside live playback
   * leaves it untouched. Never written to an export.
   */
  lastDrawnPosition?: { latitude: number; longitude: number; altitude: number; heading: number }
  /**
   * The height above ground (m) the last live frame drew the aircraft at, set and cleared with `lastDrawnPosition`; absent
   * when that frame had none. Never written to an export.
   */
  lastDrawnHeightM?: number
}

/**
 * Where a vNAS drop (hub disconnect or session end) holds an aircraft whose VATSIM pilot record is older by observed
 * time than its last vNAS sample: drawn first, ahead of the stored reports observed after it, until display time
 * reaches the first of those or VNAS_PREFERENCE_THRESHOLD_MS has passed since the drop.
 */
export interface DropHold {
  /**
   * The aircraft's last vNAS sample before the drop, or, for an aircraft already drawn past that sample, the sample
   * moved to where and when the last frame drew it, so neither moves back. Never stored in its timeline.
   */
  point: AircraftObservation
  /** When the drop happened (ms, the host clock) */
  since: number
}

/**
 * Complete timeline for a single aircraft.
 * Contains a ring buffer of observations and current metadata.
 */
export interface AircraftTimeline {
  callsign: string

  /** Ring buffer of observations by `observedAt`, oldest first; samples of one time stand in the order received */
  observations: AircraftObservation[]

  /** Metadata of every source but ADS-B, or ADS-B's own while no other source has samples */
  metadata: AircraftMetadata

  /** Set while ADS-B has samples in the timeline: what a frame drawn from either is given (`drawnMetadata`) */
  metadataBySource?: MetadataBySource

  /** Most recent data source (determines display delay) */
  lastSource: AircraftDataSource

  /** When we last received any data for this aircraft */
  lastReceivedAt: number

  /**
   * When a VATSIM report too old to store last named this aircraft (its receivedAt), or null when none has. Live state
   * that only the prune rule reads: replay and diagnostic exports leave it out.
   */
  lastListedAt: number | null

  /**
   * Set on a recorded timeline that is drawn from all its samples, without the preference for recent vNAS: each one of an
   * instant replay, and an imported one with tracks, with a `sourceEnd` in it or with vNAS and another source in it. Never
   * written to a file; no live timeline has it.
   */
  drawnWhole?: true

  /**
   * Set on a recorded timeline of an instant replay: how far its display time lies behind now, by time, in place of the
   * lag of the oldest on-time sample of its long list and of the display delay live has now. Written to a file, and read
   * from it, only together with `drawnTrack`; no live timeline has it.
   */
  lagTrack?: LagPoint[]

  /**
   * Set on a recorded timeline with ADS-B samples, in an instant replay and in a file: which aircraft of the callsign live
   * drew when, in place of working that out from the samples. No live timeline has it.
   */
  drawnTrack?: DrawnPoint[]
}

/** Of two aircraft of one callsign, the one of ADS-B's samples or the one of the other sources' */
export type DrawnAircraft = 'adsb' | 'other'

/**
 * Which aircraft of a callsign live drew from a moment on, until the next such point. The first is of the first ADS-B sample:
 * before it live had none, and a recording is played there as one without ADS-B samples is.
 */
export interface DrawnPoint {
  /** The frame's now (ms) */
  at: number
  /**
   * Null while the callsign was not there: the end of a presence. `undrawn` while it was there but left out, with a single
   * report that moves (`stores/timeline/loneReport.ts`)
   */
  source: DrawnAircraft | 'undrawn' | null
}

/** How far display time lies behind now at one moment, on a straight line to the next such point */
export interface LagPoint {
  /** The frame's now (ms) */
  at: number
  lagMs: number
}

/** Heights above ground (metres) of the run of samples contact is entered on while an aircraft has no resting height */
export interface SettleRun {
  lowest: number
  /** The second-lowest sample's height; the provisional resting height is taken from it */
  secondLowest: number
  highest: number
}

/** Heights above ground (metres) of two consecutive samples of the drawn list */
export interface HeightPair {
  newest: number
  previous: number
}

/** The run of samples a raised rest is taken from: heights above ground (metres) and speed */
export interface RaisedRestRun extends SettleRun {
  /**
   * The higher of the highest groundspeed of the run's samples but the oldest and the straight-line speed from its
   * oldest sample to its newest (knots). After a silence the reported groundspeed is a seed, not a measurement
   */
  maxSpeedKts: number
}

/** What contact over a raised rest reads of the samples up to the bracket's newest readable one, the end sample */
export interface RaisedRestInput {
  /** Groundspeed of the end sample (knots) */
  endSpeedKts: number
  /** Observed time of the end sample (ms) */
  endAt: number
  /**
   * The shortest run of at least 2 samples ending at the end sample that spans at least RAISED_REST_SPAN_MS; undefined
   * when the samples do not span it or one in it carries no height
   */
  run: RaisedRestRun | undefined
  /** Second-lowest height of the last 3 samples (metres); undefined with fewer, or when one carries no height */
  recentSecondLowest: number | undefined
}

/** Which aircraft a window can draw: those within a radius of its reference position, and the ones it always keeps */
export interface DrawRange {
  /** Reference position (degrees) */
  latitude: number
  longitude: number
  radiusNM: number
  /** Callsigns kept at any distance: the aircraft a viewport follows */
  keepCallsigns: ReadonlySet<string>
}

/**
 * Result of timeline interpolation/extrapolation.
 * Contains the computed position and debug info.
 * This is converted to the full InterpolatedAircraftState by the rendering layer.
 */
export interface TimelineInterpolationResult {
  callsign: string

  // Interpolated/extrapolated position
  latitude: number
  longitude: number
  altitude: number // meters
  heading: number
  groundspeed: number
  groundTrack: number | null
  /**
   * Groundspeed of the newest observation (knots), as reported. Differs from `groundspeed` while an aircraft is
   * held standing still at its first report.
   */
  reportedGroundspeed: number

  // Extended ADS-B data (passed through from observations when available)
  /**
   * On-ground flag for drawing, from the source's ground flag (ADS-B ground bit, vNAS 50/80 ft flag).
   * true = on ground, false = airborne, null = unknown. Null when the flag comes from a vNAS observation
   * and the result has no height above ground: the vNAS flag is for labels only.
   */
  onGround: boolean | null

  /**
   * Whether the ground flag source reports the aircraft airborne (`onGround === false`) and the sample before it in
   * the drawn list does not report it on ground (`onGround !== true`, or there is none). Two consecutive airborne
   * samples are needed whatever the poll interval, so one wrong sample between on-ground ones never counts. False when
   * the result has a height above ground, or the flag source is a vNAS sample (its flag is for labels only).
   */
  reportedAirborne: boolean

  /**
   * Height above ground in metres at the displayed instant: lerped between two samples that carry it, the last
   * sample's while extrapolating or held. Null for sources without it, and once the samples carrying it are older
   * than `VNAS_PREFERENCE_THRESHOLD_MS`, except for a hovering type in a still hover, whose last height goes on.
   */
  heightAboveGround: number | null

  /**
   * The ground's height in the source's own world at the displayed instant (m, ellipsoidal): the reported altitude less
   * the height above ground, from the samples and never from the drawn altitude, which an ease can hold off. Null for a
   * type that does not hover and while no sample carries a height.
   */
  sourceGroundHeight: number | null

  /**
   * Whether `sourceGroundHeight` is the ground where the aircraft is drawn, not one held from the newest sample past it
   * or from the first one on the way there, nor one between two samples while the aircraft is drawn over 10 m from its
   * place between them, as on the way back from a dropout. A terrain sample is only compared with it later when it was.
   */
  sourceGroundIsCurrent: boolean

  /**
   * The run of height samples contact is entered on while the aircraft has no resting height: the shortest run of the
   * drawn list's samples ending at the bracket's `after` sample (its `before` sample while extrapolating or held) that
   * holds at least DROP_CONTACT_SETTLE_MIN_SAMPLES samples spanning at least DROP_CONTACT_SETTLE_SPAN_MS. Undefined
   * when the samples do not span it or a sample in it carries no height.
   */
  settleRun: SettleRun | undefined

  /**
   * The heights of the sample the settle run ends at and of the sample before it in the drawn list, on which a resting
   * height learned only from the aircraft's type is confirmed. Undefined while the aircraft has its own resting height,
   * and when either sample carries no height or the first has none before it.
   */
  lastTwoHeights: HeightPair | undefined

  /**
   * What contact over a raised rest reads, up to the sample the settle run ends at, whether or not the aircraft has a
   * resting height of its own. Undefined while the result has no height above ground, and before the first drawn sample.
   */
  raisedRestInput: RaisedRestInput | undefined

  /**
   * Whether the bracket's earlier sample shows the aircraft stopped and the bracket's horizontal step is under
   * CONTACT_HOLD_MAX_ARM_STEP_M. The sample is stopped when its last step is under STOPPED_SPEED_KTS and so is the step
   * before it or its speed over the 3 s stop window, or when its step from the previous vNAS sample (however long
   * before) is under STOPPED_SPEED_KTS and that sample is itself stopped; it must still be stored, so the limits are
   * MAX_OBSERVATION_AGE_MS and MAX_OBSERVATIONS_PER_AIRCRAFT. False while extrapolating or held, and for a sample from
   * another source. Always true while the drawn height still eases from a stopped sample to a later one, also once that
   * bracket has ended.
   */
  bracketStartStopped: boolean

  /**
   * Display time less the frame's time (ms). Every move display time makes of its own goes through it: the sample it is
   * anchored to changing (the drawn list switching source), its delay moving (a stopped aircraft's snap included), a
   * live aircraft's carried anchor (DISPLAY_TIME_MIN_RATE) and a drop hold. A move beyond what this moved is a seek.
   */
  displayAnchorOffsetMs: number

  /**
   * Whether a vNAS drop holds the aircraft (`DropHold`): it is drawn from the hold's point, so it is drawn even when
   * that point is the only sample in its drawn list.
   */
  heldAtDrop: boolean

  /**
   * Whether an ADS-B aircraft heard again after a silence is redrawn at another place on this frame, so that nothing of
   * how it was drawn before goes on.
   */
  isRedrawn: boolean

  /** Whether it is drawn from ADS-B samples: a change of that is a change of aircraft, though not of callsign. */
  isFromAdsb: boolean

  /**
   * Pitch angle in degrees (interpolated from observations if available).
   * For broadcast source: pre-interpolated pitch from main app.
   * For other sources: null (calculated by rendering layer from vertical rate).
   */
  pitch: number | null

  /**
   * Bank/roll angle in degrees from ADS-B (interpolated).
   * Positive = right bank, negative = left bank.
   */
  roll: number | null

  /**
   * Vertical rate in feet per minute from ADS-B (interpolated).
   * Positive = climbing, negative = descending.
   */
  verticalRate: number | null

  // Metadata
  cid: number
  aircraftType: string | null
  transponder: string
  departure: string | null
  arrival: string | null

  // Source info
  source: AircraftDataSource

  // Debug/status info
  /** Current display delay being used (ms) */
  displayDelay: number
  /** True if extrapolating beyond last observation */
  isExtrapolating: boolean
  /** Age of the most recent observation (ms since receivedAt) */
  observationAge: number
  /** Number of observations in timeline */
  observationCount: number
  /** The displayTime used for this interpolation */
  displayTime: number
}
