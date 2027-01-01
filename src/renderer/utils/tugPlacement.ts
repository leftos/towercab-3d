/**
 * Where an aircraft's pushback tug stands and points, and how its parts are posed, at one drawn instant, with no memory
 * between frames.
 *
 * `tugWay` makes the nose wheel's way from the samples and is to be called once per new sample; `placeTug` reads it each
 * frame. The way is a chain of the backward steps alone, and everything hitched is a function of the travel along it, so
 * a pause holds the angles and noise, a creep forward or a jump neither turns the tug nor rolls its wheels.
 *
 * Positions are flat metres east and north of the reference point of the pose passed in, headings compass degrees.
 */

import {
  PUSH_END_PAUSE_MS,
  TUG_AVERAGE_M,
  TUG_AVERAGE_STEP_M,
  TUG_AWAY_DISTANCE_M,
  TUG_BAR_CLEARANCE_M,
  TUG_BAR_LENGTH_M,
  TUG_BODY_LOOK_BACK_M,
  TUG_GATE_CLEAR_M,
  TUG_GATE_MS,
  TUG_GATE_OPEN_DEG,
  TUG_HINGE_MAX_DEG,
  TUG_LEAVE_MS,
  TUG_LET_GO_DISTANCE_M,
  TUG_LET_GO_MS,
  TUG_LOOK_BACK_M,
  TUG_MAX_ANGLE_DEG,
  TUG_TURN_RADIUS_M,
} from '@/constants/pushbackTug'
import type { AircraftObservation } from '@/types/aircraft-timeline'
import { headingDifference } from '@/utils/aircraft/geoMath'
import { type Push, sampleSteps, type TugKind, type TugSide, type TugState } from '@/utils/aircraft/pushbackTug'
import type { NoseWheelRule } from '@/utils/gltf/types'

const METERS_PER_DEGREE = 111_320
const RADIANS = Math.PI / 180

export interface TugPoint {
  eastM: number
  northM: number
}

/** The aircraft as drawn */
export interface TugPose {
  latitude: number
  longitude: number
  heading: number
}

/** The nose wheel's axle from the pose's reference point, and the nose tip ahead of the axle */
export interface TugNose {
  /** What the nose wheel's place in the model comes from */
  rule: NoseWheelRule
  aheadM: number
  rightM: number
  tipAheadM: number
}

/** The nose wheel's way through one push */
export interface TugWay {
  push: Push
  nose: TugNose
  /** The nose wheel's travel before the way's own start */
  beforeM: number
  /** The observedAt of the newest sample the way has a step to */
  seenTo: number
  /** Travel over time: it rises over a backward step's own time and stands still otherwise */
  times: number[]
  timeTravelM: number[]
  /** The chain: the travel to each vertex, the axle's place there and the aircraft's heading */
  travelM: number[]
  points: TugPoint[]
  headings: number[]
}

export interface TugPlacementInput {
  kind: TugKind
  state: TugState
  /** The way of the push whose tug is shown */
  way: TugWay
  /** The aircraft as drawn in this frame while the tug is hitched; once it has let go, the pose frozen at that moment */
  pose: TugPose
  /** The displayed instant */
  time: number
}

export interface TugPlacement {
  /** The model's origin: the hitch on the ground */
  origin: TugPoint
  /** Where the tug node turns: the hitch pin of the tow-bar tug, the origin of the low one */
  pin: TugPoint
  /** The model's +X, which points away from the aircraft */
  tugHeading: number
  /** From the origin to the hitch pin; null for the low tug */
  barHeading: number | null
  barLengthM: number | null
  /** How far each of the low tug's gates is open, 0 for the tow-bar tug */
  gateOpenDeg: number
  /** How far the tug has rolled along its +X since the push began, negative while it pushes */
  rolledM: number
  /** The nose wheel against the aircraft's nose, positive to the right */
  noseWheelDeg: number
  opacity: number
}

