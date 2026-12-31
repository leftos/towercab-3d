/**
 * Hiding one part of an OSM building whose outline covers several. The tiles draw such a building as several features
 * with one id and equal tags, so only the geometry tells them apart: a part is named by the building's id and a place,
 * and every feature of that id whose upward faces hold the place is hidden.
 *
 * The building lookup (`buildingBaseLookup.ts`) reads the tiles' geometry and has the features found here; the building
 * style asks here which are hidden. A tile that was not read yet, or cannot be, shows the building whole.
 */
import * as Cesium from 'cesium'
import type { OsmBuildingPart } from '@/types/mod'
import type { PrimitiveGeometry } from '@/utils/buildingGeometryRead'
import { elementKey, ownPartKey } from '@/utils/buildingTags'

interface WantedPart extends OsmBuildingPart {
  readonly name: string
}

/** The parts this window's tileset leaves out. */
let wanted: readonly WantedPart[] = []

/** Grows with each change of `wanted`. */
let version = 0

/**
 * The features found for each part, by tile content and part name; a part looked for in vain has an empty set. A
 * content's geometry never changes, so what was found holds for as long as the content is loaded, also while the part
 * is not wanted.
 */
const found = new WeakMap<Cesium.Cesium3DTileContent, Map<string, ReadonlySet<number>>>()

/** What the tiles read so far said of each part whose building they hold: no feature there, or one, or none and logged. */
const outcomes = new Map<string, 'missed' | 'found' | 'warned'>()

/** A name that two parts share only when they are the same place of the same building. */
export function buildingPartName({ key, lat, lon }: OsmBuildingPart): string {
  return `${key} at ${lat}, ${lon}`
}

/**
 * Sets the parts of buildings the style hides. The tileset must be restyled (`makeStyleDirty`) and a frame drawn for a
 * change to show: the building lookup then looks for new parts in the tiles it has built.
 *
 * @param parts - The parts; an empty list hides nothing
 */
export function setHiddenBuildingParts(parts: readonly OsmBuildingPart[]): void {
  wanted = parts.map((part) => ({ ...part, name: buildingPartName(part) }))
  version++
}

/** Whether any part is to be hidden. */
export function arePartsWanted(): boolean {
  return wanted.length > 0
}

/** A number that changes with every `setHiddenBuildingParts`. */
export function wantedPartsVersion(): number {
  return version
}

/** Whether a tile's feature is a part to hide; it reads no property. */
export function isInHiddenPart(content: Cesium.Cesium3DTileContent, featureId: number): boolean {
  if (wanted.length === 0) return false
  const features = found.get(content)
  if (features === undefined) return false
  for (const { name } of wanted) {
    if (features.get(name)?.has(featureId)) return true
  }
  return false
}

/** Forgets what was found in a tile's content, which is unloaded. */
export function forgetHiddenParts(content: Cesium.Cesium3DTileContent): void {
  found.delete(content)
}

/** A part and the tile's features of its building, one of which it names. */
interface Candidates {
  readonly part: WantedPart
  readonly features: ReadonlySet<number>
}

/** The tile's features of each part's building. */
function candidatesFor(content: Cesium.Cesium3DTileContent, parts: readonly WantedPart[]): Candidates[] {
  const byKey = new Map(parts.map(({ key }) => [key, new Set<number>()]))
  for (let f = 0; f < content.featuresLength; f++) {
    const feature = content.getFeature(f)
    // A building part can be wanted by its building's id and by its own, each with a place of its own.
    byKey.get(elementKey(feature))?.add(f)
    byKey.get(ownPartKey(feature))?.add(f)
  }
  return parts.map((part) => ({ part, features: byKey.get(part.key) ?? new Set() }))
}

/** Twice the area of the triangle from the origin to `p` and `q`, projected along `up`; positive when seen from above it winds counter-clockwise. */
function projectedDoubleArea(p: Cesium.Cartesian3, q: Cesium.Cartesian3, up: Cesium.Cartesian3): number {
  return Cesium.Cartesian3.dot(up, Cesium.Cartesian3.cross(p, q, new Cesium.Cartesian3()))
}

