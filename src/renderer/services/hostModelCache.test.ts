import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { followHostGeneration } from '@/services/hostModelCache'

const tauri = vi.hoisted(() => ({ isTauri: true, listen: vi.fn() }))

vi.mock('@/utils/tauriApi', () => ({ isTauri: () => tauri.isTauri }))
vi.mock('@tauri-apps/api/event', () => ({ listen: tauri.listen }))

type Handler = (event: { payload: { generation: number } }) => void

/** The listeners the host's events reach */
const listening = new Map<string, Set<Handler>>()

const raiseTo = (generation: number) => {
  for (const handler of listening.get('model-cache-generation') ?? []) handler({ payload: { generation } })
}

async function listen(event: string, handler: Handler): Promise<() => void> {
  const handlers = listening.get(event) ?? new Set()
  listening.set(event, handlers.add(handler))
  return () => handlers.delete(handler)
}

async function settle(): Promise<void> {
  await vi.dynamicImportSettled()
  await new Promise((resolve) => setTimeout(resolve, 0))
}

beforeEach(() => {
  tauri.isTauri = true
  listening.clear()
  tauri.listen.mockReset().mockImplementation(listen)
})

afterEach(() => vi.restoreAllMocks())

describe('the numbers the host tells the desktop window', () => {
  it('are passed on until the listener is taken off', async () => {
    const heard: number[] = []
    const stop = followHostGeneration((generation) => heard.push(generation))
    await settle()
    raiseTo(7)
    stop()
    raiseTo(8)

    expect(heard).toEqual([7])
    expect(listening.get('model-cache-generation')?.size).toBe(0)
  })

  it('reach no listener taken off before the host had it', async () => {
    const heard: number[] = []
    followHostGeneration((generation) => heard.push(generation))()
    await settle()
    raiseTo(7)

    expect(heard).toEqual([])
    expect(listening.get('model-cache-generation')?.size).toBe(0)
  })

  it('are not listened for in a browser', async () => {
    tauri.isTauri = false
    followHostGeneration(() => {})()
    await settle()

    expect(tauri.listen).not.toHaveBeenCalled()
  })

  it('are missed with a logged error when the host takes no listener', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const refusal = new Error('not allowed')
    tauri.listen.mockRejectedValue(refusal)
    followHostGeneration(() => {})
    await settle()

    expect(error).toHaveBeenCalledExactlyOnceWith(expect.any(String), refusal)
  })
})
