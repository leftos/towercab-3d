import type {
  DeviceSetting,
  DeviceSettings,
  DeviceStore,
  SettingBinding,
  SettingInfo,
  SettingValue,
  SharedSetting,
  SharedStore,
  TypedBinding,
} from '@/components/UI/settings/registry/types'
import type { GlobalSettings } from '@/types'

/**
 * What a definition's value counts as until the compiler has read the type of its `get`: it looks at a
 * setter passed by name first, and would refuse one that takes only numbers if every value were possible.
 */
// biome-ignore lint/suspicious/noExplicitAny: a value that fits every setter and control; `get` always replaces it
type NotInferredYet = any

/** Whether `V` is `any`, which no other type satisfies: a `set` written before `get` leaves `V` at its default */
type IsAny<V> = 0 extends 1 & V ? true : false

/** What a helper gives back when `V` stayed `any`: no registry entry and no pair half, and its words say why */
type Unchecked = 'write get before set'

/** The entry a helper builds, or why it is refused when no `get` gave the value a type */
type Checked<V extends SettingValue, Entry> = IsAny<V> extends true ? Unchecked : Entry

/** Drops the value's type from a binding the compiler has checked, so that settings of every type fit in one list */
function withoutValueType<Settings, Store, V extends SettingValue>(
  binding: TypedBinding<Settings, Store, V>,
): SettingBinding<Settings, Store> {
  const { get, set, control } = binding
  return { get, set, control } as unknown as SettingBinding<Settings, Store>
}

/**
 * A setting of this device, kept in `settingsStore`.
 *
 * @param definition - The setting; its control and its setter are checked against the type `get` returns
 * @returns The registry entry, or `'write get before set'` when a setter written first kept `V` at `any`
 */
export function deviceSetting<V extends SettingValue = NotInferredYet>(
  definition: SettingInfo & TypedBinding<DeviceSettings, DeviceStore, V> & Pick<DeviceSetting, 'fileKeys' | 'pair'>,
): Checked<V, DeviceSetting> {
  const setting = { ...definition, ...withoutValueType(definition), scope: 'device' as const }
  return setting as unknown as Checked<V, DeviceSetting>
}

/**
 * The inset views' half of a device setting's Main/Insets pair.
 *
 * @param binding - The value; its control and its setter are checked against the type `get` returns
 * @returns The `pair` of a registry entry, or `'write get before set'` when a setter written first kept `V` at `any`
 */
export function deviceInsetValue<V extends SettingValue = NotInferredYet>(
  binding: TypedBinding<DeviceSettings, DeviceStore, V>,
): Checked<V, SettingBinding<DeviceSettings, DeviceStore>> {
  return withoutValueType(binding) as unknown as Checked<V, SettingBinding<DeviceSettings, DeviceStore>>
}

/**
 * A setting shared by every device, kept in `globalSettingsStore`.
 *
 * @param definition - The setting; its control and its setter are checked against the type `get` returns
 * @returns The registry entry, or `'write get before set'` when a setter written first kept `V` at `any`
 */
export function sharedSetting<V extends SettingValue = NotInferredYet>(
  definition: SettingInfo & TypedBinding<GlobalSettings, SharedStore, V> & Pick<SharedSetting, 'fileKeys'>,
): Checked<V, SharedSetting> {
  const setting = { ...definition, ...withoutValueType(definition), scope: 'shared' as const }
  return setting as unknown as Checked<V, SharedSetting>
}
