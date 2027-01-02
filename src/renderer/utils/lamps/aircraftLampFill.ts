/** Writes the lights of every aircraft of a frame into their layer. */

import * as Cesium from 'cesium'
import { getAircraftDataSource } from '@/hooks/useAircraftDataSource'
import { aircraftDimensionsService } from '@/services/AircraftDimensionsService'
import type { Runway } from '@/types/airport'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import type { DrawnAircraft } from '@/utils/aircraft/drawnAircraft'
import { headingDifference } from '@/utils/aircraft/geoMath'
import { isOnRunway, occupiedRunway } from '@/utils/aircraft/runwayGeometry'
import { facadeNightAt } from '@/utils/facadeNight'
import { AIRCRAFT_LOOKS, type AircraftLamp, aimOf, lampsBySize, lampsOfModel } from '@/utils/lamps/aircraftLampTable'
import { aircraftLightState, type LightState } from '@/utils/lamps/aircraftLightState'
import type { LampLayer } from '@/utils/lamps/lampLayer'
import { flashShiftS, LAMP_RULE, LAMP_STRIDE, packLamp } from '@/utils/lamps/lampMath'
import { aircraftModelHeading } from '@/utils/modelOrientation'

/** How long a stopped aircraft keeps its beacon */
const KEEPS_BEACON_MS = 5 * 60_000
/** How far a light may lie under the skin of its model; more where it is placed by the aircraft's size alone */
const TOLERANCE_M = 0.5
const TURNED_BACK_DEG = 180
const START_LAMPS = 256

export interface AircraftLampInputs {
  aircraft: ReadonlyMap<string, InterpolatedAircraftState>
  drawn: ReadonlyMap<string, DrawnAircraft>
  runways: readonly Runway[]
}

const isOn = (lamp: AircraftLamp, state: LightState): boolean => {
  if (lamp.kind === 'beacon' || lamp.kind === 'strobe' || lamp.kind === 'taxi') return state[lamp.kind]
  return lamp.kind === 'landing' ? state.landing : state.navigation
}

/** The lights of a viewer's aircraft, and what is remembered of their movement */
export class AircraftLampFill {
  private readonly movedAt = new Map<string, number>()
  private readonly byModel = new Map<string, AircraftLamp[]>()
  private readonly frame = new Cesium.Matrix4()
  private readonly place = new Cesium.Cartesian3()
  private readonly axis = new Cesium.Cartesian3()
  private readonly matrix = new Cesium.Matrix4()
  private count = 0

  constructor(
    private readonly layer: LampLayer,
    private readonly viewer: Cesium.Viewer,
    private readonly inputs: () => AircraftLampInputs,
  ) {}

  /** Writes the lights of this frame, in the earth's axes round the camera */
  fill(sunDeg: number): void {
    const { aircraft, drawn, runways } = this.inputs()
    const origin = this.viewer.camera.positionWC
    this.layer.setFrame(Cesium.Matrix4.fromTranslation(origin, this.frame))
    this.count = 0
    const isNight = facadeNightAt(sunDeg) > 0
    for (const state of aircraft.values()) {
      const lights = this.lightsOf(state, runways, isNight)
      const shown = drawn.get(state.callsign)
      const lamps = shown ? this.lampsOf(shown, state) : this.farLamps(state)
      const turn = shown && shown.placement.rotationOffset !== TURNED_BACK_DEG ? -1 : 1
      const matrix = shown ? shown.model.modelMatrix : this.farMatrix(state)
      for (const lamp of lamps) if (isOn(lamp, lights)) this.write(lamp, matrix, turn, origin, state.callsign)
    }
    this.layer.changed(this.count)
  }

  private lampsOf({ url }: DrawnAircraft, { aircraftType }: InterpolatedAircraftState): AircraftLamp[] {
    const key = `${url} ${aircraftType ?? ''} ${aircraftDimensionsService.isLoaded()}`
    const known = this.byModel.get(key)
    if (known) return known
    const lamps = lampsOfModel(url, aircraftDimensionsService.getDimensions(aircraftType))
    this.byModel.set(key, lamps)
    return lamps
  }

