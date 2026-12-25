import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DrawerRail } from '@/components/UI/settings/DrawerRail'

const buttons = (html: string) => html.match(/<button[^>]*>/g) ?? []

describe('DrawerRail', () => {
  const html = renderToStaticMarkup(createElement(DrawerRail, { current: 'graphics', onSelect: () => {} }))

  it('has a named button with a tooltip for each category, in order', () => {
    const names = [
      'General',
      'Configuration',
      'Traffic &amp; Labels',
      'Aircraft Models',
      'Graphics',
      'Weather',
      'Camera &amp; Input',
      'Storage &amp; Replay',
      'Mods',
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
    expect(current[0]).toContain('aria-label="Graphics"')
  })
})
