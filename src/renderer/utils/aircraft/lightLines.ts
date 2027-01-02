/**
 * The lights of an aircraft as its MSFS package writes them, one `lightdef.N` of systems.cfg a line:
 * `Type:2#LocalPosition:-15.4,-57.3,4.1#LocalRotation:0,0,60#EffectFile:LIGHT_FSLTL_A320_StrobeDouble#Node:`
 */

import type { ModelNodes } from '@/utils/gltf'

export type LightKind =
  | 'beacon'
  | 'strobe'
  | 'navigation'
  | 'taxi'
  | 'landing'
  | 'takeoff'
  | 'turnoff'
  | 'wing'
  | 'logo'

export type LightColour = 'red' | 'green' | 'white'

/** One light of an aircraft, at a place or at a node of its model */
export interface AircraftLight {
  kind: LightKind
  colour: LightColour
  /** Metres in the axes of the source glTF: x to the aircraft's left, y up, z forward. Null for a light at a node. */
  place: { x: number; y: number; z: number } | null
  /** The model node the light sits at, which then gives its place */
  node: string | null
  /** The package's LocalRotation as it stands */
  rotationDeg: [number, number, number]
}

type Triple = [number, number, number]

const METRES_PER_FOOT = 0.3048
/** Lights of one kind and colour nearer to each other than this are one, in metres */
const SAME_PLACE_M = 0.05
/** A navigation light nearer to the middle than this is the tail's, in metres */
const MIDDLE_M = 0.5

/** The kinds by a word of the effect's name; the first that fits decides */
const KIND_WORDS: readonly (readonly [RegExp, LightKind])[] = [
  [/beacon/i, 'beacon'],
  [/strobe/i, 'strobe'],
  [/nav/i, 'navigation'],
  [/taxi/i, 'taxi'],
  [/landing/i, 'landing'],
  [/takeoff/i, 'takeoff'],
  [/turnoff|runway/i, 'turnoff'],
  [/wing/i, 'wing'],
  [/logo/i, 'logo'],
]

/** Words of an effect that is a light of none of the kinds, though the packages give it the type of one */
const NO_KIND = /engine|pulse|recognition/i

/** The kinds by the Type field. The packages use 7 and 8 for lights of several kinds, so those say nothing. */
const KIND_BY_TYPE: ReadonlyMap<string, LightKind> = new Map([
  ['1', 'beacon'],
  ['2', 'strobe'],
  ['3', 'navigation'],
  ['5', 'landing'],
  ['6', 'taxi'],
  ['9', 'logo'],
])

/** The fields of a line. Some lines give a name twice, once empty: an empty value never stands in for another. */
function fieldsOf(line: string): Map<string, string> {
  const fields = new Map<string, string>()
  for (const field of line.split('#')) {
    const colon = field.indexOf(':')
    if (colon <= 0) continue
    const [name, value] = [field.slice(0, colon).trim(), field.slice(colon + 1).trim()]
    if (value !== '' || !fields.has(name)) fields.set(name, value)
  }
  return fields
}

/** The numbers of a comma-separated text; an empty part is none, and NaN here */
const numbersOf = (text: string): number[] =>
  text.split(',').map((part) => (part.trim() === '' ? Number.NaN : Number(part)))

/** Three finite numbers, or null */
function tripleOf(text: string): Triple | null {
  const [a, b, c, ...more] = numbersOf(text)
  return [a, b, c].every(Number.isFinite) && more.length === 0 ? [a, b, c] : null
}

/** A rotation, with 0 for each angle that is not written; null when one is no number */
function rotationOf(text: string): Triple | null {
  if (text === '') return [0, 0, 0]
  const angles = numbersOf(text)
  return tripleOf([...angles, 0, 0].slice(0, Math.max(3, angles.length)).join(','))
}

