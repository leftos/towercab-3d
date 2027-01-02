import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { checkScenery } from '../scripts/scenery/publish/checks.ts'
import { nextListNumber, parseListJson, planPublication, serializeList } from '../scripts/scenery/publish/list.ts'
import type { ListedWater, ReleaseEntry, SceneryList } from '../scripts/scenery/publish/types.ts'
import { nextWaterNumber, readWaterFolder, waterNumber } from '../scripts/scenery/publish/water.ts'
import { runCommand } from '../scripts/scenery/publish.ts'
import {
  CITIES,
  FakeReleases,
  LATEST_LIST,
  LOOK_AGAIN_CALLS,
  NOT_PUBLISHED,
  RELEASES,
  STARTING_CALLS,
  airportCalls,
  contextFor,
  deleteCommand,
  fakeAfter,
  listUrl,
  listedAsScanned,
  listedBefore,
  makeTemp,
  releaseEntry,
  releasesOf,
  sceneryRoot,
  sha256,
  signedListBytes,
  flipped,
  usePublishRig,
  writeValidScenery,
  type FakeOptions,
} from './publishSceneryRig.ts'

usePublishRig(() => [])

const NOT_PUBLISHED_WATER = NOT_PUBLISHED.replace('again to finish', 'again with --water to finish')

function waterFile(code: string, text = 'lake'): Buffer {
  return gzipSync(JSON.stringify({ v: 1, icao: code, source: 'planet-261123', polygons: [text] }))
}

function indexOf(files: Record<string, Buffer>): string {
  const airports = Object.entries(files).map(([icao, data]) => ({ icao, size: data.length, sha256: sha256(data) }))
  return JSON.stringify({ v: 1, airports })
}

/** A folder as build-water.py writes it, with the codes in the order given. */
function writeWater(files: Record<string, Buffer>, index = indexOf(files)): string {
  const folder = makeTemp('tc3d-pub-water-')
  for (const [code, data] of Object.entries(files)) writeFileSync(join(folder, `water-${code}.json.gz`), data)
  writeFileSync(join(folder, 'index.json'), index)
  return folder
}

function twoAirports(text = 'lake'): Record<string, Buffer> {
  return { KSFO: waterFile('KSFO', text), KDEN: waterFile('KDEN', `${text} of Denver`) }
}

/** The archive of `twoAirports` and the section that names it as a release. */
function archiveOf(files: Record<string, Buffer>, release: number): { archive: Buffer; section: ListedWater } {
  const archive = Buffer.concat([files.KDEN, files.KSFO])
  const airports = [
    { code: 'KDEN', offset: 0, size: files.KDEN.length, sha256: sha256(files.KDEN) },
    { code: 'KSFO', offset: files.KDEN.length, size: files.KSFO.length, sha256: sha256(files.KSFO) },
  ]
  return { archive, section: { release, format: 1, size: archive.length, sha256: sha256(archive), airports } }
}

function waterUrl(release: number): string {
  return `${RELEASES}/download/water-${release}/water.bin`
}

/** List 4 over the scenery folder as it is, with the water given. */
function listWith(water?: ListedWater): SceneryList {
  return { release: 4, airports: checkScenery(sceneryRoot, CITIES).map(listedAsScanned), ...(water && { water }) }
}

/** GitHub after list 4, whose water is release 2 with the files of `twoAirports`, and more water releases by number. */
function fakeWithWater(more: Record<number, Buffer> = {}, options: FakeOptions = {}): FakeReleases {
  const { archive, section } = archiveOf(twoAirports(), 2)
  const list = listWith(section)
  const water = Object.entries({ 2: archive, ...more }).map(([release, data]) => ({
    tag: `water-${release}`,
    draft: false,
    contents: { 'water.bin': data },
  }))
  return fakeAfter(list, { releases: [...releasesOf(list), ...water], ...options })
}

