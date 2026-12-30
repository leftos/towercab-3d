import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ModsModal from '@/components/UI/ModsModal'
import ModErrorsPage from '@/components/UI/mods/ModErrorsPage'
import { SceneryModItem } from '@/components/UI/mods/ModItems'
import ModsButton from '@/components/UI/mods/ModsButton'
import { OfficialSceneryView } from '@/components/UI/mods/OfficialSceneryPage'
import { type ModError, type ModLoadingResult, modService } from '@/services/ModService'
import type { SceneryAirport } from '@/services/SceneryService'
import { type SceneryData, useSceneryStore } from '@/stores/sceneryStore'
import type { LoadedSceneryModel } from '@/types/mod'
import {
  applyPendingSwitches,
  backdropClose,
  LOAD_FAILURE_FIX,
  modErrorEntries,
  modRepoNames,
  modsMenuItems,
  ownScenery,
  pageAfterKey,
  sceneryModLine,
} from '@/utils/modsScreen'

const BROKEN: ModError = {
  path: 'C:\\mods\\aircraft\\B77W',
  error: 'Invalid or missing model file',
  fix: 'Set modelFile.',
  guideUrl: null,
  type: 'aircraft',
}

const OLD_TOWER: ModError = {
  path: 'mods/towers/KOAK',
  error: 'old',
  fix: 'Turn it into scenery.',
  guideUrl: 'https://example.test/guide',
  type: 'tower',
}

function result(part: Partial<ModLoadingResult> = {}): ModLoadingResult {
  return {
    aircraft: [],
    scenery: [],
    vmrFiles: [],
    towerPositions: { builtin: 0, custom: [] },
    errors: [],
    loadFailure: null,
    ...part,
  }
}

function scenery(path: string, name: string, repoName: string | null = null): ModLoadingResult['scenery'][number] {
  return {
    id: path,
    path,
    icao: 'KSFO',
    manifest: { type: 'scenery', name, author: 'x', version: '1', airport: 'KSFO', models: [], removes: [] },
    official: false,
    enabled: true,
    gitInfo: { isGitRepo: repoName !== null, repoName },
  }
}

/** The number of updates in a remote browser, which has no page for official scenery */
const REMOTE = null

describe('the menu of the Mods and Scenery screen', () => {
  it('counts every error, and nothing while the mods load', () => {
    const second = { ...BROKEN, error: 'another problem of the same mod' }
    expect(modsMenuItems(result({ errors: [BROKEN, second] }), REMOTE)).toEqual([
      { id: 'mods', label: 'Your mods', count: 0 },
      { id: 'errors', label: 'Errors', count: 2 },
    ])
    expect(modsMenuItems(result(), REMOTE).map(({ count }) => count)).toEqual([0, 0])
    expect(modsMenuItems(null, REMOTE).map(({ count }) => count)).toEqual([0, 0])
  })

  it('starts with official scenery and its updates on the desktop', () => {
    expect(modsMenuItems(result({ errors: [BROKEN] }), 2)).toEqual([
      { id: 'official', label: 'Official scenery', count: 2 },
      { id: 'mods', label: 'Your mods', count: 0 },
      { id: 'errors', label: 'Errors', count: 1 },
    ])
    expect(modsMenuItems(null, 0).map(({ count }) => count)).toEqual([0, 0, 0])
  })

  it('counts a failure of the whole load beside the errors of the mods', () => {
    const items = modsMenuItems(result({ errors: [BROKEN], loadFailure: 'no answer' }), REMOTE)
    expect(items.find(({ id }) => id === 'errors')?.count).toBe(2)
  })

  it('moves with Up and Down around both ends, and leaves other keys alone', () => {
    const items = modsMenuItems(null, REMOTE)
    expect(pageAfterKey(items, 'mods', 'ArrowDown')).toBe('errors')
    expect(pageAfterKey(items, 'errors', 'ArrowDown')).toBe('mods')
    expect(pageAfterKey(items, 'mods', 'ArrowUp')).toBe('errors')
    expect(pageAfterKey(items, 'mods', 'Enter')).toBeNull()
  })

  it('moves through three pages on the desktop', () => {
    const items = modsMenuItems(null, 0)
    expect(pageAfterKey(items, 'official', 'ArrowDown')).toBe('mods')
    expect(pageAfterKey(items, 'errors', 'ArrowDown')).toBe('official')
    expect(pageAfterKey(items, 'official', 'ArrowUp')).toBe('errors')
  })
})

