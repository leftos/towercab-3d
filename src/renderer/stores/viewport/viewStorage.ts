/**
 * Where the viewport store keeps its saved views: one entry of the page's storage, shared by every page of this device
 * A page writes only what it changed itself, each airport's view and each shared part of it judged alone, so it never
 * puts an older copy over what another page stored.
 */

import type { PersistStorage, StateStorage } from 'zustand/middleware'
import { isInsetContext, pageStorage } from '@/utils/tauriApi'
import { type AirportConfigs, isSameConfig, isSamePart } from './deviceViews'
import type { AirportViewportConfig, GlobalOrbitSettings } from './viewportHelpers'

const ENTRY_NAME = 'viewport-store'

/** What the viewport store saves */
interface SavedViews {
  airportViewportConfigs: AirportConfigs
  currentAirportIcao: string | null
  globalOrbitSettings: GlobalOrbitSettings
}

interface ViewStorage {
  /** The entry's name in the page's storage */
  name: string
  /** Undefined when the page has no storage, which the persist middleware reports */
  storage: PersistStorage<SavedViews> | undefined
  /**
   * The page's own config of an airport with the view storage holds now, or as it is when the page has changed the view
   * since its last write. The caller takes the view for its own, which then does not count as a change of this page.
   * Bookmarks, default views and the label position stay the page's: another tab's may be older than the host's
   */
  latestOf: (icao: string, own: AirportViewportConfig | undefined) => AirportViewportConfig | undefined
}

function openPageStorage(): StateStorage | undefined {
  try {
    return pageStorage()
  } catch (error) {
    console.error('[ViewStorage] The page has no storage for the saved views:', error)
    return undefined
  }
}

/** A config or a bookmark list whose values are judged one by one */
type Parts = Readonly<Record<string, unknown>>

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null

function isSameValue(a: unknown, b: unknown): boolean {
  return a === b || (isObject(a) && isObject(b) && isSamePart(a, b))
}

/** The stored values with those this page changed since `known` put in, and those it dropped left out */
function withOwnValues(stored: Parts, known: Parts, own: Parts): Parts {
  const keys = new Set([...Object.keys(stored), ...Object.keys(own)])
  const values = [...keys].map((key) => [key, isSameValue(own[key], known[key]) ? stored[key] : own[key]])
  return Object.fromEntries(values.filter(([, value]) => value !== undefined))
}

type Bookmarks = AirportViewportConfig['bookmarks']

/** The stored bookmarks with this page's changes by slot; a list the page did not touch stays as it is, absent too */
function withOwnBookmarks(stored: Bookmarks, known: Bookmarks, own: Bookmarks): Bookmarks {
  if (isSamePart(own, known)) return stored
  return withOwnValues({ ...stored }, { ...known }, { ...own }) as Bookmarks
}

/** No view and nothing shared, as what an airport the page did not know is judged against */
const NOTHING_KNOWN: AirportViewportConfig = { viewports: [], activeViewportId: '' }

/**
 * An airport's stored config with the parts this page changed put in: the view as one part, each bookmark as one and
 * every other value as one. Having no view is no change of an airport the page did not know
 */
function withOwnParts(
  stored: AirportViewportConfig,
  known: AirportViewportConfig,
  own: AirportViewportConfig,
): AirportViewportConfig {
  const isActiveChanged = own.viewports.length > 0 && own.activeViewportId !== known.activeViewportId
  const { viewports, activeViewportId } = isActiveChanged || !isSamePart(own.viewports, known.viewports) ? own : stored
  const bookmarks = withOwnBookmarks(stored.bookmarks, known.bookmarks, own.bookmarks)
  const parts = withOwnValues({ ...stored }, { ...known }, { ...own })
  return { ...parts, viewports, activeViewportId, ...(bookmarks && { bookmarks }) }
}

/** Whether a config holds what it did; the view goes first, since its text is what the next camera move is compared with */
function isUnchanged(own: AirportViewportConfig, known: AirportViewportConfig | undefined): boolean {
  return isSamePart(own.viewports, known?.viewports) && isSameConfig(own, known)
}

