import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DrawerRail } from '@/components/UI/settings/DrawerRail'
import type { RegistryPageId } from '@/components/UI/settings/registry/pages'

const buttons = (html: string) => html.match(/<button[^>]*>/g) ?? []

describe('DrawerRail', () => {
  const rail = (...changed: RegistryPageId[]) =>
    renderToStaticMarkup(createElement(DrawerRail, { current: 'scene', changed: new Set(changed), onSelect: () => {} }))
  const html = rail()

  it('has a named button with a tooltip for each category, in order', () => {
    const names = [
      'General',
      'Connections',
      'Traffic &amp; datablocks',
      'Aircraft models',
      'Scene',
      'Weather',
      'Camera &amp; input',
      'Storage &amp; replay',
      'Developer',
      'About',
    ]
    const attributes = (name: string) => buttons(html).map((button) => button.match(` ${name}="([^"]*)"`)?.[1])
    expect(attributes('title')).toEqual(names)
    expect(attributes('aria-label')).toEqual(names)
  })

  it('marks only the open category as current', () => {
    const current = buttons(html).filter((button) => button.includes('aria-current'))
    expect(current).toHaveLength(1)
    expect(current[0]).toContain('aria-label="Scene"')
  })

  it('marks a category with changed settings by a dot and in its name, and no other', () => {
    const markup = rail('weather')
    const marked = markup.split('</button>').filter((button) => button.includes('settings-rail-dot'))
    expect(marked).toHaveLength(1)
    expect(marked[0]).toContain('aria-label="Weather, changed settings"')
    expect(marked[0]).toContain('title="Weather"')
    expect(markup.split(', changed settings')).toHaveLength(2)
    expect(html).not.toContain('settings-rail-dot')
  })
})
