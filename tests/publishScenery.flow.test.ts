import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { checkScenery } from '../scripts/scenery/publish/checks.ts'
import { CREATE_REPOSITORY_COMMAND } from '../scripts/scenery/publish/github.ts'
import { createDraftTracked, runCommand } from '../scripts/scenery/publish.ts'
import type { SceneryList } from '../scripts/scenery/publish/types.ts'
import {
  PASSWORD,
  REPO_SLUG,
  RELEASES,
  LATEST_LIST,
  CITIES,
  sceneryRoot,
  airportsPath,
  sha256,
  listedBefore,
  listedAsScanned,
  writeValidScenery,
  type FakeOptions,
  FakeReleases,
  fakeAfter,
  foundDraft,
  versionsOf,
  STARTING_CALLS,
  LOOK_AGAIN_CALLS,
  NOT_PUBLISHED,
  CHECK_COMMAND,
  listUrl,
  airportCalls,
  contextFor,
  usePublishRig
} from './publishSceneryRig.ts'

/** While `prefix` is set, removing a folder whose path holds it fails, as when another program uses it. */
const cleanup = vi.hoisted(() => ({ prefix: null as string | null, left: [] as string[] }))

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  const removeUnlessHeld: typeof actual.rmSync = (path, options) => {
    if (cleanup.prefix !== null && String(path).includes(cleanup.prefix)) {
      cleanup.left.push(String(path))
      throw new Error('EBUSY: folder in use')
    }
    actual.rmSync(path, options)
  }
  return { ...actual, rmSync: removeUnlessHeld, default: { ...actual, rmSync: removeUnlessHeld } }
})

usePublishRig(() => {
  cleanup.prefix = null
  return cleanup.left.splice(0)
})

