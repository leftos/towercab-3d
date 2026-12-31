/**
 * Where the nose wheel of each built-in aircraft model stands, in the model's own units. Written by
 * scripts/dev/builtin-nose-wheels.ts from the model files and each type's real figures; change those, not this file.
 */

import type { FuselagePoint } from '@/utils/gltf/types'

export interface BuiltinNoseWheel {
  /** The nose tip and the tail end on glTF Z; the nose of every built-in model is on -Z */
  noseZ: number
  tailZ: number
  wheel: FuselagePoint
}

/** By file name. Each row's comment gives the real distance from nose tip to nose gear, the length and their source. */
export const BUILTIN_NOSE_WHEELS: Readonly<Partial<Record<string, BuiltinNoseWheel>>> = {
  // A318, 5.07 of 31.45 m: Airbus A318 Aircraft Characteristics, Jul 2026, section 2-2-0
  'a318.glb': { noseZ: -13.954, tailZ: 17.752, wheel: { along: -8.843, across: -0.024, up: -0.781 } },
  // A319, 5.07 of 33.84 m: Airbus A319 Aircraft Characteristics, Jul 2026, section 2-2-0
  'a319.glb': { noseZ: -14.573, tailZ: 19.317, wheel: { along: -9.495, across: -0.024, up: -0.781 } },
  // A320, 5.07 of 37.57 m: Airbus A320 Aircraft Characteristics, Jul 2026, section 2-2-0
  'a320.glb': { noseZ: -15.829, tailZ: 22.442, wheel: { along: -10.664, across: -0.024, up: -0.781 } },
  // A321, 5.07 of 44.51 m: Airbus A321 Aircraft Characteristics, Jul 2026, section 2-2-0
  'a321.glb': { noseZ: -19.802, tailZ: 24.715, wheel: { along: -14.731, across: -0.011, up: -0.958 } },
  // A330-200, 6.67 of 58.82 m: Airbus A330 Aircraft Characteristics, Dec 2026, section 2-2-0
  'a332.glb': { noseZ: -24.785, tailZ: 33.575, wheel: { along: -18.167, across: -0.019, up: -0.16 } },
  // A330-300, 6.67 of 63.67 m: Airbus A330 Aircraft Characteristics, Dec 2026, section 2-2-0
  'a333.glb': { noseZ: -30.335, tailZ: 32.715, wheel: { along: -23.73, across: 0.103, up: -4.29 } },
  // A340-300, 6.67 of 63.66 m: Airbus A340-200/-300 Aircraft Characteristics, Dec 2026, section 2-2-0
  'a343.glb': { noseZ: -32.002, tailZ: 31.767, wheel: { along: -25.32, across: -0.175, up: -3.972 } },
  // A340-600, 6.58 of 74.77 m: Airbus A340-500/-600 Aircraft Characteristics, Dec 2026, section 2-2-0
  'a346.glb': { noseZ: -38.102, tailZ: 39.015, wheel: { along: -31.316, across: -0.005, up: -4.292 } },
  // A350-900, 4.63 of 66.61 m: Airbus A350 Aircraft Characteristics, Jul 2026, section 2-2-0
  'a359.glb': { noseZ: -28.504, tailZ: 38.518, wheel: { along: -23.845, across: -0.25, up: -0.994 } },
  // A380-800, 4.97 of 72.73 m: Airbus A380 Aircraft Characteristics, Dec 2026, section 2-2-0
  'a380.glb': { noseZ: -27.252, tailZ: 45.424, wheel: { along: -22.286, across: -0.081, up: -0.322 } },
  // ATR 42, 1.683 of 22.67 m: ATR 42 FCOM 1.00.10 p. 1 (Nov 98)
  'atr42.glb': { noseZ: -10.711, tailZ: 12.056, wheel: { along: -9.021, across: -0.091, up: 0.059 } },
  // 737-600, 4.09 of 31.24 m: Boeing D6-58325-7 Rev C, p. 2-9
  'b736.glb': { noseZ: -15.897, tailZ: 17.218, wheel: { along: -11.562, across: -0.167, up: 0.14 } },
  // 737-700, 4.09 of 33.63 m: Boeing D6-58325-7 Rev C, p. 2-11
  'b737.glb': { noseZ: -17.166, tailZ: 17.766, wheel: { along: -12.918, across: -0.131, up: 0.128 } },
  // 737-800, 4.09 of 39.47 m: Boeing D6-58325-7 Rev C, p. 2-13
  'b738.glb': { noseZ: -19.851, tailZ: 19.57, wheel: { along: -15.766, across: 0.074, up: -2.197 } },
  // 737-900, 4.09 of 42.11 m: Boeing D6-58325-7 Rev C, p. 2-15
  'b739.glb': { noseZ: -20.824, tailZ: 19.799, wheel: { along: -16.879, across: -0.129, up: 0.063 } },
  // 747-400, 7.75 of 70.67 m: Boeing D6-58326-1 Rev F, p. 2-14
  'b744.glb': { noseZ: -29.925, tailZ: 41.018, wheel: { along: -22.145, across: 0.068, up: -3.996 } },
  // 747-8, 7.74 of 76.25 m: Boeing D6-58326-3 Rev E, p. 2-5
  'b748.glb': { noseZ: -33.908, tailZ: 42.644, wheel: { along: -26.138, across: -0.067, up: 0.134 } },
  // 757-200, 5.89 of 47.32 m: Boeing D6-58327 Rev H, p. 2-10
  'b752.glb': { noseZ: -19.643, tailZ: 26.702, wheel: { along: -13.874, across: -0.174, up: -0.045 } },
  // 757-300, 5.89 of 54.43 m: Boeing D6-58327 Rev H, p. 2-11
  'b753.glb': { noseZ: -22.66, tailZ: 30.795, wheel: { along: -16.875, across: -0.046, up: 0.297 } },
  // 767-200, 4.55 of 48.51 m: Boeing D6-58328 Rev K, p. 2-8
  'b762.glb': { noseZ: -21.872, tailZ: 28.496, wheel: { along: -17.148, across: -0.194, up: 0.087 } },
  // 767-300, 4.55 of 54.94 m: Boeing D6-58328 Rev K, p. 2-9
  'b763.glb': { noseZ: -24.043, tailZ: 30.894, wheel: { along: -19.493, across: -0.372, up: -0.483 } },
  // 767-400ER, 4.56 of 61.37 m: Boeing D6-58328 Rev K, p. 2-11
  'b764.glb': { noseZ: -27.936, tailZ: 33.127, wheel: { along: -23.398, across: -0.107, up: -0.066 } },
  // 777-200, 5.89 of 63.73 m: Boeing D6-58329 Rev E, p. 2-8
  'b772.glb': { noseZ: -25.148, tailZ: 39.283, wheel: { along: -19.193, across: 0.16, up: -0.393 } },
  // 777-300, 5.89 of 73.86 m: Boeing D6-58329 Rev E, p. 2-9
  'b773.glb': { noseZ: -29.965, tailZ: 44.42, wheel: { along: -24.033, across: -0.67, up: -4.865 } },
  // 787-8, 5.41 of 56.72 m: Boeing D6-58333 Rev Q, p. 2-5
  'b788.glb': { noseZ: -25.583, tailZ: 31.102, wheel: { along: -20.176, across: -0.791, up: 0.121 } },
  // 787-9, 5.41 of 62.81 m: Boeing D6-58333 Rev Q, p. 2-6
  'b789.glb': { noseZ: -29.773, tailZ: 36.127, wheel: { along: -24.097, across: -0.522, up: -2.743 } },
  // BAe 146-200, 2.26 of 28.55 m: FAA AC 150/5300-13, fig. A12-32, p. 198
  'bae146.glb': { noseZ: -13.282, tailZ: 15.027, wheel: { along: -11.041, across: 0.725, up: 0.109 } },
  // A300-600ST Beluga, 10.5% of the length: no figure found
  'beluga.glb': { noseZ: -25.094, tailZ: 30.447, wheel: { along: -19.262, across: 1.588, up: -1.086 } },
  // CRJ700, 2.21 of 32.48 m: Bombardier CSP B-020 Rev 15, 00-02-02 p. 1, scaled from the drawing
  'crj700.glb': { noseZ: -17.205, tailZ: 15.252, wheel: { along: -14.997, across: 0.14, up: -0.519 } },
  // CRJ900, 2.23 of 36.34 m: Bombardier CSP C-020 Rev 11, 00-02-02 p. 2, scaled from the drawing
  'crj900.glb': { noseZ: -17.297, tailZ: 19.06, wheel: { along: -15.066, across: -0.178, up: -0.185 } },
  // A220-100, 3.43 of 34.98 m: Airbus A220 ACP, Dec 2026, BD500-A-J06-10-00-00AAA pp. 2-3
  'cs100.glb': { noseZ: -17.554, tailZ: 17.47, wheel: { along: -14.12, across: 0.069, up: 0.027 } },
  // A220-300, 3.39 of 38.69 m: Airbus A220 ACP, Dec 2026, BD500-A-J00-00-00-12AAB pp. 4-5
  'cs300.glb': { noseZ: -16.404, tailZ: 21.769, wheel: { along: -13.059, across: 0.672, up: 0.087 } },
  // E170, 4.13 of 29.9 m: Embraer APM-1346 Rev 27, section 2 p. 4
  'e170.glb': { noseZ: -13.484, tailZ: 16.319, wheel: { along: -9.367, across: 0.038, up: -0.4 } },
  // E190, 4.13 of 36.24 m: Embraer APM-1901 Rev 24, section 2 p. 4
  'e190.glb': { noseZ: -15.496, tailZ: 20.33, wheel: { along: -11.413, across: -0.088, up: -0.522 } },
  // Dash 8 Q400, 1.8 of 32.83 m: Q400 APM, figs. 2-2, 2-20 and 4-3, from the stations
  'q400.glb': { noseZ: -13.923, tailZ: 18.668, wheel: { along: -12.136, across: 0.046, up: 0.388 } },
}
