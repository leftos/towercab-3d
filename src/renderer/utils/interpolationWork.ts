/** Milliseconds the latest run of this window's aircraft interpolation loop took. */
let latestMs = 0

/** Notes how long a run of this window's interpolation loop took, in milliseconds. */
export function noteInterpolationWork(ms: number): void {
  latestMs = ms
}

/**
 * How long the latest run of this window's interpolation loop took, in milliseconds; 0 before the first. Every inset
 * loads its own copy of this module, so a caller reads the window it runs in.
 */
export function readInterpolationWork(): number {
  return latestMs
}
