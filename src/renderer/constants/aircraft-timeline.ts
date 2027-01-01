/**
 * Aircraft Timeline Constants
 *
 * Configuration for the unified per-aircraft timeline interpolation system.
 */

import type { AircraftDataSource } from '../types/aircraft-timeline'

/**
 * Display delays per data source in milliseconds.
 *
 * These determine how far "behind real-time" aircraft are displayed.
 * The delay ensures we have enough observations for smooth interpolation.
 *
 * - VATSIM: 15s snapshots, need at least one full interval of history
 * - vNAS: 1Hz updates, just need a couple seconds of history
 * - RealTraffic: ~2s polls with 1.5-4.5s apiDelta, need ~5s for P90 coverage
 * - ADS-B: positions every 2 s, about 1 s old, need ~5 s
 */
export const SOURCE_DISPLAY_DELAYS: Record<AircraftDataSource, number> = {
  vatsim: 17000, // 17 seconds (15s updates + 1s poll + 1s jitter buffer)
  vnas: 1500, // 1.5 seconds (1Hz updates, just need minimal buffer)
  realtraffic: 5000, // 5 seconds
  adsb: 5000, // 5 seconds
  replay: 0, // No delay for replay - we're scrubbing through historical data
  broadcast: 50, // 50ms for inset broadcasts (~30-60Hz, need 2 observations for interpolation)
}

/**
 * The sources whose aircraft are all drawn at one moment: always the source's one delay behind its
 * clock, both held in `stores/timeline/sourceClock.ts`, whatever the intervals between an aircraft's samples. That delay is
 * the one in SOURCE_DISPLAY_DELAYS, and longer with a long round of the poller.
 */
export const FIXED_DELAY_SOURCES: ReadonlySet<AircraftDataSource> = new Set<AircraftDataSource>(['adsb'])

/** How long an answer counts toward the source's clock, whose offset is the largest among them (ms). */
export const SOURCE_CLOCK_WINDOW_MS = 60_000

/** How fast the source's clock moves to a new offset, and its delay to a new one (ms per second): under 3 kt of false speed at 140 kt. */
export const SOURCE_CLOCK_RATE_MS_PER_S = 20

/** Up to this long after the source's first answer, its clock takes a new offset at once (ms). */
export const SOURCE_CLOCK_START_MS = 5000

/** An offset this much over the clock's, or two answers this much under it, show that the PC's clock was set (ms). */
export const SOURCE_CLOCK_STEP_MS = 2000

/**
 * Maximum age of observations in an aircraft's live timeline (ms).
 *
 * Observations older than this are pruned, since every live frame and update
 * passes over the list. The replay buffer keeps them for its own duration
 * (`stores/droppedSamples.ts`).
 *
 * 5 minutes provides:
 * - VATSIM (15s intervals): ~20 observations
 * - vNAS (1Hz): ~300 observations
 * - RealTraffic (~2s): ~150 observations
 */
export const MAX_OBSERVATION_AGE_MS = 5 * 60 * 1000 // 5 minutes

/**
 * Hard cap on observations in an aircraft's live timeline as a safety limit.
 *
 * Even with time-based pruning, we cap the count to prevent unbounded
 * growth if timestamps are corrupted or clock skew occurs.
 * At 1Hz for 5 minutes = 300, so 400 provides some headroom.
 */
export const MAX_OBSERVATIONS_PER_AIRCRAFT = 400

/**
 * Maximum extrapolation time before clamping (ms).
 *
 * If we're extrapolating beyond this duration, something is wrong
 * (aircraft stopped updating). We clamp extrapolation to prevent
 * aircraft from flying off into the distance.
 */
export const MAX_EXTRAPOLATION_TIME = 30000 // 30 seconds

/**
 * How far past the draw radius (NM, whatever the radius) an aircraft's position is still worked out. The range test
 * reads its newest report, which the drawn position trails by at most speed x time: 8.75 NM at 700 kt and 45 s.
 */
export const DRAW_RANGE_MARGIN_NM = 10

