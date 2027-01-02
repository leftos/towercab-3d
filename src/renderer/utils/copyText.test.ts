import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { copyText } from '@/utils/copyText'

const TEXT = 'Setup: 1 view'

/** A page without a clipboard, whose copy command copies what is selected when it is allowed to */
function stubPage(isCopyAllowed: boolean) {
  const page = { copied: '', onPage: 0 }
  const canvas = {
    focus: () => {
      document.activeElement = canvas
    },
  }
  const document = {
    activeElement: canvas as object,
    createElement: () => {
      const area = {
        value: '',
        style: {},
        focus: () => {
          document.activeElement = area
        },
        setSelectionRange: vi.fn(),
        remove: () => void page.onPage--,
      }
      return area
    },
    body: { appendChild: () => void page.onPage++ },
    execCommand: () => {
      if (isCopyAllowed) page.copied = (document.activeElement as { value: string }).value
      return isCopyAllowed
    },
  }
  vi.stubGlobal('navigator', {})
  vi.stubGlobal('document', document)
  return { page, document, canvas }
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('copying a text', () => {
  it('gives it to the clipboard', async () => {
    const writeText = vi.fn(() => Promise.resolve())
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    expect(await copyText(TEXT)).toBe(true)
    expect(writeText).toHaveBeenCalledWith(TEXT)
  })

  it('tells when the clipboard refuses, and logs why', async () => {
    vi.stubGlobal('navigator', { clipboard: { writeText: () => Promise.reject(new Error('no')) } })
    expect(await copyText(TEXT)).toBe(false)
    expect(console.error).toHaveBeenCalledOnce()
  })

  it.each([
    { isCopyAllowed: true, copied: TEXT },
    { isCopyAllowed: false, copied: '' },
  ])('without a clipboard uses the copy command: $isCopyAllowed', async ({ isCopyAllowed, copied }) => {
    const { page, document, canvas } = stubPage(isCopyAllowed)
    expect(await copyText(TEXT)).toBe(isCopyAllowed)
    expect(page).toEqual({ copied, onPage: 0 })
    expect(document.activeElement).toBe(canvas)
  })
})

/** A page without a clipboard whose focus is in a frame, with a selection of its own already */
function stubFramedPage(selectionCopy: 'allowed' | 'refused' | 'throws', isAreaCopyAllowed = true) {
  const page = { copied: '', onPage: 0, areaFocuses: 0 }
  const frame = {
    tagName: 'IFRAME',
    focus: () => {
      document.activeElement = frame
    },
  }
  const held = { name: 'held' }
  let ranges: object[] = [held]
  const selection = {
    get rangeCount() {
      return ranges.length
    },
    getRangeAt: (index: number) => ranges[index],
    removeAllRanges: () => {
      ranges = []
    },
    addRange: (range: object) => void ranges.push(range),
  }
  const listeners = new Set<(event: object) => void>()
  const copySelection = () => {
    if (selectionCopy === 'throws') throw new Error('no copying')
    if (selectionCopy === 'refused') return false
    const setData = (_type: string, value: string) => {
      page.copied = value
    }
    for (const listener of listeners) listener({ clipboardData: { setData }, preventDefault: () => {} })
    return true
  }
  const document = {
    activeElement: frame as object,
    createElement: () => {
      const element = {
        value: '',
        style: {},
        focus: () => {
          page.areaFocuses++
          document.activeElement = element
        },
        setSelectionRange: vi.fn(),
        remove: () => void page.onPage--,
      }
      return element
    },
    createRange: () => ({ selectNodeContents: vi.fn() }),
    body: { appendChild: () => void page.onPage++ },
    addEventListener: (_type: string, listener: (event: object) => void) => void listeners.add(listener),
    removeEventListener: (_type: string, listener: (event: object) => void) => void listeners.delete(listener),
    execCommand: () => {
      if (document.activeElement === frame) return copySelection()
      if (isAreaCopyAllowed) page.copied = (document.activeElement as { value: string }).value
      return isAreaCopyAllowed
    },
  }
  vi.stubGlobal('navigator', {})
  vi.stubGlobal('document', document)
  vi.stubGlobal('window', { getSelection: () => selection })
  const leftovers = () => ({ onPage: page.onPage, listeners: listeners.size, ranges })
  return { page, document, frame, leftovers, clean: { onPage: 0, listeners: 0, ranges: [held] } }
}

describe('copying while a frame has the focus', () => {
  it('copies without moving the focus', async () => {
    const { page, document, frame, leftovers, clean } = stubFramedPage('allowed')
    expect(await copyText(TEXT)).toBe(true)
    expect(page).toMatchObject({ copied: TEXT, areaFocuses: 0 })
    expect(document.activeElement).toBe(frame)
    expect(leftovers()).toEqual(clean)
  })

  it.each(['refused', 'throws'] as const)('falls back to the text area when the copy is %s', async (outcome) => {
    const { page, document, frame, leftovers, clean } = stubFramedPage(outcome)
    expect(await copyText(TEXT)).toBe(true)
    expect(page).toMatchObject({ copied: TEXT, areaFocuses: 1 })
    expect(document.activeElement).toBe(frame)
    expect(leftovers()).toEqual(clean)
  })

  it('leaves nothing behind when both ways fail', async () => {
    const { leftovers, clean } = stubFramedPage('throws', false)
    expect(await copyText(TEXT)).toBe(false)
    expect(leftovers()).toEqual(clean)
  })
})
