/**
 * Looking for FSLTL and AIG installations in the Community folder through the desktop host.
 */

import type { MSFSDetectionResult } from '@/services/MSFSModelConversionService'
import type { MSFSModelSettings, MSFSModelSource } from '@/types'

/** Where a detection leaves its answer and its models */
export interface DetectionHost {
  /** Takes the host's answer, before any source is indexed */
  record: (result: MSFSDetectionResult) => void
  /** Reads one source's models, reporting its own progress from 0 to 100 */
  indexSource: (
    source: MSFSModelSource,
    basePath: string,
    onProgress: (status: string, progress: number) => void,
  ) => Promise<void>
}

export const BROWSER_UNREACHABLE_TEXT =
  'The desktop app cannot reach its MSFS Community folder. Only models converted before are drawn.'

/** What the desktop app says of its Community folder at `path` while it is out of reach */
export function desktopUnreachableText(path: string): string {
  return `Cannot reach the MSFS Community folder ${path}. Only models converted before are drawn.`
}

/**
 * What the view says of the Community folder once the app has loaded.
 *
 * @param isUnreachable - Whether the host cannot reach the folder
 * @param path - The folder, or null in a browser, which is told no path
 * @param sources - Which sources are switched on; with neither, no model comes from the folder
 * @returns The message, or undefined when there is nothing to say
 */
export function folderMessage(
  isUnreachable: boolean,
  path: string | null,
  sources: Pick<MSFSModelSettings, 'enableFsltl' | 'enableAig'>,
): string | undefined {
  if (!isUnreachable || !(sources.enableFsltl || sources.enableAig)) return undefined
  return path === null ? BROWSER_UNREACHABLE_TEXT : desktopUnreachableText(path)
}

type Progress = (status: string, progress?: number) => void

/** One source to index or to pass over, and the part of the progress bar it has */
interface IndexStep {
  source: MSFSModelSource
  path: string | undefined
  found: boolean
  wanted: boolean
  start: number
  end: number
}

/** The host's answer, or a folder counted as out of reach when the call fails, which is logged */
async function askHost(communityPath: string): Promise<{ result: MSFSDetectionResult; failed: boolean }> {
  try {
    const { invoke } = await import('@tauri-apps/api/core')
    const result = await invoke<MSFSDetectionResult>('detect_msfs_installations', { communityPath })
    return { result, failed: false }
  } catch (error) {
    console.error('[MSFSConversion] Detection failed:', error)
    return { result: { communityReachable: false, fsltlFound: false, aigFound: false }, failed: true }
  }
}

async function indexOrSkip(step: IndexStep, host: DetectionHost, onProgress?: Progress): Promise<void> {
  const name = step.source.toUpperCase()
  if (step.path) {
    await host.indexSource(step.source, step.path, (status, part) => {
      onProgress?.(status, step.start + Math.round((part / 100) * (step.end - step.start)))
    })
    onProgress?.(`${name} models read`, step.end)
  } else if (!step.wanted && step.found) {
    onProgress?.(`${name} is switched off`, step.end)
  }
}

/**
 * Asks the host which installations the Community folder holds and indexes the wanted ones it found.
 *
 * @param communityPath - The chosen Community folder
 * @param wanted - Which sources to index
 * @param host - Takes the answer and reads the models
 * @param onProgress - Told the status and the percentage, 0 to 100
 * @returns The answer; out of reach and nothing found when the call failed
 */
export async function detectAndIndex(
  communityPath: string,
  wanted: Record<MSFSModelSource, boolean>,
  host: DetectionHost,
  onProgress?: Progress,
): Promise<MSFSDetectionResult> {
  onProgress?.('Searching the Community folder...', 0)
  const { result, failed } = await askHost(communityPath)
  host.record(result)
  if (failed) return result
  console.log('[MSFSConversion] Detection result:', result)
  onProgress?.('Community folder searched', 20)

  const fsltlPath = wanted.fsltl && result.fsltlFound ? result.fsltlPath : undefined
  const aigPath = wanted.aig && result.aigFound ? result.aigPath : undefined
  // The two share 20 to 100 percent when both are read
  const both = Boolean(fsltlPath && aigPath)
  const fsltl = { source: 'fsltl' as const, path: fsltlPath, found: result.fsltlFound, wanted: wanted.fsltl }
  const aig = { source: 'aig' as const, path: aigPath, found: result.aigFound, wanted: wanted.aig }
  await indexOrSkip({ ...fsltl, start: 20, end: both ? 60 : 100 }, host, onProgress)
  await indexOrSkip({ ...aig, start: both ? 60 : 20, end: 100 }, host, onProgress)
  return result
}
