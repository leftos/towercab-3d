import type { MouseEvent, PointerEvent } from 'react'
import { pressActiveBinoculars, releaseActiveBinoculars } from '@/stores/binocularPress'
import { isActiveViewZoomed, useBinocularStore } from '@/stores/binocularStore'
import './BinocularButton.css'

function handlePointerDown(event: PointerEvent<HTMLButtonElement>): void {
  // Without this an inset would lose the focus to the button, which ends its zoom
  event.preventDefault()
  event.currentTarget.setPointerCapture(event.pointerId)
  pressActiveBinoculars(event.timeStamp)
}

/** A keyboard's or a screen reader's press comes as a click alone, and counts as a tap */
function handleClick(event: MouseEvent<HTMLButtonElement>): void {
  if (event.detail !== 0) return
  pressActiveBinoculars(event.timeStamp)
  releaseActiveBinoculars(event.timeStamp)
}

/** The binoculars on a touch screen: hold it, or tap it to keep the zoom */
function BinocularButton() {
  const isPressed = useBinocularStore(isActiveViewZoomed)

  return (
    <button
      type="button"
      className="binocular-button"
      aria-label="Binoculars"
      aria-pressed={isPressed}
      title="Binoculars: hold, or tap to keep"
      onPointerDown={handlePointerDown}
      onPointerUp={(event) => releaseActiveBinoculars(event.timeStamp)}
      // The system took the finger away, so this is no tap
      onPointerCancel={() => releaseActiveBinoculars(Number.MAX_VALUE)}
      onContextMenu={(event) => event.preventDefault()}
      onClick={handleClick}
    >
      <svg
        aria-hidden="true"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      >
        <path d="M7 5h2.5v4h5V5H17l3.2 9M7 5 3.8 14M10.2 15.4h3.6" />
        <circle cx="6.6" cy="16" r="3.6" />
        <circle cx="17.4" cy="16" r="3.6" />
      </svg>
    </button>
  )
}

export default BinocularButton
