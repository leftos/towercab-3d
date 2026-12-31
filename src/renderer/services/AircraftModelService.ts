/**
 * Aircraft Model Service
 *
 * Maps ICAO aircraft type codes to available 3D model files.
 * When a specific model exists, it's used at 1:1 scale.
 * When no model exists, finds the closest match by FAA dimensions and applies scaling.
 *
 * Model Matching Priority:
 * 1. User VMR rules (user mods) - airline+type or type-only
 * 2. Registration match by callsign - cached per callsign for aircraft with no airline code
 * 3. FSLTL/AIG model for the exact type and airline
 * 4. Closest model for the same airline (scaled)
 * 5. Generic ZZZZ livery for the exact type
 * 6. Closest model of any airline (scaled), skipping liveries registered to a private aircraft
 * 7. Built-in tail: custom VMR rules, mapped/direct model, closest by size, then PA28 or B738
 *
 * GA Detection:
 * GA callsigns are detected by pattern (N-numbers, country registrations like C-XXXX,
 * G-XXXX, etc.) or by not matching the airline pattern (3 letters + digits).
 * GA aircraft use C172 (FSLTL) or PA28 (built-in) as fallback instead of B738.
 *
 * The goal is to prioritize visual similarity (shape + size) over generic fallbacks.
 * For airlines, we prefer a scaled version of their actual livery over a generic B738.
 * For GA aircraft, we prefer a scaled small aircraft over a giant airliner.
 *
 * Models from Flightradar24/fr24-3d-models (GPL-2.0, originally from FlightGear)
 */

import { closestMatchScale } from '@/utils/aircraft/closestScale'
import type { MatchCandidate } from '@/utils/aircraft/matchModel'
import { convertToAssetUrlSync } from '../utils/tauriApi'
import { type AircraftDimensions, aircraftDimensionsService } from './AircraftDimensionsService'
import { customVMRService } from './CustomVMRService'
import { MSFSModelConversionService, type SourceModelInfo } from './MSFSModelConversionService'
import { userVMRService } from './UserVMRService'

// Available model files (lowercase, without extension)
// These correspond to .glb files in src/renderer/public/
const AVAILABLE_MODELS = new Set([
  'a318',
  'a319',
  'a320',
  'a321',
  'a332',
  'a333',
  'a343',
  'a346',
  'a359',
  'a380',
  'b736',
  'b737',
  'b738',
  'b739',
  'b744',
  'b748',
  'b752',
  'b753',
  'b762',
  'b763',
  'b764',
  'b772',
  'b773',
  'b788',
  'b789',
  'atr42',
  'bae146',
  'crj700',
  'crj900',
  'cs100',
  'cs300',
  'e170',
  'e190',
  'q400',
  'beluga',
  'citation',
  'heli',
  'pa28',
  'ask21',
])

// Map model file names to their ICAO type codes for FAA dimension lookup
// This allows us to get the actual dimensions of each model
const MODEL_TO_ICAO: Record<string, string> = {
  a318: 'A318',
  a319: 'A319',
  a320: 'A320',
  a321: 'A321',
  a332: 'A332',
  a333: 'A333',
  a343: 'A343',
  a346: 'A346',
  a359: 'A359',
  a380: 'A388',
  b736: 'B736',
  b737: 'B737',
  b738: 'B738',
  b739: 'B739',
  b744: 'B744',
  b748: 'B748',
  b752: 'B752',
  b753: 'B753',
  b762: 'B762',
  b763: 'B763',
  b764: 'B764',
  b772: 'B772',
  b773: 'B773',
  b788: 'B788',
  b789: 'B789',
  atr42: 'AT43', // ATR 42
  bae146: 'B461', // BAe 146-100
  crj700: 'CRJ7',
  crj900: 'CRJ9',
  cs100: 'BCS1',
  cs300: 'BCS3',
  e170: 'E170',
  e190: 'E190',
  q400: 'DH8D', // Dash 8 Q400
  beluga: 'A332', // Beluga based on A330 dimensions (approx)
  citation: 'C560', // Citation V as representative
  heli: 'H135', // Generic heli, use EC135 dimensions
  pa28: 'P28A',
  ask21: 'AS21', // ASK 21 glider (may not be in FAA data)
}

