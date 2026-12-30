import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SETTINGS } from '@/components/UI/settings/registry'
import { deviceInsetValue, deviceSetting, sharedSetting } from '@/components/UI/settings/registry/defineSetting'
import { resetSetting, rowValuesReader, settingParts } from '@/components/UI/settings/settingAccess'
import { createSettingsHandle } from '@/components/UI/settings/settingsHandle'
import { isInsetContext } from '@/hooks/useInsetStoreSync'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import type { SettingView } from '@/types'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'
import { isRemoteMode } from '@/utils/remoteMode'
import { globalSettingsApi } from '@/utils/tauriApi'

vi.mock('@/utils/remoteMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/remoteMode')>()),
  isRemoteMode: vi.fn(() => false),
}))

vi.mock('@/hooks/useInsetStoreSync', () => ({
  isInsetContext: vi.fn(() => false),
}))

const SECRET = deviceSetting({
  id: 'test.secret',
  label: 'Secret',
  fileKeys: 'machine',
  get: (settings) => settings.vnas.yaatLocalUrl,
  set: (store, yaatLocalUrl) => store.updateVnasSettings({ yaatLocalUrl }),
  control: { kind: 'text', secret: true },
})

const SHARED_SECRET = sharedSetting({
  id: 'test.sharedSecret',
  label: 'Shared Secret',
  fileKeys: 'machine',
  get: (settings) => settings.imagery.googleMapsApiKey,
  set: (store, googleMapsApiKey) => store.updateImagery({ googleMapsApiKey }),
  control: { kind: 'text', secret: true },
})

const SHARED_TEXT = sharedSetting({
  id: 'test.sharedText',
  label: 'Shared Text',
  fileKeys: 'machine',
  get: (settings) => settings.imagery.googleMapsApiKey,
  set: (store, googleMapsApiKey) => store.updateImagery({ googleMapsApiKey }),
  control: { kind: 'text' },
})

const SHARED_SEGMENTED = sharedSetting({
  id: 'test.sharedSegmented',
  label: 'Shared Segmented',
  fileKeys: 'machine',
  get: (settings) => settings.display.datablockMode,
  set: (store, datablockMode) => store.updateDisplay({ datablockMode }),
  control: {
    kind: 'segmented',
    options: [
      { value: 'full', label: 'Full' },
      { value: 'airline', label: 'Airline' },
      { value: 'none', label: 'None' },
    ],
  },
})

const SHARED_TAURI_ONLY = sharedSetting({
  id: 'test.sharedTauriOnly',
  label: 'Shared Tauri Only',
  fileKeys: 'machine',
  tauriOnly: true,
  get: (settings) => settings.display.showAirborneTraffic,
  set: (store, showAirborneTraffic) => store.updateDisplay({ showAirborneTraffic }),
  control: { kind: 'toggle' },
})

let finishSlowWrite: (() => void) | undefined

const SLOW_SHARED = sharedSetting({
  id: 'test.slowShared',
  label: 'Slow Shared',
  fileKeys: 'machine',
  get: (settings) => settings.server.enabled,
  set: (store, enabled) =>
    new Promise<void>((resolve) => {
      finishSlowWrite = () => {
        void store.updateServer({ enabled }).then(resolve)
      }
    }),
  control: { kind: 'toggle' },
})

const CLAMPED = deviceSetting({
  id: 'test.clamped',
  label: 'Clamped',
  fileKeys: 'machine',
  get: (settings) => settings.graphics.shadowDarkness,
  set: (store, shadowDarkness) => store.updateGraphicsSettings({ shadowDarkness }),
  control: { kind: 'slider', min: 0, max: 10, step: 1 },
})

const STEP_NONWHOLE = deviceSetting({
  id: 'test.stepNonWhole',
  label: 'Step Non Whole',
  fileKeys: 'machine',
  get: (settings) => settings.graphics.shadowDarkness,
  set: (store, shadowDarkness) => store.updateGraphicsSettings({ shadowDarkness }),
  control: { kind: 'slider', min: 0, max: 10, step: 0.5 },
})

const MIN_NONWHOLE = deviceSetting({
  id: 'test.minNonWhole',
  label: 'Min Non Whole',
  fileKeys: 'machine',
  get: (settings) => settings.graphics.shadowDarkness,
  set: (store, shadowDarkness) => store.updateGraphicsSettings({ shadowDarkness }),
  control: { kind: 'slider', min: 0.5, max: 10, step: 1 },
})

const FAILING_SHARED = sharedSetting({
  id: 'test.failingShared',
  label: 'Failing Shared',
  fileKeys: 'machine',
  get: (settings) => settings.display.showAirborneTraffic,
  set: (store, showAirborneTraffic) => {
    void store.updateDisplay({ showAirborneTraffic })
    return Promise.reject(new Error('disk full'))
  },
  control: { kind: 'toggle' },
})

const pairFailure = { main: false, inset: false }

