import { Keyboard } from 'lucide-react'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import '@/components/UI/settings/SettingsDrawer.css'

export interface KeyboardShortcutsPanelViewProps {
  onShow: () => void
}

/** Opens the sheet of all keys and mouse controls */
export function KeyboardShortcutsPanelView({ onShow }: KeyboardShortcutsPanelViewProps) {
  return (
    <div className="drawer-row">
      <span className="drawer-label">Keyboard Shortcuts</span>
      <div className="drawer-control">
        <button type="button" className="drawer-button" onClick={onShow}>
          <Keyboard size={15} aria-hidden="true" />
          Show Keyboard Shortcuts
        </button>
      </div>
      <p className="drawer-hint">All keys and mouse controls on one sheet.</p>
    </div>
  )
}

/** Asks App for the keyboard cheatsheet */
export function KeyboardShortcutsPanel() {
  const requestOpenCheatsheet = useUIFeedbackStore((state) => state.requestOpenCheatsheet)
  return <KeyboardShortcutsPanelView onShow={requestOpenCheatsheet} />
}
