import type { ReactElement, ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ResolvedView2dPosition, View3dPosition } from '@/types/mod'

/** One render with every dropdown open and no effect run. */
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (initial: unknown) => [initial === false ? true : initial, () => {}],
  useRef: (initial: unknown) => ({ current: initial }),
  useMemo: (compute: () => unknown) => compute(),
  useEffect: () => {},
}))

const fakes = vi.hoisted(() => ({
  view3d: undefined as View3dPosition | undefined,
  view2d: undefined as ResolvedView2dPosition | undefined,
  camera: {} as Record<string, unknown>,
  updateTowerPosition: vi.fn<(icao: string, position: unknown) => Promise<void>>(async () => {}),
}))
const fakeStore = vi.hoisted(() => (state: Record<string, unknown>) => {
  const hook = <T>(selector: (snapshot: Record<string, unknown>) => T): T => selector(state)
  return Object.assign(hook, { getState: () => state })
})

vi.mock('@/hooks/useActiveViewportCamera', () => ({ useActiveViewportCamera: () => fakes.camera }))
vi.mock('@/services/ModService', () => ({
  modService: { get3dPosition: () => fakes.view3d, get2dPosition: () => fakes.view2d },
}))
vi.mock('@/utils/tauriApi', () => ({ modApi: { updateTowerPosition: fakes.updateTowerPosition } }))
vi.mock('@/stores/airportStore', () => ({
  useAirportStore: fakeStore({
    currentAirport: { icao: 'KBIL', lat: 45.8077, lon: -108.5429, elevation: 3581 },
    towerHeight: 7.9,
  }),
}))
vi.mock('@/stores/measureStore', () => ({ useMeasureStore: fakeStore({}) }))
vi.mock('@/stores/replayStore', () => ({ useReplayStore: fakeStore({ playbackMode: 'live' }) }))
vi.mock('@/stores/runwayStore', () => ({ useRunwayStore: fakeStore({ getRunwaysWithCoordinates: () => [] }) }))
vi.mock('@/stores/settingsStore', () => ({ useSettingsStore: fakeStore({ ui: { askToContributePositions: false } }) }))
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
vi.mock('@/components/UI/SettingsModal', () => ({ default: () => null }))

import ControlsBar from '@/components/UI/ControlsBar'
import { applyPositionOffsets } from '@/utils/cameraGeometry'

const ORIGIN = { lat: 45.803755555555554, lon: -108.5397611111111, height: 40.2 }
const EYE = { lat: 45.803738, lon: -108.539728, height: 7.9 }
const SAVE_TITLE = 'Save current camera as default for this airport'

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

async function shiftSave(viewMode: '3d' | 'topdown', offset: [number, number, number]): Promise<unknown> {
  const [positionOffsetX, positionOffsetY, positionOffsetZ] = offset
  fakes.camera = { viewMode, heading: 30, pitch: 0, fov: 60, topdownAltitude: 2500, followZoom: 1, orbitDistance: 500 }
  Object.assign(fakes.camera, { positionOffsetX, positionOffsetY, positionOffsetZ, followingCallsign: null })
  const button = findButton(ControlsBar())
  if (!button?.props.onClick) throw new Error('no save button')
  button.props.onClick({ shiftKey: true })
  await vi.waitFor(() => expect(fakes.updateTowerPosition).toHaveBeenCalled())
  return fakes.updateTowerPosition.mock.calls[0][1]
}

beforeEach(() => {
  fakes.updateTowerPosition.mockClear()
  fakes.view3d = { ...EYE, viewOrigin: ORIGIN }
  fakes.view2d = undefined
  vi.stubGlobal('window', { confirm: () => true })
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

describe('Shift+save at a corrected tower', () => {
  it('writes the corrected eye for an untouched view, without a view origin', async () => {
    expect(await shiftSave('3d', [0, 0, 0])).toStrictEqual({ view3d: { ...EYE, heading: 30 } })
  })

  it('writes a moved view from its view origin, without a view origin', async () => {
    const base = { latitude: ORIGIN.lat, longitude: ORIGIN.lon, height: ORIGIN.height }
    const { latitude, longitude, height } = applyPositionOffsets(base, { x: 12, y: -7, z: -3 })

    const written = await shiftSave('3d', [12, -7, -3])

    expect(written).toStrictEqual({ view3d: { lat: latitude, lon: longitude, height, heading: 30 } })
  })

  it('writes the centre of an untouched topdown view that is centred on the tower', async () => {
    const written = await shiftSave('topdown', [0, 0, 0])

    expect(written).toStrictEqual({ view2d: { lat: EYE.lat, lon: EYE.lon, altitude: 2500, heading: 30 } })
  })

  it('writes a topdown view with a centre of its own from that centre', async () => {
    fakes.view2d = { lat: 45.8, lon: -108.5, altitude: 3000 }

    const written = await shiftSave('topdown', [0, 0, 0])

    expect(written).toStrictEqual({ view2d: { lat: 45.8, lon: -108.5, altitude: 2500, heading: 30 } })
  })
})
