/**
 * Reads and writes a registry entry over the store its scope names, and compares it
 * with the value it has when the user has not changed it.
 */

import { shallow } from 'zustand/shallow'
import type {
  AllSettings,
  ChoiceSpec,
  ControlSpec,
  SettingDef,
  SettingValue,
  SliderSpec,
} from '@/components/UI/settings/registry/types'
import { formatSettingValue } from '@/components/UI/settings/settingFormat'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { settingsAtLevel, useSettingsStore } from '@/stores/settingsStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import type { QualityLevel } from '@/types'
import { type AxisInvertSettings, DEFAULT_GLOBAL_SETTINGS } from '@/types/settings'

/** One value of a setting: a Main/Insets pair has two, any other setting one */
export interface SettingPart {
  control: ControlSpec
  read(settings: AllSettings): SettingValue
  /** Settles once the value is saved, or its failure reported; true when saved; it never rejects */
  write(value: SettingValue): Promise<boolean>
}

/** What a row takes from the stores: plain values, so that a row renders only when one of them changes */
export interface SettingRowValues {
  main: SettingValue
  mainReference: SettingValue
  /** The inset views' half of a pair; null for any other setting */
  inset: SettingValue | null
  insetReference: SettingValue | null
  /** Why the setting does nothing at the moment; null when it works */
  blockedReason: string | null
  /** Whether the value differs from the one an unchanged row shows */
  changed: boolean
}

/** What a row shows of one part */
export interface SettingPartState {
  control: ControlSpec
  value: SettingValue
  /** The value the part has when the user has not changed it */
  reference: SettingValue
  onChange(value: SettingValue): void
}

/** What a row shows of a setting */
export interface SettingRowState {
  main: SettingPartState
  /** The inset views' half of a pair */
  inset: SettingPartState | null
  changed: boolean
  /** The value a reset writes, in words */
  resetTo: string
  /** Why the setting does nothing at the moment; null when it works */
  blockedReason: string | null
  onReset(): void
}

function toggleValue(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined
}

/** Whether the slider takes whole numbers only: both its min and its step are whole */
export function isWholeSlider(control: SliderSpec): boolean {
  return Number.isInteger(control.min) && Number.isInteger(control.step)
}

function sliderValue(control: SliderSpec, value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  if (value < control.min || value > control.max) return undefined
  if (isWholeSlider(control) && !Number.isInteger(value)) return undefined
  return value
}

function optionValue(control: ChoiceSpec<SettingValue>, value: unknown): SettingValue | undefined {
  return control.options.find((option) => option.value === value)?.value
}

function textValue(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function axesValue(value: unknown): AxisInvertSettings | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const keys = Object.keys(value)
  if (keys.length !== 2 || !keys.includes('invertX') || !keys.includes('invertY')) return undefined
  const axes = value as Record<string, unknown>
  if (typeof axes.invertX !== 'boolean' || typeof axes.invertY !== 'boolean') return undefined
  return { invertX: axes.invertX, invertY: axes.invertY }
}

/**
 * Checks a value from outside the app, such as a settings file, against a control.
 *
 * @param control - The control that sets the value
 * @param value - The value to check
 * @returns The value the control takes, or undefined when it refuses it
 */
export function valueFor(control: ControlSpec, value: unknown): SettingValue | undefined {
  switch (control.kind) {
    case 'toggle':
      return toggleValue(value)
    case 'slider':
      return sliderValue(control, value)
    case 'select':
    case 'segmented':
      return optionValue(control, value)
    case 'text':
      return textValue(value)
    case 'axes':
      return axesValue(value)
  }
}

/** Whether two values of one setting are the same; the two flags of an axes value are compared one by one */
export function sameValue(a: SettingValue, b: SettingValue): boolean {
  if (typeof a !== 'object' || typeof b !== 'object') return Object.is(a, b)
  return a.invertX === b.invertX && a.invertY === b.invertY
}

/**
 * Runs a write; a failure is always logged, and the user is told only when the part still holds
 * the value this write set, so a failure a later write replaced stays quiet.
 *
 * @returns Whether the value was saved
 */
