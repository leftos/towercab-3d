import { afterEach, describe, expect, it, vi } from 'vitest'

const modsApi = vi.hoisted(() => ({
  discoverAllMods: vi.fn(async () => []),
  readModManifest: vi.fn(),
  readTowerPositions: vi.fn<() => Promise<Record<string, unknown>>>(),
  getCustomTowerPositionIcaos: vi.fn(async () => []),
}))

vi.mock('@/utils/tauriApi', () => ({
  isTauri: () => false,
  joinPath: (a: string, b: string) => `${a}/${b}`,
  modApi: modsApi,
}))
vi.mock('@/stores/globalSettingsStore', () => ({
  useGlobalSettingsStore: { getState: () => ({ disabledMods: [] }) },
}))
vi.mock('@/services/CustomVMRService', () => ({
  customVMRService: {
    loadVMRFiles: async () => {},
    getStats: () => ({ vmrFiles: 0, defaultRules: 0, airlineRules: 0 }),
    getLoadedFiles: () => [],
  },
}))

const VIEW_3D = { lat: 45.803738, lon: -108.539728, aglHeight: 7.9, heading: 95.9 }
const LOADED = { lat: 45.803738, lon: -108.539728, height: 7.9, heading: 95.9 }

async function load(view3d: unknown) {
  modsApi.readTowerPositions.mockResolvedValue({ KBIL: { view3d } })
  const { modService } = await import('@/services/ModService')
  await modService.loadMods()
  return modService.get3dPosition('KBIL')
}

afterEach(() => {
  vi.resetModules()
  vi.restoreAllMocks()
})

describe('the view origin of a tower position file', () => {
  it('is loaded with its height above ground', async () => {
    const viewOrigin = { lat: 45.803755555555554, lon: -108.5397611111111, aglHeight: 40.2 }

    expect(await load({ ...VIEW_3D, viewOrigin })).toStrictEqual({
      ...LOADED,
      viewOrigin: { lat: 45.803755555555554, lon: -108.5397611111111, height: 40.2 },
    })
  })

  it('is absent when the file has none', async () => {
    expect(await load(VIEW_3D)).toStrictEqual(LOADED)
  })

  it.each([[{ lat: 45.8, lon: -108.5 }], [null]])(
    'is reported and left out when it is not usable: %o',
    async (viewOrigin) => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

      expect(await load({ ...VIEW_3D, viewOrigin })).toStrictEqual(LOADED)
      expect(warn.mock.calls.flat().join(' ')).toContain('Invalid viewOrigin for KBIL')
    },
  )
})
