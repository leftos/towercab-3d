/** Narrowest the drawer gets beside the scene, in pixels */
export const DRAWER_MIN_WIDTH = 340

/** Widest window, in pixels, that the drawer fills whole */
export const DRAWER_FULL_WINDOW_WIDTH = 640

/** Token for the width the drawer takes beside the scene (global.css) */
export const DRAWER_WIDTH_PROPERTY = '--drawer-w'

/** Window event sent after --drawer-w changes, for code that reads the token instead of using it in CSS */
export const DRAWER_WIDTH_EVENT = 'settings-drawer-width'

/** Largest share of the window the drawer takes beside the scene */
const DRAWER_MAX_SHARE = 0.62

/** What Escape does while the drawer is open */
export type EscapeAction = 'ignore' | 'close' | 'closeAndConsume'

/** Where the keyboard focus is: in the drawer, or anywhere else */
export type FocusPlace = 'drawer' | 'elsewhere'

/**
 * The widest the drawer can be drawn.
 *
 * @param windowWidth - Width of the window in pixels
 * @returns The limit in pixels, which is the whole window for a narrow one
 */
export function drawerMaxWidth(windowWidth: number): number {
  if (windowWidth <= DRAWER_FULL_WINDOW_WIDTH) return windowWidth
  return Math.max(DRAWER_MIN_WIDTH, windowWidth * DRAWER_MAX_SHARE)
}

/**
 * The width the drawer is drawn at.
 *
 * @param stored - The width the user dragged it to, in pixels
 * @param windowWidth - Width of the window in pixels
 * @returns The stored width within the limits, or the whole window for a narrow one
 */
export function drawerWidth(stored: number, windowWidth: number): number {
  if (windowWidth <= DRAWER_FULL_WINDOW_WIDTH) return windowWidth
  return Math.min(Math.max(stored, DRAWER_MIN_WIDTH), drawerMaxWidth(windowWidth))
}

/** What decides who gets an Escape press while the drawer is open */
export interface EscapeState {
  /** A modal is open or a command is being typed */
  inputBlockedElsewhere: boolean
  /** A datablock position is being typed, a measurement is half made or the tower positioning wizard runs */
  sceneActionPending: boolean
  focus: FocusPlace
}

/**
 * What an Escape press does while the drawer is open.
 *
 * Only a press with the focus inside the drawer is the drawer's alone. From elsewhere a pending scene action keeps
 * the key, and otherwise the drawer closes without consuming it, so an open search, menu or popover can close too,
 * while the camera leaves a prevented key alone.
 *
 * @param state - What else may need the key, and where the focus is
 * @returns `ignore` when the key is someone else's, `closeAndConsume` when the focus is in the drawer, `close` when
 *   the press closes the drawer without consuming the key
 */
export function escapeAction(state: EscapeState): EscapeAction {
  if (state.inputBlockedElsewhere) return 'ignore'
  if (state.focus === 'drawer') return 'closeAndConsume'
  if (state.sceneActionPending) return 'ignore'
  return 'close'
}

/**
 * Whether an Escape press is a fresh press rather than a held key's repeat.
 *
 * @param event - The keyboard event's repeat and defaultPrevented flags
 * @returns True only when the key is not a repeat and no handler has prevented its default
 */
export function isFreshEscape(event: { repeat: boolean; defaultPrevented: boolean }): boolean {
  return !event.repeat && !event.defaultPrevented
}
