import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { NODE_SCENERY_FILES, checkScenery, isAirportCode, loadCities } from '../scripts/scenery/publish/checks.ts'
import {
  CREATE_REPOSITORY_COMMAND,
  DraftLookupError,
  GhReleases,
  ghEnvironment,
  type SceneryReleases,
} from '../scripts/scenery/publish/github.ts'
import {
  airportLines,
  airportTag,
  listNumber,
  listTag,
  nextListNumber,
  parseListJson,
  planPublication,
  serializeList,
  type PublicationPlan,
} from '../scripts/scenery/publish/list.ts'
import { createDraftTracked, runCommand, type PublishContext } from '../scripts/scenery/publish.ts'
import {
  readPublicKey,
  sceneryKeyPath,
  signListJson,
  verifySignedList,
} from '../scripts/scenery/publish/signature.ts'
import type {
  ListedAirport,
  PublishedListRead,
  ReleaseAsset,
  ReleaseEntry,
  ReleaseState,
  ScannedAirport,
  SceneryFile,
  SceneryList,
  UploadFile,
} from '../scripts/scenery/publish/types.ts'
import { compareSceneryVersions, parseSceneryVersion } from '../scripts/scenery/publish/version.ts'

/** While `prefix` is set, removing a folder whose path holds it fails, as when another program uses it. */
const cleanup = vi.hoisted(() => ({ prefix: null as string | null, left: [] as string[] }))

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  const removeUnlessHeld: typeof actual.rmSync = (path, options) => {
    if (cleanup.prefix !== null && String(path).includes(cleanup.prefix)) {
      cleanup.left.push(String(path))
      throw new Error('EBUSY: folder in use')
    }
    actual.rmSync(path, options)
  }
  return { ...actual, rmSync: removeUnlessHeld, default: { ...actual, rmSync: removeUnlessHeld } }
})

function failOnWarning(line: string): void {
  throw new Error(`unexpected warning: ${line}`)
}

const REPO = resolve(__dirname, '..')
const TAURI_CLI = join(REPO, 'node_modules', '@tauri-apps', 'cli', 'tauri.js')
const PASSWORD = 'throwaway test password'
const REPO_SLUG = 'leftos/towercab-3d-scenery'
const RELEASES = 'https://github.com/leftos/towercab-3d-scenery/releases'
const LATEST_LIST = `${RELEASES}/latest/download/scenery-1.txt`
const CITIES = new Map([
  ['KDEN', 'Denver'],
  ['KLAX', 'Los Angeles'],
  ['KOAK', 'Oakland'],
  ['KSFO', 'San Francisco'],
])

const tempDirs: string[] = []
let keyDir: string
let keyPath: string
let otherKeyPath: string
let sceneryRoot: string
let airportsPath: string
let commandsNone: string

function makeTemp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function generateKey(path: string): void {
  const result = spawnSync(
    process.execPath,
    [TAURI_CLI, 'signer', 'generate', '--ci', '-p', PASSWORD, '-w', path],
    { cwd: REPO, encoding: 'utf8' },
  )
  if (result.status !== 0) throw new Error(`signer generate failed: ${result.stderr || result.stdout}`)
}

function sha256(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex')
}

function file(name: string, content: string): SceneryFile {
  return { name, size: Buffer.byteLength(content), sha256: sha256(content) }
}

function byName<T extends { name: string }>(a: T, b: T): number {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
}

function scanned(
  code: string,
  name: string,
  version = '1.0.0',
  contents: Record<string, string> = { 'manifest.json': '{}' },
): ScannedAirport {
  const files = Object.entries(contents)
    .map(([fileName, content]) => file(fileName, content))
    .sort(byName)
  const data: Record<string, Buffer> = {}
  for (const [fileName, content] of Object.entries(contents)) data[fileName] = Buffer.from(content)
  return { code, name, version, files, contents: data }
}

function listed(code: string, name: string, version: string, contents: Record<string, string>): ListedAirport {
  return { code, name, version, format: 1, files: Object.entries(contents).map(([n, c]) => file(n, c)).sort(byName) }
}

/** An airport as an earlier publication listed it: its tower differs from the one writeValidScenery writes. */
function listedBefore(code: string, name: string, version = '1.0.0'): ListedAirport {
  return listed(code, name, version, { 'manifest.json': manifest(code, ['tower.glb'], version), 'tower.glb': 'old-tower' })
}

/** The entry of an airport that did not change since the list. */
function listedAsScanned(airport: ScannedAirport): ListedAirport {
  const { code, name, version } = airport
  const files = airport.files.filter((entry) => entry.name !== 'card.webp')
  const picture = airport.files.find((entry) => entry.name === 'card.webp')
  if (!picture) throw new Error(`${code} has no picture`)
  return { code, name, version, format: 1, files, card: { size: picture.size, sha256: picture.sha256 } }
}

/** A WebP file of one chunk, whose header is right and whose picture data is `filler` zeros. */
function webp(chunkType: string, header: Buffer, filler = 0): Buffer {
  const data = Buffer.concat([header, Buffer.alloc(filler)])
  const out = Buffer.alloc(20 + data.length + (data.length % 2))
  out.write('RIFF', 0, 'latin1')
  out.writeUInt32LE(out.length - 8, 4)
  out.write(`WEBP${chunkType}`, 8, 'latin1')
  out.writeUInt32LE(data.length, 16)
  data.copy(out, 20)
  return out
}

function lossyWebp(width = 640, height = 360, filler = 0): Buffer {
  const header = Buffer.from([0, 0, 0, 0x9d, 0x01, 0x2a, 0, 0, 0, 0])
  header.writeUInt16LE(width, 6)
  header.writeUInt16LE(height, 8)
  return webp('VP8 ', header, filler)
}

function losslessWebp(width: number, height: number): Buffer {
  const header = Buffer.from([0x2f, 0, 0, 0, 0])
  header.writeUInt32LE((width - 1) | ((height - 1) << 14), 1)
  return webp('VP8L', header)
}

function extendedWebp(width: number, height: number): Buffer {
  const header = Buffer.alloc(10)
  header.writeUIntLE(width - 1, 4, 3)
  header.writeUIntLE(height - 1, 7, 3)
  return webp('VP8X', header)
}

/** The start of a file with its RIFF length set to match, as a header that ends early. */
function cutWebp(bytes: Buffer, length: number): Buffer {
  const cut = Buffer.from(bytes.subarray(0, length))
  cut.writeUInt32LE(length - 8, 4)
  return cut
}

function glbFromText(text: string, chunkType = 0x4e4f534a): Buffer {
  const raw = Buffer.from(text, 'utf8')
  const padded = Buffer.concat([raw, Buffer.alloc((4 - (raw.length % 4)) % 4, 0x20)])
  const out = Buffer.alloc(20 + padded.length)
  out.write('glTF', 0, 'latin1')
  out.writeUInt32LE(2, 4)
  out.writeUInt32LE(out.length, 8)
  out.writeUInt32LE(padded.length, 12)
  out.writeUInt32LE(chunkType, 16)
  padded.copy(out, 20)
  return out
}

function glb(json: unknown = { asset: { version: '2.0' } }): Buffer {
  return glbFromText(JSON.stringify(json))
}

function manifest(code: string, models: string[] = ['tower.glb'], version = '1.0.0'): string {
  return JSON.stringify({
    type: 'scenery',
    name: code,
    author: 'TowerCab 3D',
    version,
    airport: code,
    models: models.map((modelFile, at) => ({
      id: `model-${at}`,
      modelFile,
      position: { lat: 0, lon: 0 },
    })),
  })
}

function defaultFiles(code: string, version = '1.0.0'): Record<string, Buffer | string> {
  return { 'tower.glb': glb(), 'manifest.json': manifest(code, ['tower.glb'], version), 'card.webp': lossyWebp() }
}

function writeFolder(root: string, code: string, files: Record<string, Buffer | string>): string {
  const dir = join(root, code)
  mkdirSync(dir, { recursive: true })
  for (const [name, data] of Object.entries(files)) writeFileSync(join(dir, name), data)
  return dir
}

function writeValidScenery(codes: string[] = ['KSFO'], versions: Record<string, string> = {}): void {
  for (const code of codes) writeFolder(sceneryRoot, code, defaultFiles(code, versions[code]))
}

function signedListBytes(list: SceneryList): Buffer {
  const json = serializeList(list)
  const signature = signListJson(json, { keyPath, password: PASSWORD, repoRoot: REPO, warn: failOnWarning })
  return Buffer.concat([Buffer.from(signature, 'utf8'), json])
}

function flipped(bytes: Buffer): Buffer {
  const copy = Buffer.from(bytes)
  copy[copy.length - 2] ^= 1
  return copy
}

function releaseEntry(id: number, tag: string, draft: boolean, files: ReleaseAsset[] = []): ReleaseEntry {
  return { id, tag, draft, files }
}

type FakeRelease = Pick<ReleaseEntry, 'tag' | 'draft'> & { id?: number; contents?: Record<string, Buffer | string> }

/** Where a publication is stopped: right after the step, by a failure or by the end of the process. */
interface Stop {
  step: 'create' | 'publish' | 'download'
  tag: string
  killed: boolean
}

interface FakeOptions {
  releases?: FakeRelease[]
  publishedLists?: Record<string, Buffer>
  listReadErrors?: Record<string, string>
  tags?: string[]
  empty?: boolean
  /** The tag the create, delete and publish failures below are for; every tag when absent. */
  failTag?: string
  failCreateBefore?: string
  failCreateUnidentified?: string
  failCreateAfter?: string
  failListReleases?: string
  publishedOnCreateId?: number
  failDelete?: string
  failPublishDraft?: string
  failPublishPublic?: string
  failPublishUnreadable?: string
  stop?: Stop
  /** The tag the latest address answers with at first; the highest list when absent. */
  latest?: string | null
  /** How many reads of the latest address still answer the release before, after one is published as latest. */
  lateReads?: number
  onPublish?: (tag: string, fake: FakeReleases) => void
  corruptAssets?: (assets: ReleaseAsset[], tag: string) => ReleaseAsset[]
  mutateDownload?: (url: string) => Buffer | null
}

interface MadeDraft {
  tag: string
  title: string
  notes: string
  files: string[]
}

/** Serves a release's files at its own address once it is public, and /latest/ only from the one published as latest. */
class FakeReleases implements SceneryReleases {
  calls: string[] = []
  drafts: MadeDraft[] = []
  deletedIds: number[] = []
  private readonly options: FakeOptions
  private entries: ReleaseEntry[]
  private readonly uploads = new Map<number, Map<string, Buffer>>()
  private readonly publicFiles = new Map<string, Buffer>()
  private readonly tags: string[]
  private latestTag: string | null = null
  private latestBefore: string | null = null
  private lateReads = 0
  private stop: Stop | undefined
  private killed = false
  private readonly unreadableIds = new Set<number>()

  constructor(options: FakeOptions = {}) {
    this.options = options
    this.stop = options.stop
    this.tags = [...(options.tags ?? [])]
    this.entries = (options.releases ?? []).map((release, at) => {
      const contents = Object.entries(release.contents ?? {}).map(([name, data]) => ({ name, data: Buffer.from(data) }))
      for (const { name, data } of contents) this.publicFiles.set(`${RELEASES}/download/${release.tag}/${name}`, data)
      return {
        id: release.id ?? at + 1,
        tag: release.tag,
        draft: release.draft,
        files: contents.map(({ name, data }) => ({ name, size: data.length })),
      }
    })
    for (const [tag, bytes] of Object.entries(options.publishedLists ?? {})) {
      this.publicFiles.set(`${RELEASES}/download/${tag}/scenery-1.txt`, bytes)
    }
    const lists = this.entries.filter((entry) => !entry.draft && listNumber(entry.tag) !== null)
    lists.sort((a, b) => (listNumber(b.tag) ?? 0) - (listNumber(a.tag) ?? 0))
    this.latestTag = options.latest === undefined ? (lists[0]?.tag ?? null) : options.latest
  }

  /** Adds a release or a tag that another run made. */
  add(release: FakeRelease | string): void {
    if (typeof release === 'string') this.tags.push(release)
    else this.entries.push({ id: this.nextId(), tag: release.tag, draft: release.draft, files: [] })
  }

  /** Lets a new process use the same GitHub after a stop. */
  restart(): void {
    this.killed = false
  }

  private stopAt(step: Stop['step'], tag: string): void {
    if (this.stop?.step !== step || this.stop.tag !== tag) return
    this.killed = this.stop.killed
    this.stop = undefined
    throw new Error('stopped here')
  }

  private call(name: string): void {
    if (this.killed) throw new Error('the process has ended')
    this.calls.push(name)
  }

  get releases(): Array<{ tag: string; draft: boolean }> {
    return this.entries.map((entry) => ({ tag: entry.tag, draft: entry.draft }))
  }

  publicFile(url: string): Buffer | undefined {
    const latest = `${RELEASES}/latest/download/`
    if (!url.startsWith(latest)) return this.publicFiles.get(url)
    return this.publicFiles.get(`${RELEASES}/download/${this.latestTag}/${url.slice(latest.length)}`)
  }

  latestList(): SceneryList {
    const bytes = this.publicFile(LATEST_LIST)
    if (!bytes) throw new Error('no release was published as latest')
    return parseListJson(verifySignedList(bytes, readPublicKey(keyPath).keyLine))
  }

  async listReleases(): Promise<ReleaseEntry[]> {
    this.call('listReleases')
    if (this.options.failListReleases) throw new Error(this.options.failListReleases)
    return this.entries.map((entry) => ({ ...entry, files: entry.files.map((asset) => ({ ...asset })) }))
  }

  async repositoryIsEmpty(): Promise<boolean> {
    this.call('repositoryIsEmpty')
    return this.options.empty ?? false
  }

  async listTags(): Promise<string[]> {
    this.call('listTags')
    return [...this.tags]
  }

  async readPublishedList(entry: ReleaseEntry): Promise<PublishedListRead> {
    this.call(`readPublishedList:${entry.tag}`)
    const readError = this.options.listReadErrors?.[entry.tag]
    if (readError) throw new Error(readError)
    const bytes = this.publicFiles.get(`${RELEASES}/download/${entry.tag}/scenery-1.txt`)
    return bytes ? { kind: 'bytes', bytes } : { kind: 'missing' }
  }

  async createDraft(tag: string, title: string, notes: string, files: UploadFile[]): Promise<ReleaseEntry> {
    this.call(`createDraft:${tag}`)
    const { failCreateBefore, failCreateUnidentified, failCreateAfter, corruptAssets, publishedOnCreateId } =
      this.options
    if (failCreateBefore && this.failsFor(tag)) throw new Error(failCreateBefore)
    if (failCreateUnidentified && this.failsFor(tag)) throw new DraftLookupError(failCreateUnidentified)
    this.drafts.push({ tag, title, notes, files: files.map((upload) => upload.name) })
    const assets = files.map((upload) => ({ name: upload.name, size: readFileSync(upload.path).length }))
    const entry: ReleaseEntry = {
      id: this.nextId(),
      tag,
      draft: true,
      files: corruptAssets ? corruptAssets(assets, tag) : assets,
    }
    this.entries.push(entry)
    if (publishedOnCreateId !== undefined) {
      this.entries.push({ id: publishedOnCreateId, tag, draft: false, files: [] })
    }
    this.uploads.set(entry.id, new Map(files.map((upload) => [upload.name, readFileSync(upload.path)])))
    if (failCreateAfter && this.failsFor(tag)) throw new Error(failCreateAfter)
    this.stopAt('create', tag)
    return { ...entry, files: entry.files.map((asset) => ({ ...asset })) }
  }

  async publish(id: number, { latest }: { latest: boolean }): Promise<void> {
    this.call(`publish:${id}:latest=${latest}`)
    const entry = this.entries.find((item) => item.id === id)
    if (!entry) throw new Error(`no release with id ${id}`)
    const { failPublishDraft, failPublishPublic, failPublishUnreadable } = this.options
    if (failPublishDraft && this.failsFor(entry.tag)) throw new Error(failPublishDraft)
    if (failPublishUnreadable && this.failsFor(entry.tag)) {
      this.unreadableIds.add(id)
      throw new Error(failPublishUnreadable)
    }
    this.setPublished(entry, latest)
    this.options.onPublish?.(entry.tag, this)
    if (failPublishPublic && this.failsFor(entry.tag)) throw new Error(failPublishPublic)
    this.stopAt('publish', entry.tag)
  }

