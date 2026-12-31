import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SETTINGS } from '@/components/UI/settings/registry'
import { deviceInsetValue, deviceSetting, sharedSetting } from '@/components/UI/settings/registry/defineSetting'
import type { SettingDef } from '@/components/UI/settings/registry/types'
import { draftFor, TextControl, TextControlView } from '@/components/UI/settings/SettingControls'
import { SettingRow, SettingRowView, shownRowState } from '@/components/UI/settings/SettingRow'
import {
  referenceSettings,
  resetFocusSelector,
  resetSetting,
  rowValuesReader,
  settingParts,
  settingRowState,
} from '@/components/UI/settings/settingAccess'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useSettingsStore } from '@/stores/settingsStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'
import { isRemoteMode } from '@/utils/remoteMode'

vi.mock('@/utils/remoteMode', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/remoteMode')>()),
  isRemoteMode: vi.fn(() => false),
}))

interface ElementProps {
  children?: ReactNode
  className?: string
  onClick?: (event: unknown) => void
  onChange?: (event: unknown) => void
  onSubmit?: (event: unknown) => void
  value?: unknown
}

/** Every HTML element of a tree in order, with the function components in it called */
function elementsOf(root: ReactNode): ReactElement<ElementProps>[] {
  if (Array.isArray(root)) return root.flatMap(elementsOf)
  if (!isValidElement(root)) return []
  const element = root as ReactElement<ElementProps>
  // TextControl keeps its draft in state, so it renders only through React
  if (element.type === TextControl) return []
  if (typeof element.type === 'function') {
    return elementsOf((element.type as (props: ElementProps) => ReactNode)(element.props))
  }
  return [element, ...elementsOf(element.props.children)]
}

function settingById(id: string): SettingDef {
  const def = SETTINGS.find((setting) => setting.id === id)
  if (!def) throw new Error(`no setting ${id}`)
  return def
}

const stateOf = (def: SettingDef) => settingRowState(def, rowValuesReader(def)())
const rowOf = (def: SettingDef, waiting = false) =>
  createElement(SettingRowView, {
    def,
    state: shownRowState(def, stateOf(def), false),
    waiting,
    showScope: false,
    hostNoteId: null,
    query: '',
    rowRef: null,
  })

const html = (def: SettingDef) => renderToStaticMarkup(rowOf(def))
const resetButton = (def: SettingDef) => elementsOf(rowOf(def)).find((e) => e.props.className === 'drawer-reset')
const fieldsOf = (def: SettingDef) => elementsOf(rowOf(def)).filter((e) => e.type === 'input' || e.type === 'select')
const pressReset = (def: SettingDef) => resetButton(def)?.props.onClick?.({})

const MSAA = settingById('scene.quality.msaa')
const BUILDINGS = settingById('scene.buildings.show')
const DARKNESS = settingById('scene.shadows.darkness')
const RANGE = settingById('labels.traffic.visibilityRange')
const GROUND = settingById('labels.traffic.showGround')
const MOUSE_AXES = settingById('camera.invert.mouse')
const YAAT = settingById('connections.vnas.yaatLocalUrl')

/** The MSAA value as buttons, where 8 is no option */
const MSAA_BUTTONS = deviceSetting({
  id: 'test.msaa',
  label: 'MSAA',
  fileKeys: 'machine',
  get: (settings) => settings.graphics.msaaSamples,
  set: (store, msaaSamples) => store.updateGraphicsSettings({ msaaSamples }),
  control: {
    kind: 'segmented',
    options: [
      { value: 2, label: '2x' },
      { value: 4, label: '4x' },
    ],
  },
})

beforeEach(() => {
  // The stores warn that this Node run has nothing to save to
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  useSettingsStore.getState().resetToDefaults()
  useGlobalSettingsStore.setState(structuredClone(DEFAULT_GLOBAL_SETTINGS))
})

afterEach(() => {
  useUIFeedbackStore.getState().clearFeedback()
  vi.restoreAllMocks()
})