const FAILING_PAIR = deviceSetting({
  id: 'test.failingPair',
  label: 'Failing Pair',
  fileKeys: 'machine',
  get: (settings) => settings.cesium.buildings3D === 'all',
  set: (store, areAllShown) => {
    store.updateCesiumSettings({ buildings3D: areAllShown ? 'all' : 'off' })
    return pairFailure.main ? Promise.reject(new Error('main failed')) : Promise.resolve()
  },
  control: { kind: 'toggle' },
  pair: deviceInsetValue({
    get: (settings) => settings.graphics.insetGraphics.buildings,
    set: (store, buildings) => {
      store.updateGraphicsSettings({ insetGraphics: { ...store.graphics.insetGraphics, buildings } })
      return pairFailure.inset ? Promise.reject(new Error('inset failed')) : Promise.resolve()
    },
    control: { kind: 'toggle' },
  }),
})

const FAILING_SECRET = deviceSetting({
  id: 'test.failingSecret',
  label: 'Failing Secret',
  fileKeys: 'machine',
  get: (settings) => settings.vnas.yaatLocalUrl,
  set: (store, yaatLocalUrl) => {
    store.updateVnasSettings({ yaatLocalUrl })
    return Promise.reject(new Error(`rejected ${yaatLocalUrl}`))
  },
  control: { kind: 'text', secret: true },
})

const FAILING_SHARED_SECRET = sharedSetting({
  id: 'test.failingSharedSecret',
  label: 'Failing Shared Secret',
  fileKeys: 'machine',
  get: (settings) => settings.imagery.googleMapsApiKey,
  set: (store, googleMapsApiKey) => {
    void store.updateImagery({ googleMapsApiKey })
    return Promise.reject(new Error(`rejected ${googleMapsApiKey}`))
  },
  control: { kind: 'text', secret: true },
})

const openWith = (...extra: Parameters<typeof createSettingsHandle>[0]) => createSettingsHandle([...SETTINGS, ...extra])
const open = () => createSettingsHandle(SETTINGS)
const setView = (api: ReturnType<typeof open>, id: string, value: unknown, view: unknown) =>
  api.set(id, value, view as SettingView)

beforeEach(() => {
  // The stores warn that this Node run has nothing to save to
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(globalSettingsApi, 'write').mockResolvedValue(undefined)
  vi.mocked(isRemoteMode).mockReturnValue(false)
  vi.mocked(isInsetContext).mockReturnValue(false)
  finishSlowWrite = undefined
  pairFailure.main = false
  pairFailure.inset = false
  useSettingsStore.getState().resetToDefaults()
  useGlobalSettingsStore.setState({ ...structuredClone(DEFAULT_GLOBAL_SETTINGS), initialized: true })
  useUIFeedbackStore.getState().clearFeedback()
})

afterEach(() => {
  useUIFeedbackStore.getState().clearFeedback()
  vi.restoreAllMocks()
})

describe('rule 1: an unknown id', () => {
  const message = 'No setting "nope". settings.list() names them all.'

  it('throws from get', () => {
    expect(() => open().get('nope')).toThrow(message)
  })

  it('rejects from set', async () => {
    await expect(open().set('nope', true)).rejects.toThrow(message)
  })

  it('rejects from reset', async () => {
    await expect(open().reset('nope')).rejects.toThrow(message)
  })
})

