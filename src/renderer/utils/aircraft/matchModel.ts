/**
 * Which installed MSFS model draws an aircraft: a pure choice over lookup maps.
 */

import type { SourceModelInfo } from '@/services/MSFSModelConversionService'
import { closestMatchScale } from '@/utils/aircraft/closestScale'

/** Narrowbody types tried for an airline whose aircraft type is unknown, in order of preference */
const NARROWBODY_TYPES = [
  'B738',
  'A320',
  'A321',
  'B739',
  'A319',
  'B737',
  'A20N',
  'A21N',
  'A19N',
  'B38M',
  'B39M',
  'B73X',
]

/** Most liveries of one type and airline that may be converted, so a fault that breaks every conversion stops there */
const MAX_EXACT_LIVERIES = 3

/** Largest normalized size difference a size match may have (0.5 = 50%) */
const MAX_SIZE_DIFFERENCE = 0.5

interface Dimensions {
  wingspan: number
  length: number
}

/** The dimensions of an aircraft type, or null when they are unknown */
export type DimensionsOf = (aircraftType: string) => Dimensions | null

type Scale = { x: number; y: number; z: number }

/** The aircraft a model is wanted for */
export interface MatchRequest {
  aircraftType: string
  airlineCode: string | null
  callsign: string | null | undefined
}

/** Lookup maps over the enabled sources; each map of one model keeps the first met in priority order */
export interface ModelIndex {
  byName: Map<string, SourceModelInfo>
  /** Every livery of a type and airline, the sources in priority order */
  byTypeAndAirline: Map<string, SourceModelInfo[]>
  /** Private liveries by type and upper-case registration */
  byRegistration: Map<string, SourceModelInfo>
  /** One map per source, by type and airline */
  bySource: Map<string, SourceModelInfo>[]
  /** Per airline, the first model of each type */
  firstOfTypeByAirline: Map<string, Map<string, SourceModelInfo>>
  /** The first model of each type that may win a size match against any airline */
  firstOfType: Map<string, SourceModelInfo>
  /** The first livery of each type with neither an airline nor a registration */
  plainByType: Map<string, SourceModelInfo>
  /** The first private livery of each type */
  privateByType: Map<string, SourceModelInfo>
}

/** A model a step of the match found. A rule's model is null when the index does not hold its name. */
type FoundModel =
  | { step: 'rule'; modelName: string; model: SourceModelInfo | null }
  | { step: 'registration' | 'exact' | 'generic' | 'sameType'; model: SourceModelInfo }
  | { step: 'closestAirline' | 'closestAny'; model: SourceModelInfo; scale: Scale }

/** One model to try, and whether it may be converted; one that may not is drawn only from a file already converted */
export type MatchCandidate = FoundModel & { mayConvert: boolean }

function pairKey(aircraftType: string, other: string): string {
  return `${aircraftType}\n${other}`
}

function keepFirst<K, V>(map: Map<K, V>, key: K, value: V): void {
  if (!map.has(key)) map.set(key, value)
}

function addModel(index: ModelIndex, ofSource: Map<string, SourceModelInfo>, model: SourceModelInfo): void {
  const { modelName, aircraftType, airlineCode, atcId } = model
  keepFirst(index.byName, modelName, model)

  // A private registration belongs to one aircraft, so it must not win a size-only match.
  // A generic livery has no airline and no atc_id.
  if (airlineCode === null && atcId) {
    keepFirst(index.byRegistration, pairKey(aircraftType, atcId.toUpperCase()), model)
    keepFirst(index.privateByType, aircraftType, model)
  } else {
    keepFirst(index.firstOfType, aircraftType, model)
    if (airlineCode === null) keepFirst(index.plainByType, aircraftType, model)
  }

  if (airlineCode === null) return
  const key = pairKey(aircraftType, airlineCode)
  const liveries = index.byTypeAndAirline.get(key) ?? []
  index.byTypeAndAirline.set(key, liveries)
  liveries.push(model)
  keepFirst(ofSource, key, model)
  const ofAirline = index.firstOfTypeByAirline.get(airlineCode) ?? new Map<string, SourceModelInfo>()
  index.firstOfTypeByAirline.set(airlineCode, ofAirline)
  keepFirst(ofAirline, aircraftType, model)
}

