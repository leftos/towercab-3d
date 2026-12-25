import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CategoryPage, CategoryPageView } from '@/components/UI/settings/CategoryPage'
import { deviceSetting, sharedSetting } from '@/components/UI/settings/registry/defineSetting'
import type { PanelItem, SectionItem, SettingSection } from '@/components/UI/settings/registry/types'
import { useSettingsStore } from '@/stores/settingsStore'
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
  useSettingsStore.getState().resetToDefaults()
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

const sharedToggle = (id: string) =>
  sharedSetting({
    id,
    label: id,
    get: (settings) => settings.display.showAirborneTraffic,
    set: (store, showAirborneTraffic) => store.updateDisplay({ showAirborneTraffic }),
    control: { kind: 'toggle' },
  })

/** The tag beside a section's title, or on a row, without its icon */
const tagIn = (markup: string | undefined) =>
  markup?.match(/<span id="[^"]*-scope"[^>]*>(?:<svg.*?<\/svg>)?([^<]*)</)?.[1] ?? null

/** The scope tag of the one section's title, and those of its rows by id */
function tagsOf(items: readonly SectionItem[], remote: boolean) {
  vi.mocked(isRemoteMode).mockReturnValue(remote)
  const markup = renderToStaticMarkup(createElement(CategoryPage, { sections: [{ title: 'Section', items }] }))
  const [head, ...rows] = markup.split(/(?=<div[^>]*data-setting=)/)
  return {
    title: tagIn(head),
    rows: Object.fromEntries(rows.map((row) => [row.match(/data-setting="([^"]*)"/)?.[1], tagIn(row)])),
    markup,
  }
}

describe('who a section and its rows are for', () => {
  const panel: PanelItem = { kind: 'panel', id: 'p', label: 'P', Component: SharedPanel }
  const allShared = [sharedToggle('s1'), sharedToggle('s2')]
  const allDevice = [toggle('d1'), toggle('d2')]
  const mostlyShared = [sharedToggle('s1'), sharedToggle('s2'), toggle('d1')]
  const tie = [sharedToggle('s1'), toggle('d1')]
  const HOST = 'Set on the host PC'

  it.each<[string, readonly SectionItem[], boolean, string | null, Record<string, string | null>]>([
    ['all shared, desktop', allShared, false, 'All devices', { s1: null, s2: null }],
    ['all shared, remote', allShared, true, HOST, { s1: null, s2: null }],
    ['all device, desktop', allDevice, false, 'This device', { d1: null, d2: null }],
    ['all device, remote', allDevice, true, 'This device', { d1: null, d2: null }],
    ['mostly shared, desktop', mostlyShared, false, 'All devices', { s1: null, s2: null, d1: 'This device' }],
    ['mostly shared, remote', mostlyShared, true, HOST, { s1: null, s2: null, d1: 'This device' }],
    ['a tie, desktop', tie, false, 'This device', { s1: 'All devices', d1: null }],
    ['a tie, remote', tie, true, 'This device', { s1: HOST, d1: null }],
    ['panels only, desktop', [panel], false, null, {}],
    ['panels only, remote', [panel], true, null, {}],
  ])('%s', (_name, items, remote, title, rows) => {
    expect(tagsOf(items, remote)).toMatchObject({ title, rows })
  })

  it('says once in a remote browser that the host sets a shared section, and ties its controls to it', () => {
    const { markup } = tagsOf(allShared, true)
    expect(markup.split(HOST)).toHaveLength(2)
    const noteId = markup.match(/<span id="([^"]*-scope)"/)?.[1]
    const described = [...markup.matchAll(/<input[^>]*aria-describedby="([^"]*)"[^>]*disabled=""/g)]
    expect(described.map(([, ids]) => ids.split(' ').includes(noteId ?? ''))).toEqual([true, true])
  })
})

describe('the advanced settings of a page', () => {
  const expert = (id: string) => ({ ...toggle(id), advanced: true })
  const page = (items: readonly SectionItem[]) =>
    renderToStaticMarkup(createElement(CategoryPage, { sections: [{ title: 'Section', items }] }))
  const buttonOf = (markup: string) => markup.match(/class="drawer-more"[^>]*>([^<]*)</)?.[1]

  it('are counted by the button that shows them', () => {
    expect(buttonOf(page([toggle('a')]))).toBeUndefined()
    expect(buttonOf(page([toggle('a'), expert('b')]))).toBe('Show 1 advanced setting here')
    expect(buttonOf(page([toggle('a'), expert('b'), expert('c')]))).toBe('Show 2 advanced settings here')
  })

  it('are all shown, without the button, once the switch is on', () => {
    const sections = [{ title: 'Section', items: [toggle('a'), expert('b')] }]
    const markup = renderToStaticMarkup(createElement(CategoryPageView, { sections, showAdvanced: true }))
    expect(shown(markup)).toEqual(['Section', 'a', 'b'])
    expect(buttonOf(markup)).toBeUndefined()
  })

  it('show one that is changed while the switch is off', () => {
    const { graphics, updateGraphicsSettings } = useSettingsStore.getState()
    updateGraphicsSettings({ enableHdr: !graphics.enableHdr })
    const markup = page([expert('b')])
    expect(shown(markup)).toEqual(['Section', 'b'])
    expect(buttonOf(markup)).toBeUndefined()
  })
})
