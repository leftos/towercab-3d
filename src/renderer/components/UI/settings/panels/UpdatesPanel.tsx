import { ActionButton } from '@/components/UI/settings/ActionButton'
import { checkForUpdates } from '@/services/UpdateService'
import { type UpdateStatus, useUpdateStore } from '@/stores/updateStore'
import '@/components/UI/settings/SettingsDrawer.css'

export interface UpdatesPanelViewProps {
  /** What the update check is doing */
  status: UpdateStatus
  /** The running app's version */
  version: string
  onCheck: () => void
}

/** Checks for a newer version, and names the one running */
export function UpdatesPanelView({ status, version, onCheck }: UpdatesPanelViewProps) {
  const busy = status === 'checking' || status === 'downloading'
  return (
    <div className="drawer-row">
      <span className="drawer-label">Updates</span>
      <div className="drawer-control">
        <ActionButton unavailable={busy} onClick={onCheck}>
          {status === 'checking' ? 'Checking...' : 'Check for updates'}
        </ActionButton>
      </div>
      <p className="drawer-hint">Looks for a newer version of TowerCab 3D.</p>
      <p className="drawer-hint">Current version: v{version}</p>
      <p className="drawer-status" role="status">
        {status === 'up-to-date' && 'You have the newest version.'}
      </p>
    </div>
  )
}

/** Reads the update status and app version for its view */
export function UpdatesPanel() {
  const status = useUpdateStore((state) => state.status)
  return <UpdatesPanelView status={status} version={APP_VERSION} onCheck={() => void checkForUpdates()} />
}
