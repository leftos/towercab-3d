/**
 * The views a device keeps of each airport, as they stand in its own storage
 * An airport with an empty list of viewports has no view on this device.
 */

import type { GlobalAirportViewportConfig, Viewport, ViewportCameraState } from '@/types'
import type { UrlCameraState } from '@/utils/urlParams'
import { toGlobalAirportConfigs, viewsFromGlobal } from './globalSettingsSync'
import {
  type AirportViewportConfig,
  createMainViewport,
  type GlobalOrbitSettings,
  MAIN_VIEWPORT_ID,
  normalizeLoadedViewports,
  updateViewportCameraState,
  type ViewModeDefaults,
} from './viewportHelpers'

export type AirportConfigs = Record<string, AirportViewportConfig>

/** The heading and pitch a flight last wrote into the main view */
export type FlownView = Pick<ViewportCameraState, 'heading' | 'pitch'>

/** The heading and pitch a view has in its mode when no flight has written over them */
export type OpenedLook = Pick<ViewportCameraState, 'viewMode' | 'heading' | 'pitch'>

/** What is on screen, and what an untouched view looked like when it was opened */
export interface ScreenState {
  currentAirportIcao: string | null
  airportViewportConfigs: AirportConfigs
  viewports: Viewport[]
  activeViewportId: string
  openedView: Viewport[] | null
  flownView: FlownView | null
  /** What is stored in place of a flight's heading and pitch; without it the main view is stored as it is on screen */
  openedLook?: OpenedLook | null
}

/** What a selection puts on screen; openedView is null when it is a view this device had */
type OpenedViews = Pick<ScreenState, 'viewports' | 'activeViewportId' | 'openedView'>

/** The default view saved for an airport in a view mode, as camera fields, or null when none is saved */
export function savedDefaultOf(
  config: AirportViewportConfig | undefined,
  viewMode: ViewportCameraState['viewMode'],
): Partial<ViewportCameraState> | null {
  const saved: ViewModeDefaults | undefined = viewMode === 'topdown' ? config?.default2d : config?.default3d
  if (!saved) return null
  const { heading, pitch, fov, positionOffsetX, positionOffsetY, positionOffsetZ, topdownAltitude } = saved
  const camera = { heading, pitch, fov, positionOffsetX, positionOffsetY, positionOffsetZ }
  return viewMode === 'topdown' && topdownAltitude !== undefined ? { ...camera, topdownAltitude } : camera
}

/** The camera fields that are no view, as they are stored: a follow, a look-at and the camera's version */
const NO_VIEW = {
  followingCallsign: null,
  preFollowState: null,
  lookAtTarget: null,
  pendingLookAtPosition: null,
  cameraVersion: 0,
}

/** The viewports without the camera fields that are no view. Views are stored and compared in this form */
export function pictureOf(viewports: Viewport[]): Viewport[] {
  return viewports.map((viewport) => ({ ...viewport, cameraState: { ...viewport.cameraState, ...NO_VIEW } }))
}

/** A JSON replacer that puts an object's keys in a fixed order and leaves out the fields that are no view */
function inFixedOrder(_key: string, value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  const fields = Object.entries(value).filter(([key]) => !(key in NO_VIEW))
  return Object.fromEntries(fields.sort(([a], [b]) => (a < b ? -1 : 1)))
}

/** The text of each object compared, kept because the view on screen is compared in every frame of a camera move */
const texts = new WeakMap<object, string>()

function textOf(saved: object | undefined): string {
  if (!saved) return ''
  const kept = texts.get(saved)
  if (kept !== undefined) return kept
  const text = JSON.stringify(saved, inFixedOrder)
  texts.set(saved, text)
  return text
}

/** Whether two parts of a config hold the same, whatever the order of their keys and the fields that are no view */
export function isSamePart(a: object | undefined, b: object | undefined): boolean {
  return a === b || textOf(a) === textOf(b)
}

