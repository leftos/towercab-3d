import { spawnSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { warnModels } from '../scripts/dev/film/filmApp'
import { createBuildFolder, orHung, removeBuildFolder, removeOldBuilds } from '../scripts/dev/film/filmBuild'
import { renderSizeProblem } from '../scripts/dev/film/filmPlan'
import { encoderSink, removeClips } from '../scripts/dev/film/filmRender'

const HOUR_MS = 3_600_000

let root: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'tc3d-film-'))
})

afterEach(() => {
  vi.useRealTimers()
  rmSync(root, { recursive: true, force: true })
})

/** A child process whose stdin is full and stays full. */
function stuckChild() {
  const stdin = Object.assign(new EventEmitter(), { write: () => false, end: () => {} })
  return Object.assign(new EventEmitter(), { stdin, stderr: new EventEmitter(), kill: vi.fn() })
}

describe('waits for a child process', () => {
  it('kill it and fail as hung when it does not end', async () => {
    vi.useFakeTimers()
    const kill = vi.fn()
    const wait = expect(orHung(new Promise(() => {}), 'the build', 600_000, kill)).rejects.toThrow(/^hung: the build/)
    await vi.advanceTimersByTimeAsync(600_000)
    await wait
    expect(kill).toHaveBeenCalledOnce()
  })

  it('give what the work gives or throws, and leave no timer behind', async () => {
    vi.useFakeTimers()
    const kill = vi.fn()
    await expect(orHung(Promise.resolve(3), 'the build', 1000, kill)).resolves.toBe(3)
    await expect(orHung(Promise.reject(new Error('code 1')), 'the build', 1000, kill)).rejects.toThrow('code 1')
    expect(vi.getTimerCount()).toBe(0)
    expect(kill).not.toHaveBeenCalled()
  })

  it('are guarded for ffmpeg while it takes no picture and while it finishes the clip', async () => {
    vi.useFakeTimers()
    const child = stuckChild()
    const sink = encoderSink(child as never, 'take.mp4')
    const write = expect(sink.write(Buffer.from('picture'))).rejects.toThrow(/^hung: /)
    await vi.advanceTimersByTimeAsync(120_000)
    await write
    expect(child.kill).toHaveBeenCalledTimes(1)
    const close = expect(sink.close()).rejects.toThrow(/^hung: /)
    await vi.advanceTimersByTimeAsync(300_000)
    await close
    expect(child.kill).toHaveBeenCalledTimes(2)
  })
})

describe('the folder a run builds into', () => {
  it('is its own, and is removed at the end of the run', () => {
    const first = createBuildFolder(root)
    removeBuildFolder()
    const second = createBuildFolder(root)
    expect(second).not.toBe(first)
    expect(readdirSync(root).map((name) => join(root, name))).toEqual([second])
    writeFileSync(join(second, 'index.html'), '')
    removeBuildFolder()
    removeBuildFolder()
    expect(readdirSync(root)).toEqual([])
  })

  it('is removed by a later run when it was left behind over a day ago', () => {
    const now = Date.now()
    for (const [name, hours] of [['old', 25], ['new', 23]] as const) {
      mkdirSync(join(root, name))
      const at = new Date(now - hours * HOUR_MS)
      utimesSync(join(root, name), at, at)
    }
    removeOldBuilds(root, now)
    expect(readdirSync(root)).toEqual(['new'])
    expect(() => removeOldBuilds(join(root, 'missing'), now)).not.toThrow()
  })
})

describe('--render', () => {
  it.each([
    [[1281, 720], 60, true],
    [[1280, 721], 30, true],
    [[1280, 720], 60, false],
    [[1281, 721], undefined, false],
  ] as const)('judges the size %j at %s frames a second', (size, fps, isRefused) => {
    const problem = renderSizeProblem(size, fps)
    expect(problem !== null).toBe(isRefused)
    if (problem) expect(problem).toContain(`${size[0]}x${size[1]}`)
  })

  it('removes the clip and the frames an earlier run left for its takes, and no others', () => {
    for (const name of ['a', 'b']) {
      writeFileSync(join(root, `${name}.mp4`), 'clip')
      mkdirSync(join(root, `${name}-frames`))
      writeFileSync(join(root, `${name}-frames`, '00001.jpg'), 'frame')
    }
    removeClips(root, ['a', 'c'])
    expect(readdirSync(root).sort()).toEqual(['b-frames', 'b.mp4'])
  })
})

describe('the desktop development build', () => {
  it('is refused with the dev tools flag before anything is built', () => {
    const script = resolve('scripts/shipping/build/dev-wrapper.js')
    const env = { ...process.env, TC3D_DEV_TOOLS: '1' }
    const { status, stderr } = spawnSync(process.execPath, [script], { cwd: root, env, encoding: 'utf8', windowsHide: true })
    expect(status).toBe(1)
    expect(stderr).toContain('TC3D_DEV_TOOLS=1')
    expect(existsSync(join(root, 'dist'))).toBe(false)
  })
})

describe('warnings of models that did not load', () => {
  it('go to every take that shows them, and are said once a run', () => {
    const said: string[] = []
    const warned = new Set<string>()
    const notes = [{ file: 'a.glb', text: 'a.glb is not drawn' }]
    const say = (line: string) => said.push(line)
    expect(warnModels(notes, warned, say)).toEqual(['a.glb is not drawn'])
    expect(warnModels(notes, warned, say)).toEqual(['a.glb is not drawn'])
    expect(warnModels([], warned, say)).toEqual([])
    expect(said).toEqual(['a.glb is not drawn'])
  })
})