function isSameView(own: AirportViewportConfig | undefined, known: AirportViewportConfig | undefined): boolean {
  return own?.activeViewportId === known?.activeViewportId && isSamePart(own?.viewports, known?.viewports)
}

/** The stored configs with what this page changed since `known` put in, and the airports it dropped left out */
function withOwnChanges(stored: AirportConfigs, known: AirportConfigs, own: AirportConfigs): AirportConfigs {
  const kept = Object.entries(stored).filter(([icao]) => icao in own || !(icao in known))
  const changed = Object.entries(own)
    .filter(([icao, config]) => config !== known[icao])
    .flatMap(([icao, config]): [string, AirportViewportConfig][] => {
      const present = stored[icao]
      if (present) return [[icao, withOwnParts(present, known[icao] ?? NOTHING_KNOWN, config)]]
      return isUnchanged(config, known[icao]) ? [] : [[icao, config]]
    })
  return Object.fromEntries([...kept, ...changed])
}

/** The airports' configs in a parsed entry, or null when it holds none */
function configsIn(entry: { state?: Partial<SavedViews> } | null): AirportConfigs | null {
  const configs = entry?.state?.airportViewportConfigs
  return configs && typeof configs === 'object' ? configs : null
}

function isSameSave(a: SavedViews, b: SavedViews): boolean {
  return (
    a.airportViewportConfigs === b.airportViewportConfigs &&
    a.currentAirportIcao === b.currentAirportIcao &&
    a.globalOrbitSettings === b.globalOrbitSettings
  )
}

export function createViewStorage(): ViewStorage {
  const page = openPageStorage()
  /** The page's own objects as it last read or wrote them */
  let saved: SavedViews | null = null
  /**
   * The page's own configs as they stood at its last read, write or opening, which a change is judged against. Where
   * another page has stored a newer one this is still the page's own, or its older copy would count as a change
   */
  let known: AirportConfigs = {}
  /** The entry this page last read or wrote, and the configs in it, null when none can be read */
  let entry: string | null = null
  let stored: AirportConfigs | null = null

  const readEntry = (): string | null => (page?.getItem(ENTRY_NAME) as string | null | undefined) ?? null

  const readStored = (): AirportConfigs | null => {
    const present = readEntry()
    if (present === entry) return stored
    entry = present
    stored = null
    try {
      stored = configsIn(JSON.parse(present ?? 'null'))
    } catch (error) {
      console.error('[ViewStorage] The stored views are unreadable, written anew at the next change:', error)
    }
    return stored
  }

  const storage: PersistStorage<SavedViews> | undefined = page && {
    getItem: () => {
      entry = readEntry()
      stored = null
      // The persist middleware reports what this throws
      const value = JSON.parse(entry ?? 'null')
      stored = configsIn(value)
      saved = value?.state ?? null
      known = stored ?? {}
      return value
    },
    setItem: (name, { state, version }) => {
      // An inset's page writes nothing, so it must not take its own views for the stored ones
      if (isInsetContext() || (saved && isSameSave(saved, state))) return
      const own = state.airportViewportConfigs
      const present = readStored()
      const merged = present ? withOwnChanges(present, known, own) : own
      const written = JSON.stringify({ state: { ...state, airportViewportConfigs: merged }, version })
      page.setItem(name, written)
      saved = state
      known = own
      entry = written
      stored = merged
    },
    removeItem: (name) => page.removeItem(name),
  }

  return {
    name: ENTRY_NAME,
    storage,
    latestOf: (icao, own) => {
      const latest = readStored()?.[icao]
      if (!latest || !isSameView(own, known[icao])) return own
      const { viewports, activeViewportId } = latest
      known = { ...known, [icao]: { ...known[icao], viewports, activeViewportId } }
      return { ...own, viewports, activeViewportId }
    },
  }
}
