/**
 * The maths of a camera path. Every function is also sent to the page as its own text, so it may use
 * nothing of this module but the other functions of PATH_FUNCTIONS.
 */

export interface PlacePoint {
  lat: number
  lon: number
  /** Metres over the ellipsoid */
  heightM: number
}

export interface PathPose extends PlacePoint {
  heading?: number
  pitch?: number
  fov?: number
}

export interface FilmPath {
  from: PathPose
  to: PathPose
  ease: 'linear' | 'smooth'
  /** The point the camera looks at all the way; without it both poses name heading and pitch */
  aim?: PlacePoint
}

export interface FilmClock {
  /** Hours of Fixed Time; toHour passes 24 for a run beyond midnight */
  fromHour: number
  toHour: number
}

/** Earth-fixed metres, as Cesium's Cartesian3 */
export interface Vector {
  x: number
  y: number
  z: number
}

/** Where a camera stands and looks, in degrees */
export interface CameraPose {
  position: Vector
  heading: number
  pitch: number
}

/** A pose of the path; fov is null when the path leaves the app's own */
export interface DrawnPose extends CameraPose {
  fov: number | null
}

/** Earth-fixed position of a place on the WGS84 ellipsoid. */
export function pathPosition(place: PlacePoint): Vector {
  const radius = 6378137
  const flattening = 1 / 298.257223563
  const eccentricity2 = flattening * (2 - flattening)
  const lat = (place.lat * Math.PI) / 180
  const lon = (place.lon * Math.PI) / 180
  const normal = radius / Math.sqrt(1 - eccentricity2 * Math.sin(lat) ** 2)
  const across = (normal + place.heightM) * Math.cos(lat)
  return {
    x: across * Math.cos(lon),
    y: across * Math.sin(lon),
    z: (normal * (1 - eccentricity2) + place.heightM) * Math.sin(lat),
  }
}

/** Share of the way done at a share of the time; both 0 to 1, and time outside that is held at the ends. */
export function pathEase(ease: FilmPath['ease'], share: number): number {
  const t = Math.min(1, Math.max(0, share))
  return ease === 'smooth' ? t * t * (3 - 2 * t) : t
}

/** A bearing in 0 to 360 degrees. */
export function pathBearing(degrees: number): number {
  return ((degrees % 360) + 360) % 360
}

/** The turn from one bearing to another the shorter way round, -180 to 180 degrees. */
export function pathTurn(from: number, to: number): number {
  return pathBearing(to - from + 180) - 180
}

/** Heading and pitch, in degrees, that look from one position to another; straight up or down heads north. */
export function pathAim(from: Vector, to: Vector): { heading: number; pitch: number } {
  const radii2 = [6378137 ** 2, 6356752.314245179 ** 2]
  const normal = { x: from.x / radii2[0], y: from.y / radii2[0], z: from.z / radii2[1] }
  const length = Math.hypot(normal.x, normal.y, normal.z)
  const up = { x: normal.x / length, y: normal.y / length, z: normal.z / length }
  const across = Math.hypot(from.x, from.y)
  const east = { x: -from.y / across, y: from.x / across }
  const north = { x: -up.z * east.y, y: up.z * east.x, z: up.x * east.y - up.y * east.x }
  const way = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z }
  const eastM = way.x * east.x + way.y * east.y
  const northM = way.x * north.x + way.y * north.y + way.z * north.z
  const upM = way.x * up.x + way.y * up.y + way.z * up.z
  const levelM = Math.hypot(eastM, northM)
  const heading = levelM < 0.001 ? 0 : pathBearing((Math.atan2(eastM, northM) * 180) / Math.PI)
  return { heading, pitch: (Math.atan2(upM, levelM) * 180) / Math.PI }
}

/** The pose of the path at a share of its time, 0 to 1, before easing. */
export function pathPoseAt(path: FilmPath, share: number): DrawnPose {
  const { from, to, aim } = path
  const done = pathEase(path.ease, share)
  const between = (a: number, b: number): number => a + (b - a) * done
  const start = pathPosition(from)
  const end = pathPosition(to)
  const position = { x: between(start.x, end.x), y: between(start.y, end.y), z: between(start.z, end.z) }
  const fov = from.fov === undefined || to.fov === undefined ? null : between(from.fov, to.fov)
  if (aim) return { position, ...pathAim(position, pathPosition(aim)), fov }
  const heading = from.heading as number
  const turned = pathBearing(heading + pathTurn(heading, to.heading as number) * done)
  return { position, heading: turned, pitch: between(from.pitch as number, to.pitch as number), fov }
}

/** The hour of a clock run at a share of its time, 0 to 1. */
export function pathHourAt(clock: FilmClock, share: number): number {
  return clock.fromHour + (clock.toHour - clock.fromHour) * Math.min(1, Math.max(0, share))
}

/**
 * The instant, in epoch milliseconds, the app's Fixed Time stands at for an hour.
 *
 * @param hour - Hour of Fixed Time; may pass 24
 * @param longitude - The tower's, in degrees, east positive
 * @param dayMs - Any instant of the UTC day the hours are counted from
 */
export function pathInstant(hour: number, longitude: number, dayMs: number): number {
  const day = new Date(dayMs)
  const midnight = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate())
  return midnight + (hour - longitude / 15) * 3600000
}

/** How far two cameras are apart: metres, and the larger of the heading and pitch gaps in degrees. */
export function pathGap(a: CameraPose, b: CameraPose): { metres: number; degrees: number } {
  const metres = Math.hypot(a.position.x - b.position.x, a.position.y - b.position.y, a.position.z - b.position.z)
  return { metres, degrees: Math.max(Math.abs(pathTurn(a.heading, b.heading)), Math.abs(a.pitch - b.pitch)) }
}

/** Every function of this module, as the page needs them. */
export const PATH_FUNCTIONS = [
  pathPosition,
  pathEase,
  pathBearing,
  pathTurn,
  pathAim,
  pathPoseAt,
  pathHourAt,
  pathInstant,
  pathGap,
]
