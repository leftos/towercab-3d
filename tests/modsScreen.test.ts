import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import ModErrorsPage from '@/components/UI/mods/ModErrorsPage'
import { SceneryModItem } from '@/components/UI/mods/ModItems'
import type { ModError, ModLoadingResult } from '@/services/ModService'
import {
  applyPendingSwitches,
  backdropClose,
  modErrorEntries,
  modRepoNames,
  modsMenuItems,
  pageAfterKey,
} from '@/utils/modsScreen'

const BROKEN: ModError = {
  path: 'C:\\mods\\aircraft\\B77W',
  error: 'Invalid or missing model file',
  fix: 'Set modelFile.',
  type: 'aircraft',
}

function result(part: Partial<ModLoadingResult> = {}): ModLoadingResult {
  return {
    towers: [],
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

describe('the menu of the Mods and Scenery screen', () => {
  it('counts every error, and nothing while the mods load', () => {
    const second = { ...BROKEN, error: 'another problem of the same mod' }
    expect(modsMenuItems(result({ errors: [BROKEN, second] }))).toEqual([
      { id: 'mods', label: 'Your mods', count: 0 },
      { id: 'errors', label: 'Errors', count: 2 },
    ])
    expect(modsMenuItems(result()).map(({ count }) => count)).toEqual([0, 0])
    expect(modsMenuItems(null).map(({ count }) => count)).toEqual([0, 0])
  })

  it('counts a failure of the whole load beside the errors of the mods', () => {
    const items = modsMenuItems(result({ errors: [BROKEN], loadFailure: 'no answer' }))
    expect(items.find(({ id }) => id === 'errors')?.count).toBe(2)
  })

  it('moves with Up and Down around both ends, and leaves other keys alone', () => {
    const items = modsMenuItems(null)
    expect(pageAfterKey(items, 'mods', 'ArrowDown')).toBe('errors')
    expect(pageAfterKey(items, 'errors', 'ArrowDown')).toBe('mods')
    expect(pageAfterKey(items, 'mods', 'ArrowUp')).toBe('errors')
    expect(pageAfterKey(items, 'mods', 'Enter')).toBeNull()
  })
})

describe('the Errors page', () => {
  it('names a mod by its manifest, or by its folder when it did not load', () => {
    const lamp: ModError = { path: 'mods/scenery/ksfo', error: 'no lamp', fix: null, type: 'scenery' }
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
    const bad: ModError = { path, error: 'name: 1 is not text', fix: null, type: 'scenery', airport: 'KSFO' }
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

  it('says that no mod reported a problem when there is none', () => {
    const page = renderToStaticMarkup(createElement(ModErrorsPage, { result: result(), isRemote: false }))
    expect(page).toContain('No errors')
    expect(page).toContain('No mod reported a problem.')
  })

  it.each([
    [false, 'Restart the app. If it happens again, check that the mods folder can be read.'],
    [true, 'Reload the page. If it happens again, check that the app is running on the host.'],
  ])('shows a failure of the whole load as an entry of its own (remote browser: %s)', (isRemote, fix) => {
    const failed = result({ loadFailure: 'The mods folder could not be read: no answer' })
    const page = renderToStaticMarkup(createElement(ModErrorsPage, { result: failed, isRemote }))
    expect(page).toContain('The mods folder could not be read: no answer')
    expect(page).toContain(fix)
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
        }),
      )
    expect(row(false)).toContain('type="checkbox"')
    expect(row(false)).not.toContain('Official')
    expect(row(true)).not.toContain('type="checkbox"')
    expect(row(true)).toContain('Official')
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
})
