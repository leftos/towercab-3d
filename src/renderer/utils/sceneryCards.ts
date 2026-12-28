/** What the Official scenery page shows of the scenery store's data: its cards, its header and the state of its list. */

import type { SceneryAirport } from '@/services/SceneryService'
import {
  canInstallWithAll,
  cardStateOf,
  type SceneryCardState,
  type SceneryData,
  type SceneryJob,
} from '@/stores/sceneryStore'

const BYTES_PER_MB = 1048576

export type SceneryCardAction = 'install' | 'cancel' | 'remove'

export interface SceneryCardButton {
  action: SceneryCardAction
  label: string
  isPrimary: boolean
  isDisabled: boolean
}

export interface SceneryCardView {
  code: string
  name: string
  state: SceneryCardState
  /** What stands on the picture */
  tag: string | null
  /** The start of the line under the name; null when the size is not known or is part of `status` */
  size: string | null
  /** The line under the size, about the tower cab; null without one */
  note: string | null
  status: string
  /** Percent of a queued or running install, else null */
  progress: number | null
  buttons: SceneryCardButton[]
  /** What a screen reader calls the card */
  label: string
}

/** Something the page tells about the list or the installed scenery */
export interface SceneryMessage {
  title: string
  text: string | null
  /** Whether it comes with a button that fetches the list again */
  canRetry: boolean
}

export type SceneryPageState = { kind: 'loading' } | { kind: 'cards' } | { kind: 'message'; message: SceneryMessage }

const TAGS: Partial<Record<SceneryCardState, string>> = {
  installed: 'Installed',
  updateAvailable: 'Update available',
  failed: 'Download failed',
}

const INSTALL_LABELS: Partial<Record<SceneryCardState, string>> = {
  notInstalled: 'Download',
  updateAvailable: 'Update',
  failed: 'Try again',
}

const SPOKEN_STATES: Record<SceneryCardState, string> = {
  removing: 'removing',
  waiting: 'waiting',
  downloading: 'downloading',
  needsNewerApp: 'needs a newer TowerCab 3D',
  failed: 'download failed',
  updateAvailable: 'update available',
  installed: 'installed',
  notInstalled: 'not installed',
}

const REMOVE: SceneryCardButton = { action: 'remove', label: 'Remove', isPrimary: false, isDisabled: false }

export function megabytes(bytes: number): string {
  return (bytes / BYTES_PER_MB).toFixed(1)
}

function statusText(data: SceneryData, airport: SceneryAirport, state: SceneryCardState): string {
  const { code, installedVersion, listedVersion } = airport
  const job = data.jobs[code]
  switch (state) {
    case 'removing':
      return 'Removing…'
    case 'waiting':
      return 'Waiting for its turn'
    case 'downloading':
      return `${megabytes(job.doneBytes)} of ${megabytes(job.totalBytes ?? 0)} MB`
    case 'needsNewerApp':
      return `${installedVersion ? `Version ${installedVersion} · ` : ''}Needs a newer TowerCab 3D`
    case 'failed':
      return data.failures[code].message
    case 'updateAvailable':
      return `Version ${installedVersion} to ${listedVersion}`
    case 'installed':
      return `Version ${installedVersion}`
    case 'notInstalled':
      return 'Not installed'
  }
}

export function progressOf({ doneBytes, totalBytes }: SceneryJob): number {
  return totalBytes ? Math.min(100, Math.round((doneBytes / totalBytes) * 100)) : 0
}

function cardButtons(
  state: SceneryCardState,
  { installedVersion }: SceneryAirport,
  job: SceneryJob | undefined,
): SceneryCardButton[] {
  if (state === 'removing') return []
  if (job) {
    return [{ action: 'cancel', label: 'Cancel', isPrimary: false, isDisabled: job.cancelling || job.settled }]
  }
  const label = INSTALL_LABELS[state]
  const install: SceneryCardButton[] = label ? [{ action: 'install', label, isPrimary: true, isDisabled: false }] : []
  return installedVersion === null ? install : [...install, REMOVE]
}

function cabNote({ cab }: SceneryAirport): string | null {
  if (!cab) return null
  return cab.author === null ? 'Includes the tower cab' : `Includes the tower cab, by ${cab.author}`
}

/** Everything the card of an airport shows */
export function describeCard(data: SceneryData, airport: SceneryAirport): SceneryCardView {
  const { code, name, listedSize } = airport
  const state = cardStateOf(data, code)
  const job = state === 'removing' ? undefined : data.jobs[code]
  const size = listedSize === null ? null : `${megabytes(listedSize)} MB`
  const note = cabNote(airport)
  // An airport that is not listed goes by its code
  const spokenName = name === code ? code : `${code} ${name}`
  return {
    code,
    name,
    state,
    tag: TAGS[state] ?? null,
    size: state === 'downloading' || state === 'removing' ? null : size,
    note,
    status: statusText(data, airport, state),
    progress: job ? progressOf(job) : null,
    buttons: cardButtons(state, airport, job),
    label: [spokenName, size, note, SPOKEN_STATES[state]].filter((part) => part !== null).join(', '),
  }
}

