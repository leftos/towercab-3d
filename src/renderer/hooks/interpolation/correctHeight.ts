/**
 * Owns one aircraft's height and attitude pass: the terrain correction, then the flare, slope and roll, over the entry
 * the converter wrote.
 */

import { applyCorrectedHeight } from '@/hooks/interpolation/clampTransition'
import { applyFlareAndNosewheel, applySlopeAndRoll } from '@/hooks/interpolation/flareAttitude'
import {
  type HeightPass,
  sharedHeightPass,
  sharedTerrainStateRef,
  type TerrainCorrectionState,
} from '@/hooks/interpolation/frameState'
import { applyGroundBlend, measureCandidateHeights } from '@/hooks/interpolation/groundBlend'
import { reportedOffset } from '@/hooks/interpolation/restOffset'
import { sharedGroundElevationMetersRef, terrainSampleFor } from '@/hooks/interpolation/terrainHeight'
import { geoidService } from '@/services/GeoidService'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import { isHoveringType } from '@/utils/aircraft/restingHeight'

/** Whether an aircraft is first drawn on the terrain with no ease onto it: a hovering type in contact. */
function startsClamped(entry: InterpolatedAircraftState): boolean {
  return entry.inContact === true && isHoveringType(entry.aircraftType)
}

/** An aircraft's terrain correction state, created on first sight. */
function terrainStateFor(callsign: string, entry: InterpolatedAircraftState): TerrainCorrectionState {
  let terrainState = sharedTerrainStateRef.current.get(callsign)
  if (!terrainState) {
    terrainState = {
      smoothedTerrainHeight: 0,
      prevClampState: startsClamped(entry),
      transition: null,
      prevCorrectedHeight: entry.interpolatedAltitude,
      lastFrameAt: null,
    }
    sharedTerrainStateRef.current.set(callsign, terrainState)
  }
  return terrainState
}

/** The terrain sample, what is taken off the reported height, and the height above ground. */
function measureAboveGround(callsign: string, entry: InterpolatedAircraftState, now: number, pass: HeightPass): void {
  // Aircraft altitude is already in ellipsoidal coordinates (converted in vatsimStore/RealTrafficService)
  pass.reportedEllipsoidHeight = entry.interpolatedAltitude
  const groundElevationMetersMsl = sharedGroundElevationMetersRef.current

  const terrainDataForAircraft = terrainSampleFor(entry)
  const sampledTerrainHeight = terrainDataForAircraft?.height
  pass.sampledTerrainHeight = sampledTerrainHeight
  pass.terrainSlopeDegrees = terrainDataForAircraft?.slopeDegrees ?? 0

  // A source with a height above ground reports a reference point its resting height above the wheels:
  // out of contact the aircraft is drawn that much lower, so its wheels sit at their true height
  // (a hovering type at its height over the sampled terrain)
  pass.restOffset = reportedOffset(callsign, entry, now, sampledTerrainHeight)
  pass.drawnReportedHeight = pass.reportedEllipsoidHeight - pass.restOffset

  // Use terrain sample if available, otherwise convert MSL ground elevation to ellipsoidal
  pass.altitudeAGL =
    sampledTerrainHeight !== undefined
      ? pass.drawnReportedHeight - sampledTerrainHeight
      : pass.drawnReportedHeight -
        geoidService.mslToEllipsoidal(entry.interpolatedLatitude, entry.interpolatedLongitude, groundElevationMetersMsl)
}

/**
 * Terrain correction and flare pitch for one aircraft, whatever its source, so that every rendering (models, labels,
 * etc.) has the same height.
 */
export function correctHeightAndAttitude(
  callsign: string,
  entry: InterpolatedAircraftState,
  now: number,
  orientationEnabled: boolean,
  orientationIntensity: number,
): void {
  const pass = sharedHeightPass
  const terrainState = terrainStateFor(callsign, entry)
  measureAboveGround(callsign, entry, now, pass)
  measureCandidateHeights(entry, terrainState, pass)
  applyGroundBlend(entry, terrainState, pass)
  applyCorrectedHeight(callsign, entry, terrainState, pass)
  // The flare reads the reported height from before the terrain correction
  if (orientationEnabled && pass.sampledTerrainHeight !== undefined) {
    applyFlareAndNosewheel(callsign, entry, pass.sampledTerrainHeight, pass, orientationIntensity)
  }
  applySlopeAndRoll(entry, pass)
}