describe('rule 2: set checks the value against the control without writing', () => {
  const DARKNESS = 'scene.shadows.darkness'
  const RANGE = 'labels.traffic.visibilityRange'

  it.each(['scene.quality.ambientOcclusion', 'labels.traffic.showGround'])(
    'refuses a non-boolean toggle on %s',
    async (id) => {
      await expect(open().set(id, 'yes')).rejects.toThrow(`${id} takes true or false`)
      await expect(open().set(id, 1)).rejects.toThrow(`${id} takes true or false`)
    },
  )

  it('does not write a refused toggle in either scope', async () => {
    const ambient = useSettingsStore.getState().graphics.enableAmbientOcclusion
    await expect(open().set('scene.quality.ambientOcclusion', 'yes')).rejects.toThrow(
      'scene.quality.ambientOcclusion takes true or false',
    )
    await expect(open().set('labels.traffic.showGround', 'yes')).rejects.toThrow(
      'labels.traffic.showGround takes true or false',
    )
    expect(useSettingsStore.getState().graphics.enableAmbientOcclusion).toBe(ambient)
    expect(useGlobalSettingsStore.getState().display.showGroundTraffic).toBe(true)
  })

  it.each([-0.01, 1.01, Number.NaN, Number.POSITIVE_INFINITY, '0.5', null, true])(
    'refuses a slider value %s outside or not a finite number',
    async (value) => {
      await expect(open().set(DARKNESS, value)).rejects.toThrow(`${DARKNESS} takes a number from 0 to 1`)
      expect(useSettingsStore.getState().graphics.shadowDarkness).toBe(0.5)
    },
  )

  it('refuses a non-whole or out-of-range shared slider without writing', async () => {
    const allowed = `${RANGE} takes a whole number from 5 to 100`
    for (const value of [4, 5.5, 101, Number.NaN]) {
      await expect(open().set(RANGE, value)).rejects.toThrow(allowed)
    }
    expect(useGlobalSettingsStore.getState().display.labelVisibilityDistance).toBe(30)
  })

  it('takes whole numbers only when min and step are both whole', async () => {
    const api = createSettingsHandle([CLAMPED])
    await expect(api.set('test.clamped', 0.5)).rejects.toThrow('test.clamped takes a whole number from 0 to 10')
    await expect(api.set('test.clamped', 11)).rejects.toThrow('test.clamped takes a whole number from 0 to 10')
    expect((await api.set('test.clamped', 7)).value).toBe(1)
    await expect(open().set(RANGE, 5.5)).rejects.toThrow(`${RANGE} takes a whole number from 5 to 100`)
  })

  it.each([
    ['test.stepNonWhole', STEP_NONWHOLE, 0.3, 'test.stepNonWhole takes a number from 0 to 10'],
    ['test.minNonWhole', MIN_NONWHOLE, 0.75, 'test.minNonWhole takes a number from 0.5 to 10'],
  ] as const)('keeps %s a number when only one of min and step is whole', async (id, def, value, message) => {
    const api = createSettingsHandle([def])
    expect((await api.set(id, value)).value).toBe(value)
    await expect(api.set(id, 99)).rejects.toThrow(message)
  })

  it.each([
    ['device', 'scene.shadows.darkness', 0],
    ['device', 'scene.shadows.darkness', 0.33],
    ['device', 'scene.shadows.darkness', 1],
    ['shared', 'labels.traffic.visibilityRange', 5],
    ['shared', 'labels.traffic.visibilityRange', 100],
  ] as const)('takes a slider endpoint or an off-step value (%s %s = %s)', async (_scope, id, value) => {
    const entry = await open().set(id, value)
    expect(entry.value).toBe(value)
  })

  it('refuses a select value that is no option, for both scopes', async () => {
    await expect(open().set('scene.quality.msaa', 3)).rejects.toThrow('scene.quality.msaa takes one of 1, 2, 4, 8')
    await expect(open().set('scene.quality.msaa', '2')).rejects.toThrow('scene.quality.msaa takes one of 1, 2, 4, 8')
    await expect(open().set('labels.datablocks.mode', 'other')).rejects.toThrow(
      'labels.datablocks.mode takes one of "full", "airline", "none"',
    )
    expect(useSettingsStore.getState().graphics.msaaSamples).not.toBe(3)
    expect(useGlobalSettingsStore.getState().display.datablockMode).toBe('full')
  })

  it('refuses a segmented value that is no option, for both scopes', async () => {
    await expect(open().set('scene.buildings.show', 'on')).rejects.toThrow(
      'scene.buildings.show takes one of "all", "cab", "off"',
    )
    await expect(openWith(SHARED_SEGMENTED).set('test.sharedSegmented', 'other')).rejects.toThrow(
      'test.sharedSegmented takes one of "full", "airline", "none"',
    )
    expect(useGlobalSettingsStore.getState().display.datablockMode).toBe('full')
  })

  it('refuses a non-string text value, for both scopes', async () => {
    await expect(open().set('connections.vnas.yaatLocalUrl', 5)).rejects.toThrow(
      'connections.vnas.yaatLocalUrl takes a string',
    )
    await expect(openWith(SHARED_TEXT).set('test.sharedText', false)).rejects.toThrow('test.sharedText takes a string')
    expect(useSettingsStore.getState().vnas.yaatLocalUrl).not.toBe('5')
    expect(useGlobalSettingsStore.getState().imagery.googleMapsApiKey).toBe('')
  })

  it.each([
    null,
    true,
    [],
    { invertX: true },
    { invertY: true },
    { invertX: true, invertY: false, extra: true },
    { invertX: 1, invertY: false },
  ])('refuses an axes value that is not exactly two booleans: %s', async (value) => {
    await expect(open().set('camera.invert.mouse', value)).rejects.toThrow(
      'camera.invert.mouse takes an object with invertX and invertY booleans',
    )
    expect(useSettingsStore.getState().camera.mouseInvert).toEqual({ invertX: false, invertY: false })
  })

  it('never repeats the refused value in the message', async () => {
    const cases: [string, unknown, string][] = [
      ['scene.quality.ambientOcclusion', 'refused-toggle', 'scene.quality.ambientOcclusion takes true or false'],
      ['scene.shadows.darkness', -7.5, 'scene.shadows.darkness takes a number from 0 to 1'],
      ['labels.datablocks.mode', 'refused-mode', 'labels.datablocks.mode takes one of "full", "airline", "none"'],
      [
        'camera.invert.mouse',
        { invertX: 'refused-axis', invertY: false },
        'camera.invert.mouse takes an object with invertX and invertY booleans',
      ],
      ['connections.vnas.yaatLocalUrl', { token: 'refused-text' }, 'connections.vnas.yaatLocalUrl takes a string'],
    ]
    for (const [id, value, message] of cases) {
      const error = await open()
        .set(id, value)
        .catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(Error)
      expect((error as Error).message).toBe(message)
    }
  })

  it('writes a valid value of each control kind, for both scopes where the registry has one', async () => {
    const api = openWith(SHARED_TEXT, SHARED_SEGMENTED)
    expect((await api.set('scene.quality.ambientOcclusion', false)).value).toBe(false)
    expect((await api.set('scene.shadows.darkness', 0.6)).value).toBe(0.6)
    expect((await api.set('scene.quality.msaa', 4)).value).toBe(4)
    expect((await api.set('scene.buildings.show', 'off')).value).toBe('off')
    expect((await api.set('connections.vnas.yaatLocalUrl', 'http://localhost:9999')).value).toBe(
      'http://localhost:9999',
    )
    expect((await api.set('camera.invert.mouse', { invertX: true, invertY: true })).value).toEqual({
      invertX: true,
      invertY: true,
    })
    expect((await api.set('labels.traffic.showGround', false)).value).toBe(false)
    expect((await api.set('labels.traffic.visibilityRange', 50)).value).toBe(50)
    expect((await api.set('labels.datablocks.mode', 'airline')).value).toBe('airline')
    expect((await api.set('test.sharedSegmented', 'none')).value).toBe('none')
    expect((await api.set('test.sharedText', 'key-123')).value).toBe('key-123')
  })
})

