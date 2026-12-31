import { createHash, randomBytes } from 'node:crypto'
import { access, mkdir, open, readdir, readFile, rename, rm, stat, statfs, utimes, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

/** A kept reply: what is known of it, as JSON, and its body. */
export interface StoredEntry {
  meta: unknown
  body: Buffer
}

/** Where replies are kept, by the hash that names them. */
export interface WebCacheStore {
  /** The entry of this name, whole, or null */
  read(key: string): Promise<StoredEntry | null>
  /** Keeps an entry; one that cannot be kept for want of room is let go */
  write(key: string, entry: StoredEntry): Promise<void>
}

export interface FolderStore extends WebCacheStore {
  /** Clears away what killed runs left and keeps the limit; resolves to the bytes the folder's entries take */
  start(): Promise<number>
}

export interface FolderStoreOptions {
  dir: string
  maxBytes: number
  now: () => number
  warn: (message: string) => void
  /** Says what does no harm, apart from the warnings */
  note: (message: string) => void
  /** Free bytes of the disk that holds a folder */
  freeBytes?: (dir: string) => Promise<number>
}

interface EntryFile {
  path: string
  bytes: number
  usedMs: number
}

/** The disk is never left with less than this free. */
export const FREE_FLOOR_BYTES = 10 * 2 ** 30

const PRUNE_EVERY_BYTES = 256 * 2 ** 20
const MEASURE_EVERY_BYTES = 64 * 2 ** 20
const BLOCK_BYTES = 4096
const LEFT_BEHIND_MS = 3_600_000
const LOCK_LEFT_BEHIND_MS = 600_000
const FILES_AT_ONCE = 64
const LOCK_NAME = 'prune.lock'
const SHARD = /^[0-9a-f]{2}$/
const ENTRY = /^[0-9a-f]{64}$/
const TEMPORARY = /^[0-9a-f]{64}\.[0-9a-f]+\.tmp$/
const REFUSED = ['EPERM', 'EACCES', 'EBUSY']

/** The code of a file system error; its message is never used, since it names the folder. */
export function errorCode(error: unknown): string {
  return (error as NodeJS.ErrnoException | null)?.code ?? 'unknown error'
}

function hashOf(meta: unknown, body: Buffer): string {
  return createHash('sha256').update(JSON.stringify(meta)).update(body).digest('hex')
}

function encode({ meta, body }: StoredEntry): Buffer {
  const head = JSON.stringify({ v: 1, length: body.length, sha256: hashOf(meta, body), meta })
  return Buffer.concat([Buffer.from(`${head}\n`), body])
}

/** The entry a file holds, or null for one that is damaged or cut short. */
function decode(file: Buffer): StoredEntry | null {
  const end = file.indexOf('\n')
  if (end === -1) return null
  let head: { v?: unknown; length?: unknown; sha256?: unknown; meta?: unknown } | null
  try {
    head = JSON.parse(file.toString('utf8', 0, end))
  } catch {
    // Not the start of an entry: the file is damaged.
    return null
  }
  const body = file.subarray(end + 1)
  if (head?.v !== 1 || head.length !== body.length || head.meta === undefined) return null
  return head.sha256 === hashOf(head.meta, body) ? { meta: head.meta, body } : null
}

/** Free bytes of the disk of a folder, which need not exist yet. */
async function freeBytesOf(dir: string): Promise<number> {
  try {
    const { bavail, bsize } = await statfs(dir)
    return bavail * bsize
  } catch (error) {
    if (errorCode(error) !== 'ENOENT' || dirname(dir) === dir) throw error
    return freeBytesOf(dirname(dir))
  }
}

/** Runs work over a list, a fixed number at once. */
async function mapSome<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = []
  for (let at = 0; at < items.length; at += FILES_AT_ONCE) {
    results.push(...(await Promise.all(items.slice(at, at + FILES_AT_ONCE).map(work))))
  }
  return results
}

