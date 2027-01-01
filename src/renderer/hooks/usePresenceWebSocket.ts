/**
 * Presence WebSocket
 *
 * Connects to the server's presence WebSocket when running in remote mode.
 * This allows the desktop app to track how many remote clients are connected,
 * and the browser to follow changes to official scenery and to the airport data the devices share.
 */

import { useEffect } from 'react'
import { followAirportNotice, readSharedAirports } from '@/services/sharedAirportNews'
import { catchUpWithScenery, followNotice } from '../services/sceneryChanges'
import { isRemoteMode } from '../utils/remoteMode'

/** How long after a close the browser tries to connect again */
const RECONNECT_DELAY_MS = 5000

/**
 * Opens the presence WebSocket and follows changes to official scenery and to shared airport data.
 * Compares with the host on every open, replaces the socket when the page becomes visible,
 * and returns a stop that closes the socket without scheduling another connect.
 * In the desktop app it opens nothing.
 */
export function openPresence(): () => void {
  if (!isRemoteMode()) {
    console.log('[Presence] Not in remote mode, skipping WebSocket connection')
    return () => {}
  }

  console.log('[Presence] Remote mode detected, connecting to presence WebSocket...')

  let stopped = false
  let socket: WebSocket | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null

  const clearReconnect = () => {
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
  }

  const scheduleReconnect = () => {
    if (stopped) return
    reconnectTimer = setTimeout(connect, RECONNECT_DELAY_MS)
  }

  const detach = (old: WebSocket) => {
    old.onopen = null
    old.onmessage = null
    old.onclose = null
    old.onerror = null
  }

  const connect = () => {
    if (stopped) return
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const wsUrl = `${protocol}//${window.location.host}/api/presence`
    console.log('[Presence] Connecting to:', wsUrl)

    let ws: WebSocket
    try {
      ws = new WebSocket(wsUrl)
    } catch (error) {
      console.error('[Presence] Failed to connect:', error)
      scheduleReconnect()
      return
    }
    socket = ws

    ws.onopen = () => {
      console.log('[Presence] Connected to server successfully')
      void catchUpWithScenery()
      void readSharedAirports()
    }

    ws.onmessage = (event) => {
      followNotice(event.data)
      followAirportNotice(event.data)
    }

    ws.onclose = (event) => {
      console.log('[Presence] Disconnected from server, code:', event.code, 'reason:', event.reason)
      if (socket === ws) socket = null
      scheduleReconnect()
    }

    ws.onerror = (error) => {
      console.error('[Presence] WebSocket error:', error)
    }
  }

  const onVisibilityChange = () => {
    if (document.visibilityState !== 'visible') return
    clearReconnect()
    if (socket) {
      const old = socket
      socket = null
      detach(old)
      old.close()
    }
    connect()
  }

  document.addEventListener('visibilitychange', onVisibilityChange)
  connect()

  return () => {
    stopped = true
    document.removeEventListener('visibilitychange', onVisibilityChange)
    clearReconnect()
    if (socket) {
      const old = socket
      socket = null
      detach(old)
      old.close()
    }
  }
}

/**
 * Connect to the presence WebSocket to register this client with the server.
 * Only active in remote mode (browser accessing the desktop app's server).
 */
export function usePresenceWebSocket() {
  useEffect(() => openPresence(), [])
}
