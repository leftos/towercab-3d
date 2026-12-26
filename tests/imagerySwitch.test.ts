import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ImageryAdjustments } from '@/types'
import {
  type AdjustableImageryLayer,
  createImagerySwitch,
  type ImageryLayerCollection,
  type ImagerySelection,
  type ImagerySwitchDeps,
} from '@/utils/imagerySwitch'

const GOOGLE_KEY = 'google-secret-key'
const ION_TOKEN = 'ion-secret-token'
const NO_ADJUSTMENTS: ImageryAdjustments = { hueShift: 0, saturation: 1, brightness: 1, contrast: 1 }
const REFUSED_MESSAGE = 'Google refused the Maps key, so Bing imagery is shown. Check the key in Settings.'
const GENERIC_MESSAGE = 'Google imagery could not be loaded, so Bing imagery is shown.'
const REFUSED_NO_FALLBACK = 'Google refused the Maps key, and no other imagery is available.'
const GENERIC_NO_FALLBACK = 'Google imagery could not be loaded, and no other imagery is available.'

interface FakeLayer extends AdjustableImageryLayer {
  id: number
  destroyed: boolean
  destroy(): void
}

let nextLayerId = 0

function makeLayer(): FakeLayer {
  const layer: FakeLayer = {
    id: nextLayerId++,
    hue: 0,
    saturation: 1,
    brightness: 1,
    contrast: 1,
    destroyed: false,
    destroy() {
      layer.destroyed = true
    },
  }
  return layer
}

interface CountingLayer extends FakeLayer {
  readonly writes: number
}

function makeCountingLayer(): CountingLayer {
  let hue = 0
  let saturation = 1
  let brightness = 1
  let contrast = 1
  let writes = 0
  const layer: CountingLayer = {
    id: nextLayerId++,
    destroyed: false,
    get writes() {
      return writes
    },
    get hue() {
      return hue
    },
    set hue(value: number) {
      writes += 1
      hue = value
    },
    get saturation() {
      return saturation
    },
    set saturation(value: number) {
      writes += 1
      saturation = value
    },
    get brightness() {
      return brightness
    },
    set brightness(value: number) {
      writes += 1
      brightness = value
    },
    get contrast() {
      return contrast
    },
    set contrast(value: number) {
      writes += 1
      contrast = value
    },
    destroy() {
      layer.destroyed = true
    },
  }
  return layer
}

function fakeCollection(initial: FakeLayer[] = []) {
  const items = [...initial]
  const calls: string[] = []
  const collection: ImageryLayerCollection<FakeLayer> = {
    get length() {
      return items.length
    },
    get(index) {
      return items[index]
    },
    add(layer, index) {
      calls.push(`add:${layer.id}@${index}`)
      items.splice(index, 0, layer)
    },
    remove(layer, destroy) {
      calls.push(`remove:${layer.id}:${destroy}`)
      const index = items.indexOf(layer)
      if (index >= 0) items.splice(index, 1)
      if (destroy) layer.destroy()
    },
  }
  return { items, calls, collection }
}

interface Deferred<T> {
  promise: Promise<T>
  resolve(value: T): void
  reject(error: unknown): void
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

interface ConsoleCall {
  method: string
  args: unknown[]
}

let consoleCalls: ConsoleCall[] = []
let warnSpy: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  consoleCalls = []
  const record = (method: string) => (...args: unknown[]) => {
    consoleCalls.push({ method, args })
  }
  warnSpy = vi.spyOn(console, 'warn').mockImplementation(record('warn'))
  vi.spyOn(console, 'error').mockImplementation(record('error'))
  vi.spyOn(console, 'log').mockImplementation(record('log'))
  vi.spyOn(console, 'info').mockImplementation(record('info'))
  vi.spyOn(console, 'debug').mockImplementation(record('debug'))
})

afterEach(() => {
  try {
    for (const call of consoleCalls) {
      for (const arg of call.args) {
        expect(typeof arg, `${call.method} logged a non-string argument`).toBe('string')
        expect(String(arg), `${call.method} logged the key`).not.toContain(GOOGLE_KEY)
        expect(String(arg), `${call.method} logged the ion token`).not.toContain(ION_TOKEN)
      }
    }
  } finally {
    vi.restoreAllMocks()
  }
})

interface HarnessOptions {
  initial?: FakeLayer[]
  notify?: ((text: string) => void) | null
  isDestroyed?: () => boolean
}

