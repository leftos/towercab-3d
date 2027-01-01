import { registerHooks } from 'node:module'
import { isCesiumBundle } from './cesiumBundle'

/** The part of a Vite module runner node that tells whether the module has been evaluated. */
export interface EvaluatedModule {
  exports?: unknown
  /** Holds `externalize` for a module Node evaluates itself. */
  meta?: object
}

export type ModuleMap = ReadonlyMap<string, EvaluatedModule>

function isExternal(node: EvaluatedModule): boolean {
  return node.meta !== undefined && 'externalize' in node.meta
}

export interface LoadCounter {
  /** Forgets earlier first loads and counts from here. */
  start(): void
  /** Adds the first loads since the last one settled to the total. */
  settle(): void
  total(): number
}

/**
 * Counts the modules evaluated for the first time. One evaluated again after a reset is no load: it is already
 * transformed and compiled. `seen` collects every node evaluated so far. Externals are counted by file instead.
 */
export function createLoadCounter(modules: ModuleMap, seen: Set<EvaluatedModule>): LoadCounter {
  let loads = 0
  function settle(): void {
    for (const node of modules.values()) {
      if (node.exports === undefined || seen.has(node)) continue
      seen.add(node)
      if (!isExternal(node)) loads++
    }
  }
  function start(): void {
    settle()
    loads = 0
  }
  start()
  return { start, settle, total: () => loads }
}

/** About the number of source files the `cesium` package holds */
const CESIUM_BUNDLE_FILES = 1600

/** How many package files a load of `url` stands for. */
export function packageFilesRead(url: string): number {
  if (!url.startsWith('file:')) return 0
  return isCesiumBundle(url) ? CESIUM_BUNDLE_FILES : 1
}

/**
 * Counts from now on the files Node's loader reads, those inside a package included; returns the running total.
 * Cesium's one-file build counts as its sources, so loading it is still load-sized work.
 */
export function countPackageFiles(): () => number {
  let files = 0
  registerHooks({
    load(url, context, nextLoad) {
      files += packageFilesRead(url)
      return nextLoad(url, context)
    },
  })
  return () => files
}

/** `reset` with the counter settled first, so clearing the exports loses no load. */
export function settledReset<T>(counter: Pick<LoadCounter, 'settle'>, reset: () => T): () => T {
  return () => {
    counter.settle()
    return reset()
  }
}
