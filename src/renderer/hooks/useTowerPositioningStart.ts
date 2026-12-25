import { useCallback } from 'react'
import { getCameraPositionFromManifest, type TowerModInfo } from '@/services/ModService'
import { useAirportStore } from '@/stores/airportStore'
import { useTowerPositioningStore } from '@/stores/towerPositioningStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { useViewportStore } from '@/stores/viewportStore'
import type { TowerModManifest } from '@/types'
import { joinPath } from '@/utils/tauriApi'

/** The camera the wizard starts from, or null when the manifest gives none */
function wizardCamera(manifest: TowerModManifest) {
  const camera = getCameraPositionFromManifest(manifest)
  if (!camera) return null
  return { lat: camera.lat, lon: camera.lon, height: camera.height, heading: camera.heading, pitch: 0 }
}

/**
 * Hands a tower mod over to the positioning wizard, at the tower's airport
 * @param onStart - Called just before the wizard starts, to close what covers the view
 */
export function useTowerPositioningStart(onStart: () => void): (tower: TowerModInfo) => Promise<void> {
  const airports = useAirportStore((state) => state.airports)
  const selectAirport = useAirportStore((state) => state.selectAirport)
  const showFeedback = useUIFeedbackStore((state) => state.showFeedback)
  const startPositioning = useTowerPositioningStore((state) => state.startPositioning)

  return useCallback(
    async (tower: TowerModInfo) => {
      if (!tower.placement) {
        showFeedback('No position data available for this tower', 'error')
        return
      }

      const icao = tower.icao.toUpperCase()
      if (!airports.has(icao)) {
        showFeedback(`Airport ${icao} not found`, 'error')
        return
      }

      const manifestPath = await joinPath(tower.path, 'manifest.json')

      // At the tower's airport already, the camera stays where the user has it
      if (useViewportStore.getState().currentAirportIcao?.toUpperCase() !== icao) selectAirport(icao)

      onStart()

      const { lat, lon, height, rotation } = tower.placement
      // Terrain height starts at 0: useTowerModel caches the real one when it loads the cab, and uses that itself
      startPositioning(icao, manifestPath, { lat, lon, height, rotation }, wizardCamera(tower.manifest), 0)
      showFeedback(`Positioning mode started for ${icao}`, 'success')
    },
    [airports, selectAirport, showFeedback, startPositioning, onStart],
  )
}
