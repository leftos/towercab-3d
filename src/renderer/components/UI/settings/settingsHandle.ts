/**
 * Dev-only agent handle over the settings registry, exposed as `window.__tc3d.settings`.
 *
 * Reads and writes settings through `settingAccess`, so an agent sees the same values,
 * changed state and blocked reasons as a row of the settings drawer.
 */

import type {
  ChoiceSpec,
  ControlSpec,
  SettingDef,
  SettingValue,
  SliderSpec,
} from '@/components/UI/settings/registry/types'
import {
  resetSetting,
  rowValuesReader,
  type SettingRowValues,
  settingParts,
} from '@/components/UI/settings/settingAccess'
import { isInsetContext } from '@/hooks/useInsetStoreSync'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import type { AxisInvertSettings, SettingEntry, SettingsHandle, SettingView } from '@/types'
import { isRemoteMode } from '@/utils/remoteMode'

/** A registry entry with its reader, as one handle keeps them */
interface SettingReader {
  def: SettingDef
  read: () => SettingRowValues
}

/** Whether the setting is a token or key, whose values are never reported */
function isSecret(def: SettingDef): boolean {
  return def.control.kind === 'text' && def.control.secret === true
}

function toggleValue(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined
}

/** Whether the slider takes whole numbers only: both its min and its step are whole */
function isWholeSlider(control: SliderSpec): boolean {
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

/** The value the control takes, or undefined when it refuses it */
function valueFor(control: ControlSpec, value: unknown): SettingValue | undefined {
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

/** What the control allows, in words, never naming the refused value */
function allowedText(def: SettingDef, control: ControlSpec): string {
  switch (control.kind) {
    case 'toggle':
      return `${def.id} takes true or false`
    case 'slider': {
      const name = isWholeSlider(control) ? 'whole number' : 'number'
      return `${def.id} takes a ${name} from ${control.min} to ${control.max}`
    }
    case 'select':
    case 'segmented':
      return `${def.id} takes one of ${control.options.map((option) => JSON.stringify(option.value)).join(', ')}`
    case 'text':
      return `${def.id} takes a string`
    case 'axes':
      return `${def.id} takes an object with invertX and invertY booleans`
  }
}

/** Checks the value against the control; throws the control's wording when it does not fit */
function checkedValue(def: SettingDef, control: ControlSpec, value: unknown): SettingValue {
  const checked = valueFor(control, value)
  if (checked === undefined) throw new Error(allowedText(def, control))
  return checked
}

/** Throws when the current frame may not read settings */
function assertReadable(): void {
  if (isInsetContext()) throw new Error('Settings are read and changed in the main window')
}

/** Throws when the current page may not write this setting */
function assertRemoteWritable(def: SettingDef): void {
  if (!isRemoteMode()) return
  if (def.tauriOnly) throw new Error(`${def.id} works only in the desktop app`)
  if (def.scope === 'shared') throw new Error(`${def.id} is set on the host PC`)
}

/** Throws when a shared setting would be written before the shared settings have loaded */
function assertSharedLoaded(def: SettingDef): void {
  if (def.scope !== 'shared' || useGlobalSettingsStore.getState().initialized) return
  throw new Error(`${def.id} could not be saved: the shared settings are not loaded`)
}

/** The view a set names; anything but undefined, main or inset is refused */
function viewFor(def: SettingDef, view: unknown): SettingView {
  if (view === undefined || view === 'main') return 'main'
  if (view === 'inset') return 'inset'
  throw new Error(`${def.id} takes the view "main" or "inset"`)
}

/** One setting as the handle reports it, secrets masked */
function entryOf(def: SettingDef, values: SettingRowValues): SettingEntry {
  const secret = isSecret(def)
  return {
    id: def.id,
    label: def.label,
    scope: def.scope,
    kind: def.control.kind,
    value: secret ? null : values.main,
    insetValue: secret ? null : values.inset,
    changed: values.changed,
    blockedReason: values.blockedReason,
    secret,
  }
}

/**
 * Builds the agent handle over some registry settings.
 *
 * @param defs - The settings to expose, in the order `list` reports them
 * @returns The handle over them
 */
export function createSettingsHandle(defs: readonly SettingDef[]): SettingsHandle {
  const readers: SettingReader[] = defs.map((def) => ({ def, read: rowValuesReader(def) }))
  const byId = new Map(readers.map((reader) => [reader.def.id, reader]))

  function readerOf(id: string): SettingReader {
    const reader = byId.get(id)
    if (!reader) throw new Error(`No setting "${id}". settings.list() names them all.`)
    return reader
  }

  return {
    list: () => {
      assertReadable()
      return readers.map((reader) => entryOf(reader.def, reader.read()))
    },
    get: (id) => {
      const reader = readerOf(id)
      assertReadable()
      return entryOf(reader.def, reader.read())
    },
    set: async (id: string, value: unknown, view?: SettingView) => {
      const reader = readerOf(id)
      const { def } = reader
      assertReadable()
      assertRemoteWritable(def)
      assertSharedLoaded(def)
      const selected = viewFor(def, view)
      const parts = settingParts(def)
      const part = selected === 'inset' ? parts[1] : parts[0]
      if (!part) throw new Error(`${def.id} has no inset value`)
      const saved = await part.write(checkedValue(def, part.control, value))
      if (!saved) throw new Error(`${def.id} could not be saved`)
      return entryOf(def, reader.read())
    },
    reset: async (id: string) => {
      const reader = readerOf(id)
      const { def } = reader
      assertReadable()
      assertRemoteWritable(def)
      assertSharedLoaded(def)
      if (isSecret(def)) throw new Error(`${def.id} is a secret and has no default to reset to`)
      const saved = await resetSetting(def)
      if (!saved) throw new Error(`${def.id} could not be saved`)
      return entryOf(def, reader.read())
    },
  }
}
