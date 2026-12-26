/**
 * The style that packs each OSM building's type, storeys and wall height into its feature colour,
 * for the facade shader to read.
 *
 * Text tags never reach a custom shader, but a `Cesium3DTileStyle` colour does: the shader reads
 * it back through `selectedFeatureIdStage()`. The tileset's MIX colour blend at amount 0 (see
 * `applyBuildingStyle`) keeps the colour itself out of the rendered result. Every channel still
 * stays near white (228 to 255) and alpha stays 1, so no feature moves to the translucent pass.
 *
 * Layout, with each channel holding `255 - code` and every code in 0..27:
 * - red: `facadeClass`
 * - green: storeys of the building or part, 0 when unknown
 * - blue: wall height (roof left out) in 2 m buckets, 0 when unknown, 27 for 54 m or more
 *
 * The building's colour variant is not packed: its hash (`featureHash`) travels in the tile's
 * lookup texture (see `buildingBaseLookup.ts`).
 *
 * A tag's cell counts as a number only when it is a finite number, or a string holding one with an
 * optional trailing `m`; every other cell (missing, null, empty, `12;14`, `30 ft`) counts as absent.
 */

import * as Cesium from 'cesium'
import type { BuildingTypeHint, BuildingTypeLookup } from '@/types'
import { getTileFeatureStats } from '@/utils/buildingBaseLookup'
import { isBuildingPart, tagValueNumber } from '@/utils/buildingTags'

/** Facade grammar a building gets, by its OSM tags. */
export const FacadeClass = {
  GENERIC: 0,
  GARAGE: 1,
  HANGAR: 2,
  HOUSE: 3,
  OFFICE: 4,
  TERMINAL: 5,
  PLAIN: 6,
  CANOPY: 7,
  RETAIL: 8,
  WAREHOUSE: 9,
  FIRE_STATION: 10,
  HOTEL: 11,
  TANK: 12,
  CARPORT: 13,
  CARAVAN: 14,
  TOWER: 15,
  TOWER_SHAFT: 16,
  CIVIC: 17,
  BRIDGE: 18,
} as const

export type FacadeClassCode = (typeof FacadeClass)[keyof typeof FacadeClass]

/** Lowest value a packed channel takes (8-bit). */
export const PACK_CHANNEL_MIN = 228

/** Largest code a channel carries: `255 - PACK_CHANNEL_MIN`. */
export const PACK_CODE_MAX = 255 - PACK_CHANNEL_MIN

/** Number of wall colour variants per class, picked by the lookup's per-building hash. */
export const PACK_HASH_STATES = 4

/** Height bucket size in metres. */
export const PACK_HEIGHT_STEP_M = 2

/** The fields the facade shader decodes from a packed colour. */
export interface PackedBuilding {
  facadeClass: number
  levels: number
  heightM: number
}

interface ClassRule {
  code: FacadeClassCode
  buildings: readonly string[]
  tags?: ReadonlyArray<readonly [string, string]>
}

/**
 * The class rules in priority order: OSM `building` values per class, and the other tags that
 * also set it. When a building's tags name two classes, the earlier rule wins.
 */