describe('the Errors page', () => {
  it('names a mod by its manifest, or by its folder when it did not load', () => {
    const lamp: ModError = { path: 'mods/scenery/ksfo', error: 'no lamp', fix: null, guideUrl: null, type: 'scenery' }
    const entries = modErrorEntries(
      result({ scenery: [scenery('mods/scenery/ksfo', 'San Francisco')], errors: [BROKEN, lamp] }),
      false,
    )
    expect(entries.map(({ name, kind }) => [name, kind])).toEqual([
      ['B77W', 'Aircraft model'],
      ['San Francisco', 'Scenery'],
    ])
  })

  it('an official mod with a bad manifest is named by its airport', () => {
    const path = 'C:/store/scenery/files/KSFO/3'
    const problem = { error: 'name: 1 is not text', fix: null, guideUrl: null }
    const bad: ModError = { path, ...problem, type: 'scenery', airport: 'KSFO' }
    expect(modErrorEntries(result({ errors: [bad] }), false).map(({ name }) => name)).toEqual(['KSFO'])
  })

  it('gives two problems of one mod keys of their own', () => {
    const entries = modErrorEntries(result({ errors: [BROKEN, { ...BROKEN, error: 'other' }] }), false)
    expect(new Set(entries.map(({ key }) => key)).size).toBe(2)
  })

  it('lists the place, the problem and the fix, and leaves the fix out when there is none', () => {
    const page = (errors: ModError[]) =>
      renderToStaticMarkup(createElement(ModErrorsPage, { result: result({ errors }), isRemote: false }))

    const full = page([BROKEN])
    for (const text of [BROKEN.path, BROKEN.error, 'To fix it', 'Set modelFile.']) expect(full).toContain(text)
    expect(page([{ ...BROKEN, fix: null }])).not.toContain('To fix it')
  })

  it('names an old tower mod by its folder and carries its guide, which a scenery error has none of', () => {
    const lamp: ModError = { path: 'mods/scenery/ksfo', error: 'no lamp', fix: null, guideUrl: null, type: 'scenery' }
    const entries = modErrorEntries(result({ errors: [OLD_TOWER, lamp] }), false)
    expect(entries.map(({ name, kind, guideUrl }) => [name, kind, guideUrl])).toEqual([
      ['KOAK', 'Tower mod', OLD_TOWER.guideUrl],
      ['ksfo', 'Scenery', null],
    ])
  })

  it('opens the guide of an error that has one, and shows no link for any other', () => {
    const open = vi.fn()
    vi.stubGlobal('window', { open })
    const page = (error: ModError) => createElement(ModErrorsPage, { result: result({ errors: [error] }), isRemote: true })
    buttonIn(page(OLD_TOWER))?.props.onClick()
    expect(open).toHaveBeenCalledExactlyOnceWith(OLD_TOWER.guideUrl, '_blank', expect.any(String))
    expect(buttonIn(page(BROKEN))).toBeNull()
    vi.unstubAllGlobals()
  })

  it('says that no mod reported a problem when there is none', () => {
    const page = renderToStaticMarkup(createElement(ModErrorsPage, { result: result(), isRemote: false }))
    expect(page).toContain('No errors')
    expect(page).toContain('No mod reported a problem.')
  })

  it.each([
    [false, LOAD_FAILURE_FIX.desktop, LOAD_FAILURE_FIX.remote],
    [true, LOAD_FAILURE_FIX.remote, LOAD_FAILURE_FIX.desktop],
  ])('shows a failure of the whole load as an entry of its own (remote browser: %s)', (isRemote, fix, otherFix) => {
    const failed = result({ loadFailure: 'The mods folder could not be read: no answer' })
    const page = renderToStaticMarkup(createElement(ModErrorsPage, { result: failed, isRemote }))
    expect(page).toContain('The mods folder could not be read: no answer')
    expect(page).toContain(fix)
    expect(page).not.toContain(otherFix)
    expect(page).not.toContain('No errors')
    expect(page).not.toContain('Everything else works')
  })
})

