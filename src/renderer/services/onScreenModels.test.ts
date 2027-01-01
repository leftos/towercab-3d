import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ModelInfo } from '@/services/AircraftModelService'

const host = vi.hoisted(() => ({ isRemote: false, invoke: vi.fn() }))

vi.mock('@tauri-apps/api/core', () => ({ invoke: host.invoke }))
vi.mock('@/utils/remoteMode', () => ({ isRemoteMode: () => host.isRemote }))
vi.mock('@/services/MSFSModelConversionService', () => ({ MSFSModelConversionService: {} }))

let reportOnScreen: typeof import('@/services/onScreenModels')['reportOnScreen']
let noteConverted: typeof import('@/services/convertedAnswers')['noteConverted']

const answer = (modelUrl: string, matchType = 'exact') => ({ modelUrl, matchType }) as ModelInfo

function converted(modelName: string, source: 'fsltl' | 'aig' = 'fsltl'): ModelInfo {
  const info = answer(`${source}/${modelName}`)
  noteConverted(info, { modelName, source })
  return info
}

/** The sets the host was told, each in order */
const reports = (): string[][] =>
  host.invoke.mock.calls.map(([command, { models }]) => {
    expect(command).toBe('report_models_on_screen')
    return models.map(({ source, title }: { source: string; title: string }) => `${source} ${title}`).sort()
  })

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

async function pass(...answers: ModelInfo[]): Promise<void> {
  reportOnScreen(new Map(answers.map((info, i) => [i, info])).values())
  await settle()
}

beforeEach(async () => {
  host.isRemote = false
  host.invoke.mockReset().mockResolvedValue(undefined)
  vi.resetModules()
  ;({ reportOnScreen } = await import('@/services/onScreenModels'))
  ;({ noteConverted } = await import('@/services/convertedAnswers'))
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('the report of the models on screen', () => {
  it('is sent for the first set and not for the same one in another order or more often', async () => {
    const [a, b] = [converted('A'), converted('B', 'aig')]
    await pass(a, b)
    await pass(b, a)
    await pass(a, b, converted('A'))

    expect(reports()).toEqual([['aig B', 'fsltl A']])
  })

  it('is sent when a model comes, goes or gives way to another', async () => {
    const [a, b, c] = [converted('A'), converted('B'), converted('C')]
    for (const answers of [[a], [a, b], [b], [c], []]) await pass(...answers)

    expect(reports()).toEqual([['fsltl A'], ['fsltl A', 'fsltl B'], ['fsltl B'], ['fsltl C'], []])
  })

  it('tells one title of two sources apart', async () => {
    await pass(converted('A'))
    await pass(converted('A', 'aig'))

    expect(reports()).toEqual([['fsltl A'], ['aig A']])
  })

  it('leaves out built-in and pending answers', async () => {
    const others = [answer('./b738.glb'), answer('', 'pending')]
    await pass(converted('A'), ...others)
    await pass(converted('A'))

    expect(reports()).toEqual([['fsltl A']])
  })

  it('replaces what the page reported before it was loaded again, even with nothing', async () => {
    await pass()
    await pass()

    expect(reports()).toEqual([[]])
  })

  it('is not sent by a browser', async () => {
    host.isRemote = true
    await pass(converted('A'))

    expect(host.invoke).not.toHaveBeenCalled()
  })

  it('waits for the call under way, then tells what is on screen by then', async () => {
    let end = () => {}
    host.invoke.mockReturnValueOnce(new Promise<void>((resolve) => (end = resolve)))
    await pass(converted('A'))
    await pass(converted('B'))
    expect(reports()).toEqual([['fsltl A']])

    end()
    await settle()
    await pass(converted('C'))
    expect(reports()).toEqual([['fsltl A'], ['fsltl C']])
  })

  it('waits 5 s after a failed call, then tells what is on screen by then; the failures are logged once', async () => {
    vi.useFakeTimers()
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const refusal = new Error('no folder')
    host.invoke.mockRejectedValueOnce(refusal).mockRejectedValueOnce(refusal)
    const [a, b, c] = [converted('A'), converted('B'), converted('C')]
    const passAfter = async (ms: number, info: ModelInfo) => {
      await vi.advanceTimersByTimeAsync(ms)
      reportOnScreen([info])
      await vi.advanceTimersByTimeAsync(0)
    }

    await passAfter(0, a)
    for (let i = 0; i < 49; i++) await passAfter(100, i % 2 ? a : b)
    await passAfter(99, c)
    expect(reports()).toEqual([['fsltl A']])

    await passAfter(1, c)
    await passAfter(4999, a)
    expect(reports()).toEqual([['fsltl A'], ['fsltl C']])
    await passAfter(1, c)
    await passAfter(0, c)
    await passAfter(0, b)
    expect(reports()).toEqual([['fsltl A'], ['fsltl C'], ['fsltl C'], ['fsltl B']])
    expect(error).toHaveBeenCalledExactlyOnceWith(expect.any(String), refusal)
  })
})
