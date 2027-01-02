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
import {
  AIRCRAFT_LOOKS,
  type AircraftLamp,
  aimOf,
  BEACON_STRENGTH,
  beaconTrial,
  HALO_M,
  inDrawingOrder,
  lampsBySize,
  lampsOfModel,
} from '@/utils/lamps/aircraftLampTable'
import { aircraftLightState, type LightState } from '@/utils/lamps/aircraftLightState'
import type { LampLayer } from '@/utils/lamps/lampLayer'
import { flashShiftS, LAMP_RULE, LAMP_STRIDE, landingWidth, packLamp } from '@/utils/lamps/lampMath'
import { aircraftModelHeading } from '@/utils/modelOrientation'

/** How long a stopped aircraft keeps its beacon */
const KEEPS_BEACON_MS = 5 * 60_000
/** How far a light may lie under the skin of its model; those of wingtips, tail and beacons are placed less exactly */
const BEAM_TOLERANCE_M = 0.5
const TIP_TOLERANCE_M = 1.5
/**
 * From afar the whole aircraft is a few pixels wide, so its nose would hide the lights of its wings on some frames and
 * not on others. So its own body hides none: this is the least it lets through, and a share of the distance, since the
 * depth drawn for so small a body is off by more the farther it is.
 */
const FAR_TOLERANCE_M = 25
const FAR_TOLERANCE_SHARE = 0.01
const NEAR_M = 500
const FAR_M = 1000
/** The same for a beacon that throws light: the nose must not hide the one under the belly from ahead */
const BEACON_NEAR_M = 100
const BEACON_FAR_M = 400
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

function toleranceOf(kind: AircraftLamp['kind'], distanceM: number): number {
  const near = kind === 'landing' || kind === 'taxi' ? BEAM_TOLERANCE_M : TIP_TOLERANCE_M
  const far = Math.max(FAR_TOLERANCE_M, FAR_TOLERANCE_SHARE * distanceM)
  const isThrown = kind === 'beacon' && BEACON_STRENGTH[beaconTrial.mode].skin !== null
  const [from, to] = isThrown ? [BEACON_NEAR_M, BEACON_FAR_M] : [NEAR_M, FAR_M]
  const share = Cesium.Math.clamp((distanceM - from) / (to - from), 0, 1)
  return near + (far - near) * share
}

/** The share of its full size a light is drawn in; seen from above all keep theirs */
function widthOf(kind: AircraftLamp['kind'], distanceM: number, sunDeg: number): number {
  if (kind === 'beacon') return BEACON_STRENGTH[beaconTrial.mode].width
  return kind === 'landing' ? landingWidth(distanceM, sunDeg) : 1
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
  private sunDeg = 0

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
    this.sunDeg = sunDeg
    const isNight = facadeNightAt(sunDeg) > 0
    for (const state of aircraft.values()) {
      const lights = this.lightsOf(state, runways, isNight)
      const shown = drawn.get(state.callsign)
      const lamps = shown ? this.lampsOf(shown, state) : this.farLamps(state)
      const turn = shown && shown.placement.rotationOffset !== TURNED_BACK_DEG ? -1 : 1
      const matrix = shown ? shown.model.modelMatrix : this.farMatrix(state)
      const isInAir = state.inContact === false
      for (const lamp of lamps) {
        if (!isOn(lamp, lights) || (lamp.wash && (!isNight || (lamp.wash.isGround && isInAir)))) continue
        this.write(lamp, matrix, turn, origin, state.callsign)
      }
    }
    this.layer.changed(this.count)
  }

  private lampsOf({ url }: DrawnAircraft, { aircraftType }: InterpolatedAircraftState): AircraftLamp[] {
    const key = `${beaconTrial.mode} ${url} ${aircraftType ?? ''} ${aircraftDimensionsService.isLoaded()}`
    const known = this.byModel.get(key)
    if (known) return known
    const lamps = inDrawingOrder(lampsOfModel(url, aircraftDimensionsService.getDimensions(aircraftType)))
    this.byModel.set(key, lamps)
    return lamps
  }

  private farLamps({ aircraftType }: InterpolatedAircraftState): AircraftLamp[] {
    const key = `${beaconTrial.mode} far ${aircraftType ?? ''} ${aircraftDimensionsService.isLoaded()}`
    const known = this.byModel.get(key)
    if (known) return known
    const { length, wingspan } = aircraftDimensionsService.getDimensions(aircraftType) ?? { length: 38, wingspan: 34 }
    const lamps = inDrawingOrder(lampsBySize({ noseM: length / 2, tailM: -length / 2, spanM: wingspan, groundM: 0 }))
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
    const distanceM = Cesium.Cartesian3.magnitude(place)
    const aim = aimOf(lamp)
    Cesium.Cartesian3.fromElements(turn * aim[0], -turn * aim[1], aim[2], axis)
    Cesium.Cartesian3.normalize(Cesium.Matrix4.multiplyByPointAsVector(matrix, axis, axis), axis)
    const { wash, kind } = lamp
    const known = AIRCRAFT_LOOKS[kind]
    const look = kind === 'beacon' && beaconTrial.isHeld ? { ...known, flash: undefined } : known
    const haloM = kind === 'beacon' ? BEACON_STRENGTH[beaconTrial.mode].haloM : HALO_M[kind]
    packLamp(layer.data, this.count++, {
      look,
      place: [place.x, place.y, place.z],
      axis: [axis.x, axis.y, axis.z],
      shiftS: look.flash ? flashShiftS(`${name} ${lamp.kind}`, look.flash.periodS) : 0,
      toleranceM: toleranceOf(lamp.kind, distanceM),
      rule: LAMP_RULE.plain,
      width: wash?.strength ?? (layer.isTopDown ? 1 : widthOf(kind, distanceM, this.sunDeg)),
      haloM: wash?.radiusM ?? haloM,
      isWash: wash !== undefined,
    })
  }
}
