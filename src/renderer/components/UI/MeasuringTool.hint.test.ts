import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

const fakeStore = vi.hoisted(() => (state: Record<string, unknown>) => {
  const hook = <T>(selector: (snapshot: Record<string, unknown>) => T): T => selector(state)
  return Object.assign(hook, { getState: () => state })
})

vi.mock('@/stores/measureStore', () => ({
  useMeasureStore: fakeStore({
    isActive: false,
    measurements: [{ id: 'a', distanceMeters: 100 }],
    pendingPoint: null,
    previewPoint: null,
    previewDistance: null,
  }),
}))

import MeasuringTool from '@/components/UI/MeasuringTool'

describe('the hint to remove a measurement by right-click', () => {
  it.each([
    ['a mouse', false, true],
    ['a finger', true, false],
  ])('with %s as the main pointer', (_case, coarse, shown) => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: coarse }) })

    const markup = renderToStaticMarkup(createElement(MeasuringTool, { cesiumViewer: null }))

    expect(markup).toContain('measuring-item-number')
    expect(markup.includes('measuring-item-hint')).toBe(shown)
  })
})
