/**
 * Reads the airport data of a settings file. What passes can be stored by the host, whose types refuse all shared
 * settings when one value lacks a field, and drawn by the app, which reads these values without a check of its own.
 */

import {
  FOLLOW_ZOOM_MAX,
  FOLLOW_ZOOM_MIN,
  FOV_MAX,
  FOV_MIN,
  ORBIT_DISTANCE_MAX,
  ORBIT_DISTANCE_MIN,
  ORBIT_PITCH_MAX,
  ORBIT_PITCH_MIN,
  PITCH_MAX,
  PITCH_MIN,
  TOPDOWN_ALTITUDE_DEFAULT,
  TOPDOWN_ALTITUDE_MAX,
} from '@/constants'
import { isRecord } from '@/services/settingsFileValues'
import { createDefaultCameraState, MAIN_VIEWPORT_ID, normalizeLoadedViewports } from '@/stores/viewport/viewportHelpers'
import type { Viewport } from '@/types'
import type { AirportParts } from '@/types/exportImport'

type Check = (value: unknown) => boolean
type Fields = Record<string, unknown>
type Ranges = Readonly<Record<string, readonly [min: number, max: number]>>
type ViewportLayoutParts = Pick<AirportParts, 'viewports' | 'activeViewportId'>

/** A heading is brought into the circle wherever it is used, so any finite one can be drawn */
const ANY_HEADING = [Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY] as const

/** The app sets no limit to a camera's distance from the tower; one farther off than a quarter of the globe is no view of it */
const OFFSET_LIMIT_M = 10_000_000
const OFFSET = [-OFFSET_LIMIT_M, OFFSET_LIMIT_M] as const

/**
 * The app stacks the main view at 0 and puts an inset one above the highest at each click. This leaves room for
 * more clicks than anyone makes, both here and below the largest number the host can store.
 */
const Z_INDEX_MAX = 1_000_000

const LAST_BOOKMARK_SLOT = 99
const DATABLOCK_POSITIONS: readonly unknown[] = [1, 2, 3, 4, 6, 7, 8, 9]

/** Lower than a user can zoom, since a tower position may start the top-down view there; above the ground it can be drawn */
const TOPDOWN_ALTITUDE_LOWEST = 1
const TOPDOWN_ALTITUDE = [TOPDOWN_ALTITUDE_LOWEST, TOPDOWN_ALTITUDE_MAX] as const
const LOOK_RANGES: Ranges = { heading: ANY_HEADING, pitch: [PITCH_MIN, PITCH_MAX] }
const ANGLE_RANGES: Ranges = { ...LOOK_RANGES, fov: [FOV_MIN, FOV_MAX] }
const VIEW_RANGES: Ranges = {
  ...ANGLE_RANGES,
  positionOffsetX: OFFSET,
  positionOffsetY: OFFSET,
  positionOffsetZ: OFFSET,
}
const MODE_RANGES: Ranges = { ...VIEW_RANGES, topdownAltitude: TOPDOWN_ALTITUDE }
const CAMERA_RANGES: Ranges = {
  ...MODE_RANGES,
  followZoom: [FOLLOW_ZOOM_MIN, FOLLOW_ZOOM_MAX],
  orbitDistance: [ORBIT_DISTANCE_MIN, ORBIT_DISTANCE_MAX],
  orbitHeading: ANY_HEADING,
  orbitPitch: [ORBIT_PITCH_MIN, ORBIT_PITCH_MAX],
}
const PLACE_RANGES: Ranges = { lat: [-90, 90], lon: [-180, 180], altitudeFt: OFFSET }
const LAYOUT_RANGES: Ranges = { x: [0, 1], y: [0, 1], width: [0, 1], height: [0, 1], zIndex: [0, Z_INDEX_MAX] }

const isText: Check = (value) => typeof value === 'string'
const isViewMode: Check = (value) => value === '3d' || value === 'topdown'
const isFollowMode: Check = (value) => value === 'tower' || value === 'orbit'
const isCount: Check = (value) => Number.isInteger(value) && (value as number) >= 0

function isWithin(value: unknown, [min, max]: readonly [min: number, max: number]): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

/** The fields with a finite top-down altitude brought to the nearer limit, since a tower position can give any */
function limitAltitude(value: unknown): unknown {
  if (!isRecord(value) || !Number.isFinite(value.topdownAltitude)) return value
  const [min, max] = TOPDOWN_ALTITUDE
  return { ...value, topdownAltitude: Math.min(max, Math.max(min, value.topdownAltitude as number)) }
}

function hasNumbers(value: unknown, ranges: Ranges): value is Fields {
  return isRecord(value) && Object.entries(ranges).every(([name, range]) => isWithin(value[name], range))
}

function isNullOr(check: Check): Check {
  return (value) => value === null || check(value)
}

