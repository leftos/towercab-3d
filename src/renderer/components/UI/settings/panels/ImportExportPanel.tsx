import { Download, Upload } from 'lucide-react'
import { type SettingsTransferMessage, useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { isRemoteMode } from '@/utils/remoteMode'
import '@/components/UI/settings/SettingsDrawer.css'

export const SETTINGS_IMPORTED_TEXT = 'Settings imported successfully!'
export const ELECTRON_MIGRATION_MISSING_TEXT =
  'Could not find Electron settings to migrate. Make sure you have run the Electron version of TowerCab on this computer.'

/**
 * The message the General page shows after the Import modal's Electron migration.
 *
 * @param settingsFound - Whether the migration found settings to import
 * @returns The message to show
 */
export function electronMigrationMessage(settingsFound: boolean): SettingsTransferMessage {
  return settingsFound
    ? { kind: 'success', text: SETTINGS_IMPORTED_TEXT }
    : { kind: 'error', text: ELECTRON_MIGRATION_MISSING_TEXT }
}

export interface ImportExportPanelViewProps {
  /** The outcome of the last import, or null when there is none to show */
  message: SettingsTransferMessage | null
  onExport: () => void
  onImport: () => void
}

/** Opens the export and import modals, and shows the outcome of the last import */
export function ImportExportPanelView({ message, onExport, onImport }: ImportExportPanelViewProps) {
  const statusClass = message
    ? `drawer-status ${message.kind === 'error' ? 'drawer-error' : 'drawer-ok'}`
    : 'drawer-status'
  return (
    <div className="drawer-row">
      <span className="drawer-label">Import / Export Settings</span>
      <div className="drawer-control">
        <div className="drawer-actions">
          <button type="button" className="drawer-button" onClick={onExport}>
            <Download size={15} aria-hidden="true" />
            Export Settings
          </button>
          <button type="button" className="drawer-button" onClick={onImport}>
            <Upload size={15} aria-hidden="true" />
            Import Settings
          </button>
        </div>
      </div>
      <p className="drawer-hint">Save your settings to a file, or bring them in from one.</p>
      <p className={statusClass} role="status">
        {message?.text}
      </p>
    </div>
  )
}

/** Asks ControlsBar for the import or export modal and reads the message it reports back; hidden in a remote browser */
export function ImportExportPanel() {
  const message = useUIFeedbackStore((state) => state.settingsTransferMessage)
  const requestSettingsTransfer = useUIFeedbackStore((state) => state.requestSettingsTransfer)
  if (isRemoteMode()) return null
  return (
    <ImportExportPanelView
      message={message}
      onExport={() => requestSettingsTransfer('export')}
      onImport={() => requestSettingsTransfer('import')}
    />
  )
}