/** The tug as the push leaves it at an instant, its angles against the aircraft's heading */
interface Hitch {
  barAngle: number
  tugAngle: number
  rolledM: number
}

const normalized = (deg: number) => ((deg % 360) + 360) % 360

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** The point a distance ahead of and to the right of another, as seen along a heading */
function offset(from: TugPoint, heading: number, aheadM: number, rightM = 0): TugPoint {
  const [sin, cos] = [Math.sin(heading * RADIANS), Math.cos(heading * RADIANS)]
  return { eastM: from.eastM + aheadM * sin + rightM * cos, northM: from.northM + aheadM * cos - rightM * sin }
}

/** Where a value falls in an ascending list: the index below it and the share of the way to the next, held at the ends */
function locate(list: number[], value: number): { i: number; next: number; share: number } {
  let [low, high] = [0, list.length - 1]
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (list[middle] <= value) low = middle
    else high = middle - 1
  }
  const next = Math.min(low + 1, list.length - 1)
  const span = list[next] - list[low]
  return { i: low, next, share: span > 0 ? clamp((value - list[low]) / span, 0, 1) : 0 }
}

const between = (from: number, to: number, share: number) => from + (to - from) * share

/** The travel along the way's own chain at a time */
function travelAt(way: TugWay, time: number): number {
  const { i, next, share } = locate(way.times, time)
  return between(way.timeTravelM[i], way.timeTravelM[next], share)
}

function placeOnChain(way: TugWay, travelM: number): TugPoint {
  const { i, next, share } = locate(way.travelM, travelM)
  const [from, to] = [way.points[i], way.points[next]]
  return { eastM: between(from.eastM, to.eastM, share), northM: between(from.northM, to.northM, share) }
}

function headingOnChain(way: TugWay, travelM: number): number {
  const { i, next, share } = locate(way.travelM, travelM)
  return normalized(way.headings[i] + headingDifference(way.headings[i], way.headings[next]) * share)
}

/**
 * The heading from a point's place to where it was lookBackM of the nose wheel's travel earlier, averaged over the last
 * stretch of travel, or null while it has not moved.
 */
function directionAt(placeAt: (travelM: number) => TugPoint, travelM: number, lookBackM: number): number | null {
  let [east, north] = [0, 0]
  for (let ago = 0; ago <= TUG_AVERAGE_M; ago += TUG_AVERAGE_STEP_M) {
    const at = Math.max(0, travelM - ago)
    const here = placeAt(at)
    const back = placeAt(Math.max(0, at - lookBackM))
    const length = Math.hypot(back.eastM - here.eastM, back.northM - here.northM)
    if (length < 1e-9) continue
    east += (back.eastM - here.eastM) / length
    north += (back.northM - here.northM) / length
  }
  return east === 0 && north === 0 ? null : normalized(Math.atan2(east, north) / RADIANS)
}

/** The share a value that grows in over a distance of travel has reached */
const grownIn = (way: TugWay, travelM: number, overM: number) => Math.min(1, (way.beforeM + travelM) / overM)

const withinLimit = (angle: number) => clamp(angle, -TUG_MAX_ANGLE_DEG, TUG_MAX_ANGLE_DEG)

/** The angle of the bar, or of the low tug, against the aircraft's heading, blended in from straight over the first metre */
function barAngleAt(way: TugWay, travelM: number): number {
  const direction = directionAt((at) => placeOnChain(way, at), travelM, TUG_LOOK_BACK_M)
  if (direction === null) return 0
  const off = headingDifference(headingOnChain(way, travelM), direction)
  // A nose wheel travelling straight back gives no side for the bar to stand on, so the limit closes to 0 there
  const most = Math.min(TUG_MAX_ANGLE_DEG, 180 - Math.abs(off))
  return clamp(off, -most, most) * grownIn(way, travelM, TUG_LOOK_BACK_M)
}

