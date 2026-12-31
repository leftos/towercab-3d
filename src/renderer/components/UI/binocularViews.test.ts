import { createElement, type FunctionComponent, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StateCreator } from 'zustand'

/** The stores as hooks that only read */
vi.mock('zustand', async (importOriginal) => {
  const { createStore } = await import('zustand/vanilla')
  const make = (initializer: StateCreator<unknown>) => {
    const store = createStore(initializer)
    return Object.assign((selector: (state: unknown) => unknown) => selector(store.getState()), store)
  }
  return {
    ...(await importOriginal<typeof import('zustand')>()),
    create: (initializer?: StateCreator<unknown>) => (initializer ? make(initializer) : make),
  }
})
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useRef: (initial: unknown) => ({ current: initial }),
  useState: (initial: unknown) => [initial, () => {}],
  useCallback: (callback: unknown) => callback,
  useEffect: () => {},
  useLayoutEffect: () => {},
}))
vi.mock('@/utils/deviceDetection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/deviceDetection')>()),
  isTouchDevice: () => true,
}))

import BinocularButton from '@/components/UI/BinocularButton'
import BinocularOverlay from '@/components/UI/BinocularOverlay'
import CommandInput from '@/components/UI/CommandInput'
import MagnificationIndicator from '@/components/UI/MagnificationIndicator'
import TouchControls from '@/components/UI/TouchControls'
import { BINOCULAR_BUTTON_FACTOR } from '@/constants'
import { useAirportStore } from '@/stores/airportStore'
import { useBinocularStore } from '@/stores/binocularStore'
import { useViewportStore } from '@/stores/viewportStore'
import type { Airport } from '@/types'

type Props = Record<string, unknown> & { children?: ReactNode }

const zoom = () => useBinocularStore.getState()
const kept = () => useViewportStore.getState().viewports[0].cameraState
const drawn = (component: FunctionComponent) => renderToStaticMarkup(createElement(component))
const open = (progress: number) => {
  zoom().open({ callsign: null, direction: null }, 7.46, 0)
  zoom().setProgress(progress)
}

/** Every element a component renders, those of the components inside it included */
function elementsOf(node: ReactNode): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(elementsOf)
  if (!isValidElement<Props>(node)) return []
  const inside = typeof node.type === 'function' ? (node.type as (props: Props) => ReactNode)(node.props) : null
  return [node, ...elementsOf(inside), ...elementsOf(node.props.children)]
}

const classed = (component: () => ReactNode, name: string) =>
  elementsOf(component()).find((element) => String(element.props.className ?? '').includes(name))?.props ?? {}
const call = (handler: unknown, event: Record<string, unknown> = {}) =>
  (handler as (event: Record<string, unknown>) => void)({
    preventDefault: () => {},
    currentTarget: { setPointerCapture: () => {} },
    ...event,
  })

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  useBinocularStore.setState(useBinocularStore.getInitialState(), true)
  useViewportStore.setState(useViewportStore.getInitialState(), true)
  useAirportStore.setState({ currentAirport: { icao: 'KSFO' } as Airport })
  useViewportStore.getState().setFov(20)
})

describe('the frame over the view', () => {
  it('is hidden without a zoom', () => {
    expect(drawn(BinocularOverlay)).toMatch(/^<div[^>]* hidden=""/)
  })

  it('shows only the strength, and closes in as the zoom opens', () => {
    open(0.5)
    const half = drawn(BinocularOverlay)
    expect(half).not.toContain('hidden')
    expect(half.replace(/<[^>]*>/g, '')).toBe('7.5x')
    expect(half).toContain('scale(1.175)')
    zoom().setProgress(1)
    expect(drawn(BinocularOverlay)).toContain('scale(1)')
  })
})

describe('the factor of the kept view', () => {
  it('is shown again once the zoom has closed', () => {
    expect(drawn(MagnificationIndicator)).toContain('3.0x')
    open(1)
    expect(drawn(MagnificationIndicator)).toBe('')
    zoom().close()
    expect(drawn(MagnificationIndicator)).toBe('')
    zoom().cut()
    expect(drawn(MagnificationIndicator)).toContain('3.0x')
  })

  it('is hidden while an inset is zoomed', () => {
    zoom().reportInset('inset-1', true)
    expect(drawn(MagnificationIndicator)).toBe('')
    zoom().reportInset('inset-1', false)
    expect(drawn(MagnificationIndicator)).toContain('3.0x')
  })
})

