import type { ReactElement, ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResolvedView2dPosition, View3dPosition } from '@/types/mod'

/** One render with every dropdown open and no effect run. */
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (initial: unknown) => [initial === false ? true : initial, (value: unknown) => fakes.stateSets.push(value)],
  useRef: (initial: unknown) => ({ current: initial }),
  useMemo: (compute: () => unknown) => compute(),
  useEffect: () => {},
}))

const fakes = vi.hoisted(() => ({
  view3d: undefined as View3dPosition | undefined,
  view2d: undefined as ResolvedView2dPosition | undefined,
  camera: {} as Record<string, unknown>,
  stateSets: [] as unknown[],
  ui: { askToContributePositions: false },
  updateTowerPosition: vi.fn<(icao: string, position: unknown) => Promise<void>>(async () => {}),
}))
const fakeStore = vi.hoisted(() => (state: Record<string, unknown>) => {
  const hook = <T>(selector: (snapshot: Record<string, unknown>) => T): T => selector(state)
  return Object.assign(hook, { getState: () => state })
})

vi.mock('@/hooks/useActiveViewportCamera', () => ({ useActiveViewportCamera: () => fakes.camera }))
vi.mock('@/hooks/useCabInUse', () => ({ useCabInUse: () => 'hidden' }))
vi.mock('@/services/ModService', () => ({
  modService: {
    getCustomTowerPosition: () => ({
      view3d: fakes.view3d,
      view2d: fakes.view2d,
      bundledViewOrigin: fakes.view3d?.viewOrigin,
    }),
    get2dPosition: () => fakes.view2d,
    takeSavedTowerPosition: () => {},
    modOfDefaultCamera: () => null,
  },
}))
vi.mock('@/utils/tauriApi', () => ({ modApi: { updateTowerPosition: fakes.updateTowerPosition } }))
vi.mock('@/stores/airportStore', () => ({
  defaultEye: () => ({}),
  useAirportStore: Object.assign(
    fakeStore({
      currentAirport: { icao: 'KBIL', lat: 45.8077, lon: -108.5429, elevation: 3581 },
      towerHeight: 7.9,
      get customTowerPosition() {
        return fakes.view3d ?? null
      },
      get custom2dPosition() {
        return fakes.view2d ?? null
      },
    }),
    { setState: () => {} },
  ),
}))
vi.mock('@/stores/measureStore', () => ({ useMeasureStore: fakeStore({}) }))
vi.mock('@/stores/replayStore', () => ({ useReplayStore: fakeStore({ playbackMode: 'live' }) }))
vi.mock('@/stores/runwayStore', () => ({ useRunwayStore: fakeStore({ getRunwaysWithCoordinates: () => [] }) }))
vi.mock('@/stores/settingsStore', () => ({ useSettingsStore: fakeStore({ ui: fakes.ui }) }))
vi.mock('@/stores/uiFeedbackStore', () => ({ useUIFeedbackStore: fakeStore({}) }))
vi.mock('@/stores/viewportStore', () => ({
  useViewportStore: fakeStore({ viewports: [{}], hasCustomDefault: () => false }),
}))
vi.mock('@/components/UI/BookmarkManagerModal', () => ({ default: () => null }))
vi.mock('@/components/UI/ContributeDialog', () => ({ default: () => null }))
vi.mock('@/components/UI/ExportWizardModal', () => ({ default: () => null }))
vi.mock('@/components/UI/GlobalSearchPanel', () => ({ default: () => null }))
vi.mock('@/components/UI/ImportModal', () => ({ default: () => null }))
vi.mock('@/components/UI/MoreMenu', () => ({ default: () => null }))
vi.mock('@/components/UI/ReplayControls', () => ({ default: () => null }))
vi.mock('@/components/UI/SettingsDrawer', () => ({ default: () => null }))

import ControlsBar from '@/components/UI/ControlsBar'
import { applyPositionOffsets } from '@/utils/cameraGeometry'

const ORIGIN = { lat: 45.803755555555554, lon: -108.5397611111111, height: 40.2 }
const EYE = { lat: 45.803738, lon: -108.539728, height: 7.9 }
const FILE_ORIGIN = { lat: ORIGIN.lat, lon: ORIGIN.lon, aglHeight: ORIGIN.height }
const SAVE_TITLE = "Saves this camera as your default view. With Shift held, as this airport's shared tower position"

interface Question {
  icao: string
  viewLabel: string
  answer: (isReplaced: boolean) => void
}

type Props = { title?: string; children?: ReactNode; onClick?: (e: unknown) => void }

function findButton(node: ReactNode): ReactElement<Props> | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findButton(child)
      if (found) return found
    }
    return null
  }
  if (typeof node !== 'object' || node === null || !('props' in node)) return null
  const element = node as ReactElement<Props>
  return element.props.title === SAVE_TITLE ? element : findButton(element.props.children)
}

/** The question the save put on screen, or undefined when it asked none */
const question = () =>
  fakes.stateSets.find((value): value is Question => typeof value === 'object' && value !== null && 'answer' in value)

