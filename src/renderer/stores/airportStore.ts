import { create } from 'zustand'
import { requestRemoteAirportChange } from '../hooks/useRemoteObservations'
import { modService } from '../services/ModService'
import type { Airport } from '../types/airport'
import { getEstimatedTowerHeight } from '../types/airport'
import type { ResolvedView2dPosition, View3dPosition } from '../types/mod'
import { isRemoteMode, isTauriMode } from '../utils/remoteMode'
import { updateUrlParams } from '../utils/urlParams'
import { useGlobalSettingsStore } from './globalSettingsStore'
import { useRealTrafficStore } from './realTrafficStore'
import { useVatsimStore } from './vatsimStore'
import { useViewportStore } from './viewportStore'
import { useVnasStore } from './vnasStore'

/** How an airport is selected */
export interface SelectAirportOptions {
  /** Don't take RealTraffic remote browsers along (a YAAT room's switch leaves them where they are) */
  skipRealTrafficBroadcast?: boolean
}

/** Tell RealTraffic remote browsers to switch to `icao` too (host only) */
function broadcastRealTrafficAirport(icao: string): void {
  import('@tauri-apps/api/core')
    .then(({ invoke }) => {
      invoke('broadcast_airport_sync', {
        icao: icao.toUpperCase(),
        realtrafficActive: true,
      }).catch((err) => {
        console.debug('[airportStore] Failed to broadcast airport sync:', err)
      })
    })
    .catch(() => {
      // Tauri not available
    })
}

/** The eye of the tower: where the 3D views stand, how high, and which way a new view looks */
type TowerEye = Pick<AirportStore, 'customTowerPosition' | 'customHeading'> & Partial<Pick<AirportStore, 'towerHeight'>>

/**
 * An airport's default eye, with no position and no heading when nothing defines one
 * @param icao - Airport code
 * @param airport - The airport's data for the estimated tower height; without it (an inset has none) the height
 * is left out where no camera gives one, so a store keeps the height it has
 */
export function defaultEye(icao: string, airport: Airport | undefined): TowerEye {
  const camera = modService.getDefaultCamera(icao)
  if (camera) return { customTowerPosition: camera, customHeading: camera.heading ?? 0, towerHeight: camera.height }
  const cleared = { customTowerPosition: null, customHeading: null }
  return airport ? { ...cleared, towerHeight: getEstimatedTowerHeight(airport) } : cleared
}

function isSamePlace(a: View3dPosition | null, b: View3dPosition | null): boolean {
  return a?.lat === b?.lat && a?.lon === b?.lon && a?.height === b?.height
}

/** The heading the airport's default camera has of its own, or null */
export function defaultHeadingOf(icao: string | null): number | null {
  return icao === null ? null : (modService.getDefaultCamera(icao)?.heading ?? null)
}

/**
 * Turns the main view, if the user has not moved it, to the new eye's heading. A change that is no first install
 * turns nothing, and drops a turn still waiting for a flight when the scenery or its heading is gone
 */
function followHeading(icao: string, turnIfUnmoved: boolean, eyeChanged: boolean): void {
  const heading = defaultHeadingOf(icao)
  const viewports = useViewportStore.getState()
  if (!turnIfUnmoved) {
    if (heading === null || !modService.getScenery(icao)) viewports.cancelWaitingTurn()
    return
  }
  if (eyeChanged && heading !== null) viewports.turnMainViewIfUnmoved(heading)
}

interface AirportStore {
  // Data
  airports: Map<string, Airport>
  isLoaded: boolean

  // Current selection
  currentAirport: Airport | null
  towerHeight: number // meters above ground
  customTowerPosition: View3dPosition | null // Default 3D camera from a tower mod, scenery or tower-positions
  custom2dPosition: ResolvedView2dPosition | null // Custom 2D view position from tower-positions (center point, altitude, heading)
  customHeading: number | null // Custom default heading in degrees, or null to use app default

  // UI state
  isAirportSelectorOpen: boolean

  // Actions
  loadAirports: (data: Record<string, Airport>) => void
  selectAirport: (icao: string, options?: SelectAirportOptions) => void
  deselectAirport: () => void
  /** Moves the 3D views to the default eye of `icao` when that airport is on screen and its eye changed */
  followDefaultCamera: (icao: string, options: { turnIfUnmoved: boolean }) => void
  searchAirports: (query: string) => Airport[]
  addToRecent: (icao: string) => void
  setAirportSelectorOpen: (open: boolean) => void

  // Computed (from globalSettingsStore)
  readonly recentAirports: string[]
}

const MAX_RECENT_AIRPORTS = 10

