import { create } from 'zustand'
import type { LoadedScenery } from '@/types/mod'

interface InsetSceneryState {
  /** Scenery of the airport the main window sent, or null without any; used in inset windows only */
  scenery: LoadedScenery | null
}

/** An inset window loads no mods, so the scenery it draws comes from the main window and is held here. */
export const useInsetSceneryStore = create<InsetSceneryState>()(() => ({ scenery: null }))
