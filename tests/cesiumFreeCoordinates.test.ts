import { expect, it, vi } from 'vitest'

vi.mock('cesium', () => {
  throw new Error('cesium was loaded')
})

// At the top level, where loading has no timeout (tests/setup/hookBudget.ts)
const outcome = await import('@/stores/timeline/motionMath').then(
  () => 'loaded without cesium',
  (error: unknown) => `failed: ${String(error)}`,
)

it('the timeline motion maths loads without cesium', () => {
  expect(outcome).toBe('loaded without cesium')
})
