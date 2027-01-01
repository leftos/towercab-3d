import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  browseCacheDirectory,
  clearModelCache,
  ModelCachePanel,
  ModelCachePanelView,
  type ModelCachePanelViewProps,
  readCacheStats,
  readModelCache,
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

const host = vi.hoisted(() => ({ invoke: vi.fn<(command: string) => Promise<unknown>>() }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: host.invoke }))

vi.mock('@/services/MSFSModelConversionService', () => ({
  MSFSModelConversionService: { clearCache: vi.fn() },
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
    expect(markup).toContain('Model cache folder')
    expect(markup).toContain('Using default app data folder')
    expect(markup).toMatch(/<span>[^<]*\b3<\/span>/)
    expect(markup).toContain('12.5 MB used')
    expect(markup).toContain('/ 5120 MB limit')
    expect(markup).toMatch(/<p class="drawer-status" role="status"><\/p>/)
    expect(buttons(markup)).toEqual([
      { text: 'Browse...', title: undefined },
      { text: 'Clear cache', title: undefined },
    ])
  })

  it('shows a chosen cache folder with a reset button', () => {
    const markup = html({ cacheDirectory: 'C:/cache' })
    expect(markup).toContain('C:/cache')
    expect(markup).toContain('title="C:/cache"')
    expect(buttons(markup)).toEqual([
      { text: 'Browse...', title: undefined },
      { text: 'Reset', title: 'Reset to default' },
      { text: 'Clear cache', title: undefined },
    ])
  })

  it('leaves the limit out when the cache is unlimited', () => {
    const markup = html({ limitMB: null })
    expect(markup).not.toContain('MB limit')
    expect(markup).toContain('12.5 MB used')
  })

  it('shows a dash for the count and the size while they are unknown', () => {
    const markup = html({ stats: null })
    expect(markup).toMatch(/<span>[^<]*–<\/span><span>– MB/)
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
    expect(markup).toContain('MB used')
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
    expect(await browseCacheDirectory()).toBe('gone')
    vi.mocked(fsltlApi.pickFolder).mockRejectedValue({ code: 5 })
    expect(await browseCacheDirectory()).toEqual(expect.stringMatching(/folder/i))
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

  it('shows the figures the host answers, in MB of 1024 x 1024 bytes to two places', async () => {
    host.invoke.mockResolvedValue({ count: 2, bytes: 1.5 * 1024 * 1024 + 4000 })
    expect(await readCacheStats()).toEqual({ entryCount: 2, totalSizeMB: 1.5 })
    expect(host.invoke).toHaveBeenCalledWith('model_cache_figures')
  })

  it('reads the figures again after clearing the model cache', async () => {
    vi.mocked(MSFSModelConversionService.clearCache).mockResolvedValue(0)
    host.invoke.mockResolvedValue({ count: 4, bytes: 3 * 1024 * 1024 })
    expect(await clearModelCache()).toEqual({ stats: { entryCount: 4, totalSizeMB: 3 }, error: null })
  })

  it.each([
    [1, /^1 model\b/],
    [3, /^3 models\b/],
  ])('says as an error that %i files could not be deleted', async (notDeleted, line) => {
    vi.mocked(MSFSModelConversionService.clearCache).mockResolvedValue(notDeleted)
    host.invoke.mockResolvedValue({ count: notDeleted, bytes: 1024 * 1024 })
    expect(await clearModelCache()).toEqual({
      stats: { entryCount: notDeleted, totalSizeMB: 1 },
      error: expect.stringMatching(line),
    })
  })

  it('shows the figures as unknown, with the reason, when they cannot be read at opening', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    host.invoke.mockRejectedValue('folder unreadable')
    expect(await readModelCache()).toEqual({ stats: null, error: 'folder unreadable' })
    expect(log).toHaveBeenCalledWith(expect.any(String), 'folder unreadable')
  })

  it('shows the figures as unknown, with the reason, when they cannot be read after a clear', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(MSFSModelConversionService.clearCache).mockResolvedValue(0)
    host.invoke.mockRejectedValue('folder unreadable')
    expect(await clearModelCache()).toEqual({ stats: null, error: 'folder unreadable' })
  })

  it('shows both the kept files and why the figures cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(MSFSModelConversionService.clearCache).mockResolvedValue(3)
    host.invoke.mockRejectedValue('folder unreadable')
    const { stats, error } = await clearModelCache()
    expect(stats).toBeNull()
    expect(error).toMatch(/^3 models\b.*folder unreadable/)
  })

  it('says that the clear failed, logs why, and shows what the host still holds', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(MSFSModelConversionService.clearCache).mockRejectedValue('folder locked')
    host.invoke.mockResolvedValue({ count: 4, bytes: 1024 * 1024 })
    const { stats, error } = await clearModelCache()
    expect(stats).toEqual({ entryCount: 4, totalSizeMB: 1 })
    expect(error).toMatch(/\bclear\b/i)
    expect(error).not.toContain('folder locked')
    expect(log).toHaveBeenCalledWith(expect.any(String), 'folder locked')
  })
})