const CLASS_RULES: readonly ClassRule[] = [
  {
    code: FacadeClass.TOWER,
    buildings: ['control_tower'],
    tags: [
      ['aeroway', 'tower'],
      ['aeroway', 'control_tower'],
      ['service', 'aircraft_control'],
      ['tower:type', 'aircraft_control'],
      ['tower:type', 'air_traffic_control'],
      ['tower:type', 'airport_control'],
    ],
  },
  { code: FacadeClass.TOWER_SHAFT, buildings: ['tower_shaft'] },
  { code: FacadeClass.BRIDGE, buildings: ['bridge'] },
  {
    code: FacadeClass.TERMINAL,
    buildings: ['terminal', 'transportation', 'train_station'],
    tags: [['aeroway', 'terminal']],
  },
  {
    code: FacadeClass.FIRE_STATION,
    buildings: ['fire_station'],
    tags: [['amenity', 'fire_station']],
  },
  {
    code: FacadeClass.HOTEL,
    buildings: ['hotel', 'motel'],
    tags: [
      ['tourism', 'hotel'],
      ['tourism', 'motel'],
    ],
  },
  {
    code: FacadeClass.GARAGE,
    buildings: ['parking', 'staircase'],
    tags: [
      ['amenity', 'parking'],
      ['parking', 'multi-storey'],
    ],
  },
  {
    code: FacadeClass.HANGAR,
    buildings: ['hangar', 'industrial', 'manufacture', 'factory'],
    tags: [['aeroway', 'hangar']],
  },
  { code: FacadeClass.WAREHOUSE, buildings: ['warehouse'] },
  {
    code: FacadeClass.TANK,
    buildings: ['storage_tank', 'tank', 'silo'],
    tags: [
      ['man_made', 'storage_tank'],
      ['man_made', 'silo'],
    ],
  },
  { code: FacadeClass.CARPORT, buildings: ['carport'] },
  { code: FacadeClass.CARAVAN, buildings: ['static_caravan'] },
  { code: FacadeClass.CANOPY, buildings: ['roof', 'canopy'] },
  { code: FacadeClass.PLAIN, buildings: ['garage', 'garages', 'shed', 'hut', 'service'] },
  {
    code: FacadeClass.HOUSE,
    buildings: ['house', 'residential', 'detached', 'semidetached_house', 'terrace', 'bungalow', 'dormitory', 'cabin'],
  },
  { code: FacadeClass.RETAIL, buildings: ['retail', 'supermarket', 'kiosk'] },
  {
    code: FacadeClass.OFFICE,
    buildings: ['office', 'commercial', 'hospital', 'clinic', 'college', 'university', 'mixed_use'],
  },
  {
    code: FacadeClass.CIVIC,
    buildings: ['school', 'kindergarten', 'civic', 'public', 'government', 'library', 'community_centre'],
    tags: [
      ['amenity', 'school'],
      ['amenity', 'kindergarten'],
      ['amenity', 'library'],
      ['amenity', 'townhall'],
      ['amenity', 'community_centre'],
      ['amenity', 'courthouse'],
    ],
  },
]

/** Rule index per `building` value. */
const RULE_BY_BUILDING = new Map<string, number>(
  CLASS_RULES.flatMap((rule, index) => rule.buildings.map((value) => [value, index] as const)),
)

/** The non-`building` tags the rules test, each read once per feature. */
const RULE_TAG_KEYS = [...new Set(CLASS_RULES.flatMap((rule) => (rule.tags ?? []).map(([key]) => key)))]

/** Each rule's tag tests as slots into `TAG_VALUES` and the value each slot must equal. */
const RULE_TAG_SLOTS: readonly (readonly number[])[] = CLASS_RULES.map((rule) =>
  (rule.tags ?? []).map(([key]) => RULE_TAG_KEYS.indexOf(key)),
)
const RULE_TAG_VALUES: readonly (readonly string[])[] = CLASS_RULES.map((rule) =>
  (rule.tags ?? []).map(([, value]) => value),
)

/** Per-feature scratch for the rule tags, so each is read once and no Map is built. */
const TAG_VALUES: unknown[] = new Array<unknown>(RULE_TAG_KEYS.length).fill(undefined)

/** The part tags that make a part a control tower, by key, from the first class rule. */
const PART_TOWER_TAGS: ReadonlyArray<readonly [string, ReadonlySet<unknown>]> = partRuleTags(CLASS_RULES[0])

/**
 * A rule's tests as `part#` keys, each with the values that pass it. A part's `building:part` value
 * counts as its `building` value.
 */
function partRuleTags(rule: ClassRule): ReadonlyArray<readonly [string, ReadonlySet<unknown>]> {
  const values = new Map<string, Set<unknown>>([
    ['part#building', new Set(rule.buildings)],
    ['part#building:part', new Set(rule.buildings)],
  ])
  for (const [key, value] of rule.tags ?? []) {
    const name = `part#${key}`
    values.set(name, (values.get(name) ?? new Set()).add(value))
  }
  return [...values]
}