function writingCalls(fake: FakeReleases): string[] {
  return fake.calls.filter((call) => /^(createDraft|publish|deleteDraft)/.test(call))
}

function publishedText(fake: FakeReleases): string {
  const bytes = fake.publicFile(LATEST_LIST)!.toString('utf8')
  return bytes.slice(bytes.indexOf('{'))
}

/** The water section as the list's text holds it: the end of the list, from its key on. */
function sectionText(text: string): string {
  expect(text).toContain('\n  "water": {')
  return text.slice(text.indexOf('\n  "water": {'))
}

describe('the water of the list', () => {
  const AIRPORTS = [listedBefore('KSFO', 'San Francisco')]

  it('is written after the airports and read back the same', () => {
    const { section } = archiveOf(twoAirports(), 3)
    const list: SceneryList = { release: 7, airports: AIRPORTS, water: section }
    const bytes = serializeList({ ...list, water: { ...section, airports: [...section.airports].reverse() } })
    expect(parseListJson(bytes)).toEqual(list)
    expect(Object.keys(JSON.parse(bytes.toString('utf8')))).toEqual(['release', 'airports', 'water'])
    expect(bytes).toEqual(serializeList(list))
  })

  it('leaves a list without it as it was', () => {
    const bytes = serializeList({ release: 7, airports: AIRPORTS })
    expect(bytes.toString('utf8')).toBe(`${JSON.stringify({ release: 7, airports: AIRPORTS }, null, 2)}\n`)
    expect(parseListJson(bytes)).not.toHaveProperty('water')
  })

  it('is refused with its place when it is malformed', () => {
    const { section } = archiveOf(twoAirports(), 3)
    const [first, second] = section.airports
    const cases: Array<[unknown, RegExp]> = [
      [null, /^water is not an object/],
      [{ ...section, release: '3' }, /^water has no release/],
      [{ ...section, format: undefined }, /^water has no release/],
      [{ ...section, size: null }, /^water has no release/],
      [{ ...section, sha256: 1 }, /^water has no release/],
      [{ ...section, airports: {} }, /^water has no release/],
      [{ ...section, airports: [first, 'KSFO'] }, /^water\.airports\[1\] is not an object/],
      ...['code', 'offset', 'size', 'sha256'].map((key): [unknown, RegExp] => [
        { ...section, airports: [first, { ...second, [key]: undefined }] },
        /^water\.airports\[1\] has no code/,
      ]),
    ]
    for (const [water, message] of cases) {
      const text = JSON.stringify({ release: 7, airports: AIRPORTS, water })
      expect(() => parseListJson(Buffer.from(text))).toThrow(message)
    }
  })

  it('takes its number above every release, tag and the list before, apart from the numbers of the lists', () => {
    const releases: ReleaseEntry[] = [releaseEntry(1, 'water-3', false), releaseEntry(2, 'list-20', false)]
    const { section } = archiveOf(twoAirports(), 9)
    expect(nextWaterNumber({ releases: [], tags: [] }, undefined)).toBe(1)
    expect(nextWaterNumber({ releases, tags: ['water-2'] }, undefined)).toBe(4)
    expect(nextWaterNumber({ releases, tags: ['water-6', 'water-07', 'water-x'] }, undefined)).toBe(7)
    expect(nextWaterNumber({ releases, tags: ['water-6'] }, section)).toBe(10)
    expect(waterNumber('list-3')).toBeNull()
    expect(nextListNumber({ releases, tags: ['water-30'] }, null)).toBe(21)
  })

  it('makes no warning of a higher airport version', () => {
    writeValidScenery(['KSFO'])
    const state = { releases: [releaseEntry(1, 'water-30', false)], tags: ['water-30'], files: new Map() }
    expect(planPublication(null, checkScenery(sceneryRoot, CITIES), state, false, null).warnings).toEqual([
      'warning: water-30 is public but not in the list; the list names no water',
    ])
  })

  it('joins the files of the folder by code, each at its offset', () => {
    const files = twoAirports()
    const { archive, section } = archiveOf(files, 1)
    const cut = readWaterFolder(writeWater(files))
    expect(cut.archive.equals(archive)).toBe(true)
    expect({ release: 1, ...cut.section }).toEqual(section)
    expect(cut.source).toBe('planet-261123')
  })
})