// Map ICAO type codes to model files
// Direct mappings for types that don't match the filename exactly
const TYPE_TO_MODEL: Record<string, string> = {
  // Airbus A320 family
  A318: 'a318',
  A319: 'a319',
  A19N: 'a319', // A319neo -> A319
  A320: 'a320',
  A20N: 'a320', // A320neo -> A320
  A321: 'a321',
  A21N: 'a321', // A321neo -> A321

  // Airbus A330
  A332: 'a332',
  A333: 'a333',
  A337: 'a333', // A330-700 Beluga XL -> A333 (or beluga if preferred)
  A338: 'a333', // A330-800neo -> A333
  A339: 'a333', // A330-900neo -> A333

  // Airbus A340
  A342: 'a343',
  A343: 'a343',
  A345: 'a346',
  A346: 'a346',

  // Airbus A350
  A359: 'a359',
  A35K: 'a359', // A350-1000 -> A359

  // Airbus A380
  A388: 'a380',
  A380: 'a380',

  // Boeing 737 family
  B736: 'b736',
  B737: 'b737',
  B738: 'b738',
  B739: 'b739',
  B37M: 'b738', // 737 MAX 7 -> B738
  B38M: 'b738', // 737 MAX 8 -> B738
  B39M: 'b739', // 737 MAX 9 -> B739

  // Boeing 747
  B741: 'b744',
  B742: 'b744',
  B743: 'b744',
  B744: 'b744',
  B748: 'b748',
  B74S: 'b744', // 747SP -> B744
  BLCF: 'b748', // 747 Dreamlifter -> B748

  // Boeing 757
  B752: 'b752',
  B753: 'b753',

  // Boeing 767
  B762: 'b762',
  B763: 'b763',
  B764: 'b764',

  // Boeing 777
  B772: 'b772',
  B773: 'b773',
  B77L: 'b773', // 777-200LR -> B773
  B77W: 'b773', // 777-300ER -> B773
  B778: 'b773', // 777-8 -> B773
  B779: 'b773', // 777-9 -> B773

  // Boeing 787
  B788: 'b788',
  B789: 'b789',
  B78X: 'b789', // 787-10 -> B789

  // ATR
  AT43: 'atr42',
  AT44: 'atr42',
  AT45: 'atr42',
  AT46: 'atr42',
  AT72: 'atr42', // ATR 72 -> ATR 42 (similar shape)
  AT73: 'atr42',
  AT75: 'atr42',
  AT76: 'atr42',
  ATR4: 'atr42',
  ATR7: 'atr42',

  // BAe 146 / Avro RJ
  B461: 'bae146',
  B462: 'bae146',
  B463: 'bae146',
  RJ70: 'bae146',
  RJ85: 'bae146',
  RJ1H: 'bae146',

  // Bombardier CRJ
  CRJ1: 'crj700',
  CRJ2: 'crj700',
  CRJ7: 'crj700',
  CRJ9: 'crj900',
  CRJX: 'crj900',

  // Bombardier/Airbus A220 (CS100/CS300)
  BCS1: 'cs100',
  BCS3: 'cs300',
  CS10: 'cs100',
  CS30: 'cs300',

  // Embraer E-Jets
  E170: 'e170',
  E175: 'e170',
  E75S: 'e170',
  E75L: 'e170',
  E190: 'e190',
  E195: 'e190',
  E290: 'e190', // E190-E2 -> E190
  E295: 'e190', // E195-E2 -> E190

  // De Havilland Canada Dash 8
  DH8A: 'q400',
  DH8B: 'q400',
  DH8C: 'q400',
  DH8D: 'q400',
  DHC8: 'q400',
  Q400: 'q400',

  // Beluga
  BLGA: 'beluga',

  // Citation (generic bizjet)
  C500: 'citation',
  C501: 'citation',
  C510: 'citation',
  C525: 'citation',
  C526: 'citation',
  C550: 'citation',
  C551: 'citation',
  C55B: 'citation',
  C560: 'citation',
  C56X: 'citation',
  C650: 'citation',
  C680: 'citation',
  C68A: 'citation',
  C700: 'citation',
  C750: 'citation',
  C25A: 'citation',
  C25B: 'citation',
  C25C: 'citation',
  C25M: 'citation',

  // Helicopters
  H135: 'heli',
  H145: 'heli',
  H160: 'heli',
  H175: 'heli',
  EC35: 'heli',
  EC45: 'heli',
  AS50: 'heli',
  AS55: 'heli',
  AS65: 'heli',
  B06: 'heli',
  B105: 'heli',
  B212: 'heli',
  B407: 'heli',
  B412: 'heli',
  B429: 'heli',
  BK17: 'heli',
  S76: 'heli',
  S92: 'heli',
  R22: 'heli',
  R44: 'heli',
  R66: 'heli',

  // Piper PA-28
  P28A: 'pa28',
  P28B: 'pa28',
  P28R: 'pa28',
  P28T: 'pa28',
  PA28: 'pa28',

  // Gliders
  ASK2: 'ask21',
  AS21: 'ask21',
  GLID: 'ask21',
}

