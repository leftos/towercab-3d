import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hookState } from '@/hooks/hookRenderer.testing'
import { useAirportWater } from '@/hooks/useAirportWater'
import { loadAirportWater } from '@/services/waterService'
import type { WaterShape } from '@/utils/waterShapes'

vi.mock('react', async () => (await import('@/hooks/hookRenderer.testing')).reactFake)
vi.mock('@/services/waterService', () => ({ loadAirportWater: vi.fn() }))

type Shapes = readonly WaterShape[] | null
const load = vi.mocked(loadAirportWater)
const shapesOf = (minX: number): Shapes => [{ minX, minY: 0, maxX: minX + 1, maxY: 1, rings: [] }]
const FIRST = shapesOf(1)
const SECOND = shapesOf(2)

/** The asks under way, each answered by the test */
let asks: Array<{ icao: string; resolve: (shapes: Shapes) => void; reject: (error: Error) => void }> = []

/** One render of the hook with its effects run */
function render(icao: string | null): Shapes {
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer, one render per call
  const shapes = useAirportWater(icao)
  hookState.runEffects()
  return shapes
}

/** Lets the answers given reach the hook */
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

beforeEach(() => {
  asks = []
  load.mockImplementation((icao) => new Promise((resolve, reject) => asks.push({ icao, resolve, reject })))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  hookState.unmount()
  hookState.reset()
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

describe('useAirportWater', () => {
  it('answers null until the shapes arrive, then the same array while nothing changes', async () => {
    expect(render('KMSP')).toBeNull()
    expect(render('KMSP')).toBeNull()
    asks[0].resolve(FIRST)
    await settle()
    expect(render('KMSP')).toBe(FIRST)
    expect(render('KMSP')).toBe(FIRST)
    expect(load.mock.calls).toEqual([['KMSP']])
  })

  it('keeps the shapes of the second airport when the first answers last', async () => {
    render('KMSP')
    render('KSEA')
    asks[1].resolve(SECOND)
    await settle()
    asks[0].resolve(FIRST)
    await settle()
    expect(render('KSEA')).toBe(SECOND)
  })

  it("drops the last airport's shapes as soon as the airport changes", async () => {
    render('KMSP')
    asks[0].resolve(FIRST)
    await settle()
    expect(render('KSEA')).toBeNull()
  })

  it('sets no state when it is unmounted while loading', async () => {
    render('KMSP')
    hookState.unmount()
    hookState.clear()
    asks[0].resolve(FIRST)
    await settle()
    expect(hookState.isDirty()).toBe(false)
  })

  it('logs a failure once, stays null, and asks again at the next selection', async () => {
    render('KMSP')
    asks[0].reject(new Error('no KMSP'))
    await settle()
    expect(render('KMSP')).toBeNull()
    expect(console.error).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledTimes(1)
    render('KSEA')
    render('KMSP')
    expect(load.mock.calls).toEqual([['KMSP'], ['KSEA'], ['KMSP']])
  })

  it('asks nothing without an airport', () => {
    expect(render(null)).toBeNull()
    expect(load).not.toHaveBeenCalled()
  })

  it('asks at most twice and ends with the shapes when it is mounted twice, as in StrictMode', async () => {
    render('KMSP')
    hookState.unmount()
    const slots = hookState.suspend()
    for (const slot of slots) slot.deps = undefined
    hookState.resume(slots)
    render('KMSP')
    expect(load.mock.calls.length).toBeLessThanOrEqual(2)
    asks[0].resolve(FIRST)
    asks[asks.length - 1].resolve(SECOND)
    await settle()
    expect(render('KMSP')).toBe(SECOND)
  })
})
