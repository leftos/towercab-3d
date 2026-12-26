import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Runs a hook without a DOM: refs live by call order, effects run after each render when their deps change. */
const hooks = vi.hoisted(() => {
  type Slot = { deps?: unknown[]; cleanup?: () => void; ref?: { current: unknown }; value?: unknown }
  const slots: Slot[] = []
  let pending: (() => void)[] = []
  let index = 0
  const next = (): Slot => {
    slots[index] ??= {}
    return slots[index++]
  }
  const changed = (slot: Slot, deps?: unknown[]) =>
    !slot.deps || !deps || deps.some((value, i) => !Object.is(value, slot.deps?.[i]))
  return {
    next,
    changed,
    pending: (run: () => void) => pending.push(run),
    render(run: () => void) {
      index = 0
      run()
      const effects = pending
      pending = []
      for (const effect of effects) effect()
    },
    unmount() {
      for (const slot of slots.splice(0)) slot.cleanup?.()
    },
  }
})

vi.mock('react', () => ({
  useRef: (initial: unknown) => {
    const slot = hooks.next()
    slot.ref ??= { current: initial }
    return slot.ref
  },
  useCallback: (fn: unknown, deps?: unknown[]) => {
    const slot = hooks.next()
    if (hooks.changed(slot, deps)) Object.assign(slot, { deps, value: fn })
    return slot.value
  },
  useEffect: (fn: () => (() => void) | undefined, deps?: unknown[]) => {
    const slot = hooks.next()
    if (!hooks.changed(slot, deps)) return
    slot.deps = deps
    hooks.pending(() => {
      slot.cleanup?.()
      slot.cleanup = fn()
    })
  },
}))

import { useImageryProvider } from '@/hooks/useImageryProvider'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { attachGoogleCopyright, buildGoogleViewportUrl, googleZoomForHeight } from '@/utils/googleCredits'

const KEY = 'secret-key'
// Cesium's own provider, so a change of the private fields the requests read fails here
const googleProvider = new Cesium.Google2DImageryProvider({
  session: 'session-1',
  key: KEY,
  tileWidth: 256,
  tileHeight: 256,
} as unknown as ConstructorParameters<typeof Cesium.Google2DImageryProvider>[0])

/** A camera pose; angles in degrees, height in metres above the ellipsoid. */
interface Pose {
  lon: number
  lat: number
  height: number
  heading?: number
  pitch: number
  fov?: number
}

const TOWER: Pose = { lon: -122.4, lat: 37.6, height: 60, heading: 0, pitch: 10, fov: 20 }

function place(camera: Cesium.Camera, { lon, lat, height, heading = 0, pitch, fov = 60 }: Pose) {
  ;(camera.frustum as Cesium.PerspectiveFrustum).fov = Cesium.Math.toRadians(fov)
  camera.setView({
    destination: Cesium.Cartesian3.fromDegrees(lon, lat, height),
    orientation: { heading: Cesium.Math.toRadians(heading), pitch: Cesium.Math.toRadians(pitch), roll: 0 },
  })
}

/** Cesium's own camera on a scene stand-in, so the bounds asked for are those of the installed Cesium. */
function realCamera(pose: Pose): Cesium.Camera {
  const camera = new Cesium.Camera({
    drawingBufferWidth: 1440,
    drawingBufferHeight: 900,
    canvas: { clientWidth: 1440, clientHeight: 900 },
    mapProjection: new Cesium.GeographicProjection(),
    mode: Cesium.SceneMode.SCENE3D,
  } as unknown as Cesium.Scene)
  place(camera, pose)
  return camera
}

