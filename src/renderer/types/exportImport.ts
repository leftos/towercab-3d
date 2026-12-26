/**
 * Types for the Export/Import Settings Wizard
 *
 * Supports a hierarchical tree view with tri-state checkboxes for
 * selective export/import of settings categories and per-airport data.
 */

/**
 * Checkbox state for tree nodes
 * - 'checked': All children are selected
 * - 'unchecked': No children are selected
 * - 'indeterminate': Some children are selected
 */
export type CheckState = 'checked' | 'unchecked' | 'indeterminate'

/**
 * Tree node data for the settings tree view
 */
export interface TreeNodeData {
  /** Unique path identifier, e.g., 'settings.scene.shadows' */
  id: string

  /** Display label, e.g., 'Shadows' */
  label: string

  /** Child nodes (if any) */
  children?: TreeNodeData[]

  /** True if this is a leaf node (no children) */
  isLeaf: boolean

  /** Optional description/hint for the setting */
  description?: string

  /** Number of individual settings in this group (for display) */
  settingCount?: number

  /** Additional info to display (e.g., "5 bookmarks") */
  badge?: string
}

/** The saved views of one airport, each part on its own */
export interface AirportParts {
  /** All viewports for this airport (main + insets with geometry/camera) */
  viewports?: readonly unknown[]
  /** Currently active viewport ID */
  activeViewportId?: string
  /** Saved default viewport configuration */
  defaultConfig?: { viewports: unknown[]; activeViewportId: string }
  /** 3D view mode camera defaults */
  default3d?: object
  /** 2D/topdown view mode camera defaults */
  default2d?: object
  /** Camera bookmarks by slot (0-99) */
  bookmarks?: object
  /** Datablock position (numpad style) */
  datablockPosition?: number
}

/**
 * A settings file (version 3): the ticked values under the paths they have in their stores
 */
export interface SelectiveExportData {
  version: 3
  exportDate: string
  appVersion: string

  /** Values of `settingsStore`, this device's own */
  localSettings?: Record<string, unknown>

  /** Values of `globalSettingsStore`, shared with remote browsers */
  globalSettings?: Record<string, unknown>

  /** Per-airport data */
  airports: Record<string, AirportParts>

  /** The ids of the ticked leaves */
  exportedPaths: string[]
}

/** One airport as version 1 and version 2 files hold it */
export interface ExportedAirportData {
  /** Version 1 */
  camera?: {
    default3d?: object
    defaultTopdown?: object
    bookmarks?: object
  }
  /** Version 2 */
  viewports?: AirportParts
}

/** A settings file of version 1 or 2, whose `globalSettings` is the whole `settingsStore` */
export interface ExportData {
  version: number
  exportDate: string
  appVersion: string
  globalSettings?: Record<string, unknown>
  airports: Record<string, ExportedAirportData>
}
