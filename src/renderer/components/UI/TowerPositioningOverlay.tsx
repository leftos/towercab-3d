/**
 * Tower Positioning Overlay
 *
 * HUD overlay displayed while the positioning wizard moves the cab of a scenery mod.
 * Content varies by wizard step:
 *
 * Step 1 (Cab Positioning):
 * - Shows the cab's offset values and rotation
 * - Control hints for WASD/QE/ZX movement
 *
 * Step 2 (Camera Positioning):
 * - Shows current camera position
 * - Control hints for normal camera movement
 *
 * Also handles:
 * - Updating camera position display in real-time (Step 2)
 * - Saving the cab and the camera when Enter is pressed in Step 2
 */

import { useEffect } from 'react'
import { type CabSaveRequest, saveCabPlacement } from '@/services/cabPlacementSave'
import { calculateShareable3dPosition } from '@/utils/cameraGeometry'
import { useAirportStore } from '../../stores/airportStore'
import { type CabGround, useTowerPositioningStore } from '../../stores/towerPositioningStore'
import { type FeedbackType, useUIFeedbackStore } from '../../stores/uiFeedbackStore'
import { useViewportStore } from '../../stores/viewportStore'
import './TowerPositioningOverlay.css'

type WizardState = ReturnType<typeof useTowerPositioningStore.getState>

/** How long the place of a manifest saved elsewhere stays on screen, in milliseconds */
const SAVED_ELSEWHERE_MS = 10000

/** The cab the wizard is on and where it has it, or null when anything of it is missing */
function savedCab(
  state: WizardState,
): Pick<CabSaveRequest, 'icao' | 'modId' | 'cabId' | 'manifestPath' | 'cab'> | null {
  const { targetIcao: icao, targetModId: modId, targetCabId: cabId, manifestPath } = state
  const cab = state.getAbsoluteModelPosition()
  if (!icao || !modId || !cabId || !manifestPath || !cab) return null
  return { icao, modId, cabId, manifestPath, cab }
}

/** The ground at the place the saved camera's height counts from: the package's tower, else its cab */
function savedGround({ targetHasTower, targetIcao, cabGround }: WizardState): CabGround {
  if (!targetHasTower) return cabGround
  const { towerGround } = useAirportStore.getState()
  return towerGround?.icao === targetIcao ? towerGround.height : null
}

/** Why nothing can be saved now, and how to show it */
interface Refusal {
  refusal: string
  type: FeedbackType
}

function refuse(refusal: string): Refusal {
  return { refusal, type: 'error' }
}

/** What to save, or why nothing can be saved now */
function saveRequest(state: WizardState): CabSaveRequest | Refusal {
  if (state.isSaving) return refuse('The cab is already being saved')
  const target = savedCab(state)
  if (!target) return refuse('No cab to save')
  const airport = useAirportStore.getState().currentAirport
  if (airport?.icao.toUpperCase() !== target.icao) return refuse(`Nothing saved: go back to ${target.icao} first`)
  if (!state.cameraPosition) return refuse('Move the camera, then press Enter')
  const ground = savedGround(state)
  if (ground === 'pending') {
    return { refusal: 'The ground under the cab is still loading. Press Enter again in a moment.', type: 'info' }
  }
  const { lat, lon, height, heading } = state.cameraPosition
  return { ...target, camera: { lat, lon, height, heading }, airport, hasTower: state.targetHasTower, ground }
}

/** Saves the cab and the camera; the wizard closes only once that has ended, so the cab never jumps back meanwhile */
async function handleSave(): Promise<void> {
  const state = useTowerPositioningStore.getState()
  const { showFeedback } = useUIFeedbackStore.getState()
  const request = saveRequest(state)
  if ('refusal' in request) {
    showFeedback(request.refusal, request.type)
    return
  }

  state.setSaving(true)
  try {
    const result = await saveCabPlacement(request)
    if (result.kind === 'saved') {
      showFeedback(`Saved the cab and camera at ${request.icao}`, 'success')
    } else {
      showFeedback(
        `The scenery mod's folder is read-only, so the mod is unchanged. The new manifest.json is in ${result.path}`,
        'info',
        SAVED_ELSEWHERE_MS,
      )
    }
    state.stopPositioning()
  } catch (error) {
    console.error(`[TowerPositioningOverlay] Failed to save the cab at ${request.icao}:`, error)
    showFeedback(error instanceof Error ? error.message : String(error), 'error')
  } finally {
    state.setSaving(false)
  }
}

