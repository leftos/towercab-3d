// Validation of a scenery mod's manifest.json

import type { OsmBuildingPart, SceneryBuildingPart, SceneryModManifest } from '../types/mod'

/** The parsed manifest, or a message per bad field. */
export type ParsedSceneryManifest = { ok: true; manifest: SceneryModManifest } | { ok: false; errors: string[] }

type Json = Record<string, unknown>

/** What a field must hold; `expected` completes "<value> is not …". */
interface Rule<T> {
  test: (value: unknown) => value is T
  expected: string
}

const OSM_ID = /^(way|relation)\/([1-9]\d*)$/
const ABSOLUTE_PATH = /^(\/|[a-z][a-z0-9+.-]*:)/i

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== ''
}

/** Whether a model's author is 1 to 60 characters once trimmed, on one line. */
export function isModelAuthor(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const name = value.trim()
  return name !== '' && [...name].length <= 60 && !/[\r\n\u2028\u2029]/.test(name)
}

function isModelFile(value: unknown): value is string {
  if (typeof value !== 'string' || !/\.(glb|gltf)$/i.test(value)) return false
  return !ABSOLUTE_PATH.test(value) && !value.includes('\\') && !value.split('/').includes('..')
}

function numberRule(expected: string, inRange: (value: number) => boolean = () => true): Rule<number> {
  return {
    test: (value): value is number => typeof value === 'number' && Number.isFinite(value) && inRange(value),
    expected,
  }
}

const TEXT: Rule<string> = { test: isText, expected: 'text' }
const DESCRIPTION: Rule<string> = { test: (value) => typeof value === 'string', expected: 'text' }
const MODEL_AUTHOR: Rule<string> = { test: isModelAuthor, expected: 'a text of 1 to 60 characters' }
const AIRPORT: Rule<string> = {
  test: (value): value is string => typeof value === 'string' && /^[a-z0-9]{3,4}$/i.test(value),
  expected: '3 or 4 letters or digits',
}
const OBJECT: Rule<Json> = {
  test: (value): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value),
  expected: 'an object',
}
const YES_OR_NO: Rule<boolean> = { test: (value) => typeof value === 'boolean', expected: 'true or false' }
const LIST: Rule<unknown[]> = { test: (value) => Array.isArray(value), expected: 'a list' }
const MODELS: Rule<unknown[]> = {
  test: (value): value is unknown[] => Array.isArray(value) && value.length > 0,
  expected: 'a non-empty list',
}
const ROLE: Rule<'tower' | 'cab'> = {
  test: (value) => value === 'tower' || value === 'cab',
  expected: '"tower" or "cab"',
}
const MODEL_FILE: Rule<string> = { test: isModelFile, expected: 'a .glb or .gltf file inside the mod folder' }
const BUILDING_ID: Rule<string> = {
  test: (value): value is string => typeof value === 'string' && OSM_ID.test(value),
  expected: 'way/<number> or relation/<number>',
}
const NUMBER = numberRule('a number')
const SCALE = numberRule('a number above 0', (value) => value > 0)
const LATITUDE = numberRule('a number from -90 to 90', (value) => Math.abs(value) <= 90)
const LONGITUDE = numberRule('a number from -180 to 180', (value) => Math.abs(value) <= 180)
const FLASHES_PER_MINUTE = numberRule('a number above 0 and at most 60', (value) => value > 0 && value <= 60)

/** Reads fields by rule, keeping a message for each that breaks its rule. */
class FieldReader {
  readonly errors: string[] = []

  /** The value, or undefined with a message kept when it is missing or breaks the rule. */
  required<T>(rule: Rule<T>, field: string, value: unknown): T | undefined {
    if (rule.test(value)) return value
    // JSON.stringify writes NaN and Infinity as null
    const shown = typeof value === 'number' ? String(value) : JSON.stringify(value)
    this.errors.push(
      value === undefined
        ? `${field}: missing, must be ${rule.expected}`
        : `${field}: ${shown} is not ${rule.expected}`,
    )
    return undefined
  }

  /** As `required`, but a missing value gives `fallback` without a message. */
  optional<T, F>(rule: Rule<T>, field: string, value: unknown, fallback: F): T | F | undefined {
    return value === undefined ? fallback : this.required(rule, field, value)
  }

  /** Keeps a message for each value of `field` an earlier model already has. */
  unique(field: string, values: unknown[]): void {
    values.forEach((value, index) => {
      const first = values.indexOf(value)
      if (value === undefined || first === index) return
      this.errors.push(`models[${index}].${field}: ${JSON.stringify(value)} is already used by models[${first}]`)
    })
  }
}

/** Keeps a message for each building a model names that an earlier model, or `removes` that any model, names too. */
function refuseSharedBuildings(
  reader: FieldReader,
  replaces: (unknown[] | undefined)[],
  removes: unknown[] | undefined,
): void {
  const owners = new Map<unknown, number>()
  const refuseOwned = (field: string, id: unknown, model: number | null) => {
    const owner = owners.get(id)
    if (id === undefined || owner === undefined || owner === model) return
    reader.errors.push(`${field}: ${JSON.stringify(id)} is already used by models[${owner}]`)
  }
  replaces.forEach((ids, model) => {
    ids?.forEach((id, index) => {
      refuseOwned(`models[${model}].replaces[${index}]`, id, model)
      if (!owners.has(id)) owners.set(id, model)
    })
  })
  removes?.forEach((id, index) => {
    refuseOwned(`removes[${index}]`, id, null)
  })
}

