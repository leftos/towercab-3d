#!/usr/bin/env node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { checkScenery, loadCities } from './publish/checks.ts'
import {
  DraftLookupError,
  GhReleases,
  SCENERY_RELEASES_URL,
  SCENERY_REPO,
  type SceneryReleases,
} from './publish/github.ts'
import {
  MAX_LIST_BYTES,
  nextReleaseNumber,
  noteLines,
  parseListJson,
  planPublication,
  type PublicationPlan,
} from './publish/list.ts'
import {
  readPublicKey,
  sceneryKeyPath,
  signListJson,
  verifySignedList,
  type PublicKeyInfo,
} from './publish/signature.ts'
import {
  compareStrings,
  messageOf,
  type PublishedListRead,
  type ReleaseAsset,
  type ReleaseEntry,
  type ReleaseState,
  type SceneryList,
  type UploadFile,
} from './publish/types.ts'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const PUBLIC_KEY_PATTERN = /const\s+PUBLIC_KEY\s*:\s*Option\s*<\s*&str\s*>\s*=\s*(None|Some\s*\(\s*"([^"]*)"\s*\))\s*;/

export interface PublishContext {
  env: Record<string, string | undefined>
  releases: SceneryReleases
  out(message: string): void
  error(message: string): void
  confirm(question: string): Promise<string>
  askPassword?(question: string): Promise<string>
  sceneryRoot?: string
  airportsPath?: string
  commandsPath?: string
  repoRoot?: string
}

interface PublishPaths {
  sceneryRoot: string
  airportsPath: string
  commandsPath: string
  repoRoot: string
}

type Command = 'check' | 'publish' | 'public-key'

interface ParsedArgs {
  command: Command
  yes: boolean
  again: string[]
}

interface PublishedCheck {
  context: PublishContext
  plan: PublicationPlan
  release: number
  signedList: Buffer
  keyLine: string
  problems: string[]
  damaged: Set<string>
}

interface ReleaseStateResult {
  state: ReleaseState | null
  error?: string
}

type VerifiedListOutcome = { kind: 'verified'; list: SceneryList } | { kind: 'unverified'; reason: string }

function resolvePaths(context: PublishContext): PublishPaths {
  const repoRoot = context.repoRoot ?? REPO_ROOT
  return {
    sceneryRoot: context.sceneryRoot ?? join(repoRoot, 'scenery'),
    airportsPath: context.airportsPath ?? join(repoRoot, 'src-tauri', 'resources', 'airports.json'),
    commandsPath: context.commandsPath ?? join(repoRoot, 'src-tauri', 'src', 'scenery', 'commands.rs'),
    repoRoot,
  }
}

export function readAppPublicKey(commandsPath: string): string | null {
  const source = readFileSync(commandsPath, 'utf8')
  const match = PUBLIC_KEY_PATTERN.exec(source)
  if (!match) throw new Error(`could not find PUBLIC_KEY in ${commandsPath}`)
  return match[1] === 'None' ? null : (match[2] ?? '')
}

function checkAppKey(commandsPath: string, publicKey: PublicKeyInfo, context: PublishContext): void {
  const appKey = readAppPublicKey(commandsPath)
  if (appKey === null) {
    context.error(
      'warning: PUBLIC_KEY in src-tauri/src/scenery/commands.rs is None; ' +
        `the app will not trust scenery lists until it is set to ${publicKey.keyLine}`,
    )
    return
  }
  if (appKey !== publicKey.keyLine) {
    throw new Error(
      `PUBLIC_KEY in src-tauri/src/scenery/commands.rs is ${appKey} ` +
        `but the signing key's public key is ${publicKey.keyLine}; the app would reject the list`,
    )
  }
}

function checkNoDrafts(releases: ReleaseEntry[]): void {
  const drafts = releases.filter((release) => release.draft)
  if (drafts.length === 0) return
  const lines = drafts.map(
    (release) =>
      `draft release ${release.tag} (id ${release.id}) exists; if no other publish is running, delete it with: ` +
      `gh api -X DELETE repos/${SCENERY_REPO}/releases/${release.id}`,
  )
  throw new Error(lines.join('\n'))
}

