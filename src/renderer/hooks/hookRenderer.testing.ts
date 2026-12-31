/**
 * A minimal React renderer for hook tests without a DOM: it keeps refs, state and effect deps by call order,
 * queues effects at each render for the test to run, and tells whether they left state changed.
 */

export interface Slot {
  deps?: unknown[]
  cleanup?: (() => void) | undefined
  ref?: { current: unknown }
  value?: unknown
  hasValue?: boolean
  set?: (next: unknown) => void
}
const slots: Slot[] = []
let effects: Array<() => void> = []
let layoutEffects: Array<() => void> = []
let index = 0
let dirty = false
const depsChanged = (a: unknown[] | undefined, b: unknown[] | undefined) =>
  !a || !b || a.length !== b.length || a.some((value, i) => !Object.is(value, b[i]))
const slot = (): Slot => {
  if (!slots[index]) slots[index] = {}
  return slots[index++]
}
const register = (target: Slot, fn: () => (() => void) | undefined, deps: unknown[] | undefined) => {
  if (!depsChanged(target.deps, deps)) return
  target.deps = deps
  const run = () => {
    target.cleanup?.()
    target.cleanup = fn() ?? undefined
  }
  return run
}
export const hookState = {
  begin() {
    index = 0
    effects = []
    layoutEffects = []
  },
  clear() {
    dirty = false
  },
  isDirty: () => dirty,
  runLayoutEffects() {
    const queued = layoutEffects.splice(0)
    for (const run of queued) run()
  },
  runEffects() {
    const queued = effects.splice(0)
    for (const run of queued) run()
  },
  reset() {
    slots.length = 0
    index = 0
    effects = []
    layoutEffects = []
    dirty = false
  },
  /** Takes out the view rendered so far, to go on with it after another (`resume`) */
  suspend(): Slot[] {
    return slots.splice(0)
  },
  resume(held: Slot[]) {
    slots.splice(0, slots.length, ...held)
  },
  unmount() {
    for (const target of slots) {
      target.cleanup?.()
      target.cleanup = undefined
    }
  },
  useRef<T>(initial: T): { current: T } {
    const target = slot()
    if (!target.ref) target.ref = { current: initial }
    return target.ref as { current: T }
  },
  useState<T>(initial: T | (() => T)): [T, (next: T | ((previous: T) => T)) => void] {
    const target = slot()
    if (!target.hasValue) {
      target.hasValue = true
      target.value = typeof initial === 'function' ? (initial as () => T)() : initial
    }
    if (!target.set) {
      target.set = (next: unknown) => {
        const value = typeof next === 'function' ? (next as (previous: unknown) => unknown)(target.value) : next
        if (Object.is(value, target.value)) return
        target.value = value
        dirty = true
      }
    }
    return [target.value as T, target.set as (next: T | ((previous: T) => T)) => void]
  },
  useEffect(fn: () => (() => void) | undefined, deps?: unknown[]) {
    const run = register(slot(), fn, deps)
    if (run) effects.push(run)
  },
  useLayoutEffect(fn: () => (() => void) | undefined, deps?: unknown[]) {
    const run = register(slot(), fn, deps)
    if (run) layoutEffects.push(run)
  },
}

/** What a test's `react` module mock returns */
export const reactFake = {
  useRef: hookState.useRef,
  useState: hookState.useState,
  useEffect: hookState.useEffect,
  useLayoutEffect: hookState.useLayoutEffect,
}
