import { afterEach, describe, expect, it, vi } from 'vitest'
import { modApi } from '@/utils/tauriApi'

describe('modApi.discoverAllMods in a remote browser', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('fails when the host cannot list the mods, instead of answering that there are none', async () => {
    vi.stubGlobal('window', {})
    vi.stubGlobal('fetch', async () => new Response('', { status: 500 }))
    await expect(modApi.discoverAllMods()).rejects.toThrow('500')
  })
})
