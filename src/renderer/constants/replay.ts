/**
 * Replay System Constants
 *
 * Configuration values for the VATSIM data replay system
 */

// ============================================================================
// SNAPSHOT CONFIGURATION
// ============================================================================

/**
 * Expected interval between VATSIM updates in milliseconds
 * Snapshots are captured at this rate (every 15 seconds)
 */
export const SNAPSHOT_INTERVAL_MS = 15000

/**
 * Default maximum replay buffer duration in minutes
 * Users can configure this from 1-60 minutes
 */
export const DEFAULT_REPLAY_DURATION_MINUTES = 15

/**
 * Minimum replay buffer duration in minutes
 */
export const MIN_REPLAY_DURATION_MINUTES = 1

/**
 * Maximum replay buffer duration in minutes
 */
export const MAX_REPLAY_DURATION_MINUTES = 60

/**
 * How much longer than the buffer's duration samples are kept (ms), so that an aircraft drawn a display delay behind the
 * start of the buffer still has the samples around it.
 */
export const KEPT_SAMPLES_MARGIN_MS = 2 * 60 * 1000

// ============================================================================
// PLAYBACK CONFIGURATION
// ============================================================================

/**
 * Available playback speed options
 */
export const PLAYBACK_SPEEDS = [0.5, 1, 2, 4] as const

/**
 * Default playback speed (1x = real-time)
 */
export const DEFAULT_PLAYBACK_SPEED = 1

/**
 * Minimum time to show between scrubber updates during playback (ms)
 * Prevents excessive UI updates while maintaining smooth playback
 */
export const PLAYBACK_UI_UPDATE_INTERVAL_MS = 100

// ============================================================================
// MEMORY ESTIMATES
// ============================================================================

/** Heap one recorded sample takes with its place in the list (bytes): a vNAS observation, the one with the most fields */
export const BYTES_PER_RECORDED_SAMPLE = 300

/** Samples recorded in a minute of an aircraft vNAS sends, one a second */
export const VNAS_SAMPLES_PER_MINUTE = 60

/** Samples recorded in a minute of any other aircraft, one per VATSIM update */
export const REPORTS_PER_MINUTE = 60_000 / SNAPSHOT_INTERVAL_MS

/** How many aircraft are recorded, by how often a sample of them comes */
export interface RecordedTraffic {
  /** Those vNAS sends */
  vnas: number
  /** All others */
  other: number
}

/** The traffic a buffer is estimated for while there is none: every VATSIM pilot at a busy hour, as all are recorded */
export const ASSUMED_TRAFFIC: RecordedTraffic = { vnas: 0, other: 1500 }

/**
 * Estimates the memory a full replay buffer uses.
 *
 * Args:
 *   durationMinutes: The buffer's duration.
 *   traffic: The aircraft recorded.
 *
 * Returns:
 *   The size in MB.
 */
export function estimateReplayMemoryMB(durationMinutes: number, traffic: RecordedTraffic): number {
  const samplesPerMinute = traffic.vnas * VNAS_SAMPLES_PER_MINUTE + traffic.other * REPORTS_PER_MINUTE
  return (durationMinutes * samplesPerMinute * BYTES_PER_RECORDED_SAMPLE) / (1024 * 1024)
}

// ============================================================================
// EXPORT FILE FORMAT
// ============================================================================

/**
 * Current replay export format version
 */
export const REPLAY_EXPORT_VERSION = 2

/**
 * File extension for replay exports (without dot)
 */
export const REPLAY_FILE_EXTENSION = 'json'

/**
 * Suggested file name prefix for replay exports
 */
export const REPLAY_FILE_PREFIX = 'towercab-replay'