function TowerPositioningOverlay() {
  const isActive = useTowerPositioningStore((state) => state.isActive)
  const step = useTowerPositioningStore((state) => state.step)
  const targetIcao = useTowerPositioningStore((state) => state.targetIcao)
  const modelOffset = useTowerPositioningStore((state) => state.modelOffset)
  const modelRotation = useTowerPositioningStore((state) => state.modelRotation)
  const step1ControlMode = useTowerPositioningStore((state) => state.step1ControlMode)
  const captureCameraPosition = useTowerPositioningStore((state) => state.captureCameraPosition)

  // The wizard places the main view's camera, whichever viewport is active
  const cameraState = useViewportStore((state) => state.getMainViewport().cameraState)
  const heading = cameraState.heading
  const pitch = cameraState.pitch
  const positionOffsetX = cameraState.positionOffsetX
  const positionOffsetY = cameraState.positionOffsetY
  const positionOffsetZ = cameraState.positionOffsetZ

  // Get camera position from positioning store
  const storedCameraPosition = useTowerPositioningStore((state) => state.cameraPosition)

  // Get airport data to compute camera AGL
  const currentAirport = useAirportStore((state) => state.currentAirport)
  const towerHeight = useAirportStore((state) => state.towerHeight)
  const customTowerPosition = useAirportStore((state) => state.customTowerPosition)

  // Update camera position in Step 2 based on current camera state
  useEffect(() => {
    if (!isActive || step !== 'camera' || !currentAirport) return

    const position = calculateShareable3dPosition(
      customTowerPosition ?? { lat: currentAirport.lat, lon: currentAirport.lon, height: towerHeight },
      { x: positionOffsetX, y: positionOffsetY, z: positionOffsetZ },
      heading,
    )

    captureCameraPosition({ ...position, pitch })
  }, [
    isActive,
    step,
    currentAirport,
    customTowerPosition,
    towerHeight,
    positionOffsetX,
    positionOffsetY,
    positionOffsetZ,
    heading,
    pitch,
    captureCameraPosition,
  ])

  // Enter in Step 2 asks for a save through this event
  useEffect(() => {
    const handleSaveEvent = () => {
      void handleSave()
    }

    window.addEventListener('tower-positioning-save', handleSaveEvent)
    return () => {
      window.removeEventListener('tower-positioning-save', handleSaveEvent)
    }
  }, [])

  if (!isActive) {
    return null
  }

  // Display camera position (use stored position or fallback)
  const displayCameraPosition = storedCameraPosition

  return (
    <div className="tower-positioning-overlay">
      <div className="positioning-header">
        <span className="step-indicator">Step {step === 'model' ? '1' : '2'}/2</span>
        <span className="step-title">{step === 'model' ? 'Move the cab' : 'Set the camera'}</span>
        <span className="icao-badge">{targetIcao}</span>
      </div>

      {step === 'model' ? (
        <div className="positioning-content">
          <div className="control-mode-toggle">
            <span className={`mode-option ${step1ControlMode === 'model' ? 'active' : ''}`}>Cab</span>
            <span className="mode-separator">|</span>
            <span className={`mode-option ${step1ControlMode === 'camera' ? 'active' : ''}`}>Camera</span>
            <span className="tab-hint">
              (<kbd>Tab</kbd>)
            </span>
          </div>

          <div className="values-grid">
            <div className="value-row">
              <span className="value-label">N/S:</span>
              <span className="value-number">
                {modelOffset.north >= 0 ? '+' : ''}
                {modelOffset.north.toFixed(1)}m
              </span>
            </div>
            <div className="value-row">
              <span className="value-label">E/W:</span>
              <span className="value-number">
                {modelOffset.east >= 0 ? '+' : ''}
                {modelOffset.east.toFixed(1)}m
              </span>
            </div>
            <div className="value-row">
              <span className="value-label">Height:</span>
              <span className="value-number">
                {modelOffset.up >= 0 ? '+' : ''}
                {modelOffset.up.toFixed(1)}m
              </span>
            </div>
            <div className="value-row">
              <span className="value-label">Rotation:</span>
              <span className="value-number">{modelRotation.toFixed(0)}°</span>
            </div>
          </div>

          {step1ControlMode === 'model' ? (
            <div className="controls-hint">
              <div className="hint-row">
                <kbd>W</kbd>
                <kbd>A</kbd>
                <kbd>S</kbd>
                <kbd>D</kbd> Move (camera-relative)
              </div>
              <div className="hint-row">
                <kbd>Q</kbd>
                <kbd>E</kbd> Height
              </div>
              <div className="hint-row">
                <kbd>Z</kbd>
                <kbd>X</kbd> Rotate
              </div>
              <div className="hint-row">
                <kbd>Shift</kbd> Fast | <kbd>Ctrl</kbd> Fine
              </div>
            </div>
          ) : (
            <div className="controls-hint camera-mode">
              <div className="hint-row">The keys move the camera</div>
              <div className="hint-row">Press Tab to move the cab again</div>
            </div>
          )}

          <div className="actions-hint">
            <span className="action">
              <kbd>Enter</kbd> Next step
            </span>
            {step1ControlMode === 'model' && (
              <span className="action">
                <kbd>R</kbd> Reset
              </span>
            )}
            <span className="action">
              <kbd>Esc</kbd> Cancel
            </span>
          </div>
        </div>
      ) : (
        <div className="positioning-content">
          <div className="values-grid">
            <div className="value-row">
              <span className="value-label">Lat:</span>
              <span className="value-number">{displayCameraPosition?.lat.toFixed(6) ?? '-'}</span>
            </div>
            <div className="value-row">
              <span className="value-label">Lon:</span>
              <span className="value-number">{displayCameraPosition?.lon.toFixed(6) ?? '-'}</span>
            </div>
            <div className="value-row">
              <span className="value-label">AGL:</span>
              <span className="value-number">{displayCameraPosition?.height.toFixed(1) ?? '-'}m</span>
            </div>
            <div className="value-row">
              <span className="value-label">Heading:</span>
              <span className="value-number">{heading.toFixed(0)}°</span>
            </div>
            <div className="value-row">
              <span className="value-label">Pitch:</span>
              <span className="value-number">{pitch.toFixed(0)}°</span>
            </div>
          </div>

          <div className="controls-hint">
            <div className="hint-row">The keys move the camera</div>
            <div className="hint-row">Move it to where the view should start</div>
          </div>

          <div className="actions-hint">
            <span className="action">
              <kbd>Enter</kbd> Save
            </span>
            <span className="action">
              <kbd>Esc</kbd> Back
            </span>
          </div>
        </div>
      )}
    </div>
  )
}

export default TowerPositioningOverlay
