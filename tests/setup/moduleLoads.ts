/** The part of a Vite module runner node that tells whether the module has been evaluated. */
export interface EvaluatedModule {
  exports?: unknown
  /** Holds `externalize` for a module Node evaluates itself. */
  meta?: object
}

export type ModuleMap = ReadonlyMap<string, EvaluatedModule>

/** Every node that holds exports now, with that object. */
export function heldExports(modules: ModuleMap): Map<EvaluatedModule, unknown> {
  const held = new Map<EvaluatedModule, unknown>()
  for (const node of modules.values()) {
    if (node.exports !== undefined) held.set(node, node.exports)
  }
  return held
}

function isExternal(node: EvaluatedModule): boolean {
  return node.meta !== undefined && 'externalize' in node.meta
}

/**
 * The nodes evaluated since `before` was taken. Compares the exports object, not the `evaluated` flag, because a
 * module reset and imported again in between is evaluated at both ends but holds a new object.
 * An external differs: Vitest wraps it in a new proxy each time, though Node evaluates it once, so `before` having
 * the node at all means it is not a load.
 */
export function countLoads(before: ReadonlyMap<EvaluatedModule, unknown>, modules: ModuleMap): number {
  let loads = 0
  for (const node of modules.values()) {
    if (node.exports === undefined) continue
    if (isExternal(node) ? !before.has(node) : node.exports !== before.get(node)) loads++
  }
  return loads
}

export interface LoadCounter {
  /** Forgets earlier loads and counts from here. */
  start(): void
  /** Adds the loads since the last snapshot to the total and takes a new one. */
  settle(): void
  total(): number
}

/** `externals` collects the external nodes seen evaluated, and outlives the counter's `start()` and `settle()`. */
export function createLoadCounter(modules: ModuleMap, externals: Set<EvaluatedModule>): LoadCounter {
  function snapshot(): Map<EvaluatedModule, unknown> {
    const held = heldExports(modules)
    for (const node of held.keys()) {
      if (isExternal(node)) externals.add(node)
    }
    for (const node of externals) {
      if (!held.has(node)) held.set(node, undefined)
    }
    return held
  }
  let before = snapshot()
  let loads = 0
  return {
    start() {
      before = snapshot()
      loads = 0
    },
    settle() {
      loads += countLoads(before, modules)
      before = snapshot()
    },
    total: () => loads,
  }
}

/** `reset` with the counter settled first, so clearing the exports loses no load. */
export function settledReset<T>(counter: Pick<LoadCounter, 'settle'>, reset: () => T): () => T {
  return () => {
    counter.settle()
    return reset()
  }
}
