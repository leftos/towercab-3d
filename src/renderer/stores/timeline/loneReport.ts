/**
 * Whether a frame leaves out an aircraft that has one report only and moves (`isLoneMovingReport`).
 *
 * The module imports no store.
 */
import { isLoneMovingReport } from '@/stores/recordedObservations'

interface Callsigns {
  has(callsign: string): boolean
}

/** The callsigns the window drew in its last frame, in any playback mode */
let drawnCallsigns: Callsigns = new Set()

/**
 * Notes which callsigns the window drew in its frame, those within its exact data radius. It hands in what it keeps of them, no
 * copy, so one it takes out between two frames is taken out here too.
 */
export function noteDrawnCallsigns(callsigns: Callsigns): void {
  drawnCallsigns = callsigns
}

/**
 * Forgets the callsigns a buffer replay drew that had no live timeline during it: one back with the updates held meanwhile
 * starts as new. The window takes them out at its next frame, but the held updates are written down before that.
 */
export function forgetReplayOnly(timelines: Callsigns): void {
  const drawn = drawnCallsigns
  drawnCallsigns = { has: (callsign) => timelines.has(callsign) && drawn.has(callsign) }
}

/** What the verdict on a lone report is read from. */
export interface DrawnReports {
  /** How many reports it is drawn from */
  count: number
  /** The speed the newest of them reports (kt) */
  groundspeedKts: number
  /** Whether it is held where a source drop left it, by the one point of that */
  isHeldAtDrop: boolean
}

/**
 * Whether the next frame leaves an aircraft out: it has one moving report, and the window did not draw the callsign last. One
 * drawn then stays with the single report a source drop leaves it, which it is eased to.
 */
export function isLeftOut(callsign: string, { count, groundspeedKts, isHeldAtDrop }: DrawnReports): boolean {
  return isLoneMovingReport(count, groundspeedKts) && !isHeldAtDrop && !drawnCallsigns.has(callsign)
}