async function save(def: SettingDef, write: () => void | Promise<void>, stillHolds: () => boolean): Promise<boolean> {
  try {
    await write()
    return true
  } catch (error) {
    if (isSecret(def)) console.error(`[Settings] Could not save secret ${def.id}`)
    else console.error(`[Settings] Could not save ${def.id}:`, error)
    if (stillHolds()) useUIFeedbackStore.getState().showFeedback(`Could not save ${def.label}`, 'error')
    return false
  }
}

/**
 * The parts of a setting, main view first.
 *
 * @param def - The registry entry
 * @returns One part, or two for a Main/Insets pair
 */
export function settingParts(def: SettingDef): readonly SettingPart[] {
  if (def.scope === 'device') {
    return (def.pair ? [def, def.pair] : [def]).map((binding) => {
      const read = (settings: AllSettings) => binding.get(settings.device)
      const write = (value: SettingValue) =>
        save(
          def,
          () => binding.set(useSettingsStore.getState(), value),
          () => sameValue(read(currentSettings()), value),
        )
      return { control: binding.control, read, write }
    })
  }
  const read = (settings: AllSettings) => def.get(settings.shared)
  const write = (value: SettingValue) =>
    save(
      def,
      () => def.set(useGlobalSettingsStore.getState(), value),
      () => sameValue(read(currentSettings()), value),
    )
  return [{ control: def.control, read, write }]
}

export function currentSettings(): AllSettings {
  return { device: useSettingsStore.getState(), shared: useGlobalSettingsStore.getState() }
}

/** Calls back on every change of either store */
export function subscribeToSettings(onChange: () => void): () => void {
  const unsubscribeDevice = useSettingsStore.subscribe(onChange)
  const unsubscribeShared = useGlobalSettingsStore.subscribe(onChange)
  return () => {
    unsubscribeDevice()
    unsubscribeShared()
  }
}

const referenceByLevel = new Map<QualityLevel, AllSettings>()

/**
 * The settings an unchanged row shows: the chosen quality level's values where the
 * level sets one, the defaults elsewhere. They are built once per level.
 *
 * @param level - The chosen quality level
 * @returns The values to compare with and to reset to
 */
export function referenceSettings(level: QualityLevel): AllSettings {
  const built = referenceByLevel.get(level)
  if (built) return built
  const reference = { device: settingsAtLevel(level), shared: DEFAULT_GLOBAL_SETTINGS }
  referenceByLevel.set(level, reference)
  return reference
}

/** Whether the setting is a token or key, whose default is no value at all */
export function isSecret({ control }: SettingDef): boolean {
  return control.kind === 'text' && control.secret === true
}

/** Whether the user changed the setting; a secret never counts, since the reset this offers would erase it */
export function isChanged(def: SettingDef, settings: AllSettings, reference: AllSettings): boolean {
  if (isSecret(def)) return false
  return settingParts(def).some((part) => !sameValue(part.read(settings), part.read(reference)))
}

/**
 * Makes the function that finds the changed settings among some.
 *
 * @param defs - The registry entries to look at
 * @returns A reader that gives the same array back until one of them changes or is put back
 */
export function changedIdsReader(defs: readonly SettingDef[]): () => readonly string[] {
  let last: readonly string[] = []
  return () => {
    const settings = currentSettings()
    const reference = referenceSettings(useSettingsStore.getState().chosenQualityLevel)
    const next = defs.filter((def) => isChanged(def, settings, reference)).map((def) => def.id)
    if (!shallow(last, next)) last = next
    return last
  }
}

/**
 * Writes the setting's value at the chosen quality level, or its default when no level sets it; a secret is left alone.
 *
 * @returns Whether every write was saved
 */
export async function resetSetting(def: SettingDef): Promise<boolean> {
  if (isSecret(def)) return true
  const reference = referenceSettings(useSettingsStore.getState().chosenQualityLevel)
  const writes = settingParts(def).map((part) => part.write(part.read(reference)))
  const saved = await Promise.all(writes)
  return saved.every(Boolean)
}

