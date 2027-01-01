import { describe, expect, it } from 'vitest'
import {
  createSharedFormReader,
  isUntouched,
  pictureOf,
  savedDefaultOf,
  viewsToOpen,
  withScreenStored,
  withSharedViews,
  withUrlCameraStored,
} from './deviceViews'
import { createMainViewport } from './viewportHelpers'

const saved = (heading: number) => ({
  heading,
  pitch: -5,
  fov: 50,
  positionOffsetX: 1,
  positionOffsetY: 2,
  positionOffsetZ: 3,
  topdownAltitude: 4000,
})
const main = (heading: number) => createMainViewport(heading)
const own = (heading: number) => ({ viewports: [main(heading)], activeViewportId: 'main' })
const none = { viewports: [], activeViewportId: 'main' }

/** An airport opened without a view of this device */
const opened = {
  currentAirportIcao: 'KOAK',
  airportViewportConfigs: {},
  viewports: [main(10)],
  activeViewportId: 'main',
  openedView: pictureOf([main(10)]),
  flownView: null,
}

describe('savedDefaultOf', () => {
  it('gives the default of the view mode, with the altitude for a top-down view only', () => {
    const config = { ...none, default3d: saved(200), default2d: saved(90) }
    const { topdownAltitude, ...camera } = saved(200)
    expect(savedDefaultOf(config, '3d')).toEqual(camera)
    expect(savedDefaultOf(config, 'topdown')).toEqual({ ...camera, heading: 90, topdownAltitude })
    expect(savedDefaultOf({ ...none, default2d: saved(90) }, '3d')).toBeNull()
  })
})

describe('viewsToOpen', () => {
  it('restores a stored view and makes a default one otherwise', () => {
    const fresh = () => main(10)
    expect(viewsToOpen(own(123), fresh)).toMatchObject({ ...own(123), openedView: null })
    expect(viewsToOpen({ ...none, default3d: saved(200) }, fresh).viewports[0].cameraState.heading).toBe(200)
    expect(viewsToOpen(undefined, fresh)).toEqual({ ...own(10), openedView: pictureOf([main(10)]) })
  })
})

describe('isUntouched', () => {
  const withCamera = (camera: object) => [{ ...main(10), cameraState: { ...main(10).cameraState, ...camera } }]
  const seen = { heading: 140, pitch: -60 }

  it.each<[string, object, boolean]>([
    ['left alone', {}, true],
    ['with fields that are no view', { viewports: withCamera({ cameraVersion: 4, followingCallsign: 'UAL1' }) }, true],
    ['where its flight put it', { viewports: withCamera(seen), flownView: seen }, true],
    ['turned in its flight', { viewports: withCamera({ ...seen, heading: 20 }), flownView: seen }, false],
    ['turned', { viewports: withCamera({ heading: 11 }) }, false],
    ['with an inset', { viewports: [main(10), { ...main(10), id: 'inset-1' }] }, false],
    ['of an airport with a stored view', { airportViewportConfigs: { KOAK: own(10) } }, false],
    ['opened with a view of this device', { openedView: null }, false],
  ])('judges a view %s', (_case, change, untouched) => {
    const state = { ...opened, ...change }
    expect(isUntouched(state)).toBe(untouched)
    expect(withScreenStored(state) === state.airportViewportConfigs).toBe(untouched)
  })
})

describe('withSharedViews', () => {
  it('fills only airports without a view, from a config that holds one', () => {
    const { heading, pitch, fov } = saved(90)
    const mainCamera = { ...main(90).cameraState, heading, pitch, fov }
    const shared = { KOAK: { mainCamera }, KSFO: { mainCamera }, KJFK: { datablockPosition: 3 as const } }
    const configs = withSharedViews({ KOAK: own(123), KSFO: { ...none, default3d: saved(200) } }, shared)
    expect(Object.keys(configs)).toEqual(['KOAK', 'KSFO'])
    expect(configs.KOAK).toEqual(own(123))
    expect(configs.KSFO).toMatchObject({ viewports: [{ cameraState: { heading: 90 } }], default3d: saved(200) })
  })
})

describe('withUrlCameraStored', () => {
  it('changes the active view alone', () => {
    const config = { viewports: [main(10), { ...main(20), id: 'inset-1' }], activeViewportId: 'inset-1' }
    const camera = { ...saved(234), viewMode: 'topdown' }
    const { viewports } = withUrlCameraStored(config, camera, { distance: 500, heading: 0, pitch: 20 })
    expect(viewports[0]).toEqual(main(10))
    expect(viewports[1].cameraState).toMatchObject(camera)
  })
})

describe('createSharedFormReader', () => {
  it('reads the same form for another view, and another one for a saved default', () => {
    const read = createSharedFormReader()
    const form = read({ KOAK: own(10) })
    expect(read({ KOAK: own(20) })).toBe(form)
    expect(read({ KOAK: { ...own(20), default3d: saved(200) } })).not.toBe(form)
  })
})