// Default fallback model when no dimensions available
const FALLBACK_MODEL = 'b738'
// GA fallback for non-airline aircraft (small single-engine)
const GA_FALLBACK_MODEL = 'pa28'

/**
 * Extract base aircraft type code from FAA format strings
 * Handles formats like: "B738", "B738/L", "H/B738/L", "B738/G"
 * Returns the 2-4 character aircraft type code
 */
function extractBaseAircraftType(aircraftType: string): string {
  const trimmed = aircraftType.trim().toUpperCase()

  // If no slash, return as-is
  if (!trimmed.includes('/')) {
    return trimmed
  }

  // Split by slash and find the aircraft type part
  // Aircraft types are typically 2-4 alphanumeric characters
  const parts = trimmed.split('/')

  // Common patterns:
  // "B738/L" -> ["B738", "L"] -> return "B738"
  // "H/B738/L" -> ["H", "B738", "L"] -> return "B738"
  // The aircraft type is usually 3-4 chars, while prefix (H/M/L) and suffix are 1-2 chars

  for (const part of parts) {
    // Aircraft type codes are 2-4 characters and start with a letter
    if (part.length >= 2 && part.length <= 4 && /^[A-Z]/.test(part)) {
      // Exclude single-letter wake categories and short equipment codes
      if (part.length === 1) continue
      // This looks like an aircraft type
      return part
    }
  }

  // Fallback: return first part
  return parts[0]
}

// Cache for model dimensions (populated on first use)
let modelDimensionsCache: Map<string, { wingspan: number; length: number }> | null = null

/**
 * Get dimensions for all available models
 */
function getModelDimensions(): Map<string, { wingspan: number; length: number }> {
  if (modelDimensionsCache) return modelDimensionsCache

  modelDimensionsCache = new Map()

  for (const model of AVAILABLE_MODELS) {
    const icao = MODEL_TO_ICAO[model]
    if (icao) {
      const dims = aircraftDimensionsService.getDimensions(icao)
      if (dims) {
        modelDimensionsCache.set(model, dims)
      }
    }
  }

  return modelDimensionsCache
}

/**
 * Find the closest model by dimensions using Euclidean distance
 * @param targetWingspan Target wingspan in meters
 * @param targetLength Target length in meters
 * @returns Best matching model name and non-uniform scale factors
 */
