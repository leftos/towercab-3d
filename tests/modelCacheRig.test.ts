import { afterEach, describe, expect, it, vi } from 'vitest'
import { FIRST, LIST, asked, broken, openPage, rig, setUpModelHost, settle, tearDownModelHost } from './modelCacheRig'

const invoke = vi.hoisted(() => vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>())

vi.mock('@tauri-apps/api/core', () => ({ invoke }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }))

afterEach(tearDownModelHost)

describe.each(['window', 'browser'] as const)('the model host rig in a %s', (page) => {
  it('hears nothing in one test from the page of the test before, refused its list', async () => {
    setUpModelHost(invoke)
    expect(vi.isFakeTimers()).toBe(true)
    await openPage(page)
    rig.msfs.hostGeneration(FIRST)
    await settle()
    broken.add(LIST)
    rig.msfs.hostGeneration(FIRST + 1)
    await settle()
    expect(asked(LIST).length).toBeGreaterThan(0)
    // The page did start a wait for its next try
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    await tearDownModelHost()

    setUpModelHost(invoke)
    await openPage(page)
    await vi.advanceTimersByTimeAsync(5_000)
    await settle()

    expect(asked(LIST)).toEqual([])
  })
})
