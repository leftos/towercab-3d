import { useEffect, useState } from 'react'
import { ActionButton } from '@/components/UI/settings/ActionButton'
import {
  dueAfterSave,
  dueToSave,
  type SaveField,
  savedField,
  settledField,
  trackPanelLoad,
  trySave,
  typedField,
} from '@/components/UI/settings/panels/panelAction'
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
  /** The port whose last save failed, which can be saved again unchanged until a save succeeds */
  failedPort: string | null
  /** Why the port could not be saved, or null */
  portError: string | null
  onPortDraft: (draft: string) => void
  onSavePort: (port: number) => void
}

/** How copying an address ended */
export interface CopyResult {
  url: string
  /** Whether the address is on the clipboard */
  copied: boolean
}

export interface RemoteServerPanelViewProps extends PortProps {
  /** Null until it was read */
  status: ServerStatus | null
  /** Whether the server is starting or stopping */
  busy: boolean
  /** What to say about the last start or stop when it or its save failed, or null */
  error: string | null
  /** How the last copy ended, or null before one did */
  copy: CopyResult | null
  onToggle: () => void
  onCopy: (url: string) => void
}

function buttonText(running: boolean, busy: boolean): string {
  if (busy) return running ? 'Stopping...' : 'Starting...'
  return running ? 'Stop server' : 'Start server'
}

function copyText({ url, copied }: CopyResult): string {
  return copied ? `Copied ${url}` : 'Could not copy the address. Select it and copy it by hand.'
}

type ServerUrlsProps = Pick<RemoteServerPanelViewProps, 'copy' | 'onCopy'> & { status: ServerStatus }

function ServerUrls({ status, copy, onCopy }: ServerUrlsProps) {
  const urls = status.localUrl ? [status.localUrl, ...status.lanUrls] : status.lanUrls
  return (
    <div className="drawer-row">
      <span className="drawer-label">Server addresses</span>
      <div className="drawer-control drawer-stack">
        {urls.map((url) => (
          <div key={url} className="drawer-url">
            <code>{url}</code>
            <button type="button" className="drawer-button" aria-label={`Copy ${url}`} onClick={() => onCopy(url)}>
              Copy
            </button>
            {url === status.lanUrls[0] && <span className="drawer-hint">for other devices</span>}
          </div>
        ))}
      </div>
      <p className={copy && !copy.copied ? 'drawer-status drawer-error' : 'drawer-status'} role="status">
        {copy && copyText(copy)}
      </p>
      <p className="drawer-hint">
        On the other device, open the address marked “for other devices” in its browser. The localhost address works
        only on the host PC.
      </p>
    </div>
  )
}

function PortRow({
  port,
  portDraft,
  failedPort,
  portError,
  onPortDraft,
  onSavePort,
  running,
}: PortProps & { running: boolean }) {
  const changed = dueToSave(portDraft, String(port), failedPort)
  return (
    <div className={running ? 'drawer-row blocked' : 'drawer-row'}>
      <label className="drawer-label" htmlFor={PORT_ID}>
        Server port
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
          <button type="submit" aria-label="Save server port" aria-disabled={changed && !running ? undefined : true}>
            Save
          </button>
        </form>
      </div>
      <p id={`${PORT_ID}-hint`} className="drawer-hint">
        {`A number from ${MIN_PORT} to ${MAX_PORT} (default: 8765).`}
      </p>
      {running && (
        <div className="drawer-foot">
          <span>Stop the server to change its port</span>
        </div>
      )}
      <p className="drawer-status drawer-error" role="status">
        {portError}
      </p>
    </div>
  )
}

export function RemoteServerPanelView(props: RemoteServerPanelViewProps) {
  const { status, busy, error, copy, onToggle, onCopy, ...port } = props
  const running = status?.running ?? false
  const canStart = running || isPort(port.portDraft)
  return (
    <>
      <div className="drawer-row">
        <span className="drawer-label">Remote server</span>
        <p className="drawer-hint">
          Lets an iPad, a phone or another computer on your local network open TowerCab 3D in its browser.
        </p>
        <div className="drawer-control">
          <ActionButton
            unavailable={busy || !canStart}
            title={canStart ? undefined : `Enter a port from ${MIN_PORT} to ${MAX_PORT} first`}
            onClick={onToggle}
          >
            {buttonText(running, busy)}
          </ActionButton>
        </div>
        <p className="drawer-status drawer-error" role="status">
          {error}
        </p>
      </div>
      {status && running && <ServerUrls status={status} copy={copy} onCopy={onCopy} />}
      <PortRow {...port} running={running} />
    </>
  )
}

/** Copies an address and tells how it ended; a browser without a secure page has no clipboard at all */
export async function copyUrl(url: string): Promise<CopyResult> {
  try {
    await navigator.clipboard.writeText(url)
    return { url, copied: true }
  } catch (error) {
    console.error('[Settings] Could not copy:', error)
    return { url, copied: false }
  }
}

