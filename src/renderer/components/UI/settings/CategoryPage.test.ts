import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CategoryPage } from '@/components/UI/settings/CategoryPage'
import { deviceSetting } from '@/components/UI/settings/registry/defineSetting'
import type { PanelItem, SettingSection } from '@/components/UI/settings/registry/types'
import { isRemoteMode } from '@/utils/remoteMode'

vi.mock('@/utils/remoteMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/remoteMode')>()),
  isRemoteMode: vi.fn(() => false),
}))

const toggle = (id: string) =>
  deviceSetting({
    id,
    label: id,
    get: (settings) => settings.graphics.enableHdr,
    set: (store, enableHdr) => store.updateGraphicsSettings({ enableHdr }),
    control: { kind: 'toggle' },
  })

const SECTIONS: readonly SettingSection[] = [
  {
    title: 'First',
    items: [
      toggle('test.one'),
      {
        kind: 'panel',
        id: 'test.panel',
        label: 'Panel',
        Component: () => createElement('div', { 'data-panel': 'test.panel' }),
      },
      toggle('test.two'),
    ],
  },
  { title: 'Second', items: [toggle('test.three')] },
]

beforeEach(() => {
  // The stores warn that this Node run has nothing to save to
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.mocked(isRemoteMode).mockReturnValue(false)
  vi.restoreAllMocks()
})

/** The titles, rows and panels of a page, in the order it shows them */
const shown = (markup: string) =>
  [...markup.matchAll(/<h3[^>]*>([^<]*)<|data-(?:setting|panel)="([^"]*)"/g)].map(([, title, id]) => title ?? id)

describe('CategoryPage', () => {
  const html = () => renderToStaticMarkup(createElement(CategoryPage, { sections: SECTIONS }))

  it('shows each section title, followed by its rows and panels in their order', () => {
    expect(shown(html())).toEqual(['First', 'test.one', 'test.panel', 'test.two', 'Second', 'test.three'])
  })

  it('names each section by its title', () => {
    const titleIds = [...html().matchAll(/<h3 id="([^"]*)"/g)].map(([, id]) => id)
    const sectionNames = [...html().matchAll(/<section[^>]*aria-labelledby="([^"]*)"/g)].map(([, id]) => id)
    expect(new Set(titleIds).size).toBe(2)
    expect(sectionNames).toEqual(titleIds)
  })
})

const DesktopPanel = () => createElement('div', { 'data-panel': 'desktop' })
const SharedPanel = () => createElement('div', { 'data-panel': 'shared' })

describe('panels and rows for the desktop app alone', () => {
  const desktop: PanelItem = {
    kind: 'panel',
    id: 'test.desktop',
    label: 'Desktop',
    tauriOnly: true,
    Component: DesktopPanel,
  }
  const shared: PanelItem = { kind: 'panel', id: 'test.shared', label: 'Shared', Component: SharedPanel }
  const hostRow = { ...toggle('test.hostRow'), tauriOnly: true }
  const sections: readonly SettingSection[] = [
    { title: 'Mixed', items: [toggle('test.row'), hostRow, desktop, shared] },
    { title: 'Desktop', items: [desktop] },
  ]
  const page = () => shown(renderToStaticMarkup(createElement(CategoryPage, { sections })))

  it('are shown in the desktop app', () => {
    expect(page()).toEqual(['Mixed', 'test.row', 'test.hostRow', 'desktop', 'shared', 'Desktop', 'desktop'])
  })

  it('are left out in a remote browser, with the title of a section that has nothing else', () => {
    vi.mocked(isRemoteMode).mockReturnValue(true)
    expect(page()).toEqual(['Mixed', 'test.row', 'shared'])
  })
})