function checkAgainCodes(again: string[], airports: Array<{ code: string }>): void {
  if (again.length === 0) return
  const known = new Set(airports.map((airport) => airport.code))
  const unknown = again.filter((code) => !known.has(code))
  if (unknown.length > 0) throw new Error(`unknown airport code(s) in --again: ${unknown.join(', ')}`)
}

function releaseNumber(tag: string): number | null {
  const match = /^r(\d+)$/.exec(tag)
  return match ? Number(match[1]) : null
}

function publishedDescending(releases: ReleaseEntry[]): ReleaseEntry[] {
  return releases
    .filter((release) => !release.draft && releaseNumber(release.tag) !== null)
    .sort((a, b) => (releaseNumber(b.tag) ?? 0) - (releaseNumber(a.tag) ?? 0))
}

function releaseCureCommand(codes: string[]): string {
  return `node scripts/scenery/publish.ts publish --again ${[...codes].sort(compareStrings).join(',')}`
}

function cureCodes(assetNames: string[], sceneryCodes: string[]): string[] {
  const known = new Set(sceneryCodes)
  const fromAssets = new Set<string>()
  for (const name of assetNames) {
    const code = name.split('-')[0]
    if (known.has(code)) fromAssets.add(code)
  }
  if (fromAssets.size > 0) return [...fromAssets].sort(compareStrings)
  const first = [...sceneryCodes].sort(compareStrings)[0]
  return first ? [first] : []
}

function damagedReleaseCure(entry: ReleaseEntry, sceneryCodes: string[]): string {
  return releaseCureCommand(cureCodes(entry.files.map((file) => file.name), sceneryCodes))
}

async function readVerifiedList(
  context: PublishContext,
  entry: ReleaseEntry,
  keyLine: string,
): Promise<VerifiedListOutcome> {
  let read: PublishedListRead
  try {
    read = await context.releases.readPublishedList(entry)
  } catch (error) {
    throw new Error(`could not read the list of ${entry.tag}: ${messageOf(error)}`)
  }
  if (read.kind === 'missing') {
    return { kind: 'unverified', reason: `release ${entry.tag} has no asset scenery-1.txt` }
  }
  try {
    const json = verifySignedList(read.bytes, keyLine)
    return { kind: 'verified', list: parseListJson(json) }
  } catch (error) {
    return { kind: 'unverified', reason: messageOf(error) }
  }
}

async function previousList(
  context: PublishContext,
  releases: ReleaseEntry[],
  keyLine: string,
  again: boolean,
  codes: string[],
): Promise<SceneryList | null> {
  const ordered = publishedDescending(releases)
  if (ordered.length === 0) return null
  if (!again) {
    const outcome = await readVerifiedList(context, ordered[0], keyLine)
    if (outcome.kind === 'verified') return outcome.list
    const cure = damagedReleaseCure(ordered[0], codes)
    throw new Error(`${ordered[0].tag}: its list does not verify: ${outcome.reason}; publish again with: ${cure}`)
  }
  for (let at = 0; at < ordered.length; at++) {
    const outcome = await readVerifiedList(context, ordered[at], keyLine)
    if (outcome.kind === 'verified') return outcome.list
    const next = ordered[at + 1]
    const using = next ? next.tag : 'none'
    context.out(`${ordered[at].tag}: its list does not verify, using ${using}: ${outcome.reason}`)
  }
  return null
}

async function signingPassword(context: PublishContext): Promise<string> {
  const configured = context.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD
  if (configured !== undefined) return configured
  if (!context.askPassword) {
    throw new Error('no signing password: set TAURI_SIGNING_PRIVATE_KEY_PASSWORD or run on a terminal')
  }
  return context.askPassword('signing key password: ')
}

