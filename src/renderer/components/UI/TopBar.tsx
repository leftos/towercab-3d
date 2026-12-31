import { useEffect, useRef, useState } from 'react'
import { useIsMobileLayout } from '../../hooks/useIsMobileLayout'
import { useAirportStore } from '../../stores/airportStore'
import { useGlobalSettingsStore } from '../../stores/globalSettingsStore'
import { useRealTrafficStore } from '../../stores/realTrafficStore'
import { useRemoteStatusStore } from '../../stores/remoteStatusStore'
import { useVatsimStore } from '../../stores/vatsimStore'
import { useViewportStore } from '../../stores/viewportStore'
import { useVnasStore } from '../../stores/vnasStore'
import { isRemoteMode } from '../../utils/remoteMode'
import { isTauri } from '../../utils/tauriApi'
import MobileToolsFlyout from './MobileToolsFlyout'
import RemoteClientsIndicator from './RemoteClientsIndicator'
import RemoteIndicator from './RemoteIndicator'
import RemoteStatusIndicator from './RemoteStatusIndicator'
import { VnasStatusPopover } from './VnasStatusPopover'
import './TopBar.css'

/**
 * Convert heading (0-360) to cardinal direction
 */
function getCardinalDirection(heading: number): string {
  const h = ((heading % 360) + 360) % 360
  if (h >= 337.5 || h < 22.5) return 'N'
  if (h >= 22.5 && h < 67.5) return 'NE'
  if (h >= 67.5 && h < 112.5) return 'E'
  if (h >= 112.5 && h < 157.5) return 'SE'
  if (h >= 157.5 && h < 202.5) return 'S'
  if (h >= 202.5 && h < 247.5) return 'SW'
  if (h >= 247.5 && h < 292.5) return 'W'
  return 'NW'
}

interface TopBarProps {
  onCommandClick?: () => void
  onHelpClick?: () => void
}

