import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ReplayPanel, ReplayPanelView, type ReplayPanelViewProps } from '@/components/UI/settings/panels/ReplayPanel'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import type { AircraftDataSource, AircraftTimeline } from '@/types/aircraft-timeline'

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
      { text: 'Export replay', unavailable: false },
      { text: 'Import replay', unavailable: false },
    ])
    expect(markup).toContain('<span class="drawer-label">Replay file</span>')
    expect(markup).toMatch(/\b12 snapshots\b.*\b2\.3 MB/)
    expect(markup).toContain('Save the recording, or open one you exported before.')
    expect(markup).toContain('accept=".json"')
    expect(markup).not.toContain('drawer-notice')
    expect(markup).toMatch(/<p class="drawer-status" role="status"><\/p>/)
  })

  it('cannot export without a recording, and keeps the button focusable', () => {
    const markup = html({ snapshotCount: 0 })
    expect(buttons(markup)[0]).toEqual({ text: 'Export replay', unavailable: true })
    expect(markup).not.toContain('disabled=""')
    expect(markup).toMatch(/\b0 snapshots\b.*\b2\.3 MB/)
  })

  it('gives a reason on the export button only while nothing is recorded', () => {
    expect(html({ snapshotCount: 0 })).toMatch(/<button[^>]* title="[^"]+"[^>]*>(?:(?!<\/button>).)*Export replay</)
    expect(html({ snapshotCount: 1 })).not.toContain('title=')
  })

  it('names the airport of an imported file and offers to clear it', () => {
    const markup = html({ viewing: true, airportIcao: 'KSFO' })
    expect(markup).toMatch(/drawer-notice">[^<]+ \(KSFO\)</)
    expect(buttons(markup).map(({ text }) => text)).toEqual(['Export replay', 'Import replay', 'Close imported replay'])
  })

  it('leaves the airport out when the file has none', () => {
    expect(html({ viewing: true })).toMatch(/drawer-notice">[^<(]+</)
  })

  it('shows why a file was refused as a status line', () => {
    expect(html({ message: 'Failed to read file: gone' })).toContain(
      '<p class="drawer-status drawer-error" role="status">Failed to read file: gone</p>',
    )
  })
})

describe('the estimated size of a full buffer', () => {
  /** The MB the panel names with `counts` aircraft of each source in the timeline store. */
  const estimatedMB = (counts: Partial<Record<AircraftDataSource, number>>): number => {
    const sources = Object.entries(counts).flatMap(([source, count]) => Array.from({ length: count }, () => source))
    // Only the last source is read
    const timelines = sources.map((lastSource, i) => [`TST${i}`, { lastSource }] as [string, AircraftTimeline])
    useAircraftTimelineStore.setState({ timelines: new Map(timelines) })
    const [, named] = renderToStaticMarkup(createElement(ReplayPanel)).match(/uses about ([\d.]+) MB/) ?? []
    return Number(named)
  }

  it('counts a sample a second of each vNAS aircraft and one per VATSIM update of any other, over 15 minutes', () => {
    const megabytes = (samples: number) => (samples * 300) / (1024 * 1024)
    expect(estimatedMB({ vnas: 100, vatsim: 400 })).toBeCloseTo(megabytes(15 * (100 * 60 + 400 * 4)), 1)
    expect(estimatedMB({ realtraffic: 200 })).toBeCloseTo(megabytes(15 * 200 * 4), 1)
  })

  it('assumes 1,500 VATSIM pilots without any aircraft', () => {
    expect(estimatedMB({})).toBe(estimatedMB({ vatsim: 1500 }))
  })
})
