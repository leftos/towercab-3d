import { beforeEach, describe, expect, it } from 'vitest'
import { checkScenery } from '../scripts/scenery/publish/checks.ts'
import { runCommand } from '../scripts/scenery/publish.ts'
import type { ListedAirport, SceneryList } from '../scripts/scenery/publish/types.ts'
import {
  LATEST_LIST,
  CITIES,
  sceneryRoot,
  listedBefore,
  listedAsScanned,
  defaultFiles,
  writeValidScenery,
  signedListBytes,
  signListAfresh,
  flipped,
  type FakeOptions,
  FakeReleases,
  releasesOf,
  fakeAfter,
  versionsOf,
  STARTING_CALLS,
  CHECK_COMMAND,
  listUrl,
  contextFor,
  usePublishRig
} from './publishSceneryRig.ts'

usePublishRig(() => [])

describe('theLatestAddress', () => {
  const AGAIN_COMMAND = 'node scripts/scenery/publish.ts publish --again'
  const WAITING_LINE = "waiting for GitHub's latest address; this can take a few minutes"

  function previous(release = 11): SceneryList {
    return { release, airports: [listedBefore('KSFO', 'San Francisco')] }
  }

  beforeEach(() => {
    writeValidScenery(['KSFO'], { KSFO: '1.1.0' })
  })

  it('waitsWhileItStillAnswersTheOlderList', async () => {
    const fake = fakeAfter(previous(), { lateReads: 1 })
    const { context, pauses } = contextFor(fake)
    expect(await runCommand(['publish', '--yes'], context)).toBe(0)
    expect(pauses).toEqual([5000])
    expect(fake.calls.slice(-3)).toEqual([
      `downloadPublic:${listUrl(12)}`,
      `downloadPublic:${LATEST_LIST}`,
      `downloadPublic:${LATEST_LIST}`,
    ])
  })

  /** What the latest address gives in place of list 12, and what the messages call it; null when it is fine. */
  function wrongAnswers(): Array<[() => Buffer, string]> {
    const failing = (reason: string) => () => {
      throw new Error(reason)
    }
    const older = signedListBytes(previous(11))
    const olderDamaged = flipped(older)
    const higherDamaged = flipped(signedListBytes(previous(13)))
    const sameNumber = signedListBytes({ release: 12, airports: [] })
    const unverified = 'a list that does not verify (signature does not match the signed bytes)'
    return [
      [() => older, 'list 11'],
      [() => olderDamaged, unverified],
      [() => higherDamaged, unverified],
      [() => sameNumber, 'another list 12'],
      [failing('answered HTTP 404'), 'nothing that can be read (answered HTTP 404)'],
      [failing('network down'), 'nothing that can be read (network down)'],
    ]
  }

  const atLatest = (answer: () => Buffer) => (url: string) => (url === LATEST_LIST ? answer() : null)

  it('waitsAndAdvisesNoNewPublicationWhilePublishSeesAnythingElse', async () => {
    for (const [answer, what] of wrongAnswers()) {
      const fake = fakeAfter(previous(), { mutateDownload: atLatest(answer) })
      const { context, error, pauses } = contextFor(fake)
      expect(await runCommand(['publish', '--yes'], context)).toBe(1)
      expect(pauses).toEqual(Array(60).fill(5000))
      expect(error.at(-1)).toBe(
        'publish: list 12 is public and correct, but the latest address still answers something else: ' +
          `${what}; check it again with: ${CHECK_COMMAND}`,
      )
    }
  })

  it('acceptsAHigherListThatVerifiesAsTheOneThatFollowed', async () => {
    const higher = signedListBytes(previous(13))
    const published = contextFor(fakeAfter(previous(), { mutateDownload: atLatest(() => higher) }))
    expect(await runCommand(['publish', '--yes'], published.context)).toBe(0)
    expect(published.pauses).toEqual([])
    expect(published.out).toContain('list 12 is public and correct; list 13 followed it, nothing to do')

    const checked = contextFor(fakeAfter(previous(12), { mutateDownload: atLatest(() => higher) }))
    expect(await runCommand(['check'], checked.context)).toBe(0)
    expect(checked.pauses).toEqual([])
    expect(checked.out[0]).toBe('list 13 followed list 12 meanwhile; this check compared with list 12, run it again')
    expect(checked.error.join('\n')).not.toContain('latest address')
  })

  it('waitsForTheFirstListOfAllWhichHasNoOlderOneToAnswer', async () => {
    const { context, pauses } = contextFor(new FakeReleases({ lateReads: 1 }))
    expect(await runCommand(['publish', '--yes'], context)).toBe(0)
    expect(pauses).toEqual([5000])
  })

  it('isReportedByCheckWithExitOneWhenItStaysWrong', async () => {
    const right = contextFor(fakeAfter(previous(12)))
    expect(await runCommand(['check'], right.context)).toBe(0)
    expect(right.pauses).toEqual([])
    expect(right.error.join('\n')).not.toContain('latest address')
    for (const [answer, what] of wrongAnswers()) {
      const { context, out, error, pauses } = contextFor(
        fakeAfter(previous(12), { mutateDownload: atLatest(answer) }),
      )
      expect(await runCommand(['check'], context)).toBe(1)
      expect(pauses).toEqual(Array(60).fill(5000))
      expect(out).toContain('KSFO San Francisco 1.0.0 -> 1.1.0 (3 files)')
      expect(error).toContain(
        `warning: list 12 is public, but the latest address still answers something else: ${what}; ` +
          `check it again with: ${CHECK_COMMAND}; if it stays wrong, make a new list with: ${AGAIN_COMMAND}`,
      )
    }
  })

  it('isRightForCheckAfterOneLateRead', async () => {
    const older = signedListBytes(previous(11))
    let reads = 0
    const fake = fakeAfter(previous(12), {
      mutateDownload: (url) => {
        if (url !== LATEST_LIST) return null
        reads += 1
        return reads === 1 ? older : null
      },
    })
    const { context, pauses } = contextFor(fake)
    expect(await runCommand(['check'], context)).toBe(0)
    expect(pauses).toEqual([5000])
  })

  it('printsTheWaitingLineOnceAndOnlyWhenTheFirstAnswerIsWrong', async () => {
    const older = signListAfresh(previous(11))
    const wrong = contextFor(fakeAfter(previous(), { mutateDownload: atLatest(() => older) }))
    expect(await runCommand(['check'], wrong.context)).toBe(1)
    expect(wrong.out.filter((line) => line === WAITING_LINE)).toEqual([WAITING_LINE])

    const late = contextFor(fakeAfter(previous(), { lateReads: 2 }))
    expect(await runCommand(['publish', '--yes'], late.context)).toBe(0)
    expect(late.out.filter((line) => line === WAITING_LINE)).toEqual([WAITING_LINE])
    expect(late.pauses).toEqual([5000, 5000])

    const right = contextFor(fakeAfter(previous(12)))
    expect(await runCommand(['check'], right.context)).toBe(0)
    expect(right.out).not.toContain(WAITING_LINE)
  })

  it('isReportedByCheckAlsoWhenNothingChanged', async () => {
    const list: SceneryList = { release: 12, airports: checkScenery(sceneryRoot, CITIES).map(listedAsScanned) }
    const older = { ...list, release: 11 }
    const fake = new FakeReleases({
      releases: [...releasesOf(list), { tag: 'list-11', draft: false }],
      publishedLists: { 'list-11': signedListBytes(older), 'list-12': signedListBytes(list) },
      latest: 'list-11',
    })
    const { context, out, error } = contextFor(fake)
    expect(await runCommand(['check'], context)).toBe(1)
    expect(out).toEqual([WAITING_LINE, 'nothing to publish'])
    expect(error.at(-1)).toContain('still answers something else: list 11')
  })
})

