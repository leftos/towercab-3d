import { beforeEach, describe, expect, it, vi } from 'vitest'
import { type DetectionHost, detectAndIndex } from '@/services/msfsDetection'

const invoke = vi.hoisted(() => vi.fn<(command: string, args?: unknown) => Promise<unknown>>())

vi.mock('@tauri-apps/api/core', () => ({ invoke }))

const FOUND = {
  communityReachable: true,
  fsltlFound: true,
  fsltlPath: 'C:/Community/fsltl-traffic-base',
  aigFound: true,
  aigPath: 'C:/Community/aig-aitraffic-oci',
}

/** A host that notes what it is told, and the progress figures the caller saw */
function recording() {
  const indexed: string[] = []
  const recorded: unknown[] = []
  const figures: number[] = []
  const host: DetectionHost = {
    record: (result) => recorded.push(result),
    indexSource: async (source, basePath, onProgress) => {
      indexed.push(`${source} ${basePath}`)
      onProgress('half', 50)
    },
  }
  return {
    host,
    indexed,
    recorded,
    onProgress: (_status: string, progress?: number) => figures.push(progress ?? -1),
    figures,
  }
}

describe('detectAndIndex', () => {
  beforeEach(() => {
    invoke.mockReset()
    vi.restoreAllMocks()
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  it('records the answer and indexes both sources, sharing the progress between them', async () => {
    invoke.mockResolvedValue(FOUND)
    const { host, indexed, recorded, onProgress, figures } = recording()

    const result = await detectAndIndex('C:/Community', { fsltl: true, aig: true }, host, onProgress)

    expect(invoke).toHaveBeenCalledWith('detect_msfs_installations', { communityPath: 'C:/Community' })
    expect(result).toEqual(FOUND)
    expect(recorded).toEqual([FOUND])
    expect(indexed).toEqual([`fsltl ${FOUND.fsltlPath}`, `aig ${FOUND.aigPath}`])
    expect(figures).toEqual([0, 20, 40, 60, 80, 100])
  })

  it('indexes only the wanted source and reports the other as done', async () => {
    invoke.mockResolvedValue(FOUND)
    const { host, indexed, onProgress, figures } = recording()

    await detectAndIndex('C:/Community', { fsltl: false, aig: true }, host, onProgress)

    expect(indexed).toEqual([`aig ${FOUND.aigPath}`])
    expect(figures).toEqual([0, 20, 100, 60, 100])
  })

  it('counts a call that fails as a folder out of reach, and logs it', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    invoke.mockRejectedValue(new Error('no host'))
    const { host, indexed, recorded } = recording()

    const result = await detectAndIndex('C:/Community', { fsltl: true, aig: true }, host)

    expect(result).toEqual({ communityReachable: false, fsltlFound: false, aigFound: false })
    expect(recorded).toEqual([result])
    expect(indexed).toEqual([])
    expect(error).toHaveBeenCalledTimes(1)
  })
})
