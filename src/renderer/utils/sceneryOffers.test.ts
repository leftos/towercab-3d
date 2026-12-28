import { describe, expect, it } from 'vitest'
import type { SceneryAirport } from '@/services/SceneryService'
import type { SceneryData, SceneryJob } from '@/stores/sceneryStore'
import {
  type BannerInput,
  firstStartDone,
  hasOfficialScenery,
  isOfferClear,
  type OfferClearInput,
  type SceneryBannerView,
  type SplashInput,
  sceneryBannerView,
  scenerySplashDecision,
  stillFollowed,
} from '@/utils/sceneryOffers'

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

function data(airports: SceneryAirport[] = [airport()], more: Partial<SceneryData> = {}): SceneryData {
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
const INSTALLED = airport({ installedVersion: '1.0.0' })
const FOLLOWED: ReadonlySet<string> = new Set(['KSFO'])

describe('firstStartDone', () => {
  it.each<[boolean, boolean, boolean, boolean, boolean]>([
    // token prompt open, touch device, device prompt dismissed, onboarding completed, done
    [false, false, false, false, true],
    [true, false, false, false, false],
    [true, false, true, true, false],
    [false, true, false, false, false],
    [false, true, true, false, false],
    [false, true, false, true, false],
    [false, true, true, true, true],
    [true, true, true, true, false],
  ])(
    'token %s, touch %s, device %s, onboarding %s: %s',
    (tokenPromptOpen, isTouchDevice, devicePromptDismissed, touchOnboardingCompleted, done) => {
      expect(firstStartDone({ tokenPromptOpen, isTouchDevice, devicePromptDismissed, touchOnboardingCompleted })).toBe(
        done,
      )
    },
  )
})

function banner(more: Partial<BannerInput> = {}): BannerInput {
  return {
    isRemote: false,
    code: 'KSFO',
    data: data(),
    areBuildingsShown: true,
    hasOwnScenery: false,
    dismissed: [],
    notNow: new Set(),
    followed: new Set(),
    isClear: true,
    ...more,
  }
}

const OFFER: SceneryBannerView = {
  kind: 'offer',
  code: 'KSFO',
  text: 'Official TowerCab 3D scenery is available for San Francisco (1.6 MB)',
}

const progress = (percent: number, canCancel: boolean, amount: string | null = null): SceneryBannerView => ({
  kind: 'progress',
  code: 'KSFO',
  text: 'Scenery for San Francisco',
  amount,
  percent,
  canCancel,
})

describe('sceneryBannerView', () => {
  it.each<[string, Partial<BannerInput>, SceneryBannerView | null]>([
    ['offers with everything open', {}, OFFER],
    [
      'leaves the size out when it is not listed',
      { data: data([airport({ listedSize: null })]) },
      { kind: 'offer', code: 'KSFO', text: 'Official TowerCab 3D scenery is available for San Francisco' },
    ],
    ['a remote browser', { isRemote: true }, null],
    ['not clear', { isClear: false }, null],
    ['no airport selected', { code: null }, null],
    ['buildings off', { areBuildingsShown: false }, null],
    ["a mod of the user's own", { hasOwnScenery: true }, null],
    ['no list', { data: data([airport()], { list: 'none' }) }, null],
    ['an unreadable list', { data: data([airport()], { list: 'unreadable' }) }, null],
    ['no answer yet', { data: data([], { list: 'none', hasAnswer: false }) }, null],
    ['an airport without a row', { code: 'KMRY' }, null],
    ['not listed', { data: data([airport({ listedVersion: null })]) }, null],
    ['installed', { data: data([INSTALLED]) }, null],
    ['needs a newer app', { data: data([airport({ needsNewerApp: true })]) }, null],
    ['a job', { data: data([airport()], job()) }, null],
    ['a removal', { data: data([airport()], REMOVING) }, null],
    ['a failure', { data: data([airport()], FAILED) }, null],
    ['dismissed', { dismissed: ['KSFO'] }, null],
    ['another airport dismissed', { dismissed: ['KMRY'] }, OFFER],
    ['not now', { notNow: new Set(['KSFO']) }, null],
    ['another airport not now', { notNow: new Set(['KMRY']) }, OFFER],
    ['followed, queued', { followed: FOLLOWED, data: data([airport()], job()) }, progress(0, true)],
    [
      'followed, running',
      { followed: FOLLOWED, data: data([airport()], job({ doneBytes: MB, totalBytes: 4 * MB })) },
      progress(25, true, '1.0 of 4.0 MB'),
    ],
    [
      'followed, cancelling',
      { followed: FOLLOWED, data: data([airport()], job({ cancelling: true })) },
      progress(0, false),
    ],
    ['followed, settled', { followed: FOLLOWED, data: data([airport()], job({ settled: true })) }, progress(0, false)],
    ['followed, running while not clear', { followed: FOLLOWED, isClear: false, data: data([airport()], job()) }, null],
    [
      'followed, failed',
      { followed: FOLLOWED, data: data([airport()], FAILED) },
      { kind: 'failed', code: 'KSFO', text: 'Download failed: A file is damaged' },
    ],
    ['followed, failed while not clear', { followed: FOLLOWED, isClear: false, data: data([airport()], FAILED) }, null],
    ['an unreadable store', { data: data([airport()], { store: 'unreadable' }) }, null],
    ['a store not read yet', { data: data([airport()], { store: 'none' }) }, OFFER],
    ['followed, installed', { followed: FOLLOWED, data: data([INSTALLED]) }, null],
    ['followed, cancelled', { followed: FOLLOWED }, OFFER],
    ['followed, cancelled while not clear', { followed: FOLLOWED, isClear: false }, null],
    ['followed but not selected', { followed: FOLLOWED, code: 'KMRY', data: data([airport()], job()) }, null],
    ['followed in a remote browser', { isRemote: true, followed: FOLLOWED, data: data([airport()], job()) }, null],
    ['another airport selected than the followed one', { followed: new Set(['KMRY']), data: data([airport()]) }, OFFER],
  ])('%s', (_name, input, view) => {
    expect(sceneryBannerView(banner(input))).toEqual(view)
  })
})

const listed = (code: string, more: Partial<SceneryAirport> = {}) => airport({ code, name: `Name ${code}`, ...more })
const FIVE = ['AAAA', 'BBBB', 'CCCC', 'DDDD', 'EEEE']
const FIVE_TEXT = 'Name AAAA (AAAA), Name BBBB (BBBB), Name CCCC (CCCC), Name DDDD (DDDD), Name EEEE (EEEE)'
const KSFO = listed('KSFO')
const KMRY = airport({ code: 'KMRY', name: 'Monterey' })
const KRNO = airport({ code: 'KRNO', name: 'Reno' })
const newText = (text: string, code = 'KMRY', name = 'Monterey') => ({
  kind: 'new' as const,
  text,
  code,
  name,
  hasCard: false,
})

describe('scenerySplashDecision', () => {
  const run = (more: Partial<SplashInput>) =>
    scenerySplashDecision({ isRemote: false, data: data(), announced: null, isClear: true, ...more })

  it.each<[string, Partial<SplashInput>]>([
    ['a remote browser', { isRemote: true }],
    ['no answer yet', { data: data([], { hasAnswer: false }) }],
    ['a saved list before the answer', { data: data([airport()], { hasAnswer: false }) }],
    ['no list', { data: data([airport()], { list: 'none' }) }],
    ['an unreadable list', { data: data([airport()], { list: 'unreadable' }) }],
    ['an unreadable store', { data: data([airport()], { store: 'unreadable' }) }],
    ['a list not fetched in this run', { data: data([airport()], { refreshState: { phase: 'notFetched' } }) }],
    ['a fetch under way', { data: data([airport()], { refreshState: { phase: 'fetching' } }) }],
    [
      'a refresh that failed after an earlier list',
      { data: data([airport()], { refreshState: { phase: 'failed', error: { kind: null, message: 'x' } } }) },
    ],
  ])('shows nothing and changes nothing for %s', (_name, more) => {
    for (const announced of [null, ['KMRY']]) {
      const decision = run({ ...more, announced })
      expect(decision.splash).toBeNull()
      expect(decision.announced).toBe(announced)
    }
  })

  it.each<[string, Partial<SplashInput>, readonly string[] | null]>([
    ['nothing listed', { data: data([airport({ listedVersion: null, installedVersion: '1.0.0' })]) }, null],
    ['only an airport that needs a newer app', { data: data([airport({ needsNewerApp: true })]) }, null],
    ['scenery already installed', { data: data([INSTALLED, KMRY]) }, ['KSFO', 'KMRY']],
    [
      'an unlisted airport installed',
      { data: data([airport({ code: 'KXYZ', listedVersion: null, installedVersion: '1.0.0' }), KMRY]) },
      ['KMRY'],
    ],
    ['not clear', { isClear: false }, null],
  ])('shows no first splash with %s', (_name, more, announced) => {
    expect(run(more)).toEqual({ splash: null, announced })
  })

  it('shows the first splash and records every listed airport', () => {
    const newer = listed('KXYZ', { needsNewerApp: true })
    expect(run({ data: data([KSFO, KMRY, newer]) })).toEqual({ splash: { kind: 'first' }, announced: ['KSFO', 'KMRY'] })
  })

  it.each<[string, SceneryAirport[], boolean]>([
    ['nothing new', [KSFO], true],
    ['only a new airport that needs a newer app', [KSFO, listed('KXYZ', { needsNewerApp: true })], true],
    ['new ones while not clear', [KSFO, KMRY], false],
  ])('keeps the same array with %s', (_name, airports, isClear) => {
    const announced = ['KSFO']
    const decision = run({ data: data(airports), announced, isClear })
    expect(decision.splash).toBeNull()
    expect(decision.announced).toBe(announced)
  })

  it('records new airports that are all installed, without a splash', () => {
    const airports = [airport({ code: 'KMRY', installedVersion: '1.0.0' })]
    expect(run({ data: data(airports), announced: ['KSFO'], isClear: false })).toEqual({
      splash: null,
      announced: ['KSFO', 'KMRY'],
    })
  })

  it.each<[string, SceneryAirport[], string, string[], [code: string, name: string]]>([
    [
      'two',
      [KMRY, KSFO, KRNO],
      'Now available: Monterey (KMRY), Reno (KRNO).',
      ['KSFO', 'KMRY', 'KRNO'],
      ['KMRY', 'Monterey'],
    ],
    [
      'five',
      FIVE.map((code) => listed(code)),
      `Now available: ${FIVE_TEXT}.`,
      ['KSFO', ...FIVE],
      ['AAAA', 'Name AAAA'],
    ],
    [
      'six',
      [...FIVE, 'FFFF'].map((code) => listed(code)),
      `Now available: ${FIVE_TEXT} and 1 more.`,
      ['KSFO', ...FIVE, 'FFFF'],
      ['AAAA', 'Name AAAA'],
    ],
    [
      'eight',
      [...FIVE, 'FFFF', 'GGGG', 'HHHH'].map((code) => listed(code)),
      `Now available: ${FIVE_TEXT} and 3 more.`,
      ['KSFO', ...FIVE, 'FFFF', 'GGGG', 'HHHH'],
      ['AAAA', 'Name AAAA'],
    ],
    [
      'one installed and one not',
      [airport({ code: 'KMRY', installedVersion: '1.0.0' }), KRNO],
      'Now available: Reno (KRNO).',
      ['KSFO', 'KMRY', 'KRNO'],
      ['KRNO', 'Reno'],
    ],
  ])('announces %s new airports', (_name, airports, text, announced, first) => {
    expect(run({ data: data(airports), announced: ['KSFO'] })).toEqual({ splash: newText(text, ...first), announced })
  })

  it('says whether the first airport it names has a card', () => {
    const airports = [airport({ code: 'KMRY', name: 'Monterey', hasCard: true }), KRNO]

    expect(run({ data: data(airports), announced: ['KSFO'] }).splash).toMatchObject({ code: 'KMRY', hasCard: true })
  })

  it('announces an airport once the app is new enough for it', () => {
    const first = run({
      data: data([KSFO, airport({ code: 'KMRY', name: 'Monterey', needsNewerApp: true })]),
      announced: ['KSFO'],
    })
    expect(first).toEqual({ splash: null, announced: ['KSFO'] })
    expect(run({ data: data([KSFO, KMRY]), announced: first.announced })).toEqual({
      splash: newText('Now available: Monterey (KMRY).'),
      announced: ['KSFO', 'KMRY'],
    })
  })

  it('keeps codes that are no longer listed', () => {
    expect(run({ data: data([KMRY]), announced: ['KOLD'] }).announced).toEqual(['KOLD', 'KMRY'])
  })
})

describe('hasOfficialScenery', () => {
  it.each<[string, SceneryAirport[], boolean]>([
    ['listed', [airport()], true],
    ['installed and no longer listed', [airport({ listedVersion: null, installedVersion: '1.0.0' })], true],
    ['neither listed nor installed', [airport({ listedVersion: null })], false],
    ['another airport', [airport({ code: 'KMRY' })], false],
    ['no airports', [], false],
  ])('%s', (_name, airports, marked) => {
    expect(hasOfficialScenery(airports, 'KSFO')).toBe(marked)
  })
})

describe('isOfferClear', () => {
  const clear: OfferClearInput = {
    isTokenPromptOpen: false,
    isTouchDevice: true,
    devicePromptDismissed: true,
    touchOnboardingCompleted: true,
    openModalCount: 0,
    barScreen: null,
    isPickerOpen: false,
    isCommandInputActive: false,
    isTowerPositioning: false,
    isTouchCommandOpen: false,
  }

  it('is clear with nothing in the way', () => {
    expect(isOfferClear(clear)).toBe(true)
  })

  it.each<[string, Partial<OfferClearInput>]>([
    ['the token prompt', { isTokenPromptOpen: true }],
    ['the device question', { devicePromptDismissed: false }],
    ['the touch tour', { touchOnboardingCompleted: false }],
    ['a dialog', { openModalCount: 1 }],
    ['a screen of the controls bar', { barScreen: 'mods' }],
    ['the airport picker', { isPickerOpen: true }],
    ['the command input', { isCommandInputActive: true }],
    ['tower positioning', { isTowerPositioning: true }],
    ['the touch command input', { isTouchCommandOpen: true }],
  ])('is not clear with %s', (_name, more) => {
    expect(isOfferClear({ ...clear, ...more })).toBe(false)
  })
})

describe('stillFollowed', () => {
  const codes = (...list: string[]) => new Set(list)
  const following = (followed: string[], seen: string[] = []) => ({
    followed: codes(...followed),
    seen: codes(...seen),
  })

  it.each<[string, Partial<SceneryData>, string[], string[], string[]]>([
    // the store, followed, seen before, followed after, seen after
    ['just pressed, without a job yet', {}, [], ['KSFO'], []],
    ['queued', job(), [], ['KSFO'], ['KSFO']],
    ['running', job({ doneBytes: 1, totalBytes: 4 }), ['KSFO'], ['KSFO'], ['KSFO']],
    ['settled', job({ settled: true }), ['KSFO'], ['KSFO'], ['KSFO']],
    ['installed or cancelled', {}, ['KSFO'], [], []],
    ['failed', FAILED, ['KSFO'], ['KSFO'], ['KSFO']],
    ['refused before a job was seen', FAILED, [], ['KSFO'], ['KSFO']],
  ])('%s', (_name, more, seen, followedAfter, seenAfter) => {
    const after = stillFollowed(following(['KSFO'], seen), data([airport()], more))

    expect(after).toEqual(following(followedAfter, seenAfter))
  })

  it('gives the same object when nothing changes', () => {
    const before = following(['KSFO'], ['KSFO'])

    expect(stillFollowed(before, data([airport()], job()))).toBe(before)
  })

  it('keeps each of two airports by its own job', () => {
    const after = stillFollowed(following(['KSFO', 'KMRY'], ['KSFO', 'KMRY']), data([airport()], job()))

    expect(after).toEqual(following(['KSFO'], ['KSFO']))
  })

  it('offers a cancelled download again', () => {
    const after = stillFollowed(following(['KSFO'], ['KSFO']), data())

    expect(sceneryBannerView(banner({ followed: after.followed }))).toEqual(OFFER)
  })
})
