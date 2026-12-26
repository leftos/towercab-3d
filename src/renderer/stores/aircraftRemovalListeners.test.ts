import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addAircraftRemovalListener, notifyAircraftRemoved } from '@/stores/aircraftRemovalListeners'

describe('the aircraft removal listeners', () => {
  const removers: (() => void)[] = []
  const add = (listener: (callsigns: string[]) => void) => {
    const remove = addAircraftRemovalListener(listener)
    removers.push(remove)
    return remove
  }
  const error = vi.fn()

  beforeEach(() => {
    error.mockClear()
    vi.spyOn(console, 'error').mockImplementation(error)
  })

  afterEach(() => {
    for (const remove of removers.splice(0)) remove()
    vi.restoreAllMocks()
  })

  it('are called with the callsigns that were removed', () => {
    const listener = vi.fn()
    add(listener)
    notifyAircraftRemoved(['BAW1', 'DLH2'])
    expect(listener).toHaveBeenCalledExactlyOnceWith(['BAW1', 'DLH2'])
  })

  it('are not called when nothing was removed', () => {
    const listener = vi.fn()
    add(listener)
    notifyAircraftRemoved([])
    expect(listener).not.toHaveBeenCalled()
  })

  it('are not called once taken off', () => {
    const listener = vi.fn()
    add(listener)()
    notifyAircraftRemoved(['BAW1'])
    expect(listener).not.toHaveBeenCalled()
  })

  it('are all called when one of them throws, and the error is logged', () => {
    const failure = new Error('broken')
    const listener = vi.fn()
    add(() => {
      throw failure
    })
    add(listener)
    expect(() => notifyAircraftRemoved(['BAW1'])).not.toThrow()
    expect(listener).toHaveBeenCalledExactlyOnceWith(['BAW1'])
    expect(error).toHaveBeenCalledExactlyOnceWith('[Timeline] Aircraft removal listener threw:', failure)
  })
})