/** Whether two configs of an airport hold the same, by the rule for their parts */
export function isSameConfig(a: AirportViewportConfig | undefined, b: AirportViewportConfig | undefined): boolean {
  return isSamePart(a, b)
}

/** Stored viewports as they open: an older version stored a look-at with them. The camera's version stays as stored */
function openedFrom(stored: Viewport[]): Viewport[] {
  return pictureOf(stored).map((viewport, index) => ({
    ...viewport,
    cameraState: { ...viewport.cameraState, cameraVersion: stored[index].cameraState.cameraVersion },
  }))
}

/**
 * The views an airport opens with: the device's own, else its saved default laid over a fresh main view
 * @param freshMain - Makes the app's default main view of the airport
 */
export function viewsToOpen(config: AirportViewportConfig | undefined, freshMain: () => Viewport): OpenedViews {
  if (config?.viewports.length) {
    const { viewports, activeViewportId } = normalizeLoadedViewports(config.viewports, config.activeViewportId)
    return { viewports: openedFrom(viewports), activeViewportId, openedView: null }
  }
  const main = freshMain()
  const camera = { ...main.cameraState, ...savedDefaultOf(config, main.cameraState.viewMode) }
  const viewports = [{ ...main, cameraState: camera }]
  return { viewports, activeViewportId: main.id, openedView: pictureOf(viewports) }
}

export function lookOf({ viewMode, heading, pitch }: ViewportCameraState): OpenedLook {
  return { viewMode, heading, pitch }
}

/** Whether a camera still shows the heading and pitch a flight last wrote */
function isFlown({ heading, pitch }: ViewportCameraState, flownView: FlownView | null): boolean {
  return flownView?.heading === heading && flownView.pitch === pitch
}

/** The viewports with the heading and pitch of `look` in place of those a flight last wrote, while they are on screen */
function beforeFlight(viewports: Viewport[], look: FlownView | null, flownView: FlownView | null): Viewport[] {
  const [main] = viewports
  if (!look || !isFlown(main.cameraState, flownView)) return viewports
  return updateViewportCameraState(viewports, main.id, () => ({ heading: look.heading, pitch: look.pitch }))
}

/** The views on screen as every writer stores them: never with a heading and pitch a flight wrote */
function viewsToStore({ viewports, openedLook = null, flownView }: ScreenState): Viewport[] {
  return pictureOf(beforeFlight(viewports, openedLook, flownView))
}

/** A view's camera with the heading and pitch it had before a flight wrote over them */
export function cameraBeforeFlight(
  state: ScreenState,
  viewportId: string,
  camera: ViewportCameraState,
): ViewportCameraState {
  const { openedLook, flownView } = state
  if (viewportId !== MAIN_VIEWPORT_ID || !openedLook || !isFlown(camera, flownView)) return camera
  return { ...camera, heading: openedLook.heading, pitch: openedLook.pitch }
}

/** What a flight that starts now must not store over: the look on screen, or the one an earlier flight wrote over */
export function lookAtTakeOff({ viewports: [main], openedLook, flownView }: ScreenState): OpenedLook {
  return openedLook && isFlown(main.cameraState, flownView) ? openedLook : lookOf(main.cameraState)
}

/** The look to keep as a flight writes its next frame: a mode switch brings its own, a turn by the user ends it */
function lookInFlight({ viewports: [main], openedLook, flownView }: ScreenState): OpenedLook | null {
  const present = lookOf(main.cameraState)
  if (!openedLook || isFlown(main.cameraState, flownView)) return openedLook ?? null
  if (present.viewMode !== openedLook.viewMode) return present
  return present.heading === openedLook.heading && present.pitch === openedLook.pitch ? openedLook : null
}

/**
 * Whether the airport on screen has no view on this device and still shows what it opened with
 * The heading and pitch a flight wrote are its own, not the user's.
 */
