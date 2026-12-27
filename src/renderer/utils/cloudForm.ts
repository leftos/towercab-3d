/**
 * Which kind of cloud a METAR layer is drawn as, how thick, and the numbers the cloud shader shapes it with.
 * Pure, so that the rule can be tested as a table.
 */

import { FEET_TO_METERS } from '@/constants'
import {
  CB_THICKNESS_MIN_M,
  CLOUD_CAP_SHARE,
  CLOUD_CEILING_COVERAGE_THRESHOLD,
  CLOUD_CELL_FILL,
  CLOUD_CELLS,
  CLOUD_FORM_HOLD,
  CLOUD_LAYER_APART_M,
  CLOUD_NOISE,
  CLOUD_SHEETS,
  CLOUD_STORM,
  CLOUD_STORM_FILL,
  CLOUD_THICKNESS_M,
  type CloudCellLook,
  type CloudForm,
  CUMULUS_BASE_BELOW_FT,
  CUMULUS_THICKNESS_MIN_M,
  STRATUS_BASE_BELOW_FT,
  TCU_THICKNESS_MIN_M,
} from '@/constants/weather'
import type { CloudLayer, Convective } from '@/types'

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

/** What a layer was last drawn as: its base in meters then, its form and how a layer above left it */
export type HeldForm = Pick<CloudLayerUniform, 'base' | 'form' | 'thickness' | 'capped'>

/** The form each convective suffix is drawn as; no other layer is drawn as one of these */
export const CONVECTIVE_FORMS: Readonly<Record<Convective, CloudForm>> = { CB: 'cumulonimbus', TCU: 'toweringCumulus' }

/** Whether a form is a CB or TCU */
export function isStormForm(form: CloudForm): boolean {
  return form === 'cumulonimbus' || form === 'toweringCumulus'
}

type CellForm = keyof typeof CLOUD_CELLS
type ApartForm = CellForm | 'cumulonimbus'

function isCellForm(form: CloudForm): form is CellForm {
  return form in CLOUD_CELLS
}

/** Whether a form is clouds that stand apart */
function isApart(form: CloudForm): form is ApartForm {
  return form === 'cumulonimbus' || isCellForm(form)
}

function isBroken(type: string): boolean {
  return type === 'BKN' || type === 'OVC'
}

function formOf({ altitude, type, convective }: CloudLayer): CloudForm {
  if (convective) return CONVECTIVE_FORMS[convective]
  if (isBroken(type)) {
    return altitude < STRATUS_BASE_BELOW_FT * FEET_TO_METERS ? 'stratus' : 'stratocumulus'
  }
  const low = altitude < CUMULUS_BASE_BELOW_FT * FEET_TO_METERS
  return low && (type === 'FEW' || type === 'SCT') ? 'cumulus' : 'stratocumulus'
}

/** How far past a limit a base or a room has to be before what was drawn last changes, meters */
const HOLD_M = CLOUD_FORM_HOLD.baseFt * FEET_TO_METERS

const FORM_LIMITS_M = [STRATUS_BASE_BELOW_FT, CUMULUS_BASE_BELOW_FT].map((feet) => feet * FEET_TO_METERS)

/** The layer as it is, and with its cover, its base or both on the other side of a limit it is hardly past */
function nearbyLayers(layer: CloudLayer): CloudLayer[] {
  const { altitude, coverage, type } = layer
  const nearCover = Math.abs(coverage - CLOUD_CEILING_COVERAGE_THRESHOLD) < CLOUD_FORM_HOLD.coverage
  const types = nearCover ? [type, isBroken(type) ? 'SCT' : 'BKN'] : [type]
  const across = FORM_LIMITS_M.filter((limit) => Math.abs(altitude - limit) < HOLD_M)
  const altitudes = [altitude, ...across.map((limit) => (altitude < limit ? limit : limit - 1))]
  return types.flatMap((nearType) => altitudes.map((base) => ({ ...layer, type: nearType, altitude: base })))
}

/** The layer to take the form of: one on the near side of a limit while the form drawn last calls for it */
function heldLayer(layer: CloudLayer, held: CloudForm | null): CloudLayer {
  return nearbyLayers(layer).find((nearby) => formOf(nearby) === held) ?? layer
}

/** Height that each layer above a base leaves to clouds standing apart */
function roomsAbove(baseM: number, basesM: readonly number[]): number[] {
  return basesM
    .filter((aboveM) => aboveM - baseM >= CLOUD_LAYER_APART_M)
    .map((aboveM) => (aboveM - baseM) * CLOUD_CAP_SHARE)
}

/**
 * Height that the layers above leave to clouds of a form, or Infinity where none cuts them off. A CB or TCU
 * drawn before takes the room nearer to its thickness then, of those with its least thickness off by the hold.
 */
function roomUnder(rooms: readonly number[], form: ApartForm, fullM: number, held: HeldForm | null): number {
  if (form === 'cumulus') return Math.max(Math.min(...rooms), CUMULUS_THICKNESS_MIN_M)
  const leastM = form === 'cumulonimbus' ? CB_THICKNESS_MIN_M : TCU_THICKNESS_MIN_M
  const lowestFrom = (fromM: number) => Math.min(...rooms.filter((roomM) => roomM >= fromM))
  if (!held) return lowestFrom(leastM)
  const cutBy = lowestFrom(leastM - HOLD_M)
  const without = lowestFrom(leastM + HOLD_M)
  const offM = (roomM: number) => Math.abs(Math.min(roomM, fullM) - held.thickness)
  return offM(without) < offM(cutBy) ? without : cutBy
}