describe('the row of a scenery mod', () => {
  it('has a switch for the user own mod, and only the badge "Official" for official scenery', () => {
    const switches = { isOff: () => false, isPending: () => false, toggle: () => {}, hasPending: false }
    const row = (official: boolean) =>
      renderToStaticMarkup(
        createElement(SceneryModItem, {
          scenery: { ...scenery('mods/.official/ksfo', 'San Francisco'), official },
          switches: switches as unknown as Parameters<typeof SceneryModItem>[0]['switches'],
          onPosition: () => {},
        }),
      )
    expect(row(false)).toContain('type="checkbox"')
    expect(row(false)).not.toContain('Official')
    expect(row(true)).not.toContain('type="checkbox"')
    expect(row(true)).toContain('Official')
  })
})

/** The first button of what a component without hooks renders, or null without one. */
function buttonIn(node: ReactNode): ReactElement<{ onClick: () => void }> | null {
  if (Array.isArray(node)) return node.map(buttonIn).find((found) => found !== null) ?? null
  if (!isValidElement<{ children?: ReactNode }>(node)) return null
  if (node.type === 'button') return node as ReactElement<{ onClick: () => void }>
  if (typeof node.type === 'function') return buttonIn((node.type as (props: unknown) => ReactNode)(node.props))
  return buttonIn(node.props.children)
}

describe('the button that repositions the cab of a scenery mod', () => {
  const switches = { isOff: () => false, isPending: () => false, toggle: () => {}, hasPending: false }
  const model = (role: 'tower' | 'cab') => {
    const position = { lat: 37.6, lon: -122.3, height: 0, rotation: 0 }
    return { id: role, role, modelFile: 'a.glb', scale: 1, position, replaces: [] }
  }
  const own = scenery('mods/scenery/ksfo', 'Mine')
  const withModels = (...roles: ('tower' | 'cab')[]) => ({ ...own, manifest: { ...own.manifest, models: roles.map(model) } })
  const WITH_CAB = withModels('tower', 'cab')

  function row(mod: typeof own, onPosition: (mod: typeof own) => void = () => {}) {
    return createElement(SceneryModItem, {
      scenery: mod,
      switches: switches as unknown as Parameters<typeof SceneryModItem>[0]['switches'],
      onPosition,
    })
  }
  const hasButton = (mod: typeof own) => renderToStaticMarkup(row(mod)).includes('position-button')

  beforeEach(() => {
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} })
    vi.spyOn(modService, 'usedCab').mockReturnValue({} as LoadedSceneryModel)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('is on the row of a package with a cab and hands that package over', () => {
    const onPosition = vi.fn()
    expect(renderToStaticMarkup(row(WITH_CAB))).toMatch(/<button[^>]*position-button/)
    expect(renderToStaticMarkup(row(WITH_CAB))).not.toMatch(/<button[^>]*disabled/)
    buttonIn(row(WITH_CAB, onPosition))?.props.onClick()
    expect(onPosition).toHaveBeenCalledExactlyOnceWith(WITH_CAB)
  })

  it('is disabled while the cab is not the one in use', () => {
    vi.mocked(modService.usedCab).mockReturnValue(null)
    expect(renderToStaticMarkup(row(WITH_CAB))).toMatch(/<button[^>]*disabled=""/)
  })

  it('is missing without a cab, for official scenery and outside the desktop app', () => {
    expect(hasButton(withModels('tower'))).toBe(false)
    expect(hasButton({ ...WITH_CAB, official: true })).toBe(false)
    vi.stubGlobal('window', {})
    expect(hasButton(WITH_CAB)).toBe(false)
  })
})

describe('the scenery of Your mods', () => {
  it("leaves official scenery to its own page on the desktop, and keeps it in a remote browser's list", () => {
    const own = scenery('mods/scenery/ksfo', 'Mine')
    const official = { ...scenery('store/KSFO/1', 'San Francisco'), official: true }
    const loaded = result({ scenery: [official, own] })
    expect(ownScenery(loaded, false)).toEqual([own])
    expect(ownScenery(loaded, true)).toEqual([official, own])
  })
})

function airport(code: string, more: Partial<SceneryAirport> = {}): SceneryAirport {
  return {
    code,
    name: `Name of ${code}`,
    installedVersion: null,
    listedVersion: '1.0.0',
    listedSize: 1048576,
    updateAvailable: false,
    needsNewerApp: false,
    hasCard: true,
    ...more,
  }
}

const outdated = (code: string) =>
  airport(code, { installedVersion: '1.0.0', listedVersion: '1.1.0', updateAvailable: true })