function summaryLines(plan: PublicationPlan, release: number, listSize: number): string[] {
  const lines = [
    `publication r${release}: ${plan.changed.length} airport(s) changed, ${plan.uploads.length} file(s) to upload, list ${listSize} bytes`,
  ]
  for (const line of noteLines(plan.changed)) lines.push(`  ${line}`)
  for (const upload of plan.uploads) lines.push(`  upload ${upload.assetName} (${upload.size} bytes)`)
  return lines
}

function compareAssets(actual: ReleaseAsset[], expected: ReleaseAsset[]): void {
  const actualByName = new Map(actual.map((asset) => [asset.name, asset]))
  const expectedByName = new Map(expected.map((asset) => [asset.name, asset]))
  const problems: string[] = []
  for (const asset of expected) {
    const found = actualByName.get(asset.name)
    if (!found) problems.push(`missing asset ${asset.name}`)
    else if (found.size !== asset.size) {
      problems.push(`asset ${asset.name} has size ${found.size}, expected ${asset.size}`)
    }
  }
  for (const asset of actual) {
    if (!expectedByName.has(asset.name)) problems.push(`unexpected asset ${asset.name}`)
  }
  if (problems.length > 0) {
    throw new Error(`the draft's assets do not match what was meant: ${problems.join('; ')}`)
  }
}

async function deleteDraftSafely(context: PublishContext, id: number, tag: string): Promise<string> {
  try {
    await context.releases.deleteDraft(id)
    return `deleted draft ${tag}`
  } catch (error) {
    return `could not delete draft ${tag}: ${messageOf(error)}`
  }
}

async function releaseStateSafely(context: PublishContext, id: number): Promise<ReleaseStateResult> {
  try {
    return { state: await context.releases.releaseState(id) }
  } catch (error) {
    return { state: null, error: messageOf(error) }
  }
}

export interface PublicationStart {
  release: number
  startingIds: Set<number>
}

type DraftLookup =
  | { kind: 'error'; error: string }
  | { kind: 'none' }
  | { kind: 'one'; entry: ReleaseEntry }
  | { kind: 'several'; entries: ReleaseEntry[] }

async function draftsByTagSafely(context: PublishContext, tag: string): Promise<DraftLookup> {
  let releases: ReleaseEntry[]
  try {
    releases = await context.releases.listReleases()
  } catch (error) {
    return { kind: 'error', error: messageOf(error) }
  }
  const drafts = releases.filter((release) => release.draft && release.tag === tag)
  if (drafts.length === 0) return { kind: 'none' }
  if (drafts.length === 1) return { kind: 'one', entry: drafts[0] }
  return { kind: 'several', entries: drafts }
}

async function failCreateDraft(
  context: PublishContext,
  tag: string,
  firstError: unknown,
  startingIds: Set<number>,
): Promise<never> {
  const found = await draftsByTagSafely(context, tag)
  const first = messageOf(firstError)
  if (found.kind === 'error') {
    throw new Error(`${first}; could not read release ${tag}: ${found.error}; nothing was deleted`)
  }
  if (found.kind === 'none') throw firstError
  if (found.kind === 'several') {
    const ids = found.entries.map((entry) => entry.id).join(', ')
    throw new Error(`${first}; drafts ${ids} with tag ${tag} may belong to another publish; nothing was deleted`)
  }
  if (startingIds.has(found.entry.id)) {
    throw new Error(
      `${first}; draft ${found.entry.id} with tag ${tag} was already listed before this run ` +
        'and may belong to another publish; nothing was deleted',
    )
  }
  const outcome = await deleteDraftSafely(context, found.entry.id, tag)
  throw new Error(`${first}; ${outcome}`)
}

export async function createDraftTracked(
  context: PublishContext,
  start: PublicationStart,
  notes: string,
  files: UploadFile[],
  expected: ReleaseAsset[],
): Promise<ReleaseEntry> {
  const tag = `r${start.release}`
  const entry = await context.releases
    .createDraft(tag, `Scenery ${start.release}`, notes, files)
    .catch((error: unknown) => {
      if (error instanceof DraftLookupError) throw error
      return failCreateDraft(context, tag, error, start.startingIds)
    })
  try {
    compareAssets(entry.files, expected)
  } catch (error) {
    const outcome = await deleteDraftSafely(context, entry.id, tag)
    throw new Error(`${messageOf(error)}; ${outcome}`)
  }
  return entry
}