/**
 * A source's models with the plain livery of a type and airline ahead of a special one listed first, since
 * a package lists special liveries beside the plain one in no useful order. When the first model met of a
 * pair is named with a " - " suffix and the source holds the pair's model named without it, that one moves
 * to just before the first; nothing else moves.
 */
function plainBeforeSpecial(models: SourceModelInfo[]): SourceModelInfo[] {
  const firstOfPair = new Map<string, SourceModelInfo>()
  const plainFor = new Map<SourceModelInfo, SourceModelInfo>()
  for (const model of models) {
    if (model.airlineCode === null) continue
    const key = pairKey(model.aircraftType, model.airlineCode)
    const first = firstOfPair.get(key)
    if (!first) {
      firstOfPair.set(key, model)
    } else if (first.modelName.includes(' - ') && model.modelName === first.modelName.split(' - ')[0]) {
      keepFirst(plainFor, first, model)
    }
  }
  const moved = new Set(plainFor.values())
  return models.flatMap((model) => {
    if (moved.has(model)) return []
    const plain = plainFor.get(model)
    return plain ? [plain, model] : [model]
  })
}

/**
 * Index the models for matching.
 *
 * @param sources - The models of each enabled source, the sources in priority order
 */
export function buildModelIndex(sources: SourceModelInfo[][]): ModelIndex {
  const index: ModelIndex = {
    byName: new Map(),
    byTypeAndAirline: new Map(),
    byRegistration: new Map(),
    bySource: [],
    firstOfTypeByAirline: new Map(),
    firstOfType: new Map(),
    plainByType: new Map(),
    privateByType: new Map(),
  }
  for (const models of sources) {
    const ofSource = new Map<string, SourceModelInfo>()
    index.bySource.push(ofSource)
    for (const model of plainBeforeSpecial(models)) addModel(index, ofSource, model)
  }
  return index
}

/** The dimensions of a type when both its wingspan and its length are known, else null */
function knownDimensions(aircraftType: string, dimensionsOf: DimensionsOf): Dimensions | null {
  const dimensions = dimensionsOf(aircraftType)
  return dimensions?.wingspan && dimensions.length ? dimensions : null
}

/** The model nearest in size to a type, the first met keeping a tie, or null when none is near enough */
function closestBySize(
  models: Iterable<SourceModelInfo>,
  aircraftType: string,
  dimensionsOf: DimensionsOf,
): { model: SourceModelInfo; scale: Scale } | null {
  const target = knownDimensions(aircraftType, dimensionsOf)
  if (!target) return null

  let best: { model: SourceModelInfo; dimensions: Dimensions } | null = null
  let bestDistance = Infinity
  for (const model of models) {
    const dimensions = knownDimensions(model.aircraftType, dimensionsOf)
    if (!dimensions) continue

    const wingspanDiff = (dimensions.wingspan - target.wingspan) / target.wingspan
    const lengthDiff = (dimensions.length - target.length) / target.length
    const distance = Math.sqrt(wingspanDiff * wingspanDiff + lengthDiff * lengthDiff)
    if (distance < bestDistance) {
      bestDistance = distance
      best = { model, dimensions }
    }
  }

  if (!best || bestDistance > MAX_SIZE_DIFFERENCE) return null
  return { model: best.model, scale: closestMatchScale(target, best.dimensions) }
}

/** The private livery the index holds for a callsign, of exactly this type */
export function registrationModel(index: ModelIndex, aircraftType: string, callsign: string): SourceModelInfo | null {
  return index.byRegistration.get(pairKey(aircraftType, callsign.toUpperCase())) ?? null
}

/**
 * The airline's liveries of the exact type: those the alternatives name, in their order, then the
 * others in index order
 */
function exactLiveries(request: MatchRequest, index: ModelIndex, alternatives: string[]): SourceModelInfo[] {
  const { aircraftType, airlineCode } = request
  if (!airlineCode) return []
  const named = alternatives
    .map((name) => index.byName.get(name))
    .filter((model) => model !== undefined)
    .filter((model) => model.aircraftType === aircraftType && model.airlineCode === airlineCode)
  return [...new Set([...named, ...(index.byTypeAndAirline.get(pairKey(aircraftType, airlineCode)) ?? [])])]
}

