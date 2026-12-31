/**
 * Vite config that serves a build with the dev tools (TC3D_DEV_TOOLS=1) to the film script, as files and untouched,
 * beside the same `/api/*` as `pnpm run vite:headless`. The build's folder is Vite's root, given on the command line.
 */

import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import { serveCesiumAssets } from '../cesiumAssets'
import { devApiOptionsFromEnv, devApiPlugin } from '../devApi'
import { webCachePlugin } from '../webCache/plugin'

function serveBuild(): Plugin {
  return {
    name: 'serve-film-build',
    configureServer(server) {
      const serveFile = serveCesiumAssets(server.config.root, '/')
      server.middlewares.use((req, res, next) => {
        const [path] = (req.url ?? '/').split('?')
        if (path === '/') req.url = '/index.html'
        if (path === '/' || path.endsWith('.html')) res.setHeader('Content-Type', 'text/html; charset=utf-8')
        serveFile(req, res, next)
      })
    },
  }
}

export default defineConfig({
  publicDir: false,
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { hmr: false, watch: null },
  plugins: [webCachePlugin(process.env), devApiPlugin((logger) => devApiOptionsFromEnv(resolve('.'), logger)), serveBuild()],
})