function setup(options: HarnessOptions = {}) {
  const layers = fakeCollection(options.initial ?? [])
  const googleCalls: { apiKey: string; deferred: Deferred<{ layer: FakeLayer; provider: string }> }[] = []
  const bingCalls: Deferred<FakeLayer>[] = []
  let copyrightBegins = 0
  const copyrightShows: string[] = []
  const notifications: string[] = []
  const tellings: { text: string; key: string }[] = []
  const googleLoaded: string[] = []
  const notifyOption = options.notify
  const notify =
    notifyOption === null
      ? undefined
      : (notifyOption ??
        ((text: string, key: string) => {
          notifications.push(text)
          tellings.push({ text, key })
        }))
  const deps: ImagerySwitchDeps<FakeLayer, string> = {
    layers: layers.collection,
    createGoogleLayer: (apiKey) => {
      const pending = deferred<{ layer: FakeLayer; provider: string }>()
      googleCalls.push({ apiKey, deferred: pending })
      return pending.promise
    },
    createBingLayer: () => {
      const pending = deferred<FakeLayer>()
      bingCalls.push(pending)
      return pending.promise
    },
    beginCopyrightSwitch: () => {
      copyrightBegins += 1
      return (provider: string) => copyrightShows.push(provider)
    },
    onGoogleLoaded: (apiKey) => googleLoaded.push(apiKey),
    ...(notify ? { notify } : {}),
    isDestroyed: options.isDestroyed ?? (() => false),
  }
  return {
    switcher: createImagerySwitch(deps),
    layers: layers.items,
    records: layers.calls,
    googleCalls,
    bingCalls,
    copyrightBegins: () => copyrightBegins,
    copyrightShows,
    notifications,
    tellings,
    googleLoaded,
  }
}

type Harness = ReturnType<typeof setup>

function selection(overrides: Partial<ImagerySelection> = {}): ImagerySelection {
  return {
    provider: 'google',
    googleMapsApiKey: GOOGLE_KEY,
    cesiumIonToken: ION_TOKEN,
    cesiumAdjustments: NO_ADJUSTMENTS,
    googleAdjustments: NO_ADJUSTMENTS,
    ...overrides,
  }
}

async function resolveGoogle(
  harness: Harness,
  callIndex: number,
  layer = makeLayer(),
  provider = `google-provider-${callIndex}`,
) {
  harness.googleCalls[callIndex].deferred.resolve({ layer, provider })
  await flush()
  return layer
}

async function resolveBing(harness: Harness, callIndex: number, layer = makeLayer()) {
  harness.bingCalls[callIndex].resolve(layer)
  await flush()
  return layer
}

async function rejectGoogle(harness: Harness, callIndex: number, error: unknown) {
  harness.googleCalls[callIndex].deferred.reject(error)
  await flush()
}

async function rejectBing(harness: Harness, callIndex: number, error: unknown) {
  harness.bingCalls[callIndex].reject(error)
  await flush()
}

function failureError(status: number | undefined, message = `failed with ${GOOGLE_KEY}`) {
  const error: Record<string, unknown> = {
    message,
    response: { url: `https://tile.googleapis.com/?key=${GOOGLE_KEY}`, body: GOOGLE_KEY },
    url: `https://tile.googleapis.com/?key=${GOOGLE_KEY}`,
  }
  if (status !== undefined) error.statusCode = status
  return error
}

function errorLogs(): ConsoleCall[] {
  return consoleCalls.filter((call) => call.method === 'error')
}

describe('one base layer', () => {
  it('a ready layer replaces and destroys the layer at index 0, which stays until then', async () => {
    const oldLayer = makeLayer()
    const harness = setup({ initial: [oldLayer] })

    harness.switcher.select(selection({ provider: 'cesium' }))
    expect(harness.layers).toEqual([oldLayer])
    expect(oldLayer.destroyed).toBe(false)

    const newLayer = await resolveBing(harness, 0)
    expect(harness.layers).toEqual([newLayer])
    expect(oldLayer.destroyed).toBe(true)
    expect(harness.records).toContain(`remove:${oldLayer.id}:true`)
    expect(harness.records).toContain(`add:${newLayer.id}@0`)
    const removedAt = harness.records.indexOf(`remove:${oldLayer.id}:true`)
    const addedAt = harness.records.indexOf(`add:${newLayer.id}@0`)
    expect(removedAt).toBeLessThan(addedAt)
  })

  it('when neither Google nor Bing can be made the old layer stays', async () => {
    const oldLayer = makeLayer()
    const harness = setup({ initial: [oldLayer] })

    harness.switcher.select(selection())
    await rejectGoogle(harness, 0, failureError(403))
    expect(harness.bingCalls).toHaveLength(1)
    expect(harness.layers).toEqual([oldLayer])
    expect(oldLayer.destroyed).toBe(false)

    await rejectBing(harness, 0, failureError(500))
    expect(harness.layers).toEqual([oldLayer])
    expect(oldLayer.destroyed).toBe(false)
    expect(harness.notifications).toEqual([REFUSED_NO_FALLBACK])
  })
})