async function namesIn(dir: string): Promise<string[]> {
  try {
    return await readdir(dir)
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return []
    throw error
  }
}

/** A file's size on disk and last use, or null once it is gone. */
async function measure(path: string): Promise<EntryFile | null> {
  try {
    const { size, mtimeMs } = await stat(path)
    return { path, bytes: Math.ceil(size / BLOCK_BYTES) * BLOCK_BYTES, usedMs: mtimeMs }
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return null
    throw error
  }
}

/** The files of the cache whose names fit; a folder may hold files of others, which are never touched. */
async function filesOf(dir: string, name: RegExp): Promise<EntryFile[]> {
  const shards = (await namesIn(dir)).filter((shard) => SHARD.test(shard))
  const paths: string[] = []
  for (const shard of shards) {
    const names = await namesIn(join(dir, shard))
    paths.push(...names.filter((found) => name.test(found)).map((found) => join(dir, shard, found)))
  }
  return (await mapSome(paths, measure)).filter((file) => file !== null)
}

/** Removes a file; false when another process holds it. */
async function removeFile(path: string): Promise<boolean> {
  try {
    await rm(path, { force: true })
    return true
  } catch (error) {
    if (REFUSED.includes(errorCode(error))) return false
    throw error
  }
}

function sumOf(files: readonly EntryFile[]): number {
  return files.reduce((sum, { bytes }) => sum + bytes, 0)
}

/** Takes the lock that lets one process prune at a time; one left by a killed process is taken over. */
async function takeLock(path: string, now: number): Promise<boolean> {
  for (const isRetry of [false, true]) {
    try {
      await (await open(path, 'wx')).close()
      return true
    } catch (error) {
      if (!['EEXIST', ...REFUSED].includes(errorCode(error))) throw error
      const held = await measure(path)
      if (isRetry || (held && now - held.usedMs < LOCK_LEFT_BEHIND_MS)) return false
      await removeFile(path)
    }
  }
  return false
}

/** A store that keeps nothing, for a run without a folder. */
export const NO_STORE: WebCacheStore = { read: async () => null, write: async () => {} }

/** Whether the file was put in place; false when Windows refused it because the entry there is being read. */
async function putInPlace(temporary: string, path: string): Promise<boolean> {
  try {
    await rename(temporary, path)
    return true
  } catch (error) {
    if (!REFUSED.includes(errorCode(error))) throw error
    await access(path)
    return false
  }
}

/** Keeps a folder within its limit and its disk above the floor; one process at a time removes what was used longest ago. */
class Pruner {
  /** Written between two prunings, which leave as much room, so that the limit holds in between */
  readonly every: number
  private readonly options: Required<FolderStoreOptions>
  private written = 0
  private writtenSinceMeasure = 0
  private measuredFree: number | null = null
  private pruning: Promise<void> | null = null

  constructor(options: Required<FolderStoreOptions>) {
    this.options = options
    this.every = Math.min(PRUNE_EVERY_BYTES, options.maxBytes / 20)
  }

  /** Whether the disk keeps its floor with this much more on it; without room, what this process wrote may be pruned. */
  async makeRoom(bytes: number): Promise<boolean> {
    if (this.measuredFree === null || this.writtenSinceMeasure >= MEASURE_EVERY_BYTES) {
      this.measuredFree = await this.options.freeBytes(this.options.dir)
      this.writtenSinceMeasure = 0
    }
    if (this.measuredFree - this.writtenSinceMeasure - bytes >= FREE_FLOOR_BYTES) return true
    if (this.written > 0) await this.prune()
    return false
  }

  async count(bytes: number): Promise<void> {
    this.written += bytes
    this.writtenSinceMeasure += bytes
    if (this.written >= this.every) await this.prune()
  }

  prune(): Promise<void> {
    this.written = 0
    this.pruning ??= this.pruneLocked().finally(() => {
      this.pruning = null
    })
    return this.pruning
  }

