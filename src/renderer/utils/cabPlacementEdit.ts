/** Where a tower cab model stands, as a scenery manifest's model position holds it */
export interface CabPlacement {
  lat: number
  lon: number
  height: number
  rotation: number
}

/** A scenery manifest's default camera; `heightAboveGround` is null where the ground is not known */
export interface SavedCamera {
  lat: number
  lon: number
  height: number
  heading: number
  heightAboveGround: number | null
}

type JsonObject = Record<string, unknown>

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function movedModels(models: unknown, cabId: string, cab: CabPlacement): unknown[] {
  const isNamedCab = (model: unknown): model is JsonObject =>
    isObject(model) && model.role === 'cab' && model.id === cabId
  if (!Array.isArray(models) || !models.some(isNamedCab)) throw new Error(`manifest.json has no cab named "${cabId}"`)
  const { lat, lon, height, rotation } = cab
  return models.map((model: unknown) => {
    if (!isNamedCab(model)) return model
    return { ...model, position: { ...(isObject(model.position) && model.position), lat, lon, height, rotation } }
  })
}

function movedCamera(previous: unknown, camera: SavedCamera): JsonObject {
  const { lat, lon, height, heading, heightAboveGround } = camera
  const next: JsonObject = { ...(isObject(previous) && previous), lat, lon, height, heading }
  // A height above ground left from the old place would win over the new height
  if (heightAboveGround === null) delete next.heightAboveGround
  else next.heightAboveGround = heightAboveGround
  return next
}

/**
 * A scenery manifest with one cab moved and the default camera set; every other entry is kept as it is.
 *
 * @param manifest - The parsed JSON of the package's manifest, which is not changed
 * @param cabId - The id of the cab model to move
 * @param cab - Where the cab stands now
 * @param camera - The default camera to write
 * @returns A new manifest with its keys in their order
 * @throws When the manifest is not an object, or has no cab with that id
 */
export function withCabPlacement(manifest: unknown, cabId: string, cab: CabPlacement, camera: SavedCamera): JsonObject {
  if (!isObject(manifest)) throw new Error('manifest.json is not an object')
  const models = movedModels(manifest.models, cabId, cab)
  return { ...manifest, models, cameraPosition: movedCamera(manifest.cameraPosition, camera) }
}
