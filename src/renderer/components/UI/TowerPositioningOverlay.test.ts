import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CabSaveRequest, CabSaveResult } from '@/services/cabPlacementSave'
import type { View3dPosition } from '@/types/mod'

/** One render with every effect run. */
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useCallback: (fn: unknown) => fn,
  useEffect: (fn: () => void) => {
    fn()
  },
}))

const fakes = vi.hoisted(() => ({
  airport: {} as Record<string, unknown>,
  camera: {} as Record<string, unknown>,
  inset: null as Record<string, unknown> | null,
  captureCameraPosition: vi.fn<(position: Record<string, number>) => void>(),
  /** What the wizard holds beside what every test gives it */
  wizard: {} as Record<string, unknown>,
  stopPositioning: vi.fn<() => void>(),
  showFeedback: vi.fn<(message: string, type: string, durationMs?: number) => void>(),
  saveCabPlacement: vi.fn<(request: CabSaveRequest) => Promise<CabSaveResult>>(),
}))
const fakeStore = vi.hoisted(() => (read: () => Record<string, unknown>) => {
  const hook = <T>(selector: (snapshot: Record<string, unknown>) => T): T => selector(read())
  return Object.assign(hook, { getState: read })
})

vi.mock('@/stores/airportStore', () => ({ useAirportStore: fakeStore(() => fakes.airport) }))
vi.mock('@/stores/towerPositioningStore', () => ({
  useTowerPositioningStore: fakeStore(() => ({
    isActive: true,
    step: 'camera',
    modelOffset: { north: 0, east: 0, up: 0 },
    modelRotation: 0,
    captureCameraPosition: fakes.captureCameraPosition,
    stopPositioning: fakes.stopPositioning,
    setSaving: (isSaving: boolean) => {
      fakes.wizard = { ...fakes.wizard, isSaving }
    },
    ...fakes.wizard,
  })),
}))
vi.mock('@/stores/uiFeedbackStore', () => ({
  useUIFeedbackStore: fakeStore(() => ({ showFeedback: fakes.showFeedback })),
}))
vi.mock('@/stores/viewportStore', () => ({
  useViewportStore: fakeStore(() => ({
    getActiveCameraState: () => fakes.inset ?? fakes.camera,
    getMainViewport: () => ({ id: 'main', cameraState: fakes.camera }),
  })),
}))
vi.mock('@/services/cabPlacementSave', () => ({ saveCabPlacement: fakes.saveCabPlacement }))

import TowerPositioningOverlay from '@/components/UI/TowerPositioningOverlay'
import { applyPositionOffsets, type PositionOffset } from '@/utils/cameraGeometry'

const ORIGIN = { lat: 45.803755555555554, lon: -108.5397611111111, height: 40.2 }
const EYE = { lat: 45.803738, lon: -108.539728, height: 7.9 }
const CORRECTED: View3dPosition = { ...EYE, viewOrigin: ORIGIN }
const AIRPORT = { icao: 'KBIL', lat: 45.8077, lon: -108.5429, elevation: 3581 }

function capture(customTowerPosition: View3dPosition | null, offset: PositionOffset): Record<string, number> {
  fakes.airport = { currentAirport: AIRPORT, towerHeight: EYE.height, customTowerPosition }
  fakes.camera = {
    heading: 30,
    pitch: -5,
    positionOffsetX: offset.x,
    positionOffsetY: offset.y,
    positionOffsetZ: offset.z,
  }
  TowerPositioningOverlay()
  const captured = fakes.captureCameraPosition.mock.lastCall?.[0]
  if (!captured) throw new Error('nothing was captured')
  return captured
}

beforeEach(() => {
  fakes.inset = null
  fakes.wizard = {}
  fakes.captureCameraPosition.mockClear()
  vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} })
})