/** The tow-bar tug's angle against the aircraft's heading: along the hitch pin's path, held near its bar's angle */
function tugAngleAt(way: TugWay, travelM: number, barM: number, barAngle: number): number {
  const pinAt = (at: number) => offset(placeOnChain(way, at), headingOnChain(way, at) + barAngleAt(way, at), barM)
  const direction = directionAt(pinAt, travelM, TUG_BODY_LOOK_BACK_M)
  if (direction === null) return barAngle
  const offBar = headingDifference(headingOnChain(way, travelM) + barAngle, direction)
  // A pin path pointing straight back along the bar gives no side to swing to, so the hold closes to 0 there
  const most = Math.min(TUG_HINGE_MAX_DEG, 180 - Math.abs(offBar))
  const held = withinLimit(barAngle + clamp(offBar, -most, most))
  return barAngle + (held - barAngle) * grownIn(way, travelM, TUG_BODY_LOOK_BACK_M)
}

/** The tug hitched at a point of travel; barM is null for the low tug, which turns with the nose wheel itself */
function hitchAt(way: TugWay, travelM: number, barM: number | null): Hitch {
  const barAngle = barAngleAt(way, travelM)
  const tugAngle = barM === null ? barAngle : tugAngleAt(way, travelM, barM, barAngle)
  return { barAngle, tugAngle, rolledM: 0 - (way.beforeM + travelM) }
}

/**
 * Whether a push carries an earlier way on: the way covers where the push now begins, the source is the same and the
 * push started by the earlier one's last backward step. That one having been cut or having moved off counts against it
 * only when this push begins after that step.
 */
function isCarriedOn(push: Push, earlier: TugWay): boolean {
  const start = push.origin.observedAt
  const { origin, source, cut, movedOffAt, lastBackwardAt } = earlier.push
  const covered = start >= origin.observedAt && start <= earlier.seenTo
  const endedBefore = start > lastBackwardAt && (cut !== null || movedOffAt !== null)
  return covered && source === push.source && !endedBefore && push.startedAt <= lastBackwardAt
}

/**
 * The travel before a push's own start: older samples are dropped, and the same push then begins further on along the
 * way the earlier one already covered. Another push starts at 0.
 */
function travelBefore(push: Push, earlier: TugWay | null): number {
  if (!earlier || !isCarriedOn(push, earlier)) return 0
  return earlier.beforeM + travelAt(earlier, push.origin.observedAt)
}

/** How far the nose wheel's axle moved from one sample to the next */
function axleStep(from: AircraftObservation, to: AircraftObservation, nose: TugNose): TugPoint {
  const eastPerDegree = METERS_PER_DEGREE * Math.cos(from.latitude * RADIANS)
  const moved = {
    eastM: (to.longitude - from.longitude) * eastPerDegree,
    northM: (to.latitude - from.latitude) * METERS_PER_DEGREE,
  }
  const now = offset(moved, to.heading, nose.aheadM, nose.rightM)
  const before = offset({ eastM: 0, northM: 0 }, from.heading, nose.aheadM, nose.rightM)
  return { eastM: now.eastM - before.eastM, northM: now.northM - before.northM }
}

/**
 * Turns the chain about its end, headings with it: the aircraft turned over a stretch the chain leaves out, and what the
 * chain has covered keeps its angles to the nose.
 */
function turnChain(way: TugWay, deg: number): void {
  const end = way.points[way.points.length - 1]
  way.points = way.points.map((point) => offset(end, deg, point.northM - end.northM, point.eastM - end.eastM))
  way.headings = way.headings.map((heading) => normalized(heading + deg))
}

/**
 * The nose wheel's way through a push, to be made once per new sample.
 *
 * Args:
 *   push: The push whose tug is shown, as pushShownAt gives it; the way belongs to that push.
 *   samples: The aircraft's samples by observedAt, sources mixed: all that are stored.
 *   nose: The aircraft's nose wheel.
 *   earlier: The way made at the sample before, or null.
 *
 * Returns:
 *   The way, its places in metres from where it starts.
 */
