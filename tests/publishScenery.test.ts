import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { NODE_SCENERY_FILES, checkScenery, isAirportCode, loadCities } from '../scripts/scenery/publish/checks.ts'
import {
  CREATE_REPOSITORY_COMMAND,
  GhReleases,
  ghEnvironment,
  type SceneryReleases,
} from '../scripts/scenery/publish/github.ts'
import {
  nextReleaseNumber,
  noteLines,
  parseListJson,
  planPublication,
  serializeList,
} from '../scripts/scenery/publish/list.ts'
import { runCommand, type PublishContext } from '../scripts/scenery/publish.ts'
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
  ReleaseState,
  ReleaseTag,
  ScannedAirport,
  SceneryFile,
  SceneryList,
  UploadFile,
} from '../scripts/scenery/publish/types.ts'

const REPO = resolve(__dirname, '..')
const TAURI_CLI = join(REPO, 'node_modules', '@tauri-apps', 'cli', 'tauri.js')
const PASSWORD = 'throwaway test password'
const REPO_SLUG = 'leftos/towercab-3d-scenery'
const RELEASES = 'https://github.com/leftos/towercab-3d-scenery/releases'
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

function scanned(code: string, name: string, contents: Record<string, string> = { 'manifest.json': '{}' }): ScannedAirport {
  const files = Object.entries(contents)
    .map(([fileName, content]) => file(fileName, content))
    .sort(byName)
  const data: Record<string, Buffer> = {}
  for (const [fileName, content] of Object.entries(contents)) data[fileName] = Buffer.from(content)
  return { code, name, folder: join('/scenery', code), files, contents: data }
}