describe('the reset button of a row', () => {
  it.each(SETTINGS.map((def) => [def.id, def] as const))('is missing on an untouched %s', (_id, def) => {
    expect(resetButton(def)).toBeUndefined()
  })

  it('appears on a changed device setting and writes its default', () => {
    useSettingsStore.getState().updateGraphicsSettings({ shadowDarkness: 0.6 })
    expect(html(DARKNESS)).toContain(`aria-label="Reset ${DARKNESS.label} to 50%"`)

    pressReset(DARKNESS)
    expect(useSettingsStore.getState().graphics.shadowDarkness).toBe(0.5)
    expect(resetButton(DARKNESS)).toBeUndefined()
  })

  it('appears on a changed shared setting and writes its default', () => {
    void useGlobalSettingsStore.getState().updateDisplay({ labelVisibilityDistance: 80 })
    expect(html(RANGE)).toContain(`aria-label="Reset ${RANGE.label} to 30 nm"`)

    pressReset(RANGE)
    expect(useGlobalSettingsStore.getState().display.labelVisibilityDistance).toBe(30)
    expect(resetButton(RANGE)).toBeUndefined()
  })

  it('compares with the chosen quality level, not with the default', () => {
    useSettingsStore.getState().applyQualityLevel('medium')
    expect(resetButton(MSAA)).toBeUndefined()

    useSettingsStore.getState().updateGraphicsSettings({ msaaSamples: 4 })
    expect(html(MSAA)).toContain(`aria-label="Reset ${MSAA.label} to 2x, insets 2x"`)
    pressReset(MSAA)
    expect(useSettingsStore.getState().graphics.msaaSamples).toBe(2)
    expect(resetButton(MSAA)).toBeUndefined()
  })

  it('appears when only the inset half of a pair changed, and puts that half back', () => {
    const { graphics, updateGraphicsSettings } = useSettingsStore.getState()
    updateGraphicsSettings({ insetGraphics: { ...graphics.insetGraphics, msaa: 'match' } })
    pressReset(MSAA)
    expect(useSettingsStore.getState().graphics.insetGraphics).toEqual(graphics.insetGraphics)
  })
})

describe('a slider with its own format', () => {
  const HALVES = deviceSetting({
    id: 'test.halves',
    label: 'Halves',
    fileKeys: 'machine',
    get: (settings) => settings.graphics.shadowDarkness,
    set: (store, shadowDarkness) => store.updateGraphicsSettings({ shadowDarkness }),
    control: { kind: 'slider', min: 0, max: 1, step: 0.1, format: (value) => `${value * 10} tenths` },
  })

  it('writes it beside the track, for a screen reader and on the reset button', () => {
    useSettingsStore.getState().updateGraphicsSettings({ shadowDarkness: 0.6 })
    expect(html(HALVES)).toMatch(/<output[^>]*>6 tenths<\/output>/)
    expect(html(HALVES)).toContain('aria-valuetext="6 tenths"')
    expect(html(HALVES)).toContain('aria-label="Reset Halves to 5 tenths"')
  })
})

describe('the line of a setting that waits for a restart', () => {
  const BACKEND = settingById('scene.quality.backend')
  const NOTE_ID = 'setting-scene.quality.backend-waiting'
  const waitingRow = (waiting: boolean) => renderToStaticMarkup(rowOf(BACKEND, waiting))
  const describedBy = (markup: string) => markup.match(/<select[^>]*aria-describedby="([^"]*)"/)?.[1].split(' ')

  it('says so under the row, with a button, and describes the control', () => {
    const markup = waitingRow(true)
    expect(markup).toContain(`<span id="${NOTE_ID}">Takes effect after a restart.</span>`)
    expect(markup).toMatch(/<button type="button" class="drawer-link">Restart now<\/button>/)
    expect(describedBy(markup)).toContain(NOTE_ID)
  })

  it('is missing, with its id, while nothing waits', () => {
    const markup = waitingRow(false)
    expect(markup).not.toContain('Takes effect after a restart.')
    expect(markup).not.toContain('Restart now')
    expect(describedBy(markup)).not.toContain(NOTE_ID)
  })
})