export function tugWay(push: Push, samples: AircraftObservation[], nose: TugNose, earlier: TugWay | null): TugWay {
  const start = push.origin.observedAt
  const way: TugWay = {
    push,
    nose,
    beforeM: travelBefore(push, earlier),
    seenTo: start,
    times: [start],
    timeTravelM: [0],
    travelM: [0],
    points: [{ eastM: 0, northM: 0 }],
    headings: [push.origin.heading],
  }
  let travelled = 0
  for (const { from, to, kind } of sampleSteps(samples, push.source)) {
    if (from.observedAt < start) continue
    way.seenTo = to.observedAt
    if (kind !== 'backward') continue
    const turnedBy = headingDifference(way.headings[way.headings.length - 1], from.heading)
    if (turnedBy !== 0) turnChain(way, turnedBy)
    const step = axleStep(from, to, nose)
    const last = way.points[way.points.length - 1]
    way.times.push(from.observedAt, to.observedAt)
    way.timeTravelM.push(travelled)
    travelled += Math.hypot(step.eastM, step.northM)
    way.timeTravelM.push(travelled)
    way.travelM.push(travelled)
    way.points.push({ eastM: last.eastM + step.eastM, northM: last.northM + step.northM })
    way.headings.push(to.heading)
  }
  return way
}

function barLengthFor(kind: TugKind, { tipAheadM }: TugNose): number | null {
  if (kind !== 'towBar') return null
  return clamp(tipAheadM + TUG_BAR_CLEARANCE_M, TUG_BAR_LENGTH_M.min, TUG_BAR_LENGTH_M.max)
}

/** The seconds since the tug began to let go, or null while it is hitched */
function secondsSinceLetGo({ phase, secondsIn }: TugState): number | null {
  if (phase === 'lettingGo') return secondsIn
  return phase === 'leaving' ? TUG_LET_GO_MS / 1000 + secondsIn : null
}

/** How a tug of a kind drives off: its steady speed, and when and how it gets there while letting go */
function driveOffPlan(kind: TugKind) {
  const radiusM = TUG_TURN_RADIUS_M[kind]
  const speed = ((radiusM * Math.PI) / 2 + TUG_AWAY_DISTANCE_M) / (TUG_LEAVE_MS / 1000)
  const waitS = kind === 'towbarless' ? TUG_GATE_MS / 1000 : 0
  const movingS = TUG_LET_GO_MS / 1000 - waitS
  // The power of the share of time gone by that ends letting go at the leaving speed
  const power = (speed * movingS) / TUG_LET_GO_DISTANCE_M
  return { radiusM, speed, waitS, movingS, power }
}

function distanceDriven(kind: TugKind, elapsedS: number): number {
  const { speed, waitS, movingS, power } = driveOffPlan(kind)
  const leftS = elapsedS - TUG_LET_GO_MS / 1000
  if (leftS > 0) return TUG_LET_GO_DISTANCE_M + speed * leftS
  return TUG_LET_GO_DISTANCE_M * clamp((elapsedS - waitS) / movingS, 0, 1) ** power
}

/** The low tug's gates: open before it moves, closed again once the nose wheel is clear of them */
function gateOpenAt(elapsedS: number): number {
  const { waitS, movingS, power } = driveOffPlan('towbarless')
  const clearS = waitS + movingS * (TUG_GATE_CLEAR_M / TUG_LET_GO_DISTANCE_M) ** (1 / power)
  const gateS = TUG_GATE_MS / 1000
  const opened = clamp(elapsedS / gateS, 0, 1)
  const closed = clamp((elapsedS - clearS) / gateS, 0, 1)
  return TUG_GATE_OPEN_DEG * Math.min(opened, 1 - closed)
}

