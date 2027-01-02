import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer, request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDevApiHandler, type DevApiLogger, devApiOptionsFromEnv } from '../scripts/dev/devApi'
import { ACCEPTED_CONVERTER_VERSION } from '../scripts/dev/film/exportModels'

vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: {
    getState: () => ({ msfsModels: { priority: ['fsltl'], enableFsltl: true, enableAig: false } }),
    subscribe: () => () => {},
  },
}))
vi.mock('@/utils/tauriApi', () => ({ isTauri: () => false }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))
vi.mock('@/services/AircraftDimensionsService', () => ({ aircraftDimensionsService: {} }))

interface Reply {
  status: number
  type: string | undefined
  body: string
}

const DELTA = {
  modelName: 'FSLTL_B738_Delta',
  aircraftType: 'B738',
  airlineCode: 'DAL',
  atcId: null,
  file: 'fsltl_delta.glb',
  converterVersion: ACCEPTED_CONVERTER_VERSION,
}
const GENERIC = {
  modelName: 'Sp aced',
  aircraftType: 'A320',
  airlineCode: null,
  atcId: 'N1',
  file: 'fsltl Sp aced.glb',
  converterVersion: ACCEPTED_CONVERTER_VERSION,
}

let dir = ''
let msfsRoot = ''
let servers: Server[] = []
let warnings: string[] = []

const logger: DevApiLogger = { info: () => {}, warn: (m) => warnings.push(m), error: (m) => warnings.push(m) }

function manifest(content: unknown): void {
  writeFileSync(join(msfsRoot, 'manifest.json'), typeof content === 'string' ? content : JSON.stringify(content))
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tc3d-msfs-'))
  msfsRoot = join(dir, 'msfs')
  mkdirSync(join(msfsRoot, 'sub'), { recursive: true })
  writeFileSync(join(msfsRoot, DELTA.file), 'delta-glb')
  writeFileSync(join(msfsRoot, GENERIC.file), 'generic')
  writeFileSync(join(msfsRoot, '.hidden.glb'), 'hidden')
  writeFileSync(join(msfsRoot, 'notes.txt'), 'notes')
  writeFileSync(join(msfsRoot, 'sub', 'deep.glb'), 'deep')
  writeFileSync(join(dir, 'secret.glb'), 'OUTSIDE')
  const outside = join(dir, 'outside')
  mkdirSync(outside)
  symlinkSync(outside, join(msfsRoot, 'out.glb'), 'junction')
  manifest([DELTA, GENERIC])
  warnings = []
})

afterEach(async () => {
  vi.unstubAllGlobals()
  for (const server of servers) await new Promise((done) => server.close(done))
  servers = []
  rmSync(dir, { recursive: true, force: true })
})

/** Makes a file link, or says that this account may not (Windows without developer mode). */
function linkFile(target: string, path: string): boolean {
  try {
    symlinkSync(target, path, 'file')
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EPERM') throw error
    return false
  }
}

async function listen(root: string | null): Promise<number> {
  const options = { ...devApiOptionsFromEnv(dir, logger), settingsFile: join(dir, 'none.json'), msfsRoot: root }
  const handler = createDevApiHandler(options)
  const server = createServer((req, res) => void handler(req, res, () => res.end('next')))
  servers.push(server)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  return (server.address() as AddressInfo).port
}

function send(port: number, path: string, method = 'GET', headers: Record<string, string> = {}): Promise<Reply> {
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers: { host: `localhost:${port}`, ...headers } }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk: string) => {
        body += chunk
      })
      res.on('end', () => done({ status: res.statusCode ?? 0, type: res.headers['content-type'], body }))
    })
    req.on('error', fail)
    req.end()
  })
}

const ROUTES = ['/api/msfs/index', '/api/msfs/models', '/api/msfs/fsltl_delta.glb', '/api/msfs/lights/fsltl_delta.glb']