/**
 * Time without any updates before removing aircraft from the timeline (ms).
 *
 * If we haven't received ANY data for this long, the aircraft is
 * considered gone (disconnected, out of range, etc.), unless VATSIM still lists it
 * (LISTED_AIRCRAFT_TIMEOUT_MS).
 */
export const AIRCRAFT_TIMEOUT = 30000 // 30 seconds

/**
 * Time without stored data before removing an aircraft VATSIM still lists (ms).
 *
 * VATSIM lists an aircraft while a report too old to store named it within AIRCRAFT_TIMEOUT. The first report newer
 * than the last vNAS sample can arrive over 30 s after it, so a listed aircraft gets this long; one whose newest
 * sample is stopped stays for as long as it is listed.
 */
export const LISTED_AIRCRAFT_TIMEOUT_MS = 60000 // 60 seconds

/**
 * How long to prefer vNAS observations over VATSIM for interpolation (ms).
 *
 * When vNAS data exists within this threshold, interpolation uses only vNAS
 * observations. After this period without vNAS updates (e.g., for idle/parked
 * aircraft), we fall back to VATSIM observations.
 *
 * VATSIM observations are always added to keep the timeline alive, but they're
 * only used for interpolation when vNAS data is stale.
 */
export const VNAS_PREFERENCE_THRESHOLD_MS = 30000 // 30 seconds

/**
 * Ground contact is entered below this height over the aircraft's resting height, its own else its type's (3 ft).
 * While the aircraft has neither, lane B decides contact instead (`DROP_CONTACT_*`) over a provisional resting height
 * by the same rule; it also takes this as the most a settled run of samples may move and as the move that turns its
 * descent memory.
 */
export const CONTACT_ENTER_HEIGHT_METERS = 3 * 0.3048

/**
 * Ground contact is left above this height over the aircraft's resting height, its own else its type's (5 ft); a
 * stopped vNAS sample at or below it is parked. While the aircraft has neither, the parked test takes the raw height.
 */
export const CONTACT_EXIT_HEIGHT_METERS = 5 * 0.3048

/** A vNAS sample under this groundspeed (kt) is a resting-height sample for its aircraft and its type */
export const RESTING_HEIGHT_MAX_GROUNDSPEED_KTS = 5

/** A vNAS sample below this raw height above ground (-3 ft) is never a resting-height sample */
export const RESTING_HEIGHT_MIN_SAMPLE_METERS = -3 * 0.3048

/**
 * A vNAS sample above this raw height above ground (16 ft) is never a resting-height sample, unless of a very tall type
 */
export const RESTING_HEIGHT_MAX_SAMPLE_METERS = 16 * 0.3048

/**
 * A vNAS sample of a very tall type (`VERY_TALL_TYPES`) above this raw height (25 ft) is never a resting-height sample
 */
export const RESTING_HEIGHT_MAX_TALL_SAMPLE_METERS = 25 * 0.3048

/** Type codes whose aircraft may rest above 16 ft, so they learn a resting height up to 25 ft */
export const VERY_TALL_TYPES: ReadonlySet<string> = new Set([
  'MD11',
  'B744',
  'B748',
  'A388',
  'A124',
  'C5M',
  'B742',
  'B743',
  'B74S',
  'BLCF',
  'A225',
  'C5',
])

/** Resting-height samples kept per aircraft and per aircraft type; the resting height is a middle one of them */
export const RESTING_HEIGHT_SAMPLE_WINDOW = 9

/** Samples one aircraft may hold in its type's window, so that one parked aircraft cannot fill it */
export const RESTING_HEIGHT_MAX_SAMPLES_PER_CALLSIGN = 3

/** Resting-height samples an aircraft or a type needs before its resting height is learned */
export const RESTING_HEIGHT_MIN_SAMPLES = 3

/**
 * A resting height learned only from other aircraft of the type decides an aircraft's contact once two consecutive
 * height samples of its own sit within this of it (1 ft)
 */
export const TYPE_REST_CONFIRM_MAX_OFFSET_METERS = 1 * 0.3048

/** The two samples that confirm a type's resting height differ by no more than this (0.5 ft) */
export const TYPE_REST_CONFIRM_MAX_STEP_METERS = 0.5 * 0.3048

