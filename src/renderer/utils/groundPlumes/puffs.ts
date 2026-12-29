/**
 * The puffs an aircraft's engines and tyres throw up over a whole run. Each is born once, with a place, a time and a
 * size, and needs nothing but the clock afterwards. Axes: x along the runway, y to its left, z up, metres.
 */

import { KT_MS, RUN_STEP_S, type RunStep, ramp } from '@/utils/groundPlumes/run'

export type PlumeSurface = 'open' | 'cleared' | 'wet' | 'standing'

export interface PlumeOptions {
  surface: PlumeSurface
  /** How strong the clouds are, 1 for the strong version */
  strength: number
  /** Size of the aircraft, 1 for a 737 */
  k: number
}

export interface Puff {
  x: number
  y: number
  z: number
  /** Seconds of the run's clock */
  birth: number
  vx: number
  vy: number
  vz: number
  lifeS: number
  /** Radius at birth and once spread, metres */
  fromM: number
  toM: number
  alpha: number
  /** Time its own motion takes to die down, seconds */
  tauS: number
  /** Fall, metres a second squared; 0 for what hangs in the air */
  gravity: number
  /** Brightness, 1 for snow */
  shade: number
}

interface Emitter {
  /** Puffs a second at a step */
  rate: (step: RunStep) => number
  make: (step: RunStep) => Puff
}

type Random = () => number

const spread = (random: Random): number => random() + random() + random() - 1.5

/** Half the width of the runway where the snow lies again, metres */
const EDGE_M = 23

/** Sideways place of the loose snow: all over, or on both flanks of a cleared runway with little in the middle */
function looseSide(options: PlumeOptions, random: Random, halfWidthM: number): number {
  if (options.surface !== 'cleared' || random() < 0.12) return spread(random) * halfWidthM
  const side = random() < 0.5 ? -1 : 1
  return side * (EDGE_M + 1 + random() * random() * 9)
}

const looseShare = (options: PlumeOptions): number => (options.surface === 'cleared' ? 0.5 : 1)

const isSnow = (options: PlumeOptions): boolean => options.surface === 'open' || options.surface === 'cleared'

/** How much a lifted aircraft still stirs the ground */
const nearGround = (step: RunStep, k: number): number => 1 - ramp(3 * k, 22 * k, step.h)

const rotationBurst = (step: RunStep): number =>
  1 + 0.9 * ramp(0, 0.5, step.sinceRotationS) * (1 - ramp(1.4, 2.4, step.sinceRotationS))

/** Unevenness of the blast over time, so that the cloud has heads and gaps instead of an even edge */
const surge = (t: number): number =>
  1 + 0.28 * Math.sin(t * 2.3 + 1) + 0.24 * Math.sin(t * 5.1) + 0.16 * Math.sin(t * 9.7 + 2)

function takeoffCloud(options: PlumeOptions, random: Random): Emitter {
  const { k, strength } = options
  const cleared = options.surface === 'cleared'
  return {
    rate: (step) => 130 * step.thrust * (1 + step.v / 60) * rotationBurst(step) * nearGround(step, k),
    make: (step) => {
      const far = random()
      const slow = 1 - step.v / 95
      const lagM = (cleared ? 22 : -7) + far * (cleared ? 54 : 46) * (0.4 + 0.6 * slow)
      const heave = surge(step.t) * (0.55 + 0.45 * far)
      const isVeil = random() < 0.2
      return {
        x: step.x - 18 * Math.sqrt(k) - lagM * k,
        y: looseSide(options, random, 6.5 * k),
        z: 0.4 + random() * 1.8 * k * far,
        birth: step.t + random() * RUN_STEP_S,
        vx: -(22 + 26 * random()) * step.thrust * slow * Math.sqrt(k),
        vy: spread(random) * 4.2 * k,
        vz: (0.7 + 3.4 * random() * random()) * k * heave,
        lifeS: isVeil ? 22 + 16 * random() : 7 + 7 * random(),
        fromM: (2.3 + 1.2 * far) * k,
        toM: (isVeil ? 10 + 4 * random() : 3.5 + 6.5 * random()) * k * (0.5 + 0.5 * heave),
        alpha:
          (isVeil ? 0.13 : 0.5) * Math.min(3 * step.thrust, 1) * strength * looseShare(options) * (0.75 + 0.25 * slow),
        tauS: 3.6,
        gravity: 0,
        shade: 1,
      }
    },
  }
}

