import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  MetarPanelView,
  type MetarPanelViewProps,
  WEATHER_EFFECTS_REASON,
} from '@/components/UI/settings/panels/MetarPanel'

const REPORT: MetarPanelViewProps['report'] = {
  flightCategory: 'VFR',
  visibilitySm: 10,
  clouds: [
    { cover: 'FEW', base: 2000 },
    { cover: 'SCT', base: 5000 },
  ],
}

const html = (props: Partial<MetarPanelViewProps> = {}) =>
  renderToStaticMarkup(createElement(MetarPanelView, { effectsOn: true, loading: false, report: REPORT, ...props }))

describe('the METAR panel', () => {
  it('shows the flight category, visibility and cloud layers of the report', () => {
    const markup = html()
    expect(markup).toMatch(/<strong>VFR<\/strong>[^<]* 10 SM/)
    expect(markup).toContain(' | FEW020 SCT050')
  })

  it('leaves the clouds out when the report has none', () => {
    expect(html({ report: { ...REPORT, clouds: [] } })).not.toContain('|')
  })

  it('says the weather is loading while the first report is fetched', () => {
    expect(html({ loading: true })).toContain('Loading weather...')
  })

  it('says there is no data when no report has arrived', () => {
    expect(html({ report: null })).toMatch(/class="no-data">[^<]+</)
  })

  it('says what it needs in place of the report while weather effects are off', () => {
    const markup = html({ effectsOn: false })
    expect(markup).toContain(WEATHER_EFFECTS_REASON)
    expect(markup).not.toContain('VFR')
  })
})
