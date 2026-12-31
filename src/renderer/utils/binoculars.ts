import { BINOCULAR_OPENING_MS, BINOCULAR_STRENGTH_MAX, BINOCULAR_STRENGTH_MIN, FOV_DEFAULT } from '@/constants/camera'
import type { ViewportCameraState } from '@/types'
import { calculateFollowFov } from '@/utils/cameraGeometry'

/** What decides the field of view a view is drawn with */
export type KeptLens = Pick<ViewportCameraState, 'viewMode' | 'followingCallsign' | 'fov' | 'followZoom'>

/** How many times its size the frame has as it starts to close in */
const FRAME_SCALE_START = 2.4

export function clampStrength(strength: number): number {
  return Math.max(BINOCULAR_STRENGTH_MIN, Math.min(BINOCULAR_STRENGTH_MAX, strength))
}

/** The field of view in degrees at a strength */
export function strengthFov(strength: number): number {
  return FOV_DEFAULT / strength
}

/** The strength the zoom starts at, never weaker than the view it opens from */
export function startStrength(keptStrength: number, keptFov: number): number {
  return clampStrength(Math.max(keptStrength, FOV_DEFAULT / keptFov))
}

/** The strength as it is shown, such as 7x or 7.6x */
export function formatStrength(strength: number): string {
  return `${Number(strength.toFixed(1))}x`
}

/** The field of view in degrees the camera code draws a view with */
export function keptFieldOfView({ viewMode, followingCallsign, fov, followZoom }: KeptLens): number {
  if (viewMode === 'topdown') return FOV_DEFAULT
  return followingCallsign ? calculateFollowFov(FOV_DEFAULT, followZoom) : fov
}

/** How far the zoom is open, from 0 to 1, after some more milliseconds of opening or closing */
export function steppedProgress(progress: number, isOpening: boolean, elapsedMs: number): number {
  const step = elapsedMs / BINOCULAR_OPENING_MS
  return isOpening ? Math.min(1, progress + step) : Math.max(0, progress - step)
}

/** The share of the way the view has gone: fast at first, slow at the end */
export function easedProgress(progress: number): number {
  return 1 - (1 - progress) ** 3
}

/** The focal length of a field of view in degrees, over the width it spans */
export function focalLength(fov: number): number {
  return 0.5 / Math.tan((fov * Math.PI) / 360)
}

/** The field of view in degrees between the kept and the zoomed one, growing by even factors */
export function openingFov(keptFov: number, zoomedFov: number, eased: number): number {
  if (eased <= 0) return keptFov
  if (eased >= 1) return zoomedFov
  const kept = focalLength(keptFov)
  const focal = kept * (focalLength(zoomedFov) / kept) ** eased
  return (Math.atan(0.5 / focal) * 360) / Math.PI
}

/** How many times its size the frame is drawn */
export function frameScale(progress: number): number {
  return FRAME_SCALE_START - (FRAME_SCALE_START - 1) * easedProgress(progress)
}

export function frameOpacity(progress: number): number {
  return Math.min(1, progress * 3)
}
