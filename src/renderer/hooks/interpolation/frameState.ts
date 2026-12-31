/**
 * Owns the per-aircraft drawing state that more than one part of the interpolation writes (the drawn states, the
 * terrain correction, ground contact, what is taken off the drawn height) and the scratch object of the height stages.
 */

import type { InterpolatedAircraftState } from '@/types/vatsim'

/** Per aircraft in the data, the state it is drawn in; one Map for every caller of the hook */
export const sharedInterpolatedStates = new Map<string, InterpolatedAircraftState>()

/**
 * The height easing from `source` to `target`: by HEIGHT_TRANSITION_LERP_FACTOR a frame, or, for a change of contact
 * while the aircraft has no resting height or into contact over a raised rest, by a smoothstep over
 * DROP_CONTACT_EASE_MS of display time from `easeStartedAt`
 */
export interface ClampTransition {
  kind: 'clamp'
  source: number
  target: number
  progress: number
  easeStartedAt: number | null
  /** `easeStartedAt` as the transition began, which no restart moves */
  firstStartedAt: number | null
}

/**
 * The height of an aircraft that left the ground: the height it heads for, followed at once, plus what is left of
 * `gap`, which closes by a smoothstep over `durationMs` of frame time from `startedAt`
 */
export interface LiftoffTransition {
  kind: 'liftoff'
  /** The last drawn height over the one headed for as the ease started (m), negative below it */
  gap: number
  durationMs: number
  /** Frame time (ms) of the last frame on the ground */
  startedAt: number
}

/** Consolidated terrain correction state per aircraft */
export interface TerrainCorrectionState {
  smoothedTerrainHeight: number
  prevClampState: boolean
  /** The running ease of the drawn height; null without one */
  transition: ClampTransition | LiftoffTransition | null
  prevCorrectedHeight: number
  /** Frame time (ms) of the last frame drawn; null before the first */
  lastFrameAt: number | null
}

/** Per aircraft, its terrain correction state */
export const sharedTerrainStateRef = { current: new Map<string, TerrainCorrectionState>() }

/** Ground contact per aircraft with a height above ground, kept for the hysteresis */
export const sharedContactStateRef = { current: new Map<string, boolean>() }

/**
 * What is taken off an aircraft's drawn reported height (`drawnRestOffset`): `share` of `rest`, a resting height, the
 * share fading with the raw height when `fades` (a provisional one). With a `raised` rest, all of `rest` and `share`
 * of what the raised rest is over it, that share fading with the raw height (`raisedRestShare`).
 */
export interface RestOffset {
  rest: number
  fades: boolean
  share: number
  raised?: number
}

/**
 * The last frame's offset. A change of `rest`, `fades` or `raised` leaves a `residual`, the old offset less the new
 * one on the frame of the change (m), eased out as `progress` goes from 0 to 1.
 */
interface RestOffsetState extends RestOffset {
  residual: number
  progress: number
  /** Frame time (ms) of the last frame, which the ease runs on */
  lastFrameTime: number
  /** What a hovering type's offset was worked out from on the last frame (`hoverRestOffset`); null for the others */
  hover: HoverDrawing | null
}

/** What a hovering type's drawn height is worked out from */
export interface HoverDrawing {
  /** The resting height taken off (m) */
  rest: number
  /** The height above ground drawn (m) */
  height: number
  /** The sampled terrain under the aircraft, smoothed (m, ellipsoidal), or null without a sample */
  ground: number | null
  /** Whether display time was at or past the newest sample with a height (`HoverState`) */
  pastSamples: boolean
}

/** Per aircraft, what is taken off its drawn reported height */
export const sharedRestOffsetStateRef = { current: new Map<string, RestOffsetState>() }

/**
 * What the height and attitude stages of one aircraft hand on to each other. One object, reused for every aircraft and
 * frame; each field is written before it is read.
 */
export const sharedHeightPass = {
  /** Ellipsoidal (from Cesium) */
  sampledTerrainHeight: undefined as number | undefined,
  terrainSlopeDegrees: 0,
  restOffset: 0,
  reportedEllipsoidHeight: 0,
  drawnReportedHeight: 0,
  altitudeAGL: 0,
  terrainClampedHeight: 0,
  reportedHeightWithOffset: 0,
  groundBlendWeight: 0,
  groundBlendDescending: false,
  targetHeight: 0,
  shouldClampToTerrain: false,
}

export type HeightPass = typeof sharedHeightPass