/** While an aircraft has no resting height, contact is entered only at or below this raw height (16 ft) */
export const DROP_CONTACT_MAX_HEIGHT_METERS = 16 * 0.3048

/**
 * While an aircraft has no resting height, contact is left above this raw height (25 ft); out of contact, the share of
 * its provisional resting height taken off the drawn height fades from all of it here to none at
 * DROP_CONTACT_REST_DROP_HEIGHT_METERS
 */
export const DROP_CONTACT_EXIT_HEIGHT_METERS = 25 * 0.3048

/**
 * While an aircraft has no resting height, its provisional resting height is dropped above this raw height (100 ft);
 * out of contact, so is a confirmed type resting height
 */
export const DROP_CONTACT_REST_DROP_HEIGHT_METERS = 100 * 0.3048

/**
 * While an aircraft has no resting height, contact is entered on the shortest run of its height samples ending at the
 * bracket's newest readable sample that holds at least DROP_CONTACT_SETTLE_MIN_SAMPLES samples spanning at least this
 * long (ms)
 */
export const DROP_CONTACT_SETTLE_SPAN_MS = 2500

/** The fewest height samples in the run contact is entered on while an aircraft has no resting height */
export const DROP_CONTACT_SETTLE_MIN_SAMPLES = 3

/**
 * Display time going back or jumping forward more than this (ms) is a seek. While an aircraft has no resting height, a
 * seek drops its provisional resting height and restarts its contact as at first sight; with or without one, a seek
 * clears its contact hold (CONTACT_HOLD_MS), and one going back also its raised rest. The part of a display-time move that its offset's change explains
 * (`displayAnchorOffsetMs`, as when the drawn list switches source or a stopped aircraft's delay snaps) is not a seek
 */
export const DROP_CONTACT_SEEK_MS = 2000

/**
 * An aircraft that leaves contact on a bracket whose earlier sample shows it stopped is held in contact. A held
 * aircraft leaves contact only once its height has stayed over the contact exit height this long (ms) of display
 * time, so a short burst of high samples (a simulator reposition or reload) never lifts a parked aircraft. The hold of
 * a named fixed-wing aircraft goes on past it while it is slow and low (RAISED_REST_MAX_SPEED_KTS)
 */
export const CONTACT_HOLD_MS = 5000

/**
 * A contact hold arms only on a bracket whose horizontal step is under this (m). A parked aircraft's reload burst moves
 * it a few metres (FDX772's burst bracket moved about 8 m); one repositioned further away (onto final, say) leaves
 * contact as the source says. An estimate: real reload positions were never logged
 */
export const CONTACT_HOLD_MAX_ARM_STEP_M = 500

/**
 * While an aircraft has no resting height, a change of contact eases its drawn height over this long (ms); so does
 * entering contact over a raised rest
 */
export const DROP_CONTACT_EASE_MS = 1000

/**
 * As an aircraft leaves the ground, what is left between its drawn height and the height it heads for closes over this
 * long for each metre of it (ms), so closing it adds at most 3 m/s to the climb up to the gap LIFTOFF_EASE_MAX_MS
 * stands for
 */
export const LIFTOFF_EASE_MS_PER_METER = 500

/** The gap of a liftoff closes over at least this long (ms), however small it is */
export const LIFTOFF_EASE_MIN_MS = 250

/** The gap of a liftoff closes over at most this long (ms), so a wrong height does not last through the climb */
export const LIFTOFF_EASE_MAX_MS = 3000

/** A gap over this (m) as an aircraft leaves the ground is a seek, not a liftoff, and closes within a few frames */
export const LIFTOFF_EASE_MAX_GAP_METERS = 30

/**
 * A named fixed-wing aircraft under this speed (kt) is not flying. While it is, and no higher than
 * RAISED_REST_MAX_HEIGHT_METERS, a contact hold does not end at CONTACT_HOLD_MS, a steady wrong height is taken as its
 * raised rest and contact over that rest is not left. An estimate between the fastest taxi and the slowest flight seen
 */