function reverseCloud(options: PlumeOptions, random: Random): Emitter {
  const { k, strength } = options
  const snow = isSnow(options)
  return {
    rate: (step) => (snow ? 120 : 90) * Math.sqrt(step.reverse),
    make: (step) => {
      const side = random() < 0.5 ? -1 : 1
      const isVeil = snow && random() < 0.16
      const fromEdge = options.surface === 'cleared' && random() < 0.6
      const push = 0.55 + 0.45 * Math.sqrt(step.reverse)
      return {
        x: step.x + 1 * k - (fromEdge ? 8 : 0),
        y: fromEdge ? side * (EDGE_M + random() * 5) : side * (5 + 1.5 * random()) * k,
        z: 0.5 + random() * k,
        birth: step.t + random() * RUN_STEP_S,
        vx: (fromEdge ? 14 : 30 + 38 * random()) * push,
        vy: side * (2 + 9 * random()) * (fromEdge ? 0.4 : 1),
        vz: (1.4 + 4.6 * random()) * k,
        lifeS: snow ? (isVeil ? 18 + 14 * random() : 5 + 6 * random()) : 2.2 + 2.4 * random(),
        fromM: 1.1 * k,
        toM: (snow ? 4 + 4.6 * random() : 2.4 + 2 * random()) * k,
        alpha: (isVeil ? 0.12 : 0.46) * strength * looseShare(options) * (snow ? 1 : 0.75) * (0.4 + 0.6 * step.reverse),
        tauS: 1.2,
        gravity: 0,
        shade: 1,
      }
    },
  }
}

function touchdownPuff(options: PlumeOptions, random: Random): Emitter {
  const { k, strength } = options
  return {
    rate: (step) => (step.v > 50 && step.t >= 0 && step.t < 0.45 ? 260 : 0),
    make: (step) => ({
      x: step.x - 2 * k,
      y: (random() < 0.5 ? -3 : 3) * k + spread(random) * 1.2,
      z: 0.4,
      birth: step.t + random() * RUN_STEP_S,
      vx: step.v * 0.25 * random(),
      vy: spread(random) * 4,
      vz: 1 + 2 * random(),
      lifeS: 2 + 2.5 * random(),
      fromM: 0.6,
      toM: (2.4 + 2.2 * random()) * k,
      alpha: 0.6 * strength * (options.surface === 'cleared' ? 0.6 : 1),
      tauS: 1,
      gravity: 0,
      shade: isSnow(options) ? 1 : 0.88,
    }),
  }
}

function taxiCloud(options: PlumeOptions, random: Random): Emitter {
  const { k, strength } = options
  return {
    rate: (step) => 16 * ramp(0, 2, step.v) + 70 * step.thrust,
    make: (step) => {
      const isBurst = random() < (70 * step.thrust) / (70 * step.thrust + 16)
      return {
        x: step.x - (8 + 14 * random()) * k,
        y: looseSide(options, random, 4.5 * k),
        z: 0.3,
        birth: step.t + random() * RUN_STEP_S,
        vx: (isBurst ? -(9 + 8 * random()) : -(1 + 3 * random())) * Math.sqrt(k),
        vy: spread(random) * (isBurst ? 2.4 : 1),
        vz: (isBurst ? 0.5 + 0.8 * random() : 0.15) * k,
        lifeS: isBurst ? 5 + 6 * random() : 3 + 3 * random(),
        fromM: (isBurst ? 0.8 : 0.5) * k,
        toM: (isBurst ? 1.7 + 1.6 * random() : 0.9 + 0.8 * random()) * k,
        alpha: (isBurst ? 0.42 : 0.24) * strength * looseShare(options),
        tauS: 2.8,
        gravity: 0,
        shade: 1,
      }
    },
  }
}

/** The grey-white trail the engines raise from a film of water */
function engineMist(options: PlumeOptions, random: Random): Emitter {
  const { k, strength } = options
  return {
    rate: (step) => 190 * step.thrust * (1 + step.v / 80) * nearGround(step, k),
    make: (step) => {
      const slow = 1 - step.v / 95
      return {
        x: step.x - (24 + 26 * random()) * k,
        y: spread(random) * 4.5 * k,
        z: 0.4 + random() * k,
        birth: step.t + random() * RUN_STEP_S,
        vx: -(16 + 16 * random()) * slow,
        vy: spread(random) * 3.4 * k,
        vz: (0.6 + 2 * random() * random()) * k,
        lifeS: 2.6 + 3.4 * random(),
        fromM: 1.2 * k,
        toM: (2.8 + 3.4 * random()) * k,
        alpha: 0.42 * strength * (0.6 + 0.4 * slow),
        tauS: 2.4,
        gravity: 0,
        shade: 1,
      }
    },
  }
}