/** The height tags a building or a part carries, built once so no key is built per feature. */
interface HeightKeys {
  minLevel: string
  minHeight: string
  roofHeight: string
  roofLevels: string
}

function heightKeys(prefix: string): HeightKeys {
  return Object.freeze({
    minLevel: `${prefix}building:min_level`,
    minHeight: `${prefix}min_height`,
    roofHeight: `${prefix}roof:height`,
    roofLevels: `${prefix}roof:levels`,
  })
}

/** The height tags of a whole building, and those of a building part. */
const BUILDING_KEYS = heightKeys('')
const PART_KEYS = heightKeys('part#')

type Feature = Cesium.Cesium3DTileFeature

/** A tag's number, NaN when the cell holds anything else (a multi-value, feet, empty). */
function tagNumber(feature: Feature, name: string): number {
  return tagValueNumber(feature.getProperty(name))
}

function orZero(value: number): number {
  return Number.isNaN(value) ? 0 : value
}

/** One source of tags: a feature's own, or its building-type lookup hint. */
type TagSource = (key: string) => unknown

function classify(read: TagSource, building: unknown = read('building')): FacadeClassCode {
  let best = RULE_BY_BUILDING.get(String(building)) ?? CLASS_RULES.length
  if (best > 0) {
    for (let slot = 0; slot < RULE_TAG_KEYS.length; slot++) {
      TAG_VALUES[slot] = read(RULE_TAG_KEYS[slot])
    }
    for (let index = 0; index < best; index++) {
      const slots = RULE_TAG_SLOTS[index]
      const values = RULE_TAG_VALUES[index]
      for (let test = 0; test < slots.length; test++) {
        if (TAG_VALUES[slots[test]] === values[test]) {
          best = index
          break
        }
      }
    }
  }
  return best < CLASS_RULES.length ? CLASS_RULES[best].code : FacadeClass.GENERIC
}

/** The feature `classifyFeature` is classifying, so the reader below builds no closure per feature. */
let currentFeature: Feature | undefined

/** Reads a tag of `currentFeature`: the tag source for a feature's own tags. */
const readCurrentTag: TagSource = (key) => currentFeature?.getProperty(key)

/** The hint `classifyFeature` is classifying, so the reader below builds no closure per feature. */
let currentHint: BuildingTypeHint | undefined

/** Reads a tag of `currentHint`: the tag source for a lookup hint. */
const readCurrentHint: TagSource = (key) => currentHint?.[key]

/** The selected airport's building-type lookup, or null when none is loaded. */
let buildingTypeLookup: BuildingTypeLookup | null = null

/**
 * Sets the building-type lookup untyped buildings take their hint from, usually the selected
 * airport's. The tileset must be restyled (`makeStyleDirty`) for a change to show.
 *
 * @param lookup - Hints by element key, or null for none
 */
export function setBuildingTypeLookup(lookup: BuildingTypeLookup | null): void {
  buildingTypeLookup = lookup
}

/** The buildings this window's tileset leaves out, by `elementKey` (`w123`, `r456`). */
let hiddenBuildings: ReadonlySet<string> = new Set()

/**
 * Sets the buildings the style hides. A key hides the building of that id with all its parts, or the
 * one building part of that id. The tileset must be restyled (`makeStyleDirty`) for a change to show.
 *
 * @param keys - Element keys as `elementKey` names them; an empty set hides nothing
 */
