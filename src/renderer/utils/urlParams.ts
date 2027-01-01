/**
 * URL Parameter Utilities for Remote Browser Access
 *
 * Allows bookmarking URLs like /?airport=KJFK&bookmark=3 so remote
 * browser users can save and share direct links to specific airports
 * and camera bookmarks.
 *
 * A URL with a bookmark persists its own camera in the browser's localStorage,
 * so reopening it shows where that link was left (heading, pitch, FOV, position).
 * A URL without one shows the view this browser keeps of the airport, which
 * viewportStore stores.
 *
 * Only active in remote/browser mode - skips Tauri desktop and inset iframes.
 */

import { isRemoteMode } from './remoteMode'

// Inline inset check to avoid circular dependency with tauriApi
function isInsetContext(): boolean {
  try {
    const params = new URLSearchParams(window.location.search)
    return params.has('viewportId') && params.has('parentOrigin')
  } catch {
    return false
  }
}

/**
 * Check if URL param updates should be active.
 * Only in remote browser mode and not in inset iframes.
 */
function isUrlParamsActive(): boolean {
  return isRemoteMode() && !isInsetContext()
}

/**
 * Parse airport and bookmark from current URL query parameters.
 * Returns null values if params are not present.
 */
export function getUrlAirportParams(): { airport: string | null; bookmark: number | null } {
  if (!isUrlParamsActive()) {
    return { airport: null, bookmark: null }
  }

  try {
    const params = new URLSearchParams(window.location.search)
    const airport = params.get('airport')?.toUpperCase() || null
    const bookmarkStr = params.get('bookmark')
    const bookmark = bookmarkStr !== null ? parseInt(bookmarkStr, 10) : null

    return {
      airport,
      bookmark: bookmark !== null && !Number.isNaN(bookmark) ? bookmark : null,
    }
  } catch {
    return { airport: null, bookmark: null }
  }
}

/**
 * Update URL query parameters via history.replaceState (no page navigation).
 * Pass null for airport to clear all params.
 */
export function updateUrlParams(airport: string | null, bookmark?: number): void {
  if (!isUrlParamsActive()) return

  try {
    const url = new URL(window.location.href)

    if (airport) {
      url.searchParams.set('airport', airport.toUpperCase())
      if (bookmark !== undefined && bookmark !== null) {
        url.searchParams.set('bookmark', String(bookmark))
      } else {
        url.searchParams.delete('bookmark')
      }
    } else {
      url.searchParams.delete('airport')
      url.searchParams.delete('bookmark')
    }

    history.replaceState(null, '', url.toString())
  } catch {
    // Ignore errors (e.g., in restricted contexts)
  }
}

// =============================================================================
// Camera State of Bookmark URLs
// =============================================================================

const URL_CAMERA_PREFIX = 'tc3d-url-cam:'
const URL_CAMERA_SAVE_DELAY = 2000 // 2s debounce

/** Camera properties persisted per bookmark URL in localStorage. */
export interface UrlCameraState {
  viewMode: string
  heading: number
  pitch: number
  fov: number
  positionOffsetX: number
  positionOffsetY: number
  positionOffsetZ: number
  topdownAltitude: number
}

function getUrlCameraKey(airport: string, bookmark: number): string {
  return `${URL_CAMERA_PREFIX}${airport}:${bookmark}`
}

function readUrlCamera(key: string): UrlCameraState | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (typeof parsed.heading !== 'number' || typeof parsed.fov !== 'number') return null
    return parsed
  } catch {
    return null
  }
}

/**
 * Load the saved camera state of an airport's bookmark URL.
 * Returns null if no saved state or if not in remote browser mode.
 */
export function loadUrlCameraState(airport: string, bookmark: number): UrlCameraState | null {
  return isUrlParamsActive() ? readUrlCamera(getUrlCameraKey(airport, bookmark)) : null
}

/**
 * The cameras stored for URLs without a bookmark; camera is null when it cannot be read.
 * Empty when not in remote browser mode.
 */
export function loadPlainUrlCameras(): { airport: string; camera: UrlCameraState | null }[] {
  if (!isUrlParamsActive()) return []
  const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index) ?? '')
  return keys
    .filter((key) => key.startsWith(URL_CAMERA_PREFIX))
    .map((key) => ({ airport: key.slice(URL_CAMERA_PREFIX.length), camera: readUrlCamera(key) }))
    .filter(({ airport }) => !airport.includes(':'))
}

/** Remove the camera stored for an airport's URL without a bookmark. */
export function removePlainUrlCamera(airport: string): void {
  localStorage.removeItem(`${URL_CAMERA_PREFIX}${airport}`)
}

let urlCameraSaveTimer: ReturnType<typeof setTimeout> | null = null
let waitingUrlCamera: { key: string; state: UrlCameraState } | null = null

/**
 * Debounced save of camera state for the current URL, when it has a bookmark.
 * The save keeps the URL of this moment; one that waits for another URL is written first.
 */
export function scheduleSaveUrlCameraState(state: UrlCameraState): void {
  if (!isUrlParamsActive()) return

  const { airport, bookmark } = getUrlAirportParams()
  const key = airport && bookmark !== null ? getUrlCameraKey(airport, bookmark) : null
  if (waitingUrlCamera?.key !== key) flushUrlCameraSave()
  if (!key) return

  waitingUrlCamera = { key, state }
  if (urlCameraSaveTimer) clearTimeout(urlCameraSaveTimer)
  urlCameraSaveTimer = setTimeout(flushUrlCameraSave, URL_CAMERA_SAVE_DELAY)
}

/**
 * Immediately flush any pending camera save (call before page unload).
 */
export function flushUrlCameraSave(): void {
  if (urlCameraSaveTimer) clearTimeout(urlCameraSaveTimer)
  urlCameraSaveTimer = null
  if (!waitingUrlCamera) return
  const { key, state } = waitingUrlCamera
  waitingUrlCamera = null
  try {
    localStorage.setItem(key, JSON.stringify(state))
  } catch (error) {
    console.error('[UrlParams] Failed to store the camera of a bookmark address:', error)
  }
}