describe('one attempt per choice', () => {
  it('the same choice is not tried twice in a row after success', async () => {
    const harness = setup()
    harness.switcher.select(selection())
    const layer = await resolveGoogle(harness, 0)

    harness.switcher.select(selection({ googleAdjustments: { ...NO_ADJUSTMENTS, saturation: 1.5 } }))

    expect(harness.googleCalls).toHaveLength(1)
    expect(harness.layers).toEqual([layer])
    expect(harness.copyrightBegins()).toBe(1)
  })

  it('the same choice is not tried twice in a row after failure', async () => {
    const oldLayer = makeLayer()
    const harness = setup({ initial: [oldLayer] })
    harness.switcher.select(selection({ cesiumIonToken: '' }))
    await rejectGoogle(harness, 0, failureError(403))
    expect(harness.notifications).toEqual([REFUSED_NO_FALLBACK])

    harness.switcher.select(selection({ cesiumIonToken: '' }))
    await flush()

    expect(harness.googleCalls).toHaveLength(1)
    expect(harness.copyrightBegins()).toBe(1)
    expect(harness.notifications).toEqual([REFUSED_NO_FALLBACK])
    expect(harness.layers).toEqual([oldLayer])
  })

  it('a changed key after a refusal is a new choice and is tried', async () => {
    const harness = setup()
    harness.switcher.select(selection({ cesiumIonToken: '' }))
    await rejectGoogle(harness, 0, failureError(403))
    expect(harness.googleCalls).toHaveLength(1)

    harness.switcher.select(selection({ googleMapsApiKey: 'new-key', cesiumIonToken: '' }))
    expect(harness.googleCalls).toHaveLength(2)
    expect(harness.googleCalls[1].apiKey).toBe('new-key')
    const layer = await resolveGoogle(harness, 1)
    expect(harness.layers).toEqual([layer])
  })

  it('changing to the other provider or its credential is a new choice', async () => {
    const harness = setup()
    harness.switcher.select(selection())
    await resolveGoogle(harness, 0)

    harness.switcher.select(selection({ provider: 'cesium' }))
    expect(harness.bingCalls).toHaveLength(1)
    await resolveBing(harness, 0)

    harness.switcher.select(selection({ provider: 'cesium', cesiumIonToken: 'other-token' }))
    expect(harness.bingCalls).toHaveLength(2)
    expect(harness.googleCalls).toHaveLength(1)
  })

  it('the credential of the provider not chosen changes nothing', async () => {
    const harness = setup()
    harness.switcher.select(selection())
    const googleLayer = await resolveGoogle(harness, 0)

    harness.switcher.select(selection({ cesiumIonToken: 'other-token' }))
    expect(harness.googleCalls).toHaveLength(1)
    expect(harness.bingCalls).toHaveLength(0)
    expect(harness.layers).toEqual([googleLayer])

    harness.switcher.select(selection({ provider: 'cesium', cesiumIonToken: 'other-token' }))
    const bingLayer = await resolveBing(harness, 0)
    harness.switcher.select(selection({ provider: 'cesium', cesiumIonToken: 'other-token', googleMapsApiKey: 'another-key' }))
    expect(harness.googleCalls).toHaveLength(1)
    expect(harness.bingCalls).toHaveLength(1)
    expect(harness.layers).toEqual([bingLayer])
  })

  it('23 slider moves after a refusal leave one base layer and one attempt', async () => {
    const harness = setup()
    harness.switcher.select(selection())
    await rejectGoogle(harness, 0, failureError(403))
    const fallbackLayer = await resolveBing(harness, 0)
    expect(harness.notifications).toHaveLength(1)

    const cesiumAdjustments: ImageryAdjustments = { hueShift: 0, saturation: 1, brightness: 1.3, contrast: 1 }
    for (let i = 0; i < 23; i += 1) {
      const googleAdjustments = { ...NO_ADJUSTMENTS, saturation: 1 + i / 10 }
      harness.switcher.select(selection({ cesiumAdjustments, googleAdjustments }))
    }

    expect(harness.googleCalls).toHaveLength(1)
    expect(harness.bingCalls).toHaveLength(1)
    expect(harness.layers).toEqual([fallbackLayer])
    expect(harness.notifications).toHaveLength(1)
    expect(fallbackLayer.brightness).toBeCloseTo(1.3)
  })
})

