/** Copies through a hidden text area, the only way in a page that is not secure (plain http on the local network) */
function copyThroughTextArea(text: string): void {
  const focused = document.activeElement as HTMLElement | null
  const area = document.createElement('textarea')
  area.value = text
  // Read-only, so that a tablet does not open its keyboard for it
  area.readOnly = true
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  try {
    area.focus({ preventScroll: true })
    area.setSelectionRange(0, text.length)
    if (!document.execCommand('copy')) throw new Error('the browser refused the copy command')
  } finally {
    area.remove()
    focused?.focus?.({ preventScroll: true })
  }
}

/**
 * Copies a text from a selection of its own, which leaves the focus where it is. A frame that loses the focus is
 * told so, and an inset's frame closes its zoom on that.
 *
 * @returns Whether the browser ran the copy command
 */
function copyThroughSelection(text: string): boolean {
  const selection = window.getSelection()
  if (!selection) return false
  const held = Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index))
  const span = document.createElement('span')
  span.textContent = text
  span.style.position = 'fixed'
  span.style.left = '-9999px'
  const onCopy = (event: ClipboardEvent) => {
    event.clipboardData?.setData('text/plain', text)
    event.preventDefault()
  }
  try {
    document.body.appendChild(span)
    const range = document.createRange()
    range.selectNodeContents(span)
    selection.removeAllRanges()
    selection.addRange(range)
    document.addEventListener('copy', onCopy, { once: true })
    return document.execCommand('copy')
  } catch (error) {
    console.debug('[Clipboard] Could not copy from a selection:', error)
    return false
  } finally {
    document.removeEventListener('copy', onCopy)
    selection.removeAllRanges()
    for (const range of held) selection.addRange(range)
    span.remove()
  }
}

/** Copies where the page has no clipboard, trying first to leave a focused frame its focus */
function copyWithoutClipboard(text: string): void {
  if (document.activeElement?.tagName === 'IFRAME' && copyThroughSelection(text)) return
  copyThroughTextArea(text)
}

/**
 * Puts a text on the clipboard. Call it straight from a click or a key press, which browsers ask for.
 *
 * @param text - The text to copy
 * @returns Whether the text is on the clipboard; why not is in the log
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) await navigator.clipboard.writeText(text)
    else copyWithoutClipboard(text)
    return true
  } catch (error) {
    console.error('[Clipboard] Could not copy:', error)
    return false
  }
}