  private async pruneLocked(): Promise<void> {
    const { dir, now } = this.options
    await mkdir(dir, { recursive: true })
    const lock = join(dir, LOCK_NAME)
    if (!(await takeLock(lock, now()))) return
    try {
      await this.removeOldest()
    } finally {
      await removeFile(lock)
    }
  }

  private async removeOldest(): Promise<void> {
    const { dir, maxBytes, freeBytes } = this.options
    const files = (await filesOf(dir, ENTRY)).sort((a, b) => a.usedMs - b.usedMs)
    let total = sumOf(files)
    const room = total + (await freeBytes(dir)) - FREE_FLOOR_BYTES
    const target = Math.max(0, Math.min(maxBytes - this.every, room))
    for (const { path, bytes } of files) {
      if (total <= target) break
      if (await removeFile(path)) total -= bytes
    }
    this.measuredFree = null
  }
}

/** Writes a file beside its place and renames it into it; the entry that is there stays when Windows refuses that. */
async function writeWhole(path: string, bytes: Buffer): Promise<void> {
  const temporary = `${path}.${randomBytes(8).toString('hex')}.tmp`
  await mkdir(dirname(path), { recursive: true })
  try {
    await writeFile(temporary, bytes, { flag: 'wx' })
    if (!(await putInPlace(temporary, path))) await removeFile(temporary)
  } catch (error) {
    await removeFile(temporary)
    throw error
  }
}

class FileStore implements FolderStore {
  private readonly options: Required<FolderStoreOptions>
  private readonly pruner: Pruner

  constructor(options: Required<FolderStoreOptions>) {
    this.options = options
    this.pruner = new Pruner(options)
  }

  private pathOf(key: string): string {
    return join(this.options.dir, key.slice(0, 2), key)
  }

  async read(key: string): Promise<StoredEntry | null> {
    const path = this.pathOf(key)
    let file: Buffer
    try {
      file = await readFile(path)
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return null
      throw error
    }
    const entry = decode(file)
    if (entry) await this.touch(path)
    else await removeFile(path)
    return entry
  }

  private async touch(path: string): Promise<void> {
    const seconds = this.options.now() / 1000
    try {
      await utimes(path, seconds, seconds)
    } catch (error) {
      // Pruned by another process since it was read; the entry in hand is whole.
      if (errorCode(error) !== 'ENOENT') this.options.note(`could not mark an entry as used (${errorCode(error)})`)
    }
  }

  async write(key: string, entry: StoredEntry): Promise<void> {
    const bytes = encode(entry)
    if (bytes.length > this.options.maxBytes) return
    if (!(await this.pruner.makeRoom(bytes.length))) {
      this.options.warn('the disk is short of room (under 10 GB would stay free); new replies are not kept')
      return
    }
    await writeWhole(this.pathOf(key), bytes)
    await this.pruner.count(bytes.length)
  }

  async start(): Promise<number> {
    const { dir, maxBytes, now, freeBytes } = this.options
    const leftBehind = (await filesOf(dir, TEMPORARY)).filter(({ usedMs }) => now() - usedMs > LEFT_BEHIND_MS)
    await mapSome(leftBehind, ({ path }) => removeFile(path))
    const files = await filesOf(dir, ENTRY)
    const total = sumOf(files)
    const isShort = files.length > 0 && (await freeBytes(dir)) < FREE_FLOOR_BYTES
    if (total <= maxBytes - this.pruner.every && !isShort) return total
    await this.pruner.prune()
    return sumOf(await filesOf(dir, ENTRY))
  }
}

/**
 * Keeps entries as files in a folder that several processes may use at once. Each file has its length and hash, is
 * written beside its place and renamed into it. The entries used longest ago go first when the folder is over its limit
 * or the disk is short of room.
 */
export function createFolderStore(options: FolderStoreOptions): FolderStore {
  return new FileStore({ ...options, freeBytes: options.freeBytes ?? freeBytesOf })
}
