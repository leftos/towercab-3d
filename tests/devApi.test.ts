import { createHash } from 'node:crypto'
import fs, {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { createServer, type IncomingMessage, request, type Server, type ServerResponse } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import { type AddressInfo, connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import { PassThrough } from 'node:stream'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDevApiHandler, type DevApiOptions, devApiOptionsFromEnv, refuseApiWebSocket } from '../scripts/dev/devApi'
import { type DiscoveredMod, devSceneryRoot } from '../scripts/dev/mods'
import { devSettingsView, ION_PLACEHOLDER, remoteView } from '../scripts/dev/settingsView'

const STORED_SETTINGS = {
  cesiumIonToken: 'SECRET-ion',
  renderingBackend: 'd3d11',
  imagery: { provider: 'cesium', googleMapsApiKey: 'SECRET-google' },
  realtraffic: { dataSource: 'vatsim', licenseKey: 'SECRET-rt', radiusNm: 50, maxParkedAircraft: 50 },
  server: { port: 8765, enabled: false, allowNonLocalClients: false, minimizeToTray: true },
  vnasTokens: 'SECRET-vnas',
}

const SCENERY_VERSION = '1.2.0'

interface Fixture {
  dir: string
  settingsFile: string
  modsRoot: string
  sceneryRoot: string
  outside: string
  bundledTowerPositionsDir: string
  airportSurfacesFile: string
  aerodromesFile: string
}

interface Reply {
  status: number
  headers: Record<string, string | string[] | undefined>
  body: string
}

type FetchSpy = ReturnType<typeof vi.fn<typeof fetch>>

let fixture: Fixture
let servers: Server[] = []

function makeFixture(): Fixture {
  const dir = mkdtempSync(join(tmpdir(), 'tc3d-devapi-'))
  const settingsFile = join(dir, 'global-settings.json')
  writeFileSync(settingsFile, JSON.stringify(STORED_SETTINGS))

  const modsRoot = join(dir, 'mods')
  const tower = join(modsRoot, 'towers', 'KOAK')
  mkdirSync(tower, { recursive: true })
  writeFileSync(join(tower, 'manifest.json'), JSON.stringify({ type: 'tower', airports: ['KOAK'] }))
  writeFileSync(join(tower, 'model.glb'), 'glb-bytes')
  writeFileSync(join(tower, 'notes.txt'), 'notes')
  const repo = join(modsRoot, 'tc3d-mod-ksfo')
  mkdirSync(join(repo, '.git'), { recursive: true })
  writeFileSync(join(repo, '.git', 'config'), '[remote "origin"]')
  mkdirSync(join(repo, 'tower', 'KSFO'), { recursive: true })
  writeFileSync(join(repo, 'tower', 'KSFO', 'manifest.json'), JSON.stringify({ airports: ['KSFO'] }))
  mkdirSync(join(modsRoot, 'tower-positions'), { recursive: true })
  writeFileSync(join(modsRoot, 'tower-positions', 'koak.json'), JSON.stringify({ source: 'user' }))
  writeFileSync(join(modsRoot, 'tower-positions.json'), JSON.stringify({ ksjc: { source: 'legacy' } }))

  const sceneryRoot = join(dir, 'scenery')
  const official = [
    ['KOAK', 'koak-official-glb'],
    ['KSFO', 'ksfo-official-glb'],
  ] as const
  for (const [code, glb] of official) {
    const folder = join(sceneryRoot, code)
    mkdirSync(folder, { recursive: true })
    const manifest = { type: 'scenery', airport: code, version: SCENERY_VERSION, models: [{ id: 'tower', modelFile: 'tower.glb', role: 'tower' }] }
    writeFileSync(join(folder, 'manifest.json'), JSON.stringify(manifest))
    writeFileSync(join(folder, 'tower.glb'), glb)
  }
  mkdirSync(join(sceneryRoot, 'KDEN'), { recursive: true })
  writeFileSync(join(sceneryRoot, 'KDEN', 'tower.glb'), 'kden-glb')
  mkdirSync(join(sceneryRoot, 'KLAX'), { recursive: true })
  writeFileSync(
    join(sceneryRoot, 'KLAX', 'manifest.json'),
    JSON.stringify({ type: 'scenery', airport: 'KSFO', models: [{ id: 'tower', modelFile: 'tower.glb' }] }),
  )
  writeFileSync(join(sceneryRoot, 'KLAX', 'tower.glb'), 'klax-glb')
  symlinkSync(join(sceneryRoot, 'KSFO'), join(sceneryRoot, 'KJFK'), 'junction')
  mkdirSync(join(sceneryRoot, 'notes'), { recursive: true })
  writeFileSync(join(sceneryRoot, 'notes', 'manifest.json'), JSON.stringify({ type: 'scenery', airport: 'KSFO', models: [] }))

  const outside = join(dir, 'outside')
  mkdirSync(join(outside, 'evil'), { recursive: true })
  writeFileSync(join(outside, 'secret.json'), '{"outside":"OUTSIDE-SECRET"}')
  writeFileSync(join(outside, 'evil', 'manifest.json'), JSON.stringify({ type: 'aircraft' }))
  symlinkSync(outside, join(modsRoot, 'towers', 'link'), 'junction')
  const gone = join(dir, 'gone')
  mkdirSync(gone)
  symlinkSync(gone, join(modsRoot, 'towers', 'dangling'), 'junction')
  rmSync(gone, { recursive: true })

  const bundledTowerPositionsDir = join(dir, 'bundled-tower-positions')
  mkdirSync(bundledTowerPositionsDir)
  writeFileSync(join(bundledTowerPositionsDir, 'KOAK.json'), JSON.stringify({ source: 'bundled' }))
  writeFileSync(join(bundledTowerPositionsDir, 'KSJC.json'), JSON.stringify({ source: 'bundled' }))
  writeFileSync(join(bundledTowerPositionsDir, 'KLAX.json'), JSON.stringify({ source: 'bundled' }))

  const airportSurfacesFile = join(dir, 'airport-surfaces.json.gz')
  writeFileSync(airportSurfacesFile, gzipSync(JSON.stringify({ KOAK: [] })))
  const aerodromesFile = join(dir, 'aerodromes.json.gz')
  writeFileSync(aerodromesFile, gzipSync(JSON.stringify({ airports: {} })))

  return { dir, settingsFile, modsRoot, sceneryRoot, outside, bundledTowerPositionsDir, airportSurfacesFile, aerodromesFile }
}

function silentLogger() {
  return { info: vi.fn<(msg: string) => void>(), warn: vi.fn<(msg: string) => void>(), error: vi.fn<(msg: string) => void>() }
}

function fetchSpy(reply: () => Response = () => new Response('{}', { status: 200 })): FetchSpy {
  return vi.fn<typeof fetch>(async () => reply())
}

function options(overrides: Partial<DevApiOptions> = {}): DevApiOptions {
  return {
    settingsFile: fixture.settingsFile,
    ionToken: null,
    modsRoot: fixture.modsRoot,
    sceneryRoot: fixture.sceneryRoot,
    msfsRoot: null,
    bundledTowerPositionsDir: fixture.bundledTowerPositionsDir,
    airportSurfacesFile: fixture.airportSurfacesFile,
    aerodromesFile: fixture.aerodromesFile,
    fetch: fetchSpy(),
    logger: silentLogger(),
    ...overrides,
  }
}

async function listen(opts: DevApiOptions): Promise<number> {
  const handler = createDevApiHandler(opts)
  const server = createServer((req, res) => {
    void handler(req, res, () => {
      res.statusCode = 299
      res.end('next')
    })
  })
  server.on('upgrade', refuseApiWebSocket)
  servers.push(server)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  return (server.address() as AddressInfo).port
}

function send(
  port: number,
  path: string,
  init: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<Reply> {
  // An explicit length frames the body for every method (Node sends a DELETE body unframed otherwise).
  const length: Record<string, string> = init.body === undefined ? {} : { 'content-length': String(Buffer.byteLength(init.body)) }
  return new Promise((done, fail) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: init.method ?? 'GET',
        headers: { host: `localhost:${port}`, ...length, ...init.headers },
      },
      (res) => {
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (chunk: string) => {
          body += chunk
        })
        res.on('end', () => done({ status: res.statusCode ?? 0, headers: res.headers, body }))
      },
    )
    req.on('error', fail)
    req.end(init.body)
  })
}

