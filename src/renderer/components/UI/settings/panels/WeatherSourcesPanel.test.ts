import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  WeatherSourcesPanelView,
  type WeatherSourcesPanelViewProps,
} from '@/components/UI/settings/panels/WeatherSourcesPanel'
import type { InterpolationSource } from '@/types/weather'

const STATIONS: readonly InterpolationSource[] = [
  { icao: 'KSFO', distanceNM: 4, weight: 0.5 },
  { icao: 'KOAK', distanceNM: 9, weight: 0.5 },
]

const html = (props: Partial<WeatherSourcesPanelViewProps> = {}) =>
  renderToStaticMarkup(
    createElement(WeatherSourcesPanelView, { effectsOn: true, interpolationOn: true, stations: STATIONS, ...props }),
  )

describe('the weather sources panel', () => {
  it('lists the stations blended and their rounded weights', () => {
    expect(html()).toContain('Sources: KSFO (50%), KOAK (50%)')
  })

  it('shows nothing without interpolated weather, or with a single station', () => {
    expect(html({ stations: null })).toBe('')
    expect(html({ stations: STATIONS.slice(0, 1) })).toBe('')
  })

  it('shows nothing while interpolation is off', () => {
    expect(html({ interpolationOn: false })).toBe('')
  })

  it('shows nothing while weather effects are off, since the row above says why', () => {
    expect(html({ effectsOn: false })).toBe('')
  })
})
