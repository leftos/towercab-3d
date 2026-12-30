/**
 * A clock that goes forward with the drawn aircraft states. What follows an aircraft over time measures its steps
 * by this, not by when it draws: a camera that runs later in the frame, or draws one state twice, would otherwise
 * read a speed the aircraft does not have. For the same reason a playing replay moves the clock by the replay time
 * its states advanced, not by when the frame's callback happened to run.
 */

/** A longer replay step than this is a seek, not playback (ms) */
const MAX_REPLAY_STEP_MS = 1000

/** The frame whose states are being worked out */
export interface InterpolationFrameSource {
  /** The source's time of the frame (ms) */
  time: number
  /** The playback speed while a replay is playing, null live or paused */
  replaySpeed: number | null
}

let clockMs = 0
let lastNowMs = 0
let lastSource: InterpolationFrameSource = { time: 0, replaySpeed: null }

/** The page time the replay played through since the last frame (ms), or null when playback does not tell it */
function replayStep({ time, replaySpeed }: InterpolationFrameSource): number | null {
  if (replaySpeed === null || replaySpeed !== lastSource.replaySpeed) return null
  const advanced = (time - lastSource.time) / replaySpeed
  return advanced > 0 && advanced <= MAX_REPLAY_STEP_MS ? advanced : null
}

/** Records that the drawn states are being worked out now */
export function noteInterpolationFrame(source: InterpolationFrameSource): void {
  const now = performance.now()
  clockMs += replayStep(source) ?? now - lastNowMs
  lastNowMs = now
  lastSource = source
}

/** The clock at the last interpolation frame (ms), 0 before the first */
export function interpolationFrameMs(): number {
  return clockMs
}