describe('latest choice wins', () => {
  it('Google, then Cesium, then Google quickly, settled in the opposite order, ends with one Google layer', async () => {
    const harness = setup()
    harness.switcher.select(selection())
    harness.switcher.select(selection({ provider: 'cesium' }))
    harness.switcher.select(selection())
    expect(harness.googleCalls).toHaveLength(2)
    expect(harness.bingCalls).toHaveLength(1)

    const latest = await resolveGoogle(harness, 1, makeLayer(), 'latest-google')
    expect(harness.layers).toEqual([latest])
    expect(harness.copyrightShows).toEqual(['latest-google'])

    const staleBing = makeLayer()
    await resolveBing(harness, 0, staleBing)
    expect(staleBing.destroyed).toBe(true)
    expect(harness.layers).toEqual([latest])

    const staleGoogle = makeLayer()
    await resolveGoogle(harness, 0, staleGoogle, 'first-google')
    expect(staleGoogle.destroyed).toBe(true)
    expect(harness.layers).toEqual([latest])
    expect(harness.copyrightShows).toEqual(['latest-google'])
  })

  it('a refusal that arrives after the user went back to Cesium tells nothing', async () => {
    const harness = setup()
    harness.switcher.select(selection())
    harness.switcher.select(selection({ provider: 'cesium' }))

    await rejectGoogle(harness, 0, failureError(403))
    expect(harness.notifications).toEqual([])
    expect(errorLogs()).toEqual([])
    expect(harness.bingCalls).toHaveLength(1)

    const bingLayer = await resolveBing(harness, 0)
    expect(harness.layers).toEqual([bingLayer])
  })

  it('a Google layer that arrives after the viewer is destroyed is destroyed and never added', async () => {
    let destroyed = false
    const harness = setup({ isDestroyed: () => destroyed })
    harness.switcher.select(selection())
    destroyed = true

    const layer = await resolveGoogle(harness, 0)

    expect(layer.destroyed).toBe(true)
    expect(harness.layers).toEqual([])
    expect(harness.copyrightShows).toEqual([])
    expect(harness.notifications).toEqual([])
    expect(consoleCalls).toEqual([])
  })

  it('a Google layer that arrives after unmount is destroyed and never added', async () => {
    const harness = setup()
    harness.switcher.select(selection())
    harness.switcher.dispose()

    const layer = await resolveGoogle(harness, 0)

    expect(layer.destroyed).toBe(true)
    expect(harness.layers).toEqual([])
    expect(harness.copyrightShows).toEqual([])
    expect(harness.notifications).toEqual([])
    expect(consoleCalls).toEqual([])
  })

  it('a failure that arrives after the viewer is destroyed is not logged or told', async () => {
    let destroyed = false
    const harness = setup({ isDestroyed: () => destroyed })
    harness.switcher.select(selection())
    destroyed = true

    await rejectGoogle(harness, 0, failureError(403))

    expect(harness.notifications).toEqual([])
    expect(consoleCalls).toEqual([])
    expect(harness.bingCalls).toHaveLength(0)
  })

  it('a fallback that becomes ready after a later choice is destroyed and reports nothing', async () => {
    const harness = setup()
    harness.switcher.select(selection())
    await rejectGoogle(harness, 0, failureError(403))
    expect(harness.bingCalls).toHaveLength(1)
    expect(harness.notifications).toEqual([])

    harness.switcher.select(selection({ provider: 'cesium', cesiumIonToken: 'other-token' }))
    expect(harness.bingCalls).toHaveLength(2)

    const staleFallback = makeLayer()
    await resolveBing(harness, 0, staleFallback)
    expect(staleFallback.destroyed).toBe(true)
    expect(harness.notifications).toEqual([])
    expect(harness.layers).toEqual([])

    const latestBing = await resolveBing(harness, 1)
    expect(harness.layers).toEqual([latestBing])
    expect(harness.notifications).toEqual([])
  })

  it('a fallback that arrives after unmount is destroyed and reports nothing', async () => {
    const harness = setup()
    harness.switcher.select(selection())
    await rejectGoogle(harness, 0, failureError(403))
    expect(harness.notifications).toEqual([])

    harness.switcher.dispose()
    const fallbackLayer = await resolveBing(harness, 0)

    expect(fallbackLayer.destroyed).toBe(true)
    expect(harness.layers).toEqual([])
    expect(harness.notifications).toEqual([])
  })

  it('reports Google success for a key only when that layer is added', async () => {
    const harness = setup()
    harness.switcher.select(selection({ googleMapsApiKey: 'key-1', cesiumIonToken: '' }))
    harness.switcher.select(selection({ googleMapsApiKey: 'key-2', cesiumIonToken: '' }))

    const latest = await resolveGoogle(harness, 1, makeLayer(), 'latest')
    expect(harness.layers).toEqual([latest])
    expect(harness.googleLoaded).toEqual(['key-2'])

    const stale = await resolveGoogle(harness, 0, makeLayer(), 'stale')
    expect(stale.destroyed).toBe(true)
    expect(harness.googleLoaded).toEqual(['key-2'])
  })

  it('a fallback failure after a later choice tells and logs nothing', async () => {
    const harness = setup()
    harness.switcher.select(selection())
    await rejectGoogle(harness, 0, failureError(403))
    expect(harness.bingCalls).toHaveLength(1)
    const logCount = errorLogs().length

    harness.switcher.select(selection({ provider: 'cesium', cesiumIonToken: 'other-token' }))
    expect(harness.bingCalls).toHaveLength(2)
    await rejectBing(harness, 0, failureError(500))

    expect(harness.notifications).toEqual([])
    expect(errorLogs()).toHaveLength(logCount)
  })

  it('a fallback failure after unmount tells and logs nothing', async () => {
    const harness = setup()
    harness.switcher.select(selection())
    await rejectGoogle(harness, 0, failureError(403))
    expect(harness.notifications).toEqual([])
    const logCount = errorLogs().length

    harness.switcher.dispose()
    await rejectBing(harness, 0, failureError(500))

    expect(harness.notifications).toEqual([])
    expect(errorLogs()).toHaveLength(logCount)
  })

  it('a plain Cesium failure after a later choice tells and logs nothing', async () => {
    const harness = setup()
    harness.switcher.select(selection({ provider: 'cesium' }))
    harness.switcher.select(selection())
    expect(harness.bingCalls).toHaveLength(1)

    await rejectBing(harness, 0, failureError(500))

    expect(harness.notifications).toEqual([])
    expect(errorLogs()).toEqual([])
  })
})

