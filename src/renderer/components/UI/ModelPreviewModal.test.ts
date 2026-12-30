import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { ModelInfo } from '@/services/AircraftModelService'

const fakes = vi.hoisted(() => ({ settings: { cesiumIonToken: '' }, remote: false }))
vi.mock('cesium', () => ({}))
vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: (selector: (state: object) => unknown) => selector(fakes.settings),
}))
vi.mock('@/utils/devIonServer', () => ({ setIonAccessToken: vi.fn() }))
vi.mock('@/utils/environmentMap', () => ({ neutralEnvironmentMapOptions: vi.fn() }))
vi.mock('@/utils/remoteMode', () => ({ isRemoteMode: () => fakes.remote }))

import { ModelPreviewModal, NO_TOKEN_TEXT } from '@/components/UI/ModelPreviewModal'

const MODEL = { modelUrl: './b738.glb', matchType: 'exact' } as ModelInfo

describe('the model preview', () => {
  it.each([
    ['desktop', '', ['desktop']],
    ['remote', '', ['remote']],
    ['desktop', 'test-token', []],
    ['remote', 'test-token', []],
  ])('in the %s app with the token "%s" shows the texts %j', (place, token, keys) => {
    fakes.settings.cesiumIonToken = token
    fakes.remote = place === 'remote'

    const page = renderToStaticMarkup(createElement(ModelPreviewModal, { modelInfo: MODEL, onClose: vi.fn() }))

    const shown = Object.entries(NO_TOKEN_TEXT).filter(([, text]) => page.includes(text))
    expect(shown.map(([key]) => key)).toEqual(keys)
    expect(page.includes('model-preview-error')).toBe(token === '')
    expect(page.includes('model-preview-loading')).toBe(token !== '')
  })
})
