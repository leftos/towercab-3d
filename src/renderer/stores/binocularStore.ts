import type { Cartesian3 } from 'cesium'
import { create } from 'zustand'
import { BINOCULAR_TAP_MS } from '@/constants/camera'
import { useSettingsStore } from '@/stores/settingsStore'
import { clampStrength } from '@/utils/binoculars'
import { isInsetContext } from '@/utils/tauriApi'

/** Held as long as the key or button is down, or kept by a tap until the next one */
export type BinocularHold = 'held' | 'latched'

/** What the zoom looks at: a followed aircraft, a direction in the world, or with neither the middle of the view */
export interface BinocularAim {
  callsign: string | null
  direction: Cartesian3 | null
}

/** What the main window's buttons ask of an active inset, whose zoom lives in its own window */
export type BinocularRequest =
  | { action: 'press' | 'release'; at: number }
  | { action: 'strength'; factor: number }
  | { action: 'close' }

/** Degrees to the right and up, at the kept field of view */
interface AimNudge {
  heading: number
  pitch: number
}

interface BinocularStore extends BinocularAim {
  /** Null while there is no zoom, and while it closes */
  hold: BinocularHold | null
  pressedAt: number
  /** Counts the openings, so that a new aim is told from the old one */
  opening: number
  strength: number
  isStrengthChanged: boolean
  /** How far the zoom is open in the drawn picture, from 0 to 1 */
  progress: number
  /** The drags the camera has not taken yet */
  nudge: AimNudge
  /** The strength last chosen in this inset, which does not leave it */
  insetStrength: number | null
  /** In the main window, the inset that is zoomed */
  zoomedInset: string | null
  /** In the main window, the last thing asked of an inset */
  insetRequest: { viewportId: string; request: BinocularRequest } | null

  open: (aim: BinocularAim, strength: number, at: number) => void
  /** The key or button is let go: ends a hold, and turns a tap into a kept zoom */
  release: (at: number) => void
  /** Lets the picture go back to the kept view */
  close: () => void
  /** Ends the zoom without the movement back */
  cut: () => void
  scaleStrength: (factor: number) => void
  nudgeAim: (heading: number, pitch: number) => void
  takeNudge: () => AimNudge
  setProgress: (progress: number) => void
  reportInset: (viewportId: string, isInsetZoomed: boolean) => void
  askInset: (viewportId: string, request: BinocularRequest) => void
}

const NO_NUDGE: AimNudge = { heading: 0, pitch: 0 }

/** The strength the next zoom starts from */
export function keptStrength(): number {
  return useBinocularStore.getState().insetStrength ?? useSettingsStore.getState().camera.binocularStrength
}

function keepStrength(strength: number): void {
  if (isInsetContext()) useBinocularStore.setState({ insetStrength: strength })
  else useSettingsStore.getState().updateCameraSettings({ binocularStrength: strength })
}

/** Whether this window's view is drawn through the binoculars, the way back to the kept view included */
export function isZoomed(state: Pick<BinocularStore, 'hold' | 'progress'>): boolean {
  return state.hold !== null || state.progress > 0
}

/** Whether the active view is zoomed, be it this window's own or an inset */
export function isActiveViewZoomed(state: Pick<BinocularStore, 'hold' | 'progress' | 'zoomedInset'>): boolean {
  return isZoomed(state) || state.zoomedInset !== null
}

/**
 * The binoculars: a zoom laid over this window's view for a while. It is not saved, and it holds nothing of
 * the view itself, which the camera hooks and `viewportStore` keep as it was.
 */
export const useBinocularStore = create<BinocularStore>()((set, get) => {
  const end = (progress: number) => {
    const { hold, strength, isStrengthChanged } = get()
    set({ hold: null, isStrengthChanged: false, nudge: NO_NUDGE, progress })
    if (hold !== null && isStrengthChanged) keepStrength(strength)
  }
  return {
    callsign: null,
    direction: null,
    hold: null,
    pressedAt: 0,
    opening: 0,
    strength: 1,
    isStrengthChanged: false,
    progress: 0,
    nudge: NO_NUDGE,
    insetStrength: null,
    zoomedInset: null,
    insetRequest: null,

    open: ({ callsign, direction }, strength, at) =>
      set((state) => ({
        callsign,
        direction,
        strength,
        hold: 'held',
        pressedAt: at,
        opening: state.opening + 1,
        isStrengthChanged: false,
        nudge: NO_NUDGE,
      })),
    release: (at) => {
      const { hold, pressedAt, close } = get()
      if (hold !== 'held') return
      if (at - pressedAt < BINOCULAR_TAP_MS) set({ hold: 'latched' })
      else close()
    },
    close: () => {
      if (get().hold !== null) end(get().progress)
    },
    cut: () => {
      if (isZoomed(get())) end(0)
    },
    scaleStrength: (factor) => {
      if (get().hold === null) return
      set((state) => ({ strength: clampStrength(state.strength * factor), isStrengthChanged: true }))
    },
    nudgeAim: (heading, pitch) => {
      const { hold, callsign, nudge } = get()
      if (hold === null || callsign !== null) return
      set({ nudge: { heading: nudge.heading + heading, pitch: nudge.pitch + pitch } })
    },
    takeNudge: () => {
      const { nudge } = get()
      if (nudge !== NO_NUDGE) set({ nudge: NO_NUDGE })
      return nudge
    },
    setProgress: (progress) => {
      if (progress !== get().progress) set({ progress })
    },
    reportInset: (viewportId, isInsetZoomed) => {
      const { zoomedInset } = get()
      if (isInsetZoomed) set({ zoomedInset: viewportId })
      else if (zoomedInset === viewportId) set({ zoomedInset: null })
    },
    askInset: (viewportId, request) => set({ insetRequest: { viewportId, request } }),
  }
})
