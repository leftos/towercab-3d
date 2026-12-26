import { describe, expect, it } from 'vitest'
import { keptIds, pageContent, sectionScope } from '@/components/UI/settings/pageRules'
import { deviceSetting, sharedSetting } from '@/components/UI/settings/registry/defineSetting'
import type { PanelItem, SectionItem, SettingInfo, SettingSection } from '@/components/UI/settings/registry/types'

const device = (id: string, info: Partial<SettingInfo> = {}) =>
  deviceSetting({
    id,
    label: id,
    fileKeys: 'machine',
    ...info,
    get: (settings) => settings.graphics.enableHdr,
    set: (store, enableHdr) => store.updateGraphicsSettings({ enableHdr }),
    control: { kind: 'toggle' },
  })

const shared = (id: string, info: Partial<SettingInfo> = {}) =>
  sharedSetting({
    id,
    label: id,
    fileKeys: 'machine',
    ...info,
    get: (settings) => settings.display.showAirborneTraffic,
    set: (store, showAirborneTraffic) => store.updateDisplay({ showAirborneTraffic }),
    control: { kind: 'toggle' },
  })

const Nothing = () => null
const panel = (id: string): PanelItem => ({ kind: 'panel', id, label: id, Component: Nothing })

describe('sectionScope', () => {
  it.each<[string, readonly SectionItem[], 'device' | 'shared' | null]>([
    ['every setting is shared', [shared('a'), shared('b')], 'shared'],
    ["every setting is this device's", [device('a'), device('b')], 'device'],
    ['most settings are shared', [shared('a'), shared('b'), device('c')], 'shared'],
    ["most settings are this device's", [shared('a'), device('b'), device('c')], 'device'],
    ['the settings are split evenly', [shared('a'), device('b')], 'device'],
    ['panels stand among the settings', [panel('p'), panel('q'), shared('a')], 'shared'],
    ['there are only panels', [panel('p')], null],
  ])('when %s', (_name, items, expected) => {
    expect(sectionScope(items)).toBe(expected)
  })
})

describe('pageContent', () => {
  const SECTIONS: readonly SettingSection[] = [
    { title: 'Mixed', items: [device('plain'), device('expert', { advanced: true }), panel('panel')] },
    { title: 'Experts', items: [shared('one', { advanced: true }), shared('two', { advanced: true })] },
    { title: 'Desktop', items: [device('desktop', { tauriOnly: true, advanced: true })] },
  ]
  const page = (view: { showAdvanced?: boolean; remote?: boolean; changed?: string[] }) => {
    const { showAdvanced = false, remote = false, changed = [] } = view
    const { sections, hidden } = pageContent(SECTIONS, { showAdvanced, remote, changed: new Set(changed) })
    return {
      rows: sections.map(({ title, items }) => [title, ...items.map((item) => item.id)]),
      hidden: hidden.map((def) => def.id),
    }
  }

  it('leaves out the advanced rows, and a section that has nothing else, while the switch is off', () => {
    expect(page({})).toEqual({ rows: [['Mixed', 'plain', 'panel']], hidden: ['expert', 'one', 'two', 'desktop'] })
  })

  it('leaves nothing out while the switch is on', () => {
    expect(page({ showAdvanced: true })).toEqual({
      rows: [
        ['Mixed', 'plain', 'expert', 'panel'],
        ['Experts', 'one', 'two'],
        ['Desktop', 'desktop'],
      ],
      hidden: [],
    })
  })

  it('keeps a changed advanced row, with its section', () => {
    expect(page({ changed: ['two'] })).toEqual({
      rows: [
        ['Mixed', 'plain', 'panel'],
        ['Experts', 'two'],
      ],
      hidden: ['expert', 'one', 'desktop'],
    })
  })

  it('neither shows nor counts in a remote browser what works only in the desktop app', () => {
    expect(page({ remote: true }).hidden).toEqual(['expert', 'one', 'two'])
    expect(page({ remote: true, showAdvanced: true }).rows.map(([title]) => title)).toEqual(['Mixed', 'Experts'])
  })

  it('gives a section the scope of all its rows, the ones left out too', () => {
    const items = [device('plain'), shared('one', { advanced: true }), shared('two', { advanced: true })]
    const { sections } = pageContent([{ title: 'Section', items }], {
      showAdvanced: false,
      remote: false,
      changed: new Set(),
    })
    expect(sections.map(({ scope }) => scope)).toEqual(['shared'])
  })
})

describe('keptIds', () => {
  const kept = { epoch: false, ids: ['a'] }

  it('keeps a row that is no longer changed, so that a reset does not take it away', () => {
    expect(keptIds(kept, [], false)).toBe(kept)
  })

  it('adds a row that has become changed', () => {
    expect(keptIds(kept, ['b', 'a'], false).ids).toEqual(['a', 'b'])
  })

  it('starts over once the switch has been used', () => {
    expect(keptIds(kept, ['b'], true)).toEqual({ epoch: true, ids: ['b'] })
  })
})
