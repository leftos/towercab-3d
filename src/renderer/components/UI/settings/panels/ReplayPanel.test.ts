import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ReplayPanelView, type ReplayPanelViewProps } from '@/components/UI/settings/panels/ReplayPanel'

const html = (props: Partial<ReplayPanelViewProps> = {}) =>
  renderToStaticMarkup(
    createElement(ReplayPanelView, {
      snapshotCount: 12,
      bufferMB: 2.2888,
      viewing: false,
      airportIcao: null,
      message: null,
      onExport: vi.fn(),
      onFileChange: vi.fn(),
      onClear: vi.fn(),
      ...props,
    }),
  )

const buttons = (markup: string) =>
  [...markup.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, attributes, inner]) => ({
    text: inner.replace(/<[^>]*>/g, ''),
    unavailable: attributes.includes('aria-disabled="true"'),
  }))

describe('the replay file panel', () => {
  it('offers export and import, and says what is recorded', () => {
    const markup = html()
    expect(buttons(markup)).toEqual([
      { text: 'Export Replay', unavailable: false },
      { text: 'Import Replay', unavailable: false },
    ])
    expect(markup).toContain('<span class="drawer-label">Replay File</span>')
    expect(markup).toContain('Recording now: 12 snapshots. A full buffer uses about 2.3 MB.')
    expect(markup).toContain('Save the recording, or open one you exported before.')
    expect(markup).toContain('accept=".json"')
    expect(markup).not.toContain('Viewing imported data')
    expect(markup).toMatch(/<p class="drawer-status" role="status"><\/p>/)
  })

  it('cannot export without a recording, and keeps the button focusable', () => {
    const markup = html({ snapshotCount: 0 })
    expect(buttons(markup)[0]).toEqual({ text: 'Export Replay', unavailable: true })
    expect(markup).not.toContain('disabled=""')
    expect(markup).toContain('Recording now: 0 snapshots. A full buffer uses about 2.3 MB.')
  })

  it('names the airport of an imported file and offers to clear it', () => {
    const markup = html({ viewing: true, airportIcao: 'KSFO' })
    expect(markup).toContain('Viewing imported data (KSFO)')
    expect(buttons(markup).map(({ text }) => text)).toEqual(['Export Replay', 'Import Replay', 'Clear Imported Data'])
  })

  it('leaves the airport out when the file has none', () => {
    expect(html({ viewing: true })).toMatch(/Viewing imported data</)
  })

  it('shows why a file was refused as a status line', () => {
    expect(html({ message: 'Failed to read file: gone' })).toContain(
      '<p class="drawer-status drawer-error" role="status">Failed to read file: gone</p>',
    )
  })
})