export const RAISED_REST_MAX_SPEED_KTS = 25

/** The run of samples a raised rest is taken from spans at least this long (ms) */
export const RAISED_REST_SPAN_MS = 5000

/** Above this raw height (100 ft) an aircraft is never taken as standing: no raised rest, no hold past CONTACT_HOLD_MS */
export const RAISED_REST_MAX_HEIGHT_METERS = 100 * 0.3048

/**
 * Out of contact, what a raised rest takes off the drawn height beyond the aircraft's own resting height is all taken
 * off up to this height over the raised rest (50 ft), then fades to none at RAISED_REST_FADE_END_METERS
 */
export const RAISED_REST_FADE_START_METERS = 50 * 0.3048

/** Over this height above it (200 ft) a raised rest takes nothing more off the drawn height, and ends */
export const RAISED_REST_FADE_END_METERS = 200 * 0.3048

/** Time over which an aircraft's drawn height eases when its resting height (its own, else its type's) changes (ms) */
export const RESTING_HEIGHT_EASE_MS = 250

/**
 * Span of vNAS samples over which a sample's own speed is measured (ms).
 *
 * The speed is the distance from the sample at or just before this long earlier to the sample, over the time
 * between them. Under STOPPED_SPEED_KTS the sample marks a stop: the silence after it is parking. A span rather
 * than the last two samples, because vNAS can repeat a position for a moving aircraft.
 *
 * Also the least span of a trailing run of still steps that makes an aircraft's newest sample a stopped one for the
 * display-delay and prune rules, however far apart its samples are.
 */
export const VNAS_STOP_WINDOW_MS = 3000 // 3 seconds

/**
 * vNAS deliveries this soon (ms) after the newest sample at its exact position, or at an older sample's exact position,
 * repeat a sample already received (overlapping subscriptions deliver a sample several times, sometimes late).
 */
export const REPEAT_DELIVERY_MAX_MS = 900

/**
 * A gap this long (ms) between vNAS samples restarts the groundspeed measurement: the sample after it is stored with a
 * seeded speed, not a measured one
 */
export const SPEED_GAP_MS = 5000

/** A vNAS aircraft drawn on at or over this (kt) is not taxiing: the highest taxi speed in the Boeing 737 FCTM */
export const SAMPLES_END_MAX_SPEED_KTS = 30

/**
 * A vNAS aircraft that gained this much speed (kt) over VNAS_STOP_WINDOW_MS (3 s) is on a takeoff roll, not taxiing,
 * while its last step is still faster than its stored speed
 */
export const SAMPLES_END_MAX_GAIN_KTS = 4

/**
 * A last step counts as faster than the stored speed only by more than this (kt): vnasStore and the timeline measure the
 * same two points with constants 1.000004 apart, so equal speeds never compare as equal
 */
export const SAMPLES_END_MIN_STEP_LEAD_KTS = 0.01

/** A taxiing aircraft whose samples end moves on this long (ms): covers every recorded dropout in which it carried on */
export const SAMPLES_END_GRACE_MS = 1000

/** After the grace a taxiing aircraft slows to a stand over this long (ms): an estimate, 2.6 m/s^2 from 15 kt */
export const SAMPLES_END_RAMP_MS = 3000

/**
 * A last step slower than the one before by more than this (kt) is a repeated position delivered late, not braking:
 * the largest real drop recorded is 7.1 kt
 */
export const SAMPLES_END_MAX_STEP_DROP_KTS = 10

/**
 * An interval between two samples of one source up to this long (ms) counts toward the display-delay statistics
 * whether or not the aircraft moved across it.
 *
 * A longer interval counts only when the aircraft moved across it (STOPPED_SPEED_KTS for vNAS and the other sources,
 * VATSIM_MOVING_MIN_SPEED_KTS for VATSIM), so a hold does not raise the delay.
 */
export const CADENCE_ANY_MOTION_MAX_MS = 3000 // 3 seconds

