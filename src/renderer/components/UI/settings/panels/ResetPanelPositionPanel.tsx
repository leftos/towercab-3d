import { ActionButton } from '@/components/UI/settings/ActionButton'
import { useSettingsStore } from '@/stores/settingsStore'
import '@/components/UI/settings/SettingsDrawer.css'

export interface ResetPanelPositionPanelViewProps {
  /** The panel's drag offset, or null while it sits at its docked position */
  position: { x: number; y: number } | null
  onReset: () => void
}

/** Puts the aircraft panel back at the top of its dock side once it has been dragged */
export function ResetPanelPositionPanelView({ position, onReset }: ResetPanelPositionPanelViewProps) {
  return (
    <div className="drawer-row">
      <span className="drawer-label">Aircraft Panel Position</span>
      <div className="drawer-control">
        <ActionButton unavailable={position === null} onClick={onReset}>
          Reset Aircraft Panel Position
        </ActionButton>
      </div>
      <p className="drawer-hint">Clears the drag offset. The panel returns to the top of its dock side.</p>
    </div>
  )
}

/** Reads the aircraft panel's drag offset for its view */
export function ResetPanelPositionPanel() {
  const position = useSettingsStore((state) => state.ui.aircraftPanelPosition)
  const updateUISettings = useSettingsStore((state) => state.updateUISettings)
  return (
    <ResetPanelPositionPanelView
      position={position}
      onReset={() => updateUISettings({ aircraftPanelPosition: null })}
    />
  )
}