/** The camera fields besides its numbers. One that is missing gets a new camera's value, as on every load */
const CAMERA_CHECKS: Readonly<Record<string, Check>> = {
  viewMode: isViewMode,
  followMode: isFollowMode,
  followingCallsign: isNullOr(isText),
  preFollowState: isNullOr((value) => hasNumbers(value, ANGLE_RANGES) && isViewMode(value.viewMode)),
  lookAtTarget: isNullOr((value) => hasNumbers(value, LOOK_RANGES)),
  pendingLookAtPosition: isNullOr((value) => hasNumbers(value, PLACE_RANGES)),
  cameraVersion: isCount,
  savedMode3dState: isNullOr((value) => hasNumbers(value, MODE_RANGES)),
  savedMode2dState: isNullOr((value) => hasNumbers(value, MODE_RANGES)),
}

function readCameraState(held: unknown): Fields | null {
  const value = limitAltitude(held)
  if (!hasNumbers(value, CAMERA_RANGES)) return null
  const fresh: Fields = { ...createDefaultCameraState() }
  const others = Object.keys(CAMERA_CHECKS).map((name) => [name, limitAltitude(value[name] ?? fresh[name])] as const)
  if (!others.every(([name, field]) => CAMERA_CHECKS[name](field))) return null
  return { ...value, ...Object.fromEntries(others) }
}

/**
 * Whether the rectangle has a size and starts within the main view. It may run past the far edges: in a narrow
 * window an inset's smallest size does.
 */
function isLayout(value: unknown): boolean {
  if (!hasNumbers(value, LAYOUT_RANGES)) return false
  return value.width !== 0 && value.height !== 0 && Number.isInteger(value.zIndex)
}

/** The fields with the text under the name, without the name when it is empty, or null when it is no text */
function readOptionalText(fields: Fields, name: string): Fields | null {
  const { [name]: text, ...others } = fields
  if (text === undefined || text === null) return others
  return isText(text) ? fields : null
}

function readViewport(viewport: Fields): Fields | null {
  const labelled = readOptionalText(viewport, 'label')
  const cameraState = readCameraState(viewport.cameraState)
  return labelled && cameraState && isLayout(viewport.layout) ? { ...labelled, cameraState } : null
}

function isListWithIds(value: unknown): value is Fields[] {
  return Array.isArray(value) && value.every((entry) => isRecord(entry) && isText(entry.id) && entry.id !== '')
}

/** The viewports with the main one's id put right as on every load, or null when one of them cannot be read */
function readViewports(viewports: unknown, activeViewportId: unknown): ViewportLayoutParts | null {
  const activeId = activeViewportId ?? MAIN_VIEWPORT_ID
  if (!isListWithIds(viewports) || !isText(activeId)) return null
  const normalized = normalizeLoadedViewports(viewports as unknown as Viewport[], activeId as string)
  const read = normalized.viewports.map((viewport) => readViewport(viewport as unknown as Fields))
  const ids = new Set(normalized.viewports.map(({ id }) => id))
  if (read.includes(null) || ids.size < read.length) return null
  return { viewports: read, activeViewportId: normalized.activeViewportId }
}

/**
 * Reads an airport's layout: its viewports, the active one, and the saved default layout.
 *
 * @param airport - The airport as the file holds it
 * @returns The layout as the app loads it, or null when any part of it cannot be used
 */
export function readViewportLayout({ viewports, activeViewportId, defaultConfig }: AirportParts): AirportParts | null {
  const layout = readViewports(viewports, activeViewportId)
  if (!layout || defaultConfig === undefined || defaultConfig === null) return layout
  const saved = isRecord(defaultConfig) ? readViewports(defaultConfig.viewports, defaultConfig.activeViewportId) : null
  return saved && { ...layout, defaultConfig: saved as AirportParts['defaultConfig'] }
}

/**
 * Reads the default camera of a view mode.
 *
 * @param held - The view as the file holds it
 * @returns The view, or null when it cannot be used
 */
export function readDefaultView(held: unknown): Fields | null {
  const value = limitAltitude(held)
  if (!hasNumbers(value, VIEW_RANGES)) return null
  const { topdownAltitude, ...view } = value
  if (topdownAltitude === undefined || topdownAltitude === null) return view
  return isWithin(topdownAltitude, TOPDOWN_ALTITUDE) ? value : null
}

/**
 * Reads a camera bookmark; what an older one lacks is filled in as when the host's bookmarks are loaded.
 *
 * @param value - The bookmark as the file holds it
 * @returns The bookmark, or null when it cannot be used
 */
export function readBookmark(value: unknown): Fields | null {
  const view = readDefaultView(value)
  const named = view && readOptionalText(view, 'name')
  if (!named) return null
  const viewMode = named.viewMode ?? '3d'
  return isViewMode(viewMode)
    ? { ...named, viewMode, topdownAltitude: named.topdownAltitude ?? TOPDOWN_ALTITUDE_DEFAULT }
    : null
}

/** Whether the app offers the bookmark slot */
export function isBookmarkSlot(slot: string): boolean {
  return /^(0|[1-9]\d*)$/.test(slot) && Number(slot) <= LAST_BOOKMARK_SLOT
}

export function isDatablockPosition(value: unknown): boolean {
  return DATABLOCK_POSITIONS.includes(value)
}
