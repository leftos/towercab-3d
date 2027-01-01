/** Saves the present view as an airport's shared tower position, in mods/tower-positions/{ICAO}.json */

import type { ContributeDialogData } from '@/components/UI/ContributeDialog'
import { modService } from '@/services/ModService'
import { defaultEye, useAirportStore } from '@/stores/airportStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import type { Airport } from '@/types/airport'
import type { CustomTowerPosition, TowerPositionFile, View3dPosition, ViewOrigin } from '@/types/mod'
import {
  calculateShareable2dPosition,
  calculateShareable3dPosition,
  type PositionOffset,
  topdownCentrePosition,
} from '@/utils/cameraGeometry'
import { modApi } from '@/utils/tauriApi'
import { insetTowerHeight } from '@/utils/towerHeight'

/** How long a message with a reason or a name to read stays up */
const MESSAGE_MS = 8000

/** The camera of the view to save */
export interface ViewToSave {
  viewMode: '3d' | 'topdown'
  isInset: boolean // an inset counts its offsets from the airport's centre
  offset: PositionOffset
  heading: number
  topdownAltitude: number
}

/** Asks whether to replace the tower position an airport already has */
export interface ReplaceQuestion {
  icao: string
  viewLabel: string
  answer: (isReplaced: boolean) => void
}

/** What a save writes, and the same view as the file offered for everybody */
interface PreparedSave {
  file: TowerPositionFile
  contribution: Record<string, unknown>
}

/** The camera position in use, which can come from a mod, else the estimated tower at the airport's centre */
function towerInUse({ lat, lon }: Airport): View3dPosition {
  const { customTowerPosition, towerHeight } = useAirportStore.getState()
  return customTowerPosition ?? { lat, lon, height: towerHeight }
}

/** Where an inset's offsets count from */
function insetBase({ lat, lon }: Airport): View3dPosition {
  const { customTowerPosition, towerHeight } = useAirportStore.getState()
  return { lat, lon, height: insetTowerHeight(towerHeight, customTowerPosition) }
}

/**
 * The 3D view of the offered file, which replaces the bundled one and so keeps its view origin. The origin of the
 * user's own file stays here: it can be the camera of a private mod.
 */
function offered3d({ lat, lon, height, heading }: View3dPosition, origin: ViewOrigin | undefined) {
  const viewOrigin = origin && { lat: origin.lat, lon: origin.lon, aglHeight: origin.height }
  return { lat, lon, height, heading, ...(viewOrigin && { viewOrigin }) }
}

/** A 3D save. Its view origin is the one stored offsets count from already, so that they keep their places. */
function prepare3d(airport: Airport, view: ViewToSave, existing: CustomTowerPosition): PreparedSave {
  const tower = towerInUse(airport)
  const origin = tower.viewOrigin ?? tower
  const base = view.isInset ? insetBase(airport) : tower
  const drawn = calculateShareable3dPosition(base, view.offset, view.heading)
  const { lat, lon, height, heading } = drawn
  const viewOrigin = { lat: origin.lat, lon: origin.lon, aglHeight: origin.height }

  const { view2d, bundledViewOrigin } = existing
  const other = view2d && {
    lat: view2d.lat ?? airport.lat,
    lon: view2d.lon ?? airport.lon,
    altitude: view2d.altitude,
    heading: view2d.heading,
  }
  return {
    file: { view3d: { lat, lon, aglHeight: height, heading, viewOrigin } },
    contribution: { view3d: offered3d(drawn, bundledViewOrigin), ...(other && { view2d: other }) },
  }
}

/** A top-down save, with the view origin that stored offsets count from already */
function prepareTopdown(airport: Airport, view: ViewToSave, existing: CustomTowerPosition): PreparedSave {
  const { view3d, bundledViewOrigin } = existing
  const main = topdownCentrePosition(useAirportStore.getState().custom2dPosition) ?? towerInUse(airport)
  const origin = main.viewOrigin ?? main
  const base = view.isInset ? insetBase(airport) : main
  const drawn = calculateShareable2dPosition(base, view.offset, view.topdownAltitude, view.heading)
  return {
    file: { view2d: { ...drawn, viewOrigin: { lat: origin.lat, lon: origin.lon } } },
    contribution: { ...(view3d && { view3d: offered3d(view3d, bundledViewOrigin) }), view2d: drawn },
  }
}

/**
 * Takes the saved position over as the next start would read it. Offsets stay, so no camera moves. The point of an
 * inset is not where the main view stands, so that position is not shown before the next start.
 */
function takeSaved(icao: string, file: TowerPositionFile, isInset: boolean): void {
  modService.takeSavedTowerPosition(icao, file)
  if (isInset) return
  const { currentAirport } = useAirportStore.getState()
  if (currentAirport?.icao.toUpperCase() !== icao) return
  useAirportStore.setState(
    file.view3d ? defaultEye(icao, currentAirport) : { custom2dPosition: modService.get2dPosition(icao) ?? null },
  )
}

/** Says so when a mod's own camera is used in place of the 3D position just saved */
function tellOverridingCamera(icao: string): void {
  const modName = modService.modOfDefaultCamera(icao)
  if (modName === null) return
  const message = `Saved. While ${modName} is on, its own camera is used at ${icao}.`
  useUIFeedbackStore.getState().showFeedback(message, 'info', MESSAGE_MS)
}

/**
 * Saves a view as its airport's shared tower position, after asking when the airport has one for that view. A
 * failure is shown to the user.
 *
 * @param airport - The airport on screen
 * @param view - The camera to save
 * @param ask - Shows the question whether to replace the position there is
 * @returns What to offer for everybody, or null when nothing was saved
 */
export async function saveTowerPosition(
  airport: Airport,
  view: ViewToSave,
  ask: (question: ReplaceQuestion) => void,
): Promise<ContributeDialogData | null> {
  const icao = airport.icao.toUpperCase()
  const isTopdown = view.viewMode === 'topdown'
  const viewLabel = isTopdown ? 'top-down' : '3D'
  const existing = modService.getCustomTowerPosition(icao) ?? {}

  try {
    const { file, contribution } = (isTopdown ? prepareTopdown : prepare3d)(airport, view, existing)
    if (isTopdown ? existing.view2d : existing.view3d) {
      const isReplaced = await new Promise<boolean>((answer) => ask({ icao, viewLabel, answer }))
      if (!isReplaced) return null
    }
    await modApi.updateTowerPosition(icao, file)
    console.log(`[TowerPositions] Saved the ${viewLabel} position of ${icao}:`, file)
    takeSaved(icao, file, view.isInset)
    if (!isTopdown) tellOverridingCamera(icao)
    return { icao, viewLabel, fileContent: contribution }
  } catch (error) {
    console.error('[TowerPositions] Failed to save the tower position:', error)
    const reason = error instanceof Error ? error.message : String(error)
    const message = `Could not save the tower position of ${icao}: ${reason}`
    useUIFeedbackStore.getState().showFeedback(message, 'error', MESSAGE_MS)
    return null
  }
}
