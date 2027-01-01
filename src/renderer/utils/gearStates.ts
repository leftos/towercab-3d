/**
 * What is kept per aircraft of its gear between frames, apart from the controller that draws it, so that clearing it loads
 * no CesiumJS.
 */
import { clearAllSurfaceStates } from '@/utils/surfaceAnimationController'

/** Per-aircraft gear animation state */
export interface GearAnimationState {
  /** Data-source time of the last frame in ground contact, or null when not in contact since it was drawn */
  lastContactTime: number | null
  /**
   * Whether the leave-contact retract has been commanded since the last contact. While set and out of contact the
   * gear holds its state (bar the extension when descending), so a later climb below retractAltitude does not retract.
   */
  leaveContactRetractDone: boolean
  /** Current gear progress (0 = up, 1 = down) */
  progress: number
  /** Target gear progress */
  targetProgress: number
  /** Timestamp when transition started */
  transitionStartTime: number
  /** Progress when transition started */
  transitionStartProgress: number
  /** Whether currently transitioning */
  isTransitioning: boolean
}

/** Gear animation states keyed by callsign */
export const gearStates = new Map<string, GearAnimationState>()

/** Forgets the gear, spoiler, reverser and wheel states of every aircraft, as when a file is opened. */
export function clearAllGearStates(): void {
  gearStates.clear()
  clearAllSurfaceStates()
}
