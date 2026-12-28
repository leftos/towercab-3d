import { describe, expect, it } from 'vitest'
import type { SceneryAirport } from '@/services/SceneryService'
import type { SceneryData, SceneryJob } from '@/stores/sceneryStore'
import {
  cardAfterKey,
  describeCard,
  downloadAllLabel,
  isEverythingInstalled,
  type SceneryCardView,
  sceneryNotes,
  sceneryPageState,
  takesClick,
} from '@/utils/sceneryCards'

const MB = 1048576

function airport(more: Partial<SceneryAirport> = {}): SceneryAirport {
  return {
    code: 'KSFO',
    name: 'San Francisco',
    installedVersion: null,
    listedVersion: '1.0.0',
    listedSize: 1.6 * MB,
    updateAvailable: false,
    needsNewerApp: false,
    hasCard: false,
    cab: null,
    ...more,
  }
}

const INSTALLED = airport({ installedVersion: '1.0.0' })
const OUTDATED = airport({
  installedVersion: '1.0.0',
  listedVersion: '1.1.0',
  listedSize: 1.7 * MB,
  updateAvailable: true,
})
const UNLISTED = airport({ installedVersion: '1.0.0', listedVersion: null, listedSize: null, name: 'KSFO' })

function data(airports: SceneryAirport[], more: Partial<SceneryData> = {}): SceneryData {
  return {
    airports,
    list: 'ok',
    store: 'ok',
    refreshState: { phase: 'idle' },
    jobs: {},
    failures: {},
    removals: {},
    hasAnswer: true,
    awaitedEnds: {},
    ...more,
  }
}

function job(more: Partial<SceneryJob> = {}): Partial<SceneryData> {
  const base = { own: true, hasEnded: false, cancelling: false, settled: false, doneBytes: 0, totalBytes: null }
  return { jobs: { KSFO: { ...base, ...more } } }
}

const FAILED: Partial<SceneryData> = { failures: { KSFO: { kind: 'damaged', message: 'A file is damaged' } } }
const REMOVING: Partial<SceneryData> = { removals: { KSFO: { settled: false } } }

/** The line under the name, and the buttons: a star for the main one, brackets for a disabled one */
const lineOf = ({ size, status }: SceneryCardView) => (size === null ? status : `${size} · ${status}`)
const buttonsOf = ({ buttons }: SceneryCardView) =>
  buttons.map(({ label, isPrimary, isDisabled }) => (isDisabled ? `(${label})` : `${label}${isPrimary ? '*' : ''}`))

describe('a card', () => {
  const NAME = 'KSFO San Francisco, 1.6 MB'
  const cases: [string, SceneryAirport, Partial<SceneryData>, string | null, string, string[], string][] = [
    ['not installed', airport(), {}, null, '1.6 MB · Not installed', ['Download*'], `${NAME}, not installed`],
    ['waiting', airport(), job(), null, '1.6 MB · Waiting for its turn', ['Cancel'], `${NAME}, waiting`],
    [
      'downloading',
      airport(),
      job({ doneBytes: 0.4 * MB, totalBytes: 1.6 * MB }),
      null,
      '0.4 of 1.6 MB',
      ['Cancel'],
      `${NAME}, downloading`,
    ],
    [
      'cancelling',
      airport(),
      job({ cancelling: true }),
      null,
      '1.6 MB · Waiting for its turn',
      ['(Cancel)'],
      `${NAME}, waiting`,
    ],
    ['installed', INSTALLED, {}, 'Installed', '1.6 MB · Version 1.0.0', ['Remove'], `${NAME}, installed`],
    [
      'update available',
      OUTDATED,
      {},
      'Update available',
      '1.7 MB · Version 1.0.0 to 1.1.0',
      ['Update*', 'Remove'],
      'KSFO San Francisco, 1.7 MB, update available',
    ],
    [
      'failed',
      airport(),
      FAILED,
      'Download failed',
      '1.6 MB · A file is damaged',
      ['Try again*'],
      `${NAME}, download failed`,
    ],
    [
      'failed update',
      OUTDATED,
      FAILED,
      'Download failed',
      '1.7 MB · A file is damaged',
      ['Try again*', 'Remove'],
      'KSFO San Francisco, 1.7 MB, download failed',
    ],
    ['removing', INSTALLED, REMOVING, null, 'Removing…', [], `${NAME}, removing`],
    [
      'needs a newer app',
      airport({ needsNewerApp: true, listedSize: null }),
      {},
      null,
      'Needs a newer TowerCab 3D',
      [],
      'KSFO San Francisco, needs a newer TowerCab 3D',
    ],
    [
      'needs a newer app, with an older version installed',
      airport({ needsNewerApp: true, installedVersion: '1.0.0' }),
      {},
      null,
      '1.6 MB · Version 1.0.0 · Needs a newer TowerCab 3D',
      ['Remove'],
      `${NAME}, needs a newer TowerCab 3D`,
    ],
    [
      'installed but no longer listed, named by its code',
      UNLISTED,
      {},
      'Installed',
      'Version 1.0.0',
      ['Remove'],
      'KSFO, installed',
    ],
    [
      'a job without a row of its own',
      airport({ name: 'KSFO', listedVersion: null, listedSize: null }),
      job(),
      null,
      'Waiting for its turn',
      ['Cancel'],
      'KSFO, waiting',
    ],
  ]

  it.each(cases)('%s', (_state, row, more, tag, line, buttons, label) => {
    const card = describeCard(data([row], more), row)
    expect({ tag: card.tag, line: lineOf(card), buttons: buttonsOf(card), label: card.label }).toEqual({
      tag,
      line,
      buttons,
      label,
    })
  })

  it.each([
    ['none at rest', {}, null],
    ['empty while it waits', job(), 0],
    ['the part that is done', job({ doneBytes: 25, totalBytes: 100 }), 25],
    ['full at most', job({ doneBytes: 110, totalBytes: 100 }), 100],
    ['empty for no bytes at all', job({ totalBytes: 0 }), 0],
  ] as const)('has a bar: %s', (_case, more, progress) => {
    expect(describeCard(data([airport()], more), airport()).progress).toBe(progress)
  })

  it('cannot be cancelled once the page knows no more of its job', () => {
    expect(buttonsOf(describeCard(data([airport()], job({ settled: true })), airport()))).toEqual(['(Cancel)'])
  })

  it('takes the first click of a double click, and none on a disabled button', () => {
    expect([0, 1, 2, 3].map((detail) => takesClick(false, detail))).toEqual([true, true, false, false])
    expect(takesClick(true, 1)).toBe(false)
  })
})

