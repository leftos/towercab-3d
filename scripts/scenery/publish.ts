#!/usr/bin/env node
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { checkScenery, describeFile, loadCities } from './publish/checks.ts'
import {
  DraftLookupError,
  GhReleases,
  SCENERY_RELEASES_URL,
  SCENERY_REPO,
  type SceneryReleases,
} from './publish/github.ts'
import {
  MAX_LIST_BYTES,
  airportLines,
  airportReleases,
  airportTag,
  differingFiles,
  listNumber,
  listTag,
  parseListJson,
  planPublication,
  releasesToCompare,
  summaryAirportLines,
  type AirportRelease,
  type PublicationPlan,
  type ReleaseFile,
  type ReleaseToCompare,
} from './publish/list.ts'
import {
  readPublicKey,
  sceneryKeyPath,
  signListJson,
  verifySignedList,
  type PublicKeyInfo,
} from './publish/signature.ts'
import { removeTempFolder } from './publish/tempFolder.ts'
import {
  messageOf,
  type PublishedListRead,
  type ReleaseAsset,
  type ReleaseEntry,
  type ReleaseState,
  type SceneryFile,
  type SceneryList,
  type UploadFile,
} from './publish/types.ts'
import {
  planWater,
  readWaterFolder,
  waterDraft,
  waterNotesLine,
  waterSummaryLine,
  waterTag,
  type WaterRelease,
} from './publish/water.ts'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const LIST_FILE = 'scenery-1.txt'
const NEW_LIST_COMMAND = 'node scripts/scenery/publish.ts publish --again'
const CHECK_COMMAND = 'node scripts/scenery/publish.ts check'
const LATEST_LIST_URL = `${SCENERY_RELEASES_URL}/latest/download/${LIST_FILE}`
const LATEST_PAUSE_MS = 5000
const LATEST_WAIT_MS = 300_000
const LATEST_WAIT_LINE = "waiting for GitHub's latest address; this can take a few minutes"
const PUBLIC_KEY_PATTERN = /const\s+PUBLIC_KEY\s*:\s*Option\s*<\s*&str\s*>\s*=\s*(None|Some\s*\(\s*"([^"]*)"\s*\))\s*;/

