import { useEffect, useState } from 'react'
import { loadAirportWater } from '@/services/waterService'
import type { WaterShape } from '@/utils/waterShapes'

interface LoadedWater {
  icao: string
  shapes: readonly WaterShape[] | null
}

/**
 * The lakes and rivers round the selected airport, asked for once per selection
 *
 * A failure is logged and leaves null until another airport has been selected.
 *
 * @param icao - Selected airport, or null
 * @returns The shapes, the same array while nothing changes; null until they are there and when there are none
 */
export function useAirportWater(icao: string | null): readonly WaterShape[] | null {
  const [loaded, setLoaded] = useState<LoadedWater | null>(null)

  useEffect(() => {
    setLoaded(null)
    if (!icao) return

    let isStale = false
    loadAirportWater(icao).then(
      (shapes) => {
        if (!isStale) setLoaded({ icao, shapes })
      },
      (error: unknown) => {
        if (!isStale) console.error('[useAirportWater]', error)
      },
    )
    return () => {
      isStale = true
    }
  }, [icao])

  return loaded && loaded.icao === icao ? loaded.shapes : null
}