describe('rule 3: a secret setting', () => {
  const HANDED = 'handed-secret-4321'

  it('reports null value and insetValue in list, get and set, keeps the value, and refuses reset', async () => {
    useSettingsStore.getState().updateVnasSettings({ yaatLocalUrl: HANDED })
    const api = createSettingsHandle([SECRET])
    expect(api.get('test.secret')).toEqual({
      id: 'test.secret',
      label: 'Secret',
      scope: 'device',
      kind: 'text',
      value: null,
      insetValue: null,
      changed: false,
      blockedReason: null,
      secret: true,
    })
    expect(api.list()[0]).toMatchObject({ value: null, insetValue: null, secret: true })
    const printed = await api.set('test.secret', 'new-secret-value')
    expect(printed).toMatchObject({ value: null, insetValue: null, secret: true, changed: false })
    expect(useSettingsStore.getState().vnas.yaatLocalUrl).toBe('new-secret-value')
    await expect(api.reset('test.secret')).rejects.toThrow('test.secret is a secret and has no default to reset to')
    expect(useSettingsStore.getState().vnas.yaatLocalUrl).toBe('new-secret-value')
  })

  it('does the same for a shared secret', async () => {
    await useGlobalSettingsStore.getState().updateImagery({ googleMapsApiKey: 'shared-token' })
    const api = createSettingsHandle([SHARED_SECRET])
    expect(api.get('test.sharedSecret')).toMatchObject({ value: null, insetValue: null, secret: true })
    const printed = await api.set('test.sharedSecret', 'new-shared-token')
    expect(printed).toMatchObject({ value: null, insetValue: null, secret: true })
    expect(useGlobalSettingsStore.getState().imagery.googleMapsApiKey).toBe('new-shared-token')
    await expect(api.reset('test.sharedSecret')).rejects.toThrow(
      'test.sharedSecret is a secret and has no default to reset to',
    )
    expect(useGlobalSettingsStore.getState().imagery.googleMapsApiKey).toBe('new-shared-token')
  })

  it('never repeats the handed value in an error text or a log line this code writes', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const logs = vi.spyOn(console, 'log').mockImplementation(() => {})
    const warns = vi.mocked(console.warn)
    const api = createSettingsHandle([SECRET, SHARED_SECRET])
    await api.set('test.secret', HANDED)
    await expect(api.set('test.secret', { token: HANDED })).rejects.toThrow('test.secret takes a string')
    await expect(api.set('test.sharedSecret', 98765)).rejects.toThrow('test.sharedSecret takes a string')
    const written = await api.set('test.sharedSecret', HANDED)
    expect(written).toMatchObject({ value: null, insetValue: null, secret: true })
    const calls = JSON.stringify([...errors.mock.calls, ...logs.mock.calls, ...warns.mock.calls])
    expect(calls).not.toContain(HANDED)
    expect(calls).not.toContain('98765')
  })

  it.each([FAILING_SECRET, FAILING_SHARED_SECRET])(
    'logs only the id when saving %s fails, never the error or its value',
    async (def) => {
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      const logs = vi.spyOn(console, 'log').mockImplementation(() => {})
      const warns = vi.mocked(console.warn)
      const value = 'secret-inside-error-message'
      const api = createSettingsHandle([def])
      await expect(api.set(def.id, value)).rejects.toThrow(`${def.id} could not be saved`)
      expect(errors).toHaveBeenCalledOnce()
      const args = [...errors.mock.calls, ...logs.mock.calls, ...warns.mock.calls].flat()
      expect(args.some((arg) => containsText(arg, value))).toBe(false)
      expect(errors.mock.calls[0]).toHaveLength(1)
      expect(errors.mock.calls[0][0]).toContain(def.id)
      expect(errors.mock.calls[0][0]).toMatch(/Could not save/)
    },
  )
})