describe('the focus after a reset', () => {
  const { updateGraphicsSettings, updateCesiumSettings, updateVnasSettings } = useSettingsStore.getState()
  const setInsetMsaa = (msaa: 'match' | 'medium') =>
    updateGraphicsSettings({ insetGraphics: { ...useSettingsStore.getState().graphics.insetGraphics, msaa } })
  const target = (def: SettingDef) => resetFocusSelector(def, stateOf(def))

  it('goes to the control of a toggle, a slider, a select and a text field', () => {
    void useGlobalSettingsStore.getState().updateDisplay({ showGroundTraffic: false })
    updateGraphicsSettings({ shadowDarkness: 0.6, msaaSamples: 8 })
    updateVnasSettings({ yaatLocalUrl: 'http://localhost:1' })
    expect(target(GROUND)).toBe('[id="setting-labels.traffic.showGround"]')
    expect(target(DARKNESS)).toBe('[id="setting-scene.shadows.darkness"]')
    expect(target(MSAA)).toBe('[id="setting-scene.quality.msaa"]')
    expect(target(YAAT)).toBe('[id="setting-connections.vnas.yaatLocalUrl"]')
  })

  it('goes to the newly checked option of a segmented choice', () => {
    updateCesiumSettings({ buildings3D: 'cab' })
    expect(target(BUILDINGS)).toBe('[name="setting-scene.buildings.show"]:checked')
  })

  it('goes to the row when the value put back is no option', () => {
    useSettingsStore.getState().applyQualityLevel('ultra')
    expect(referenceSettings('ultra').device.graphics.msaaSamples).toBe(8)
    updateGraphicsSettings({ msaaSamples: 2 })
    expect(target(MSAA_BUTTONS)).toBeNull()
  })

  it('goes to the row when the setting is blocked', () => {
    updateGraphicsSettings({ shadowDarkness: 0.6, enableShadows: false })
    expect(target(DARKNESS)).toBeNull()
  })

  it('goes to the half of a pair that was changed, the main one when both were', () => {
    setInsetMsaa('match')
    expect(target(MSAA)).toBe('[id="setting-scene.quality.msaa-inset"]')
    updateGraphicsSettings({ msaaSamples: 8 })
    expect(target(MSAA)).toBe('[id="setting-scene.quality.msaa"]')
  })

  it('can go to the row, which takes the focus only from a script', () => {
    expect(html(DARKNESS)).toMatch(/^<div[^>]*tabindex="-1"/)
  })
})

describe('the control of a row', () => {
  it('is a labelled switch for a toggle and writes the store', () => {
    expect(html(GROUND)).toMatch(/<label[^>]*for="setting-labels.traffic.showGround"/)
    expect(html(GROUND)).toContain('role="switch"')
    fieldsOf(GROUND)[0].props.onChange?.({ target: { checked: false } })
    expect(useGlobalSettingsStore.getState().display.showGroundTraffic).toBe(false)
  })

  it('is a range input for a slider, showing the scaled value and writing the stored one', () => {
    expect(html(DARKNESS)).toContain('aria-valuetext="50%"')
    fieldsOf(DARKNESS)[0].props.onChange?.({ target: { value: '0.7' } })
    expect(useSettingsStore.getState().graphics.shadowDarkness).toBe(0.7)
  })

  it('is two selects for a pair, each writing its own value with its own type', () => {
    const [main, inset] = fieldsOf(MSAA)
    main.props.onChange?.({ target: { value: '8' } })
    inset.props.onChange?.({ target: { value: 'match' } })
    const { graphics } = useSettingsStore.getState()
    expect(graphics.msaaSamples).toBe(8)
    expect(graphics.insetGraphics.msaa).toBe('match')
    expect(html(MSAA)).toContain(`aria-label="${MSAA.label}, main view"`)
    expect(html(MSAA)).toContain(`aria-label="${MSAA.label}, insets"`)
  })

  it('is a radio group for a segmented choice', () => {
    expect(html(BUILDINGS)).toContain('role="radiogroup"')
    fieldsOf(BUILDINGS)[1].props.onChange?.({})
    expect(useSettingsStore.getState().cesium.buildings3D).toBe('cab')
  })

  it('shows a stored value that is no longer an option', () => {
    useSettingsStore.setState((state) => ({ graphics: { ...state.graphics, msaaSamples: 16 as 8 } }))
    expect(html(MSAA)).toContain('<option value="16" selected="">16</option>')
  })

  it('shows a stored value that is no button as a selected one', () => {
    useSettingsStore.getState().updateGraphicsSettings({ msaaSamples: 8 })
    expect(html(MSAA_BUTTONS).match(/<input[^>]*checked=""[^>]*\/><span>[^<]*/g)).toEqual([
      expect.stringMatching(/<span>8$/),
    ])
    useSettingsStore.getState().updateGraphicsSettings({ msaaSamples: 4 })
    expect(html(MSAA_BUTTONS)).not.toContain('<span>8<')
  })

  it('is a text field with the stored text, whose Save writes the draft', () => {
    expect(html(YAAT)).toContain('value="http://localhost:5130"')

    const onSave = vi.fn()
    const preventDefault = vi.fn()
    const field = { id: 'x', label: 'Server', disabled: false, spec: { kind: 'text' }, onChange: onSave } as const
    const view = (draft: string) =>
      elementsOf(createElement(TextControlView, { ...field, value: 'old', draft, onDraft: vi.fn() }))
    const submit = (draft: string) => view(draft)[0].props.onSubmit?.({ preventDefault })
    submit('old')
    expect(onSave).not.toHaveBeenCalled()
    submit('new')
    expect(onSave).toHaveBeenCalledExactlyOnceWith('new')
    expect(preventDefault).toHaveBeenCalledTimes(2)
  })
})

