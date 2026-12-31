import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { StateCreator } from 'zustand'

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  ...(await import('@/hooks/hookRenderer.testing')).reactFake,
  useCallback: (callback: unknown) => callback,
}))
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
vi.mock('@/utils/deviceDetection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/utils/deviceDetection')>()),
  isTouchDevice: () => true,
}))

import TouchControls from '@/components/UI/TouchControls'
import { hookState } from '@/hooks/hookRenderer.testing'
import { useBinocularStore } from '@/stores/binocularStore'
import { useViewportStore } from '@/stores/viewportStore'

type Props = Record<string, unknown> & { children?: ReactNode }

const zoom = () => useBinocularStore.getState()
const kept = () => useViewportStore.getState().viewports[0].cameraState

let animate: () => void
let joystick: Props

function find(node: ReactNode, prop: string): ReactElement<Props> | undefined {
  if (Array.isArray(node)) return node.map((child) => find(child, prop)).find(Boolean)
  if (!isValidElement<Props>(node)) return undefined
  return prop in node.props ? node : find(node.props.children, prop)
}

function touch(name: 'onTouchStart' | 'onTouchMove' | 'onTouchEnd'): void {
  const handler = joystick[name] as (event: unknown) => void
  handler({ preventDefault: () => {}, touches: [{ clientX: 50, clientY: 0 }] })
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('window', { location: { search: '' }, setTimeout: () => 1, clearTimeout: () => {} })
  vi.stubGlobal('requestAnimationFrame', (next: typeof animate) => {
    animate = next
    return 1
  })
  vi.stubGlobal('cancelAnimationFrame', () => {})
  useBinocularStore.setState(useBinocularStore.getInitialState(), true)
  useViewportStore.setState(useViewportStore.getInitialState(), true)
  hookState.reset()
  hookState.begin()
  const element = find(TouchControls(), 'onLongPress') as ReactElement<Props>
  hookState.reset()
  joystick = (element.type as (props: Props) => ReactElement<Props>)(element.props).props
  const ref = joystick.ref as { current: unknown }
  ref.current = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) }
  hookState.runEffects()
})

afterEach(() => {
  hookState.unmount()
  vi.unstubAllGlobals()
})

it.each([
  ['pushed before the zoom', true],
  ['pushed during it', false],
])('a joystick %s leaves the view until it is let go, also after the zoom has closed', (_name, isBefore) => {
  if (isBefore) touch('onTouchStart')
  zoom().open({ callsign: null, direction: null }, 7, 0)
  if (!isBefore) touch('onTouchStart')
  animate()
  zoom().cut()
  const before = kept()
  animate()
  touch('onTouchMove')
  animate()
  expect(kept()).toBe(before)
  touch('onTouchEnd')
  touch('onTouchStart')
  animate()
  expect(kept()).not.toBe(before)
})