describe('rule 4: the view of a set', () => {
  it('writes the main view when view is left out or is main', async () => {
    const api = open()
    expect((await api.set('scene.shadows.darkness', 0.6)).value).toBe(0.6)
    expect(useSettingsStore.getState().graphics.shadowDarkness).toBe(0.6)
    expect((await api.set('scene.shadows.darkness', 0.2, 'main')).value).toBe(0.2)
    expect(useSettingsStore.getState().graphics.shadowDarkness).toBe(0.2)
  })

  it('throws for view inset on a setting with no pair, without writing', async () => {
    await expect(open().set('scene.shadows.darkness', 0.6, 'inset')).rejects.toThrow(
      'scene.shadows.darkness has no inset value',
    )
    expect(useSettingsStore.getState().graphics.shadowDarkness).toBe(0.5)
  })

  it('checks the view before the value', async () => {
    await expect(open().set('scene.shadows.darkness', 'not-a-number', 'inset')).rejects.toThrow(
      'scene.shadows.darkness has no inset value',
    )
  })

  it.each([null, 'insets', 'MAIN', '', 1])(
    'refuses the view %s before the value and before any write',
    async (view) => {
      const api = open()
      await expect(setView(api, 'scene.quality.maxFramerate', 25, view)).rejects.toThrow(
        'scene.quality.maxFramerate takes the view "main" or "inset"',
      )
      await expect(setView(api, 'scene.shadows.darkness', 'not-a-number', view)).rejects.toThrow(
        'scene.shadows.darkness takes the view "main" or "inset"',
      )
      expect(useSettingsStore.getState().graphics.shadowDarkness).toBe(0.5)
    },
  )

  it('checks the environment before the view, and the id before both', async () => {
    vi.mocked(isRemoteMode).mockReturnValue(true)
    const api = open()
    await expect(setView(api, 'nope', true, 'insets')).rejects.toThrow(
      'No setting "nope". settings.list() names them all.',
    )
    await expect(setView(api, 'labels.traffic.visibilityRange', 50, 'insets')).rejects.toThrow(
      'labels.traffic.visibilityRange is set on the host PC',
    )
    vi.mocked(isRemoteMode).mockReturnValue(false)
    vi.mocked(isInsetContext).mockReturnValue(true)
    await expect(setView(api, 'scene.quality.maxFramerate', 60, 'insets')).rejects.toThrow(
      'Settings are read and changed in the main window',
    )
  })

  it('writes the inset half of a pair against its own control, and reports both halves', async () => {
    const api = open()
    const initial = api.get('scene.quality.maxFramerate')
    const mainValue = initial.value === 30 ? 60 : 30
    const insetValue = initial.insetValue === 120 ? 60 : 120
    const wroteMain = await api.set('scene.quality.maxFramerate', mainValue)
    expect(wroteMain).toMatchObject({ value: mainValue, insetValue: initial.insetValue, changed: true })
    const wroteInset = await api.set('scene.quality.maxFramerate', insetValue, 'inset')
    expect(wroteInset).toMatchObject({ value: mainValue, insetValue, changed: true })
    expect(useSettingsStore.getState().graphics.maxFramerate).toBe(mainValue)
    expect(useSettingsStore.getState().graphics.insetGraphics.maxFramerate).toBe(insetValue)
    await expect(api.set('scene.quality.maxFramerate', 'match')).rejects.toThrow(
      'scene.quality.maxFramerate takes one of 30, 60, 120, 144, 0',
    )
    await expect(api.set('scene.quality.maxFramerate', 25, 'inset')).rejects.toThrow(
      'scene.quality.maxFramerate takes one of "match", 30, 60, 120, 144, 0',
    )
    const reset = await api.reset('scene.quality.maxFramerate')
    expect(reset).toEqual(initial)
  })
})

