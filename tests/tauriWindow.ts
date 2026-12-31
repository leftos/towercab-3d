/**
 * A desktop host's window, whose commands a test answers. A test file imports it before any module of the app: the
 * stores read the window as they load.
 */

type Invoke = (command: string, args?: Record<string, unknown>) => Promise<unknown>

export const host: { invoke: Invoke } = { invoke: async () => null }

const stored = new Map<string, string>()
const storage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => void stored.set(key, value),
  removeItem: (key: string) => void stored.delete(key),
}

globalThis.window = {
  localStorage: storage,
  sessionStorage: storage,
  __TAURI_INTERNALS__: {
    invoke: (command: string, args?: Record<string, unknown>) => host.invoke(command, args),
    transformCallback: () => 0,
  },
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { search: '', href: 'http://localhost/' },
} as unknown as Window & typeof globalThis