/**
 * The form a layer is drawn as and its thickness.
 *
 * CB and TCU decide first. Broken and overcast layers are stratus under STRATUS_BASE_BELOW_FT and stratocumulus from
 * there; few and scattered ones are cumulus under CUMULUS_BASE_BELOW_FT and flat patches from there. Hardly past one
 * of these limits (CLOUD_FORM_HOLD), a layer keeps the form it was last drawn as. The top of cumulus stays under the next
 * layer's base; a CB or TCU ends under the lowest layer that leaves it its least thickness, and rises through nearer ones.
 * A layer drawn as the same form before keeps that least thickness off by CLOUD_FORM_HOLD.baseFt, and whether it
 * was cut off while both the room and the thickness it had are within that of its full thickness.
 *
 * @param layer - A layer with cloud in it
 * @param basesM - The bases of the layers drawn in meters, in any order; its own may be among them
 * @param held - What it was last drawn as, or null for a layer not drawn before
 */
export function cloudFormOf(
  layer: CloudLayer,
  basesM: readonly number[],
  held: HeldForm | null,
): { form: CloudForm; thicknessM: number; capped: boolean } {
  const drawnLike = heldLayer(layer, held?.form ?? null)
  const form = formOf(drawnLike)
  const fullM = CLOUD_THICKNESS_M[form][drawnLike.type] ?? CLOUD_THICKNESS_M[form].other
  if (!isApart(form)) return { form, thicknessM: fullM, capped: false }
  const last = held?.form === form ? held : null
  const roomM = roomUnder(roomsAbove(layer.altitude, basesM), form, fullM, last)
  const nearFull = (thicknessM: number) => Math.abs(thicknessM - fullM) < HOLD_M
  const capped = last && nearFull(roomM) && nearFull(last.thickness) ? last.capped : roomM < fullM
  return { form, thicknessM: Math.min(roomM, fullM), capped }
}

/**
 * Share of the cell map that clouds standing apart claim for a coverage, by CLOUD_CELL_FILL.
 *
 * @param coverage - Sky fraction covered, 0..1
 * @param factor - Their form's `fill` or `cutFill`, which applies to every point short of a full sky
 */
export function cloudFill(coverage: number, factor: number): number {
  return fillAt(
    CLOUD_CELL_FILL.map(([from, fill]) => [from, from < 1 ? fill * factor : fill]),
    coverage,
  )
}

/** The value of a table at a coverage, straight between its points */
function fillAt(table: readonly (readonly [coverage: number, fill: number])[], coverage: number): number {
  const at = Math.max(
    table.findIndex(([from]) => from >= Math.min(coverage, 1)),
    1,
  )
  const [[c0, f0], [c1, f1]] = [table[at - 1], table[at]]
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
  /** 1 for storms of the storm map, 0 for any other form */
  storm: number
}

function cellUniforms(look: CloudCellLook, layer: CloudLayerUniform): CloudFormUniforms {
  const { cellM, billow, gain, gloom, lumps, column } = look
  // Towers that a layer above cuts off all reach it.
  const uneven = layer.capped && layer.form !== 'cumulus' ? 0 : look.uneven
  const fill = cloudFill(layer.coverage, layer.capped ? look.cutFill : look.fill)
  return { cellM, billow, gain, gloom, lumps, column, anvil: 0, uneven, fill, storm: 0 }
}

function stormUniforms({ capped, coverage }: CloudLayerUniform): CloudFormUniforms {
  const { gain, gloom, lumps, column } = CLOUD_STORM
  const [cellM, billow] = capped
    ? [CLOUD_STORM.cutCellM, CLOUD_STORM.cutBillow]
    : [CLOUD_STORM.cellM, CLOUD_STORM.billow]
  const fill = fillAt(CLOUD_STORM_FILL[capped ? 'cut' : 'open'], coverage)
  // Under a full sky the bodies grow together below the anvils, so that the base is as full as reported.
  const apart = Math.min(1, (1 - Math.min(coverage, 1)) / (1 - CLOUD_STORM_FILL.open[3][0]))
  const { anvil, uneven } = capped ? { anvil: 0, uneven: 0 } : CLOUD_STORM
  return { cellM, billow, gain, gloom, lumps, column, anvil: anvil * apart, uneven: uneven * apart, fill, storm: 1 }
}

/** The numbers the shader shapes a layer with. */
export function cloudFormUniforms(layer: CloudLayerUniform): CloudFormUniforms {
  const { form, coverage } = layer
  if (form === 'cumulonimbus') return stormUniforms(layer)
  if (isCellForm(form)) return cellUniforms(CLOUD_CELLS[form], layer)
  const { billow, overcastGain, overcastFloor, brokenFloor } = CLOUD_SHEETS[form as keyof typeof CLOUD_SHEETS]
  const overcast = coverage >= CLOUD_NOISE.overcastCoverage
  const [gain, fill] = overcast ? [overcastGain, overcastFloor] : [CLOUD_NOISE.edgeGain, brokenFloor]
  return { cellM: 0, billow, gain, gloom: 0, fill, lumps: 0, column: 1, anvil: 0, uneven: 0, storm: 0 }
}
