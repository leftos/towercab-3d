import { type Camera, Cartesian3, Math as CesiumMath, PerspectiveFrustum } from 'cesium'
import { isZoomed, useBinocularStore } from '@/stores/binocularStore'
import {
  type AimAngles,
  type AimFrame,
  aimFrame,
  anglesOf,
  axesAt,
  type CameraAxes,
  nudgedAngles,
  openingAngles,
} from '@/utils/binocularAim'
import { easedProgress, focalLength, openingFov, steppedProgress, strengthFov } from '@/utils/binoculars'

/** The camera as it stands: its axes, and its field of view in radians */
interface View extends CameraAxes {
  right: Cartesian3
  fov: number
}

/** Where the zoom looks, and its field of view in degrees */
interface Look extends AimAngles {
  fov: number
}

/** A movement that started away from its own path, which it joins at its end */
interface Turn {
  opening: number
  isOpening: boolean
  from: number
  /** How far off its path it started; the lens as the logarithm of a focal length */
  off: AimAngles & { lens: number }
}

/** Cesium rounds the axes it is given; a turn below this is not one the camera code wrote */
const ROUNDING = 1e-12

const NOT_OFF = { heading: 0, pitch: 0, lens: 0 }

export interface BinocularCamera {
  /** Lays the zoom over the camera for one frame, after the camera code has written it */
  draw: (now: number) => void
  /** Gives the camera back at once */
  cut: () => void
}

function viewOf(camera: Camera, frustum: PerspectiveFrustum): View {
  return {
    direction: Cartesian3.clone(camera.direction),
    up: Cartesian3.clone(camera.up),
    right: Cartesian3.clone(camera.right),
    fov: frustum.fov as number,
  }
}

function writeView(camera: Camera, frustum: PerspectiveFrustum, view: View): void {
  Cartesian3.clone(view.direction, camera.direction)
  Cartesian3.clone(view.up, camera.up)
  Cartesian3.clone(view.right, camera.right)
  frustum.fov = view.fov
}

/** The kept view: the one before, with whatever the camera code wrote over the zoomed picture since */
function keptView(kept: View, shown: View, now: View): View {
  const isKept = (a: Cartesian3, b: Cartesian3) => Cartesian3.equalsEpsilon(a, b, 0, ROUNDING)
  const isTurned = !isKept(now.direction, shown.direction) || !isKept(now.up, shown.up)
  return { ...(isTurned ? now : kept), fov: now.fov === shown.fov ? kept.fov : now.fov }
}

/** The share of its start a movement is still off its path */
function offShare({ from, isOpening }: Turn, progress: number): number {
  const end = isOpening ? 1 : 0
  return from === end ? 0 : (end - progress) / (end - from)
}

/** The look on the straight path between the kept view and the target */
function pathLook(kept: View, target: AimAngles, frame: AimFrame, progress: number): Look {
  const eased = easedProgress(progress)
  const keptFov = CesiumMath.toDegrees(kept.fov)
  const fov = openingFov(keptFov, strengthFov(useBinocularStore.getState().strength), eased)
  const angles = openingAngles(anglesOf(frame, kept.direction), target, eased, focalLength(keptFov) / focalLength(fov))
  return { ...angles, fov }
}

function offFrom(look: Look, path: Look): Turn['off'] {
  return {
    heading: CesiumMath.negativePiToPi(look.heading - path.heading),
    pitch: look.pitch - path.pitch,
    lens: Math.log(focalLength(look.fov) / focalLength(path.fov)),
  }
}

function movedLook(path: Look, off: Turn['off'], share: number): Look {
  if (share === 0) return path
  const focal = focalLength(path.fov) * Math.exp(off.lens * share)
  return {
    heading: path.heading + off.heading * share,
    pitch: path.pitch + off.pitch * share,
    fov: CesiumMath.toDegrees(2 * Math.atan(0.5 / focal)),
  }
}

