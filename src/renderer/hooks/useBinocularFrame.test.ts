import type { RefObject } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  ...(await import('@/hooks/hookRenderer.testing')).reactFake,
}))

import { hookState } from '@/hooks/hookRenderer.testing'
import { useBinocularFrame } from '@/hooks/useBinocularFrame'
import { useBinocularStore } from '@/stores/binocularStore'

const view = { clientWidth: 400, clientHeight: 200 }
const putImageData = vi.fn()
const context = {
  createImageData: (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) }),
  putImageData,
}
let canvas: Record<string, unknown>
let resize: () => void
let idle: Map<number, () => void>

const runIdle = () => {
  const queued = [...idle.values()]
  idle.clear()
  for (const run of queued) run()
}

beforeEach(() => {
  putImageData.mockClear()
  hookState.reset()
  idle = new Map()
  Object.assign(view, { clientWidth: 400, clientHeight: 200 })
  canvas = { width: 0, height: 0, dataset: {}, getContext: () => context, closest: () => view }
  let handle = 0
  vi.stubGlobal('window', {
    requestIdleCallback: (run: () => void) => {
      idle.set(++handle, run)
      return handle
    },
    cancelIdleCallback: (cancelled: number) => idle.delete(cancelled),
  })
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback
      }
      observe() {
        resize()
      }
      disconnect() {}
    },
  )
  useBinocularStore.setState(useBinocularStore.getInitialState(), true)
  hookState.begin()
  useBinocularFrame({ current: canvas } as unknown as RefObject<HTMLCanvasElement>)
  hookState.runEffects()
})

afterEach(() => {
  hookState.unmount()
  vi.unstubAllGlobals()
})

it('the frame is drawn in idle time, not when the zoom opens', () => {
  useBinocularStore.getState().open({ callsign: null, direction: null }, 7, 0)
  useBinocularStore.getState().setProgress(0.5)
  expect(putImageData).not.toHaveBeenCalled()
  runIdle()
  expect(putImageData).toHaveBeenCalledOnce()
  expect(canvas).toMatchObject({ width: 100, height: 50 })
})

it('a resize draws it anew once, for the last size', () => {
  runIdle()
  view.clientWidth = 600
  resize()
  view.clientWidth = 800
  resize()
  runIdle()
  expect(putImageData).toHaveBeenCalledTimes(2)
  expect(canvas).toMatchObject({ width: 200, height: 50 })
  resize()
  runIdle()
  expect(putImageData).toHaveBeenCalledTimes(2)
})

it('a view that shows nothing yet, or is gone, gets no frame', () => {
  view.clientWidth = 0
  runIdle()
  resize()
  hookState.unmount()
  runIdle()
  expect(putImageData).not.toHaveBeenCalled()
})
