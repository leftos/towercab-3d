/**
 * Settings files: what the export window writes and the import window reads.
 *
 * Versions:
 * - v1: per-airport cameras; the device settings flat or in groups
 * - v2: per-airport viewports; `globalSettings` holds the whole device store
 * - v3: only what was ticked, device settings in `localSettings` and shared ones in `globalSettings`
 *
 * What a file can hold comes from the settings registry (`settingsFileLeaves`), which leaves out keys, tokens
 * and the settings of one machine.
 */

import { importAirports, tickedAirports } from '@/services/airportParts'
import { fileContents } from '@/services/settingsFileContents'
import { tickedSettings } from '@/services/settingsFileLeaves'
import { type FileSetting, onlyPaths, type Values } from '@/services/settingsFileValues'
import { importTickedSettings, type SettingsImportCount } from '@/services/settingsImport'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useViewportStore } from '@/stores/viewportStore'
import type { ExportData, SelectiveExportData } from '@/types/exportImport'

export interface ImportOptions {
  /** The ids of the ticked leaves of the import tree */
  selectedIds: ReadonlySet<string>
  mergeMode: 'replace' | 'merge'
}

export interface ImportResult {
  /** Whether anything was imported */
  success: boolean
  /** Whether nothing that was ticked was left out */
  complete: boolean
  message: string
  importedAirports: string[]
}

/** The store's values under the settings' keys, or undefined when there are none */
function heldValues(settings: readonly FileSetting[], store: object): Values | undefined {
  const values = onlyPaths(
    store as Values,
    settings.flatMap(({ fileKeys }) => fileKeys),
  )
  return Object.keys(values).length > 0 ? values : undefined
}

/**
 * Export selected data based on tree view selection
 */
export function exportSelectiveData(selectedIds: ReadonlySet<string>): SelectiveExportData {
  const settings = tickedSettings(selectedIds)
  const device = settings.filter(({ scope }) => scope === 'device')
  const shared = settings.filter(({ scope }) => scope === 'shared')
  return {
    version: 3,
    exportDate: new Date().toISOString(),
    appVersion: APP_VERSION,
    airports: tickedAirports(useViewportStore.getState().airportViewportConfigs, selectedIds),
    exportedPaths: [...selectedIds],
    localSettings: heldValues(device, useSettingsStore.getState()),
    globalSettings: heldValues(shared, useGlobalSettingsStore.getState()),
  }
}

/**
 * Validate export data format (supports v1, v2, and v3)
 */
export function validateExportData(data: unknown): data is ExportData | SelectiveExportData {
  if (!data || typeof data !== 'object') return false

  const d = data as Record<string, unknown>
  if (typeof d.version !== 'number') return false
  if (typeof d.exportDate !== 'string') return false
  if (typeof d.airports !== 'object' || d.airports === null) return false

  return true
}

/** What the import says while the settings it would write to are not loaded */
export const NOT_LOADED =
  'Nothing was imported: the settings for all devices are not loaded yet. Try again in a moment.'
const KEPT_TRAFFIC_SOURCE = 'The traffic source was left as it is, since RealTraffic needs a license key.'

/** What was not imported, as parts of one sentence */
function problemsOf({ leftOut, unsaved }: SettingsImportCount): string[] {
  const failed = `${unsaved} ${unsaved === 1 ? 'setting' : 'settings'} for all devices could not be saved`
  const refused =
    leftOut === 1
      ? '1 setting was left out because its value was not valid'
      : `${leftOut} settings were left out because their value was not valid`
  return [...(unsaved > 0 ? [failed] : []), ...(leftOut > 0 ? [refused] : [])]
}

/** How the message of an import that ran begins */
export const IMPORT_OUTCOME = { some: 'Imported', nothing: 'Nothing was imported' }

/** The first sentence, without its full stop: what was imported, or what was not */
function outcomeText(count: SettingsImportCount, airportCount: number): string {
  const imported = [
    ...(count.taken > 0 ? ['settings'] : []),
    ...(airportCount > 0 ? [`${airportCount} ${airportCount === 1 ? 'airport' : 'airports'}`] : []),
  ]
  const problems = problemsOf(count).join(' and ')
  const { some, nothing } = IMPORT_OUTCOME
  if (imported.length === 0) return problems ? `${nothing}: ${problems}` : nothing
  return problems ? `${some}, but ${problems}` : `${some} ${imported.join(' and ')}`
}

function importResult(count: SettingsImportCount, importedAirports: string[]): ImportResult {
  const success = count.taken > 0 || importedAirports.length > 0
  const complete = success && count.leftOut === 0 && count.unsaved === 0 && !count.keptTrafficSource
  const outcome = outcomeText(count, importedAirports.length)
  const sentences = count.keptTrafficSource ? `${outcome}. ${KEPT_TRAFFIC_SOURCE}` : `${outcome}.`
  return { success, complete, message: complete ? outcome : sentences, importedAirports }
}

/**
 * Imports the ticked parts of a settings file of any version; everything else stays as it is.
 *
 * @param data - The file
 * @param options - What is ticked, and how an airport's bookmarks join the present ones
 * @returns Whether anything was imported, and the message to show; it never rejects
 */
export async function importData(
  data: ExportData | SelectiveExportData,
  { selectedIds, mergeMode }: ImportOptions,
): Promise<ImportResult> {
  const nothing = { success: false, complete: false, importedAirports: [] }
  if (!useGlobalSettingsStore.getState().initialized) return { ...nothing, message: NOT_LOADED }
  try {
    const contents = fileContents(data)
    const count = await importTickedSettings(contents, selectedIds)
    const { imported, leftOut } = importAirports(contents.airports, selectedIds, mergeMode)
    return importResult({ ...count, leftOut: count.leftOut + leftOut }, imported)
  } catch (error) {
    return {
      ...nothing,
      message: `Could not finish the import: ${error instanceof Error ? error.message : 'unknown error'}. Some settings may already be imported.`,
    }
  }
}

/**
 * Download export data as a JSON file
 */
export function downloadExport(data: ExportData | SelectiveExportData, filename?: string): void {
  const json = JSON.stringify(data, null, 2)
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)

  const a = document.createElement('a')
  a.href = url
  a.download = filename || `towercab-export-${new Date().toISOString().slice(0, 10)}.json`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

/**
 * Read and parse an import file
 */
export async function readImportFile(file: File): Promise<ExportData | SelectiveExportData> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = (e) => {
      try {
        const json = e.target?.result as string
        const data = JSON.parse(json)

        if (!validateExportData(data)) {
          reject(new Error('This is not a settings file from TowerCab 3D. Choose one made with Export settings.'))
          return
        }

        resolve(data)
      } catch (error) {
        reject(
          new Error(
            `The file is damaged or is not a settings file (${error instanceof Error ? error.message : 'unknown error'}).`,
          ),
        )
      }
    }

    reader.onerror = () => reject(new Error('Could not read the file. Choose it again.'))
    reader.readAsText(file)
  })
}
