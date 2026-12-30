import { useEffect, useState } from 'react'
import { ActionButton } from '@/components/UI/settings/ActionButton'
import { trackPanelLoad } from '@/components/UI/settings/panels/panelAction'
import { VnasEnvironmentSelect } from '@/components/UI/VnasEnvironmentSelect'
import { YaatLocalCidPrompt } from '@/components/UI/YaatLocalCidPrompt'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useVnasStore } from '@/stores/vnasStore'
import type { VnasEnvironment, VnasStatus } from '@/types/vnas'
import { shellApi } from '@/utils/tauriApi'
import { getVnasErrorLine, getVnasFacilityChip, getVnasStateLabel } from '@/utils/vnasStatusText'
import '@/components/UI/settings/SettingsDrawer.css'

/** The states in which no session is under way yet, so a sign-in can still wait for its callback */
const BEFORE_SESSION: readonly VnasStatus['state'][] = ['disconnected', 'authenticating']

export interface VnasConnectionPanelViewProps {
  /** Whether VATSIM is the traffic source, the only one vNAS adds to */
  vatsimSource: boolean
  status: VnasStatus
  /** The environment to connect to */
  environment: VnasEnvironment
  /** Whether YAAT Local needs a CID to sign in */
  cidRequired: boolean
  /** Whether a sign-in was started in the browser */
  awaitingCallback: boolean
  callbackUrl: string
  onEnvironment: (environment: VnasEnvironment) => void
  onCallbackUrl: (url: string) => void
  onSubmitCallback: () => void
  onConnect: () => void
  /** Ends the session, or the sign-in that waits for its callback */
  onDisconnect: () => void
}

function stateClass(state: VnasStatus['state']): string {
  if (state === 'connected') return 'drawer-ok'
  return state === 'disconnected' || state === 'unavailable' ? 'drawer-error' : 'drawer-notice'
}

function StatusLines({ status }: { status: VnasStatus }) {
  const chip = getVnasFacilityChip(status)
  const error = getVnasErrorLine(status)
  return (
    <div role="status">
      <strong className={stateClass(status.state)}>{getVnasStateLabel(status)}</strong>
      {chip && <span className="drawer-accent">{` (${chip})`}</span>}
      {error && <p className="drawer-status drawer-error">{error}</p>}
    </div>
  )
}

function CallbackForm({ callbackUrl, onCallbackUrl, onSubmitCallback }: VnasConnectionPanelViewProps) {
  const blank = callbackUrl.trim() === ''
  return (
    <>
      <p className="drawer-hint">
        Finish the sign-in in your browser. If the app does not connect by itself, paste the tc3d:// link from the
        browser here:
      </p>
      <form
        className="drawer-text"
        onSubmit={(event) => {
          event.preventDefault()
          if (!blank) onSubmitCallback()
        }}
      >
        <input
          type="text"
          aria-label="Sign-in link from the browser"
          placeholder="tc3d://oauth/callback?code=..."
          autoComplete="off"
          spellCheck={false}
          value={callbackUrl}
          onChange={(event) => onCallbackUrl(event.target.value)}
        />
        <button type="submit" aria-disabled={blank ? true : undefined}>
          Sign in
        </button>
      </form>
    </>
  )
}

function EnvironmentChoice({ environment, cidRequired, onEnvironment }: VnasConnectionPanelViewProps) {
  const local = environment === 'yaatlocal'
  return (
    <>
      <VnasEnvironmentSelect
        value={environment}
        onChange={onEnvironment}
        ariaLabel="vNAS environment"
        className="drawer-select"
      />
      {local && cidRequired && <YaatLocalCidPrompt />}
      <p className="drawer-hint">
        {local
          ? 'Signs in to YAAT Local with your VATSIM CID.'
          : 'Opens VATSIM in your browser, where you sign in and authorize TowerCab 3D.'}
      </p>
    </>
  )
}

/** Why the panel has nothing to offer, or null when it does */
function blockedReasonOf({ vatsimSource, status }: VnasConnectionPanelViewProps): string | null {
  if (!status.available) return 'This version of the app has no vNAS support'
  return vatsimSource ? null : 'Needs VATSIM as the traffic source'
}

