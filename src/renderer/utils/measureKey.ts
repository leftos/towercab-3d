/** The parts of a key event that decide whether it toggles the measuring tool */
export type MeasureKeyEvent = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey' | 'repeat'>

/**
 * Whether a key press toggles the measuring tool: M on its own, pressed rather than held.
 *
 * @param event - The keydown event
 * @returns True for m or M (caps lock) without a modifier, and not for a held key's repeats
 */
export function isMeasureToggleKey(event: MeasureKeyEvent): boolean {
  const key = event.key.toLowerCase()
  const isModified = event.ctrlKey || event.altKey || event.metaKey || event.shiftKey
  return key === 'm' && !isModified && !event.repeat
}
