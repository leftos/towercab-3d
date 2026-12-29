/**
 * Scripted runs of one aircraft along a runway: standing takeoff, landing and taxi. A run is a list of steps at a fixed
 * rate, so that any moment of it can be read again exactly.
 */

export type RunKind = 'takeoff' | 'landing' | 'taxi'

/** The aircraft at one moment of a run */
export interface RunStep {
  /** Seconds from the first movement, the touchdown, or the start of the taxi */
  t: number
  /** Way along the runway from its threshold, metres */
  x: number
  /** Ground speed, metres a second */
  v: number
  /** Height of the main wheels above the ground, metres */
  h: number
  /** Nose up, degrees */
  pitchDeg: number
  /** Forward thrust, 0 (idle) to 1 (takeoff or breakaway) */
  thrust: number
  /** Reverse thrust, 0 to 1 */
  reverse: number
  /** Seconds since the nose was raised for lift-off, or -1 before */
  sinceRotationS: number
}

export const RUN_STEP_S = 1 / 60
export const KT_MS = 0.514444

const TAKEOFF_GAIN_KTS = 3.4
const ROTATION_KT = 140
const TOUCHDOWN_KT = 135

const clamp01 = (value: number): number => Math.min(Math.max(value, 0), 1)

/** 0 below `from`, 1 above `to`, smooth between */
export function ramp(from: number, to: number, value: number): number {
  const share = clamp01((value - from) / (to - from))
  return share * share * (3 - 2 * share)
}

function takeoffStep(last: RunStep, t: number): RunStep {
  const thrust = ramp(0, 4.5, t)
  const v = last.v + TAKEOFF_GAIN_KTS * KT_MS * thrust * RUN_STEP_S
  const isRotating = last.sinceRotationS >= 0 || v >= ROTATION_KT * KT_MS
  const sinceRotationS = isRotating ? Math.max(last.sinceRotationS, 0) + RUN_STEP_S : -1
  const airborneS = Math.max(sinceRotationS - 2.8, 0)
  const climbMs = 13 * ramp(0, 6, airborneS)
  return {
    t,
    x: last.x + v * RUN_STEP_S,
    v,
    h: last.h + climbMs * RUN_STEP_S,
    pitchDeg: isRotating ? 14 * ramp(0, 5, sinceRotationS) : 0,
    thrust,
    reverse: 0,
    sinceRotationS,
  }
}

function landingReverse(t: number, kt: number): number {
  const full = ramp(3, 6, t)
  const idle = 0.3
  const level = idle + (1 - idle) * ramp(62, 72, kt)
  return full * level * ramp(22, 30, kt)
}

function landingStep(last: RunStep, t: number): RunStep {
  const kt = last.v / KT_MS
  const slowing = t < 0 ? 0.4 : 1.6 + 2.5 * ramp(0.5, 4, t)
  const v = Math.max(kt - slowing * RUN_STEP_S, 20) * KT_MS
  return {
    t,
    x: last.x + v * RUN_STEP_S,
    v,
    h: t < 0 ? 1.1 * -t + 0.25 * t * t : 0,
    pitchDeg: 4.5 * (1 - ramp(0.8, 3.6, t)),
    thrust: 0,
    reverse: landingReverse(t, kt),
    sinceRotationS: -1,
  }
}

function taxiStep(last: RunStep, t: number): RunStep {
  const thrust = ramp(0, 1.2, t) * (1 - ramp(4, 6.5, t))
  const v = Math.min(last.v + 2.6 * KT_MS * ramp(0.8, 2.5, t) * RUN_STEP_S, 15 * KT_MS)
  return { t, x: last.x + v * RUN_STEP_S, v, h: 0, pitchDeg: 0, thrust, reverse: 0, sinceRotationS: -1 }
}

const RUNS: Record<RunKind, { from: number; to: number; kt: number; step: typeof taxiStep }> = {
  takeoff: { from: -4, to: 58, kt: 0, step: takeoffStep },
  landing: { from: -5, to: 45, kt: TOUCHDOWN_KT + 2, step: landingStep },
  taxi: { from: -4, to: 40, kt: 0, step: taxiStep },
}

/**
 * Every step of a run, oldest first.
 *
 * @param startM - Where it starts, metres from the threshold
 */
export function createRun(kind: RunKind, startM: number): RunStep[] {
  const { from, to, kt, step } = RUNS[kind]
  let last: RunStep = {
    t: from,
    x: startM,
    v: kt * KT_MS,
    h: 0,
    pitchDeg: 0,
    thrust: 0,
    reverse: 0,
    sinceRotationS: -1,
  }
  const steps: RunStep[] = []
  const count = Math.round((to - from) / RUN_STEP_S)
  for (let i = 0; i <= count; i++) {
    last = step(last, from + i * RUN_STEP_S)
    steps.push(last)
  }
  return steps
}

/** The step of a run nearest to a time, held at its ends */
export function stepAt(run: readonly RunStep[], t: number): RunStep {
  const index = Math.round((t - run[0].t) / RUN_STEP_S)
  return run[Math.min(Math.max(index, 0), run.length - 1)]
}