/** A viewer stand-in with Cesium's own camera, event and static-credit code. */
function fakeViewer(pose: Pose = TOWER) {
  const camera = realCamera(pose)
  const { moveEnd } = camera
  const postRender = new Cesium.Event()
  const credits: Cesium.Credit[] = []
  const display = { _staticCredits: credits }
  const layers: unknown[] = []
  const viewer = {
    isDestroyed: () => false,
    camera,
    scene: { postRender },
    canvas: { clientHeight: 900 },
    creditDisplay: {
      addStaticCredit: (credit: Cesium.Credit) => Cesium.CreditDisplay.prototype.addStaticCredit.call(display, credit),
      removeStaticCredit: (credit: Cesium.Credit) =>
        Cesium.CreditDisplay.prototype.removeStaticCredit.call(display, credit),
    },
    imageryLayers: {
      get length() {
        return layers.length
      },
      get: (i: number) => layers[i],
      add: (layer: unknown, i: number) => layers.splice(i, 0, layer),
      remove: (layer: unknown) => layers.splice(layers.indexOf(layer), 1),
    },
  }
  return { viewer: viewer as unknown as Cesium.Viewer, camera, moveEnd, postRender, credits }
}

const KM_PER_DEGREE = 111.19

/** The bounds a request asked for, and its sides in kilometres. */
function boundsOf(url: URL) {
  const [north, south, east, west] = ['north', 'south', 'east', 'west'].map((name) => Number(url.searchParams.get(name)))
  const widthDeg = east >= west ? east - west : east - west + 360
  const middle = (north + south) / 2
  return {
    north,
    south,
    east,
    west,
    widthDeg,
    middle,
    heightKm: (north - south) * KM_PER_DEGREE,
    widthKm: widthDeg * KM_PER_DEGREE * Math.cos(Cesium.Math.toRadians(middle)),
  }
}

/** One request the code under test made, answered by the test. */
interface Asked {
  url: URL
  answer(body: unknown, status?: number): Promise<void>
  fail(error: Error): Promise<void>
}

let asked: Asked[]
let warn: ReturnType<typeof vi.spyOn>
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

beforeEach(() => {
  asked = []
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.stubGlobal(
    'fetch',
    (url: string) =>
      new Promise((resolve, reject) => {
        asked.push({
          url: new URL(url),
          answer: (body, status = 200) => {
            resolve({ ok: status === 200, status, json: async () => body })
            return settle()
          },
          fail: (error) => {
            reject(error)
            return settle()
          },
        })
      }),
  )
})

