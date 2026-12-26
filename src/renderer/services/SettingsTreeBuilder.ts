/**
 * Settings Tree Builder
 *
 * Builds the trees of the export and import windows: the settings a file can hold, in the categories and
 * sections of the settings drawer, and the per-airport data.
 */

import { AIRPORT_PARTS, airportBadge } from '@/services/airportParts'
import { type FileContents, fileContents } from '@/services/settingsFileContents'
import { settingsGroups } from '@/services/settingsFileLeaves'
import { type FileSetting, valueAt } from '@/services/settingsFileValues'
import { useViewportStore } from '@/stores/viewportStore'
import type { AirportParts, ExportData, SelectiveExportData, TreeNodeData } from '@/types/exportImport'

/** The node with its children's settings summed, or nothing when it has no children */
function branch(id: string, label: string, children: TreeNodeData[]): TreeNodeData[] {
  if (children.length === 0) return []
  const settingCount = children.reduce((sum, child) => sum + (child.settingCount ?? 0), 0)
  return [{ id, label, isLeaf: false, children, settingCount }]
}

/** The settings tree, with only the settings that are held; nothing when none is */
function settingsTree(isHeld: (setting: FileSetting) => boolean): TreeNodeData[] {
  const categories = settingsGroups().flatMap(({ id, label, leaves }) => {
    const sections = leaves
      .map((leaf) => ({
        id: leaf.id,
        label: leaf.label,
        isLeaf: true,
        settingCount: leaf.settings.filter(isHeld).length,
      }))
      .filter(({ settingCount }) => settingCount > 0)
    return branch(id, label, sections)
  })
  return categories.length > 0 ? [{ id: 'settings', label: 'Settings', isLeaf: false, children: categories }] : []
}

function airportNode(icao: string, airport: AirportParts): TreeNodeData {
  const children = AIRPORT_PARTS.filter((part) => part.isHeld(airport)).map((part) => ({
    id: `airports.${icao}.${part.id}`,
    label: part.label,
    isLeaf: true,
    badge: part.badge?.(airport),
  }))
  return { id: `airports.${icao}`, label: icao, isLeaf: false, children }
}

function airportsNode(children: TreeNodeData[]): TreeNodeData {
  return {
    id: 'airports',
    label: 'Per-Airport Data',
    isLeaf: false,
    children,
    badge: `${children.length} airport${children.length !== 1 ? 's' : ''}`,
  }
}

/**
 * Builds the export tree from the current stores.
 *
 * @returns Everything a settings file can hold
 */
export function buildExportTree(): TreeNodeData[] {
  const configs = useViewportStore.getState().airportViewportConfigs
  const airports = Object.keys(configs)
    .sort()
    .map((icao) => ({ ...airportNode(icao, configs[icao]), badge: airportBadge(configs[icao]) }))
  return [...settingsTree(() => true), airportsNode(airports)]
}

function isInFile({ scope, fileKeys }: FileSetting, contents: FileContents): boolean {
  return fileKeys.some((key) => valueAt(contents[scope], key) !== undefined)
}

/**
 * Builds the import tree of a settings file.
 *
 * @param data - A settings file of any version
 * @returns What the file holds of the things an import can take
 */
export function buildImportTree(data: ExportData | SelectiveExportData): TreeNodeData[] {
  const contents = fileContents(data)
  const airports = Object.entries(contents.airports)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([icao, airport]) => airportNode(icao, airport))
  return [
    ...settingsTree((setting) => isInFile(setting, contents)),
    ...(airports.length > 0 ? [airportsNode(airports)] : []),
  ]
}

/**
 * Get all leaf node IDs from a tree
 */
export function getAllLeafIds(nodes: readonly TreeNodeData[]): string[] {
  return nodes.flatMap((node) => (node.isLeaf ? [node.id] : getAllLeafIds(node.children ?? [])))
}
