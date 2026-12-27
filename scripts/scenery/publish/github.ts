import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { removeTempFolder } from './tempFolder.ts'
import {
  isRecord,
  messageOf,
  type PublishedListRead,
  type ReleaseAsset,
  type ReleaseEntry,
  type ReleaseState,
  type UploadFile,
} from './types.ts'

export const SCENERY_REPO = 'leftos/towercab-3d-scenery'
export const SCENERY_RELEASES_URL = `https://github.com/${SCENERY_REPO}/releases`
export const CREATE_REPOSITORY_COMMAND = `gh repo create ${SCENERY_REPO} --public --add-readme`

export interface SceneryReleases {
  listReleases(): Promise<ReleaseEntry[]>
  repositoryIsEmpty(): Promise<boolean>
  listTags(): Promise<string[]>
  readPublishedList(entry: ReleaseEntry): Promise<PublishedListRead>
  releaseState(id: number): Promise<ReleaseState>
  createDraft(tag: string, title: string, notes: string, files: UploadFile[]): Promise<ReleaseEntry>
  publish(id: number, options: { latest: boolean }): Promise<void>
  deleteDraft(id: number): Promise<void>
  downloadPublic(url: string): Promise<Buffer>
}

export type GhRunner = (args: string[]) => string

export function ghEnvironment(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const cleaned: NodeJS.ProcessEnv = {}
  for (const [key, value] of Object.entries(env)) {
    if (!key.toUpperCase().startsWith('TAURI_SIGNING_')) cleaned[key] = value
  }
  return cleaned
}

function ghFailure(args: string[], stderr: string): string {
  const detail = stderr.trim() || 'no error output'
  return `gh ${args[0]} ${args[1] ?? ''} failed: ${detail}`
}

function realGhRunner(args: string[]): string {
  const result = spawnSync('gh', args, {
    encoding: 'utf8',
    env: ghEnvironment(),
    windowsHide: true,
    maxBuffer: 256 * 1024 * 1024,
  })
  if (result.error) throw new Error(`could not run gh: ${result.error.message}`)
  if (result.status !== 0) throw new Error(ghFailure(args, result.stderr ?? ''))
  return result.stdout
}

function missingRepository(stderr: string): boolean {
  return /Could not resolve to a Repository|repository not found|HTTP 404/i.test(stderr)
}

export class DraftLookupError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'DraftLookupError'
  }
}

function parseReleaseFile(value: unknown, where: string): ReleaseAsset {
  if (!isRecord(value)) throw new Error(`${where} is not an object`)
  if (typeof value.name !== 'string') throw new Error(`${where}: name is not a string`)
  if (typeof value.size !== 'number') throw new Error(`${where}: size is not a number`)
  return { name: value.name, size: value.size }
}

function parseReleaseLine(line: string, at: number): ReleaseEntry {
  let parsed: unknown
  try {
    parsed = JSON.parse(line)
  } catch (error) {
    throw new Error(`release line ${at} is not JSON: ${messageOf(error)}`)
  }
  if (!isRecord(parsed)) throw new Error(`release line ${at} is not an object`)
  const { id, tag, draft, files } = parsed
  if (typeof id !== 'number' || !Number.isInteger(id)) {
    throw new Error(`release line ${at}: id is not an integer`)
  }
  if (typeof tag !== 'string') throw new Error(`release line ${at}: tag is not a string`)
  if (typeof draft !== 'boolean') throw new Error(`release line ${at}: draft is not a boolean`)
  if (!Array.isArray(files)) throw new Error(`release line ${at}: files is not a list`)
  return {
    id,
    tag,
    draft,
    files: files.map((file, fileAt) => parseReleaseFile(file, `release line ${at} files[${fileAt}]`)),
  }
}

function parseReleaseList(text: string): ReleaseEntry[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line, at) => parseReleaseLine(line, at + 1))
}

export class GhReleases implements SceneryReleases {
  private readonly runGh: GhRunner
  private readonly warn: (line: string) => void

  constructor(runGh: GhRunner = realGhRunner, warn: (line: string) => void = (line) => console.error(line)) {
    this.runGh = runGh
    this.warn = warn
  }

  private gh(args: string[]): string {
    return this.runGh(args)
  }

