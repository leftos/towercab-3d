import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DRAWER_CATEGORIES } from '@/components/UI/settings/DrawerRail'
import { SETTINGS } from '@/components/UI/settings/registry'
import { REGISTRY_PAGES } from '@/components/UI/settings/registry/pages'
import type { SharedStore } from '@/components/UI/settings/registry/types'
import { buildExportTree, buildImportTree, getAllLeafIds } from '@/services/SettingsTreeBuilder'
import { leafId, settingsGroups } from '@/services/settingsFileLeaves'
import type { Values } from '@/services/settingsFileValues'
import { useSettingsStore } from '@/stores/settingsStore'
import { useViewportStore } from '@/stores/viewportStore'
import type { DataSourceType } from '@/types'
import type { SelectiveExportData, TreeNodeData } from '@/types/exportImport'

// Switching the source starts and stops the traffic downloads; here it only writes the setting
vi.mock('@/components/UI/settings/trafficSource', () => ({
  switchTrafficSource: vi.fn((store: SharedStore, dataSource: DataSourceType) =>
    store.updateRealTraffic({ dataSource }),
  ),
  connectRealTraffic: vi.fn(),
}))

vi.mock('@/services/AircraftModelService', () => ({ aircraftModelService: { clearCache: vi.fn() } }))

vi.mock('@/services/MSFSModelConversionService', () => ({
  MSFSModelConversionService: { indexSourceOnDemand: vi.fn() },
}))

vi.mock('@/stores/indexingStore', () => ({
  useIndexingStore: {
    getState: () => ({ startIndexing: vi.fn(), updateProgress: vi.fn(), finishIndexing: vi.fn(), cancel: vi.fn() }),
  },
}))

const EXPORTED = SETTINGS.filter((def) => def.fileKeys !== 'machine')
const labels = (nodes: readonly TreeNodeData[] | undefined) => (nodes ?? []).map((node) => node.label)

beforeEach(() => {
  useViewportStore.setState({ airportViewportConfigs: {} })
})

describe('the export tree', () => {
  it('holds every setting that is not of one machine under exactly one leaf', () => {
    const leaves = settingsGroups().flatMap((group) => group.leaves)
    for (const def of EXPORTED) {
      const holders = leaves.filter((leaf) =>
        leaf.settings.some(
          (setting) => setting.scope === def.scope && setting.fileKeys.join() === [...def.fileKeys].join(),
        ),
      )
      expect([def.id, holders.length]).toEqual([def.id, 1])
    }
    const registered = leaves.filter((leaf) => !leaf.id.startsWith('settings.views.'))
    expect(registered.flatMap((leaf) => leaf.settings)).toHaveLength(EXPORTED.length)
  })

  it('gives every leaf an id of its own and no two leaves one key', () => {
    const ids = getAllLeafIds(buildExportTree())
    expect(new Set(ids).size).toBe(ids.length)
    const settings = settingsGroups().flatMap((group) => group.leaves.flatMap((leaf) => leaf.settings))
    const keys = settings.flatMap((setting) => setting.fileKeys.map((key) => `${setting.scope}:${key}`))
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('shows the categories in rail order, then the views and the airports', () => {
    const [settings, airports] = buildExportTree()
    const withSettings = DRAWER_CATEGORIES.filter(({ id }) =>
      REGISTRY_PAGES[id].some((section) =>
        section.items.some((item) => 'fileKeys' in item && item.fileKeys !== 'machine'),
      ),
    )
    expect(settings.label).toBe('Settings')
    expect(labels(settings.children)).toEqual([...withSettings.map(({ name }) => name), 'Views and panels'])
    expect(airports).toMatchObject({ id: 'airports', label: 'Per-Airport Data', badge: '0 airports' })
  })

  it('names a section by its title and counts what a file can hold', () => {
    const scene = buildExportTree()[0].children?.find((node) => node.id === 'settings.scene')
    expect(scene?.children?.[0]).toMatchObject({
      id: 'settings.scene.picture-quality',
      label: 'Picture quality',
      isLeaf: true,
      settingCount: 6,
    })
  })

  it('leaves out sections with only panels or settings of one machine', () => {
    const ids = getAllLeafIds(buildExportTree())
    for (const held of ['connections.cesium.token', 'connections.vnas.connection', 'connections.server.control']) {
      const section = REGISTRY_PAGES.connections.find(({ items }) => items.some((item) => item.id === held))
      if (!section) throw new Error(`no section holds ${held}`)
      expect(ids).not.toContain(leafId('connections', section.title))
    }
    expect(ids.filter((id) => id.startsWith('settings.about'))).toEqual([])
  })
})

describe('the parts of a pair', () => {
  const pairs = EXPORTED.filter((def) => def.scope === 'device' && def.pair)

  it.each(pairs.map((def) => [def.id, def] as const))('reads each half of %s from its own key', (_id, def) => {
    const setting = settingsGroups()
      .flatMap((group) => group.leaves.flatMap((leaf) => leaf.settings))
      .find((entry) => entry.fileKeys === def.fileKeys)
    const [main, inset] = setting?.parts ?? []
    expect(main.fileKeys).toHaveLength(1)
    expect(main.fileKeys[0]).not.toMatch(/insetGraphics/)
    expect(inset.fileKeys).toEqual([expect.stringMatching(/^graphics\.insetGraphics\./)])
    const values = useSettingsStore.getState() as unknown as Values
    expect(main.writeOf(values)).not.toBeNull()
    expect(inset.writeOf(values)).not.toBeNull()
  })
})

describe('the import tree', () => {
  it('shows only the leaves the file holds, with the settings it holds of each', () => {
    const file: SelectiveExportData = {
      version: 3,
      exportDate: '2026-01-02T03:04:05Z',
      appVersion: '0.0.1',
      exportedPaths: [],
      airports: {},
      localSettings: {
        graphics: { shadowDarkness: 0.5, shadowMapSize: 1024, cameraNearPlane: 1 },
        ui: { theme: 'light' },
      },
    }
    const tree = buildImportTree(file)
    expect(getAllLeafIds(tree)).toEqual(['settings.scene.shadows'])
    expect(tree[0].children?.[0].children?.[0].settingCount).toBe(2)
  })
})
