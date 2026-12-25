import { Upload } from 'lucide-react'
import { useRef } from 'react'
import { DIAGNOSTIC_FILE_EXTENSION } from '@/constants/diagnostic'
import { useReplayStore } from '@/stores/replayStore'
import '@/components/UI/settings/SettingsDrawer.css'

type FileChangeHandler = (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>

/** Reads the picked diagnostic file into the replay store, and tells the user when it cannot be used */
export function useDiagnosticImport(): FileChangeHandler {
  const importReplay = useReplayStore((state) => state.importReplay)

  const handleDiagnosticFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      const text = await file.text()
      const data = JSON.parse(text)

      if (!data || typeof data !== 'object') {
        alert('Invalid diagnostic file: not a valid JSON object')
        return
      }

      const success = importReplay(data)
      if (!success) {
        alert('Invalid diagnostic file format. Check console for details.')
      }
    } catch (error) {
      const message =
        error instanceof SyntaxError ? 'Invalid JSON format' : error instanceof Error ? error.message : 'Unknown error'
      console.error('[Diagnostic Import] Failed to read file:', error)
      alert(`Failed to read diagnostic file: ${message}`)
    } finally {
      e.target.value = ''
    }
  }

  return handleDiagnosticFileChange
}

interface DiagnosticPanelViewProps {
  /** Whether imported data is shown instead of live traffic */
  viewing: boolean
  /** The airport the imported data was recorded at, if it names one */
  airportIcao: string | null
  onFileChange: FileChangeHandler
  onClear: () => void
}

export function DiagnosticPanelView({ viewing, airportIcao, onFileChange, onClear }: DiagnosticPanelViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const importButtonRef = useRef<HTMLButtonElement>(null)
  const clear = () => {
    onClear()
    importButtonRef.current?.focus()
  }
  return (
    <div className="drawer-row">
      <span className="drawer-label">Import Diagnostic</span>
      <div className="drawer-control">
        <button
          ref={importButtonRef}
          type="button"
          className="drawer-button"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={15} aria-hidden="true" />
          Import Diagnostic
        </button>
        <input ref={fileInputRef} type="file" accept={`.${DIAGNOSTIC_FILE_EXTENSION}`} onChange={onFileChange} hidden />
      </div>
      <p className="drawer-hint">Load a .tc3d-diag file with raw timeline data for debugging.</p>
      {viewing && (
        <div className="drawer-foot">
          <span className="drawer-notice">{`Viewing diagnostic data${airportIcao ? ` (${airportIcao})` : ''}`}</span>
          <button type="button" className="drawer-button" onClick={clear}>
            Clear Diagnostic Data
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
  const onFileChange = useDiagnosticImport()
  return (
    <DiagnosticPanelView
      viewing={importedTimeRange !== null && importedAppState !== null}
      airportIcao={importedAppState?.airport?.icao ?? null}
      onFileChange={onFileChange}
      onClear={clearImportedReplay}
    />
  )
}