function listed(code: string, name: string, release: number, contents: Record<string, string>): ListedAirport {
  return { code, name, release, format: 1, files: Object.entries(contents).map(([n, c]) => file(n, c)).sort(byName) }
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

function manifest(code: string, models: string[] = ['tower.glb']): string {
  return JSON.stringify({
    type: 'scenery',
    name: code,
    author: 'TowerCab 3D',
    version: '1.0.0',
    airport: code,
    models: models.map((modelFile, at) => ({
      id: `model-${at}`,
      modelFile,
      position: { lat: 0, lon: 0 },
    })),
  })
}

function defaultFiles(code: string): Record<string, Buffer | string> {
  return { 'tower.glb': glb(), 'manifest.json': manifest(code) }
}

function writeFolder(root: string, code: string, files: Record<string, Buffer | string>): string {
  const dir = join(root, code)
  mkdirSync(dir, { recursive: true })
  for (const [name, data] of Object.entries(files)) writeFileSync(join(dir, name), data)
  return dir
}

function writeValidScenery(codes: string[] = ['KSFO']): void {
  for (const code of codes) writeFolder(sceneryRoot, code, defaultFiles(code))
}

function signedListBytes(list: SceneryList): Buffer {
  const json = serializeList(list)
  const signature = signListJson(json, { keyPath, password: PASSWORD, repoRoot: REPO })
  return Buffer.concat([Buffer.from(signature, 'utf8'), json])
}

function flipped(bytes: Buffer): Buffer {
  const copy = Buffer.from(bytes)
  copy[copy.length - 2] ^= 1
  return copy
}

function allAirportAssets(): ReleaseAsset[] {
  return [
    { name: 'KDEN-manifest.json', size: 1 },
    { name: 'KOAK-manifest.json', size: 1 },
    { name: 'KSFO-manifest.json', size: 1 },
    { name: 'scenery-1.txt', size: 1 },
  ]
}

interface FakeOptions {
  releases?: ReleaseTag[]
  publishedLists?: Record<string, Buffer>
  releaseAssets?: Record<string, ReleaseAsset[]>
  listReadErrors?: Record<string, string>
  tags?: string[]
  empty?: boolean
  failCreateBefore?: string
  failCreateAfter?: string
  failDelete?: string
  failPublishDraft?: string
  failPublishPublic?: string
  failPublishUnreadable?: string
  corruptAssets?: (assets: ReleaseAsset[]) => ReleaseAsset[]
  mutateDownload?: (url: string) => Buffer | null
}

class FakeReleases implements SceneryReleases {
  calls: string[] = []
  releases: ReleaseTag[]
  publishedLists: Record<string, Buffer>
  releaseAssets: Record<string, ReleaseAsset[]>
  listReadErrors: Record<string, string>
  tags: string[]
  empty: boolean
  publicFiles = new Map<string, Buffer>()
  uploadedFiles: UploadFile[] = []
  draftTitle = ''
  draftNotes = ''
  failCreateBefore?: string
  failCreateAfter?: string
  failDelete?: string
  failPublishDraft?: string
  failPublishPublic?: string
  failPublishUnreadable?: string
  corruptAssets?: (assets: ReleaseAsset[]) => ReleaseAsset[]
  mutateDownload?: (url: string) => Buffer | null
  private unreadableTags = new Set<string>()

  constructor(options: FakeOptions = {}) {
    this.releases = options.releases ?? []
    this.publishedLists = options.publishedLists ?? {}
    this.releaseAssets = options.releaseAssets ?? {}
    this.listReadErrors = options.listReadErrors ?? {}
    this.tags = options.tags ?? []
    this.empty = options.empty ?? false
    this.failCreateBefore = options.failCreateBefore
    this.failCreateAfter = options.failCreateAfter
    this.failDelete = options.failDelete
    this.failPublishDraft = options.failPublishDraft
    this.failPublishPublic = options.failPublishPublic
    this.failPublishUnreadable = options.failPublishUnreadable
    this.corruptAssets = options.corruptAssets
    this.mutateDownload = options.mutateDownload
  }

  async listReleases(): Promise<ReleaseTag[]> {
    this.calls.push('listReleases')
    return this.releases.map((release) => ({ ...release }))
  }

  async repositoryIsEmpty(): Promise<boolean> {
    this.calls.push('repositoryIsEmpty')
    return this.empty
  }

  async listTags(): Promise<string[]> {
    this.calls.push('listTags')
    return [...this.tags]
  }

  async readPublishedList(tag: string): Promise<PublishedListRead> {
    this.calls.push(`readPublishedList:${tag}`)
    const readError = this.listReadErrors[tag]
    if (readError) throw new Error(readError)
    const bytes = this.publishedLists[tag]
    return bytes ? { kind: 'bytes', bytes } : { kind: 'missing' }
  }

  async listReleaseAssets(tag: string): Promise<ReleaseAsset[]> {
    this.calls.push(`listReleaseAssets:${tag}`)
    return (this.releaseAssets[tag] ?? []).map((asset) => ({ ...asset }))
  }

  async createDraft(tag: string, title: string, notes: string, files: UploadFile[]): Promise<void> {
    this.calls.push('createDraft')
    if (this.failCreateBefore) throw new Error(this.failCreateBefore)
    this.draftTitle = title
    this.draftNotes = notes
    this.uploadedFiles = files
    this.releases.push({ tag, draft: true })
    for (const upload of files) {
      const bytes = readFileSync(upload.path)
      const url = upload.name === 'scenery-1.txt'
        ? `${RELEASES}/latest/download/scenery-1.txt`
        : `${RELEASES}/download/${tag}/${upload.name}`
      this.publicFiles.set(url, bytes)
    }
    if (this.failCreateAfter) throw new Error(this.failCreateAfter)
  }

  async listDraftAssets(_tag: string): Promise<ReleaseAsset[]> {
    this.calls.push('listDraftAssets')
    const assets = this.uploadedFiles.map((upload) => ({
      name: upload.name,
      size: readFileSync(upload.path).length,
    }))
    return this.corruptAssets ? this.corruptAssets(assets) : assets
  }

  async publishLatest(tag: string): Promise<void> {
    this.calls.push('publishLatest')
    if (this.failPublishDraft) throw new Error(this.failPublishDraft)
    if (this.failPublishPublic) {
      this.setPublished(tag)
      throw new Error(this.failPublishPublic)
    }
    if (this.failPublishUnreadable) {
      this.unreadableTags.add(tag)
      throw new Error(this.failPublishUnreadable)
    }
    this.setPublished(tag)
  }

  async releaseState(tag: string): Promise<ReleaseState> {
    this.calls.push(`releaseState:${tag}`)
    if (this.unreadableTags.has(tag)) throw new Error(`release ${tag} could not be read`)
    return this.stateOf(tag)
  }

  async deleteDraft(tag: string): Promise<void> {
    this.calls.push('deleteDraft')
    const state = this.stateOf(tag)
    if (state !== 'draft') throw new Error(`release ${tag} is not a draft (${state})`)
    if (this.failDelete) throw new Error(this.failDelete)
    this.releases = this.releases.filter((release) => !(release.tag === tag && release.draft))
  }

  async downloadPublic(url: string): Promise<Buffer> {
    this.calls.push(`downloadPublic:${url}`)
    const mutated = this.mutateDownload?.(url)
    if (mutated) return mutated
    const bytes = this.publicFiles.get(url)
    if (!bytes) throw new Error(`no public file at ${url}`)
    return bytes
  }

  private setPublished(tag: string): void {
    this.releases = this.releases.map((release) => (release.tag === tag ? { ...release, draft: false } : release))
  }

  private stateOf(tag: string): ReleaseState {
    const release = this.releases.find((item) => item.tag === tag)
    if (!release) return 'missing'
    return release.draft ? 'draft' : 'published'
  }
}

interface ContextOptions {
  password?: string | null
  askPassword?: () => Promise<string>
  commandsPath?: string
  confirmAnswer?: string
  confirmError?: string
  onConfirm?: () => void
}

function contextFor(fake: FakeReleases, options: ContextOptions = {}) {
  const out: string[] = []
  const error: string[] = []
  const confirmCalls: string[] = []
  const env: Record<string, string | undefined> = { TC3D_SCENERY_KEY: keyPath }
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
    sceneryRoot,
    airportsPath,
    commandsPath: options.commandsPath ?? commandsNone,
    repoRoot: REPO,
  }
  return { context, out, error, confirmCalls }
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
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

describe('sceneryList', () => {
  it('sortsAirportsAndFilesAndWritesTheExactBytes', () => {
    const manifestFile = file('manifest.json', '{}')
    const towerFile = file('tower.glb', 'glb')
    const list: SceneryList = {
      release: 2,
      airports: [
        { code: 'KSFO', name: 'San Francisco', release: 1, format: 1, files: [towerFile, manifestFile] },
        {
          code: 'KDEN',
          name: 'Denver',
          release: 2,
          format: 1,
          files: [file('westin-hotel.glb', 'glb'), manifestFile],
        },
      ],
    }
    const expected = `${JSON.stringify(
      {
        release: 2,
        airports: [
          {
            code: 'KDEN',
            name: 'Denver',
            release: 2,
            format: 1,
            files: [
              { name: 'manifest.json', size: manifestFile.size, sha256: manifestFile.sha256 },
              {
                name: 'westin-hotel.glb',
                size: Buffer.byteLength('glb'),
                sha256: sha256('glb'),
              },
            ],
          },
          {
            code: 'KSFO',
            name: 'San Francisco',
            release: 1,
            format: 1,
            files: [
              { name: 'manifest.json', size: manifestFile.size, sha256: manifestFile.sha256 },
              { name: 'tower.glb', size: towerFile.size, sha256: towerFile.sha256 },
            ],
          },
        ],
      },
      null,
      2,
    )}\n`
    expect(serializeList(list)).toEqual(Buffer.from(expected, 'utf8'))
    expect(serializeList(list).toString('utf8')).toMatch(/\n$/)
    expect(parseListJson(Buffer.from(expected, 'utf8'))).toEqual(JSON.parse(expected))
  })

  it('makesTheFirstPublicationReleaseOneForEveryAirport', () => {
    expect(nextReleaseNumber([])).toBe(1)
    const current = [
      scanned('KSFO', 'San Francisco', { 'manifest.json': 'm', 'tower.glb': 't' }),
      scanned('KOAK', 'Oakland', { 'manifest.json': 'm' }),
      scanned('KDEN', 'Denver', { 'manifest.json': 'm', 'tower.glb': 'd' }),
    ]
    const plan = planPublication(null, current, 1)
    expect(plan.nothingChanged).toBe(false)
    expect(plan.list.release).toBe(1)
    expect(plan.list.airports.map((airport) => airport.code)).toEqual(['KDEN', 'KOAK', 'KSFO'])
    for (const airport of plan.list.airports) {
      expect({ code: airport.code, release: airport.release, format: airport.format }).toEqual({
        code: airport.code,
        release: 1,
        format: 1,
      })
    }
    expect(plan.changed.map((change) => change.kind)).toEqual(['new', 'new', 'new'])
    expect(noteLines(plan.changed)).toEqual([
      'New: Denver (KDEN)',
      'New: Oakland (KOAK)',
      'New: San Francisco (KSFO)',
    ])
    expect(plan.uploads.map((upload) => upload.assetName)).toEqual([
      'KDEN-manifest.json',
      'KDEN-tower.glb',
      'KOAK-manifest.json',
      'KSFO-manifest.json',
      'KSFO-tower.glb',
    ])
    expect(plan.uploads.find((upload) => upload.assetName === 'KDEN-tower.glb')?.path).toBe(
      join('/scenery/KDEN/tower.glb'),
    )
  })

  it('givesTheNewReleaseToTheChangedAirportOnly', () => {
    expect(
      nextReleaseNumber([
        { tag: 'r1', draft: false },
        { tag: 'r3', draft: false },
        { tag: 'other', draft: false },
      ]),
    ).toBe(4)
    const contents = { 'manifest.json': 'm', 'tower.glb': 'old' }
    const previous: SceneryList = {
      release: 1,
      airports: [
        listed('KDEN', 'Denver', 1, contents),
        listed('KLAX', 'Los Angeles', 1, contents),
        listed('KOAK', 'Oakland', 1, contents),
      ],
    }
    const current = [
      scanned('KDEN', 'Denver', contents),
      scanned('KLAX', 'Los Angeles', contents),
      scanned('KOAK', 'Oakland', { 'manifest.json': 'm', 'tower.glb': 'new' }),
    ]
    const plan = planPublication(previous, current, 2)
    const releases = Object.fromEntries(plan.list.airports.map((a) => [a.code, [a.release, a.format]]))
    expect(plan.list.release).toBe(2)
    expect(releases).toEqual({
      KDEN: [1, 1],
      KLAX: [1, 1],
      KOAK: [2, 1],
    })
    expect(plan.changed).toHaveLength(1)
    expect({ code: plan.changed[0].code, kind: plan.changed[0].kind }).toEqual({
      code: 'KOAK',
      kind: 'updated',
    })
    expect(noteLines(plan.changed)).toEqual(['Updated: Oakland (KOAK)'])
    expect(plan.uploads.map((upload) => upload.assetName)).toEqual([
      'KOAK-manifest.json',
      'KOAK-tower.glb',
    ])
  })

  it('changesOnlyTheListWhenOnlyTheNameChanged', () => {
    const contents = { 'manifest.json': 'm', 'tower.glb': 'same' }
    const previous: SceneryList = {
      release: 1,
      airports: [listed('KSFO', 'San Francisco', 1, contents)],
    }
    const current = [scanned('KSFO', 'San Francisco Bay', contents)]
    const plan = planPublication(previous, current, 2)
    expect(plan.nothingChanged).toBe(false)
    expect(plan.list.release).toBe(2)
    expect(plan.list.airports[0].name).toBe('San Francisco Bay')
    expect(plan.list.airports[0].release).toBe(1)
    expect(plan.uploads).toEqual([])
    expect(noteLines(plan.changed)).toEqual(['Updated: San Francisco Bay (KSFO)'])
    expect(plan.listBytes.equals(serializeList(previous))).toBe(false)
  })

  it('publishesNothingWhenNothingChanged', async () => {
    writeValidScenery(['KSFO'])
    const current = checkScenery(sceneryRoot, CITIES)
    const previous: SceneryList = {
      release: 1,
      airports: current.map((airport) => ({
        code: airport.code,
        name: airport.name,
        release: 1,
        format: 1,
        files: airport.files,
      })),
    }
    const plan = planPublication(previous, current, 2)
    expect(plan.nothingChanged).toBe(true)
    expect(plan.uploads).toEqual([])
    expect(plan.changed).toEqual([])
    expect(plan.listBytes).toEqual(serializeList(previous))

    const previousBytes = signedListBytes(previous)
    const fake = new FakeReleases({ releases: [{ tag: 'r1', draft: false }], publishedLists: { r1: previousBytes } })
    const { context, out, confirmCalls } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(0)
    expect(out.join('\n')).toContain('nothing to publish')
    expect(fake.calls).toEqual(['listReleases', 'repositoryIsEmpty', 'listTags', 'readPublishedList:r1'])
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
    writeFolder(sceneryRoot, 'KSFO', { 'manifest.json': manifest('KSFO'), 'tower.glb': model })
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
    writeFolder(sceneryRoot, 'KSFO', { 'manifest.json': manifest('KSFO'), 'tower.glb': model })
    const airports = checkScenery(sceneryRoot, CITIES)
    expect(airports).toHaveLength(1)
    expect(airports[0].code).toBe('KSFO')
    expect(airports[0].name).toBe('San Francisco')
    expect(airports[0].files).toEqual([
      { name: 'manifest.json', size: Buffer.byteLength(manifest('KSFO')), sha256: sha256(manifest('KSFO')) },
      { name: 'tower.glb', size: model.length, sha256: sha256(model) },
    ])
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

describe('sceneryRefusalsThroughTheFlow', () => {
  it('refusesALeftOverDraftByNameWithTheDeleteCommand', async () => {
    writeValidScenery()
    const fake = new FakeReleases({ releases: [{ tag: 'r2', draft: true }] })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(error.join('\n')).toContain('r2')
    expect(error.join('\n')).toContain(`gh release delete r2 -R ${REPO_SLUG} --yes`)
    expect(fake.calls).toEqual(['listReleases'])
  })

  it('refusesAPreviousListWithABrokenSignature', async () => {
    writeValidScenery()
    const previous: SceneryList = {
      release: 1,
      airports: [listed('KSFO', 'San Francisco', 1, { 'manifest.json': manifest('KSFO') })],
    }
    const broken = signedListBytes(previous)
    broken[broken.length - 2] ^= 1
    const fake = new FakeReleases({ releases: [{ tag: 'r1', draft: false }], publishedLists: { r1: broken } })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(error.join('\n')).toMatch(/signature does not match the signed bytes/)
    expect(fake.calls).toEqual([
      'listReleases',
      'repositoryIsEmpty',
      'listTags',
      'readPublishedList:r1',
      'listReleaseAssets:r1',
    ])
  })

  it('refusesAnAirportThatVanishedFromScenery', async () => {
    writeValidScenery(['KSFO'])
    const previous: SceneryList = {
      release: 1,
      airports: [
        listed('KSFO', 'San Francisco', 1, { 'manifest.json': manifest('KSFO'), 'tower.glb': 'x' }),
        listed('KLAX', 'Los Angeles', 1, { 'manifest.json': manifest('KLAX'), 'tower.glb': 'x' }),
      ],
    }
    const previousBytes = signedListBytes(previous)
    const fake = new FakeReleases({ releases: [{ tag: 'r1', draft: false }], publishedLists: { r1: previousBytes } })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(error.join('\n')).toContain('KLAX (Los Angeles)')
    expect(error.join('\n')).toMatch(/no folder in scenery/)
    expect(fake.calls).toEqual(['listReleases', 'repositoryIsEmpty', 'listTags', 'readPublishedList:r1'])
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
    const signature = signListJson(json, { keyPath, password: PASSWORD, repoRoot: REPO })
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
    const signature = signListJson(json, { keyPath, password: PASSWORD, repoRoot: REPO })
    const signed = Buffer.concat([Buffer.from(signature, 'utf8'), json])
    signed[signed.length - 2] ^= 1
    expect(() => verifySignedList(signed, readPublicKey(keyPath).keyLine)).toThrow(
      /signature does not match the signed bytes/,
    )
  })

  it('refusesATrustedCommentByteFlippedAfterSigning', () => {
    const json = Buffer.from('{"release":1,"airports":[]}\n')
    const signature = signListJson(json, { keyPath, password: PASSWORD, repoRoot: REPO })
    const lines = signature.split('\n')
    lines[2] = lines[2].replace(/\d/, (digit) => (digit === '9' ? '8' : String(Number(digit) + 1)))
    const changed = Buffer.concat([Buffer.from(`${lines.join('\n')}`, 'utf8'), json])
    expect(() => verifySignedList(changed, readPublicKey(keyPath).keyLine)).toThrow(
      /trusted comment signature does not match/,
    )
  })

  it('refusesASignatureMadeWithAnotherKey', () => {
    const json = Buffer.from('{"release":1,"airports":[]}\n')
    const signature = signListJson(json, { keyPath: otherKeyPath, password: PASSWORD, repoRoot: REPO })
    const signed = Buffer.concat([Buffer.from(signature, 'utf8'), json])
    expect(() => verifySignedList(signed, readPublicKey(keyPath).keyLine)).toThrow(/different key id/)
  })

  it('refusesALegacySignatureAlgorithm', () => {
    const json = Buffer.from('{"release":1,"airports":[]}\n')
    const signature = signListJson(json, { keyPath, password: PASSWORD, repoRoot: REPO })
    const lines = signature.split('\n')
    const raw = Buffer.from(lines[1], 'base64')
    raw.write('Ed', 0, 'latin1')
    lines[1] = raw.toString('base64')
    const signed = Buffer.concat([Buffer.from(lines.join('\n'), 'utf8'), json])
    expect(() => verifySignedList(signed, readPublicKey(keyPath).keyLine)).toThrow(/legacy Ed algorithm/)
  })

  it('keepsThePasswordOutOfOutputEvenWhenSigningFailsWithAWrongOne', async () => {
    const wrong = `${PASSWORD} wrong`
    expect(() => signListJson(Buffer.from('{}'), { keyPath, password: wrong, repoRoot: REPO })).toThrow(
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
  it('recordsTheCallsInOrderAndUploadsOnlyTheChangedAirports', async () => {
    writeValidScenery(['KSFO', 'KLAX', 'KOAK'])
    const current = checkScenery(sceneryRoot, CITIES)
    const previousAirports = current.map((airport) => ({
      code: airport.code,
      name: airport.name,
      release: 1,
      format: 1,
      files:
        airport.code === 'KOAK'
          ? [file('manifest.json', manifest('KOAK', ['tower.glb'])), file('tower.glb', 'old-tower')]
          : airport.files,
    }))
    const previous: SceneryList = { release: 1, airports: previousAirports }
    const previousBytes = signedListBytes(previous)
    const fake = new FakeReleases({ releases: [{ tag: 'r1', draft: false }], publishedLists: { r1: previousBytes } })
    const { context, out, error, confirmCalls } = contextFor(fake)
    const code = await runCommand(['publish'], context)
    expect(code).toBe(0)
    expect(confirmCalls).toHaveLength(1)
    expect(fake.calls).toEqual([
      'listReleases',
      'repositoryIsEmpty',
      'listTags',
      'readPublishedList:r1',
      'createDraft',
      'listDraftAssets',
      'publishLatest',
      `downloadPublic:${RELEASES}/latest/download/scenery-1.txt`,
      `downloadPublic:${RELEASES}/download/r2/KOAK-manifest.json`,
      `downloadPublic:${RELEASES}/download/r2/KOAK-tower.glb`,
    ])
    expect(fake.uploadedFiles.map((upload) => upload.name)).toEqual([
      'KOAK-manifest.json',
      'KOAK-tower.glb',
      'scenery-1.txt',
    ])
    expect(fake.draftTitle).toBe('Scenery 2')
    expect(fake.draftNotes).toBe('Updated: Oakland (KOAK)')
    const latest = fake.publicFiles.get(`${RELEASES}/latest/download/scenery-1.txt`)
    expect(latest).toBeDefined()
    const published = parseListJson(verifySignedList(latest!, readPublicKey(keyPath).keyLine))
    expect(published.release).toBe(2)
    expect(published.airports.map((a) => [a.code, a.release, a.format])).toEqual([
      ['KLAX', 1, 1],
      ['KOAK', 2, 1],
      ['KSFO', 1, 1],
    ])
    expect(out.join('\n')).toContain('publication r2')
    expect(out.join('\n')).toContain('Updated: Oakland (KOAK)')
    expect(out.join('\n')).toContain('published r2')
    expect(error.join('\n')).toMatch(/PUBLIC_KEY .* None/)
    expect([...out, ...error].join('\n')).not.toContain(PASSWORD)
  })

  it('deletesTheDraftWhenAnUploadThrows', async () => {
    writeValidScenery()
    const fake = new FakeReleases({ failCreateAfter: 'upload failed' })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(fake.calls).toEqual([
      'listReleases',
      'repositoryIsEmpty',
      'listTags',
      'createDraft',
      'releaseState:r1',
      'deleteDraft',
    ])
    expect(error.join('\n')).toContain('upload failed')
    expect(error.join('\n')).toContain('deleted draft r1')
    expect(fake.releases).toEqual([])
  })

  it('leavesNoDraftWhenCreateFailsBeforeTheDraftExists', async () => {
    writeValidScenery()
    const fake = new FakeReleases({ failCreateBefore: 'upload failed' })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(fake.calls).toEqual([
      'listReleases',
      'repositoryIsEmpty',
      'listTags',
      'createDraft',
      'releaseState:r1',
    ])
    expect(error.join('\n')).toContain('upload failed')
    expect(error.join('\n')).not.toContain('deleted draft')
    expect(fake.releases).toEqual([])
  })

  it('deletesTheDraftWhenAnAssetOfTheWrongSizeAppears', async () => {
    writeValidScenery()
    const fake = new FakeReleases({
      corruptAssets: (assets) =>
        assets.map((asset) => (asset.name === 'scenery-1.txt' ? { ...asset, size: asset.size + 1 } : asset)),
    })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(fake.calls).toEqual([
      'listReleases',
      'repositoryIsEmpty',
      'listTags',
      'createDraft',
      'listDraftAssets',
      'deleteDraft',
    ])
    expect(error.join('\n')).toMatch(/scenery-1\.txt has size \d+, expected \d+/)
    expect(error.join('\n')).toContain('deleted draft r1')
    expect(fake.releases).toEqual([])
  })

  it('reportsBothErrorsWhenTheUploadAndTheDeletionThrow', async () => {
    writeValidScenery()
    const fake = new FakeReleases({ failCreateAfter: 'upload failed', failDelete: 'delete failed' })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    const text = error.join('\n')
    expect(text).toContain('upload failed')
    expect(text).toContain('delete failed')
    expect(text.indexOf('upload failed')).toBeLessThan(text.indexOf('delete failed'))
    expect(text).toContain('could not delete draft r1: delete failed')
    expect(fake.calls).toEqual([
      'listReleases',
      'repositoryIsEmpty',
      'listTags',
      'createDraft',
      'releaseState:r1',
      'deleteDraft',
    ])
  })

  it('deletesNothingAndExitsOneWhenAPublicFileDiffersAfterPublishing', async () => {
    writeValidScenery()
    const fake = new FakeReleases({
      mutateDownload: (url) => (url.endsWith('KSFO-tower.glb') ? Buffer.from('changed bytes') : null),
    })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(fake.calls).not.toContain('deleteDraft')
    expect(fake.releases).toEqual([{ tag: 'r1', draft: false }])
    const text = error.join('\n')
    expect(text).toContain('r1 is public')
    expect(text).toContain('KSFO-tower.glb')
    expect(text).toMatch(/does not match|differs/)
    expect(text).toContain('new publication')
    expect(text).toContain('node scripts/scenery/publish.ts publish --again KSFO')
  })

  it('makesNoWritingCallForCheck', async () => {
    writeValidScenery()
    const fake = new FakeReleases()
    const { context, out, error, confirmCalls } = contextFor(fake)
    const code = await runCommand(['check'], context)
    expect(code).toBe(0)
    expect(fake.calls).toEqual(['listReleases', 'repositoryIsEmpty', 'listTags'])
    expect(confirmCalls).toEqual([])
    expect(out.join('\n')).toContain('publication r1')
    expect(out.join('\n')).toContain('New: San Francisco (KSFO)')
    expect(error.join('\n')).toMatch(/PUBLIC_KEY .* None/)
  })

  it('deletesTheDraftWhenPublishLatestFailsWhileItIsStillADraft', async () => {
    writeValidScenery()
    const fake = new FakeReleases({ failPublishDraft: 'publish failed' })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(fake.calls).toEqual([
      'listReleases',
      'repositoryIsEmpty',
      'listTags',
      'createDraft',
      'listDraftAssets',
      'publishLatest',
      'releaseState:r1',
      'deleteDraft',
    ])
    expect(error.join('\n')).toContain('publish failed')
    expect(error.join('\n')).toContain('deleted draft r1')
    expect(fake.releases).toEqual([])
  })

  it('saysTheReleaseIsPublicAndDeletesNothingWhenPublishLatestFailsAfterPublishing', async () => {
    writeValidScenery()
    const fake = new FakeReleases({ failPublishPublic: 'publish failed' })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(fake.calls).toEqual([
      'listReleases',
      'repositoryIsEmpty',
      'listTags',
      'createDraft',
      'listDraftAssets',
      'publishLatest',
      'releaseState:r1',
    ])
    const text = error.join('\n')
    expect(text).toContain('publish failed')
    expect(text).toContain('r1 is public')
    expect(fake.releases).toEqual([{ tag: 'r1', draft: false }])
  })

  it('deletesNothingWhenTheReleaseCannotBeReadAfterPublishLatestFails', async () => {
    writeValidScenery()
    const fake = new FakeReleases({ failPublishUnreadable: 'publish failed' })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(fake.calls).toEqual([
      'listReleases',
      'repositoryIsEmpty',
      'listTags',
      'createDraft',
      'listDraftAssets',
      'publishLatest',
      'releaseState:r1',
    ])
    const text = error.join('\n')
    expect(text).toContain('publish failed')
    expect(text).toContain('could not read release r1')
    expect(text).not.toContain('deleted draft')
    expect(fake.releases).toEqual([{ tag: 'r1', draft: true }])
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
    const latest = fake.publicFiles.get(`${RELEASES}/latest/download/scenery-1.txt`)
    expect(latest).toBeDefined()
    const published = parseListJson(verifySignedList(latest!, readPublicKey(keyPath).keyLine))
    const ksfo = published.airports.find((airport) => airport.code === 'KSFO')!
    const uploadedTower = fake.publicFiles.get(`${RELEASES}/download/r1/KSFO-tower.glb`)!
    const entry = ksfo.files.find((fileInfo) => fileInfo.name === 'tower.glb')!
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
    expect(fake.calls).not.toContain('createDraft')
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
    expect(fake.calls).not.toContain('createDraft')
    expect(fake.releases).toEqual([])
  })

  it('againCountsNamedAirportsChangedEvenWhenTheirFilesEqualTheList', async () => {
    writeValidScenery(['KLAX', 'KOAK', 'KSFO'])
    const current = checkScenery(sceneryRoot, CITIES)
    const previous: SceneryList = {
      release: 1,
      airports: current.map((airport) => ({
        code: airport.code,
        name: airport.name,
        release: 1,
        format: 1,
        files:
          airport.code === 'KOAK'
            ? [file('manifest.json', manifest('KOAK')), file('tower.glb', 'old-tower')]
            : airport.files,
      })),
    }
    const previousBytes = signedListBytes(previous)
    const checkFake = new FakeReleases({
      releases: [{ tag: 'r1', draft: false }],
      publishedLists: { r1: previousBytes },
    })
    const checkContext = contextFor(checkFake)
    const checkCode = await runCommand(['check', '--again', 'KSFO,KOAK'], checkContext.context)
    expect(checkCode).toBe(0)
    expect(checkFake.calls).not.toContain('createDraft')
    const checkOut = checkContext.out.join('\n')
    expect(checkOut).toContain('Updated: San Francisco (KSFO)')
    expect(checkOut).toContain('Updated: Oakland (KOAK)')
    expect(checkOut).not.toContain('Updated: Los Angeles (KLAX)')

    const fake = new FakeReleases({
      releases: [{ tag: 'r1', draft: false }],
      publishedLists: { r1: previousBytes },
    })
    const { context } = contextFor(fake)
    const code = await runCommand(['publish', '--yes', '--again', 'KSFO,KOAK'], context)
    expect(code).toBe(0)
    expect(fake.uploadedFiles.map((upload) => upload.name)).toEqual([
      'KOAK-manifest.json',
      'KOAK-tower.glb',
      'KSFO-manifest.json',
      'KSFO-tower.glb',
      'scenery-1.txt',
    ])
    const latest = fake.publicFiles.get(`${RELEASES}/latest/download/scenery-1.txt`)!
    const published = parseListJson(verifySignedList(latest, readPublicKey(keyPath).keyLine))
    expect(published.release).toBe(2)
    const releases = Object.fromEntries(published.airports.map((airport) => [airport.code, airport.release]))
    expect(releases).toEqual({ KLAX: 1, KOAK: 2, KSFO: 2 })
    expect(fake.draftNotes).toContain('Updated: San Francisco (KSFO)')
    expect(fake.draftNotes).toContain('Updated: Oakland (KOAK)')
    expect(fake.draftNotes).not.toContain('Los Angeles')
  })

  it('againRefusesAnUnknownAirportCode', async () => {
    writeValidScenery(['KSFO'])
    const fake = new FakeReleases()
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes', '--again', 'KSFO,KZZZ'], context)
    expect(code).toBe(1)
    expect(error.join('\n')).toMatch(/unknown/i)
    expect(error.join('\n')).toContain('KZZZ')
    expect(fake.calls).toEqual([])
  })

  it('takesTheNextNumberAboveGitTagsEvenWithoutARelease', async () => {
    writeValidScenery()
    const fake = new FakeReleases({ tags: ['r3'] })
    const { context, out } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(0)
    expect(fake.releases).toEqual([{ tag: 'r4', draft: false }])
    expect(fake.calls).toContain('listTags')
    const latest = fake.publicFiles.get(`${RELEASES}/latest/download/scenery-1.txt`)!
    const published = parseListJson(verifySignedList(latest, readPublicKey(keyPath).keyLine))
    expect(published.release).toBe(4)
    expect(published.airports.map((airport) => [airport.code, airport.release])).toEqual([['KSFO', 4]])
    expect(out.join('\n')).toContain('publication r4')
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
    expect(out.join('\n')).not.toContain('publication r1')
    expect(fake.calls).not.toContain('createDraft')
  })
})

describe('previousListFallback', () => {
  function setupThreeAirports(): ScannedAirport[] {
    writeValidScenery(['KDEN', 'KOAK', 'KSFO'])
    return checkScenery(sceneryRoot, CITIES)
  }

  const oldKoak = () => [file('manifest.json', manifest('KOAK')), file('tower.glb', 'old-tower')]

  function listWith(
    current: ScannedAirport[],
    numbers: Record<string, number>,
    old: Record<string, SceneryFile[]>,
    top: number,
  ): SceneryList {
    return {
      release: top,
      airports: current.map((airport) => ({
        code: airport.code,
        name: airport.name,
        release: numbers[airport.code] ?? 1,
        format: 1,
        files: old[airport.code] ?? airport.files,
      })),
    }
  }

  it('usesTheNewestListWhenItVerifies', async () => {
    const current = setupThreeAirports()
    const r4 = listWith(current, { KDEN: 2, KOAK: 4, KSFO: 3 }, {}, 4)
    const r5 = listWith(current, { KDEN: 2, KOAK: 5, KSFO: 3 }, { KOAK: oldKoak() }, 5)
    const fake = new FakeReleases({
      releases: [
        { tag: 'r4', draft: false },
        { tag: 'r5', draft: false },
      ],
      publishedLists: { r4: signedListBytes(r4), r5: signedListBytes(r5) },
    })
    const { context, out } = contextFor(fake)
    const code = await runCommand(['check', '--again', 'KSFO'], context)
    expect(code).toBe(0)
    expect(out.join('\n')).toContain('Updated: Oakland (KOAK)')
    expect(out.join('\n')).toContain('Updated: San Francisco (KSFO)')
    expect(out.join('\n')).not.toContain('does not verify')
  })

  it('refusesADamagedNewestListWithoutAgainAndNamesTheCure', async () => {
    const current = setupThreeAirports()
    const r4 = listWith(current, { KDEN: 1, KOAK: 1, KSFO: 1 }, {}, 4)
    const r5 = listWith(current, { KDEN: 1, KOAK: 1, KSFO: 1 }, {}, 5)
    const fake = new FakeReleases({
      releases: [
        { tag: 'r4', draft: false },
        { tag: 'r5', draft: false },
      ],
      publishedLists: { r4: signedListBytes(r4), r5: flipped(signedListBytes(r5)) },
      releaseAssets: { r5: allAirportAssets() },
    })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    const text = error.join('\n')
    expect(text).toContain('r5: its list does not verify')
    expect(text).toContain('signature does not match the signed bytes')
    expect(text).toContain('publish --again KDEN,KOAK,KSFO')
    expect(fake.calls).toEqual([
      'listReleases',
      'repositoryIsEmpty',
      'listTags',
      'readPublishedList:r5',
      'listReleaseAssets:r5',
    ])
    expect(fake.calls).not.toContain('createDraft')
  })

  it('fallsBackToTheOlderListWithAgainAndKeepsUnchangedNumbers', async () => {
    const current = setupThreeAirports()
    const r4 = listWith(current, { KDEN: 3, KOAK: 4, KSFO: 2 }, { KOAK: oldKoak() }, 4)
    const r5 = listWith(current, { KDEN: 3, KOAK: 5, KSFO: 2 }, { KOAK: oldKoak() }, 5)
    const fake = new FakeReleases({
      releases: [
        { tag: 'r4', draft: false },
        { tag: 'r5', draft: false },
      ],
      publishedLists: { r4: signedListBytes(r4), r5: flipped(signedListBytes(r5)) },
    })
    const { context, out } = contextFor(fake)
    const code = await runCommand(['publish', '--yes', '--again', 'KOAK'], context)
    expect(code).toBe(0)
    expect(out.join('\n')).toContain('r5: its list does not verify, using r4')
    expect(fake.releases).toEqual([
      { tag: 'r4', draft: false },
      { tag: 'r5', draft: false },
      { tag: 'r6', draft: false },
    ])
    expect(fake.uploadedFiles.map((upload) => upload.name)).toEqual([
      'KOAK-manifest.json',
      'KOAK-tower.glb',
      'scenery-1.txt',
    ])
    const latest = fake.publicFiles.get(`${RELEASES}/latest/download/scenery-1.txt`)!
    const published = parseListJson(verifySignedList(latest, readPublicKey(keyPath).keyLine))
    expect(published.release).toBe(6)
    const numbers = Object.fromEntries(published.airports.map((airport) => [airport.code, airport.release]))
    expect(numbers).toEqual({ KDEN: 3, KOAK: 6, KSFO: 2 })
    expect(fake.draftNotes).toContain('Updated: Oakland (KOAK)')
    expect(fake.draftNotes).not.toContain('Denver')
    expect(fake.draftNotes).not.toContain('San Francisco')
  })

  it('goesBackMoreThanOneReleaseWhenWithAgain', async () => {
    const current = setupThreeAirports()
    const r3 = listWith(current, { KDEN: 1, KOAK: 1, KSFO: 1 }, { KOAK: oldKoak() }, 3)
    const r4 = listWith(current, { KDEN: 1, KOAK: 1, KSFO: 1 }, {}, 4)
    const r5 = listWith(current, { KDEN: 1, KOAK: 1, KSFO: 1 }, {}, 5)
    const fake = new FakeReleases({
      releases: [
        { tag: 'r3', draft: false },
        { tag: 'r4', draft: false },
        { tag: 'r5', draft: false },
      ],
      publishedLists: {
        r3: signedListBytes(r3),
        r4: flipped(signedListBytes(r4)),
        r5: flipped(signedListBytes(r5)),
      },
    })
    const { context, out } = contextFor(fake)
    const code = await runCommand(['publish', '--yes', '--again', 'KOAK'], context)
    expect(code).toBe(0)
    const printed = out.join('\n')
    expect(printed).toContain('r5: its list does not verify, using r4')
    expect(printed).toContain('r4: its list does not verify, using r3')
    expect(fake.releases.at(-1)).toEqual({ tag: 'r6', draft: false })
    const latest = fake.publicFiles.get(`${RELEASES}/latest/download/scenery-1.txt`)!
    const published = parseListJson(verifySignedList(latest, readPublicKey(keyPath).keyLine))
    const numbers = Object.fromEntries(published.airports.map((airport) => [airport.code, airport.release]))
    expect(numbers).toEqual({ KDEN: 1, KOAK: 6, KSFO: 1 })
    expect(fake.uploadedFiles.map((upload) => upload.name)).toEqual([
      'KOAK-manifest.json',
      'KOAK-tower.glb',
      'scenery-1.txt',
    ])
  })

  it('treatsEveryAirportAsNewWhenNoListVerifiesWithAgain', async () => {
    const current = setupThreeAirports()
    const r3 = listWith(current, { KDEN: 1, KOAK: 1, KSFO: 1 }, {}, 3)
    const r4 = listWith(current, { KDEN: 1, KOAK: 1, KSFO: 1 }, {}, 4)
    const fake = new FakeReleases({
      releases: [
        { tag: 'r3', draft: false },
        { tag: 'r4', draft: false },
      ],
      publishedLists: { r3: flipped(signedListBytes(r3)), r4: flipped(signedListBytes(r4)) },
    })
    const { context, out } = contextFor(fake)
    const code = await runCommand(['publish', '--yes', '--again', 'KOAK'], context)
    expect(code).toBe(0)
    const printed = out.join('\n')
    expect(printed).toContain('r4: its list does not verify, using r3')
    expect(printed).toContain('r3: its list does not verify, using none')
    expect(fake.releases.at(-1)).toEqual({ tag: 'r5', draft: false })
    const latest = fake.publicFiles.get(`${RELEASES}/latest/download/scenery-1.txt`)!
    const published = parseListJson(verifySignedList(latest, readPublicKey(keyPath).keyLine))
    expect(published.release).toBe(5)
    expect(published.airports.map((airport) => [airport.code, airport.release])).toEqual([
      ['KDEN', 5],
      ['KOAK', 5],
      ['KSFO', 5],
    ])
    expect(fake.uploadedFiles.map((upload) => upload.name)).toEqual([
      'KDEN-manifest.json',
      'KDEN-tower.glb',
      'KOAK-manifest.json',
      'KOAK-tower.glb',
      'KSFO-manifest.json',
      'KSFO-tower.glb',
      'scenery-1.txt',
    ])
    expect(fake.draftNotes).toContain('New: Denver (KDEN)')
    expect(fake.draftNotes).toContain('New: Oakland (KOAK)')
    expect(fake.draftNotes).toContain('New: San Francisco (KSFO)')
  })

  it('refusesAMissingNewestListWithoutAgainAndSkipsItWithAgain', async () => {
    const current = setupThreeAirports()
    const r4 = listWith(current, { KDEN: 4, KOAK: 4, KSFO: 4 }, {}, 4)
    const r4Bytes = signedListBytes(r4)
    const withoutAgain = new FakeReleases({
      releases: [
        { tag: 'r4', draft: false },
        { tag: 'r5', draft: false },
      ],
      publishedLists: { r4: r4Bytes },
      releaseAssets: { r5: allAirportAssets() },
    })
    const first = contextFor(withoutAgain)
    const refused = await runCommand(['publish', '--yes'], first.context)
    expect(refused).toBe(1)
    expect(first.error.join('\n')).toContain('r5: its list does not verify')
    expect(first.error.join('\n')).toContain('no asset scenery-1.txt')
    expect(first.error.join('\n')).toContain('publish --again KDEN,KOAK,KSFO')
    expect(withoutAgain.calls).toEqual([
      'listReleases',
      'repositoryIsEmpty',
      'listTags',
      'readPublishedList:r5',
      'listReleaseAssets:r5',
    ])

    const withAgain = new FakeReleases({
      releases: [
        { tag: 'r4', draft: false },
        { tag: 'r5', draft: false },
      ],
      publishedLists: { r4: r4Bytes },
    })
    const second = contextFor(withAgain)
    const accepted = await runCommand(['publish', '--yes', '--again', 'KOAK'], second.context)
    expect(accepted).toBe(0)
    expect(second.out.join('\n')).toContain('r5: its list does not verify, using r4')
    expect(second.out.join('\n')).toContain('no asset scenery-1.txt')
    expect(withAgain.releases.at(-1)).toEqual({ tag: 'r6', draft: false })
    expect(withAgain.uploadedFiles.map((upload) => upload.name)).toEqual([
      'KOAK-manifest.json',
      'KOAK-tower.glb',
      'scenery-1.txt',
    ])
    const latest = withAgain.publicFiles.get(`${RELEASES}/latest/download/scenery-1.txt`)!
    const published = parseListJson(verifySignedList(latest, readPublicKey(keyPath).keyLine))
    const numbers = Object.fromEntries(published.airports.map((airport) => [airport.code, airport.release]))
    expect(numbers).toEqual({ KDEN: 4, KOAK: 6, KSFO: 4 })
  })

  it('checksVanishedAirportsAgainstTheOlderVerifyingListWithAgain', async () => {
    const current = setupThreeAirports()
    const r4: SceneryList = {
      release: 4,
      airports: [
        ...current.map((airport) => ({
          code: airport.code,
          name: airport.name,
          release: 4,
          format: 1,
          files: airport.files,
        })),
        listed('KLAX', 'Los Angeles', 4, { 'manifest.json': manifest('KLAX'), 'tower.glb': 'x' }),
      ],
    }
    const r5 = listWith(current, { KDEN: 4, KOAK: 4, KSFO: 4 }, {}, 5)
    const fake = new FakeReleases({
      releases: [
        { tag: 'r4', draft: false },
        { tag: 'r5', draft: false },
      ],
      publishedLists: { r4: signedListBytes(r4), r5: flipped(signedListBytes(r5)) },
    })
    const { context, out, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes', '--again', 'KOAK'], context)
    expect(code).toBe(1)
    expect(out.join('\n')).toContain('r5: its list does not verify, using r4')
    expect(error.join('\n')).toContain('KLAX (Los Angeles)')
    expect(fake.calls).not.toContain('createDraft')
  })

  it('stopsOnAReadErrorWithoutAgainWithNoCureAndNoWrite', async () => {
    const current = setupThreeAirports()
    const r4 = listWith(current, { KDEN: 4, KOAK: 4, KSFO: 4 }, {}, 4)
    const fake = new FakeReleases({
      releases: [
        { tag: 'r4', draft: false },
        { tag: 'r5', draft: false },
      ],
      publishedLists: { r4: signedListBytes(r4) },
      listReadErrors: { r5: 'network down' },
    })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    const text = error.join('\n')
    expect(text).toContain('r5')
    expect(text).toContain('network down')
    expect(text).not.toContain('publish --again')
    expect(text).not.toContain('publish again with')
    expect(fake.calls).toEqual(['listReleases', 'repositoryIsEmpty', 'listTags', 'readPublishedList:r5'])
    expect(fake.releases).toEqual([
      { tag: 'r4', draft: false },
      { tag: 'r5', draft: false },
    ])
  })

  it('stopsOnAReadErrorWithAgainWithoutFallingBackOrBypassingVanishedAirports', async () => {
    const current = setupThreeAirports()
    const r4: SceneryList = {
      release: 4,
      airports: [
        ...current.map((airport) => ({
          code: airport.code,
          name: airport.name,
          release: 4,
          format: 1,
          files: airport.files,
        })),
        listed('KLAX', 'Los Angeles', 4, { 'manifest.json': manifest('KLAX'), 'tower.glb': 'x' }),
      ],
    }
    const fake = new FakeReleases({
      releases: [
        { tag: 'r4', draft: false },
        { tag: 'r5', draft: false },
      ],
      publishedLists: { r4: signedListBytes(r4) },
      listReadErrors: { r5: 'network down' },
    })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes', '--again', 'KOAK'], context)
    expect(code).toBe(1)
    const text = error.join('\n')
    expect(text).toContain('r5')
    expect(text).toContain('network down')
    expect(text).not.toContain('publish --again')
    expect(text).not.toContain('KLAX')
    expect(fake.calls).toEqual(['listReleases', 'repositoryIsEmpty', 'listTags', 'readPublishedList:r5'])
    expect(fake.releases).toEqual([
      { tag: 'r4', draft: false },
      { tag: 'r5', draft: false },
    ])
  })

  it('curesOnlyTheAirportsWhoseFilesAreAssetsOfTheDamagedRelease', async () => {
    const current = setupThreeAirports()
    const r4 = listWith(current, { KDEN: 4, KOAK: 4, KSFO: 4 }, {}, 4)
    const r5 = listWith(current, { KDEN: 4, KOAK: 5, KSFO: 5 }, {}, 5)
    const fake = new FakeReleases({
      releases: [
        { tag: 'r4', draft: false },
        { tag: 'r5', draft: false },
      ],
      publishedLists: { r4: signedListBytes(r4), r5: flipped(signedListBytes(r5)) },
      releaseAssets: {
        r5: [
          { name: 'KOAK-manifest.json', size: 1 },
          { name: 'KOAK-tower.glb', size: 1 },
          { name: 'KSFO-manifest.json', size: 1 },
          { name: 'KSFO-tower.glb', size: 1 },
          { name: 'scenery-1.txt', size: 1 },
        ],
      },
    })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    const text = error.join('\n')
    expect(text).toContain('publish --again KOAK,KSFO')
    expect(text).not.toMatch(/--again[^;\n]*KDEN/)
  })

  it('curesTheFirstSceneryAirportWhenTheDamagedReleaseHasNoAirportAssets', async () => {
    const current = setupThreeAirports()
    const r4 = listWith(current, { KDEN: 4, KOAK: 4, KSFO: 4 }, {}, 4)
    const r5 = listWith(current, { KDEN: 4, KOAK: 4, KSFO: 4 }, {}, 5)
    const fake = new FakeReleases({
      releases: [
        { tag: 'r4', draft: false },
        { tag: 'r5', draft: false },
      ],
      publishedLists: { r4: signedListBytes(r4), r5: flipped(signedListBytes(r5)) },
      releaseAssets: { r5: [{ name: 'scenery-1.txt', size: 1 }] },
    })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    const text = error.join('\n')
    expect(text).toContain('publish --again KDEN')
    expect(text).not.toContain('KOAK')
    expect(text).not.toContain('KSFO')
  })

  it('uploadsUnnamedChangedKoakFromTheOlderListWhenAgainNamesKsfo', async () => {
    writeValidScenery(['KDEN', 'KOAK', 'KSFO'])
    const current = checkScenery(sceneryRoot, CITIES)
    const kden = current.find((airport) => airport.code === 'KDEN')!
    const koak = current.find((airport) => airport.code === 'KOAK')!
    const ksfo = current.find((airport) => airport.code === 'KSFO')!
    const r4: SceneryList = {
      release: 4,
      airports: [
        { code: 'KDEN', name: 'Denver', release: 4, format: 1, files: kden.files },
        { code: 'KOAK', name: 'Oakland', release: 4, format: 1, files: oldKoak() },
      ],
    }
    const r5: SceneryList = {
      release: 5,
      airports: [
        { code: 'KDEN', name: 'Denver', release: 4, format: 1, files: kden.files },
        { code: 'KOAK', name: 'Oakland', release: 5, format: 1, files: koak.files },
        { code: 'KSFO', name: 'San Francisco', release: 5, format: 1, files: ksfo.files },
      ],
    }
    const fake = new FakeReleases({
      releases: [
        { tag: 'r4', draft: false },
        { tag: 'r5', draft: false },
      ],
      publishedLists: { r4: signedListBytes(r4), r5: flipped(signedListBytes(r5)) },
      releaseAssets: {
        r5: [
          { name: 'KOAK-manifest.json', size: 1 },
          { name: 'KOAK-tower.glb', size: 1 },
          { name: 'KSFO-manifest.json', size: 1 },
          { name: 'KSFO-tower.glb', size: 1 },
          { name: 'scenery-1.txt', size: 1 },
        ],
      },
    })
    const { context, out } = contextFor(fake)
    const code = await runCommand(['publish', '--yes', '--again', 'KSFO'], context)
    expect(code).toBe(0)
    expect(out.join('\n')).toContain('r5: its list does not verify, using r4: signature does not match')
    expect(fake.uploadedFiles.map((upload) => upload.name)).toEqual([
      'KOAK-manifest.json',
      'KOAK-tower.glb',
      'KSFO-manifest.json',
      'KSFO-tower.glb',
      'scenery-1.txt',
    ])
    const latest = fake.publicFiles.get(`${RELEASES}/latest/download/scenery-1.txt`)!
    const published = parseListJson(verifySignedList(latest, readPublicKey(keyPath).keyLine))
    const numbers = Object.fromEntries(published.airports.map((airport) => [airport.code, airport.release]))
    expect(numbers).toEqual({ KDEN: 4, KOAK: 6, KSFO: 6 })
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
    const make = (view: () => string) =>
      new GhReleases((args) => {
        commands.push(args)
        if (args[0] === 'release' && args[1] === 'view') return view()
        if (args[0] === 'release' && args[1] === 'delete') return ''
        throw new Error(`unexpected gh ${args.join(' ')}`)
      })
    const deletes = () => commands.filter((args) => args[0] === 'release' && args[1] === 'delete')

    const published = make(() => '{"isDraft":false}')
    await expect(published.deleteDraft('r1')).rejects.toThrow(/not a draft/)
    expect(deletes()).toEqual([])

    commands.length = 0
    const unreadable = make(() => {
      throw new Error('gh release view r1 failed: network down')
    })
    await expect(unreadable.deleteDraft('r1')).rejects.toThrow(/network down/)
    expect(deletes()).toEqual([])

    commands.length = 0
    const draft = make(() => '{"isDraft":true}')
    await expect(draft.deleteDraft('r1')).resolves.toBeUndefined()
    expect(deletes()).toEqual([['release', 'delete', 'r1', '-R', REPO_SLUG, '--yes']])
  })

  it('decidesAMissingListFromTheReleasesAssetsAndNeverFromAnErrorText', async () => {
    const commands: string[][] = []
    const noAsset = new GhReleases((args) => {
      commands.push(args)
      if (args[0] === 'release' && args[1] === 'view') {
        return JSON.stringify({ assets: [{ name: 'KOAK-tower.glb', size: 4 }] })
      }
      throw new Error(`unexpected gh ${args.join(' ')}`)
    })
    await expect(noAsset.readPublishedList('r5')).resolves.toEqual({ kind: 'missing' })
    expect(commands.some((args) => args[0] === 'release' && args[1] === 'download')).toBe(false)

    const downloadError = new GhReleases((args) => {
      if (args[0] === 'release' && args[1] === 'view') {
        return JSON.stringify({ assets: [{ name: 'scenery-1.txt', size: 5 }] })
      }
      if (args[0] === 'release' && args[1] === 'download') {
        throw new Error('gh release download failed: release not found')
      }
      throw new Error(`unexpected gh ${args.join(' ')}`)
    })
    await expect(downloadError.readPublishedList('r5')).rejects.toThrow(/not found/)

    const withList = new GhReleases((args) => {
      if (args[0] === 'release' && args[1] === 'view') {
        return JSON.stringify({ assets: [{ name: 'scenery-1.txt', size: 5 }] })
      }
      if (args[0] === 'release' && args[1] === 'download') {
        const output = args[args.indexOf('-O') + 1]
        writeFileSync(output, 'hello')
        return ''
      }
      throw new Error(`unexpected gh ${args.join(' ')}`)
    })
    await expect(withList.readPublishedList('r5')).resolves.toEqual({
      kind: 'bytes',
      bytes: Buffer.from('hello'),
    })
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
    expect(run.stderr).toContain('usage: node scripts/scenery/publish.ts')
    expect(run.status).toBe(1)
  })
})