describe('publishing the water', () => {
  it('goes public after the airports and before the first list, which names it', async () => {
    writeValidScenery(['KSFO'])
    const files = twoAirports()
    const { archive, section } = archiveOf(files, 1)
    const fake = new FakeReleases()
    const { context, out } = contextFor(fake)
    expect(await runCommand(['publish', '--water', writeWater(files), '--yes'], context)).toBe(0)
    expect(fake.calls).toEqual([
      ...STARTING_CALLS,
      ...airportCalls('KSFO-v1.0.0', 1),
      'createDraft:water-1',
      'publish:2:latest=false',
      `downloadPublic:${waterUrl(1)}`,
      ...LOOK_AGAIN_CALLS,
      'createDraft:list-1',
      'publish:3:latest=true',
      `downloadPublic:${listUrl(1)}`,
      `downloadPublic:${LATEST_LIST}`,
    ])
    expect(fake.drafts[1]).toEqual({
      tag: 'water-1',
      title: 'Lakes and rivers 1',
      notes: 'Lake and river shapes for 2 airports, from OpenStreetMap (planet-261123), ODbL 1.0.',
      files: ['water.bin'],
    })
    expect(fake.drafts[2].notes).toBe('KSFO San Francisco new 1.0.0 (3 files)\nLakes and rivers: 2 airports')
    expect(fake.publicFile(waterUrl(1))!.equals(archive)).toBe(true)
    expect(fake.latestList().water).toEqual(section)
    expect(out[0]).toMatch(/^list 1: 1 airport\(s\) to publish, 4 file\(s\) to upload, /)
    expect(out.slice(1)).toEqual([
      'KSFO San Francisco new 1.0.0 (3 files)',
      `water 1: 2 airports, ${archive.length} bytes`,
      'published list 1: 1 airport(s) published, 4 file(s) uploaded',
    ])
  })

  it('is added to a list that had none', async () => {
    writeValidScenery(['KSFO'])
    const fake = fakeAfter(listWith())
    expect(await runCommand(['publish', '--yes', '--water', writeWater(twoAirports())], contextFor(fake).context)).toBe(0)
    expect(fake.drafts.map((draft) => [draft.tag, draft.notes])).toEqual([
      ['water-1', expect.stringContaining('2 airports')],
      ['list-5', 'Lakes and rivers: 2 airports'],
    ])
    expect(fake.latestList()).toEqual({ ...listWith(archiveOf(twoAirports(), 1).section), release: 5 })
  })

  it('is nothing to publish when the list already names the same archive', async () => {
    writeValidScenery(['KSFO'])
    const fake = fakeWithWater()
    const { context, out } = contextFor(fake)
    expect(await runCommand(['publish', '--yes', '--water', writeWater(twoAirports())], context)).toBe(0)
    expect(out).toEqual(['nothing to publish'])
    expect(writingCalls(fake)).toEqual([])
  })

  it('is told unchanged and kept when only an airport changed', async () => {
    writeValidScenery(['KSFO'])
    const fake = fakeWithWater()
    const before = publishedText(fake)
    writeValidScenery(['KOAK'])
    const { context, out } = contextFor(fake)
    expect(await runCommand(['publish', '--yes', '--water', writeWater(twoAirports())], context)).toBe(0)
    expect(out.slice(1, 3)).toEqual(['KOAK Oakland new 1.0.0 (3 files)', 'water: unchanged'])
    expect(fake.drafts.map((draft) => draft.tag)).toEqual(['KOAK-v1.0.0', 'list-5'])
    expect(fake.drafts[1].notes).toBe('KOAK Oakland new 1.0.0 (3 files)')
    expect(sectionText(publishedText(fake))).toBe(sectionText(before))
  })

  it('gets the next number when it changed', async () => {
    writeValidScenery(['KSFO'])
    const files = twoAirports('another lake')
    const fake = fakeWithWater()
    expect(await runCommand(['publish', '--yes', '--water', writeWater(files)], contextFor(fake).context)).toBe(0)
    expect(fake.drafts.map((draft) => draft.tag)).toEqual(['water-3', 'list-5'])
    expect(fake.latestList().water).toEqual(archiveOf(files, 3).section)
  })

  it.each([['an airport changed', ['publish', '--yes']], ['only a new list was asked for', ['publish', '--yes', '--again']]])(
    'stays in the list byte for byte without --water when %s',
    async (_, argv) => {
      writeValidScenery(['KSFO'])
      const fake = fakeWithWater()
      const before = publishedText(fake)
      if (!argv.includes('--again')) writeValidScenery(['KOAK'])
      const { context, out } = contextFor(fake)
      expect(await runCommand(argv, context)).toBe(0)
      expect(fake.latestList().release).toBe(5)
      expect(sectionText(publishedText(fake))).toBe(sectionText(before))
      expect(fake.drafts.map((draft) => draft.tag)).not.toContain('water-3')
      expect(out.join('\n')).not.toMatch(/water/)
    },
  )

  it('writes nothing when it is only checked', async () => {
    writeValidScenery(['KSFO'])
    const fake = fakeWithWater()
    const files = twoAirports('another lake')
    const { context, out } = contextFor(fake)
    expect(await runCommand(['check', '--water', writeWater(files)], context)).toBe(0)
    expect(out.at(-1)).toBe(`water 3: 2 airports, ${archiveOf(files, 3).archive.length} bytes`)
    expect(writingCalls(fake)).toEqual([])
  })
})