/**
 * Whether a button acts on a click: the second click of a double click may land on a button that has just taken
 * the place of the first one's
 * @param clickCount - The `detail` of the click event, 0 for the keyboard
 */
export function takesClick(isDisabled: boolean, clickCount: number): boolean {
  return !isDisabled && clickCount <= 1
}

/**
 * The card an arrow key moves the focus to
 * @returns Its index, the same one at the edge of the grid, or null for a key the grid does not use
 */
export function cardAfterKey(key: string, index: number, count: number, perRow: number): number | null {
  const steps: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: perRow, ArrowUp: -perRow }
  const step = steps[key]
  if (step === undefined) return null
  const next = index + step
  return next >= 0 && next < count ? next : index
}

/** Where the focus is: on the page, on something outside it, or on nothing at all */
export type FocusPlace = 'page' | 'elsewhere' | 'nowhere'

export interface FocusMove {
  /** What gets the focus; null leaves it where it is */
  target: { kind: 'card'; code: string } | { kind: 'menu' } | null
  /** What to remember as having the focus */
  remembered: string | null
}

/**
 * Where the focus goes after a render: to the card of a button that has gone away, never to another button; from
 * outside the cards to the first card; and to the menu when there is no such card. It moves once, and never back
 * from a place the user has moved it to.
 * @param remembered - The airport of the card that had the focus, '' outside the cards, null when it was not on the page
 * @param codes - The airports that have a card now
 */
export function keepFocus(remembered: string | null, codes: readonly string[], place: FocusPlace): FocusMove {
  if (remembered === null || place === 'elsewhere') return { target: null, remembered: null }
  if (place === 'page') return { target: null, remembered }
  const code = remembered === '' ? codes[0] : codes.find((other) => other === remembered)
  if (code === undefined) return { target: { kind: 'menu' }, remembered: null }
  return { target: { kind: 'card', code }, remembered: code }
}

/** The label of the button that installs everything it can, or null when there is nothing to install */
export function downloadAllLabel(data: SceneryData): string | null {
  const missing = data.airports.filter((airport) => canInstallWithAll(data, airport))
  if (missing.length === 0) return null
  return `Download all (${megabytes(missing.reduce((sum, { listedSize }) => sum + (listedSize ?? 0), 0))} MB)`
}

/** Whether every listed airport is installed in its listed version */
export function isEverythingInstalled(data: SceneryData): boolean {
  const listed = data.airports.filter(({ listedVersion }) => listedVersion !== null)
  return listed.length > 0 && listed.every(({ code }) => cardStateOf(data, code) === 'installed')
}

const NOT_FETCHED = 'The list of airports could not be fetched'

/** Whether a finished refresh has left no list that can be read */
function isListMissing({ refreshState, list }: SceneryData): boolean {
  return refreshState.phase === 'idle' && list !== 'ok'
}

/** The error's own message when the server is not to blame, else null */
function ownReason({ refreshState }: SceneryData): string | null {
  if (refreshState.phase !== 'failed') return null
  const { kind, message } = refreshState.error
  return kind === 'untrusted' || kind === 'disk' ? `${message}.` : null
}

function sentences(...parts: (string | null)[]): string {
  return parts.filter((part) => part !== null).join(' ')
}

/** What stands in place of the cards when the list could not be fetched */
function notFetchedMessage(data: SceneryData): SceneryMessage {
  const isNoneInstalled = data.hasAnswer && data.store !== 'unreadable'
  const text = sentences(
    data.refreshState.phase === 'failed' ? (ownReason(data) ?? 'The scenery server did not answer.') : null,
    isNoneInstalled ? 'No official scenery is installed yet.' : null,
    'Your own mods work as before.',
  )
  return { title: NOT_FETCHED, text, canRetry: true }
}

/** What the page shows below its title */
export function sceneryPageState(data: SceneryData): SceneryPageState {
  const { airports, refreshState, hasAnswer } = data
  if (airports.length > 0) return { kind: 'cards' }
  if (refreshState.phase === 'failed') return { kind: 'message', message: notFetchedMessage(data) }
  if (refreshState.phase !== 'idle' || !hasAnswer) return { kind: 'loading' }
  if (isListMissing(data)) return { kind: 'message', message: notFetchedMessage(data) }
  const text = 'Airports show here as soon as there are any. Your own mods work as before.'
  return { kind: 'message', message: { title: 'No official scenery is published yet', text, canRetry: false } }
}

/** The notes above the cards, or above what stands in their place */
export function sceneryNotes(data: SceneryData): SceneryMessage[] {
  const notes: SceneryMessage[] = []
  if (data.airports.length > 0 && (data.refreshState.phase === 'failed' || isListMissing(data))) {
    const text = sentences(
      ownReason(data),
      'Installed scenery and your own mods still work.',
      data.list === 'ok' ? 'These cards are from the last list, so new airports and updates may be missing.' : null,
    )
    notes.push({ title: NOT_FETCHED, text, canRetry: true })
  }
  if (data.store === 'unreadable') {
    notes.push({ title: 'Some installed scenery could not be read.', text: null, canRetry: false })
  }
  return notes
}
