import { useEffect, useRef } from 'react'
import { useSceneryStore } from '@/stores/sceneryStore'
import { useTowerPositioningStore } from '@/stores/towerPositioningStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { modsButtonLabel } from '@/utils/modsScreen'
import { isRemoteMode } from '@/utils/remoteMode'
import '@/components/UI/ModsModal.css'

/** The button that opens the Mods and Scenery screen, in the main controls and in the replay controls */
function ModsButton() {
  const isOpen = useUIFeedbackStore((state) => state.barScreen === 'mods')
  const openBarScreen = useUIFeedbackStore((state) => state.openBarScreen)
  const storedUpdateCount = useSceneryStore((state) => state.updateCount())
  const updateCount = isRemoteMode() ? 0 : storedUpdateCount
  const label = modsButtonLabel(updateCount)
  const buttonRef = useRef<HTMLButtonElement>(null)

  // The focus comes back when the screen closes, unless Settings or the positioning wizard took its place
  useEffect(() => {
    if (!isOpen) return
    return () => {
      const isReplaced =
        useUIFeedbackStore.getState().barScreen !== null || useTowerPositioningStore.getState().isActive
      if (!isReplaced) buttonRef.current?.focus()
    }
  }, [isOpen])

  return (
    <button
      ref={buttonRef}
      type="button"
      className={`control-button mods-button ${isOpen ? 'active' : ''}`}
      onClick={() => openBarScreen('mods')}
      title={label}
      aria-label={label}
    >
      <svg
        aria-hidden="true"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
        <path d="M3 8l9 5 9-5M12 13v8" />
      </svg>
      {updateCount > 0 && <span className="mods-button-count">{updateCount}</span>}
    </button>
  )
}

export default ModsButton
