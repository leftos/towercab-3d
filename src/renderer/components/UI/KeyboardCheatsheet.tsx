import { useEffect, useMemo, useRef, useState } from 'react'
import { useUIFeedbackStore } from '../../stores/uiFeedbackStore'
import './KeyboardCheatsheet.css'

interface Row {
  keys: string[]
  label: string
  note?: string
}

interface Section {
  title: string
  rows: Row[]
}

const SECTIONS: Section[] = [
  {
    title: 'Camera',
    rows: [
      { keys: ['T'], label: '3D or top-down view' },
      { keys: ['R'], label: 'Move camera back to its start point, same direction' },
      { keys: ['Shift', 'R'], label: 'Go to your default view, like Home' },
      { keys: ['Home'], label: 'Go to your default view' },
      { keys: ['Shift', 'Home'], label: 'Go to the app default view', note: 'even if you saved your own' },
      { keys: ['O'], label: 'Switch between tower and orbit', note: 'while following an aircraft' },
      { keys: ['Click target icon'], label: 'Follow aircraft' },
      { keys: ['W', 'A', 'S', 'D'], label: 'Exit orbit, look at aircraft', note: 'in orbit mode' },
      { keys: ['Esc'], label: 'Stop following aircraft' },
      { keys: ['W', 'A', 'S', 'D'], label: 'Move camera (forward / left / back / right)' },
      { keys: ['↑', '↓', '←', '→'], label: 'Turn or tilt camera', note: 'circles the aircraft in orbit mode' },
      { keys: ['Shift', '+', 'WASD'], label: 'Move 3× faster' },
      { keys: ['Ctrl', '+', 'WASD'], label: 'Move 5× slower' },
      { keys: ['Q', 'E'], label: 'Move camera down / up', note: '3D view, not in orbit mode' },
      { keys: ['=', '-'], label: 'Zoom in / out', note: 'altitude in top-down view, distance in orbit mode' },
      { keys: ['Wheel'], label: 'Zoom / altitude / distance', note: 'as for = and - above' },
      { keys: ['B'], label: 'Binoculars: hold, or tap to keep' },
    ],
  },
  {
    title: 'Bookmarks',
    rows: [
      { keys: ['Ctrl', '+', '0', '–', '9'], label: 'Quick-load bookmark slot 0–9' },
      { keys: ['Ctrl', '+', 'B'], label: 'Open bookmarks' },
      { keys: ['.NN'], label: 'Load bookmark from slot NN (00–99)', note: 'press . then type slot, then Enter' },
      { keys: ['.NN.'], label: 'Save bookmark to slot NN', note: 'leading and trailing period' },
      { keys: ['.NN.NAME.'], label: 'Save named bookmark', note: 'e.g. .05.Tower South.' },
    ],
  },
  {
    title: 'Tools',
    rows: [
      { keys: ['?'], label: 'Keyboard shortcuts' },
      { keys: ['Ctrl', '+', ','], label: 'Settings' },
      { keys: ['Ctrl', '+', 'K'], label: 'Search all VATSIM aircraft' },
      { keys: ['M'], label: 'Measuring tool' },
      { keys: ['Ctrl', '+', 'M'], label: 'METAR' },
    ],
  },
  {
    title: 'Troubleshooting',
    rows: [
      { keys: ['F1'], label: 'Performance monitor' },
      { keys: ['F3'], label: 'Model matching' },
      { keys: ['F4'], label: 'Aircraft timeline' },
    ],
  },
  {
    title: 'Replay (while the replay bar is shown)',
    rows: [
      { keys: ['Space'], label: 'Play / pause' },
      { keys: ['←'], label: 'Step backward 15 s' },
      { keys: ['→'], label: 'Step forward 15 s' },
    ],
  },
  {
    title: 'Datablock position',
    rows: [
      {
        keys: ['Numpad 1', '–', '9'],
        label: 'Choose a datablock position',
        note:
          '7 top-left, 8 top, 9 top-right, 4 left, 6 right, 1 bottom-left, 2 bottom, 3 bottom-right, ' +
          '5 the default position; the digits above the letters work too',
      },
      { keys: ['Enter'], label: 'Move every datablock there', note: 'or click an aircraft to position one' },
      { keys: ['Esc'], label: 'Cancel' },
    ],
  },
  {
    title: 'Moving a tower cab',
    rows: [
      { keys: ['Tab'], label: 'Switch the keys between cab and camera' },
      {
        keys: ['W', 'A', 'S', 'D'],
        label: 'Move cab forward / left / back / right (cab mode)',
        note: 'Shift = 10 m, Ctrl = 0.1 m',
      },
      { keys: ['Q', 'E'], label: 'Move cab down / up (cab mode)' },
      { keys: ['Z', 'X'], label: 'Rotate cab CCW / CW', note: 'Shift = 45°, Ctrl = 1°' },
      { keys: ['R'], label: 'Reset the cab to its original position and rotation' },
      { keys: ['Enter'], label: 'Next step, then save' },
      { keys: ['Esc'], label: 'Cancel', note: 'in the camera step, back to the cab step' },
    ],
  },
  {
    title: 'Mouse',
    rows: [
      { keys: ['Right-drag'], label: 'Rotate camera (heading + pitch)' },
      { keys: ['Middle-drag'], label: 'Rotate camera', note: 'alternative to right-drag' },
      { keys: ['Left-drag'], label: 'Pan map', note: 'top-down view only' },
      { keys: ['Wheel'], label: 'Zoom / altitude / distance' },
    ],
  },
  {
    title: 'Touch',
    rows: [
      { keys: ['Joystick'], label: 'Move camera, like W A S D' },
      { keys: ['Pinch'], label: 'Zoom' },
      { keys: ['One-finger drag'], label: 'Turn camera', note: 'pans the top-down view' },
      { keys: ['Two-finger twist'], label: 'Rotate view' },
    ],
  },
]

