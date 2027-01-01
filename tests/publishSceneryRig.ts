import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest'
import { NODE_SCENERY_FILES, checkScenery } from '../scripts/scenery/publish/checks.ts'
import { DraftLookupError, type SceneryReleases } from '../scripts/scenery/publish/github.ts'
import { listNumber, parseListJson, serializeList } from '../scripts/scenery/publish/list.ts'
import type { PublishContext } from '../scripts/scenery/publish.ts'
import { readPublicKey, signListJson, verifySignedList } from '../scripts/scenery/publish/signature.ts'
import type {
  ListedAirport,
  PublishedListRead,
  ReleaseAsset,
  ReleaseEntry,
  ReleaseState,
  ScannedAirport,
  SceneryFile,
  SceneryList,
  UploadFile
} from '../scripts/scenery/publish/types.ts'

export function failOnWarning(line: string): void {
  throw new Error(`unexpected warning: ${line}`)
}

export const REPO = resolve(__dirname, '..')
const TAURI_CLI = join(REPO, 'node_modules', '@tauri-apps', 'cli', 'tauri.js')
export const PASSWORD = 'throwaway test password'
export const REPO_SLUG = 'leftos/towercab-3d-scenery'
export const RELEASES = 'https://github.com/leftos/towercab-3d-scenery/releases'
export const LATEST_LIST = `${RELEASES}/latest/download/scenery-1.txt`
export const CITIES = new Map([
  ['KDEN', 'Denver'],
  ['KLAX', 'Los Angeles'],
  ['KOAK', 'Oakland'],
  ['KSFO', 'San Francisco'],
])

const tempDirs: string[] = []
let keyDir: string
export let keyPath: string
export let otherKeyPath: string
export let sceneryRoot: string
export let airportsPath: string
let commandsNone: string

