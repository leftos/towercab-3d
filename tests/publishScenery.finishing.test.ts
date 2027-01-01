import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkScenery } from '../scripts/scenery/publish/checks.ts'
import { runCommand } from '../scripts/scenery/publish.ts'
import type { SceneryList } from '../scripts/scenery/publish/types.ts'
import {
  PASSWORD,
  RELEASES,
  CITIES,
  sceneryRoot,
  listedBefore,
  listedAsScanned,
  lossyWebp,
  glb,
  manifest,
  defaultFiles,
  writeValidScenery,
  flipped,
  type FakeRelease,
  type FakeOptions,
  FakeReleases,
  releasesOf,
  fakeAfter,
  deleteCommand,
  versionsOf,
  STARTING_CALLS,
  NOT_PUBLISHED,
  contextFor,
  usePublishRig
} from './publishSceneryRig.ts'

usePublishRig(() => [])

describe('finishingAStoppedPublication', () => {
  const TAGS = ['KDEN-v1.0.0', 'KOAK-v1.0.0', 'KSFO-v1.0.0', 'list-1']
  const STOPS = TAGS.flatMap((tag) =>
    (['create', 'publish', 'download'] as const).flatMap((step) =>
      [false, true].map((killed) => ({ tag, step, killed, how: killed ? 'the process ends' : 'the step fails' })),
    ),
  )

  it.each(STOPS)('publishesTheSameListOnceWhenRunAgainAfter $step of $tag, $how', async ({ tag, step, killed }) => {
    writeValidScenery(['KDEN', 'KOAK', 'KSFO'])
    const fake = new FakeReleases({ stop: { tag, step, killed } })
    const first = contextFor(fake)
    expect(await runCommand(['publish', '--yes'], first.context)).toBe(1)
    const text = first.error.join('\n')
    expect(text).toContain('stopped here')
    fake.restart()
    const listIsPublic = fake.releases.some((release) => release.tag === 'list-1' && !release.draft)
    if (!killed) {
      const count = fake.releases.filter((release) => release.tag !== 'list-1' && !release.draft).length
      expect(fake.deletedIds).toEqual([])
      if (listIsPublic) expect(text).toMatch(/users may already see list 1; check it with: .* check$/)
      else if (count === 0) expect(text).toMatch(new RegExp(`; ${NOT_PUBLISHED}$`))
      else expect(text).toContain(`; ${count} of 3 airport(s) are public, but ${NOT_PUBLISHED}`)
    }

    const draft = (await fake.listReleases()).find((release) => release.draft)
    expect(draft?.tag).toBe(step === 'create' ? tag : undefined)
    if (draft) {
      const refused = contextFor(fake)
      expect(await runCommand(['publish', '--yes'], refused.context)).toBe(1)
      expect(refused.error.at(-1)).toContain(deleteCommand(draft.id))
      await fake.deleteDraft(draft.id)
    }

    const second = contextFor(fake)
    expect(await runCommand(['publish', '--yes'], second.context)).toBe(0)
    expect(second.out.at(-1)).toMatch(listIsPublic ? /^nothing to publish$/ : /^published list 1: /)
    expect(fake.latestList()).toEqual({
      release: 1,
      airports: checkScenery(sceneryRoot, CITIES).map(listedAsScanned),
    })
    expect([...fake.releases].sort((a, b) => (a.tag < b.tag ? -1 : 1))).toEqual(
      TAGS.map((name) => ({ tag: name, draft: false })),
    )
    const deleted = step === 'create' ? [tag] : []
    expect(fake.drafts.map((made) => made.tag).sort()).toEqual([...TAGS, ...deleted].sort())
    expect(fake.deletedIds).toHaveLength(deleted.length)
    expect(fake.calls.filter((call) => call.endsWith('latest=true'))).toHaveLength(1)
  })

  const beforeList: () => SceneryList = () => ({ release: 1, airports: [listedBefore('KSFO', 'San Francisco')] })

  function fakeWithPublic(contents: Record<string, Buffer | string>, options: FakeOptions = {}): FakeReleases {
    const releases = [...releasesOf(beforeList()), { tag: 'KSFO-v1.1.0', draft: false, contents }]
    return fakeAfter(beforeList(), { releases, ...options })
  }

  it('adoptsAPublicReleaseWithTheSameFilesBeforeAskingForThePassword', async () => {
    writeValidScenery(['KOAK', 'KSFO'], { KSFO: '1.1.0' })
    const fake = fakeWithPublic(defaultFiles('KSFO', '1.1.0'))
    const callsAtPassword: string[] = []
    const { context, out } = contextFor(fake, {
      password: null,
      askPassword: async () => {
        callsAtPassword.push(...fake.calls)
        return PASSWORD
      },
    })
    expect(await runCommand(['publish', '--yes'], context)).toBe(0)
    const address = `${RELEASES}/download/KSFO-v1.1.0`
    expect(callsAtPassword).toEqual([
      ...STARTING_CALLS,
      'readPublishedList:list-1',
      `downloadPublic:${address}/tower.glb`,
      `downloadPublic:${address}/manifest.json`,
      `downloadPublic:${address}/card.webp`,
    ])
    expect(fake.drafts.map((draft) => draft.tag)).toEqual(['KOAK-v1.0.0', 'list-2'])
    expect(versionsOf(fake.latestList())).toEqual({ KOAK: '1.0.0', KSFO: '1.1.0' })
    expect(out[0]).toMatch(/^list 2: 1 airport\(s\) to publish, 3 file\(s\) to upload, list \d+ bytes$/)
    expect(out.slice(1)).toEqual([
      'KOAK Oakland new 1.0.0 (3 files)',
      'KSFO San Francisco 1.0.0 -> 1.1.0 (already public, 3 files checked)',
      'published list 2: 1 airport(s) published, 3 file(s) uploaded',
    ])
    expect(fake.drafts[1].notes).toBe(
      'KOAK Oakland new 1.0.0 (3 files)\nKSFO San Francisco 1.0.0 -> 1.1.0 (3 files)',
    )
  })

  it('refusesToAdoptAReleaseWithOneChangedByteOrAnExtraOrAMissingFile', async () => {
    writeValidScenery(['KSFO'], { KSFO: '1.1.0' })
    const same = defaultFiles('KSFO', '1.1.0')
    const cases: Array<[Record<string, Buffer | string>, string]> = [
      [{ ...same, 'tower.glb': flipped(glb()) }, 'tower.glb'],
      [{ ...same, 'extra.glb': glb() }, 'extra.glb'],
      [{ 'manifest.json': same['manifest.json'], 'card.webp': same['card.webp'] }, 'tower.glb'],
      [{ ...same, 'card.webp': flipped(lossyWebp()) }, 'card.webp'],
    ]
    for (const [contents, name] of cases) {
      const fake = fakeWithPublic(contents)
      const { context, error } = contextFor(fake, { password: null })
      expect(await runCommand(['publish', '--yes'], context)).toBe(1)
      expect(error.at(-1)).toBe(
        `publish: KSFO-v1.1.0 is already public with other files (${name}); raise the version`,
      )
      expect(fake.drafts).toEqual([])
    }
  })

  it('stopsOnAFailedAdoptionDownloadWithoutCallingTheFilesDifferent', async () => {
    writeValidScenery(['KSFO'], { KSFO: '1.1.0' })
    const fake = fakeWithPublic(defaultFiles('KSFO', '1.1.0'), {
      mutateDownload: (url) => {
        if (url.endsWith('KSFO-v1.1.0/tower.glb')) throw new Error('network down')
        return null
      },
    })
    const { context, error } = contextFor(fake, { password: null })
    expect(await runCommand(['publish', '--yes'], context)).toBe(1)
    const text = error.join('\n')
    expect(text).toContain('could not compare the public KSFO-v1.1.0 with scenery/')
    expect(text).toContain('network down')
    expect(text).not.toMatch(/other files|raise the version|differs/)
    expect(fake.drafts).toEqual([])
  })

  it('refusesFilesChangedAfterAStopUntilTheVersionIsRaised', async () => {
    writeValidScenery(['KSFO'])
    const fake = new FakeReleases({ stop: { tag: 'KSFO-v1.0.0', step: 'publish', killed: true } })
    expect(await runCommand(['publish', '--yes'], contextFor(fake).context)).toBe(1)
    fake.restart()
    writeFileSync(join(sceneryRoot, 'KSFO', 'tower.glb'), glb({ asset: { version: '2.0', generator: 'new' } }))
    const changed = contextFor(fake)
    expect(await runCommand(['publish', '--yes'], changed.context)).toBe(1)
    expect(changed.error.at(-1)).toBe(
      'publish: KSFO-v1.0.0 is already public with other files (tower.glb); raise the version',
    )

    writeFileSync(join(sceneryRoot, 'KSFO', 'manifest.json'), manifest('KSFO', ['tower.glb'], '1.0.1'))
    const raised = contextFor(fake)
    expect(await runCommand(['publish', '--yes'], raised.context)).toBe(0)
    expect(raised.error.join('\n')).not.toContain('is public but not in the list')
    expect(fake.releases.map((release) => release.tag)).toEqual(['KSFO-v1.0.0', 'KSFO-v1.0.1', 'list-1'])
    expect(versionsOf(fake.latestList())).toEqual({ KSFO: '1.0.1' })
  })

  it('leavesTheCureToTheNextRunWhenAnAirportCouldNotBeCheckedAfterPublishing', async () => {
    writeValidScenery(['KSFO'])
    const fake = new FakeReleases({ stop: { tag: 'KSFO-v1.0.0', step: 'download', killed: false } })
    const { context, error } = contextFor(fake)
    expect(await runCommand(['publish', '--yes'], context)).toBe(1)
    const text = error.join('\n')
    expect(text).toContain('KSFO-v1.0.0 is public, but it could not be checked')
    expect(text).not.toContain('raise the version')
  })

  it('stopsWhenAnotherRunsListAppearsAndDeletesNothing', async () => {
    writeValidScenery(['KOAK', 'KSFO'])
    const appeared: Array<[FakeRelease | string, number]> = [
      [{ tag: 'list-13', draft: false }, 13],
      [{ tag: 'list-14', draft: true }, 14],
      ['list-15', 15],
      [{ tag: 'list-3', draft: false }, 3],
    ]
    for (const [other, release] of appeared) {
      const fake = new FakeReleases({
        tags: ['list-12'],
        onPublish: (tag, github) => {
          if (tag === 'KSFO-v1.0.0') github.add(other)
        },
      })
      const { context, error } = contextFor(fake)
      expect(await runCommand(['publish', '--yes'], context)).toBe(1)
      expect(error.at(-1)).toBe(
        `publish: another publication published list ${release} meanwhile; ` +
          '2 of 2 airport(s) are public, but the list was not published; run publish again',
      )
      expect(fake.drafts.map((draft) => draft.tag)).toEqual(['KOAK-v1.0.0', 'KSFO-v1.0.0'])
      expect(fake.deletedIds).toEqual([])
    }
  })

  it('namesAgainInTheNextStepWhenOnlyANewListWasWanted', async () => {
    writeValidScenery(['KSFO'])
    const previous: SceneryList = { release: 1, airports: checkScenery(sceneryRoot, CITIES).map(listedAsScanned) }
    const fake = fakeAfter(previous, { failCreateBefore: 'upload failed' })
    const { context, error } = contextFor(fake)
    expect(await runCommand(['publish', '--yes', '--again'], context)).toBe(1)
    expect(error.at(-1)).toBe(
      'publish: upload failed; the list was not published, so users see no change; run publish --again to finish',
    )
  })
})