export interface PublishContext {
  env: Record<string, string | undefined>
  releases: SceneryReleases
  out(message: string): void
  error(message: string): void
  confirm(question: string): Promise<string>
  askPassword?(question: string): Promise<string>
  pause(ms: number): Promise<void>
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

interface Flags {
  yes: boolean
  again: boolean
  /** The folder of water files to publish; null keeps the water of the previous list. */
  water: string | null
}

interface ParsedArgs extends Flags {
  command: Command
}

interface ListSigner {
  keyPath: string
  publicKey: PublicKeyInfo
  repoRoot: string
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

function deleteDraftAdvice(id: number): string {
  return `if no other publish is running, delete it with: gh api -X DELETE repos/${SCENERY_REPO}/releases/${id}`
}

function checkNoDrafts(releases: ReleaseEntry[]): void {
  const drafts = releases.filter((release) => release.draft)
  if (drafts.length === 0) return
  const lines = drafts.map(
    (release) =>
      `draft release ${release.tag} (id ${release.id}) exists; ${deleteDraftAdvice(release.id)}`,
  )
  throw new Error(lines.join('\n'))
}

function listReleasesDescending(releases: ReleaseEntry[]): ReleaseEntry[] {
  return releases
    .filter((release) => !release.draft && listNumber(release.tag) !== null)
    .sort((a, b) => (listNumber(b.tag) ?? 0) - (listNumber(a.tag) ?? 0))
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
    return { kind: 'unverified', reason: `release ${entry.tag} has no asset ${LIST_FILE}` }
  }
  try {
    const list = parseListJson(verifySignedList(read.bytes, keyLine))
    if (list.release !== listNumber(entry.tag)) {
      return { kind: 'unverified', reason: `the list in ${entry.tag} says it is list ${list.release}` }
    }
    return { kind: 'verified', list }
  } catch (error) {
    return { kind: 'unverified', reason: messageOf(error) }
  }
}

async function previousList(
  context: PublishContext,
  releases: ReleaseEntry[],
  keyLine: string,
  again: boolean,
): Promise<SceneryList | null> {
  const ordered = listReleasesDescending(releases)
  if (ordered.length === 0) return null
  if (!again) {
    const outcome = await readVerifiedList(context, ordered[0], keyLine)
    if (outcome.kind === 'verified') return outcome.list
    throw new Error(
      `${ordered[0].tag}: its list does not verify: ${outcome.reason}; ` +
        `add --water <folder> if that list carried new water; publish again with: ${NEW_LIST_COMMAND}`,
    )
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

type LatestAnswer = { kind: 'same' } | { kind: 'newer'; release: number } | { kind: 'wrong'; what: string }

/** What the latest address gives, where list `release` with the bytes `expected` is the one to find. */
async function readLatest(
  context: PublishContext,
  release: number,
  expected: Buffer,
  keyLine: string,
): Promise<LatestAnswer> {
  let actual: Buffer
  try {
    actual = await context.releases.downloadPublic(LATEST_LIST_URL)
  } catch (error) {
    return { kind: 'wrong', what: `nothing that can be read (${messageOf(error)})` }
  }
  if (actual.equals(expected)) return { kind: 'same' }
  try {
    const answered = parseListJson(verifySignedList(actual, keyLine)).release
    if (answered > release) return { kind: 'newer', release: answered }
    return { kind: 'wrong', what: answered === release ? `another list ${answered}` : `list ${answered}` }
  } catch (error) {
    return { kind: 'wrong', what: `a list that does not verify (${messageOf(error)})` }
  }
}

/**
 * Reads the latest address until it gives that list or a newer one, or the time to wait is over,
 * saying once that the wait may take a few minutes when the first answer is not the list.
 */
async function waitForLatest(
  context: PublishContext,
  release: number,
  expected: Buffer,
  keyLine: string,
): Promise<LatestAnswer> {
  let answer = await readLatest(context, release, expected, keyLine)
  if (answer.kind === 'wrong') context.out(LATEST_WAIT_LINE)
  for (let waited = 0; waited < LATEST_WAIT_MS; waited += LATEST_PAUSE_MS) {
    if (answer.kind !== 'wrong') return answer
    await context.pause(LATEST_PAUSE_MS)
    answer = await readLatest(context, release, expected, keyLine)
  }
  return answer
}

function wrongAnswer(what: string): string {
  return `the latest address still answers something else: ${what}; check it again with: ${CHECK_COMMAND}`
}

/** Warns when the latest address stays on something other than the newest list; returns whether it is right. */
async function checkLatest(context: PublishContext, releases: ReleaseEntry[], keyLine: string): Promise<boolean> {
  const newest = listReleasesDescending(releases)[0]
  if (!newest) return true
  const read = await context.releases.readPublishedList(newest)
  if (read.kind === 'missing') return true
  const release = listNumber(newest.tag) ?? 0
  const answer = await waitForLatest(context, release, read.bytes, keyLine)
  if (answer.kind === 'wrong') {
    context.error(
      `warning: list ${release} is public, but ${wrongAnswer(answer.what)}; ` +
        `if it stays wrong, make a new list with: ${NEW_LIST_COMMAND}`,
    )
    return false
  }
  if (answer.kind === 'newer') {
    context.out(
      `list ${answer.release} followed list ${release} meanwhile; this check compared with list ${release}, run it again`,
    )
  }
  return true
}

/**
 * Describes the files of a public release. A file whose name and size already show that it differs is
 * described without a hash, so that it is not downloaded and never equals ours.
 */
async function readPublicFiles(context: PublishContext, compare: ReleaseToCompare): Promise<SceneryFile[]> {
  const { tag, files: assets } = compare.release
  const described: SceneryFile[] = []
  for (const { name, size } of assets) {
    if (!compare.files.some((file) => file.name === name && file.size === size)) {
      described.push({ name, size, sha256: '' })
      continue
    }
    try {
      described.push(describeFile(name, await context.releases.downloadPublic(publicUrl(tag, name))))
    } catch (error) {
      throw new Error(
        `could not compare the public ${tag} with scenery/: ${messageOf(error)}; nothing was published, try again`,
        { cause: error },
      )
    }
  }
  return described
}

async function signingPassword(context: PublishContext): Promise<string> {
  const configured = context.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD
  if (configured !== undefined) return configured
  if (!context.askPassword) {
    throw new Error('no signing password: set TAURI_SIGNING_PRIVATE_KEY_PASSWORD or run on a terminal')
  }
  return context.askPassword('signing key password: ')
}

function publicUrl(tag: string, name: string): string {
  return `${SCENERY_RELEASES_URL}/download/${tag}/${name}`
}

function countFiles(airports: AirportRelease[]): number {
  return airports.reduce((count, airport) => count + airport.files.length, 0)
}

/** The files a publication uploads besides the list: those of its airports and the water archive. */
function countUploads(airports: AirportRelease[], water: WaterRelease | null): number {
  return countFiles(airports) + (water && !water.adopted ? 1 : 0)
}

function summaryLines(plan: PublicationPlan, listSize: number, waterGiven: boolean): string[] {
  const airports = airportReleases(plan.changed).filter((airport) => !airport.adopted)
  return [
    `list ${plan.list.release}: ${airports.length} airport(s) to publish, ` +
      `${countUploads(airports, plan.water)} file(s) to upload, list ${listSize} bytes`,
    ...summaryAirportLines(plan.changed),
    ...(waterGiven ? [waterSummaryLine(plan.water)] : []),
  ]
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

/** What was on GitHub before this run wrote anything. */
export interface PublicationStart {
  startingIds: Set<number>
  startingTags: Set<string>
}

/** A draft to make: the staged files to upload, and the names and sizes GitHub must then show. */
export interface DraftRelease {
  tag: string
  title: string
  notes: string
  files: UploadFile[]
  expected: ReleaseAsset[]
}

interface MeantRelease {
  tag: string
  title: string
  notes: string
  latest: boolean
  files: ReleaseFile[]
}

/** A failure at a release that is public, or may be when its state could not be read. */
class PublishedFailure extends Error {
  readonly state: 'public' | 'unknown'
  /** Whether the message already says what to do. */
  readonly saysCure: boolean

  constructor(message: string, state: 'public' | 'unknown', saysCure: boolean) {
    super(message)
    this.name = 'PublishedFailure'
    this.state = state
    this.saysCure = saysCure
  }
}

class OtherListError extends Error {
  constructor(release: number) {
    super(`another publication published list ${release} meanwhile`)
    this.name = 'OtherListError'
  }
}

/**
 * Reports a failed creation with the drafts that now have the tag. None is deleted: without the id
 * that a finished creation returns, a draft may be another run's.
 */
async function failCreateDraft(context: PublishContext, tag: string, firstError: unknown): Promise<never> {
  const first = messageOf(firstError)
  let releases: ReleaseEntry[]
  try {
    releases = await context.releases.listReleases()
  } catch (error) {
    throw new Error(`${first}; could not read release ${tag}: ${messageOf(error)}; nothing was deleted`, {
      cause: firstError,
    })
  }
  const drafts = releases.filter((release) => release.draft && release.tag === tag)
  if (drafts.length === 0) throw firstError
  const found = drafts.map(
    ({ id }) =>
      `draft ${id} with tag ${tag} may belong to another publish; nothing was deleted; ${deleteDraftAdvice(id)}`,
  )
  throw new Error([first, ...found].join('; '), { cause: firstError })
}

export async function createDraftTracked(context: PublishContext, draft: DraftRelease): Promise<ReleaseEntry> {
  const { tag, title, notes, files, expected } = draft
  const entry = await context.releases
    .createDraft(tag, title, notes, files)
    .catch((error: unknown) => {
      if (error instanceof DraftLookupError) throw error
      return failCreateDraft(context, tag, error)
    })
  try {
    compareAssets(entry.files, expected)
  } catch (error) {
    const outcome = await deleteDraftSafely(context, entry.id, tag)
    throw new Error(`${messageOf(error)}; ${outcome}`)
  }
  return entry
}

async function publishTracked(context: PublishContext, entry: ReleaseEntry, latest: boolean): Promise<void> {
  const tag = entry.tag
  try {
    await context.releases.publish(entry.id, { latest })
  } catch (error) {
    const state = await releaseStateSafely(context, entry.id)
    if (state.state === 'draft') {
      const outcome = await deleteDraftSafely(context, entry.id, tag)
      throw new Error(`${messageOf(error)}; ${outcome}`)
    }
    if (state.state === 'published') {
      throw new PublishedFailure(`${messageOf(error)}; ${tag} is public, nothing was deleted`, 'public', false)
    }
    const detail = state.error ?? `release ${tag} is ${state.state}`
    throw new PublishedFailure(
      `${messageOf(error)}; could not read release ${tag}: ${detail}; nothing was deleted`,
      'unknown',
      false,
    )
  }
}

async function publishRelease(context: PublishContext, meant: MeantRelease): Promise<void> {
  const { tag, title, notes, latest } = meant
  const dir = mkdtempSync(join(tmpdir(), 'tc3d-scenery-publish-'))
  try {
    const files: UploadFile[] = []
    const expected: ReleaseAsset[] = []
    for (const { name, data } of meant.files) {
      const path = join(dir, name)
      writeFileSync(path, data)
      files.push({ name, path })
      expected.push({ name, size: data.length })
    }
    const entry = await createDraftTracked(context, { tag, title, notes, files, expected })
    await publishTracked(context, entry, latest)
  } finally {
    removeTempFolder(dir, (line) => context.error(line))
  }
}

function describeDifference(what: string, expected: Buffer, actual: Buffer): string {
  if (expected.length !== actual.length) {
    return `${what} differs: expected ${expected.length} bytes, got ${actual.length} bytes`
  }
  let at = 0
  while (at < expected.length && expected[at] === actual[at]) at += 1
  return `${what} differs at byte ${at}`
}

function notMatching(tag: string, problems: string[], cure: string): PublishedFailure {
  const what = `${tag} is public, but what was published does not match: ${problems.join('; ')}`
  return new PublishedFailure(`${what}; ${cure}`, 'public', true)
}

function notChecked(tag: string, reasons: string[]): PublishedFailure {
  return new PublishedFailure(`${tag} is public, but it could not be checked: ${reasons.join('; ')}`, 'public', false)
}

/** Downloads a release's files from their public addresses and compares them; `cure` says what to do when they differ. */
async function verifyFiles(context: PublishContext, tag: string, files: ReleaseFile[], cure: string): Promise<void> {
  const downloaded: SceneryFile[] = []
  const failures: string[] = []
  const expected: SceneryFile[] = []
  for (const { name, data } of files) {
    const url = publicUrl(tag, name)
    try {
      downloaded.push(describeFile(name, await context.releases.downloadPublic(url)))
      expected.push(describeFile(name, data))
    } catch (error) {
      failures.push(`${url}: ${messageOf(error)}`)
    }
  }
  const differing = differingFiles(expected, downloaded).map((name) => `${publicUrl(tag, name)} differs`)
  if (differing.length > 0) throw notMatching(tag, [...differing, ...failures], cure)
  if (failures.length > 0) throw notChecked(tag, failures)
}

async function publishAirport(context: PublishContext, airport: AirportRelease): Promise<void> {
  const { code, version, files } = airport
  const place = `${airport.name} (${code})`
  const tag = airportTag(code, version)
  await publishRelease(context, {
    tag,
    title: `${place} ${version}`,
    notes: `Official TowerCab 3D scenery for ${place}, version ${version}.`,
    latest: false,
    files,
  })
  await verifyFiles(context, tag, files, `raise the version of ${code} and publish again`)
}

async function publishWater(context: PublishContext, water: WaterRelease): Promise<void> {
  const draft = waterDraft(water)
  await publishRelease(context, { ...draft, latest: false })
  await verifyFiles(context, draft.tag, draft.files, 'run publish again with --water, which makes the next number')
}

/** Stops when a list that this run did not see at its start is on GitHub, as a release, a draft or a tag. */
async function checkNoOtherList(context: PublishContext, start: PublicationStart): Promise<void> {
  const releases = await context.releases.listReleases()
  const tags = await context.releases.listTags()
  const appeared = [
    ...releases.filter((release) => !start.startingIds.has(release.id)).map((release) => release.tag),
    ...tags.filter((tag) => !start.startingTags.has(tag)),
  ]
  const highest = Math.max(0, ...appeared.map((tag) => listNumber(tag) ?? 0))
  if (highest > 0) throw new OtherListError(highest)
}

async function verifyList(
  context: PublishContext,
  plan: PublicationPlan,
  signedList: Buffer,
  keyLine: string,
): Promise<void> {
  const { release } = plan.list
  const tag = listTag(release)
  const url = publicUrl(tag, LIST_FILE)
  let actual: Buffer
  try {
    actual = await context.releases.downloadPublic(url)
  } catch (error) {
    throw notChecked(tag, [`${url}: ${messageOf(error)}`])
  }
  const command = `${NEW_LIST_COMMAND}${plan.water ? ' --water <folder>' : ''}`
  const cure = `apps keep the list they already have; publish again with: ${command}`
  if (!actual.equals(signedList)) throw notMatching(tag, [describeDifference(url, signedList, actual)], cure)
  const answer = await waitForLatest(context, release, signedList, keyLine)
  if (answer.kind === 'wrong') {
    throw new PublishedFailure(`list ${release} is public and correct, but ${wrongAnswer(answer.what)}`, 'public', true)
  }
  if (answer.kind === 'newer') {
    context.out(`list ${release} is public and correct; list ${answer.release} followed it, nothing to do`)
  }
}

async function publishList(
  context: PublishContext,
  start: PublicationStart,
  plan: PublicationPlan,
  signedList: Buffer,
): Promise<void> {
  await checkNoOtherList(context, start)
  const tag = listTag(plan.list.release)
  const lines = [...airportLines(plan.changed), ...(plan.water ? [waterNotesLine(plan.water)] : [])]
  await publishRelease(context, {
    tag,
    title: `Scenery list ${plan.list.release}`,
    notes: lines.length > 0 ? lines.join('\n') : 'No airport changed.',
    latest: true,
    files: [{ name: LIST_FILE, data: signedList }],
  })
}

/** What a publication has made public before its list. */
interface PublicSoFar {
  airports: number
  water: boolean
}

/** Says what is public although the list is not; empty when nothing is. */
function publicSoFar(error: unknown, done: PublicSoFar, plan: PublicationPlan): string {
  const total = airportReleases(plan.changed).length
  const unknown = error instanceof PublishedFailure && error.state === 'unknown'
  const atLeast = unknown && done.airports < total ? 'at least ' : ''
  const airports = done.airports > 0 ? [`${atLeast}${done.airports} of ${total} airport(s)`] : []
  const water = done.water && plan.water ? [waterTag(plan.water.section.release)] : []
  if (airports.length + water.length === 0) return ''
  return `${[...airports, ...water].join(' and ')} ${airports.length > 0 ? 'are' : 'is'} public, but `
}

/** Adds to a failure before the list was published what is public, what users see and what to do. */
function listNotPublished(error: unknown, done: PublicSoFar, plan: PublicationPlan): Error {
  const reason = `${messageOf(error)}; ${publicSoFar(error, done, plan)}the list was not published`
  const withWater = plan.water ? ' with --water' : ''
  if (error instanceof OtherListError) return new Error(`${reason}; run publish again${withWater}`, { cause: error })
  const saysCure = error instanceof PublishedFailure && error.saysCure
  const next = saysCure ? '' : `; run publish ${plan.again ? '--again' : 'again'}${withWater} to finish`
  return new Error(`${reason}, so users see no change${next}`, { cause: error })
}

function listFailure(error: unknown, done: PublicSoFar, plan: PublicationPlan): unknown {
  if (!(error instanceof PublishedFailure)) return listNotPublished(error, done, plan)
  if (error.saysCure) return error
  return new Error(
    `${error.message}; users may already see list ${plan.list.release}; check it with: ${CHECK_COMMAND}`,
    { cause: error },
  )
}

function leftPublic(error: unknown): boolean {
  return error instanceof PublishedFailure && error.state === 'public'
}

/** Publishes the releases the list will name, the water after the airports; returns what is then public. */
async function publishParts(
  context: PublishContext,
  plan: PublicationPlan,
  uploads: AirportRelease[],
): Promise<PublicSoFar> {
  const { water } = plan
  const done = { airports: airportReleases(plan.changed).length - uploads.length, water: water?.adopted ?? false }
  for (const airport of uploads) {
    try {
      await publishAirport(context, airport)
      done.airports += 1
    } catch (error) {
      if (leftPublic(error)) done.airports += 1
      throw listNotPublished(error, done, plan)
    }
  }
  if (!water || water.adopted) return done
  try {
    await publishWater(context, water)
  } catch (error) {
    throw listNotPublished(error, { ...done, water: leftPublic(error) }, plan)
  }
  return { ...done, water: true }
}

async function publishPlan(
  context: PublishContext,
  start: PublicationStart,
  plan: PublicationPlan,
  signedList: Buffer,
  keyLine: string,
): Promise<void> {
  const uploads = airportReleases(plan.changed).filter((airport) => !airport.adopted)
  const done = await publishParts(context, plan, uploads)
  try {
    await publishList(context, start, plan, signedList)
    await verifyList(context, plan, signedList, keyLine)
  } catch (error) {
    throw listFailure(error, done, plan)
  }
  context.out(
    `published list ${plan.list.release}: ${uploads.length} airport(s) published, ` +
      `${countUploads(uploads, plan.water)} file(s) uploaded`,
  )
}

async function signPlan(context: PublishContext, plan: PublicationPlan, signer: ListSigner): Promise<Buffer> {
  const { keyPath, publicKey, repoRoot } = signer
  const password = await signingPassword(context)
  const signature = signListJson(plan.listBytes, {
    keyPath,
    password,
    repoRoot,
    warn: (line) => context.error(line),
  })
  const signedList = Buffer.concat([Buffer.from(signature, 'utf8'), plan.listBytes])
  const verified = verifySignedList(signedList, publicKey.keyLine)
  if (!verified.equals(plan.listBytes)) throw new Error('the signed list does not match the built list')
  if (signedList.length > MAX_LIST_BYTES) {
    throw new Error(
      `the signed list is ${signedList.length} bytes, over the app's limit of ${MAX_LIST_BYTES} bytes (4 MiB)`,
    )
  }
  return signedList
}

async function confirmPublish(context: PublishContext): Promise<void> {
  const answer = await context.confirm('type "publish" to continue: ')
  if (answer.trim() !== 'publish') throw new Error('not confirmed; nothing was published')
}

interface Preparation {
  plan: PublicationPlan
  start: PublicationStart
  signer: ListSigner
  latestIsRight: boolean
}

async function prepare(args: ParsedArgs, context: PublishContext): Promise<Preparation> {
  const { command, again } = args
  const paths = resolvePaths(context)
  const cities = loadCities(readFileSync(paths.airportsPath, 'utf8'))
  const airports = checkScenery(paths.sceneryRoot, cities)
  const cut = args.water === null ? null : readWaterFolder(args.water)
  const keyPath = sceneryKeyPath(context.env)
  const publicKey = readPublicKey(keyPath)
  checkAppKey(paths.commandsPath, publicKey, context)
  const releases = await context.releases.listReleases()
  checkNoDrafts(releases)
  if (await context.releases.repositoryIsEmpty()) {
    throw new Error(
      `repository ${SCENERY_REPO} has no commits; it needs a first commit before scenery can be published`,
    )
  }
  const tags = await context.releases.listTags()
  const previous = await previousList(context, releases, publicKey.keyLine, again)
  const latestIsRight = command !== 'check' || (await checkLatest(context, releases, publicKey.keyLine))
  const files = new Map<string, SceneryFile[]>()
  for (const compare of releasesToCompare(previous, airports, { releases, tags })) {
    files.set(compare.release.tag, await readPublicFiles(context, compare))
  }
  const download = (tag: string, name: string) => context.releases.downloadPublic(publicUrl(tag, name))
  const water = cut && (await planWater(cut, previous?.water, { releases, tags }, download))
  return {
    plan: planPublication(previous, airports, { releases, tags, files }, again, water),
    start: { startingIds: new Set(releases.map((entry) => entry.id)), startingTags: new Set(tags) },
    signer: { keyPath, publicKey, repoRoot: paths.repoRoot },
    latestIsRight,
  }
}

async function runScenery(args: ParsedArgs, context: PublishContext): Promise<number> {
  const { plan, start, signer, latestIsRight } = await prepare(args, context)
  for (const warning of plan.warnings) context.error(warning)
  if (plan.nothingChanged) {
    context.out('nothing to publish')
    return latestIsRight ? 0 : 1
  }
  const signedList = await signPlan(context, plan, signer)
  for (const line of summaryLines(plan, signedList.length, args.water !== null)) context.out(line)
  if (args.command === 'check') return latestIsRight ? 0 : 1
  if (!args.yes) await confirmPublish(context)
  await publishPlan(context, start, plan, signedList, signer.publicKey.keyLine)
  return 0
}

function usage(context: PublishContext): number {
  context.error('usage: node scripts/scenery/publish.ts check|publish [--yes] [--again] [--water <folder>]|public-key')
  return 1
}

function isCommand(value: string | undefined): value is Command {
  return value === 'check' || value === 'publish' || value === 'public-key'
}

/** Takes `--water <folder>` out of the flags; null when the folder is missing. */
function takeWater(rest: string[]): { water: string | null; others: string[] } | null {
  const at = rest.indexOf('--water')
  if (at === -1) return { water: null, others: rest }
  const water = rest[at + 1]
  if (!water || water.startsWith('--')) return null
  return { water, others: [...rest.slice(0, at), ...rest.slice(at + 2)] }
}

function parseFlags(command: Command, rest: string[]): Flags | null {
  const taken = takeWater(rest)
  if (!taken) return null
  const { water, others } = taken
  if (others.some((arg) => arg !== '--yes' && arg !== '--again')) return null
  const yes = others.includes('--yes')
  if (yes && command !== 'publish') return null
  return { yes, again: others.includes('--again'), water }
}

function parseArgs(argv: string[]): ParsedArgs | null {
  const [command, ...rest] = argv
  if (!isCommand(command)) return null
  if (command === 'public-key') return rest.length === 0 ? { command, yes: false, again: false, water: null } : null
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
    return await runScenery(parsed, context)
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
    pause: (ms) => new Promise((resolvePause) => setTimeout(resolvePause, ms)),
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
