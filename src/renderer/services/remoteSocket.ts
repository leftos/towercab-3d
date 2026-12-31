/**
 * The life of a remote page's aircraft socket: it opens the socket, opens a new one after a close, and replaces one
 * that has gone silent, since a device that slept or lost its network may never see its socket close.
 */

/** How long after a close the page connects again */
const RECONNECT_DELAY_MS = 3_000

/** How long the page hears nothing before it takes its socket for lost; the host sends a heartbeat every 10 s */
const SILENCE_LIMIT_MS = 30_000

/** How often the page checks for that silence by itself */
const SILENCE_CHECK_MS = 10_000

export interface RemoteSocketHandlers {
  /** The socket opened, or it closed or was given up. */
  onConnectedChange: (connected: boolean) => void
  /** A message of the host, parsed; heartbeats are left out. */
  onMessage: (message: unknown) => void
}

export interface RemoteSocket {
  /** Sends `request` as JSON and returns true, or returns false when the socket is not open. */
  send: (request: object) => boolean
  /** Closes the socket for good. */
  stop: () => void
}

/**
 * Keeps one WebSocket open to `url` until it is stopped.
 *
 * The socket is replaced when nothing was heard for 30 s, which is checked every 10 s, when the page becomes visible
 * and when the browser comes online. A host that has never sent a heartbeat may just be quiet, so its socket is kept.
 *
 * @param url - The WebSocket address of the host
 * @param handlers - What to call as the connection changes and messages come
 * @returns The means to send over the current socket and to stop
 */
export function openRemoteSocket(url: string, handlers: RemoteSocketHandlers): RemoteSocket {
  let socket: WebSocket | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let lastHeardAt = 0
  let hostSendsHeartbeats = false

  const receive = (data: string) => {
    lastHeardAt = Date.now()
    try {
      const message = JSON.parse(data)
      if (message.type === 'heartbeat') hostSendsHeartbeats = true
      else handlers.onMessage(message)
    } catch (error) {
      console.error('[RemoteObservations] Failed to handle message:', error)
    }
  }

  const connect = () => {
    reconnectTimer = null
    console.log('[RemoteObservations] Connecting to:', url)
    const ws = new WebSocket(url)
    socket = ws
    lastHeardAt = Date.now()

    ws.onopen = () => {
      console.log('[RemoteObservations] WebSocket connected')
      lastHeardAt = Date.now()
      handlers.onConnectedChange(true)
    }
    ws.onmessage = (event) => receive(event.data)
    ws.onclose = (event) => {
      console.log('[RemoteObservations] WebSocket closed:', event.code, event.reason)
      socket = null
      handlers.onConnectedChange(false)
      reconnectTimer = setTimeout(connect, RECONNECT_DELAY_MS)
    }
    ws.onerror = (error) => {
      console.error('[RemoteObservations] WebSocket error:', error)
    }
  }

  /** Drops the current socket, whose late events then reach nobody, and a reconnect that waits. */
  const giveUp = () => {
    if (reconnectTimer !== null) clearTimeout(reconnectTimer)
    reconnectTimer = null
    if (!socket) return
    detach(socket)
    socket.close()
    socket = null
    handlers.onConnectedChange(false)
  }

  const replaceIfSilent = () => {
    // A clock set back counts as silence too, or it would hide a lost socket until it caught up
    const silent = Math.abs(Date.now() - lastHeardAt) >= SILENCE_LIMIT_MS
    if (!hostSendsHeartbeats || !silent) return
    console.log('[RemoteObservations] Nothing heard from the host, replacing the WebSocket')
    giveUp()
    connect()
  }

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible') replaceIfSilent()
  }

  const silenceCheck = setInterval(() => {
    // Without a socket a reconnect is already waiting
    if (socket) replaceIfSilent()
  }, SILENCE_CHECK_MS)
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('online', replaceIfSilent)
  connect()

  return {
    send: (request) => {
      if (socket?.readyState !== WebSocket.OPEN) return false
      socket.send(JSON.stringify(request))
      return true
    },
    stop: () => {
      clearInterval(silenceCheck)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('online', replaceIfSilent)
      giveUp()
    },
  }
}

function detach(socket: WebSocket): void {
  socket.onopen = null
  socket.onmessage = null
  socket.onclose = null
  socket.onerror = null
}
