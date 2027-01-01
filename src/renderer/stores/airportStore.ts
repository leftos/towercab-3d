import { create } from 'zustand'
import { resetPhases } from '@/utils/aircraft/flightPhaseDetector'
import { requestRemoteAirportChange } from '../hooks/useRemoteObservations'
import { modService } from '../services/ModService'
import type { Airport } from '../types/airport'
import { getEstimatedTowerHeight } from '../types/airport'
import type { ResolvedView2dPosition, View3dPosition } from '../types/mod'
import { isRemoteMode, isTauriMode } from '../utils/remoteMode'
import { heightOverField } from '../utils/towerHeight'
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
  /** Show the airport at once instead of flying there: a page opens with it */
  atOnce?: boolean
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
type TowerEye = Pick<AirportStore, 'customTowerPosition' | 'customHeading' | 'towerGround'> &
  Partial<Pick<AirportStore, 'towerHeight'>>

/** The default camera in use, its `height` counted from the ground where one is known */
interface EyePosition extends View3dPosition {
  fieldHeight?: number // the camera's own height over the field, kept while `height` counts from the ground
}

/** The ground drawn at the place the camera's height counts from, sampled from the terrain */
export interface TowerGround {
  icao: string
  height: number // meters above the ellipsoid
}

/**
 * The ground the camera's height counts from, or null when it counts from the field or no ground is known
 * After that place moved, the ground in use stands until its new place is sampled
 */
function groundFor(icao: string, camera: View3dPosition): TowerGround | null {
  const { towerGround } = useAirportStore.getState()
  if (camera.heightAboveGround === undefined || towerGround?.icao !== icao.toUpperCase()) return null
  return modService.getScenery(icao)?.groundPlace ? towerGround : null
}

/** The camera with its height counted from the ground, or as it is when it has no height above ground or no ground is known */
function standOnGround(camera: EyePosition, airport: Airport, ground: TowerGround | null): EyePosition {
  const { heightAboveGround } = camera
  if (heightAboveGround === undefined || !ground) return camera
  const height = heightOverField({ ...camera, heightAboveGround }, airport, ground.height)
  return { ...camera, height, fieldHeight: camera.fieldHeight ?? camera.height }
}

/**
 * An airport's default eye, with no position and no heading when nothing defines one
 * @param icao - Airport code
 * @param airport - The airport's data for the estimated tower height; without it (an inset has none) the height
 * is left out where no camera gives one, so a store keeps the height it has, and a camera keeps its height over the field
 */
export function defaultEye(icao: string, airport: Airport | undefined): TowerEye {
  const camera = modService.getDefaultCamera(icao)
  if (camera) {
    const towerGround = groundFor(icao, camera)
    const customTowerPosition = airport ? standOnGround(camera, airport, towerGround) : camera
    const towerHeight = customTowerPosition.height
    return { customTowerPosition, customHeading: camera.heading ?? 0, towerHeight, towerGround }
  }
  const cleared = { customTowerPosition: null, customHeading: null, towerGround: null }
  return airport ? { ...cleared, towerHeight: getEstimatedTowerHeight(airport) } : cleared
}

function fieldHeightOf(eye: EyePosition): number {
  return eye.fieldHeight ?? eye.height
}

/**
 * Whether two eyes come from the same camera, whatever ground they stand on
 * A height above ground that only one of them has says the same place in another way, so it makes no other camera
 */
function isSameCamera(a: EyePosition | null, b: EyePosition | null): boolean {
  if (a === null || b === null) return a === b
  const isSameAboveGround =
    a.heightAboveGround === undefined ||
    b.heightAboveGround === undefined ||
    a.heightAboveGround === b.heightAboveGround
  return a.lat === b.lat && a.lon === b.lon && fieldHeightOf(a) === fieldHeightOf(b) && isSameAboveGround
}