describe('the Save button of a text field', () => {
  const htmlOf = (disabled: boolean, draft: string) =>
    renderToStaticMarkup(
      createElement(TextControlView, {
        id: 'x',
        label: 'Server',
        disabled,
        spec: { kind: 'text' },
        value: 'old',
        draft,
        onChange: vi.fn(),
        onDraft: vi.fn(),
      }),
    )
  const saveButton = (markup: string) => markup.match(/<button[^>]*>/)?.[0] ?? ''

  it('stays focusable and aria-disabled while there is nothing to save', () => {
    const button = saveButton(htmlOf(false, 'old'))
    expect(button).toContain('aria-disabled="true"')
    expect(button).not.toContain('disabled=""')
  })

  it('is neither disabled nor aria-disabled once the draft changed', () => {
    const button = saveButton(htmlOf(false, 'new'))
    expect(button).not.toContain('aria-disabled')
    expect(button).not.toContain('disabled')
  })

  it('stays focusable and aria-disabled when the row is blocked', () => {
    const button = saveButton(htmlOf(true, 'new'))
    expect(button).toContain('aria-disabled="true"')
    expect(button).not.toContain('disabled=""')
  })

  it.each([
    { name: 'saves nothing while the row is blocked', disabled: true, saves: 0 },
    { name: 'saves the draft while the row is free', disabled: false, saves: 1 },
  ])('$name', ({ disabled, saves }) => {
    const onSave = vi.fn()
    const view = createElement(TextControlView, {
      id: 'x',
      label: 'Server',
      disabled,
      spec: { kind: 'text' },
      value: 'old',
      draft: 'new',
      onChange: onSave,
      onDraft: vi.fn(),
    })
    // A click, Enter and Space on the button, and Enter in the field, all submit the form
    elementsOf(view)[0].props.onSubmit?.({ preventDefault: vi.fn() })
    expect(onSave).toHaveBeenCalledTimes(saves)
  })
})

