import { aircraftDimensionsService } from '../services/AircraftDimensionsService'
import { aircraftModelService } from '../services/AircraftModelService'

/** B738 wingspan the dimension table falls back to for a type it does not know, meters */
const FALLBACK_WINGSPAN_METERS = 35.78

/**
 * Wingspan of an aircraft used to size its label's leader line.
 *
 * A drawn aircraft looks its wingspan up through the model service, as its model is already being
 * resolved. A label whose aircraft is too small to draw reads the dimensions table directly, so
 * showing a label never starts an MSFS model conversion.
 */
export function wingspanForLabel(aircraftType: string | null | undefined, isDrawn: boolean): number {
  if (isDrawn) return aircraftModelService.getModelInfo(aircraftType).dimensions.wingspan
  return aircraftDimensionsService.getDimensions(aircraftType)?.wingspan ?? FALLBACK_WINGSPAN_METERS
}
