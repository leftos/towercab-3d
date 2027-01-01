/** What the host tells a page of its converted models: the list of them, and when what the page knows no longer holds */

import { isTauri } from '@/utils/tauriApi'

/** One converted model in the host's cache folder, as `list_converted_models` and `find_converted_model` describe it */
export interface CachedGlbInfo {
  /** The file on the host or, in a browser, the address it is served under */
  path: string
  /** `{source}_{liveryTitle}` from the GLB's embedded metadata; null when it embeds neither or the file is damaged */
  model_key: string | null
  file_name: string
  file_size: number
  converter_version: number | null
}

/** How many converted models the host's cache folder holds and what they come to */
export interface ModelCacheFigures {
  count: number
  bytes: number
}

/** How the host's clear of its cache folder ended */
export interface ClearedModelCache {
  /** The cache's new number */
  generation: number
  /** The converted models that could not be deleted */
  notDeleted: number
}

/**
 * Ask the host what its cache folder holds (desktop app only)
 *
 * @returns The figures; rejects when the host cannot read the folder
 */
export async function readCacheFigures(): Promise<ModelCacheFigures> {
  const { invoke } = await import('@tauri-apps/api/core')
  return invoke<ModelCacheFigures>('model_cache_figures')
}

/** The event that tells the desktop window the cache's new number */
const GENERATION_EVENT = 'model-cache-generation'

/** How long to wait before each further try for a list that did not come after a drop */
const LIST_RETRY_MS = [5_000, 30_000, 120_000]

/**
 * Load the list of converted models, trying again a few times when the host does not send it; giving up is logged
 *
 * @param load - Asks for the list once. Returns whether the host sent it.
 * @param isOver - Whether the models were dropped again since, which ends the tries
 */
export async function loadListPatiently(load: () => Promise<boolean>, isOver: () => boolean): Promise<void> {
  for (const wait of LIST_RETRY_MS) {
    if ((await load()) || isOver()) return
    await new Promise((resolve) => setTimeout(resolve, wait))
    if (isOver()) return
  }
  if ((await load()) || isOver()) return
  console.error('[MSFSConversion] The host did not send its list of converted models; giving up until the next change')
}

/** Ask the host of a browser for its converted models. Returns null when it did not send them; that is logged. */
export async function listRemoteModels(): Promise<CachedGlbInfo[] | null> {
  try {
    const response = await fetch('/api/msfs/models')
    if (!response.ok) {
      console.warn('[MSFSConversion] Failed to fetch converted models list:', response.status)
      return null
    }
    const models = (await response.json()) as Omit<CachedGlbInfo, 'path'>[]
    return models.map((model) => ({ ...model, path: `/api/msfs/${encodeURIComponent(model.file_name)}` }))
  } catch (error) {
    console.warn('[MSFSConversion] Failed to fetch converted models:', error)
    return null
  }
}

/**
 * Pass on each number the host raises its model cache to (desktop app only; a browser hears it over its socket)
 *
 * @returns Takes the listener off, also when the host has yet to confirm it
 */
export function followHostGeneration(onGeneration: (generation: number) => void): () => void {
  if (!isTauri()) return () => {}
  let stopped = false
  let unlisten: (() => void) | null = null

  const listenForRaises = async (): Promise<void> => {
    try {
      const { listen } = await import('@tauri-apps/api/event')
      const off = await listen<{ generation: number }>(GENERATION_EVENT, ({ payload }) => {
        if (!stopped) onGeneration(payload.generation)
      })
      if (stopped) off()
      else unlisten = off
    } catch (error) {
      console.error('[MSFSConversion] A changed model cache folder will show after a restart; listening failed:', error)
    }
  }

  void listenForRaises()
  return () => {
    stopped = true
    unlisten?.()
  }
}