describe('the row of two inverted axes', () => {
  const stored = () => useSettingsStore.getState().camera.mouseInvert
  const store = (invertX: boolean, invertY: boolean) =>
    useSettingsStore.getState().updateCameraSettings({ mouseInvert: { invertX, invertY } })
  const press = (axis: 'X' | 'Y', checked: boolean) =>
    fieldsOf(MOUSE_AXES)[axis === 'X' ? 0 : 1].props.onChange?.({ target: { checked } })
  const focusTarget = () => resetFocusSelector(MOUSE_AXES, stateOf(MOUSE_AXES))

  it('has two switches a screen reader can tell apart, under a plain label', () => {
    expect(html(MOUSE_AXES).match(/role="switch"/g)).toHaveLength(2)
    expect(html(MOUSE_AXES)).toContain('aria-label="Mouse: invert left-right"')
    expect(html(MOUSE_AXES)).toContain('aria-label="Mouse: invert up-down"')
    expect(html(MOUSE_AXES)).toContain('<span class="drawer-label">Mouse</span>')
  })

  it('writes one flag and keeps the other', () => {
    press('X', true)
    expect(stored()).toEqual({ invertX: true, invertY: false })
    press('Y', true)
    expect(stored()).toEqual({ invertX: true, invertY: true })
    press('X', false)
    expect(stored()).toEqual({ invertX: false, invertY: true })
  })

  it.each([
    [false, false, false],
    [true, false, true],
    [false, true, true],
    [true, true, true],
  ])('with X %s and Y %s is changed: %s', (invertX, invertY, changed) => {
    store(invertX, invertY)
    expect(stateOf(MOUSE_AXES).changed).toBe(changed)
  })

  it('is unchanged once a flag is switched on and off again', () => {
    press('Y', true)
    press('Y', false)
    expect(resetButton(MOUSE_AXES)).toBeUndefined()
  })

  it('resets both flags', () => {
    store(true, true)
    expect(html(MOUSE_AXES)).toContain('aria-label="Reset Mouse to Off"')
    pressReset(MOUSE_AXES)
    expect(stored()).toEqual({ invertX: false, invertY: false })
  })

  it('counts a missing stored value as the default', () => {
    useSettingsStore.setState((state) => ({ camera: { ...state.camera, mouseInvert: undefined as never } }))
    expect(resetButton(MOUSE_AXES)).toBeUndefined()
    expect(html(MOUSE_AXES)).not.toContain('checked=""')
    press('Y', true)
    expect(stored()).toEqual({ invertX: false, invertY: true })
  })

  it('takes the focus after a reset on the switch that was changed, X when both were', () => {
    store(false, true)
    expect(focusTarget()).toBe('[id="setting-camera.invert.mouse-invertY"]')
    store(true, true)
    expect(focusTarget()).toBe('[id="setting-camera.invert.mouse-invertX"]')
  })
})

describe('a row whose setting depends on another', () => {
  it('stays, disabled and saying why, until the other setting allows it', () => {
    useSettingsStore.getState().updateGraphicsSettings({ enableShadows: false })
    expect(html(DARKNESS)).toContain(`Needs ${settingById('scene.shadows.show').label}`)
    expect(html(DARKNESS)).toMatch(/<input[^>]*disabled=""/)

    useSettingsStore.getState().updateGraphicsSettings({ enableShadows: true })
    expect(html(DARKNESS)).not.toContain(`Needs ${settingById('scene.shadows.show').label}`)
    expect(html(DARKNESS)).not.toMatch(/<input[^>]*disabled=""/)
  })
})

describe('a row whose reason depends on the settings', () => {
  const FOG_INTENSITY = settingById('weather.fog.intensity')
  const EFFECTS = `Needs ${settingById('weather.report.enableWeatherEffects').label}`
  const VISIBLE_FOG = `Needs ${settingById('weather.fog.visibleFog').label}`

  it('shows the outer condition that fails, and the inner one once the outer holds', () => {
    useSettingsStore.getState().updateWeatherSettings({ showWeatherEffects: false, showFog: false })
    expect(html(FOG_INTENSITY)).toContain(EFFECTS)
    expect(html(FOG_INTENSITY)).not.toContain(VISIBLE_FOG)

    useSettingsStore.getState().updateWeatherSettings({ showWeatherEffects: true })
    expect(html(FOG_INTENSITY)).toContain(VISIBLE_FOG)
    expect(html(FOG_INTENSITY)).not.toContain(EFFECTS)

    useSettingsStore.getState().updateWeatherSettings({ showFog: true })
    expect(html(FOG_INTENSITY)).not.toContain(VISIBLE_FOG)
    expect(html(FOG_INTENSITY)).not.toMatch(/<input[^>]*disabled=""/)
  })
})