/**
 * Lays the binoculars over a camera. Each frame it takes what the camera code wrote as the kept view, and
 * writes the zoomed one in its place; at the end it writes the kept view back. It never moves the camera.
 *
 * @param camera - The camera of this window's view
 * @param positionOf - Where a followed aircraft is drawn now, null when it is gone
 */
export function createBinocularCamera(
  camera: Camera,
  positionOf: (callsign: string) => Cartesian3 | null,
): BinocularCamera {
  let kept: View | null = null
  let shown: View | null = null
  let target = new Cartesian3()
  let aimedOpening = 0
  /** Nothing has given the zoom an aim of its own yet, so it looks along the kept view */
  let isMiddle = false
  let turn: Turn = { opening: 0, isOpening: false, from: 0, off: NOT_OFF }
  let lastDraw: number | null = null

  const learnKept = (frustum: PerspectiveFrustum): View => {
    const now = viewOf(camera, frustum)
    kept = kept && shown ? keptView(kept, shown, now) : now
    return kept
  }

  const giveBack = () => {
    const { frustum } = camera
    if (shown && frustum instanceof PerspectiveFrustum) writeView(camera, frustum, learnKept(frustum))
    kept = null
    shown = null
  }

  const aim = (view: View, frame: AimFrame) => {
    const { opening, callsign, direction, strength, takeNudge } = useBinocularStore.getState()
    if (aimedOpening !== opening) {
      aimedOpening = opening
      isMiddle = direction === null
      target = Cartesian3.clone(direction ?? view.direction)
    }
    if (isMiddle) Cartesian3.clone(view.direction, target)
    const position = callsign ? positionOf(callsign) : null
    if (position) {
      isMiddle = false
      Cartesian3.subtract(position, camera.positionWC, target)
      Cartesian3.normalize(target, target)
    }
    const nudge = takeNudge()
    if (nudge.heading === 0 && nudge.pitch === 0) return
    isMiddle = false
    const scale = CesiumMath.toRadians(strengthFov(strength)) / view.fov
    const heading = CesiumMath.toRadians(nudge.heading) * scale
    const pitch = CesiumMath.toRadians(nudge.pitch) * scale
    target = axesAt(frame, nudgedAngles(anglesOf(frame, target), heading, pitch)).direction
  }

  /** The look of this frame; a movement that turns or changes its aim starts from the picture on the screen */
  const look = (view: View, frame: AimFrame, progress: number): Look => {
    const { opening, hold, progress: before } = useBinocularStore.getState()
    const isOpening = hold !== null
    const goal = anglesOf(frame, target)
    if (turn.opening !== opening || turn.isOpening !== isOpening) {
      const off = shown
        ? offFrom(
            { ...anglesOf(frame, shown.direction), fov: CesiumMath.toDegrees(shown.fov) },
            pathLook(view, goal, frame, before),
          )
        : NOT_OFF
      turn = { opening, isOpening, from: before, off }
    }
    return movedLook(pathLook(view, goal, frame, progress), turn.off, offShare(turn, progress))
  }

  const draw = (now: number) => {
    const elapsed = lastDraw === null ? 0 : now - lastDraw
    lastDraw = now
    const state = useBinocularStore.getState()
    const { frustum } = camera
    if (!isZoomed(state) || !(frustum instanceof PerspectiveFrustum)) {
      giveBack()
      return
    }
    const view = learnKept(frustum)
    const frame = aimFrame(view, camera.positionWC)
    aim(view, frame)
    const progress = steppedProgress(state.progress, state.hold !== null, elapsed)
    if (progress === 0 && state.hold === null) {
      giveBack()
    } else {
      const { fov, ...angles } = look(view, frame, progress)
      const axes = axesAt(frame, angles)
      const right = Cartesian3.cross(axes.direction, axes.up, new Cartesian3())
      shown = { ...axes, right, fov: CesiumMath.toRadians(fov) }
      writeView(camera, frustum, shown)
    }
    state.setProgress(progress)
  }

  const cut = () => {
    giveBack()
    useBinocularStore.getState().cut()
  }

  return { draw, cut }
}