/** Sideways places of the wheels, and their way ahead of the aircraft's middle, for a 737, metres */
const GEARS = [
  { ahead: 13.5, side: 0.4 },
  { ahead: -1.8, side: 2.9 },
  { ahead: -1.8, side: 2.9 },
] as const

function tyreMist(options: PlumeOptions, random: Random): Emitter {
  const { k, strength } = options
  return {
    rate: (step) => (step.h > 0.1 ? 0 : 170 * ramp(62, 100, step.v / KT_MS)),
    make: (step) => {
      const gear = GEARS[Math.floor(random() * GEARS.length)]
      return {
        x: step.x + gear.ahead * k,
        y: (random() < 0.5 ? -1 : 1) * gear.side * k + spread(random) * 0.5,
        z: 0.2,
        birth: step.t + random() * RUN_STEP_S,
        vx: step.v * 0.3 * random(),
        vy: spread(random) * 2.4,
        vz: 0.7 + 0.8 * random(),
        lifeS: 0.6 + 0.7 * random(),
        fromM: 0.35,
        toM: (0.9 + 0.7 * random()) * k,
        alpha: 0.32 * strength,
        tauS: 0.8,
        gravity: 0,
        shade: 0.95,
      }
    },
  }
}

/** Water lies in patches: how deep it is on one side at a place along the runway, 0 to 1 */
function patchDepth(x: number, side: number): number {
  const wave = Math.sin(x / 7.3 + side * 2.1) + Math.sin(x / 17.9 + side * 4.7) + 0.8 * Math.sin(x / 31 + side)
  return ramp(-0.5, 0.7, wave)
}

/** The highest the wheels throw standing water, metres: the square of the speed up to a limit by size */
function sheetHeight(kt: number, k: number): number {
  const most = k > 1.3 ? 8 : k < 0.8 ? 4 : 6
  return Math.min(2 * (kt / 24) ** 2, most) * ramp(18, 34, kt)
}

function tyreSheets(options: PlumeOptions, random: Random): Emitter {
  const { k, strength } = options
  return {
    rate: (step) => (step.h > 0.1 ? 0 : 1000 * ramp(20, 60, step.v / KT_MS)),
    make: (step) => {
      const gear = GEARS[Math.floor(random() * GEARS.length)]
      const side = random() < 0.5 ? -1 : 1
      const heightM = sheetHeight(step.v / KT_MS, k) * (gear.ahead > 0 ? 0.6 : 1)
      const up = Math.sqrt(2 * 9.81 * heightM) * Math.sqrt(0.25 + 0.75 * random())
      const x = step.x + gear.ahead * k
      return {
        x: x + step.v * RUN_STEP_S * random(),
        y: side * gear.side * k,
        z: 0.15,
        birth: step.t + random() * RUN_STEP_S,
        vx: step.v * (0.35 + 0.3 * random()),
        vy: side * up * (0.75 + 0.4 * random()),
        vz: up,
        lifeS: Math.max((2 * up) / 9.81, 0.25),
        fromM: 0.4,
        toM: 1.1 + 1.5 * random(),
        alpha: 0.42 * strength * patchDepth(x, side),
        tauS: 1.1,
        gravity: 9.81,
        shade: 0.98,
      }
    },
  }
}

function emittersOf(options: PlumeOptions, isTaxi: boolean, random: Random): Emitter[] {
  if (isTaxi) return isSnow(options) ? [taxiCloud(options, random)] : []
  const all = [reverseCloud(options, random), touchdownPuff(options, random)]
  if (isSnow(options)) return [...all, takeoffCloud(options, random)]
  const wet = [...all, engineMist(options, random), tyreMist(options, random)]
  return options.surface === 'standing' ? [...wet, tyreSheets(options, random)] : wet
}

/**
 * Every puff of a run, in the order they are born.
 *
 * @param run - The steps of the run
 * @param options - What lies on the runway, how strong the clouds are and the aircraft's size
 * @param isTaxi - Whether the run is a taxi, whose thrust is a breakaway and no takeoff
 * @param random - Same numbers, same puffs
 */
export function puffsOf(run: readonly RunStep[], options: PlumeOptions, isTaxi: boolean, random: Random): Puff[] {
  const emitters = emittersOf(options, isTaxi, random)
  const owed = emitters.map(() => 0)
  const puffs: Puff[] = []
  for (const step of run) {
    for (let e = 0; e < emitters.length; e++) {
      owed[e] += emitters[e].rate(step) * RUN_STEP_S
      for (; owed[e] >= 1; owed[e]--) puffs.push(emitters[e].make(step))
    }
  }
  return puffs.filter((puff) => puff.alpha > 0.005)
}
