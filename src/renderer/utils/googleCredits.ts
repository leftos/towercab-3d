import * as Cesium from 'cesium'

const VIEWPORT_ENDPOINT = 'https://tile.googleapis.com/tile/v1/viewport'

/** Ground metres one pixel of a level 0 web-mercator tile covers at the equator. */
const LEVEL_0_METRES_PER_PIXEL = 156543.03392804097
const MAX_ZOOM = 22

/** Half the side of the box around the camera that stands for a 3D view. */
const BOX_HALF_SIDE_M = 10_000

/** Pitch at or below which the view counts as top-down; the app's top-down view looks straight down. */
const TOP_DOWN_PITCH = Cesium.Math.toRadians(-89)

/** Widest top-down view asked for as it is; the copyrights of a wider one would fill the strip. */
const MAX_VIEW_SIDE = Cesium.Math.toRadians(20)

/** While the camera keeps moving, both of these must have passed since the last request before the next one. */
const TRAVEL_DISTANCE_M = 10_000
const TRAVEL_INTERVAL_MS = 30_000

/** What Google's viewport request takes. */
export interface GoogleViewportQuery {
  /** Session token the imagery provider was created with. */
  session: string
  /** Google Maps API key. */
  key: string
  /** Tile zoom level, 0 to 22. */
  zoom: number
  /** Bounds of the view, in radians. */
  rectangle: Cesium.Rectangle
}

/** The private Google2DImageryProvider fields the viewport request needs; Cesium may change them. */
interface GoogleProviderInternals {
  _session?: unknown
  _key?: unknown
}

/**
 * Picks the Google tile zoom level whose pixels match the screen's when looking straight down.
 *
 * @param heightM camera height in metres; zero or less gives the highest level.
 * @param fovY vertical field of view in radians.
 * @param canvasHeightPx height of the view in CSS pixels.
 * @returns a whole zoom level from 0 to 22.
 */
export function googleZoomForHeight(heightM: number, fovY: number, canvasHeightPx: number): number {
  const metresPerPixel = (2 * heightM * Math.tan(fovY / 2)) / Math.max(1, canvasHeightPx)
  if (!(metresPerPixel > 0)) return MAX_ZOOM
  const zoom = Math.round(Math.log2(LEVEL_0_METRES_PER_PIXEL / metresPerPixel))
  return Math.min(MAX_ZOOM, Math.max(0, zoom))
}

/**
 * Builds the address that answers with the copyright text for a view. It holds the key, so it must never be logged.
 */
export function buildGoogleViewportUrl({ session, key, zoom, rectangle }: GoogleViewportQuery): string {
  const degrees = (radians: number) => String(Cesium.Math.toDegrees(radians))
  const query = new URLSearchParams({
    session,
    key,
    zoom: String(zoom),
    north: degrees(rectangle.north),
    south: degrees(rectangle.south),
    east: degrees(rectangle.east),
    west: degrees(rectangle.west),
  })
  return `${VIEWPORT_ENDPOINT}?${query}`
}

/** A 20 km box centred on the camera. */
function boxAround({ longitude, latitude }: Cesium.Cartographic): Cesium.Rectangle {
  const half = BOX_HALF_SIDE_M / Cesium.Ellipsoid.WGS84.maximumRadius
  const south = Math.max(-Cesium.Math.PI_OVER_TWO, latitude - half)
  const north = Math.min(Cesium.Math.PI_OVER_TWO, latitude + half)

  // Meridians meet at the poles, so a box that reaches one spans every longitude
  const halfLonSine = Math.sin(half) / Math.cos(latitude)
  if (halfLonSine >= 1) return new Cesium.Rectangle(-Math.PI, south, Math.PI, north)

  const halfLon = Math.asin(halfLonSine)
  return new Cesium.Rectangle(
    Cesium.Math.negativePiToPi(longitude - halfLon),
    south,
    Cesium.Math.negativePiToPi(longitude + halfLon),
    north,
  )
}

/**
 * The bounds to ask for: what a top-down view shows, or a box around the camera.
 *
 * Cesium's view rectangle comes from the view's four corners, so with the horizon in or near a 3D view it can be
 * the whole globe or miss the camera's surroundings.
 */
function viewBounds(camera: Cesium.Camera): Cesium.Rectangle {
  if (camera.pitch <= TOP_DOWN_PITCH) {
    const seen = camera.computeViewRectangle()
    if (seen && seen.width < MAX_VIEW_SIDE && seen.height < MAX_VIEW_SIDE) return seen
  }
  return boxAround(camera.positionCartographic)
}