/** Whether the triangle faces up and the line through `origin` along `up` meets it, its edges included. */
function holdsLine(
  { positions, indices }: PrimitiveGeometry,
  triangle: number,
  origin: Cesium.Cartesian3,
  up: Cesium.Cartesian3,
): boolean {
  const corner = (index: number) => {
    const point = Cesium.Cartesian3.unpack(positions as unknown as number[], indices[index] * 3)
    return Cesium.Cartesian3.subtract(point, origin, point)
  }
  const [a, b, c] = [corner(triangle), corner(triangle + 1), corner(triangle + 2)]
  const sides = [projectedDoubleArea(a, b, up), projectedDoubleArea(b, c, up), projectedDoubleArea(c, a, up)]
  return sides.every((side) => side >= 0) && sides[0] + sides[1] + sides[2] > 0
}

/**
 * The candidates whose upward faces hold the place. The tiles extrude buildings along the ellipsoid normal, so the
 * place is followed along it: the geocentric up is metres off at the roof of a building on high ground.
 */
function featuresAt(
  primitives: readonly PrimitiveGeometry[],
  candidates: ReadonlySet<number>,
  { lat, lon }: OsmBuildingPart,
): ReadonlySet<number> {
  const inside = new Set<number>()
  const place = Cesium.Cartesian3.fromDegrees(lon, lat)
  const normal = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(place, new Cesium.Cartesian3())
  for (const primitive of primitives) {
    const { featureIds, indices, modelMatrix } = primitive
    const inverse = Cesium.Matrix4.inverse(modelMatrix, new Cesium.Matrix4())
    const origin = Cesium.Matrix4.multiplyByPoint(inverse, place, new Cesium.Cartesian3())
    const up = Cesium.Matrix4.multiplyByPointAsVector(inverse, normal, new Cesium.Cartesian3())
    for (let t = 0; t + 2 < indices.length; t += 3) {
      const f = featureIds[indices[t]]
      if (candidates.has(f) && !inside.has(f) && holdsLine(primitive, t, origin, up)) inside.add(f)
    }
  }
  return inside
}

/** Keeps in `known` which of the candidates a part names; returns whether it names any. */
function findPart(
  { part, features }: Candidates,
  primitives: readonly PrimitiveGeometry[],
  known: Map<string, ReadonlySet<number>>,
): boolean {
  const inside = features.size > 0 ? featuresAt(primitives, features, part) : features
  known.set(part.name, inside)
  if (features.size > 0) noteOutcome(part.name, inside.size > 0)
  return inside.size > 0
}

/**
 * Finds the features of a tile that the wanted parts name, for each part not looked for in it yet.
 *
 * @param content - The tile's content
 * @param readPrimitives - Gives the tile's triangles, or undefined when they cannot be read; called only when the tile
 *   holds a feature of a wanted part's building
 * @returns Whether a feature to hide was found, so that the tile needs a restyle
 */
export function resolveHiddenParts(
  content: Cesium.Cesium3DTileContent,
  readPrimitives: () => readonly PrimitiveGeometry[] | undefined,
): boolean {
  if (wanted.length === 0) return false
  // A copy, so that a search that throws leaves nothing half found.
  const known = new Map(found.get(content))
  const open = wanted.filter(({ name }) => !known.has(name))
  if (open.length === 0) return false
  const candidates = candidatesFor(content, open)
  const primitives = candidates.some(({ features }) => features.size > 0) ? readPrimitives() : []
  if (primitives === undefined) return false
  const named = candidates.filter((each) => findPart(each, primitives, known))
  found.set(content, known)
  return named.length > 0
}

/** Keeps what a tile that holds the building said of a part; a feature found in any tile outweighs the others. */
function noteOutcome(name: string, isFound: boolean): void {
  if (isFound) outcomes.set(name, 'found')
  else if (!outcomes.has(name)) outcomes.set(name, 'missed')
}

/** Logs, once per part, each wanted part whose place lies in no feature of its building in the tiles read so far. */
export function warnMissedParts(): void {
  for (const { name, key, lat, lon } of wanted) {
    if (outcomes.get(name) !== 'missed') continue
    outcomes.set(name, 'warned')
    const id = `${key.startsWith('r') ? 'relation' : 'way'}/${key.slice(1)}`
    console.warn(
      `[buildingPartHiding] the place ${lat}, ${lon} lies in no part of the OSM building ${id}, so no part of it is ` +
        'hidden; correct the place under "replacesParts" in the scenery\'s manifest.json',
    )
  }
}
