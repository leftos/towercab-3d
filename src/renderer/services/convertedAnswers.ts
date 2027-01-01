/** Which answers of the model service draw a converted file, and at which address */

import type { ModelInfo } from '@/services/AircraftModelService'
import { MSFSModelConversionService, type SourceModelInfo } from '@/services/MSFSModelConversionService'
import { convertToAssetUrlSync } from '@/utils/tauriApi'

/** What asks the conversion service for a converted model */
export type ConvertedModel = Pick<SourceModelInfo, 'modelName' | 'source'>

/** The converted model each answer drawn from one came from; built-in and custom-rule answers have none */
const drawnFrom = new WeakMap<ModelInfo, ConvertedModel>()

/** The converted model at each address given out since the files were last cleared and since its last failed load */
const givenOutAt = new Map<string, ConvertedModel>()

/** The address of a converted file, another one each time the files were cleared: Cesium keeps what it loads by address */
export function convertedAddress(cachedPath: string): string {
  const generation = MSFSModelConversionService.cacheGeneration
  const address = convertToAssetUrlSync(cachedPath)
  return generation > 0 ? `${address}?g=${generation}` : address
}

/** Note that an answer draws a converted model */
export function noteConverted(info: ModelInfo, { modelName, source }: ConvertedModel): void {
  drawnFrom.set(info, { modelName, source })
  givenOutAt.set(info.modelUrl, { modelName, source })
}

export const drawsConverted = (info: ModelInfo): boolean => drawnFrom.has(info)

/** The converted model an answer draws, or null when it draws a built-in or custom-rule one or is still pending */
export const convertedOf = (info: ModelInfo): ConvertedModel | null => drawnFrom.get(info) ?? null

/** Whether an answer's model can still be loaded: a converted one only while its file is known at the same address */
export function isStillLoadable(info: ModelInfo): boolean {
  const from = drawnFrom.get(info)
  if (!from) return true
  const cachedPath = MSFSModelConversionService.getCachedModel(from.modelName, from.source)
  return cachedPath !== null && convertedAddress(cachedPath) === info.modelUrl
}

/**
 * The converted model at an address whose load failed, or null for any other address. Loads of several
 * aircraft fail together, so the model is given once until its address is given out again.
 */
export function takeFailedAddress(address: string): ConvertedModel | null {
  const model = givenOutAt.get(address) ?? null
  givenOutAt.delete(address)
  return model
}

export function forgetAddresses(): void {
  givenOutAt.clear()
}

/** A pending answer that draws the built-in model meanwhile */
export function standInResult(pending: ModelInfo, { modelUrl, scale, dimensions }: ModelInfo): ModelInfo {
  return { ...pending, modelUrl, wantedUrl: '', scale, dimensions, rotationOffset: undefined, isFsltl: false }
}