describe('a changed row in a remote browser and on the desktop', () => {
  const HOST = 'Set on the host PC'
  const NEEDS = 'Needs another setting'
  const dependsOn: SettingDef['dependsOn'] = { met: ({ device }) => device.graphics.enableShadows, reason: NEEDS }
  const sharedToggle = (needs?: SettingDef['dependsOn']) =>
    sharedSetting({
      id: 'test.shared',
      label: 'Shared',
      fileKeys: 'machine',
      dependsOn: needs,
      get: (settings) => settings.display.showAirborneTraffic,
      set: (store, showAirborneTraffic) => store.updateDisplay({ showAirborneTraffic }),
      control: { kind: 'toggle' },
    })
  const deviceToggle = (needs?: SettingDef['dependsOn']) =>
    deviceSetting({
      id: 'test.device',
      label: 'Device',
      fileKeys: 'machine',
      dependsOn: needs,
      get: (settings) => settings.ui.showAircraftPanel,
      set: (store, showAircraftPanel) => store.updateUISettings({ showAircraftPanel }),
      control: { kind: 'toggle' },
    })

  afterEach(() => {
    vi.mocked(isRemoteMode).mockReturnValue(false)
  })

  it.each([
    { name: 'shared, remote', def: sharedToggle(), remote: true, met: true, reason: HOST },
    { name: 'shared, remote, dependency met', def: sharedToggle(dependsOn), remote: true, met: true, reason: HOST },
    { name: 'shared, remote, dependency unmet', def: sharedToggle(dependsOn), remote: true, met: false, reason: HOST },
    { name: 'shared, desktop', def: sharedToggle(), remote: false, met: true, reason: null },
    { name: 'shared, desktop, dependency met', def: sharedToggle(dependsOn), remote: false, met: true, reason: null },
    {
      name: 'shared, desktop, dependency unmet',
      def: sharedToggle(dependsOn),
      remote: false,
      met: false,
      reason: NEEDS,
    },
    { name: 'device, remote', def: deviceToggle(), remote: true, met: true, reason: null },
    { name: 'device, remote, dependency met', def: deviceToggle(dependsOn), remote: true, met: true, reason: null },
    { name: 'device, remote, dependency unmet', def: deviceToggle(dependsOn), remote: true, met: false, reason: NEEDS },
    {
      name: 'device, desktop, dependency unmet',
      def: deviceToggle(dependsOn),
      remote: false,
      met: false,
      reason: NEEDS,
    },
  ])('$name: is disabled for the right reason, or not at all', async ({ def, remote, met, reason }) => {
    vi.mocked(isRemoteMode).mockReturnValue(remote)
    useSettingsStore.getState().updateGraphicsSettings({ enableShadows: met })
    await settingParts(def)[0].write(false)

    const markup = renderToStaticMarkup(createElement(SettingRow, { def, showScope: true, query: '' }))
    const shownReasons = [HOST, NEEDS].filter((text) => markup.includes(text))
    expect(shownReasons).toEqual(reason === null ? [] : [reason])
    expect(/<input[^>]*disabled=""/.test(markup)).toBe(reason !== null)
    expect(markup).toContain('class="drawer-reset"')
    expect(/<button[^>]*aria-disabled="true"/.test(markup)).toBe(reason === HOST)
    expect(markup).not.toMatch(/<button[^>]*disabled=""/)
  })

  it.each([
    { name: 'resets nothing while the row is read-only', remote: true, after: false },
    { name: 'resets the value while the row is free', remote: false, after: true },
  ])('$name', async ({ remote, after }) => {
    const def = sharedToggle()
    await settingParts(def)[0].write(false)
    const state = shownRowState(def, stateOf(def), remote)
    const row = createElement(SettingRowView, {
      def,
      state,
      waiting: false,
      showScope: false,
      hostNoteId: null,
      query: '',
      rowRef: null,
    })
    elementsOf(row)
      .find((element) => element.props.className === 'drawer-reset')
      ?.props.onClick?.({})
    expect(useGlobalSettingsStore.getState().display.showAirborneTraffic).toBe(after)
  })
})

describe('the YAAT Local address', () => {
  it('works only with VATSIM as the traffic source, a shared setting', () => {
    const reason = String(YAAT.dependsOn?.reason)
    expect(html(YAAT)).not.toContain(reason)
    useGlobalSettingsStore.setState((state) => ({ realtraffic: { ...state.realtraffic, dataSource: 'realtraffic' } }))
    expect(html(YAAT)).toContain(reason)
    expect(html(YAAT)).toMatch(/<input[^>]*disabled=""/)
  })
})