describe('the arrow keys', () => {
  it.each([
    ['ArrowRight', 1, 2],
    ['ArrowLeft', 1, 0],
    ['ArrowDown', 1, 4],
    ['ArrowUp', 4, 1],
    ['ArrowLeft', 0, 0],
    ['ArrowRight', 4, 4],
    ['ArrowDown', 3, 3],
    ['ArrowUp', 1, 1],
    ['Tab', 1, null],
  ])('%s from card %i of 5, three in a row, goes to %s', (key, index, next) => {
    expect(cardAfterKey(key, index, 5, 3)).toBe(next)
  })
})

describe('the header', () => {
  const other = (code: string, more: Partial<SceneryAirport> = {}) => airport({ code, listedSize: 2 * MB, ...more })

  it('sums what Download all takes: not installed or failed, but no job, update or newer app', () => {
    const rows = [airport(), other('KLAX'), other('KDEN', { needsNewerApp: true }), { ...OUTDATED, code: 'KOAK' }]
    expect(downloadAllLabel(data(rows))).toBe('Download all (3.6 MB)')
    expect(downloadAllLabel(data(rows, FAILED))).toBe('Download all (3.6 MB)')
    expect(downloadAllLabel(data(rows, job()))).toBe('Download all (2.0 MB)')
    expect(downloadAllLabel(data([INSTALLED]))).toBeNull()
  })

  it.each([
    ['every listed airport is installed', [INSTALLED, { ...UNLISTED, code: 'KLAX' }], true],
    ['one has an update', [INSTALLED, { ...OUTDATED, code: 'KLAX' }], false],
    ['one is not installed', [INSTALLED, other('KLAX')], false],
    ['one needs a newer app', [INSTALLED, other('KLAX', { needsNewerApp: true })], false],
    ['none is listed', [UNLISTED], false],
    ['there are none', [], false],
  ])('says whether everything is installed when %s', (_case, rows, isComplete) => {
    expect(isEverythingInstalled(data(rows))).toBe(isComplete)
  })
})

const failedBy = (kind: 'unavailable' | 'untrusted' | 'disk', message: string): Partial<SceneryData> => ({
  refreshState: { phase: 'failed', error: { kind, message } },
})
const OFFLINE = failedBy('unavailable', 'The server is away')
const NOT_FETCHED = 'The list of airports could not be fetched'

