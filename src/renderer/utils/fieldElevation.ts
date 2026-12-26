import type { Airport } from '@/types/airport'

/** An airport's field elevation in feet MSL, or null when unknown: AirportService stores an unknown one as 0. */
export function fieldElevationFt(airport: Pick<Airport, 'elevation'> | null): number | null {
  return airport?.elevation || null
}