afterEach(() => {
  hooks.unmount()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const shown = (credits: Cesium.Credit[]) => credits.map((credit) => credit.html.replace(/<[^>]*>/g, ''))

describe('googleZoomForHeight', () => {
  it('halving the height adds one level, and the result stays within 0 and 22', () => {
    // At this height one of 1000 pixels covers what one pixel of a level 10 tile covers at the equator
    const level10 = (156543.03392804097 / 1024) * 500
    expect(googleZoomForHeight(level10, Math.PI / 2, 1000)).toBe(10)
    expect(googleZoomForHeight(level10 / 2, Math.PI / 2, 1000)).toBe(11)
    expect(googleZoomForHeight(1e9, Math.PI / 3, 900)).toBe(0)
    expect(googleZoomForHeight(0.01, Math.PI / 3, 900)).toBe(22)
    expect(googleZoomForHeight(-30, Math.PI / 3, 900)).toBe(22)
  })
})

describe('buildGoogleViewportUrl', () => {
  it('asks the viewport endpoint with the bounds in degrees', () => {
    const rectangle = Cesium.Rectangle.fromDegrees(-123, 37, -122, 38)
    const url = new URL(buildGoogleViewportUrl({ session: 'a b', key: 'k&1', zoom: 12, rectangle }))

    expect(url.origin + url.pathname).toBe('https://tile.googleapis.com/tile/v1/viewport')
    expect(url.searchParams.get('session')).toBe('a b')
    expect(url.searchParams.get('key')).toBe('k&1')
    expect(url.searchParams.get('zoom')).toBe('12')
    expect(Number(url.searchParams.get('north'))).toBeCloseTo(38)
    expect(Number(url.searchParams.get('south'))).toBeCloseTo(37)
    expect(Number(url.searchParams.get('east'))).toBeCloseTo(-122)
    expect(Number(url.searchParams.get('west'))).toBeCloseTo(-123)
  })
})

describe('attachGoogleCopyright', () => {
  it('attach asks once and shows the answer as one on-screen credit', async () => {
    const { viewer, credits } = fakeViewer()
    attachGoogleCopyright(viewer, googleProvider)

    expect(asked).toHaveLength(1)
    expect(asked[0].url.searchParams.get('session')).toBe('session-1')
    await asked[0].answer({ copyright: 'Imagery ©2026 A & B <C>' })

    expect(credits).toHaveLength(1)
    expect(credits[0].showOnScreen).toBe(true)
    expect(credits[0].html).toBe('<span class="google-copyright">Imagery ©2026 A &amp; B &lt;C&gt;</span>')
  })

  it.each<[string, Pose]>([
    ['a tower view with the horizon out of frame', TOWER],
    ['the same view facing south', { ...TOWER, heading: 180 }],
    ['a camera below the ellipsoid', { lon: 79.88, lat: 7.18, height: -38, pitch: -10 }],
    ['a top-down view of a continent', { lon: -100, lat: 40, height: 5_000_000, pitch: -90 }],
  ])('%s asks for a 20 km box centred on the camera', (_name, pose) => {
    attachGoogleCopyright(fakeViewer(pose).viewer, googleProvider)

    const bounds = boundsOf(asked[0].url)
    expect(bounds.heightKm).toBeCloseTo(20, 0)
    expect(bounds.widthKm).toBeCloseTo(20, 0)
    expect(bounds.middle).toBeCloseTo(pose.lat, 3)
    expect((bounds.east + bounds.west) / 2).toBeCloseTo(pose.lon, 3)
  })

  it('a top-down view at 5 km asks for what it shows', () => {
    attachGoogleCopyright(fakeViewer({ ...TOWER, height: 5000, pitch: -90, fov: 60 }).viewer, googleProvider)

    // 60 degrees across the 1440 px side of a 1440 x 900 view
    const bounds = boundsOf(asked[0].url)
    expect(bounds.widthKm).toBeCloseTo(2 * 5 * Math.tan(Math.PI / 6), 0)
    expect(bounds.heightKm).toBeCloseTo((2 * 5 * Math.tan(Math.PI / 6) * 900) / 1440, 0)
  })

  it('the box stays valid across the 180 degree line', () => {
    attachGoogleCopyright(fakeViewer({ lon: 179.98, lat: -17, height: 100, pitch: 0 }).viewer, googleProvider)

    const bounds = boundsOf(asked[0].url)
    expect(bounds.west).toBeGreaterThan(179)
    expect(bounds.east).toBeLessThan(-179)
    expect(bounds.widthKm).toBeCloseTo(20, 0)
  })

  it('a box that holds a pole spans every longitude and ends at the pole', () => {
    attachGoogleCopyright(fakeViewer({ lon: 10, lat: -89.95, height: 100, pitch: 0 }).viewer, googleProvider)

    const bounds = boundsOf(asked[0].url)
    expect(bounds.south).toBe(-90)
    expect(bounds.north).toBeCloseTo(-89.86, 2)
    expect([bounds.west, bounds.east]).toEqual([-180, 180])
  })

  it('in flight it asks again once 10 km and 30 s have passed since the last request', async () => {
    const { viewer, camera, moveEnd, postRender } = fakeViewer()
    let nowMs = 1000
    const fly = (lat: number, ms: number) => {
      place(camera, { ...TOWER, lat })
      nowMs = ms
      postRender.raiseEvent()
    }
    const detach = attachGoogleCopyright(viewer, googleProvider, () => nowMs)
    await asked[0].answer({ copyright: 'One' })

    fly(37.8, 30_900) // 22 km, but 29.9 s
    fly(37.68, 31_100) // 30.1 s, but 9 km
    expect(asked).toHaveLength(1)
    fly(37.7, 31_100) // 11 km
    expect(asked).toHaveLength(2)
    await asked[1].answer({ copyright: 'Two' })

    // A settle counts as a request too, so both measures start again from it
    fly(37.75, 50_000)
    moveEnd.raiseEvent()
    await asked[2].answer({ copyright: 'Three' })
    fly(37.85, 79_000)
    expect(asked).toHaveLength(3)
    fly(37.85, 80_000)
    expect(asked).toHaveLength(4)

    detach()
    expect(postRender.numberOfListeners).toBe(0)
  })

  it('the same text keeps the same credit', async () => {
    const { viewer, credits, moveEnd } = fakeViewer()
    attachGoogleCopyright(viewer, googleProvider)
    await asked[0].answer({ copyright: 'One' })
    const first = credits[0]

    moveEnd.raiseEvent()
    await asked[1].answer({ copyright: 'One' })

    expect(credits).toHaveLength(1)
    expect(credits[0]).toBe(first)
  })

  it('a new text swaps the credit', async () => {
    const { viewer, credits, moveEnd } = fakeViewer()
    attachGoogleCopyright(viewer, googleProvider)
    await asked[0].answer({ copyright: 'One' })

    moveEnd.raiseEvent()
    await asked[1].answer({ copyright: 'Two' })

    expect(shown(credits)).toEqual(['Two'])
  })

  it('failed answers keep the old text and warn once, without the key', async () => {
    const { viewer, credits, moveEnd } = fakeViewer()
    attachGoogleCopyright(viewer, googleProvider)
    await asked[0].answer({ copyright: 'One' })

    moveEnd.raiseEvent()
    await asked[1].answer({}, 403)
    moveEnd.raiseEvent()
    await asked[2].fail(new Error(`failed: ${asked[2].url}`))

    expect(shown(credits)).toEqual(['One'])
    expect(warn).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(warn.mock.calls)).toContain('403')
    expect(JSON.stringify(warn.mock.calls)).not.toContain(KEY)
  })

  it('a network failure is warned about without the key', async () => {
    const { viewer } = fakeViewer()
    attachGoogleCopyright(viewer, googleProvider)
    await asked[0].fail(new Error(`failed: ${asked[0].url}`))

    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn.mock.calls[0].map(String).join(' ')).not.toContain(KEY)
  })

  it('settling during a request asks once more after it, and only that answer is shown', async () => {
    const { viewer, credits, moveEnd } = fakeViewer()
    attachGoogleCopyright(viewer, googleProvider)
    moveEnd.raiseEvent()
    moveEnd.raiseEvent()
    expect(asked).toHaveLength(1)

    await asked[0].answer({ copyright: 'Old view' })
    expect(asked).toHaveLength(2)
    expect(credits).toEqual([])

    await asked[1].answer({ copyright: 'New view' })
    expect(asked).toHaveLength(2)
    expect(shown(credits)).toEqual(['New view'])
  })

  it('detaching removes the credit and the listener, and a late answer is dropped', async () => {
    const { viewer, credits, moveEnd } = fakeViewer()
    const detach = attachGoogleCopyright(viewer, googleProvider)
    await asked[0].answer({ copyright: 'One' })
    moveEnd.raiseEvent()
    detach()

    expect(credits).toEqual([])
    expect(moveEnd.numberOfListeners).toBe(0)
    await asked[1].answer({ copyright: 'Two' })
    expect(credits).toEqual([])
    expect(asked).toHaveLength(2)
  })

  it('an empty copyright shows nothing', async () => {
    const { viewer, credits, moveEnd } = fakeViewer()
    attachGoogleCopyright(viewer, googleProvider)
    await asked[0].answer({ copyright: 'One' })
    moveEnd.raiseEvent()
    await asked[1].answer({ copyright: '' })

    expect(credits).toEqual([])
    expect(warn).not.toHaveBeenCalled()
  })
})

