import { type Alias, defineConfig } from 'vitest/config'
import { resolve } from 'path'
import { cesiumBundlePath } from './tests/setup/cesiumBundle'

/**
 * Points `cesium` at its one-file build, which loads far faster than its sources. TC3D_TEST_CESIUM=source keeps
 * the sources, as the app loads them.
 */
function cesiumAlias(): Alias[] {
  const choice = process.env.TC3D_TEST_CESIUM ?? ''
  if (choice === 'source') return []
  if (choice !== '') throw new Error(`TC3D_TEST_CESIUM must be 'source' or empty, not '${choice}'`)
  return [{ find: /^cesium$/, replacement: cesiumBundlePath() }]
}

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    setupFiles: ['./tests/setup/hookBudget.ts', './tests/setup/interpolationFrames.ts'],
    // A machine that shares its web cache has this set; no test may reach the real service
    env: { TC3D_WEB_CACHE_URL: '' },
    // Increase timeout for tests that scan large directories
    testTimeout: 60000,
    // Allow more time for beforeAll hooks (model scanning)
    hookTimeout: 120000,
  },
  resolve: {
    alias: [{ find: '@', replacement: resolve(import.meta.dirname, './src/renderer') }, ...cesiumAlias()],
  },
})