function clickSave(viewMode: '3d' | 'topdown', offset: [number, number, number]): void {
  const [positionOffsetX, positionOffsetY, positionOffsetZ] = offset
  fakes.camera = {
    activeViewportId: 'main',
    viewMode,
    heading: 30,
    pitch: 0,
    fov: 60,
    topdownAltitude: 2500,
    followZoom: 1,
    orbitDistance: 500,
  }
  Object.assign(fakes.camera, { positionOffsetX, positionOffsetY, positionOffsetZ, followingCallsign: null })
  const button = findButton(ControlsBar())
  if (!button?.props.onClick) throw new Error('no save button')
  button.props.onClick({ shiftKey: true })
}

async function shiftSave(viewMode: '3d' | 'topdown', offset: [number, number, number]): Promise<unknown> {
  clickSave(viewMode, offset)
  question()?.answer(true)
  await vi.waitFor(() => expect(fakes.updateTowerPosition).toHaveBeenCalled())
  return fakes.updateTowerPosition.mock.calls[0][1]
}

/** The file content the save offers for GitHub */
async function contributed(viewMode: '3d' | 'topdown', offset: [number, number, number]): Promise<unknown> {
  fakes.ui.askToContributePositions = true
  await shiftSave(viewMode, offset)
  const dialog = () =>
    fakes.stateSets.find((value) => typeof value === 'object' && value !== null && 'fileContent' in value)
  await vi.waitFor(() => expect(dialog()).toBeDefined())
  return (dialog() as { fileContent: unknown }).fileContent
}

beforeEach(() => {
  fakes.stateSets.length = 0
  fakes.ui.askToContributePositions = false
  fakes.updateTowerPosition.mockClear()
  fakes.view3d = { ...EYE, viewOrigin: ORIGIN }
  fakes.view2d = undefined
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

describe('Shift+save at a corrected tower', () => {
  it('writes the corrected eye for an untouched view, with the view origin', async () => {
    const { height: aglHeight, ...place } = EYE

    expect(await shiftSave('3d', [0, 0, 0])).toStrictEqual({
      view3d: { ...place, aglHeight, heading: 30, viewOrigin: FILE_ORIGIN },
    })
  })

  it('writes a moved view from its view origin, with that origin', async () => {
    const base = { latitude: ORIGIN.lat, longitude: ORIGIN.lon, height: ORIGIN.height }
    const { latitude, longitude, height } = applyPositionOffsets(base, { x: 12, y: -7, z: -3 })

    const written = await shiftSave('3d', [12, -7, -3])

    expect(written).toStrictEqual({
      view3d: { lat: latitude, lon: longitude, aglHeight: height, heading: 30, viewOrigin: FILE_ORIGIN },
    })
  })

  it('writes the centre of an untouched topdown view that is centred on the tower', async () => {
    const written = await shiftSave('topdown', [0, 0, 0])

    const viewOrigin = { lat: ORIGIN.lat, lon: ORIGIN.lon }
    expect(written).toStrictEqual({ view2d: { lat: EYE.lat, lon: EYE.lon, altitude: 2500, heading: 30, viewOrigin } })
  })

  it('writes a topdown view with a centre of its own from that centre', async () => {
    fakes.view2d = { lat: 45.8, lon: -108.5, altitude: 3000 }

    const written = await shiftSave('topdown', [0, 0, 0])

    const viewOrigin = { lat: 45.8, lon: -108.5 }
    expect(written).toStrictEqual({ view2d: { ...viewOrigin, altitude: 2500, heading: 30, viewOrigin } })
  })

  it('asks before it replaces a position, and writes nothing when the answer is no', async () => {
    clickSave('3d', [0, 0, 0])

    expect(question()).toMatchObject({ icao: 'KBIL', viewLabel: '3D' })
    question()?.answer(false)
    await Promise.resolve()
    expect(fakes.updateTowerPosition).not.toHaveBeenCalled()
  })

  it('does not ask about the view the airport has no position for', async () => {
    await shiftSave('topdown', [0, 0, 0])

    expect(question()).toBeUndefined()
  })
})

describe('the file offered for GitHub at a corrected tower', () => {
  it('keeps the view origin with the 3D view a 2D save carries over', async () => {
    const content = await contributed('topdown', [0, 0, 0])

    expect(content).toEqual({
      view3d: { ...EYE, viewOrigin: FILE_ORIGIN },
      view2d: { lat: EYE.lat, lon: EYE.lon, altitude: 2500, heading: 30 },
    })
  })

  it('keeps the view origin with a new 3D view', async () => {
    const content = await contributed('3d', [0, 0, 0])

    expect(content).toEqual({ view3d: { ...EYE, heading: 30, viewOrigin: FILE_ORIGIN } })
  })

  it('has no view origin at an airport without one', async () => {
    fakes.view3d = EYE

    const content = await contributed('3d', [0, 0, 0])

    expect(content).toStrictEqual({ view3d: { ...EYE, heading: 30 } })
  })
})
