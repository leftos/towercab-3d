import * as Cesium from 'cesium'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  ...(await import('@/hooks/hookRenderer.testing')).reactFake,
}))

import { hookState } from '@/hooks/hookRenderer.testing'
import { useBinocularKeys } from '@/hooks/useBinocularKeys'
import { useAirportStore } from '@/stores/airportStore'
import { pressActiveBinoculars } from '@/stores/binocularPress'
import { useBinocularStore } from '@/stores/binocularStore'
import { useUIFeedbackStore } from '@/stores/uiFeedbackStore'
import { useViewportStore } from '@/stores/viewportStore'
import type { Airport } from '@/types'

type Listener = (event: Record<string, unknown>) => void
const zoom = () => useBinocularStore.getState()

class Field {}

let onWindow: Map<string, Listener>
let onCanvas: Map<string, Listener>
const getPickRay = vi.fn(({ x, y }: Cesium.Cartesian2) => ({ direction: new Cesium.Cartesian3(x, y, 0) }))

function listening(listeners: Map<string, Listener>) {
  return {
    addEventListener: (name: string, listener: Listener) => listeners.set(name, listener),
    removeEventListener: (name: string) => listeners.delete(name),
  }
}

function render(isInputEnabled = true): void {
  const viewer = { canvas: listening(onCanvas), camera: { getPickRay }, isDestroyed: () => false }
  hookState.begin()
  // biome-ignore lint/correctness/useHookAtTopLevel: driven by the minimal renderer above, one render per call
  useBinocularKeys(viewer as unknown as Cesium.Viewer, 'main', isInputEnabled)
  hookState.runEffects()
}

const down = (timeStamp: number, event: Record<string, unknown> = {}) =>
  onWindow.get('keydown')?.({ key: 'b', repeat: false, timeStamp, ...event })
const up = (timeStamp: number, event: Record<string, unknown> = {}) =>
  onWindow.get('keyup')?.({ key: 'b', timeStamp, ...event })

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  hookState.reset()
  onWindow = new Map()
  onCanvas = new Map()
  for (const name of ['HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement']) vi.stubGlobal(name, Field)
  vi.stubGlobal('window', { location: { search: '' }, ...listening(onWindow) })
  useBinocularStore.setState(useBinocularStore.getInitialState(), true)
  useViewportStore.setState(useViewportStore.getInitialState(), true)
  useUIFeedbackStore.setState(useUIFeedbackStore.getInitialState(), true)
  useAirportStore.setState({ currentAirport: { icao: 'KSFO' } as Airport })
  render()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('B', () => {
  it('held zooms until it is let go, whatever repeats', () => {
    down(0)
    for (const at of [500, 530, 560]) down(at, { repeat: true })
    expect(zoom().hold).toBe('held')
    up(900)
    expect(zoom().hold).toBeNull()
  })

  it('tapped keeps the zoom until it is tapped again', () => {
    down(0)
    up(100)
    expect(zoom().hold).toBe('latched')
    down(3000)
    up(3100)
    expect(zoom().hold).toBeNull()
  })

  it('works with Shift or Caps Lock', () => {
    down(0, { key: 'B' })
    expect(zoom().hold).toBe('held')
    up(900, { key: 'B' })
    expect(zoom().hold).toBeNull()
  })

  it.each(['ctrlKey', 'metaKey', 'altKey'])('with %s is not ours', (modifier) => {
    down(0, { [modifier]: true })
    expect(zoom().hold).toBeNull()
  })

  it('typed into a field is not ours', () => {
    down(0, { target: new Field() })
    expect(zoom().hold).toBeNull()
  })

  it('does nothing under a menu, and in a window whose view is not the active one', () => {
    useUIFeedbackStore.getState().pushModal()
    down(0)
    expect(zoom().hold).toBeNull()
    useUIFeedbackStore.getState().popModal()
    useViewportStore.setState({ activeViewportId: 'inset-1' })
    down(0)
    expect(zoom().hold).toBeNull()
  })

  it('let go under a menu or a field still ends the hold', () => {
    down(0)
    useUIFeedbackStore.getState().pushModal()
    up(900, { target: new Field() })
    expect(zoom().hold).toBeNull()
  })

  it.each([
    ['another character', 0, 900, null],
    ['another character after a tap', 0, 100, 'latched'],
  ])('let go as %s, since Alt went down meanwhile, is still let go', (_name, pressedAt, at, hold) => {
    down(pressedAt, { code: 'KeyB' })
    up(at, { key: '∫', code: 'KeyB', altKey: true })
    expect(zoom().hold).toBe(hold)
  })

  it('let go does not end a hold of the button on the screen that began after it', () => {
    down(0, { code: 'KeyB' })
    zoom().close()
    pressActiveBinoculars(500)
    up(900, { code: 'KeyB' })
    expect(zoom().hold).toBe('held')
  })

  it('another key let go does not end it', () => {
    down(0)
    up(900, { key: 'w' })
    expect(zoom().hold).toBe('held')
  })
})

it.each([
  ['a hold', 0],
  ['a kept zoom', 1],
])('%s ends when the window loses the focus', (_name, taps) => {
  down(0)
  if (taps) up(100)
  onWindow.get('blur')?.({})
  expect(zoom().hold).toBeNull()
})

describe('the point under the pointer', () => {
  const move = (pointerType: string) => onCanvas.get('pointermove')?.({ pointerType, offsetX: 12, offsetY: 34 })

  it('is the one the zoom aims at', () => {
    move('mouse')
    down(0)
    expect(zoom().direction).toEqual(new Cesium.Cartesian3(12, 34, 0))
  })

  it.each([
    ['the pointer never came over the view', () => {}],
    [
      'the pointer left it',
      () => {
        move('mouse')
        onCanvas.get('pointerleave')?.({})
      },
    ],
    ['it was a finger', () => move('touch')],
  ])('is the middle when %s', (_name, prepare) => {
    prepare()
    down(0)
    expect(zoom()).toMatchObject({ hold: 'held', direction: null })
  })
})

it('listens to nothing in an inset that is not activated', () => {
  render(false)
  expect([...onWindow.keys(), ...onCanvas.keys()]).toEqual([])
})
