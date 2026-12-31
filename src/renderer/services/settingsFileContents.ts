/** Reads a settings file of any version as the current stores' values. */

import { FLAT_KEY_PATHS } from '@/services/flatFileKeys'
import { isRecord, type Values, valueAt, withValueAt } from '@/services/settingsFileValues'
import { withVisibleFog } from '@/stores/fogSettingsMigration'
import { migrateOldSettings } from '@/stores/settingsStore'
import type { AirportParts, ExportData, ExportedAirportData, SelectiveExportData } from '@/types/exportImport'
import { withBuildingShadows } from '@/utils/buildingShadows'
import { withBuildings3D } from '@/utils/buildings3D'

/** What a settings file holds, whatever its version */
export interface FileContents {
  /** Under the paths of `settingsStore` */
  device: Values
  /** Under the paths of `globalSettingsStore` */
  shared: Values
  airports: Readonly<Record<string, AirportParts>>
}

function record(value: unknown): Values {
  return isRecord(value) ? value : {}
}

function isSelectiveExportData(data: ExportData | SelectiveExportData): data is SelectiveExportData {
  return data.version === 3 && 'exportedPaths' in data
}

/** The values a flat file holds, each where the migration puts it; a null stays null, so that an import refuses it */
function flatDeviceValues(settings: Values): Values {
  const migrated = migrateOldSettings(settings)
  const held = Object.entries(FLAT_KEY_PATHS).map(([key, paths]) => ({ value: valueAt(settings, key), paths }))
  const nulls = held.filter(({ value, paths }) => value === null && paths.length === 1).flatMap(({ paths }) => paths)
  const given = held.filter(({ value }) => value !== null && value !== undefined).flatMap(({ paths }) => paths)
  const refused = nulls.reduce<Values>((values, path) => withValueAt(values, path, null), {})
  return given.reduce((values, path) => withValueAt(values, path, valueAt(migrated, path)), refused)
}

/** The device store's values of a file that holds them in groups, with older keys and building switches as today's settings */
function groupedDeviceValues(settings: Values): Values {
  const { cesium, graphics, weather } = settings
  return {
    ...settings,
    ...(isRecord(cesium) && { cesium: withBuildings3D(cesium) }),
    ...(isRecord(graphics) && { graphics: withBuildingShadows(graphics) }),
    ...(isRecord(weather) && { weather: withVisibleFog(weather) }),
  }
}

/** The device store's values of a version 1 or 2 file, which held them flat before the settings had groups */
function olderDeviceValues(settings: Values): Values {
  return 'cesiumIonToken' in settings && !('cesium' in settings)
    ? flatDeviceValues(settings)
    : groupedDeviceValues(settings)
}

/** An airport of a version 2 file, or of a version 1 file, which held only cameras */
function olderAirport({ viewports, camera }: ExportedAirportData): AirportParts {
  if (viewports) return viewports
  return { bookmarks: camera?.bookmarks, default3d: camera?.default3d, default2d: camera?.defaultTopdown }
}

function olderAirports(airports: ExportData['airports']): FileContents['airports'] {
  const entries = Object.entries(airports).filter(([, airport]) => isRecord(airport))
  return Object.fromEntries(entries.map(([icao, airport]) => [icao, olderAirport(airport)]))
}

/**
 * Reads what a settings file holds.
 *
 * @param data - A settings file of any version
 * @returns Its values under the current stores' paths; the values themselves are not checked
 */
export function fileContents(data: ExportData | SelectiveExportData): FileContents {
  if (isSelectiveExportData(data)) {
    const airports = Object.fromEntries(Object.entries(data.airports).filter(([, airport]) => isRecord(airport)))
    return { device: groupedDeviceValues(record(data.localSettings)), shared: record(data.globalSettings), airports }
  }
  return {
    device: olderDeviceValues(record(data.globalSettings)),
    shared: {},
    airports: olderAirports(data.airports),
  }
}
