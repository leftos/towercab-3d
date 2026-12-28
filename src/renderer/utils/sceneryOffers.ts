/** When the app offers official scenery: by the banner of the selected airport, by the splash and by the picker's mark. */

import type { SceneryAirport } from '@/services/SceneryService'
import type { SceneryData, SceneryJob } from '@/stores/sceneryStore'
import type { BarScreen } from '@/stores/uiFeedbackStore'
import { megabytes, progressOf } from '@/utils/sceneryCards'

/** How many new airports the splash names before it counts the rest */
const MOST_NAMED = 5

export interface BannerInput {
  isRemote: boolean
  /** ICAO code of the selected airport */
  code: string | null
  data: SceneryData
  /**
   * Whether 3D Buildings is at All or Tower cab only: every official package holds its airport's tower, so a
   * download is worth offering for the tower cab alone too
   */
  areBuildingsShown: boolean
  /** Whether a scenery mod of the user's own has this airport, which wins over the official one */
  hasOwnScenery: boolean
  dismissed: readonly string[]
  /** Airports answered with "Not now" since the app started */
  notNow: ReadonlySet<string>
  /** The airports whose download was started from the banner and is not over */
  followed: ReadonlySet<string>
  /** The first-start prompts are done, and nothing is open that the banner would lie over */
  isClear: boolean
}

export type SceneryBannerView =
  | { kind: 'offer'; code: string; text: string }
  | { kind: 'progress'; code: string; text: string; amount: string | null; percent: number | null; canCancel: boolean }
  | { kind: 'failed'; code: string; text: string }

export interface SplashInput {
  isRemote: boolean
  data: SceneryData
  announced: readonly string[] | null
  isClear: boolean
}

export type ScenerySplash =
  | { kind: 'first' }
  /** `code`, `name` and `hasCard` are those of the first airport the text names */
  | { kind: 'new'; text: string; code: string; name: string; hasCard: boolean }

export interface SplashDecision {
  splash: ScenerySplash | null
  /** What sceneryAnnounced becomes: at once without a splash, when it is answered with one. The same array when nothing changes. */
  announced: readonly string[] | null
}

/** Whether nothing of the first start is still to be answered */
export function firstStartDone(input: {
  tokenPromptOpen: boolean
  isTouchDevice: boolean
  devicePromptDismissed: boolean
  touchOnboardingCompleted: boolean
}): boolean {
  const { tokenPromptOpen, isTouchDevice, devicePromptDismissed, touchOnboardingCompleted } = input
  return !tokenPromptOpen && (!isTouchDevice || (devicePromptDismissed && touchOnboardingCompleted))
}

export interface OfferClearInput {
  isTokenPromptOpen: boolean
  isTouchDevice: boolean
  devicePromptDismissed: boolean
  touchOnboardingCompleted: boolean
  openModalCount: number
  barScreen: BarScreen | null
  /** Whether the airport picker is open */
  isPickerOpen: boolean
  isCommandInputActive: boolean
  isTowerPositioning: boolean
  isTouchCommandOpen: boolean
}

/** Whether official scenery may be offered now: the first start is done, and nothing is open that an offer would cover */
export function isOfferClear(input: OfferClearInput): boolean {
  const { isTokenPromptOpen, openModalCount, barScreen } = input
  const isBusy =
    input.isPickerOpen || input.isCommandInputActive || input.isTowerPositioning || input.isTouchCommandOpen
  return (
    firstStartDone({ ...input, tokenPromptOpen: isTokenPromptOpen }) &&
    openModalCount === 0 &&
    barScreen === null &&
    !isBusy
  )
}

/** The downloads the banner follows */
export interface Following {
  followed: ReadonlySet<string>
  /** Those of them that have been seen with a job or a failure; one just asked for has neither yet */
  seen: ReadonlySet<string>
}

/**
 * Lets go of the downloads that are over, installed or cancelled. A closed failure is let go of by its close button.
 * @returns The same object when nothing changes
 */
export function stillFollowed(following: Following, { jobs, failures }: SceneryData): Following {
  const followed = new Set<string>()
  const seen = new Set<string>()
  for (const code of following.followed) {
    const isKnown = Boolean(jobs[code] || failures[code])
    if (isKnown) seen.add(code)
    if (isKnown || !following.seen.has(code)) followed.add(code)
  }
  const isSame = followed.size === following.followed.size && seen.size === following.seen.size
  return isSame ? following : { followed, seen }
}

/** What the banner of the selected airport shows, or null for no banner */
export function sceneryBannerView(input: BannerInput): SceneryBannerView | null {
  const { isRemote, code, followed, isClear } = input
  if (isRemote || code === null || !isClear) return null
  return followed.has(code) ? followedView(input, code) : offerView(input, code)
}