describe('fallback', () => {
  it.each([400, 401, 403])('Google refusal status %i falls back to Bing and tells the user', async (status) => {
    const oldLayer = makeLayer()
    const harness = setup({ initial: [oldLayer] })
    harness.switcher.select(selection())

    await rejectGoogle(harness, 0, failureError(status))
    const fallbackLayer = await resolveBing(harness, 0)

    expect(harness.layers).toEqual([fallbackLayer])
    expect(oldLayer.destroyed).toBe(true)
    expect(harness.notifications).toEqual([REFUSED_MESSAGE])
    expect(harness.copyrightShows).toEqual([])
  })

  it.each([500, undefined])('another Google failure (status %s) falls back to Bing with the generic message', async (status) => {
    const harness = setup()
    harness.switcher.select(selection())

    await rejectGoogle(harness, 0, failureError(status))
    const fallbackLayer = await resolveBing(harness, 0)

    expect(harness.layers).toEqual([fallbackLayer])
    expect(harness.notifications).toEqual([GENERIC_MESSAGE])
  })

  it('without an ion token a refused Google choice says no other imagery is available', async () => {
    const oldLayer = makeLayer()
    const harness = setup({ initial: [oldLayer] })
    harness.switcher.select(selection({ cesiumIonToken: '' }))

    await rejectGoogle(harness, 0, failureError(403))

    expect(harness.bingCalls).toHaveLength(0)
    expect(harness.layers).toEqual([oldLayer])
    expect(oldLayer.destroyed).toBe(false)
    expect(harness.notifications).toEqual([REFUSED_NO_FALLBACK])
  })

  it('without an ion token another Google failure says no other imagery is available', async () => {
    const oldLayer = makeLayer()
    const harness = setup({ initial: [oldLayer] })
    harness.switcher.select(selection({ cesiumIonToken: '' }))

    await rejectGoogle(harness, 0, failureError(503))

    expect(harness.bingCalls).toHaveLength(0)
    expect(harness.layers).toEqual([oldLayer])
    expect(harness.notifications).toEqual([GENERIC_NO_FALLBACK])
  })

  it('a failing fallback tells the user no other imagery is available once and logs both failures', async () => {
    const oldLayer = makeLayer()
    const harness = setup({ initial: [oldLayer] })
    harness.switcher.select(selection())

    await rejectGoogle(harness, 0, failureError(403))
    await rejectBing(harness, 0, failureError(500))

    expect(harness.notifications).toEqual([REFUSED_NO_FALLBACK])
    expect(harness.layers).toEqual([oldLayer])
    expect(oldLayer.destroyed).toBe(false)
    const logs = errorLogs()
    expect(logs).toHaveLength(2)
    expect(String(logs[0].args[0])).toContain('Google')
    expect(String(logs[0].args[0])).toContain('403')
    expect(String(logs[1].args[0])).toContain('Cesium Ion')
    expect(String(logs[1].args[0])).toContain('500')
  })

  it('a later Cesium choice with the same ion token adopts the fallback layer', async () => {
    const harness = setup()
    harness.switcher.select(selection())
    await rejectGoogle(harness, 0, failureError(403))
    const fallbackLayer = await resolveBing(harness, 0)
    expect(harness.notifications).toEqual([REFUSED_MESSAGE])

    harness.switcher.select(selection({ provider: 'cesium' }))
    await flush()

    expect(harness.bingCalls).toHaveLength(1)
    expect(harness.googleCalls).toHaveLength(1)
    expect(harness.layers).toEqual([fallbackLayer])
    expect(harness.notifications).toEqual([REFUSED_MESSAGE])
  })

  it('a Cesium choice with a different token does not adopt the fallback', async () => {
    const harness = setup()
    harness.switcher.select(selection({ cesiumIonToken: 'token-1' }))
    await rejectGoogle(harness, 0, failureError(403))
    const fallbackLayer = await resolveBing(harness, 0)

    harness.switcher.select(selection({ provider: 'cesium', cesiumIonToken: 'token-2' }))
    expect(harness.bingCalls).toHaveLength(2)
    const replacement = await resolveBing(harness, 1)

    expect(harness.layers).toEqual([replacement])
    expect(fallbackLayer.destroyed).toBe(true)
  })

  it('a failure tells the key of the failed attempt after the key was cleared', async () => {
    const harness = setup()
    harness.switcher.select(selection({ googleMapsApiKey: 'key-1', cesiumIonToken: '' }))
    harness.switcher.select(selection({ googleMapsApiKey: '', cesiumIonToken: '' }))

    await rejectGoogle(harness, 0, failureError(403))

    expect(harness.notifications).toEqual([REFUSED_NO_FALLBACK])
    expect(harness.tellings).toEqual([{ text: REFUSED_NO_FALLBACK, key: 'key-1' }])
  })

  it('a failed fallback tells the key of the failed Google attempt', async () => {
    const harness = setup()
    harness.switcher.select(selection({ googleMapsApiKey: 'key-1' }))
    harness.switcher.select(selection({ googleMapsApiKey: '' }))

    await rejectGoogle(harness, 0, failureError(403))
    await rejectBing(harness, 0, failureError(500))

    expect(harness.notifications).toEqual([REFUSED_NO_FALLBACK])
    expect(harness.tellings).toEqual([{ text: REFUSED_NO_FALLBACK, key: 'key-1' }])
  })
})