describe('a secret row', () => {
  const SECRET = deviceSetting({
    id: 'test.secret',
    label: 'Secret',
    fileKeys: 'machine',
    get: (settings) => settings.vnas.yaatLocalUrl,
    set: (store, yaatLocalUrl) => store.updateVnasSettings({ yaatLocalUrl }),
    control: { kind: 'text', secret: true },
  })

  it('never counts as changed, offers no reset and is left alone by one', () => {
    useSettingsStore.getState().updateVnasSettings({ yaatLocalUrl: 'made-up' })
    expect(stateOf(SECRET).changed).toBe(false)
    expect(resetButton(SECRET)).toBeUndefined()
    resetSetting(SECRET)
    expect(useSettingsStore.getState().vnas.yaatLocalUrl).toBe('made-up')
  })

  it('shows dots and a button that shows the text', () => {
    expect(html(SECRET)).toMatch(/<input[^>]*type="password"/)
    expect(html(SECRET)).toContain('aria-label="Show Secret"')
    expect(html(YAAT)).not.toContain('aria-label="Show')
  })
})

describe('the tags of a row', () => {
  const tagged = (def: SettingDef, showScope: boolean) =>
    renderToStaticMarkup(createElement(SettingRow, { def, showScope, query: '' }))
  const BACKEND = settingById('scene.quality.backend')
  const FXAA = settingById('scene.quality.fxaa')

  it('say whose setting it is where the section title does not, to a screen reader too', () => {
    expect(tagged(DARKNESS, true)).toContain('This device')
    expect(tagged(GROUND, true)).toContain('All devices')
    expect(tagged(GROUND, false)).not.toContain('All devices')
    const id = 'setting-labels.traffic.showGround-scope'
    expect(tagged(GROUND, true)).toContain(`id="${id}"`)
    expect(tagged(GROUND, true)).toMatch(new RegExp(`<input[^>]*aria-describedby="[^"]*${id}`))
  })

  it('name an advanced setting and one that needs a restart, and no other', () => {
    expect(html(FXAA)).toContain('drawer-tag-expert')
    expect(html(BACKEND)).toContain('Needs restart')
    expect(html(DARKNESS)).not.toContain('drawer-tag')
  })
})

describe('the draft of a text field', () => {
  const typed = { text: 'typed', of: 'stored' }

  it('is kept while the stored value stays', () => {
    expect(draftFor(typed, 'stored')).toBe(typed)
  })

  it('gives way to a value changed elsewhere', () => {
    expect(draftFor(typed, 'other')).toEqual({ text: 'other', of: 'other' })
  })
})

describe('a failed save', () => {
  const rejected = () => Promise.reject(new Error('disk full'))
  const TOGGLE = deviceSetting({
    id: 'test.hdr',
    label: 'HDR',
    fileKeys: 'machine',
    get: (settings) => settings.graphics.enableHdr,
    set: (store, enableHdr) => {
      store.updateGraphicsSettings({ enableHdr })
      return rejected()
    },
    control: { kind: 'toggle' },
  })
  const PAIR = deviceSetting({
    id: 'test.pair',
    label: 'Buildings',
    fileKeys: 'machine',
    get: (settings) => settings.cesium.buildings3D === 'all',
    set: (store, areAllShown) => {
      store.updateCesiumSettings({ buildings3D: areAllShown ? 'all' : 'off' })
      return rejected()
    },
    control: { kind: 'toggle' },
    pair: deviceInsetValue({
      get: (settings) => settings.graphics.insetGraphics.buildings,
      set: (store, buildings) => {
        store.updateGraphicsSettings({ insetGraphics: { ...store.graphics.insetGraphics, buildings } })
        return rejected()
      },
      control: { kind: 'toggle' },
    }),
  })

  it.each([
    ['a row', TOGGLE, 0],
    ['the main half of a pair', PAIR, 0],
    ['the inset half of a pair', PAIR, 1],
  ] as const)('is logged and shown for %s', async (_name, def, field) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    fieldsOf(def)[field].props.onChange?.({ target: { checked: true } })
    await vi.waitFor(() =>
      expect(useUIFeedbackStore.getState().feedback).toEqual({ message: `Could not save ${def.label}`, type: 'error' }),
    )
    expect(error).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(def.id), expect.any(Error))
  })

  it('leaves the new value in the store', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await settingParts(TOGGLE)[0].write(true)
    expect(useSettingsStore.getState().graphics.enableHdr).toBe(true)
  })
})

