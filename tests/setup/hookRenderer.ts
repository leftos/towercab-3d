/**
 * A minimal React renderer for hook tests without a DOM: react's hooks are replaced by `hooks`, which keep
 * slots, refs, memo values and effect deps by call order, run effects after each render, clean them up when
 * their deps change, and render again when an external store subscribed with useSyncExternalStore changes.
 */

interface Slot {
  deps?: unknown[]
  cleanup?: (() => void) | undefined
  ref?: { current: unknown }
  memo?: { deps: unknown[]; value: unknown }
  unsubscribe?: (() => void) | undefined
}

const slots: Slot[] = []
const pending: Array<() => void> = []
let index = 0
let renderAgain: (() => void) | null = null

function depsChanged(a: unknown[] | undefined, b: unknown[] | undefined): boolean {
  return !a || !b || a.length !== b.length || a.some((value, i) => !Object.is(value, b[i]))
}

/**
 * Drives the hooks a test calls directly; `hooks` is what the test's `react` module mock returns.
 */
export const hookRenderer = {
  pending,
  begin(): void {
    index = 0
  },
  next(): Slot {
    if (!slots[index]) slots[index] = {}
    return slots[index++]
  },
  depsChanged,
  /** Sets the render to run again when an external store changes */
  setRender(render: () => void): void {
    renderAgain = render
  },
  /** An external store changed: renders again as React would */
  externalStoreChanged(): void {
    renderAgain?.()
  },
  unmount(): void {
    for (const slot of slots) {
      slot.cleanup?.()
      slot.cleanup = undefined
      slot.unsubscribe?.()
      slot.unsubscribe = undefined
    }
  },
  reset(): void {
    hookRenderer.unmount()
    slots.length = 0
    pending.length = 0
    index = 0
  },
}

export const hooks = {
  useRef: <T>(initial: T): { current: T } => {
    const slot = hookRenderer.next()
    if (!slot.ref) slot.ref = { current: initial }
    return slot.ref as { current: T }
  },
  useEffect: (fn: () => (() => void) | undefined, deps?: unknown[]): void => {
    const slot = hookRenderer.next()
    if (!depsChanged(slot.deps, deps)) return
    slot.deps = deps
    pending.push(() => {
      slot.cleanup?.()
      slot.cleanup = fn() ?? undefined
    })
  },
  useCallback: <T>(fn: T): T => fn,
  useMemo: <T>(factory: () => T, deps: unknown[]): T => {
    const slot = hookRenderer.next()
    if (!slot.memo || depsChanged(slot.memo.deps, deps)) {
      slot.memo = { deps, value: factory() }
    }
    return slot.memo.value as T
  },
  useSyncExternalStore: <T>(subscribe: (onStoreChange: () => void) => () => void, getSnapshot: () => T): T => {
    const slot = hookRenderer.next()
    if (!slot.unsubscribe) {
      slot.unsubscribe = subscribe(() => hookRenderer.externalStoreChanged())
    }
    return getSnapshot()
  },
}
