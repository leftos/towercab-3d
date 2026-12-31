/**
 * Writes src/renderer/constants/builtinNoseWheels.ts, the nose wheel of each built-in aircraft model. Those files are
 * glTF 1.0 and most have no landing gear, so the wheel's place comes from the real aircraft: its share of the length
 * behind the nose tip, times the model's own length. Run it again after a model or a figure below changes.
 *
 *     node scripts/dev/builtin-nose-wheels.ts
 */

import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { runnerImport } from 'vite'

const ROOT = resolve(import.meta.dirname, '../..')
const RENDERER = join(ROOT, 'src/renderer')

/** The real aircraft a model file shows. Metres; `tipToGear` is null where no figure was found. */
interface NoseGear {
  type: string
  tipToGear: number | null
  length: number | null
  source: string
}

interface Bounds {
  min: number[]
  max: number[]
}

/** The app's own reading of a model file, which the table must agree with */
export interface ModelReader {
  /** The box around the parts of a glTF 1.0 document that make up the aircraft */
  bodyBounds(json: unknown): Bounds
  /** The nose wheel's share of the length behind the tip where nothing better is known */
  tipToWheelShare: number
}

const gear = (type: string, tipToGear: number, length: number, source: string): NoseGear => ({
  type,
  tipToGear,
  length,
  source,
})

/** By file name, without its ending. The citation, PA-28, helicopter and glider files have no figure and no row. */
const NOSE_GEARS: Record<string, NoseGear> = {
  a318: gear('A318', 5.07, 31.45, 'Airbus A318 Aircraft Characteristics, Jul 2026, section 2-2-0'),
  a319: gear('A319', 5.07, 33.84, 'Airbus A319 Aircraft Characteristics, Jul 2026, section 2-2-0'),
  a320: gear('A320', 5.07, 37.57, 'Airbus A320 Aircraft Characteristics, Jul 2026, section 2-2-0'),
  a321: gear('A321', 5.07, 44.51, 'Airbus A321 Aircraft Characteristics, Jul 2026, section 2-2-0'),
  a332: gear('A330-200', 6.67, 58.82, 'Airbus A330 Aircraft Characteristics, Dec 2026, section 2-2-0'),
  a333: gear('A330-300', 6.67, 63.67, 'Airbus A330 Aircraft Characteristics, Dec 2026, section 2-2-0'),
  a343: gear('A340-300', 6.67, 63.66, 'Airbus A340-200/-300 Aircraft Characteristics, Dec 2026, section 2-2-0'),
  a346: gear('A340-600', 6.58, 74.77, 'Airbus A340-500/-600 Aircraft Characteristics, Dec 2026, section 2-2-0'),
  a359: gear('A350-900', 4.63, 66.61, 'Airbus A350 Aircraft Characteristics, Jul 2026, section 2-2-0'),
  a380: gear('A380-800', 4.97, 72.73, 'Airbus A380 Aircraft Characteristics, Dec 2026, section 2-2-0'),
  atr42: gear('ATR 42', 1.683, 22.67, 'ATR 42 FCOM 1.00.10 p. 1 (Nov 98)'),
  b736: gear('737-600', 4.09, 31.24, 'Boeing D6-58325-7 Rev C, p. 2-9'),
  b737: gear('737-700', 4.09, 33.63, 'Boeing D6-58325-7 Rev C, p. 2-11'),
  b738: gear('737-800', 4.09, 39.47, 'Boeing D6-58325-7 Rev C, p. 2-13'),
  b739: gear('737-900', 4.09, 42.11, 'Boeing D6-58325-7 Rev C, p. 2-15'),
  b744: gear('747-400', 7.75, 70.67, 'Boeing D6-58326-1 Rev F, p. 2-14'),
  b748: gear('747-8', 7.74, 76.25, 'Boeing D6-58326-3 Rev E, p. 2-5'),
  b752: gear('757-200', 5.89, 47.32, 'Boeing D6-58327 Rev H, p. 2-10'),
  b753: gear('757-300', 5.89, 54.43, 'Boeing D6-58327 Rev H, p. 2-11'),
  b762: gear('767-200', 4.55, 48.51, 'Boeing D6-58328 Rev K, p. 2-8'),
  b763: gear('767-300', 4.55, 54.94, 'Boeing D6-58328 Rev K, p. 2-9'),
  b764: gear('767-400ER', 4.56, 61.37, 'Boeing D6-58328 Rev K, p. 2-11'),
  b772: gear('777-200', 5.89, 63.73, 'Boeing D6-58329 Rev E, p. 2-8'),
  b773: gear('777-300', 5.89, 73.86, 'Boeing D6-58329 Rev E, p. 2-9'),
  b788: gear('787-8', 5.41, 56.72, 'Boeing D6-58333 Rev Q, p. 2-5'),
  b789: gear('787-9', 5.41, 62.81, 'Boeing D6-58333 Rev Q, p. 2-6'),
  bae146: gear('BAe 146-200', 2.26, 28.55, 'FAA AC 150/5300-13, fig. A12-32, p. 198'),
  crj700: gear('CRJ700', 2.21, 32.48, 'Bombardier CSP B-020 Rev 15, 00-02-02 p. 1, scaled from the drawing'),
  crj900: gear('CRJ900', 2.23, 36.34, 'Bombardier CSP C-020 Rev 11, 00-02-02 p. 2, scaled from the drawing'),
  cs100: gear('A220-100', 3.43, 34.98, 'Airbus A220 ACP, Dec 2026, BD500-A-J06-10-00-00AAA pp. 2-3'),
  cs300: gear('A220-300', 3.39, 38.69, 'Airbus A220 ACP, Dec 2026, BD500-A-J00-00-00-12AAB pp. 4-5'),
  e170: gear('E170', 4.13, 29.9, 'Embraer APM-1346 Rev 27, section 2 p. 4'),
  e190: gear('E190', 4.13, 36.24, 'Embraer APM-1901 Rev 24, section 2 p. 4'),
  q400: gear('Dash 8 Q400', 1.8, 32.83, 'Q400 APM, figs. 2-2, 2-20 and 4-3, from the stations'),
}

