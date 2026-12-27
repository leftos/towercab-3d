/**
 * Puts the signed Mac files on a draft GitHub release and adds the Mac entries to its latest.json.
 *
 * node scripts/shipping/release/upload-macos.ts --tag v1.2.0 [--dir <folder>] [--dry-run]
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
// @ts-expect-error Node runs this script directly and needs the explicit .ts extension
import { errorText, isMainModule } from '../../dev/stills/browser.ts'
import type { ReleaseAsset, SavedFeedPaths, SetupAsset, UpdateFeed } from './macUpdateFeed.ts'
import {
  assetProblems,
  fileListProblems,
  hasUploaded,
  macFileNames,
  mergeMacPlatforms,
  REPOSITORY,
  savedFeedPaths,
  savedSetupProblems,
  setupAsset,
  versionOfTag,
  // @ts-expect-error Node runs this script directly and needs the explicit .ts extension
} from './macUpdateFeed.ts'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const USAGE = 'usage: node scripts/shipping/release/upload-macos.ts --tag <tag> [--dir <folder>] [--dry-run]'
const SIGNATURE_PREVIEW = 12

/** Runs gh with these arguments and resolves to its standard output. */
export type Gh = (args: string[]) => Promise<string>

export interface UploadDeps {
  gh: Gh
  log: (line: string) => void
}

interface Options {
  tag: string
  dir: string
  dryRun: boolean
}

interface LocalFile {
  name: string
  path: string
  size: number
}

interface Release {
  isDraft: boolean
  assets: ReleaseAsset[]
}

const runFile = promisify(execFile)

const runGh: Gh = async (args) => (await runFile('gh', args)).stdout

function optionValue(option: string, value: string | undefined): string {
  if (value === undefined || value.startsWith('--')) throw new Error(`${option}: missing value\n${USAGE}`)
  return value
}

function parseOptions(argv: readonly string[]): Options {
  let tag: string | undefined
  let dir = join(REPO_ROOT, '.tmp', 'macos-release')
  let dryRun = false
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg === '--dry-run') {
      dryRun = true
      continue
    }
    if (arg !== '--tag' && arg !== '--dir') throw new Error(`unknown argument: ${arg}\n${USAGE}`)
    const value = optionValue(arg, argv[++index])
    if (arg === '--tag') tag = value
    else dir = resolve(value)
  }
  if (tag === undefined) throw new Error(USAGE)
  return { tag, dir, dryRun }
}

/** The dmg, the update bundle and its signature, in upload order. */
function localFiles(dir: string, version: string): LocalFile[] {
  const problems = fileListProblems(readdirSync(dir), version)
  if (problems.length > 0) throw new Error(`${dir}: ${problems.join('; ')}`)
  return Object.values(macFileNames(version)).map((name) => {
    const path = join(dir, name)
    return { name, path, size: statSync(path).size }
  })
}

function readSignature(files: LocalFile[]): string {
  const file = files[files.length - 1]
  const signature = readFileSync(file.path, 'utf8').trim()
  if (signature === '') throw new Error(`${file.path} is empty`)
  return signature
}

async function viewRelease(gh: Gh, tag: string): Promise<Release> {
  return JSON.parse(await gh(['release', 'view', tag, '--repo', REPOSITORY, '--json', 'isDraft,assets']))
}

function checkRelease(release: Release, options: Options, log: UploadDeps['log']): void {
  if (!release.isDraft) {
    const problem = `release ${options.tag} is not a draft`
    if (!options.dryRun) throw new Error(`${problem}: the Mac files go on before it is published`)
    log(`${problem}; a real run would refuse it`)
  }
  const saved = existsSync(savedFeedPaths(REPO_ROOT, options.tag).original)
  const problems = assetProblems(release.assets, saved)
  if (problems.length > 0) throw new Error(problems.join('; '))
}

