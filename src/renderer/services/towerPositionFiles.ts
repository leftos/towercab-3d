/** Reads tower positions as the host serves them: the bundled files with the user's own over them */

import { TOPDOWN_ALTITUDE_DEFAULT, VNAS_RANGE_TO_ALTITUDE_MULTIPLIER } from '@/constants/camera'
import type {
  CustomTowerPosition,
  LegacyTowerPosition,
  RawView3dPosition,
  ResolvedView2dPosition,
  View2dPosition,
  View3dPosition,
  ViewOrigin,
} from '@/types/mod'
import { convertLegacyToNewFormat, isLegacyTowerPosition } from '@/types/mod'

/** The view origin of a position file's view3d, or undefined when it has none that can be used */
function parseViewOrigin(icao: string, raw: RawView3dPosition['viewOrigin']): ViewOrigin | undefined {
  if (raw === undefined) return undefined
  const { lat, lon, aglHeight } = raw ?? {}
  if (typeof lat === 'number' && typeof lon === 'number' && typeof aglHeight === 'number') {
    return { lat, lon, height: aglHeight }
  }
  console.warn(`Invalid viewOrigin for ${icao}: missing required fields (lat, lon, aglHeight); saved views may shift`)
  return undefined
}

/** The view origin of a position file's view2d, or undefined when it has none that can be used */
function parse2dOrigin(icao: string, raw: View2dPosition['viewOrigin']): { lat: number; lon: number } | undefined {
  if (raw === undefined) return undefined
  const { lat, lon } = raw ?? {}
  if (typeof lat === 'number' && typeof lon === 'number') return { lat, lon }
  console.warn(`Invalid view2d viewOrigin for ${icao}: missing required fields (lat, lon); saved views may shift`)
  return undefined
}

function parseView3d(icao: string, raw: RawView3dPosition): View3dPosition | undefined {
  const { lat, lon, heading } = raw
  const height = raw.height ?? raw.aglHeight
  if (typeof lat !== 'number' || typeof lon !== 'number' || typeof height !== 'number') {
    console.warn(`Invalid view3d for ${icao}: missing required fields (lat, lon, aglHeight)`)
    return undefined
  }
  const viewOrigin = parseViewOrigin(icao, raw.viewOrigin)
  return { lat, lon, height, heading, ...(viewOrigin && { viewOrigin }) }
}

/** The altitude of a view2d: its own, else the one of its vNAS range */
function altitudeOf({ altitude, vNasRange }: View2dPosition): number | undefined {
  if (typeof altitude === 'number') return altitude
  return typeof vNasRange === 'number' ? vNasRange * VNAS_RANGE_TO_ALTITUDE_MULTIPLIER : undefined
}

function parseView2d(icao: string, raw: View2dPosition): ResolvedView2dPosition | undefined {
  const { lat, lon, vNasRange, heading } = raw
  const altitude = altitudeOf(raw)
  if (altitude === undefined) {
    // Without an altitude only the heading is used, at the default altitude
    return typeof heading === 'number' ? { altitude: TOPDOWN_ALTITUDE_DEFAULT, heading } : undefined
  }
  const viewOrigin = parse2dOrigin(icao, raw.viewOrigin)
  return { lat, lon, altitude, vNasRange, heading, ...(viewOrigin && { viewOrigin }) }
}

/** What the host says of a position beside its views */
interface ServedMarks {
  view3dInherited?: boolean
  bundledViewOrigin?: RawView3dPosition['viewOrigin']
}

function parseMarks(
  icao: string,
  raw: ServedMarks,
  view3d: View3dPosition | undefined,
): Pick<CustomTowerPosition, 'isView3dInherited' | 'bundledViewOrigin'> {
  const bundledViewOrigin = parseViewOrigin(icao, raw.bundledViewOrigin)
  const isInherited = view3d !== undefined && raw.view3dInherited === true
  return { ...(isInherited && { isView3dInherited: true }), ...(bundledViewOrigin && { bundledViewOrigin }) }
}

/**
 * Parses an airport's tower position
 * @param icao - The airport, for the warnings
 * @param raw - The position as served, or the file a save wrote
 * @returns The views that can be used, or null when there is none
 */
export function parseTowerPosition(icao: string, raw: unknown): CustomTowerPosition | null {
  const parsed = raw as CustomTowerPosition | LegacyTowerPosition
  if (isLegacyTowerPosition(parsed)) return convertLegacyToNewFormat(parsed)

  const view3d = parsed.view3d && parseView3d(icao, parsed.view3d as RawView3dPosition)
  const view2d = parsed.view2d && parseView2d(icao, parsed.view2d as View2dPosition)
  if (!view3d && !view2d) {
    console.warn(`Invalid tower position for ${icao}: no valid view3d or view2d settings`)
    return null
  }
  return { ...(view3d && { view3d }), ...(view2d && { view2d }), ...parseMarks(icao, parsed as ServedMarks, view3d) }
}

/** Parses the tower positions the host serves, by upper-case airport code */
export function parseTowerPositions(json: Record<string, unknown>): Map<string, CustomTowerPosition> {
  const positions = new Map<string, CustomTowerPosition>()
  for (const [icao, raw] of Object.entries(json)) {
    const position = parseTowerPosition(icao, raw)
    if (position) positions.set(icao.toUpperCase(), position)
  }
  return positions
}