function findClosestModel(
  targetWingspan: number,
  targetLength: number,
): { model: string; scale: { x: number; y: number; z: number } } {
  const modelDims = getModelDimensions()

  let bestModel = FALLBACK_MODEL
  let bestDistance = Infinity
  let bestScale = { x: 1, y: 1, z: 1 }

  for (const [model, dims] of modelDims) {
    // Calculate normalized Euclidean distance
    // Normalize by target dimensions to weight wingspan and length equally
    const wingspanDiff = (dims.wingspan - targetWingspan) / targetWingspan
    const lengthDiff = (dims.length - targetLength) / targetLength
    const distance = Math.sqrt(wingspanDiff * wingspanDiff + lengthDiff * lengthDiff)

    if (distance < bestDistance) {
      bestDistance = distance
      bestModel = model

      bestScale = closestMatchScale({ wingspan: targetWingspan, length: targetLength }, dims)
    }
  }

  return { model: bestModel, scale: bestScale }
}

export interface ModelInfo {
  modelUrl: string
  scale: { x: number; y: number; z: number } // Per axis: x fuselage, y wings, z height
  matchType: 'exact' | 'closest' | 'fallback' | 'pending'
  matchedModel?: string // For debugging: which model was matched
  dimensions: AircraftDimensions // Dimensions of the actual model being used
  /** Additional heading rotation in degrees (180 for FSLTL models, custom for mods) */
  rotationOffset?: number
  /** Whether the model has animations (landing gear, etc.) */
  hasAnimations?: boolean
  /** VMR variation name (e.g., "FSLTL_FAIB_B738_American") for FSLTL matches */
  vmrVariationName?: string
  /** Whether this is an FSLTL/VMR model with custom liveries (affects tinting behavior) */
  isFsltl?: boolean
  /** MSFS model source info - set when conversion is pending */
  pendingMsfsModel?: SourceModelInfo
  /** Whether an MSFS model is currently being converted */
  msfsConversionPending?: boolean
}

type ModelScale = { x: number; y: number; z: number }

/** What the answers of one MSFS lookup share */
interface MsfsLookup {
  /** Dimensions of the aircraft the answer draws */
  dimensions: AircraftDimensions
  cacheKey: string
  aircraftPosition?: { lat: number; lon: number }
}

function msfsResult(
  matchType: 'exact' | 'closest' | 'pending',
  modelName: string,
  modelUrl: string,
  scale: ModelScale,
  dimensions: AircraftDimensions,
): ModelInfo {
  return { modelUrl, scale, matchType, matchedModel: modelName, dimensions, rotationOffset: 180, isFsltl: true }
}

/** A converted model drawn at its own size */
function exactResult(cachedPath: string, modelName: string, dimensions: AircraftDimensions): ModelInfo {
  return msfsResult('exact', modelName, convertToAssetUrlSync(cachedPath), { x: 1, y: 1, z: 1 }, dimensions)
}

/** A model whose conversion is under way: it has no URL yet */
function pendingResult(sourceInfo: SourceModelInfo, scale: ModelScale, dimensions: AircraftDimensions): ModelInfo {
  return {
    ...msfsResult('pending', sourceInfo.modelName, '', scale, dimensions),
    pendingMsfsModel: sourceInfo,
    msfsConversionPending: true,
  }
}

/** The converted file of a model name in the enabled sources, in priority order */
function findCachedModel(modelName: string): string | null {
  const { priority, enableFsltl, enableAig } = MSFSModelConversionService.getSettings()
  for (const source of priority) {
    if (!(source === 'fsltl' ? enableFsltl : enableAig)) continue
    const cachedPath = MSFSModelConversionService.getCachedModel(modelName, source)
    if (cachedPath) return cachedPath
  }
  return null
}

class AircraftModelServiceClass {
  /**
   * Cache of ModelInfo results by cache key: `{type}_{airline}`, `{type}@{CALLSIGN}` for an aircraft
   * with no airline code or with a private livery of its own, or the bare type when neither is known
   */
  private modelInfoCache = new Map<string, ModelInfo>()

  /** Keys with pending MSFS conversions - will be invalidated when conversion completes */
  private pendingConversions = new Set<string>()

  /**
   * The cache key of a model lookup. A registration match depends on the callsign, so an aircraft
   * with no airline code, or with a private livery of its own, is keyed by it.
   */
  private getCacheKey(aircraftType: string, airlineCode: string | null, callsign: string | null | undefined): string {
    if (callsign && (!airlineCode || MSFSModelConversionService.hasRegistration(aircraftType, callsign))) {
      return `${aircraftType}@${callsign.toUpperCase()}`
    }
    return airlineCode ? `${aircraftType}_${airlineCode}` : aircraftType
  }

