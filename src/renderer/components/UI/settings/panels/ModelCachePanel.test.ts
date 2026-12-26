import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  browseCacheDirectory,
  clearModelCache,
  ModelCachePanel,
  ModelCachePanelView,
  type ModelCachePanelViewProps,
  resetCacheDirectory,
} from '@/components/UI/settings/panels/ModelCachePanel'
import * as fsltlApi from '@/services/fsltlApi'
import { MSFSModelConversionService } from '@/services/MSFSModelConversionService'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'
import { isTauri } from '@/utils/tauriApi'

vi.mock('@/utils/tauriApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/tauriApi')>()),
  isTauri: vi.fn(() => true),
}))

vi.mock('@/services/fsltlApi', () => ({ pickFolder: vi.fn() }))

vi.mock('@/services/MSFSModelConversionService', () => ({
  MSFSModelConversionService: { clearCache: vi.fn(), getCacheStats: vi.fn() },
}))

const VIEW_DEFAULTS: ModelCachePanelViewProps = {
  cacheDirectory: null,
  stats: { entryCount: 3, totalSizeMB: 12.5 },
  limitMB: 5120,
  error: null,
  onBrowse: vi.fn(),
  onReset: vi.fn(),
  onClear: vi.fn(),
}

const html = (props: Partial<ModelCachePanelViewProps> = {}) =>
  renderToStaticMarkup(createElement(ModelCachePanelView, { ...VIEW_DEFAULTS, ...props }))

const buttons = (markup: string) =>
  [...markup.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].map(([, attributes, inner]) => ({
    text: inner.replace(/<[^>]*>/g, ''),
    title: attributes.match(/ title="([^"]*)"/)?.[1],
  }))

describe('the model cache panel', () => {
  it('shows the default cache folder, its stats and limit, with no reset button', () => {
    const markup = html()
    expect(markup).toContain('Model Cache Directory')
    expect(markup).toContain('Using default app data folder')
    expect(markup).toContain('Converted models are cached to disk to avoid re-conversion.')
    expect(markup).toContain('3 models cached')
    expect(markup).toContain('12.5 MB used')
    expect(markup).toContain('/ 5120 MB limit')
    expect(markup).toMatch(/<p class="drawer-status" role="status"><\/p>/)
    expect(buttons(markup)).toEqual([
      { text: 'Browse...', title: undefined },
      { text: 'Clear Cache', title: undefined },
    ])
  })

  it('shows a chosen cache folder with a reset button', () => {
    const markup = html({ cacheDirectory: 'C:/cache' })
    expect(markup).toContain('C:/cache')
    expect(markup).toContain('title="C:/cache"')
    expect(buttons(markup)).toEqual([
      { text: 'Browse...', title: undefined },
      { text: 'Reset', title: 'Reset to default' },
      { text: 'Clear Cache', title: undefined },
    ])
  })

  it('leaves the limit out when the cache is unlimited', () => {
    const markup = html({ limitMB: null })
    expect(markup).not.toContain('MB limit')
    expect(markup).toContain('12.5 MB used')
  })

  it('shows a changed limit', () => {
    expect(html({ limitMB: 2048 })).toContain('/ 2048 MB limit')
  })

  it('shows an error as a status line', () => {
    expect(html({ error: 'Failed to clear cache' })).toContain(
      '<p class="drawer-status drawer-error" role="status">Failed to clear cache</p>',
    )
  })

  it('draws the panel from the settings, with its status from the cache service', () => {
    const markup = renderToStaticMarkup(createElement(ModelCachePanel))
    expect(markup).toContain('Using default app data folder')
    expect(markup).toContain('models cached')
    expect(markup).toContain('MB limit')
  })
})

describe('the model cache handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(isTauri).mockReturnValue(true)
    useGlobalSettingsStore.setState(structuredClone(DEFAULT_GLOBAL_SETTINGS))
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('saves the picked cache folder', async () => {
    vi.mocked(fsltlApi.pickFolder).mockResolvedValue('C:/cache')
    const update = vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    expect(await browseCacheDirectory()).toBeNull()
    expect(update).toHaveBeenCalledWith({ cacheDirectory: 'C:/cache' })
  })

  it('saves nothing when the cache folder picker is cancelled', async () => {
    vi.mocked(fsltlApi.pickFolder).mockResolvedValue(null)
    const update = vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    expect(await browseCacheDirectory()).toBeNull()
    expect(update).not.toHaveBeenCalled()
  })

  it('shows why the cache folder could not be picked or saved', async () => {
    vi.mocked(fsltlApi.pickFolder).mockRejectedValue(new Error('dialog failed'))
    expect(await browseCacheDirectory()).toBe('dialog failed')
    vi.mocked(fsltlApi.pickFolder).mockRejectedValue('gone')
    expect(await browseCacheDirectory()).toBe('Failed to select folder')
    vi.mocked(fsltlApi.pickFolder).mockResolvedValue('C:/cache')
    vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockRejectedValue(new Error('disk full'))
    expect(await browseCacheDirectory()).toBe('disk full')
  })

  it('resets the cache folder to the default', async () => {
    const update = vi.spyOn(useGlobalSettingsStore.getState(), 'updateMsfsModels').mockResolvedValue(undefined)
    expect(await resetCacheDirectory()).toBeNull()
    expect(update).toHaveBeenCalledWith({ cacheDirectory: null })
    update.mockRejectedValue(new Error('disk full'))
    expect(await resetCacheDirectory()).toBe('disk full')
  })

  it('clears the model cache and zeroes the stats', async () => {
    vi.mocked(MSFSModelConversionService.clearCache).mockResolvedValue(undefined)
    expect(await clearModelCache()).toEqual({ stats: { entryCount: 0, totalSizeMB: 0 }, error: null })
  })

  it('shows why clearing the model cache failed, with a plain reason for a non-Error', async () => {
    vi.mocked(MSFSModelConversionService.clearCache).mockRejectedValue(new Error('cache locked'))
    expect(await clearModelCache()).toEqual({ stats: null, error: 'cache locked' })
    vi.mocked(MSFSModelConversionService.clearCache).mockRejectedValue('boom')
    expect(await clearModelCache()).toEqual({ stats: null, error: 'Failed to clear cache' })
  })
})