  async listReleases(): Promise<ReleaseEntry[]> {
    let text: string
    try {
      text = this.gh([
        'api',
        `repos/${SCENERY_REPO}/releases?per_page=100`,
        '--paginate',
        '--jq',
        '.[] | {id, tag: .tag_name, draft, files: [.assets[] | {name, size}]}',
      ])
    } catch (error) {
      const message = messageOf(error)
      if (missingRepository(message)) {
        throw new Error(
          `repository ${SCENERY_REPO} does not exist on GitHub; create it with: ${CREATE_REPOSITORY_COMMAND}`,
        )
      }
      throw error
    }
    return parseReleaseList(text)
  }

  async repositoryIsEmpty(): Promise<boolean> {
    const text = this.gh(['repo', 'view', SCENERY_REPO, '--json', 'isEmpty'])
    const parsed = JSON.parse(text) as { isEmpty?: unknown }
    if (typeof parsed.isEmpty !== 'boolean') throw new Error('gh repo view returned no isEmpty')
    return parsed.isEmpty
  }

  async listTags(): Promise<string[]> {
    const text = this.gh([
      'api',
      `repos/${SCENERY_REPO}/git/matching-refs/tags/`,
      '--paginate',
      '--jq',
      '.[].ref',
    ])
    return text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((ref) => ref.replace(/^refs\/tags\//, ''))
  }

  async readPublishedList(entry: ReleaseEntry): Promise<PublishedListRead> {
    if (entry.draft) throw new Error(`release ${entry.tag} is a draft; refusing to read its list`)
    if (!entry.files.some((file) => file.name === 'scenery-1.txt')) return { kind: 'missing' }
    const url = `${SCENERY_RELEASES_URL}/download/${entry.tag}/scenery-1.txt`
    return { kind: 'bytes', bytes: await this.downloadPublic(url) }
  }

  async releaseState(id: number): Promise<ReleaseState> {
    let text: string
    try {
      text = this.gh(['api', `repos/${SCENERY_REPO}/releases/${id}`])
    } catch (error) {
      if (/HTTP 404/i.test(messageOf(error))) return 'missing'
      throw error
    }
    const parsed: unknown = JSON.parse(text)
    if (!isRecord(parsed) || typeof parsed.draft !== 'boolean') {
      throw new Error(`gh api returned no draft for release ${id}`)
    }
    return parsed.draft ? 'draft' : 'published'
  }

  async createDraft(tag: string, title: string, notes: string, files: UploadFile[]): Promise<ReleaseEntry> {
    const dir = mkdtempSync(join(tmpdir(), 'tc3d-scenery-upload-'))
    try {
      const staged = files.map((file) => {
        const path = join(dir, file.name)
        copyFileSync(file.path, path)
        return path
      })
      this.gh(['release', 'create', tag, '-R', SCENERY_REPO, '--draft', '--title', title, '--notes', notes, ...staged])
    } finally {
      removeTempFolder(dir, this.warn)
    }
    const drafts = (await this.listReleases()).filter((release) => release.draft && release.tag === tag)
    if (drafts.length !== 1) {
      const ids = drafts.length === 0 ? 'none' : drafts.map((release) => release.id).join(', ')
      throw new DraftLookupError(
        `expected one draft release with tag ${tag} after creating it, found ${drafts.length} ` +
          `(ids: ${ids}); nothing was deleted`,
      )
    }
    return drafts[0]
  }

  async publish(id: number, options: { latest: boolean }): Promise<void> {
    this.gh([
      'api',
      '-X',
      'PATCH',
      `repos/${SCENERY_REPO}/releases/${id}`,
      '-F',
      'draft=false',
      '-f',
      `make_latest=${options.latest ? 'true' : 'false'}`,
    ])
  }

  async deleteDraft(id: number): Promise<void> {
    const state = await this.releaseState(id)
    if (state !== 'draft') throw new Error(`release ${id} is not a draft (${state}); refusing to delete it`)
    this.gh(['api', '-X', 'DELETE', `repos/${SCENERY_REPO}/releases/${id}`])
  }

  async downloadPublic(url: string): Promise<Buffer> {
    let response: Response
    try {
      response = await fetch(url)
    } catch (error) {
      throw new Error(`could not download ${url}: ${messageOf(error)}`)
    }
    if (response.status !== 200) throw new Error(`downloading ${url} answered HTTP ${response.status}`)
    return Buffer.from(await response.arrayBuffer())
  }
}