export function setHiddenBuildings(keys: ReadonlySet<string>): void {
  hiddenBuildings = keys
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
export function elementKey(feature: Feature): string {
  return typedKey(feature.getProperty('elementType'), feature.getProperty('elementId'))
}

/** Whether a property cell holds a value: a property id can exist on a feature that lacks the tag. */
function hasValue(cell: unknown): boolean {
  return cell !== undefined && cell !== null && cell !== ''
}

/** The type letter and number of an OSM element, or '' when the type is unknown or the number missing. */
function typedKey(type: unknown, id: unknown): string {
  const prefix = ELEMENT_KEY_PREFIX.get(String(type))
  return prefix === undefined || !hasValue(id) ? '' : prefix + String(id)
}

/**
 * A building part's own lookup key: `pw<id>` for a way, `pr<id>` for a relation, so a part and a
 * building of one number stay apart; '' when its `part#elementType` is missing or unknown.
 */
function partKey(feature: Feature, id: unknown): string {
  const key = typedKey(feature.getProperty('part#elementType'), id)
  return key === '' ? '' : `p${key}`
}

/**
 * The own tags that name or type a building as a business or a public place: a feature with a
 * non-empty value for any of them is never a size-typed house.
 */
const NOT_ANONYMOUS_KEYS = [
  'name',
  'shop',
  'office',
  'amenity',
  'craft',
  'tourism',
  'leisure',
  'healthcare',
  'club',
  'brand',
  'operator',
] as const

/** Each of `NOT_ANONYMOUS_KEYS`'s slot in `RULE_TAG_KEYS` (already read by `classify`), or -1. */
const NOT_ANONYMOUS_SLOTS: readonly number[] = NOT_ANONYMOUS_KEYS.map((key) => RULE_TAG_KEYS.indexOf(key))

/** The own `building` value of the feature `classifyFeature` last classified, for the house rule. */
let ownBuilding: unknown

/**
 * The own values of the rule tags (`RULE_TAG_KEYS`) of the feature `classifyFeature` last
 * classified, kept when its own tags gave GENERIC (`classify` then read every one), so the house
 * rule reads none of them again.
 */
const OWN_TAG_VALUES: unknown[] = new Array<unknown>(RULE_TAG_KEYS.length).fill(undefined)

/** Whether a part's own `part#` tags make it a control tower. */
function isTowerPart(feature: Feature): boolean {
  for (const [key, values] of PART_TOWER_TAGS) {
    if (values.has(feature.getProperty(key))) return true
  }
  return false
}

/** Whether a part's own `part#building:part` or `part#building` tag calls it a bridge. */
function isBridgePart(feature: Feature): boolean {
  return feature.getProperty('part#building:part') === 'bridge' || feature.getProperty('part#building') === 'bridge'
}

/**
 * The class the feature's unprefixed tags give its parent building: its own tags, else the lookup's
 * hint for its element run through the same rules.
 */
function classifyParent(feature: Feature): FacadeClassCode {
  currentFeature = feature
  ownBuilding = feature.getProperty('building')
  const own = classify(readCurrentTag, ownBuilding)
  currentFeature = undefined
  if (own !== FacadeClass.GENERIC) return own
  for (let slot = 0; slot < RULE_TAG_KEYS.length; slot++) OWN_TAG_VALUES[slot] = TAG_VALUES[slot]
  const lookup = buildingTypeLookup
  return lookup === null ? FacadeClass.GENERIC : classifyByHint(lookup, elementKey(feature))
}

/**
 * The class a part has of its own: a control tower by its `part#` tags; a bridge part, a bridge on
 * a terminal parent and its parent's class on any other; otherwise its part key's hint. GENERIC
 * when none says anything, so the part takes the class of its parent building.
 */
function classifyPart(feature: Feature): FacadeClassCode {
  const id: unknown = feature.getProperty('part#elementId')
  if (!hasValue(id)) return FacadeClass.GENERIC
  if (isTowerPart(feature)) return FacadeClass.TOWER
  if (isBridgePart(feature)) {
    const parent = classifyParent(feature)
    return parent === FacadeClass.TERMINAL ? FacadeClass.BRIDGE : parent
  }
  const lookup = buildingTypeLookup
  return lookup === null ? FacadeClass.GENERIC : classifyByHint(lookup, partKey(feature, id))
}

/**
 * A feature's class: for a part, what it has of its own (`classifyPart`), as its unprefixed tags are
 * its parent building's; then its unprefixed tags; then, when they say nothing and a lookup is set,
 * the lookup's hint for its element run through the same rules.
 */
function classifyFeature(feature: Feature, isPart: boolean): FacadeClassCode {
  const part = isPart ? classifyPart(feature) : FacadeClass.GENERIC
  return part !== FacadeClass.GENERIC ? part : classifyParent(feature)
}

/** The class of the lookup's hint under a key; GENERIC with no hint. */
function classifyByHint(lookup: BuildingTypeLookup, key: string): FacadeClassCode {
  const hint = lookup.get(key)
  if (hint === undefined) return FacadeClass.GENERIC
  currentHint = hint
  const hinted = classify(readCurrentHint)
  currentHint = undefined
  return hinted
}

/** Smallest footprint a shape-typed hangar has, in m². */
const SHAPE_HANGAR_MIN_AREA_M2 = 1500
/** Tallest `cesium#estimatedHeight` a shape-typed hangar has, in metres. */
const SHAPE_HANGAR_MAX_HEIGHT_M = 20
/** Most storeys a shape-typed hangar has; 0 (none tagged) also passes. */
const SHAPE_HANGAR_MAX_LEVELS = 2
/** Smallest footprint a shape-typed garage has, in m². */
const SHAPE_GARAGE_MIN_AREA_M2 = 1000
/** Fewest storeys a shape-typed garage has. */
const SHAPE_GARAGE_MIN_LEVELS = 4
/** Most storeys a shape-typed garage has. */
const SHAPE_GARAGE_MAX_LEVELS = 8
/** Storey height that turns a tagged height without a levels tag into storeys. */
const SHAPE_METRES_PER_LEVEL = 3
/** Smallest footprint a size-typed house has, in m². */
const SHAPE_HOUSE_MIN_AREA_M2 = 50
/** Largest footprint a size-typed house has, in m². */
const SHAPE_HOUSE_MAX_AREA_M2 = 400
/** Most storeys a size-typed house has. */
const SHAPE_HOUSE_MAX_LEVELS = 2
/** Tallest `cesium#estimatedHeight` a size-typed house with neither levels nor height tagged has, in metres. */
const SHAPE_HOUSE_MAX_HEIGHT_M = 8

/** Where a position lies against the known aerodrome fences. */
export const FenceSide = {
  /** Not known: no boundary data, none for the selected airport, no position, or another airport's fence. */
  NEITHER: 0,
  /** Inside the selected airport's fence. */
  INSIDE: 1,
  /** Outside every loaded fence. */
  OUTSIDE: 2,
} as const

export type FenceSideCode = (typeof FenceSide)[keyof typeof FenceSide]

/**
 * Where a position (degrees) lies against the fences, which divide two shape rule sets: the hangar
 * and garage rules apply inside the selected airport's fence, the house rule outside every known
 * fence, and neither where that is not known. A null area turns the shape fallback off.
 */
export type ShapeFallbackArea = (lon: number, lat: number) => FenceSideCode

let shapeFallbackArea: ShapeFallbackArea | null = null

/**
 * Sets the fences the shape fallback types untyped buildings by: the selected airport's fence,
 * inside which the hangar and garage rules apply, and every known fence, outside which the house
 * rule applies. The tileset must be restyled (`makeStyleDirty`) for a change to show.
 *
 * @param area - Where a longitude and latitude in degrees lie against the fences, or null for none
 */
export function setShapeFallbackArea(area: ShapeFallbackArea | null): void {
  shapeFallbackArea = area
}

/** Whether the shape fallback has an area, so new footprint stats can change a building's class. */
export function isShapeFallbackOn(): boolean {
  return shapeFallbackArea !== null
}

/**
 * The tile content a feature belongs to. Cesium marks the `content` getter `@private`
 * (Source/Scene/Cesium3DTileFeature.js), so its declaration file leaves it out.
 */
function featureContent(feature: Feature): Cesium.Cesium3DTileContent {
  return (feature as unknown as { readonly content: Cesium.Cesium3DTileContent }).content
}

/** What `storeysAndWall` read that the shape rules use. */
interface TaggedSize {
  /** Tagged levels less the tagged `building:min_level`; 0 when no levels are tagged. */
  readonly storeys: number
  /** `part#building:min_level` for a part, `building:min_level` for a building; 0 when untagged. */
  readonly minLevel: number
  /** `part#height` for a part, `height` for a building; NaN when untagged. */
  readonly heightTagM: number
  /** `part#min_height` for a part, `min_height` for a building; 0 when untagged. */
  readonly minHeightM: number
  /** Whether the feature is a building part (its own `part#elementId`). */
  readonly isPart: boolean
  /** `cesium#estimatedHeight`; NaN when absent. */
  readonly estimatedHeightM: number
}

/**
 * The class a building's footprint suggests. Inside the fallback area: large and low is a hangar,
 * large with 4 to 8 storeys a garage. Outside it: an untyped `building=yes` whole building of 50 to
 * 400 m² with at most 2 storeys is a house. Anything else is GENERIC, and so is every building until
 * the feature's tile has its footprint stats, so the building switches class when they arrive.
 *
 * A shape-typed hangar or garage is a guess: a fire station inside the fence gets hangar walls.
 * The checks run cheapest first, the area test on the feature's position last.
 */
function classifyByShape(feature: Feature, area: ShapeFallbackArea, size: TaggedSize): FacadeClassCode {
  const footprint = getTileFeatureStats(featureContent(feature))?.area[feature.featureId]
  if (footprint === undefined || !(footprint >= SHAPE_HOUSE_MIN_AREA_M2)) return FacadeClass.GENERIC
  const shaped = isHouseShape(footprint, size) ? FacadeClass.HOUSE : shapeClass(footprint, size)
  if (shaped === FacadeClass.GENERIC) return shaped
  // The fence test runs after the size rules, as the costlier one: a hangar or garage needs the selected fence's inside, a house a known outside.
  const side = area(tagNumber(feature, 'cesium#longitude'), tagNumber(feature, 'cesium#latitude'))
  if (shaped !== FacadeClass.HOUSE) return side === FenceSide.INSIDE ? shaped : FacadeClass.GENERIC
  return side === FenceSide.OUTSIDE && isAnonymous(feature) ? FacadeClass.HOUSE : FacadeClass.GENERIC
}

/**
 * Whether a feature's own tags hold no `NOT_ANONYMOUS_KEYS` value: a named or business building is
 * no house. Each key is read once: those `classify` read come from `OWN_TAG_VALUES`.
 */
function isAnonymous(feature: Feature): boolean {
  for (let index = 0; index < NOT_ANONYMOUS_KEYS.length; index++) {
    const slot = NOT_ANONYMOUS_SLOTS[index]
    const value = slot >= 0 ? OWN_TAG_VALUES[slot] : feature.getProperty(NOT_ANONYMOUS_KEYS[index])
    if (value !== undefined && value !== null && value !== '') return false
  }
  return true
}

/**
 * The house size rule before the area test: a whole building (not a part) whose own tags say
 * `building=yes`, of 50 to 400 m², low by `isLowAsHouse`.
 */
function isHouseShape(footprint: number, size: TaggedSize): boolean {
  return footprint <= SHAPE_HOUSE_MAX_AREA_M2 && ownBuilding === 'yes' && !size.isPart && isLowAsHouse(size)
}

/**
 * Storeys counted from a tagged height: the height above the tagged base in `SHAPE_METRES_PER_LEVEL`
 * storeys; NaN with no height tagged. A tagged `min_height` already takes the base off.
 */
function plainHeightStoreys(size: TaggedSize): number {
  return Math.round((size.heightTagM - size.minHeightM) / SHAPE_METRES_PER_LEVEL)
}

/**
 * Storeys the garage rule counts from a tagged height: `plainHeightStoreys`, less the tagged
 * `building:min_level` (a negative one counts as 0) when no `min_height` is tagged, since the base
 * is taken off only once, at least 0; NaN with no height tagged.
 */
function heightStoreys(size: TaggedSize): number {
  const levels = plainHeightStoreys(size)
  return Math.max(size.minHeightM === 0 ? levels - Math.max(size.minLevel, 0) : levels, 0)
}

/**
 * At most 2 storeys: the tagged storeys, else the storeys counted from a tagged height above the
 * tagged base (`plainHeightStoreys`, with no `building:min_level` taken off), else, with neither
 * tagged, a `cesium#estimatedHeight` of at most 8 m.
 */
function isLowAsHouse(size: TaggedSize): boolean {
  if (size.storeys > 0) return size.storeys <= SHAPE_HOUSE_MAX_LEVELS
  if (!Number.isNaN(size.heightTagM)) return plainHeightStoreys(size) <= SHAPE_HOUSE_MAX_LEVELS
  return size.estimatedHeightM <= SHAPE_HOUSE_MAX_HEIGHT_M
}

/** Whether the hangar shape rule holds: at least 1,500 m², low enough and standing on the ground. */
function isHangarShape(footprint: number, size: TaggedSize): boolean {
  const storeys = Math.max(size.storeys, 0)
  return (
    footprint >= SHAPE_HANGAR_MIN_AREA_M2 &&
    storeys <= SHAPE_HANGAR_MAX_LEVELS &&
    size.minHeightM <= 0 &&
    size.minLevel <= 0 &&
    size.estimatedHeightM <= SHAPE_HANGAR_MAX_HEIGHT_M
  )
}

/**
 * The shape rules before the area test. Storeys below 0 count as none tagged. The hangar rule runs
 * first and only for a building standing on the ground (no tagged `min_height` or
 * `building:min_level`); the garage rule then counts storeys from a tagged height (`heightStoreys`)
 * when no storeys are tagged.
 */
function shapeClass(footprint: number, size: TaggedSize): FacadeClassCode {
  if (isHangarShape(footprint, size)) return FacadeClass.HANGAR
  const storeys = Math.max(size.storeys, 0)
  const levels = storeys > 0 ? storeys : heightStoreys(size)
  return footprint >= SHAPE_GARAGE_MIN_AREA_M2 && levels >= SHAPE_GARAGE_MIN_LEVELS && levels <= SHAPE_GARAGE_MAX_LEVELS
    ? FacadeClass.GARAGE
    : FacadeClass.GENERIC
}

/** A feature's class from its tags and the building-type lookup, then, when still GENERIC, its shape. */
function classifyWithFallback(feature: Feature, size: TaggedSize): FacadeClassCode {
  const tagged = classifyFeature(feature, size.isPart)
  const area = shapeFallbackArea
  return tagged === FacadeClass.GENERIC && area !== null ? classifyByShape(feature, area, size) : tagged
}

/**
 * Storeys and wall height in metres (NaN when unknown) of the part, or of the building. Part-ness
 * is the feature's own `part#elementId`: a part reads only its own `part#` tags, never the parent
 * building's unprefixed levels or height. Every part of one element carries the element's own
 * `cesium#estimatedHeight`, so a part without its own height stays unknown and the shader keeps
 * the grammar's storey.
 */
function storeysAndWall(feature: Feature): TaggedSize & { wallM: number } {
  const isPart = isBuildingPart(feature)
  const keys = isPart ? PART_KEYS : BUILDING_KEYS
  const levels = isPart ? tagNumber(feature, 'part#building:levels') : tagNumber(feature, 'building:levels')
  const height = isPart ? tagNumber(feature, 'part#height') : tagNumber(feature, 'height')
  const minHeightM = orZero(tagNumber(feature, keys.minHeight))

  const estimatedHeightM = tagNumber(feature, 'cesium#estimatedHeight')

  const minLevel = orZero(tagNumber(feature, keys.minLevel))
  const storeys = orZero(levels) - minLevel
  const size = { storeys, minLevel, heightTagM: height, minHeightM, isPart, estimatedHeightM }
  if (isPart && Number.isNaN(height)) return { ...size, wallM: Number.NaN }
  const taggedHeight = !Number.isNaN(height)
  const topM = taggedHeight ? height : estimatedHeightM
  const totalM = Math.max(topM - minHeightM, 0)
  const roofM = taggedHeight ? roofHeight(feature, keys, totalM, storeys) : 0
  return { ...size, wallM: totalM - roofM }
}

/** The wall keeps at least one storey below a tagged `roof:height`. */
const MIN_WALL_M = 3

/**
 * The roof's share of the total height: `roof:height` when tagged, else `roof:levels` storeys of
 * the height spread evenly over wall and roof storeys, else none. A tagged roof is clamped to the
 * wall's one-storey floor, and one at or above the total is ignored.
 */
function roofHeight(feature: Feature, keys: HeightKeys, totalM: number, storeys: number): number {
  const tagged = tagNumber(feature, keys.roofHeight)
  if (!Number.isNaN(tagged)) {
    if (tagged >= totalM) return 0
    return Math.min(Math.max(tagged, 0), Math.max(totalM - MIN_WALL_M, 0))
  }
  const roofLevels = tagNumber(feature, keys.roofLevels)
  if (Number.isNaN(roofLevels) || roofLevels <= 0 || storeys <= 0) return 0
  return (totalM * roofLevels) / (storeys + roofLevels)
}

function clampCode(value: number): number {
  return Number.isNaN(value) ? 0 : Math.min(Math.max(Math.round(value), 0), PACK_CODE_MAX)
}

/**
 * The building style's colour: reads each tag once per feature with `getProperty` (a part's
 * `part#elementId` twice) and packs the fields described in the module doc. It overrides the
 * styling-language expression, whose per-feature cost stalled a frame on every restyle and tile load.
 */
class BuildingColour extends Cesium.StyleExpression {
  override evaluate(feature: Feature | undefined, result?: Cesium.Color): Cesium.Color {
    return this.evaluateColor(feature, result)
  }

  override evaluateColor(feature: Feature | undefined, result?: Cesium.Color): Cesium.Color {
    // Cesium evaluates the style with no feature for tile content that has none.
    if (feature === undefined) return Cesium.Color.clone(Cesium.Color.WHITE, result)
    const size = storeysAndWall(feature)
    const { storeys, wallM } = size
    const red = 255 - classifyWithFallback(feature, size)
    const green = 255 - clampCode(storeys)
    const blue = 255 - clampCode(wallM / PACK_HEIGHT_STEP_M)
    return Cesium.Color.fromBytes(red, green, blue, 255, result)
  }
}

/** The building style's visibility: false for a building or part named in `hiddenBuildings`. */
class BuildingShow extends Cesium.StyleExpression {
  override evaluate(feature: Feature | undefined): boolean {
    // The empty set returns first: most airports hide nothing, and each read costs time per feature.
    if (feature === undefined || hiddenBuildings.size === 0) return true
    if (hiddenBuildings.has(elementKey(feature))) return false
    // A part's unprefixed id is its parent's, so its own id needs a second look.
    return !hiddenBuildings.has(
      typedKey(feature.getProperty('part#elementType'), feature.getProperty('part#elementId')),
    )
  }
}

/**
 * The style for the OSM Buildings tileset. It replaces Cesium's default style, whose
 * `cesium#color` tint the facade palette supersedes.
 *
 * @returns A new style packing class, storeys and wall height into each feature's colour, and hiding
 * the buildings of `setHiddenBuildings`
 */
export function createBuildingStyle(): Cesium.Cesium3DTileStyle {
  const style = new Cesium.Cesium3DTileStyle()
  style.color = new BuildingColour()
  style.show = new BuildingShow()
  return style
}

/**
 * Sets the building style on a tileset and keeps the packed colour out of what it draws: the MIX
 * colour blend at amount 0 leaves the source colour (Cesium clamps the amount to 1e-4), so the
 * CPU styling stage multiplies the lit result, specular and image-based light included, by one.
 *
 * @param tileset - The OSM Buildings tileset the facade shader draws
 */
export function applyBuildingStyle(tileset: Cesium.Cesium3DTileset): void {
  tileset.style = createBuildingStyle()
  tileset.colorBlendMode = Cesium.Cesium3DTileColorBlendMode.MIX
  tileset.colorBlendAmount = 0
}

/**
 * Decodes a packed colour, as the facade shader does.
 *
 * @param rgb - The feature colour in 8-bit channels
 * @returns The class, storeys (0 unknown) and wall height in metres (0 unknown)
 */
export function decodePackedColour(rgb: readonly [number, number, number]): PackedBuilding {
  const [red, green, blue] = rgb.map((channel) => 255 - channel)
  return {
    facadeClass: red,
    levels: green,
    heightM: blue * PACK_HEIGHT_STEP_M,
  }
}