  /**
   * Invalidate cache entries when MSFS conversion completes
   * Called by MSFSModelConversionService after successful conversion
   */
  invalidateCacheForModel(modelName: string): void {
    // Remove all cache entries that might be affected by this model
    // We don't know exactly which type+airline combos map to this model,
    // so we clear entries that have pending conversions
    for (const key of this.pendingConversions) {
      this.modelInfoCache.delete(key)
    }
    this.pendingConversions.clear()
    console.log(`[AircraftModelService] Cache invalidated for model: ${modelName}`)

    // Notify UI components that model info has changed
    // This allows components like ModelMatchingModal to re-render with updated match types
    window.dispatchEvent(new CustomEvent('model-conversion-complete', { detail: { modelName } }))
  }

  /**
   * Clear all cached model info (call when settings change)
   */
  clearCache(): void {
    this.modelInfoCache.clear()
    this.pendingConversions.clear()
  }

  /**
   * Get dimensions for a model file
   * @param modelName Model file name (without extension, e.g., "b738")
   * @returns Dimensions of the model, or B738 fallback if not found
   */
  private getModelDimensions(modelName: string): AircraftDimensions {
    const icao = MODEL_TO_ICAO[modelName]
    if (icao) {
      const dims = aircraftDimensionsService.getDimensions(icao)
      if (dims) return dims
    }
    // Fallback to B738 dimensions
    return { wingspan: 35.78, length: 39.47 }
  }

  /**
   * Try a source model: cached, already converting, or start its conversion
   *
   * @param scale Scale of a closest match, or null to draw the model as it is
   * @returns Model info, or null when the model failed to convert before
   */
  private trySourceModel(sourceInfo: SourceModelInfo, scale: ModelScale | null, lookup: MsfsLookup): ModelInfo | null {
    const { modelName, source } = sourceInfo
    if (MSFSModelConversionService.hasConversionFailed(modelName, source)) return null

    const cachedPath = MSFSModelConversionService.getCachedModel(modelName, source)
    if (cachedPath) {
      return scale
        ? msfsResult('closest', modelName, convertToAssetUrlSync(cachedPath), scale, lookup.dimensions)
        : exactResult(cachedPath, modelName, lookup.dimensions)
    }

    if (MSFSModelConversionService.isConverting(modelName, source)) {
      this.pendingConversions.add(lookup.cacheKey)
    } else {
      this.startConversion(sourceInfo, lookup)
    }
    return pendingResult(sourceInfo, scale ?? { x: 1, y: 1, z: 1 }, lookup.dimensions)
  }

  /** Convert a model in the background and drop the cached answers waiting for it */
  private startConversion(sourceInfo: SourceModelInfo, lookup: MsfsLookup): void {
    this.pendingConversions.add(lookup.cacheKey)
    MSFSModelConversionService.convertModel(sourceInfo, lookup.aircraftPosition)
      .then(() => {
        this.invalidateCacheForModel(sourceInfo.modelName)
      })
      .catch((err) => {
        console.error(`[ModelMatch] Conversion error for ${sourceInfo.modelName}:`, err)
        this.invalidateCacheForModel(sourceInfo.modelName)
      })
  }

  /** Try one candidate of the match, giving null when it cannot be used */
  private tryCandidate(candidate: MatchCandidate, lookup: MsfsLookup): ModelInfo | null {
    if (candidate.step === 'rule') {
      // A pre-converted model answers for a rule's name even when no source lists it
      const cachedPath = findCachedModel(candidate.modelName)
      if (cachedPath) return exactResult(cachedPath, candidate.modelName, lookup.dimensions)
      return candidate.model ? this.trySourceModel(candidate.model, null, lookup) : null
    }

    const result = this.trySourceModel(candidate.model, 'scale' in candidate ? candidate.scale : null, lookup)
    if (result && candidate.step === 'generic') result.matchType = 'fallback'
    return result
  }

