import { useSettingsStore } from '@/stores/settingsStore'
import '@/components/UI/settings/SettingsDrawer.css'

interface DrawerOptionsProps {
  changedCount: number
  changedOnly: boolean
  onToggleChanged: () => void
}

/** The line under the search field: what applies to every page, and the filter for the changed settings */
export function DrawerOptions({ changedCount, changedOnly, onToggleChanged }: DrawerOptionsProps) {
  const showAdvanced = useSettingsStore((state) => state.ui.showAdvancedSettings)
  const updateUISettings = useSettingsStore((state) => state.updateUISettings)
  return (
    <div className="drawer-options">
      <label className="drawer-option">
        <span className="drawer-switch">
          <input
            type="checkbox"
            role="switch"
            checked={showAdvanced}
            aria-checked={showAdvanced}
            onChange={(e) => updateUISettings({ showAdvancedSettings: e.target.checked })}
          />
          <span className="drawer-switch-track" />
        </span>
        Show advanced
      </label>
      <button type="button" className="drawer-pill" aria-pressed={changedOnly} onClick={onToggleChanged}>
        Changed <b>{changedCount}</b>
      </button>
    </div>
  )
}