describe('the camera position the positioning wizard captures', () => {
  it('counts a moved view from the view origin', () => {
    const captured = capture(CORRECTED, { x: 0, y: 0, z: -27.3 })

    expect(captured).toMatchObject({ lat: ORIGIN.lat, lon: ORIGIN.lon, heading: 30, pitch: -5 })
    expect(captured.height).toBeCloseTo(12.9, 6)
  })

  it('is the corrected eye for an untouched view', () => {
    expect(capture(CORRECTED, { x: 0, y: 0, z: 0 })).toStrictEqual({ ...EYE, heading: 30, pitch: -5 })
  })

  it("is the main view's while an inset is active and moved", () => {
    fakes.inset = { heading: 200, pitch: -40, positionOffsetX: 50, positionOffsetY: 60, positionOffsetZ: 70 }

    expect(capture(CORRECTED, { x: 0, y: 0, z: 0 })).toStrictEqual({ ...EYE, heading: 30, pitch: -5 })
  })

  it("counts from the airport's centre and tower height without a custom position", () => {
    const base = { latitude: AIRPORT.lat, longitude: AIRPORT.lon, height: EYE.height }
    const { latitude, longitude, height } = applyPositionOffsets(base, { x: 12, y: -7, z: -3 })

    const captured = capture(null, { x: 12, y: -7, z: -3 })

    expect(captured).toStrictEqual({ lat: latitude, lon: longitude, height, heading: 30, pitch: -5 })
  })
})