export const useAirportStore = create<AirportStore>()((set, get) => ({
  // Initial state
  airports: new Map(),
  isLoaded: false,
  currentAirport: null,
  towerHeight: 35,
  customTowerPosition: null,
  custom2dPosition: null,
  customHeading: null,
  isAirportSelectorOpen: false,

  // recentAirports is now stored in globalSettingsStore
  // NOTE: This getter is for non-reactive reads only (e.g., in actions).
  // Components should subscribe directly to globalSettingsStore for reactive updates:
  //   useGlobalSettingsStore((state) => state.airports.recentAirports)
  get recentAirports() {
    return useGlobalSettingsStore.getState().airports.recentAirports
  },

  // Load airport database
  loadAirports: (data: Record<string, Airport>) => {
    const airports = new Map<string, Airport>()
    for (const [icao, airport] of Object.entries(data)) {
      airports.set(icao.toUpperCase(), airport)
    }
    set({ airports, isLoaded: true })
  },

  // Deselect current airport (return to main menu)
  deselectAirport: () => {
    set({
      currentAirport: null,
      customTowerPosition: null,
      custom2dPosition: null,
      customHeading: null,
      isAirportSelectorOpen: true, // Reopen the airport selector
    })
    // Clear current airport in viewport store too
    useViewportStore.getState().setCurrentAirport(null)
    // Clear URL params in remote browser mode
    updateUrlParams(null)
  },

  followDefaultCamera: (icao, { turnIfUnmoved }) => {
    const { currentAirport, customTowerPosition, customHeading } = get()
    if (currentAirport?.icao.toUpperCase() !== icao.toUpperCase()) return

    const eye = defaultEye(icao, currentAirport)
    const moved = !isSamePlace(customTowerPosition, eye.customTowerPosition)
    set(moved ? eye : { customHeading: eye.customHeading })
    // Before the offsets are cleared, so a saved view restored with offsets still counts as unmoved
    followHeading(icao, turnIfUnmoved, moved || customHeading !== eye.customHeading)
    if (moved) useViewportStore.getState().clearEyeOffsets()
  },

  // Select an airport
  selectAirport: (icao: string, options: SelectAirportOptions = {}) => {
    const { airports, addToRecent } = get()
    const airport = airports.get(icao.toUpperCase())

    if (airport) {
      // Get 2D view position from tower-positions (separate from 3D)
      const custom2dPosition = modService.get2dPosition(icao) ?? null

      set({
        currentAirport: airport,
        ...defaultEye(icao, airport),
        custom2dPosition,
        isAirportSelectorOpen: false,
      })
      addToRecent(icao)

      // Update viewport store (saves/loads viewport configurations per airport)
      useViewportStore.getState().setCurrentAirport(icao)

      // Immediately update data source reference position to trigger re-filter
      // This ensures aircraft near the new airport are visible right away
      // Note: In remote mode, don't start polling - data comes from host via WebSocket
      const dataSource = useGlobalSettingsStore.getState().realtraffic.dataSource
      if (dataSource === 'realtraffic') {
        const rtStore = useRealTrafficStore.getState()
        rtStore.setReferencePosition(airport.lat, airport.lon)
        // Ensure polling is running if connected (may not have started on main menu)
        if (rtStore.status === 'connected' && !rtStore.isPolling && !isRemoteMode()) {
          rtStore.startPolling()
        }
      } else {
        useVatsimStore.getState().setReferencePosition(airport.lat, airport.lon)
      }

      // Auto-subscribe to vNAS if ready (for 1Hz real-time updates)
      const vnasState = useVnasStore.getState()
      if (vnasState.canSubscribe()) {
        // Fire and forget - don't await, don't block airport selection
        vnasState.subscribeToFacility(icao).catch((err) => {
          console.warn('vNAS auto-subscribe failed:', err)
        })
      }

      // Broadcast airport change to remote clients in RealTraffic mode (host only)
      if (isTauriMode() && dataSource === 'realtraffic' && !options.skipRealTrafficBroadcast) {
        broadcastRealTrafficAirport(icao)
      }

      // In remote mode with RealTraffic, notify host of airport change
      if (isRemoteMode() && dataSource === 'realtraffic') {
        requestRemoteAirportChange(icao.toUpperCase())
      }

      // Update URL params in remote browser mode (clears any bookmark param)
      updateUrlParams(icao)
    }
  },

  // Search airports by query
  searchAirports: (query: string): Airport[] => {
    const { airports } = get()
    if (!query.trim()) return []

    const normalizedQuery = query.toLowerCase().trim()
    const results: Airport[] = []

    for (const airport of airports.values()) {
      // Search in ICAO, IATA, name, and city
      if (
        airport.icao.toLowerCase().includes(normalizedQuery) ||
        airport.iata?.toLowerCase().includes(normalizedQuery) ||
        airport.name.toLowerCase().includes(normalizedQuery) ||
        airport.city.toLowerCase().includes(normalizedQuery)
      ) {
        results.push(airport)
      }

      // Limit results for performance
      if (results.length >= 50) break
    }

    // Sort results: exact ICAO/IATA matches first, then by name
    return results.sort((a, b) => {
      const aExact = a.icao.toLowerCase() === normalizedQuery || a.iata?.toLowerCase() === normalizedQuery
      const bExact = b.icao.toLowerCase() === normalizedQuery || b.iata?.toLowerCase() === normalizedQuery
      if (aExact && !bExact) return -1
      if (!aExact && bExact) return 1
      return a.name.localeCompare(b.name)
    })
  },

  // Add airport to recent list (saves to global settings)
  addToRecent: (icao: string) => {
    const globalSettings = useGlobalSettingsStore.getState()
    const recentAirports = globalSettings.airports.recentAirports
    const normalizedIcao = icao.toUpperCase()

    // Remove if already exists
    const filtered = recentAirports.filter((i) => i !== normalizedIcao)

    // Add to front and limit size
    const updated = [normalizedIcao, ...filtered].slice(0, MAX_RECENT_AIRPORTS)

    // Save to global settings (async, fire-and-forget)
    globalSettings.updateAirports({ recentAirports: updated })
  },

  // Toggle airport selector
  setAirportSelectorOpen: (open: boolean) => {
    set({ isAirportSelectorOpen: open })
  },
}))