describe('water that a stopped run left public', () => {
  const STOPS = ['water-1', 'list-1'].flatMap((tag) =>
    (['create', 'publish', 'download'] as const).flatMap((step) => [false, true].map((killed) => ({ tag, step, killed }))),
  )

  it.each(STOPS)('is uploaded once in all after $step of $tag, killed: $killed', async ({ tag, step, killed }) => {
    writeValidScenery(['KSFO'])
    const argv = ['publish', '--yes', '--water', writeWater(twoAirports())]
    const fake = new FakeReleases({ stop: { tag, step, killed } })
    const first = contextFor(fake)
    expect(await runCommand(argv, first.context)).toBe(1)
    fake.restart()
    const isPublic = (name: string) => fake.releases.some((release) => release.tag === name && !release.draft)
    const listIsPublic = isPublic('list-1')
    if (!killed && !listIsPublic) {
      const releases = isPublic('water-1') ? 'airport(s) and water-1' : 'airport(s)'
      expect(first.error.at(-1)).toContain(`; 1 of 1 ${releases} are public, but ${NOT_PUBLISHED_WATER}`)
    }
    const draft = (await fake.listReleases()).find((release) => release.draft)
    if (draft) {
      const refused = contextFor(fake)
      expect(await runCommand(argv, refused.context)).toBe(1)
      expect(refused.error.at(-1)).toContain(deleteCommand(draft.id))
      await fake.deleteDraft(draft.id)
    }

    const adopted = isPublic('water-1')
    const second = contextFor(fake)
    expect(await runCommand(argv, second.context)).toBe(0)
    if (!listIsPublic) expect(second.out.some((line) => /^water 1: .*, already public$/.test(line))).toBe(adopted)
    expect(fake.latestList().water).toEqual(archiveOf(twoAirports(), 1).section)
    const uploads = fake.drafts.filter((made) => made.tag === 'water-1')
    expect(uploads).toHaveLength(tag === 'water-1' && step === 'create' ? 2 : 1)
    expect(fake.releases.map((release) => release.tag).sort()).toEqual(['KSFO-v1.0.0', 'list-1', 'water-1'])
  })

  it('is adopted from the highest number with that size, and its list follows', async () => {
    writeValidScenery(['KSFO'])
    const files = twoAirports('another lake')
    const { archive, section } = archiveOf(files, 5)
    const fake = fakeWithWater({ 4: archive, 5: archive, 6: Buffer.from('of another size') })
    const { context, out } = contextFor(fake)
    expect(await runCommand(['publish', '--yes', '--water', writeWater(files)], context)).toBe(0)
    expect(out[0]).toMatch(/^list 5: 0 airport\(s\) to publish, 0 file\(s\) to upload, /)
    expect(out[1]).toBe(`water 5: 2 airports, ${archive.length} bytes, already public`)
    expect(fake.calls.filter((call) => call.includes('/water-'))).toEqual([`downloadPublic:${waterUrl(5)}`])
    expect(fake.drafts.map((draft) => draft.tag)).toEqual(['list-5'])
    expect(fake.latestList().water).toEqual(section)
  })

  it('is left alone when only its size is the same', async () => {
    writeValidScenery(['KSFO'])
    const files = twoAirports('another lake')
    const other = Buffer.alloc(archiveOf(files, 3).archive.length, 1)
    const fake = fakeWithWater({ 3: other })
    expect(await runCommand(['publish', '--yes', '--water', writeWater(files)], contextFor(fake).context)).toBe(0)
    expect(fake.drafts.map((draft) => draft.tag)).toEqual(['water-4', 'list-5'])
  })

  it('stops the run when it cannot be compared', async () => {
    writeValidScenery(['KSFO'])
    const files = twoAirports('another lake')
    const mutateDownload = (url: string) => {
      if (url === waterUrl(3)) throw new Error('no connection')
      return null
    }
    const fake = fakeWithWater({ 3: archiveOf(files, 3).archive }, { mutateDownload })
    const { context, error } = contextFor(fake)
    expect(await runCommand(['publish', '--yes', '--water', writeWater(files)], context)).toBe(1)
    expect(error.at(-1)).toMatch(/could not compare the public water-3 .*no connection; nothing was published, try again$/)
    expect(writingCalls(fake)).toEqual([])
  })

  it('makes the next number when what was published does not match', async () => {
    writeValidScenery(['KSFO'])
    const argv = ['publish', '--yes', '--water', writeWater(twoAirports('another lake'))]
    const mutateDownload = (url: string) => (url === waterUrl(3) ? Buffer.from('broken') : null)
    const fake = fakeWithWater({}, { mutateDownload })
    const first = contextFor(fake)
    expect(await runCommand(argv, first.context)).toBe(1)
    expect(first.error.at(-1)).toBe(
      `publish: water-3 is public, but what was published does not match: ${waterUrl(3)} differs; ` +
        'run publish again with --water, which makes the next number; water-3 is public, but ' +
        'the list was not published, so users see no change',
    )
    expect(fake.latestList().release).toBe(4)
    expect(await runCommand(argv, contextFor(fake).context)).toBe(0)
    expect(fake.latestList().water?.release).toBe(4)
  })
})