async function publishTracked(context: PublishContext, entry: ReleaseEntry): Promise<void> {
  const tag = entry.tag
  try {
    await context.releases.publish(entry.id, { latest: true })
  } catch (error) {
    const state = await releaseStateSafely(context, entry.id)
    if (state.state === 'draft') {
      const outcome = await deleteDraftSafely(context, entry.id, tag)
      throw new Error(`${messageOf(error)}; ${outcome}`)
    }
    if (state.state === 'published') {
      throw new Error(`${messageOf(error)}; ${tag} is public, nothing was deleted`)
    }
    const detail = state.error ?? `release ${tag} is ${state.state}`
    throw new Error(`${messageOf(error)}; could not read release ${tag}: ${detail}; nothing was deleted`)
  }
}

async function createAndPublish(
  context: PublishContext,
  plan: PublicationPlan,
  start: PublicationStart,
  files: UploadFile[],
  expected: ReleaseAsset[],
): Promise<void> {
  const entry = await createDraftTracked(context, start, noteLines(plan.changed).join('\n'), files, expected)
  await publishTracked(context, entry)
}

function describeDifference(what: string, expected: Buffer, actual: Buffer): string {
  if (expected.length !== actual.length) {
    return `${what} differs: expected ${expected.length} bytes, got ${actual.length} bytes`
  }
  let at = 0
  while (at < expected.length && expected[at] === actual[at]) at += 1
  return `${what} differs at byte ${at}`
}

function markListDamaged(check: PublishedCheck): void {
  for (const change of check.plan.changed) check.damaged.add(change.code)
}

async function verifyPublishedList(check: PublishedCheck): Promise<void> {
  const url = `${SCENERY_RELEASES_URL}/latest/download/scenery-1.txt`
  try {
    const latest = await check.context.releases.downloadPublic(url)
    if (!latest.equals(check.signedList)) {
      check.problems.push(describeDifference(url, check.signedList, latest))
      markListDamaged(check)
      return
    }
    verifySignedList(latest, check.keyLine)
  } catch (error) {
    check.problems.push(`${url}: ${messageOf(error)}`)
    markListDamaged(check)
  }
}

async function verifyPublishedFiles(check: PublishedCheck): Promise<void> {
  for (const upload of check.plan.uploads) {
    const url = `${SCENERY_RELEASES_URL}/download/r${check.release}/${upload.assetName}`
    let matches = true
    try {
      const downloaded = await check.context.releases.downloadPublic(url)
      if (!downloaded.equals(upload.data)) {
        check.problems.push(describeDifference(url, upload.data, downloaded))
        matches = false
      }
    } catch (error) {
      check.problems.push(`${url}: ${messageOf(error)}`)
      matches = false
    }
    if (!matches) check.damaged.add(upload.code)
  }
}

async function verifyPublished(check: PublishedCheck): Promise<void> {
  await verifyPublishedList(check)
  await verifyPublishedFiles(check)
  if (check.problems.length === 0) return
  const codes = [...check.damaged]
  const command = releaseCureCommand(codes)
  throw new Error(
    `r${check.release} is public, but what was published does not match: ${check.problems.join('; ')}; ` +
      `the cure is a new publication: ${command}`,
  )
}

