/**
 * Builds the showcase video from its filmed takes and its cut list:
 *
 *     pnpm exec node scripts/dev/film/cut/cut.ts <cut.json> [--takes <folder>] [--out <folder>]
 *
 * Every text and time stands in the cut list (showcase.json beside this file). The takes folder holds what film.ts
 * wrote: a clip per take from --render, or else the take's test picture from --pictures, which stands in for the clip
 * with a slow push and is named on the console and in cut-report.json. The output folder gets showcase.mp4 for
 * YouTube, showcase-sheet.jpg with a picture every 2.5 s, titles.ass and cut-report.json.
 *
 * Paths start at the repo's root. All inputs lie under .tmp/routed/, so that the gate can run this on a builder.
 */

import { spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cleanup, errorText, isMainModule, runtimeState } from '../../stills/browser.ts'
import type { PartSource } from './cutGraph.ts'
import { partSource, pictureGraph } from './cutGraph.ts'
import type { CutPlan, PlacedPart, PlacedShot } from './cutPlan.ts'
import { clipSecondsNeeded, placeShots, readCutPlan } from './cutPlan.ts'
import type { Loudness } from './cutSound.ts'
import { findGain, musicFilter, parseLoudness } from './cutSound.ts'
import { titleScript } from './cutTitles.ts'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const FONTS = [
  'geist-sans/Geist-Medium.ttf',
  'geist-sans/Geist-SemiBold.ttf',
  'geist-sans/Geist-Bold.ttf',
  'geist-mono/GeistMono-SemiBold.ttf',
]
const ION_LOGO = 'node_modules/cesium/Build/Cesium/Assets/Images/ion-credit.png'

/** Pictures of the contact sheet: one every so many seconds, in rows of six. */
const SHEET_EVERY_S = 2.5
const SHEET_COLUMNS = 6

interface CutOptions {
  planPath: string
  takes: string
  out: string
}

interface Cut {
  plan: CutPlan
  shots: PlacedShot[]
  parts: PlacedPart[]
  sources: PartSource[]
  options: CutOptions
}

export function parseCutCli(argv: readonly string[]): CutOptions {
  const options: CutOptions = { planPath: '', takes: '.tmp/routed/film/showcase', out: '.tmp/routed/film/showcase-cut' }
  for (let index = 0; index < argv.length; index++) {
    const word = argv[index]
    const value = argv[index + 1]
    if (word === '--takes' || word === '--out') {
      if (!value || value.startsWith('--')) throw new Error(`${word}: missing value`)
      options[word === '--takes' ? 'takes' : 'out'] = value
      index += 1
    } else if (word.startsWith('--') || options.planPath) throw new Error(`unexpected argument: ${word}`)
    else options.planPath = word
  }
  if (!options.planPath)
    throw new Error('usage: pnpm exec node scripts/dev/film/cut/cut.ts <cut.json> [--takes <folder>] [--out <folder>]')
  return {
    planPath: resolve(REPO_ROOT, options.planPath),
    takes: resolve(REPO_ROOT, options.takes),
    out: resolve(REPO_ROOT, options.out),
  }
}

/** Runs ffmpeg or ffprobe to its end; returns what it printed, and throws with the end of that when it fails. */
function run(program: 'ffmpeg' | 'ffprobe', args: readonly string[], cwd: string): Promise<string> {
  const child = spawn(program, args, { cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  runtimeState.children.push(child)
  let printed = ''
  const note = (text: Buffer): void => {
    printed += text
  }
  child.stdout.on('data', note)
  child.stderr.on('data', note)
  return new Promise((done, fail) => {
    child.on('error', fail)
    child.on('close', (code) =>
      code === 0 ? done(printed) : fail(new Error(`${program} ended with code ${code}: ${printed.slice(-3000)}`)),
    )
  })
}

/** Throws when a clip is shorter than the cut needs it. */
async function checkClip({ part }: PlacedPart, file: string, plan: CutPlan, folder: string): Promise<void> {
  const seconds = Number(
    await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], folder),
  )
  const needed = clipSecondsNeeded(part, plan)
  if (!(seconds >= needed))
    throw new Error(
      `${file} is ${seconds} s long and has to be ${needed.toFixed(2)} s long: its take was filmed shorter than the cut needs`,
    )
}

async function readCut(options: CutOptions): Promise<Cut> {
  const plan = readCutPlan(JSON.parse(readFileSync(options.planPath, 'utf8')))
  const shots = placeShots(plan)
  const parts = shots.flatMap((shot) => shot.parts)
  const sources = parts.map(({ part }) => partSource(part, (file) => existsSync(join(options.takes, file))))
  for (const [index, { kind, file, isStandIn }] of sources.entries()) {
    if (kind === 'clip') await checkClip(parts[index], file, plan, options.takes)
    if (isStandIn) console.log(`cut: ${file} stands in for ${parts[index].part.take}.mp4`)
  }
  return { plan, shots, parts, sources, options }
}

