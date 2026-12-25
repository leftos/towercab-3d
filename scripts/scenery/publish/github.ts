import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  messageOf,
  type PublishedListRead,
  type ReleaseAsset,
  type ReleaseState,
  type ReleaseTag,
  type UploadFile,
} from './types.ts'

export const SCENERY_REPO = 'leftos/towercab-3d-scenery'
export const SCENERY_RELEASES_URL = `https://github.com/${SCENERY_REPO}/releases`
export const CREATE_REPOSITORY_COMMAND = `gh repo create ${SCENERY_REPO} --public --add-readme`

export interface SceneryReleases {
  listReleases(): Promise<ReleaseTag[]>
  repositoryIsEmpty(): Promise<boolean>
  listTags(): Promise<string[]>
  listReleaseAssets(tag: string): Promise<ReleaseAsset[]>
  readPublishedList(tag: string): Promise<PublishedListRead>
  releaseState(tag: string): Promise<ReleaseState>
  createDraft(tag: string, title: string, notes: string, files: UploadFile[]): Promise<void>
  listDraftAssets(tag: string): Promise<ReleaseAsset[]>
  publishLatest(tag: string): Promise<void>
  deleteDraft(tag: string): Promise<void>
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

export class GhReleases implements SceneryReleases {
  private readonly runGh: GhRunner

  constructor(runGh: GhRunner = realGhRunner) {
    this.runGh = runGh
  }

  private gh(args: string[]): string {
    return this.runGh(args)
  }

  async listReleases(): Promise<ReleaseTag[]> {
    let text: string
    try {
      text = this.gh(['release', 'list', '-R', SCENERY_REPO, '--limit', '1000', '--json', 'tagName,isDraft'])
    } catch (error) {
      const message = messageOf(error)
      if (missingRepository(message)) {
        throw new Error(
          `repository ${SCENERY_REPO} does not exist on GitHub; create it with: ${CREATE_REPOSITORY_COMMAND}`,
        )
      }
      throw error
    }
    const parsed = JSON.parse(text) as { tagName?: unknown; isDraft?: unknown }[]
    return parsed.map((release) => ({ tag: String(release.tagName), draft: Boolean(release.isDraft) }))
  }

  async repositoryIsEmpty(): Promise<boolean> {
    const text = this.gh(['repo', 'view', SCENERY_REPO, '--json', 'isEmpty'])
    const parsed = JSON.parse(text) as { isEmpty?: unknown }
    if (typeof parsed.isEmpty !== 'boolean') throw new Error('gh repo view returned no isEmpty')
    return parsed.isEmpty
  }

  async listTags(): Promise<string[]> {
    const text = this.gh(['api', `repos/${SCENERY_REPO}/git/matching-refs/tags/r`, '--paginate', '--jq', '.[].ref'])
    return text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((ref) => ref.replace(/^refs\/tags\//, ''))
  }

  async listReleaseAssets(tag: string): Promise<ReleaseAsset[]> {
    const text = this.gh(['release', 'view', tag, '-R', SCENERY_REPO, '--json', 'assets'])
    const parsed = JSON.parse(text) as { assets?: { name?: unknown; size?: unknown }[] }
    return (parsed.assets ?? []).map((asset) => ({ name: String(asset.name), size: Number(asset.size) }))
  }

  async readPublishedList(tag: string): Promise<PublishedListRead> {
    const assets = await this.listReleaseAssets(tag)
    if (!assets.some((asset) => asset.name === 'scenery-1.txt')) return { kind: 'missing' }
    const dir = mkdtempSync(join(tmpdir(), 'tc3d-scenery-list-'))
    try {
      const output = join(dir, 'scenery-1.txt')
      this.gh(['release', 'download', tag, '-R', SCENERY_REPO, '-p', 'scenery-1.txt', '-O', output, '--clobber'])
      return { kind: 'bytes', bytes: readFileSync(output) }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }

  async releaseState(tag: string): Promise<ReleaseState> {
    let text: string
    try {
      text = this.gh(['release', 'view', tag, '-R', SCENERY_REPO, '--json', 'isDraft'])
    } catch (error) {
      if (/release not found|not found|404/i.test(messageOf(error))) return 'missing'
      throw error
    }
    const parsed = JSON.parse(text) as { isDraft?: unknown }
    if (typeof parsed.isDraft !== 'boolean') throw new Error(`gh release view returned no isDraft for ${tag}`)
    return parsed.isDraft ? 'draft' : 'published'
  }

  async createDraft(tag: string, title: string, notes: string, files: UploadFile[]): Promise<void> {
    const dir = mkdtempSync(join(tmpdir(), 'tc3d-scenery-upload-'))
    try {
      const staged = files.map((file) => {
        const path = join(dir, file.name)
        copyFileSync(file.path, path)
        return path
      })
      this.gh(['release', 'create', tag, '-R', SCENERY_REPO, '--draft', '--title', title, '--notes', notes, ...staged])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }

  async listDraftAssets(tag: string): Promise<ReleaseAsset[]> {
    return this.listReleaseAssets(tag)
  }

  async publishLatest(tag: string): Promise<void> {
    this.gh(['release', 'edit', tag, '-R', SCENERY_REPO, '--draft=false', '--latest'])
  }

  async deleteDraft(tag: string): Promise<void> {
    const state = await this.releaseState(tag)
    if (state !== 'draft') throw new Error(`release ${tag} is not a draft (${state}); refusing to delete it`)
    this.gh(['release', 'delete', tag, '-R', SCENERY_REPO, '--yes'])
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