/** Whether two eyes of the same camera stand at the same height, counted from the same thing */
function isSameHeight(a: EyePosition | null, b: EyePosition | null): boolean {
  return a?.height === b?.height && a?.heightAboveGround === b?.heightAboveGround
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
  towerHeight: number // meters above the field elevation
  customTowerPosition: EyePosition | null // Default 3D camera from scenery or tower-positions
  towerGround: TowerGround | null // Ground the camera's heightAboveGround counts from; null until it is sampled
  custom2dPosition: ResolvedView2dPosition | null // Custom 2D view position from tower-positions (center point, altitude, heading)
  customHeading: number | null // Custom default heading in degrees, or null to use app default
  placeAtOnce: boolean // Whether the current selection asked for its airport at once, without a flight

  // UI state
  isAirportSelectorOpen: boolean

  // Actions
  loadAirports: (data: Record<string, Airport>) => void
  selectAirport: (icao: string, options?: SelectAirportOptions) => void
  deselectAirport: () => void
  /**
   * Stands the 3D views at the default eye of `icao` when that airport is on screen. Offsets are dropped only when
   * the camera itself moved, not when its height is counted from the ground instead of the field
   */
  followDefaultCamera: (icao: string, options: { turnIfUnmoved: boolean }) => void
  /** Stands the eye on newly sampled ground, leaving offsets and heading; ground it does not count from is dropped */
  setTowerGround: (ground: TowerGround) => void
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
  towerGround: null,
  custom2dPosition: null,
  customHeading: null,
  placeAtOnce: false,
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
      towerGround: null,
      custom2dPosition: null,
      customHeading: null,
      placeAtOnce: false,
      isAirportSelectorOpen: true, // Reopen the airport selector
    })
    // The phases detected here mean nothing at the next airport, nor here after a while
    resetPhases()
    // Clear URL params in remote browser mode, before the views change, whose camera is saved under the address
    updateUrlParams(null)
    // Clear current airport in viewport store too
    useViewportStore.getState().setCurrentAirport(null)
  },

  followDefaultCamera: (icao, { turnIfUnmoved }) => {
    const { currentAirport, customTowerPosition, customHeading } = get()
    if (currentAirport?.icao.toUpperCase() !== icao.toUpperCase()) return

    const eye = defaultEye(icao, currentAirport)
    const moved = !isSameCamera(customTowerPosition, eye.customTowerPosition)
    const isSameEye = !moved && isSameHeight(customTowerPosition, eye.customTowerPosition)
    set(isSameEye ? { customHeading: eye.customHeading } : eye)
    // Before the offsets are cleared, so a saved view restored with offsets still counts as unmoved
    followHeading(icao, turnIfUnmoved, moved || customHeading !== eye.customHeading)
    if (moved) useViewportStore.getState().clearEyeOffsets()
  },

  setTowerGround: (ground) => {
    const { currentAirport, customTowerPosition } = get()
    if (currentAirport?.icao.toUpperCase() !== ground.icao) return
    if (customTowerPosition?.heightAboveGround === undefined) return
    const eye = standOnGround(customTowerPosition, currentAirport, ground)
    set({ towerGround: ground, customTowerPosition: eye, towerHeight: eye.height })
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
        placeAtOnce: options.atOnce === true,
        isAirportSelectorOpen: false,
      })
      addToRecent(icao)

      // Update URL params in remote browser mode (clears any bookmark param), before the views change, whose camera
      // is saved under the address
      updateUrlParams(icao)

      // Update viewport store (saves/loads viewport configurations per airport)
      useViewportStore.getState().setCurrentAirport(icao)

      // The RealTraffic poller sees the new airport by itself; VATSIM's pilots are filtered anew around it, so that
      // aircraft near it are visible right away
      // Note: In remote mode, don't start polling - data comes from host via WebSocket
      const dataSource = useGlobalSettingsStore.getState().realtraffic.dataSource
      if (dataSource === 'realtraffic') {
        const rtStore = useRealTrafficStore.getState()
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