/** What names each building whole: the first model that replaces it, else `removes`. */
function wholeOwners(models: ReturnType<typeof readModel>[], removes: unknown[] | undefined): Map<unknown, string> {
  const owners = new Map<unknown, string>()
  const own = (ids: unknown[] | undefined, owner: string) => {
    for (const id of ids ?? []) if (!owners.has(id)) owners.set(id, owner)
  }
  models.forEach((model, index) => {
    own(model?.replaces, `models[${index}]`)
  })
  own(removes, 'removes')
  return owners
}

/** Keeps a message for each part of a building that is also named whole, or at a place already used for that building. */
function refuseSharedParts(
  reader: FieldReader,
  models: ReturnType<typeof readModel>[],
  removes: unknown[] | undefined,
): void {
  const whole = wholeOwners(models, removes)
  const users = new Map<string, number>()
  const refuseShared = (model: number, field: string, { id, lat, lon }: Partial<SceneryBuildingPart>) => {
    if (id === undefined) return
    const owner = whole.get(id)
    if (owner !== undefined) {
      reader.errors.push(`${field}.id: ${JSON.stringify(id)} is already used whole by ${owner}`)
    }
    if (lat === undefined || lon === undefined) return
    const place = `${JSON.stringify(id)} at ${lat}, ${lon}`
    const user = users.get(place)
    if (user === undefined) users.set(place, model)
    else reader.errors.push(`${field}: ${place} is already used by models[${user}]`)
  }
  models.forEach((model, index) => {
    model?.replacesParts?.forEach((part, at) => {
      if (part) refuseShared(index, `models[${index}].replacesParts[${at}]`, part)
    })
  })
}

/** Keeps a message for each model whose flashing material differs from the first model's in the same file. */
function refuseFlashingMaterialConflicts(reader: FieldReader, models: ReturnType<typeof readModel>[]): void {
  const owner = new Map<string, { index: number; material: string }>()
  models.forEach((model, index) => {
    const flashingLight = model?.flashingLight
    if (!model || !flashingLight?.material || model.modelFile === undefined) return
    const first = owner.get(model.modelFile)
    if (!first) {
      owner.set(model.modelFile, { index, material: flashingLight.material })
      return
    }
    if (first.material === flashingLight.material) return
    reader.errors.push(
      `models[${index}].flashingLight.material: ${JSON.stringify(flashingLight.material)} differs from the one models[${first.index}] flashes in the same file`,
    )
  })
}

/** An optional list of OSM buildings, empty when missing. */
function readBuildings(reader: FieldReader, field: string, raw: unknown) {
  const ids = reader.optional(LIST, field, raw, [])
  return ids?.map((id, index) => reader.required(BUILDING_ID, `${field}[${index}]`, id))
}

function readPart(reader: FieldReader, field: string, raw: unknown) {
  const part = reader.required(OBJECT, field, raw)
  if (!part) return undefined
  return {
    id: reader.required(BUILDING_ID, `${field}.id`, part.id),
    lat: reader.required(LATITUDE, `${field}.lat`, part.lat),
    lon: reader.required(LONGITUDE, `${field}.lon`, part.lon),
  }
}

/** A model's `replacesParts`, or undefined when it is missing or bad; a cab may not have it. */
function readParts(reader: FieldReader, field: string, raw: unknown, role: string | undefined) {
  if (raw === undefined) return undefined
  if (role === 'cab') {
    reader.errors.push(`${field}: not allowed for a model with the role "cab"`)
    return undefined
  }
  return reader.required(LIST, field, raw)?.map((part, index) => readPart(reader, `${field}[${index}]`, part))
}

/** A model's `takesSnow`, or undefined when it is missing or bad; neither a tower nor a cab may have it. */
function readTakesSnow(reader: FieldReader, field: string, raw: unknown, role: string | undefined) {
  if (raw === undefined) return undefined
  if (role !== undefined) {
    reader.errors.push(`${field}: not allowed for a model with the role "${role}"`)
    return undefined
  }
  return reader.required(YES_OR_NO, field, raw)
}

function readPosition(reader: FieldReader, field: string, raw: unknown) {
  const position = reader.required(OBJECT, field, raw)
  if (!position) return undefined
  return {
    lat: reader.required(LATITUDE, `${field}.lat`, position.lat),
    lon: reader.required(LONGITUDE, `${field}.lon`, position.lon),
    height: reader.optional(NUMBER, `${field}.height`, position.height, 0),
    rotation: reader.optional(NUMBER, `${field}.rotation`, position.rotation, 0),
  }
}