async function inTemporaryFolder<T>(work: (folder: string) => Promise<T>): Promise<T> {
  const folder = mkdtempSync(join(tmpdir(), 'tc3d-upload-macos-'))
  try {
    return await work(folder)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

function downloadFeed(gh: Gh, tag: string): Promise<string> {
  return inTemporaryFolder(async (folder) => {
    await gh(['release', 'download', tag, '--repo', REPOSITORY, '--pattern', 'latest.json', '--dir', folder])
    return readFileSync(join(folder, 'latest.json'), 'utf8')
  })
}

function printPlan(files: LocalFile[], feed: UpdateFeed, log: UploadDeps['log']): void {
  log('dry run: nothing is uploaded. A real run uploads:')
  for (const file of files) log(`  ${file.name} (${file.size} bytes)`)
  log('  latest.json:')
  const shortened = (key: string, value: unknown): unknown =>
    key === 'signature' && typeof value === 'string' ? value.slice(0, SIGNATURE_PREVIEW) : value
  log(JSON.stringify(feed, shortened, 2))
}

/** Refuses a saved feed that was not saved with the installer now on the release. */
function checkSavedSetup(path: string, current: SetupAsset | undefined): void {
  const saved: SetupAsset | undefined = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : undefined
  const problems = current ? savedSetupProblems(saved, current) : []
  if (problems.length > 0) throw new Error(problems.join('; '))
}

/** The release's latest.json, or the one an earlier run saved when a failed upload took it off the release. */
async function currentFeed(
  release: Release,
  tag: string,
  { gh, log }: UploadDeps,
): Promise<{ text: string; downloaded: boolean }> {
  if (hasUploaded(release.assets, 'latest.json')) return { text: await downloadFeed(gh, tag), downloaded: true }
  const { original, setup } = savedFeedPaths(REPO_ROOT, tag)
  checkSavedSetup(setup, setupAsset(release.assets))
  log(`the release has no latest.json; going on from the saved ${original}`)
  return { text: readFileSync(original, 'utf8'), downloaded: false }
}

/** What a run found on the release, kept for a later run; absent when this one went on from the saved files. */
interface Found {
  feedText: string
  setup: SetupAsset | undefined
}

function saveFeeds(paths: SavedFeedPaths, found: Found | undefined, merged: string): void {
  mkdirSync(paths.folder, { recursive: true })
  if (found) {
    writeFileSync(paths.original, found.feedText)
    writeFileSync(paths.setup, JSON.stringify(found.setup))
  }
  writeFileSync(paths.merged, merged)
}

function uploadFiles(gh: Gh, tag: string, paths: string[]): Promise<string> {
  return gh(['release', 'upload', tag, ...paths, '--repo', REPOSITORY, '--clobber'])
}

/** The Mac files first and latest.json last, so the feed never names a file that is not there. */
async function upload(gh: Gh, tag: string, files: LocalFile[], feedPath: string): Promise<void> {
  await uploadFiles(
    gh,
    tag,
    files.map((file) => file.path),
  )
  if (!(await viewRelease(gh, tag)).isDraft) {
    throw new Error(`release ${tag} is no longer a draft: the Mac files are on it and latest.json was not touched`)
  }
  await uploadFiles(gh, tag, [feedPath])
}

async function readBack(gh: Gh, tag: string, files: LocalFile[], feedText: string): Promise<void> {
  const { isDraft, assets } = await viewRelease(gh, tag)
  const problems: string[] = isDraft ? [] : [`release ${tag} is no longer a draft`]
  for (const file of files) {
    const asset = assets.find((candidate) => candidate.name === file.name)
    if (!asset) problems.push(`${file.name} is not on the release`)
    else if (asset.size !== file.size)
      problems.push(`${file.name} is ${asset.size} bytes on the release, ${file.size} here`)
  }
  if ((await downloadFeed(gh, tag)) !== feedText) problems.push('latest.json on the release differs from the one sent')
  if (problems.length > 0) throw new Error(`read back failed: ${problems.join('; ')}`)
}

/** Sends the files and checks them; a failure names the saved feeds, which may be the only copies left. */
async function publishFiles(gh: Gh, tag: string, files: LocalFile[], paths: SavedFeedPaths): Promise<void> {
  try {
    await upload(gh, tag, files, paths.merged)
    await readBack(gh, tag, files, readFileSync(paths.merged, 'utf8'))
  } catch (error) {
    throw new Error(`${errorText(error)}\nsaved feeds: ${paths.original} and ${paths.merged}`, { cause: error })
  }
}

export async function uploadMacRelease(argv: readonly string[], deps: UploadDeps): Promise<void> {
  const { gh, log } = deps
  const options = parseOptions(argv)
  const version = versionOfTag(options.tag)
  const files = localFiles(options.dir, version)
  const signature = readSignature(files)
  const release = await viewRelease(gh, options.tag)
  checkRelease(release, options, log)
  const current = await currentFeed(release, options.tag, deps)
  const feed = mergeMacPlatforms(JSON.parse(current.text), { version, tag: options.tag, signature })
  if (options.dryRun) {
    printPlan(files, feed, log)
    return
  }
  const paths = savedFeedPaths(REPO_ROOT, options.tag)
  const found = current.downloaded ? { feedText: current.text, setup: setupAsset(release.assets) } : undefined
  saveFeeds(paths, found, JSON.stringify(feed, null, 2))
  await publishFiles(gh, options.tag, files, paths)
  rmSync(paths.folder, { recursive: true, force: true })
  log(`release ${options.tag} has the Mac files and latest.json names them`)
}

async function main(): Promise<number> {
  try {
    await uploadMacRelease(process.argv.slice(2), { gh: runGh, log: (line) => console.log(line) })
    return 0
  } catch (error) {
    console.error(errorText(error))
    return 1
  }
}

if (isMainModule(import.meta.url)) process.exit(await main())