function officialPage(airports: SceneryAirport[], more: Partial<SceneryData> = {}, pictures = {}): string {
  const data = {
    ...useSceneryStore.getInitialState(),
    airports,
    list: 'ok' as const,
    refreshState: { phase: 'idle' as const },
    hasAnswer: true,
    ...more,
  }
  const actions = { act: () => {}, installAll: () => {}, refresh: () => {}, dropPicture: () => {} }
  return renderToStaticMarkup(createElement(OfficialSceneryView, { data, pictures, actions }))
}

describe('the Official scenery page', () => {
  it('shows the state of each card: its tag, line, bar and buttons', () => {
    const page = officialPage([airport('KDEN'), airport('KLAX'), outdated('KOAK'), airport('KSFO'), airport('KSJC')], {
      jobs: {
        KLAX: { own: true, hasEnded: false, cancelling: true, settled: false, doneBytes: 524288, totalBytes: 1048576 },
        KSJC: { own: true, hasEnded: false, cancelling: false, settled: false, doneBytes: 0, totalBytes: null },
      },
      failures: { KSFO: { kind: 'damaged', message: 'A file is damaged' } },
    })
    const cards = page.split('data-code="').slice(1)
    const [denver, losAngeles, oakland, sanFrancisco, sanJose] = cards
    expect(cards.map((card) => card.slice(0, 4))).toEqual(['KDEN', 'KLAX', 'KOAK', 'KSFO', 'KSJC'])
    expect(denver).toContain('aria-label="KDEN Name of KDEN, 1.0 MB, not installed"')
    for (const text of ['1.0 MB · ', 'Not installed', '>Download<']) expect(denver).toContain(text)
    expect(denver).not.toContain('role="progressbar"')
    for (const text of ['0.5 of 1.0 MB', 'aria-valuenow="50"', 'aria-disabled="true"']) expect(losAngeles).toContain(text)
    for (const text of ['Update available', 'Version 1.0.0 to 1.1.0', '>Update<', '>Remove<']) {
      expect(oakland).toContain(text)
    }
    for (const text of ['Download failed', 'A file is damaged', '>Try again<']) expect(sanFrancisco).toContain(text)
    for (const text of ['Waiting for its turn', 'aria-valuenow="0"', '>Cancel<']) expect(sanJose).toContain(text)
  })

  it('shows a picture, or a placeholder without one and for an airport whose list entry has none', () => {
    const rows = [airport('KDEN'), airport('KSFO'), airport('KSJC', { hasCard: false })]
    const page = officialPage(rows, {}, { KSFO: 'asset://ksfo.webp', KSJC: 'asset://ksjc.webp' })
    expect(page.match(/<img[^>]*>/g)).toEqual([expect.stringContaining('src="asset://ksfo.webp"')])
    expect(page).toContain('>Picture of Name of KDEN<')
    expect(page).toContain('>Picture of Name of KSJC<')
  })

  it('says what it is, and offers to download all or says that everything is installed', () => {
    const fresh = officialPage([airport('KSFO')])
    expect(fresh).toContain(
      'Official TowerCab 3D scenery for these airports. An update is installed only when you press Update.',
    )
    expect(fresh).toContain('Download all (1.0 MB)')
    const complete = officialPage([airport('KSFO', { installedVersion: '1.0.0' })])
    expect(complete).toContain('Everything is installed')
    expect(complete).not.toContain('Download all')
  })

  it('shows six empty cards while the list is fetched', () => {
    const page = officialPage([], { hasAnswer: false })
    expect(page).toContain('Fetching the list of airports…')
    expect(page.match(/scenery-skeleton/g)).toHaveLength(6)
    expect(page).not.toContain('No official scenery')
  })

  it('shows the tower cab credit as its own line, not as a warning', () => {
    const page = officialPage([airport('KSFO', { cab: { author: 'DN' } })])
    expect(page).toContain('scenery-credit')
    expect(page).not.toContain('scenery-note')
  })

  it('says that nothing is published, or that the list could not be fetched', () => {
    expect(officialPage([])).toContain('No official scenery is published yet')
    const failed = { refreshState: { phase: 'failed', error: { kind: 'unavailable', message: 'x' } } } as const
    const without = officialPage([], failed)
    for (const text of ['The list of airports could not be fetched', '>Try again<']) expect(without).toContain(text)
    expect(without).not.toContain('scenery-note')
    const withCards = officialPage([airport('KSFO')], failed)
    for (const text of ['scenery-note', '>Try again<', 'data-code="KSFO"']) expect(withCards).toContain(text)
  })

  it('notes installed scenery that could not be read, without a button', () => {
    const page = officialPage([airport('KSFO')], { store: 'unreadable' })
    expect(page).toContain('Some installed scenery could not be read.')
    expect(page).not.toContain('Try again')
  })
})