  async releaseState(id: number): Promise<ReleaseState> {
    this.call(`releaseState:${id}`)
    if (this.unreadableIds.has(id)) {
      const entry = this.entries.find((item) => item.id === id)
      throw new Error(`release ${entry ? entry.tag : id} could not be read`)
    }
    return this.stateOf(id)
  }

  async deleteDraft(id: number): Promise<void> {
    this.call('deleteDraft')
    const state = this.stateOf(id)
    const entry = this.entries.find((item) => item.id === id)
    if (state !== 'draft') throw new Error(`release ${entry ? entry.tag : id} is not a draft (${state})`)
    if (this.options.failDelete) throw new Error(this.options.failDelete)
    this.deletedIds.push(id)
    this.entries = this.entries.filter((item) => item.id !== id)
  }

  async downloadPublic(url: string): Promise<Buffer> {
    this.call(`downloadPublic:${url}`)
    const tag = url.startsWith(`${RELEASES}/download/`) ? url.slice(`${RELEASES}/download/`.length).split('/')[0] : ''
    this.stopAt('download', tag)
    const bytes = this.options.mutateDownload?.(url) ?? this.answer(url)
    if (!bytes) throw new Error(`no public file at ${url}`)
    return bytes
  }

  /** What the address gives now: the latest one may still give the release before. */
  private answer(url: string): Buffer | undefined {
    if (url !== LATEST_LIST || this.lateReads === 0) return this.publicFile(url)
    this.lateReads -= 1
    return this.publicFiles.get(`${RELEASES}/download/${this.latestBefore}/scenery-1.txt`)
  }

  private failsFor(tag: string): boolean {
    return this.options.failTag === undefined || this.options.failTag === tag
  }

  private nextId(): number {
    return this.entries.reduce((highest, entry) => Math.max(highest, entry.id), 0) + 1
  }

  private setPublished(published: ReleaseEntry, latest: boolean): void {
    this.entries = this.entries.map((entry) => (entry.id === published.id ? { ...entry, draft: false } : entry))
    for (const [name, bytes] of this.uploads.get(published.id) ?? []) {
      this.publicFiles.set(`${RELEASES}/download/${published.tag}/${name}`, bytes)
    }
    if (!latest) return
    this.latestBefore = this.latestTag
    this.lateReads = this.options.lateReads ?? 0
    this.latestTag = published.tag
  }

  private stateOf(id: number): ReleaseState {
    const entry = this.entries.find((item) => item.id === id)
    if (!entry) return 'missing'
    return entry.draft ? 'draft' : 'published'
  }
}

/** The public releases of a list: one per airport, in its order, then the list's own. */
function releasesOf(list: SceneryList): FakeRelease[] {
  const airports = list.airports.map((airport) => ({ tag: `${airport.code}-v${airport.version}`, draft: false }))
  return [...airports, { tag: `list-${list.release}`, draft: false }]
}

function fakeAfter(list: SceneryList, options: FakeOptions = {}): FakeReleases {
  return new FakeReleases({
    releases: releasesOf(list),
    publishedLists: { [`list-${list.release}`]: signedListBytes(list) },
    ...options,
  })
}

function deleteCommand(id: number): string {
  return `gh api -X DELETE repos/${REPO_SLUG}/releases/${id}`
}

/** What a failed creation says about a draft it found with the tag. */
function foundDraft(tag: string, id: number): string {
  return (
    `draft ${id} with tag ${tag} may belong to another publish; nothing was deleted; ` +
    `if no other publish is running, delete it with: ${deleteCommand(id)}`
  )
}

function versionsOf(list: SceneryList): Record<string, string> {
  return Object.fromEntries(list.airports.map((airport) => [airport.code, airport.version]))
}

const STARTING_CALLS = ['listReleases', 'repositoryIsEmpty', 'listTags']

/** The calls just before the draft of the list: another run may have published one meanwhile. */
const LOOK_AGAIN_CALLS = ['listReleases', 'listTags']
const NOT_PUBLISHED = 'the list was not published, so users see no change; run publish again to finish'
const CHECK_COMMAND = 'node scripts/scenery/publish.ts check'

function listUrl(release: number): string {
  return `${RELEASES}/download/list-${release}/scenery-1.txt`
}

/** The calls that publish one airport of the default files under release id `id`. */
function airportCalls(tag: string, id: number): string[] {
  return [
    `createDraft:${tag}`,
    `publish:${id}:latest=false`,
    `downloadPublic:${RELEASES}/download/${tag}/card.webp`,
    `downloadPublic:${RELEASES}/download/${tag}/manifest.json`,
    `downloadPublic:${RELEASES}/download/${tag}/tower.glb`,
  ]
}

interface ContextOptions {
  password?: string | null
  askPassword?: () => Promise<string>
  commandsPath?: string
  sceneryKey?: string
  confirmAnswer?: string
  confirmError?: string
  onConfirm?: () => void
}

function contextFor(fake: FakeReleases, options: ContextOptions = {}) {
  const out: string[] = []
  const error: string[] = []
  const confirmCalls: string[] = []
  const pauses: number[] = []
  const env: Record<string, string | undefined> = { TC3D_SCENERY_KEY: options.sceneryKey ?? keyPath }
  if (options.password !== null) env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD = options.password ?? PASSWORD
  const context: PublishContext = {
    env,
    releases: fake,
    out: (line) => {
      out.push(line)
    },
    error: (line) => {
      error.push(line)
    },
    confirm: async (question) => {
      confirmCalls.push(question)
      if (options.confirmError) throw new Error(options.confirmError)
      options.onConfirm?.()
      return options.confirmAnswer ?? 'publish'
    },
    askPassword: options.askPassword,
    pause: async (ms) => {
      pauses.push(ms)
    },
    sceneryRoot,
    airportsPath,
    commandsPath: options.commandsPath ?? commandsNone,
    repoRoot: REPO,
  }
  return { context, out, error, confirmCalls, pauses }
}

