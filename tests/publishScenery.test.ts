import { lstatSync, mkdirSync, readFileSync, rmSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { NODE_SCENERY_FILES, checkScenery, isAirportCode, loadCities } from '../scripts/scenery/publish/checks.ts'
import {
  airportLines,
  airportTag,
  listNumber,
  listTag,
  nextListNumber,
  parseListJson,
  planPublication,
  serializeList,
  type PublicationPlan
} from '../scripts/scenery/publish/list.ts'
import { runCommand } from '../scripts/scenery/publish.ts'
import type { ScannedAirport, SceneryFile, SceneryList } from '../scripts/scenery/publish/types.ts'
import { compareSceneryVersions, parseSceneryVersion } from '../scripts/scenery/publish/version.ts'
import {
  CITIES,
  sceneryRoot,
  sha256,
  file,
  scanned,
  listed,
  listedAsScanned,
  lossyWebp,
  losslessWebp,
  extendedWebp,
  cutWebp,
  glbFromText,
  glb,
  manifest,
  defaultFiles,
  writeFolder,
  writeValidScenery,
  releaseEntry,
  releasesOf,
  fakeAfter,
  versionsOf,
  STARTING_CALLS,
  contextFor,
  checkError,
  usePublishRig
} from './publishSceneryRig.ts'

usePublishRig(() => [])

describe('sceneryList', () => {
  const contents = { 'manifest.json': 'm', 'tower.glb': 'old' }
  const newContents = { 'manifest.json': 'm', 'tower.glb': 'new' }

  /** Plans against a previous list whose own releases are all public, plus `tags` and `releases`. */
  function planAfter(
    previous: SceneryList,
    current: ScannedAirport[],
    extra: { releases?: string[]; tags?: string[]; files?: Map<string, SceneryFile[]>; again?: boolean } = {},
  ): PublicationPlan {
    const tags = [...releasesOf(previous).map((release) => release.tag), ...(extra.releases ?? [])]
    const releases = tags.map((tag, at) => releaseEntry(at + 1, tag, false))
    const published = { releases, tags: [...tags, ...(extra.tags ?? [])], files: extra.files ?? new Map() }
    return planPublication(previous, current, published, extra.again ?? false, null)
  }

  it('sortsAirportsAndFilesAndWritesTheExactBytes', () => {
    const manifestFile = file('manifest.json', '{}')
    const towerFile = file('tower.glb', 'glb')
    const list: SceneryList = {
      release: 12,
      airports: [
        { code: 'KSFO', name: 'San Francisco', version: '1.10.0', format: 1, files: [towerFile, manifestFile] },
        { code: 'KDEN', name: 'Denver', version: '2.0.1', format: 1, files: [manifestFile] },
      ],
    }
    const expected = `{
  "release": 12,
  "airports": [
    {
      "code": "KDEN",
      "name": "Denver",
      "version": "2.0.1",
      "format": 1,
      "files": [
        {
          "name": "manifest.json",
          "size": 2,
          "sha256": "${manifestFile.sha256}"
        }
      ]
    },
    {
      "code": "KSFO",
      "name": "San Francisco",
      "version": "1.10.0",
      "format": 1,
      "files": [
        {
          "name": "manifest.json",
          "size": 2,
          "sha256": "${manifestFile.sha256}"
        },
        {
          "name": "tower.glb",
          "size": 3,
          "sha256": "${towerFile.sha256}"
        }
      ]
    }
  ]
}
`
    expect(serializeList(list).toString('utf8')).toBe(expected)
    expect(parseListJson(Buffer.from(expected, 'utf8'))).toEqual(JSON.parse(expected))
  })

  it('refusesAListEntryWhoseVersionBreaksTheRuleOrIsZero', () => {
    for (const version of ['1.0', 'v1.0.0', '01.0.0', '1.0.0-beta', '0.0.0', 1, undefined]) {
      const entry = { code: 'KSFO', name: 'San Francisco', version, format: 1, files: [] }
      const bytes = Buffer.from(JSON.stringify({ release: 1, airports: [entry] }))
      expect(() => parseListJson(bytes), String(version)).toThrow(/airports\[0\].*version/)
    }
  })

  it('namesTheTagsOfAirportsAndLists', () => {
    expect(airportTag('KSFO', '1.0.0')).toBe('KSFO-v1.0.0')
    expect(listTag(12)).toBe('list-12')
    expect(listNumber('list-12')).toBe(12)
    for (const other of ['r12', 'list-', 'list-x', 'list-012', 'KSFO-v1.0.0']) expect(listNumber(other)).toBeNull()
  })

  it('takesTheListNumberAboveEveryListTagReleaseAndTheVerifiedList', () => {
    const releases = [releaseEntry(1, 'list-3', false), releaseEntry(2, 'KSFO-v9.0.0', false)]
    const previous: SceneryList = { release: 7, airports: [] }
    expect(nextListNumber({ releases: [], tags: [] }, null)).toBe(1)
    expect(nextListNumber({ releases, tags: ['other', 'r40'] }, null)).toBe(4)
    expect(nextListNumber({ releases, tags: ['list-5'] }, null)).toBe(6)
    expect(nextListNumber({ releases, tags: ['list-5'] }, previous)).toBe(8)
  })

  it('plansEveryAirportOfAFirstPublicationAsNew', () => {
    const current = [
      scanned('KSFO', 'San Francisco', '1.2.0', { 'manifest.json': 'm', 'tower.glb': 't', 'base.glb': 'b' }),
      scanned('KDEN', 'Denver', '0.1.0', { 'manifest.json': 'm', 'tower.glb': 'd' }),
    ]
    const plan = planPublication(null, current, { releases: [], tags: [], files: new Map() }, false, null)
    expect(plan.nothingChanged).toBe(false)
    expect(plan.list.release).toBe(1)
    expect(plan.list.airports.map((a) => [a.code, a.version, a.format])).toEqual([
      ['KDEN', '0.1.0', 1],
      ['KSFO', '1.2.0', 1],
    ])
    expect(airportLines(plan.changed)).toEqual([
      'KDEN Denver new 0.1.0 (2 files)',
      'KSFO San Francisco new 1.2.0 (3 files)',
    ])
    const uploads = plan.changed.map((change) => (change.kind === 'release' ? change.files.map((f) => f.name) : []))
    expect(uploads).toEqual([
      ['manifest.json', 'tower.glb'],
      ['base.glb', 'manifest.json', 'tower.glb'],
    ])
  })

  it('takesTheRaisedVersionAndKeepsUnchangedEntries', () => {
    const previous: SceneryList = {
      release: 1,
      airports: [listed('KDEN', 'Denver', '1.4.0', contents), listed('KOAK', 'Oakland', '1.9.0', contents)],
    }
    const current = [scanned('KDEN', 'Denver', '1.4.0', contents), scanned('KOAK', 'Oakland', '1.10.0', newContents)]
    const plan = planAfter(previous, current)
    expect(plan.list.release).toBe(2)
    expect(plan.list.airports[0]).toEqual(previous.airports[0])
    expect(versionsOf(plan.list)).toEqual({ KDEN: '1.4.0', KOAK: '1.10.0' })
    expect(airportLines(plan.changed)).toEqual(['KOAK Oakland 1.9.0 -> 1.10.0 (2 files)'])
    expect(plan.warnings).toEqual([])
  })

  it('refusesAChangedAirportWithTheSameOrALowerVersionAndNamesAllInOneError', () => {
    const previous: SceneryList = {
      release: 1,
      airports: [
        listed('KDEN', 'Denver', '1.0.0', contents),
        listed('KOAK', 'Oakland', '1.10.0', contents),
        listed('KSFO', 'San Francisco', '1.0.0', contents),
        listed('KLAX', 'Los Angeles', '1.0.0', contents),
      ],
    }
    const current = [
      scanned('KDEN', 'Denver', '1.1.0', newContents),
      scanned('KOAK', 'Oakland', '1.9.0', newContents),
      scanned('KSFO', 'San Francisco', '1.0.0', newContents),
    ]
    expect(() => planAfter(previous, current)).toThrow(
      new Error(
        [
          'KLAX (Los Angeles) is in the previous list but has no folder in scenery/',
          'KOAK is 1.9.0, lower than the published 1.10.0; raise its version',
          'KSFO changed since 1.0.0; raise its version',
        ].join('\n'),
      ),
    )
  })

  it('refusesAVersionWhoseTagIsPublicWithOtherFilesOrUsedWithoutARelease', () => {
    const previous: SceneryList = { release: 1, airports: [listed('KSFO', 'San Francisco', '1.0.0', contents)] }
    const current = [
      scanned('KSFO', 'San Francisco', '1.1.0', newContents),
      scanned('KOAK', 'Oakland', '1.0.0', contents),
    ]
    const files = new Map([['KSFO-v1.1.0', [file('extra.glb', 'e'), file('manifest.json', 'm'), file('tower.glb', 'old')]]])
    expect(() => planAfter(previous, current, { releases: ['KSFO-v1.1.0'], tags: ['KOAK-v1.0.0'], files })).toThrow(
      new Error(
        'KOAK-v1.0.0 is already used by a tag without a release; raise the version\n' +
          'KSFO-v1.1.0 is already public with other files (extra.glb, tower.glb); raise the version',
      ),
    )
  })

  it('refusesAnUnchangedAirportWhoseReleaseIsGone', () => {
    const previous: SceneryList = { release: 1, airports: [listed('KSFO', 'San Francisco', '1.0.0', contents)] }
    const current = [scanned('KSFO', 'San Francisco', '1.0.0', contents)]
    const published = { releases: [releaseEntry(1, 'list-1', false)], tags: ['list-1', 'KSFO-v1.0.0'], files: new Map() }
    for (const again of [false, true]) {
      expect(() => planPublication(previous, current, published, again, null)).toThrow(
        new Error('KSFO is unchanged, but its release KSFO-v1.0.0 is not published; raise its version'),
      )
    }
  })

  it('warnsOfAHigherPublicVersionThatTheListDoesNotNameAndGoesOn', () => {
    const previous: SceneryList = {
      release: 1,
      airports: [listed('KOAK', 'Oakland', '1.0.0', contents), listed('KSFO', 'San Francisco', '1.0.0', contents)],
    }
    const current = [
      scanned('KOAK', 'Oakland', '1.0.0', contents),
      scanned('KSFO', 'San Francisco', '1.1.0', newContents),
    ]
    const releases = ['KSFO-v1.0.5', 'KSFO-v9.0.0', 'KSFO-v10.0.0', 'KOAK-v1.0.1', 'KOAK-vnext']
    const plan = planAfter(previous, current, { releases })
    expect(versionsOf(plan.list)).toEqual({ KOAK: '1.0.0', KSFO: '1.1.0' })
    expect(plan.warnings).toEqual([
      'warning: KOAK-v1.0.1 is public but not in the list; the list names KOAK 1.0.0',
      'warning: KSFO-v10.0.0 is public but not in the list; the list names KSFO 1.1.0',
    ])
  })

  it('changesOnlyTheListWhenOnlyTheNameChanged', () => {
    const previous: SceneryList = { release: 1, airports: [listed('KSFO', 'San Francisco', '1.0.0', contents)] }
    const plan = planAfter(previous, [scanned('KSFO', 'San Francisco Bay', '1.0.0', contents)])
    expect(plan.nothingChanged).toBe(false)
    expect(plan.list).toEqual({
      release: 2,
      airports: [{ ...previous.airports[0], name: 'San Francisco Bay' }],
    })
    expect(plan.changed).toEqual([{ kind: 'name', code: 'KSFO', name: 'San Francisco Bay' }])
    expect(airportLines(plan.changed)).toEqual(['KSFO San Francisco Bay: name only'])
  })

  it('listsTheCardApartFromTheFilesWithItsSizeAndHashAndUploadsIt', () => {
    writeValidScenery(['KSFO'])
    const plan = planPublication(null, checkScenery(sceneryRoot, CITIES), { releases: [], tags: [], files: new Map() }, false, null)
    const [entry] = plan.list.airports
    const card = { size: lossyWebp().length, sha256: sha256(lossyWebp()) }
    expect(entry.card).toEqual(card)
    expect(entry.files.map((listedFile) => listedFile.name)).toEqual(['manifest.json', 'tower.glb'])
    expect(JSON.parse(plan.listBytes.toString('utf8')).airports[0].card).toEqual(card)
    expect(parseListJson(plan.listBytes)).toEqual(plan.list)
    const uploads = plan.changed.flatMap((change) => (change.kind === 'release' ? change.files : []))
    expect(uploads.map((upload) => upload.name)).toEqual(['card.webp', 'manifest.json', 'tower.glb'])
  })

  it('refusesAChangedCardWithTheSameVersion', () => {
    writeValidScenery(['KSFO'])
    const previous: SceneryList = { release: 1, airports: checkScenery(sceneryRoot, CITIES).map(listedAsScanned) }
    writeFolder(sceneryRoot, 'KSFO', { 'card.webp': lossyWebp(640, 360, 2) })
    expect(() => planAfter(previous, checkScenery(sceneryRoot, CITIES))).toThrow(
      new Error('KSFO changed since 1.0.0; raise its version'),
    )
  })

  it('publishesNothingWhenNothingChanged', async () => {
    writeValidScenery(['KSFO'])
    const current = checkScenery(sceneryRoot, CITIES)
    const previous: SceneryList = { release: 1, airports: current.map(listedAsScanned) }
    const plan = planAfter(previous, current)
    expect(plan.nothingChanged).toBe(true)
    expect(plan.changed).toEqual([])
    expect(plan.listBytes).toEqual(serializeList(previous))

    const fake = fakeAfter(previous)
    const { context, out, confirmCalls } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(0)
    expect(out).toEqual(['nothing to publish'])
    expect(fake.calls).toEqual([...STARTING_CALLS, 'readPublishedList:list-1'])
    expect(confirmCalls).toEqual([])
  })
})

describe('sceneryChecks', () => {
  it('refusesAirportCodesThatAreNotThreeOrFourCapitalsOrDigitsOrAreDeviceNames', () => {
    expect(isAirportCode('KSFO')).toBe(true)
    expect(isAirportCode('K1A')).toBe(true)
    expect(isAirportCode('KS')).toBe(false)
    expect(isAirportCode('KSFOX')).toBe(false)
    expect(isAirportCode('ksfo')).toBe(false)
    expect(isAirportCode('KS-O')).toBe(false)
    for (const device of ['CON', 'PRN', 'AUX', 'NUL', 'COM0', 'COM9', 'LPT0', 'LPT9']) {
      expect({ device, ok: isAirportCode(device) }).toEqual({ device, ok: false })
    }
  })

  it('refusesASceneryFolderWithoutAManifest', () => {
    writeFolder(sceneryRoot, 'KSFO', { 'tower.glb': glb() })
    expect(checkError(sceneryRoot)).toMatch(/KSFO: no manifest\.json/)
  })

  it('refusesASceneryFolderWithoutAModel', () => {
    writeFolder(sceneryRoot, 'KSFO', { 'manifest.json': manifest('KSFO', []) })
    expect(checkError(sceneryRoot)).toMatch(/KSFO: no \.glb model file/)
  })

  it('refusesModelFileNamesWithUppercaseOrOtherCharacters', () => {
    writeFolder(sceneryRoot, 'KSFO', {
      'Tower.glb': glb(),
      'manifest.json': manifest('KSFO', ['Tower.glb']),
    })
    expect(checkError(sceneryRoot)).toMatch(/Tower\.glb: not a model file name/)
  })

  it('refusesModelFileNamesThatAreDeviceNames', () => {
    writeFolder(sceneryRoot, 'KSFO', {
      'con.glb': glb(),
      'manifest.json': manifest('KSFO', ['con.glb']),
    })
    expect(checkError(sceneryRoot)).toMatch(/con\.glb: con is a Windows device name/)
  })

  it('refusesUnexpectedFilesInASceneryFolder', () => {
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'notes.txt': 'hello' })
    expect(checkError(sceneryRoot)).toMatch(/KSFO: notes\.txt: unexpected file/)
  })

  it('refusesFoldersAndLinksInASceneryFolder', () => {
    const dir = writeFolder(sceneryRoot, 'KSFO', defaultFiles('KSFO'))
    mkdirSync(join(dir, 'extra'))
    expect(checkError(sceneryRoot)).toMatch(/KSFO: extra: folders are not allowed/)
    rmSync(join(dir, 'extra'), { recursive: true, force: true })
    symlinkSync(sceneryRoot, join(dir, 'linked'), 'junction')
    expect(checkError(sceneryRoot)).toMatch(/KSFO: linked: (links|folders) are not allowed/)
  })

  it('refusesAnEmptyFile', () => {
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'tower.glb': Buffer.alloc(0) })
    expect(checkError(sceneryRoot)).toMatch(/KSFO: tower\.glb: file is empty/)
  })

  it('refusesAFileLargerThanOneHundredMb', () => {
    writeFolder(sceneryRoot, 'KSFO', defaultFiles('KSFO'))
    const tooLarge = { length: 100 * 1024 * 1024 + 1 } as unknown as Buffer
    const files = {
      ...NODE_SCENERY_FILES,
      readFileSync(path: string) {
        return path.endsWith('tower.glb') ? tooLarge : NODE_SCENERY_FILES.readFileSync(path)
      },
    }
    expect(checkError(sceneryRoot, CITIES, files)).toMatch(/KSFO: tower\.glb: file is larger than 100 MB/)
  })

  it('takesTheListedSizesFromTheBytesReadNotLstat', () => {
    const model = glb()
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'tower.glb': model })
    const lying = {
      ...NODE_SCENERY_FILES,
      lstatSync(path: string) {
        const real = lstatSync(path)
        return {
          isDirectory: () => real.isDirectory(),
          isFile: () => real.isFile(),
          isSymbolicLink: () => real.isSymbolicLink(),
          size: 999999,
        }
      },
    }
    const airports = checkScenery(sceneryRoot, CITIES, lying)
    const tower = airports[0].files.find((fileInfo) => fileInfo.name === 'tower.glb')
    expect(tower?.size).toBe(model.length)
    expect(tower?.size).not.toBe(999999)
  })

  it('refusesAManifestThatDoesNotParse', () => {
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'manifest.json': '{' })
    expect(checkError(sceneryRoot)).toMatch(/KSFO: manifest\.json: does not parse/)
  })

  it('refusesAManifestWithAnotherType', () => {
    const other = JSON.parse(manifest('KSFO')) as Record<string, unknown>
    other.type = 'other'
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'manifest.json': JSON.stringify(other) })
    expect(checkError(sceneryRoot)).toMatch(/manifest\.json: type is "other", expected "scenery"/)
  })

  it('refusesAManifestForAnotherAirport', () => {
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'manifest.json': manifest('KLAX') })
    expect(checkError(sceneryRoot)).toMatch(/manifest\.json: airport is "KLAX", expected "KSFO"/)
  })

  it('refusesAManifestVersionThatIsNotThreeNumbers', () => {
    const raw = JSON.parse(manifest('KSFO')) as Record<string, unknown>
    raw.version = '1.10'
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'manifest.json': JSON.stringify(raw) })
    expect(checkError(sceneryRoot)).toMatch(
      /KSFO: manifest\.json: version is "1\.10", expected three numbers such as 1\.0\.0/,
    )
  })

  it('refusesTheDevCopysZeroVersion', () => {
    const raw = JSON.parse(manifest('KSFO')) as Record<string, unknown>
    raw.version = '0.0.0'
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'manifest.json': JSON.stringify(raw) })
    expect(checkError(sceneryRoot)).toMatch(/KSFO: manifest\.json: version 0\.0\.0 is the dev copy's; raise it/)
  })

  it('refusesAManifestModelThatNamesNoFileOfTheFolder', () => {
    writeFolder(sceneryRoot, 'KSFO', {
      ...defaultFiles('KSFO'),
      'manifest.json': manifest('KSFO', ['missing.glb']),
    })
    expect(checkError(sceneryRoot)).toMatch(/missing\.glb, which is not a \.glb of the folder/)
  })

  it('refusesAModelFileThatIsNotAGlbOfTheFolder', () => {
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'manifest.json': manifest('KSFO', ['tower.gltf']) })
    expect(checkError(sceneryRoot)).toMatch(/tower\.gltf, which is not a \.glb of the folder/)
  })

  it('reportsTheAppsManifestJudgeErrorsAlongsideTheOthers', () => {
    const raw = JSON.parse(manifest('KSFO')) as { models: Record<string, unknown>[] }
    delete raw.models[0].position
    const bare = { type: 'scenery', airport: 'KSFO', models: raw.models }
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'manifest.json': JSON.stringify(bare) })
    const message = checkError(sceneryRoot)
    expect(message).toMatch(/KSFO: manifest\.json: name: missing, must be text/)
    expect(message).toMatch(/KSFO: manifest\.json: models\[0\]\.position: missing, must be an object/)
  })

  it('refusesAModelThatTheManifestDoesNotUse', () => {
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'extra.glb': glb() })
    expect(checkError(sceneryRoot)).toMatch(/extra\.glb: is not used by manifest\.json/)
  })

  it('refusesAGlbWithBadMagic', () => {
    const bad = glb()
    bad.write('BAD!', 0, 'latin1')
    writeFolder(sceneryRoot, 'KSFO', { 'manifest.json': manifest('KSFO'), 'tower.glb': bad })
    expect(checkError(sceneryRoot)).toMatch(/tower\.glb: magic is "BAD!", expected "glTF"/)
  })

  it('refusesAGlbWithAnotherVersion', () => {
    const bad = glb()
    bad.writeUInt32LE(1, 4)
    writeFolder(sceneryRoot, 'KSFO', { 'manifest.json': manifest('KSFO'), 'tower.glb': bad })
    expect(checkError(sceneryRoot)).toMatch(/tower\.glb: glTF version is 1, expected 2/)
  })

  it('refusesAGlbWhoseLengthFieldDoesNotEqualItsSize', () => {
    const bad = glb()
    bad.writeUInt32LE(bad.length + 4, 8)
    writeFolder(sceneryRoot, 'KSFO', { 'manifest.json': manifest('KSFO'), 'tower.glb': bad })
    expect(checkError(sceneryRoot)).toMatch(/tower\.glb: header length \d+ does not equal the file size \d+/)
  })

  it('refusesAGlbWhoseFirstChunkIsNotJson', () => {
    writeFolder(sceneryRoot, 'KSFO', {
      'manifest.json': manifest('KSFO'),
      'tower.glb': glbFromText('{"asset":{}}', 0x004e4942),
    })
    expect(checkError(sceneryRoot)).toMatch(/tower\.glb: first chunk is not JSON/)
  })

  it('refusesAGlbWhoseJsonChunkDoesNotParse', () => {
    writeFolder(sceneryRoot, 'KSFO', { 'manifest.json': manifest('KSFO'), 'tower.glb': glbFromText('{') })
    expect(checkError(sceneryRoot)).toMatch(/tower\.glb: JSON chunk does not parse/)
  })

  it('refusesAnExternalBufferUri', () => {
    writeFolder(sceneryRoot, 'KSFO', {
      'manifest.json': manifest('KSFO'),
      'tower.glb': glb({ asset: { version: '2.0' }, buffers: [{ uri: 'https://example.com/model.bin' }] }),
    })
    expect(checkError(sceneryRoot)).toMatch(/tower\.glb: buffers\[0\] has an external uri/)
  })

  it('refusesAnExternalImageUri', () => {
    writeFolder(sceneryRoot, 'KSFO', {
      'manifest.json': manifest('KSFO'),
      'tower.glb': glb({ asset: { version: '2.0' }, images: [{ uri: 'texture.png' }] }),
    })
    expect(checkError(sceneryRoot)).toMatch(/tower\.glb: images\[0\] has an external uri/)
  })

  it('acceptsDataUrisAndReturnsEachModelWithItsHash', () => {
    const model = glb({
      asset: { version: '2.0' },
      buffers: [{ uri: 'data:application/gltf-buffer;base64,AAAA' }],
      images: [{ uri: 'data:image/png;base64,AAAA' }],
    })
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'tower.glb': model })
    const airports = checkScenery(sceneryRoot, CITIES)
    expect(airports).toHaveLength(1)
    expect(airports[0].code).toBe('KSFO')
    expect(airports[0].name).toBe('San Francisco')
    expect(airports[0].files).toEqual([
      { name: 'card.webp', size: lossyWebp().length, sha256: sha256(lossyWebp()) },
      { name: 'manifest.json', size: Buffer.byteLength(manifest('KSFO')), sha256: sha256(manifest('KSFO')) },
      { name: 'tower.glb', size: model.length, sha256: sha256(model) },
    ])
  })

  it('acceptsACardOfTheRightSizeInEachKindOfWebp', () => {
    const atTheLimit = lossyWebp(640, 360, 150 * 1024 - 30)
    expect(atTheLimit).toHaveLength(150 * 1024)
    for (const picture of [lossyWebp(), losslessWebp(640, 360), extendedWebp(640, 360), atTheLimit]) {
      writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'card.webp': picture })
      const [airport] = checkScenery(sceneryRoot, CITIES)
      expect(airport.contents['card.webp'].equals(picture)).toBe(true)
    }
  })

  it('refusesASceneryFolderWithoutACard', () => {
    const { 'card.webp': _card, ...others } = defaultFiles('KSFO')
    writeFolder(sceneryRoot, 'KSFO', others)
    expect(checkError(sceneryRoot)).toBe(
      'scenery checks failed:\nKSFO: no card.webp, the WebP picture of 640 by 360 for the scenery screen',
    )
  })

  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)])
  it.each([
    ['641 wide', lossyWebp(641, 360), 'is 641 by 360, expected 640 by 360'],
    ['641 wide without loss', losslessWebp(641, 360), 'is 641 by 360, expected 640 by 360'],
    ['361 high with an extended header', extendedWebp(640, 361), 'is 640 by 361, expected 640 by 360'],
    ['PNG bytes under the name', png, 'is not a WebP file'],
    ['over 150 KB', lossyWebp(640, 360, 150 * 1024 - 28), 'is 153602 bytes, over the limit of 153600 (150 KB)'],
    ['a file cut short', lossyWebp(640, 360, 100).subarray(0, 60), 'has 60 bytes, but its header says 130'],
    ['a header that ends early', cutWebp(lossyWebp(), 28), 'has no WebP header that gives its size'],
    ['less than the name of the format', lossyWebp().subarray(0, 10), 'is not a WebP file'],
  ])('refusesACardThatIsWrong: %s', (_what, picture, reason) => {
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'card.webp': picture })
    expect(checkError(sceneryRoot)).toBe(`scenery checks failed:\nKSFO: card.webp: ${reason}`)
  })

  it('reportsTwoBadFoldersTogether', () => {
    writeFolder(sceneryRoot, 'KDEN', { ...defaultFiles('KDEN'), 'manifest.json': '{' })
    const bad = glb()
    bad.write('BAD!', 0, 'latin1')
    writeFolder(sceneryRoot, 'KLAX', { 'manifest.json': manifest('KLAX'), 'tower.glb': bad })
    writeFolder(sceneryRoot, 'KSFO', defaultFiles('KSFO'))
    const message = checkError(sceneryRoot)
    expect(message).toMatch(/KDEN: manifest\.json: does not parse/)
    expect(message).toMatch(/KLAX: tower\.glb: magic is "BAD!"/)
    expect(message).not.toMatch(/KSFO:/)
  })

  it('readsTheVersionFromTheManifestBytesItHashes', () => {
    const raw = JSON.parse(manifest('KSFO')) as Record<string, unknown>
    raw.version = '2.3.4'
    const text = JSON.stringify(raw)
    writeFolder(sceneryRoot, 'KSFO', { ...defaultFiles('KSFO'), 'manifest.json': text })
    const airports = checkScenery(sceneryRoot, CITIES)
    expect(airports[0].version).toBe('2.3.4')
    const manifestFile = airports[0].files.find((fileInfo) => fileInfo.name === 'manifest.json')
    expect(manifestFile).toEqual({ name: 'manifest.json', size: Buffer.byteLength(text), sha256: sha256(text) })
  })

  it('refusesAnIcaoMissingFromAirportsJson', () => {
    writeFolder(sceneryRoot, 'KZZZ', { 'manifest.json': manifest('KZZZ'), 'tower.glb': glb() })
    expect(checkError(sceneryRoot)).toMatch(/KZZZ: no city for KZZZ in airports\.json/)
  })

  it('refusesAnIcaoWithNoCity', () => {
    writeFolder(sceneryRoot, 'KSFO', defaultFiles('KSFO'))
    const cities = new Map(CITIES)
    cities.set('KSFO', '')
    expect(checkError(sceneryRoot, cities)).toMatch(/KSFO: no city for KSFO in airports\.json/)
  })

  it('loadsAirportCitiesFromTheAirportsJsonFormat', () => {
    const cities = loadCities(
      JSON.stringify({
        KSFO: { icao: 'KSFO', city: 'San Francisco' },
        KDEN: { icao: 'KDEN', city: 'Denver' },
        KLAX: { icao: 'KLAX' },
      }),
    )
    expect(cities.get('KSFO')).toBe('San Francisco')
    expect(cities.get('KDEN')).toBe('Denver')
    expect(cities.get('KLAX')).toBe('')
  })
})

