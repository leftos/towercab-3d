import { describe, expect, it, vi } from 'vitest'
import type { SharedWorkerInboundMessage } from '@/types/shared-worker'

/** One window's end of the worker: what it was sent, and a way for it to send. */
function fakePort() {
  return {
    onmessage: null as ((event: { data: SharedWorkerInboundMessage }) => void) | null,
    onmessageerror: null,
    postMessage: vi.fn<(message: { type: string; payload: unknown }) => void>(),
    start: () => {},
  }
}

type FakePort = ReturnType<typeof fakePort>

const scope = { onconnect: null as ((event: { ports: FakePort[] }) => void) | null }
vi.stubGlobal('self', scope)
vi.spyOn(console, 'log').mockImplementation(() => {})
await import('@/workers/shared-data.worker')

function connect(): FakePort {
  const port = fakePort()
  scope.onconnect?.({ ports: [port] })
  return port
}

function connectInset(viewportId: string): FakePort {
  const port = connect()
  port.onmessage?.({ data: { type: 'register-inset', viewportId, source: 'inset' } })
  return port
}

/** The scenery errors the worker sent to a window. */
function errorsSentTo(port: FakePort): unknown[] {
  return port.postMessage.mock.calls
    .map(([message]) => message)
    .filter(({ type }) => type === 'inset-scenery-error')
    .map(({ payload }) => payload)
}

describe('a scenery error from an inset', () => {
  it('goes to the main window alone and is not kept for an inset that registers later', () => {
    const main = connect()
    const reporting = connectInset('inset-1')
    const other = connectInset('inset-2')
    const report = { modId: 'mods/scenery/ksfo', kind: 'load', modelId: 'tower', error: 'e', fix: 'f' }

    reporting.onmessage?.({ data: { type: 'inset-scenery-error', payload: report, source: 'inset' } })
    const later = connectInset('inset-3')

    expect(errorsSentTo(main)).toEqual([report])
    expect([reporting, other, later].flatMap(errorsSentTo)).toEqual([])
  })
})
