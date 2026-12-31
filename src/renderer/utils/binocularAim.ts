import { Cartesian3, Math as CesiumMath, Ellipsoid } from 'cesium'

/** Where a camera looks and what is up on its screen, as unit vectors in the world */
export interface CameraAxes {
  direction: Cartesian3
  up: Cartesian3
}

/** The unit axes the aim is measured from */
export interface AimFrame {
  ahead: Cartesian3
  right: Cartesian3
  up: Cartesian3
}

/** Radians to the right of a frame's ahead, and up from it */
export interface AimAngles {
  heading: number
  pitch: number
}

/** Steeper than this the horizon says nothing about which way is up, so the kept screen does */
const LEVEL_CLIMB_MAX = Math.sin(CesiumMath.toRadians(60))

/** Beyond this turn a target has no place on the kept screen */
const SCREEN_TURN_MAX = CesiumMath.toRadians(80)

/** The steepest pitch an aim can be moved to in its frame */
const AIM_PITCH_MAX = CesiumMath.toRadians(89)

function frameOf(ahead: Cartesian3, up: Cartesian3): AimFrame {
  return { ahead, up, right: Cartesian3.cross(ahead, up, new Cartesian3()) }
}

/**
 * The frame to turn the zoom in: level with the horizon, or the kept camera's own axes where it looks
 * steeply up or down, so that the top-down view keeps its top at the top.
 *
 * @param kept - The camera without the zoom
 * @param position - Where the camera stands
 */
export function aimFrame(kept: CameraAxes, position: Cartesian3): AimFrame {
  const zenith = Ellipsoid.WGS84.geodeticSurfaceNormal(position, new Cartesian3()) as Cartesian3
  const climb = Cartesian3.dot(kept.direction, zenith)
  if (Math.abs(climb) > LEVEL_CLIMB_MAX) return frameOf(kept.direction, kept.up)
  const level = Cartesian3.multiplyByScalar(zenith, -climb, new Cartesian3())
  Cartesian3.add(level, kept.direction, level)
  return frameOf(Cartesian3.normalize(level, level), zenith)
}

export function anglesOf(frame: AimFrame, direction: Cartesian3): AimAngles {
  return {
    heading: Math.atan2(Cartesian3.dot(direction, frame.right), Cartesian3.dot(direction, frame.ahead)),
    pitch: Math.asin(CesiumMath.clamp(Cartesian3.dot(direction, frame.up), -1, 1)),
  }
}

function sum(a: Cartesian3, aShare: number, b: Cartesian3, bShare: number): Cartesian3 {
  const scaled = Cartesian3.multiplyByScalar(a, aShare, new Cartesian3())
  return Cartesian3.add(scaled, Cartesian3.multiplyByScalar(b, bShare, new Cartesian3()), scaled)
}

/** The camera that looks along the angles, without roll in the frame */
export function axesAt(frame: AimFrame, { heading, pitch }: AimAngles): CameraAxes {
  const level = sum(frame.ahead, Math.cos(heading), frame.right, Math.sin(heading))
  return {
    direction: sum(level, Math.cos(pitch), frame.up, Math.sin(pitch)),
    up: sum(level, -Math.sin(pitch), frame.up, Math.cos(pitch)),
  }
}

/** The angles moved by some radians, short of straight up and straight down */
export function nudgedAngles(angles: AimAngles, heading: number, pitch: number): AimAngles {
  return {
    heading: angles.heading + heading,
    pitch: CesiumMath.clamp(angles.pitch + pitch, -AIM_PITCH_MAX, AIM_PITCH_MAX),
  }
}

function openingAngle(kept: number, target: number, eased: number, focalRatio: number): number {
  const away = kept - target
  if (Math.abs(away) > SCREEN_TURN_MAX) return target + away * (1 - eased)
  return target + Math.atan((1 - eased) * Math.tan(away) * focalRatio)
}

/**
 * Where the camera looks on the way from the kept view to the target: the target's place on the screen
 * moves evenly to the middle, whatever the lens does meanwhile.
 *
 * @param kept - The kept view
 * @param target - What the zoom aims at
 * @param eased - The share of the way gone, from 0 to 1
 * @param focalRatio - The kept focal length over the one shown now
 */
export function openingAngles(kept: AimAngles, target: AimAngles, eased: number, focalRatio: number): AimAngles {
  return {
    heading: openingAngle(kept.heading, target.heading, eased, focalRatio),
    pitch: openingAngle(kept.pitch, target.pitch, eased, focalRatio),
  }
}