describe('useImageryProvider with Google', () => {
  const adjustments = { hueShift: 0, saturation: 1, brightness: 1, contrast: 1 }
  const settings = (provider: 'google' | 'cesium') => ({
    provider,
    googleMapsApiKey: KEY,
    cesiumIonToken: 'token',
    cesiumAdjustments: adjustments,
    googleAdjustments: adjustments,
  })

  beforeEach(() => {
    vi.spyOn(Cesium.Google2DImageryProvider, 'fromUrl').mockResolvedValue(googleProvider)
    vi.spyOn(Cesium.IonImageryProvider, 'fromAssetId').mockReturnValue(new Promise(() => {}))
    vi.spyOn(Cesium.ImageryLayer, 'fromProviderAsync').mockReturnValue({} as Cesium.ImageryLayer)
  })

  it('switching to Bing removes the credit', async () => {
    const { viewer, credits, moveEnd } = fakeViewer()
    hooks.render(() => useImageryProvider(viewer, settings('google')))
    await settle()
    await asked[0].answer({ copyright: 'One' })
    expect(shown(credits)).toEqual(['One'])

    hooks.render(() => useImageryProvider(viewer, settings('cesium')))
    await settle()

    expect(credits).toEqual([])
    expect(moveEnd.numberOfListeners).toBe(0)
  })

  it('an inset asks nothing', async () => {
    const { viewer, credits } = fakeViewer()
    hooks.render(() => useImageryProvider(viewer, settings('google'), true))
    await settle()

    expect(viewer.imageryLayers.length).toBe(1)
    expect(asked).toEqual([])
    expect(credits).toEqual([])
  })

  it('switching to Bing before Google answered attaches nothing', async () => {
    const { viewer, moveEnd } = fakeViewer()
    hooks.render(() => useImageryProvider(viewer, settings('google')))
    hooks.render(() => useImageryProvider(viewer, settings('cesium')))
    await settle()

    expect(asked).toEqual([])
    expect(moveEnd.numberOfListeners).toBe(0)
  })

  it('a copyright line that cannot start keeps the Google layer', async () => {
    const { viewer } = fakeViewer({ ...TOWER, height: 5000, pitch: -90 })
    vi.spyOn(viewer.camera, 'computeViewRectangle').mockImplementation(() => {
      throw new Error('no view')
    })
    hooks.render(() => useImageryProvider(viewer, settings('google')))
    await settle()

    expect(viewer.imageryLayers.length).toBe(1)
    expect(Cesium.IonImageryProvider.fromAssetId).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledTimes(1)
  })
})