function TopBar({ onCommandClick, onHelpClick }: TopBarProps) {
  const currentAirport = useAirportStore((state) => state.currentAirport)
  const setAirportSelectorOpen = useAirportStore((state) => state.setAirportSelectorOpen)
  const heading = useViewportStore((state) => state.getActiveCameraState().heading)
  const isMobileLayout = useIsMobileLayout()

  // Data source selection
  const dataSource = useGlobalSettingsStore((state) => state.realtraffic.dataSource)

  // VATSIM state
  const vatsimIsConnected = useVatsimStore((state) => state.isConnected)
  const vatsimTotalPilots = useVatsimStore((state) => state.totalPilotsFromApi)

  // RealTraffic state
  const rtStatus = useRealTrafficStore((state) => state.status)
  const rtTotalAircraft = useRealTrafficStore((state) => state.totalAircraftFromApi)

  // vNAS state (provides 1Hz updates for VATSIM)
  const vnasState = useVnasStore((state) => state.status.state)
  const vnasAvailable = useVnasStore((state) => state.status.available)
  const vnasConnected = vnasState === 'connected'
  const vnasConnecting = [
    'authenticating',
    'connecting',
    'joiningSession',
    'waitingForSession',
    'subscribing',
  ].includes(vnasState)

  // Remote status (WebSocket connection health) - used for mobile layout in remote mode
  const remoteWsConnected = useRemoteStatusStore((state) => state.wsConnected)
  const remoteLastObservationTime = useRemoteStatusStore((state) => state.lastObservationTime)

  // Determine connection status and count based on data source
  // In remote mode, use WebSocket connection status instead of direct VATSIM/RT status
  // (remote browsers don't poll VATSIM directly - they receive data via WebSocket relay)
  const isConnected = isRemoteMode()
    ? remoteWsConnected && remoteLastObservationTime > 0
    : dataSource === 'realtraffic'
      ? rtStatus === 'connected'
      : vatsimIsConnected
  const trafficCount = dataSource === 'realtraffic' ? rtTotalAircraft : vatsimTotalPilots
  const countLabel = dataSource === 'realtraffic' ? 'aircraft' : 'pilots online'
  const sourceLabel = dataSource === 'realtraffic' ? 'RealTraffic' : 'VATSIM'

  const [zuluTime, setZuluTime] = useState('')
  const [showVnasPopover, setShowVnasPopover] = useState(false)
  const vnasToggleRef = useRef<HTMLButtonElement>(null)

  // Update Zulu time every second
  useEffect(() => {
    const updateTime = () => {
      const now = new Date()
      const hours = now.getUTCHours().toString().padStart(2, '0')
      const minutes = now.getUTCMinutes().toString().padStart(2, '0')
      const seconds = now.getUTCSeconds().toString().padStart(2, '0')
      setZuluTime(`${hours}:${minutes}:${seconds}Z`)
    }

    updateTime()
    const interval = setInterval(updateTime, 1000)

    return () => clearInterval(interval)
  }, [])

  const handleAirportClick = () => {
    setAirportSelectorOpen(true)
  }

  return (
    <div className="top-bar">
      <div className="top-bar-left">
        <span className="compass-direction">{getCardinalDirection(heading)}</span>
        <button type="button" className="airport-button" onClick={handleAirportClick}>
          {currentAirport ? (
            <>
              <span className="airport-icao">{currentAirport.icao}</span>
              <span className="airport-name">{currentAirport.name}</span>
            </>
          ) : (
            <span className="airport-placeholder">Select airport</span>
          )}
        </button>
      </div>

      <div className="top-bar-center">
        <span className="zulu-time">{zuluTime}</span>
      </div>

      <div className="top-bar-right">
        {onHelpClick && (
          <button type="button" className="help-button" onClick={onHelpClick} title="Keyboard shortcuts (?)">
            ?
          </button>
        )}
        {/* Remote clients indicator - always shown on desktop when clients connected */}
        <RemoteClientsIndicator />
        {/* Status info and remote indicator - hidden on mobile (shown in flyout) and remote mode */}
        {!isMobileLayout && !isRemoteMode() && (
          <>
            <div className="status-info">
              <span className="aircraft-count">
                {trafficCount} {countLabel}
              </span>
              <span className={`connection-status ${isConnected ? 'connected' : 'disconnected'}`}>{sourceLabel}</span>
              {/* vNAS indicator - shown when VATSIM is selected and vNAS is available (Tauri only) */}
              {dataSource === 'vatsim' && vnasAvailable && isTauri() && (
                <div className="vnas-indicator-wrapper">
                  <button
                    type="button"
                    ref={vnasToggleRef}
                    className={`vnas-indicator ${vnasConnected ? 'connected' : vnasConnecting ? 'connecting' : 'disconnected'}`}
                    onClick={() => setShowVnasPopover(!showVnasPopover)}
                    title={
                      vnasConnected
                        ? 'vNAS real-time updates are on. Click for details'
                        : vnasConnecting
                          ? 'vNAS real-time updates have not started yet. Click for details'
                          : 'vNAS real-time updates are off. Click to connect'
                    }
                  >
                    vNAS
                  </button>
                  {showVnasPopover && (
                    <VnasStatusPopover onClose={() => setShowVnasPopover(false)} toggleRef={vnasToggleRef} />
                  )}
                </div>
              )}
            </div>
            <RemoteIndicator />
          </>
        )}
        {/* Remote status indicator and vNAS badge - shown for remote clients */}
        {!isMobileLayout && isRemoteMode() && (
          <>
            {dataSource === 'vatsim' && (vnasConnected || vnasConnecting) && (
              <span
                className={`vnas-indicator ${vnasConnected ? 'connected' : 'connecting'}`}
                title={vnasConnected ? 'vNAS real-time updates are on' : 'vNAS real-time updates have not started yet'}
              >
                vNAS
              </span>
            )}
            <RemoteStatusIndicator />
          </>
        )}
        {/* Mobile tools flyout - includes connectivity status on mobile */}
        {isMobileLayout && onCommandClick && (
          <MobileToolsFlyout
            onCommandClick={onCommandClick}
            dataSourceLabel={sourceLabel}
            isDataConnected={isConnected}
            trafficCount={trafficCount}
            trafficLabel={countLabel}
          />
        )}
      </div>
    </div>
  )
}

export default TopBar
