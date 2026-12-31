/**
 * The ground state of an airport's station: its type, which one is in force, and when two are the same.
 *
 * The module imports no store.
 */
import type { GroundState } from '@/utils/groundSnow'

/** What lies on the ground, and the station whose reports say so */
export interface StationGroundState extends GroundState {
  stationIcao: string
}

/** Where a ground state is read from: worked out from the reports, and held in its place */
export interface GroundStateSource {
  groundState: StationGroundState | null
  heldGroundState: StationGroundState | null
}

/** The ground state everything reads: the held one while there is one, else the one worked out */
export function groundStateInForce({ groundState, heldGroundState }: GroundStateSource): StationGroundState | null {
  return heldGroundState ?? groundState
}

/** Whether two ground states have the same station and values */
export function groundStateEqual(a: StationGroundState | null, b: StationGroundState | null): boolean {
  if (a === null || b === null) return a === b
  return (
    a.stationIcao === b.stationIcao &&
    a.waterMm === b.waterMm &&
    a.depthMm === b.depthMm &&
    a.isLoose === b.isLoose &&
    a.wetness === b.wetness &&
    a.standingMm === b.standingMm
  )
}
