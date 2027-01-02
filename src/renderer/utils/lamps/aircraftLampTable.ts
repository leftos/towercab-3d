/** Where the lights of aircraft are, in metres ahead of, right of and above the origin of the model. */

import { BUILTIN_NOSE_WHEELS } from '@/constants/builtinNoseWheels'
import type { LampLook } from '@/utils/lamps/lampMath'

type Vector = readonly [ahead: number, right: number, up: number]

export type AircraftLampKind = 'navRed' | 'navGreen' | 'navWhite' | 'beacon' | 'strobe' | 'taxi' | 'landing'

export interface AircraftLamp {
  kind: AircraftLampKind
  at: Vector
}

const sector = (colour: LampLook['colour'], candela: number, halfDeg: number): LampLook => ({
  colour,
  candela,
  innerDeg: halfDeg - 5,
  outerDeg: halfDeg + 5,
  side: 0,
  isHelpedByDay: true,
})

/** How each light looks. A flash is drawn for 0.1 s, so that no screen misses it. */
export const AIRCRAFT_LOOKS: Readonly<Record<AircraftLampKind, LampLook>> = {
  navRed: sector([1, 0.08, 0.04], 60, 55),
  navGreen: sector([0.08, 1, 0.4], 60, 55),
  navWhite: sector([1, 0.95, 0.85], 40, 70),
  beacon: {
    colour: [1, 0.06, 0.03],
    candela: 400,
    innerDeg: 180,
    outerDeg: 180,
    side: 1,
    isHelpedByDay: true,
    flash: { periodS: 1, litS: 0.1 },
  },
  strobe: {
    colour: [0.55, 0.76, 1],
    candela: 30_000,
    innerDeg: 100,
    outerDeg: 130,
    side: 0.02,
    isHelpedByDay: true,
    flash: { periodS: 1.2, litS: 0.1 },
  },
  taxi: {
    colour: [1, 0.94, 0.82],
    candela: 40_000,
    innerDeg: 6,
    outerDeg: 50,
    side: 0.002,
    isHelpedByDay: true,
  },
  landing: {
    colour: [1, 0.96, 0.88],
    candela: 300_000,
    innerDeg: 4,
    outerDeg: 45,
    side: 0.0006,
    isHelpedByDay: true,
  },
}

/** Radius of the glow round each light close by, metres */
export const HALO_M: Readonly<Record<AircraftLampKind, number>> = {
  navRed: 0.5,
  navGreen: 0.5,
  navWhite: 0.5,
  beacon: 1,
  strobe: 1,
  taxi: 0.5,
  landing: 0.5,
}

const SIDE_COS = Math.cos((55 * Math.PI) / 180)
const SIDE_SIN = Math.sin((55 * Math.PI) / 180)

/** Where each light points */
export function aimOf({ kind, at }: AircraftLamp): Vector {
  if (kind === 'navRed') return [SIDE_COS, -SIDE_SIN, 0]
  if (kind === 'navGreen') return [SIDE_COS, SIDE_SIN, 0]
  if (kind === 'navWhite') return [-1, 0, 0]
  // A wingtip's strobe is hidden on the far side of the body by its wing and the cabin.
  if (kind === 'strobe') return Math.abs(at[1]) > 2 ? [0.26, Math.sign(at[1]) * 0.966, 0] : [-1, 0, 0]
  return kind === 'beacon' ? [1, 0, 0] : [0.998, 0, -0.06]
}

const both = (kind: AircraftLampKind, ahead: number, right: number, up: number): AircraftLamp[] => [
  { kind, at: [ahead, -right, up] },
  { kind, at: [ahead, right, up] },
]

