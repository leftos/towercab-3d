import type { ReactElement } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  ...(await import('@/hooks/hookRenderer.testing')).reactFake,
  useCallback: (callback: unknown) => callback,
}))

import InsetCesiumViewer from '@/components/Viewport/InsetCesiumViewer'
import { hookState } from '@/hooks/hookRenderer.testing'
import { useViewportStore } from '@/stores/viewportStore'

type Element = ReactElement<{ ref: { current: unknown }; children: Element[] }>

const ORIGIN = 'http://localhost'
const contentWindow = { postMessage: () => {} }
const focus = vi.fn()
let hear: (event: unknown) => void

function render(): Element {
  hookState.begin()
  const element = InsetCesiumViewer({ viewportId: 'inset-1' }) as Element
  element.props.ref.current = {
    getBoundingClientRect: () => ({ width: 300, height: 200 }),
    closest: () => ({ getBoundingClientRect: () => ({ width: 900, height: 600 }) }),
  }
  hookState.runLayoutEffects()
  hookState.runEffects()
  return element
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('window', {
    location: { origin: ORIGIN, search: '' },
    addEventListener: (name: string, listener: typeof hear) => {
      if (name === 'message') hear = listener
    },
    removeEventListener: () => {},
  })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => {})
  useViewportStore.setState(useViewportStore.getInitialState(), true)
  hookState.reset()
})

afterEach(() => {
  hookState.unmount()
  vi.unstubAllGlobals()
})

it.each([
  ['was active already, as after it was added', 'inset-1'],
  ['was not active', 'main'],
])('a click in an inset that %s gives it the keys', (_name, activeViewportId) => {
  const [main] = useViewportStore.getState().viewports
  useViewportStore.setState({ viewports: [main, { ...main, id: 'inset-1' }], activeViewportId })
  render()
  render()
  render().props.children[0].props.ref.current = { contentWindow, focus }
  focus.mockClear()
  hear({ origin: ORIGIN, source: contentWindow, data: { type: 'inset-focus', viewportId: 'inset-1' } })
  expect(useViewportStore.getState().activeViewportId).toBe('inset-1')
  expect(focus).toHaveBeenCalled()
})
