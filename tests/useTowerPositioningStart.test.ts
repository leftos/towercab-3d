import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SceneryModInfo } from '@/services/ModService'
import type { LoadedSceneryModel, SceneryModelEntry, SceneryModManifest } from '@/types/mod'

vi.mock('react', () => ({ useCallback: (fn: unknown) => fn }))

const fakes = vi.hoisted(() => ({
  usedCab: vi.fn<(mod: SceneryModInfo) => LoadedSceneryModel | null>(),
  selectAirport: vi.fn<(icao: string) => void>(),
  showFeedback: vi.fn<(message: string, type: string) => void>(),
  startPositioning: vi.fn<(start: Record<string, unknown>) => void>(),
  currentAirportIcao: null as string | null,
}))
const fakeStore = vi.hoisted(() => (read: () => Record<string, unknown>) => {
  const hook = <T>(selector: (snapshot: Record<string, unknown>) => T): T => selector(read())
  return Object.assign(hook, { getState: read })
})

vi.mock('@/services/ModService', () => ({ modService: { usedCab: fakes.usedCab } }))
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: fakeStore(() => ({ airports: new Map([['KSFO', {}]]), selectAirport: fakes.selectAirport })),
}))
vi.mock('@/stores/towerPositioningStore', () => ({
  useTowerPositioningStore: fakeStore(() => ({ startPositioning: fakes.startPositioning })),
}))
vi.mock('@/stores/uiFeedbackStore', () => ({
  useUIFeedbackStore: fakeStore(() => ({ showFeedback: fakes.showFeedback })),
}))
vi.mock('@/stores/viewportStore', () => ({
  useViewportStore: fakeStore(() => ({ currentAirportIcao: fakes.currentAirportIcao })),
}))
vi.mock('@/utils/tauriApi', () => ({ joinPath: (a: string, b: string) => `${a}/${b}` }))

import { useTowerPositioningStart } from '@/hooks/useTowerPositioningStart'

const PLACE = { lat: 37.6, lon: -122.3, height: 2, rotation: 40 }
const CAMERA = { lat: 37.61, lon: -122.31, height: 60, heading: 90 }

function entry(id: string, role: 'tower' | 'cab'): SceneryModelEntry {
  return { id, role, modelFile: `${id}.glb`, scale: 1, position: PLACE, replaces: [] }
}

function packageOf(part: Partial<SceneryModManifest>, icao = 'KSFO'): SceneryModInfo {
  const manifest = { type: 'scenery' as const, name: 'Mine', author: 'x', version: '1', airport: icao, models: [], removes: [] }
  return { id: 'mods/mine', path: 'mods/Mine', icao, manifest: { ...manifest, ...part }, official: false, enabled: true }
}

async function start(mod: SceneryModInfo) {
  const onStart = vi.fn()
  await useTowerPositioningStart(onStart)(mod)
  return onStart
}

beforeEach(() => {
  vi.clearAllMocks()
  fakes.currentAirportIcao = null
  fakes.usedCab.mockReturnValue({
    ...PLACE,
    id: 'room',
    modId: 'mods/mine',
    key: 'mods/mine/room',
    isTower: false,
    isCab: true,
    modelUrl: 'room.glb',
    scale: 1,
    replacesKeys: [],
  })
})

describe('useTowerPositioningStart', () => {
  const HANDED = {
    icao: 'KSFO',
    modId: 'mods/mine',
    cabId: 'room',
    manifestPath: 'mods/Mine/manifest.json',
    modelPosition: PLACE,
  }

  it('hands over a package that holds only a cab, at its airport', async () => {
    const onStart = await start(packageOf({ models: [entry('room', 'cab')] }))
    expect(fakes.startPositioning).toHaveBeenCalledExactlyOnceWith({ ...HANDED, hasTower: false, cameraPosition: null })
    expect(fakes.selectAirport).toHaveBeenCalledExactlyOnceWith('KSFO')
    expect(onStart).toHaveBeenCalledTimes(1)
  })

  it('hands over a package with a tower and a camera, leaving the airport on screen as it is', async () => {
    fakes.currentAirportIcao = 'KSFO'
    await start(packageOf({ models: [entry('tower', 'tower'), entry('room', 'cab')], cameraPosition: CAMERA }))
    expect(fakes.startPositioning).toHaveBeenCalledExactlyOnceWith({
      ...HANDED,
      hasTower: true,
      cameraPosition: { ...CAMERA, pitch: 0 },
    })
    expect(fakes.selectAirport).not.toHaveBeenCalled()
  })

  it.each(['an unused cab', 'an unknown airport'])('starts nothing for %s', async (reason) => {
    if (reason === 'an unused cab') fakes.usedCab.mockReturnValue(null)
    const icao = reason === 'an unknown airport' ? 'KXXX' : 'KSFO'
    const onStart = await start(packageOf({ models: [entry('room', 'cab')] }, icao))
    expect(fakes.startPositioning).not.toHaveBeenCalled()
    expect(fakes.selectAirport).not.toHaveBeenCalled()
    expect(onStart).not.toHaveBeenCalled()
    expect(fakes.showFeedback).toHaveBeenCalledExactlyOnceWith(expect.any(String), 'error')
  })
})