/** From the lightdef lines of FSLTL_B738/systems.cfg, and the taxi node of its model */
const FSLTL_B738: readonly AircraftLamp[] = [
  { kind: 'navRed', at: [-6.22, -16.94, 1.48] },
  { kind: 'navGreen', at: [-6.22, 16.94, 1.48] },
  ...both('strobe', -6.45, 17.11, 1.54),
  { kind: 'beacon', at: [-1.52, 0, 2.96] },
  { kind: 'beacon', at: [-1.04, 0, -1.37] },
  ...both('navWhite', -7.97, 16.92, 1.52),
  { kind: 'strobe', at: [-21.09, 0, 2.37] },
  ...both('landing', 2.07, 2.49, 0.02),
  { kind: 'taxi', at: [13.97, -0.11, -0.4] },
]

/** From the nodes that AIGAIM_AIA_B737-MAX8/systems.cfg names, read from the converted model */
const AIG_MAX8: readonly AircraftLamp[] = [
  { kind: 'navRed', at: [-5.43, -16.43, 1.55] },
  { kind: 'navGreen', at: [-5.43, 16.43, 1.55] },
  ...both('strobe', -6.03, 16.87, 1.47),
  { kind: 'beacon', at: [1.32, 0, 3.13] },
  { kind: 'beacon', at: [-0.86, 0, -1.14] },
  ...both('navWhite', -20.74, 0.36, 2.23),
  { kind: 'strobe', at: [-20.74, -0.36, 2.23] },
  ...both('landing', 3, 2.13, 0.15),
  ...both('taxi', 3, 2.18, 0.15),
]

/** How long and wide an aircraft is and where, metres from the model's origin */
export interface AircraftSize {
  noseM: number
  tailM: number
  spanM: number
  groundM: number
}

/** The lights of an aircraft of which only the size is known */
export function lampsBySize({ noseM, tailM, spanM, groundM }: AircraftSize): AircraftLamp[] {
  const length = noseM - tailM
  const at = (back: number) => noseM - back * length
  const up = (share: number) => groundM + share * length
  return [
    { kind: 'navRed', at: [at(0.62), -spanM * 0.49, up(0.1)] },
    { kind: 'navGreen', at: [at(0.62), spanM * 0.49, up(0.1)] },
    ...both('strobe', at(0.64), spanM * 0.49, up(0.1)),
    { kind: 'beacon', at: [at(0.42), 0, up(0.15)] },
    { kind: 'beacon', at: [at(0.45), 0, up(0.03)] },
    { kind: 'navWhite', at: [at(1), 0, up(0.13)] },
    { kind: 'strobe', at: [at(1), 0, up(0.13)] },
    ...both('landing', at(0.36), spanM * 0.07, up(0.06)),
    { kind: 'taxi', at: [at(0.11), 0, up(0.04)] },
  ]
}

const FSLTL_A320_SIZE: AircraftSize = { noseM: 16.51, tailM: -21.15, spanM: 34.26, groundM: -2.71 }

/**
 * The lights of a drawn model
 *
 * @param url - The address of the model
 * @param dimensions - The real size of its type, or null while it is unknown
 */
export function lampsOfModel(url: string, dimensions: { length: number; wingspan: number } | null): AircraftLamp[] {
  const file = decodeURIComponent(url.split(/[\\/]/).pop() ?? '')
  if (/737[_ ]MAX[_ ]8/.test(file)) return [...AIG_MAX8]
  if (/^fsltl_.*B738/.test(file)) return [...FSLTL_B738]
  if (/^fsltl_.*A320/.test(file)) return lampsBySize(FSLTL_A320_SIZE)
  const { length, wingspan } = dimensions ?? { length: 38, wingspan: 34 }
  const builtin = BUILTIN_NOSE_WHEELS[file.split('?')[0]]
  if (!builtin) return lampsBySize({ noseM: length / 2, tailM: -length / 2, spanM: wingspan, groundM: -2 })
  const modelLength = builtin.tailZ - builtin.noseZ
  return lampsBySize({
    noseM: -builtin.noseZ,
    tailM: -builtin.tailZ,
    spanM: (wingspan * modelLength) / length,
    groundM: builtin.wheel.up - 0.4,
  })
}
