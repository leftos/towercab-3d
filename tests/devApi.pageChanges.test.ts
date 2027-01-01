import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createDevApiHandler } from '../scripts/dev/devApi'
import { ION_PLACEHOLDER } from '../scripts/dev/settingsView'

const STORED_SETTINGS = {
  cesiumIonToken: 'SECRET-ion',
  imagery: { provider: 'cesium', googleMapsApiKey: 'SECRET-google' },
  realtraffic: { dataSource: 'vatsim', licenseKey: 'SECRET-rt', radiusNm: 50, maxParkedAircraft: 50 },
  vnasTokens: 'SECRET-vnas',
}
const SAME_ORIGIN = { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors' }

let dir: string
let settingsFile: string
let server: Server | undefined

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'tc3d-devapi-changes-'))
  settingsFile = join(dir, 'global-settings.json')
  writeFileSync(settingsFile, JSON.stringify(STORED_SETTINGS))
})

afterEach(async () => {
  await new Promise((done) => (server ? server.close(done) : done(undefined)))
  server = undefined
  rmSync(dir, { recursive: true, force: true })
})

async function listen(): Promise<number> {
  const none = join(dir, 'none')
  const handler = createDevApiHandler({
    settingsFile,
    ionToken: null,
    modsRoot: null,
    sceneryRoot: null,
    msfsRoot: null,
    bundledTowerPositionsDir: none,
    airportSurfacesFile: none,
    aerodromesFile: none,
    fetch: vi.fn<typeof fetch>(),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  })
  const listening = createServer((req, res) => void handler(req, res, () => res.end()))
  server = listening
  await new Promise<void>((done) => listening.listen(0, '127.0.0.1', done))
  return (listening.address() as AddressInfo).port
}

function send(
  port: number,
  method: string,
  body?: string,
  marks: Record<string, string> = SAME_ORIGIN,
): Promise<{ status: number; body: string }> {
  const headers = { host: `localhost:${port}`, ...marks }
  return new Promise((done, fail) => {
    const req = request({ host: '127.0.0.1', port, path: '/api/global-settings', method, headers }, async (res) => {
      const chunks: Buffer[] = []
      for await (const chunk of res) chunks.push(chunk)
      done({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') })
    })
    req.on('error', fail)
    req.end(body)
  })
}

/** Sends changes as a page does */
const patch = (port: number, changes: unknown) => send(port, 'PATCH', JSON.stringify(changes))
const read = async (port: number) => JSON.parse((await send(port, 'GET')).body)

describe('a page saves settings', () => {
  const bookmarksAtKoak = (bookmarks: unknown) => ({ viewports: { airportConfigs: { KOAK: { bookmarks } } } })
  const view = (heading: number) => ({ name: null, heading, viewMode: '3d' })

  it.each([true, false])('mergesEachPagesChangesForTheNextRead (settings file there: %s)', async (isThere) => {
    if (!isThere) rmSync(settingsFile)
    const port = await listen()
    await patch(port, bookmarksAtKoak({ 5: view(50) }))
    const reply = await patch(port, bookmarksAtKoak({ 6: view(60) }))
    expect(reply.status).toBe(200)
    expect(JSON.parse(reply.body)).toEqual(await read(port))
    expect(await read(port)).toMatchObject(bookmarksAtKoak({ 5: { heading: 50 }, 6: { heading: 60 } }))

    await patch(port, bookmarksAtKoak({ 5: null, 6: { name: 'Final 30' } }))
    expect((await read(port)).viewports.airportConfigs.KOAK.bookmarks).toEqual({
      6: { name: 'Final 30', heading: 60, viewMode: '3d' },
    })
  })

  it('keepsReadingTheFileBesideThePagesChanges', async () => {
    const port = await listen()
    await patch(port, { display: { leaderDistance: 4 } })
    writeFileSync(settingsFile, JSON.stringify({ ...STORED_SETTINGS, display: { leaderDistance: 2, showGroundTraffic: false } }))
    expect((await read(port)).display).toEqual({ leaderDistance: 4, showGroundTraffic: false })
  })

  it('keepsSecretsAndHostPathsOutOfWhatAPageChanges', async () => {
    const port = await listen()
    const reply = await patch(port, {
      cesiumIonToken: 'SECRET-sent',
      realtraffic: { licenseKey: 'SECRET-sent' },
      msfsModels: { cacheDirectory: 'D:/TC3D-HOST/cache', vmrFiles: ['D:/TC3D-HOST/rules.vmr'] },
      vnasTokens: 'SECRET-sent',
    })
    expect(reply.status).toBe(200)
    expect(reply.body).not.toMatch(/SECRET-|TC3D-HOST/)
    expect((await read(port)).cesiumIonToken).toBe(ION_PLACEHOLDER)
  })

  it('refusesChangesThatAreNotThePagesOwn', async () => {
    const port = await listen()
    const reply = await send(port, 'PATCH', '{"display":{"leaderDistance":4}}', {})
    expect(reply.status).toBe(403)
    expect(await read(port)).not.toHaveProperty('display')
  })

  it.each([['{"imagery":'], ['[1]'], ['{"imagery":"x"}']])('refusesWhatAreNoChangesAndKeepsTheRest: %s', async (body) => {
    const port = await listen()
    await patch(port, { display: { leaderDistance: 4 } })
    const before = await read(port)
    const reply = await send(port, 'PATCH', body)
    expect(reply.status).toBe(400)
    expect(await read(port)).toEqual(before)
  })

  it('failsOverAnUnreadableFile', async () => {
    const port = await listen()
    writeFileSync(settingsFile, '{"cesiumIonToken":"SECRET-ion",')
    const reply = await patch(port, { display: { leaderDistance: 4 } })
    expect(reply.status).toBe(500)
    expect(reply.body).not.toMatch(/SECRET-/)
  })
})
