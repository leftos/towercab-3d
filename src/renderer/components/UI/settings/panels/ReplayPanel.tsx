import { Download, Upload } from 'lucide-react'
import { useRef } from 'react'
import { ActionButton } from '@/components/UI/settings/ActionButton'
import {
  type FileChangeHandler,
  type ReplayFileTexts,
  useReplayFileImport,
} from '@/components/UI/settings/panels/useReplayFileImport'
import { ASSUMED_TRAFFIC, estimateReplayMemoryMB, type RecordedTraffic } from '@/constants/replay'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { useReplayStore } from '@/stores/replayStore'
import { useSettingsStore } from '@/stores/settingsStore'
import '@/components/UI/settings/SettingsDrawer.css'

export const REPLAY_FILE_TEXTS: ReplayFileTexts = {
  panel: 'replay',
  name: 'file',
  refused: 'This is not a replay. Choose a replay or diagnostic file exported by TowerCab 3D.',
}

export interface ReplayPanelViewProps {
  /** How many snapshots the live recording holds */
  snapshotCount: number
  /** The estimated size of the full buffer */
  bufferMB: number
  /** Whether imported data is shown instead of live traffic */
  viewing: boolean
  /** The airport the imported data was recorded at, if it names one */
  airportIcao: string | null
  /** Why the last picked file could not be used, or null */
  message: string | null
  onExport: () => void
  onFileChange: FileChangeHandler
  onClear: () => void
}

export function ReplayPanelView(props: ReplayPanelViewProps) {
  const { snapshotCount, bufferMB, viewing, airportIcao, message, onExport, onFileChange, onClear } = props
  const fileInputRef = useRef<HTMLInputElement>(null)
  const importButtonRef = useRef<HTMLButtonElement>(null)
  const clear = () => {
    onClear()
    importButtonRef.current?.focus()
  }
  return (
    <div className="drawer-row">
      <span className="drawer-label">Replay file</span>
      <div className="drawer-control drawer-actions">
        <ActionButton
          unavailable={snapshotCount === 0}
          title={snapshotCount === 0 ? 'Nothing recorded yet' : undefined}
          onClick={onExport}
        >
          <Download size={15} aria-hidden="true" />
          Export replay
        </ActionButton>
        <button
          ref={importButtonRef}
          type="button"
          className="drawer-button"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={15} aria-hidden="true" />
          Import replay
        </button>
        <input ref={fileInputRef} type="file" accept=".json" onChange={onFileChange} hidden />
      </div>
      <p className="drawer-hint">
        {`Recording now: ${snapshotCount} snapshots. At full length it uses about ${bufferMB.toFixed(1)} MB.`}
      </p>
      <p className="drawer-hint">Save the recording, or open one you exported before.</p>
      <p className={message ? 'drawer-status drawer-error' : 'drawer-status'} role="status">
        {message}
      </p>
      {viewing && (
        <div className="drawer-foot">
          <span className="drawer-notice">{`Viewing an imported replay${airportIcao ? ` (${airportIcao})` : ''}`}</span>
          <button type="button" className="drawer-button" onClick={clear}>
            Close imported replay
          </button>
        </div>
      )}
    </div>
  )
}

/** The aircraft recorded now, or the assumed traffic while there is none */
function recordedTraffic(): RecordedTraffic {
  const { timelines } = useAircraftTimelineStore.getState()
  if (timelines.size === 0) return ASSUMED_TRAFFIC
  const vnas = [...timelines.values()].filter((timeline) => timeline.lastSource === 'vnas').length
  return { vnas, other: timelines.size - vnas }
}

/** Saves the live recording to a file, and opens and clears a saved one */
export function ReplayPanel() {
  const snapshotCount = useReplayStore((state) => state.snapshots.length)
  const viewing = useReplayStore((state) => state.importedTimeRange !== null)
  const airportIcao = useReplayStore((state) => state.importedAppState?.airport?.icao ?? null)
  const exportReplay = useReplayStore((state) => state.exportReplay)
  const clearImportedReplay = useReplayStore((state) => state.clearImportedReplay)
  const bufferMinutes = useSettingsStore((state) => state.memory.maxReplayDurationMinutes)
  const { message, onFileChange } = useReplayFileImport(REPLAY_FILE_TEXTS)
  // Counted as the panel renders, which the snapshot count makes it do, and not at every update of the timelines.
  // An open file's aircraft are not the ones recorded
  const traffic = viewing ? ASSUMED_TRAFFIC : recordedTraffic()
  return (
    <ReplayPanelView
      snapshotCount={snapshotCount}
      bufferMB={estimateReplayMemoryMB(bufferMinutes, traffic)}
      viewing={viewing}
      airportIcao={airportIcao}
      message={message}
      onExport={exportReplay}
      onFileChange={onFileChange}
      onClear={clearImportedReplay}
    />
  )
}