describe('rule 5: where a setting may be changed', () => {
  it('throws for a shared setting in a remote browser, set and reset, without writing', async () => {
    vi.mocked(isRemoteMode).mockReturnValue(true)
    await expect(open().set('labels.traffic.visibilityRange', 50)).rejects.toThrow(
      'labels.traffic.visibilityRange is set on the host PC',
    )
    await useGlobalSettingsStore.getState().updateDisplay({ labelVisibilityDistance: 80 })
    await expect(open().reset('labels.traffic.visibilityRange')).rejects.toThrow(
      'labels.traffic.visibilityRange is set on the host PC',
    )
    expect(useGlobalSettingsStore.getState().display.labelVisibilityDistance).toBe(80)
  })

  it('throws for a tauriOnly setting in a remote browser, set and reset, without writing', async () => {
    vi.mocked(isRemoteMode).mockReturnValue(true)
    await expect(open().set('connections.vnas.yaatLocalUrl', 'http://x')).rejects.toThrow(
      'connections.vnas.yaatLocalUrl works only in the desktop app',
    )
    useSettingsStore.getState().updateVnasSettings({ yaatLocalUrl: 'http://saved' })
    await expect(open().reset('connections.vnas.yaatLocalUrl')).rejects.toThrow(
      'connections.vnas.yaatLocalUrl works only in the desktop app',
    )
    expect(useSettingsStore.getState().vnas.yaatLocalUrl).toBe('http://saved')
  })

  it('says a setting that is both shared and tauriOnly works only in the desktop app', async () => {
    vi.mocked(isRemoteMode).mockReturnValue(true)
    const api = createSettingsHandle([SHARED_TAURI_ONLY])
    await expect(api.set('test.sharedTauriOnly', false)).rejects.toThrow(
      'test.sharedTauriOnly works only in the desktop app',
    )
    await expect(api.reset('test.sharedTauriOnly')).rejects.toThrow(
      'test.sharedTauriOnly works only in the desktop app',
    )
  })

  it('throws for a shared secret in a remote browser before the secret rule', async () => {
    vi.mocked(isRemoteMode).mockReturnValue(true)
    const api = createSettingsHandle([SHARED_SECRET])
    await expect(api.set('test.sharedSecret', 'token')).rejects.toThrow('test.sharedSecret is set on the host PC')
    await expect(api.reset('test.sharedSecret')).rejects.toThrow('test.sharedSecret is set on the host PC')
  })

  it('lets a device setting that is not tauriOnly be changed in a remote browser', async () => {
    vi.mocked(isRemoteMode).mockReturnValue(true)
    const entry = await open().set('scene.shadows.darkness', 0.6)
    expect(entry.value).toBe(0.6)
  })

  it('rejects list, get, set and reset inside an inset frame, without writing', async () => {
    vi.mocked(isInsetContext).mockReturnValue(true)
    const api = open()
    await useGlobalSettingsStore.getState().updateDisplay({ labelVisibilityDistance: 80 })
    const message = 'Settings are read and changed in the main window'
    expect(() => api.list()).toThrow(message)
    expect(() => api.get('scene.shadows.darkness')).toThrow(message)
    await expect(api.set('scene.shadows.darkness', 0.6)).rejects.toThrow(message)
    await expect(api.reset('scene.shadows.darkness')).rejects.toThrow(message)
    await expect(api.set('labels.traffic.visibilityRange', 50)).rejects.toThrow(message)
    await expect(api.reset('labels.traffic.visibilityRange')).rejects.toThrow(message)
    expect(useSettingsStore.getState().graphics.shadowDarkness).toBe(0.5)
    expect(useGlobalSettingsStore.getState().display.labelVisibilityDistance).toBe(80)
  })

  it('checks the id before the inset frame for get, set and reset', async () => {
    vi.mocked(isInsetContext).mockReturnValue(true)
    const api = open()
    const message = 'No setting "nope". settings.list() names them all.'
    expect(() => api.get('nope')).toThrow(message)
    await expect(api.set('nope', true)).rejects.toThrow(message)
    await expect(api.reset('nope')).rejects.toThrow(message)
  })

  it('names the inset frame before the remote-browser rules', async () => {
    vi.mocked(isInsetContext).mockReturnValue(true)
    vi.mocked(isRemoteMode).mockReturnValue(true)
    const api = open()
    const message = 'Settings are read and changed in the main window'
    await expect(api.set('labels.traffic.visibilityRange', 50)).rejects.toThrow(message)
    await expect(api.reset('labels.traffic.visibilityRange')).rejects.toThrow(message)
  })

  it('checks the id first, then the environment, then the value', async () => {
    vi.mocked(isInsetContext).mockReturnValue(true)
    await expect(open().set('nope', true)).rejects.toThrow('No setting "nope". settings.list() names them all.')
    vi.mocked(isInsetContext).mockReturnValue(false)
    vi.mocked(isRemoteMode).mockReturnValue(true)
    await expect(open().set('labels.traffic.visibilityRange', 'not-a-number')).rejects.toThrow(
      'labels.traffic.visibilityRange is set on the host PC',
    )
  })
})

describe('rule 6: a setting whose dependsOn is not met', () => {
  const labelOf = (id: string) => SETTINGS.find((def) => def.id === id)?.label

  it('can still be set, and its entry says why it has no effect', async () => {
    useSettingsStore.getState().updateGraphicsSettings({ enableShadows: false })
    const entry = await open().set('scene.shadows.darkness', 0.7)
    expect(entry.value).toBe(0.7)
    expect(entry.blockedReason).toBe(`Needs ${labelOf('scene.shadows.show')}`)
  })

  it('carries the shared reason the row shows, fixed or from its function', async () => {
    const api = open()
    await useGlobalSettingsStore.getState().updateDisplay({ showGroundTraffic: false })
    const blocked = await api.set('labels.datablocks.groundLabels', 'moving')
    expect(blocked.value).toBe('moving')
    expect(blocked.blockedReason).toBe(`Needs ${labelOf('labels.traffic.showGround')}`)
    await useGlobalSettingsStore.getState().updateDisplay({ showGroundTraffic: true, groundLabelMode: 'all' })
    const moving = await api.set('labels.datablocks.groundMinSpeed', 5)
    expect(moving.blockedReason).toContain(`Needs ${labelOf('labels.datablocks.groundLabels')} `)
  })
})

