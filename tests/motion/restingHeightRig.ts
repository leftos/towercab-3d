/**
 * vNAS reports the height above ground of a reference point, so an aircraft at rest reads its resting height, which
 * varies by type and by simulator (TC3D-316, TC3D-354): one A320 was measured live at 9.0 ft and another at -0.31 ft;
 * the scenarios here use A320 9.0 ft, B77L 13.6 ft, C17 5.9 ft and MD11 16.44 ft. Contact is decided on the height over
 * the aircraft's own resting height, once learned from slow vNAS samples, else its type's once two consecutive samples
 * of its own sit within 1 ft of it (TC3D-397); only then is it taken off the drawn height. Until then lane B
 * decides (`laneB.test.ts`): contact at or below 16 ft once a run of samples has settled after a descent, then over a
 * provisional resting height taken from the run, the drawn height easing over 1 s of display time.
 */

import { expect } from 'vitest'
import type { AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'
import type { FrameRecord, ScenarioOptions, ScenarioResult } from './harness'

export const RESTING_HEIGHTS_FT = { A320: 9.0, B77L: 13.6, C17: 5.9 }
export const LOW_PASS_FT = 40
export const LOW_PASS_CHECK_MAX_AGL_M = 100 * 0.3048
// The 3 ft entry is reached before touchdown: the sim's flare sinks at 2 ft/s below 4.8 ft (measured lead 1.53 s)
export const LEARNED_TOUCHDOWN_LAG_MAX_S = 1.6
export const TAXI_SEGMENTS = ['taxi_straight1', 'taxi_turn_left', 'taxi_straight2', 'taxi_turn_right_lineup']

export const BASE: ScenarioOptions = {
  fps: 60,
  useVnas: true,
  vnasFirst: false,
  durationS: 720,
  restingHeightsFt: RESTING_HEIGHTS_FT,
  goAroundFt: LOW_PASS_FT,
}

export function frames(result: ScenarioResult, callsign: string): FrameRecord[] {
  const recs = result.frames.get(callsign) ?? []
  expect(recs.length, `${callsign} frames`).toBeGreaterThan(1000)
  return recs
}

/** Seconds from the arrival's reported touchdown to its first frame in contact. */
export function touchdownLag(result: ScenarioResult): number {
  const touchdown = result.flights.find((f) => f.callsign === 'ARR1')?.events.rollout ?? Number.NaN
  const first = frames(result, 'ARR1').find((r) => r.inContact === true)
  expect(first, 'a frame in contact').toBeDefined()
  return (first?.tLocal ?? Number.NaN) - touchdown
}

export const FT = 0.3048
export const B77L_REST_M = RESTING_HEIGHTS_FT.B77L * FT
export const AIRBORNE_CHECK_MIN_AGL_M = 30 // above the 30 m over which the ground offset fades
export const DRAWN_HEIGHT_DIFF_MAX_M = 1e-6

// vNAS has taken over from VATSIM once two of its samples are in and the display time has passed them
export const VNAS_TAKEOVER_S = 5

/** Scenario second at which the harness starts a flight's vNAS feed: 20 s after its first VATSIM report. */
export function vnasStartS(result: ScenarioResult, callsign: string): number {
  const flight = result.flights.find((f) => f.callsign === callsign)
  expect(flight, callsign).toBeDefined()
  return 3 + 15 * Math.ceil(((flight?.offset ?? 0) - 3) / 15) + 20
}

/** Frames once the vNAS feed, with its height, has taken over from VATSIM (two samples and the display delay). */
export function vnasFrames(result: ScenarioResult, callsign: string): FrameRecord[] {
  const start = vnasStartS(result, callsign) + VNAS_TAKEOVER_S
  return frames(result, callsign).filter((r) => r.frameTime >= start)
}

// The terrain clamp draws an aircraft in contact this far over the ground (GROUND_AIRCRAFT_TERRAIN_OFFSET)
export const CLAMPED_GROUND_M = 0.1

export const EASED_ERR_MAX_M = 0.05

/** A stationary vNAS sample at second `t` reporting `heightFt`, as the timeline store takes it. */
export function stoppedVnasSample(t: number, heightFt: number): AircraftObservation {
  const observedAt = Date.UTC(2026, 0, 1, 12, 0, 0) + t * 1000
  return {
    latitude: 37.72,
    longitude: -122.22,
    altitude: 10,
    heading: 90,
    groundspeed: 0,
    groundTrack: 90,
    headingIsTrue: true,
    onGround: true,
    pitch: null,
    roll: null,
    verticalRate: null,
    observedAt,
    receivedAt: observedAt + 80,
    source: 'vnas',
    displayDelay: 1500,
    heightAboveGround: heightFt * FT,
  }
}

export const typed = (aircraftType: string | null): AircraftMetadata => ({
  cid: 1,
  aircraftType,
  transponder: '1200',
  departure: null,
  arrival: null,
})

// 115 kt east along the 37.72 degree parallel, in degrees of longitude a second
const LANDING_LONGITUDE_DEG_PER_S = (115 * 1852) / 3600 / (111_320 * Math.cos((37.72 * Math.PI) / 180))

/**
 * A vNAS sample at second `t` of an aircraft landing east at 115 kt, too fast to be a resting-height sample and moving,
 * so no bracket starts stopped.
 */
export const landingVnasSample = (t: number, heightFt: number): AircraftObservation => ({
  ...stoppedVnasSample(t, heightFt),
  longitude: -122.22 + t * LANDING_LONGITUDE_DEG_PER_S,
  groundspeed: 115,
})
