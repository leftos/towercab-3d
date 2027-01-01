import { useModalRegistration } from '@/hooks/useModalRegistration'
import './ControlsBar.css'

interface ReplaceTowerPositionDialogProps {
  icao: string
  viewLabel: string
  onAnswer: (isReplaced: boolean) => void
}

/** Asks whether a save replaces the tower position the airport already has */
function ReplaceTowerPositionDialog({ icao, viewLabel, onAnswer }: ReplaceTowerPositionDialogProps) {
  const cancel = () => onAnswer(false)
  useModalRegistration(cancel)

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: modal overlay backdrop
    <div className="settings-modal-overlay" role="presentation" onClick={cancel}>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: stops click propagation to overlay */}
      <div className="settings-modal contribute-dialog" role="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="settings-content">
          <div className="settings-section">
            <p style={{ marginBottom: '20px', lineHeight: 1.5 }}>
              Replace the saved {viewLabel} tower position of {icao}?
            </p>
            <div className="contribute-dialog-buttons">
              <button type="button" className="control-button primary" onClick={() => onAnswer(true)}>
                Replace
              </button>
              <button type="button" className="control-button" onClick={cancel}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ReplaceTowerPositionDialog