  /**
   * Check for MSFS model match
   * Tries registration, exact type and airline, VMR rule, then nearest match, until one can be used
   *
   * @param cacheKey Cache key for tracking pending conversions
   * @param callsign Optional callsign for registration matching
   * @param aircraftPosition Optional position for conversion queue prioritization
   * @returns Model info with converted GLB, or null if no MSFS model available
   */
  private checkMsfsModel(
    aircraftType: string,
    airlineCode: string | null,
    cacheKey: string,
    callsign?: string | null,
    aircraftPosition?: { lat: number; lon: number },
  ): ModelInfo | null {
    const lookup: MsfsLookup = {
      dimensions: aircraftDimensionsService.getDimensions(aircraftType) ?? { wingspan: 35.78, length: 39.47 },
      cacheKey,
      aircraftPosition,
    }

    let alternatives = userVMRService.getAlternatives(aircraftType, airlineCode)
    // Generic models are identified by "_ZZZZ" in the name (base/no-livery variants)
    if (MSFSModelConversionService.getSettings().skipGenericVmrMatches) {
      alternatives = alternatives.filter((name) => !name.toUpperCase().includes('_ZZZZ'))
    }

    for (const candidate of MSFSModelConversionService.matchCandidates(
      aircraftType,
      airlineCode,
      callsign,
      alternatives,
    )) {
      const result = this.tryCandidate(candidate, lookup)
      if (result) return result
    }
    return null
  }