async function publishRelease(
  context: PublishContext,
  plan: PublicationPlan,
  start: PublicationStart,
  signedList: Buffer,
  keyLine: string,
): Promise<void> {
  const release = start.release
  const dir = mkdtempSync(join(tmpdir(), 'tc3d-scenery-publish-'))
  try {
    const files: UploadFile[] = []
    const expected: ReleaseAsset[] = []
    for (const upload of plan.uploads) {
      const staged = join(dir, upload.assetName)
      writeFileSync(staged, upload.data)
      files.push({ name: upload.assetName, path: staged })
      expected.push({ name: upload.assetName, size: upload.data.length })
    }
    const listPath = join(dir, 'scenery-1.txt')
    writeFileSync(listPath, signedList)
    files.push({ name: 'scenery-1.txt', path: listPath })
    expected.push({ name: 'scenery-1.txt', size: signedList.length })
    await createAndPublish(context, plan, start, files, expected)
    const check: PublishedCheck = {
      context,
      plan,
      release,
      signedList,
      keyLine,
      problems: [],
      damaged: new Set(),
    }
    await verifyPublished(check)
    context.out(
      `published r${release}: ${plan.changed.length} airport(s) changed, ${plan.uploads.length} file(s) uploaded`,
    )
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

async function confirmPublish(context: PublishContext): Promise<void> {
  const answer = await context.confirm('type "publish" to continue: ')
  if (answer.trim() !== 'publish') throw new Error('not confirmed; nothing was published')
}

async function runScenery(
  command: 'check' | 'publish',
  yes: boolean,
  again: string[],
  context: PublishContext,
): Promise<number> {
  const paths = resolvePaths(context)
  const cities = loadCities(readFileSync(paths.airportsPath, 'utf8'))
  const airports = checkScenery(paths.sceneryRoot, cities)
  checkAgainCodes(again, airports)
  const keyPath = sceneryKeyPath(context.env)
  const publicKey = readPublicKey(keyPath)
  checkAppKey(paths.commandsPath, publicKey, context)
  const releases = await context.releases.listReleases()
  const startingIds = new Set(releases.map((entry) => entry.id))
  checkNoDrafts(releases)
  if (await context.releases.repositoryIsEmpty()) {
    throw new Error(
      `repository ${SCENERY_REPO} has no commits; it needs a first commit before scenery can be published`,
    )
  }
  const tags = await context.releases.listTags()
  const release = nextReleaseNumber(releases, tags)
  const codes = airports.map((airport) => airport.code)
  const previous = await previousList(context, releases, publicKey.keyLine, again.length > 0, codes)
  const plan = planPublication(previous, airports, release, again)
  if (plan.nothingChanged) {
    context.out('nothing to publish')
    return 0
  }
  const password = await signingPassword(context)
  const signature = signListJson(plan.listBytes, { keyPath, password, repoRoot: paths.repoRoot })
  const signedList = Buffer.concat([Buffer.from(signature, 'utf8'), plan.listBytes])
  const verified = verifySignedList(signedList, publicKey.keyLine)
  if (!verified.equals(plan.listBytes)) throw new Error('the signed list does not match the built list')
  if (signedList.length > MAX_LIST_BYTES) {
    throw new Error(
      `the signed list is ${signedList.length} bytes, over the app's limit of ${MAX_LIST_BYTES} bytes (4 MiB)`,
    )
  }
  for (const line of summaryLines(plan, release, signedList.length)) context.out(line)
  if (command === 'check') return 0
  if (!yes) await confirmPublish(context)
  await publishRelease(context, plan, { release, startingIds }, signedList, publicKey.keyLine)
  return 0
}

function usage(context: PublishContext): number {
  context.error('usage: node scripts/scenery/publish.ts check|publish [--yes] [--again <ICAO,...>]|public-key')
  return 1
}

function isCommand(value: string | undefined): value is Command {
  return value === 'check' || value === 'publish' || value === 'public-key'
}

function parseAgain(codesText: string): string[] | null {
  const codes = codesText
    .split(',')
    .map((code) => code.trim())
    .filter((code) => code !== '')
  return codes.length === 0 ? null : codes
}

function parseFlags(command: Command, rest: string[]): { yes: boolean; again: string[] } | null {
  const yes = rest.includes('--yes')
  if (yes && command !== 'publish') return null
  const withoutYes = rest.filter((arg) => arg !== '--yes')
  if (withoutYes.length === 0) return { yes, again: [] }
  if (withoutYes.length !== 2 || withoutYes[0] !== '--again') return null
  const again = parseAgain(withoutYes[1])
  return again ? { yes, again } : null
}

function parseArgs(argv: string[]): ParsedArgs | null {
  const [command, ...rest] = argv
  if (!isCommand(command)) return null
  if (command === 'public-key') return rest.length === 0 ? { command, yes: false, again: [] } : null
  const flags = parseFlags(command, rest)
  return flags ? { command, ...flags } : null
}

function runPublicKey(context: PublishContext): number {
  try {
    context.out(readPublicKey(sceneryKeyPath(context.env)).keyLine)
    return 0
  } catch (error) {
    context.error(`publish: ${messageOf(error)}`)
    return 1
  }
}

export async function runCommand(argv: string[], context: PublishContext): Promise<number> {
  const parsed = parseArgs(argv)
  if (!parsed) return usage(context)
  if (parsed.command === 'public-key') return runPublicKey(context)
  try {
    return await runScenery(parsed.command, parsed.yes, parsed.again, context)
  } catch (error) {
    context.error(`publish: ${messageOf(error)}`)
    return 1
  }
}

function askLine(question: string): Promise<string> {
  if (!process.stdin.isTTY) {
    return Promise.reject(new Error('no terminal to confirm on; pass --yes to publish without confirmation'))
  }
  return new Promise((resolveLine, rejectLine) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    let answered = false
    rl.once('close', () => {
      if (!answered) rejectLine(new Error('input closed while asking for confirmation'))
    })
    rl.question(question).then(
      (answer) => {
        answered = true
        rl.close()
        resolveLine(answer)
      },
      (error) => {
        answered = true
        rl.close()
        rejectLine(error instanceof Error ? error : new Error(String(error)))
      },
    )
  })
}

function askHidden(question: string): Promise<string> {
  if (!process.stdin.isTTY) {
    return Promise.reject(
      new Error('no terminal to ask for the signing key password; set TAURI_SIGNING_PRIVATE_KEY_PASSWORD'),
    )
  }
  process.stderr.write(question)
  process.stdin.setRawMode(true)
  process.stdin.resume()
  process.stdin.setEncoding('utf8')
  return new Promise((resolvePassword, rejectPassword) => {
    let value = ''
    const cleanup = () => {
      process.stdin.off('data', onData)
      process.stdin.off('end', onEnd)
      process.stdin.off('close', onEnd)
      process.stdin.setRawMode(false)
      process.stdin.pause()
    }
    const fail = (message: string) => {
      cleanup()
      process.stderr.write('\n')
      rejectPassword(new Error(message))
    }
    const onEnd = () => fail('input closed while asking for the signing key password')
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === '\r' || char === '\n') {
          cleanup()
          process.stderr.write('\n')
          resolvePassword(value)
          return
        }
        if (char === '\u0003') {
          fail('cancelled')
          return
        }
        if (char === '\u007f' || char === '\b') {
          value = value.slice(0, -1)
          continue
        }
        value += char
      }
    }
    process.stdin.on('data', onData)
    process.stdin.on('end', onEnd)
    process.stdin.on('close', onEnd)
  })
}

function isEntryPoint(): boolean {
  if (!process.argv[1]) return false
  const invoked = resolve(process.argv[1])
  const self = fileURLToPath(import.meta.url)
  return process.platform === 'win32' ? invoked.toLowerCase() === self.toLowerCase() : invoked === self
}

async function main(): Promise<number> {
  const context: PublishContext = {
    env: process.env,
    releases: new GhReleases(),
    out: (line) => console.log(line),
    error: (line) => console.error(line),
    confirm: askLine,
    askPassword: askHidden,
  }
  return runCommand(process.argv.slice(2), context)
}

if (isEntryPoint()) {
  main()
    .then((code) => {
      process.exitCode = code
    })
    .catch((error) => {
      console.error(`publish: ${messageOf(error)}`)
      process.exitCode = 1
    })
}