describe('a failed save that a later write replaced', () => {
  const SLIDER = { kind: 'slider', min: 0, max: 1000, step: 1 } as const
  let pending: { resolve: () => void; reject: (error: Error) => void }[] = []

  const nextWrite = (): Promise<void> => {
    let resolve!: () => void
    let reject!: (error: Error) => void
    const promise = new Promise<void>((res, rej) => {
      resolve = res
      reject = rej
    })
    pending.push({ resolve, reject })
    return promise
  }

  const SLOW = deviceSetting({
    id: 'test.slow',
    label: 'Slow',
    fileKeys: 'machine',
    get: (settings) => settings.ui.aircraftPanelWidth,
    set: (store, aircraftPanelWidth) => {
      store.updateUISettings({ aircraftPanelWidth })
      return nextWrite()
    },
    control: SLIDER,
    pair: deviceInsetValue({
      get: (settings) => settings.ui.aircraftPanelHeight,
      set: (store, aircraftPanelHeight) => {
        store.updateUISettings({ aircraftPanelHeight })
        return nextWrite()
      },
      control: SLIDER,
    }),
  })

  const halves = [
    ['main', 0],
    ['inset', 1],
  ] as const

  beforeEach(() => {
    pending = []
  })

  it.each(halves)('says nothing when a later write to the %s half succeeds', async (_half, index) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const part = settingParts(SLOW)[index]
    const early = part.write(31)
    const late = part.write(32)
    pending[0].reject(new Error('disk full'))
    await early
    pending[1].resolve()
    await late
    expect(error).toHaveBeenCalledOnce()
    expect(useUIFeedbackStore.getState().feedback).toBeNull()
  })

  it.each(halves)('is shown when the %s half fails and still holds the value', async (_half, index) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const part = settingParts(SLOW)[index]
    const write = part.write(31)
    pending[0].reject(new Error('disk full'))
    await write
    expect(error).toHaveBeenCalledOnce()
    expect(useUIFeedbackStore.getState().feedback).toEqual({ message: 'Could not save Slow', type: 'error' })
  })

  it.each(halves)('is shown once when the last of two writes to the %s half fails', async (_half, index) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const show = vi.spyOn(useUIFeedbackStore.getState(), 'showFeedback')
    const part = settingParts(SLOW)[index]
    const first = part.write(31)
    const second = part.write(32)
    pending[1].reject(new Error('disk full'))
    await second
    pending[0].reject(new Error('disk full'))
    await first
    expect(error).toHaveBeenCalledTimes(2)
    expect(show).toHaveBeenCalledExactlyOnceWith('Could not save Slow', 'error')
  })
})

describe('the connected row', () => {
  const connected = (def: SettingDef) =>
    renderToStaticMarkup(createElement(SettingRow, { def, showScope: false, query: '' }))

  it('compares with the chosen quality level', () => {
    useSettingsStore.getState().applyQualityLevel('medium')
    expect(connected(MSAA)).not.toContain('drawer-reset')
    useSettingsStore.getState().updateGraphicsSettings({ msaaSamples: 4 })
    expect(connected(MSAA)).toContain(`aria-label="Reset ${MSAA.label} to 2x, insets 2x"`)
  })

  it.each(SETTINGS.map((def) => [def.id, def] as const))(
    'selects the same values of %s after an unrelated change',
    (_id, def) => {
      const read = rowValuesReader(def)
      const before = read()
      useSettingsStore.getState().updateUISettings({ aircraftPanelWidth: 333 })
      void useGlobalSettingsStore.getState().updateDisabledMods(['x'])
      expect(read()).toBe(before)
    },
  )

  it('selects new values when its own, its dependency or its reference changes', () => {
    const { applyQualityLevel, updateGraphicsSettings } = useSettingsStore.getState()
    const darkness = rowValuesReader(DARKNESS)
    const msaa = rowValuesReader(MSAA)
    const seen = [darkness()]
    updateGraphicsSettings({ shadowDarkness: 0.6 })
    seen.push(darkness())
    updateGraphicsSettings({ enableShadows: false })
    seen.push(darkness())
    expect(new Set(seen).size).toBe(3)

    applyQualityLevel('medium')
    expect(msaa()).toMatchObject({ main: 2, mainReference: 2 })
  })

  it('compares with settings built once per level', () => {
    expect(referenceSettings('low')).toBe(referenceSettings('low'))
  })
})

describe('settingParts', () => {
  it('gives a pair two parts and any other setting one', () => {
    expect(settingParts(MSAA)).toHaveLength(2)
    expect(settingParts(DARKNESS)).toHaveLength(1)
  })
})