describe('the hint for commands', () => {
  it('leaves its place to the strength while the main view is zoomed', () => {
    useViewportStore.setState({ currentAirportIcao: 'KSFO' })
    expect(drawn(CommandInput)).toContain('command-idle-hint')
    open(1)
    expect(drawn(CommandInput)).not.toContain('command-idle-hint')
    zoom().cut()
    zoom().reportInset('inset-1', true)
    expect(drawn(CommandInput)).toContain('command-idle-hint')
  })
})

describe('the button on a touch screen', () => {
  const button = () => classed(BinocularButton, 'binocular-button')

  it('stands with the other touch buttons', () => {
    expect(drawn(TouchControls)).toContain('binocular-button')
  })

  it('zooms the middle while it is held', () => {
    call(button().onPointerDown, { timeStamp: 100 })
    expect(zoom()).toMatchObject({ hold: 'held', direction: null })
    expect(button()['aria-pressed']).toBe(true)
    call(button().onPointerUp, { timeStamp: 900 })
    expect(zoom().hold).toBeNull()
  })

  it('keeps the zoom after a tap until the next one', () => {
    call(button().onPointerDown, { timeStamp: 100 })
    call(button().onPointerUp, { timeStamp: 200 })
    call(button().onClick, { detail: 1, timeStamp: 201 })
    expect(zoom().hold).toBe('latched')
    call(button().onPointerDown, { timeStamp: 3000 })
    call(button().onPointerUp, { timeStamp: 3100 })
    expect(zoom().hold).toBeNull()
  })

  it('ends a hold whose finger the system takes away', () => {
    call(button().onPointerDown, { timeStamp: 100 })
    call(button().onPointerCancel, { timeStamp: 120 })
    expect(zoom().hold).toBeNull()
  })

  it('works from a keyboard or a screen reader as a tap', () => {
    call(button().onClick, { detail: 0, timeStamp: 100 })
    expect(zoom().hold).toBe('latched')
    call(button().onClick, { detail: 0, timeStamp: 5000 })
    expect(zoom().hold).toBeNull()
  })
})

describe.each([
  ['a tap', ['onPointerDown', 'onTouchStart', 'onPointerUp', 'onTouchEnd', 'onClick']],
  ['a mouse click', ['onPointerDown', 'onPointerUp', 'onClick']],
])('%s on + or -', (_name, events) => {
  const press = (name: string) => {
    const props = classed(TouchControls, name)
    for (const event of events) if (props[event]) call(props[event], { button: 0, detail: 1 })
  }

  it('changes the strength by one step', () => {
    open(1)
    press('zoom-in')
    expect(zoom().strength).toBeCloseTo(7.46 * BINOCULAR_BUTTON_FACTOR, 10)
    press('zoom-out')
    expect(zoom().strength).toBeCloseTo(7.46, 10)
  })

  it('changes the field of view by one step without a zoom', () => {
    press('zoom-in')
    expect(kept().fov).toBeCloseTo(18, 10)
    press('zoom-out')
    expect(kept().fov).toBeCloseTo(20, 10)
  })
})

it('another button of the mouse on + does nothing', () => {
  open(1)
  const { onPointerDown } = classed(TouchControls, 'zoom-in')
  if (onPointerDown) call(onPointerDown, { button: 2 })
  expect(zoom().strength).toBe(7.46)
})

describe('the other touch controls over a zoomed view', () => {
  it('+ and - change the strength and leave the view', () => {
    open(1)
    const before = kept()
    call(classed(TouchControls, 'zoom-in').onClick)
    const stronger = zoom().strength
    expect(stronger).toBeGreaterThan(7.46)
    call(classed(TouchControls, 'zoom-out').onClick)
    expect(zoom().strength).toBeLessThan(stronger)
    expect(kept()).toBe(before)
  })

  it('the joystick does nothing', () => {
    const joystick = () => elementsOf(TouchControls()).find((element) => 'onLongPress' in element.props)?.props.onMove
    const move = joystick() as (x: number, y: number) => void
    open(1)
    const before = kept()
    move(1, 1)
    expect(kept()).toBe(before)
    zoom().cut()
    move(1, 1)
    expect(kept()).not.toBe(before)
  })
})