describe('useImageryProvider failure feedback', () => {
  const adjustments = { hueShift: 0, saturation: 1, brightness: 1, contrast: 1 }
  const settings = (provider: 'google' | 'cesium', googleKey = KEY, ionToken = 'token') => ({
    provider,
    googleMapsApiKey: googleKey,
    cesiumIonToken: ionToken,
    cesiumAdjustments: adjustments,
    googleAdjustments: adjustments,
  })
  const REFUSED_WITH_BING = 'Google refused the Maps key, so Bing imagery is shown. Check the key in Settings.'
  const REFUSED_NO_FALLBACK = 'Google refused the Maps key, and no other imagery is available.'

  let showFeedback: ReturnType<typeof vi.fn>
  let realShowFeedback: ReturnType<typeof useUIFeedbackStore.getState>['showFeedback']
  let fromUrlSpy: ReturnType<typeof vi.spyOn>
  let fromAssetIdSpy: ReturnType<typeof vi.spyOn>
  let fromProviderAsyncSpy: ReturnType<typeof vi.spyOn>
  let errorSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    realShowFeedback = useUIFeedbackStore.getState().showFeedback
    showFeedback = vi.fn()
    useUIFeedbackStore.setState({ showFeedback })
    fromUrlSpy = vi.spyOn(Cesium.Google2DImageryProvider, 'fromUrl').mockRejectedValue({ statusCode: 403 })
    fromAssetIdSpy = vi
      .spyOn(Cesium.IonImageryProvider, 'fromAssetId')
      .mockResolvedValue(googleProvider as unknown as Cesium.IonImageryProvider)
    fromProviderAsyncSpy = vi.spyOn(Cesium.ImageryLayer, 'fromProviderAsync').mockReturnValue({} as Cesium.ImageryLayer)
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    useUIFeedbackStore.setState({ showFeedback: realShowFeedback })
  })

  it('a refused Google key falls back to Bing, logs one text line, and tells the main view for 8 seconds', async () => {
    const { viewer } = fakeViewer()
    hooks.render(() => useImageryProvider(viewer, settings('google')))
    await settle()

    expect(fromProviderAsyncSpy).not.toHaveBeenCalled()
    expect(viewer.imageryLayers.length).toBe(1)
    expect(showFeedback).toHaveBeenCalledTimes(1)
    expect(showFeedback).toHaveBeenCalledWith(REFUSED_WITH_BING, 'error', 8000)
    expect(errorSpy).toHaveBeenCalledTimes(1)
    expect(typeof errorSpy.mock.calls[0][0]).toBe('string')
    expect(errorSpy.mock.calls[0][0]).toContain('Google')
    expect(errorSpy.mock.calls[0][0]).toContain('403')
  })

  it('an inset shows no error toast for a refused Google key', async () => {
    const { viewer } = fakeViewer()
    hooks.render(() => useImageryProvider(viewer, settings('google'), true))
    await settle()

    expect(fromUrlSpy).toHaveBeenCalledTimes(1)
    expect(viewer.imageryLayers.length).toBe(1)
    expect(showFeedback).not.toHaveBeenCalled()
  })

  it('a refused Google key tells the main view only once when the viewer is rebuilt with a new ion token', async () => {
    const first = fakeViewer()
    hooks.render(() => useImageryProvider(first.viewer, settings('google', KEY, 'token-1')))
    await settle()
    expect(showFeedback).toHaveBeenCalledTimes(1)

    const second = fakeViewer()
    hooks.render(() => useImageryProvider(second.viewer, settings('google', KEY, 'token-2')))
    await settle()

    expect(fromUrlSpy).toHaveBeenCalledTimes(2)
    expect(showFeedback).toHaveBeenCalledTimes(1)
  })

  it('a key is told again after Google works with it, and another key is told', async () => {
    fromUrlSpy
      .mockRejectedValueOnce({ statusCode: 403 })
      .mockResolvedValueOnce(googleProvider)
      .mockRejectedValueOnce({ statusCode: 403 })
      .mockRejectedValueOnce({ statusCode: 403 })
    const first = fakeViewer()
    hooks.render(() => useImageryProvider(first.viewer, settings('google', KEY, '')))
    await settle()
    expect(showFeedback).toHaveBeenCalledTimes(1)
    expect(showFeedback).toHaveBeenLastCalledWith(REFUSED_NO_FALLBACK, 'error', 8000)

    const second = fakeViewer()
    hooks.render(() => useImageryProvider(second.viewer, settings('google', KEY, '')))
    await settle()
    expect(showFeedback).toHaveBeenCalledTimes(1)

    const third = fakeViewer()
    hooks.render(() => useImageryProvider(third.viewer, settings('google', KEY, '')))
    await settle()
    expect(showFeedback).toHaveBeenCalledTimes(2)

    hooks.render(() => useImageryProvider(third.viewer, settings('google', 'second-key', '')))
    await settle()
    expect(showFeedback).toHaveBeenCalledTimes(3)
    expect(fromUrlSpy).toHaveBeenCalledTimes(4)
  })

  it('a failed Bing choice keeps the old layer, logs one text line, and shows no toast', async () => {
    fromAssetIdSpy.mockRejectedValue({ statusCode: 500 })
    const { viewer } = fakeViewer()
    const old = { destroy: vi.fn() }
    const oldLayer = old as unknown as Cesium.ImageryLayer
    viewer.imageryLayers.add(oldLayer, 0)
    hooks.render(() => useImageryProvider(viewer, settings('cesium')))
    await settle()

    expect(fromProviderAsyncSpy).not.toHaveBeenCalled()
    expect(viewer.imageryLayers.length).toBe(1)
    expect(viewer.imageryLayers.get(0)).toBe(oldLayer)
    expect(old.destroy).not.toHaveBeenCalled()
    expect(showFeedback).not.toHaveBeenCalled()
    expect(errorSpy).toHaveBeenCalledTimes(1)
    expect(typeof errorSpy.mock.calls[0][0]).toBe('string')
    expect(errorSpy.mock.calls[0][0]).toContain('Cesium Ion')
    expect(errorSpy.mock.calls[0][0]).toContain('500')
  })

  it('a refused Google key whose Bing fallback fails says no other imagery is available', async () => {
    fromAssetIdSpy.mockRejectedValue({ statusCode: 500 })
    const { viewer } = fakeViewer()
    const old = { destroy: vi.fn() }
    const oldLayer = old as unknown as Cesium.ImageryLayer
    viewer.imageryLayers.add(oldLayer, 0)
    hooks.render(() => useImageryProvider(viewer, settings('google')))
    await settle()

    expect(viewer.imageryLayers.length).toBe(1)
    expect(viewer.imageryLayers.get(0)).toBe(oldLayer)
    expect(old.destroy).not.toHaveBeenCalled()
    expect(showFeedback).toHaveBeenCalledTimes(1)
    expect(showFeedback).toHaveBeenCalledWith(REFUSED_NO_FALLBACK, 'error', 8000)
    expect(errorSpy).toHaveBeenCalledTimes(2)
    expect(errorSpy.mock.calls.every((call) => typeof call[0] === 'string')).toBe(true)
  })

  it('a destroyed viewer starts no imagery attempt', async () => {
    fromUrlSpy.mockResolvedValue(googleProvider)
    const { viewer } = fakeViewer()
    let destroyed = true
    vi.spyOn(viewer, 'isDestroyed').mockImplementation(() => destroyed)
    hooks.render(() => useImageryProvider(viewer, settings('google', KEY, '')))
    await settle()
    expect(fromUrlSpy).not.toHaveBeenCalled()

    destroyed = false
    hooks.render(() => useImageryProvider(viewer, settings('google', 'other-key', '')))
    await settle()

    expect(fromUrlSpy).not.toHaveBeenCalled()
    expect(viewer.imageryLayers.length).toBe(0)
    expect(showFeedback).not.toHaveBeenCalled()
  })

  it('the key that failed is the key remembered when it is cleared while loading', async () => {
    const pending: { reject(error: unknown): void }[] = []
    fromUrlSpy.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          pending.push({ reject })
        }),
    )
    const first = fakeViewer()
    hooks.render(() => useImageryProvider(first.viewer, settings('google', KEY, '')))
    hooks.render(() => useImageryProvider(first.viewer, settings('google', '', '')))
    expect(pending).toHaveLength(1)
    pending[0].reject({ statusCode: 403 })
    await settle()
    expect(showFeedback).toHaveBeenCalledTimes(1)
    expect(showFeedback).toHaveBeenCalledWith(REFUSED_NO_FALLBACK, 'error', 8000)

    const second = fakeViewer()
    hooks.render(() => useImageryProvider(second.viewer, settings('google', KEY, '')))
    expect(pending).toHaveLength(2)
    pending[1].reject({ statusCode: 403 })
    await settle()
    expect(showFeedback).toHaveBeenCalledTimes(1)

    hooks.render(() => useImageryProvider(second.viewer, settings('google', 'second-key', '')))
    expect(pending).toHaveLength(3)
    pending[2].reject({ statusCode: 403 })
    await settle()
    expect(showFeedback).toHaveBeenCalledTimes(2)
  })
})
