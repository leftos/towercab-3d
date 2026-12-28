/**
 * Tower Positioning Store
 *
 * Manages the two-step wizard that moves the cab of a user's own scenery package:
 * - Step 1 (Model): Position and rotate the cab
 * - Step 2 (Camera): Set the package's default camera
 *
 * The cab's position is stored as offsets (north/east/up in meters + rotation in degrees)
 * which are converted to absolute lat/lon when saving.
 */

import { create } from 'zustand'

// Constants for coordinate math
const METERS_PER_DEGREE_LAT = 111320

function getMetersPerDegreeLon(lat: number): number {
  return 111320 * Math.cos((lat * Math.PI) / 180)
}

export type WizardStep = 'model' | 'camera'

// During Step 1, controls can be either model or camera
export type Step1ControlMode = 'model' | 'camera'

interface ModelPosition {
  lat: number
  lon: number
  height: number
  rotation: number
}

interface CameraPosition {
  lat: number
  lon: number
  height: number
  heading: number
  pitch: number
}

/** The cab the wizard starts on, and the package it belongs to */
interface PositioningStart {
  icao: string
  modId: string
  cabId: string
  manifestPath: string
  /** Whether the package has a control tower, which the camera's height then counts from */
  hasTower: boolean
  modelPosition: ModelPosition
  cameraPosition: CameraPosition | null
}

/**
 * The terrain's own height where the cab stands, in meters above the ellipsoid; 'pending' while a sample there is on
 * its way, null when there is none to be had
 */
export type CabGround = number | 'pending' | null

interface TowerPositioningState {
  // Wizard state
  isActive: boolean
  step: WizardStep
  targetIcao: string | null
  targetModId: string | null
  targetCabId: string | null
  targetHasTower: boolean
  manifestPath: string | null
  isSaving: boolean

  // Step 1: Model positioning
  originalModelPosition: ModelPosition | null
  modelOffset: { north: number; east: number; up: number } // Meters
  modelRotation: number // Degrees (0-360, clockwise from the cab's rest pose, where glTF +X faces north)

  // Step 1: Control mode toggle (model vs camera controls)
  step1ControlMode: Step1ControlMode

  cabGround: CabGround

  // Step 2: Camera positioning
  originalCameraPosition: CameraPosition | null
  cameraPosition: CameraPosition | null

  // Actions
  startPositioning: (start: PositioningStart) => void
  proceedToStep2: () => void
  goBackToStep1: () => void
  stopPositioning: () => void
  adjustModelOffset: (axis: 'north' | 'east' | 'up', delta: number) => void
  adjustModelRotation: (delta: number) => void
  resetModelOffset: () => void
  toggleStep1ControlMode: () => void
  captureCameraPosition: (pos: CameraPosition) => void
  getAbsoluteModelPosition: () => ModelPosition | null
  setCabGround: (ground: CabGround) => void
  setSaving: (saving: boolean) => void
}

/**
 * The cab the wizard is on, in the form of `LoadedSceneryModel.key`, or null while it is closed
 */
export function positionedCabKey(
  state: Pick<TowerPositioningState, 'isActive' | 'targetModId' | 'targetCabId'>,
): string | null {
  return state.isActive ? `${state.targetModId}/${state.targetCabId}` : null
}

/**
 * Where the wizard has the cab in a given state, its offsets turned into degrees, or null while it is closed
 */
export function absoluteModelPosition({
  originalModelPosition,
  modelOffset,
  modelRotation,
}: Pick<TowerPositioningState, 'originalModelPosition' | 'modelOffset' | 'modelRotation'>): ModelPosition | null {
  if (!originalModelPosition) return null
  const { lat, lon, height } = originalModelPosition
  return {
    lat: lat + modelOffset.north / METERS_PER_DEGREE_LAT,
    lon: lon + modelOffset.east / getMetersPerDegreeLon(lat),
    height: height + modelOffset.up,
    rotation: modelRotation,
  }
}

