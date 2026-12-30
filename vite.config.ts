import { resolve, join } from 'node:path'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import { builtPagesPlugin } from './scripts/dev/builtPages'
import { chunkCyclePlugin } from './scripts/dev/chunkCycles'
import { serveCesiumAssets } from './scripts/dev/cesiumAssets'
import { stripCesiumDebugPlugin } from './scripts/dev/stripCesiumDebug'
import { devApiOptionsFromEnv, devApiPlugin } from './scripts/dev/devApi'
import { DEV_TOOLS_OUT_DIR, devToolsPlugin, hasDevToolsFlag } from './scripts/dev/devTools'

// Read version from package.json
const packageJson = JSON.parse(readFileSync(resolve('package.json'), 'utf-8'))
const appVersion = packageJson.version
import react from '@vitejs/plugin-react'
import { viteStaticCopy } from 'vite-plugin-static-copy'
import type { Plugin } from 'vite'

const cesiumBaseUrl = 'cesium-package'
// Use forward slashes for glob patterns (fast-glob requirement)
const cesiumSource = resolve('node_modules/cesium/Build/Cesium').replace(/\\/g, '/')

// vite-plugin-static-copy@4 computes destDir by joining `dest` with the
// matched file's directory path relative to vite's `root`. With our root at
// `src/renderer/` and source under `node_modules/cesium/Build/Cesium/<DirName>/`,
// the relative dir is `node_modules/cesium/Build/Cesium/<DirName>[/<subdir>]`
// (5+ segments). stripBase=4 strips `node_modules/cesium/Build/Cesium`, leaving
// `<DirName>[/<subdir>]/<file>` — joined with dest=`cesium-package`, that
// produces the desired `cesium-package/<DirName>/[<subdir>/]<file>` layout.
// The plugin uses `../` traversals internally to undo destDir's prefix, so the
// count is independent of project location on disk. If vite root or the cesium
// npm package's internal directory depth changes, recount and adjust.
const cesiumStripBase = 4

// TC3D_DEV_TOOLS=1 keeps the test hook (window.__tc3d) in a build that is otherwise a release's
const hasDevTools = hasDevToolsFlag(process.env)

// Check if Cesium assets already exist in dist (skip copying for faster rebuilds)
const cesiumAssetsExist = !hasDevTools && existsSync(resolve('dist/cesium-package/Workers'))

// Fast dev build mode - skip minification for faster iteration
const fastDevBuild = process.env.VITE_FAST_BUILD === '1'

// Plugin to write build mode marker after build completes
// This allows dev-wrapper.js to detect if last build was dev (unminified) or prod (minified)
function writeBuildModeMarker(): Plugin {
  let outDir = resolve('dist')
  return {
    name: 'write-build-mode-marker',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
    },
    closeBundle() {
      const mode = fastDevBuild ? 'dev' : 'prod'
      writeFileSync(join(outDir, '.build-mode'), mode)
    }
  }
}

// Middleware plugin to serve Cesium assets in dev mode
function serveCesiumDev(): Plugin {
  return {
    name: 'serve-cesium-dev',
    configureServer(server) {
      server.middlewares.use(serveCesiumAssets(cesiumSource, `/${cesiumBaseUrl}/`))
    }
  }
}

