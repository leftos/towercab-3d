/**
 * Environment for child processes the dev server starts: the Cesium ion token stays only in the
 * launcher, the gate, the script and the Vite server itself, never in a child they spawn.
 */

/** Copy of an environment without TC3D_ION_TOKEN. */
export function withoutIonToken(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const copy: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(env)) {
    if (key === 'TC3D_ION_TOKEN') continue
    copy[key] = value
  }
  return copy
}