interface Placed {
  point: TugPoint
  heading: number
}

/** The place a distance along the way off: straight, a quarter turn to the stand side, straight on */
function alongWayOff(from: Placed, side: TugSide, radiusM: number, distanceM: number): Placed {
  const straight = offset(from.point, from.heading, Math.min(distanceM, TUG_LET_GO_DISTANCE_M))
  if (distanceM <= TUG_LET_GO_DISTANCE_M) return { point: straight, heading: from.heading }
  const sign = side === 'right' ? 1 : -1
  const turnM = distanceM - TUG_LET_GO_DISTANCE_M
  const turned = Math.min(turnM / radiusM, Math.PI / 2)
  const onArc = offset(straight, from.heading, radiusM * Math.sin(turned), sign * radiusM * (1 - Math.cos(turned)))
  const heading = from.heading + (sign * turned) / RADIANS
  const restM = Math.max(0, turnM - (radiusM * Math.PI) / 2)
  return { point: offset(onArc, heading, restM), heading }
}

/** The tug's pose and its bar's, before they are told apart by kind */
interface TugPosture {
  pin: TugPoint
  tugHeading: number
  barHeading: number
  gateOpenDeg: number
  rolledM: number
}

/** Where the tug is: on the aircraft while hitched, and on its way off from where the push left it afterwards */
function postureOf(
  { kind, state, pose, way: { nose } }: TugPlacementInput,
  hitch: Hitch,
  barM: number | null,
): TugPosture {
  const axle = offset({ eastM: 0, northM: 0 }, pose.heading, nose.aheadM, nose.rightM)
  const barHeading = pose.heading + hitch.barAngle
  const hitchedPin = barM === null ? axle : offset(axle, barHeading, barM)
  const hitchedHeading = pose.heading + hitch.tugAngle
  const elapsedS = secondsSinceLetGo(state)
  if (elapsedS === null)
    return { pin: hitchedPin, tugHeading: hitchedHeading, barHeading, gateOpenDeg: 0, rolledM: hitch.rolledM }
  const distanceM = distanceDriven(kind, elapsedS)
  const off = alongWayOff(
    { point: hitchedPin, heading: hitchedHeading },
    state.side,
    driveOffPlan(kind).radiusM,
    distanceM,
  )
  const swung = Math.min(1, distanceM / TUG_LET_GO_DISTANCE_M)
  return {
    pin: off.point,
    tugHeading: off.heading,
    barHeading: off.heading + (hitch.barAngle - hitch.tugAngle) * (1 - swung),
    gateOpenDeg: kind === 'towbarless' ? gateOpenAt(elapsedS) : 0,
    rolledM: hitch.rolledM + distanceM,
  }
}

/**
 * Where the tug stands at the displayed instant.
 *
 * Args:
 *   input: The tug, its push, the aircraft and the instant.
 *
 * Returns:
 *   The placement, in metres from the pose's reference point.
 */
export function placeTug(input: TugPlacementInput): TugPlacement {
  const { kind, state, way, time } = input
  const barM = barLengthFor(kind, way.nose)
  // Hitched, the aircraft may already be drawn toward a sample past the last backward step the push has read, and the
  // tug leaves from where that had taken it at the instant it let go
  const until = secondsSinceLetGo(state) === null ? time : way.push.lastBackwardAt + PUSH_END_PAUSE_MS
  const hitch = hitchAt(way, travelAt(way, until), barM)
  const { pin, tugHeading, barHeading, gateOpenDeg, rolledM } = postureOf(input, hitch, barM)
  return {
    origin: barM === null ? pin : offset(pin, barHeading, -barM),
    pin,
    tugHeading: normalized(tugHeading),
    barHeading: barM === null ? null : normalized(barHeading),
    barLengthM: barM,
    gateOpenDeg,
    rolledM,
    noseWheelDeg: hitch.barAngle * state.opacity,
    opacity: state.opacity,
  }
}
