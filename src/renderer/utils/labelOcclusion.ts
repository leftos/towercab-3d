/**
 * Which aircraft stand behind the drawn scene, for hiding their labels: the points of an aircraft that are
 * tested, what the answer for those points means, and when an aircraft's label goes and comes.
 */

import * as Cesium from 'cesium'
import type { AircraftDimensions } from '@/services/AircraftDimensionsService'
import { isInsideCab } from '@/utils/cabView'

/** Points tested on an aircraft: its middle, nose, tail, both wing tips, tail fin and the top of its fuselage */
export const SAMPLES_PER_AIRCRAFT = 7

/** How far the drawn scene stands in front of a point before it hides it, metres */
export const OCCLUSION_MARGIN_M = 3

/** Height of the points over the ground contact, metres: at a flat angle the apron would hide points on the ground */
const SAMPLE_HEIGHT_M = 3

/**
 * The tail fin's point, in shares of the length: over the place and behind the middle. A fin is what still shows of
 * an aircraft standing behind a roof. It may lie a little over the real fin of some types, whose label then stays a
 * moment too long.
 */
const FIN_HEIGHT_PER_LENGTH = 0.25
const FIN_AFT_PER_LENGTH = 0.46

/** How far the top of the fuselage is over the place, in shares of the length: what shows over a lower edge */
const FUSELAGE_TOP_PER_LENGTH = 0.14

/** Nothing nearer to the camera than this hides an aircraft, metres */
const NEAREST_OCCLUDER_M = 40

/** How long the answers call an aircraft hidden, without a break, before its label goes, milliseconds */
const HIDE_DELAY_MS = 500

/**
 * How long the label of an aircraft new to the view waits for its first answer, milliseconds: an answer comes in a few
 * frames, so a hidden one never flashes, and a test that answers no more delays a label hardly noticeably
 */
const NEW_LABEL_HOLD_MS = 150

/**
 * How old an answer may be, or how far behind the one before it, to say anything of the time between, milliseconds: a
 * longer gap is a stalled view, a read that will never finish or a lost context
 */
export const ANSWER_STALE_MS = 1000

/** Size of a B738, metres, for a type of unknown size */
const FALLBACK_SIZE: AircraftDimensions = { wingspan: 35.78, length: 39.47 }

/** What the test says of one point; one off the screen says nothing of the aircraft */
export type SampleView = 'offScreen' | 'seen' | 'hidden'

const scratchUp = new Cesium.Cartesian3()
const scratchEast = new Cesium.Cartesian3()
const scratchNorth = new Cesium.Cartesian3()
const scratchForward = new Cesium.Cartesian3()
const scratchRight = new Cesium.Cartesian3()

/** The unit vector `a` × cos + `b` × sin of an angle in radians */
function between(
  a: Cesium.Cartesian3,
  b: Cesium.Cartesian3,
  angle: number,
  result: Cesium.Cartesian3,
): Cesium.Cartesian3 {
  Cesium.Cartesian3.multiplyByScalar(a, Math.cos(angle), result)
  result.x += b.x * Math.sin(angle)
  result.y += b.y * Math.sin(angle)
  result.z += b.z * Math.sin(angle)
  return result
}

/**
 * The points tested on an aircraft, in world coordinates: middle, nose, tail, left and right wing tip, tail fin and
 * the top of the fuselage.
 *
 * @param place - Its ground contact, or in the air its lowest point: degrees, and metres above the ellipsoid
 * @param headingDeg - Degrees clockwise from true north
 * @param size - Wingspan and length in metres, or null for a type of unknown size
 */
export function aircraftSamples(
  place: { longitude: number; latitude: number; height: number },
  headingDeg: number,
  size: AircraftDimensions | null,
): Cesium.Cartesian3[] {
  const { longitude, latitude, height } = place
  const { wingspan, length } = size ?? FALLBACK_SIZE
  const middle = Cesium.Cartesian3.fromDegrees(longitude, latitude, height + SAMPLE_HEIGHT_M)
  const up = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(middle, scratchUp)
  const east = Cesium.Cartesian3.cross(Cesium.Cartesian3.UNIT_Z, up, scratchEast)
  Cesium.Cartesian3.normalize(east, east)
  const north = Cesium.Cartesian3.cross(up, east, scratchNorth)
  const heading = Cesium.Math.toRadians(headingDeg)
  const forward = between(north, east, heading, scratchForward)
  const right = between(north, east, heading + Math.PI / 2, scratchRight)
  const along = (direction: Cesium.Cartesian3, metres: number) => {
    const offset = Cesium.Cartesian3.multiplyByScalar(direction, metres, new Cesium.Cartesian3())
    return Cesium.Cartesian3.add(middle, offset, offset)
  }
  /** Moves `point`, which is at the height of the middle, to a share of the length over the place */
  const overPlace = (point: Cesium.Cartesian3, share: number) => {
    const rise = Cesium.Cartesian3.multiplyByScalar(up, length * share - SAMPLE_HEIGHT_M, new Cesium.Cartesian3())
    return Cesium.Cartesian3.add(point, rise, point)
  }
  return [
    middle,
    along(forward, length / 2),
    along(forward, -length / 2),
    along(right, -wingspan / 2),
    along(right, wingspan / 2),
    overPlace(along(forward, -length * FIN_AFT_PER_LENGTH), FIN_HEIGHT_PER_LENGTH),
    overPlace(middle.clone(), FUSELAGE_TOP_PER_LENGTH),
  ]
}

/** What an answer of the test says of an aircraft, made of what it says of its points */
export type AircraftView = SampleView

/** Seen with any point seen; hidden with one hidden and none seen; off the screen with every point off it. */
export function aircraftView(samples: readonly SampleView[]): AircraftView {
  if (samples.includes('seen')) return 'seen'
  return samples.includes('hidden') ? 'hidden' : 'offScreen'
}

