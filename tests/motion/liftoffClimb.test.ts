// @vitest-environment node
/** After liftoff the drawn climb gains speed as the aircraft does: no surge between two 1 Hz samples and no stall at them. */
import { expect, it, vi } from 'vitest'
import { runScenario } from './harness'

vi.mock('react', async (original) => ({
  ...(await original<typeof import('react')>()),
  useEffect: (fn: () => void) => {
    fn()
  },
  useState: <T>(initial: T) => [initial, () => {}],
}))

/** A straight line between two samples 1 s apart is off a climb gaining 600 fpm a second by half of that, 1.5 m/s */
const CLIMB_TOLERANCE_MPS = 2
const FPM_TO_MPS = 0.3048 / 60
const SETTLED_S = 2
const WATCHED_S = 7

const { frames, flights } = await runScenario({ fps: 60, useVnas: true, vnasFirst: true, durationS: 245 })

it('draws the climb after liftoff at the rate the aircraft climbs', () => {
  const liftoff = flights[0].events.initial_climb
  const drawn = frames.get('DEP1') ?? []
  const offs: number[] = []
  for (let i = 1; i < drawn.length; i++) {
    const since = drawn[i].tLocal - liftoff
    if (since < SETTLED_S || since > WATCHED_S) continue
    const climb = (drawn[i].agl - drawn[i - 1].agl) / (drawn[i].frameTime - drawn[i - 1].frameTime)
    offs.push(Math.abs(climb - drawn[i].truth.vs * FPM_TO_MPS))
  }

  expect(offs.length).toBeGreaterThan(200)
  expect(Math.max(...offs)).toBeLessThan(CLIMB_TOLERANCE_MPS)
})