const BELUGA_XL = gear('A330-700L Beluga XL', 8.2, 63.1, 'Airbus A330-700L Aircraft Characteristics, Dec 2026, section 2-2-0')
const BELUGA_ST: NoseGear = { type: 'A300-600ST Beluga', tipToGear: null, length: null, source: 'no figure found' }

/** Length over span between the two Belugas: about 1.05 for the XL and 1.25 for the A300-600ST */
const BELUGA_RATIO = 1.15

const size = (bounds: Bounds, axis: number): number => bounds.max[axis] - bounds.min[axis]

function belugaShown(bounds: Bounds): NoseGear {
  return size(bounds, 2) / size(bounds, 0) < BELUGA_RATIO ? BELUGA_XL : BELUGA_ST
}

function readJson(path: string): unknown {
  const bytes = readFileSync(path)
  return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
}

const units = (value: number): string => String(Number(value.toFixed(3)))

/** One file's row, with the real figures it comes from; the nose of every built-in file is on glTF -Z */
function row(file: string, bounds: Bounds, { type, tipToGear, length, source }: NoseGear, fallbackShare: number): string {
  const known = tipToGear !== null && length !== null
  const share = known ? tipToGear / length : fallbackShare
  const figure = known ? `${tipToGear} of ${length} m` : `${fallbackShare * 100}% of the length`
  const along = units(bounds.min[2] + share * size(bounds, 2))
  const across = units((bounds.min[0] + bounds.max[0]) / 2)
  const ends = `noseZ: ${units(bounds.min[2])}, tailZ: ${units(bounds.max[2])}`
  return [
    `  // ${type}, ${figure}: ${source}`,
    `  '${file}.glb': { ${ends}, wheel: { along: ${along}, across: ${across}, up: ${units(bounds.min[1])} } },`,
  ].join('\n')
}

/**
 * The text of the table's module.
 *
 * @param reader - The app's own reading of a model file
 * @param modelsDir - The folder with the built-in models
 */
export function builtinNoseWheelsSource(reader: ModelReader, modelsDir = join(RENDERER, 'public')): string {
  const files = [...Object.keys(NOSE_GEARS), 'beluga'].sort()
  const rows = files.map((file) => {
    const bounds = reader.bodyBounds(readJson(join(modelsDir, `${file}.glb`)))
    return row(file, bounds, NOSE_GEARS[file] ?? belugaShown(bounds), reader.tipToWheelShare)
  })
  return `/**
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
${rows.join('\n')}
}
`
}

/** Loads the app's modules with the app's own resolver, since plain Node cannot follow their imports */
async function loadReader(): Promise<ModelReader> {
  const load = async <T>(path: string): Promise<T> => {
    const config = { root: ROOT, configFile: false as const, resolve: { alias: { '@': RENDERER } } }
    return (await runnerImport<T>(join(RENDERER, path), config)).module
  }
  const { gltf1BodyParts } = await load<{ gltf1BodyParts(json: unknown): Bounds[] }>('utils/gltf/gltf1Parts.ts')
  const rules = await load<{ boundsOfParts(parts: Bounds[]): Bounds; TIP_TO_WHEEL_SHARE: number }>('utils/gltf/noseWheel.ts')
  return {
    bodyBounds: (json) => rules.boundsOfParts(gltf1BodyParts(json)),
    tipToWheelShare: rules.TIP_TO_WHEEL_SHARE,
  }
}

if (import.meta.main) {
  const path = join(RENDERER, 'constants/builtinNoseWheels.ts')
  writeFileSync(path, builtinNoseWheelsSource(await loadReader()))
  console.log(`Wrote ${path}`)
}