function checkError(root: string, cities = CITIES, files?: typeof NODE_SCENERY_FILES): string {
  try {
    checkScenery(root, cities, files)
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
  throw new Error('expected the scenery checks to refuse')
}

beforeAll(() => {
  keyDir = mkdtempSync(join(tmpdir(), 'tc3d-pub-keys-'))
  keyPath = join(keyDir, 'scenery.key')
  otherKeyPath = join(keyDir, 'other.key')
  generateKey(keyPath)
  generateKey(otherKeyPath)
})

afterAll(() => {
  rmSync(keyDir, { recursive: true, force: true })
})

beforeEach(() => {
  sceneryRoot = makeTemp('tc3d-pub-scenery-')
  airportsPath = join(makeTemp('tc3d-pub-airports-'), 'airports.json')
  writeFileSync(
    airportsPath,
    JSON.stringify({
      KDEN: { icao: 'KDEN', city: 'Denver' },
      KLAX: { icao: 'KLAX', city: 'Los Angeles' },
      KOAK: { icao: 'KOAK', city: 'Oakland' },
      KSFO: { icao: 'KSFO', city: 'San Francisco' },
    }),
  )
  commandsNone = join(makeTemp('tc3d-pub-cmd-'), 'commands.rs')
  writeFileSync(commandsNone, 'const PUBLIC_KEY: Option<&str> = None;\n')
})

afterEach(() => {
  cleanup.prefix = null
  tempDirs.push(...cleanup.left.splice(0))
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

describe('sceneryList', () => {
  const contents = { 'manifest.json': 'm', 'tower.glb': 'old' }
  const newContents = { 'manifest.json': 'm', 'tower.glb': 'new' }

  /** Plans against a previous list whose own releases are all public, plus `tags` and `releases`. */
  function planAfter(
    previous: SceneryList,
    current: ScannedAirport[],
    extra: { releases?: string[]; tags?: string[]; files?: Map<string, SceneryFile[]>; again?: boolean } = {},
  ): PublicationPlan {
    const tags = [...releasesOf(previous).map((release) => release.tag), ...(extra.releases ?? [])]
    const releases = tags.map((tag, at) => releaseEntry(at + 1, tag, false))
    const published = { releases, tags: [...tags, ...(extra.tags ?? [])], files: extra.files ?? new Map() }
    return planPublication(previous, current, published, extra.again ?? false)
  }

  it('sortsAirportsAndFilesAndWritesTheExactBytes', () => {
    const manifestFile = file('manifest.json', '{}')
    const towerFile = file('tower.glb', 'glb')
    const list: SceneryList = {
      release: 12,
      airports: [
        { code: 'KSFO', name: 'San Francisco', version: '1.10.0', format: 1, files: [towerFile, manifestFile] },
        { code: 'KDEN', name: 'Denver', version: '2.0.1', format: 1, files: [manifestFile] },
      ],
    }
    const expected = `{
  "release": 12,
  "airports": [
    {
      "code": "KDEN",
      "name": "Denver",
      "version": "2.0.1",
      "format": 1,
      "files": [
        {
          "name": "manifest.json",
          "size": 2,
          "sha256": "${manifestFile.sha256}"
        }
      ]
    },
    {
      "code": "KSFO",
      "name": "San Francisco",
      "version": "1.10.0",
      "format": 1,
      "files": [
        {
          "name": "manifest.json",
          "size": 2,
          "sha256": "${manifestFile.sha256}"
        },
        {
          "name": "tower.glb",
          "size": 3,
          "sha256": "${towerFile.sha256}"
        }
      ]
    }
  ]
}
`
    expect(serializeList(list).toString('utf8')).toBe(expected)
    expect(parseListJson(Buffer.from(expected, 'utf8'))).toEqual(JSON.parse(expected))
  })

  it('refusesAListEntryWhoseVersionBreaksTheRuleOrIsZero', () => {
    for (const version of ['1.0', 'v1.0.0', '01.0.0', '1.0.0-beta', '0.0.0', 1, undefined]) {
      const entry = { code: 'KSFO', name: 'San Francisco', version, format: 1, files: [] }
      const bytes = Buffer.from(JSON.stringify({ release: 1, airports: [entry] }))
      expect(() => parseListJson(bytes), String(version)).toThrow(/airports\[0\].*version/)
    }
  })

  it('namesTheTagsOfAirportsAndLists', () => {
    expect(airportTag('KSFO', '1.0.0')).toBe('KSFO-v1.0.0')
    expect(listTag(12)).toBe('list-12')
    expect(listNumber('list-12')).toBe(12)
    for (const other of ['r12', 'list-', 'list-x', 'list-012', 'KSFO-v1.0.0']) expect(listNumber(other)).toBeNull()
  })

  it('takesTheListNumberAboveEveryListTagReleaseAndTheVerifiedList', () => {
    const releases = [releaseEntry(1, 'list-3', false), releaseEntry(2, 'KSFO-v9.0.0', false)]
    const previous: SceneryList = { release: 7, airports: [] }
    expect(nextListNumber({ releases: [], tags: [] }, null)).toBe(1)
    expect(nextListNumber({ releases, tags: ['other', 'r40'] }, null)).toBe(4)
    expect(nextListNumber({ releases, tags: ['list-5'] }, null)).toBe(6)
    expect(nextListNumber({ releases, tags: ['list-5'] }, previous)).toBe(8)
  })

  it('plansEveryAirportOfAFirstPublicationAsNew', () => {
    const current = [
      scanned('KSFO', 'San Francisco', '1.2.0', { 'manifest.json': 'm', 'tower.glb': 't', 'base.glb': 'b' }),
      scanned('KDEN', 'Denver', '0.1.0', { 'manifest.json': 'm', 'tower.glb': 'd' }),
    ]
    const plan = planPublication(null, current, { releases: [], tags: [], files: new Map() }, false)
    expect(plan.nothingChanged).toBe(false)
    expect(plan.list.release).toBe(1)
    expect(plan.list.airports.map((a) => [a.code, a.version, a.format])).toEqual([
      ['KDEN', '0.1.0', 1],
      ['KSFO', '1.2.0', 1],
    ])
    expect(airportLines(plan.changed)).toEqual([
      'KDEN Denver new 0.1.0 (2 files)',
      'KSFO San Francisco new 1.2.0 (3 files)',
    ])
    const uploads = plan.changed.map((change) => (change.kind === 'release' ? change.files.map((f) => f.name) : []))
    expect(uploads).toEqual([
      ['manifest.json', 'tower.glb'],
      ['base.glb', 'manifest.json', 'tower.glb'],
    ])
  })

  it('takesTheRaisedVersionAndKeepsUnchangedEntries', () => {
    const previous: SceneryList = {
      release: 1,
      airports: [listed('KDEN', 'Denver', '1.4.0', contents), listed('KOAK', 'Oakland', '1.9.0', contents)],
    }
    const current = [scanned('KDEN', 'Denver', '1.4.0', contents), scanned('KOAK', 'Oakland', '1.10.0', newContents)]
    const plan = planAfter(previous, current)
    expect(plan.list.release).toBe(2)
    expect(plan.list.airports[0]).toEqual(previous.airports[0])
    expect(versionsOf(plan.list)).toEqual({ KDEN: '1.4.0', KOAK: '1.10.0' })
    expect(airportLines(plan.changed)).toEqual(['KOAK Oakland 1.9.0 -> 1.10.0 (2 files)'])
    expect(plan.warnings).toEqual([])
  })

  it('refusesAChangedAirportWithTheSameOrALowerVersionAndNamesAllInOneError', () => {
    const previous: SceneryList = {
      release: 1,
      airports: [
        listed('KDEN', 'Denver', '1.0.0', contents),
        listed('KOAK', 'Oakland', '1.10.0', contents),
        listed('KSFO', 'San Francisco', '1.0.0', contents),
        listed('KLAX', 'Los Angeles', '1.0.0', contents),
      ],
    }
    const current = [
      scanned('KDEN', 'Denver', '1.1.0', newContents),
      scanned('KOAK', 'Oakland', '1.9.0', newContents),
      scanned('KSFO', 'San Francisco', '1.0.0', newContents),
    ]
    expect(() => planAfter(previous, current)).toThrow(
      new Error(
        [
          'KLAX (Los Angeles) is in the previous list but has no folder in scenery/',
          'KOAK is 1.9.0, lower than the published 1.10.0; raise its version',
          'KSFO changed since 1.0.0; raise its version',
        ].join('\n'),
      ),
    )
  })

  it('refusesAVersionWhoseTagIsPublicWithOtherFilesOrUsedWithoutARelease', () => {
    const previous: SceneryList = { release: 1, airports: [listed('KSFO', 'San Francisco', '1.0.0', contents)] }
    const current = [
      scanned('KSFO', 'San Francisco', '1.1.0', newContents),
      scanned('KOAK', 'Oakland', '1.0.0', contents),
    ]
    const files = new Map([['KSFO-v1.1.0', [file('extra.glb', 'e'), file('manifest.json', 'm'), file('tower.glb', 'old')]]])
    expect(() => planAfter(previous, current, { releases: ['KSFO-v1.1.0'], tags: ['KOAK-v1.0.0'], files })).toThrow(
      new Error(
        'KOAK-v1.0.0 is already used by a tag without a release; raise the version\n' +
          'KSFO-v1.1.0 is already public with other files (extra.glb, tower.glb); raise the version',
      ),
    )
  })

  it('refusesAnUnchangedAirportWhoseReleaseIsGone', () => {
    const previous: SceneryList = { release: 1, airports: [listed('KSFO', 'San Francisco', '1.0.0', contents)] }
    const current = [scanned('KSFO', 'San Francisco', '1.0.0', contents)]
    const published = { releases: [releaseEntry(1, 'list-1', false)], tags: ['list-1', 'KSFO-v1.0.0'], files: new Map() }
    for (const again of [false, true]) {
      expect(() => planPublication(previous, current, published, again)).toThrow(
        new Error('KSFO is unchanged, but its release KSFO-v1.0.0 is not published; raise its version'),
      )
    }
  })

  it('warnsOfAHigherPublicVersionThatTheListDoesNotNameAndGoesOn', () => {
    const previous: SceneryList = {
      release: 1,
      airports: [listed('KOAK', 'Oakland', '1.0.0', contents), listed('KSFO', 'San Francisco', '1.0.0', contents)],
    }
    const current = [
      scanned('KOAK', 'Oakland', '1.0.0', contents),
      scanned('KSFO', 'San Francisco', '1.1.0', newContents),
    ]
    const releases = ['KSFO-v1.0.5', 'KSFO-v9.0.0', 'KSFO-v10.0.0', 'KOAK-v1.0.1', 'KOAK-vnext']
    const plan = planAfter(previous, current, { releases })
    expect(versionsOf(plan.list)).toEqual({ KOAK: '1.0.0', KSFO: '1.1.0' })
    expect(plan.warnings).toEqual([
      'warning: KOAK-v1.0.1 is public but not in the list; the list names KOAK 1.0.0',
      'warning: KSFO-v10.0.0 is public but not in the list; the list names KSFO 1.1.0',
    ])
  })

  it('changesOnlyTheListWhenOnlyTheNameChanged', () => {
    const previous: SceneryList = { release: 1, airports: [listed('KSFO', 'San Francisco', '1.0.0', contents)] }
    const plan = planAfter(previous, [scanned('KSFO', 'San Francisco Bay', '1.0.0', contents)])
    expect(plan.nothingChanged).toBe(false)
    expect(plan.list).toEqual({
      release: 2,
      airports: [{ ...previous.airports[0], name: 'San Francisco Bay' }],
    })
    expect(plan.changed).toEqual([{ kind: 'name', code: 'KSFO', name: 'San Francisco Bay' }])
    expect(airportLines(plan.changed)).toEqual(['KSFO San Francisco Bay: name only'])
  })

  it('listsTheCardApartFromTheFilesWithItsSizeAndHashAndUploadsIt', () => {
    writeValidScenery(['KSFO'])
    const plan = planPublication(null, checkScenery(sceneryRoot, CITIES), { releases: [], tags: [], files: new Map() }, false)
    const [entry] = plan.list.airports
    const card = { size: lossyWebp().length, sha256: sha256(lossyWebp()) }
    expect(entry.card).toEqual(card)
    expect(entry.files.map((listedFile) => listedFile.name)).toEqual(['manifest.json', 'tower.glb'])
    expect(JSON.parse(plan.listBytes.toString('utf8')).airports[0].card).toEqual(card)
    expect(parseListJson(plan.listBytes)).toEqual(plan.list)
    const uploads = plan.changed.flatMap((change) => (change.kind === 'release' ? change.files : []))
    expect(uploads.map((upload) => upload.name)).toEqual(['card.webp', 'manifest.json', 'tower.glb'])
  })

  it('refusesAChangedCardWithTheSameVersion', () => {
    writeValidScenery(['KSFO'])
    const previous: SceneryList = { release: 1, airports: checkScenery(sceneryRoot, CITIES).map(listedAsScanned) }
    writeFolder(sceneryRoot, 'KSFO', { 'card.webp': lossyWebp(640, 360, 2) })
    expect(() => planAfter(previous, checkScenery(sceneryRoot, CITIES))).toThrow(
      new Error('KSFO changed since 1.0.0; raise its version'),
    )
  })

  it('publishesNothingWhenNothingChanged', async () => {
    writeValidScenery(['KSFO'])
    const current = checkScenery(sceneryRoot, CITIES)
    const previous: SceneryList = { release: 1, airports: current.map(listedAsScanned) }
    const plan = planAfter(previous, current)
    expect(plan.nothingChanged).toBe(true)
    expect(plan.changed).toEqual([])
    expect(plan.listBytes).toEqual(serializeList(previous))

    const fake = fakeAfter(previous)
    const { context, out, confirmCalls } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(0)
    expect(out).toEqual(['nothing to publish'])
    expect(fake.calls).toEqual([...STARTING_CALLS, 'readPublishedList:list-1'])
    expect(confirmCalls).toEqual([])
  })
})

describe('sceneryChecks', () => {
  it('refusesAirportCodesThatAreNotThreeOrFourCapitalsOrDigitsOrAreDeviceNames', () => {
    expect(isAirportCode('KSFO')).toBe(true)
    expect(isAirportCode('K1A')).toBe(true)
    expect(isAirportCode('KS')).toBe(false)
    expect(isAirportCode('KSFOX')).toBe(false)
    expect(isAirportCode('ksfo')).toBe(false)
    expect(isAirportCode('KS-O')).toBe(false)
    for (const device of ['CON', 'PRN', 'AUX', 'NUL', 'COM0', 'COM9', 'LPT0', 'LPT9']) {
      expect({ device, ok: isAirportCode(device) }).toEqual({ device, ok: false })
    }
  })

  it('refusesASceneryFolderWithoutAManifest', () => {
    writeFolder(sceneryRoot, 'KSFO', { 'tower.glb': glb() })
    expect(checkError(sceneryRoot)).toMatch(/KSFO: no manifest\.json/)
  })

  it('refusesASceneryFolderWithoutAModel', () => {
    writeFolder(sceneryRoot, 'KSFO', { 'manifest.json': manifest('KSFO', []) })
    expect(checkError(sceneryRoot)).toMatch(/KSFO: no \.glb model file/)
  })

  it('refusesModelFileNamesWithUppercaseOrOtherCharacters', () => {
    writeFolder(sceneryRoot, 'KSFO', {
      'Tower.glb': glb(),
      'manifest.json': manifest('KSFO', ['Tower.glb']),
    })
    expect(checkError(sceneryRoot)).toMatch(/Tower\.glb: not a model file name/)
  })

  it('refusesModelFileNamesThatAreDeviceNames', () => {
    writeFolder(sceneryRoot, 'KSFO', {
      'con.glb': glb(),
      'manifest.json': manifest('KSFO', ['con.glb']),
    })
    expect(checkError(sceneryRoot)).toMatch(/con\.glb: con is a Windows device name/)
  })

  it('refusesUnexpectedFilesInASceneryFolder', () => {
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'notes.txt': 'hello' })
    expect(checkError(sceneryRoot)).toMatch(/KSFO: notes\.txt: unexpected file/)
  })

  it('refusesFoldersAndLinksInASceneryFolder', () => {
    const dir = writeFolder(sceneryRoot, 'KSFO', defaultFiles('KSFO'))
    mkdirSync(join(dir, 'extra'))
    expect(checkError(sceneryRoot)).toMatch(/KSFO: extra: folders are not allowed/)
    rmSync(join(dir, 'extra'), { recursive: true, force: true })
    symlinkSync(sceneryRoot, join(dir, 'linked'), 'junction')
    expect(checkError(sceneryRoot)).toMatch(/KSFO: linked: (links|folders) are not allowed/)
  })

  it('refusesAnEmptyFile', () => {
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'tower.glb': Buffer.alloc(0) })
    expect(checkError(sceneryRoot)).toMatch(/KSFO: tower\.glb: file is empty/)
  })

  it('refusesAFileLargerThanOneHundredMb', () => {
    writeFolder(sceneryRoot, 'KSFO', defaultFiles('KSFO'))
    const tooLarge = { length: 100 * 1024 * 1024 + 1 } as unknown as Buffer
    const files = {
      ...NODE_SCENERY_FILES,
      readFileSync(path: string) {
        return path.endsWith('tower.glb') ? tooLarge : NODE_SCENERY_FILES.readFileSync(path)
      },
    }
    expect(checkError(sceneryRoot, CITIES, files)).toMatch(/KSFO: tower\.glb: file is larger than 100 MB/)
  })

  it('takesTheListedSizesFromTheBytesReadNotLstat', () => {
    const model = glb()
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'tower.glb': model })
    const lying = {
      ...NODE_SCENERY_FILES,
      lstatSync(path: string) {
        const real = lstatSync(path)
        return {
          isDirectory: () => real.isDirectory(),
          isFile: () => real.isFile(),
          isSymbolicLink: () => real.isSymbolicLink(),
          size: 999999,
        }
      },
    }
    const airports = checkScenery(sceneryRoot, CITIES, lying)
    const tower = airports[0].files.find((fileInfo) => fileInfo.name === 'tower.glb')
    expect(tower?.size).toBe(model.length)
    expect(tower?.size).not.toBe(999999)
  })

  it('refusesAManifestThatDoesNotParse', () => {
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'manifest.json': '{' })
    expect(checkError(sceneryRoot)).toMatch(/KSFO: manifest\.json: does not parse/)
  })

  it('refusesAManifestWithAnotherType', () => {
    const other = JSON.parse(manifest('KSFO')) as Record<string, unknown>
    other.type = 'other'
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'manifest.json': JSON.stringify(other) })
    expect(checkError(sceneryRoot)).toMatch(/manifest\.json: type is "other", expected "scenery"/)
  })

  it('refusesAManifestForAnotherAirport', () => {
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'manifest.json': manifest('KLAX') })
    expect(checkError(sceneryRoot)).toMatch(/manifest\.json: airport is "KLAX", expected "KSFO"/)
  })

  it('refusesAManifestVersionThatIsNotThreeNumbers', () => {
    const raw = JSON.parse(manifest('KSFO')) as Record<string, unknown>
    raw.version = '1.10'
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'manifest.json': JSON.stringify(raw) })
    expect(checkError(sceneryRoot)).toMatch(
      /KSFO: manifest\.json: version is "1\.10", expected three numbers such as 1\.0\.0/,
    )
  })

  it('refusesTheDevCopysZeroVersion', () => {
    const raw = JSON.parse(manifest('KSFO')) as Record<string, unknown>
    raw.version = '0.0.0'
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'manifest.json': JSON.stringify(raw) })
    expect(checkError(sceneryRoot)).toMatch(/KSFO: manifest\.json: version 0\.0\.0 is the dev copy's; raise it/)
  })

  it('refusesAManifestModelThatNamesNoFileOfTheFolder', () => {
    writeFolder(sceneryRoot, 'KSFO', {
      ...defaultFiles('KSFO'),
      'manifest.json': manifest('KSFO', ['missing.glb']),
    })
    expect(checkError(sceneryRoot)).toMatch(/missing\.glb, which is not a \.glb of the folder/)
  })

  it('refusesAModelFileThatIsNotAGlbOfTheFolder', () => {
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'manifest.json': manifest('KSFO', ['tower.gltf']) })
    expect(checkError(sceneryRoot)).toMatch(/tower\.gltf, which is not a \.glb of the folder/)
  })

  it('reportsTheAppsManifestJudgeErrorsAlongsideTheOthers', () => {
    const raw = JSON.parse(manifest('KSFO')) as { models: Record<string, unknown>[] }
    delete raw.models[0].position
    const bare = { type: 'scenery', airport: 'KSFO', models: raw.models }
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'manifest.json': JSON.stringify(bare) })
    const message = checkError(sceneryRoot)
    expect(message).toMatch(/KSFO: manifest\.json: name: missing, must be text/)
    expect(message).toMatch(/KSFO: manifest\.json: models\[0\]\.position: missing, must be an object/)
  })

  it('refusesAModelThatTheManifestDoesNotUse', () => {
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'extra.glb': glb() })
    expect(checkError(sceneryRoot)).toMatch(/extra\.glb: is not used by manifest\.json/)
  })

  it('refusesAGlbWithBadMagic', () => {
    const bad = glb()
    bad.write('BAD!', 0, 'latin1')
    writeFolder(sceneryRoot, 'KSFO', { 'manifest.json': manifest('KSFO'), 'tower.glb': bad })
    expect(checkError(sceneryRoot)).toMatch(/tower\.glb: magic is "BAD!", expected "glTF"/)
  })

  it('refusesAGlbWithAnotherVersion', () => {
    const bad = glb()
    bad.writeUInt32LE(1, 4)
    writeFolder(sceneryRoot, 'KSFO', { 'manifest.json': manifest('KSFO'), 'tower.glb': bad })
    expect(checkError(sceneryRoot)).toMatch(/tower\.glb: glTF version is 1, expected 2/)
  })

  it('refusesAGlbWhoseLengthFieldDoesNotEqualItsSize', () => {
    const bad = glb()
    bad.writeUInt32LE(bad.length + 4, 8)
    writeFolder(sceneryRoot, 'KSFO', { 'manifest.json': manifest('KSFO'), 'tower.glb': bad })
    expect(checkError(sceneryRoot)).toMatch(/tower\.glb: header length \d+ does not equal the file size \d+/)
  })

  it('refusesAGlbWhoseFirstChunkIsNotJson', () => {
    writeFolder(sceneryRoot, 'KSFO', {
      'manifest.json': manifest('KSFO'),
      'tower.glb': glbFromText('{"asset":{}}', 0x004e4942),
    })
    expect(checkError(sceneryRoot)).toMatch(/tower\.glb: first chunk is not JSON/)
  })

  it('refusesAGlbWhoseJsonChunkDoesNotParse', () => {
    writeFolder(sceneryRoot, 'KSFO', { 'manifest.json': manifest('KSFO'), 'tower.glb': glbFromText('{') })
    expect(checkError(sceneryRoot)).toMatch(/tower\.glb: JSON chunk does not parse/)
  })

  it('refusesAnExternalBufferUri', () => {
    writeFolder(sceneryRoot, 'KSFO', {
      'manifest.json': manifest('KSFO'),
      'tower.glb': glb({ asset: { version: '2.0' }, buffers: [{ uri: 'https://example.com/model.bin' }] }),
    })
    expect(checkError(sceneryRoot)).toMatch(/tower\.glb: buffers\[0\] has an external uri/)
  })

  it('refusesAnExternalImageUri', () => {
    writeFolder(sceneryRoot, 'KSFO', {
      'manifest.json': manifest('KSFO'),
      'tower.glb': glb({ asset: { version: '2.0' }, images: [{ uri: 'texture.png' }] }),
    })
    expect(checkError(sceneryRoot)).toMatch(/tower\.glb: images\[0\] has an external uri/)
  })

  it('acceptsDataUrisAndReturnsEachModelWithItsHash', () => {
    const model = glb({
      asset: { version: '2.0' },
      buffers: [{ uri: 'data:application/gltf-buffer;base64,AAAA' }],
      images: [{ uri: 'data:image/png;base64,AAAA' }],
    })
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'tower.glb': model })
    const airports = checkScenery(sceneryRoot, CITIES)
    expect(airports).toHaveLength(1)
    expect(airports[0].code).toBe('KSFO')
    expect(airports[0].name).toBe('San Francisco')
    expect(airports[0].files).toEqual([
      { name: 'card.webp', size: lossyWebp().length, sha256: sha256(lossyWebp()) },
      { name: 'manifest.json', size: Buffer.byteLength(manifest('KSFO')), sha256: sha256(manifest('KSFO')) },
      { name: 'tower.glb', size: model.length, sha256: sha256(model) },
    ])
  })

  it('acceptsACardOfTheRightSizeInEachKindOfWebp', () => {
    const atTheLimit = lossyWebp(640, 360, 150 * 1024 - 30)
    expect(atTheLimit).toHaveLength(150 * 1024)
    for (const picture of [lossyWebp(), losslessWebp(640, 360), extendedWebp(640, 360), atTheLimit]) {
      writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'card.webp': picture })
      const [airport] = checkScenery(sceneryRoot, CITIES)
      expect(airport.contents['card.webp'].equals(picture)).toBe(true)
    }
  })

  it('refusesASceneryFolderWithoutACard', () => {
    const { 'card.webp': _card, ...others } = defaultFiles('KSFO')
    writeFolder(sceneryRoot, 'KSFO', others)
    expect(checkError(sceneryRoot)).toBe(
      'scenery checks failed:\nKSFO: no card.webp, the WebP picture of 640 by 360 for the scenery screen',
    )
  })

  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)])
  it.each([
    ['641 wide', lossyWebp(641, 360), 'is 641 by 360, expected 640 by 360'],
    ['641 wide without loss', losslessWebp(641, 360), 'is 641 by 360, expected 640 by 360'],
    ['361 high with an extended header', extendedWebp(640, 361), 'is 640 by 361, expected 640 by 360'],
    ['PNG bytes under the name', png, 'is not a WebP file'],
    ['over 150 KB', lossyWebp(640, 360, 150 * 1024 - 28), 'is 153602 bytes, over the limit of 153600 (150 KB)'],
    ['a file cut short', lossyWebp(640, 360, 100).subarray(0, 60), 'has 60 bytes, but its header says 130'],
    ['a header that ends early', cutWebp(lossyWebp(), 28), 'has no WebP header that gives its size'],
    ['less than the name of the format', lossyWebp().subarray(0, 10), 'is not a WebP file'],
  ])('refusesACardThatIsWrong: %s', (_what, picture, reason) => {
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'card.webp': picture })
    expect(checkError(sceneryRoot)).toBe(`scenery checks failed:\nKSFO: card.webp: ${reason}`)
  })

  it('reportsTwoBadFoldersTogether', () => {
    writeFolder(sceneryRoot, 'KDEN', { ...defaultFiles('KDEN'), 'manifest.json': '{' })
    const bad = glb()
    bad.write('BAD!', 0, 'latin1')
    writeFolder(sceneryRoot, 'KLAX', { 'manifest.json': manifest('KLAX'), 'tower.glb': bad })
    writeFolder(sceneryRoot, 'KSFO', defaultFiles('KSFO'))
    const message = checkError(sceneryRoot)
    expect(message).toMatch(/KDEN: manifest\.json: does not parse/)
    expect(message).toMatch(/KLAX: tower\.glb: magic is "BAD!"/)
    expect(message).not.toMatch(/KSFO:/)
  })

  it('readsTheVersionFromTheManifestBytesItHashes', () => {
    const raw = JSON.parse(manifest('KSFO')) as Record<string, unknown>
    raw.version = '2.3.4'
    const text = JSON.stringify(raw)
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'manifest.json': text })
    const airports = checkScenery(sceneryRoot, CITIES)
    expect(airports[0].version).toBe('2.3.4')
    const manifestFile = airports[0].files.find((fileInfo) => fileInfo.name === 'manifest.json')
    expect(manifestFile).toEqual({ name: 'manifest.json', size: Buffer.byteLength(text), sha256: sha256(text) })
  })

  it('refusesAnIcaoMissingFromAirportsJson', () => {
    writeFolder(sceneryRoot, 'KZZZ', { 'manifest.json': manifest('KZZZ'), 'tower.glb': glb() })
    expect(checkError(sceneryRoot)).toMatch(/KZZZ: no city for KZZZ in airports\.json/)
  })

  it('refusesAnIcaoWithNoCity', () => {
    writeFolder(sceneryRoot, 'KSFO', defaultFiles('KSFO'))
    const cities = new Map(CITIES)
    cities.set('KSFO', '')
    expect(checkError(sceneryRoot, cities)).toMatch(/KSFO: no city for KSFO in airports\.json/)
  })

  it('loadsAirportCitiesFromTheAirportsJsonFormat', () => {
    const cities = loadCities(
      JSON.stringify({
        KSFO: { icao: 'KSFO', city: 'San Francisco' },
        KDEN: { icao: 'KDEN', city: 'Denver' },
        KLAX: { icao: 'KLAX' },
      }),
    )
    expect(cities.get('KSFO')).toBe('San Francisco')
    expect(cities.get('KDEN')).toBe('Denver')
    expect(cities.get('KLAX')).toBe('')
  })
})