describe('rule 7: when a set or reset resolves', () => {
  it('waits for the write to settle and reports what the store holds afterwards', async () => {
    const api = createSettingsHandle([SLOW_SHARED])
    expect(api.get('test.slowShared').value).toBe(false)
    const pending = api.set('test.slowShared', true)
    expect(finishSlowWrite).toBeDefined()
    expect(useGlobalSettingsStore.getState().server.enabled).toBe(false)
    finishSlowWrite?.()
    const entry = await pending
    expect(entry.value).toBe(true)
    expect(entry.changed).toBe(true)
    expect(useGlobalSettingsStore.getState().server.enabled).toBe(true)
  })

  it('waits for every part of reset to settle, then reports the settled values', async () => {
    useGlobalSettingsStore.setState((state) => ({ server: { ...state.server, enabled: true } }))
    const api = createSettingsHandle([SLOW_SHARED])
    expect(api.get('test.slowShared').changed).toBe(true)
    const pending = api.reset('test.slowShared')
    expect(finishSlowWrite).toBeDefined()
    finishSlowWrite?.()
    const entry = await pending
    expect(entry.value).toBe(false)
    expect(entry.changed).toBe(false)
    expect(useGlobalSettingsStore.getState().server.enabled).toBe(false)
  })

  it('reports a value the store changed as the store holds it', async () => {
    const entry = await createSettingsHandle([CLAMPED]).set('test.clamped', 7)
    expect(entry.value).toBe(1)
    expect(useSettingsStore.getState().graphics.shadowDarkness).toBe(1)
  })
})

describe('rule 8: list has every registered setting once, in registry order', () => {
  it('matches the registry and the values and reasons the rows read', () => {
    const api = open()
    const entries = api.list()
    expect(entries.map((entry) => entry.id)).toEqual(SETTINGS.map((def) => def.id))
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(SETTINGS.length)
    for (const def of SETTINGS) {
      const row = rowValuesReader(def)()
      expect(api.get(def.id)).toEqual({
        id: def.id,
        label: def.label,
        scope: def.scope,
        kind: def.control.kind,
        value: row.main,
        insetValue: row.inset,
        changed: row.changed,
        blockedReason: row.blockedReason,
        secret: false,
      })
    }
  })

  it('reports changed and the changed values the way a row does', async () => {
    const api = open()
    await api.set('scene.quality.msaa', 4)
    await api.set('scene.quality.msaa', 'match', 'inset')
    const entry = api.get('scene.quality.msaa')
    expect(entry).toMatchObject({ value: 4, insetValue: 'match', changed: true })
    expect(rowValuesReader(SETTINGS.find((def) => def.id === 'scene.quality.msaa')!)()).toMatchObject({
      main: 4,
      inset: 'match',
      changed: true,
    })
  })
})

describe('shared settings not loaded', () => {
  beforeEach(() => {
    useGlobalSettingsStore.setState({ initialized: false })
  })

  it('leaves list and get reporting what the store holds', () => {
    const api = open()
    expect(api.list()).toHaveLength(SETTINGS.length)
    expect(api.get('labels.traffic.visibilityRange').value).toBe(30)
  })

  it('refuses set and reset of a shared setting before storing or writing anything', async () => {
    const write = vi.mocked(globalSettingsApi.write)
    const api = open()
    await expect(api.set('labels.traffic.visibilityRange', 50)).rejects.toThrow(
      'labels.traffic.visibilityRange could not be saved: the shared settings are not loaded',
    )
    expect(useGlobalSettingsStore.getState().display.labelVisibilityDistance).toBe(30)
    useGlobalSettingsStore.setState((state) => ({ display: { ...state.display, labelVisibilityDistance: 80 } }))
    await expect(api.reset('labels.traffic.visibilityRange')).rejects.toThrow(
      'labels.traffic.visibilityRange could not be saved: the shared settings are not loaded',
    )
    expect(useGlobalSettingsStore.getState().display.labelVisibilityDistance).toBe(80)
    expect(write).not.toHaveBeenCalled()
  })

  it('still sets and resets a device setting', async () => {
    const api = open()
    expect((await api.set('scene.shadows.darkness', 0.6)).value).toBe(0.6)
    expect((await api.reset('scene.shadows.darkness')).value).toBe(0.5)
  })

  it('checks environment before not-loaded, then not-loaded before view and secret', async () => {
    const api = openWith(SHARED_SECRET)
    await expect(setView(api, 'labels.traffic.visibilityRange', 50, 'insets')).rejects.toThrow(
      'labels.traffic.visibilityRange could not be saved: the shared settings are not loaded',
    )
    await expect(api.reset('test.sharedSecret')).rejects.toThrow(
      'test.sharedSecret could not be saved: the shared settings are not loaded',
    )
    await expect(api.set('nope', true)).rejects.toThrow('No setting "nope". settings.list() names them all.')
    vi.mocked(isRemoteMode).mockReturnValue(true)
    await expect(setView(api, 'labels.traffic.visibilityRange', 50, 'insets')).rejects.toThrow(
      'labels.traffic.visibilityRange is set on the host PC',
    )
    vi.mocked(isRemoteMode).mockReturnValue(false)
    vi.mocked(isInsetContext).mockReturnValue(true)
    await expect(setView(api, 'labels.traffic.visibilityRange', 50, 'insets')).rejects.toThrow(
      'Settings are read and changed in the main window',
    )
  })
})

