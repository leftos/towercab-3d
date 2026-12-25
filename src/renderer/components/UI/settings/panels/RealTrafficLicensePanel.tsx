import { useState } from 'react'
import { ExternalLink } from '@/components/UI/settings/ExternalLink'
import { runPanelAction } from '@/components/UI/settings/panels/panelAction'
import { SecretInput } from '@/components/UI/settings/SecretInput'
import { draftFor } from '@/components/UI/settings/SettingControls'
import { connectRealTraffic } from '@/components/UI/settings/trafficSource'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useRealTrafficStore } from '@/stores/realTrafficStore'
import type { RTConnectionStatus } from '@/types/realtraffic'
import '@/components/UI/settings/SettingsDrawer.css'

const FIELD_ID = 'setting-connections.realtraffic.license'

const BUTTON_TEXT: Record<RTConnectionStatus, string> = {
  disconnected: 'Connect',
  connecting: 'Connecting...',
  connected: 'Disconnect',
  error: 'Connect',
}

interface ConnectionState {
  status: RTConnectionStatus
  isPro: boolean
  /** Why the last sign-in failed, or null */
  connectionError: string | null
}

export interface RealTrafficLicensePanelViewProps extends ConnectionState {
  /** Whether another traffic source is chosen */
  blocked: boolean
  /** Why the key could not be saved, or null */
  saveError: string | null
  hasStoredKey: boolean
  /** The key in the field, not saved yet */
  draft: string
  onDraft: (draft: string) => void
  onConnect: () => void
  onDisconnect: () => void
}

/** How the connection stands, or where to get a license while there is none */
function ConnectionLine({ status, isPro, connectionError }: ConnectionState) {
  if (status === 'connected') {
    return (
      <span className="drawer-ok">
        {`Connected${isPro ? ' (Pro License)' : ''} - Receiving real-time traffic data`}
      </span>
    )
  }
  if (status === 'error' && connectionError) return <span className="drawer-error">{connectionError}</span>
  if (status !== 'disconnected') return null
  return (
    <>
      Get a license at <ExternalLink url="https://www.flyrealtraffic.com">flyrealtraffic.com</ExternalLink>
    </>
  )
}

/** The action the panel's button runs now, or null when it has none */
function licenseAction(props: RealTrafficLicensePanelViewProps): (() => void) | null {
  const { blocked, status, hasStoredKey, draft, onConnect, onDisconnect } = props
  if (blocked || status === 'connecting') return null
  if (status === 'connected') return onDisconnect
  return hasStoredKey || draft.trim() !== '' ? onConnect : null
}

export function RealTrafficLicensePanelView(props: RealTrafficLicensePanelViewProps) {
  const { blocked, status, isPro, connectionError, saveError, draft, onDraft } = props
  const action = licenseAction(props)
  return (
    <div className={blocked ? 'drawer-row blocked' : 'drawer-row'}>
      <label className="drawer-label" htmlFor={FIELD_ID}>
        RealTraffic License Key
      </label>
      <div className="drawer-control">
        <form
          className="drawer-text"
          onSubmit={(event) => {
            event.preventDefault()
            action?.()
          }}
        >
          <SecretInput
            id={FIELD_ID}
            label="RealTraffic License Key"
            placeholder="Enter your RealTraffic license key"
            disabled={blocked || status === 'connected'}
            value={draft}
            onChange={onDraft}
          />
          <button type="submit" aria-disabled={action ? undefined : true}>
            {BUTTON_TEXT[status]}
          </button>
        </form>
      </div>
      {blocked && (
        <div className="drawer-foot">
          <span>Needs the RealTraffic data source</span>
        </div>
      )}
      <p className="drawer-status" role="status">
        {!blocked && <ConnectionLine status={status} isPro={isPro} connectionError={connectionError} />}
      </p>
      <p className="drawer-status drawer-error" role="status">
        {saveError}
      </p>
    </div>
  )
}

/** The RealTraffic license key, saved as it connects, and the button that connects and disconnects */
export function RealTrafficLicensePanel() {
  const blocked = useGlobalSettingsStore((state) => state.realtraffic.dataSource !== 'realtraffic')
  const stored = useGlobalSettingsStore((state) => state.realtraffic.licenseKey)
  const status = useRealTrafficStore((state) => state.status)
  const isPro = useRealTrafficStore((state) => state.isPro)
  const connectionError = useRealTrafficStore((state) => state.error)
  const disconnect = useRealTrafficStore((state) => state.disconnect)
  const [typed, setTyped] = useState({ text: stored, of: stored })
  const [saveError, setSaveError] = useState<string | null>(null)
  const draft = draftFor(typed, stored)
  if (draft !== typed) setTyped(draft)
  return (
    <RealTrafficLicensePanelView
      blocked={blocked}
      status={status}
      isPro={isPro}
      connectionError={connectionError}
      saveError={saveError}
      hasStoredKey={stored !== ''}
      draft={draft.text}
      onDraft={(text) => setTyped({ text, of: stored })}
      onConnect={() => void runPanelAction(setSaveError, () => connectRealTraffic(draft.text))}
      onDisconnect={disconnect}
    />
  )
}
