export interface SceneryFile {
  name: string
  size: number
  sha256: string
}

/** The picture of an airport's card in the scenery screen; its file name is always the same. */
export interface ListedCard {
  size: number
  sha256: string
}

/** The tower cab of an airport, with its author when the manifest names one. */
export interface ListedCab {
  author?: string
}

export interface ListedAirport {
  code: string
  name: string
  version: string
  format: number
  /** The manifest and the models. */
  files: SceneryFile[]
  card?: ListedCard
  cab?: ListedCab
}

/** One airport's water file, as a part of the archive. */
export interface ListedWaterAirport {
  code: string
  offset: number
  size: number
  sha256: string
}

/** The lakes and rivers of all airports: one archive in a release of its own, read in parts. */
export interface ListedWater {
  release: number
  /** The format of the airports' files. */
  format: number
  size: number
  sha256: string
  airports: ListedWaterAirport[]
}

export interface SceneryList {
  release: number
  airports: ListedAirport[]
  water?: ListedWater
}

export interface ScannedAirport {
  code: string
  name: string
  version: string
  /** Every file of the airport's release: the manifest, the models and the card picture. */
  files: SceneryFile[]
  contents: Record<string, Buffer>
  cab?: ListedCab
}

export interface ReleaseEntry {
  id: number
  tag: string
  draft: boolean
  files: ReleaseAsset[]
}

export type ReleaseState = 'missing' | 'draft' | 'published'

export type PublishedListRead = { kind: 'missing' } | { kind: 'bytes'; bytes: Buffer }

export interface ReleaseAsset {
  name: string
  size: number
}

export interface UploadFile {
  name: string
  path: string
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