// https://vitejs.dev/config/
export default defineConfig({
  base: './',
  publicDir: resolve('src/renderer/public'),
  root: resolve('src/renderer'),

  define: {
    CESIUM_BASE_URL: JSON.stringify(`/${cesiumBaseUrl}`),
    APP_VERSION: JSON.stringify(appVersion),
    __DEV_TOOLS__: JSON.stringify(hasDevTools)
  },

  resolve: {
    alias: {
      '@': resolve('src/renderer')
    }
  },

  // esbuild pre-bundling breaks Babylon 9.x's circular imports: a module reads an export
  // that is still undefined when the bundle evaluates it (e.g. ShadersWGSL/shadowMap.fragment.js
  // throws "Cannot read properties of undefined (reading 'name')" and the app never boots).
  // Skip optimization so the browser loads the ESM directly — native ESM resolves the cycles.
  optimizeDeps: {
    exclude: ['@babylonjs/core']
  },

  // Worker configuration - compile TypeScript workers to JS
  worker: {
    format: 'es',
    rollupOptions: {
      output: {
        entryFileNames: 'assets/[name]-[hash].js'
      }
    }
  },

  build: {
    outDir: resolve(hasDevTools ? DEV_TOOLS_OUT_DIR : 'dist'),
    // Skip emptying dist if Cesium assets exist (faster rebuilds)
    // Full rebuild still happens on clean builds or after npm update cesium
    emptyOutDir: !cesiumAssetsExist,
    // Skip minification in fast dev mode (VITE_FAST_BUILD=1)
    minify: fastDevBuild ? false : 'esbuild',
    target: 'esnext',
    sourcemap: false,
    rolldownOptions: {
      // Multi-entry build: main app + inset iframe app
      input: {
        main: resolve('src/renderer/index.html'),
        inset: resolve('src/renderer/inset.html')
      },
      output: {
        // Replaces the deprecated manualChunks API. Each group emits a
        // standalone chunk, which keeps cesium/babylon/react cacheable
        // independently of the application code that imports them.
        codeSplitting: {
          groups: [
            // cesium ships its widgets as a separate @cesium/widgets package; both must land in the same chunk.
            { name: 'cesium', test: /[\\/]node_modules[\\/]@?cesium[\\/]/, priority: 10 },
            { name: 'babylon', test: /[\\/]node_modules[\\/]@babylonjs[\\/]/, priority: 10 },
            { name: 'react-vendor', test: /[\\/]node_modules[\\/](react|react-dom)[\\/]/, priority: 10 },
            // zustand must live in its own chunk: stores are split into separate
            // chunks (via dynamic imports in MigrationService etc.), and if `create`
            // ships in the main index chunk it forms a circular dep — the stores
            // call `create()` at module top level before the binding is initialized,
            // producing `TypeError: F is not a function` at boot.
            { name: 'zustand', test: /[\\/]node_modules[\\/]zustand[\\/]/, priority: 10 },
            // settingsStore reads DEFAULT_SETTINGS and calls isTauri() while its module loads, so these
            // modules must not ship in the index chunk that imports the settingsStore chunk (a chunk cycle).
            {
              name: 'settings-core',
              test: /([\\/]src[\\/]renderer[\\/](types[\\/]settings|utils[\\/](tauriApi|remoteMode|deviceDetection))\.ts$)|([\\/]node_modules[\\/]@tauri-apps[\\/])/,
              priority: 10
            }
          ]
        }
      }
    }
  },

  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      // Proxy RealTraffic API requests through Tauri backend (bypasses CORS)
      '/api/realtraffic': {
        target: 'http://localhost:8765',
        changeOrigin: true
      }
    }
  },

  plugins: [
    // The desktop app's fast dev build keeps Cesium's checks, like the dev server and the tests
    ...(fastDevBuild ? [] : [stripCesiumDebugPlugin()]),
    react(),
    serveCesiumDev(),
    // `pnpm run vite:headless` only: answers /api/* from the dev build's settings and mods
    // (scripts/dev/devApi.ts); every other serve and every build leave it out.
    devApiPlugin((logger) => devApiOptionsFromEnv(resolve('.'), logger)),
    writeBuildModeMarker(),
    devToolsPlugin(process.env),
    chunkCyclePlugin([]),
    builtPagesPlugin(['index.html', 'inset.html']),
    // Only copy Cesium assets if they don't exist (speeds up rebuilds significantly).
    //
    // The dest is `cesium-package` (NOT `cesium-package/Workers` etc) and each
    // target uses `rename: { stripBase: cesiumStripBase }`. v4 preserves the
    // matched file's directory path under dest by default; stripBase trims the
    // `node_modules/cesium/Build/Cesium` prefix off so files land at
    // `cesium-package/<DirName>/<file>` instead of nested 4 dirs deep. See the
    // `cesiumStripBase` definition above for details.
    ...(!cesiumAssetsExist ? [viteStaticCopy({
      targets: [
        { src: `${cesiumSource}/ThirdParty/**/*`, dest: cesiumBaseUrl, rename: { stripBase: cesiumStripBase } },
        { src: `${cesiumSource}/Workers/**/*`, dest: cesiumBaseUrl, rename: { stripBase: cesiumStripBase } },
        { src: `${cesiumSource}/Assets/**/*`, dest: cesiumBaseUrl, rename: { stripBase: cesiumStripBase } },
        { src: `${cesiumSource}/Widgets/**/*`, dest: cesiumBaseUrl, rename: { stripBase: cesiumStripBase } }
      ]
    })] : [])
  ]
})
