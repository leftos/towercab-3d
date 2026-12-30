import { describe, expect, it, vi } from 'vitest'
import { createLoadCount } from '../src/renderer/hooks/useAircraftModels'

// These services start on load and ask a browser window what they run in.
vi.mock('@/services/AircraftModelService', () => ({ aircraftModelService: {} }))
vi.mock('@/services/MSFSModelConversionService', () => ({ MSFSModelConversionService: {} }))
vi.mock('@/services/SettingsSharedWorkerService', () => ({ settingsSharedWorkerService: {} }))

/** A load that ends when it is told to. */
function createLoad() {
  let end: (isLoaded: boolean) => void = () => {}
  let fail: (error: Error) => void = () => {}
  const load = new Promise<boolean>((resolve, reject) => {
    end = resolve
    fail = reject
  })
  return { load, end, fail }
}

const settled = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('count of the aircraft model loads under way', () => {
  it('is 0 before any, and goes up with each start and down with each end, failures included', async () => {
    const loads = createLoadCount()
    expect(loads.count()).toBe(0)
    const [first, second, third] = [createLoad(), createLoad(), createLoad()]
    loads.track('a', first.load)
    loads.track('b', second.load)
    loads.track('c', third.load)
    expect(loads.count()).toBe(3)
    first.end(true)
    await settled()
    expect(loads.count()).toBe(2)
    second.end(false)
    third.fail(new Error('gone'))
    await settled()
    expect(loads.count()).toBe(0)
  })

  it('leaves out what is asked for again after it failed, and tells of it while it loads', async () => {
    const loads = createLoadCount()
    expect(loads.retries()).toEqual([])
    loads.track('a', Promise.resolve(false))
    loads.track('b', Promise.resolve(true))
    await settled()
    const [again, twice] = [createLoad(), createLoad()]
    loads.track('a', again.load)
    loads.track('a', twice.load)
    expect(loads.count()).toBe(0)
    expect(loads.retries()).toEqual(['a'])
    again.end(false)
    await settled()
    expect(loads.retries()).toEqual(['a'])
    twice.end(false)
    await settled()
    expect(loads.retries()).toEqual([])
    loads.track('b', createLoad().load)
    expect(loads.count()).toBe(1)
  })

  it('counts a file again once a later load of it came through', async () => {
    const loads = createLoadCount()
    loads.track('a', Promise.resolve(false))
    await settled()
    loads.track('a', Promise.resolve(true))
    await settled()
    loads.track('a', createLoad().load)
    expect([loads.count(), loads.retries()]).toEqual([1, []])
  })
})
