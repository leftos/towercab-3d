import { Download, Upload } from 'lucide-react'
import { type SettingsTransferMessage, useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import '@/components/UI/settings/SettingsDrawer.css'

export const SETTINGS_IMPORTED_TEXT = 'Settings imported.'
export const ELECTRON_MIGRATION_MISSING_TEXT =
  'No settings from the old Electron version of TowerCab 3D were found. They exist only where that version has been run.'
export const ELECTRON_MIGRATION_FAILED_TEXT =
  'The settings of the old Electron version could not be read. Close that version if it is running, then try again.'

/**
 * The message the General page shows after the Import modal's Electron migration.
 *
 * @param migration - Whether the old settings could be looked for, and whether there were any
 * @returns The message to show
 */
export function electronMigrationMessage(migration: {
  success: boolean
  settingsFound: boolean
}): SettingsTransferMessage {
  if (migration.settingsFound) return { kind: 'success', text: SETTINGS_IMPORTED_TEXT }
  return { kind: 'error', text: migration.success ? ELECTRON_MIGRATION_MISSING_TEXT : ELECTRON_MIGRATION_FAILED_TEXT }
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
      <span className="drawer-label">Import / export settings</span>
      <div className="drawer-control">
        <div className="drawer-actions">
          <button type="button" className="drawer-button" onClick={onExport}>
            <Download size={15} aria-hidden="true" />
            Export settings
          </button>
          <button type="button" className="drawer-button" onClick={onImport}>
            <Upload size={15} aria-hidden="true" />
            Import settings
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

/** Asks ControlsBar for the import or export modal and reads the message it reports back */
export function ImportExportPanel() {
  const message = useUIFeedbackStore((state) => state.settingsTransferMessage)
  const requestSettingsTransfer = useUIFeedbackStore((state) => state.requestSettingsTransfer)
  return (
    <ImportExportPanelView
      message={message}
      onExport={() => requestSettingsTransfer('export')}
      onImport={() => requestSettingsTransfer('import')}
    />
  )
}