export const useTowerPositioningStore = create<TowerPositioningState>((set, get) => ({
  // Initial state
  isActive: false,
  step: 'model',
  targetIcao: null,
  targetModId: null,
  targetCabId: null,
  targetHasTower: false,
  manifestPath: null,
  isSaving: false,

  originalModelPosition: null,
  modelOffset: { north: 0, east: 0, up: 0 },
  modelRotation: 0,

  step1ControlMode: 'model',

  cabGround: null,

  originalCameraPosition: null,
  cameraPosition: null,

  /**
   * Start the positioning wizard at Step 1 (model positioning)
   */
  startPositioning: ({ icao, modId, cabId, manifestPath, hasTower, modelPosition, cameraPosition }) => {
    set({
      isActive: true,
      step: 'model',
      targetIcao: icao,
      targetModId: modId,
      targetCabId: cabId,
      targetHasTower: hasTower,
      manifestPath,
      isSaving: false,
      originalModelPosition: modelPosition,
      modelOffset: { north: 0, east: 0, up: 0 },
      modelRotation: modelPosition.rotation,
      step1ControlMode: 'model',
      cabGround: null,
      originalCameraPosition: cameraPosition,
      cameraPosition,
    })
  },

  /**
   * Advance from Step 1 (model) to Step 2 (camera)
   */
  proceedToStep2: () => {
    set({ step: 'camera' })
  },

  /**
   * Return to Step 1 from Step 2 (keeps model changes)
   *
   * Not during a save: Step 1 can be cancelled, and the cab would jump back while its package is read again
   */
  goBackToStep1: () => {
    if (get().isSaving) return
    set({ step: 'model' })
  },

  /**
   * Exit the wizard and reset all state
   */
  stopPositioning: () => {
    set({
      isActive: false,
      step: 'model',
      targetIcao: null,
      targetModId: null,
      targetCabId: null,
      targetHasTower: false,
      manifestPath: null,
      isSaving: false,
      originalModelPosition: null,
      modelOffset: { north: 0, east: 0, up: 0 },
      modelRotation: 0,
      step1ControlMode: 'model',
      cabGround: null,
      originalCameraPosition: null,
      cameraPosition: null,
    })
  },

  /**
   * Adjust model offset by delta along specified axis
   */
  adjustModelOffset: (axis, delta) => {
    const state = get()
    set({
      modelOffset: {
        ...state.modelOffset,
        [axis]: state.modelOffset[axis] + delta,
      },
    })
  },

  /**
   * Adjust model rotation by delta (wraps at 360)
   */
  adjustModelRotation: (delta) => {
    const state = get()
    let newRotation = state.modelRotation + delta
    // Wrap to [0, 360)
    while (newRotation < 0) newRotation += 360
    while (newRotation >= 360) newRotation -= 360
    set({ modelRotation: newRotation })
  },

  /**
   * Reset model offsets and rotation to original
   */
  resetModelOffset: () => {
    const state = get()
    set({
      modelOffset: { north: 0, east: 0, up: 0 },
      modelRotation: state.originalModelPosition?.rotation ?? 0,
    })
  },

  /**
   * Toggle between model and camera controls during Step 1
   */
  toggleStep1ControlMode: () => {
    const state = get()
    if (state.step !== 'model') return
    set({
      step1ControlMode: state.step1ControlMode === 'model' ? 'camera' : 'model',
    })
  },

  /**
   * Capture current camera position for Step 2
   */
  captureCameraPosition: (pos) => {
    set({ cameraPosition: pos })
  },

  /**
   * Convert model offsets to absolute lat/lon position
   */
  getAbsoluteModelPosition: () => absoluteModelPosition(get()),

  /**
   * Note what is known of the terrain where the cab stands
   */
  setCabGround: (ground) => {
    set({ cabGround: ground })
  },

  /**
   * Mark a save as running or ended
   */
  setSaving: (saving) => {
    set({ isSaving: saving })
  },
}))

export default useTowerPositioningStore