/**
 * vNAS's sample period (ms): 1 Hz, the rate at which vNAS sends a moving aircraft's position (the 1 Hz UDP stream of
 * the vNAS integration, against VATSIM's 15 s feed).
 *
 * While an aircraft's newest sample is stopped, an interval between two vNAS samples it stood still across counts
 * toward the display-delay statistics as this when it is at most VNAS_PREFERENCE_THRESHOLD_MS (30 s) long, and the
 * target is at least this plus
 * DYNAMIC_DELAY_JITTER_BUFFER_MS: vNAS sends a parked aircraft's samples at irregular gaps, which are not its cadence.
 */
export const VNAS_CADENCE_MS = 1000

/**
 * Speed (kt), measured from the two reports' positions, at or over which an interval between two VATSIM reports longer
 * than CADENCE_ANY_MOTION_MAX_MS counts toward the display-delay statistics. Higher than STOPPED_SPEED_KTS because a VATSIM
 * snapshot taken during a stop can sit short of where the aircraft came to rest.
 */
export const VATSIM_MOVING_MIN_SPEED_KTS = 5

/**
 * Minimum time between observations to consider them distinct (ms).
 *
 * If two observations arrive within this window, we might skip one
 * to avoid cluttering the timeline with near-duplicate data.
 */
export const MIN_OBSERVATION_INTERVAL = 100 // 100ms

/**
 * The most by which `observedAt - receivedAt` differs between two vNAS samples that arrive late in a row because the
 * host's clock was set back (ms). A step moves both by the same amount, so what is left is receive jitter; packets that
 * are really late were held up for different times.
 */
export const CLOCK_STEP_OFFSET_TOLERANCE_MS = 300

/**
 * How often to prune stale aircraft from the timeline store (ms).
 */
export const PRUNE_INTERVAL = 10000 // 10 seconds

// ============================================================================
// Dynamic Display Delay Constants
// ============================================================================
// These control the adaptive delay system that minimizes latency while
// ensuring we always have enough observations to interpolate (not extrapolate).

/**
 * Number of recent observation intervals to track when calculating
 * the dynamic display delay. We use the maximum interval in this window
 * to ensure we always have buffer for the worst recent case.
 */
export const DYNAMIC_DELAY_INTERVAL_WINDOW = 5

/**
 * Safety margin added on top of the maximum observed interval (ms).
 * This provides buffer for network jitter and timing variations.
 */
export const DYNAMIC_DELAY_JITTER_BUFFER_MS = 150

/**
 * Minimum dynamic display delay (ms).
 * Even with very fast updates, we need some buffer for smooth rendering.
 */
export const DYNAMIC_DELAY_MIN_MS = 150

/**
 * Maximum dynamic display delay (ms).
 * Cap for sporadic updates - beyond this, we accept extrapolation.
 */
export const DYNAMIC_DELAY_MAX_MS = 20000

/**
 * Minimum observations needed before switching from the source's display delay
 * (the observation's displayDelay, else SOURCE_DISPLAY_DELAYS) to the delay
 * measured from observation intervals. Need at least 3 to have 2 intervals.
 */
export const DYNAMIC_DELAY_MIN_OBSERVATIONS = 3

/**
 * Maximum rate at which delay can decrease (ms per second).
 * Prevents position jumps when delay shrinks too fast. At 100 ms per second the aircraft plays at 1.1x
 * while the delay shrinks, so a new VATSIM aircraft's drop from 17 s to about 15.15 s takes about 18 s.
 */
export const DYNAMIC_DELAY_MAX_DECREASE_RATE = 100

/**
 * Rate at which the delay decreases (ms per second) while the aircraft's newest sample is stopped. A parked aircraft
 * is drawn at rest whatever the delay, so a delay left high by a still gap or a dropout falls within seconds.
 */
export const DYNAMIC_DELAY_STOPPED_DECREASE_RATE = 1000

/**
 * Maximum rate at which delay can increase (ms per second).
 * Without this, source flips like vNAS→VATSIM (target jumps from ~1.2s to ~15s
 * because the interval window now sees 15s VATSIM gaps) would snap displayTime
 * backwards by ~14s in a single frame. A rising delay plays the aircraft slower
 * than real time, so it stops guessing ahead instead of jumping; at 500 ms per
 * second that ~14s catch-up takes about 28s, against about 140s when the rise
 * matched the 100 ms per second decrease cap.
 */