  /**
   * Get the model URL and scale for an aircraft type
   * @param aircraftType ICAO aircraft type code (e.g., "B738", "A320")
   * @param callsign Optional callsign for airline-specific model matching
   * @param aircraftPosition Optional position for conversion queue prioritization
   * @returns Model URL, scale factor, and match type
   */
  getModelInfo(
    aircraftType: string | null | undefined,
    callsign?: string | null,
    aircraftPosition?: { lat: number; lon: number },
  ): ModelInfo {
    const uniformScale = { x: 1, y: 1, z: 1 }
    const b738Dims = { wingspan: 35.78, length: 39.47 }
    const isGA = this.isGACallsign(callsign)
    const airlineCode = this.extractAirlineCode(callsign)

    // No aircraft type - try airline-specific narrowbody fallback, then generic
    if (!aircraftType) {
      // For airline callsigns, the narrowbody fallback scans a dozen types across the whole
      // index, so both its result and its miss are cached under a special key
      let unknownAirlineKey: string | null = null
      if (airlineCode && !isGA) {
        const airlineKey = `_UNKNOWN_${airlineCode}`
        unknownAirlineKey = airlineKey
        const cached = this.modelInfoCache.get(airlineKey)
        if (cached) {
          return cached
        }

        const airlineFallback = MSFSModelConversionService.findAirlineFallbackModel(airlineCode)
        if (airlineFallback) {
          // Try to get or convert the model
          const cachedPath = MSFSModelConversionService.getCachedModel(
            airlineFallback.modelName,
            airlineFallback.source,
          )
          if (cachedPath) {
            const result: ModelInfo = {
              modelUrl: convertToAssetUrlSync(cachedPath),
              scale: uniformScale,
              matchType: 'fallback',
              matchedModel: airlineFallback.modelName,
              dimensions: b738Dims,
              rotationOffset: 180,
              isFsltl: true,
            }
            this.modelInfoCache.set(airlineKey, result)
            return result
          }

          // Not cached - start conversion if not already converting
          if (
            !MSFSModelConversionService.isConverting(airlineFallback.modelName, airlineFallback.source) &&
            !MSFSModelConversionService.hasConversionFailed(airlineFallback.modelName, airlineFallback.source)
          ) {
            MSFSModelConversionService.convertModel(airlineFallback, aircraftPosition)
              .then(() => {
                this.modelInfoCache.delete(airlineKey)
                window.dispatchEvent(
                  new CustomEvent('model-conversion-complete', { detail: { modelName: airlineFallback.modelName } }),
                )
              })
              .catch(() => {
                this.modelInfoCache.delete(airlineKey)
              })
          }

          // Return pending result
          const pendingResult: ModelInfo = {
            modelUrl: '',
            scale: uniformScale,
            matchType: 'pending',
            matchedModel: airlineFallback.modelName,
            dimensions: b738Dims,
            rotationOffset: 180,
            isFsltl: true,
            pendingMsfsModel: airlineFallback,
            msfsConversionPending: true,
          }
          this.modelInfoCache.set(airlineKey, pendingResult)
          return pendingResult
        }
      }

      // Fall back to generic model (PA28 for GA, B738 otherwise)
      const fallbackModel = isGA ? GA_FALLBACK_MODEL : FALLBACK_MODEL
      const fallbackDims = this.getModelDimensions(fallbackModel)
      const fallbackResult: ModelInfo = {
        modelUrl: `./${fallbackModel}.glb`,
        scale: uniformScale,
        matchType: 'fallback',
        dimensions: fallbackDims,
      }
      // The airline has no narrowbody model: cache the generic answer so it is not rescanned
      if (unknownAirlineKey) this.modelInfoCache.set(unknownAirlineKey, fallbackResult)
      return fallbackResult
    }

    // Extract base aircraft type (strips equipment suffixes like "/L" from "B738/L")
    const normalized = extractBaseAircraftType(aircraftType)
    const cacheKey = this.getCacheKey(normalized, airlineCode, callsign)

    // Check cache first - avoids expensive lookups every frame
    const cached = this.modelInfoCache.get(cacheKey)
    if (cached) {
      return cached
    }

    // 1. Check MSFS models (highest priority - handles VMR rules + on-demand conversion)
    const msfsModel = this.checkMsfsModel(normalized, airlineCode, cacheKey, callsign, aircraftPosition)
    if (msfsModel) {
      this.modelInfoCache.set(cacheKey, msfsModel)
      return msfsModel
    }

    // 2. Check custom VMR rules from mods folder
    const customVMRMatch = customVMRService.findBestModel(normalized, airlineCode)
    if (customVMRMatch) {
      const targetDims = aircraftDimensionsService.getDimensions(normalized)
      const result: ModelInfo = {
        modelUrl: customVMRMatch.modelPath,
        scale: {
          x: customVMRMatch.scale,
          y: customVMRMatch.scale,
          z: customVMRMatch.scale,
        },
        matchType: 'exact',
        matchedModel: customVMRMatch.modelName,
        dimensions: targetDims ?? b738Dims,
        rotationOffset: customVMRMatch.rotationOffset?.y,
        isFsltl: true,
      }
      this.modelInfoCache.set(cacheKey, result)
      return result
    }

    // 3. Check explicit mapping for built-in models
    const mappedModel = TYPE_TO_MODEL[normalized]
    if (mappedModel && AVAILABLE_MODELS.has(mappedModel)) {
      const modelDims = this.getModelDimensions(mappedModel)
      const result: ModelInfo = {
        modelUrl: `./${mappedModel}.glb`,
        scale: uniformScale,
        matchType: 'exact',
        matchedModel: mappedModel,
        dimensions: modelDims,
      }
      this.modelInfoCache.set(cacheKey, result)
      return result
    }

    // 4. Try direct match (lowercase)
    const directMatch = normalized.toLowerCase()
    if (AVAILABLE_MODELS.has(directMatch)) {
      const directDims = this.getModelDimensions(directMatch)
      const result: ModelInfo = {
        modelUrl: `./${directMatch}.glb`,
        scale: uniformScale,
        matchType: 'exact',
        matchedModel: directMatch,
        dimensions: directDims,
      }
      this.modelInfoCache.set(cacheKey, result)
      return result
    }

    // 5. No direct built-in model - try to find closest built-in match by dimensions
    const targetDims = aircraftDimensionsService.getDimensions(normalized)
    if (targetDims?.wingspan && targetDims.length) {
      const { model, scale } = findClosestModel(targetDims.wingspan, targetDims.length)
      const closestDims = this.getModelDimensions(model)
      const result: ModelInfo = {
        modelUrl: `./${model}.glb`,
        scale,
        matchType: 'closest',
        matchedModel: model,
        dimensions: closestDims,
      }
      this.modelInfoCache.set(cacheKey, result)
      return result
    }

    // 6. Final fallback - use built-in model (PA28 for GA, B738 otherwise)
    const fallbackModel = isGA ? GA_FALLBACK_MODEL : FALLBACK_MODEL
    const finalFallbackDims = this.getModelDimensions(fallbackModel)
    const result: ModelInfo = {
      modelUrl: `./${fallbackModel}.glb`,
      scale: uniformScale,
      matchType: 'fallback',
      matchedModel: fallbackModel,
      dimensions: finalFallbackDims,
    }
    this.modelInfoCache.set(cacheKey, result)
    return result
  }

