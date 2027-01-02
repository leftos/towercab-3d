/** The lamps that the development harness puts on the stage, to be seen and measured. */

import * as Cesium from 'cesium'
import { lampLayerOf } from '@/hooks/useLamps'
import type { StagedLamp, StagedLampKind } from '@/types/harness'
import { facadeNightAt } from '@/utils/facadeNight'
import type { LampLayer } from '@/utils/lamps/lampLayer'
import {
  flashShiftS,
  LAMP_GROUPS,
  type LampGroup,
  type LampLook,
  landingWidth,
  ownBodyToleranceM,
  type PlacedLamp,
  packLamp,
  packThrownLight,
  type ThrownLight,
  type Vector,
} from '@/utils/lamps/lampMath'

const WHITE = [1, 0.95, 0.85] as const
const RUNWAY_GROUP = 0
const TAXIWAY_GROUP = 1
const AIRCRAFT_GROUP = 2

/** How far the drawn ground may be off in height, metres, before it hides a lamp on it */
const GROUND_ERROR_M = 0.3
/** Depth of a staged aircraft's own body before its lamps, metres */
const STAGED_BODY_M = 20

const sector = (colour: LampLook['colour'], candela: number, halfDeg: number): LampLook => ({
  colour,
  candela,
  innerDeg: halfDeg - 5,
  outerDeg: halfDeg + 5,
  side: 0,
})
const edge = (colour: LampLook['colour']): LampLook => ({
  colour,
  candela: 10_000,
  innerDeg: 8,
  outerDeg: 45,
  side: 0.05,
})

interface StagedLook {
  look: LampLook
  group: LampGroup
  /** How far its beam points above the horizon, degrees */
  riseDeg: number
  /** Radius of its glow close by, metres; 0 for a lamp on the ground */
  haloM: number
}

const onRunway = (look: LampLook): StagedLook => ({ look, group: RUNWAY_GROUP, riseDeg: 4, haloM: 0 })
const onAircraft = (look: LampLook, haloM: number, riseDeg = 0): StagedLook => ({
  look,
  group: AIRCRAFT_GROUP,
  riseDeg,
  haloM,
})

const BEACON_COLOUR = [1, 0.06, 0.03] as const
/** Times the width of its glow a beacon has from afar, and the red light it throws on the aircraft and the ground */
const BEACON = {
  width: 1.6,
  skin: { radiusM: 5, strength: 0.5 },
  ground: { radiusM: 11, strength: 0.35 },
}

const STAGED_LOOKS: Readonly<Record<StagedLampKind, StagedLook>> = {
  runwayEdge: onRunway(edge(WHITE)),
  runwayThreshold: onRunway(edge([0.1, 1, 0.45])),
  runwayCentre: onRunway({ colour: WHITE, candela: 5000, innerDeg: 8, outerDeg: 40, side: 0.003 }),
  taxiwayCentre: {
    look: { colour: [0.1, 1, 0.45], candela: 200, innerDeg: 20, outerDeg: 80, side: 0.1, bothWays: true },
    group: TAXIWAY_GROUP,
    riseDeg: 0,
    haloM: 0,
  },
  navRed: onAircraft(sector([1, 0.08, 0.04], 60, 55), 0.5),
  navGreen: onAircraft(sector([0.08, 1, 0.4], 60, 55), 0.5),
  navWhite: onAircraft(sector(WHITE, 40, 70), 0.5),
  beacon: onAircraft(
    {
      colour: BEACON_COLOUR,
      candela: 400,
      innerDeg: 180,
      outerDeg: 180,
      side: 1,
      flash: { periodS: 1, litS: 0.1 },
    },
    2.25,
  ),
  strobe: onAircraft(
    {
      colour: [0.55, 0.76, 1],
      candela: 30_000,
      innerDeg: 84,
      outerDeg: 93,
      side: 0,
      flash: { periodS: 1.2, litS: 0.1 },
    },
    0.67,
  ),
  taxi: onAircraft({ colour: [1, 0.94, 0.82], candela: 40_000, innerDeg: 6, outerDeg: 50, side: 0.002 }, 0.5, -3.4),
  landing: onAircraft(
    { colour: [1, 0.96, 0.88], candela: 300_000, innerDeg: 4, outerDeg: 45, side: 0.0006 },
    0.5,
    -3.4,
  ),
}

/** A lamp and the ground under it, earth-fixed */
interface StandingLamp {
  lamp: PlacedLamp
  kind: StagedLampKind
  heightM: number
  ground: Vector
}

/** The newest staging of each viewer: an older one whose terrain answers late is void */
const newest = new WeakMap<Cesium.Viewer, object>()