describe('a failed host save', () => {
  it('rejects a shared secret set with fixed logs and leaks no value', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const value = 'host-error-quoted-secret'
    vi.mocked(globalSettingsApi.write).mockRejectedValueOnce(new Error(`rejected ${value}`))
    const api = createSettingsHandle([SHARED_SECRET])
    await expect(api.set('test.sharedSecret', value)).rejects.toThrow('test.sharedSecret could not be saved')
    expect(errors.mock.calls.flat().some((arg) => containsText(arg, value))).toBe(false)
    expect(errors).toHaveBeenCalledWith('[GlobalSettings] Failed to save settings: Error')
    expect(errors).toHaveBeenCalledWith('[Settings] Could not save secret test.sharedSecret')
  })
})

describe('a failed save', () => {
  it('rejects set and reset of a shared setting and still shows the drawer message once', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const api = createSettingsHandle([FAILING_SHARED])
    await expect(api.set('test.failingShared', false)).rejects.toThrow('test.failingShared could not be saved')
    expect(useUIFeedbackStore.getState().feedback).toEqual({ message: 'Could not save Failing Shared', type: 'error' })
    expect(errors).toHaveBeenCalledOnce()
    expect(errors).toHaveBeenCalledWith(expect.stringContaining('test.failingShared'), expect.any(Error))
    useUIFeedbackStore.getState().clearFeedback()
    errors.mockClear()
    useGlobalSettingsStore.setState((state) => ({ display: { ...state.display, showAirborneTraffic: false } }))
    await expect(api.reset('test.failingShared')).rejects.toThrow('test.failingShared could not be saved')
    expect(useUIFeedbackStore.getState().feedback).toEqual({ message: 'Could not save Failing Shared', type: 'error' })
    expect(errors).toHaveBeenCalledOnce()
  })

  it('settles a part write to whether it was saved, without rejecting', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(settingParts(FAILING_PAIR)[0].write(false)).resolves.toBe(true)
    pairFailure.main = true
    await expect(settingParts(FAILING_PAIR)[0].write(true)).resolves.toBe(false)
  })

  it('says resetSetting fails when one half of a pair fails, and succeeds when both save', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    pairFailure.inset = true
    await expect(resetSetting(FAILING_PAIR)).resolves.toBe(false)
    pairFailure.inset = false
    await expect(resetSetting(FAILING_PAIR)).resolves.toBe(true)
  })

  it.each([
    ['main', true, false],
    ['inset', false, true],
  ] as const)('rejects reset and set of a pair when the %s half fails, messaging once', async (half, main, inset) => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const show = vi.spyOn(useUIFeedbackStore.getState(), 'showFeedback')
    pairFailure.main = main
    pairFailure.inset = inset
    const api = createSettingsHandle([FAILING_PAIR])
    await expect(api.reset('test.failingPair')).rejects.toThrow('test.failingPair could not be saved')
    expect(show).toHaveBeenCalledExactlyOnceWith('Could not save Failing Pair', 'error')
    expect(errors).toHaveBeenCalledOnce()
    const current =
      half === 'main'
        ? useSettingsStore.getState().cesium.buildings3D === 'all'
        : useSettingsStore.getState().graphics.insetGraphics.buildings
    await expect(api.set('test.failingPair', !current, half)).rejects.toThrow('test.failingPair could not be saved')
    pairFailure.main = false
    pairFailure.inset = false
    await expect(api.reset('test.failingPair')).resolves.toMatchObject({ id: 'test.failingPair', changed: false })
  })
})

function containsText(value: unknown, text: string, seen = new WeakSet<object>()): boolean {
  if (typeof value === 'string') return value.includes(text)
  if (typeof value !== 'object' || value === null) return false
  if (seen.has(value)) return false
  seen.add(value)
  if (value instanceof Error && `${value.message}\n${value.stack ?? ''}`.includes(text)) return true
  return Object.values(value).some((entry) => containsText(entry, text, seen))
}
