/**
 * Draws a take frame by frame and joins the pictures into a clip on the machine that draws, or keeps them as JPEG
 * frames where it has no ffmpeg.
 */

import { spawn, spawnSync } from 'node:child_process'
import type { ChildProcessByStdio } from 'node:child_process'
import { once } from 'node:events'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Readable, Writable } from 'node:stream'
import { withoutIonToken } from '../childEnv.ts'
import { errorText, runtimeState, scrub } from '../stills/browser.ts'
import type { FilmApp } from './filmApp.ts'
import { orHung } from './filmBuild.ts'

/** A frame that has not loaded within this time is taken as hung. */
const HUNG_MS = 120_000

/** ffmpeg is taken as hung when it takes no picture for the first time, or has not finished the clip after the second. */
const FFMPEG_DRAIN_MS = 120_000
const FFMPEG_EXIT_MS = 300_000

/** Seconds the page holds before and after a take, as filmRunTake does. */
const HOLDS_S = 4

/** Seconds a take may run on past its holds, for a cue that ends late, before it is taken as hung. */
const LATE_S = 12

export interface RenderStats {
  /** The clip, or the folder of its frames, in the output folder */
  file: string
  frames: number
  seconds: number
  longestFrameMs: number
  medianFrameMs: number
  /** Of the median frame: drawing it whole in the page, and its picture through the DevTools link */
  medianDrawMs: number
  medianPictureMs: number
  /** Frames that were drawn more than once because something they show was still loading */
  waitedFrames: number
}

/** Where the pictures of a take go. */
interface FrameSink {
  file: string
  /** What Page.captureScreenshot is asked for */
  picture: Record<string, unknown>
  write: (picture: Buffer) => Promise<void>
  close: () => Promise<void>
}

export interface RenderJob {
  name: string
  seconds: number
  fps: number
  outDir: string
}

function hasFfmpeg(): boolean {
  const { error, status } = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore', windowsHide: true, env: withoutIonToken(process.env) })
  return !error && status === 0
}

/** H.264 at CRF 14 from PNG pictures on stdin, in the colours of HD video. */
export function encoderArgs(fps: number, path: string): string[] {
  const input = ['-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-']
  const colours = ['-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p']
  const tags = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv']
  const output = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '14', ...tags, '-movflags', '+faststart', path]
  return ['-hide_banner', '-loglevel', 'error', '-y', ...input, ...colours, ...output]
}

const clipFile = (name: string): string => `${name}.mp4`
const framesFolder = (name: string): string => `${name}-frames`

/** Removes what an earlier render of these takes left in the output folder. */
export function removeClips(outDir: string, names: readonly string[]): void {
  for (const file of names.flatMap((name) => [clipFile(name), framesFolder(name)])) {
    rmSync(join(outDir, file), { recursive: true, force: true })
  }
}

type Encoder = ChildProcessByStdio<Writable, null, Readable>

function clipSink({ name, fps, outDir }: RenderJob): FrameSink {
  const file = clipFile(name)
  const child = spawn('ffmpeg', encoderArgs(fps, join(outDir, file)), {
    stdio: ['pipe', 'ignore', 'pipe'],
    windowsHide: true,
    env: withoutIonToken(process.env),
  })
  runtimeState.children.push(child)
  return encoderSink(child, file)
}

/** Writes pictures to a running ffmpeg, which is killed when it hangs. */
export function encoderSink(child: Encoder, file: string): FrameSink {
  const kill = (): boolean => child.kill('SIGKILL')
  let said = ''
  child.stderr.on('data', (text: Buffer) => {
    said = `${said}${text}`.slice(-2000)
  })
  let broken: Error | null = null
  const ended = new Promise<void>((resolve, reject) => {
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ended with code ${code}: ${scrub(said)}`))))
  })
  ended.catch((error: Error) => {
    broken = error
  })
  // A pipe that breaks says less than the end of ffmpeg, which follows it.
  child.stdin.on('error', () => {})
  return {
    file,
    picture: { format: 'png', optimizeForSpeed: true },
    write: async (picture) => {
      if (broken) throw broken
      if (child.stdin.write(picture)) return
      const taken = Promise.race([once(child.stdin, 'drain'), ended])
      await orHung(taken, 'ffmpeg, which takes no picture,', FFMPEG_DRAIN_MS, kill)
    },
    close: () => {
      child.stdin.end()
      return orHung(ended, 'ffmpeg, which finishes the clip,', FFMPEG_EXIT_MS, kill)
    },
  }
}

function jpegSink({ name, outDir }: RenderJob): FrameSink {
  const file = framesFolder(name)
  const folder = join(outDir, file)
  mkdirSync(folder)
  let frame = 0
  return {
    file,
    picture: { format: 'jpeg', quality: 95 },
    write: async (picture) => {
      frame += 1
      writeFileSync(join(folder, `${String(frame).padStart(5, '0')}.jpg`), picture)
    },
    close: async () => {},
  }
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

interface FrameTimes {
  draw: number[]
  picture: number[]
  whole: number[]
  waited: number
}

/** Draws frames until the page says the take and its holds are over. */
async function drawFrames(app: FilmApp, job: RenderJob, sink: FrameSink): Promise<FrameTimes> {
  const times: FrameTimes = { draw: [], picture: [], whole: [], waited: 0 }
  const most = job.fps * (job.seconds + HOLDS_S + LATE_S)
  for (let isDone = false; !isDone; ) {
    if (times.whole.length >= most) throw new Error(`hung: the take had not ended after ${most} frames`)
    const start = performance.now()
    const drawn = (await app.film('renderFrame', [HUNG_MS], HUNG_MS + 30_000)) as { isDone: boolean; redraws: number }
    const shown = performance.now()
    const { data } = await app.session.send<{ data: string }>('Page.captureScreenshot', { ...sink.picture, fromSurface: true })
    times.picture.push(performance.now() - shown)
    await sink.write(Buffer.from(data, 'base64'))
    times.draw.push(shown - start)
    times.whole.push(performance.now() - start)
    if (drawn.redraws > 0) times.waited += 1
    isDone = drawn.isDone
    const count = times.whole.length
    if (count % job.fps === 0) console.log(`film: ${job.name} ${count} frames, median ${Math.round(median(times.whole))} ms`)
  }
  return times
}

/** Draws the take the page holds, after `startRender`; the clip is whole when this returns. */
export async function renderFrames(app: FilmApp, job: RenderJob): Promise<RenderStats> {
  const isClip = hasFfmpeg()
  if (!isClip) console.error('film: no ffmpeg on this machine, the frames are kept as JPEG pictures')
  const sink = isClip ? clipSink(job) : jpegSink(job)
  let times: FrameTimes
  try {
    times = await drawFrames(app, job, sink)
  } catch (error) {
    await sink.close().catch((late) => console.error(`film: ${job.name}: ${errorText(late)}`))
    throw error
  }
  await sink.close()
  const frames = times.whole.length
  return {
    file: sink.file,
    frames,
    seconds: frames / job.fps,
    longestFrameMs: Math.round(Math.max(...times.whole)),
    medianFrameMs: Math.round(median(times.whole)),
    medianDrawMs: Math.round(median(times.draw)),
    medianPictureMs: Math.round(median(times.picture)),
    waitedFrames: times.waited,
  }
}
