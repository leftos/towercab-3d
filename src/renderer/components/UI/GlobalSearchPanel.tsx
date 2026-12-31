import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useActiveViewportCamera } from '../../hooks/useActiveViewportCamera'
import { useAirportStore } from '../../stores/airportStore'
import { useGlobalSettingsStore } from '../../stores/globalSettingsStore'
import { useUIFeedbackStore } from '../../stores/uiFeedbackStore'
import { useVatsimStore } from '../../stores/vatsimStore'
import { useVnasStore } from '../../stores/vnasStore'
import { calculateDistanceNM } from '../../utils/geoMath'
import { getTowerPosition } from '../../utils/towerHeight'
import './GlobalSearchPanel.css'

interface SearchResult {
  callsign: string
  aircraftType: string | null
  departure: string | null
  arrival: string | null
  altitude: number
  groundspeed: number
  latitude: number
  longitude: number
  distance: number // Distance from camera in NM
  isLive: boolean
}

function GlobalSearchPanel() {
  const [isOpen, setIsOpen] = useState(false)
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const pushModal = useUIFeedbackStore((state) => state.pushModal)
  const popModal = useUIFeedbackStore((state) => state.popModal)

  const allPilots = useVatsimStore((state) => state.allPilots)
  const { followAircraftInOrbit, followAircraft, followingCallsign } = useActiveViewportCamera()

  // Airport and camera position for distance calculation
  const currentAirport = useAirportStore((state) => state.currentAirport)
  const towerHeight = useAirportStore((state) => state.towerHeight)
  const customTowerPosition = useAirportStore((state) => state.customTowerPosition)
  const labelVisibilityDistance = useGlobalSettingsStore((state) => state.display.labelVisibilityDistance)

  // vNAS state for live update indicator
  const isVatsimSource = useGlobalSettingsStore((state) => state.realtraffic.dataSource === 'vatsim')
  const vnasConnected = useVnasStore((state) => state.status.state === 'connected')
  const vnasAircraftStates = useVnasStore((state) => state.aircraftStates)

  // Get camera reference position
  const cameraPosition = useMemo(() => {
    if (!currentAirport) return null
    const pos = getTowerPosition(currentAirport, towerHeight, customTowerPosition ?? undefined)
    return { latitude: pos.latitude, longitude: pos.longitude }
  }, [currentAirport, towerHeight, customTowerPosition])

  // Focus input when opened
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus()
    }
  }, [isOpen])

  useEffect(() => {
    if (isOpen) {
      pushModal()
      return () => popModal()
    }
  }, [isOpen, pushModal, popModal])

  // Keyboard shortcut to open search (Ctrl+K or Cmd+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        setIsOpen(true)
      }
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false)
        setQuery('')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen])

  const searchResults = useMemo((): SearchResult[] => {
    if (!query.trim()) return []

    const searchTerm = query.toLowerCase().trim()
    const results: SearchResult[] = []

    for (const pilot of allPilots) {
      const aircraftType = pilot.flight_plan?.aircraft_short || null
      const departure = pilot.flight_plan?.departure || null
      const arrival = pilot.flight_plan?.arrival || null

      const matchesCallsign = pilot.callsign.toLowerCase().includes(searchTerm)
      const matchesType = aircraftType?.toLowerCase().includes(searchTerm)
      const matchesDeparture = departure?.toLowerCase().includes(searchTerm)
      const matchesArrival = arrival?.toLowerCase().includes(searchTerm)

      if (matchesCallsign || matchesType || matchesDeparture || matchesArrival) {
        // Calculate distance from camera position
        const distance = cameraPosition
          ? calculateDistanceNM(cameraPosition.latitude, cameraPosition.longitude, pilot.latitude, pilot.longitude)
          : Infinity

        results.push({
          callsign: pilot.callsign,
          aircraftType,
          departure,
          arrival,
          altitude: pilot.altitude, // Keep in METERS
          groundspeed: pilot.groundspeed,
          latitude: pilot.latitude,
          longitude: pilot.longitude,
          distance,
          isLive: vnasAircraftStates.has(pilot.callsign),
        })
      }
    }

    // Sort by distance from camera (closest first)
    // If no airport selected, fall back to callsign match then alphabetical
    if (cameraPosition) {
      results.sort((a, b) => a.distance - b.distance)
    } else {
      results.sort((a, b) => {
        const aStartsWithQuery = a.callsign.toLowerCase().startsWith(searchTerm)
        const bStartsWithQuery = b.callsign.toLowerCase().startsWith(searchTerm)
        if (aStartsWithQuery && !bStartsWithQuery) return -1
        if (!aStartsWithQuery && bStartsWithQuery) return 1
        return a.callsign.localeCompare(b.callsign)
      })
    }

    // Limit results for performance (after sorting so we get the closest ones)
    return results.slice(0, 20)
  }, [query, allPilots, vnasAircraftStates, cameraPosition])

  const handleSelect = useCallback(
    (callsign: string) => {
      // Find the aircraft to check if it's within render range
      const aircraft = searchResults.find((r) => r.callsign === callsign)

      // If airport is selected and aircraft is within render range, use tower follow
      // Otherwise use orbit follow
      if (currentAirport && aircraft && aircraft.distance <= labelVisibilityDistance) {
        followAircraft(callsign)
      } else {
        followAircraftInOrbit(callsign)
      }

      setIsOpen(false)
      setQuery('')
    },
    [searchResults, currentAirport, labelVisibilityDistance, followAircraft, followAircraftInOrbit],
  )

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && searchResults.length > 0) {
      handleSelect(searchResults[0].callsign)
    }
  }

  const handleOpenSearch = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsOpen(true)
  }

  return (
    <>
      <button
        type="button"
        className="global-search-btn"
        onClick={handleOpenSearch}
        title="Search all VATSIM aircraft (Ctrl+K)"
      >
        <svg
          aria-hidden="true"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <circle cx="11" cy="11" r="8" />
          <path d="M21 21l-4.35-4.35" />
        </svg>
        <span className="search-btn-text">Search</span>
        <span className="search-shortcut">Ctrl+K</span>
      </button>

      {isOpen &&
        createPortal(
          // biome-ignore lint/a11y/noStaticElementInteractions: modal overlay backdrop
          <div className="global-search-overlay" role="presentation" onClick={() => setIsOpen(false)}>
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: stops click propagation to overlay */}
            <div className="global-search-modal" role="dialog" onClick={(e) => e.stopPropagation()}>
              <div className="search-header">
                <svg
                  aria-hidden="true"
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="M21 21l-4.35-4.35" />
                </svg>
                <input
                  ref={inputRef}
                  type="text"
                  className="global-search-input"
                  placeholder="Callsign, type or route"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleKeyDown}
                />
                <button type="button" className="close-search-btn" onClick={() => setIsOpen(false)} aria-label="Close">
                  <svg
                    aria-hidden="true"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <div className="search-results">
                {query.trim() === '' ? (
                  <div className="search-hint">Start typing to search all {allPilots.length} aircraft on VATSIM</div>
                ) : searchResults.length === 0 ? (
                  <div className="no-results">No aircraft match &quot;{query}&quot;</div>
                ) : (
                  searchResults.map((result) => (
                    <button
                      type="button"
                      key={result.callsign}
                      className={`search-result-item ${followingCallsign === result.callsign ? 'following' : ''}`}
                      onClick={() => handleSelect(result.callsign)}
                    >
                      <div className="result-main">
                        {result.isLive && (
                          <span className="live-indicator" title="vNAS real-time updates">
                            <svg aria-hidden="true" width="6" height="6" viewBox="0 0 6 6">
                              <circle cx="3" cy="3" r="3" fill="#0c7" />
                            </svg>
                          </span>
                        )}
                        <span className="result-callsign">{result.callsign}</span>
                        <span className="result-type">{result.aircraftType || '???'}</span>
                      </div>
                      <div className="result-details">
                        {(result.departure && result.departure !== 'null') ||
                        (result.arrival && result.arrival !== 'null') ? (
                          <span className="result-route">
                            {result.departure && result.departure !== 'null' ? result.departure : '????'} →{' '}
                            {result.arrival && result.arrival !== 'null' ? result.arrival : '????'}
                          </span>
                        ) : null}
                        <span className="result-info">
                          {cameraPosition && result.distance !== Infinity && <>{result.distance.toFixed(1)} nm • </>}
                          ALT{' '}
                          {Math.round(result.altitude / 0.3048 / 100)
                            .toString()
                            .padStart(3, '0')}{' '}
                          • {result.groundspeed} kts
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>

              <div className="search-footer">
                <div className="footer-left">
                  {isVatsimSource && vnasConnected && (
                    <span className="data-source-badge live" title="vNAS real-time updates, one a second">
                      <svg aria-hidden="true" width="6" height="6" viewBox="0 0 6 6">
                        <circle cx="3" cy="3" r="3" fill="currentColor" />
                      </svg>
                      1s updates
                    </span>
                  )}
                  {isVatsimSource && !vnasConnected && (
                    <span className="data-source-badge fallback" title="VATSIM updates, about every 15 seconds">
                      15s updates
                    </span>
                  )}
                </div>
                <div className="footer-right">
                  <span className="footer-hint">Enter to follow</span>
                  <span className="footer-hint">Esc to close</span>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

export default GlobalSearchPanel