describe('water that another list would lose', () => {
  const NEW_LIST = 'publish again with: node scripts/scenery/publish.ts publish --again'

  it.each([
    ['names --water when the list had new water', true, `${NEW_LIST} --water <folder>`],
    ['does not name --water when the list had none', false, NEW_LIST],
  ])('the cure of a list that does not match %s', async (_, withWater, cure) => {
    writeValidScenery(['KSFO'])
    const mutateDownload = (url: string) => (url === listUrl(1) ? Buffer.from('broken') : null)
    const { context, error } = contextFor(new FakeReleases({ mutateDownload }))
    const water = withWater ? ['--water', writeWater(twoAirports())] : []
    expect(await runCommand(['publish', '--yes', ...water], context)).toBe(1)
    expect(error.at(-1)!.endsWith(`; ${cure}`)).toBe(true)
  })

  it('is named by the advice for a newest list that does not verify', async () => {
    writeValidScenery(['KSFO'])
    const list = listWith()
    const fake = fakeAfter(list, { publishedLists: { 'list-4': flipped(signedListBytes(list)) } })
    const { context, error } = contextFor(fake)
    expect(await runCommand(['publish', '--yes'], context)).toBe(1)
    expect(error.at(-1)).toContain('; add --water <folder> if that list carried new water; ')
  })

  it('is warned of when its public release is newer than the one the list names', async () => {
    writeValidScenery(['KSFO'])
    const warned = async (fake: FakeReleases) => {
      const { context, error } = contextFor(fake)
      expect(await runCommand(['publish', '--yes', '--again'], context)).toBe(0)
      return error.filter((line) => line.includes('water'))
    }
    const newer = Buffer.from('newer')
    expect(await warned(fakeWithWater({ 1: newer }))).toEqual([])
    expect(await warned(fakeWithWater({ 5: newer, 3: newer }))).toEqual([
      'warning: water-5 is public but not in the list; the list names water-2',
    ])
  })
})

