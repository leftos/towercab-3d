/**
 * Viewport helper functions and factory functions
 * Extracted from viewportStore.ts for better modularity
 */

import {
  FOLLOW_ZOOM_DEFAULT,
  FOV_DEFAULT,
  HEADING_DEFAULT,
  ORBIT_DISTANCE_DEFAULT,
  ORBIT_HEADING_DEFAULT,
  ORBIT_PITCH_DEFAULT,
  PITCH_DEFAULT,
  TOPDOWN_ALTITUDE_DEFAULT,
} from '../../constants'
import type {
  AirportViewportConfig,
  ViewModeDefaults,
  Viewport,
  ViewportCameraState,
  ViewportLayout,
} from '../../types'

// Re-export types that were previously defined here
export type { AirportViewportConfig, ViewModeDefaults }

// =============================================================================
// Types
// =============================================================================

/**
 * Global orbit settings that persist across all airports (last used values)
 */
export interface GlobalOrbitSettings {
  distance: number
  heading: number
  pitch: number
}

// =============================================================================
// Constants
// =============================================================================

/** Main viewport always uses this fixed ID so CesiumViewer can find it */
export const MAIN_VIEWPORT_ID = 'main'

/** Generate unique IDs using native crypto API */
export const generateId = () => crypto.randomUUID()

// =============================================================================
// Factory Functions
// =============================================================================

/**
 * Create a default camera state with optional customization
 */
export const createDefaultCameraState = (
  customHeading?: number,
  globalOrbit?: GlobalOrbitSettings,
  topdownAltitude?: number,
): ViewportCameraState => ({
  viewMode: '3d',
  heading: customHeading ?? HEADING_DEFAULT,
  pitch: PITCH_DEFAULT,
  fov: FOV_DEFAULT,
  positionOffsetX: 0,
  positionOffsetY: 0,
  positionOffsetZ: 0,
  topdownAltitude: topdownAltitude ?? TOPDOWN_ALTITUDE_DEFAULT,
  followingCallsign: null,
  followMode: 'tower',
  followZoom: FOLLOW_ZOOM_DEFAULT,
  preFollowState: null,
  orbitDistance: globalOrbit?.distance ?? ORBIT_DISTANCE_DEFAULT,
  orbitHeading: globalOrbit?.heading ?? ORBIT_HEADING_DEFAULT,
  orbitPitch: globalOrbit?.pitch ?? ORBIT_PITCH_DEFAULT,
  lookAtTarget: null,
  pendingLookAtPosition: null,
  cameraVersion: 0,
  savedMode3dState: null,
  savedMode2dState: null,
})

/**
 * Create main viewport (full screen)
 */
export const createMainViewport = (
  customHeading?: number,
  globalOrbit?: GlobalOrbitSettings,
  topdownAltitude?: number,
): Viewport => ({
  id: MAIN_VIEWPORT_ID,
  layout: { x: 0, y: 0, width: 1, height: 1, zIndex: 0 },
  cameraState: createDefaultCameraState(customHeading, globalOrbit, topdownAltitude),
  label: 'Main',
})

// =============================================================================
// Normalization Functions
// =============================================================================

/**
 * Normalize viewports loaded from storage to ensure main viewport has fixed ID
 * This handles migration from old configs that used UUIDs for main viewport
 */
export const normalizeLoadedViewports = (
  viewports: Viewport[],
  activeViewportId: string | undefined,
): { viewports: Viewport[]; activeViewportId: string } => {
  if (viewports.length === 0) {
    const main = createMainViewport()
    return { viewports: [main], activeViewportId: MAIN_VIEWPORT_ID }
  }

  // Get the old main viewport ID before normalization
  const oldMainId = viewports[0].id

  // Ensure first viewport (main) has the fixed ID
  const normalizedViewports = viewports.map((v, i) => {
    if (i === 0 && v.id !== MAIN_VIEWPORT_ID) {
      return { ...v, id: MAIN_VIEWPORT_ID }
    }
    return v
  })

  // Update activeViewportId if it was pointing to the old main ID
  const candidateId = activeViewportId === oldMainId ? MAIN_VIEWPORT_ID : activeViewportId

  // A saved view can name a viewport that is no longer in its list; load it with the main view active
  const normalizedActiveId = normalizedViewports.find((v) => v.id === candidateId)?.id ?? MAIN_VIEWPORT_ID

  return { viewports: normalizedViewports, activeViewportId: normalizedActiveId }
}

