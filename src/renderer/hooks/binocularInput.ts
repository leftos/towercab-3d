import { isZoomed, useBinocularStore } from '@/stores/binocularStore'
import type { AxisInvertSettings } from '@/types/settings'
import { MOVEMENT_CONFIG } from '@/utils/inputVelocity'

/** One wheel notch divides or multiplies by this, as it does the field of view of the free camera */
const WHEEL_FACTOR = 1.08

/** The logarithm of the strength per pixel of a pinch and per second of a held key, as for the free camera at 60 degrees */
const PINCH_RATE = 0.15 / 60
const KEY_RATE = MOVEMENT_CONFIG.MAX_ZOOM_SPEED / 60

export function isViewZoomed(): boolean {
  return isZoomed(useBinocularStore.getState())
}

/**
 * Gives the wheel to the binoculars of this window or, in the main window, of a zoomed inset.
 *
 * @param notches - How far the wheel turned, positive towards a wider view
 * @returns Whether they took it
 */
export function wheelBinoculars(notches: number): boolean {
  const { zoomedInset, scaleStrength, askInset } = useBinocularStore.getState()
  const factor = WHEEL_FACTOR ** -notches
  if (isViewZoomed()) scaleStrength(factor)
  else if (zoomedInset !== null) askInset(zoomedInset, { action: 'strength', factor })
  else return false
  return true
}

/** Closes the binoculars for an Escape press, and says whether they were open */
export function escapeBinoculars(): boolean {
  const { hold, close } = useBinocularStore.getState()
  close()
  return hold !== null
}

function keyDirection(keys: ReadonlySet<string>): number {
  const isStronger = keys.has('=') || keys.has('+')
  const isWeaker = keys.has('-') || keys.has('_')
  return Number(isStronger) - Number(isWeaker)
}

/**
 * Lets the held zoom keys change the strength for one step of the keyboard loop.
 *
 * @param keys - The keys that are down, in lower case
 * @param seconds - The time since the step before
 * @returns Whether the view is zoomed, so that the keys must not reach the camera
 */
export function stepBinocularKeys(keys: ReadonlySet<string>, seconds: number): boolean {
  if (!isViewZoomed()) return false
  const direction = keyDirection(keys)
  if (direction !== 0) useBinocularStore.getState().scaleStrength(Math.exp(direction * KEY_RATE * seconds))
  return true
}

export interface BinocularGesture {
  /** A button or finger goes down */
  start: () => void
  /**
   * A drag to the right and down by some pixels.
   *
   * @returns Whether the binoculars took it; one they took once never moves the view, even after they close
   */
  drag: (right: number, down: number, degreesPerPixel: number, invert: AxisInvertSettings) => boolean
  /** Two fingers move apart by some pixels; the answer is as for a drag */
  pinch: (pixels: number) => boolean
}

/** A gesture on the view that the binoculars take for as long as it lasts, if they were open at any time of it */
export function createBinocularGesture(): BinocularGesture {
  let isTaken = false
  let openingAtStart = 0
  const takes = () => {
    isTaken ||= isViewZoomed() || useBinocularStore.getState().opening !== openingAtStart
    return isTaken
  }
  return {
    start: () => {
      isTaken = isViewZoomed()
      openingAtStart = useBinocularStore.getState().opening
    },
    drag: (right, down, degreesPerPixel, { invertX, invertY }) => {
      if (!takes()) return false
      const heading = right * degreesPerPixel * (invertX ? -1 : 1)
      const pitch = -down * degreesPerPixel * (invertY ? -1 : 1)
      useBinocularStore.getState().nudgeAim(heading, pitch)
      return true
    },
    pinch: (pixels) => {
      if (!takes()) return false
      useBinocularStore.getState().scaleStrength(Math.exp(pixels * PINCH_RATE))
      return true
    },
  }
}
