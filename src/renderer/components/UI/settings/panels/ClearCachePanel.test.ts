import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ClearCachePanelView } from '@/components/UI/settings/panels/ClearCachePanel'

const html = (clearing: boolean) =>
  renderToStaticMarkup(createElement(ClearCachePanelView, { clearing, onClear: vi.fn() }))

describe('the clear terrain cache panel', () => {
  it('offers to clear the cache and says when that helps', () => {
    const markup = html(false)
    expect(markup).toContain('<span class="drawer-label">Clear terrain cache</span>')
    expect(markup).toMatch(/<button[^>]*>.*Clear cache<\/button>/)
    expect(markup).not.toContain('aria-disabled')
    expect(markup).toMatch(/class="drawer-hint">[^<]+</)
  })

  it('says it is clearing, and stays focusable, while it is busy', () => {
    const markup = html(true)
    expect(markup).toMatch(/<button[^>]*aria-disabled="true"[^>]*>Clearing\.\.\.<\/button>/)
    expect(markup).not.toContain('disabled=""')
    expect(markup).not.toContain('Clear cache')
  })
})