describe('the button that opens the screen, and the screen', () => {
  const button = (updates: number) => {
    useSceneryStore.setState({ airports: ['KLAX', 'KOAK', 'KSFO'].slice(0, updates).map(outdated) })
    return renderToStaticMarkup(createElement(ModsButton))
  }
  const screen = () => renderToStaticMarkup(createElement(ModsModal, { onClose: () => {} }))

  beforeEach(() => vi.stubGlobal('window', { __TAURI_INTERNALS__: {} }))
  afterEach(() => {
    useSceneryStore.setState(useSceneryStore.getInitialState(), true)
    vi.unstubAllGlobals()
  })

  it.each([
    [0, 'Mods and Scenery'],
    [1, 'Mods and Scenery, 1 update available'],
    [2, 'Mods and Scenery, 2 updates available'],
  ])('shows %i updates', (updates, label) => {
    const markup = button(updates)
    expect(markup).toContain(`title="${label}"`)
    expect(markup).toContain(`aria-label="${label}"`)
    expect(markup.includes('mods-button-count')).toBe(updates > 0)
    if (updates > 0) expect(markup).toContain(`>${updates}</span>`)
  })

  it('opens on official scenery', () => {
    const markup = screen()
    expect(markup.match(/role="tab"[^>]*id="[^"]*"/g)?.map((tab) => tab.match(/mods-tab-\w+/)?.[0])).toEqual([
      'mods-tab-official',
      'mods-tab-mods',
      'mods-tab-errors',
    ])
    expect(markup).toMatch(/id="mods-tab-official"[^>]*aria-selected="true"/)
    expect(markup).toContain('Fetching the list of airports…')
  })

  it('shows none of it in a remote browser', () => {
    vi.stubGlobal('window', {})
    const markup = button(2)
    expect(markup).toContain('title="Mods and Scenery"')
    expect(markup).not.toContain('mods-button-count')
    expect(screen()).not.toContain('fficial')
    expect(screen()).toMatch(/id="mods-tab-mods"[^>]*aria-selected="true"/)
  })
})

describe('mod switches', () => {
  it('a pending switch turns a mod off, or back on, whatever the letter case it was saved in', () => {
    expect(applyPendingSwitches(['MODS/Aircraft/B738', 'mods/towers/koak'], new Set(['mods/aircraft/b738']))).toEqual([
      'mods/towers/koak',
    ])
    expect(applyPendingSwitches([], new Set(['mods/towers/koak']))).toEqual(['mods/towers/koak'])
  })
})

describe('a click on the backdrop', () => {
  it('closes the screen, but does nothing while switches are not saved', () => {
    const onClose = vi.fn()
    backdropClose(true, onClose)
    expect(onClose).not.toHaveBeenCalled()
    backdropClose(false, onClose)
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('modRepoNames', () => {
  it('names each git repository once and skips mods outside one', () => {
    const mods = [scenery('a', 'A', 'repo'), scenery('b', 'B', 'repo'), scenery('c', 'C')]
    expect(modRepoNames(result({ scenery: mods }))).toEqual(['repo'])
  })

  it('names the repositories of the errors too, each once', () => {
    const inRepo = (repoName: string): ModError => ({ ...OLD_TOWER, gitInfo: { isGitRepo: true, repoName } })
    const listed = [scenery('a', 'A', 'repo')]
    const errors = [inRepo('repo'), inRepo('towers'), inRepo('towers'), BROKEN]
    expect(modRepoNames(result({ scenery: listed, errors }))).toEqual(['repo', 'towers'])
  })
})

describe('the line under a scenery mod', () => {
  const plain = { role: undefined, author: undefined }
  const cab = (author?: string) => ({ role: 'cab' as const, author })

  it.each([
    [[plain, plain, plain, cab('DN')], 'KOAK · 4 models, tower cab by DN'],
    [[plain, plain, plain, cab()], 'KOAK · 4 models, tower cab'],
    [[cab('DN')], 'KOAK · tower cab by DN'],
    [[cab()], 'KOAK · tower cab'],
    [[plain], 'KOAK · 1 model'],
    [[plain, plain], 'KOAK · 2 models'],
  ])('reads %#', (models, line) => {
    expect(sceneryModLine('KOAK', models)).toBe(line)
  })
})
