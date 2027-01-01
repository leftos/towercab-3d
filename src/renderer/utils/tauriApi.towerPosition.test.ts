import { afterEach, expect, it, vi } from 'vitest'
import { modApi } from '@/utils/tauriApi'

const viewOrigin = { lat: 1, lon: 2 }
const POSITION = { view2d: { ...viewOrigin, altitude: 2500, heading: 0, viewOrigin } }

afterEach(() => vi.unstubAllGlobals())

it.each([
  ['the reason the host gives', 'KOAK.json is damaged', 'KOAK.json is damaged'],
  ['the status when the host gives none', '', 'HTTP 409'],
])('fails a save from a browser with %s', async (_, body, message) => {
  vi.stubGlobal('window', {})
  vi.stubGlobal('fetch', async () => new Response(body, { status: 409 }))

  await expect(modApi.updateTowerPosition('KOAK', POSITION)).rejects.toThrow(message)
})