describe('dev API converted MSFS models', () => {
  it('lists the manifest for the index and the models with sizes read from the files', async () => {
    const port = await listen(msfsRoot)
    const index = JSON.parse((await send(port, '/api/msfs/index')).body)
    expect(index).toEqual({
      fsltl: [
        { source: 'fsltl', modelName: DELTA.modelName, aircraftType: 'B738', airlineCode: 'DAL', atcId: null },
        { source: 'fsltl', modelName: GENERIC.modelName, aircraftType: 'A320', airlineCode: null, atcId: 'N1' },
      ],
      aig: [],
      totalCount: 2,
      complete: true,
    })
    const models = JSON.parse((await send(port, '/api/msfs/models')).body)
    expect(models).toEqual([
      { model_key: 'fsltl_FSLTL_B738_Delta', file_name: DELTA.file, file_size: 9, converter_version: ACCEPTED_CONVERTER_VERSION },
      { model_key: 'fsltl_Sp aced', file_name: GENERIC.file, file_size: 7, converter_version: ACCEPTED_CONVERTER_VERSION },
    ])
  })

  it('serves a model file of the folder', async () => {
    const port = await listen(msfsRoot)
    const reply = await send(port, `/api/msfs/${encodeURIComponent(GENERIC.file)}`)
    expect(reply).toEqual({ status: 200, type: 'model/gltf-binary', body: 'generic' })
    expect((await send(port, '/api/msfs/absent.glb')).status).toBe(404)
  })

  it("answers a model's lights from its manifest entry alone", async () => {
    const lights = { lights: ['Type:1#Node:'], datum: null }
    manifest([DELTA, { ...GENERIC, lights }])
    const port = await listen(msfsRoot)
    const reply = await send(port, `/api/msfs/lights/${encodeURIComponent(GENERIC.file)}`)
    expect({ status: reply.status, body: JSON.parse(reply.body) }).toEqual({ status: 200, body: lights })
    for (const name of [DELTA.file, 'absent.glb', '..%2Fsecret.glb', '%', '']) {
      expect((await send(port, `/api/msfs/lights/${name}`)).status, name).toBe(404)
    }
    expect(JSON.parse((await send(port, '/api/msfs/models')).body)).toHaveLength(2)
  })

  it.each([
    'sub/deep.glb',
    'sub%2Fdeep.glb',
    'sub%5Cdeep.glb',
    '..%2Fsecret.glb',
    '..%5Csecret.glb',
    '%2E%2E',
    '.hidden.glb',
    'notes.txt',
    'manifest.json',
    'out.glb',
    '%',
  ])('refuses %s', async (name) => {
    const port = await listen(msfsRoot)
    const reply = await send(port, `/api/msfs/${name}`)
    expect(reply.status).toBe(403)
    expect(JSON.parse(reply.body)).toEqual({ error: 'Access denied' })
    expect(warnings).toEqual([])
  })

  it.for([
    ['a dot-file of the folder', '.hidden.glb'],
    ['a file below the folder', join('sub', 'deep.glb')],
  ] as const)('neither serves nor lists a link to %s', async ([, target], context) => {
    if (!linkFile(join(msfsRoot, target), join(msfsRoot, 'alias.glb'))) context.skip()
    manifest([DELTA, { ...DELTA, modelName: 'alias', file: 'alias.glb' }])
    const port = await listen(msfsRoot)
    const reply = await send(port, '/api/msfs/alias.glb')
    expect(reply.status).toBe(403)
    expect(JSON.parse(reply.body)).toEqual({ error: 'Access denied' })
    const models = JSON.parse((await send(port, '/api/msfs/models')).body)
    expect(models.map((m: { file_name: string }) => m.file_name)).toEqual([DELTA.file])
    expect(warnings).toEqual(['[dev-api] left out 1 MSFS manifest entries without a usable model file'])
  })

  it('leaves entries with a missing or unusable file out of both lists and logs their count once', async () => {
    const bad = ['gone.glb', 'sub/deep.glb', '../secret.glb', '.hidden.glb', 'notes.txt', 'out.glb']
    manifest([DELTA, ...bad.map((file, i) => ({ ...DELTA, modelName: `bad${i}`, file }))])
    const port = await listen(msfsRoot)
    const index = JSON.parse((await send(port, '/api/msfs/index')).body)
    const models = JSON.parse((await send(port, '/api/msfs/models')).body)
    expect(index.fsltl.map((m: { modelName: string }) => m.modelName)).toEqual([DELTA.modelName])
    expect(models).toHaveLength(1)
    expect(warnings).toEqual(['[dev-api] left out 6 MSFS manifest entries without a usable model file'])
  })

  it.each([
    ['missing', null],
    ['not JSON', '{"SECRET-manifest'],
    ['no array', { SECRET: 1 }],
    ['of a wrong entry', [{ ...DELTA, modelName: 5 }]],
    ['of wrong lights', [{ ...DELTA, lights: { lights: [5], datum: null } }]],
  ])('answers 500 with fixed text when the manifest is %s', async (_label, content) => {
    if (content === null) rmSync(join(msfsRoot, 'manifest.json'))
    else manifest(content)
    const port = await listen(msfsRoot)
    for (const path of ['/api/msfs/index', '/api/msfs/models', '/api/msfs/lights/fsltl_delta.glb']) {
      warnings = []
      const reply = await send(port, path)
      expect(reply.status).toBe(500)
      expect(JSON.parse(reply.body)).toEqual({ error: 'The MSFS model manifest could not be read' })
      expect(warnings).toEqual(['[dev-api] the MSFS model manifest could not be read'])
    }
  })

  it.each([
    ['unset', () => null],
    ['absent', () => join(dir, 'nowhere')],
  ])('answers 404 on every route when the folder is %s', async (_label, root) => {
    const port = await listen(root())
    for (const path of ROUTES) expect((await send(port, path)).status).toBe(404)
  })

  it('keeps the request guards and the read-only rule', async () => {
    const port = await listen(msfsRoot)
    for (const path of ROUTES) {
      expect((await send(port, path, 'GET', { 'sec-fetch-site': 'cross-site' })).status).toBe(403)
      expect((await send(port, path, 'GET', { host: 'evil.example' })).status).toBe(403)
    }
    expect((await send(port, '/api/msfs/convert', 'POST')).status).toBe(405)
  })

  it('reads TC3D_MSFS_DIR, trimmed, with empty as none', () => {
    try {
      for (const [value, expected] of [['', null], ['  ', null], [' C:/models ', 'C:/models']] as const) {
        vi.stubEnv('TC3D_MSFS_DIR', value)
        expect(devApiOptionsFromEnv(dir, logger).msfsRoot).toBe(expected)
      }
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('gives the page its models through its own reader', async () => {
    const port = await listen(msfsRoot)
    const realFetch = globalThis.fetch
    vi.stubGlobal('fetch', (input: string) => realFetch(`http://127.0.0.1:${port}${input}`))
    const { MSFSModelConversionService } = await import('@/services/MSFSModelConversionService')
    await (MSFSModelConversionService as unknown as { fetchRemoteModelIndex(): Promise<void> }).fetchRemoteModelIndex()
    const [exact] = MSFSModelConversionService.matchCandidates('B738', 'DAL', null, [])
    expect(exact?.model?.modelName).toBe(DELTA.modelName)
    expect(MSFSModelConversionService.getCachedModel(DELTA.modelName, 'fsltl')).toBe('/api/msfs/fsltl_delta.glb')
  })
})
