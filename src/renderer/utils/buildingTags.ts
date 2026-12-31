/**
 * Reading OSM building tags off a tile feature: a tag's number, whether the feature is a building
 * part, and the keys of the OSM elements it draws. A leaf module, so the building style, the
 * floor-line lookup and the hiding of building parts share it without importing each other.
 */

/** The property reader a tile feature offers. */
interface TagReader {
  getProperty(name: string): unknown
}

/** A cell holding one number with an optional trailing `m`; a decimal comma is replaced first. */
const TAG_NUMBER = /^(-?\d+(?:\.\d+)?)\s*m?$/

/**
 * A tag cell's number, NaN when the cell holds anything else (absent, a multi-value, feet, empty).
 *
 * @param value - The cell, as `getProperty` returns it
 * @returns The number in metres, or NaN
 */
export function tagValueNumber(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : Number.NaN
  if (typeof value !== 'string') return Number.NaN
  const match = TAG_NUMBER.exec(value.trim().replace(',', '.'))
  return match === null ? Number.NaN : Number(match[1])
}

/**
 * Whether a feature is a building part: it carries its own `part#elementId` (its unprefixed tags
 * are then its parent building's).
 *
 * @param feature - A tile feature, or anything that reads its properties
 */
export function isBuildingPart(feature: TagReader): boolean {
  const part = feature.getProperty('part#elementId')
  return part !== undefined && part !== null
}

/**
 * The key prefix per unprefixed `elementType` value of the OSM Buildings tileset, read headless at
 * KSFO: a way building reads `way`; a multipolygon relation and every part of a building relation
 * read `relation`. Ways and relations share one number space, so the type letter is in the key.
 */
const ELEMENT_KEY_PREFIX: ReadonlyMap<string, string> = new Map([
  ['way', 'w'],
  ['relation', 'r'],
])

/**
 * A feature's building-type lookup key: `w<id>` for a way, `r<id>` for a relation, from the
 * unprefixed `elementType` and `elementId` (a part's are its parent building's, so all parts of
 * a building share its key).
 *
 * @param feature - A tile feature of the OSM Buildings tileset
 * @returns The key, or '' when the element type is unknown or either property is missing
 */
export function elementKey(feature: TagReader): string {
  return typedKey(feature.getProperty('elementType'), feature.getProperty('elementId'))
}

/** Whether a property cell holds a value: a property id can exist on a feature that lacks the tag. */
export function hasValue(cell: unknown): boolean {
  return cell !== undefined && cell !== null && cell !== ''
}

/** The type letter and number of an OSM element, or '' when the type is unknown or the number missing. */
export function typedKey(type: unknown, id: unknown): string {
  const prefix = ELEMENT_KEY_PREFIX.get(String(type))
  return prefix === undefined || !hasValue(id) ? '' : prefix + String(id)
}

/** The key of the OSM element a building part draws itself, by its `part#` tags; '' for a whole building. */
export function ownPartKey(feature: TagReader): string {
  return typedKey(feature.getProperty('part#elementType'), feature.getProperty('part#elementId'))
}
