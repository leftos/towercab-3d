import type { ComponentType } from 'react'
import type { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import type { useSettingsStore } from '@/stores/settingsStore'
import type { GlobalSettings } from '@/types'
import type { AircraftSettings, AxisInvertSettings, CesiumSettings, DEFAULT_SETTINGS } from '@/types/settings'

export type SettingValue = string | number | boolean | AxisInvertSettings

/** The display fields of `settingsStore` that every reader takes from `globalSettingsStore` instead */
type SharedDisplayField =
  | 'autoAvoidOverlaps'
  | 'datablockMode'
  | 'defaultDatablockDirection'
  | 'labelVisibilityDistance'
  | 'leaderDistance'
  | 'showAirborneTraffic'
  | 'showGroundTraffic'

/**
 * The values of `settingsStore`, this device's own. What the store keeps only for old
 * installs and exports, and nothing reads, is left out, so no row can be made for it.
 */
export type DeviceSettings = Omit<typeof DEFAULT_SETTINGS, 'aircraft' | 'cesium' | 'fsltl' | 'realtraffic'> & {
  aircraft: Omit<AircraftSettings, SharedDisplayField>
  cesium: Omit<CesiumSettings, 'cesiumIonToken'>
}

/** The values of both stores */
export interface AllSettings {
  device: DeviceSettings
  shared: GlobalSettings
}

export type DeviceStore = ReturnType<typeof useSettingsStore.getState>
export type SharedStore = ReturnType<typeof useGlobalSettingsStore.getState>

export interface ToggleSpec {
  kind: 'toggle'
}

/** `min`, `max` and `step` are in the stored unit; `scale` and `unit` change only what is shown */
export interface SliderSpec {
  kind: 'slider'
  min: number
  max: number
  step: number
  /** What the stored value is multiplied by to show it: 100 for a fraction shown in percent */
  scale?: number
  /** Written right after the number, so a unit set apart starts with its space: `' nm'` */
  unit?: string
  /** Writes the stored value in full, in place of `scale` and `unit`: `13:30` for 13.5 hours */
  format?: (value: number) => string
}

export interface SettingOption<V extends SettingValue> {
  value: V
  /** A trailing explanation in brackets is left out where the value is named in a sentence */
  label: string
}

/** One of a few options: a drop-down, or buttons side by side when they are few and short */
export interface ChoiceSpec<V extends SettingValue> {
  kind: 'select' | 'segmented'
  options: readonly SettingOption<V>[]
}

export interface TextSpec {
  kind: 'text'
  placeholder?: string
  /** Shows dots until the row's Show button is pressed, never repeats the text elsewhere, and has no reset */
  secret?: boolean
}

/** Two switches in one row, for the horizontal and the vertical axis of one input */
export interface AxesSpec {
  kind: 'axes'
}

export type ControlSpec = ToggleSpec | SliderSpec | ChoiceSpec<SettingValue> | TextSpec | AxesSpec

/** The controls that can set a value of type V: a slider only for any number, options only for V's own values */
export type ControlFor<V extends SettingValue> =
  | (boolean extends V ? ToggleSpec : never)
  | (number extends V ? SliderSpec : never)
  | (string extends V ? TextSpec : never)
  | (AxisInvertSettings extends V ? AxesSpec : never)
  | ([Exclude<V, boolean | AxisInvertSettings>] extends [never] ? never : ChoiceSpec<V>)

/**
 * How one value is read from a store's values and written with the store's actions; a shared
 * value's write settles once it is saved. Properties, not methods, so that the compiler
 * refuses a setter that takes less than the value's type.
 */
interface Accessors<Settings, Store, V extends SettingValue> {
  get: (settings: Settings) => V
  set: (store: Store, value: NoInfer<V>) => void | Promise<void>
}

/** One value with its control, as a category file writes it: the compiler checks the control against the value */
export interface TypedBinding<Settings, Store, V extends SettingValue> extends Accessors<Settings, Store, V> {
  control: ControlFor<NoInfer<V>>
}

declare const checked: unique symbol

/** One value with its control, as the rows read it, whatever the value's type; only `defineSetting.ts` makes one */
export interface SettingBinding<Settings, Store> extends Accessors<Settings, Store, SettingValue> {
  control: ControlSpec
  /** Exists only for the compiler: the control and the setter were checked against the value's type */
  readonly [checked]: true
}

/** When a setting does nothing, and why */
export interface SettingDependency {
  met: (settings: AllSettings) => boolean
  /** One fixed text, or a function that picks the reason from the settings when several conditions can fail */
  reason: string | ((settings: AllSettings) => string)
}

/**
 * The dotted path of every value a store's settings hold, objects entered down to each field. An array, a value
 * that may be null and a record with any key are each one value, owned whole.
 */
type ValuePath<Values> = {
  [Name in keyof Values & string]: Values[Name] extends readonly unknown[]
    ? Name
    : Values[Name] extends object
      ? string extends keyof Values[Name]
        ? Name
        : `${Name}.${ValuePath<Values[Name]>}`
      : Name
}[keyof Values & string]

/**
 * The keys under which a settings file holds a setting: the dotted path of every value the setting writes,
 * or `'machine'` for a setting of one machine, which no file holds.
 */
export type FileKeys<Values> = readonly [ValuePath<Values>, ...ValuePath<Values>[]] | 'machine'

/** What is said about a setting, apart from its value */
export interface SettingInfo {
  /** Stable and dotted, category first: `scene.shadows.darkness` */
  id: string
  label: string
  hint?: string
  /** Words a user may search for that neither the label nor the hint has */
  keywords?: readonly string[]
  /** Takes effect only after a restart of the app */
  restart?: boolean
  /** Shown only with "Show advanced" */
  advanced?: boolean
  /** Works only in the desktop app, not in a remote browser */
  tauriOnly?: boolean
  /** What has to hold for the setting to do anything; until then its row is disabled and shows the reason */
  dependsOn?: SettingDependency
}

export interface DeviceSetting extends SettingInfo, SettingBinding<DeviceSettings, DeviceStore> {
  scope: 'device'
  fileKeys: FileKeys<DeviceSettings>
  /** The inset views' value of a Main/Insets pair; the setting's own value is then the main view's */
  pair?: SettingBinding<DeviceSettings, DeviceStore>
}

export interface SharedSetting extends SettingInfo, SettingBinding<GlobalSettings, SharedStore> {
  scope: 'shared'
  fileKeys: FileKeys<GlobalSettings>
}

/** One setting: `device` lives in `settingsStore`, `shared` in `globalSettingsStore` for every device */
export type SettingDef = DeviceSetting | SharedSetting

/** A hand-written part of a category page, listed among the settings so that a search can find it */
export interface PanelItem {
  kind: 'panel'
  /** Stable and dotted, category first, as a setting's id */
  id: string
  label: string
  /** Words a user may search for that the label does not have */
  keywords?: readonly string[]
  /** Works only in the desktop app: a page in a remote browser leaves the panel out */
  tauriOnly?: boolean
  /** Shows its label nowhere, or not always as a heading: search results then write it above the panel */
  unlabelled?: boolean
  Component: ComponentType
}

export type SectionItem = SettingDef | PanelItem

/** What stands under one heading of a category page, in order */
export interface SettingSection {
  title: string
  items: readonly SectionItem[]
}
