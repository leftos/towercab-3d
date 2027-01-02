import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join, resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { CREATE_REPOSITORY_COMMAND, DraftLookupError, GhReleases, ghEnvironment } from '../scripts/scenery/publish/github.ts'
import { runCommand } from '../scripts/scenery/publish.ts'
import { readPublicKey, sceneryKeyPath, signListJson, verifySignedList } from '../scripts/scenery/publish/signature.ts'
import type { SceneryList } from '../scripts/scenery/publish/types.ts'
import {
  failOnWarning,
  REPO,
  PASSWORD,
  REPO_SLUG,
  RELEASES,
  keyPath,
  otherKeyPath,
  sceneryRoot,
  makeTemp,
  listedBefore,
  manifest,
  writeValidScenery,
  signedListBytes,
  flipped,
  releaseEntry,
  FakeReleases,
  fakeAfter,
  STARTING_CALLS,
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

describe('githubReleases', () => {
  it('removesTauriSigningVariablesFromTheGhEnvironment', () => {
    const cleaned = ghEnvironment({
      PATH: 'x',
      HOME: 'h',
      TAURI_SIGNING_PRIVATE_KEY: 'private',
      TAURI_SIGNING_PRIVATE_KEY_PASSWORD: 'password',
      TAURI_SIGNING_PRIVATE_KEY_PATH: 'path',
    })
    expect(cleaned).toEqual({ PATH: 'x', HOME: 'h' })
  })

  it('deleteDraftRefusesPublishedAndUnreadableReleasesAndDeletesOnlyADraft', async () => {
    const commands: string[][] = []
    const make = (state: () => string) =>
      new GhReleases((args) => {
        commands.push(args)
        if (args[0] === 'api' && args[1] === `repos/${REPO_SLUG}/releases/7`) return state()
        if (args[0] === 'api' && args.includes('DELETE')) return ''
        throw new Error(`unexpected gh ${args.join(' ')}`)
      })
    const deletes = () => commands.filter((args) => args.includes('DELETE'))

    const published = make(() => JSON.stringify({ id: 7, tag_name: 'list-1', draft: false }))
    await expect(published.deleteDraft(7)).rejects.toThrow(/not a draft/)
    expect(deletes()).toEqual([])

    const unreadable = make(() => {
      throw new Error(`gh api repos/${REPO_SLUG}/releases/7 failed: network down`)
    })
    await expect(unreadable.deleteDraft(7)).rejects.toThrow(/network down/)
    expect(deletes()).toEqual([])

    const draft = make(() => JSON.stringify({ id: 7, tag_name: 'list-1', draft: true }))
    await expect(draft.deleteDraft(7)).resolves.toBeUndefined()
    expect(deletes()).toEqual([['api', '-X', 'DELETE', `repos/${REPO_SLUG}/releases/7`]])
  })

  it('readsThePublishedListByTagFromThePublicAddressAndRefusesADraft', async () => {
    const commands: string[][] = []
    const releases = new GhReleases((args) => {
      commands.push(args)
      throw new Error(`unexpected gh ${args.join(' ')}`)
    })
    const urls: string[] = []
    releases.downloadPublic = async (url) => {
      urls.push(url)
      return Buffer.from('hello')
    }
    const published = releaseEntry(41, 'list-5', false, [{ name: 'scenery-1.txt', size: 5 }])
    await expect(releases.readPublishedList(published)).resolves.toEqual({
      kind: 'bytes',
      bytes: Buffer.from('hello'),
    })
    expect(urls).toEqual([`${RELEASES}/download/list-5/scenery-1.txt`])

    const noList = releaseEntry(42, 'list-6', false, [{ name: 'tower.glb', size: 4 }])
    await expect(releases.readPublishedList(noList)).resolves.toEqual({ kind: 'missing' })
    expect(urls).toHaveLength(1)

    const draft = releaseEntry(43, 'list-7', true, [{ name: 'scenery-1.txt', size: 5 }])
    await expect(releases.readPublishedList(draft)).rejects.toThrow(/draft/)
    expect(urls).toHaveLength(1)
    expect(commands).toEqual([])
  })

  it('throwsWhenAListedPublishedListCannotBeDownloadedInsteadOfCallingItMissing', async () => {
    const releases = new GhReleases(() => {
      throw new Error('unexpected gh call')
    })
    releases.downloadPublic = async (url) => {
      throw new Error(`downloading ${url} answered HTTP 500`)
    }
    const published = releaseEntry(41, 'list-5', false, [{ name: 'scenery-1.txt', size: 5 }])
    await expect(releases.readPublishedList(published)).rejects.toThrow(/HTTP 500/)
  })

  it('deletesOnlyTheDraftIdWhenAPublishedAndADraftShareATag', async () => {
    const commands: string[][] = []
    const listed = [
      JSON.stringify({ id: 41, tag: 'list-5', draft: false, files: [{ name: 'scenery-1.txt', size: 3 }] }),
      JSON.stringify({ id: 42, tag: 'list-5', draft: true, files: [{ name: 'tower.glb', size: 4 }] }),
    ].join('\n')
    const releases = new GhReleases((args) => {
      commands.push(args)
      if (args[0] === 'api' && args[1] === `repos/${REPO_SLUG}/releases?per_page=100`) return listed
      if (args[0] === 'api' && args[1] === `repos/${REPO_SLUG}/releases/42`) {
        return JSON.stringify({ id: 42, tag_name: 'list-5', draft: true, assets: [] })
      }
      if (args[0] === 'api' && args.includes('DELETE')) return ''
      throw new Error(`unexpected gh ${args.join(' ')}`)
    })
    const entries = await releases.listReleases()
    expect(entries.map((entry) => [entry.id, entry.draft])).toEqual([
      [41, false],
      [42, true],
    ])
    await expect(releases.deleteDraft(42)).resolves.toBeUndefined()
    const deletes = commands.filter((args) => args.includes('DELETE'))
    expect(deletes).toEqual([['api', '-X', 'DELETE', `repos/${REPO_SLUG}/releases/42`]])
    expect(commands.some((args) => args.includes(`repos/${REPO_SLUG}/releases/41`))).toBe(false)
  })

  it('listsEveryPageOfReleasesIncludingDrafts', async () => {
    const commands: string[][] = []
    const releases = new GhReleases((args) => {
      commands.push(args)
      return [
        JSON.stringify({ id: 11, tag: 'list-1', draft: false, files: [{ name: 'scenery-1.txt', size: 12 }] }),
        JSON.stringify({
          id: 12,
          tag: 'list-2',
          draft: true,
          files: [
            { name: 'tower.glb', size: 34 },
            { name: 'scenery-1.txt', size: 56 },
          ],
        }),
      ].join('\n')
    })
    const listed = await releases.listReleases()
    expect(commands).toEqual([
      [
        'api',
        `repos/${REPO_SLUG}/releases?per_page=100`,
        '--paginate',
        '--jq',
        '.[] | {id, tag: .tag_name, draft, files: [.assets[] | {name, size}]}',
      ],
    ])
    expect(listed).toEqual([
      { id: 11, tag: 'list-1', draft: false, files: [{ name: 'scenery-1.txt', size: 12 }] },
      {
        id: 12,
        tag: 'list-2',
        draft: true,
        files: [
          { name: 'tower.glb', size: 34 },
          { name: 'scenery-1.txt', size: 56 },
        ],
      },
    ])
  })

  it('refusesAReleaseLineThatLacksAFieldOrHasTheWrongType', async () => {
    const badLines = [
      ['{"tag":"list-1","draft":false,"files":[]}', /id/],
      ['{"id":"1","tag":"list-1","draft":false,"files":[]}', /id/],
      ['{"id":1,"draft":false,"files":[]}', /tag/],
      ['{"id":1,"tag":"list-1","draft":"no","files":[]}', /draft/],
      ['{"id":1,"tag":"list-1","draft":false,"files":{}}', /files/],
      ['{"id":1,"tag":"list-1","draft":false,"files":[{"size":2}]}', /name/],
      ['{"id":1,"tag":"list-1","draft":false,"files":[{"name":"a","size":"2"}]}', /size/],
    ] as const
    for (const [line, field] of badLines) {
      const releases = new GhReleases(() => line)
      await expect(releases.listReleases()).rejects.toThrow(field)
    }
  })

  it('namesTheCreateCommandWhenTheRepositoryIsMissing', async () => {
    const messages = [
      `gh api repos/${REPO_SLUG}/releases?per_page=100 failed: gh: Not Found (HTTP 404)`,
      `gh api repos/${REPO_SLUG}/releases?per_page=100 failed: gh: Could not resolve to a Repository with the name '${REPO_SLUG}'.`,
    ]
    for (const message of messages) {
      const releases = new GhReleases(() => {
        throw new Error(message)
      })
      await expect(releases.listReleases()).rejects.toThrow(
        `repository ${REPO_SLUG} does not exist on GitHub; create it with: ${CREATE_REPOSITORY_COMMAND}`,
      )
    }
  })

  it('listsEveryTagNotOnlyThoseOfLists', async () => {
    const commands: string[][] = []
    const releases = new GhReleases((args) => {
      commands.push(args)
      return 'refs/tags/list-1\nrefs/tags/v2.0\nrefs/tags/backup\n'
    })
    await expect(releases.listTags()).resolves.toEqual(['list-1', 'v2.0', 'backup'])
    expect(commands).toEqual([
      ['api', `repos/${REPO_SLUG}/git/matching-refs/tags/`, '--paginate', '--jq', '.[].ref'],
    ])
  })

  it('publishesByIdAndAlwaysSendsMakeLatest', async () => {
    const commands: string[][] = []
    const releases = new GhReleases((args) => {
      commands.push(args)
      return ''
    })
    await releases.publish(7, { latest: true })
    await releases.publish(7, { latest: false })
    expect(commands).toEqual([
      ['api', '-X', 'PATCH', `repos/${REPO_SLUG}/releases/7`, '-F', 'draft=false', '-f', 'make_latest=true'],
      ['api', '-X', 'PATCH', `repos/${REPO_SLUG}/releases/7`, '-F', 'draft=false', '-f', 'make_latest=false'],
    ])
  })

  it('treatsAnHttp404ReleaseAsMissingAndThrowsEveryOtherFailure', async () => {
    const commands: string[][] = []
    const missing = new GhReleases((args) => {
      commands.push(args)
      throw new Error(`gh api repos/${REPO_SLUG}/releases/9 failed: gh: Not Found (HTTP 404)`)
    })
    await expect(missing.releaseState(9)).resolves.toBe('missing')
    expect(commands).toEqual([['api', `repos/${REPO_SLUG}/releases/9`]])

    const failed = new GhReleases(() => {
      throw new Error(`gh api repos/${REPO_SLUG}/releases/9 failed: gh: Internal Server Error (HTTP 500)`)
    })
    await expect(failed.releaseState(9)).rejects.toThrow(/HTTP 500/)
  })

  it('createDraftStagesFilesAndReturnsTheOneDraftWithItsTag', async () => {
    const commands: string[][] = []
    const uploadDir = makeTemp('tc3d-pub-upload-')
    const uploadPath = join(uploadDir, 'scenery-1.txt')
    writeFileSync(uploadPath, 'signed')
    const listed = [
      JSON.stringify({ id: 50, tag: 'list-1', draft: false, files: [] }),
      JSON.stringify({ id: 51, tag: 'list-1', draft: true, files: [{ name: 'scenery-1.txt', size: 7 }] }),
    ].join('\n')
    const releases = new GhReleases((args) => {
      commands.push(args)
      if (args[0] === 'release' && args[1] === 'create') return ''
      if (args[0] === 'api' && args[1] === `repos/${REPO_SLUG}/releases?per_page=100`) return listed
      throw new Error(`unexpected gh ${args.join(' ')}`)
    })
    const created = await releases.createDraft('list-1', 'Scenery 1', 'notes', [
      { name: 'scenery-1.txt', path: uploadPath },
    ])
    expect(created).toEqual({
      id: 51,
      tag: 'list-1',
      draft: true,
      files: [{ name: 'scenery-1.txt', size: 7 }],
    })
    expect(commands).toHaveLength(2)
    expect(commands[0].slice(0, 9)).toEqual([
      'release',
      'create',
      'list-1',
      '-R',
      REPO_SLUG,
      '--draft',
      '--title',
      'Scenery 1',
      '--notes',
    ])
    expect(commands[0][9]).toBe('notes')
    expect(commands[0][10]).toMatch(/scenery-1\.txt$/)
    expect(commands.some((args) => args.includes('DELETE'))).toBe(false)
  })

  it('createDraftOnlyWarnsWhenItsUploadFolderCannotBeRemoved', async () => {
    cleanup.prefix = 'tc3d-scenery-upload-'
    const line = JSON.stringify({ id: 51, tag: 'list-1', draft: true, files: [] })
    for (const failure of [null, 'gh release create failed']) {
      const warnings: string[] = []
      const releases = new GhReleases(
        (args) => {
          if (args[0] !== 'release') return line
          if (failure) throw new Error(failure)
          return ''
        },
        (warning) => warnings.push(warning),
      )
      const created = releases.createDraft('list-1', 'Scenery 1', 'notes', [])
      if (failure) await expect(created).rejects.toThrow(failure)
      else await expect(created).resolves.toMatchObject({ id: 51 })
      expect(warnings).toHaveLength(1)
      expect(warnings[0]).toMatch(/^warning: could not remove the temporary folder .*tc3d-scenery-upload-.*EBUSY/)
    }
  })

  it('createDraftRefusesNoDraftOrSeveralDraftsWithTheTagWithoutDeleting', async () => {
    const uploadDir = makeTemp('tc3d-pub-upload-')
    const uploadPath = join(uploadDir, 'scenery-1.txt')
    writeFileSync(uploadPath, 'signed')
    const files = [{ name: 'scenery-1.txt', path: uploadPath }]
    const cases = [
      {
        tag: 'list-1',
        listed: [
          JSON.stringify({ id: 50, tag: 'list-1', draft: false, files: [] }),
          JSON.stringify({ id: 52, tag: 'list-2', draft: true, files: [] }),
        ].join('\n'),
        expected: /ids: none.*nothing was deleted/,
      },
      {
        tag: 'list-2',
        listed: [
          JSON.stringify({ id: 60, tag: 'list-2', draft: true, files: [] }),
          JSON.stringify({ id: 61, tag: 'list-2', draft: true, files: [] }),
        ].join('\n'),
        expected: /ids: 60, 61.*nothing was deleted/,
      },
    ]
    for (const testCase of cases) {
      const commands: string[][] = []
      const releases = new GhReleases((args) => {
        commands.push(args)
        if (args[0] === 'release' && args[1] === 'create') return ''
        if (args[0] === 'api' && args[1] === `repos/${REPO_SLUG}/releases?per_page=100`) return testCase.listed
        throw new Error(`unexpected gh ${args.join(' ')}`)
      })
      const failure = await releases.createDraft(testCase.tag, 'T', 'N', files).then(
        () => null,
        (error: unknown) => error,
      )
      expect(failure).toBeInstanceOf(DraftLookupError)
      expect((failure as Error).message).toMatch(testCase.expected)
      expect(commands.some((args) => args.includes('DELETE'))).toBe(false)
    }
  })

  it('downloadsPublicFilesWithFetchWithoutLoginFollowingRedirects', async () => {
    const requests: string[] = []
    let authorization: string | undefined
    const server = createServer((request, response) => {
      requests.push(request.url ?? '')
      if (request.headers.authorization) authorization = String(request.headers.authorization)
      if (request.url === '/redirect') {
        response.writeHead(302, { Location: '/final' })
        response.end()
        return
      }
      if (request.url === '/final') {
        response.writeHead(200)
        response.end('hello public')
        return
      }
      response.writeHead(404)
      response.end('missing')
    })
    await new Promise<void>((resolveListen) => {
      server.listen(0, '127.0.0.1', () => resolveListen())
    })
    try {
      const port = (server.address() as AddressInfo).port
      const releases = new GhReleases()
      const base = `http://127.0.0.1:${port}`
      const bytes = await releases.downloadPublic(`${base}/redirect`)
      expect(bytes.toString('utf8')).toBe('hello public')
      expect(requests).toEqual(['/redirect', '/final'])
      expect(authorization).toBeUndefined()
      await expect(releases.downloadPublic(`${base}/bad`)).rejects.toThrow(/404/)
    } finally {
      await new Promise<void>((resolveClose) => {
        server.close(() => resolveClose())
      })
    }
  })
})

describe('the script itself', () => {
  it('starts in plain Node, which strips types and runs nothing else of TypeScript', () => {
    const script = join(__dirname, '..', 'scripts', 'scenery', 'publish.ts')
    const run = spawnSync(process.execPath, [script, 'nonsense'], { encoding: 'utf8' })
    expect(run.stderr).toContain('usage: node scripts/scenery/publish.ts check|publish [--yes] [--again] [--water <folder>]|public-key')
    expect(run.status).toBe(1)
  })
})

describe('sceneryRefusalsThroughTheFlow', () => {
  it('refusesALeftOverDraftWithItsTagIdAndDeleteCommand', async () => {
    writeValidScenery()
    const fake = new FakeReleases({ releases: [{ id: 7, tag: 'KSFO-v1.0.0', draft: true }] })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    const text = error.join('\n')
    expect(text).toContain('draft release KSFO-v1.0.0 (id 7) exists')
    expect(text).toContain(`gh api -X DELETE repos/${REPO_SLUG}/releases/7`)
    expect(text).toContain('no other publish is running')
    expect(fake.calls).toEqual(['listReleases'])
  })

  it('refusesAPreviousListWithABrokenSignature', async () => {
    writeValidScenery()
    const previous: SceneryList = { release: 1, airports: [listedBefore('KSFO', 'San Francisco')] }
    const fake = fakeAfter(previous, { publishedLists: { 'list-1': flipped(signedListBytes(previous)) } })
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(error.join('\n')).toMatch(/signature does not match the signed bytes/)
    expect(fake.calls).toEqual([...STARTING_CALLS, 'readPublishedList:list-1'])
  })

  it('refusesAnAirportThatVanishedFromScenery', async () => {
    writeValidScenery(['KSFO'], { KSFO: '1.1.0' })
    const previous: SceneryList = {
      release: 1,
      airports: [listedBefore('KSFO', 'San Francisco'), listedBefore('KLAX', 'Los Angeles')],
    }
    const fake = fakeAfter(previous)
    const { context, error } = contextFor(fake)
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(error.join('\n')).toContain('KLAX (Los Angeles)')
    expect(error.join('\n')).toMatch(/no folder in scenery/)
    expect(fake.calls).toEqual([...STARTING_CALLS, 'readPublishedList:list-1'])
  })

  it('stopsTheWholePublicationForOneAirportThatWasNotRaisedBeforeAskingForThePassword', async () => {
    writeValidScenery(['KDEN', 'KOAK', 'KSFO'], { KDEN: '1.1.0', KSFO: '1.1.0' })
    const previous: SceneryList = {
      release: 1,
      airports: [
        listedBefore('KDEN', 'Denver'),
        listedBefore('KOAK', 'Oakland'),
        listedBefore('KSFO', 'San Francisco'),
      ],
    }
    const fake = fakeAfter(previous)
    let asked = 0
    const { context, out, error, confirmCalls } = contextFor(fake, {
      password: null,
      askPassword: async () => {
        asked += 1
        return PASSWORD
      },
    })
    const code = await runCommand(['publish'], context)
    expect(code).toBe(1)
    expect(error.at(-1)).toBe('publish: KOAK changed since 1.0.0; raise its version')
    expect(asked).toBe(0)
    expect(confirmCalls).toEqual([])
    expect(out).toEqual([])
    expect(fake.drafts).toEqual([])
    expect(fake.calls).toEqual([...STARTING_CALLS, 'readPublishedList:list-1'])
  })

  it('refusesABadManifestVersionBeforeTheKeyOrAReleaseCallIsTouched', async () => {
    const refusals = [
      ['1.10', /KSFO: manifest\.json: version is "1\.10", expected three numbers such as 1\.0\.0/],
      ['0.0.0', /KSFO: manifest\.json: version 0\.0\.0 is the dev copy's; raise it/],
    ] as const
    for (const [version, expected] of refusals) {
      writeValidScenery()
      const raw = JSON.parse(manifest('KSFO')) as Record<string, unknown>
      raw.version = version
      writeFileSync(join(sceneryRoot, 'KSFO', 'manifest.json'), JSON.stringify(raw))
      const fake = new FakeReleases()
      const missingKey = join(makeTemp('tc3d-pub-cmd-'), 'commands.rs')
      const unreadableKey = join(makeTemp('tc3d-pub-missing-key-'), 'scenery.key')
      const { context, error } = contextFor(fake, { commandsPath: missingKey, sceneryKey: unreadableKey })
      const code = await runCommand(['publish', '--yes'], context)
      expect(code).toBe(1)
      const text = error.join('\n')
      expect(text).toMatch(expected)
      expect(text).not.toMatch(/ENOENT|PUBLIC_KEY|no public key/)
      expect(fake.calls).toEqual([])
    }
  })

  it('refusesWhenTheAppPublicKeyDiffers', async () => {
    writeValidScenery()
    const commands = join(makeTemp('tc3d-pub-cmd-'), 'commands.rs')
    writeFileSync(commands, 'const PUBLIC_KEY: Option<&str> = Some("RWQanotherkey");\n')
    const fake = new FakeReleases()
    const { context, error } = contextFor(fake, { commandsPath: commands })
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    expect(error.join('\n')).toContain('PUBLIC_KEY')
    expect(error.join('\n')).toContain('app would reject the list')
    expect(fake.calls).toEqual([])
  })
})

describe('scenerySigning', () => {
  it('signsWithARealThrowawayKeyAndVerifiesTheDecodedSignature', () => {
    const json = Buffer.from('{"release":1,"airports":[]}\n')
    const signature = signListJson(json, { keyPath, password: PASSWORD, repoRoot: REPO, warn: failOnWarning })
    const lines = signature.split('\n')
    expect(lines).toHaveLength(5)
    expect(lines[4]).toBe('')
    expect(lines[0]).toMatch(/^untrusted comment: /)
    expect(lines[2]).toMatch(/^trusted comment: /)
    expect(signature.endsWith('\n')).toBe(true)
    const publicKey = readPublicKey(keyPath)
    expect(verifySignedList(Buffer.concat([Buffer.from(signature, 'utf8'), json]), publicKey.keyLine)).toEqual(json)
    expect(sceneryKeyPath({ TC3D_SCENERY_KEY: keyPath })).toBe(resolve(keyPath))
    expect(sceneryKeyPath({}, join('C:', 'Users', 'owner'))).toBe(
      join('C:', 'Users', 'owner', '.tauri', 'towercab-3d-scenery.key'),
    )
  })

  it('refusesAJsonByteFlippedAfterSigning', () => {
    const json = Buffer.from('{"release":1,"airports":[]}\n')
    const signature = signListJson(json, { keyPath, password: PASSWORD, repoRoot: REPO, warn: failOnWarning })
    const signed = Buffer.concat([Buffer.from(signature, 'utf8'), json])
    signed[signed.length - 2] ^= 1
    expect(() => verifySignedList(signed, readPublicKey(keyPath).keyLine)).toThrow(
      /signature does not match the signed bytes/,
    )
  })

  it('refusesATrustedCommentByteFlippedAfterSigning', () => {
    const json = Buffer.from('{"release":1,"airports":[]}\n')
    const signature = signListJson(json, { keyPath, password: PASSWORD, repoRoot: REPO, warn: failOnWarning })
    const lines = signature.split('\n')
    lines[2] = lines[2].replace(/\d/, (digit) => (digit === '9' ? '8' : String(Number(digit) + 1)))
    const changed = Buffer.concat([Buffer.from(`${lines.join('\n')}`, 'utf8'), json])
    expect(() => verifySignedList(changed, readPublicKey(keyPath).keyLine)).toThrow(
      /trusted comment signature does not match/,
    )
  })

  it('refusesASignatureMadeWithAnotherKey', () => {
    const json = Buffer.from('{"release":1,"airports":[]}\n')
    const signature = signListJson(json, { keyPath: otherKeyPath, password: PASSWORD, repoRoot: REPO, warn: failOnWarning })
    const signed = Buffer.concat([Buffer.from(signature, 'utf8'), json])
    expect(() => verifySignedList(signed, readPublicKey(keyPath).keyLine)).toThrow(/different key id/)
  })

  it('refusesALegacySignatureAlgorithm', () => {
    const json = Buffer.from('{"release":1,"airports":[]}\n')
    const signature = signListJson(json, { keyPath, password: PASSWORD, repoRoot: REPO, warn: failOnWarning })
    const lines = signature.split('\n')
    const raw = Buffer.from(lines[1], 'base64')
    raw.write('Ed', 0, 'latin1')
    lines[1] = raw.toString('base64')
    const signed = Buffer.concat([Buffer.from(lines.join('\n'), 'utf8'), json])
    expect(() => verifySignedList(signed, readPublicKey(keyPath).keyLine)).toThrow(/legacy Ed algorithm/)
  })

  it('keepsThePasswordOutOfOutputEvenWhenSigningFailsWithAWrongOne', async () => {
    const wrong = `${PASSWORD} wrong`
    expect(() => signListJson(Buffer.from('{}'), { keyPath, password: wrong, repoRoot: REPO, warn: failOnWarning })).toThrow(
      /signing failed|incorrect/,
    )
    writeValidScenery()
    const fake = new FakeReleases()
    const { context, out, error } = contextFor(fake, { password: wrong })
    const code = await runCommand(['publish', '--yes'], context)
    expect(code).toBe(1)
    const combined = [...out, ...error].join('\n')
    expect(combined).toMatch(/signing failed/)
    expect(combined).not.toContain(wrong)
    expect(fake.calls).toEqual(['listReleases', 'repositoryIsEmpty', 'listTags'])
  })
})
