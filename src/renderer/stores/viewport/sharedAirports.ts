/**
 * The airport data the devices share: what of it a page changed, and what the host holds after such a change
 */

import type { GlobalAirportViewportConfig, GlobalCameraBookmark, GlobalViewModeDefaults } from '@/types'
import { sameValues } from '@/utils/qualityLevel'
import { fromGlobalCameraBookmark, fromGlobalViewModeDefaults } from './globalSettingsSync'

type SharedAirports = Readonly<Record<string, GlobalAirportViewportConfig>>
type Bookmarks = Readonly<Record<string, GlobalCameraBookmark>>

/** A name given to a bookmark the host has; null takes its name away */
interface BookmarkName {
  name: string | null
}

type WholeBookmark = Omit<GlobalCameraBookmark, 'name'> & BookmarkName

/** What changed in a slot: a whole bookmark, its name alone, or null when it was deleted */
export type BookmarkChange = WholeBookmark | BookmarkName | null

/** What changed of one airport; each part that is there is whole, and the bookmarks go by slot */
export interface AirportChanges extends Omit<GlobalAirportViewportConfig, 'bookmarks'> {
  bookmarks?: Record<string, BookmarkChange>
}

const isWhole = (change: WholeBookmark | BookmarkName): change is WholeBookmark =>
  Object.keys(change).some((key) => key !== 'name')

/** Compared as the page holds them, so that what it fills in for an older one is no change */
function isSameDefault(known: GlobalViewModeDefaults | undefined, current: GlobalViewModeDefaults): boolean {
  return known !== undefined && sameValues(fromGlobalViewModeDefaults(known), fromGlobalViewModeDefaults(current))
}

function isSameBookmarkView(known: GlobalCameraBookmark, current: GlobalCameraBookmark): boolean {
  const viewOf = (bookmark: GlobalCameraBookmark) => ({ ...fromGlobalCameraBookmark(bookmark), name: undefined })
  return sameValues(viewOf(known), viewOf(current))
}

/** What changed in a slot the page holds a bookmark in, or undefined when nothing did */
function bookmarkChange(
  known: GlobalCameraBookmark | undefined,
  current: GlobalCameraBookmark,
): BookmarkChange | undefined {
  const name = current.name ?? null
  if (!known || !isSameBookmarkView(known, current)) return { ...current, name }
  return (known.name ?? null) === name ? undefined : { name }
}

/** What changed in a bookmark list; only a slot missing from the list the page holds was deleted */
function changedBookmarks(
  known: Bookmarks | undefined,
  current: Bookmarks | undefined,
): Record<string, BookmarkChange> | undefined {
  if (!current) return undefined
  const changes: Record<string, BookmarkChange> = {}
  for (const [slot, bookmark] of Object.entries(current)) {
    const change = bookmarkChange(known?.[slot], bookmark)
    if (change !== undefined) changes[slot] = change
  }
  for (const slot of Object.keys(known ?? {})) {
    if (!current[slot]) changes[slot] = null
  }
  return Object.keys(changes).length === 0 ? undefined : changes
}

function changedAirport(
  known: GlobalAirportViewportConfig,
  current: GlobalAirportViewportConfig,
): AirportChanges | undefined {
  const { default3d, default2d, datablockPosition } = current
  const changes: AirportChanges = {}
  if (default3d && !isSameDefault(known.default3d, default3d)) changes.default3d = default3d
  if (default2d && !isSameDefault(known.default2d, default2d)) changes.default2d = default2d
  if (datablockPosition !== undefined && datablockPosition !== known.datablockPosition) {
    changes.datablockPosition = datablockPosition
  }
  const bookmarks = changedBookmarks(known.bookmarks, current.bookmarks)
  if (bookmarks) changes.bookmarks = bookmarks
  return Object.keys(changes).length > 0 ? changes : undefined
}

/**
 * Finds what a page changed of the airport data.
 *
 * An airport or a part of it the page does not hold is no change. The views of an older version are never one,
 * since no page writes them.
 *
 * @param known - The airports as the host had them
 * @param current - The airports as the page holds them
 * @returns The changes by airport, or undefined when there are none
 */
export function changedAirports(
  known: SharedAirports,
  current: SharedAirports,
): Record<string, AirportChanges> | undefined {
  const changes: Record<string, AirportChanges> = {}
  for (const [icao, config] of Object.entries(current)) {
    const change = changedAirport(known[icao] ?? {}, config)
    if (change) changes[icao] = change
  }
  return Object.keys(changes).length > 0 ? changes : undefined
}

/** Sets a bookmark's name, or takes it away with null; a null name is never stored */
function withName(bookmark: GlobalCameraBookmark, name: string | null): GlobalCameraBookmark {
  const named = { ...bookmark }
  if (name === null) delete named.name
  else named.name = name
  return named
}

/** The list after the changes. Names alone never start a list the host does not have */
function acknowledgedBookmarks(
  known: Bookmarks | undefined,
  changes: Record<string, BookmarkChange>,
): Bookmarks | undefined {
  const made = Object.values(changes)
  if (!known && made.length > 0 && made.every((change) => change !== null && !isWhole(change))) return undefined
  const bookmarks = { ...known }
  for (const [slot, change] of Object.entries(changes)) {
    if (change === null) delete bookmarks[slot]
    else if (isWhole(change)) bookmarks[slot] = withName({ ...change, name: undefined }, change.name)
    else if (bookmarks[slot]) bookmarks[slot] = withName(bookmarks[slot], change.name)
  }
  return bookmarks
}

/**
 * The airports the host has after it stored the changes, by the rule its own merge follows (`merged_bookmarks` in
 * settings/changes.rs).
 *
 * @param known - The airports as the host had them
 * @param changes - The changes it stored
 * @returns A new record; the one given stays as it is
 */
export function withAcknowledgedAirports(
  known: SharedAirports,
  changes: Readonly<Record<string, AirportChanges>>,
): Record<string, GlobalAirportViewportConfig> {
  const airports = { ...known }
  for (const [icao, { bookmarks, ...parts }] of Object.entries(changes)) {
    const held = airports[icao]
    const list = bookmarks ? acknowledgedBookmarks(held?.bookmarks, bookmarks) : held?.bookmarks
    airports[icao] = { ...held, ...parts, ...(list && { bookmarks: list }) }
  }
  return airports
}
