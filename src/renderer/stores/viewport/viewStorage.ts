/**
 * Where the viewport store keeps its saved views: one entry of the page's storage, shared by every page of this device
 * A page writes only the airports it changed itself, so it never puts an older copy over what another page stored.
 */

import type { PersistStorage, StateStorage } from 'zustand/middleware'
import { isInsetContext, pageStorage } from '@/utils/tauriApi'
import { type AirportConfigs, isSameConfig } from './deviceViews'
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
   * An airport's config as storage holds it now, or the page's own when the page has changed it since its last write.
   * The caller takes what it returns for its own, which then does not count as a change of this page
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

/** The stored configs with those this page changed since `known` put in, and those it dropped left out */
function withOwnChanges(stored: AirportConfigs, known: AirportConfigs, own: AirportConfigs): AirportConfigs {
  const kept = Object.entries(stored).filter(([icao]) => icao in own || !(icao in known))
  const changed = Object.entries(own).filter(([icao, config]) => !isSameConfig(config, known[icao]))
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
      if (!latest || !isSameConfig(own, known[icao])) return own
      known = { ...known, [icao]: latest }
      return latest
    },
  }
}
