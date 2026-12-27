export interface SceneryVersion {
  major: number
  minor: number
  patch: number
}

const SCENERY_VERSION = /^(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})\.(0|[1-9][0-9]{0,3})$/

export function parseSceneryVersion(text: unknown): SceneryVersion | null {
  if (typeof text !== 'string') return null
  const match = SCENERY_VERSION.exec(text)
  if (!match) return null
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) }
}

export function compareSceneryVersions(a: SceneryVersion, b: SceneryVersion): number {
  if (a.major !== b.major) return a.major < b.major ? -1 : 1
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1
  return 0
}