describe('publishFlow', () => {
  /** Each kind of release a publication of one new KSFO makes, with what a failure at it says after the reason. */
  const STAGES = [
    { tag: 'KSFO-v1.0.0', id: 1, before: [] as string[], suffix: `; ${NOT_PUBLISHED}` },
    {
      tag: 'list-1',
      id: 2,
      before: [...airportCalls('KSFO-v1.0.0', 1), ...LOOK_AGAIN_CALLS],
      suffix: `; 1 of 1 airport(s) are public, but ${NOT_PUBLISHED}`,
    },
  ]
  const KSFO_PUBLIC = { tag: 'KSFO-v1.0.0', draft: false }

  function publicBefore(stage: (typeof STAGES)[number]): Array<{ tag: string; draft: boolean }> {
    return stage.tag === 'list-1' ? [KSFO_PUBLIC] : []
  }

  function meantDraft(tag: string) {
    return { tag, title: 'title', notes: 'notes', files: [], expected: [] }
  }

  it('publishesEachChangedAirportThenTheListAndMarksOnlyTheListLatest', async () => {
    writeValidScenery(['KSFO', 'KLAX', 'KOAK'], { KSFO: '1.1.0' })
    const klax = checkScenery(sceneryRoot, CITIES).find((airport) => airport.code === 'KLAX')!
    const previous: SceneryList = {
      release: 11,
      airports: [{ ...listedAsScanned(klax), name: 'LA' }, listedBefore('KSFO', 'San Francisco')],
    }
    const fake = fakeAfter(previous)
    const { context, out, error, confirmCalls } = contextFor(fake, {
      onConfirm: () => {
        expect(fake.drafts).toEqual([])
        expect(out).toHaveLength(4)
      },
    })
    const code = await runCommand(['publish'], context)
    expect(error).toHaveLength(1)
    expect(error[0]).toMatch(/PUBLIC_KEY .* None/)
    expect(code).toBe(0)
    expect(confirmCalls).toHaveLength(1)
    expect(fake.calls).toEqual([
      ...STARTING_CALLS,
      'readPublishedList:list-11',
      ...airportCalls('KOAK-v1.0.0', 4),
      ...airportCalls('KSFO-v1.1.0', 5),
      ...LOOK_AGAIN_CALLS,
      'createDraft:list-12',
      'publish:6:latest=true',
      `downloadPublic:${listUrl(12)}`,
      `downloadPublic:${LATEST_LIST}`,
    ])
    const lines = [
      'KLAX Los Angeles: name only',
      'KOAK Oakland new 1.0.0 (3 files)',
      'KSFO San Francisco 1.0.0 -> 1.1.0 (3 files)',
    ]
    expect(fake.drafts).toEqual([
      {
        tag: 'KOAK-v1.0.0',
        title: 'Oakland (KOAK) 1.0.0',
        notes: 'Official TowerCab 3D scenery for Oakland (KOAK), version 1.0.0.',
        files: ['card.webp', 'manifest.json', 'tower.glb'],
      },
      {
        tag: 'KSFO-v1.1.0',
        title: 'San Francisco (KSFO) 1.1.0',
        notes: 'Official TowerCab 3D scenery for San Francisco (KSFO), version 1.1.0.',
        files: ['card.webp', 'manifest.json', 'tower.glb'],
      },
      { tag: 'list-12', title: 'Scenery list 12', notes: lines.join('\n'), files: ['scenery-1.txt'] },
    ])
    expect(fake.latestList().release).toBe(12)
    expect(versionsOf(fake.latestList())).toEqual({ KLAX: '1.0.0', KOAK: '1.0.0', KSFO: '1.1.0' })
    const listSize = fake.publicFile(LATEST_LIST)!.length
    expect(out).toEqual([
      `list 12: 2 airport(s) to publish, 6 file(s) to upload, list ${listSize} bytes`,
      ...lines,
      'published list 12: 2 airport(s) published, 6 file(s) uploaded',
    ])
    expect([...out, ...error].join('\n')).not.toContain(PASSWORD)
  })

  it('publishesOnlyTheListWhenOnlyANameChanged', async () => {
    writeValidScenery(['KSFO'])
    const current = checkScenery(sceneryRoot, CITIES)
    const previous: SceneryList = {
      release: 1,
      airports: current.map((airport) => ({ ...listedAsScanned(airport), name: 'Frisco' })),
    }
    const fake = fakeAfter(previous)
    const code = await runCommand(['publish', '--yes'], contextFor(fake).context)
    expect(code).toBe(0)
    expect(fake.drafts.map((draft) => [draft.tag, draft.notes])).toEqual([['list-2', 'KSFO San Francisco: name only']])
    expect(fake.latestList().airports[0].name).toBe('San Francisco')
  })

  it('printsTheWarningOfAHigherPublicVersionAndPublishes', async () => {
    writeValidScenery()
    const fake = new FakeReleases({ releases: [{ tag: 'KSFO-v2.0.0', draft: false }] })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(0)
    expect(error).toContain('warning: KSFO-v2.0.0 is public but not in the list; the list names KSFO 1.0.0')
    expect(versionsOf(fake.latestList())).toEqual({ KSFO: '1.0.0' })
  })

  it('saysHowManyAirportsArePublicWhenTheSecondOneFails', async () => {
    writeValidScenery(['KOAK', 'KSFO'])
    const cases: Array<{ options: FakeOptions; publicCount: number }> = [
      { options: { failCreateBefore: 'step failed', failTag: 'KSFO-v1.0.0' }, publicCount: 1 },
      { options: { failPublishDraft: 'step failed', failTag: 'KSFO-v1.0.0' }, publicCount: 1 },
      { options: { failPublishPublic: 'step failed', failTag: 'KSFO-v1.0.0' }, publicCount: 2 },
    ]
    for (const { options, publicCount } of cases) {
      const fake = new FakeReleases(options)
      const { context, out, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      const text = error.join('\n')
      expect(text).toContain('step failed')
      expect(text).toContain(
        `; ${publicCount} of 2 airport(s) are public, but ${NOT_PUBLISHED}`,
      )
      expect(fake.releases.filter((release) => !release.draft)).toHaveLength(publicCount)
      expect(fake.calls).not.toContain('createDraft:list-1')
      expect(out.join('\n')).not.toContain('published list')
    }
  })

  it('namesTheDraftAndDeletesNothingWhenAnUploadThrows', async () => {
    writeValidScenery()
    for (const stage of STAGES) {
      const fake = new FakeReleases({ failCreateAfter: 'upload failed', failTag: stage.tag })
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      expect(fake.calls).toEqual([...STARTING_CALLS, ...stage.before, `createDraft:${stage.tag}`, 'listReleases'])
      expect(error.at(-1)).toBe(`publish: upload failed; ${foundDraft(stage.tag, stage.id)}${stage.suffix}`)
      expect(fake.releases).toEqual([...publicBefore(stage), { tag: stage.tag, draft: true }])
    }
  })

  it('leavesNoDraftWhenCreateFailsBeforeTheDraftExists', async () => {
    writeValidScenery()
    for (const stage of STAGES) {
      const fake = new FakeReleases({ failCreateBefore: 'upload failed', failTag: stage.tag })
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      expect(fake.calls).toEqual([...STARTING_CALLS, ...stage.before, `createDraft:${stage.tag}`, 'listReleases'])
      expect(error.at(-1)).toBe(`publish: upload failed${stage.suffix}`)
      expect(fake.releases).toEqual(publicBefore(stage))
    }
  })

  it('deletesTheDraftWhenAnAssetOfTheWrongSizeAppears', async () => {
    writeValidScenery()
    for (const stage of STAGES) {
      const fake = new FakeReleases({
        corruptAssets: (assets, tag) =>
          tag === stage.tag ? assets.map((asset) => ({ ...asset, size: asset.size + 1 })) : assets,
      })
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      expect(fake.calls).toEqual([...STARTING_CALLS, ...stage.before, `createDraft:${stage.tag}`, 'deleteDraft'])
      expect(error.join('\n')).toMatch(/(scenery-1\.txt|tower\.glb) has size \d+, expected \d+/)
      expect(error.join('\n')).toContain(`deleted draft ${stage.tag}${stage.suffix}`)
      expect(fake.releases).toEqual(publicBefore(stage))
    }
  })

  it('reportsBothErrorsWhenPublishingAndTheDeletionThrow', async () => {
    writeValidScenery()
    for (const stage of STAGES) {
      const fake = new FakeReleases({
        failPublishDraft: 'publish failed',
        failDelete: 'delete failed',
        failTag: stage.tag,
      })
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      expect(error.at(-1)).toBe(
        `publish: publish failed; could not delete draft ${stage.tag}: delete failed${stage.suffix}`,
      )
      expect(fake.calls.slice(-2)).toEqual([`releaseState:${stage.id}`, 'deleteDraft'])
    }
  })

  it('leavesAnUnidentifiedCreatedDraftUntouchedWithoutListingAgain', async () => {
    writeValidScenery()
    for (const stage of STAGES) {
      for (const found of ['found 0 (ids: none)', 'found 2 (ids: 60, 61)']) {
        const message = `expected one draft release with tag ${stage.tag} after creating it, ${found}; nothing was deleted`
        const fake = new FakeReleases({ failCreateUnidentified: message, failTag: stage.tag })
        const { context, error } = contextFor(fake)
        const code = await runCommand(['publish', '--yes'], context)
        expect(code).toBe(1)
        expect(error.at(-1)).toBe(`publish: ${message}${stage.suffix}`)
        expect(fake.calls).toEqual([...STARTING_CALLS, ...stage.before, `createDraft:${stage.tag}`])
        expect(fake.deletedIds).toEqual([])
      }
    }
  })

  it('namesOnlyTheDraftWhenAPublishedAndADraftShareTheTagAfterCreateFails', async () => {
    writeValidScenery()
    const fake = new FakeReleases({ failCreateAfter: 'upload failed', publishedOnCreateId: 10 })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(error.at(-1)).toContain(`upload failed; ${foundDraft('KSFO-v1.0.0', 1)}`)
    expect(error.at(-1)).not.toContain('releases/10')
    expect(fake.deletedIds).toEqual([])
    expect(fake.releases).toHaveLength(2)
  })

  it('keepsEveryDraftWhenCreateFailsWithOneOrSeveralOrAnUnreadableListing', async () => {
    for (const { tag } of STAGES) {
      const releases = [{ id: 7, tag, draft: true }]
      const one = new FakeReleases({ releases, failCreateBefore: 'upload failed' })
      await expect(createDraftTracked(contextFor(one).context, meantDraft(tag))).rejects.toThrow(
        new Error(`upload failed; ${foundDraft(tag, 7)}`),
      )
      expect(one.calls).toEqual([`createDraft:${tag}`, 'listReleases'])

      const several = new FakeReleases({ releases, failCreateAfter: 'upload failed' })
      await expect(createDraftTracked(contextFor(several).context, meantDraft(tag))).rejects.toThrow(
        new Error(`upload failed; ${foundDraft(tag, 7)}; ${foundDraft(tag, 8)}`),
      )
      expect(several.deletedIds).toEqual([])
      expect(several.releases).toEqual([
        { tag, draft: true },
        { tag, draft: true },
      ])

      const unreadable = new FakeReleases({ failCreateBefore: 'upload failed', failListReleases: 'network down' })
      await expect(createDraftTracked(contextFor(unreadable).context, meantDraft(tag))).rejects.toThrow(
        `upload failed; could not read release ${tag}: network down; nothing was deleted`,
      )
      expect(unreadable.deletedIds).toEqual([])
    }
  })

  it('countsAnAirportWhoseStateCouldNotBeReadAsUnknown', async () => {
    writeValidScenery(['KOAK', 'KSFO'])
    const fake = new FakeReleases({ failPublishUnreadable: 'publish failed', failTag: 'KSFO-v1.0.0' })
    const { context, error } = contextFor(fake)
    expect(await runCommand(['publish', '--yes'], context)).toBe(1)
    expect(error.at(-1)).toContain(`; at least 1 of 2 airport(s) are public, but ${NOT_PUBLISHED}`)
  })

  it('warnsWithThePathAndGoesOnWhenAStagingFolderCannotBeRemoved', async () => {
    writeValidScenery()
    for (const prefix of ['tc3d-scenery-publish-', 'tc3d-scenery-sign-']) {
      cleanup.prefix = prefix
      const fake = new FakeReleases()
      const { context, out, error } = contextFor(fake)
      expect(await runCommand(['publish', '--yes'], context)).toBe(0)
      expect(out.at(-1)).toMatch(/^published list 1: /)
      const warnings = error.filter((line) => line.startsWith('warning: could not remove the temporary folder '))
      expect(warnings).toHaveLength(prefix === 'tc3d-scenery-sign-' ? 1 : 2)
      for (const warning of warnings) {
        expect(warning).toContain(prefix)
        expect(warning).toContain('EBUSY: folder in use')
      }
    }
  })

  it('keepsTheFirstErrorWhenAStagingFolderCannotBeRemoved', async () => {
    writeValidScenery()
    cleanup.prefix = 'tc3d-scenery-'
    const failed = contextFor(new FakeReleases({ failCreateBefore: 'upload failed' }))
    expect(await runCommand(['publish', '--yes'], failed.context)).toBe(1)
    expect(failed.error.at(-1)).toBe(`publish: upload failed; ${NOT_PUBLISHED}`)

    const unsigned = contextFor(new FakeReleases(), { password: 'wrong' })
    expect(await runCommand(['publish', '--yes'], unsigned.context)).toBe(1)
    expect(unsigned.error.at(-1)).toContain('signing failed')
  })

  it('stopsBeforeTheListAndDeletesNothingWhenAnAirportsPublicFileDiffers', async () => {
    writeValidScenery()
    const fake = new FakeReleases({
      mutateDownload: (url) => (url.endsWith('/tower.glb') ? Buffer.from('changed bytes') : null),
    })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(fake.calls).toEqual([...STARTING_CALLS, ...airportCalls('KSFO-v1.0.0', 1)])
    expect(fake.releases).toEqual([KSFO_PUBLIC])
    const text = error.join('\n')
    expect(text).toContain('KSFO-v1.0.0 is public, but what was published does not match')
    expect(text).toContain(`${RELEASES}/download/KSFO-v1.0.0/tower.glb differs`)
    expect(text).toContain('raise the version of KSFO and publish again')
    expect(text).toContain('1 of 1 airport(s) are public')
    expect(text).not.toContain('--again')
  })

  it('namesTheNewListAsTheCureWhenThePublicListDiffersAtItsOwnAddress', async () => {
    writeValidScenery()
    const fake = new FakeReleases({
      mutateDownload: (url) => (url === listUrl(1) ? Buffer.from('changed bytes') : null),
    })
    const { context, error, pauses } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(pauses).toEqual([])
    expect(fake.calls.at(-1)).toBe(`downloadPublic:${listUrl(1)}`)
    expect(fake.calls).not.toContain('deleteDraft')
    expect(fake.releases).toEqual([KSFO_PUBLIC, { tag: 'list-1', draft: false }])
    const text = error.join('\n')
    expect(text).toContain(`list-1 is public, but what was published does not match: ${listUrl(1)} differs`)
    expect(text).toMatch(
      /; apps keep the list they already have; publish again with: node scripts\/scenery\/publish\.ts publish --again$/,
    )
    expect(text).not.toContain('the list was not published')
  })

  it('makesNoWritingCallForCheck', async () => {
    writeValidScenery()
    const fake = new FakeReleases()
    const { context, out, error, confirmCalls } = contextFor(fake)
    const code = await runCommand(['check'], context)
    expect(code).toBe(0)
    expect(fake.calls).toEqual(STARTING_CALLS)
    expect(confirmCalls).toEqual([])
    expect(out[0]).toMatch(/^list 1: 1 airport\(s\) to publish, 3 file\(s\) to upload, list \d+ bytes$/)
    expect(out.slice(1)).toEqual(['KSFO San Francisco new 1.0.0 (3 files)'])
    expect(error.join('\n')).toMatch(/PUBLIC_KEY .* None/)
  })

  it('deletesTheDraftWhenPublishFailsWhileItIsStillADraft', async () => {
    writeValidScenery()
    for (const stage of STAGES) {
      const fake = new FakeReleases({ failPublishDraft: 'publish failed', failTag: stage.tag })
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      expect(fake.calls).toEqual([
        ...STARTING_CALLS,
        ...stage.before,
        `createDraft:${stage.tag}`,
        `publish:${stage.id}:latest=${stage.tag === 'list-1'}`,
        `releaseState:${stage.id}`,
        'deleteDraft',
      ])
      expect(error.at(-1)).toBe(`publish: publish failed; deleted draft ${stage.tag}${stage.suffix}`)
      expect(fake.releases).toEqual(publicBefore(stage))
    }
  })

  it('saysTheReleaseIsPublicAndDeletesNothingWhenPublishFailsAfterPublishing', async () => {
    writeValidScenery()
    for (const stage of STAGES) {
      const fake = new FakeReleases({ failPublishPublic: 'publish failed', failTag: stage.tag })
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      expect(fake.calls.at(-1)).toBe(`releaseState:${stage.id}`)
      expect(fake.calls).not.toContain('deleteDraft')
      const text = error.join('\n')
      expect(text).toContain(`publish failed; ${stage.tag} is public, nothing was deleted`)
      expect(text.includes('the list was not published')).toBe(stage.tag !== 'list-1')
      expect(fake.releases).toEqual([...publicBefore(stage), { tag: stage.tag, draft: false }])
    }
  })

  it('deletesNothingWhenTheReleaseCannotBeReadAfterPublishFails', async () => {
    writeValidScenery()
    for (const stage of STAGES) {
      const fake = new FakeReleases({ failPublishUnreadable: 'publish failed', failTag: stage.tag })
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      expect(fake.calls.at(-1)).toBe(`releaseState:${stage.id}`)
      expect(error.at(-1)).toBe(
        `publish: publish failed; could not read release ${stage.tag}: ` +
          `release ${stage.tag} could not be read; nothing was deleted; ` +
          (stage.tag === 'list-1' ? `users may already see list 1; check it with: ${CHECK_COMMAND}` : NOT_PUBLISHED),
      )
      expect(fake.calls).not.toContain('deleteDraft')
      expect(fake.releases).toEqual([...publicBefore(stage), { tag: stage.tag, draft: true }])
    }
  })

  it('uploadsAndVerifiesTheBytesThatWereSignedWhenAFileChangesAtConfirmation', async () => {
    writeValidScenery(['KSFO'])
    const towerPath = join(sceneryRoot, 'KSFO', 'tower.glb')
    const original = readFileSync(towerPath)
    const fake = new FakeReleases()
    let edited = false
    const { context } = contextFor(fake, {
      onConfirm: () => {
        const replacement = Buffer.from(original)
        replacement[replacement.length - 1] ^= 1
        writeFileSync(towerPath, replacement)
        edited = true
      },
    })
    const code = await runCommand(['publish'], context)
    expect(code).toBe(0)
    expect(edited).toBe(true)
    const uploadedTower = fake.publicFile(`${RELEASES}/download/KSFO-v1.0.0/tower.glb`)!
    const entry = fake.latestList().airports[0].files.find((fileInfo) => fileInfo.name === 'tower.glb')!
    expect(uploadedTower.equals(original)).toBe(true)
    expect(uploadedTower.length).toBe(entry.size)
    expect(sha256(uploadedTower)).toBe(entry.sha256)
  })

  it('refusesAnEmptyRepositoryBeforeSigningAndPrintsTheCreateCommand', async () => {
    expect(CREATE_REPOSITORY_COMMAND).toBe(`gh repo create ${REPO_SLUG} --public --add-readme`)
    writeValidScenery()
    const fake = new FakeReleases({ empty: true })
    const { context, error, confirmCalls } = contextFor(fake, {
      password: null,
      askPassword: async () => {
        throw new Error('the password should not be asked')
      },
    })
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(fake.calls).toEqual(['listReleases', 'repositoryIsEmpty'])
    expect(confirmCalls).toEqual([])
    expect(error.join('\n')).toMatch(/needs a first commit/)
    expect(error.join('\n')).not.toContain('the password should not be asked')
  })

  it('rejectsWhenConfirmationInputIsClosedAndMakesNoDraft', async () => {
    writeValidScenery()
    const fake = new FakeReleases()
    const { context, error } = contextFor(fake, {
      confirmError: 'no terminal to confirm on; pass --yes to publish without confirmation',
    })
    const code = await runCommand(['publish'], context)
    expect(code).toBe(1)
    expect(error.join('\n')).toContain('no terminal to confirm on')
    expect(fake.drafts).toEqual([])
    expect(fake.releases).toEqual([])
  })

  it('rejectsWhenPasswordInputIsClosedAndMakesNoDraft', async () => {
    writeValidScenery()
    const fake = new FakeReleases()
    const { context, error } = contextFor(fake, {
      password: null,
      askPassword: async () => {
        throw new Error('no terminal to ask for the signing key password')
      },
    })
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(error.join('\n')).toContain('signing key password')
    expect(fake.drafts).toEqual([])
    expect(fake.releases).toEqual([])
  })

  it('againPublishesANewListWithoutUploadingAnyAirportWhenNothingChanged', async () => {
    writeValidScenery(['KOAK', 'KSFO'])
    const previous: SceneryList = {
      release: 1,
      airports: checkScenery(sceneryRoot, CITIES).map(listedAsScanned),
    }
    const fake = fakeAfter(previous)
    const { context, out } = contextFor(fake)
    const code = await runCommand(['publish', '--again', '--yes'], context)
    expect(code).toBe(0)
    expect(fake.drafts).toEqual([
      { tag: 'list-2', title: 'Scenery list 2', notes: 'No airport changed.', files: ['scenery-1.txt'] },
    ])
    expect(fake.latestList()).toEqual({ ...previous, release: 2 })
    expect(out[0]).toMatch(/^list 2: 0 airport\(s\) to publish, 0 file\(s\) to upload, list \d+ bytes$/)
  })

  it('refusesACodeAfterAgainAsAUsageError', async () => {
    writeValidScenery(['KSFO'])
    for (const argv of [
      ['publish', '--yes', '--again', 'KSFO'],
      ['publish', '--again', 'KSFO'],
      ['check', '--yes'],
      ['public-key', '--again'],
    ]) {
      const fake = new FakeReleases()
      const { context, error } = contextFor(fake)
      expect(await runCommand(argv, context)).toBe(1)
      expect(error).toEqual(['usage: node scripts/scenery/publish.ts check|publish [--yes] [--again] [--water <folder>]|public-key'])
      expect(fake.calls).toEqual([])
    }
  })

  it('takesTheNextListNumberAboveGitTagsEvenWithoutARelease', async () => {
    writeValidScenery()
    const fake = new FakeReleases({ tags: ['list-3'] })
    const { context, out } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(0)
    expect(fake.releases).toEqual([
      { tag: 'KSFO-v1.0.0', draft: false },
      { tag: 'list-4', draft: false },
    ])
    expect(fake.latestList().release).toBe(4)
    expect(out[0]).toContain('list 4:')
  })

  it('refusesASignedListOverFourMibBeforeTheSummary', async () => {
    writeValidScenery(['KSFO'])
    writeFileSync(airportsPath, JSON.stringify({ KSFO: { icao: 'KSFO', city: 'A'.repeat(4 * 1024 * 1024) } }))
    const fake = new FakeReleases()
    const { context, out, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(error.join('\n')).toMatch(/4 MiB/)
    expect(error.join('\n')).toContain('4194304')
    expect(out).toEqual([])
    expect(fake.drafts).toEqual([])
  })
})
