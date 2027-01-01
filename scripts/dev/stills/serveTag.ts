import type { AddressInfo } from 'node:net'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { InlineConfig, Plugin } from 'vite'
import { errorText, isMainModule, scrub } from './browser.ts'

/** What this script prints, with the port, once the tree is served. */
const READY_LINE = 'serve-tag: ready'

const DEV_API_FILE = join(import.meta.dirname, '..', 'devApi.ts')
const ENTRY_FILES = ['/src/renderer/main.tsx', '/src/renderer/inset-main.tsx']

/**
 * Put in front of a page's entry module as it is served: the page's Cesium and its last drawn
 * widget become reachable as `__rel`, and asset calls to Cesium ion go through the dev API's route,
 * so a build older than that route needs no token in the page either.
 */
const ENTRY_HOOK = [
  "import * as __relCesium from 'cesium'",
  'globalThis.__rel = { Cesium: __relCesium, widget: null }',
  'const __relWidget = __relCesium.CesiumWidget.prototype',
  'const __relRender = __relWidget.render',
  '__relWidget.render = function () { globalThis.__rel.widget = this; return __relRender.call(this) }',
  "__relCesium.Ion.defaultServer = location.origin + '/api/ion/'",
].join(';')

/** The served text of a module: an entry file with the hook in front, or null for any other module. */
export function hookEntry(code: string, id: string): string | null {
  const path = id.replace(/\\/g, '/').split('?')[0]
  return ENTRY_FILES.some((entry) => path.endsWith(entry)) ? `${ENTRY_HOOK};${code}` : null
}

/** The port in the line this script prints when it is ready, or null for any other line. */
export function parseServeTagPort(line: string): number | null {
  const match = new RegExp(`^${READY_LINE} (\\d+)$`).exec(line.trim())
  return match ? Number(match[1]) : null
}

/**
 * Serves `tree` with its own Vite and its own config, except for the dev API, which is the one
 * beside this script. Takes the first free port from `firstPort` up. No file of the tree changes but
 * Vite's cache, in a folder of its own so that a dev server running in the tree keeps its own.
 */
async function serveTree(tree: string, firstPort: number): Promise<number> {
  process.chdir(tree)
  const viteFile = join(tree, 'node_modules', 'vite', 'dist', 'node', 'index.js')
  const vite = (await import(pathToFileURL(viteFile).href)) as typeof import('vite')
  const { module: devApi } = await vite.runnerImport<typeof import('../devApi')>(DEV_API_FILE)
  const mode = devApi.DEV_API_MODE
  const loaded = await vite.loadConfigFromFile({ command: 'serve', mode }, join(tree, 'vite.config.ts'), tree)
  if (!loaded) throw new Error(`no Vite config in ${tree}`)
  const plugins = ((loaded.config.plugins ?? []) as unknown[]).flat(Number.POSITIVE_INFINITY) as (Plugin | false | null)[]
  const own = plugins.filter((plugin) => plugin && plugin.name !== devApi.DEV_API_PLUGIN_NAME)
  const today: InlineConfig = {
    configFile: false,
    mode,
    cacheDir: join(tree, '.tmp', 'compare-vite'),
    plugins: [
      devApi.devApiPlugin((logger) => devApi.devApiOptionsFromEnv(tree, logger)),
      {
        name: 'serve-tag-entry-hook',
        // A merge drops a null of `today`, so the watcher is turned off once the config is resolved.
        configResolved(config) {
          config.server.watch = null
        },
        enforce: 'pre',
        transform(code, id) {
          const hooked = hookEntry(code, id)
          return hooked === null ? undefined : { code: hooked, map: null }
        },
      },
    ],
    server: { port: firstPort, strictPort: false, host: 'localhost', hmr: false },
  }
  const server = await vite.createServer(vite.mergeConfig({ ...loaded.config, plugins: own }, today))
  await server.listen()
  return (server.httpServer?.address() as AddressInfo).port
}

async function entry(): Promise<void> {
  const [tree, firstPort] = process.argv.slice(2)
  if (!tree || !/^\d+$/.test(firstPort ?? '')) {
    console.error('usage: pnpm exec node scripts/dev/stills/serveTag.ts <tree> <first port>')
    process.exit(1)
  }
  try {
    console.log(`${READY_LINE} ${await serveTree(resolve(tree), Number(firstPort))}`)
  } catch (error) {
    console.error(`serve-tag: ${scrub(errorText(error))}`)
    process.exit(1)
  }
}

if (isMainModule(import.meta.url)) void entry()
