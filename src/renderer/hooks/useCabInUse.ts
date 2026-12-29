/** Whether the way back to the tower cab is offered, and the words it is offered with. */

import { useAirportScenery } from '@/hooks/useAirportScenery'
import { modService } from '@/services/ModService'
import { useAirportStore } from '@/stores/airportStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useTowerPositioningStore } from '@/stores/towerPositioningStore'
import { MAIN_VIEWPORT_ID } from '@/stores/viewport/viewportHelpers'
import { useViewportStore } from '@/stores/viewportStore'

/** The item in the Defaults menu */
export const CAB_ITEM_LABEL = 'Back to Cab'
/** The word under the replay bar's button */
export const CAB_BUTTON_LABEL = 'Cab'
/** The tooltip of both */
export const CAB_TITLE = 'Back to the tower cab'

/** Whether the way back to the cab is not there, stands there without effect, or can be used */
export type CabControl = 'hidden' | 'disabled' | 'ready'

/**
 * The state of the way back to the tower cab. It is there while the airport's default camera is inside its cab, the
 * 3D Buildings setting draws the cab, the main view is the active one and is not flying to the airport, and the
 * tower positioning wizard is not moving the cab. It is disabled during the flight that ends a follow, which writes
 * its own heading over the camera when it lands.
 */
export function useCabInUse(): CabControl {
  const icao = useAirportStore((state) => state.currentAirport?.icao)
  const scenery = useAirportScenery(icao)
  const buildings3D = useSettingsStore((state) => state.cesium.buildings3D)
  const activeViewportId = useViewportStore((state) => state.activeViewportId)
  const flight = useViewportStore((state) => state.mainFlight?.kind)
  const isPositioning = useTowerPositioningStore((state) => state.isActive)
  const isInCab = scenery !== null && modService.hasDefaultCameraInCab(scenery.icao)
  const isHidden = !isInCab || buildings3D === 'off' || activeViewportId !== MAIN_VIEWPORT_ID
  if (isHidden || flight === 'airport' || isPositioning) return 'hidden'
  return flight === 'followEnd' ? 'disabled' : 'ready'
}
