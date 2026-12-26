import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ImageryProviderPanelView,
  type ImageryProviderPanelViewProps,
  saveGoogleKey,
  saveProvider,
} from '@/components/UI/settings/panels/ImageryProviderPanel'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'

const html = (props: Partial<ImageryProviderPanelViewProps> = {}) =>
  renderToStaticMarkup(
    createElement(ImageryProviderPanelView, {
      provider: 'cesium',
      googleKey: '',
      remote: false,
      hostNoteId: null,
      ...props,
    }),
  )
const imagery = () => useGlobalSettingsStore.getState().imagery
const { updateImagery } = useGlobalSettingsStore.getState()

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  useGlobalSettingsStore.setState({ ...structuredClone(DEFAULT_GLOBAL_SETTINGS), updateImagery })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the imagery provider panel', () => {
  it('blocks the Google key until Google Maps is the provider', () => {
    expect(html()).toContain('Needs Google Maps imagery')
    expect(html({ provider: 'google' })).not.toContain('Needs Google Maps imagery')
  })

  it('shows the Google key as dots', () => {
    expect(html({ provider: 'google', googleKey: 'made-up' })).toMatch(/<input[^>]*type="password"/)
  })

  it('is read-only in a remote browser, without the key', () => {
    const markup = html({ remote: true })
    expect(markup).toContain('Set on the host PC')
    expect(markup.match(/<input[^>]*type="radio"[^>]*disabled=""/g)).toHaveLength(2)
    expect(markup).not.toContain('type="password"')
  })
})

describe('the imagery provider under a title that says the host PC sets it', () => {
  it('does not say it again, and ties the choice to the title', () => {
    const markup = html({ remote: true, hostNoteId: 'title-note' })
    expect(markup).not.toContain('Set on the host PC')
    expect(markup).toMatch(/aria-describedby="[^"]*title-note"/)
  })
})

describe('saving the imagery provider and its key', () => {
  it('writes each without touching the other', async () => {
    expect(await saveProvider('google')).toBeNull()
    expect(await saveGoogleKey('made-up')).toBeNull()
    expect(imagery()).toMatchObject({ provider: 'google', googleMapsApiKey: 'made-up' })
  })

  it('says what could not be saved, and never logs the key', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    useGlobalSettingsStore.setState({ updateImagery: vi.fn().mockRejectedValue(new Error('disk full')) })
    expect(await saveProvider('google')).toBe('Could not save the imagery provider')
    expect(await saveGoogleKey('made-up')).toBe('Could not save the API key')
    expect(JSON.stringify(error.mock.calls)).not.toContain('made-up')
  })
})