export const DYNAMIC_DELAY_MAX_INCREASE_RATE = 500

/**
 * Most elapsed time one delay transition counts (ms). A frame gap longer than this (a hidden tab, a return to
 * live from buffer replay) moves the delay by this much worth of the rate limit, not by the whole gap: 100 ms
 * when the delay falls, 500 ms when it rises. Frames at 1 fps or faster ease at the full rate.
 */
export const DYNAMIC_DELAY_MAX_ELAPSED_MS = 1000

/**
 * Slowest rate (displayed ms per wall-clock ms) at which a live aircraft's display time runs while its lag behind now
 * grows: a backward change of its display-time anchor (a vNAS drop, the vNAS-silence switch to VATSIM, a prune) slows
 * display time to this until the new lag is reached, instead of stepping it back. A forward change is instant.
 */
export const DISPLAY_TIME_MIN_RATE = 0.5

/**
 * How long (ms) the gap closes between where a drop hold that expired drew an aircraft and where its reports put it,
 * while it moves on at its speed. One VATSIM cadence, so the next report's reconciliation takes over before it ends.
 */
export const DROP_HOLD_RELEASE_MS = 15000

/** The gap to a new report closes at this share of flight speed: an estimate that reads as drift, not as a jump */
export const REPORT_EASE_SPEED_SHARE = 0.25

/** The gap to a new report closes over at least this long (ms): an estimate that keeps a small correction unseen */
export const REPORT_EASE_MIN_MS = 3000

/** The gap to a new report closes over at most this long (ms): an estimate, one VATSIM cadence */
export const REPORT_EASE_MAX_MS = 15_000

/** A gap longer than this much flight (ms) is not closed, the aircraft is redrawn: an estimate no recorded case reaches */
export const REPORT_REDRAW_GAP_MS = 15_000

/** The same for the part of a gap behind the aircraft, which would slow it too far: an estimate no recorded case reaches */
export const REPORT_REDRAW_BEHIND_MS = 7500

/** Slowest speed (m/s) a gap is measured against, so one closes for a standing aircraft too: an estimate, a brisk taxi */
export const REPORT_EASE_MIN_SPEED_MPS = 10

/** Over the groundspeed (kt), the turn (degrees a second) a heading closes at: a coordinated turn at 30 degrees of bank */
export const REPORT_EASE_TURN_DEG_KT_PER_S = 630

/** Slowest limit (degrees a second) on the turn a heading closes at, for a fast report: a standard-rate turn */
export const REPORT_EASE_SLOWEST_TURN_LIMIT_DEG_PER_S = 3

/** Fastest limit (degrees a second) on the turn a heading closes at, for a slow report: an estimate, a taxiing turn */
export const REPORT_EASE_FASTEST_TURN_LIMIT_DEG_PER_S = 12

/** Fastest climb or descent (m/s) while the height closes on a new report's: 4,000 ft/min, an estimate, a brisk climb */
export const REPORT_EASE_MAX_CLIMB_MPS = (4000 * 0.3048) / 60

/** A height gap over this (m) is not closed, the aircraft is redrawn: 3,000 ft, an estimate, 45 s at the fastest climb */
export const REPORT_REDRAW_HEIGHT_M = 3000 * 0.3048

/**
 * Amount added to the delay target when extrapolation is detected (ms).
 * The delay rises toward the raised target at DYNAMIC_DELAY_MAX_INCREASE_RATE, so at 500 ms per second the
 * full bump takes 0.4 s to apply; until then the aircraft may keep extrapolating.
 */
export const DYNAMIC_DELAY_EXTRAPOLATION_BUMP_MS = 200

/**
 * Rate at which the extrapolation bump decays (ms per second).
 * After an extrapolation event, the bump gradually decreases
 * as observations arrive reliably.
 */
export const DYNAMIC_DELAY_EXTRAPOLATION_DECAY_RATE = 100
