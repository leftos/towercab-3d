import { useEffect, useRef, useState } from 'react'
import { runPanelAction, trackPanelLoad } from '@/components/UI/settings/panels/panelAction'
import * as fsltlApi from '@/services/fsltlApi'
import { readCacheFigures } from '@/services/hostModelCache'
import { useGlobalSettingsStore, useMsfsModelSettings } from '@/stores/globalSettingsStore'
import { isTauri } from '@/utils/tauriApi'
import '@/components/UI/FSLTLImportPanel.css'
import '@/components/UI/settings/SettingsDrawer.css'

export interface ModelCacheStats {
  entryCount: number
  totalSizeMB: number
}

export interface ModelCacheOutcome {
  /** Null while the figures are unknown */
  stats: ModelCacheStats | null
  error: string | null
}

const BYTES_PER_MB = 1024 * 1024

/** What `error` says; a Tauri command rejects with a plain string */
function messageOf(error: unknown, fallback: string): string {
  if (typeof error === 'string') return error
  return error instanceof Error ? error.message : fallback
}

/** The line for the models a clear left behind, or null when it left none */
function keptModelsLine(notDeleted: number): string | null {
  if (notDeleted <= 0) return null
  const models = notDeleted === 1 ? '1 model is' : `${notDeleted} models are`
  return `${models} in use and could not be deleted. Try again after a restart.`
}

export interface ModelCachePanelViewProps {
  cacheDirectory: string | null
  stats: ModelCacheStats | null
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
            <span>Models: {stats?.entryCount ?? '–'}</span>
            <span>{stats?.totalSizeMB ?? '–'} MB used</span>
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

/** The host's count and size of its converted models, the size in MB to two places */
export async function readCacheStats(): Promise<ModelCacheStats> {
  const { count, bytes } = await readCacheFigures()
  return { entryCount: count, totalSizeMB: Math.round((bytes / BYTES_PER_MB) * 100) / 100 }
}

/** The host's figures, or unknown with why they could not be read */
export async function readModelCache(): Promise<ModelCacheOutcome> {
  try {
    return { stats: await readCacheStats(), error: null }
  } catch (err) {
    console.error('[ModelCachePanel] Could not read the model cache figures:', err)
    return { stats: null, error: messageOf(err, 'Could not read the model cache') }
  }
}

/** Has the converted-model cache emptied; the line to show for what is left of it, or null */
async function clearAndExplain(): Promise<string | null> {
  try {
    const { MSFSModelConversionService } = await import('@/services/MSFSModelConversionService')
    return keptModelsLine(await MSFSModelConversionService.clearCache())
  } catch (err) {
    console.error('[ModelCachePanel] Could not clear the model cache:', err)
    return 'Could not clear the model cache.'
  }
}

/** Empties the converted-model cache, then reads what the host still holds */
export async function clearModelCache(): Promise<ModelCacheOutcome> {
  const problem = await clearAndExplain()
  if (!isTauri()) return { stats: null, error: problem }
  const read = await readModelCache()
  return { stats: read.stats, error: [problem, read.error].filter(Boolean).join(' ') || null }
}

/** Reads the MSFS cache settings and cache stats for its view */
export function ModelCachePanel() {
  const settings = useMsfsModelSettings()
  const [stats, setStats] = useState<ModelCacheStats | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isTauri()) return
    let active = true
    const load = readModelCache().then((read) => {
      if (!active) return
      setStats(read.stats)
      if (read.error) setError(read.error)
    })
    void trackPanelLoad('ModelCachePanel', load)
    return () => {
      active = false
    }
  }, [])

  const browse = () => runPanelAction(setError, browseCacheDirectory)
  const reset = () => runPanelAction(setError, resetCacheDirectory)
  const clear = () =>
    runPanelAction(setError, async () => {
      const outcome = await clearModelCache()
      setStats(outcome.stats)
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
