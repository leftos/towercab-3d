import { useState } from 'react'
import { ActionButton } from '@/components/UI/settings/ActionButton'
import { repairSettingsMigration } from '@/stores/globalSettingsStore'
import { isRemoteMode } from '@/utils/remoteMode'
import '@/components/UI/settings/SettingsDrawer.css'

/** What a settings repair found */
export interface RepairResult {
  recovered: string[]
  errors: string[]
}

export interface RepairPanelViewProps {
  /** Whether a repair is running */
  running: boolean
  /** What the last repair found, or null before one ran */
  result: RepairResult | null
  onRepair: () => void
}

/** Re-checks for settings lost in an upgrade, and lists what it recovered or failed to read */
export function RepairPanelView({ running, result, onRepair }: RepairPanelViewProps) {
  return (
    <div className="drawer-row">
      <span className="drawer-label">Repair Settings Migration</span>
      <div className="drawer-control">
        <ActionButton unavailable={running} onClick={onRepair}>
          {running ? 'Repairing...' : 'Repair Settings'}
        </ActionButton>
      </div>
      <p className="drawer-hint">
        Re-checks for settings that went missing after an upgrade. Runs by itself on startup.
      </p>
      {result && (
        <div className="drawer-foot">
          {result.recovered.length > 0 && (
            <>
              <span className="drawer-ok">Recovered: {result.recovered.join(', ')}</span>
              <span>Reloading to apply changes...</span>
            </>
          )}
          {result.recovered.length === 0 && result.errors.length === 0 && (
            <span>No recoverable settings found in browser storage.</span>
          )}
          {result.errors.length > 0 && <span className="drawer-error">Errors: {result.errors.join(', ')}</span>}
        </div>
      )}
    </div>
  )
}

/** Runs the settings repair, reloading the page once settings are recovered; hidden in a remote browser */
export function RepairPanel() {
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<RepairResult | null>(null)
  if (isRemoteMode()) return null

  const onRepair = async () => {
    setRunning(true)
    setResult(null)
    try {
      const repaired = await repairSettingsMigration()
      setResult(repaired)
      setRunning(false)
      if (repaired.recovered.length > 0) {
        setTimeout(() => window.location.reload(), 2000)
      }
    } catch {
      setRunning(false)
      setResult({ recovered: [], errors: ['Repair failed unexpectedly'] })
    }
  }

  return <RepairPanelView running={running} result={result} onRepair={() => void onRepair()} />
}
