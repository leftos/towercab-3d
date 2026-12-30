import type { Plugin } from 'vite'

/** Folder of the builds that carry the dev tools, from the repo's root; such a build is never written to `dist/`. */
export const DEV_TOOLS_BUILDS_DIR = '.tmp/tools-build'

/** Where such a build goes unless it is given a folder with `--outDir`, as a film run gives its own. */
export const DEV_TOOLS_OUT_DIR = `${DEV_TOOLS_BUILDS_DIR}/manual`

/** Whether `TC3D_DEV_TOOLS=1` asks for the dev tools (`window.__tc3d`) in a build. */
export function hasDevToolsFlag(env: NodeJS.ProcessEnv): boolean {
  return env.TC3D_DEV_TOOLS === '1'
}

/** Whether a variable says that what is built here could reach users, or that Tauri would pack another folder than it. */
function isShipping([name, value]: [string, string | undefined]): boolean {
  if (value === undefined) return false
  if (name === 'CI') return !['', '0', 'false'].includes(value.toLowerCase())
  return name === 'GITHUB_ACTIONS' || name.startsWith('TAURI_SIGNING_') || name.startsWith('TAURI_ENV_')
}

/**
 * Why a build with the dev tools must not be made in this environment, or null when it may be: one that runs in CI or
 * could be signed could reach users, and Tauri packs `dist/`, where this build is not. Names the variables that say
 * so, never their values.
 */
export function devToolsRefusal(env: NodeJS.ProcessEnv): string | null {
  if (!hasDevToolsFlag(env)) return null
  const found = Object.entries(env)
    .filter(isShipping)
    .map(([name]) => name)
  if (found.length === 0) return null
  return `TC3D_DEV_TOOLS=1 makes a build that must not be shipped, and this is set here: ${found.join(', ')}; unset TC3D_DEV_TOOLS`
}

/** Marks a build with the dev tools: refuses it where it could be shipped, says so in one line and in the page's title. */
export function devToolsPlugin(env: NodeJS.ProcessEnv): Plugin {
  return {
    name: 'tc3d-dev-tools',
    apply: (_config, { command }) => command === 'build' && hasDevToolsFlag(env),
    configResolved: ({ logger }) => {
      const refusal = devToolsRefusal(env)
      if (refusal) throw new Error(refusal)
      logger.warn('This build carries the dev tools (TC3D_DEV_TOOLS=1) and must not be shipped.')
    },
    transformIndexHtml: (html) => html.replace(/<\/title>/i, ' (dev tools)</title>'),
  }
}