describe('previousListFallback', () => {
  const REFUSED_CALLS = [...STARTING_CALLS, 'readPublishedList:list-5']

  /** The lists 4 and 5 of three airports, KOAK raised since both, with `lists` served in their place. */
  function fakeWithLists(lists: Record<string, Buffer>, options: FakeOptions = {}): FakeReleases {
    const tags = ['KDEN-v1.0.0', 'KOAK-v1.0.0', 'KSFO-v1.0.0', 'list-4', 'list-5']
    return new FakeReleases({
      releases: tags.map((tag) => ({ tag, draft: false })),
      publishedLists: lists,
      ...options,
    })
  }

  function listOf(release: number, more: ListedAirport[] = []): SceneryList {
    const unchanged = checkScenery(sceneryRoot, CITIES)
      .filter((airport) => airport.code !== 'KOAK')
      .map(listedAsScanned)
    return { release, airports: [...unchanged, listedBefore('KOAK', 'Oakland'), ...more] }
  }

  beforeEach(() => {
    writeValidScenery(['KDEN', 'KOAK', 'KSFO'], { KOAK: '1.1.0' })
  })

  it('usesTheNewestListWhenItVerifies', async () => {
    const renamed = listOf(4)
    renamed.airports[0].name = 'Old Denver'
    const fake = fakeWithLists({ 'list-4': signedListBytes(renamed), 'list-5': signedListBytes(listOf(5)) })
    const { context, out } = contextFor(fake)
    const code = await runCommand(['check', '--again'], context)
    expect(code).toBe(0)
    expect(out.slice(1)).toEqual(['KOAK Oakland 1.0.0 -> 1.1.0 (3 files)'])
    expect(fake.calls).toEqual([...REFUSED_CALLS, 'readPublishedList:list-5', `downloadPublic:${LATEST_LIST}`])
  })

  it('refusesAnUnverifiedNewestListWithoutAgainAndNamesTheCure', async () => {
    const good = signedListBytes(listOf(4))
    const cases: Array<[Record<string, Buffer>, string]> = [
      [{ 'list-4': good, 'list-5': flipped(signedListBytes(listOf(5))) }, 'signature does not match the signed bytes'],
      [{ 'list-4': good }, 'no asset scenery-1.txt'],
      [{ 'list-4': good, 'list-5': good }, 'the list in list-5 says it is list 4'],
    ]
    for (const [lists, reason] of cases) {
      const fake = fakeWithLists(lists)
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      const text = error.join('\n')
      expect(text).toContain('list-5: its list does not verify')
      expect(text).toContain(reason)
      expect(text).toMatch(/publish again with: node scripts\/scenery\/publish\.ts publish --again$/)
      expect(fake.calls).toEqual(REFUSED_CALLS)
    }
  })

  it('fallsBackToTheOlderListWithAgainAndUploadsOnlyTheRaisedAirport', async () => {
    const good = signedListBytes(listOf(4))
    const damaged: Array<[Record<string, Buffer>, string]> = [
      [{ 'list-4': good, 'list-5': flipped(signedListBytes(listOf(5))) }, 'signature does not match'],
      [{ 'list-4': good }, 'release list-5 has no asset scenery-1.txt'],
      [{ 'list-4': good, 'list-5': good }, 'the list in list-5 says it is list 4'],
    ]
    for (const [lists, reason] of damaged) {
      const fake = fakeWithLists(lists)
      const { context, out } = contextFor(fake)
      const code = await runCommand(['publish', '--yes', '--again'], context)
      expect(code).toBe(0)
      expect(out[0]).toContain(`list-5: its list does not verify, using list-4: ${reason}`)
      expect(fake.drafts.map((draft) => draft.tag)).toEqual(['KOAK-v1.1.0', 'list-6'])
      expect(fake.latestList().release).toBe(6)
      expect(versionsOf(fake.latestList())).toEqual({ KDEN: '1.0.0', KOAK: '1.1.0', KSFO: '1.0.0' })
    }
  })

  it('adoptsAPublicAirportWhileFallingBackToTheOlderListWithAgain', async () => {
    const tags = ['KDEN-v1.0.0', 'KOAK-v1.0.0', 'KSFO-v1.0.0', 'list-4', 'list-5']
    const fake = fakeWithLists(
      { 'list-4': signedListBytes(listOf(4)), 'list-5': flipped(signedListBytes(listOf(5))) },
      {
        releases: [
          ...tags.map((tag) => ({ tag, draft: false })),
          { tag: 'KOAK-v1.1.0', draft: false, contents: defaultFiles('KOAK', '1.1.0') },
        ],
      },
    )
    const { context, out } = contextFor(fake)
    expect(await runCommand(['publish', '--yes', '--again'], context)).toBe(0)
    expect(out[0]).toContain('list-5: its list does not verify, using list-4')
    expect(out).toContain('KOAK Oakland 1.0.0 -> 1.1.0 (already public, 3 files checked)')
    expect(fake.drafts.map((draft) => draft.tag)).toEqual(['list-6'])
    expect(versionsOf(fake.latestList())).toEqual({ KDEN: '1.0.0', KOAK: '1.1.0', KSFO: '1.0.0' })
  })

  it('goesBackMoreThanOneListWithAgain', async () => {
    const tags = ['KDEN-v1.0.0', 'KOAK-v1.0.0', 'KSFO-v1.0.0', 'list-3', 'list-4', 'list-5']
    const fake = new FakeReleases({
      releases: tags.map((tag) => ({ tag, draft: false })),
      publishedLists: {
        'list-3': signedListBytes(listOf(3)),
        'list-4': flipped(signedListBytes(listOf(4))),
        'list-5': flipped(signedListBytes(listOf(5))),
      },
    })
    const { context, out } = contextFor(fake)
    const code = await runCommand(['publish', '--yes', '--again'], context)
    expect(code).toBe(0)
    const printed = out.join('\n')
    expect(printed).toContain('list-5: its list does not verify, using list-4')
    expect(printed).toContain('list-4: its list does not verify, using list-3')
    expect(fake.latestList().release).toBe(6)
    expect(versionsOf(fake.latestList())).toEqual({ KDEN: '1.0.0', KOAK: '1.1.0', KSFO: '1.0.0' })
  })

  it('treatsEveryAirportAsNewWhenNoListVerifiesWithAgain', async () => {
    const lists = {
      'list-4': flipped(signedListBytes(listOf(4))),
      'list-5': flipped(signedListBytes(listOf(5))),
    }
    const refused = fakeWithLists(lists)
    const first = contextFor(refused)
    expect(await runCommand(['publish', '--yes', '--again'], first.context)).toBe(1)
    expect(first.out.join('\n')).toContain('list-4: its list does not verify, using none')
    expect(first.error.at(-1)).toBe(
      'publish: KDEN-v1.0.0 is already public with other files (card.webp, manifest.json, tower.glb); raise the version\n' +
        'KSFO-v1.0.0 is already public with other files (card.webp, manifest.json, tower.glb); raise the version',
    )
    expect(refused.drafts).toEqual([])

    writeValidScenery(['KDEN', 'KOAK', 'KSFO'], { KDEN: '1.1.0', KOAK: '1.1.0', KSFO: '1.1.0' })
    const raised = fakeWithLists(lists)
    const second = contextFor(raised)
    expect(await runCommand(['publish', '--yes', '--again'], second.context)).toBe(0)
    expect(second.out).toContain('KDEN Denver new 1.1.0 (3 files)')
    expect(raised.drafts.map((draft) => draft.tag)).toEqual(['KDEN-v1.1.0', 'KOAK-v1.1.0', 'KSFO-v1.1.0', 'list-6'])
  })

  it('checksVanishedAirportsAgainstTheOlderVerifyingListWithAgain', async () => {
    const fake = fakeWithLists({
      'list-4': signedListBytes(listOf(4, [listedBefore('KLAX', 'Los Angeles')])),
      'list-5': flipped(signedListBytes(listOf(5))),
    })
    const { context, out, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes', '--again'], context)
    expect(code).toBe(1)
    expect(out.join('\n')).toContain('list-5: its list does not verify, using list-4')
    expect(error.join('\n')).toContain('KLAX (Los Angeles)')
    expect(fake.drafts).toEqual([])
  })

  it('stopsOnAReadErrorWithOrWithoutAgainWithNoFallbackNoCureAndNoWrite', async () => {
    const lists = { 'list-4': signedListBytes(listOf(4, [listedBefore('KLAX', 'Los Angeles')])) }
    for (const flags of [[], ['--again']]) {
      const fake = fakeWithLists(lists, { listReadErrors: { 'list-5': 'network down' } })
      const { context, error } = contextFor(fake)
      const code = await runCommand(['publish', '--yes', ...flags], context)
      expect(code).toBe(1)
      expect(error.at(-1)).toBe('publish: could not read the list of list-5: network down')
      expect(fake.calls).toEqual(REFUSED_CALLS)
    }
  })
})