/** The height of the terrain below each lamp, metres */
async function groundHeights(viewer: Cesium.Viewer, lamps: readonly StagedLamp[]): Promise<number[]> {
  const places = lamps.map(({ lat, lon }) => Cesium.Cartographic.fromDegrees(lon, lat))
  await Cesium.sampleTerrainMostDetailed(viewer.terrainProvider, places)
  return places.map(({ height }, i) => {
    if (Number.isFinite(height)) return height
    throw new Error(`The terrain knows no height for the lamp at ${lamps[i].lat}, ${lamps[i].lon}`)
  })
}

function standingLamp({ lat, lon, heightM, kind, heading }: StagedLamp, groundM: number): StandingLamp {
  const { look, group, riseDeg, haloM } = STAGED_LOOKS[kind]
  const place = Cesium.Cartesian3.fromDegrees(lon, lat, groundM + heightM)
  const turn = Cesium.Math.toRadians(heading)
  const rise = Cesium.Math.toRadians(riseDeg)
  const level = Math.cos(rise)
  const axis = new Cesium.Cartesian3(Math.sin(turn) * level, Math.cos(turn) * level, Math.sin(rise))
  Cesium.Matrix4.multiplyByPointAsVector(Cesium.Transforms.eastNorthUpToFixedFrame(place), axis, axis)
  return {
    lamp: {
      look,
      place,
      axis,
      shiftS: look.flash ? flashShiftS(kind, look.flash.periodS) : 0,
      toleranceM: -GROUND_ERROR_M,
      group,
      width: kind === 'beacon' ? BEACON.width : 1,
      haloM,
    },
    kind,
    heightM,
    ground: Cesium.Cartesian3.fromDegrees(lon, lat, groundM),
  }
}

/** The red light of the beacons on the aircraft, and on the ground where it reaches so far down */
function thrownBy(lamps: readonly StandingLamp[]): ThrownLight[] {
  return lamps
    .filter(({ kind }) => kind === 'beacon')
    .flatMap(({ lamp, heightM, ground }) => {
      const { flash, colour } = lamp.look
      const shared = { colour, flash, shiftS: lamp.shiftS, group: lamp.group }
      const onSkin = { ...shared, ...BEACON.skin, place: lamp.place }
      return heightM < BEACON.ground.radiusM ? [onSkin, { ...shared, ...BEACON.ground, place: ground }] : [onSkin]
    })
}

/** Writes the lamps of aircraft as the eye sees them in this frame */
function movingWriter(layer: LampLayer, viewer: Cesium.Viewer, lamps: readonly StandingLamp[]) {
  const allThrown = thrownBy(lamps)
  return (sunDeg: number): void => {
    const thrown = facadeNightAt(sunDeg) > 0 ? allThrown : []
    const eye = viewer.camera.positionWC
    layer.writeMovingLamps(thrown.length + lamps.length, (data, origin) => {
      for (const [i, light] of thrown.entries()) packThrownLight(data, i, light, origin)
      for (const [i, { lamp, kind }] of lamps.entries()) {
        const distanceM = Cesium.Cartesian3.distance(eye, lamp.place as Cesium.Cartesian3)
        lamp.toleranceM = ownBodyToleranceM(distanceM, STAGED_BODY_M)
        if (kind === 'landing' || kind === 'taxi') lamp.width = landingWidth(distanceM, sunDeg)
        packLamp(data, thrown.length + i, lamp, origin)
      }
    })
  }
}

/**
 * Puts lamps on the stage in place of those there were
 *
 * @param viewer - The viewer they are drawn in
 * @param lamps - The lamps; null takes them away
 * @param groupGains - How many times their light the runway's, the taxiways' and the aircraft's lamps have, 1 each
 *   where it is left out
 */
export async function stageLamps(
  viewer: Cesium.Viewer,
  lamps: readonly StagedLamp[] | null,
  groupGains: readonly number[] = [],
): Promise<void> {
  const layer = lampLayerOf(viewer)
  if (!layer) throw new Error('This viewer draws no lamps')
  const mine = {}
  newest.set(viewer, mine)
  const wanted = lamps ?? []
  const unknown = wanted.find(({ kind }) => !(kind in STAGED_LOOKS))
  if (unknown) throw new Error(`There is no lamp of the kind ${unknown.kind}: ${Object.keys(STAGED_LOOKS).join(', ')}`)
  const heights = wanted.length > 0 ? await groundHeights(viewer, wanted) : []
  if (newest.get(viewer) !== mine || layer.isDestroyed()) return
  for (let group = 0; group < LAMP_GROUPS; group++) layer.setGroupGain(group as LampGroup, groupGains[group] ?? 1)
  const standing = wanted.map((lamp, i) => standingLamp(lamp, heights[i]))
  const isMoving = ({ lamp }: StandingLamp) => lamp.group === AIRCRAFT_GROUP
  layer.setFixedLamps(standing.filter((lamp) => !isMoving(lamp)).map(({ lamp }) => lamp))
  layer.writeMovingLamps(0, () => {})
  const moving = standing.filter(isMoving)
  layer.writeFrame = moving.length > 0 ? movingWriter(layer, viewer, moving) : null
}
