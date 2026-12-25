import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'

/** The button that opens the Mods and Scenery screen, in the main controls and in the replay controls */
function ModsButton() {
  const isOpen = useUIFeedbackStore((state) => state.barScreen === 'mods')
  const openBarScreen = useUIFeedbackStore((state) => state.openBarScreen)

  return (
    <button
      type="button"
      className={`control-button ${isOpen ? 'active' : ''}`}
      onClick={() => openBarScreen('mods')}
      title="Mods and Scenery"
      aria-label="Mods and Scenery"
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
    </button>
  )
}

export default ModsButton