/** Where a position in feet (forward, right, up) lies in the model, or null when either part is not to be read */
function placeOf(position: string, datum: Triple | null): AircraftLight['place'] {
  const feet = tripleOf(position)
  if (!feet || !datum) return null
  const [forward, right, up] = feet.map((value, axis) => (value + datum[axis]) * METRES_PER_FOOT)
  return { x: 0 - right, y: up, z: forward }
}

/** The colour of a navigation light whose name has none, by the rule each aircraft follows: left red, right green */
function sideColour(place: AircraftLight['place']): LightColour {
  if (!place || Math.abs(place.x) <= MIDDLE_M || -place.z > Math.abs(place.x)) return 'white'
  return place.x > 0 ? 'red' : 'green'
}

function colourOf(kind: LightKind, effect: string, place: AircraftLight['place']): LightColour {
  // AIG cuts white short, as in LIGHT_AIA_B717_Navwhi
  const word = /red|green|whi/i.exec(effect)?.[0].toLowerCase()
  const named = word === 'whi' ? 'white' : (word as 'red' | 'green' | undefined)
  if (kind === 'beacon') return named === 'white' ? 'white' : 'red'
  if (kind === 'navigation') return named ?? sideColour(place)
  return kind === 'strobe' ? (named ?? 'white') : 'white'
}

function kindOf(effect: string, type: string | undefined): LightKind | undefined {
  if (NO_KIND.test(effect)) return undefined
  return KIND_WORDS.find(([word]) => word.test(effect))?.[1] ?? KIND_BY_TYPE.get(type ?? '')
}

function readLight(line: string, datum: Triple | null): AircraftLight | null {
  const fields = fieldsOf(line)
  const effect = fields.get('EffectFile') ?? ''
  const kind = kindOf(effect, fields.get('Type'))
  const rotationDeg = rotationOf(fields.get('LocalRotation') ?? '')
  const node = fields.get('Node') || null
  const place = node ? null : placeOf(fields.get('LocalPosition') ?? '', datum)
  if (!kind || !rotationDeg || !(node || place)) return null
  return { kind, colour: colourOf(kind, effect, place), place, node, rotationDeg }
}

function isSameLight(a: AircraftLight, b: AircraftLight): boolean {
  if (a.kind !== b.kind || a.colour !== b.colour) return false
  if (a.place && b.place) {
    return Math.hypot(a.place.x - b.place.x, a.place.y - b.place.y, a.place.z - b.place.z) <= SAME_PLACE_M
  }
  return a.node !== null && a.node.toLowerCase() === b.node?.toLowerCase()
}

/**
 * The lights that an aircraft's light lines describe; a line that cannot be read or placed gives none.
 *
 * @param lines - The value of each `lightdef.N`
 * @param datum - The `reference_datum_position` of flight_model.cfg, which positions count from; without one,
 *   only lights at a node are given
 */
export function parseAircraftLights(lines: readonly string[], datum: string | null): readonly AircraftLight[] {
  const datumFeet = datum === null ? null : tripleOf(datum)
  const lights: AircraftLight[] = []
  for (const line of lines) {
    const light = readLight(line, datumFeet)
    if (light && !lights.some((known) => isSameLight(known, light))) lights.push(light)
  }
  return lights
}

/**
 * The lights as the converted model file draws the aircraft: places at its scale, nodes under the file's spelling of
 * their names, and no light at a node the file lacks.
 */
export function fitLights(lights: readonly AircraftLight[], { names, scale }: ModelNodes): readonly AircraftLight[] {
  const exact = new Set(names)
  const spelling = new Map(names.map((name) => [name.toLowerCase(), name]))
  return lights.flatMap((light): AircraftLight[] => {
    const { place, node } = light
    if (place) return [{ ...light, place: { x: place.x * scale, y: place.y * scale, z: place.z * scale } }]
    const found = node === null || exact.has(node) ? node : spelling.get(node.toLowerCase())
    return found ? [{ ...light, node: found }] : []
  })
}
