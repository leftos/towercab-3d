/**
 * The scenery an airport draws, following the mod registry.
 *
 * The registry lives outside React, so the hook subscribes to its version: when a mod load ends, the airport's
 * scenery is read again. The registry gives the same object while nothing about the airport changed.
 */

import { useMemo, useSyncExternalStore } from 'react'
import { modService } from '@/services/ModService'
import type { LoadedScenery } from '@/types/mod'

/**
 * The scenery of the airport being drawn, or null without an airport or when it has none.
 *
 * @param icao - The airport's ICAO code, or undefined where no airport is drawn (an inset)
 * @returns The scenery to draw, the same object while the registry leaves it unchanged
 */
export function useAirportScenery(icao: string | undefined): LoadedScenery | null {
  const version = useSyncExternalStore(modService.subscribe, modService.getRegistryVersion)
  // biome-ignore lint/correctness/useExhaustiveDependencies: the registry is read outside React; version marks its changes
  return useMemo(() => (icao ? modService.getScenery(icao) : null), [icao, version])
}
