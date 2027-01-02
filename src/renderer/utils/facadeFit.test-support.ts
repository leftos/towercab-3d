import { FACADE_PIER_M } from '@/constants'
import { type FacadeFit, type FaceMatch, type FitGrammar, fittedBands, fittedRows } from '@/utils/facadeFit'

/** How far past a pier or band rounding may put an opening's edge, metres. */
const FIT_EPS = 1e-6

/** What puts bay `i` outside the run's end piers, or breaks a closed run's whole bays; undefined when it lies whole. */
function bayFault(fit: FacadeFit, match: FaceMatch, grammar: FitGrammar): string | undefined {
  const length = Math.abs(match.length)
  const i = Math.floor(fit.cell[0])
  if (match.length < 0) {
    const bays = length / fit.bay
    const whole = Math.abs(bays - Math.round(bays)) < 1e-6 && i >= 0 && i < Math.round(bays)
    return whole ? undefined : `bay ${i} of ${bays} round a closed run`
  }
  const left = FACADE_PIER_M + (i + grammar.lo[0]) * fit.bay
  const right = FACADE_PIER_M + (i + grammar.hi[0]) * fit.bay
  const whole = left >= FACADE_PIER_M - FIT_EPS && right <= length - FACADE_PIER_M + FIT_EPS
  return whole ? undefined : `bay ${i} from ${left} to ${right} m on a run of ${length} m`
}

/** What puts row `j` outside the face's base band and parapet; undefined when it lies whole. */
function rowFault(fit: FacadeFit, match: FaceMatch, grammar: FitGrammar, levels: number): string | undefined {
  const j = Math.floor(fit.cell[1])
  const wall = match.h1 - match.h0
  const bands = fittedBands(wall, fittedRows(wall, grammar, levels))
  const bottom = match.h0 + bands.base
  const low = bottom + (j + grammar.lo[1]) * fit.pitch
  const high = bottom + (j + grammar.hi[1]) * fit.pitch
  const whole = low >= bottom - FIT_EPS && high <= match.h1 - bands.parapet + FIT_EPS
  return whole ? undefined : `row ${j} from ${low} to ${high} m on a wall from ${match.h0} to ${match.h1} m`
}

/**
 * What keeps the opening holding a point from lying whole between the run's end piers and the face's bands. Plain
 * comparisons, for the sweeps: an `expect` and its label at every point cost several times the work under test.
 */
export function openingFault(fit: FacadeFit, match: FaceMatch, grammar: FitGrammar, levels = 0): string | undefined {
  return bayFault(fit, match, grammar) ?? rowFault(fit, match, grammar, levels)
}
