import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDevApiHandler, type DevApiLogger, devApiOptionsFromEnv } from '../scripts/dev/devApi'

interface Reply {
  status: number
  type: string | undefined
  body: string
}

const LAKES = '{"v":1,"icao":"KSFO","polygons":[]}'

let dir = ''
let waterDir = ''
let servers: Server[] = []
let logged: string[] = []

const logger: DevApiLogger = { info: () => {}, warn: (m) => logged.push(m), error: (m) => logged.push(m) }

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tc3d-water-'))
  waterDir = join(dir, 'water')
  mkdirSync(waterDir)
  writeFileSync(join(waterDir, 'water-KSFO.json.gz'), gzipSync(LAKES))
  writeFileSync(join(waterDir, 'water-KOAK.json.gz'), 'no gzip')
  logged = []
})

afterEach(async () => {
  vi.unstubAllEnvs()
  for (const server of servers) await new Promise((done) => server.close(done))
  servers = []
  rmSync(dir, { recursive: true, force: true })
})

async function listen(folder: string | null | undefined): Promise<number> {
  const handler = createDevApiHandler({ ...devApiOptionsFromEnv(dir, logger), waterDir: folder })
  const server = createServer((req, res) => void handler(req, res, () => res.end('next')))
  servers.push(server)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  return (server.address() as AddressInfo).port
}

function send(port: number, path: string): Promise<Reply> {
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port, path, headers: { host: `localhost:${port}` } }, (res) => {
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

describe('the dev API water route', () => {
  it('answers the unpacked JSON of an airport', async () => {
    const reply = await send(await listen(waterDir), '/api/water/KSFO')
    expect(reply).toEqual({ status: 200, type: 'application/json', body: LAKES })
  })

  it('answers 404 for an airport without a file, and for every airport without a folder', async () => {
    const missing = { status: 404, type: 'application/json; charset=utf-8', body: '{"error":"No lakes and rivers for this airport"}' }
    expect(await send(await listen(waterDir), '/api/water/KSJC')).toEqual(missing)
    for (const folder of [null, undefined, join(dir, 'gone')]) {
      expect(await send(await listen(folder), '/api/water/KSFO')).toEqual(missing)
    }
  })

  it.each(['KOAK', 'ksfo', 'CON', '', '..%2Fwater%2Fwater-KSFO', '../water-KSFO', 'KSFO/x'])(
    'answers a damaged file or a bad code with a fixed error: %s',
    async (code) => {
      const reply = await send(await listen(waterDir), `/api/water/${code}`)
      expect(reply.status).toBe(500)
      expect(JSON.parse(reply.body)).toEqual({ error: 'Could not load lakes and rivers' })
      expect(logged).toEqual(['[dev-api] the water of an airport could not be read'])
    },
  )

  it('reads TC3D_WATER_DIR, trimmed, with empty as none', () => {
    const cases: [string | undefined, string | null][] = [
      [undefined, null],
      ['  ', null],
      [` ${waterDir} `, waterDir],
    ]
    for (const [value, expected] of cases) {
      vi.stubEnv('TC3D_WATER_DIR', value)
      expect(devApiOptionsFromEnv(dir, logger).waterDir).toBe(expected)
    }
  })
})
