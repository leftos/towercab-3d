import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DrawerRail } from '@/components/UI/settings/DrawerRail'

const buttons = (html: string) => html.match(/<button[^>]*>/g) ?? []

describe('DrawerRail', () => {
  const html = renderToStaticMarkup(createElement(DrawerRail, { current: 'graphics', onSelect: () => {} }))

  it('has a named button with a tooltip for each of the eight categories, in order', () => {
    const names = ['Configuration', 'Aircraft', 'Graphics', 'Controls', 'Performance', 'Mods', 'Advanced', 'About']
    expect(buttons(html)).toHaveLength(8)
    buttons(html).forEach((button, i) => {
      expect(button).toContain(`title="${names[i]}`)
      expect(button).toContain(`aria-label="${names[i]}`)
    })
  })

  it('marks only the open category as current', () => {
    const current = buttons(html).filter((button) => button.includes('aria-current'))
    expect(current).toHaveLength(1)
    expect(current[0]).toContain('aria-label="Graphics &amp; Weather"')
  })
})
