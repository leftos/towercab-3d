import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadAirportWater } from '@/services/waterService'

const host = vi.hoisted(() => ({ isDesktop: false, invoke: vi.fn() }))
vi.mock('@/utils/tauriApi', () => ({ isTauri: () => host.isDesktop }))
vi.mock('@tauri-apps/api/core', () => ({ invoke: host.invoke }))

/** A water file with one triangle of lake */
const fileFor = (icao: string, polygons: unknown[] = [[[0, 0, 100, 0, 0, 100]]]) =>
  JSON.stringify({ v: 1, icao, origin: [-9330000, 4490000], polygons })

const request = vi.fn()
const answer = (status: number, body = '') => request.mockResolvedValue(new Response(body, { status }))

beforeEach(() => {
  host.isDesktop = false
  vi.stubGlobal('fetch', request)
})

afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

describe('loadAirportWater on the desktop', () => {
  beforeEach(() => {
    host.isDesktop = true
  })

  it('asks the host for the airport and gives the shapes of its text', async () => {
    host.invoke.mockResolvedValue(fileFor('KMSP'))
    const shapes = await loadAirportWater('KMSP')
    expect(host.invoke).toHaveBeenCalledWith('scenery_water', { code: 'KMSP' })
    expect(shapes).toHaveLength(1)
    expect(shapes?.[0]).toMatchObject({ minX: -93.3, minY: 44.9 })
    expect(request).not.toHaveBeenCalled()
  })

  it('gives none when the host answers null', async () => {
    host.invoke.mockResolvedValue(null)
    expect(await loadAirportWater('KMSP')).toBeNull()
  })

  it("throws with the airport in the message when the host's command fails", async () => {
    host.invoke.mockRejectedValue({ kind: 'io', message: 'the disk is full' })
    await expect(loadAirportWater('KMSP')).rejects.toThrow(/KMSP.*the disk is full/)
  })
})

describe('loadAirportWater in a browser', () => {
  it('fetches the file of the airport and gives its shapes', async () => {
    answer(200, fileFor('KMSP'))
    expect(await loadAirportWater('KMSP')).toHaveLength(1)
    expect(request).toHaveBeenCalledWith('/api/water/KMSP')
    expect(host.invoke).not.toHaveBeenCalled()
  })

  it('gives none on a 404', async () => {
    answer(404, 'No lakes and rivers for this airport')
    expect(await loadAirportWater('KMSP')).toBeNull()
  })

  it('throws on a 500, naming the airport', async () => {
    answer(500)
    await expect(loadAirportWater('KMSP')).rejects.toThrow(/KMSP.*500/)
  })

  it('throws on a file for another airport', async () => {
    answer(200, fileFor('KORD'))
    await expect(loadAirportWater('KMSP')).rejects.toThrow(/KMSP.*KORD/)
  })

  it('gives none for an empty list', async () => {
    answer(200, fileFor('KMSP', []))
    expect(await loadAirportWater('KMSP')).toBeNull()
  })
})
