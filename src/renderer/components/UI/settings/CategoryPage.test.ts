import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CategoryPage } from '@/components/UI/settings/CategoryPage'
import { deviceSetting } from '@/components/UI/settings/registry/defineSetting'
import type { SettingSection } from '@/components/UI/settings/registry/types'

vi.mock('@/utils/remoteMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/remoteMode')>()),
  isRemoteMode: () => false,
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
  vi.restoreAllMocks()
})

describe('CategoryPage', () => {
  const html = () => renderToStaticMarkup(createElement(CategoryPage, { sections: SECTIONS }))

  it('shows each section title, followed by its rows and panels in their order', () => {
    const found = [...html().matchAll(/<h3[^>]*>([^<]*)<|data-(?:setting|panel)="([^"]*)"/g)]
    expect(found.map(([, title, id]) => title ?? id)).toEqual([
      'First',
      'test.one',
      'test.panel',
      'test.two',
      'Second',
      'test.three',
    ])
  })

  it('names each section by its title', () => {
    const titleIds = [...html().matchAll(/<h3 id="([^"]*)"/g)].map(([, id]) => id)
    const sectionNames = [...html().matchAll(/<section[^>]*aria-labelledby="([^"]*)"/g)].map(([, id]) => id)
    expect(new Set(titleIds).size).toBe(2)
    expect(sectionNames).toEqual(titleIds)
  })
})