/** Gives ffmpeg the folder it runs in: the titles and their fonts, by names a filter needs no quoting for. */
function writeTitles({ plan, shots, options }: Cut): void {
  mkdirSync(join(options.out, 'fonts'), { recursive: true })
  for (const font of FONTS)
    cpSync(join(REPO_ROOT, 'node_modules/geist/dist/fonts', font), join(options.out, 'fonts', font.split('/')[1]))
  writeFileSync(join(options.out, 'titles.ass'), titleScript(plan, shots))
}

const musicInput = ({ music, seconds }: CutPlan): string[] => [
  '-ss',
  String(music.fromSeconds),
  '-t',
  String(seconds),
  '-i',
  resolve(REPO_ROOT, music.file),
]

function measureMusic({ plan, options }: Cut, gainDb: number): Promise<Loudness> {
  const filter = `${musicFilter(plan.music, plan.seconds, gainDb)},ebur128=peak=true:framelog=quiet`
  return run(
    'ffmpeg',
    ['-hide_banner', '-nostats', ...musicInput(plan), '-af', filter, '-f', 'null', '-'],
    options.out,
  ).then(parseLoudness)
}

const VIDEO_CODE = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-profile:v', 'high', '-bf', '2']
const VIDEO_TAGS = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv']
const AUDIO_CODE = ['-c:a', 'aac', '-b:a', '384k', '-ar', '48000', '-ac', '2']

function encode(cut: Cut, gainDb: number): Promise<string> {
  const { plan, shots, parts, sources, options } = cut
  const pictures = sources.flatMap(({ kind, file }) => [
    ...(kind === 'picture' ? ['-framerate', String(plan.fps)] : []),
    '-i',
    join(options.takes, file),
  ])
  const logo = ['-framerate', String(plan.fps), '-i', join(REPO_ROOT, ION_LOGO)]
  const sound = `[${parts.length + 1}:a]${musicFilter(plan.music, plan.seconds, gainDb)}[sound]`
  const graph = `${pictureGraph(plan, shots, sources)};\n${sound}`
  const maps = [
    '-map',
    '[picture]',
    '-map',
    '[sound]',
    '-r',
    String(plan.fps),
    '-g',
    String(plan.fps / 2),
    '-t',
    String(plan.seconds),
  ]
  const output = [...maps, ...VIDEO_CODE, ...VIDEO_TAGS, ...AUDIO_CODE, '-movflags', '+faststart', 'showcase.mp4']
  return run(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'warning',
      '-y',
      ...pictures,
      ...logo,
      ...musicInput(plan),
      '-filter_complex',
      graph,
      ...output,
    ],
    options.out,
  )
}

function drawSheet({ plan, options }: Cut): Promise<string> {
  const rows = Math.ceil(plan.seconds / SHEET_EVERY_S / SHEET_COLUMNS)
  const filter = `fps=1/${SHEET_EVERY_S},scale=640:-1:flags=lanczos,tile=${SHEET_COLUMNS}x${rows}:padding=6`
  return run(
    'ffmpeg',
    ['-v', 'error', '-y', '-i', 'showcase.mp4', '-vf', filter, '-frames:v', '1', '-q:v', '2', 'showcase-sheet.jpg'],
    options.out,
  )
}

function writeReport({ shots, parts, sources, options }: Cut, loudness: Loudness): void {
  const taken = parts.map(({ start, end }, index) => ({ ...sources[index], start, end }))
  const captions = shots.map(({ shot, caption }) => ({ caption: shot.caption, ...caption }))
  writeFileSync(
    join(options.out, 'cut-report.json'),
    `${JSON.stringify({ loudness, parts: taken, captions }, null, 2)}\n`,
  )
}

async function build(argv: readonly string[]): Promise<void> {
  const cut = await readCut(parseCutCli(argv))
  const { plan, sources, options } = cut
  rmSync(join(options.out, 'showcase.mp4'), { force: true })
  writeTitles(cut)
  const { gainDb, loudness } = await findGain(plan.music, (gain) => measureMusic(cut, gain))
  console.log(`cut: music raised by ${gainDb.toFixed(1)} dB to ${loudness.lufs} LUFS, true peak ${loudness.peakDb} dB`)
  const said = await encode(cut, gainDb)
  if (said.trim()) console.log(said.trim())
  await drawSheet(cut)
  writeReport(cut, loudness)
  console.log(
    `cut: wrote ${options.out} (${plan.seconds} s, ${sources.filter(({ isStandIn }) => isStandIn).length} stand-ins)`,
  )
}

if (isMainModule(import.meta.url)) {
  runtimeState.label = 'cut'
  build(process.argv.slice(2)).catch((error) => {
    console.error(`cut: ${errorText(error)}`)
    cleanup()
    process.exitCode = 1
  })
}
