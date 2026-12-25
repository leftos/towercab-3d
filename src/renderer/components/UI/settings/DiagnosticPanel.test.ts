import { type ChangeEvent, createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DiagnosticPanelView, useDiagnosticImport } from '@/components/UI/settings/DiagnosticPanel'
import { useReplayStore } from '@/stores/replayStore'

type ImportHandler = ReturnType<typeof useDiagnosticImport>

/** Hands out the import handler, which only a component can take from the stores */
function ImportProbe({ onHandler }: { onHandler: (handler: ImportHandler) => void }) {
  onHandler(useDiagnosticImport())
  return null
}

const html = (viewing: boolean, airportIcao: string | null) =>
  renderToStaticMarkup(
    createElement(DiagnosticPanelView, { viewing, airportIcao, onFileChange: vi.fn(), onClear: vi.fn() }),
  )

const buttonTexts = (markup: string) =>
  [...markup.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(([, inner]) => inner.replace(/<[^>]*>/g, ''))

describe('the diagnostic panel', () => {
  it('has only the import button while nothing is imported', () => {
    const markup = html(false, null)
    expect(buttonTexts(markup)).toEqual(['Import Diagnostic'])
    expect(markup).toContain('accept=".tc3d-diag.json"')
    expect(markup).not.toContain('Viewing diagnostic data')
  })

  it('names the airport of an imported file and offers to clear it', () => {
    const markup = html(true, 'KSFO')
    expect(markup).toContain('Viewing diagnostic data (KSFO)')
    expect(buttonTexts(markup)).toEqual(['Import Diagnostic', 'Clear Diagnostic Data'])
  })

  it('leaves the airport out when the file has none', () => {
    expect(html(true, null)).toMatch(/Viewing diagnostic data</)
  })
})

describe('importing a diagnostic file that cannot be used', () => {
  const alert = vi.fn()

  /** Picks a file with the text, as the file input would */
  async function importText(text: () => Promise<string>): Promise<{ value: string }> {
    const onHandler = vi.fn<(handler: ImportHandler) => void>()
    renderToStaticMarkup(createElement(ImportProbe, { onHandler }))
    const target = { files: [{ text }], value: 'picked' }
    await onHandler.mock.calls[0][0]({ target } as unknown as ChangeEvent<HTMLInputElement>)
    return target
  }

  beforeEach(() => {
    alert.mockClear()
    vi.stubGlobal('alert', alert)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it.each([
    ['is not JSON', async () => '{', 'Failed to read diagnostic file: Invalid JSON format'],
    ['is not an object', async () => '5', 'Invalid diagnostic file: not a valid JSON object'],
    ['has another format', async () => '{}', 'Invalid diagnostic file format. Check console for details.'],
    ['cannot be read', () => Promise.reject(new Error('gone')), 'Failed to read diagnostic file: gone'],
  ])('says so when it %s, and clears the picked file', async (_name, text, message) => {
    const target = await importText(text)
    expect(alert).toHaveBeenCalledExactlyOnceWith(message)
    expect(useReplayStore.getState().importedTimeRange).toBeNull()
    expect(target.value).toBe('')
  })
})