function readCamera(reader: FieldReader, raw: unknown) {
  const camera = reader.optional(OBJECT, 'cameraPosition', raw, undefined)
  if (!camera) return undefined
  const aboveGround = camera.heightAboveGround
  const heightAboveGround = reader.optional(NUMBER, 'cameraPosition.heightAboveGround', aboveGround, undefined)
  return {
    lat: reader.required(LATITUDE, 'cameraPosition.lat', camera.lat),
    lon: reader.required(LONGITUDE, 'cameraPosition.lon', camera.lon),
    height: reader.required(NUMBER, 'cameraPosition.height', camera.height),
    ...(heightAboveGround !== undefined && { heightAboveGround }),
    heading: reader.optional(NUMBER, 'cameraPosition.heading', camera.heading, 0),
  }
}

function readFlashingLight(reader: FieldReader, field: string, raw: unknown) {
  const flashingLight = reader.optional(OBJECT, `${field}.flashingLight`, raw, undefined)
  if (!flashingLight) return undefined
  return {
    material: reader.required(TEXT, `${field}.flashingLight.material`, flashingLight.material),
    flashesPerMinute: reader.required(
      FLASHES_PER_MINUTE,
      `${field}.flashingLight.flashesPerMinute`,
      flashingLight.flashesPerMinute,
    ),
  }
}

function readModel(reader: FieldReader, field: string, raw: unknown) {
  const model = reader.required(OBJECT, field, raw)
  if (!model) return undefined
  const role = reader.optional(ROLE, `${field}.role`, model.role, undefined)
  const flashingLight = readFlashingLight(reader, field, model.flashingLight)
  const author = reader.optional(MODEL_AUTHOR, `${field}.author`, model.author, undefined)?.trim()
  const entry = {
    id: reader.required(TEXT, `${field}.id`, model.id),
    ...(role && { role }),
    ...(author && { author }),
    ...(flashingLight && { flashingLight }),
    modelFile: reader.required(MODEL_FILE, `${field}.modelFile`, model.modelFile),
    scale: reader.optional(SCALE, `${field}.scale`, model.scale, 1),
    position: readPosition(reader, `${field}.position`, model.position),
    replaces: readBuildings(reader, `${field}.replaces`, model.replaces),
  }
  const replacesParts = readParts(reader, `${field}.replacesParts`, model.replacesParts, role)
  const takesSnow = readTakesSnow(reader, `${field}.takesSnow`, model.takesSnow, role)
  return { ...entry, ...(replacesParts && { replacesParts }), ...(takesSnow !== undefined && { takesSnow }) }
}

/**
 * Checks a scenery mod's manifest and fills in its defaults.
 *
 * @param raw - The parsed JSON of the manifest
 * @returns The manifest with its airport uppercased; or, when any field is bad, a message per bad field naming
 * the field and its value
 */
export function parseSceneryManifest(raw: unknown): ParsedSceneryManifest {
  const reader = new FieldReader()
  const source = reader.required(OBJECT, 'manifest', raw)
  if (!source) return { ok: false, errors: reader.errors }

  const description = reader.optional(DESCRIPTION, 'description', source.description, undefined)
  const header = {
    type: 'scenery',
    name: reader.required(TEXT, 'name', source.name),
    author: reader.required(TEXT, 'author', source.author),
    version: reader.required(TEXT, 'version', source.version),
    ...(description !== undefined && { description }),
    airport: reader.required(AIRPORT, 'airport', source.airport)?.toUpperCase(),
  }
  const rawModels = reader.required(MODELS, 'models', source.models) ?? []
  const models = rawModels.map((model, index) => readModel(reader, `models[${index}]`, model))
  const ids = models.map((model) => model?.id)
  reader.unique('id', ids)
  const roles = models.map((model) => model?.role)
  reader.unique('role', roles)
  const removes = readBuildings(reader, 'removes', source.removes)
  const replaces = models.map((model) => model?.replaces)
  refuseSharedBuildings(reader, replaces, removes)
  refuseSharedParts(reader, models, removes)
  refuseFlashingMaterialConflicts(reader, models)
  const cameraPosition = readCamera(reader, source.cameraPosition)

  if (reader.errors.length > 0) return { ok: false, errors: reader.errors }
  // No message was kept, so every field read above holds its value
  return {
    ok: true,
    manifest: { ...header, models, removes, ...(cameraPosition && { cameraPosition }) } as SceneryModManifest,
  }
}

/**
 * The keys `elementKey()` in buildingTags.ts gives OSM buildings: `way/123` is `w123`, `relation/456` is `r456`.
 *
 * @param ids - Ids a parsed manifest lists under `replaces` or `removes`
 */
export function osmBuildingKeys(ids: string[]): string[] {
  return ids.map(osmBuildingKey)
}

function osmBuildingKey(id: string): string {
  return id.replace(OSM_ID, (_match, type: string, number: string) => type[0] + number)
}

/** A part a parsed manifest lists under `replacesParts`, with its building's key in place of the id. */
export function osmBuildingPart({ id, lat, lon }: SceneryBuildingPart): OsmBuildingPart {
  return { key: osmBuildingKey(id), lat, lon }
}