/** Why a row is blocked: the registry's fixed text, or the text its function picks for the settings */
function blockedReasonOf(def: SettingDef, settings: AllSettings): string | null {
  const { dependsOn } = def
  if (!dependsOn || dependsOn.met(settings)) return null
  return typeof dependsOn.reason === 'function' ? dependsOn.reason(settings) : dependsOn.reason
}

/**
 * Makes the function that selects a row's values from the stores.
 *
 * @param def - The registry entry
 * @returns A reader that gives the same object back until one of the row's values changes
 */
export function rowValuesReader(def: SettingDef): () => SettingRowValues {
  const [main, inset] = settingParts(def)
  let last: SettingRowValues | null = null
  return () => {
    const settings = currentSettings()
    const reference = referenceSettings(useSettingsStore.getState().chosenQualityLevel)
    const next = {
      main: main.read(settings),
      mainReference: main.read(reference),
      inset: inset ? inset.read(settings) : null,
      insetReference: inset ? inset.read(reference) : null,
      blockedReason: blockedReasonOf(def, settings),
      changed: isChanged(def, settings, reference),
    }
    if (last === null || !shallow(last, next)) last = next
    return last
  }
}

function partState(part: SettingPart, value: SettingValue, reference: SettingValue): SettingPartState {
  return { control: part.control, value, reference, onChange: part.write }
}

/**
 * Everything a setting's row shows and does.
 *
 * @param def - The registry entry
 * @param values - The row's values, from `rowValuesReader`
 * @returns The row's state
 */
export function settingRowState(def: SettingDef, values: SettingRowValues): SettingRowState {
  const parts = settingParts(def)
  const main = partState(parts[0], values.main, values.mainReference)
  const inset =
    values.inset === null || values.insetReference === null
      ? null
      : partState(parts[1], values.inset, values.insetReference)
  const mainText = formatSettingValue(main.control, main.reference)
  return {
    main,
    inset,
    changed: values.changed,
    resetTo: inset ? `${mainText}, insets ${formatSettingValue(inset.control, inset.reference)}` : mainText,
    blockedReason: values.blockedReason,
    onReset: () => resetSetting(def),
  }
}

/** The id of a row's field, and the name of its radio buttons */
export function settingFieldId(def: SettingDef, half: 'main' | 'inset'): string {
  return half === 'main' ? `setting-${def.id}` : `setting-${def.id}-inset`
}

/** The id of one switch of an axes control, from the id of its row's field */
export function axisFieldId(fieldId: string, flag: keyof AxisInvertSettings): string {
  return `${fieldId}-${flag}`
}

/** The selector of a part's control, of an axes control the switch that was changed, or null when nothing takes the focus */
function controlSelector({ control, value, reference }: SettingPartState, id: string): string | null {
  switch (control.kind) {
    case 'toggle':
    case 'slider':
    case 'select':
    case 'text':
      return `[id="${id}"]`
    case 'axes': {
      const xChanged = (value as AxisInvertSettings).invertX !== (reference as AxisInvertSettings).invertX
      return `[id="${axisFieldId(id, xChanged ? 'invertX' : 'invertY')}"]`
    }
    case 'segmented':
      return control.options.some((option) => option.value === reference) ? `[name="${id}"]:checked` : null
  }
}

/**
 * Where the focus goes once a reset is drawn, since the reset button is then gone.
 *
 * @param def - The registry entry
 * @param state - The row's state before the reset
 * @returns The selector of the changed control within the row (of a pair, the main one when both
 *   were changed), or null for the row itself, when no control can take the focus
 */
export function resetFocusSelector(def: SettingDef, state: SettingRowState): string | null {
  const { main, inset, blockedReason } = state
  if (blockedReason !== null) return null
  const onlyInset = inset !== null && sameValue(main.value, main.reference)
  return controlSelector(onlyInset ? inset : main, settingFieldId(def, onlyInset ? 'inset' : 'main'))
}
