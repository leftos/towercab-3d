import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { lightningHandle, lightningStrength, useLightning } from '@/hooks/useLightning'

/** Drives `useLightning` without a DOM: one render per call, effects run at once, cleanups kept by the test. */
const react = vi.hoisted(() => ({ cleanups: [] as Array<() => void> }))
vi.mock('react', () => {
  const run = (effect: () => (() => void) | undefined) => {
    const cleanup = effect()
    if (cleanup) react.cleanups.push(cleanup)
  }
  const api = {
    useState: <T>(initial: T | (() => T)) => [
      typeof initial === 'function' ? (initial as () => T)() : initial,
      () => {},
    ],
    useEffect: run,
    useLayoutEffect: run,
  }
  return { ...api, default: api }
})

const weather = vi.hoisted(() => ({
  precipitation: { hasThunderstorm: true },
  lastFetchTime: 1000,
  isDebugOverriding: false,
  currentMetar: { icaoId: 'KOAK' },
  cameraPosition: null,
}))
vi.mock('@/stores/weatherStore', () => ({
  useWeatherStore: (selector: (state: typeof weather) => unknown) => selector(weather),
}))

function fakeViewer() {
  return {
    isDestroyed: () => false,
    camera: {
      positionWC: Cesium.Cartesian3.fromDegrees(-122.2208, 37.7213, 60),
      heading: 0,
      frustum: { fovy: Math.PI / 4, aspectRatio: 1.5 },
    },
    scene: { preRender: new Cesium.Event() },
  }
}

/** A window with a viewer that the hook runs for */
function mount(isInset: boolean) {
  const viewer = fakeViewer()
  const cesium = viewer as unknown as Cesium.Viewer
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  const { lightning } = useLightning(cesium, 'KOAK', isInset)
  const cleanup = react.cleanups[react.cleanups.length - 1]
  const frame = () => viewer.scene.preRender.raiseEvent()
  return { cesium, lightning, cleanup, frame }
}

let nowMs = 0

beforeEach(() => {
  nowMs = 100000
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs)
  react.cleanups.length = 0
  vi.stubGlobal('window', {})
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('useLightning', () => {
  it('removes its own storm on cleanup and leaves a newer one', () => {
    const older = mount(false)
    const newer = mount(false)
    const published = window.__mainLightning

    older.cleanup()
    expect(published).toBeDefined()
    expect(window.__mainLightning).toBe(published)

    newer.cleanup()
    expect(window.__mainLightning).toBeUndefined()
  })

  it('draws only the rest of a flash in an inset opened partway through it', () => {
    const main = mount(false)
    main.lightning.runs = true
    main.frame()
    lightningHandle(main.cesium).trigger(90)
    main.frame()
    const mainWindow = window
    nowMs += 110

    vi.stubGlobal('window', { parent: mainWindow })
    const inset = mount(true)
    inset.lightning.enabled = true
    inset.frame()
    const rest = lightningStrength(inset.cesium)
    expect(rest).toBe(mainWindow.__mainLightning?.().strength)
    expect(rest).toBeGreaterThan(0)
    expect(rest).toBeLessThan(1)

    nowMs += 2000
    inset.frame()
    expect(lightningStrength(inset.cesium)).toBe(0)
  })
})
