import { isViewZoomed, stepBinocularKeys } from '@/hooks/binocularInput'

/** Keys that move or turn the camera */
const CAMERA_KEYS = new Set([
  'w',
  'a',
  's',
  'd',
  'q',
  'e',
  'r',
  'home',
  'arrowleft',
  'arrowright',
  'arrowup',
  'arrowdown',
])

/** They only change what other keys do */
const MODIFIERS = new Set(['shift', 'control'])

/** The other character of a zoom key, so that Shift going up or down does not make it another key */
const WITHOUT_SHIFT: Record<string, string> = { '+': '=', _: '-' }

const idOf = (key: string) => WITHOUT_SHIFT[key] ?? key.toLowerCase()

export interface HeldKeys {
  /** Whether a key that goes down or repeats must do nothing */
  refuses: (event: Pick<KeyboardEvent, 'key' | 'repeat'>) => boolean
  release: (key: string) => void
  /**
   * One step of the keyboard loop.
   *
   * @param keys - The keys that are down; those from the time of a zoom are taken out once it has closed
   * @param seconds - The time since the step before
   * @returns Whether the view is zoomed, so that the keys must not reach the camera
   */
  step: (keys: Set<string>, seconds: number) => boolean
}

/**
 * The keys that were down while the view was zoomed. Each does nothing to the view until it is let go, its
 * repeats included, also after the zoom has closed.
 */
export function createHeldKeys(): HeldKeys {
  const spent = new Set<string>()

  return {
    refuses: ({ key, repeat }) => {
      const id = idOf(key)
      // A new press shows that the key was let go, perhaps in another window
      if (!repeat) spent.delete(id)
      if (spent.has(id)) return true
      if (MODIFIERS.has(id) || !isViewZoomed()) return false
      spent.add(id)
      return repeat || CAMERA_KEYS.has(id)
    },
    release: (key) => {
      spent.delete(idOf(key))
    },
    step: (keys, seconds) => {
      if (isViewZoomed()) {
        for (const key of keys) if (!MODIFIERS.has(key)) spent.add(idOf(key))
      } else {
        for (const key of keys) if (spent.has(idOf(key))) keys.delete(key)
      }
      return stepBinocularKeys(keys, seconds)
    },
  }
}