  private farLamps({ aircraftType }: InterpolatedAircraftState): AircraftLamp[] {
    const key = `far ${aircraftType ?? ''} ${aircraftDimensionsService.isLoaded()}`
    const known = this.byModel.get(key)
    if (known) return known
    const { length, wingspan } = aircraftDimensionsService.getDimensions(aircraftType) ?? { length: 38, wingspan: 34 }
    const lamps = lampsBySize({ noseM: length / 2, tailM: -length / 2, spanM: wingspan, groundM: 0 })
    this.byModel.set(key, lamps)
    return lamps
  }

  private farMatrix(state: InterpolatedAircraftState): Cesium.Matrix4 {
    const { interpolatedLongitude: lon, interpolatedLatitude: lat, interpolatedAltitude: height } = state
    const at = Cesium.Cartesian3.fromDegrees(lon, lat, height, undefined, this.place)
    const turned = new Cesium.HeadingPitchRoll(
      aircraftModelHeading(state.interpolatedHeading, TURNED_BACK_DEG),
      Cesium.Math.toRadians(state.interpolatedPitch),
      Cesium.Math.toRadians(state.interpolatedRoll),
    )
    return Cesium.Transforms.headingPitchRollToFixedFrame(at, turned, undefined, undefined, this.matrix)
  }

  private lightsOf(state: InterpolatedAircraftState, runways: readonly Runway[], isNight: boolean): LightState {
    const { callsign, interpolatedGroundspeed: groundspeedKt, interpolatedHeading: heading } = state
    const { interpolatedLatitude: lat, interpolatedLongitude: lon } = state
    const now = getAircraftDataSource().timestamp
    if (groundspeedKt > 1) this.movedAt.set(callsign, now)
    const sinceMs = now - (this.movedAt.get(callsign) ?? Number.NEGATIVE_INFINITY)
    return aircraftLightState({
      isParked: state.isParked === true,
      inContact: state.inContact !== false,
      altitudeM: state.reportedAltitude,
      groundspeedKt,
      hasMovedLately: sinceMs >= 0 && sinceMs < KEEPS_BEACON_MS,
      isBackward: groundspeedKt > 0.5 && Math.abs(headingDifference(state.track, heading)) > 90,
      isOnRunway: runways.some((runway) => isOnRunway(lat, lon, runway)),
      isAlongRunway: occupiedRunway(lat, lon, heading, [...runways]) !== null,
      isNight,
    })
  }

  private write(
    lamp: AircraftLamp,
    matrix: Cesium.Matrix4,
    turn: number,
    origin: Cesium.Cartesian3,
    name: string,
  ): void {
    const { layer, place, axis } = this
    if ((this.count + 1) * LAMP_STRIDE > layer.data.length) {
      const grown = new Float32Array(Math.max(layer.data.length * 2, START_LAMPS * LAMP_STRIDE))
      grown.set(layer.data)
      layer.data = grown
    }
    const [ahead, right, up] = lamp.at
    Cesium.Cartesian3.fromElements(turn * ahead, -turn * right, up, place)
    Cesium.Matrix4.multiplyByPoint(matrix, place, place)
    Cesium.Cartesian3.subtract(place, origin, place)
    const aim = aimOf(lamp)
    Cesium.Cartesian3.fromElements(turn * aim[0], -turn * aim[1], aim[2], axis)
    Cesium.Cartesian3.normalize(Cesium.Matrix4.multiplyByPointAsVector(matrix, axis, axis), axis)
    const look = AIRCRAFT_LOOKS[lamp.kind]
    packLamp(layer.data, this.count++, {
      look,
      place: [place.x, place.y, place.z],
      axis: [axis.x, axis.y, axis.z],
      shiftS: look.flash ? flashShiftS(`${name} ${lamp.kind}`, look.flash.periodS) : 0,
      toleranceM: TOLERANCE_M,
      rule: LAMP_RULE.plain,
    })
  }
}