describe('colours follow what is shown', () => {
  it("while the fallback shows the Cesium adjustments apply, not Google's", async () => {
    const cesiumAdjustments: ImageryAdjustments = { hueShift: 90, saturation: 0.5, brightness: 1.2, contrast: 0.8 }
    const googleAdjustments: ImageryAdjustments = { hueShift: -45, saturation: 1.5, brightness: 0.7, contrast: 1.1 }
    const harness = setup()
    harness.switcher.select(selection({ cesiumAdjustments, googleAdjustments }))
    await rejectGoogle(harness, 0, failureError(403))
    const fallbackLayer = await resolveBing(harness, 0)

    expect(fallbackLayer.hue).toBeCloseTo(Math.PI / 2)
    expect(fallbackLayer.saturation).toBe(0.5)
    expect(fallbackLayer.brightness).toBe(1.2)
    expect(fallbackLayer.contrast).toBe(0.8)

    harness.switcher.select(
      selection({
        cesiumAdjustments,
        googleAdjustments: { hueShift: 180, saturation: 2, brightness: 1.5, contrast: 0.5 },
      }),
    )
    expect(fallbackLayer.hue).toBeCloseTo(Math.PI / 2)
    expect(fallbackLayer.saturation).toBe(0.5)

    const nextCesium: ImageryAdjustments = { hueShift: -90, saturation: 0.25, brightness: 0.9, contrast: 1.4 }
    harness.switcher.select(selection({ cesiumAdjustments: nextCesium, googleAdjustments }))
    expect(fallbackLayer.hue).toBeCloseTo(-Math.PI / 2)
    expect(fallbackLayer.saturation).toBe(0.25)
    expect(fallbackLayer.brightness).toBe(0.9)
    expect(fallbackLayer.contrast).toBe(1.4)
    expect(harness.googleCalls).toHaveLength(1)
    expect(harness.bingCalls).toHaveLength(1)
  })

  it('a slider move only updates the shown layer without switching again', async () => {
    const first: ImageryAdjustments = { hueShift: 30, saturation: 1.1, brightness: 1, contrast: 1 }
    const second: ImageryAdjustments = { hueShift: -60, saturation: 0.8, brightness: 1.2, contrast: 0.9 }
    const harness = setup()
    harness.switcher.select(selection({ googleAdjustments: first }))
    const layer = await resolveGoogle(harness, 0)
    expect(layer.hue).toBeCloseTo(Math.PI / 6)
    const records = [...harness.records]

    harness.switcher.select(selection({ googleAdjustments: second }))

    expect(layer.hue).toBeCloseTo(-Math.PI / 3)
    expect(layer.saturation).toBe(0.8)
    expect(layer.brightness).toBe(1.2)
    expect(layer.contrast).toBe(0.9)
    expect(harness.googleCalls).toHaveLength(1)
    expect(harness.bingCalls).toHaveLength(0)
    expect(harness.layers).toEqual([layer])
    expect(harness.records).toEqual(records)
    expect(harness.copyrightBegins()).toBe(1)
    expect(harness.copyrightShows).toHaveLength(1)
  })
})

describe('adjustment writes', () => {
  it('a missing credential applies changed adjustments to the shown layer by the shown provider', async () => {
    const shown = makeCountingLayer()
    const first: ImageryAdjustments = { hueShift: 0, saturation: 1, brightness: 1, contrast: 1 }
    const second: ImageryAdjustments = { hueShift: 90, saturation: 0.5, brightness: 0.8, contrast: 1.2 }
    const harness = setup()
    harness.switcher.select(selection({ googleAdjustments: first }))
    await resolveGoogle(harness, 0, shown)
    const writesShown = shown.writes
    expect(shown.hue).toBeCloseTo(0)

    harness.switcher.select(selection({ googleMapsApiKey: '', googleAdjustments: second }))
    expect(shown.writes).toBeGreaterThan(writesShown)
    expect(shown.hue).toBeCloseTo(Math.PI / 2)
    expect(shown.saturation).toBe(0.5)
    expect(shown.brightness).toBe(0.8)
    expect(shown.contrast).toBe(1.2)
    expect(harness.copyrightBegins()).toBe(1)
    expect(harness.googleCalls).toHaveLength(1)
    expect(warnSpy).toHaveBeenCalledTimes(1)

    const writesAfterMove = shown.writes
    harness.switcher.select(selection({ googleMapsApiKey: '', googleAdjustments: second }))
    expect(shown.writes).toBe(writesAfterMove)
    expect(warnSpy).toHaveBeenCalledTimes(1)
  })

  it('a missing credential does not write the other provider adjustments onto the shown layer', async () => {
    const fallback = makeCountingLayer()
    const cesium: ImageryAdjustments = { hueShift: 0, saturation: 1, brightness: 1, contrast: 1 }
    const google: ImageryAdjustments = { hueShift: 60, saturation: 0.7, brightness: 1.1, contrast: 0.9 }
    const harness = setup()
    harness.switcher.select(selection({ cesiumAdjustments: cesium, googleAdjustments: cesium }))
    await rejectGoogle(harness, 0, failureError(403))
    await resolveBing(harness, 0, fallback)
    const writesShown = fallback.writes

    harness.switcher.select(selection({ googleMapsApiKey: '', cesiumAdjustments: cesium, googleAdjustments: google }))
    expect(fallback.writes).toBe(writesShown)
    expect(fallback.hue).toBeCloseTo(0)

    const nextCesium: ImageryAdjustments = { hueShift: 45, saturation: 1.3, brightness: 0.7, contrast: 1 }
    harness.switcher.select(
      selection({ googleMapsApiKey: '', cesiumAdjustments: nextCesium, googleAdjustments: google }),
    )
    expect(fallback.writes).toBeGreaterThan(writesShown)
    expect(fallback.hue).toBeCloseTo(Math.PI / 4)
    expect(fallback.saturation).toBe(1.3)
    expect(harness.copyrightBegins()).toBe(1)
  })

  it('a running load arrives with the newest colours after a missing-credential select', async () => {
    const first: ImageryAdjustments = { hueShift: 0, saturation: 1, brightness: 1, contrast: 1 }
    const second: ImageryAdjustments = { hueShift: -90, saturation: 0.4, brightness: 1.1, contrast: 1.3 }
    const harness = setup()
    harness.switcher.select(selection({ googleAdjustments: first }))
    harness.switcher.select(selection({ googleMapsApiKey: '', googleAdjustments: second }))
    expect(harness.googleCalls).toHaveLength(1)

    const layer = await resolveGoogle(harness, 0)

    expect(layer.hue).toBeCloseTo(-Math.PI / 2)
    expect(layer.saturation).toBe(0.4)
    expect(layer.brightness).toBe(1.1)
    expect(layer.contrast).toBe(1.3)
    expect(harness.copyrightShows).toHaveLength(1)
    expect(harness.notifications).toEqual([])
  })

  it('the same adjustments twice write the shown layer only once', async () => {
    const shown = makeCountingLayer()
    const first: ImageryAdjustments = { hueShift: 0, saturation: 1, brightness: 1, contrast: 1 }
    const second: ImageryAdjustments = { hueShift: 30, saturation: 1.2, brightness: 0.9, contrast: 1.1 }
    const harness = setup()
    harness.switcher.select(selection({ googleAdjustments: first }))
    await resolveGoogle(harness, 0, shown)

    harness.switcher.select(selection({ googleAdjustments: second }))
    const writesAfterMove = shown.writes
    expect(shown.hue).toBeCloseTo(Math.PI / 6)

    harness.switcher.select(selection({ googleAdjustments: { ...second } }))
    expect(shown.writes).toBe(writesAfterMove)
  })

  it('an unchanged select leaves the brightness night darkening set', async () => {
    const shown = makeCountingLayer()
    const adjustments: ImageryAdjustments = { hueShift: 0, saturation: 1, brightness: 1, contrast: 1 }
    const harness = setup()
    harness.switcher.select(selection({ googleAdjustments: adjustments }))
    await resolveGoogle(harness, 0, shown)
    shown.brightness = 0.55
    const writesAfterDarkening = shown.writes

    harness.switcher.select(selection({ googleAdjustments: { ...adjustments } }))

    expect(shown.brightness).toBe(0.55)
    expect(shown.writes).toBe(writesAfterDarkening)
  })
})

