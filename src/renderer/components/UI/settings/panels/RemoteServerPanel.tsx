import { useEffect, useState } from 'react'
import { ActionButton } from '@/components/UI/settings/ActionButton'
import { runPanelAction, trackPanelLoad, trySave } from '@/components/UI/settings/panels/panelAction'
import { syncTray, toggleServer } from '@/components/UI/settings/remoteServer'
import { draftFor } from '@/components/UI/settings/SettingControls'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { httpServerApi, isTauri, type ServerStatus } from '@/utils/tauriApi'
import '@/components/UI/settings/SettingsDrawer.css'

const MIN_PORT = 1024
const MAX_PORT = 65535
const PORT_ID = 'setting-connections.server.port'

/** Whether a text is a port the server can use */
export function isPort(text: string): boolean {
  const port = Number(text)
  return Number.isInteger(port) && port >= MIN_PORT && port <= MAX_PORT
}

interface PortProps {
  /** The saved port */
  port: number
  /** The text in the port field, not saved yet */
  portDraft: string
  onPortDraft: (draft: string) => void
  onSavePort: (port: number) => void
}

export interface RemoteServerPanelViewProps extends PortProps {
  /** Null until it was read */
  status: ServerStatus | null
  /** Whether the server is starting or stopping */
  busy: boolean
  /** Why the last action failed, or null */
  error: string | null
  onToggle: () => void
  onCopy: (url: string) => void
}

function buttonText(running: boolean, busy: boolean): string {
  if (busy) return running ? 'Stopping...' : 'Starting...'
  return running ? 'Stop Server' : 'Start Server'
}

function ServerUrls({ status, onCopy }: { status: ServerStatus; onCopy: (url: string) => void }) {
  const urls = status.localUrl ? [status.localUrl, ...status.lanUrls] : status.lanUrls
  return (
    <div className="drawer-row">
      <span className="drawer-label">Server URLs</span>
      <div className="drawer-control drawer-stack">
        {urls.map((url) => (
          <div key={url} className="drawer-url">
            <code>{url}</code>
            <button type="button" className="drawer-button" aria-label={`Copy ${url}`} onClick={() => onCopy(url)}>
              Copy
            </button>
            {url === status.lanUrls[0] && <span className="drawer-hint">(Use for other devices)</span>}
          </div>
        ))}
      </div>
      <p className="drawer-hint">Open one of these URLs in Safari on your iPad to access TowerCab 3D remotely.</p>
    </div>
  )
}

function PortRow({ port, portDraft, onPortDraft, onSavePort, running }: PortProps & { running: boolean }) {
  const changed = portDraft !== String(port)
  return (
    <div className={running ? 'drawer-row blocked' : 'drawer-row'}>
      <label className="drawer-label" htmlFor={PORT_ID}>
        Server Port
      </label>
      <div className="drawer-control">
        {/* The browser itself says what is wrong with a port out of range */}
        <form
          className="drawer-text"
          onSubmit={(event) => {
            event.preventDefault()
            if (changed && !running && isPort(portDraft)) onSavePort(Number(portDraft))
          }}
        >
          <input
            id={PORT_ID}
            type="number"
            required
            min={MIN_PORT}
            max={MAX_PORT}
            aria-describedby={`${PORT_ID}-hint`}
            disabled={running}
            value={portDraft}
            onChange={(event) => onPortDraft(event.target.value)}
          />
          <button type="submit" aria-label="Save Server Port" aria-disabled={changed && !running ? undefined : true}>
            Save
          </button>
        </form>
      </div>
      <p id={`${PORT_ID}-hint`} className="drawer-hint">
        {`Port for the HTTP server, ${MIN_PORT} to ${MAX_PORT} (default: 8765).`}
      </p>
      {running && (
        <div className="drawer-foot">
          <span>Stop the server to change its port</span>
        </div>
      )}
    </div>
  )
}

export function RemoteServerPanelView(props: RemoteServerPanelViewProps) {
  const { status, busy, error, onToggle, onCopy, ...port } = props
  const running = status?.running ?? false
  return (
    <>
      <div className="drawer-row">
        <span className="drawer-label">Remote Server</span>
        <p className="drawer-hint">
          Enable the HTTP server to access TowerCab 3D from other devices (iPad, phone, etc.) on your local network.
        </p>
        <div className="drawer-control">
          <ActionButton unavailable={busy} onClick={onToggle}>
            {buttonText(running, busy)}
          </ActionButton>
        </div>
        <p className="drawer-status drawer-error" role="status">
          {error && `Error: ${error}`}
        </p>
      </div>
      {status && running && <ServerUrls status={status} onCopy={onCopy} />}
      <PortRow {...port} running={running} />
    </>
  )
}

function copyUrl(url: string): void {
  navigator.clipboard.writeText(url).catch((error: unknown) => console.error('[Settings] Could not copy:', error))
}

/** Starts and stops the server for remote browsers, lists its addresses and sets its port */
export function RemoteServerPanel() {
  const port = useGlobalSettingsStore((state) => state.server.port)
  const [status, setStatus] = useState<ServerStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [typed, setTyped] = useState({ text: String(port), of: String(port) })
  const draft = draftFor(typed, String(port))
  if (draft !== typed) setTyped(draft)

  useEffect(() => {
    if (!isTauri()) return
    void trackPanelLoad('RemoteServerPanel', httpServerApi.getStatus().then(setStatus))
    // A server that started with the app has not been given the tray setting yet
    void syncTray()
  }, [])

  const onToggle = async () => {
    setBusy(true)
    await runPanelAction(setError, () => toggleServer(status, setStatus))
    setBusy(false)
  }
  const savePort = (next: number) =>
    trySave('the port', () => useGlobalSettingsStore.getState().updateServer({ port: next }))

  return (
    <RemoteServerPanelView
      status={status}
      busy={busy}
      error={error}
      port={port}
      portDraft={draft.text}
      onPortDraft={(text) => setTyped({ text, of: String(port) })}
      onSavePort={(next) => void runPanelAction(setError, () => savePort(next))}
      onToggle={() => void onToggle()}
      onCopy={copyUrl}
    />
  )
}