describe('saving the moved cab', () => {
  const CAB = { lat: 45.81, lon: -108.54, height: 12, rotation: 45 }
  const EYE_VIEW = { lat: 45.8, lon: -108.5, height: 20, heading: 90 }
  let pressEnter: () => void

  beforeEach(() => {
    fakes.stopPositioning.mockReset()
    fakes.showFeedback.mockReset()
    fakes.saveCabPlacement.mockReset().mockResolvedValue({ kind: 'saved' })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    fakes.wizard = {
      targetIcao: 'KBIL',
      targetModId: 'mods/mine',
      targetCabId: 'room',
      targetHasTower: false,
      manifestPath: 'mods/Mine/manifest.json',
      cabGround: 1080,
      isSaving: false,
      cameraPosition: { ...EYE_VIEW, pitch: -5 },
      getAbsoluteModelPosition: () => CAB,
    }
    fakes.airport = { currentAirport: AIRPORT, towerHeight: 10, customTowerPosition: null, towerGround: null }
    fakes.camera = { heading: 30, pitch: -5, positionOffsetX: 0, positionOffsetY: 0, positionOffsetZ: 0 }
    vi.stubGlobal('window', {
      addEventListener: (_name: string, listener: () => void) => {
        pressEnter = listener
      },
      removeEventListener: () => {},
    })
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  async function flush() {
    for (let i = 0; i < 10; i++) await Promise.resolve()
  }

  async function save() {
    TowerPositioningOverlay()
    pressEnter()
    await flush()
  }

  /** The type of each message shown. */
  const shownTypes = () => fakes.showFeedback.mock.calls.map(([, type]) => type)

  it('hands over the cab and the camera without its pitch, then closes the wizard', async () => {
    await save()

    expect(fakes.saveCabPlacement.mock.calls).toEqual([
      [
        {
          icao: 'KBIL',
          modId: 'mods/mine',
          cabId: 'room',
          manifestPath: 'mods/Mine/manifest.json',
          cab: CAB,
          camera: EYE_VIEW,
          airport: AIRPORT,
          hasTower: false,
          ground: 1080,
        },
      ],
    ])
    expect(fakes.showFeedback).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('KBIL'), 'success')
    expect(fakes.stopPositioning).toHaveBeenCalledTimes(1)
    expect(fakes.wizard.isSaving).toBe(false)
  })

  it('keeps the wizard open until the save has ended, and saves once for two presses', async () => {
    let end!: (result: CabSaveResult) => void
    fakes.saveCabPlacement.mockReturnValue(
      new Promise((resolve) => {
        end = resolve
      }),
    )
    await save()
    expect(fakes.wizard.isSaving).toBe(true)
    pressEnter()
    await flush()
    expect(fakes.saveCabPlacement).toHaveBeenCalledTimes(1)
    expect(shownTypes()).toEqual(['error'])
    expect(fakes.stopPositioning).not.toHaveBeenCalled()

    end({ kind: 'saved' })
    await flush()
    expect(fakes.stopPositioning).toHaveBeenCalledTimes(1)
  })

  it('names the file of a manifest saved elsewhere, without calling it a success', async () => {
    fakes.saveCabPlacement.mockResolvedValue({ kind: 'savedElsewhere', path: 'C:/data/manifest.json' })
    await save()
    const [[message, type, duration]] = fakes.showFeedback.mock.calls
    expect(message).toContain('C:/data/manifest.json')
    expect(type).not.toBe('success')
    expect(duration).toBe(10000)
    expect(fakes.stopPositioning).toHaveBeenCalledTimes(1)
  })

  it('shows and logs why a save failed and stays open', async () => {
    const error = new Error('disk full')
    fakes.saveCabPlacement.mockRejectedValue(error)
    await save()
    expect(fakes.showFeedback).toHaveBeenCalledExactlyOnceWith('disk full', 'error')
    expect(console.error).toHaveBeenCalledExactlyOnceWith(expect.any(String), error)
    expect(fakes.stopPositioning).not.toHaveBeenCalled()
    expect(fakes.wizard.isSaving).toBe(false)
  })

  it.each([
    ['no manifest path', { manifestPath: null }],
    ['no camera', { cameraPosition: null }],
  ])('saves nothing with %s', async (_what, missing) => {
    fakes.wizard = { ...fakes.wizard, ...missing }
    await save()
    expect(fakes.saveCabPlacement).not.toHaveBeenCalled()
    expect(shownTypes()).toEqual(['error'])
    expect(fakes.stopPositioning).not.toHaveBeenCalled()
  })

  it.each([
    ['another airport', { ...AIRPORT, icao: 'KSFO' }],
    ['no airport', null],
  ])('saves nothing with %s on screen, and names the one to go to', async (_what, currentAirport) => {
    fakes.airport = { ...fakes.airport, currentAirport }
    await save()
    expect(fakes.saveCabPlacement).not.toHaveBeenCalled()
    expect(fakes.showFeedback).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('KBIL'), 'error')
    expect(fakes.stopPositioning).not.toHaveBeenCalled()
  })

  it('names the airport to go to first when the camera is not set either', async () => {
    fakes.airport = { ...fakes.airport, currentAirport: null }
    fakes.wizard = { ...fakes.wizard, cameraPosition: null }
    await save()
    expect(fakes.showFeedback).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('KBIL'), 'error')
  })

  it('waits with the save while the ground under the cab is loading', async () => {
    fakes.wizard = { ...fakes.wizard, cabGround: 'pending' }
    await save()
    expect(fakes.saveCabPlacement).not.toHaveBeenCalled()
    expect(shownTypes()).toEqual(['info'])
    expect(fakes.stopPositioning).not.toHaveBeenCalled()
  })

  it('saves without a ground where none is known', async () => {
    fakes.wizard = { ...fakes.wizard, cabGround: null }
    await save()
    expect(fakes.saveCabPlacement.mock.lastCall?.[0].ground).toBeNull()
    expect(fakes.stopPositioning).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['the ground under the tower', { icao: 'KBIL', height: 1090 }, 1090],
    ['none while the tower ground is that of another airport', { icao: 'KSFO', height: 3 }, null],
    ['none while no tower ground is known', null, null],
  ])('counts the camera of a package with a tower from %s', async (_what, towerGround, ground) => {
    fakes.wizard = { ...fakes.wizard, targetHasTower: true, cabGround: 'pending' }
    fakes.airport = { ...fakes.airport, towerGround }
    await save()
    expect(fakes.saveCabPlacement.mock.lastCall?.[0]).toMatchObject({ hasTower: true, ground })
  })
})