describe('listed water whose release is gone', () => {
  const gone = () => {
    const list = listWith(archiveOf(twoAirports(), 2).section)
    return fakeAfter(list, { releases: releasesOf(list) })
  }

  it('gets the next number when the same archive is given', async () => {
    writeValidScenery(['KSFO'])
    const fake = gone()
    expect(await runCommand(['publish', '--yes', '--water', writeWater(twoAirports())], contextFor(fake).context)).toBe(0)
    expect(fake.drafts.map((draft) => draft.tag)).toEqual(['water-3', 'list-5'])
    expect(fake.latestList().water).toEqual(archiveOf(twoAirports(), 3).section)
  })

  it.each([[[]], [['--again']]])('refuses a publication without --water, flags %j', async (flags) => {
    writeValidScenery(['KSFO'])
    const fake = gone()
    const { context, error } = contextFor(fake)
    expect(await runCommand(['publish', '--yes', ...flags], context)).toBe(1)
    expect(error.at(-1)).toMatch(/water-2 is not published; .*--water/)
    expect(writingCalls(fake)).toEqual([])
  })
})

describe('water that lacks airports of the list before', () => {
  it('is told before the question, and published', async () => {
    writeValidScenery(['KSFO'])
    const fake = fakeWithWater()
    const folder = writeWater({ KSFO: waterFile('KSFO', 'another lake') })
    const warnings: string[] = []
    const { context, error } = contextFor(fake, { onConfirm: () => warnings.push(...error) })
    expect(await runCommand(['publish', '--water', folder], context)).toBe(0)
    expect(warnings).toContain('warning: the water files lack 1 airport(s) that water-2 has: KDEN')
    expect(fake.latestList().water?.airports.map((airport) => airport.code)).toEqual(['KSFO'])
  })

  it('names the first ten of many', () => {
    const { section, archive } = archiveOf(twoAirports(), 3)
    const codes = Array.from({ length: 12 }, (_, at) => `K${String(at).padStart(3, '0')}`)
    const airports = [...codes].reverse().map((code) => ({ code, offset: 0, size: 1, sha256: 'x' }))
    const previous: SceneryList = { release: 4, airports: [], water: { ...section, release: 2, airports } }
    const water = { section, archive, source: 'planet', adopted: false }
    const plan = planPublication(previous, [], { releases: [], tags: [], files: new Map() }, false, water)
    expect(plan.warnings).toEqual([
      `warning: the water files lack 12 airport(s) that water-2 has: ${codes.slice(0, 10).join(', ')} and 2 more`,
    ])
  })
})