const SAME_ORIGIN = { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' }

/** A request object as the handler sees it, from any socket address. */
function fakeRequest(remoteAddress: string, path: string, headers: Record<string, string> = {}): IncomingMessage {
  return {
    method: 'GET',
    url: path,
    headers: { host: 'localhost:5174', ...headers },
    socket: { remoteAddress, localPort: 5174 },
  } as unknown as IncomingMessage
}

function fakeResponse() {
  const reply = {
    statusCode: 200,
    headersSent: false,
    headers: {} as Record<string, string>,
    body: '',
    setHeader(name: string, value: string | number) {
      reply.headers[name.toLowerCase()] = String(value)
    },
    end(chunk?: string) {
      reply.body += chunk ?? ''
      reply.headersSent = true
    },
  }
  return reply
}

function fileState(path: string): { hash: string; mtimeMs: number } {
  return { hash: createHash('sha256').update(readFileSync(path)).digest('hex'), mtimeMs: statSync(path).mtimeMs }
}

function allLoggedText(logger: ReturnType<typeof silentLogger>): string {
  return [...logger.info.mock.calls, ...logger.warn.mock.calls, ...logger.error.mock.calls].flat().join('\n')
}

type FsFailureMethod = 'lstatSync' | 'readdirSync' | 'readFileSync'

function samePath(path: string, target: string): boolean {
  return resolve(path).toLowerCase() === resolve(target).toLowerCase()
}

/** Runs `body` while `method` throws EACCES for the path `target` names. */
async function withUnreadable<T>(method: FsFailureMethod, target: string, body: () => Promise<T>): Promise<T> {
  const methods = fs as unknown as Record<FsFailureMethod, (...args: unknown[]) => unknown>
  const original = methods[method]
  methods[method] = (...args: unknown[]) => {
    if (samePath(String(args[0]), target)) {
      throw Object.assign(new Error('EACCES: injected unreadable entry'), { code: 'EACCES' })
    }
    return original(...args)
  }
  syncBuiltinESMExports()
  try {
    return await body()
  } finally {
    methods[method] = original
    syncBuiltinESMExports()
  }
}

beforeEach(() => {
  fixture = makeFixture()
})

afterEach(async () => {
  await Promise.all(servers.map((server) => new Promise((done) => server.close(done))))
  servers = []
  rmSync(fixture.dir, { recursive: true, force: true })
})

describe('devApi', () => {
  it('refusesNonLoopbackSocket', async () => {
    const handler = createDevApiHandler(options())
    const cases: [string, number][] = [
      ['127.0.0.1', 200],
      ['127.9.8.7', 200],
      ['::1', 200],
      ['::ffff:127.0.0.1', 200],
      ['192.168.1.20', 403],
      ['10.0.0.5', 403],
      ['172.16.0.1', 403],
      ['169.254.1.1', 403],
      ['8.8.8.8', 403],
      ['fe80::1', 403],
      ['fc00::1', 403],
      ['::ffff:192.168.1.20', 403],
      ['', 403],
    ]
    for (const [address, status] of cases) {
      const res = fakeResponse()
      const next = vi.fn()
      await handler(fakeRequest(address, '/api/dev-health'), res as unknown as ServerResponse, next)
      expect({ address, status: res.statusCode }).toEqual({ address, status })
      expect(next).not.toHaveBeenCalled()
    }

    const spoofed = fakeResponse()
    await handler(
      fakeRequest('192.168.1.20', '/api/dev-health', { 'x-forwarded-for': '127.0.0.1', 'x-real-ip': '127.0.0.1' }),
      spoofed as unknown as ServerResponse,
      vi.fn(),
    )
    expect(spoofed.statusCode).toBe(403)
  })

  it('writesNeverTouchSettingsFile', async () => {
    const logger = silentLogger()
    const port = await listen(options({ logger }))
    const before = fileState(fixture.settingsFile)
    const listingBefore = readdirSync(fixture.dir).sort()
    const modsListingBefore = readdirSync(join(fixture.modsRoot, 'tower-positions')).sort()
    const posted = JSON.stringify({ ...STORED_SETTINGS, cesiumIonToken: 'SECRET-posted' })
    const json = { 'content-type': 'application/json' }

    const save = await send(port, '/api/global-settings', {
      method: 'PATCH',
      headers: { ...json, ...SAME_ORIGIN },
      body: posted,
    })
    expect(save.status).toBe(200)
    expect((await send(port, '/api/log', { method: 'POST', headers: json, body: '[{"msg":"SECRET-log"}]' })).status).toBe(
      204,
    )
    for (const [method, path] of [
      ['POST', '/api/diagnostic'],
      ['PUT', '/api/tower-positions/KOAK'],
      ['POST', '/api/msfs/convert'],
      ['DELETE', '/api/global-settings'],
      ['POST', '/api/global-settings'],
      ['POST', '/api/mods/discover'],
    ]) {
      const reply = await send(port, path, { method, headers: { ...json, ...SAME_ORIGIN }, body: posted })
      expect({ method, path, status: reply.status }).toEqual({ method, path, status: 405 })
      expect(reply.headers['content-type']).toMatch(/application\/json/)
    }

    expect(fileState(fixture.settingsFile)).toEqual(before)
    expect(readdirSync(fixture.dir).sort()).toEqual(listingBefore)
    expect(readdirSync(join(fixture.modsRoot, 'tower-positions')).sort()).toEqual(modsListingBefore)
    expect(allLoggedText(logger)).not.toMatch(/SECRET-/)
  })

  it('settingsViewDropsUnknownPathBlockFields', () => {
    const view = remoteView({
      ...STORED_SETTINGS,
      fsltl: {
        textureScale: '2k',
        enableFsltlModels: true,
        sourcePath: 'D:/TC3D-HOST/fsltl',
        outputPath: 'D:/TC3D-HOST/out',
        surprisePath: 'D:/TC3D-HOST/surprise',
      },
      msfsModels: {
        enableFsltl: true,
        enableAig: true,
        priority: ['fsltl', 'aig'],
        cacheLimitMB: 5120,
        textureScale: '1k',
        skipGenericVmrMatches: false,
        communityPath: 'D:/TC3D-HOST/Community',
        cacheDirectory: 'D:/TC3D-HOST/cache',
        vmrFiles: ['D:/TC3D-HOST/rules.vmr'],
        surpriseDirectory: 'D:/TC3D-HOST/surprise-cache',
      },
    })
    expect(view.fsltl).toEqual({
      textureScale: '2k',
      enableFsltlModels: true,
      sourcePath: null,
      outputPath: null,
    })
    expect(view.msfsModels).toEqual({
      enableFsltl: true,
      enableAig: true,
      priority: ['fsltl', 'aig'],
      cacheLimitMB: 5120,
      textureScale: '1k',
      skipGenericVmrMatches: false,
      communityPath: null,
      cacheDirectory: null,
      vmrFiles: [],
    })
    expect(JSON.stringify(view)).not.toMatch(/TC3D-HOST/)
  })

  it('settingsViewSendsDisabledModsAsIds', () => {
    const view = remoteView({
      ...STORED_SETTINGS,
      disabledMods: [
        'C:\\TC3D-HOST\\app\\mods\\aircraft\\B738',
        '\\\\?\\D:\\TC3D-HOST\\mods\\towers\\KOAK\\KOAK',
        '\\\\srv\\share\\TC3D-HOST\\Mods\\Aircraft\\A320',
        '/applications/towercab 3d.app/contents/resources/mods/aircraft/e170',
        'unc/srv/share/tc3d-host/mods/towers/kjfk',
        'C:/TC3D-HOST/mods/repo/mods/KSFO',
        'mods/Aircraft/C172',
        'mods/aircraft/c172',
        'c:/tc3d-host/app/mods/aircraft/b738',
        'C:/TC3D-HOST/mods/aircraft/../b738',
        'mods/./b738',
        'D:\\TC3D-HOST\\models\\B738',
        'aircraft/B738',
      ],
    })
    expect(view.disabledMods).toEqual([
      'mods/aircraft/b738',
      'mods/towers/koak/koak',
      'mods/aircraft/a320',
      'mods/aircraft/e170',
      'mods/towers/kjfk',
      'mods/ksfo',
      'mods/aircraft/c172',
    ])
    expect(JSON.stringify(view)).not.toMatch(/TC3D-HOST/i)
  })

  it('settingsViewHoldsOnlyIonToken', async () => {
    const parity = JSON.parse(readFileSync(resolve(__dirname, 'fixtures/remote-view.json'), 'utf8')) as {
      secretPaths: string[]
      cases: { name: string; input: Record<string, unknown>; expected: Record<string, unknown> }[]
    }
    expect(parity.secretPaths).toEqual(['cesiumIonToken', 'imagery.googleMapsApiKey', 'realtraffic.licenseKey', 'vnasTokens'])
    expect(parity.cases).toHaveLength(2)
    for (const { name, input, expected } of parity.cases) {
      expect({ name, view: remoteView(input) }).toEqual({ name, view: expected })
      // The one documented difference from the desktop server: the ion token becomes a placeholder.
      expect({ name, view: devSettingsView(input) }).toEqual({ name, view: { ...expected, cesiumIonToken: ION_PLACEHOLDER } })
      const google = (input.imagery as { provider: string }).provider === 'google'
      const markers = JSON.stringify(devSettingsView(input)).match(/SECRET-[a-z]+/g) ?? []
      expect({ name, markers }).toEqual({ name, markers: google ? ['SECRET-google'] : [] })
    }

    expect(devSettingsView({ ...STORED_SETTINGS, cesiumIonToken: '' }).cesiumIonToken).toBe('')
    expect(devSettingsView({ ...STORED_SETTINGS, surprise: 'SECRET-unknown' })).not.toHaveProperty('surprise')

    const port = await listen(options())
    const reply = await send(port, '/api/global-settings', { headers: SAME_ORIGIN })
    expect(reply.status).toBe(200)
    expect(reply.headers['cache-control']).toBe('no-store')
    expect(reply.body).not.toMatch(/SECRET-/)
    expect(JSON.parse(reply.body)).toMatchObject({
      cesiumIonToken: ION_PLACEHOLDER,
      imagery: { provider: 'cesium', googleMapsApiKey: '' },
      realtraffic: { licenseKey: '', radiusNm: 50 },
      server: { port: 8765 },
    })
    expect(JSON.parse(reply.body)).not.toHaveProperty('vnasTokens')

    writeFileSync(fixture.settingsFile, JSON.stringify({ ...STORED_SETTINGS, imagery: { provider: 'google', googleMapsApiKey: 'SECRET-google' } }))
    const google = await send(port, '/api/global-settings', { headers: SAME_ORIGIN })
    expect(JSON.parse(google.body).imagery.googleMapsApiKey).toBe('SECRET-google')
    expect(google.body.match(/SECRET-[a-z]+/g)).toEqual(['SECRET-google'])

    rmSync(fixture.settingsFile)
    const missing = await send(port, '/api/global-settings', { headers: SAME_ORIGIN })
    expect(missing.status).toBe(200)
    expect(JSON.parse(missing.body)).toEqual({ cesiumIonToken: '' })
  })

  it('corruptSettingsGivesGenericError', async () => {
    const logger = silentLogger()
    const port = await listen(options({ logger }))
    const corrupt = [
      '{"cesiumIonToken":"SECRET-ion","imagery":{"provider":',
      `\uFEFF${JSON.stringify(STORED_SETTINGS)}`,
      JSON.stringify({ ...STORED_SETTINGS, cesiumIonToken: ['SECRET-ion'] }),
      JSON.stringify({ ...STORED_SETTINGS, imagery: 'SECRET-google' }),
      JSON.stringify(['SECRET-ion']),
    ]
    const bodies = new Set<string>()
    for (const content of corrupt) {
      writeFileSync(fixture.settingsFile, content)
      const reply = await send(port, '/api/global-settings', { headers: SAME_ORIGIN })
      expect(reply.status).toBe(500)
      expect(reply.headers['cache-control']).toBe('no-store')
      expect(reply.body).not.toMatch(/SECRET-|global-settings|tc3d-devapi/)
      bodies.add(reply.body)
      const health = await send(port, '/api/dev-health')
      expect(JSON.parse(health.body).settings).toBe('unreadable')
    }
    expect(bodies.size).toBe(1)
    expect(allLoggedText(logger)).not.toMatch(/SECRET-|Unexpected|JSON/)
  })

  it('modPathRefusesEscapes', async () => {
    const port = await listen(options())
    const ok = await send(port, '/api/mods/file/towers/KOAK/manifest.json')
    expect(ok.status).toBe(200)
    expect(JSON.parse(ok.body)).toEqual({ type: 'tower', airports: ['KOAK'] })
    expect((await send(port, '/api/mods/file/towers%2FKOAK/model.glb')).body).toBe('glb-bytes')
    expect((await send(port, '/api/mods/towers/KOAK/model.glb')).status).toBe(404)

    const refused = [
      '/api/mods/file/../outside/secret.json',
      '/api/mods/file/towers/../../outside/secret.json',
      '/api/mods/file/%2e%2e/outside/secret.json',
      '/api/mods/file/..%2Foutside%2Fsecret.json',
      '/api/mods/file/..%5Coutside%5Csecret.json',
      '/api/mods/file/towers\\..\\..\\outside\\secret.json',
      '/api/mods/file/C:/Windows/win.ini',
      '/api/mods/file/C%3A%5CWindows%5Cwin.ini',
      '/api/mods/file//server/share/secret.json',
      '/api/mods/file/%5C%5Cserver%5Cshare%5Csecret.json',
      '/api/mods/file/towers/KOAK/model.glb:stream',
      '/api/mods/file/towers/KOAK/model.glb%3A%3A%24DATA',
      '/api/mods/file/towers/CON.glb',
      '/api/mods/file/towers/con',
      '/api/mods/file/towers/LPT1.json',
      '/api/mods/file/towers/CON%20.glb',
      '/api/mods/file/towers/nul%20%20.json',
      '/api/mods/file/towers/con.',
      '/api/mods/file/tc3d-mod-ksfo/.git/config',
      '/api/mods/file/towers/KOAK/model.glb.',
      '/api/mods/file/towers/KOAK/model.glb%20',
      '/api/mods/file/towers/KOAK/%00model.glb',
      '/api/mods/file/towers/KOAK/model%3F.glb',
      '/api/mods/file/towers/KOAK/notes.txt',
      '/api/mods/file/towers/./KOAK/model.glb',
      '/api/mods/file/towers//KOAK/model.glb',
      '/api/mods/file/%E0%A4%A',
      '/api/mods/file/towers/link/secret.json',
      '/api/mods/aircraft/../towers/KOAK/model.glb',
    ]
    for (const path of refused) {
      const reply = await send(port, path)
      expect({ path, status: reply.status }).toEqual({ path, status: 403 })
      expect(reply.body).not.toMatch(/OUTSIDE-SECRET|remote "origin"/)
    }

    const dangling = await send(port, '/api/mods/file/towers/dangling/secret.json')
    expect([403, 404]).toContain(dangling.status)
    expect((await send(port, '/api/mods/file/towers/KOAK/missing.glb')).status).toBe(404)

    const discovered = JSON.parse((await send(port, '/api/mods/discover')).body)
    expect(discovered).toEqual([
      {
        id: 'mods/tc3d-mod-ksfo/tower/ksfo',
        path: 'mods/tc3d-mod-ksfo/tower/KSFO',
        modType: 'tower',
        problem: null,
        isGitRepo: true,
        repoName: 'tc3d-mod-ksfo',
        official: false,
      },
      { id: 'mods/towers/koak', path: 'mods/towers/KOAK', modType: 'tower', problem: null, isGitRepo: false, repoName: null, official: false },
      {
        id: 'mods/.official/koak',
        path: `mods/.official/KOAK/${SCENERY_VERSION}`,
        modType: 'scenery',
        problem: null,
        isGitRepo: false,
        repoName: null,
        official: true,
      },
      {
        id: 'mods/.official/ksfo',
        path: `mods/.official/KSFO/${SCENERY_VERSION}`,
        modType: 'scenery',
        problem: null,
        isGitRepo: false,
        repoName: null,
        official: true,
      },
    ])
  })

  it('discoversSceneryByItsExplicitType', async () => {
    const manifests: Record<string, unknown> = {
      KSFO: { type: 'scenery', airport: 'KSFO', models: [] },
      boat: { type: 'boat', airport: 'KSFO' },
      untyped: { airport: 'KSFO', models: [] },
    }
    for (const [name, manifest] of Object.entries(manifests)) {
      mkdirSync(join(fixture.modsRoot, 'scenery', name), { recursive: true })
      writeFileSync(join(fixture.modsRoot, 'scenery', name, 'manifest.json'), JSON.stringify(manifest))
    }
    const port = await listen(options())
    const discovered: DiscoveredMod[] = JSON.parse((await send(port, '/api/mods/discover')).body)
    expect(discovered.filter((mod) => mod.id.startsWith('mods/scenery/')).map((mod) => [mod.path, mod.modType, mod.problem])).toEqual([
      ['mods/scenery/KSFO', 'scenery', null],
      ['mods/scenery/boat', 'unknown', 'unknownType'],
      ['mods/scenery/untyped', 'unknown', 'missingType'],
    ])
  })

  it('listsOfficialSceneryAfterUserModsAndServesItsFiles', async () => {
    const logger = silentLogger()
    const port = await listen(options({ logger }))
    const discovered = JSON.parse((await send(port, '/api/mods/discover')).body) as { id: string; official: boolean }[]
    expect(discovered.filter((mod) => mod.official)).toEqual([
      {
        id: 'mods/.official/koak',
        path: `mods/.official/KOAK/${SCENERY_VERSION}`,
        modType: 'scenery',
        problem: null,
        isGitRepo: false,
        repoName: null,
        official: true,
      },
      {
        id: 'mods/.official/ksfo',
        path: `mods/.official/KSFO/${SCENERY_VERSION}`,
        modType: 'scenery',
        problem: null,
        isGitRepo: false,
        repoName: null,
        official: true,
      },
    ])
    expect(discovered.slice(0, 2).map((mod) => mod.id)).toEqual(['mods/tc3d-mod-ksfo/tower/ksfo', 'mods/towers/koak'])

    const manifest = await send(port, `/api/mods/file/.official/KSFO/${SCENERY_VERSION}/manifest.json`)
    expect(manifest.status).toBe(200)
    expect(manifest.headers['content-type']).toMatch(/application\/json/)
    expect(manifest.headers['cache-control']).toBe('no-store')
    expect(JSON.parse(manifest.body)).toEqual({
      type: 'scenery',
      airport: 'KSFO',
      version: SCENERY_VERSION,
      models: [{ id: 'tower', modelFile: 'tower.glb', role: 'tower' }],
    })
    const glb = await send(port, `/api/mods/file/.official/KSFO/${SCENERY_VERSION}/tower.glb`)
    expect(glb.status).toBe(200)
    expect(glb.headers['content-type']).toBe('model/gltf-binary')
    expect(glb.body).toBe('ksfo-official-glb')
    expect((await send(port, `/api/mods/file/.official/KOAK/${SCENERY_VERSION}/tower.glb`)).body).toBe('koak-official-glb')

    const health = await send(port, '/api/dev-health')
    expect(JSON.parse(health.body)).toEqual({
      settings: 'found',
      ionToken: true,
      modsRoot: 'found',
      sceneryRoot: 'found',
    })
    expect(`${manifest.body}${glb.body}${health.body}${allLoggedText(logger)}`).not.toMatch(/tc3d-devapi-/)
  })

  it('servesOfficialSceneryOnlyAtItsManifestsVersion', async () => {
    const version = '2.4.0'
    writeFileSync(
      join(fixture.sceneryRoot, 'KOAK', 'manifest.json'),
      JSON.stringify({
        type: 'scenery',
        airport: 'KOAK',
        version,
        models: [{ id: 'tower', modelFile: 'tower.glb', role: 'tower' }],
      }),
    )
    const port = await listen(options())
    const discovered = JSON.parse((await send(port, '/api/mods/discover')).body) as { id: string; path: string }[]
    expect(discovered.filter((mod) => mod.id.startsWith('mods/.official/')).map((mod) => mod.path)).toEqual([
      `mods/.official/KOAK/${version}`,
      `mods/.official/KSFO/${SCENERY_VERSION}`,
    ])
    const served = await send(port, `/api/mods/file/.official/KOAK/${version}/tower.glb`)
    expect({ status: served.status, body: served.body }).toEqual({ status: 200, body: 'koak-official-glb' })
    for (const refusedVersion of ['1', SCENERY_VERSION, '2.4.1']) {
      const path = `/api/mods/file/.official/KOAK/${refusedVersion}/tower.glb`
      const reply = await send(port, path)
      expect({ path, status: reply.status }).toEqual({ path, status: 403 })
      expect(reply.body).not.toMatch(/koak-official-glb/)
    }
  })

  it('leavesOutAndRefusesOfficialSceneryWithoutAnAllowedVersion', async () => {
    const manifests: Record<string, Record<string, unknown>> = {
      KSEA: { type: 'scenery', airport: 'KSEA', models: [{ id: 'tower', modelFile: 'tower.glb', role: 'tower' }] },
      KPDX: {
        type: 'scenery',
        airport: 'KPDX',
        version: '3',
        models: [{ id: 'tower', modelFile: 'tower.glb', role: 'tower' }],
      },
    }
    for (const [code, manifest] of Object.entries(manifests)) {
      const folder = join(fixture.sceneryRoot, code)
      mkdirSync(folder, { recursive: true })
      writeFileSync(join(folder, 'manifest.json'), JSON.stringify(manifest))
      writeFileSync(join(folder, 'tower.glb'), `${code}-glb`)
    }
    const logger = silentLogger()
    const port = await listen(options({ logger }))
    const discovered = JSON.parse((await send(port, '/api/mods/discover')).body) as { id: string }[]
    for (const code of Object.keys(manifests)) {
      expect(discovered.some((mod) => mod.id === `mods/.official/${code.toLowerCase()}`)).toBe(false)
      for (const version of ['1', SCENERY_VERSION, '3']) {
        const path = `/api/mods/file/.official/${code}/${version}/tower.glb`
        const reply = await send(port, path)
        expect({ path, status: reply.status }).toEqual({ path, status: 403 })
        expect(reply.body).not.toMatch(new RegExp(`${code}-glb`))
      }
      expect(allLoggedText(logger)).toContain(`skipping scenery folder ${code}: its manifest has no allowed version`)
    }
  })

  it('listsAndServesOnlyUserModsWithoutSceneryRoot', async () => {
    const port = await listen(options({ sceneryRoot: null }))
    const discovered = JSON.parse((await send(port, '/api/mods/discover')).body) as { id: string; official: boolean }[]
    expect(discovered.map((mod) => mod.id)).toEqual(['mods/tc3d-mod-ksfo/tower/ksfo', 'mods/towers/koak'])
    expect(discovered.every((mod) => mod.official === false)).toBe(true)
    expect((await send(port, `/api/mods/file/.official/KSFO/${SCENERY_VERSION}/manifest.json`)).status).toBe(404)
    expect(JSON.parse((await send(port, '/api/dev-health')).body).sceneryRoot).toBe('missing')
  })

  it('refusesEveryOfficialSpellingButTheExactOne', async () => {
    const port = await listen(options())
    const v = SCENERY_VERSION
    const refused = [
      `/api/mods/file/.official/KSFO/${v}/notes.txt`,
      `/api/mods/file/.official/KSFO/${v}/notes.json`,
      `/api/mods/file/.official/KSFO/${v}/manifest.json.bak`,
      '/api/mods/file/.official/KSFO/1/manifest.json',
      '/api/mods/file/.official/KSFO/1.0.0/manifest.json',
      '/api/mods/file/.official/KSFO/2/manifest.json',
      '/api/mods/file/.official/KSFO/0/manifest.json',
      '/api/mods/file/.official/KSFO/01/manifest.json',
      `/api/mods/file/.official/ksfo/${v}/manifest.json`,
      `/api/mods/file/.official/KSFO/${v}/tower.GLB`,
      `/api/mods/file/.official%2FKSFO%2F${v}%2Fmanifest.json`,
      `/api/mods/file/.official%2fKSFO%2f${v}%2ftower.glb`,
      `/api/mods/file/.official/KSFO%2F${v}%2Fmanifest.json`,
      `/api/mods/file/.official/KSFO/${v}/manifest%2Ejson`,
      `/api/mods/file/.official/KSFO/${v}/%2e%2e/manifest.json`,
      `/api/mods/file/.official/KSFO/${v}/..%2F..%2F..%2Ftowers%2FKOAK%2Fmanifest.json`,
      `/api/mods/file/.official/KSFO/${v}/../../towers/KOAK/model.glb`,
      `/api/mods/file/.official/KSFO/${v}/tower.glb/extra`,
      `/api/mods/file/.official/KSFO/${v}`,
      '/api/mods/file/.official/KSFO',
      '/api/mods/file/.official',
      '/api/mods/file/.official/',
      `/api/mods/file/.official//KSFO/${v}/manifest.json`,
      `/api/mods/file/.Official/KSFO/${v}/manifest.json`,
      `/api/mods/file/.official/KSFO/${v}/manifest.json%00`,
    ]
    for (const path of refused) {
      const reply = await send(port, path)
      expect({ path, status: reply.status }).toEqual({ path, status: 403 })
      expect(reply.body).not.toMatch(/ksfo-official-glb|koak-official-glb|tc3d-devapi-/)
    }
  })

  it('servesNothingFromIncompleteOrLinkedOfficialScenery', async () => {
    const logger = silentLogger()
    const port = await listen(options({ logger }))
    const missing = [
      `/api/mods/file/.official/KJFK/${SCENERY_VERSION}/manifest.json`,
      `/api/mods/file/.official/KJFK/${SCENERY_VERSION}/tower.glb`,
      `/api/mods/file/.official/KDEN/${SCENERY_VERSION}/manifest.json`,
      `/api/mods/file/.official/KDEN/${SCENERY_VERSION}/tower.glb`,
      `/api/mods/file/.official/KLAX/${SCENERY_VERSION}/manifest.json`,
      `/api/mods/file/.official/KLAX/${SCENERY_VERSION}/tower.glb`,
      `/api/mods/file/.official/KSFO/${SCENERY_VERSION}/missing.glb`,
    ]
    for (const path of missing) {
      const reply = await send(port, path)
      expect({ path, status: reply.status }).toEqual({ path, status: 404 })
      expect(reply.body).not.toMatch(/ksfo-official-glb|kden-glb|klax-glb|tc3d-devapi-/)
    }
    const discovered = JSON.parse((await send(port, '/api/mods/discover')).body) as { id: string }[]
    expect(discovered.filter((mod) => mod.id.startsWith('mods/.official/')).map((mod) => mod.id)).toEqual([
      'mods/.official/koak',
      'mods/.official/ksfo',
    ])
    const logged = allLoggedText(logger)
    for (const skipped of ['KJFK', 'KDEN', 'KLAX', 'notes']) expect(logged).toContain(skipped)
    expect(logged).not.toMatch(/tc3d-devapi-/)
  })

  it('logsAnUnreadableSceneryRootOnceAndListsUserMods', async () => {
    for (const method of ['lstatSync', 'readdirSync'] as const) {
      const logger = silentLogger()
      const port = await listen(options({ logger }))
      const reply = await withUnreadable(method, fixture.sceneryRoot, () => send(port, '/api/mods/discover'))
      expect({ method, status: reply.status }).toEqual({ method, status: 200 })
      const discovered = JSON.parse(reply.body) as { id: string; official: boolean }[]
      expect({ method, ids: discovered.map((mod) => mod.id) }).toEqual({
        method,
        ids: ['mods/tc3d-mod-ksfo/tower/ksfo', 'mods/towers/koak'],
      })
      expect(discovered.every((mod) => mod.official === false)).toBe(true)
      const warnings = logger.warn.mock.calls.map(([message]) => message)
      expect({ method, warnings }).toEqual({
        method,
        warnings: ['[dev-api] skipping the scenery root: it could not be read'],
      })
      expect(allLoggedText(logger)).not.toContain(fixture.dir)
      expect(allLoggedText(logger)).not.toMatch(/tc3d-devapi-/)
    }
  })

  it('logsAnUnreadableAirportFolderOnceAndListsOtherAirportsAndUserMods', async () => {
    const cases = [
      { name: 'folder', method: 'lstatSync' as const, target: join(fixture.sceneryRoot, 'KOAK') },
      { name: 'manifest', method: 'readFileSync' as const, target: join(fixture.sceneryRoot, 'KOAK', 'manifest.json') },
    ]
    for (const { name, method, target } of cases) {
      const logger = silentLogger()
      const port = await listen(options({ logger }))
      const reply = await withUnreadable(method, target, () => send(port, '/api/mods/discover'))
      expect({ name, status: reply.status }).toEqual({ name, status: 200 })
      const discovered = JSON.parse(reply.body) as { id: string }[]
      expect({ name, ids: discovered.map((mod) => mod.id) }).toEqual({
        name,
        ids: ['mods/tc3d-mod-ksfo/tower/ksfo', 'mods/towers/koak', 'mods/.official/ksfo'],
      })
      const warnings = logger.warn.mock.calls.map(([message]) => message).filter((message) => message.includes('KOAK'))
      expect({ name, warnings }).toEqual({
        name,
        warnings: ['[dev-api] skipping scenery folder KOAK: it could not be read'],
      })
      expect(allLoggedText(logger)).not.toContain(fixture.dir)
      expect(allLoggedText(logger)).not.toMatch(/tc3d-devapi-/)
    }
  })

  it('answers404ForAnOfficialFileItCannotRead', async () => {
    const root = fixture.sceneryRoot
    const manifestPath = `/api/mods/file/.official/KSFO/${SCENERY_VERSION}/manifest.json`
    const towerPath = `/api/mods/file/.official/KSFO/${SCENERY_VERSION}/tower.glb`
    const cases = [
      { name: 'root', method: 'lstatSync' as const, target: root, path: manifestPath },
      { name: 'airport', method: 'lstatSync' as const, target: join(root, 'KSFO'), path: towerPath },
      { name: 'file', method: 'lstatSync' as const, target: join(root, 'KSFO', 'tower.glb'), path: towerPath },
      {
        name: 'manifest',
        method: 'readFileSync' as const,
        target: join(root, 'KSFO', 'manifest.json'),
        path: manifestPath,
      },
    ]
    const port = await listen(options())
    for (const { name, method, target, path } of cases) {
      const reply = await withUnreadable(method, target, () => send(port, path))
      expect({ name, status: reply.status }).toEqual({ name, status: 404 })
      expect(reply.body).not.toMatch(/ksfo-official-glb|"models"|tc3d-devapi-/)
    }
  })

  it('countsAJunctionInPlaceOfTheSceneryRootAsMissing', async () => {
    const link = join(fixture.dir, 'scenery-link')
    symlinkSync(fixture.sceneryRoot, link, 'junction')
    const repo = join(fixture.dir, 'serving-tree')
    const spellings = [
      link,
      `${link}${sep}`,
      devSceneryRoot({ TC3D_SCENERY_DIR: link }, repo),
      join(fixture.dir, 'scenery-link', '..', 'scenery-link'),
    ]
    for (const sceneryRoot of spellings) {
      const port = await listen(options({ sceneryRoot }))
      const discovered = JSON.parse((await send(port, '/api/mods/discover')).body) as { id: string }[]
      expect({ sceneryRoot, ids: discovered.map((mod) => mod.id) }).toEqual({
        sceneryRoot,
        ids: ['mods/tc3d-mod-ksfo/tower/ksfo', 'mods/towers/koak'],
      })
      for (const file of ['manifest.json', 'tower.glb']) {
        const reply = await send(port, `/api/mods/file/.official/KSFO/${SCENERY_VERSION}/${file}`)
        expect({ sceneryRoot, file, status: reply.status }).toEqual({ sceneryRoot, file, status: 404 })
        expect(reply.body).not.toMatch(/ksfo-official-glb|tc3d-devapi-/)
      }
    }
  })

  it('sceneryRootComesFromEnvOrTheServingTree', () => {
    const repo = join(fixture.dir, 'serving-tree')
    expect(devSceneryRoot({}, repo)).toBe(join(repo, 'scenery'))
    expect(devSceneryRoot({ TC3D_SCENERY_DIR: '' }, repo)).toBe(join(repo, 'scenery'))
    expect(devSceneryRoot({ TC3D_SCENERY_DIR: '   ' }, repo)).toBe(join(repo, 'scenery'))
    expect(devSceneryRoot({ TC3D_SCENERY_DIR: fixture.sceneryRoot }, repo)).toBe(resolve(fixture.sceneryRoot))
  })

  it('towerPositionOverridesListsOnlyTheUsersFolder', async () => {
    writeFileSync(join(fixture.modsRoot, 'tower-positions', 'EGLL.JSON'), '{}')
    writeFileSync(join(fixture.modsRoot, 'tower-positions', 'notes.txt'), 'notes')
    const reply = await send(await listen(options()), '/api/tower-position-overrides')
    expect(reply.status).toBe(200)
    expect(JSON.parse(reply.body)).toEqual(['EGLL', 'KOAK'])

    for (const modsRoot of [join(fixture.dir, 'no-such-mods'), null]) {
      const empty = await send(await listen(options({ modsRoot })), '/api/tower-position-overrides')
      expect(empty.status).toBe(200)
      expect(JSON.parse(empty.body)).toEqual([])
    }
  })

  it('missingModsRootListsEmpty', async () => {
    for (const modsRoot of [join(fixture.dir, 'no-such-mods'), null]) {
      const port = await listen(options({ modsRoot, sceneryRoot: null }))
      const discover = await send(port, '/api/mods/discover')
      expect(discover.status).toBe(200)
      expect(JSON.parse(discover.body)).toEqual([])
      expect((await send(port, '/api/mods/file/towers/KOAK/manifest.json')).status).toBe(404)
      expect(JSON.parse((await send(port, '/api/tower-positions')).body)).toEqual({
        KOAK: { source: 'bundled' },
        KSJC: { source: 'bundled' },
        KLAX: { source: 'bundled' },
      })
      expect(JSON.parse((await send(port, '/api/dev-health')).body)).toEqual({
        settings: 'found',
        ionToken: true,
        modsRoot: 'missing',
        sceneryRoot: 'missing',
      })
    }
  })

  it('towerPositionsAndAirportSurfacesMatchTheDesktopServer', async () => {
    const port = await listen(options())
    expect(JSON.parse((await send(port, '/api/tower-positions')).body)).toEqual({
      KOAK: { source: 'user' },
      KSJC: { source: 'legacy' },
      KLAX: { source: 'bundled' },
    })
    const surfaces = await send(port, '/api/airport-surfaces')
    expect(surfaces.status).toBe(200)
    expect(surfaces.headers['content-type']).toMatch(/application\/json/)
    expect(JSON.parse(surfaces.body)).toEqual({ KOAK: [] })
    const aerodromes = await send(port, '/api/aerodromes')
    expect(aerodromes.status).toBe(200)
    expect(aerodromes.headers['content-type']).toMatch(/application\/json/)
    expect(JSON.parse(aerodromes.body)).toEqual({ airports: {} })
  })

  it('devHealthReportsOnlyFlags', async () => {
    const port = await listen(options())
    const health = await send(port, '/api/dev-health')
    expect(health.status).toBe(200)
    expect(JSON.parse(health.body)).toEqual({
      settings: 'found',
      ionToken: true,
      modsRoot: 'found',
      sceneryRoot: 'found',
    })
    rmSync(fixture.settingsFile)
    expect(JSON.parse((await send(port, '/api/dev-health')).body)).toEqual({
      settings: 'missing',
      ionToken: false,
      modsRoot: 'found',
      sceneryRoot: 'found',
    })
  })

  it('proxyRefusesNonMetarUrls', async () => {
    const upstream = fetchSpy(() => new Response('METAR KSFO', { status: 200, headers: { 'content-type': 'text/plain', 'set-cookie': 'a=b' } }))
    const port = await listen(options({ fetch: upstream }))
    const refused = [
      'https://evil.example/',
      'https://aviationweather.gov.evil.example/api/data/metar?ids=KSFO',
      'https://sub.aviationweather.gov/api/data/metar?ids=KSFO',
      'http://aviationweather.gov/api/data/metar?ids=KSFO',
      'https://user:pw@aviationweather.gov/api/data/metar?ids=KSFO',
      'https://aviationweather.gov:8443/api/data/metar?ids=KSFO',
      'https://aviationweather.gov/api/data/taf?ids=KSFO',
      'https://aviationweather.gov/api/data/metar/../taf?ids=KSFO',
      'https://aviationweather.gov/api/data/metar?ids=KSFO&callback=x',
      'https://data.vatsim.net/v3/vatsim-data.json',
      'https://raw.githubusercontent.com/x/y/z.json',
      'not a url',
    ]
    for (const url of refused) {
      const reply = await send(port, `/api/proxy?url=${encodeURIComponent(url)}`)
      expect({ url, status: reply.status }).toEqual({ url, status: 403 })
    }
    expect((await send(port, '/api/proxy')).status).toBe(400)
    expect(upstream).not.toHaveBeenCalled()

    const allowed = 'https://aviationweather.gov/api/data/metar?ids=KSFO,KOAK&format=json&hours=24'
    const reply = await send(port, `/api/proxy?url=${encodeURIComponent(allowed)}`, {
      headers: { cookie: 'session=1', authorization: 'Bearer x' },
    })
    expect(reply.status).toBe(200)
    expect(reply.body).toBe('METAR KSFO')
    expect(reply.headers['set-cookie']).toBeUndefined()
    expect(upstream).toHaveBeenCalledTimes(1)
    const [target, init] = upstream.mock.calls[0]
    expect(String(target)).toBe(allowed)
    expect(init?.redirect).toBe('manual')
    expect(JSON.stringify(init?.headers ?? {})).not.toMatch(/session|Bearer/)
  })

  it('proxyDoesNotFollowRedirects', async () => {
    const upstream = fetchSpy(() => new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/' } }))
    const port = await listen(options({ fetch: upstream }))
    const url = 'https://aviationweather.gov/api/data/metar?ids=KSFO&format=json'
    const reply = await send(port, `/api/proxy?url=${encodeURIComponent(url)}`)
    expect(reply.status).toBe(502)
    expect(reply.headers.location).toBeUndefined()
    expect(upstream).toHaveBeenCalledTimes(1)
    expect(upstream.mock.calls[0][1]?.redirect).toBe('manual')
  })

  it('proxyAnswersOnlyJsonMetarAsJson', async () => {
    const upstream = fetchSpy(() => new Response('<script>alert(1)</script>', { status: 200, headers: { 'content-type': 'text/html' } }))
    const port = await listen(options({ fetch: upstream }))
    const metar = 'https://aviationweather.gov/api/data/metar'
    for (const query of ['ids=KSFO', 'ids=KSFO&format=raw', 'ids=KSFO&format=xml', 'ids=KSFO&format=json&format=html', 'ids=KSFO&format=JSON']) {
      const reply = await send(port, `/api/proxy?url=${encodeURIComponent(`${metar}?${query}`)}`)
      expect({ query, status: reply.status }).toEqual({ query, status: 403 })
    }
    expect(upstream).not.toHaveBeenCalled()

    const reply = await send(port, `/api/proxy?url=${encodeURIComponent(`${metar}?ids=KSFO&format=json`)}`)
    expect(reply.status).toBe(200)
    expect(reply.headers['content-type']).toMatch(/^application\/json/)
    expect(reply.headers['x-content-type-options']).toBe('nosniff')
  })

  it('refusesNavigationAndCrossSiteOnEveryRoute', async () => {
    const port = await listen(options())
    const refused = [
      { 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'none' },
      { 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
      { 'sec-fetch-mode': 'cors', 'sec-fetch-site': 'cross-site' },
      { 'sec-fetch-mode': 'no-cors', 'sec-fetch-site': 'cross-site' },
    ]
    const routes: [string, number][] = [
      ['/api/dev-health', 200],
      ['/api/mods/discover', 200],
    ]
    for (const [path, served] of routes) {
      for (const headers of refused) {
        const reply = await send(port, path, { headers })
        expect({ path, headers, status: reply.status }).toEqual({ path, headers, status: 403 })
        expect(reply.headers['content-type']).toMatch(/application\/json/)
      }
      // A request without fetch metadata (Node fetch, curl) is still served.
      expect({ path, status: (await send(port, path)).status }).toEqual({ path, status: served })
    }
    expect((await send(port, '/api/dev-health', { headers: SAME_ORIGIN })).status).toBe(200)
  })

  it('bodyStreamErrorGives500AndServerKeepsAnswering', async () => {
    const logger = silentLogger()
    const handler = createDevApiHandler(options({ logger }))
    const body = Object.assign(new PassThrough(), {
      method: 'POST',
      url: '/api/log',
      headers: { host: 'localhost:5174' },
      socket: { remoteAddress: '10.0.0.5', localPort: 5174 },
    })
    const res = fakeResponse()
    const handled = handler(body as unknown as IncomingMessage, res as unknown as ServerResponse, vi.fn())
    body.write('partial')
    body.destroy(new Error('connection reset'))
    await expect(handled).resolves.toBeUndefined()
    expect(res.statusCode).toBe(500)
    expect(JSON.parse(res.body)).toEqual({ error: 'The dev API failed to answer' })

    const settled: Promise<void>[] = []
    let arrived: () => void = () => {}
    const firstArrived = new Promise<void>((done) => {
      arrived = done
    })
    const real = createDevApiHandler(options({ logger }))
    const server = createServer((req, reply) => {
      settled.push(real(req, reply, () => reply.end()))
      arrived()
    })
    servers.push(server)
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    const port = (server.address() as AddressInfo).port
    const socket = connect(port, '127.0.0.1')
    socket.on('error', () => {})
    socket.write(`POST /api/log HTTP/1.1\r\nHost: evil.example:${port}\r\nContent-Length: 1000\r\n\r\npartial`)
    await firstArrived
    socket.destroy()
    await expect(settled[0]).resolves.toBeUndefined()
    expect((await send(port, '/api/dev-health')).status).toBe(200)
    expect(allLoggedText(logger)).not.toMatch(/evil|partial|SECRET-/)
  })

  it('modSubfolderRoutesStayInTheirSubfolder', async () => {
    mkdirSync(join(fixture.modsRoot, 'aircraft', 'A320'), { recursive: true })
    writeFileSync(join(fixture.modsRoot, 'aircraft', 'A320', 'model.glb'), 'a320-bytes')
    const port = await listen(options())
    expect((await send(port, '/api/mods/aircraft/A320/model.glb')).body).toBe('a320-bytes')
    for (const path of [
      '/api/mods/aircraft/..%2Ftowers%2FKOAK%2Fmodel.glb',
      '/api/mods/aircraft/../towers/KOAK/model.glb',
      '/api/mods/aircraft/..%5Ctowers%5CKOAK%5Cmodel.glb',
    ]) {
      expect({ path, status: (await send(port, path)).status }).toEqual({ path, status: 403 })
    }

    // A subfolder that is itself a link out of the mods root serves nothing from where it leads.
    rmSync(join(fixture.modsRoot, 'aircraft'), { recursive: true })
    symlinkSync(fixture.outside, join(fixture.modsRoot, 'aircraft'), 'junction')
    const linked = await send(port, '/api/mods/aircraft/secret.json')
    expect(linked.status).toBe(403)
    expect(linked.body).not.toContain('OUTSIDE-SECRET')
  })

  it('towerPositionsSkipLinksOutOfTheModsRoot', async () => {
    rmSync(join(fixture.modsRoot, 'tower-positions'), { recursive: true })
    symlinkSync(fixture.outside, join(fixture.modsRoot, 'tower-positions'), 'junction')
    const port = await listen(options())
    const reply = await send(port, '/api/tower-positions')
    expect(reply.body).not.toContain('OUTSIDE-SECRET')
    expect(JSON.parse(reply.body)).toEqual({
      KOAK: { source: 'bundled' },
      KSJC: { source: 'legacy' },
      KLAX: { source: 'bundled' },
    })
  })

  it('ionForwarderAddsTheTokenOnlyUpstream', async () => {
    const logger = silentLogger()
    const endpoint = { type: 'TERRAIN', url: 'https://assets.ion.cesium.com/1/', accessToken: 'per-asset-token' }
    const upstream = fetchSpy(() => new Response(JSON.stringify(endpoint), { status: 200, headers: { 'content-type': 'application/json' } }))
    const port = await listen(options({ fetch: upstream, logger }))

    const reply = await send(port, `/api/ion/v1/assets/1/endpoint?access_token=${ION_PLACEHOLDER}&v=2`, { headers: SAME_ORIGIN })
    expect(reply.status).toBe(200)
    expect(JSON.parse(reply.body)).toEqual(endpoint)
    expect(reply.headers['cache-control']).toBe('no-store')
    const [target, init] = upstream.mock.calls[0]
    expect(String(target)).toBe('https://api.cesium.com/v1/assets/1/endpoint?v=2')
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer SECRET-ion')
    expect(init?.redirect).toBe('manual')
    expect(allLoggedText(logger)).not.toMatch(/SECRET-/)

    expect((await send(port, '/api/ion/v1/assets/1/endpoint')).status).toBe(403)
    for (const path of ['/api/ion/v1/me', '/api/ion/v1/assets/1a/endpoint', '/api/ion/v1/assets/1/endpoint/x', '/api/ion/']) {
      const other = await send(port, path, { headers: SAME_ORIGIN })
      expect({ path, status: other.status }).toEqual({ path, status: 404 })
    }
    expect(upstream).toHaveBeenCalledTimes(1)
  })

  it('ionForwarderPassesRefusalsAndHidesAnEchoedToken', async () => {
    let body = '{"code":"InvalidCredentials","message":"Invalid access token"}'
    let status = 401
    const upstream = fetchSpy(() => new Response(body, { status, headers: { 'content-type': 'application/json' } }))
    const port = await listen(options({ fetch: upstream }))
    const path = '/api/ion/v1/assets/2/endpoint'

    const refused = await send(port, path, { headers: SAME_ORIGIN })
    expect(refused.status).toBe(401)
    expect(JSON.parse(refused.body).code).toBe('InvalidCredentials')

    body = '{"message":"token SECRET-ion is invalid"}'
    status = 400
    const echoed = await send(port, path, { headers: SAME_ORIGIN })
    expect(echoed.status).toBe(502)
    expect(echoed.body).not.toMatch(/SECRET-/)

    writeFileSync(fixture.settingsFile, JSON.stringify({ ...STORED_SETTINGS, cesiumIonToken: '' }))
    const calls = upstream.mock.calls.length
    expect((await send(port, path, { headers: SAME_ORIGIN })).status).toBe(401)
    expect(upstream).toHaveBeenCalledTimes(calls)
  })

  it('unknownApiIs404', async () => {
    const port = await listen(options())
    for (const path of ['/api/nope', '/api/vmr-rules', '/api/msfs/index', '/api/mods/aircraft', '/api']) {
      const reply = await send(port, path)
      expect({ path, status: reply.status }).toEqual({ path, status: 404 })
      expect(reply.headers['content-type']).toMatch(/application\/json/)
    }
    const posted = await send(port, '/api/realtraffic/auth', { method: 'POST', body: '{}' })
    const unknown = await send(port, '/api/nope', { method: 'POST', body: '{}' })
    expect(posted.status).toBe(405)
    expect({ status: posted.status, body: posted.body }).toEqual({ status: unknown.status, body: unknown.body })
    expect((await send(port, '/index.html')).status).toBe(299)
    expect((await send(port, '/apix')).status).toBe(299)

    const handler = createDevApiHandler(options())
    const next = vi.fn()
    const res = fakeResponse()
    await handler(fakeRequest('10.0.0.5', '/api/nope'), res as unknown as ServerResponse, next)
    expect(res.statusCode).toBe(403)
    expect(next).not.toHaveBeenCalled()
  })

  it('refusesApiWebSockets', async () => {
    const port = await listen(options())
    for (const path of ['/api/observations/ws', '/api/presence']) {
      const outcome = await new Promise<string>((done) => {
        const req = request({
          host: '127.0.0.1',
          port,
          path,
          headers: { host: `localhost:${port}`, connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==' },
        })
        req.on('upgrade', () => done('upgraded'))
        req.on('response', (res) => done(`response ${res.statusCode}`))
        req.on('error', () => done('closed'))
        req.end()
      })
      expect({ path, outcome }).toEqual({ path, outcome: 'closed' })
    }
  })

  it('ionTokenOptionCaseTable', async () => {
    const endpoint = { type: 'TERRAIN', url: 'https://assets.ion.cesium.com/1/', accessToken: 'per-asset-token' }
    const rows: {
      name: string
      content: string | null
      options: (string | null)[]
      settingsStatus: string
      healthIon: boolean[]
      globalStatus: number
      globalToken: string | null
      forwardStatus: number
      bearer: string | null
    }[] = [
      {
        name: 'found, token, null',
        content: JSON.stringify(STORED_SETTINGS),
        options: [null],
        settingsStatus: 'found',
        healthIon: [true],
        globalStatus: 200,
        globalToken: ION_PLACEHOLDER,
        forwardStatus: 200,
        bearer: 'SECRET-ion',
      },
      {
        name: 'found, token, set',
        content: JSON.stringify(STORED_SETTINGS),
        options: ['SECRET-env'],
        settingsStatus: 'found',
        healthIon: [true],
        globalStatus: 200,
        globalToken: ION_PLACEHOLDER,
        forwardStatus: 200,
        bearer: 'SECRET-env',
      },
      {
        name: 'found, blank, set',
        content: JSON.stringify({ ...STORED_SETTINGS, cesiumIonToken: '' }),
        options: ['SECRET-env'],
        settingsStatus: 'found',
        healthIon: [true],
        globalStatus: 200,
        globalToken: ION_PLACEHOLDER,
        forwardStatus: 200,
        bearer: 'SECRET-env',
      },
      {
        name: 'missing, null',
        content: null,
        options: [null],
        settingsStatus: 'missing',
        healthIon: [false],
        globalStatus: 200,
        globalToken: '',
        forwardStatus: 401,
        bearer: null,
      },
      {
        name: 'missing, set',
        content: null,
        options: ['SECRET-env'],
        settingsStatus: 'missing',
        healthIon: [true],
        globalStatus: 200,
        globalToken: ION_PLACEHOLDER,
        forwardStatus: 200,
        bearer: 'SECRET-env',
      },
      {
        name: 'unreadable, null or set',
        content: '{"cesiumIonToken":',
        options: [null, 'SECRET-env'],
        settingsStatus: 'unreadable',
        healthIon: [false, true],
        globalStatus: 500,
        globalToken: null,
        forwardStatus: 500,
        bearer: null,
      },
    ]
    for (const row of rows) {
      for (let index = 0; index < row.options.length; index++) {
        const name = `${row.name} #${index}`
        if (row.content === null) rmSync(fixture.settingsFile, { force: true })
        else writeFileSync(fixture.settingsFile, row.content)
        const logger = silentLogger()
        const upstream = fetchSpy(
          () => new Response(JSON.stringify(endpoint), { status: 200, headers: { 'content-type': 'application/json' } }),
        )
        const port = await listen(options({ fetch: upstream, logger, ionToken: row.options[index] }))

        const health = await send(port, '/api/dev-health')
        expect({ name, health: JSON.parse(health.body) }).toEqual({
          name,
          health: { settings: row.settingsStatus, ionToken: row.healthIon[index], modsRoot: 'found', sceneryRoot: 'found' },
        })

        const settings = await send(port, '/api/global-settings', { headers: SAME_ORIGIN })
        expect({ name, status: settings.status }).toEqual({ name, status: row.globalStatus })
        expect(settings.body).not.toMatch(/SECRET-/)
        if (row.globalStatus === 200) {
          const view = JSON.parse(settings.body) as Record<string, unknown>
          expect({ name, token: view.cesiumIonToken }).toEqual({ name, token: row.globalToken })
          if (row.settingsStatus === 'found') expect({ name, backend: view.renderingBackend }).toEqual({ name, backend: 'd3d11' })
          else expect({ name, view }).toEqual({ name, view: { cesiumIonToken: row.globalToken } })
        }

        const callsBefore = upstream.mock.calls.length
        const forwarded = await send(port, '/api/ion/v1/assets/1/endpoint', { headers: SAME_ORIGIN })
        expect({ name, status: forwarded.status }).toEqual({ name, status: row.forwardStatus })
        expect(forwarded.body).not.toMatch(/SECRET-/)
        if (row.bearer === null) {
          expect({ name, upstreamCalls: upstream.mock.calls.length - callsBefore }).toEqual({ name, upstreamCalls: 0 })
        } else {
          const [, init] = upstream.mock.calls[upstream.mock.calls.length - 1]
          expect({ name, auth: new Headers(init?.headers).get('authorization') }).toEqual({ name, auth: `Bearer ${row.bearer}` })
        }
        if (row.forwardStatus === 401) {
          expect(JSON.parse(forwarded.body).error).toBe('Neither TC3D_ION_TOKEN nor the dev settings file holds a Cesium ion token')
        }
        expect(allLoggedText(logger)).not.toMatch(/SECRET-/)
      }
    }
  })

  it('ionForwarderHidesEchoOfTheOptionToken', async () => {
    const logger = silentLogger()
    const upstream = fetchSpy(
      () => new Response('{"message":"token SECRET-env is invalid"}', { status: 400, headers: { 'content-type': 'application/json' } }),
    )
    const port = await listen(options({ fetch: upstream, logger, ionToken: 'SECRET-env' }))
    const reply = await send(port, '/api/ion/v1/assets/1/endpoint', { headers: SAME_ORIGIN })
    expect(reply.status).toBe(502)
    expect(reply.body).not.toMatch(/SECRET-/)
    expect(allLoggedText(logger)).not.toMatch(/SECRET-/)
    const [, init] = upstream.mock.calls[0]
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer SECRET-env')
  })

  it('devApiOptionsFromEnvReadsTheIonToken', () => {
    const repoRoot = resolve(__dirname, '..')
    const saved = process.env.TC3D_ION_TOKEN
    try {
      delete process.env.TC3D_ION_TOKEN
      expect(devApiOptionsFromEnv(repoRoot, silentLogger()).ionToken).toBeNull()
      process.env.TC3D_ION_TOKEN = '   '
      expect(devApiOptionsFromEnv(repoRoot, silentLogger()).ionToken).toBeNull()
      process.env.TC3D_ION_TOKEN = '  SECRET-env  '
      expect(devApiOptionsFromEnv(repoRoot, silentLogger()).ionToken).toBe('SECRET-env')
    } finally {
      if (saved === undefined) delete process.env.TC3D_ION_TOKEN
      else process.env.TC3D_ION_TOKEN = saved
    }
  })
})