describe('sceneryVersions', () => {
  interface VersionCases {
    allowed: string[]
    refused: string[]
    ordered: string[]
  }

  function versionCases(): VersionCases {
    const path = join(__dirname, '..', 'src-tauri', 'src', 'scenery', 'fixtures', 'versions.json')
    return JSON.parse(readFileSync(path, 'utf8')) as VersionCases
  }

  it('acceptsAndRefusesEveryRowOfVersionsJson', () => {
    const cases = versionCases()
    const badAllowed = cases.allowed.filter((text) => parseSceneryVersion(text) === null)
    const badRefused = cases.refused.filter((text) => parseSceneryVersion(text) !== null)
    expect(badAllowed).toEqual([])
    expect(badRefused).toEqual([])
    for (const value of [1, null, undefined, {}, ['1.0.0'], true]) {
      expect(parseSceneryVersion(value)).toBeNull()
    }
  })

  it('ordersTheOrderedRowsStrictlyRisingInBothDirections', () => {
    const cases = versionCases()
    const parsed = cases.ordered.map((text) => parseSceneryVersion(text)!)
    for (const [at, version] of parsed.entries()) {
      expect(compareSceneryVersions(version, version)).toBe(0)
      for (let next = at + 1; next < parsed.length; next++) {
        expect(compareSceneryVersions(version, parsed[next])).toBeLessThan(0)
        expect(compareSceneryVersions(parsed[next], version)).toBeGreaterThan(0)
      }
    }
    expect(cases.ordered.indexOf('1.9.0')).toBeLessThan(cases.ordered.indexOf('1.10.0'))
    expect(cases.ordered.indexOf('1.0.9')).toBeLessThan(cases.ordered.indexOf('1.0.10'))
  })
})