/** How the session stands and what can be done about it, with one button for all, so that a press keeps the focus */
function SessionControls(props: VnasConnectionPanelViewProps) {
  const { status, awaitingCallback, onConnect, onDisconnect } = props
  const beforeSession = BEFORE_SESSION.includes(status.state)
  const awaiting = awaitingCallback && beforeSession
  const canConnect = status.state === 'disconnected' && !awaiting
  return (
    <div className="drawer-control drawer-stack">
      <StatusLines status={status} />
      {awaiting && <CallbackForm {...props} />}
      {canConnect && <EnvironmentChoice {...props} />}
      <ActionButton onClick={canConnect ? onConnect : onDisconnect}>
        {canConnect ? 'Connect to vNAS' : beforeSession ? 'Cancel' : 'Disconnect'}
      </ActionButton>
    </div>
  )
}

export function VnasConnectionPanelView(props: VnasConnectionPanelViewProps) {
  const blockedReason = blockedReasonOf(props)
  return (
    <div className={blockedReason ? 'drawer-row blocked' : 'drawer-row'}>
      <span className="drawer-label">vNAS connection</span>
      <p className="drawer-hint">
        vNAS sends VATSIM positions every second, so aircraft within about 30 nm of you move more smoothly.
      </p>
      {blockedReason ? (
        <div className="drawer-foot">
          <span>{blockedReason}</span>
        </div>
      ) : (
        <SessionControls {...props} />
      )}
    </div>
  )
}

/**
 * Connects with the stored login, else opens the sign-in page in the browser. The app's deep link then takes the
 * callback; a development build has none, so its user pastes the URL.
 *
 * @param environment - The environment to connect to
 * @param setAwaiting - Told when a callback is awaited, and when it no longer is because the sign-in could not start
 */
export async function startVnasSession(
  environment: VnasEnvironment,
  setAwaiting: (awaiting: boolean) => void,
): Promise<void> {
  const { tryConnectWithStoredTokens, startAuth } = useVnasStore.getState()
  try {
    if (await tryConnectWithStoredTokens(environment)) return
    setAwaiting(true)
    await shellApi.openExternal(await startAuth(environment))
  } catch (error) {
    console.error('[vNAS] Sign-in failed:', error)
    setAwaiting(false)
  }
}

/** Connects to and disconnects from vNAS, and shows how the session stands */
export function VnasConnectionPanel() {
  const vatsimSource = useGlobalSettingsStore((state) => state.realtraffic.dataSource === 'vatsim')
  const status = useVnasStore((state) => state.status)
  const cidRequired = useVnasStore((state) => state.yaatLocalCidRequired)
  const [environment, setEnvironment] = useState<VnasEnvironment>('live')
  const [awaitingCallback, setAwaitingCallback] = useState(false)
  const [callbackUrl, setCallbackUrl] = useState('')

  useEffect(() => {
    void trackPanelLoad('VnasConnectionPanel', useVnasStore.getState().checkAvailability())
  }, [])

  // The deep link may finish the sign-in, so its end is read from the session
  useEffect(() => {
    if (!BEFORE_SESSION.includes(status.state)) setAwaitingCallback(false)
  }, [status.state])

  const onSubmitCallback = async () => {
    try {
      await useVnasStore.getState().handleOAuthCallback(callbackUrl.trim())
      setCallbackUrl('')
      setAwaitingCallback(false)
    } catch (error) {
      console.error('[vNAS] The pasted callback failed:', error)
    }
  }
  const onDisconnect = async () => {
    setAwaitingCallback(false)
    setCallbackUrl('')
    try {
      await useVnasStore.getState().disconnect()
    } catch (error) {
      console.error('[vNAS] Disconnect failed:', error)
    }
  }
  const onConnect = () => {
    setCallbackUrl('')
    void startVnasSession(environment, setAwaitingCallback)
  }

  return (
    <VnasConnectionPanelView
      vatsimSource={vatsimSource}
      status={status}
      environment={environment}
      cidRequired={cidRequired}
      awaitingCallback={awaitingCallback}
      callbackUrl={callbackUrl}
      onEnvironment={setEnvironment}
      onCallbackUrl={setCallbackUrl}
      onSubmitCallback={() => void onSubmitCallback()}
      onConnect={onConnect}
      onDisconnect={() => void onDisconnect()}
    />
  )
}
