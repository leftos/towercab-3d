import { defineConfig } from 'vitest/config'
import { resolve } from 'path'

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
    alias: {
      '@': resolve(__dirname, './src/renderer'),
    },
  },
})