/** The private livery of the callsign, the airline's liveries of the exact type, then the alternatives */
function* namedCandidates(request: MatchRequest, index: ModelIndex, alternatives: string[]): Generator<FoundModel> {
  const { aircraftType, callsign } = request
  if (callsign) {
    const model = registrationModel(index, aircraftType, callsign)
    if (model) yield { step: 'registration', model }
  }
  for (const model of exactLiveries(request, index, alternatives)) yield { step: 'exact', model }
  for (const modelName of alternatives) {
    yield { step: 'rule', modelName, model: index.byName.get(modelName) ?? null }
  }
}

/**
 * The models of the exact type that stand in for it, each once: for an aircraft without an airline the
 * plain livery then a private one; for a type without a size, where no size match can be made, the first
 * model of the type then a private one
 */
function sameTypeModels(request: MatchRequest, index: ModelIndex, dimensionsOf: DimensionsOf): SourceModelInfo[] {
  const { aircraftType, airlineCode } = request
  const privateOne = index.privateByType.get(aircraftType)
  const unpainted = airlineCode ? [] : [index.plainByType.get(aircraftType), privateOne]
  const unsized = knownDimensions(aircraftType, dimensionsOf) ? [] : [index.firstOfType.get(aircraftType), privateOne]
  return [...new Set([...unpainted, ...unsized])].filter((model) => model !== undefined)
}

/**
 * The airline's model nearest in size, the generic livery of the type, the other liveries of the type,
 * then any model nearest in size
 */
function* standInCandidates(
  request: MatchRequest,
  index: ModelIndex,
  dimensionsOf: DimensionsOf,
): Generator<FoundModel> {
  const { aircraftType, airlineCode } = request
  if (airlineCode) {
    const ofAirline = index.firstOfTypeByAirline.get(airlineCode)
    const match = ofAirline ? closestBySize(ofAirline.values(), aircraftType, dimensionsOf) : null
    if (match) yield { step: 'closestAirline', ...match }
  }
  const generic = index.byTypeAndAirline.get(pairKey(aircraftType, 'ZZZZ'))?.[0]
  if (generic) yield { step: 'generic', model: generic }
  for (const model of sameTypeModels(request, index, dimensionsOf)) yield { step: 'sameType', model }
  const any = closestBySize(index.firstOfType.values(), aircraftType, dimensionsOf)
  if (any) yield { step: 'closestAny', ...any }
}

/** Every step of the match in turn */
function* foundModels(
  request: MatchRequest,
  index: ModelIndex,
  alternatives: string[],
  dimensionsOf: DimensionsOf,
): Generator<FoundModel> {
  yield* namedCandidates(request, index, alternatives)
  yield* standInCandidates(request, index, dimensionsOf)
}

/**
 * The models to try for an aircraft, best first. Each is computed only when it is asked for.
 *
 * @param alternatives - Model names the user's rules give for the aircraft, in their order
 */
export function* matchCandidates(
  request: MatchRequest,
  index: ModelIndex,
  alternatives: string[],
  dimensionsOf: DimensionsOf,
): Generator<MatchCandidate> {
  // Compared as the model itself: a title may belong to another model of another source
  const overLimit = new Set(exactLiveries(request, index, alternatives).slice(MAX_EXACT_LIVERIES))
  for (const found of foundModels(request, index, alternatives, dimensionsOf)) {
    yield { ...found, mayConvert: !(found.model && overLimit.has(found.model)) }
  }
}

/** A narrowbody model of the airline for an unknown aircraft type: by source first, then by type */
export function airlineFallback(index: ModelIndex, airlineCode: string): SourceModelInfo | null {
  for (const ofSource of index.bySource) {
    for (const aircraftType of NARROWBODY_TYPES) {
      const model = ofSource.get(pairKey(aircraftType, airlineCode))
      if (model) return model
    }
  }
  return null
}