  /**
   * Extract airline ICAO code from callsign
   * Airline callsigns typically have 3-letter code followed by flight number
   * e.g., "UAL730" -> "UAL", "SWA3803" -> "SWA"
   * GA callsigns (N-numbers, etc.) return null
   */
  extractAirlineCode(callsign: string | null | undefined): string | null {
    if (!callsign) return null

    // Match pattern: 3 letters followed by digits (typical airline callsign)
    const match = callsign.match(/^([A-Z]{3})\d/)
    return match ? match[1] : null
  }

  /**
   * Check if a callsign appears to be a GA/private aircraft registration
   * rather than an airline callsign.
   *
   * GA callsigns are typically:
   * - N-numbers: N123AB, N1234A, N12345 (US)
   * - C-XXXX: C-FABC (Canada)
   * - G-XXXX: G-ABCD (UK)
   * - VH-XXX: VH-ABC (Australia)
   * - D-XXXX: D-ABCD (Germany)
   * - F-XXXX: F-ABCD (France)
   * - Or any callsign that doesn't match the airline pattern (3 letters + digits)
   *
   * @param callsign The aircraft callsign
   * @returns true if this appears to be a GA registration
   */
  isGACallsign(callsign: string | null | undefined): boolean {
    if (!callsign) return false

    const upper = callsign.toUpperCase()

    // Common registration patterns that are definitely GA
    // N-numbers (US): N followed by 1-5 alphanumeric
    if (/^N[0-9][0-9A-Z]{0,4}$/.test(upper)) return true

    // Country prefixes with hyphen: C-XXXX, G-XXXX, D-XXXX, F-XXXX, VH-XXX, etc.
    if (/^[A-Z]{1,2}-[A-Z0-9]{2,5}$/.test(upper)) return true

    // If it's not an airline callsign (3 letters + digits), treat as GA
    // This catches other registration formats
    return this.extractAirlineCode(callsign) === null
  }

  /**
   * Wait for a model conversion to complete
   * Useful for ensuring a model is ready before trying to load it
   *
   * @param aircraftType - Aircraft type code (e.g., "B738")
   * @param callsign - Optional callsign to help with model matching
   * @returns Conversion result when complete
   */
  async waitForConversion(
    aircraftType: string | null | undefined,
    callsign?: string | null,
  ): Promise<{ success: boolean; glbPath?: string; error?: string }> {
    // Poll for conversion completion every 100ms
    const maxWaitTime = 30000 // 30 second timeout
    const pollInterval = 100
    const startTime = Date.now()

    while (Date.now() - startTime < maxWaitTime) {
      const modelInfo = this.getModelInfo(aircraftType, callsign)

      // If model is ready (not pending), return success
      if (modelInfo.matchType !== 'pending') {
        return {
          success: true,
          glbPath: modelInfo.modelUrl,
        }
      }

      // Wait before polling again
      await new Promise((resolve) => setTimeout(resolve, pollInterval))
    }

    return {
      success: false,
      error: 'Model conversion timed out after 30 seconds',
    }
  }
}

// Singleton instance
export const aircraftModelService = new AircraftModelServiceClass()
