import { createElement, type KeyboardEvent, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChangedPage, SearchPage } from '@/components/UI/settings/ResultsPage'
import { isPanel } from '@/components/UI/settings/registry'
import type { PanelItem } from '@/components/UI/settings/registry/types'
import { SearchField } from '@/components/UI/settings/SearchField'
import { catalog } from '@/components/UI/settings/settingSearch'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'
import { isRemoteMode } from '@/utils/remoteMode'

vi.mock('@/utils/remoteMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/remoteMode')>()),
  isRemoteMode: vi.fn(() => false),
}))

// The build puts it in; the Updates panel shows it
vi.stubGlobal('APP_VERSION', '0.0.0')

const ALL = catalog(false)
const onOpen = vi.fn()
const search = (query: string) => renderToStaticMarkup(createElement(SearchPage, { entries: ALL, query, onOpen }))
const changed = () => renderToStaticMarkup(createElement(ChangedPage, { entries: ALL, onOpen }))
const heading = (markup: string) => markup.match(/<h2[^>]*>([^<]*)</)?.[1]
const crumbs = (markup: string) => [...markup.matchAll(/class="drawer-crumb"[^>]*>([^<]*)</g)].map(([, text]) => text)
const rows = (markup: string) => [...markup.matchAll(/data-setting="([^"]*)"/g)].map(([, id]) => id)

beforeEach(() => {
  // The stores warn that this Node run has nothing to save to
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  useSettingsStore.getState().resetToDefaults()
  useGlobalSettingsStore.setState(structuredClone(DEFAULT_GLOBAL_SETTINGS))
})

afterEach(() => {
  vi.mocked(isRemoteMode).mockReturnValue(false)
  vi.restoreAllMocks()
})

describe('the results of a search', () => {
  it('stand under links to their places, with the words marked', () => {
    const markup = search('soft shadows')
    expect(heading(markup)).toBe('2 settings match “soft shadows”')
    expect(rows(markup)).toEqual(['scene.shadows.soft', 'scene.quality.backend'])
    expect(crumbs(markup)).toEqual(['Scene / Shadows', 'Scene / Picture quality'])
    const label = markup.match(/<label[^>]*>(.*?)<\/label>/)?.[1] ?? ''
    expect([...label.matchAll(/<mark>([^<]*)<\/mark>/g)].map(([, text]) => text)).toEqual(['Soft', 'Shadows'])
    expect(label.replace(/<[^>]*>/g, '')).toBe('Soft Shadows')
  })

  it('are counted in the singular when there is one', () => {
    expect(heading(search('skip generic vmr'))).toBe('1 setting matches “skip generic vmr”')
  })

  it('name the expert settings apart, each with its tag', () => {
    const markup = search('polygon offset')
    expect(heading(markup)).toBe('2 settings match “polygon offset”')
    expect(markup).toContain('Expert settings that match')
    expect(markup.match(/drawer-tag-expert/g)).toHaveLength(2)
  })

  it('say when nothing matches, and what to try', () => {
    const markup = search('qqq')
    expect(heading(markup)).toBe('Nothing matches “qqq”')
    expect(markup).toContain('Try a plainer word, such as dark, blurry, label or fps.')
    expect(markup).not.toContain('<section')
  })

  it('say on each shared row in a remote browser that the host PC sets it', () => {
    vi.mocked(isRemoteMode).mockReturnValue(true)
    expect(search('hue shift')).toContain('Set on the host PC')
  })
})

describe('a panel among the results', () => {
  const panels = ALL.filter(({ item }) => isPanel(item))
  const found = (item: PanelItem) => {
    const entries = panels.filter((entry) => entry.item === item)
    return renderToStaticMarkup(createElement(SearchPage, { entries, query: item.label, onOpen }))
  }
  const labelsIn = (markup: string) =>
    [...markup.matchAll(/<(p|span|label) class="drawer-label[^>]*>(.*?)<\/\1>/g)].map(([, , text]) =>
      text.replace(/<[^>]*>/g, ''),
    )
  /** An empty panel's element, with the line after it that the stylesheet shows only then */
  const EMPTY = /data-panel-id="[^"]*"><\/div><p class="drawer-panel-none">Nothing to show at the moment<\/p>/

  it.each(panels.map(({ item }) => [item.id, item as PanelItem] as const))('%s shows its label once', (_id, item) => {
    expect(labelsIn(found(item)).filter((label) => label === item.label)).toHaveLength(1)
  })

  it('that draws nothing says so, and only two can', () => {
    const empty = panels.filter(({ item }) => EMPTY.test(found(item as PanelItem))).map(({ item }) => item.id)
    expect(empty).toEqual(['scene.quality.activeRenderer', 'weather.report.sources'])
  })
})

describe('the changed settings', () => {
  const changeHue = () => {
    const { imagery } = useGlobalSettingsStore.getState()
    useGlobalSettingsStore.setState({
      imagery: { ...imagery, cesiumAdjustments: { ...imagery.cesiumAdjustments, hueShift: 45 } },
    })
  }

  it('are said to be none when everything is at its default', () => {
    expect(heading(changed())).toBe('Everything is at its default')
    expect(rows(changed())).toEqual([])
  })

  it('of all categories are shown, advanced ones too, under one reset for each section', () => {
    changeHue()
    useSettingsStore.getState().updateGraphicsSettings({ shadowDarkness: 0.6, shadowPolygonOffsetUnits: 9 })
    const markup = changed()
    expect(heading(markup)).toBe('Changed from default')
    expect(crumbs(markup)).toEqual(['Connections / Imagery', 'Scene / Shadows'])
    expect(rows(markup)).toEqual([
      'connections.imagery.hueShift',
      'scene.shadows.darkness',
      'scene.shadows.offsetUnits',
    ])
    expect(markup.match(/Reset section/g)).toHaveLength(2)
  })

  it('have no reset in a remote browser for a section the host PC sets', () => {
    vi.mocked(isRemoteMode).mockReturnValue(true)
    changeHue()
    expect(rows(changed())).toEqual(['connections.imagery.hueShift'])
    expect(changed()).not.toContain('Reset section')
  })
})

describe('Escape in the search field', () => {
  const press = (value: string) => {
    const onChange = vi.fn()
    const field = SearchField({ value, onChange }) as ReactElement<{
      children: ReactElement<Record<string, unknown>>[]
    }>
    const input = field.props.children[1]
    const event = { key: 'Escape', nativeEvent: {}, preventDefault: vi.fn(), stopPropagation: vi.fn() }
    const handler = input.props.onKeyDown as (e: KeyboardEvent) => void
    handler(event as unknown as KeyboardEvent)
    return { onChange, event, owns: 'data-owns-escape' in input.props && input.props['data-owns-escape'] }
  }

  it('clears a filled field, which keeps the key from the drawer', () => {
    const { onChange, event, owns } = press('fog')
    expect(onChange).toHaveBeenCalledWith('')
    expect(event.preventDefault).toHaveBeenCalled()
    expect(owns).toBe(true)
  })

  it('is left to the drawer in an empty field', () => {
    const { onChange, event, owns } = press('')
    expect(onChange).not.toHaveBeenCalled()
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(owns).toBeFalsy()
  })
})
