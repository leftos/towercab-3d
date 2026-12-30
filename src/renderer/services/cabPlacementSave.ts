import { modService } from '@/services/ModService'
import { useAirportStore } from '@/stores/airportStore'
import type { Airport } from '@/types/airport'
import { type CabPlacement, type SavedCamera, withCabPlacement } from '@/utils/cabPlacementEdit'
import { appDataPath, modApi } from '@/utils/tauriApi'
import { heightAboveGround } from '@/utils/towerHeight'

/** A cab and a default camera to write into a scenery package's manifest */
export interface CabSaveRequest {
  icao: string
  modId: string
  cabId: string
  manifestPath: string
  cab: CabPlacement
  camera: { lat: number; lon: number; height: number; heading: number }
  airport: Airport
  /** Whether the package has a control tower, which the camera's height then counts from, else from the cab */
  hasTower: boolean
  /**
   * The terrain's height, in meters above the ellipsoid, at the place the camera's height counts from, or null
   * when it is not known
   */
  ground: number | null
}

/** Saved into the package, or, where its folder cannot be written, into a copy of the manifest at `path` */
export type CabSaveResult = { kind: 'saved' } | { kind: 'savedElsewhere'; path: string }

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function savedCamera({ camera, airport, ground }: CabSaveRequest): SavedCamera {
  return { ...camera, heightAboveGround: ground === null ? null : heightAboveGround(camera, airport, ground) }
}

async function readManifest(path: string): Promise<unknown> {
  try {
    return JSON.parse(await modApi.readTextFile(path)) as unknown
  } catch (error) {
    throw new Error(`Could not read ${path}: ${reasonOf(error)}`, { cause: error })
  }
}

/** The folder of a file, for a path with either separator or both */
function folderOf(path: string): string {
  return path.slice(0, Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')))
}

/**
 * Has the airport's camera count from the ground it was saved with. The store knows a ground by its airport alone,
 * so it would add the new height above ground to the old place's ground until the new place is sampled.
 * A save moves no tower, so the ground under one stays, and the store may hold a newer sample of it by now.
 */
function takeGround({ icao, hasTower, ground }: CabSaveRequest): void {
  if (hasTower || ground === null) return
  const key = icao.toUpperCase()
  // Another airport chosen during the save keeps its own ground
  if (useAirportStore.getState().currentAirport?.icao.toUpperCase() !== key) return
  useAirportStore.setState({ towerGround: { icao: key, height: ground } })
}

/** Reads the saved package again, then takes its new default camera without moving the view */
async function applySaved(request: CabSaveRequest): Promise<void> {
  const { modId, icao } = request
  try {
    await modService.reloadUserScenery(modId)
  } catch (error) {
    throw new Error(`Saved, but the scenery mod could not be read again: ${reasonOf(error)}`, { cause: error })
  }
  takeGround(request)
  useAirportStore.getState().followDefaultCamera(icao, { turnIfUnmoved: false })
}

/**
 * Writes a moved cab and the default camera into a scenery package's manifest, and puts them to use
 *
 * @param request - What to write, and where
 * @returns Where it was saved; a copy saved elsewhere changes nothing in the running app
 * @throws When the manifest cannot be read, has no such cab or cannot be written, or when the saved package
 * cannot be read again
 */
export async function saveCabPlacement(request: CabSaveRequest): Promise<CabSaveResult> {
  const { manifestPath, cabId, cab, icao } = request
  const manifest = await readManifest(manifestPath)
  const moved = withCabPlacement(manifest, cabId, cab, savedCamera(request))
  const text = `${JSON.stringify(moved, null, 2)}\n`

  if (await modApi.checkPathWritable(folderOf(manifestPath))) {
    await modApi.writeTextFile(manifestPath, text)
    await applySaved(request)
    return { kind: 'saved' }
  }
  const path = await appDataPath('temp-manifests', icao, 'manifest.json')
  await modApi.writeTextFile(path, text)
  return { kind: 'savedElsewhere', path }
}
