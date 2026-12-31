/**
 * vNAS Status Popover
 *
 * A small popover that appears when clicking the vNAS indicator in the TopBar.
 * Allows users to quickly:
 * - See connection status
 * - Change environment
 * - Connect or disconnect, entering a CID when YAAT Local sign-in asks for one
 * - See errors if any
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useVnasStore } from '../../stores/vnasStore'
import type { VnasEnvironment } from '../../types/vnas'
import {
  getVnasErrorLine,
  getVnasFacilityChip,
  getVnasSessionEndNote,
  getVnasStateLabel,
} from '../../utils/vnasStatusText'
import { VnasEnvironmentSelect } from './VnasEnvironmentSelect'
import { YaatLocalCidPrompt } from './YaatLocalCidPrompt'
import './VnasStatusPopover.css'

interface VnasStatusPopoverProps {
  onClose: () => void
  /** Ref to the toggle button - clicks on it are excluded from click-outside detection */
  toggleRef?: React.RefObject<HTMLButtonElement | null>
}

export function VnasStatusPopover({ onClose, toggleRef }: VnasStatusPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null)

  // vNAS store state
  const vnasStatus = useVnasStore((state) => state.status)
  const vnasTryConnect = useVnasStore((state) => state.tryConnectWithStoredTokens)
  const vnasStartAuth = useVnasStore((state) => state.startAuth)
  const vnasHandleOAuthCallback = useVnasStore((state) => state.handleOAuthCallback)
  const vnasDisconnect = useVnasStore((state) => state.disconnect)
  const yaatLocalCidRequired = useVnasStore((state) => state.yaatLocalCidRequired)
  const roomAirportNotice = useVnasStore((state) => state.roomAirportNotice)

  // Local state
  const [selectedEnv, setSelectedEnv] = useState<VnasEnvironment>(vnasStatus.environment)
  const [isAuthenticating, setIsAuthenticating] = useState(false)
  const [callbackUrl, setCallbackUrl] = useState('')

  // Close on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node
      // Ignore clicks on the popover itself
      if (popoverRef.current?.contains(target)) {
        return
      }
      // Ignore clicks on the toggle button (let the button handle its own toggle)
      if (toggleRef?.current?.contains(target)) {
        return
      }
      onClose()
    }

    // Add listener after a small delay to prevent immediate close
    const timer = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside)
    }, 100)

    return () => {
      clearTimeout(timer)
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [onClose, toggleRef])

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  // Auto-close when OAuth completes and vNAS no longer needs user interaction
  // (deep link callback received and connection reaches subscribing/waitingForSession/connected)
  useEffect(() => {
    if (isAuthenticating && ['subscribing', 'waitingForSession', 'connected'].includes(vnasStatus.state)) {
      setIsAuthenticating(false)
      onClose()
    }
  }, [vnasStatus.state, isAuthenticating, onClose])

  const facilityChip = getVnasFacilityChip(vnasStatus)
  const sessionEndNote = getVnasSessionEndNote(vnasStatus)
  const errorLine = getVnasErrorLine(vnasStatus)

  const getStateColor = useCallback(() => {
    switch (vnasStatus.state) {
      case 'connected':
        return '#81c784'
      case 'authenticating':
      case 'connecting':
      case 'joiningSession':
      case 'waitingForSession':
      case 'subscribing':
        return '#ffb74d'
      case 'unavailable':
        return '#888'
      default:
        return '#ef5350'
    }
  }, [vnasStatus.state])

  const handleStartAuth = useCallback(async () => {
    try {
      // First try to connect using stored tokens (avoids OAuth if possible)
      const connected = await vnasTryConnect(selectedEnv)
      if (connected) {
        // YAAT Local reports true even when sign-in failed; stay open to show its error or CID prompt
        if (!useVnasStore.getState().status.error) {
          console.log('[vNAS] Connected without OAuth')
          onClose()
        }
        return
      }

      // No valid tokens, start OAuth flow
      setIsAuthenticating(true)
      setCallbackUrl('')
      const authUrl = await vnasStartAuth(selectedEnv)

      // Open auth URL in system browser using Tauri shell plugin
      const { open } = await import('@tauri-apps/plugin-shell')
      await open(authUrl)
    } catch (error) {
      console.error('vNAS auth failed:', error)
      setIsAuthenticating(false)
    }
  }, [selectedEnv, vnasTryConnect, vnasStartAuth, onClose])

  const handleManualCallback = useCallback(async () => {
    if (!callbackUrl.trim()) return
    try {
      await vnasHandleOAuthCallback(callbackUrl.trim())
      setCallbackUrl('')
      setIsAuthenticating(false)
      onClose()
    } catch (error) {
      console.error('vNAS manual callback failed:', error)
    }
  }, [callbackUrl, vnasHandleOAuthCallback, onClose])

  const handleCancelAuth = useCallback(() => {
    setIsAuthenticating(false)
    setCallbackUrl('')
    vnasDisconnect()
  }, [vnasDisconnect])

  const handleDisconnect = useCallback(async () => {
    try {
      await vnasDisconnect()
    } catch (error) {
      console.error('vNAS disconnect failed:', error)
    }
  }, [vnasDisconnect])

  const isConnecting = ['authenticating', 'connecting', 'joiningSession', 'waitingForSession', 'subscribing'].includes(
    vnasStatus.state,
  )

  return (
    <div className="vnas-popover" ref={popoverRef}>
      <div className="vnas-popover-header">
        <span>vNAS real-time updates</span>
        <button type="button" className="vnas-popover-close" onClick={onClose} aria-label="Close">
          ×
        </button>
      </div>

      <div className="vnas-popover-content">
        {/* Status indicator */}
        <div className="vnas-popover-status">
          <span className="vnas-popover-status-dot" style={{ backgroundColor: getStateColor() }} />
          <span className="vnas-popover-status-text" style={{ color: getStateColor() }}>
            {getVnasStateLabel(vnasStatus)}
          </span>
          {facilityChip && <span className="vnas-popover-facility">{facilityChip}</span>}
        </div>

        {/* Why the last session ended, while waiting for the next one */}
        {sessionEndNote && <div className="vnas-popover-note">{sessionEndNote}</div>}

        {/* The joined room's airport has no tower view */}
        {roomAirportNotice && vnasStatus.sessionKind === 'room' && (
          <div className="vnas-popover-notice">{roomAirportNotice}</div>
        )}

        {/* Error message */}
        {errorLine && <div className="vnas-popover-error">{errorLine}</div>}

        {/* Environment selector - only when disconnected */}
        {vnasStatus.state === 'disconnected' && !isAuthenticating && (
          <div className="vnas-popover-env">
            <span>Environment</span>
            <VnasEnvironmentSelect value={selectedEnv} onChange={setSelectedEnv} ariaLabel="vNAS environment" />
          </div>
        )}

        {/* CID prompt - when YAAT Local sign-in has no CID to use */}
        {vnasStatus.state === 'disconnected' &&
          !isAuthenticating &&
          selectedEnv === 'yaatlocal' &&
          yaatLocalCidRequired && <YaatLocalCidPrompt onSignedIn={onClose} />}

        {/* Manual callback input - only during authentication */}
        {isAuthenticating && (
          <div className="vnas-popover-callback">
            <p>
              Finish the sign-in in your browser. If the app does not connect by itself, paste the tc3d:// link here:
            </p>
            <input
              type="text"
              placeholder="tc3d://oauth/callback?code=..."
              value={callbackUrl}
              onChange={(e) => setCallbackUrl(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleManualCallback()}
            />
          </div>
        )}

        {/* Action buttons */}
        <div className="vnas-popover-actions">
          {vnasStatus.state === 'disconnected' && !isAuthenticating && (
            <button type="button" className="vnas-popover-btn primary" onClick={handleStartAuth}>
              Connect
            </button>
          )}

          {isAuthenticating && (
            <>
              <button
                type="button"
                className="vnas-popover-btn primary"
                onClick={handleManualCallback}
                disabled={!callbackUrl.trim()}
              >
                Sign in
              </button>
              <button type="button" className="vnas-popover-btn" onClick={handleCancelAuth}>
                Cancel
              </button>
            </>
          )}

          {(isConnecting || vnasStatus.state === 'connected') && !isAuthenticating && (
            <button type="button" className="vnas-popover-btn danger" onClick={handleDisconnect}>
              Disconnect
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