describe('the cab in the list', () => {
  function cabFiles(code: string, author?: string): Record<string, Buffer | string> {
    const source = JSON.parse(manifest(code))
    source.models[0] = { ...source.models[0], role: 'cab', ...(author !== undefined && { author }) }
    return { ...defaultFiles(code), 'manifest.json': JSON.stringify(source) }
  }

  const nothingPublished = { releases: [], tags: [], files: new Map() }

  function firstPlan() {
    writeFolder(sceneryRoot, 'KSFO', cabFiles('KSFO', ' DN '))
    writeFolder(sceneryRoot, 'KOAK', cabFiles('KOAK'))
    writeFolder(sceneryRoot, 'KLAX', defaultFiles('KLAX'))
    return planPublication(null, checkScenery(sceneryRoot, CITIES), nothingPublished, false, null)
  }

  it('names the author of an airport with a cab, and gives an airport without one no key', () => {
    const plan = firstPlan()
    const [klax, koak, ksfo] = JSON.parse(plan.listBytes.toString('utf8')).airports
    expect(Object.keys(klax)).toEqual(['code', 'name', 'version', 'format', 'files', 'card'])
    expect(Object.keys(ksfo)).toEqual(['code', 'name', 'version', 'format', 'files', 'card', 'cab'])
    expect(koak.cab).toEqual({})
    expect(ksfo.cab).toEqual({ author: 'DN' })
    expect(parseListJson(plan.listBytes)).toEqual(plan.list)
  })

  it('writes the same bytes as before for an airport without a cab', () => {
    writeValidScenery()
    const current = checkScenery(sceneryRoot, CITIES)
    const plan = planPublication(null, current, nothingPublished, false, null)
    const before: SceneryList = { release: 1, airports: current.map(listedAsScanned) }
    expect(plan.listBytes).toEqual(serializeList(before))
  })

  it.each([[null], ['DN'], [[]], [{ author: 5 }], [{ author: '' }], [{ author: 'a'.repeat(61) }], [{ author: 'a\nb' }]])(
    'throws on the malformed cab %j',
    (cab) => {
      const list = JSON.parse(firstPlan().listBytes.toString('utf8'))
      list.airports[2].cab = cab
      expect(() => parseListJson(Buffer.from(JSON.stringify(list)))).toThrow(/airports\[2\]\.cab/)
    },
  )

  it('trims a listed author as JavaScript trims', () => {
    const list = JSON.parse(firstPlan().listBytes.toString('utf8'))
    const authorOf = (author: string) => {
      list.airports[2].cab = { author }
      return parseListJson(Buffer.from(JSON.stringify(list))).airports[2].cab?.author
    }
    expect(authorOf('\uFEFFDN\uFEFF')).toBe('DN')
    expect(authorOf('\u0085DN')).toBe('\u0085DN')
    expect(() => authorOf('\uFEFF')).toThrow(/airports\[2\]\.cab/)
  })

  it('keeps the cab of an unchanged airport', () => {
    const previous = firstPlan().list
    const releases = previous.airports.map(({ code }, at) => releaseEntry(at + 1, `${code}-v1.0.0`, false))
    const published = { releases, tags: [], files: new Map() }
    const plan = planPublication(previous, checkScenery(sceneryRoot, CITIES), published, false, null)
    expect(plan.nothingChanged).toBe(true)
    expect(plan.list.airports[2].cab).toEqual({ author: 'DN' })
  })
})
