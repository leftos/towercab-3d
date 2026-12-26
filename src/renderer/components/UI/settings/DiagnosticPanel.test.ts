import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { DiagnosticPanelView } from '@/components/UI/settings/DiagnosticPanel'

const html = (viewing: boolean, airportIcao: string | null, message: string | null = null) =>
  renderToStaticMarkup(
    createElement(DiagnosticPanelView, { viewing, airportIcao, message, onFileChange: vi.fn(), onClear: vi.fn() }),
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

  it('shows why a file was refused as a status line, which is empty before', () => {
    expect(html(false, null)).toMatch(/<p class="drawer-status" role="status"><\/p>/)
    expect(html(false, null, 'Failed to read diagnostic file: gone')).toContain(
      '<p class="drawer-status drawer-error" role="status">Failed to read diagnostic file: gone</p>',
    )
  })
})
