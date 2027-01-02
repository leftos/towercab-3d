/** Puts an airport's lights on the ground and into their layer. */

import * as Cesium from 'cesium'
import { AIRPORT_LOOKS, type AirfieldData, type AirportLamp, airportLamps } from '@/utils/lamps/airportLayout'
import type { LampLayer } from '@/utils/lamps/lampLayer'
import { LAMP_STRIDE, packLamp } from '@/utils/lamps/lampMath'

/** How far the drawn ground may be off in height, metres, before it hides a lamp on it */
const GROUND_ERROR_M = 0.3

let airfields: Promise<Record<string, AirfieldData>> | null = null

async function readAirfields(): Promise<Record<string, AirfieldData>> {
  const response = await fetch('./trial/airfield-lights.json')
  if (!response.ok) throw new Error(`The airfield lights file answered ${response.status}`)
  return response.json()
}

/** The lights of an airport, none for one the trial's file does not hold */
export async function lampsOfAirport(icao: string): Promise<AirportLamp[]> {
  airfields ??= readAirfields()
  const airfield = (await airfields)[icao]
  return airfield ? airportLamps(airfield) : []
}

/**
 * Stands the lamps on the terrain and writes them into the layer
 *
 * @param isWanted - Asked once the terrain has answered: a newer request may have made this one void
 */
export async function placeAirportLamps(
  layer: LampLayer,
  lamps: readonly AirportLamp[],
  terrain: Cesium.TerrainProvider,
  isWanted: () => boolean,
): Promise<void> {
  const places = lamps.map(({ lat, lon }) => Cesium.Cartographic.fromDegrees(lon, lat))
  const levels = lamps.map(({ levelWith }) => levelWith && Cesium.Cartographic.fromDegrees(levelWith[1], levelWith[0]))
  const asked = [...places, ...levels.filter((level) => level !== undefined)]
  await Cesium.sampleTerrainMostDetailed(terrain, asked)
  if (!isWanted()) return
  const known = places.find(({ height }) => Number.isFinite(height))
  if (!known) throw new Error('The terrain knows no height at this airport')
  const origin = Cesium.Cartesian3.fromRadians(places[0].longitude, places[0].latitude, known.height)
  const toFixed = Cesium.Transforms.eastNorthUpToFixedFrame(origin)
  const fromFixed = Cesium.Matrix4.inverseTransformation(toFixed, new Cesium.Matrix4())
  const data = new Float32Array(lamps.length * LAMP_STRIDE)
  const at = new Cesium.Cartesian3()
  lamps.forEach((lamp, index) => {
    const { longitude, latitude, height } = places[index]
    const ground = Number.isFinite(height) ? height : known.height
    const onGround = Math.max(ground, levels[index]?.height ?? ground) + lamp.upM
    Cesium.Cartesian3.fromRadians(longitude, latitude, onGround, undefined, at)
    Cesium.Matrix4.multiplyByPoint(fromFixed, at, at)
    const rise = Cesium.Math.toRadians(lamp.riseDeg)
    const level = Math.cos(rise)
    packLamp(data, index, {
      look: AIRPORT_LOOKS[lamp.kind],
      place: [at.x, at.y, at.z],
      axis: [lamp.facing[0] * level, lamp.facing[1] * level, Math.sin(rise)],
      shiftS: lamp.shiftS,
      toleranceM: -GROUND_ERROR_M,
      rule: lamp.rule,
      width: 1,
      haloM: 0,
    })
  })
  layer.setFrame(toFixed)
  layer.data = data
  layer.changed(lamps.length)
}
