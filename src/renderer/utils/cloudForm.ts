/**
 * Which kind of cloud a METAR layer is drawn as, how thick, and the numbers the cloud shader shapes it with.
 * Pure, so that the rule can be tested as a table.
 */

import { FEET_TO_METERS } from '@/constants'
import {
  CLOUD_CAP_SHARE,
  CLOUD_CELL_FILL,
  CLOUD_CELLS,
  CLOUD_LAYER_APART_M,
  CLOUD_NOISE,
  CLOUD_SHEETS,
  CLOUD_THICKNESS_M,
  type CloudCellLook,
  type CloudForm,
  CUMULUS_BASE_BELOW_FT,
  CUMULUS_THICKNESS_MIN_M,
  STRATUS_BASE_BELOW_FT,
} from '@/constants/weather'
import type { CloudLayer } from '@/types'

/** One cloud slab the shader draws */
export interface CloudLayerUniform {
  /** Cloud base in meters above the anchor's ground */
  base: number
  /** Slab thickness in meters */
  thickness: number
  /** Sky fraction covered, 0..1 */
  coverage: number
  form: CloudForm
  /** Whether a layer above cuts its clouds off */
  capped: boolean
}

type CellForm = keyof typeof CLOUD_CELLS

function isCellForm(form: CloudForm): form is CellForm {
  return form in CLOUD_CELLS
}

function formOf({ altitude, type, convective }: CloudLayer): CloudForm {
  if (convective === 'CB') return 'cumulonimbus'
  if (convective === 'TCU') return 'toweringCumulus'
  if (type === 'BKN' || type === 'OVC') {
    return altitude < STRATUS_BASE_BELOW_FT * FEET_TO_METERS ? 'stratus' : 'stratocumulus'
  }
  const low = altitude < CUMULUS_BASE_BELOW_FT * FEET_TO_METERS
  return low && (type === 'FEW' || type === 'SCT') ? 'cumulus' : 'stratocumulus'
}

/**
 * The form a layer is drawn as and its thickness.
 *
 * CB and TCU decide first. Broken and overcast layers are stratus under STRATUS_BASE_BELOW_FT and stratocumulus from
 * there; few and scattered ones are cumulus under CUMULUS_BASE_BELOW_FT and flat patches from there. The top of
 * clouds that stand apart stays under the next layer's base.
 *
 * @param layer - A layer with cloud in it
 * @param basesM - The bases of the report's cloudy layers in meters, in any order; its own may be among them
 */
export function cloudFormOf(
  layer: CloudLayer,
  basesM: readonly number[],
): { form: CloudForm; thicknessM: number; capped: boolean } {
  const form = formOf(layer)
  const thicknessM = CLOUD_THICKNESS_M[form][layer.type] ?? CLOUD_THICKNESS_M[form].other
  if (!isCellForm(form)) return { form, thicknessM, capped: false }
  const above = basesM.filter((baseM) => baseM - layer.altitude >= CLOUD_LAYER_APART_M)
  const roomM = (Math.min(...above) - layer.altitude) * CLOUD_CAP_SHARE
  if (roomM >= thicknessM) return { form, thicknessM, capped: false }
  return { form, thicknessM: form === 'cumulus' ? Math.max(roomM, CUMULUS_THICKNESS_MIN_M) : roomM, capped: true }
}

/**
 * Share of the cell map that clouds standing apart claim for a coverage, by CLOUD_CELL_FILL.
 *
 * @param coverage - Sky fraction covered, 0..1
 * @param factor - Their form's `fill` or `cutFill`, which applies to every point short of a full sky
 */
export function cloudFill(coverage: number, factor: number): number {
  const at = Math.max(
    CLOUD_CELL_FILL.findIndex(([from]) => from >= Math.min(coverage, 1)),
    1,
  )
  const [[c0, f0], [c1, f1]] = [at - 1, at].map((point) => {
    const [from, fill] = CLOUD_CELL_FILL[point]
    return [from, from < 1 ? fill * factor : fill]
  })
  return f0 + ((f1 - f0) * (coverage - c0)) / (c1 - c0)
}

/** What the shader shapes one layer with; see `u_formShape`, `u_formCells` and `u_formUneven` there */
export interface CloudFormUniforms {
  /** Distance between clouds in meters; 0 for a sheet */
  cellM: number
  billow: number
  gain: number
  gloom: number
  /** Share of the cell map filled, or what a sheet holds on top of its noise */
  fill: number
  lumps: number
  column: number
  anvil: number
  uneven: number
}

function cellUniforms(look: CloudCellLook, layer: CloudLayerUniform): CloudFormUniforms {
  const { cellM, billow, gain, gloom, lumps, column } = look
  // Clouds that a layer above cuts off all reach it, and have no room for an anvil.
  const { anvil, uneven } = layer.capped && layer.form !== 'cumulus' ? { anvil: 0, uneven: 0 } : look
  const fill = cloudFill(layer.coverage, layer.capped ? look.cutFill : look.fill)
  return { cellM, billow, gain, gloom, lumps, column, anvil, uneven, fill }
}

/** The numbers the shader shapes a layer with. */
export function cloudFormUniforms(layer: CloudLayerUniform): CloudFormUniforms {
  const { form, coverage } = layer
  if (isCellForm(form)) return cellUniforms(CLOUD_CELLS[form], layer)
  const { billow, overcastGain, overcastFloor, brokenFloor } = CLOUD_SHEETS[form as keyof typeof CLOUD_SHEETS]
  const overcast = coverage >= CLOUD_NOISE.overcastCoverage
  const [gain, fill] = overcast ? [overcastGain, overcastFloor] : [CLOUD_NOISE.edgeGain, brokenFloor]
  return { cellM: 0, billow, gain, gloom: 0, fill, lumps: 0, column: 1, anvil: 0, uneven: 0 }
}