/** Describes what the camera sees now, for the viewport request. */
function currentView(viewer: Cesium.Viewer): Pick<GoogleViewportQuery, 'zoom' | 'rectangle'> {
  const { camera, canvas } = viewer
  const fovY = (camera.frustum as Cesium.PerspectiveFrustum).fovy ?? Cesium.Math.PI_OVER_THREE
  return {
    zoom: googleZoomForHeight(camera.positionCartographic.height, fovY, canvas.clientHeight),
    rectangle: viewBounds(camera),
  }
}

/** Asks Google for a view's copyright text; an answer without one gives an empty text. */
async function fetchCopyright(url: string): Promise<string> {
  const response = await fetch(url)
  if (!response.ok) throw new HttpStatusError(response.status)
  const body = (await response.json()) as { copyright?: unknown } | null
  return typeof body?.copyright === 'string' ? body.copyright.trim() : ''
}

/** An answer other than 200: the one failure whose message is known to hold no address, and so no key. */
class HttpStatusError extends Error {
  constructor(status: number) {
    super(`HTTP ${status}`)
  }
}

/** Makes the on-screen credit for a copyright text; the class lets this one long line wrap. */
function copyrightCredit(text: string): Cesium.Credit {
  const escaped = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return new Cesium.Credit(`<span class="google-copyright">${escaped}</span>`, true)
}

/** Shows one copyright line in the viewer's credit strip, replacing it only when the text differs. */
function copyrightLine(viewer: Cesium.Viewer): (text: string) => void {
  let shownText = ''
  let credit: Cesium.Credit | null = null
  return (text) => {
    if (text === shownText || viewer.isDestroyed()) return
    if (credit) viewer.creditDisplay.removeStaticCredit(credit)
    credit = text === '' ? null : copyrightCredit(text)
    if (credit) viewer.creditDisplay.addStaticCredit(credit)
    shownText = text
  }
}

/**
 * Tells when a camera that never settles, as in a long follow, has gone far enough for a new request.
 *
 * @param now the time in milliseconds.
 */
function travelSinceRequest(camera: Cesium.Camera, now: () => number) {
  const place = new Cesium.Cartesian3()
  let time = 0
  return {
    requested() {
      Cesium.Cartesian3.clone(camera.positionWC, place)
      time = now()
    },
    isDue: () =>
      now() - time >= TRAVEL_INTERVAL_MS && Cesium.Cartesian3.distance(camera.positionWC, place) >= TRAVEL_DISTANCE_M,
  }
}

/**
 * Keeps Google's copyright line for the current view on screen.
 *
 * Cesium asks for the copyrights of the whole world and then drops them, so the app asks for the view itself:
 * once now, again each time the camera settles, and in flight every 10 km but at most every 30 s. One request runs
 * at a time; when a new one is due during it, its answer is for an older view, so it is dropped and the new view is
 * asked for. A failed request keeps the last line, and the first failure is logged.
 *
 * @param viewer the main viewer, whose credit strip shows the line.
 * @param provider the Google imagery provider on screen, whose session and key the requests use.
 * @param now the time in milliseconds; tests pass their own clock.
 * @returns a function that removes the line and stops asking.
 */
export function attachGoogleCopyright(
  viewer: Cesium.Viewer,
  provider: Cesium.Google2DImageryProvider,
  now: () => number = () => performance.now(),
): () => void {
  const { _session: session, _key: key } = provider as unknown as GoogleProviderInternals
  if (typeof session !== 'string' || typeof key !== 'string') {
    console.warn('[googleCredits] Google imagery session is missing; its copyrights are not shown (Cesium changed?)')
    return () => {}
  }

  const show = copyrightLine(viewer)
  const travel = travelSinceRequest(viewer.camera, now)
  let detached = false
  let asking = false
  let newerDue = false
  let warned = false

  const warnOnce = (error: unknown) => {
    if (warned) return
    warned = true
    // Other errors may quote the request's address, which holds the key
    const reason = error instanceof HttpStatusError ? error.message : 'request failed'
    console.warn(`[googleCredits] Google copyrights not updated: ${reason}`)
  }

  const askOnce = async () => {
    travel.requested()
    try {
      const text = await fetchCopyright(buildGoogleViewportUrl({ session, key, ...currentView(viewer) }))
      if (!detached && !newerDue) show(text)
    } catch (error) {
      if (!detached) warnOnce(error)
    }
  }

  const ask = async () => {
    if (asking) {
      newerDue = true
      return
    }
    asking = true
    do {
      newerDue = false
      await askOnce()
    } while (newerDue && !detached)
    asking = false
  }

  const stopSettle = viewer.camera.moveEnd.addEventListener(() => void ask())
  const stopTravel = viewer.scene.postRender.addEventListener(() => {
    if (travel.isDue()) void ask()
  })
  void ask()

  return () => {
    detached = true
    stopSettle()
    stopTravel()
    show('')
  }
}
