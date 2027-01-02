import type { ModError, ModLoadingResult } from '@/services/ModService'
import type { SceneryModelEntry } from '@/types/mod'

/** The pages of the Mods and Scenery screen */
export type ModsPageId = 'official' | 'mods' | 'errors'

/** One line of the screen's menu; a count of 0 is not shown */
export interface ModsMenuItem {
  id: ModsPageId
  label: string
  count: number
}

/** One entry of the Errors page; one about the whole load has no kind and no path */
export interface ModErrorEntry {
  key: string
  name: string
  kind: string | null
  path: string | null
  problem: string
  fix: string | null
  /** Address of the guide its link opens, or null without one */
  guideUrl: string | null
}

const ERROR_KINDS: Record<ModError['type'], string | null> = {
  aircraft: 'Aircraft model',
  tower: 'Tower mod',
  scenery: 'Scenery',
  unknown: null,
}

/**
 * The menu of the screen, top to bottom
 * @param result - What the mods loaded to, or null while they load
 * @param updateCount - How many airports of official scenery have an update, or null in a remote browser, which has
 * no page for them
 */
export function modsMenuItems(result: ModLoadingResult | null, updateCount: number | null): ModsMenuItem[] {
  const errorCount = result ? result.errors.length + (result.loadFailure === null ? 0 : 1) : 0
  const items: ModsMenuItem[] = [
    { id: 'mods', label: 'Your mods', count: 0 },
    { id: 'errors', label: 'Errors', count: errorCount },
  ]
  return updateCount === null ? items : [{ id: 'official', label: 'Official scenery', count: updateCount }, ...items]
}

/** The name of the button that opens the screen, with the number of updates of official scenery */
export function modsButtonLabel(updateCount: number): string {
  if (updateCount === 0) return 'Mods and Scenery'
  return `Mods and Scenery, ${updateCount} ${updateCount === 1 ? 'update' : 'updates'} available`
}

/**
 * The scenery the Your mods page lists
 * @param isRemote - Whether this is a remote browser, where official scenery has no page of its own
 */
export function ownScenery(result: ModLoadingResult, isRemote: boolean): ModLoadingResult['scenery'] {
  return isRemote ? result.scenery : result.scenery.filter(({ official }) => !official)
}

/**
 * The page an arrow key moves the menu to: down and up, around both ends
 * @returns The page, or null for a key the menu does not use
 */
export function pageAfterKey(items: ModsMenuItem[], current: ModsPageId, key: string): ModsPageId | null {
  const step = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0
  if (step === 0) return null
  const index = items.findIndex((item) => item.id === current)
  return items[(index + step + items.length) % items.length].id
}

/** The line under a scenery mod: its airport, how many models it has, and its tower cab with the author */
export function sceneryModLine(icao: string, models: readonly Pick<SceneryModelEntry, 'role' | 'author'>[]): string {
  const count = `${models.length} ${models.length === 1 ? 'model' : 'models'}`
  const cab = models.find(({ role }) => role === 'cab')
  if (!cab) return `${icao} · ${count}`
  const credit = cab.author ? `tower cab by ${cab.author}` : 'tower cab'
  return models.length === 1 ? `${icao} · ${credit}` : `${icao} · ${count}, ${credit}`
}

function folderName(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).pop() ?? path
}

/** What to do when the mods could not be loaded at all */
export const LOAD_FAILURE_FIX = {
  remote: 'Reload the page. If it happens again, check that the app is running on the host PC.',
  desktop: 'Restart the app. If it happens again, check that the mods folder can be read.',
}

function loadFailureEntry(problem: string, isRemote: boolean): ModErrorEntry {
  return {
    key: 'load',
    name: 'Loading the mods',
    kind: null,
    path: null,
    problem,
    fix: isRemote ? LOAD_FAILURE_FIX.remote : LOAD_FAILURE_FIX.desktop,
    guideUrl: null,
  }
}

/**
 * The entries of the Errors page: a failure of the whole load, then the errors in the order they came up
 * A mod whose manifest could be read goes by its own name, other official scenery by its airport's code, and
 * any other mod by its folder's name
 * @param isRemote - Whether this is a remote browser, which reaches the mods through the host
 */
export function modErrorEntries(result: ModLoadingResult, isRemote: boolean): ModErrorEntry[] {
  const names = new Map([...result.scenery, ...result.aircraft].map((mod) => [mod.path, mod.manifest.name]))
  const entries = result.errors.map(({ path, error, fix, guideUrl, type, airport }) => ({
    key: JSON.stringify([path, error]),
    name: names.get(path) || airport || folderName(path),
    kind: ERROR_KINDS[type],
    path,
    problem: error,
    fix,
    guideUrl,
  }))
  return result.loadFailure === null ? entries : [loadFailureEntry(result.loadFailure, isRemote), ...entries]
}

/** A click on the backdrop closes the screen, except while it would lose switches that are not saved */
export function backdropClose(hasPendingSwitches: boolean, onClose: () => void): void {
  if (!hasPendingSwitches) onClose()
}

/** The git repositories the listed mods and the mods none of which loaded come from, each once */
export function modRepoNames(result: ModLoadingResult): string[] {
  const names = [...result.aircraft, ...result.scenery, ...result.errors].map((mod) => mod.gitInfo?.repoName)
  return [...new Set(names.filter((name) => name != null))]
}

/**
 * The disabled mods once the pending switches are saved
 * @param disabledMods - The saved ids, in any letter case
 * @param pending - Lowercase ids of the mods whose switch was changed since
 * @returns Lowercase ids
 */
export function applyPendingSwitches(disabledMods: string[], pending: ReadonlySet<string>): string[] {
  const next = new Set(disabledMods.map((id) => id.toLowerCase()))
  for (const id of pending) {
    if (!next.delete(id)) next.add(id)
  }
  return [...next]
}