describe('missing credential', () => {
  it('Google without a key warns and leaves the layer on the globe', () => {
    const oldLayer = makeLayer()
    const harness = setup({ initial: [oldLayer] })

    harness.switcher.select(selection({ googleMapsApiKey: '' }))

    expect(warnSpy).toHaveBeenCalledWith('[useImageryProvider] Google Maps selected but no API key provided')
    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(harness.googleCalls).toHaveLength(0)
    expect(harness.copyrightBegins()).toBe(0)
    expect(harness.layers).toEqual([oldLayer])
    expect(oldLayer.destroyed).toBe(false)
    expect(harness.notifications).toEqual([])
    expect(errorLogs()).toEqual([])
  })

  it('Cesium without a token warns and leaves the layer on the globe', () => {
    const oldLayer = makeLayer()
    const harness = setup({ initial: [oldLayer] })

    harness.switcher.select(selection({ provider: 'cesium', cesiumIonToken: '' }))

    expect(warnSpy).toHaveBeenCalledWith('[useImageryProvider] Cesium Ion selected but no token provided')
    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(harness.bingCalls).toHaveLength(0)
    expect(harness.copyrightBegins()).toBe(0)
    expect(harness.layers).toEqual([oldLayer])
    expect(oldLayer.destroyed).toBe(false)
    expect(harness.notifications).toEqual([])
    expect(errorLogs()).toEqual([])
  })

  it('warns once and does not remember the missing choice', async () => {
    const harness = setup()
    harness.switcher.select(selection({ provider: 'cesium' }))
    const bingLayer = await resolveBing(harness, 0)

    harness.switcher.select(selection({ googleMapsApiKey: '' }))
    harness.switcher.select(selection({ googleMapsApiKey: '' }))
    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(harness.copyrightBegins()).toBe(1)

    harness.switcher.select(selection({ provider: 'cesium' }))
    await flush()

    expect(harness.googleCalls).toHaveLength(0)
    expect(harness.bingCalls).toHaveLength(1)
    expect(harness.copyrightBegins()).toBe(1)
    expect(harness.layers).toEqual([bingLayer])
    expect(harness.notifications).toEqual([])
  })

  it('does not cancel a running Bing load', async () => {
    const harness = setup()
    harness.switcher.select(selection({ provider: 'cesium' }))

    harness.switcher.select(selection({ googleMapsApiKey: '' }))
    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(harness.copyrightBegins()).toBe(1)

    harness.switcher.select(selection({ provider: 'cesium' }))
    expect(harness.bingCalls).toHaveLength(1)
    const layer = await resolveBing(harness, 0)

    expect(harness.layers).toEqual([layer])
    expect(harness.copyrightBegins()).toBe(1)
    expect(harness.notifications).toEqual([])
  })

  it('does not cancel a running Google load or take down its copyright line', async () => {
    const harness = setup()
    harness.switcher.select(selection())
    expect(harness.copyrightBegins()).toBe(1)

    harness.switcher.select(selection({ googleMapsApiKey: '' }))
    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(harness.copyrightBegins()).toBe(1)

    const layer = await resolveGoogle(harness, 0, makeLayer(), 'shown-provider')

    expect(harness.layers).toEqual([layer])
    expect(harness.copyrightShows).toEqual(['shown-provider'])
  })

  it('Cesium without a token is not a choice either', async () => {
    const harness = setup()
    harness.switcher.select(selection())
    const layer = await resolveGoogle(harness, 0)

    harness.switcher.select(selection({ provider: 'cesium', cesiumIonToken: '' }))
    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(harness.copyrightBegins()).toBe(1)

    harness.switcher.select(selection())
    await flush()

    expect(harness.googleCalls).toHaveLength(1)
    expect(harness.bingCalls).toHaveLength(0)
    expect(harness.layers).toEqual([layer])
    expect(harness.copyrightBegins()).toBe(1)
  })

  it('a missing credential does not stop a later Google choice with a key', async () => {
    const harness = setup()
    harness.switcher.select(selection({ provider: 'cesium' }))
    await resolveBing(harness, 0)

    harness.switcher.select(selection({ googleMapsApiKey: '' }))
    harness.switcher.select(selection())

    expect(harness.googleCalls).toHaveLength(1)
    const layer = await resolveGoogle(harness, 0)
    expect(harness.layers).toEqual([layer])
  })
})

