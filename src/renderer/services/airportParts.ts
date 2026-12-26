/** The parts of an airport's saved views that a settings file can hold, and how they are imported. */

import {
  isBookmarkSlot,
  isDatablockPosition,
  readBookmark,
  readDefaultView,
  readViewportLayout,
} from '@/services/airportChecks'
import { isRecord } from '@/services/settingsFileValues'
import { useViewportStore } from '@/stores/viewportStore'
import type { AirportParts } from '@/types/exportImport'
import type { AirportViewportConfig } from '@/types/viewport'

interface AirportPart {
  /** The last part of the tree id: `airports.KOAK.bookmarks` */
  id: string
  label: string
  /** Whether there is anything under the part's name, valid or not */
  isHeld(airport: AirportParts): boolean
  badge?(airport: AirportParts): string
  /** The part alone, as it stands */
  pick(airport: AirportParts): AirportParts
  /** The part as the app can use it, and how many of its values were not valid */
  check(airport: AirportParts): CheckedParts
}

/** The valid parts of an airport in a file, and how many values were left out */
interface CheckedParts {
  taken: AirportParts
  leftOut: number
}

/** What an import of airports did */
export interface AirportsImport {
  /** The airports of which a part was imported */
  imported: string[]
  /** How many values were not valid; a bookmark counts as one */
  leftOut: number
}