/** The saved port, the text in the port field, and the port whose last save failed */
export interface ServerDraft {
  /** The saved port */
  port: number
  /** The text in the port field */
  portDraft: string
  /** The port whose last save failed, or null */
  failedPort: string | null
}

/** Why a server action failed and which row shows it, and the port still due afterwards */
export interface ServerToggleResult {
  /** Whether the port was saved, or its save failed, on the way; a start on the saved port and a stop leave it alone */
  portTried: boolean
  /** Shown in the port's row when the port could not be saved, or null */
  portError: string | null
  /** Shown in the server's row when the server could not start or stop, or that could not be saved, or null */
  serverError: string | null
  /** The port whose last save failed afterwards, which can be saved again, or null */
  failedPort: string | null
}

/** Saves the port the server starts on; a failed save stays due until a save succeeds */
export async function savePortDraft(port: number): Promise<string | null> {
  return trySave('the port', () => useGlobalSettingsStore.getState().updateServer({ port }))
}

/**
 * Starts or stops the server from the port field. A start saves the port first when it changed or its last save
 * failed, and starts the server only once the port is saved; a stop does not look at the port.
 *
 * @param form - The saved port, the draft in the port field, and the port whose last save failed
 * @param status - The server's last known status
 * @param setStatus - Takes the new status once the server has changed
 * @returns Why it failed and which row shows it, and the port still due afterwards
 */
export async function toggleServerWithDraft(
  form: ServerDraft,
  status: ServerStatus | null,
  setStatus: (status: ServerStatus) => void,
): Promise<ServerToggleResult> {
  if (status?.running) {
    const serverError = await toggleServer(status, setStatus)
    return { portTried: false, portError: null, serverError, failedPort: form.failedPort }
  }
  if (!isPort(form.portDraft)) {
    return { portTried: false, portError: null, serverError: null, failedPort: form.failedPort }
  }
  if (dueToSave(form.portDraft, String(form.port), form.failedPort)) {
    const next = Number(form.portDraft)
    const problem = await savePortDraft(next)
    if (problem) {
      return { portTried: true, portError: problem, serverError: null, failedPort: dueAfterSave(String(next), problem) }
    }
    const serverError = await toggleServer(status, setStatus)
    return { portTried: true, portError: null, serverError, failedPort: null }
  }
  const serverError = await toggleServer(status, setStatus)
  return { portTried: false, portError: null, serverError, failedPort: form.failedPort }
}

/**
 * The port field once a start or stop is over: its error, and the port still due when its save failed. One that saved
 * no port changes nothing, so a failure of the field's own Save that arrived meanwhile stays.
 */
export function fieldAfterToggle(field: SaveField, result: ServerToggleResult): SaveField {
  if (!result.portTried) return field
  return { text: field.text, of: field.of, error: result.portError, failed: result.failedPort }
}

/** Starts and stops the server for remote browsers, lists its addresses and sets its port */
export function RemoteServerPanel() {
  const port = useGlobalSettingsStore((state) => state.server.port)
  const [status, setStatus] = useState<ServerStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copy, setCopy] = useState<CopyResult | null>(null)
  const [field, setField] = useState<SaveField>(() => savedField(String(port)))
  const draft = draftFor(field, String(port))
  if (draft.text !== field.text || draft.of !== field.of) setField({ ...field, text: draft.text, of: draft.of })

  useEffect(() => {
    if (!isTauri()) return
    void trackPanelLoad('RemoteServerPanel', httpServerApi.getStatus().then(setStatus))
    // A server that started with the app has not been given the tray setting yet
    void syncTray()
  }, [])

  const onToggle = async () => {
    if (!status?.running && !isPort(draft.text)) return
    setBusy(true)
    setError(null)
    setCopy(null)
    setField((current) => ({ ...current, error: null }))
    const result = await toggleServerWithDraft(
      { port, portDraft: draft.text, failedPort: field.failed },
      status,
      setStatus,
    )
    setField((current) => fieldAfterToggle(current, result))
    if (result.serverError) setError(result.serverError)
    setBusy(false)
  }
  const onCopy = async (url: string) => {
    // Emptied first, so that copying the same address again is announced again
    setCopy(null)
    setCopy(await copyUrl(url))
  }
  const savePort = async (next: number) => {
    setField((current) => ({ ...current, error: null }))
    const problem = await savePortDraft(next)
    setField((current) => settledField(current, String(next), problem))
  }

  return (
    <RemoteServerPanelView
      status={status}
      busy={busy}
      error={error}
      copy={copy}
      port={port}
      portDraft={draft.text}
      failedPort={field.failed}
      portError={field.error}
      onPortDraft={(text) => setField((current) => typedField(current, text, String(port)))}
      onSavePort={(next) => void savePort(next)}
      onToggle={() => void onToggle()}
      onCopy={(url) => void onCopy(url)}
    />
  )
}
