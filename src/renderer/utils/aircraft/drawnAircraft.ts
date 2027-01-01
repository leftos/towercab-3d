/**
 * The aircraft the model hook shows in a frame: which model each one has on screen, how it was placed and where it
 * stood.
 */
import type * as Cesium from 'cesium'
import type { InterpolatedAircraftState } from '@/types/vatsim'
import type { ModelPlacement } from '@/utils/aircraft/modelPool'

/** The address of the model a pool slot holds before any load has landed in it */
const POOL_START_MODEL_URL = './b738.glb'

/** One aircraft as a frame shows it */
export interface DrawnAircraft {
  /** The model on screen */
  model: Cesium.Model
  /** The address of the model on screen */
  url: string
  /** The rotation offset and scale it was drawn with */
  placement: ModelPlacement
  latitude: number
  longitude: number
  heading: number
  altitudeM: number
  displayTime: number
  /** Whether the model on screen stands in for the one wanted */
  isStandIn: boolean
}

/** What the frames keep: the aircraft shown in the last one and what is needed to say so */
export interface DrawnRecords {
  shown: Map<string, DrawnAircraft>
  /** Each callsign's object, used again from frame to frame */
  objects: Map<string, DrawnAircraft>
  /** The address each loaded model came from; a model without one is the pool's own */
  urls: WeakMap<Cesium.Model, string>
}

export const createDrawnRecords = (): DrawnRecords => ({ shown: new Map(), objects: new Map(), urls: new WeakMap() })

const blankAircraft = (model: Cesium.Model): DrawnAircraft => ({
  model,
  url: POOL_START_MODEL_URL,
  placement: { rotationOffset: 0, scale: { x: 1, y: 1, z: 1 } },
  latitude: 0,
  longitude: 0,
  heading: 0,
  altitudeM: 0,
  displayTime: 0,
  isStandIn: false,
})

/**
 * Notes an aircraft as shown in this frame.
 *
 * Args:
 *   records: What the frames keep.
 *   aircraft: The aircraft's interpolated state.
 *   model: The model in its slot.
 *   wanted: The address of the model to load, with wantedUrl where the one it should have is another: empty while
 *     none is known.
 *   placement: How the model was placed.
 */
export function fillDrawnAircraft(
  records: DrawnRecords,
  aircraft: InterpolatedAircraftState,
  model: Cesium.Model,
  wanted: { modelUrl: string; wantedUrl?: string },
  placement: ModelPlacement,
): void {
  const drawn = records.objects.get(aircraft.callsign) ?? blankAircraft(model)
  drawn.model = model
  drawn.url = records.urls.get(model) ?? POOL_START_MODEL_URL
  drawn.placement = placement
  drawn.latitude = aircraft.interpolatedLatitude
  drawn.longitude = aircraft.interpolatedLongitude
  drawn.heading = aircraft.interpolatedHeading
  drawn.altitudeM = aircraft.interpolatedAltitude
  drawn.displayTime = aircraft.displayTime
  drawn.isStandIn = drawn.url !== (wanted.wantedUrl ?? wanted.modelUrl)
  records.objects.set(aircraft.callsign, drawn)
  records.shown.set(aircraft.callsign, drawn)
}
