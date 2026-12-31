import { useState } from 'react'
import { ExternalLink } from '@/components/UI/settings/ExternalLink'
import { type SaveField, savedField, settledField, typedField } from '@/components/UI/settings/panels/panelAction'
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
  /** Whether the app is trying to sign in again by itself */
  isRetrying: boolean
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
function ConnectionLine({ status, isPro, connectionError }: Omit<ConnectionState, 'isRetrying'>) {
  if (status === 'connected') {
    return <span className="drawer-ok">{`Connected${isPro ? ' (Pro license)' : ''}, receiving live traffic`}</span>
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
  const { blocked, status, isRetrying, hasStoredKey, draft, onConnect, onDisconnect } = props
  if (blocked || status === 'connecting') return null
  if (status === 'connected' || isRetrying) return onDisconnect
  return hasStoredKey || draft.trim() !== '' ? onConnect : null
}

export function RealTrafficLicensePanelView(props: RealTrafficLicensePanelViewProps) {
  const { blocked, status, isPro, isRetrying, connectionError, saveError, draft, onDraft } = props
  const action = licenseAction(props)
  return (
    <div className={blocked ? 'drawer-row blocked' : 'drawer-row'}>
      <label className="drawer-label" htmlFor={FIELD_ID}>
        RealTraffic license key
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
            label="RealTraffic license key"
            placeholder="Enter your RealTraffic license key"
            disabled={blocked || status === 'connected' || isRetrying}
            value={draft}
            onChange={onDraft}
          />
          <button type="submit" aria-disabled={action ? undefined : true}>
            {BUTTON_TEXT[isRetrying ? 'connected' : status]}
          </button>
        </form>
      </div>
      {blocked && (
        <div className="drawer-foot">
          <span>Needs RealTraffic as the traffic source</span>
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

/**
 * Connects to RealTraffic with the key in the field, telling the connection to save the stored key again when
 * its last save failed.
 *
 * @param field - The key field's draft, error and failed save
 * @param stored - The saved key
 * @returns The key field to show afterwards
 */
export async function connectFromPanel(field: SaveField, stored: string): Promise<SaveField> {
  const key = field.text.trim() || stored
  const problem = await connectRealTraffic(field.text, field.failed === key)
  return settledField(field, key, problem)
}

/** The RealTraffic license key, saved as it connects, and the button that connects and disconnects */
export function RealTrafficLicensePanel() {
  const blocked = useGlobalSettingsStore((state) => state.realtraffic.dataSource !== 'realtraffic')
  const stored = useGlobalSettingsStore((state) => state.realtraffic.licenseKey)
  const status = useRealTrafficStore((state) => state.status)
  const isPro = useRealTrafficStore((state) => state.isPro)
  const isRetrying = useRealTrafficStore((state) => state.isRetrying)
  const connectionError = useRealTrafficStore((state) => state.error)
  const disconnect = useRealTrafficStore((state) => state.disconnect)
  const [field, setField] = useState<SaveField>(() => savedField(stored))
  const draft = draftFor(field, stored)
  if (draft.text !== field.text || draft.of !== field.of) setField({ ...field, text: draft.text, of: draft.of })
  const onConnect = async () => {
    setField((current) => ({ ...current, error: null }))
    const next = await connectFromPanel(field, stored)
    setField((current) => ({ ...current, error: next.error, failed: next.failed }))
  }
  return (
    <RealTrafficLicensePanelView
      blocked={blocked}
      status={status}
      isPro={isPro}
      isRetrying={isRetrying}
      connectionError={connectionError}
      saveError={field.error}
      hasStoredKey={stored !== ''}
      draft={draft.text}
      onDraft={(text) => setField((current) => typedField(current, text, stored))}
      onConnect={() => void onConnect()}
      onDisconnect={disconnect}
    />
  )
}
