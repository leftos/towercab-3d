import { join } from 'node:path'

/** The pure half of upload-macos.ts: which files and assets a release needs, and the updater feed with the Mac entries. */

export const REPOSITORY = 'leftos/towercab-3d'

const MAC_PLATFORMS = ['darwin-aarch64', 'darwin-aarch64-app']
const WINDOWS_PLATFORM = 'windows-x86_64'

export interface PlatformEntry {
  signature: string
  url: string
}

export interface UpdateFeed {
  version: string
  platforms: Record<string, PlatformEntry>
  [key: string]: unknown
}

export interface MacRelease {
  version: string
  tag: string
  signature: string
}

export interface MacFileNames {
  dmg: string
  bundle: string
  signature: string
}

export function versionOfTag(tag: string): string {
  return tag.replace(/^v/, '')
}

/** The names the Mac packaging script gives the signed files of a version. */
export function macFileNames(version: string): MacFileNames {
  const stem = `TowerCab.3D_${version}_aarch64`
  return { dmg: `${stem}.dmg`, bundle: `${stem}.app.tar.gz`, signature: `${stem}.app.tar.gz.sig` }
}

/** What keeps a folder's file names from being exactly the signed files of the version. */
export function fileListProblems(names: readonly string[], version: string): string[] {
  const wanted = Object.values(macFileNames(version))
  const missing = wanted.filter((name) => !names.includes(name)).map((name) => `missing file: ${name}`)
  const extra = names
    .filter((name) => !wanted.includes(name))
    .map((name) => (name.includes('unsigned') ? `unsigned file: ${name}` : `unexpected file: ${name}`))
  return [...missing, ...extra]
}

export interface ReleaseAsset {
  name: string
  size: number
  state: string
  id: string
}

/** What tells one Windows build's installer from another's. */
export type SetupAsset = Pick<ReleaseAsset, 'name' | 'size' | 'id'>

export interface SavedFeedPaths {
  folder: string
  original: string
  merged: string
  setup: string
}

/** Where a run keeps the feed it found and the one it sends, so a failed upload loses neither. */
export function savedFeedPaths(root: string, tag: string): SavedFeedPaths {
  const folder = join(root, '.tmp', 'mac-upload', tag)
  return {
    folder,
    original: join(folder, 'latest.original.json'),
    merged: join(folder, 'latest.json'),
    setup: join(folder, 'setup.json'),
  }
}

/** Whether the release holds this file whole: a half-finished upload leaves an asset in another state. */
export function hasUploaded(assets: readonly ReleaseAsset[], name: string): boolean {
  return assets.some((asset) => asset.name === name && asset.state === 'uploaded')
}

/** The uploaded Windows installer, if the release has one. */
export function setupAsset(assets: readonly ReleaseAsset[]): SetupAsset | undefined {
  const setup = assets.find((asset) => asset.name.endsWith('_x64-setup.exe') && asset.state === 'uploaded')
  return setup && { name: setup.name, size: setup.size, id: setup.id }
}

/** What keeps a saved feed from standing in: it must have been saved with the installer now on the release. */
export function savedSetupProblems(saved: SetupAsset | undefined, current: SetupAsset): string[] {
  const same = saved?.name === current.name && saved.size === current.size && saved.id === current.id
  return same ? [] : ['the Windows build changed since the feed was saved; wait for its latest.json']
}

/**
 * What keeps a release's assets from holding a finished Windows build. A saved feed stands in for a latest.json
 * that a failed upload took off the release.
 */
export function assetProblems(assets: readonly ReleaseAsset[], hasSavedFeed: boolean): string[] {
  const problems: string[] = []
  if (!hasSavedFeed && !hasUploaded(assets, 'latest.json'))
    problems.push('the Windows build has not finished: the release has no latest.json')
  if (!setupAsset(assets)) {
    problems.push('the Windows build has not finished: the release has no _x64-setup.exe')
  }
  return problems
}

/** What keeps a release's latest.json from taking the Mac entries of the version. */
export function feedProblems(feed: UpdateFeed, version: string): string[] {
  const problems: string[] = []
  if (feed.version !== version) problems.push(`latest.json is for version ${feed.version}, not ${version}`)
  if (!feed.platforms?.[WINDOWS_PLATFORM]) problems.push(`latest.json has no ${WINDOWS_PLATFORM} entry`)
  return problems
}

/**
 * The feed with both Mac entries pointing at the version's update bundle; every other key stays in place.
 *
 * @throws when the feed is of another version or has no Windows entry.
 */
export function mergeMacPlatforms(feed: UpdateFeed, { version, tag, signature }: MacRelease): UpdateFeed {
  const problems = feedProblems(feed, version)
  if (problems.length > 0) throw new Error(problems.join('; '))
  const url = `https://github.com/${REPOSITORY}/releases/download/${tag}/${macFileNames(version).bundle}`
  const platforms = { ...feed.platforms }
  for (const platform of MAC_PLATFORMS) platforms[platform] = { signature, url }
  return { ...feed, platforms }
}
