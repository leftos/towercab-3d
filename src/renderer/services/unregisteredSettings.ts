/**
 * The values in use that a settings file holds although no row of the settings drawer sets them.
 * Every other value of a settings file comes from the settings registry.
 */

import type { DeviceStore, SharedStore } from '@/components/UI/settings/registry/types'
import { BINOCULAR_STRENGTH_MAX, BINOCULAR_STRENGTH_MIN } from '@/constants'
import type { FileSetting, Values } from '@/services/settingsFileValues'
import { valueAt } from '@/services/settingsFileValues'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useSettingsStore } from '@/stores/settingsStore'
import type { ImageryProviderType } from '@/types/settings'

type Check<V> = (value: unknown) => value is V

const isBoolean: Check<boolean> = (value) => typeof value === 'boolean'
const isString: Check<string> = (value) => typeof value === 'string'
const isStringList: Check<string[]> = (value) => Array.isArray(value) && value.every(isString)

/** Google Maps is taken only where a Google key is stored: without one the map would load no imagery at the next start */
const isImageryProvider: Check<ImageryProviderType> = (value): value is ImageryProviderType =>
  value === 'cesium' || (value === 'google' && useGlobalSettingsStore.getState().imagery.googleMapsApiKey.trim() !== '')

function isNumberFrom(min: number, max: number): Check<number> {
  return (value): value is number => typeof value === 'number' && value >= min && value <= max
}

const isPanelHeight = isNumberFrom(200, 1200)

/** 0 stands for a height that follows the window */
const isStoredPanelHeight: Check<number> = (value): value is number => value === 0 || isPanelHeight(value)

function fileSetting<V>(
  scope: FileSetting['scope'],
  key: string,
  isValid: Check<V>,
  write: (value: V) => void | Promise<void>,
): FileSetting {
  const writeOf = (values: Values) => {
    const value = valueAt(values, key)
    return isValid(value) ? () => write(value) : null
  }
  return { scope, fileKeys: [key], parts: [{ fileKeys: [key], writeOf }] }
}

function deviceValue<V>(key: string, isValid: Check<V>, set: (store: DeviceStore, value: V) => void): FileSetting {
  return fileSetting('device', key, isValid, (value) => set(useSettingsStore.getState(), value))
}

function sharedValue<V>(
  key: string,
  isValid: Check<V>,
  set: (store: SharedStore, value: V) => Promise<void>,
): FileSetting {
  return fileSetting('shared', key, isValid, (value) => set(useGlobalSettingsStore.getState(), value))
}

/** The sections of the export tree's "Views and panels" category */
export const UNREGISTERED_SECTIONS: readonly { title: string; settings: readonly FileSetting[] }[] = [
  {
    title: 'METAR overlay and aircraft panel',
    settings: [
      deviceValue('ui.showMetarOverlay', isBoolean, (store, showMetarOverlay) =>
        store.updateUISettings({ showMetarOverlay }),
      ),
      deviceValue('ui.aircraftPanelWidth', isNumberFrom(180, 500), (store, aircraftPanelWidth) =>
        store.updateUISettings({ aircraftPanelWidth }),
      ),
      deviceValue('ui.aircraftPanelHeight', isStoredPanelHeight, (store, aircraftPanelHeight) =>
        store.updateUISettings({ aircraftPanelHeight }),
      ),
      deviceValue('aircraft.pinFollowedAircraftToTop', isBoolean, (store, pinFollowedAircraftToTop) =>
        store.updateAircraftSettings({ pinFollowedAircraftToTop }),
      ),
    ],
  },
  {
    title: 'Binoculars',
    settings: [
      deviceValue(
        'camera.binocularStrength',
        isNumberFrom(BINOCULAR_STRENGTH_MIN, BINOCULAR_STRENGTH_MAX),
        (store, binocularStrength) => store.updateCameraSettings({ binocularStrength }),
      ),
    ],
  },
  {
    title: 'Prompts already answered',
    settings: [
      deviceValue('ui.askToContributePositions', isBoolean, (store, askToContributePositions) =>
        store.updateUISettings({ askToContributePositions }),
      ),
      deviceValue('ui.deviceOptimizationPromptDismissed', isBoolean, (store, deviceOptimizationPromptDismissed) =>
        store.updateUISettings({ deviceOptimizationPromptDismissed }),
      ),
      deviceValue('ui.keyboardCheatsheetDismissed', isBoolean, (store, keyboardCheatsheetDismissed) =>
        store.updateUISettings({ keyboardCheatsheetDismissed }),
      ),
    ],
  },
  {
    title: 'Default, recent and favorite airports',
    settings: [
      sharedValue('airports.defaultIcao', isString, (store, defaultIcao) => store.updateAirports({ defaultIcao })),
      sharedValue('airports.recentAirports', isStringList, (store, recentAirports) =>
        store.updateAirports({ recentAirports }),
      ),
      sharedValue('airports.vatsimFavorites', isStringList, (store, vatsimFavorites) =>
        store.updateAirports({ vatsimFavorites }),
      ),
      sharedValue('airports.realtrafficFavorites', isStringList, (store, realtrafficFavorites) =>
        store.updateAirports({ realtrafficFavorites }),
      ),
    ],
  },
  {
    title: 'Imagery provider',
    settings: [
      sharedValue('imagery.provider', isImageryProvider, (store, provider) => store.updateImagery({ provider })),
    ],
  },
]