function sampleView(isOnScreen: number, isBehind: number): SampleView {
  if (!isOnScreen) return 'offScreen'
  return isBehind ? 'hidden' : 'seen'
}

/**
 * Reads the picture the test draws: a row for each aircraft, a pixel for each of its points, red where the point is
 * on the screen and green where the scene hides it.
 *
 * @param pixels - RGBA bytes, row after row
 * @param callsigns - The aircraft tested, in the order of the rows
 * @returns What the answer says of each aircraft
 */
export function readAnswer(pixels: Uint8Array, callsigns: readonly string[]): Map<string, AircraftView> {
  return new Map(
    callsigns.map((callsign, row) => {
      const samples = Array.from({ length: SAMPLES_PER_AIRCRAFT }, (_, column) => {
        const at = (row * SAMPLES_PER_AIRCRAFT + column) * 4
        return sampleView(pixels[at], pixels[at + 1])
      })
      return [callsign, aircraftView(samples)]
    }),
  )
}

/**
 * How near to the camera the scene hides nothing, metres: what stands round the viewpoint is the tower itself.
 *
 * @param camera - Camera position in world coordinates
 * @param cab - Bounding sphere of the scenery's tower cab, or null without one
 * @returns 40 m, or the far side of the cab the camera is in where that is farther
 */
export function nearestOccluderM(camera: Cesium.Cartesian3, cab: Cesium.BoundingSphere | null): number {
  if (!cab || !isInsideCab(camera, cab)) return NEAREST_OCCLUDER_M
  return Math.max(NEAREST_OCCLUDER_M, Cesium.Cartesian3.distance(camera, cab.center) + cab.radius)
}

/** The last answer of an aircraft: its unbroken run of hidden answers, and whether its label is hidden */
interface Run {
  /** When the run began; null when the last answer saw the aircraft */
  sinceMs: number | null
  isHidden: boolean
}

/**
 * The aircraft whose labels are hidden. A label of an aircraft that was seen is slow to hide and quick to show. An
 * aircraft without an answer, new to the view or after a reset, is hidden at its first hidden answer, and a new one
 * is held back until that answer comes.
 */
export class HiddenLabels {
  private readonly answers = new Map<string, Run>()
  /** The aircraft asked for, each with the moment its label began to be held back, or null when it is not */
  private readonly asks = new Map<string, { heldSinceMs: number | null }>()
  /** The moment of the last answer taken */
  private lastAtMs = Number.NEGATIVE_INFINITY

  /**
   * Notes that an aircraft's label is asked for. One not asked for before is held back where the test runs.
   *
   * @param callsign - The aircraft
   * @param atMs - Now, milliseconds
   * @param isRunning - Whether the test runs, so that an answer is to come
   */
  ask(callsign: string, atMs: number, isRunning: boolean): void {
    if (!this.asks.has(callsign)) this.asks.set(callsign, { heldSinceMs: isRunning ? atMs : null })
  }

  /** Forgets the aircraft not asked for in the frame that ended, so that each is new when it is asked for again. */
  nextFrame(asked: readonly string[]): void {
    const still = new Set(asked)
    for (const callsign of this.asks.keys()) {
      if (still.has(callsign)) continue
      this.asks.delete(callsign)
      this.answers.delete(callsign)
    }
  }

  /**
   * Takes an answer of the test. An aircraft the answer does not name, or finds off the screen, is forgotten; one
   * off the screen is held back again as a new one is, since it may come into the picture hidden.
   *
   * @param answer - What the answer says of each aircraft tested
   * @param atMs - The moment the answer is of, milliseconds
   * @param takenAtMs - Now, milliseconds
   */
  take(answer: ReadonlyMap<string, AircraftView>, atMs: number, takenAtMs: number): void {
    const isAfterGap = atMs - this.lastAtMs > ANSWER_STALE_MS
    this.lastAtMs = atMs
    for (const callsign of this.answers.keys()) {
      if (!answer.has(callsign)) this.answers.delete(callsign)
    }
    for (const [callsign, view] of answer) {
      if (view === 'offScreen') this.forget(callsign, takenAtMs)
      else this.answers.set(callsign, runAfter(this.answers.get(callsign), view, atMs, isAfterGap))
    }
  }

  /** Whether the aircraft's label is hidden, or held back until its first answer. */
  isHidden(callsign: string, atMs: number): boolean {
    const run = this.answers.get(callsign)
    if (run) return run.isHidden
    const heldSinceMs = this.asks.get(callsign)?.heldSinceMs ?? null
    return heldSinceMs !== null && atMs - heldSinceMs < NEW_LABEL_HOLD_MS
  }

  /** Forgets every answer and holds nothing back, which shows every label. */
  clear(): void {
    this.answers.clear()
    this.lastAtMs = Number.NEGATIVE_INFINITY
    for (const ask of this.asks.values()) ask.heldSinceMs = null
  }

  private forget(callsign: string, atMs: number): void {
    this.answers.delete(callsign)
    const ask = this.asks.get(callsign)
    if (ask) ask.heldSinceMs = atMs
  }
}

/** The run of an aircraft after an answer that found it on the screen */
function runAfter(run: Run | undefined, view: 'seen' | 'hidden', atMs: number, isAfterGap: boolean): Run {
  if (view === 'seen') return { sinceMs: null, isHidden: false }
  if (!run || run.isHidden) return { sinceMs: atMs, isHidden: true }
  const sinceMs = (isAfterGap ? null : run.sinceMs) ?? atMs
  return { sinceMs, isHidden: atMs - sinceMs >= HIDE_DELAY_MS }
}