/** The download started from the banner: its progress or its failure, and the offer again when it was cancelled */
function followedView(input: BannerInput, code: string): SceneryBannerView | null {
  const { jobs, failures, airports } = input.data
  // An airport without a row goes by its code
  const name = airports.find((airport) => airport.code === code)?.name ?? code
  if (jobs[code]) return progressView(code, name, jobs[code])
  if (failures[code]) return { kind: 'failed', code, text: `Download failed: ${failures[code].message}` }
  return offerView(input, code)
}

function progressView(code: string, name: string, job: SceneryJob): SceneryBannerView {
  return {
    kind: 'progress',
    code,
    text: `Scenery for ${name}`,
    amount: amountOf(job),
    percent: progressOf(job),
    canCancel: !(job.cancelling || job.settled),
  }
}

function amountOf({ doneBytes, totalBytes }: SceneryJob): string | null {
  return totalBytes === null ? null : `${megabytes(doneBytes)} of ${megabytes(totalBytes)} MB`
}

function offerView(input: BannerInput, code: string): SceneryBannerView | null {
  const airport = input.data.airports.find((other) => other.code === code)
  if (!airport || !isOffered(airport) || !isWanted(input, code) || !isFree(input.data, code)) return null
  const { name, listedSize } = airport
  const size = listedSize === null ? '' : ` (${megabytes(listedSize)} MB)`
  return { kind: 'offer', code, text: `Official TowerCab 3D scenery is available for ${name}${size}` }
}

/** Whether the user wants to be asked about the airport */
function isWanted({ areBuildingsShown, hasOwnScenery, dismissed, notNow }: BannerInput, code: string): boolean {
  return areBuildingsShown && !hasOwnScenery && !dismissed.includes(code) && !notNow.has(code)
}

/** Whether what is listed and installed is readable, and nothing is being done with the airport or has just failed */
function isFree({ list, store, jobs, removals, failures }: SceneryData, code: string): boolean {
  return list === 'ok' && store !== 'unreadable' && !jobs[code] && !removals[code] && !failures[code]
}

/** Listed, and in a version this app can draw */
function isListed({ listedVersion, needsNewerApp }: SceneryAirport): boolean {
  return listedVersion !== null && !needsNewerApp
}

function isOffered(airport: SceneryAirport): boolean {
  return isListed(airport) && airport.installedVersion === null
}

/** Whether the list has been fetched in this run, and it and the installed versions can be read */
function isListFetched({ hasAnswer, list, store, refreshState }: SceneryData): boolean {
  return hasAnswer && list === 'ok' && store !== 'unreadable' && refreshState.phase === 'idle'
}

/** Which splash to show, and which airports then count as told about */
export function scenerySplashDecision({ isRemote, data, announced, isClear }: SplashInput): SplashDecision {
  if (isRemote || !isListFetched(data)) return { splash: null, announced }
  const listed = data.airports.filter(isListed)
  if (announced !== null) return newSceneryDecision(listed, announced, isClear)
  const isAnyInstalled = data.airports.some(({ installedVersion }) => installedVersion !== null)
  return firstDecision(listed, isAnyInstalled, isClear)
}

function firstDecision(listed: SceneryAirport[], isAnyInstalled: boolean, isClear: boolean): SplashDecision {
  const codes = listed.map(({ code }) => code)
  if (codes.length === 0) return { splash: null, announced: null }
  if (isAnyInstalled) return { splash: null, announced: codes }
  if (!isClear) return { splash: null, announced: null }
  return { splash: { kind: 'first' }, announced: codes }
}

function newSceneryDecision(listed: SceneryAirport[], announced: readonly string[], isClear: boolean): SplashDecision {
  const fresh = listed.filter(({ code }) => !announced.includes(code))
  if (fresh.length === 0) return { splash: null, announced }
  const union = [...announced, ...fresh.map(({ code }) => code)]
  const missing = fresh.filter(({ installedVersion }) => installedVersion === null)
  if (missing.length === 0) return { splash: null, announced: union }
  if (!isClear) return { splash: null, announced }
  const { code, name, hasCard } = missing[0]
  return { splash: { kind: 'new', text: newSceneryText(missing), code, name, hasCard }, announced: union }
}

function newSceneryText(airports: SceneryAirport[]): string {
  const names = airports.slice(0, MOST_NAMED).map(({ code, name }) => `${name} (${code})`)
  const rest = airports.length - names.length
  return `Now available: ${names.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}.`
}

/** Whether the airport picker marks an airport */
export function hasOfficialScenery(airports: readonly SceneryAirport[], code: string): boolean {
  return airports.some(
    (airport) => airport.code === code && (airport.listedVersion !== null || airport.installedVersion !== null),
  )
}
