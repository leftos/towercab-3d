import { useEffect, useRef, useState } from 'react'
import { runPanelAction, trackPanelLoad } from '@/components/UI/settings/panels/panelAction'
import * as fsltlApi from '@/services/fsltlApi'
import { useGlobalSettingsStore, useMsfsModelSettings } from '@/stores/globalSettingsStore'
import { isTauri } from '@/utils/tauriApi'
import '@/components/UI/FSLTLImportPanel.css'
import '@/components/UI/settings/SettingsDrawer.css'

export interface ModelCacheStats {
  entryCount: number
  totalSizeMB: number
}

export interface ModelCacheOutcome {
  stats: ModelCacheStats | null
  error: string | null
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

export interface ModelCachePanelViewProps {
  cacheDirectory: string | null
  stats: ModelCacheStats
  limitMB: number | null
  error: string | null
  onBrowse: () => void
  onReset: () => void
  onClear: () => void
}

/** The cache directory, its usage against the limit, and the clear-cache button */
export function ModelCachePanelView(props: ModelCachePanelViewProps) {
  const { cacheDirectory, stats, limitMB, error, onBrowse, onReset, onClear } = props
  const browseButtonRef = useRef<HTMLButtonElement>(null)
  const reset = () => {
    onReset()
    browseButtonRef.current?.focus()
  }
  return (
    <>
      <div className="drawer-row">
        <span className="drawer-label">Model cache folder</span>
        <div className="drawer-control">
          <div className="fsltl-path-row">
            <span className="fsltl-path" title={cacheDirectory || ''}>
              {cacheDirectory || 'Using default app data folder'}
            </span>
            <button ref={browseButtonRef} type="button" className="drawer-button" onClick={onBrowse}>
              Browse...
            </button>
            {cacheDirectory && (
              <button type="button" className="drawer-button" onClick={reset} title="Reset to default">
                Reset
              </button>
            )}
          </div>
        </div>
        <p className="drawer-hint">Converted models are kept here, so each one is converted only once.</p>
      </div>
      <div className="drawer-row">
        <span className="drawer-label">Model cache</span>
        <div className="drawer-control">
          <div className="msfs-cache-stats">
            <span>Models: {stats.entryCount}</span>
            <span>{stats.totalSizeMB} MB used</span>
            {limitMB !== null && <span>/ {limitMB} MB limit</span>}
          </div>
          <button type="button" className="drawer-button" onClick={onClear}>
            Clear cache
          </button>
        </div>
        <p className={error ? 'drawer-status drawer-error' : 'drawer-status'} role="status">
          {error}
        </p>
      </div>
    </>
  )
}

/** Picks a cache folder for converted models */
export async function browseCacheDirectory(): Promise<string | null> {
  if (!isTauri()) return null
  try {
    const folder = await fsltlApi.pickFolder()
    if (!folder) return null
    await useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: folder })
    return null
  } catch (err) {
    return messageOf(err, 'Could not use that folder. Choose it again.')
  }
}

/** Puts the cache folder back to the app's default */
export async function resetCacheDirectory(): Promise<string | null> {
  try {
    await useGlobalSettingsStore.getState().updateMsfsModels({ cacheDirectory: null })
    return null
  } catch (err) {
    return messageOf(err, 'Could not reset the model cache folder')
  }
}

/** Empties the converted-model cache and zeroes its stats */
export async function clearModelCache(): Promise<ModelCacheOutcome> {
  try {
    const { MSFSModelConversionService } = await import('@/services/MSFSModelConversionService')
    await MSFSModelConversionService.clearCache()
    return { stats: { entryCount: 0, totalSizeMB: 0 }, error: null }
  } catch (err) {
    return { stats: null, error: messageOf(err, 'Could not clear the model cache') }
  }
}

async function loadCacheStats(setStats: (stats: ModelCacheStats) => void): Promise<void> {
  const { MSFSModelConversionService } = await import('@/services/MSFSModelConversionService')
  const loaded = MSFSModelConversionService.getCacheStats()
  setStats({ entryCount: loaded.entryCount, totalSizeMB: loaded.totalSizeMB })
}

/** Reads the MSFS cache settings and cache stats for its view */
export function ModelCachePanel() {
  const settings = useMsfsModelSettings()
  const [stats, setStats] = useState<ModelCacheStats>({ entryCount: 0, totalSizeMB: 0 })
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isTauri()) return
    let active = true
    void trackPanelLoad(
      'ModelCachePanel',
      loadCacheStats((loaded) => {
        if (active) setStats(loaded)
      }),
    )
    return () => {
      active = false
    }
  }, [])

  const browse = () => runPanelAction(setError, browseCacheDirectory)
  const reset = () => runPanelAction(setError, resetCacheDirectory)
  const clear = () =>
    runPanelAction(setError, async () => {
      const outcome = await clearModelCache()
      if (outcome.stats) setStats(outcome.stats)
      return outcome.error
    })

  return (
    <ModelCachePanelView
      cacheDirectory={settings.cacheDirectory}
      stats={stats}
      limitMB={settings.cacheLimitMB}
      error={error}
      onBrowse={() => void browse()}
      onReset={() => void reset()}
      onClear={() => void clear()}
    />
  )
}