function counted(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

function insetCount({ viewports }: AirportParts): number {
  if (!Array.isArray(viewports)) return 0
  return viewports.filter((viewport) => (viewport as { id?: unknown } | null)?.id !== 'main').length
}

function bookmarkCount({ bookmarks }: AirportParts): number {
  return Object.keys(bookmarks ?? {}).length
}

/** Whether there is a value and not an empty text, list or object */
function isFilled(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return false
  return typeof value !== 'object' || Object.keys(value).length > 0
}

/** A part that is taken whole or not at all; null stands for one that cannot be used */
function wholePart(part: AirportParts | null): CheckedParts {
  return part ? { taken: part, leftOut: 0 } : { taken: {}, leftOut: 1 }
}

/** The usable bookmarks: each stands for itself, so a bad one is left out alone */
function checkBookmarks({ bookmarks }: AirportParts): CheckedParts {
  if (!isRecord(bookmarks)) return wholePart(null)
  const held = Object.entries(bookmarks)
  const usable = held.flatMap(([slot, bookmark]) => {
    const read = isBookmarkSlot(slot) ? readBookmark(bookmark) : null
    return read ? [[slot, read] as const] : []
  })
  const taken = usable.length > 0 ? { bookmarks: Object.fromEntries(usable) } : {}
  return { taken, leftOut: held.length - usable.length }
}

/** The parts of an airport, in the order the windows show them */
export const AIRPORT_PARTS: readonly AirportPart[] = [
  {
    id: 'viewports',
    label: 'Viewport Layout',
    isHeld: ({ viewports }) => isFilled(viewports),
    check: (airport) => wholePart(readViewportLayout(airport)),
    badge: (airport) => (insetCount(airport) > 0 ? counted(insetCount(airport), 'inset') : 'main only'),
    pick: ({ viewports, activeViewportId, defaultConfig }) => ({
      viewports,
      activeViewportId: activeViewportId || 'main',
      defaultConfig,
    }),
  },
  {
    id: 'default3d',
    label: '3D Default View',
    isHeld: ({ default3d }) => isFilled(default3d),
    check: (airport) => {
      const default3d = readDefaultView(airport.default3d)
      return wholePart(default3d && { default3d })
    },
    pick: ({ default3d }) => ({ default3d }),
  },
  {
    id: 'default2d',
    label: '2D Default View',
    isHeld: ({ default2d }) => isFilled(default2d),
    check: (airport) => {
      const default2d = readDefaultView(airport.default2d)
      return wholePart(default2d && { default2d })
    },
    pick: ({ default2d }) => ({ default2d }),
  },
  {
    id: 'bookmarks',
    label: 'Camera Bookmarks',
    isHeld: ({ bookmarks }) => isFilled(bookmarks),
    check: checkBookmarks,
    badge: (airport) => counted(bookmarkCount(airport), 'bookmark'),
    pick: ({ bookmarks }) => ({ bookmarks }),
  },
  {
    id: 'datablockPosition',
    label: 'Datablock Position',
    isHeld: ({ datablockPosition }) => isFilled(datablockPosition),
    check: ({ datablockPosition }) => wholePart(isDatablockPosition(datablockPosition) ? { datablockPosition } : null),
    pick: ({ datablockPosition }) => ({ datablockPosition }),
  },
]

/** What a collapsed airport holds, in a few words; undefined when there is nothing to count */
export function airportBadge(airport: AirportParts): string | undefined {
  const badges = [
    ...(bookmarkCount(airport) > 0 ? [counted(bookmarkCount(airport), 'bookmark')] : []),
    ...(insetCount(airport) > 0 ? [counted(insetCount(airport), 'inset')] : []),
  ]
  return badges.length > 0 ? badges.join(', ') : undefined
}

function tickedParts(icao: string, airport: AirportParts, selectedIds: ReadonlySet<string>): AirportPart[] {
  return AIRPORT_PARTS.filter((part) => part.isHeld(airport) && selectedIds.has(`airports.${icao}.${part.id}`))
}

/** The parts of each airport whose tree ids are ticked, as they stand; an airport with none is left out */
export function tickedAirports(
  airports: Readonly<Record<string, AirportParts>>,
  selectedIds: ReadonlySet<string>,
): Record<string, AirportParts> {
  const ticked = Object.entries(airports).flatMap(([icao, airport]): [string, AirportParts][] => {
    const parts = tickedParts(icao, airport, selectedIds)
    return parts.length > 0 ? [[icao, Object.assign({}, ...parts.map((part) => part.pick(airport)))]] : []
  })
  return Object.fromEntries(ticked)
}

/** The ticked parts as the app can use them */
function checkedAirport(icao: string, airport: AirportParts, selectedIds: ReadonlySet<string>): CheckedParts {
  const checked = tickedParts(icao, airport, selectedIds).map((part) => part.check(airport))
  return {
    taken: Object.assign({}, ...checked.map(({ taken }) => taken)),
    leftOut: checked.reduce((sum, { leftOut }) => sum + leftOut, 0),
  }
}

function importedConfig(
  existing: AirportViewportConfig | undefined,
  taken: AirportParts,
  mergeMode: 'replace' | 'merge',
): AirportViewportConfig {
  const base = existing ?? { viewports: [], activeViewportId: 'main' }
  const config = { ...base, ...taken } as AirportViewportConfig
  if (mergeMode === 'replace') return config
  return {
    ...config,
    defaultConfig: config.defaultConfig ?? base.defaultConfig,
    bookmarks: taken.bookmarks ? { ...base.bookmarks, ...config.bookmarks } : base.bookmarks,
  }
}

/**
 * Writes the ticked and valid parts of a file's airports; every other part of an airport stays as it is.
 *
 * @param airports - The airports the file holds
 * @param selectedIds - The ticked tree ids
 * @param mergeMode - `merge` adds the file's bookmarks to the present ones, `replace` puts them in their place
 * @returns The airports of which a part was imported, and how many values were not valid
 */
export function importAirports(
  airports: Readonly<Record<string, AirportParts>>,
  selectedIds: ReadonlySet<string>,
  mergeMode: 'replace' | 'merge',
): AirportsImport {
  const checked = Object.entries(airports).map(([icao, airport]) => ({
    icao,
    ...checkedAirport(icao, airport, selectedIds),
  }))
  const leftOut = checked.reduce((sum, airport) => sum + airport.leftOut, 0)
  const usable = checked.filter(({ taken }) => Object.keys(taken).length > 0)
  if (usable.length === 0) return { imported: [], leftOut }
  const present = useViewportStore.getState().airportViewportConfigs
  const imported = usable.map(({ icao, taken }) => [icao, importedConfig(present[icao], taken, mergeMode)])
  useViewportStore.setState({ airportViewportConfigs: { ...present, ...Object.fromEntries(imported) } })
  return { imported: usable.map(({ icao }) => icao), leftOut }
}