describe('sceneryVersions', () => {
  interface VersionCases {
    allowed: string[]
    refused: string[]
    ordered: string[]
  }

  function versionCases(): VersionCases {
    const path = join(__dirname, '..', 'src-tauri', 'src', 'scenery', 'fixtures', 'versions.json')
    return JSON.parse(readFileSync(path, 'utf8')) as VersionCases
  }

  it('acceptsAndRefusesEveryRowOfVersionsJson', () => {
    const cases = versionCases()
    const badAllowed = cases.allowed.filter((text) => parseSceneryVersion(text) === null)
    const badRefused = cases.refused.filter((text) => parseSceneryVersion(text) !== null)
    expect(badAllowed).toEqual([])
    expect(badRefused).toEqual([])
    for (const value of [1, null, undefined, {}, ['1.0.0'], true]) {
      expect(parseSceneryVersion(value)).toBeNull()
    }
  })

  it('ordersTheOrderedRowsStrictlyRisingInBothDirections', () => {
    const cases = versionCases()
    const parsed = cases.ordered.map((text) => parseSceneryVersion(text)!)
    for (const [at, version] of parsed.entries()) {
      expect(compareSceneryVersions(version, version)).toBe(0)
      for (let next = at + 1; next < parsed.length; next++) {
        expect(compareSceneryVersions(version, parsed[next])).toBeLessThan(0)
        expect(compareSceneryVersions(parsed[next], version)).toBeGreaterThan(0)
      }
    }
    expect(cases.ordered.indexOf('1.9.0')).toBeLessThan(cases.ordered.indexOf('1.10.0'))
    expect(cases.ordered.indexOf('1.0.9')).toBeLessThan(cases.ordered.indexOf('1.0.10'))
  })
})