describe("Google's copyright line", () => {
  it('is taken down when a switch begins', () => {
    const harness = setup()
    harness.switcher.select(selection())
    expect(harness.copyrightBegins()).toBe(1)
    harness.switcher.select(selection({ googleMapsApiKey: 'another-key' }))
    expect(harness.copyrightBegins()).toBe(2)
    harness.switcher.select(selection({ provider: 'cesium', cesiumIonToken: 'other-token' }))
    expect(harness.copyrightBegins()).toBe(3)
  })

  it('is put up only for a Google layer that was added', async () => {
    const harness = setup()
    harness.switcher.select(selection())
    expect(harness.copyrightShows).toEqual([])

    await resolveGoogle(harness, 0, makeLayer(), 'shown-provider')
    expect(harness.layers).toHaveLength(1)
    expect(harness.copyrightShows).toEqual(['shown-provider'])
  })

  it('is never put up for a failed Google switch', async () => {
    const harness = setup()
    harness.switcher.select(selection({ cesiumIonToken: '' }))

    await rejectGoogle(harness, 0, failureError(403))

    expect(harness.copyrightBegins()).toBe(1)
    expect(harness.copyrightShows).toEqual([])
  })

  it('is never put up for a late Google layer', async () => {
    const harness = setup()
    harness.switcher.select(selection())
    harness.switcher.select(selection({ provider: 'cesium' }))

    await resolveGoogle(harness, 0, makeLayer(), 'late-provider')

    expect(harness.layers).toEqual([])
    expect(harness.copyrightShows).toEqual([])
  })
})

describe('failure log', () => {
  it('a Google failure is logged as one text with the provider and status, never the error', async () => {
    const harness = setup()
    harness.switcher.select(selection({ cesiumIonToken: '' }))

    await rejectGoogle(harness, 0, failureError(403))

    const logs = errorLogs()
    expect(logs).toHaveLength(1)
    expect(logs[0].args).toHaveLength(1)
    const text = String(logs[0].args[0])
    expect(text).toContain('Google')
    expect(text).toContain('403')
    expect(text).not.toContain(GOOGLE_KEY)
    expect(text).not.toContain('response')
    expect(text).not.toContain('http')
  })

  it('a failure with no status code logs "no status"', async () => {
    const harness = setup()
    harness.switcher.select(selection({ cesiumIonToken: '' }))

    await rejectGoogle(harness, 0, new Error(`failed with ${GOOGLE_KEY}`))

    const logs = errorLogs()
    expect(logs).toHaveLength(1)
    const text = String(logs[0].args[0])
    expect(text).toContain('Google')
    expect(text).toContain('no status')
    expect(text).not.toContain('failed with')
  })

  it('a failed Cesium choice logs the provider and status and shows no message', async () => {
    const oldLayer = makeLayer()
    const harness = setup({ initial: [oldLayer] })
    harness.switcher.select(selection({ provider: 'cesium' }))

    await rejectBing(harness, 0, failureError(500))

    expect(harness.notifications).toEqual([])
    expect(harness.layers).toEqual([oldLayer])
    expect(oldLayer.destroyed).toBe(false)
    const logs = errorLogs()
    expect(logs).toHaveLength(1)
    expect(String(logs[0].args[0])).toContain('Cesium Ion')
    expect(String(logs[0].args[0])).toContain('500')
  })
})

describe('user feedback', () => {
  it('a failed Google choice with no notify callback (an inset) reports no feedback', async () => {
    const harness = setup({ notify: null })
    harness.switcher.select(selection({ cesiumIonToken: '' }))

    await rejectGoogle(harness, 0, failureError(403))

    expect(harness.notifications).toEqual([])
    expect(errorLogs()).toHaveLength(1)
  })
})