export function isUntouched(state: ScreenState): boolean {
  const { currentAirportIcao, airportViewportConfigs, viewports, openedView, flownView } = state
  if (!currentAirportIcao || !openedView || viewports.length !== 1) return false
  if (airportViewportConfigs[currentAirportIcao]?.viewports.length) return false
  return (
    JSON.stringify(pictureOf(beforeFlight(viewports, openedView[0].cameraState, flownView))) ===
    JSON.stringify(openedView)
  )
}

/**
 * The state after a flight wrote its heading and pitch into a view
 * The main view's are remembered as the flight's. A view the user moved on the way is no longer untouched, though the
 * flight writes over the move.
 */
export function withFlightWritten(
  state: ScreenState,
  viewportId: string,
  { heading, pitch }: FlownView,
): Partial<ScreenState> {
  const viewports = updateViewportCameraState(state.viewports, viewportId, () => ({ heading, pitch }))
  if (viewportId !== MAIN_VIEWPORT_ID) return { viewports }
  const openedView = isUntouched(state) ? state.openedView : null
  return { viewports, flownView: { heading, pitch }, openedView, openedLook: lookInFlight(state) }
}

/** The configs with the views on screen stored for their airport, or the same object when nothing is to be stored */
export function withScreenStored(state: ScreenState): AirportConfigs {
  const { currentAirportIcao: icao, airportViewportConfigs, activeViewportId } = state
  if (!icao || isUntouched(state)) return airportViewportConfigs
  const config = { ...airportViewportConfigs[icao], viewports: viewsToStore(state), activeViewportId }
  return { ...airportViewportConfigs, [icao]: config }
}

/** The config to save a setting of the airport on screen in, made when the airport has none */
export function configOnScreen(state: ScreenState, icao: string): AirportViewportConfig {
  const { airportViewportConfigs, activeViewportId } = state
  return airportViewportConfigs[icao] ?? { viewports: isUntouched(state) ? [] : viewsToStore(state), activeViewportId }
}

/** The configs with the views the shared settings still hold, for the airports this device has no view of */
export function withSharedViews(
  configs: AirportConfigs,
  shared: Record<string, GlobalAirportViewportConfig>,
): AirportConfigs {
  const taken: AirportConfigs = {}
  for (const [icao, config] of Object.entries(shared)) {
    if (!config || typeof config !== 'object' || configs[icao]?.viewports.length) continue
    const viewports = viewsFromGlobal(config)
    if (viewports.length > 0) taken[icao] = { ...configs[icao], viewports, activeViewportId: MAIN_VIEWPORT_ID }
  }
  return { ...configs, ...taken }
}

/** A camera showing what was stored for an address */
export function withUrlCamera(camera: ViewportCameraState, stored: UrlCameraState): ViewportCameraState {
  return {
    ...camera,
    viewMode: stored.viewMode === 'topdown' ? 'topdown' : '3d',
    heading: stored.heading,
    pitch: stored.pitch,
    fov: stored.fov,
    positionOffsetX: stored.positionOffsetX,
    positionOffsetY: stored.positionOffsetY,
    positionOffsetZ: stored.positionOffsetZ,
    topdownAltitude: stored.topdownAltitude,
    followingCallsign: null,
    preFollowState: null,
  }
}

/** An airport's config with an address's camera laid over its active view, which is made when there is none */
export function withUrlCameraStored(
  config: AirportViewportConfig | undefined,
  stored: UrlCameraState,
  orbitSettings: GlobalOrbitSettings,
): AirportViewportConfig {
  const { viewports, activeViewportId } = viewsToOpen(config, () => createMainViewport(undefined, orbitSettings))
  return {
    ...config,
    viewports: updateViewportCameraState(viewports, activeViewportId, (camera) => withUrlCamera(camera, stored)),
    activeViewportId,
  }
}

/** Reads the shared form of the configs as text, to compare; converts again only when given another object */
export function createSharedFormReader(): (configs: AirportConfigs) => string {
  let read: AirportConfigs | null = null
  let text = ''
  return (configs) => {
    if (configs !== read) {
      text = JSON.stringify(toGlobalAirportConfigs(configs))
      read = configs
    }
    return text
  }
}