describe('sceneryRefusalsThroughTheFlow', () => {
  it('refusesALeftOverDraftWithItsTagIdAndDeleteCommand', async () => {
    writeValidScenery()
    const fake = new FakeReleases({ releases: [{ id: 7, tag: 'KSFO-v1.0.0', draft: true }] })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    const text = error.join('\n')
    expect(text).toContain('draft release KSFO-v1.0.0 (id 7) exists')
    expect(text).toContain(`gh api -X DELETE repos/${REPO_SLUG}/releases/7`)
    expect(text).toContain('no other publish is running')
    expect(fake.calls).toEqual(['listReleases'])
  })

  it('refusesAPreviousListWithABrokenSignature', async () => {
    writeValidScenery()
    const previous: SceneryList = { release: 1, airports: [listedBefore('KSFO', 'San Francisco')] }
    const fake = fakeAfter(previous, { publishedLists: { 'list-1': flipped(signedListBytes(previous)) } })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(error.join('\n')).toMatch(/signature does not match the signed bytes/)
    expect(fake.calls).toEqual([...STARTING_CALLS, 'readPublishedList:list-1'])
  })

  it('refusesAnAirportThatVanishedFromScenery', async () => {
    writeValidScenery(['KSFO'], { KSFO: '1.1.0' })
    const previous: SceneryList = {
      release: 1,
      airports: [listedBefore('KSFO', 'San Francisco'), listedBefore('KLAX', 'Los Angeles')],
    }
    const fake = fakeAfter(previous)
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(error.join('\n')).toContain('KLAX (Los Angeles)')
    expect(error.join('\n')).toMatch(/no folder in scenery/)
    expect(fake.calls).toEqual([...STARTING_CALLS, 'readPublishedList:list-1'])
  })

  it('stopsTheWholePublicationForOneAirportThatWasNotRaisedBeforeAskingForThePassword', async () => {
    writeValidScenery(['KDEN', 'KOAK', 'KSFO'], { KDEN: '1.1.0', KSFO: '1.1.0' })
    const previous: SceneryList = {
      release: 1,
      airports: [
        listedBefore('KDEN', 'Denver'),
        listedBefore('KOAK', 'Oakland'),
        listedBefore('KSFO', 'San Francisco'),
      ],
    }
    const fake = fakeAfter(previous)
    let asked = 0
    const { context, out, error, confirmCalls } = contextFor(fake, {
      password: null,
      askPassword: async () => {
        asked += 1
        return PASSWORD
      },
    })
    const code = await runCommand(['publish'], context)
    expect(code).toBe(1)
    expect(error.at(-1)).toBe('publish: KOAK changed since 1.0.0; raise its version')
    expect(asked).toBe(0)
    expect(confirmCalls).toEqual([])
    expect(out).toEqual([])
    expect(fake.drafts).toEqual([])
    expect(fake.calls).toEqual([...STARTING_CALLS, 'readPublishedList:list-1'])
  })

  it('refusesABadManifestVersionBeforeTheKeyOrAReleaseCallIsTouched', async () => {
    const refusals = [
      ['1.10', /KSFO: manifest\.json: version is "1\.10", expected three numbers such as 1\.0\.0/],
      ['0.0.0', /KSFO: manifest\.json: version 0\.0\.0 is the dev copy's; raise it/],
    ] as const
    for (const [version, expected] of refusals) {
      writeValidScenery()
      const raw = JSON.parse(manifest('KSFO')) as Record<string, unknown>
      raw.version = version
      writeFileSync(join(sceneryRoot, 'KSFO', 'manifest.json'), JSON.stringify(raw))
      const fake = new FakeReleases()
      const missingKey = join(makeTemp('tc3d-pub-cmd-'), 'commands.rs')
      const unreadableKey = join(makeTemp('tc3d-pub-missing-key-'), 'scenery.key')
      const { context, error } = contextFor(fake, { commandsPath: missingKey, sceneryKey: unreadableKey })
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      const text = error.join('\n')
      expect(text).toMatch(expected)
      expect(text).not.toMatch(/ENOENT|PUBLIC_KEY|no public key/)
      expect(fake.calls).toEqual([])
    }
  })

  it('refusesWhenTheAppPublicKeyDiffers', async () => {
    writeValidScenery()
    const commands = join(makeTemp('tc3d-pub-cmd-'), 'commands.rs')
    writeFileSync(commands, 'const PUBLIC_KEY: Option<&str> = Some("RWQanotherkey");\n')
    const fake = new FakeReleases()
    const { context, error } = contextFor(fake, { commandsPath: commands })
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(error.join('\n')).toContain('PUBLIC_KEY')
    expect(error.join('\n')).toContain('app would reject the list')
    expect(fake.calls).toEqual([])
  })
})

describe('scenerySigning', () => {
  it('signsWithARealThrowawayKeyAndVerifiesTheDecodedSignature', () => {
    const json = Buffer.from('{"release":1,"airports":[]}\n')
    const signature = signListJson(json, { keyPath, password: PASSWORD, repoRoot: REPO, warn: failOnWarning })
    const lines = signature.split('\n')
    expect(lines).toHaveLength(5)
    expect(lines[4]).toBe('')
    expect(lines[0]).toMatch(/^untrusted comment: /)
    expect(lines[2]).toMatch(/^trusted comment: /)
    expect(signature.endsWith('\n')).toBe(true)
    const publicKey = readPublicKey(keyPath)
    expect(verifySignedList(Buffer.concat([Buffer.from(signature, 'utf8'), json]), publicKey.keyLine)).toEqual(json)
    expect(sceneryKeyPath({ TC3D_SCENERY_KEY: keyPath })).toBe(resolve(keyPath))
    expect(sceneryKeyPath({}, join('C:', 'Users', 'owner'))).toBe(
      join('C:', 'Users', 'owner', '.tauri', 'towercab-3d-scenery.key'),
    )
  })

  it('refusesAJsonByteFlippedAfterSigning', () => {
    const json = Buffer.from('{"release":1,"airports":[]}\n')
    const signature = signListJson(json, { keyPath, password: PASSWORD, repoRoot: REPO, warn: failOnWarning })
    const signed = Buffer.concat([Buffer.from(signature, 'utf8'), json])
    signed[signed.length - 2] ^= 1
    expect(() => verifySignedList(signed, readPublicKey(keyPath).keyLine)).toThrow(
      /signature does not match the signed bytes/,
    )
  })

  it('refusesATrustedCommentByteFlippedAfterSigning', () => {
    const json = Buffer.from('{"release":1,"airports":[]}\n')
    const signature = signListJson(json, { keyPath, password: PASSWORD, repoRoot: REPO, warn: failOnWarning })
    const lines = signature.split('\n')
    lines[2] = lines[2].replace(/\d/, (digit) => (digit === '9' ? '8' : String(Number(digit) + 1)))
    const changed = Buffer.concat([Buffer.from(`${lines.join('\n')}`, 'utf8'), json])
    expect(() => verifySignedList(changed, readPublicKey(keyPath).keyLine)).toThrow(
      /trusted comment signature does not match/,
    )
  })

  it('refusesASignatureMadeWithAnotherKey', () => {
    const json = Buffer.from('{"release":1,"airports":[]}\n')
    const signature = signListJson(json, { keyPath: otherKeyPath, password: PASSWORD, repoRoot: REPO, warn: failOnWarning })
    const signed = Buffer.concat([Buffer.from(signature, 'utf8'), json])
    expect(() => verifySignedList(signed, readPublicKey(keyPath).keyLine)).toThrow(/different key id/)
  })

  it('refusesALegacySignatureAlgorithm', () => {
    const json = Buffer.from('{"release":1,"airports":[]}\n')
    const signature = signListJson(json, { keyPath, password: PASSWORD, repoRoot: REPO, warn: failOnWarning })
    const lines = signature.split('\n')
    const raw = Buffer.from(lines[1], 'base64')
    raw.write('Ed', 0, 'latin1')
    lines[1] = raw.toString('base64')
    const signed = Buffer.concat([Buffer.from(lines.join('\n'), 'utf8'), json])
    expect(() => verifySignedList(signed, readPublicKey(keyPath).keyLine)).toThrow(/legacy Ed algorithm/)
  })

  it('keepsThePasswordOutOfOutputEvenWhenSigningFailsWithAWrongOne', async () => {
    const wrong = `${PASSWORD} wrong`
    expect(() => signListJson(Buffer.from('{}'), { keyPath, password: wrong, repoRoot: REPO, warn: failOnWarning })).toThrow(
      /signing failed|incorrect/,
    )
    writeValidScenery()
    const fake = new FakeReleases()
    const { context, out, error } = contextFor(fake, { password: wrong })
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    const combined = [...out, ...error].join('\n')
    expect(combined).toMatch(/signing failed/)
    expect(combined).not.toContain(wrong)
    expect(fake.calls).toEqual(['listReleases', 'repositoryIsEmpty', 'listTags'])
  })
})

describe('publishFlow', () => {
  /** Each kind of release a publication of one new KSFO makes, with what a failure at it says after the reason. */
  const STAGES = [
    { tag: 'KSFO-v1.0.0', id: 1, before: [] as string[], suffix: `; ${NOT_PUBLISHED}` },
    {
      tag: 'list-1',
      id: 2,
      before: [...airportCalls('KSFO-v1.0.0', 1), ...LOOK_AGAIN_CALLS],
      suffix: `; 1 of 1 airport(s) are public, but ${NOT_PUBLISHED}`,
    },
  ]
  const KSFO_PUBLIC = { tag: 'KSFO-v1.0.0', draft: false }

  function publicBefore(stage: (typeof STAGES)[number]): Array<{ tag: string; draft: boolean }> {
    return stage.tag === 'list-1' ? [KSFO_PUBLIC] : []
  }

  function meantDraft(tag: string) {
    return { tag, title: 'title', notes: 'notes', files: [], expected: [] }
  }

  it('publishesEachChangedAirportThenTheListAndMarksOnlyTheListLatest', async () => {
    writeValidScenery(['KSFO', 'KLAX', 'KOAK'], { KSFO: '1.1.0' })
    const klax = checkScenery(sceneryRoot, CITIES).find((airport) => airport.code === 'KLAX')!
    const previous: SceneryList = {
      release: 11,
      airports: [{ ...listedAsScanned(klax), name: 'LA' }, listedBefore('KSFO', 'San Francisco')],
    }
    const fake = fakeAfter(previous)
    const { context, out, error, confirmCalls } = contextFor(fake, {
      onConfirm: () => {
        expect(fake.drafts).toEqual([])
        expect(out).toHaveLength(4)
      },
    })
    const code = await runCommand(['publish'], context)
    expect(error).toHaveLength(1)
    expect(error[0]).toMatch(/PUBLIC_KEY .* None/)
    expect(code).toBe(0)
    expect(confirmCalls).toHaveLength(1)
    expect(fake.calls).toEqual([
      ...STARTING_CALLS,
      'readPublishedList:list-11',
      ...airportCalls('KOAK-v1.0.0', 4),
      ...airportCalls('KSFO-v1.1.0', 5),
      ...LOOK_AGAIN_CALLS,
      'createDraft:list-12',
      'publish:6:latest=true',
      `downloadPublic:${listUrl(12)}`,
      `downloadPublic:${LATEST_LIST}`,
    ])
    const lines = [
      'KLAX Los Angeles: name only',
      'KOAK Oakland new 1.0.0 (3 files)',
      'KSFO San Francisco 1.0.0 -> 1.1.0 (3 files)',
    ]
    expect(fake.drafts).toEqual([
      {
        tag: 'KOAK-v1.0.0',
        title: 'Oakland (KOAK) 1.0.0',
        notes: 'Official TowerCab 3D scenery for Oakland (KOAK), version 1.0.0.',
        files: ['card.webp', 'manifest.json', 'tower.glb'],
      },
      {
        tag: 'KSFO-v1.1.0',
        title: 'San Francisco (KSFO) 1.1.0',
        notes: 'Official TowerCab 3D scenery for San Francisco (KSFO), version 1.1.0.',
        files: ['card.webp', 'manifest.json', 'tower.glb'],
      },
      { tag: 'list-12', title: 'Scenery list 12', notes: lines.join('\n'), files: ['scenery-1.txt'] },
    ])
    expect(fake.latestList().release).toBe(12)
    expect(versionsOf(fake.latestList())).toEqual({ KLAX: '1.0.0', KOAK: '1.0.0', KSFO: '1.1.0' })
    const listSize = fake.publicFile(LATEST_LIST)!.length
    expect(out).toEqual([
      `list 12: 2 airport(s) to publish, 6 file(s) to upload, list ${listSize} bytes`,
      ...lines,
      'published list 12: 2 airport(s) published, 6 file(s) uploaded',
    ])
    expect([...out, ...error].join('\n')).not.toContain(PASSWORD)
  })

  it('publishesOnlyTheListWhenOnlyANameChanged', async () => {
    writeValidScenery(['KSFO'])
    const current = checkScenery(sceneryRoot, CITIES)
    const previous: SceneryList = {
      release: 1,
      airports: current.map((airport) => ({ ...listedAsScanned(airport), name: 'Frisco' })),
    }
    const fake = fakeAfter(previous)
    const code = await runCommand(['publish', '--yes'], contextFor(fake).context)
    expect(code).toBe(0)
    expect(fake.drafts.map((draft) => [draft.tag, draft.notes])).toEqual([['list-2', 'KSFO San Francisco: name only']])
    expect(fake.latestList().airports[0].name).toBe('San Francisco')
  })

  it('printsTheWarningOfAHigherPublicVersionAndPublishes', async () => {
    writeValidScenery()
    const fake = new FakeReleases({ releases: [{ tag: 'KSFO-v2.0.0', draft: false }] })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(0)
    expect(error).toContain('warning: KSFO-v2.0.0 is public but not in the list; the list names KSFO 1.0.0')
    expect(versionsOf(fake.latestList())).toEqual({ KSFO: '1.0.0' })
  })

  it('saysHowManyAirportsArePublicWhenTheSecondOneFails', async () => {
    writeValidScenery(['KOAK', 'KSFO'])
    const cases: Array<{ options: FakeOptions; publicCount: number }> = [
      { options: { failCreateBefore: 'step failed', failTag: 'KSFO-v1.0.0' }, publicCount: 1 },
      { options: { failPublishDraft: 'step failed', failTag: 'KSFO-v1.0.0' }, publicCount: 1 },
      { options: { failPublishPublic: 'step failed', failTag: 'KSFO-v1.0.0' }, publicCount: 2 },
    ]
    for (const { options, publicCount } of cases) {
      const fake = new FakeReleases(options)
      const { context, out, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      const text = error.join('\n')
      expect(text).toContain('step failed')
      expect(text).toContain(
        `; ${publicCount} of 2 airport(s) are public, but ${NOT_PUBLISHED}`,
      )
      expect(fake.releases.filter((release) => !release.draft)).toHaveLength(publicCount)
      expect(fake.calls).not.toContain('createDraft:list-1')
      expect(out.join('\n')).not.toContain('published list')
    }
  })

  it('namesTheDraftAndDeletesNothingWhenAnUploadThrows', async () => {
    writeValidScenery()
    for (const stage of STAGES) {
      const fake = new FakeReleases({ failCreateAfter: 'upload failed', failTag: stage.tag })
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      expect(fake.calls).toEqual([...STARTING_CALLS, ...stage.before, `createDraft:${stage.tag}`, 'listReleases'])
      expect(error.at(-1)).toBe(`publish: upload failed; ${foundDraft(stage.tag, stage.id)}${stage.suffix}`)
      expect(fake.releases).toEqual([...publicBefore(stage), { tag: stage.tag, draft: true }])
    }
  })

  it('leavesNoDraftWhenCreateFailsBeforeTheDraftExists', async () => {
    writeValidScenery()
    for (const stage of STAGES) {
      const fake = new FakeReleases({ failCreateBefore: 'upload failed', failTag: stage.tag })
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      expect(fake.calls).toEqual([...STARTING_CALLS, ...stage.before, `createDraft:${stage.tag}`, 'listReleases'])
      expect(error.at(-1)).toBe(`publish: upload failed${stage.suffix}`)
      expect(fake.releases).toEqual(publicBefore(stage))
    }
  })

  it('deletesTheDraftWhenAnAssetOfTheWrongSizeAppears', async () => {
    writeValidScenery()
    for (const stage of STAGES) {
      const fake = new FakeReleases({
        corruptAssets: (assets, tag) =>
          tag === stage.tag ? assets.map((asset) => ({ ...asset, size: asset.size + 1 })) : assets,
      })
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      expect(fake.calls).toEqual([...STARTING_CALLS, ...stage.before, `createDraft:${stage.tag}`, 'deleteDraft'])
      expect(error.join('\n')).toMatch(/(scenery-1\.txt|tower\.glb) has size \d+, expected \d+/)
      expect(error.join('\n')).toContain(`deleted draft ${stage.tag}${stage.suffix}`)
      expect(fake.releases).toEqual(publicBefore(stage))
    }
  })

  it('reportsBothErrorsWhenPublishingAndTheDeletionThrow', async () => {
    writeValidScenery()
    for (const stage of STAGES) {
      const fake = new FakeReleases({
        failPublishDraft: 'publish failed',
        failDelete: 'delete failed',
        failTag: stage.tag,
      })
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      expect(error.at(-1)).toBe(
        `publish: publish failed; could not delete draft ${stage.tag}: delete failed${stage.suffix}`,
      )
      expect(fake.calls.slice(-2)).toEqual([`releaseState:${stage.id}`, 'deleteDraft'])
    }
  })

  it('leavesAnUnidentifiedCreatedDraftUntouchedWithoutListingAgain', async () => {
    writeValidScenery()
    for (const stage of STAGES) {
      for (const found of ['found 0 (ids: none)', 'found 2 (ids: 60, 61)']) {
        const message = `expected one draft release with tag ${stage.tag} after creating it, ${found}; nothing was deleted`
        const fake = new FakeReleases({ failCreateUnidentified: message, failTag: stage.tag })
        const { context, error } = contextFor(fake)
        const code = await runCommand(['publish', '--yes'], context)
        expect(code).toBe(1)
        expect(error.at(-1)).toBe(`publish: ${message}${stage.suffix}`)
        expect(fake.calls).toEqual([...STARTING_CALLS, ...stage.before, `createDraft:${stage.tag}`])
        expect(fake.deletedIds).toEqual([])
      }
    }
  })

  it('namesOnlyTheDraftWhenAPublishedAndADraftShareTheTagAfterCreateFails', async () => {
    writeValidScenery()
    const fake = new FakeReleases({ failCreateAfter: 'upload failed', publishedOnCreateId: 10 })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(error.at(-1)).toContain(`upload failed; ${foundDraft('KSFO-v1.0.0', 1)}`)
    expect(error.at(-1)).not.toContain('releases/10')
    expect(fake.deletedIds).toEqual([])
    expect(fake.releases).toHaveLength(2)
  })

  it('keepsEveryDraftWhenCreateFailsWithOneOrSeveralOrAnUnreadableListing', async () => {
    for (const { tag } of STAGES) {
      const releases = [{ id: 7, tag, draft: true }]
      const one = new FakeReleases({ releases, failCreateBefore: 'upload failed' })
      await expect(createDraftTracked(contextFor(one).context, meantDraft(tag))).rejects.toThrow(
        new Error(`upload failed; ${foundDraft(tag, 7)}`),
      )
      expect(one.calls).toEqual([`createDraft:${tag}`, 'listReleases'])

      const several = new FakeReleases({ releases, failCreateAfter: 'upload failed' })
      await expect(createDraftTracked(contextFor(several).context, meantDraft(tag))).rejects.toThrow(
        new Error(`upload failed; ${foundDraft(tag, 7)}; ${foundDraft(tag, 8)}`),
      )
      expect(several.deletedIds).toEqual([])
      expect(several.releases).toEqual([
        { tag, draft: true },
        { tag, draft: true },
      ])

      const unreadable = new FakeReleases({ failCreateBefore: 'upload failed', failListReleases: 'network down' })
      await expect(createDraftTracked(contextFor(unreadable).context, meantDraft(tag))).rejects.toThrow(
        `upload failed; could not read release ${tag}: network down; nothing was deleted`,
      )
      expect(unreadable.deletedIds).toEqual([])
    }
  })

  it('countsAnAirportWhoseStateCouldNotBeReadAsUnknown', async () => {
    writeValidScenery(['KOAK', 'KSFO'])
    const fake = new FakeReleases({ failPublishUnreadable: 'publish failed', failTag: 'KSFO-v1.0.0' })
    const { context, error } = contextFor(fake)
    expect(await runCommand(['publish', '--yes'], context)).toBe(1)
    expect(error.at(-1)).toContain(`; at least 1 of 2 airport(s) are public, but ${NOT_PUBLISHED}`)
  })

  it('warnsWithThePathAndGoesOnWhenAStagingFolderCannotBeRemoved', async () => {
    writeValidScenery()
    for (const prefix of ['tc3d-scenery-publish-', 'tc3d-scenery-sign-']) {
      cleanup.prefix = prefix
      const fake = new FakeReleases()
      const { context, out, error } = contextFor(fake)
      expect(await runCommand(['publish', '--yes'], context)).toBe(0)
      expect(out.at(-1)).toMatch(/^published list 1: /)
      const warnings = error.filter((line) => line.startsWith('warning: could not remove the temporary folder '))
      expect(warnings).toHaveLength(prefix === 'tc3d-scenery-sign-' ? 1 : 2)
      for (const warning of warnings) {
        expect(warning).toContain(prefix)
        expect(warning).toContain('EBUSY: folder in use')
      }
    }
  })

  it('keepsTheFirstErrorWhenAStagingFolderCannotBeRemoved', async () => {
    writeValidScenery()
    cleanup.prefix = 'tc3d-scenery-'
    const failed = contextFor(new FakeReleases({ failCreateBefore: 'upload failed' }))
    expect(await runCommand(['publish', '--yes'], failed.context)).toBe(1)
    expect(failed.error.at(-1)).toBe(`publish: upload failed; ${NOT_PUBLISHED}`)

    const unsigned = contextFor(new FakeReleases(), { password: 'wrong' })
    expect(await runCommand(['publish', '--yes'], unsigned.context)).toBe(1)
    expect(unsigned.error.at(-1)).toContain('signing failed')
  })

  it('stopsBeforeTheListAndDeletesNothingWhenAnAirportsPublicFileDiffers', async () => {
    writeValidScenery()
    const fake = new FakeReleases({
      mutateDownload: (url) => (url.endsWith('/tower.glb') ? Buffer.from('changed bytes') : null),
    })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(fake.calls).toEqual([...STARTING_CALLS, ...airportCalls('KSFO-v1.0.0', 1)])
    expect(fake.releases).toEqual([KSFO_PUBLIC])
    const text = error.join('\n')
    expect(text).toContain('KSFO-v1.0.0 is public, but what was published does not match')
    expect(text).toContain(`${RELEASES}/download/KSFO-v1.0.0/tower.glb differs`)
    expect(text).toContain('raise the version of KSFO and publish again')
    expect(text).toContain('1 of 1 airport(s) are public')
    expect(text).not.toContain('--again')
  })

  it('namesTheNewListAsTheCureWhenThePublicListDiffersAtItsOwnAddress', async () => {
    writeValidScenery()
    const fake = new FakeReleases({
      mutateDownload: (url) => (url === listUrl(1) ? Buffer.from('changed bytes') : null),
    })
    const { context, error, pauses } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(pauses).toEqual([])
    expect(fake.calls.at(-1)).toBe(`downloadPublic:${listUrl(1)}`)
    expect(fake.calls).not.toContain('deleteDraft')
    expect(fake.releases).toEqual([KSFO_PUBLIC, { tag: 'list-1', draft: false }])
    const text = error.join('\n')
    expect(text).toContain(`list-1 is public, but what was published does not match: ${listUrl(1)} differs`)
    expect(text).toMatch(
      /; apps keep the list they already have; publish again with: node scripts\/scenery\/publish\.ts publish --again$/,
    )
    expect(text).not.toContain('the list was not published')
  })

  it('makesNoWritingCallForCheck', async () => {
    writeValidScenery()
    const fake = new FakeReleases()
    const { context, out, error, confirmCalls } = contextFor(fake)
    const code = await runCommand(['check'], context)
    expect(code).toBe(0)
    expect(fake.calls).toEqual(STARTING_CALLS)
    expect(confirmCalls).toEqual([])
    expect(out[0]).toMatch(/^list 1: 1 airport\(s\) to publish, 3 file\(s\) to upload, list \d+ bytes$/)
    expect(out.slice(1)).toEqual(['KSFO San Francisco new 1.0.0 (3 files)'])
    expect(error.join('\n')).toMatch(/PUBLIC_KEY .* None/)
  })

  it('deletesTheDraftWhenPublishFailsWhileItIsStillADraft', async () => {
    writeValidScenery()
    for (const stage of STAGES) {
      const fake = new FakeReleases({ failPublishDraft: 'publish failed', failTag: stage.tag })
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      expect(fake.calls).toEqual([
        ...STARTING_CALLS,
        ...stage.before,
        `createDraft:${stage.tag}`,
        `publish:${stage.id}:latest=${stage.tag === 'list-1'}`,
        `releaseState:${stage.id}`,
        'deleteDraft',
      ])
      expect(error.at(-1)).toBe(`publish: publish failed; deleted draft ${stage.tag}${stage.suffix}`)
      expect(fake.releases).toEqual(publicBefore(stage))
    }
  })

  it('saysTheReleaseIsPublicAndDeletesNothingWhenPublishFailsAfterPublishing', async () => {
    writeValidScenery()
    for (const stage of STAGES) {
      const fake = new FakeReleases({ failPublishPublic: 'publish failed', failTag: stage.tag })
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      expect(fake.calls.at(-1)).toBe(`releaseState:${stage.id}`)
      expect(fake.calls).not.toContain('deleteDraft')
      const text = error.join('\n')
      expect(text).toContain(`publish failed; ${stage.tag} is public, nothing was deleted`)
      expect(text.includes('the list was not published')).toBe(stage.tag !== 'list-1')
      expect(fake.releases).toEqual([...publicBefore(stage), { tag: stage.tag, draft: false }])
    }
  })

  it('deletesNothingWhenTheReleaseCannotBeReadAfterPublishFails', async () => {
    writeValidScenery()
    for (const stage of STAGES) {
      const fake = new FakeReleases({ failPublishUnreadable: 'publish failed', failTag: stage.tag })
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      expect(fake.calls.at(-1)).toBe(`releaseState:${stage.id}`)
      expect(error.at(-1)).toBe(
        `publish: publish failed; could not read release ${stage.tag}: ` +
          `release ${stage.tag} could not be read; nothing was deleted; ` +
          (stage.tag === 'list-1' ? `users may already see list 1; check it with: ${CHECK_COMMAND}` : NOT_PUBLISHED),
      )
      expect(fake.calls).not.toContain('deleteDraft')
      expect(fake.releases).toEqual([...publicBefore(stage), { tag: stage.tag, draft: true }])
    }
  })

  it('uploadsAndVerifiesTheBytesThatWereSignedWhenAFileChangesAtConfirmation', async () => {
    writeValidScenery(['KSFO'])
    const towerPath = join(sceneryRoot, 'KSFO', 'tower.glb')
    const original = readFileSync(towerPath)
    const fake = new FakeReleases()
    let edited = false
    const { context } = contextFor(fake, {
      onConfirm: () => {
        const replacement = Buffer.from(original)
        replacement[replacement.length - 1] ^= 1
        writeFileSync(towerPath, replacement)
        edited = true
      },
    })
    const code = await runCommand(['publish'], context)
    expect(code).toBe(0)
    expect(edited).toBe(true)
    const uploadedTower = fake.publicFile(`${RELEASES}/download/KSFO-v1.0.0/tower.glb`)!
    const entry = fake.latestList().airports[0].files.find((fileInfo) => fileInfo.name === 'tower.glb')!
    expect(uploadedTower.equals(original)).toBe(true)
    expect(uploadedTower.length).toBe(entry.size)
    expect(sha256(uploadedTower)).toBe(entry.sha256)
  })

  it('refusesAnEmptyRepositoryBeforeSigningAndPrintsTheCreateCommand', async () => {
    expect(CREATE_REPOSITORY_COMMAND).toBe(`gh repo create ${REPO_SLUG} --public --add-readme`)
    writeValidScenery()
    const fake = new FakeReleases({ empty: true })
    const { context, error, confirmCalls } = contextFor(fake, {
      password: null,
      askPassword: async () => {
        throw new Error('the password should not be asked')
      },
    })
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(fake.calls).toEqual(['listReleases', 'repositoryIsEmpty'])
    expect(confirmCalls).toEqual([])
    expect(error.join('\n')).toMatch(/needs a first commit/)
    expect(error.join('\n')).not.toContain('the password should not be asked')
  })

  it('rejectsWhenConfirmationInputIsClosedAndMakesNoDraft', async () => {
    writeValidScenery()
    const fake = new FakeReleases()
    const { context, error } = contextFor(fake, {
      confirmError: 'no terminal to confirm on; pass --yes to publish without confirmation',
    })
    const code = await runCommand(['publish'], context)
    expect(code).toBe(1)
    expect(error.join('\n')).toContain('no terminal to confirm on')
    expect(fake.drafts).toEqual([])
    expect(fake.releases).toEqual([])
  })

  it('rejectsWhenPasswordInputIsClosedAndMakesNoDraft', async () => {
    writeValidScenery()
    const fake = new FakeReleases()
    const { context, error } = contextFor(fake, {
      password: null,
      askPassword: async () => {
        throw new Error('no terminal to ask for the signing key password')
      },
    })
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(error.join('\n')).toContain('signing key password')
    expect(fake.drafts).toEqual([])
    expect(fake.releases).toEqual([])
  })

  it('againPublishesANewListWithoutUploadingAnyAirportWhenNothingChanged', async () => {
    writeValidScenery(['KOAK', 'KSFO'])
    const previous: SceneryList = {
      release: 1,
      airports: checkScenery(sceneryRoot, CITIES).map(listedAsScanned),
    }
    const fake = fakeAfter(previous)
    const { context, out } = contextFor(fake)
    const code = await runCommand(['publish', '--again', '--yes'], context)
    expect(code).toBe(0)
    expect(fake.drafts).toEqual([
      { tag: 'list-2', title: 'Scenery list 2', notes: 'No airport changed.', files: ['scenery-1.txt'] },
    ])
    expect(fake.latestList()).toEqual({ ...previous, release: 2 })
    expect(out[0]).toMatch(/^list 2: 0 airport\(s\) to publish, 0 file\(s\) to upload, list \d+ bytes$/)
  })

  it('refusesACodeAfterAgainAsAUsageError', async () => {
    writeValidScenery(['KSFO'])
    for (const argv of [
      ['publish', '--yes', '--again', 'KSFO'],
      ['publish', '--again', 'KSFO'],
      ['check', '--yes'],
      ['public-key', '--again'],
    ]) {
      const fake = new FakeReleases()
      const { context, error } = contextFor(fake)
      expect(await runCommand(argv, context)).toBe(1)
      expect(error).toEqual(['usage: node scripts/scenery/publish.ts check|publish [--yes] [--again]|public-key'])
      expect(fake.calls).toEqual([])
    }
  })

  it('takesTheNextListNumberAboveGitTagsEvenWithoutARelease', async () => {
    writeValidScenery()
    const fake = new FakeReleases({ tags: ['list-3'] })
    const { context, out } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(0)
    expect(fake.releases).toEqual([
      { tag: 'KSFO-v1.0.0', draft: false },
      { tag: 'list-4', draft: false },
    ])
    expect(fake.latestList().release).toBe(4)
    expect(out[0]).toContain('list 4:')
  })

  it('refusesASignedListOverFourMibBeforeTheSummary', async () => {
    writeValidScenery(['KSFO'])
    writeFileSync(airportsPath, JSON.stringify({ KSFO: { icao: 'KSFO', city: 'A'.repeat(4 * 1024 * 1024) } }))
    const fake = new FakeReleases()
    const { context, out, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(error.join('\n')).toMatch(/4 MiB/)
    expect(error.join('\n')).toContain('4194304')
    expect(out).toEqual([])
    expect(fake.drafts).toEqual([])
  })
})

describe('finishingAStoppedPublication', () => {
  const TAGS = ['KDEN-v1.0.0', 'KOAK-v1.0.0', 'KSFO-v1.0.0', 'list-1']
  const STOPS = TAGS.flatMap((tag) =>
    (['create', 'publish', 'download'] as const).flatMap((step) =>
      [false, true].map((killed) => ({ tag, step, killed, how: killed ? 'the process ends' : 'the step fails' })),
    ),
  )

  it.each(STOPS)('publishesTheSameListOnceWhenRunAgainAfter $step of $tag, $how', async ({ tag, step, killed }) => {
    writeValidScenery(['KDEN', 'KOAK', 'KSFO'])
    const fake = new FakeReleases({ stop: { tag, step, killed } })
    const first = contextFor(fake)
    expect(await runCommand(['publish', '--yes'], first.context)).toBe(1)
    const text = first.error.join('\n')
    expect(text).toContain('stopped here')
    fake.restart()
    const listIsPublic = fake.releases.some((release) => release.tag === 'list-1' && !release.draft)
    if (!killed) {
      const count = fake.releases.filter((release) => release.tag !== 'list-1' && !release.draft).length
      expect(fake.deletedIds).toEqual([])
      if (listIsPublic) expect(text).toMatch(/users may already see list 1; check it with: .* check$/)
      else if (count === 0) expect(text).toMatch(new RegExp(`; ${NOT_PUBLISHED}$`))
      else expect(text).toContain(`; ${count} of 3 airport(s) are public, but ${NOT_PUBLISHED}`)
    }

    const draft = (await fake.listReleases()).find((release) => release.draft)
    expect(draft?.tag).toBe(step === 'create' ? tag : undefined)
    if (draft) {
      const refused = contextFor(fake)
      expect(await runCommand(['publish', '--yes'], refused.context)).toBe(1)
      expect(refused.error.at(-1)).toContain(deleteCommand(draft.id))
      await fake.deleteDraft(draft.id)
    }

    const second = contextFor(fake)
    expect(await runCommand(['publish', '--yes'], second.context)).toBe(0)
    expect(second.out.at(-1)).toMatch(listIsPublic ? /^nothing to publish$/ : /^published list 1: /)
    expect(fake.latestList()).toEqual({
      release: 1,
      airports: checkScenery(sceneryRoot, CITIES).map(listedAsScanned),
    })
    expect([...fake.releases].sort((a, b) => (a.tag < b.tag ? -1 : 1))).toEqual(
      TAGS.map((name) => ({ tag: name, draft: false })),
    )
    const deleted = step === 'create' ? [tag] : []
    expect(fake.drafts.map((made) => made.tag).sort()).toEqual([...TAGS, ...deleted].sort())
    expect(fake.deletedIds).toHaveLength(deleted.length)
    expect(fake.calls.filter((call) => call.endsWith('latest=true'))).toHaveLength(1)
  })

  const beforeList: () => SceneryList = () => ({ release: 1, airports: [listedBefore('KSFO', 'San Francisco')] })

  function fakeWithPublic(contents: Record<string, Buffer | string>, options: FakeOptions = {}): FakeReleases {
    const releases = [...releasesOf(beforeList()), { tag: 'KSFO-v1.1.0', draft: false, contents }]
    return fakeAfter(beforeList(), { releases, ...options })
  }

  it('adoptsAPublicReleaseWithTheSameFilesBeforeAskingForThePassword', async () => {
    writeValidScenery(['KOAK', 'KSFO'], { KSFO: '1.1.0' })
    const fake = fakeWithPublic(defaultFiles('KSFO', '1.1.0'))
    const callsAtPassword: string[] = []
    const { context, out } = contextFor(fake, {
      password: null,
      askPassword: async () => {
        callsAtPassword.push(...fake.calls)
        return PASSWORD
      },
    })
    expect(await runCommand(['publish', '--yes'], context)).toBe(0)
    const address = `${RELEASES}/download/KSFO-v1.1.0`
    expect(callsAtPassword).toEqual([
      ...STARTING_CALLS,
      'readPublishedList:list-1',
      `downloadPublic:${address}/tower.glb`,
      `downloadPublic:${address}/manifest.json`,
      `downloadPublic:${address}/card.webp`,
    ])
    expect(fake.drafts.map((draft) => draft.tag)).toEqual(['KOAK-v1.0.0', 'list-2'])
    expect(versionsOf(fake.latestList())).toEqual({ KOAK: '1.0.0', KSFO: '1.1.0' })
    expect(out[0]).toMatch(/^list 2: 1 airport\(s\) to publish, 3 file\(s\) to upload, list \d+ bytes$/)
    expect(out.slice(1)).toEqual([
      'KOAK Oakland new 1.0.0 (3 files)',
      'KSFO San Francisco 1.0.0 -> 1.1.0 (already public, 3 files checked)',
      'published list 2: 1 airport(s) published, 3 file(s) uploaded',
    ])
    expect(fake.drafts[1].notes).toBe(
      'KOAK Oakland new 1.0.0 (3 files)\nKSFO San Francisco 1.0.0 -> 1.1.0 (3 files)',
    )
  })

  it('refusesToAdoptAReleaseWithOneChangedByteOrAnExtraOrAMissingFile', async () => {
    writeValidScenery(['KSFO'], { KSFO: '1.1.0' })
    const same = defaultFiles('KSFO', '1.1.0')
    const cases: Array<[Record<string, Buffer | string>, string]> = [
      [{ ...same, 'tower.glb': flipped(glb()) }, 'tower.glb'],
      [{ ...same, 'extra.glb': glb() }, 'extra.glb'],
      [{ 'manifest.json': same['manifest.json'], 'card.webp': same['card.webp'] }, 'tower.glb'],
      [{ ...same, 'card.webp': flipped(lossyWebp()) }, 'card.webp'],
    ]
    for (const [contents, name] of cases) {
      const fake = fakeWithPublic(contents)
      const { context, error } = contextFor(fake, { password: null })
      expect(await runCommand(['publish', '--yes'], context)).toBe(1)
      expect(error.at(-1)).toBe(
        `publish: KSFO-v1.1.0 is already public with other files (${name}); raise the version`,
      )
      expect(fake.drafts).toEqual([])
    }
  })

  it('stopsOnAFailedAdoptionDownloadWithoutCallingTheFilesDifferent', async () => {
    writeValidScenery(['KSFO'], { KSFO: '1.1.0' })
    const fake = fakeWithPublic(defaultFiles('KSFO', '1.1.0'), {
      mutateDownload: (url) => {
        if (url.endsWith('KSFO-v1.1.0/tower.glb')) throw new Error('network down')
        return null
      },
    })
    const { context, error } = contextFor(fake, { password: null })
    expect(await runCommand(['publish', '--yes'], context)).toBe(1)
    const text = error.join('\n')
    expect(text).toContain('could not compare the public KSFO-v1.1.0 with scenery/')
    expect(text).toContain('network down')
    expect(text).not.toMatch(/other files|raise the version|differs/)
    expect(fake.drafts).toEqual([])
  })

  it('refusesFilesChangedAfterAStopUntilTheVersionIsRaised', async () => {
    writeValidScenery(['KSFO'])
    const fake = new FakeReleases({ stop: { tag: 'KSFO-v1.0.0', step: 'publish', killed: true } })
    expect(await runCommand(['publish', '--yes'], contextFor(fake).context)).toBe(1)
    fake.restart()
    writeFileSync(join(sceneryRoot, 'KSFO', 'tower.glb'), glb({ asset: { version: '2.0', generator: 'new' } }))
    const changed = contextFor(fake)
    expect(await runCommand(['publish', '--yes'], changed.context)).toBe(1)
    expect(changed.error.at(-1)).toBe(
      'publish: KSFO-v1.0.0 is already public with other files (tower.glb); raise the version',
    )

    writeFileSync(join(sceneryRoot, 'KSFO', 'manifest.json'), manifest('KSFO', ['tower.glb'], '1.0.1'))
    const raised = contextFor(fake)
    expect(await runCommand(['publish', '--yes'], raised.context)).toBe(0)
    expect(raised.error.join('\n')).not.toContain('is public but not in the list')
    expect(fake.releases.map((release) => release.tag)).toEqual(['KSFO-v1.0.0', 'KSFO-v1.0.1', 'list-1'])
    expect(versionsOf(fake.latestList())).toEqual({ KSFO: '1.0.1' })
  })

  it('leavesTheCureToTheNextRunWhenAnAirportCouldNotBeCheckedAfterPublishing', async () => {
    writeValidScenery(['KSFO'])
    const fake = new FakeReleases({ stop: { tag: 'KSFO-v1.0.0', step: 'download', killed: false } })
    const { context, error } = contextFor(fake)
    expect(await runCommand(['publish', '--yes'], context)).toBe(1)
    const text = error.join('\n')
    expect(text).toContain('KSFO-v1.0.0 is public, but it could not be checked')
    expect(text).not.toContain('raise the version')
  })

  it('stopsWhenAnotherRunsListAppearsAndDeletesNothing', async () => {
    writeValidScenery(['KOAK', 'KSFO'])
    const appeared: Array<[FakeRelease | string, number]> = [
      [{ tag: 'list-13', draft: false }, 13],
      [{ tag: 'list-14', draft: true }, 14],
      ['list-15', 15],
      [{ tag: 'list-3', draft: false }, 3],
    ]
    for (const [other, release] of appeared) {
      const fake = new FakeReleases({
        tags: ['list-12'],
        onPublish: (tag, github) => {
          if (tag === 'KSFO-v1.0.0') github.add(other)
        },
      })
      const { context, error } = contextFor(fake)
      expect(await runCommand(['publish', '--yes'], context)).toBe(1)
      expect(error.at(-1)).toBe(
        `publish: another publication published list ${release} meanwhile; ` +
          '2 of 2 airport(s) are public, but the list was not published; run publish again',
      )
      expect(fake.drafts.map((draft) => draft.tag)).toEqual(['KOAK-v1.0.0', 'KSFO-v1.0.0'])
      expect(fake.deletedIds).toEqual([])
    }
  })

  it('namesAgainInTheNextStepWhenOnlyANewListWasWanted', async () => {
    writeValidScenery(['KSFO'])
    const previous: SceneryList = { release: 1, airports: checkScenery(sceneryRoot, CITIES).map(listedAsScanned) }
    const fake = fakeAfter(previous, { failCreateBefore: 'upload failed' })
    const { context, error } = contextFor(fake)
    expect(await runCommand(['publish', '--yes', '--again'], context)).toBe(1)
    expect(error.at(-1)).toBe(
      'publish: upload failed; the list was not published, so users see no change; run publish --again to finish',
    )
  })
})

describe('theLatestAddress', () => {
  const AGAIN_COMMAND = 'node scripts/scenery/publish.ts publish --again'
  const WAITING_LINE = "waiting for GitHub's latest address; this can take a few minutes"

  function previous(release = 11): SceneryList {
    return { release, airports: [listedBefore('KSFO', 'San Francisco')] }
  }

  beforeEach(() => {
    writeValidScenery(['KSFO'], { KSFO: '1.1.0' })
  })

  it('waitsWhileItStillAnswersTheOlderList', async () => {
    const fake = fakeAfter(previous(), { lateReads: 1 })
    const { context, pauses } = contextFor(fake)
    expect(await runCommand(['publish', '--yes'], context)).toBe(0)
    expect(pauses).toEqual([5000])
    expect(fake.calls.slice(-3)).toEqual([
      `downloadPublic:${listUrl(12)}`,
      `downloadPublic:${LATEST_LIST}`,
      `downloadPublic:${LATEST_LIST}`,
    ])
  })

  /** What the latest address gives in place of list 12, and what the messages call it; null when it is fine. */
  function wrongAnswers(): Array<[() => Buffer, string]> {
    const failing = (reason: string) => () => {
      throw new Error(reason)
    }
    const older = signedListBytes(previous(11))
    const olderDamaged = flipped(older)
    const higherDamaged = flipped(signedListBytes(previous(13)))
    const sameNumber = signedListBytes({ release: 12, airports: [] })
    const unverified = 'a list that does not verify (signature does not match the signed bytes)'
    return [
      [() => older, 'list 11'],
      [() => olderDamaged, unverified],
      [() => higherDamaged, unverified],
      [() => sameNumber, 'another list 12'],
      [failing('answered HTTP 404'), 'nothing that can be read (answered HTTP 404)'],
      [failing('network down'), 'nothing that can be read (network down)'],
    ]
  }

  const atLatest = (answer: () => Buffer) => (url: string) => (url === LATEST_LIST ? answer() : null)

  it('waitsAndAdvisesNoNewPublicationWhilePublishSeesAnythingElse', async () => {
    for (const [answer, what] of wrongAnswers()) {
      const fake = fakeAfter(previous(), { mutateDownload: atLatest(answer) })
      const { context, error, pauses } = contextFor(fake)
      expect(await runCommand(['publish', '--yes'], context)).toBe(1)
      expect(pauses).toEqual(Array(60).fill(5000))
      expect(error.at(-1)).toBe(
        'publish: list 12 is public and correct, but the latest address still answers something else: ' +
          `${what}; check it again with: ${CHECK_COMMAND}`,
      )
    }
  })

  it('acceptsAHigherListThatVerifiesAsTheOneThatFollowed', async () => {
    const higher = signedListBytes(previous(13))
    const published = contextFor(fakeAfter(previous(), { mutateDownload: atLatest(() => higher) }))
    expect(await runCommand(['publish', '--yes'], published.context)).toBe(0)
    expect(published.pauses).toEqual([])
    expect(published.out).toContain('list 12 is public and correct; list 13 followed it, nothing to do')

    const checked = contextFor(fakeAfter(previous(12), { mutateDownload: atLatest(() => higher) }))
    expect(await runCommand(['check'], checked.context)).toBe(0)
    expect(checked.pauses).toEqual([])
    expect(checked.out[0]).toBe('list 13 followed list 12 meanwhile; this check compared with list 12, run it again')
    expect(checked.error.join('\n')).not.toContain('latest address')
  })

  it('waitsForTheFirstListOfAllWhichHasNoOlderOneToAnswer', async () => {
    const { context, pauses } = contextFor(new FakeReleases({ lateReads: 1 }))
    expect(await runCommand(['publish', '--yes'], context)).toBe(0)
    expect(pauses).toEqual([5000])
  })

  it('isReportedByCheckWithExitOneWhenItStaysWrong', async () => {
    const right = contextFor(fakeAfter(previous(12)))
    expect(await runCommand(['check'], right.context)).toBe(0)
    expect(right.pauses).toEqual([])
    expect(right.error.join('\n')).not.toContain('latest address')
    for (const [answer, what] of wrongAnswers()) {
      const { context, out, error, pauses } = contextFor(
        fakeAfter(previous(12), { mutateDownload: atLatest(answer) }),
      )
      expect(await runCommand(['check'], context)).toBe(1)
      expect(pauses).toEqual(Array(60).fill(5000))
      expect(out).toContain('KSFO San Francisco 1.0.0 -> 1.1.0 (3 files)')
      expect(error).toContain(
        `warning: list 12 is public, but the latest address still answers something else: ${what}; ` +
          `check it again with: ${CHECK_COMMAND}; if it stays wrong, make a new list with: ${AGAIN_COMMAND}`,
      )
    }
  })

  it('isRightForCheckAfterOneLateRead', async () => {
    const older = signedListBytes(previous(11))
    let reads = 0
    const fake = fakeAfter(previous(12), {
      mutateDownload: (url) => {
        if (url !== LATEST_LIST) return null
        reads += 1
        return reads === 1 ? older : null
      },
    })
    const { context, pauses } = contextFor(fake)
    expect(await runCommand(['check'], context)).toBe(0)
    expect(pauses).toEqual([5000])
  })

  it('printsTheWaitingLineOnceAndOnlyWhenTheFirstAnswerIsWrong', async () => {
    const older = signedListBytes(previous(11))
    const wrong = contextFor(fakeAfter(previous(), { mutateDownload: atLatest(() => older) }))
    expect(await runCommand(['check'], wrong.context)).toBe(1)
    expect(wrong.out.filter((line) => line === WAITING_LINE)).toEqual([WAITING_LINE])

    const late = contextFor(fakeAfter(previous(), { lateReads: 2 }))
    expect(await runCommand(['publish', '--yes'], late.context)).toBe(0)
    expect(late.out.filter((line) => line === WAITING_LINE)).toEqual([WAITING_LINE])
    expect(late.pauses).toEqual([5000, 5000])

    const right = contextFor(fakeAfter(previous(12)))
    expect(await runCommand(['check'], right.context)).toBe(0)
    expect(right.out).not.toContain(WAITING_LINE)
  })

  it('isReportedByCheckAlsoWhenNothingChanged', async () => {
    const list: SceneryList = { release: 12, airports: checkScenery(sceneryRoot, CITIES).map(listedAsScanned) }
    const older = { ...list, release: 11 }
    const fake = new FakeReleases({
      releases: [...releasesOf(list), { tag: 'list-11', draft: false }],
      publishedLists: { 'list-11': signedListBytes(older), 'list-12': signedListBytes(list) },
      latest: 'list-11',
    })
    const { context, out, error } = contextFor(fake)
    expect(await runCommand(['check'], context)).toBe(1)
    expect(out).toEqual([WAITING_LINE, 'nothing to publish'])
    expect(error.at(-1)).toContain('still answers something else: list 11')
  })
})

describe('previousListFallback', () => {
  const REFUSED_CALLS = [...STARTING_CALLS, 'readPublishedList:list-5']

  /** The lists 4 and 5 of three airports, KOAK raised since both, with `lists` served in their place. */
  function fakeWithLists(lists: Record<string, Buffer>, options: FakeOptions = {}): FakeReleases {
    const tags = ['KDEN-v1.0.0', 'KOAK-v1.0.0', 'KSFO-v1.0.0', 'list-4', 'list-5']
    return new FakeReleases({
      releases: tags.map((tag) => ({ tag, draft: false })),
      publishedLists: lists,
      ...options,
    })
  }

  function listOf(release: number, more: ListedAirport[] = []): SceneryList {
    const unchanged = checkScenery(sceneryRoot, CITIES)
      .filter((airport) => airport.code !== 'KOAK')
      .map(listedAsScanned)
    return { release, airports: [...unchanged, listedBefore('KOAK', 'Oakland'), ...more] }
  }

  beforeEach(() => {
    writeValidScenery(['KDEN', 'KOAK', 'KSFO'], { KOAK: '1.1.0' })
  })

  it('usesTheNewestListWhenItVerifies', async () => {
    const renamed = listOf(4)
    renamed.airports[0].name = 'Old Denver'
    const fake = fakeWithLists({ 'list-4': signedListBytes(renamed), 'list-5': signedListBytes(listOf(5)) })
    const { context, out } = contextFor(fake)
    const code = await runCommand(['check', '--again'], context)
    expect(code).toBe(0)
    expect(out.slice(1)).toEqual(['KOAK Oakland 1.0.0 -> 1.1.0 (3 files)'])
    expect(fake.calls).toEqual([...REFUSED_CALLS, 'readPublishedList:list-5', `downloadPublic:${LATEST_LIST}`])
  })

  it('refusesAnUnverifiedNewestListWithoutAgainAndNamesTheCure', async () => {
    const good = signedListBytes(listOf(4))
    const cases: Array<[Record<string, Buffer>, string]> = [
      [{ 'list-4': good, 'list-5': flipped(signedListBytes(listOf(5))) }, 'signature does not match the signed bytes'],
      [{ 'list-4': good }, 'no asset scenery-1.txt'],
      [{ 'list-4': good, 'list-5': good }, 'the list in list-5 says it is list 4'],
    ]
    for (const [lists, reason] of cases) {
      const fake = fakeWithLists(lists)
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      const text = error.join('\n')
      expect(text).toContain('list-5: its list does not verify')
      expect(text).toContain(reason)
      expect(text).toMatch(/publish again with: node scripts\/scenery\/publish\.ts publish --again$/)
      expect(fake.calls).toEqual(REFUSED_CALLS)
    }
  })

  it('fallsBackToTheOlderListWithAgainAndUploadsOnlyTheRaisedAirport', async () => {
    const good = signedListBytes(listOf(4))
    const damaged: Array<[Record<string, Buffer>, string]> = [
      [{ 'list-4': good, 'list-5': flipped(signedListBytes(listOf(5))) }, 'signature does not match'],
      [{ 'list-4': good }, 'release list-5 has no asset scenery-1.txt'],
      [{ 'list-4': good, 'list-5': good }, 'the list in list-5 says it is list 4'],
    ]
    for (const [lists, reason] of damaged) {
      const fake = fakeWithLists(lists)
      const { context, out } = contextFor(fake)
      const code = await runCommand(['publish', '--yes', '--again'], context)
      expect(code).toBe(0)
      expect(out[0]).toContain(`list-5: its list does not verify, using list-4: ${reason}`)
      expect(fake.drafts.map((draft) => draft.tag)).toEqual(['KOAK-v1.1.0', 'list-6'])
      expect(fake.latestList().release).toBe(6)
      expect(versionsOf(fake.latestList())).toEqual({ KDEN: '1.0.0', KOAK: '1.1.0', KSFO: '1.0.0' })
    }
  })

  it('adoptsAPublicAirportWhileFallingBackToTheOlderListWithAgain', async () => {
    const tags = ['KDEN-v1.0.0', 'KOAK-v1.0.0', 'KSFO-v1.0.0', 'list-4', 'list-5']
    const fake = fakeWithLists(
      { 'list-4': signedListBytes(listOf(4)), 'list-5': flipped(signedListBytes(listOf(5))) },
      {
        releases: [
          ...tags.map((tag) => ({ tag, draft: false })),
          { tag: 'KOAK-v1.1.0', draft: false, contents: defaultFiles('KOAK', '1.1.0') },
        ],
      },
    )
    const { context, out } = contextFor(fake)
    expect(await runCommand(['publish', '--yes', '--again'], context)).toBe(0)
    expect(out[0]).toContain('list-5: its list does not verify, using list-4')
    expect(out).toContain('KOAK Oakland 1.0.0 -> 1.1.0 (already public, 3 files checked)')
    expect(fake.drafts.map((draft) => draft.tag)).toEqual(['list-6'])
    expect(versionsOf(fake.latestList())).toEqual({ KDEN: '1.0.0', KOAK: '1.1.0', KSFO: '1.0.0' })
  })

  it('goesBackMoreThanOneListWithAgain', async () => {
    const tags = ['KDEN-v1.0.0', 'KOAK-v1.0.0', 'KSFO-v1.0.0', 'list-3', 'list-4', 'list-5']
    const fake = new FakeReleases({
      releases: tags.map((tag) => ({ tag, draft: false })),
      publishedLists: {
        'list-3': signedListBytes(listOf(3)),
        'list-4': flipped(signedListBytes(listOf(4))),
        'list-5': flipped(signedListBytes(listOf(5))),
      },
    })
    const { context, out } = contextFor(fake)
    const code = await runCommand(['publish', '--yes', '--again'], context)
    expect(code).toBe(0)
    const printed = out.join('\n')
    expect(printed).toContain('list-5: its list does not verify, using list-4')
    expect(printed).toContain('list-4: its list does not verify, using list-3')
    expect(fake.latestList().release).toBe(6)
    expect(versionsOf(fake.latestList())).toEqual({ KDEN: '1.0.0', KOAK: '1.1.0', KSFO: '1.0.0' })
  })

  it('treatsEveryAirportAsNewWhenNoListVerifiesWithAgain', async () => {
    const lists = {
      'list-4': flipped(signedListBytes(listOf(4))),
      'list-5': flipped(signedListBytes(listOf(5))),
    }
    const refused = fakeWithLists(lists)
    const first = contextFor(refused)
    expect(await runCommand(['publish', '--yes', '--again'], first.context)).toBe(1)
    expect(first.out.join('\n')).toContain('list-4: its list does not verify, using none')
    expect(first.error.at(-1)).toBe(
      'publish: KDEN-v1.0.0 is already public with other files (card.webp, manifest.json, tower.glb); raise the version\n' +
        'KSFO-v1.0.0 is already public with other files (card.webp, manifest.json, tower.glb); raise the version',
    )
    expect(refused.drafts).toEqual([])

    writeValidScenery(['KDEN', 'KOAK', 'KSFO'], { KDEN: '1.1.0', KOAK: '1.1.0', KSFO: '1.1.0' })
    const raised = fakeWithLists(lists)
    const second = contextFor(raised)
    expect(await runCommand(['publish', '--yes', '--again'], second.context)).toBe(0)
    expect(second.out).toContain('KDEN Denver new 1.1.0 (3 files)')
    expect(raised.drafts.map((draft) => draft.tag)).toEqual(['KDEN-v1.1.0', 'KOAK-v1.1.0', 'KSFO-v1.1.0', 'list-6'])
  })

  it('checksVanishedAirportsAgainstTheOlderVerifyingListWithAgain', async () => {
    const fake = fakeWithLists({
      'list-4': signedListBytes(listOf(4, [listedBefore('KLAX', 'Los Angeles')])),
      'list-5': flipped(signedListBytes(listOf(5))),
    })
    const { context, out, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes', '--again'], context)
    expect(code).toBe(1)
    expect(out.join('\n')).toContain('list-5: its list does not verify, using list-4')
    expect(error.join('\n')).toContain('KLAX (Los Angeles)')
    expect(fake.drafts).toEqual([])
  })

  it('stopsOnAReadErrorWithOrWithoutAgainWithNoFallbackNoCureAndNoWrite', async () => {
    const lists = { 'list-4': signedListBytes(listOf(4, [listedBefore('KLAX', 'Los Angeles')])) }
    for (const flags of [[], ['--again']]) {
      const fake = fakeWithLists(lists, { listReadErrors: { 'list-5': 'network down' } })
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes', ...flags], context)
      expect(code).toBe(1)
      expect(error.at(-1)).toBe('publish: could not read the list of list-5: network down')
      expect(fake.calls).toEqual(REFUSED_CALLS)
    }
  })
})

describe('githubReleases', () => {
  it('removesTauriSigningVariablesFromTheGhEnvironment', () => {
    const cleaned = ghEnvironment({
      PATH: 'x',
      HOME: 'h',
      TAURI_SIGNING_PRIVATE_KEY: 'private',
      TAURI_SIGNING_PRIVATE_KEY_PASSWORD: 'password',
      TAURI_SIGNING_PRIVATE_KEY_PATH: 'path',
    })
    expect(cleaned).toEqual({ PATH: 'x', HOME: 'h' })
  })

  it('deleteDraftRefusesPublishedAndUnreadableReleasesAndDeletesOnlyADraft', async () => {
    const commands: string[][] = []
    const make = (state: () => string) =>
      new GhReleases((args) => {
        commands.push(args)
        if (args[0] === 'api' && args[1] === `repos/${REPO_SLUG}/releases/7`) return state()
        if (args[0] === 'api' && args.includes('DELETE')) return ''
        throw new Error(`unexpected gh ${args.join(' ')}`)
      })
    const deletes = () => commands.filter((args) => args.includes('DELETE'))

    const published = make(() => JSON.stringify({ id: 7, tag_name: 'list-1', draft: false }))
    await expect(published.deleteDraft(7)).rejects.toThrow(/not a draft/)
    expect(deletes()).toEqual([])

    const unreadable = make(() => {
      throw new Error(`gh api repos/${REPO_SLUG}/releases/7 failed: network down`)
    })
    await expect(unreadable.deleteDraft(7)).rejects.toThrow(/network down/)
    expect(deletes()).toEqual([])

    const draft = make(() => JSON.stringify({ id: 7, tag_name: 'list-1', draft: true }))
    await expect(draft.deleteDraft(7)).resolves.toBeUndefined()
    expect(deletes()).toEqual([['api', '-X', 'DELETE', `repos/${REPO_SLUG}/releases/7`]])
  })

  it('readsThePublishedListByTagFromThePublicAddressAndRefusesADraft', async () => {
    const commands: string[][] = []
    const releases = new GhReleases((args) => {
      commands.push(args)
      throw new Error(`unexpected gh ${args.join(' ')}`)
    })
    const urls: string[] = []
    releases.downloadPublic = async (url) => {
      urls.push(url)
      return Buffer.from('hello')
    }
    const published = releaseEntry(41, 'list-5', false, [{ name: 'scenery-1.txt', size: 5 }])
    await expect(releases.readPublishedList(published)).resolves.toEqual({
      kind: 'bytes',
      bytes: Buffer.from('hello'),
    })
    expect(urls).toEqual([`${RELEASES}/download/list-5/scenery-1.txt`])

    const noList = releaseEntry(42, 'list-6', false, [{ name: 'tower.glb', size: 4 }])
    await expect(releases.readPublishedList(noList)).resolves.toEqual({ kind: 'missing' })
    expect(urls).toHaveLength(1)

    const draft = releaseEntry(43, 'list-7', true, [{ name: 'scenery-1.txt', size: 5 }])
    await expect(releases.readPublishedList(draft)).rejects.toThrow(/draft/)
    expect(urls).toHaveLength(1)
    expect(commands).toEqual([])
  })

  it('throwsWhenAListedPublishedListCannotBeDownloadedInsteadOfCallingItMissing', async () => {
    const releases = new GhReleases(() => {
      throw new Error('unexpected gh call')
    })
    releases.downloadPublic = async (url) => {
      throw new Error(`downloading ${url} answered HTTP 500`)
    }
    const published = releaseEntry(41, 'list-5', false, [{ name: 'scenery-1.txt', size: 5 }])
    await expect(releases.readPublishedList(published)).rejects.toThrow(/HTTP 500/)
  })

  it('deletesOnlyTheDraftIdWhenAPublishedAndADraftShareATag', async () => {
    const commands: string[][] = []
    const listed = [
      JSON.stringify({ id: 41, tag: 'list-5', draft: false, files: [{ name: 'scenery-1.txt', size: 3 }] }),
      JSON.stringify({ id: 42, tag: 'list-5', draft: true, files: [{ name: 'tower.glb', size: 4 }] }),
    ].join('\n')
    const releases = new GhReleases((args) => {
      commands.push(args)
      if (args[0] === 'api' && args[1] === `repos/${REPO_SLUG}/releases?per_page=100`) return listed
      if (args[0] === 'api' && args[1] === `repos/${REPO_SLUG}/releases/42`) {
        return JSON.stringify({ id: 42, tag_name: 'list-5', draft: true, assets: [] })
      }
      if (args[0] === 'api' && args.includes('DELETE')) return ''
      throw new Error(`unexpected gh ${args.join(' ')}`)
    })
    const entries = await releases.listReleases()
    expect(entries.map((entry) => [entry.id, entry.draft])).toEqual([
      [41, false],
      [42, true],
    ])
    await expect(releases.deleteDraft(42)).resolves.toBeUndefined()
    const deletes = commands.filter((args) => args.includes('DELETE'))
    expect(deletes).toEqual([['api', '-X', 'DELETE', `repos/${REPO_SLUG}/releases/42`]])
    expect(commands.some((args) => args.includes(`repos/${REPO_SLUG}/releases/41`))).toBe(false)
  })

  it('listsEveryPageOfReleasesIncludingDrafts', async () => {
    const commands: string[][] = []
    const releases = new GhReleases((args) => {
      commands.push(args)
      return [
        JSON.stringify({ id: 11, tag: 'list-1', draft: false, files: [{ name: 'scenery-1.txt', size: 12 }] }),
        JSON.stringify({
          id: 12,
          tag: 'list-2',
          draft: true,
          files: [
            { name: 'tower.glb', size: 34 },
            { name: 'scenery-1.txt', size: 56 },
          ],
        }),
      ].join('\n')
    })
    const listed = await releases.listReleases()
    expect(commands).toEqual([
      [
        'api',
        `repos/${REPO_SLUG}/releases?per_page=100`,
        '--paginate',
        '--jq',
        '.[] | {id, tag: .tag_name, draft, files: [.assets[] | {name, size}]}',
      ],
    ])
    expect(listed).toEqual([
      { id: 11, tag: 'list-1', draft: false, files: [{ name: 'scenery-1.txt', size: 12 }] },
      {
        id: 12,
        tag: 'list-2',
        draft: true,
        files: [
          { name: 'tower.glb', size: 34 },
          { name: 'scenery-1.txt', size: 56 },
        ],
      },
    ])
  })

  it('refusesAReleaseLineThatLacksAFieldOrHasTheWrongType', async () => {
    const badLines = [
      ['{"tag":"list-1","draft":false,"files":[]}', /id/],
      ['{"id":"1","tag":"list-1","draft":false,"files":[]}', /id/],
      ['{"id":1,"draft":false,"files":[]}', /tag/],
      ['{"id":1,"tag":"list-1","draft":"no","files":[]}', /draft/],
      ['{"id":1,"tag":"list-1","draft":false,"files":{}}', /files/],
      ['{"id":1,"tag":"list-1","draft":false,"files":[{"size":2}]}', /name/],
      ['{"id":1,"tag":"list-1","draft":false,"files":[{"name":"a","size":"2"}]}', /size/],
    ] as const
    for (const [line, field] of badLines) {
      const releases = new GhReleases(() => line)
      await expect(releases.listReleases()).rejects.toThrow(field)
    }
  })

  it('namesTheCreateCommandWhenTheRepositoryIsMissing', async () => {
    const messages = [
      `gh api repos/${REPO_SLUG}/releases?per_page=100 failed: gh: Not Found (HTTP 404)`,
      `gh api repos/${REPO_SLUG}/releases?per_page=100 failed: gh: Could not resolve to a Repository with the name '${REPO_SLUG}'.`,
    ]
    for (const message of messages) {
      const releases = new GhReleases(() => {
        throw new Error(message)
      })
      await expect(releases.listReleases()).rejects.toThrow(
        `repository ${REPO_SLUG} does not exist on GitHub; create it with: ${CREATE_REPOSITORY_COMMAND}`,
      )
    }
  })

  it('listsEveryTagNotOnlyThoseOfLists', async () => {
    const commands: string[][] = []
    const releases = new GhReleases((args) => {
      commands.push(args)
      return 'refs/tags/list-1\nrefs/tags/v2.0\nrefs/tags/backup\n'
    })
    await expect(releases.listTags()).resolves.toEqual(['list-1', 'v2.0', 'backup'])
    expect(commands).toEqual([
      ['api', `repos/${REPO_SLUG}/git/matching-refs/tags/`, '--paginate', '--jq', '.[].ref'],
    ])
  })

  it('publishesByIdAndAlwaysSendsMakeLatest', async () => {
    const commands: string[][] = []
    const releases = new GhReleases((args) => {
      commands.push(args)
      return ''
    })
    await releases.publish(7, { latest: true })
    await releases.publish(7, { latest: false })
    expect(commands).toEqual([
      ['api', '-X', 'PATCH', `repos/${REPO_SLUG}/releases/7`, '-F', 'draft=false', '-f', 'make_latest=true'],
      ['api', '-X', 'PATCH', `repos/${REPO_SLUG}/releases/7`, '-F', 'draft=false', '-f', 'make_latest=false'],
    ])
  })

  it('treatsAnHttp404ReleaseAsMissingAndThrowsEveryOtherFailure', async () => {
    const commands: string[][] = []
    const missing = new GhReleases((args) => {
      commands.push(args)
      throw new Error(`gh api repos/${REPO_SLUG}/releases/9 failed: gh: Not Found (HTTP 404)`)
    })
    await expect(missing.releaseState(9)).resolves.toBe('missing')
    expect(commands).toEqual([['api', `repos/${REPO_SLUG}/releases/9`]])

    const failed = new GhReleases(() => {
      throw new Error(`gh api repos/${REPO_SLUG}/releases/9 failed: gh: Internal Server Error (HTTP 500)`)
    })
    await expect(failed.releaseState(9)).rejects.toThrow(/HTTP 500/)
  })

  it('createDraftStagesFilesAndReturnsTheOneDraftWithItsTag', async () => {
    const commands: string[][] = []
    const uploadDir = makeTemp('tc3d-pub-upload-')
    const uploadPath = join(uploadDir, 'scenery-1.txt')
    writeFileSync(uploadPath, 'signed')
    const listed = [
      JSON.stringify({ id: 50, tag: 'list-1', draft: false, files: [] }),
      JSON.stringify({ id: 51, tag: 'list-1', draft: true, files: [{ name: 'scenery-1.txt', size: 7 }] }),
    ].join('\n')
    const releases = new GhReleases((args) => {
      commands.push(args)
      if (args[0] === 'release' && args[1] === 'create') return ''
      if (args[0] === 'api' && args[1] === `repos/${REPO_SLUG}/releases?per_page=100`) return listed
      throw new Error(`unexpected gh ${args.join(' ')}`)
    })
    const created = await releases.createDraft('list-1', 'Scenery 1', 'notes', [
      { name: 'scenery-1.txt', path: uploadPath },
    ])
    expect(created).toEqual({
      id: 51,
      tag: 'list-1',
      draft: true,
      files: [{ name: 'scenery-1.txt', size: 7 }],
    })
    expect(commands).toHaveLength(2)
    expect(commands[0].slice(0, 9)).toEqual([
      'release',
      'create',
      'list-1',
      '-R',
      REPO_SLUG,
      '--draft',
      '--title',
      'Scenery 1',
      '--notes',
    ])
    expect(commands[0][9]).toBe('notes')
    expect(commands[0][10]).toMatch(/scenery-1\.txt$/)
    expect(commands.some((args) => args.includes('DELETE'))).toBe(false)
  })

  it('createDraftOnlyWarnsWhenItsUploadFolderCannotBeRemoved', async () => {
    cleanup.prefix = 'tc3d-scenery-upload-'
    const line = JSON.stringify({ id: 51, tag: 'list-1', draft: true, files: [] })
    for (const failure of [null, 'gh release create failed']) {
      const warnings: string[] = []
      const releases = new GhReleases(
        (args) => {
          if (args[0] !== 'release') return line
          if (failure) throw new Error(failure)
          return ''
        },
        (warning) => warnings.push(warning),
      )
      const created = releases.createDraft('list-1', 'Scenery 1', 'notes', [])
      if (failure) await expect(created).rejects.toThrow(failure)
      else await expect(created).resolves.toMatchObject({ id: 51 })
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toMatch(/^warning: could not remove the temporary folder .*tc3d-scenery-upload-.*EBUSY/)
    }
  })

  it('createDraftRefusesNoDraftOrSeveralDraftsWithTheTagWithoutDeleting', async () => {
    const uploadDir = makeTemp('tc3d-pub-upload-')
    const uploadPath = join(uploadDir, 'scenery-1.txt')
    writeFileSync(uploadPath, 'signed')
    const files = [{ name: 'scenery-1.txt', path: uploadPath }]
    const cases = [
      {
        tag: 'list-1',
        listed: [
          JSON.stringify({ id: 50, tag: 'list-1', draft: false, files: [] }),
          JSON.stringify({ id: 52, tag: 'list-2', draft: true, files: [] }),
        ].join('\n'),
        expected: /ids: none.*nothing was deleted/,
      },
      {
        tag: 'list-2',
        listed: [
          JSON.stringify({ id: 60, tag: 'list-2', draft: true, files: [] }),
          JSON.stringify({ id: 61, tag: 'list-2', draft: true, files: [] }),
        ].join('\n'),
        expected: /ids: 60, 61.*nothing was deleted/,
      },
    ]
    for (const testCase of cases) {
      const commands: string[][] = []
      const releases = new GhReleases((args) => {
        commands.push(args)
        if (args[0] === 'release' && args[1] === 'create') return ''
        if (args[0] === 'api' && args[1] === `repos/${REPO_SLUG}/releases?per_page=100`) return testCase.listed
        throw new Error(`unexpected gh ${args.join(' ')}`)
      })
      const failure = await releases.createDraft(testCase.tag, 'T', 'N', files).then(
        () => null,
        (error: unknown) => error,
      )
      expect(failure).toBeInstanceOf(DraftLookupError)
      expect((failure as Error).message).toMatch(testCase.expected)
      expect(commands.some((args) => args.includes('DELETE'))).toBe(false)
    }
  })

  it('downloadsPublicFilesWithFetchWithoutLoginFollowingRedirects', async () => {
    const requests: string[] = []
    let authorization: string | undefined
    const server = createServer((request, response) => {
      requests.push(request.url ?? '')
      if (request.headers.authorization) authorization = String(request.headers.authorization)
      if (request.url === '/redirect') {
        response.writeHead(302, { Location: '/final' })
        response.end()
        return
      }
      if (request.url === '/final') {
        response.writeHead(200)
        response.end('hello public')
        return
      }
      response.writeHead(404)
      response.end('missing')
    })
    await new Promise<void>((resolveListen) => {
      server.listen(0, '127.0.0.1', () => resolveListen())
    })
    try {
      const port = (server.address() as AddressInfo).port
      const releases = new GhReleases()
      const base = `http://127.0.0.1:${port}`
      const bytes = await releases.downloadPublic(`${base}/redirect`)
      expect(bytes.toString('utf8')).toBe('hello public')
      expect(requests).toEqual(['/redirect', '/final'])
      expect(authorization).toBeUndefined()
      await expect(releases.downloadPublic(`${base}/bad`)).rejects.toThrow(/404/)
    } finally {
      await new Promise<void>((resolveClose) => {
        server.close(() => resolveClose())
      })
    }
  })
})

describe('the script itself', () => {
  it('starts in plain Node, which strips types and runs nothing else of TypeScript', () => {
    const script = join(__dirname, '..', 'scripts', 'scenery', 'publish.ts')
    const run = spawnSync(process.execPath, [script, 'nonsense'], { encoding: 'utf8' })
    expect(run.stderr).toContain('usage: node scripts/scenery/publish.ts check|publish [--yes] [--again]|public-key')
    expect(run.status).toBe(1)
  })
})

describe('the cab in the list', () => {
  function cabFiles(code: string, author?: string): Record<string, Buffer | string> {
    const source = JSON.parse(manifest(code))
    source.models[0] = { ...source.models[0], role: 'cab', ...(author !== undefined && { author }) }
    return { ...defaultFiles(code), 'manifest.json': JSON.stringify(source) }
  }

  const nothingPublished = { releases: [], tags: [], files: new Map() }

  function firstPlan() {
    writeFolder(sceneryRoot, 'KSFO', cabFiles('KSFO', ' DN '))
    writeFolder(sceneryRoot, 'KOAK', cabFiles('KOAK'))
    writeFolder(sceneryRoot, 'KLAX', defaultFiles('KLAX'))
    return planPublication(null, checkScenery(sceneryRoot, CITIES), nothingPublished, false)
  }

  it('names the author of an airport with a cab, and gives an airport without one no key', () => {
    const plan = firstPlan()
    const [klax, koak, ksfo] = JSON.parse(plan.listBytes.toString('utf8')).airports
    expect(Object.keys(klax)).toEqual(['code', 'name', 'version', 'format', 'files', 'card'])
    expect(Object.keys(ksfo)).toEqual(['code', 'name', 'version', 'format', 'files', 'card', 'cab'])
    expect(koak.cab).toEqual({})
    expect(ksfo.cab).toEqual({ author: 'DN' })
    expect(parseListJson(plan.listBytes)).toEqual(plan.list)
  })

  it('writes the same bytes as before for an airport without a cab', () => {
    writeValidScenery()
    const current = checkScenery(sceneryRoot, CITIES)
    const plan = planPublication(null, current, nothingPublished, false)
    const before: SceneryList = { release: 1, airports: current.map(listedAsScanned) }
    expect(plan.listBytes).toEqual(serializeList(before))
  })

  it.each([[null], ['DN'], [[]], [{ author: 5 }], [{ author: '' }], [{ author: 'a'.repeat(61) }], [{ author: 'a\nb' }]])(
    'throws on the malformed cab %j',
    (cab) => {
      const list = JSON.parse(firstPlan().listBytes.toString('utf8'))
      list.airports[2].cab = cab
      expect(() => parseListJson(Buffer.from(JSON.stringify(list)))).toThrow(/airports\[2\]\.cab/)
    },
  )

  it('trims a listed author as JavaScript trims', () => {
    const list = JSON.parse(firstPlan().listBytes.toString('utf8'))
    const authorOf = (author: string) => {
      list.airports[2].cab = { author }
      return parseListJson(Buffer.from(JSON.stringify(list))).airports[2].cab?.author
    }
    expect(authorOf('\uFEFFDN\uFEFF')).toBe('DN')
    expect(authorOf('\u0085DN')).toBe('\u0085DN')
    expect(() => authorOf('\uFEFF')).toThrow(/airports\[2\]\.cab/)
  })

  it('keeps the cab of an unchanged airport', () => {
    const previous = firstPlan().list
    const releases = previous.airports.map(({ code }, at) => releaseEntry(at + 1, `${code}-v1.0.0`, false))
    const published = { releases, tags: [], files: new Map() }
    const plan = planPublication(previous, checkScenery(sceneryRoot, CITIES), published, false)
    expect(plan.nothingChanged).toBe(true)
    expect(plan.list.airports[2].cab).toEqual({ author: 'DN' })
  })
})
