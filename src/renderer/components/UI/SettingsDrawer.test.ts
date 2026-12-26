import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, describe, expect, it, vi } from 'vitest'

/** A storage that holds what it is given */
function fakeStorage() {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  }
}

vi.spyOn(console, 'warn').mockImplementation(() => {})
const localStorage = fakeStorage()
vi.stubGlobal('localStorage', localStorage)
vi.stubGlobal('sessionStorage', fakeStorage())
vi.stubGlobal('window', {
  __TAURI_INTERNALS__: {},
  innerWidth: 1600,
  innerHeight: 900,
  location: { search: '' },
  localStorage,
  addEventListener: () => {},
  removeEventListener: () => {},
  matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
})

// Loaded after the window is there, as in the desktop app, where the start values are taken on load
const { default: SettingsDrawer } = await import('@/components/UI/SettingsDrawer')
const { useGlobalSettingsStore } = await import('@/stores/globalSettingsStore')

const drawerHtml = () => renderToStaticMarkup(createElement(SettingsDrawer, { isOpen: true, onClose: () => {} }))
const headerOf = (markup: string) => markup.match(/<header.*?<\/header>/)?.[0] ?? ''
const waitButton = (markup: string) =>
  headerOf(markup).match(/<strong>Settings<\/strong><button[^>]*class="drawer-wait"[^>]*>(.*?)<\/button><button/)?.[1]

describe('the drawer in the desktop app', () => {
  afterAll(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('has the restart button between the title and the close button only while a change waits', () => {
    useGlobalSettingsStore.setState({ renderingBackend: 'd3d11', initialized: true })
    expect(waitButton(drawerHtml())).toBeUndefined()
    useGlobalSettingsStore.setState({ renderingBackend: 'gl' })
    expect(waitButton(drawerHtml())).toMatch(/^<svg.*<\/svg><span>1 change waits for a restart\. Restart now<\/span>$/)
    useGlobalSettingsStore.setState({ renderingBackend: 'd3d11' })
    expect(waitButton(drawerHtml())).toBeUndefined()
  })

  it('marks the category of the changed setting on the rail', () => {
    useGlobalSettingsStore.setState({ renderingBackend: 'gl' })
    const markup = drawerHtml()
    expect(markup.split(', changed settings')).toHaveLength(2)
    expect(markup).toContain('aria-label="Scene, changed settings"')
    expect(markup).toContain('Changed <b>1</b>')
  })
})
