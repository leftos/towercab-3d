import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MAP_CREDIT_BAND_EVENT, observeMapCreditBand } from '@/hooks/useMapCreditBand'

/** Records what is observed and lets a test report a height, as the browser would after a layout. */
class FakeResizeObserver {
  static last: FakeResizeObserver
  observed: unknown[] = []
  disconnect = vi.fn()
  constructor(private callback: (entries: unknown[]) => void) {
    FakeResizeObserver.last = this
  }
  observe(target: unknown) {
    this.observed.push(target)
  }
  report(height: number) {
    this.callback([{ borderBoxSize: [{ blockSize: height, inlineSize: 300 }] }])
  }
}

describe('observeMapCreditBand', () => {
  const properties = new Map<string, string>()
  const onBandChange = vi.fn()
  const strip = {} as HTMLElement

  beforeEach(() => {
    properties.clear()
    onBandChange.mockClear()
    const target = new EventTarget()
    target.addEventListener(MAP_CREDIT_BAND_EVENT, onBandChange)
    vi.stubGlobal('window', target)
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    vi.stubGlobal('document', {
      documentElement: {
        style: {
          setProperty: (name: string, value: string) => properties.set(name, value),
          removeProperty: (name: string) => properties.delete(name),
        },
      },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('a 36 px strip sets a 45 px band, and a second report updates it', () => {
    observeMapCreditBand(strip)
    expect(FakeResizeObserver.last.observed).toEqual([strip])

    FakeResizeObserver.last.report(36)
    expect(properties.get('--map-credits-h')).toBe('45px')

    FakeResizeObserver.last.report(52)
    expect(properties.get('--map-credits-h')).toBe('61px')
  })

  it('the band event fires after the write, and only when the value changes', () => {
    const seen: (string | undefined)[] = []
    onBandChange.mockImplementation(() => seen.push(properties.get('--map-credits-h')))
    observeMapCreditBand(strip)

    FakeResizeObserver.last.report(36)
    FakeResizeObserver.last.report(36)
    FakeResizeObserver.last.report(52)

    expect(seen).toEqual(['45px', '61px'])
  })

  it('cleanup removes the property and disconnects', () => {
    const cleanup = observeMapCreditBand(strip)
    FakeResizeObserver.last.report(36)

    cleanup()

    expect(properties.has('--map-credits-h')).toBe(false)
    expect(FakeResizeObserver.last.disconnect).toHaveBeenCalledTimes(1)
  })
})