export function makeTemp(prefix: string): string {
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

export function sha256(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex')
}

export function file(name: string, content: string): SceneryFile {
  return { name, size: Buffer.byteLength(content), sha256: sha256(content) }
}

function byName<T extends { name: string }>(a: T, b: T): number {
  return a.name < b.name ? -1 : a.name > b.name ? 1 : 0
}

export function scanned(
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

export function listed(code: string, name: string, version: string, contents: Record<string, string>): ListedAirport {
  return { code, name, version, format: 1, files: Object.entries(contents).map(([n, c]) => file(n, c)).sort(byName) }
}

/** An airport as an earlier publication listed it: its tower differs from the one writeValidScenery writes. */
export function listedBefore(code: string, name: string, version = '1.0.0'): ListedAirport {
  return listed(code, name, version, { 'manifest.json': manifest(code, ['tower.glb'], version), 'tower.glb': 'old-tower' })
}

/** The entry of an airport that did not change since the list. */
export function listedAsScanned(airport: ScannedAirport): ListedAirport {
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

export function lossyWebp(width = 640, height = 360, filler = 0): Buffer {
  const header = Buffer.from([0, 0, 0, 0x9d, 0x01, 0x2a, 0, 0, 0, 0])
  header.writeUInt16LE(width, 6)
  header.writeUInt16LE(height, 8)
  return webp('VP8 ', header, filler)
}

export function losslessWebp(width: number, height: number): Buffer {
  const header = Buffer.from([0x2f, 0, 0, 0, 0])
  header.writeUInt32LE((width - 1) | ((height - 1) << 14), 1)
  return webp('VP8L', header)
}

export function extendedWebp(width: number, height: number): Buffer {
  const header = Buffer.alloc(10)
  header.writeUIntLE(width - 1, 4, 3)
  header.writeUIntLE(height - 1, 7, 3)
  return webp('VP8X', header)
}

/** The start of a file with its RIFF length set to match, as a header that ends early. */
export function cutWebp(bytes: Buffer, length: number): Buffer {
  const cut = Buffer.from(bytes.subarray(0, length))
  cut.writeUInt32LE(length - 8, 4)
  return cut
}

export function glbFromText(text: string, chunkType = 0x4e4f534a): Buffer {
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

export function glb(json: unknown = { asset: { version: '2.0' } }): Buffer {
  return glbFromText(JSON.stringify(json))
}

export function manifest(code: string, models: string[] = ['tower.glb'], version = '1.0.0'): string {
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

export function defaultFiles(code: string, version = '1.0.0'): Record<string, Buffer | string> {
  return { 'tower.glb': glb(), 'manifest.json': manifest(code, ['tower.glb'], version), 'card.webp': lossyWebp() }
}

export function writeFolder(root: string, code: string, files: Record<string, Buffer | string>): string {
  const dir = join(root, code)
  mkdirSync(dir, { recursive: true })
  for (const [name, data] of Object.entries(files)) writeFileSync(join(dir, name), data)
  return dir
}

export function writeValidScenery(codes: string[] = ['KSFO'], versions: Record<string, string> = {}): void {
  for (const code of codes) writeFolder(sceneryRoot, code, defaultFiles(code, versions[code]))
}

/** Signs for real: each signing of the same list gives other bytes. */
export function signListAfresh(list: SceneryList): Buffer {
  const json = serializeList(list)
  const signature = signListJson(json, { keyPath, password: PASSWORD, repoRoot: REPO, warn: failOnWarning })
  return Buffer.concat([Buffer.from(signature, 'utf8'), json])
}

/** Signed lists by their JSON text: signing starts a process, and a list's bytes serve every test of a file. */
const signedLists = new Map<string, Buffer>()

export function signedListBytes(list: SceneryList): Buffer {
  const key = serializeList(list).toString('utf8')
  let signed = signedLists.get(key)
  if (!signed) {
    signed = signListAfresh(list)
    signedLists.set(key, signed)
  }
  return Buffer.from(signed)
}

export function flipped(bytes: Buffer): Buffer {
  const copy = Buffer.from(bytes)
  copy[copy.length - 2] ^= 1
  return copy
}

export function releaseEntry(id: number, tag: string, draft: boolean, files: ReleaseAsset[] = []): ReleaseEntry {
  return { id, tag, draft, files }
}

export type FakeRelease = Pick<ReleaseEntry, 'tag' | 'draft'> & { id?: number; contents?: Record<string, Buffer | string> }

/** Where a publication is stopped: right after the step, by a failure or by the end of the process. */
interface Stop {
  step: 'create' | 'publish' | 'download'
  tag: string
  killed: boolean
}

export interface FakeOptions {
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
export class FakeReleases implements SceneryReleases {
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
export function releasesOf(list: SceneryList): FakeRelease[] {
  const airports = list.airports.map((airport) => ({ tag: `${airport.code}-v${airport.version}`, draft: false }))
  return [...airports, { tag: `list-${list.release}`, draft: false }]
}

export function fakeAfter(list: SceneryList, options: FakeOptions = {}): FakeReleases {
  return new FakeReleases({
    releases: releasesOf(list),
    publishedLists: { [`list-${list.release}`]: signedListBytes(list) },
    ...options,
  })
}

export function deleteCommand(id: number): string {
  return `gh api -X DELETE repos/${REPO_SLUG}/releases/${id}`
}

/** What a failed creation says about a draft it found with the tag. */
export function foundDraft(tag: string, id: number): string {
  return (
    `draft ${id} with tag ${tag} may belong to another publish; nothing was deleted; ` +
    `if no other publish is running, delete it with: ${deleteCommand(id)}`
  )
}

export function versionsOf(list: SceneryList): Record<string, string> {
  return Object.fromEntries(list.airports.map((airport) => [airport.code, airport.version]))
}

export const STARTING_CALLS = ['listReleases', 'repositoryIsEmpty', 'listTags']

/** The calls just before the draft of the list: another run may have published one meanwhile. */
export const LOOK_AGAIN_CALLS = ['listReleases', 'listTags']
export const NOT_PUBLISHED = 'the list was not published, so users see no change; run publish again to finish'
export const CHECK_COMMAND = 'node scripts/scenery/publish.ts check'

export function listUrl(release: number): string {
  return `${RELEASES}/download/list-${release}/scenery-1.txt`
}

/** The calls that publish one airport of the default files under release id `id`. */
export function airportCalls(tag: string, id: number): string[] {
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

export function contextFor(fake: FakeReleases, options: ContextOptions = {}) {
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

export function checkError(root: string, cities = CITIES, files?: typeof NODE_SCENERY_FILES): string {
  try {
    checkScenery(root, cities, files)
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
  throw new Error('expected the scenery checks to refuse')
}

/**
 * Registers the hooks of a publishing test file: the throwaway keys, each test's scenery root, airports and commands
 * files, and the clean-up. `takeHeld` gives the folders a test held against removal, and lets them go.
 */
export function usePublishRig(takeHeld: () => string[]): void {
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
    tempDirs.push(...takeHeld())
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()
      if (dir) rmSync(dir, { recursive: true, force: true })
    }
  })
}
