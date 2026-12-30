import { angleDifference, normalizeAngle } from '@/utils/geoMath'

/** The lag setting's factor is the share of the way covered in one frame at this frame rate */
const REFERENCE_FRAME_MS = 1000 / 60

/** Where the orbit camera should be at one draw */
export interface OrbitDraw {
  /** Time of the draw (ms) */
  time: number
  /** Orbit angle around the aircraft (degrees) */
  angle: number
  /** Height the camera orbits (m) */
  altitude: number
}

/** What one draw leaves for the next: its targets and the smoothed values it drew from */
export interface OrbitLagState {
  time: number
  angleTarget: number
  altitudeTarget: number
  angle: number
  altitude: number
}

/** The last draw's and this draw's target of one value, and the smoothed value the last draw left */
interface Channel {
  target: number
  value: number
  nextTarget: number
  /** The short way from one value to another, which for an angle goes round the circle */
  difference: (from: number, to: number) => number
}

/** The time constant (ms) that covers the lag setting's share of the way in one reference frame; 0 with no lag */
function timeConstant(lag: number): number {
  const factor = 1 - (lag / 100) * 0.99
  return -REFERENCE_FRAME_MS / Math.log(1 - factor)
}

/**
 * Solves a first-order lag exactly behind a target that moves evenly between two draws, so the place reached
 * does not depend on how the time is cut into frames: dropped and repeated frames leave no shake.
 */
function follow({ target, value, nextTarget, difference }: Channel, elapsed: number, tau: number): number {
  if (Number.isNaN(value) || tau === 0) return nextTarget
  if (elapsed <= 0) return value
  const speed = difference(target, nextTarget) / elapsed
  const behind = difference(target, value)
  return nextTarget - speed * tau + (behind + speed * tau) * Math.exp(-elapsed / tau)
}

/**
 * Lags the orbit camera's angle and height behind their targets over the time passed since the last draw.
 *
 * A target that is not a number is not kept, so one bad draw cannot stick to every later one.
 *
 * @param previous - The last draw's state, or null to start on the target
 * @param draw - This draw's time and targets
 * @param lag - The lag setting, 0 (none) to 100 (slowest)
 * @returns The state to draw from and to pass to the next draw
 */
export function orbitLag(previous: OrbitLagState | null, draw: OrbitDraw, lag: number): OrbitLagState {
  const started = { ...draw, angleTarget: draw.angle, altitudeTarget: draw.altitude }
  if (previous === null) return started
  const elapsed = draw.time - previous.time
  const tau = timeConstant(lag)

  const angle = follow(
    { target: previous.angleTarget, value: previous.angle, nextTarget: draw.angle, difference: angleDifference },
    elapsed,
    tau,
  )
  const altitude = follow(
    {
      target: previous.altitudeTarget,
      value: previous.altitude,
      nextTarget: draw.altitude,
      difference: (from, to) => to - from,
    },
    elapsed,
    tau,
  )

  const state = { ...previous, time: draw.time }
  if (!Number.isNaN(draw.angle)) Object.assign(state, { angle: normalizeAngle(angle), angleTarget: draw.angle })
  if (!Number.isNaN(draw.altitude)) Object.assign(state, { altitude, altitudeTarget: draw.altitude })
  return state
}