/** Highest top edge (fraction of the viewport) for a bottom inset: at height 0.3 it ends above the map credits strip */
const BOTTOM_INSET_MAX_Y = 0.64

/**
 * Calculate smart default position for new insets
 */
export const getNextInsetPosition = (existingViewports: Viewport[]): ViewportLayout => {
  const defaultPositions = [
    { x: 0.02, y: 0.02, width: 0.24, height: 0.3 }, // Top-left (first, avoids Nearby Aircraft panel)
    { x: 0.74, y: 0.02, width: 0.24, height: 0.3 }, // Top-right
    { x: 0.02, y: 0.68, width: 0.24, height: 0.3 }, // Bottom-left
    { x: 0.74, y: BOTTOM_INSET_MAX_Y, width: 0.24, height: 0.3 }, // Bottom-right, ending above the map credits strip
  ]

  const insets = existingViewports.filter((v) => v.layout.width < 0.5)
  const usedPositions = insets.map((v) => ({ x: v.layout.x, y: v.layout.y }))

  // Find first unused default position
  for (const pos of defaultPositions) {
    const isUsed = usedPositions.some((used) => Math.abs(used.x - pos.x) < 0.1 && Math.abs(used.y - pos.y) < 0.1)
    if (!isUsed) {
      const maxZIndex = Math.max(0, ...existingViewports.map((v) => v.layout.zIndex))
      return { ...pos, zIndex: maxZIndex + 1 }
    }
  }

  // All default positions used, offset from last inset
  const lastInset = insets[insets.length - 1]
  const maxZIndex = Math.max(0, ...existingViewports.map((v) => v.layout.zIndex))
  if (lastInset) {
    return {
      x: Math.min(0.74, lastInset.layout.x + 0.02),
      y: Math.min(BOTTOM_INSET_MAX_Y, lastInset.layout.y + 0.02),
      width: 0.24,
      height: 0.3,
      zIndex: maxZIndex + 1,
    }
  }

  return { ...defaultPositions[0], zIndex: maxZIndex + 1 }
}

// =============================================================================
// State Update Helpers
// =============================================================================

/**
 * Helper to update a viewport's camera state immutably
 */
export const updateViewportCameraState = (
  viewports: Viewport[],
  viewportId: string,
  updater: (state: ViewportCameraState) => Partial<ViewportCameraState>,
): Viewport[] => {
  return viewports.map((viewport) => {
    if (viewport.id !== viewportId) return viewport
    const updates = updater(viewport.cameraState)
    return {
      ...viewport,
      cameraState: { ...viewport.cameraState, ...updates },
    }
  })
}

// =============================================================================
// Manipulation Tracking & Auto-Save
// =============================================================================

/** Whether camera is being actively manipulated (mouse dragging) */
let isManipulating = false
/** Pending save function to execute when manipulation ends */
let pendingSaveFunc: (() => void) | null = null

/**
 * Check if camera is being manipulated
 */
export const getIsManipulating = () => isManipulating

/**
 * Signal that camera manipulation has started (mouse button down)
 */
export const startManipulation = () => {
  isManipulating = true
}

/**
 * Signal that camera manipulation has ended (mouse button up)
 * Executes any pending save immediately
 */
export const endManipulation = () => {
  isManipulating = false
  if (pendingSaveFunc) {
    pendingSaveFunc()
    pendingSaveFunc = null
  }
}

/**
 * Schedule a save that respects manipulation state
 * - If manipulating: stores the save function to execute when manipulation ends
 * - If not manipulating: executes immediately
 */
export const scheduleAutoSave = (saveFunc: () => void) => {
  if (isManipulating) {
    // Store the save to execute when manipulation ends
    pendingSaveFunc = saveFunc
  } else {
    // Not manipulating - save immediately
    saveFunc()
  }
}