describe('the page', () => {
  const NONE_PUBLISHED = 'No official scenery is published yet'
  const REFRESH_STATES = {
    notFetched: { phase: 'notFetched' },
    fetching: { phase: 'fetching' },
    idle: { phase: 'idle' },
    failed: { phase: 'failed', error: { kind: 'unavailable', message: 'The server is away' } },
  } as const

  /** Without airports: the loading state or a message's title; with them: the title of the note above the cards */
  it.each([
    ['notFetched', 'ok', 'loading', null],
    ['notFetched', 'none', 'loading', null],
    ['notFetched', 'unreadable', 'loading', null],
    ['fetching', 'ok', 'loading', null],
    ['fetching', 'none', 'loading', null],
    ['fetching', 'unreadable', 'loading', null],
    ['idle', 'ok', NONE_PUBLISHED, null],
    ['idle', 'none', NOT_FETCHED, NOT_FETCHED],
    ['idle', 'unreadable', NOT_FETCHED, NOT_FETCHED],
    ['failed', 'ok', NOT_FETCHED, NOT_FETCHED],
    ['failed', 'none', NOT_FETCHED, NOT_FETCHED],
    ['failed', 'unreadable', NOT_FETCHED, NOT_FETCHED],
  ] as const)('with a refresh that is %s and a list that is %s', (phase, list, withoutAirports, note) => {
    const more = { refreshState: REFRESH_STATES[phase], list }
    const empty = sceneryPageState(data([], more))
    expect(empty.kind === 'message' ? empty.message.title : empty.kind).toBe(withoutAirports)
    expect(sceneryNotes(data([], more))).toEqual([])
    const cards = data([INSTALLED], more)
    expect(sceneryPageState(cards)).toEqual({ kind: 'cards' })
    expect(sceneryNotes(cards).map(({ title }) => title)).toEqual(note ? [note] : [])
  })

  it.each(['notFetched', 'fetching', 'idle'] as const)('loads before the first answer: %s', (phase) => {
    expect(sceneryPageState(data([], { refreshState: { phase }, hasAnswer: false }))).toEqual({ kind: 'loading' })
  })

  it.each([
    [
      'an empty list',
      {},
      'No official scenery is published yet',
      'Airports show here as soon as there are any. Your own mods work as before.',
      false,
    ],
    [
      'a failed refresh',
      OFFLINE,
      NOT_FETCHED,
      'The scenery server did not answer. No official scenery is installed yet. Your own mods work as before.',
      true,
    ],
    [
      'a finished refresh whose list cannot be read',
      { list: 'unreadable' },
      NOT_FETCHED,
      'No official scenery is installed yet. Your own mods work as before.',
      true,
    ],
    [
      'a list that is not trusted',
      failedBy('untrusted', 'The scenery list could not be trusted'),
      NOT_FETCHED,
      'The scenery list could not be trusted. No official scenery is installed yet. Your own mods work as before.',
      true,
    ],
    [
      'a failed refresh, and no word on what is installed',
      { ...OFFLINE, hasAnswer: false },
      NOT_FETCHED,
      'The scenery server did not answer. Your own mods work as before.',
      true,
    ],
    [
      'a failed refresh, and installed scenery that cannot be read',
      { ...OFFLINE, store: 'unreadable' },
      NOT_FETCHED,
      'The scenery server did not answer. Your own mods work as before.',
      true,
    ],
  ] as const)('without airports says so: %s', (_case, more, title, text, canRetry) => {
    expect(sceneryPageState(data([], more))).toEqual({ kind: 'message', message: { title, text, canRetry } })
  })

  it.each([
    ['nothing at rest', {}, []],
    [
      'the last list',
      OFFLINE,
      [
        'Installed scenery and your own mods still work. These cards are from the last list, so new airports and updates may be missing.',
      ],
    ],
    ['a finished refresh without a list', { list: 'none' }, ['Installed scenery and your own mods still work.']],
    ['no saved list', { ...OFFLINE, list: 'none' }, ['Installed scenery and your own mods still work.']],
    [
      'a disk error',
      { ...failedBy('disk', 'The scenery folder could not be read or written'), list: 'unreadable' },
      ['The scenery folder could not be read or written. Installed scenery and your own mods still work.'],
    ],
  ] as const)('with cards notes %s', (_case, more, texts) => {
    const state = data([INSTALLED], more)
    expect(sceneryPageState(state)).toEqual({ kind: 'cards' })
    expect(sceneryNotes(state)).toEqual(texts.map((text) => ({ title: NOT_FETCHED, text, canRetry: true })))
  })

  it('notes installed scenery that cannot be read, with and without cards', () => {
    const note = { title: 'Some installed scenery could not be read.', text: null, canRetry: false }
    expect(sceneryNotes(data([INSTALLED], { store: 'unreadable' }))).toEqual([note])
    expect(sceneryNotes(data([], { ...OFFLINE, store: 'unreadable' }))).toEqual([note])
  })
})

describe('a card of an airport with a cab', () => {
  const downloading = job({ doneBytes: 0.4 * MB, totalBytes: 1.6 * MB })
  const WITH = 'Includes the tower cab, by DN'
  const WITHOUT = 'Includes the tower cab'
  it.each<[string, SceneryAirport['cab'], Partial<SceneryData>, string | null, string]>([
    ['an author', { author: 'DN' }, {}, WITH, `1.6 MB, ${WITH}, not installed`],
    ['no author', { author: null }, {}, WITHOUT, `1.6 MB, ${WITHOUT}, not installed`],
    ['no cab', null, {}, null, '1.6 MB, not installed'],
    ['a download', { author: 'DN' }, downloading, WITH, `1.6 MB, ${WITH}, downloading`],
    ['a removal', { author: 'DN' }, REMOVING, WITH, `1.6 MB, ${WITH}, removing`],
  ])('says so with %s', (_name, cab, more, note, rest) => {
    const found = airport({ cab })
    const card = describeCard(data([found], more), found)
    expect(card.note).toBe(note)
    expect(card.label).toBe(`KSFO San Francisco, ${rest}`)
  })
})
