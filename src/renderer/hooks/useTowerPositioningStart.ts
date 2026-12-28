import { useCallback } from 'react'
import { modService, type SceneryModInfo } from '@/services/ModService'
import { useAirportStore } from '@/stores/airportStore'
import { useTowerPositioningStore } from '@/stores/towerPositioningStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { useViewportStore } from '@/stores/viewportStore'
import type { SceneryModManifest } from '@/types/mod'
import { joinPath } from '@/utils/tauriApi'

/** The camera the wizard starts from, or null when the manifest gives none */
function wizardCamera({ cameraPosition }: SceneryModManifest) {
  if (!cameraPosition) return null
  const { lat, lon, height, heading } = cameraPosition
  return { lat, lon, height, heading, pitch: 0 }
}

/**
 * Hands the cab of a scenery package over to the positioning wizard, at the package's airport
 * @param onStart - Called just before the wizard starts, to close what covers the view
 */
export function useTowerPositioningStart(onStart: () => void): (mod: SceneryModInfo) => void {
  const airports = useAirportStore((state) => state.airports)
  const selectAirport = useAirportStore((state) => state.selectAirport)
  const showFeedback = useUIFeedbackStore((state) => state.showFeedback)
  const startPositioning = useTowerPositioningStore((state) => state.startPositioning)

  return useCallback(
    (mod: SceneryModInfo) => {
      const cab = modService.usedCab(mod)
      if (!cab) {
        showFeedback('This cab is not in use, so it cannot be moved', 'error')
        return
      }

      const icao = mod.icao.toUpperCase()
      if (!airports.has(icao)) {
        showFeedback(`Airport ${icao} not found`, 'error')
        return
      }

      // At the package's airport already, the camera stays where the user has it
      if (useViewportStore.getState().currentAirportIcao?.toUpperCase() !== icao) selectAirport(icao)

      onStart()

      const { lat, lon, height, rotation } = cab
      startPositioning({
        icao,
        modId: mod.id,
        cabId: cab.id,
        manifestPath: joinPath(mod.path, 'manifest.json'),
        hasTower: mod.manifest.models.some((model) => model.role === 'tower'),
        modelPosition: { lat, lon, height, rotation },
        cameraPosition: wizardCamera(mod.manifest),
      })
      showFeedback(`Positioning mode started for ${icao}`, 'success')
    },
    [airports, selectAirport, showFeedback, startPositioning, onStart],
  )
}