describe('water that is refused', () => {
  const files = twoAirports()
  const entry = (icao: string) => ({ icao, size: 1, sha256: 'x' })
  const REFUSALS: Array<{ what: string; change: (folder: string) => void; names: RegExp }> = [
    { what: 'no index', change: (folder) => rmSync(join(folder, 'index.json')), names: /index\.json: .*ENOENT/ },
    {
      what: 'an index that does not parse',
      change: (folder) => writeFileSync(join(folder, 'index.json'), '{'),
      names: /could not read .*index\.json/,
    },
    {
      what: 'an index without airports',
      change: (folder) => writeFileSync(join(folder, 'index.json'), '{"v": 1}'),
      names: /index\.json has no v and airports/,
    },
    {
      what: 'an empty index',
      change: (folder) => writeFileSync(join(folder, 'index.json'), indexOf({})),
      names: /index\.json names no airports/,
    },
    {
      what: 'an entry without a size',
      change: (folder) => writeFileSync(join(folder, 'index.json'), '{"v": 1, "airports": [{"icao": "KSFO"}]}'),
      names: /index\.json: airports\[0\] has no icao, size and sha256/,
    },
    ...['CON', 'ksfo', '../KS', 'KSFOX'].map((code) => ({
      what: `the code ${code}`,
      change: (folder: string) =>
        writeFileSync(join(folder, 'index.json'), JSON.stringify({ v: 1, airports: [entry(code)] })),
      names: /index\.json: airports\[0\]: ".*" is not an airport code/,
    })),
    {
      what: 'a missing file',
      change: (folder) => rmSync(join(folder, 'water-KSFO.json.gz')),
      names: /could not read .*water-KSFO\.json\.gz/,
    },
    {
      what: 'a file of another size',
      change: (folder) => writeFileSync(join(folder, 'water-KSFO.json.gz'), 'short'),
      names: /water-KSFO\.json\.gz has 5 bytes, but index\.json says \d+/,
    },
    {
      what: 'a file of the same size with other bytes',
      change: (folder) => writeFileSync(join(folder, 'water-KSFO.json.gz'), Buffer.alloc(files.KSFO.length)),
      names: /water-KSFO\.json\.gz does not have the SHA-256/,
    },
    {
      what: 'a file the index does not name',
      change: (folder) => writeFileSync(join(folder, 'water-KOAK.json.gz'), files.KSFO),
      names: /water-KOAK\.json\.gz is not in index\.json/,
    },
  ]

  it.each(REFUSALS)('stops before any writing call: $what', async ({ change, names }) => {
    writeValidScenery(['KSFO'])
    const folder = writeWater(files)
    change(folder)
    const fake = new FakeReleases()
    const { context, error } = contextFor(fake)
    expect(await runCommand(['publish', '--yes', '--water', folder], context)).toBe(1)
    expect(error.at(-1)).toMatch(names)
    expect(writingCalls(fake)).toEqual([])
  })

  it('ignores other files beside the water', () => {
    const folder = writeWater(files)
    writeFileSync(join(folder, 'notes.txt'), 'a note')
    mkdirSync(join(folder, 'old'))
    expect(readWaterFolder(folder).section.airports).toHaveLength(2)
  })

  it('needs its folder, and no command but check and publish takes it', async () => {
    for (const argv of [
      ['publish', '--water'],
      ['check', '--water', '--again'],
      ['publish', '--water', '--yes'],
      ['publish', '--water', 'one', '--water', 'two'],
      ['public-key', '--water', 'one'],
    ]) {
      const fake = new FakeReleases()
      const { context, error } = contextFor(fake)
      expect(await runCommand(argv, context)).toBe(1)
      expect(error).toEqual([expect.stringMatching(/^usage: .*\[--water <folder>\]/)])
      expect(fake.calls).toEqual([])
    }
  })
})
