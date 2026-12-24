import { describe, expect, it } from 'vitest'
import { createMainViewport, normalizeLoadedViewports } from '@/stores/viewport/viewportHelpers'
import type { Viewport } from '@/types'

const viewport = (id: string): Viewport => ({ ...createMainViewport(), id, label: id })

describe('normalizeLoadedViewports', () => {
  it.each<[string, string[], string | undefined, string]>([
    ['keeps the main viewport active', ['main'], 'main', 'main'],
    ['falls back to main when the saved inset is missing', ['main'], 'inset-1', 'main'],
    ['keeps an existing inset active', ['main', 'inset-1'], 'inset-1', 'inset-1'],
    ['renames an old main id and keeps it active', ['old-main', 'inset-1'], 'old-main', 'main'],
    ['falls back to main when the saved id is gone', ['old-main', 'inset-1'], 'gone', 'main'],
    ['creates the main viewport when none are saved', [], 'inset-1', 'main'],
    ['falls back to main when the saved id is undefined', ['main', 'inset-1'], undefined, 'main'],
    ['falls back to main when the saved id is empty', ['main', 'inset-1'], '', 'main'],
  ])('%s', (_name, ids, activeId, expected) => {
    const result = normalizeLoadedViewports(ids.map(viewport), activeId)
    expect(result.activeViewportId).toBe(expected)
    expect(result.viewports[0].id).toBe('main')
  })

  it('keeps inset ids when renaming an old main id', () => {
    const result = normalizeLoadedViewports([viewport('old-main'), viewport('inset-1')], 'old-main')
    expect(result.viewports.map((v) => v.id)).toEqual(['main', 'inset-1'])
  })
})