/**
 * Moves the focus to a field for as long as the sheet is open.
 *
 * @param opener - The element that has the focus as the sheet opens
 * @param field - The field that gets it
 * @returns Gives the focus back to the opener, if it is still on the page
 */
export function lendFocus(opener: HTMLElement | null, field: HTMLElement | null): () => void {
  field?.focus()
  return () => {
    if (opener?.isConnected) opener.focus({ preventScroll: true })
  }
}

interface Props {
  isOpen: boolean
  onClose: () => void
}

function KeyboardCheatsheet({ isOpen, onClose }: Props) {
  const [query, setQuery] = useState('')
  const overlayRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const pushModal = useUIFeedbackStore((state) => state.pushModal)
  const popModal = useUIFeedbackStore((state) => state.popModal)

  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  useEffect(() => {
    if (isOpen) {
      pushModal()
      return () => popModal()
    }
  }, [isOpen, pushModal, popModal])

  useEffect(() => {
    if (isOpen) return lendFocus(document.activeElement as HTMLElement | null, searchRef.current)
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) setQuery('')
  }, [isOpen])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return SECTIONS
    return SECTIONS.map((section) => ({
      ...section,
      rows: section.rows.filter((row) => {
        const haystack = `${section.title} ${row.keys.join(' ')} ${row.label} ${row.note ?? ''}`.toLowerCase()
        return haystack.includes(q)
      }),
    })).filter((section) => section.rows.length > 0)
  }, [query])

  if (!isOpen) return null

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.target === overlayRef.current) onClose()
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: modal overlay backdrop
    <div ref={overlayRef} className="kbd-cheatsheet-overlay" role="presentation" onClick={handleBackdropClick}>
      <div className="kbd-cheatsheet-modal" role="dialog" aria-label="Keyboard shortcuts">
        <div className="kbd-cheatsheet-header">
          <h2 className="kbd-cheatsheet-title">Keyboard shortcuts</h2>
          <button type="button" className="kbd-cheatsheet-close" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>

        <input
          ref={searchRef}
          type="text"
          className="kbd-cheatsheet-search"
          placeholder="Filter shortcuts..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        <div className="kbd-cheatsheet-body">
          {filtered.length === 0 ? (
            <p className="kbd-cheatsheet-empty">No shortcuts match &quot;{query}&quot;.</p>
          ) : (
            filtered.map((section) => (
              <section key={section.title} className="kbd-cheatsheet-section">
                <h3 className="kbd-cheatsheet-section-title">{section.title}</h3>
                <ul className="kbd-cheatsheet-rows">
                  {section.rows.map((row) => (
                    <li key={`${section.title}-${row.label}`} className="kbd-cheatsheet-row">
                      <span className="kbd-cheatsheet-keys">
                        {row.keys.map((key, i) => (
                          // biome-ignore lint/suspicious/noArrayIndexKey: keys array is static, repeats like "+" are positional
                          <kbd key={`${key}-${i}`} className="kbd-cheatsheet-key">
                            {key}
                          </kbd>
                        ))}
                      </span>
                      <span className="kbd-cheatsheet-label">
                        {row.label}
                        {row.note ? <span className="kbd-cheatsheet-note"> — {row.note}</span> : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  )
}

export default KeyboardCheatsheet
