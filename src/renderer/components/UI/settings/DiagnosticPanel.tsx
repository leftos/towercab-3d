import { Upload } from 'lucide-react'
import { useRef } from 'react'
import {
  type FileChangeHandler,
  type ReplayFileTexts,
  useReplayFileImport,
} from '@/components/UI/settings/panels/useReplayFileImport'
import { DIAGNOSTIC_FILE_EXTENSION } from '@/constants/diagnostic'
import { useReplayStore } from '@/stores/replayStore'
import '@/components/UI/settings/SettingsDrawer.css'

export const DIAGNOSTIC_FILE_TEXTS: ReplayFileTexts = {
  panel: 'diagnostic',
  name: 'diagnostic file',
  refused: 'This is not a diagnostic file. Choose a .tc3d-diag file exported by TowerCab 3D.',
}

interface DiagnosticPanelViewProps {
  /** Whether imported data is shown instead of live traffic */
  viewing: boolean
  /** The airport the imported data was recorded at, if it names one */
  airportIcao: string | null
  /** Why the last picked file could not be used, or null */
  message: string | null
  onFileChange: FileChangeHandler
  onClear: () => void
}

export function DiagnosticPanelView(props: DiagnosticPanelViewProps) {
  const { viewing, airportIcao, message, onFileChange, onClear } = props
  const fileInputRef = useRef<HTMLInputElement>(null)
  const importButtonRef = useRef<HTMLButtonElement>(null)
  const clear = () => {
    onClear()
    importButtonRef.current?.focus()
  }
  return (
    <div className="drawer-row">
      <span className="drawer-label">Import diagnostic file</span>
      <div className="drawer-control">
        <button
          ref={importButtonRef}
          type="button"
          className="drawer-button"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={15} aria-hidden="true" />
          Import diagnostic file
        </button>
        <input ref={fileInputRef} type="file" accept={`.${DIAGNOSTIC_FILE_EXTENSION}`} onChange={onFileChange} hidden />
      </div>
      <p className="drawer-hint">Load a .tc3d-diag file with raw timeline data for debugging.</p>
      <p className={message ? 'drawer-status drawer-error' : 'drawer-status'} role="status">
        {message}
      </p>
      {viewing && (
        <div className="drawer-foot">
          <span className="drawer-notice">{`Viewing a diagnostic file${airportIcao ? ` (${airportIcao})` : ''}`}</span>
          <button type="button" className="drawer-button" onClick={clear}>
            Close diagnostic file
          </button>
        </div>
      )}
    </div>
  )
}

/** Imports a diagnostic file, and while one is shown says so and clears it */
export function DiagnosticPanel() {
  const importedTimeRange = useReplayStore((state) => state.importedTimeRange)
  const importedAppState = useReplayStore((state) => state.importedAppState)
  const clearImportedReplay = useReplayStore((state) => state.clearImportedReplay)
  const { message, onFileChange } = useReplayFileImport(DIAGNOSTIC_FILE_TEXTS)
  return (
    <DiagnosticPanelView
      viewing={importedTimeRange !== null && importedAppState !== null}
      airportIcao={importedAppState?.airport?.icao ?? null}
      message={message}
      onFileChange={onFileChange}
      onClear={clearImportedReplay}
    />
  )
}
