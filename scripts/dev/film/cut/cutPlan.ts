/**
 * The cut list of the showcase video: its schema, its checks, and where each shot, part and text stands in time.
 * Times are seconds in the list and whole frames here, so that nothing drifts over the length of the video.
 */

import { checkUnknownKeys, isPlainObject } from '../../stills/plan.ts'

/** A part of a picture, in the picture's own pixels; its height follows from the shape of the video. */
export interface CutFrame {
  x: number
  y: number
  width: number
}

/** A stretch of video with no cut in it: a filmed take, or a still picture. */
export interface CutPart {
  /** Name of a take of the shot list; its test picture stands in for a clip that is missing */
  take?: string
  /** Picture file in the folder of the takes, for a part that is meant to be a still */
  still?: string
  seconds: number
  /** Seconds the clip runs on after its take has ended */
  hold?: number
  /** Seconds this part and the one before it are seen together */
  dissolve?: number
  /** Where a still picture is looked at, from its start to its end */
  push?: { from: CutFrame; to: CutFrame }
  /** Airport of this part, where it is not the shot's */
  airport?: string
}

/** A drawn mouse pointer: it glides from one place of the picture to another and clicks there. */
export interface CutPointer {
  from: [number, number]
  to: [number, number]
  /** Seconds from the start of the shot */
  appears: number
  clicks: number
  leaves: number
}

export interface CutClock {
  fromHour: number
  toHour: number
  /** Seconds the hours take, from the start of the shot */
  seconds: number
}

export interface CutShot {
  name: string
  airport: string
  caption: string
  /** Seconds from the start of the shot at which the caption leaves; without it, just before the shot ends */
  captionLeaves?: number
  parts: CutPart[]
  clock?: CutClock
  pointer?: CutPointer
}

export interface CutMusic {
  file: string
  fromSeconds: number
  fadeInSeconds: number
  fadeOutSeconds: number
  loudnessLufs: number
  peakDb: number
}

export interface CutEnd {
  /** Seconds before the end of the video at which the title comes up */
  seconds: number
  title: string
  subtitle: string
  credits: string[]
}

export interface CutPlan {
  size: [number, number]
  fps: number
  /** Length of the whole video, which the shots must add up to */
  seconds: number
  /** Seconds a clip stands still before its take starts */
  clipLeadSeconds: number
  /** Seconds a clip stands still after its take has ended */
  clipTailSeconds: number
  music: CutMusic
  shots: CutShot[]
  end: CutEnd
}

/** A stretch of the video, in frames; `end` is the first frame after it. */
export interface Span {
  start: number
  end: number
}

export interface PlacedPart extends Span {
  part: CutPart
  airport: string
  /** Frames this part and the one before it are seen together */
  dissolve: number
}

export interface PlacedShot extends Span {
  shot: CutShot
  parts: PlacedPart[]
  caption: Span
}

/** Seconds between a cut and the caption beside it. */
const CAPTION_GAP_S = 0.25

/** Reading speed a caption must leave room for, and the least time any caption stays. */
const CAPTION_CHARACTERS_PER_S = 17
const CAPTION_LEAST_S = 2

/** Frames a clip may be short of what the cut takes from it; its last picture is held for them. */
const SHORT_FRAMES = 2

const PLAN_KEYS = ['size', 'fps', 'seconds', 'clipLeadSeconds', 'clipTailSeconds', 'music', 'shots', 'end']
const SHOT_KEYS = ['name', 'airport', 'caption', 'captionLeaves', 'parts', 'clock', 'pointer']
const PART_KEYS = ['take', 'still', 'seconds', 'hold', 'dissolve', 'push', 'airport']

export function framesOf(seconds: number, fps: number): number {
  return Math.round(seconds * fps)
}

export function framesPerPart({ start, end }: Span): number {
  return end - start
}

/** Frames a part lasts, its hold included. */
function partFrames({ seconds, hold = 0 }: CutPart, fps: number): number {
  return framesOf(seconds + hold, fps)
}

/** Seconds a part's clip has to be long; the part's hold may run into the standstill after the take, and only the hold. */
export function clipSecondsNeeded(
  { seconds, hold = 0 }: CutPart,
  { fps, clipLeadSeconds, clipTailSeconds }: CutPlan,
): number {
  return clipLeadSeconds + Math.max(seconds + clipTailSeconds, seconds + hold) - SHORT_FRAMES / fps
}

function placeParts(shot: CutShot, start: number, fps: number): PlacedPart[] {
  let end = start
  return shot.parts.map((part) => {
    const dissolve = framesOf(part.dissolve ?? 0, fps)
    const from = end - dissolve
    end = from + partFrames(part, fps)
    return { part, airport: part.airport ?? shot.airport, dissolve, start: from, end }
  })
}

function placeShot(shot: CutShot, start: number, fps: number): PlacedShot {
  const parts = placeParts(shot, start, fps)
  const end = parts[parts.length - 1].end
  const gap = framesOf(CAPTION_GAP_S, fps)
  const leaves = shot.captionLeaves === undefined ? end - gap : start + framesOf(shot.captionLeaves, fps)
  return { shot, parts, start, end, caption: { start: start + gap, end: leaves } }
}

/** Puts the shots one after the other. */
export function placeShots({ shots, fps }: Pick<CutPlan, 'shots' | 'fps'>): PlacedShot[] {
  let start = 0
  return shots.map((shot) => {
    const placed = placeShot(shot, start, fps)
    start = placed.end
    return placed
  })
}

/** The first frame of the end card. */
export function endCardStart({ end, seconds, fps }: CutPlan): number {
  return framesOf(seconds, fps) - framesOf(end.seconds, fps)
}

/** The stretches in which one airport is shown, joined where neighbouring parts show the same one. */
export function airportSpans(shots: readonly PlacedShot[]): (Span & { airport: string })[] {
  const spans: (Span & { airport: string })[] = []
  for (const { airport, start, end } of shots.flatMap(({ parts }) => parts)) {
    const last = spans[spans.length - 1]
    if (last?.airport === airport) last.end = end
    else spans.push({ airport, start, end })
  }
  return spans
}

/** Why the text of a caption cannot be read in the time they stay, or null when they can. */
function captionProblem({ shot, caption }: PlacedShot, fps: number): string | null {
  const seconds = (caption.end - caption.start) / fps
  const needed = Math.max(CAPTION_LEAST_S, shot.caption.length / CAPTION_CHARACTERS_PER_S)
  if (seconds >= needed) return null
  return `shot "${shot.name}": the caption stays ${seconds.toFixed(1)} s and needs ${needed.toFixed(1)} s to be read`
}

function partProblems(shot: CutShot, part: CutPart, index: number): string[] {
  const at = `shot "${shot.name}", part ${index + 1}`
  const problems: string[] = []
  checkUnknownKeys({ ...part }, PART_KEYS, at, problems)
  if ((part.take === undefined) === (part.still === undefined))
    problems.push(`${at}: must have either a take or a still`)
  if (!(part.seconds > 0)) problems.push(`${at}: seconds must be above 0`)
  if (part.dissolve !== undefined && (index === 0 || part.dissolve >= part.seconds)) {
    problems.push(`${at}: a dissolve needs a part before it and must be shorter than the part`)
  }
  if (part.still !== undefined && part.push === undefined) problems.push(`${at}: a still needs a push`)
  return problems
}

function pointerProblems(shot: CutShot, [width, height]: [number, number]): string[] {
  const { pointer } = shot
  if (!pointer) return []
  const { from, to, appears, clicks, leaves } = pointer
  const problems: string[] = []
  if (!(appears < clicks && clicks < leaves))
    problems.push(`shot "${shot.name}": the pointer must appear, click and leave in this order`)
  const isInside = ([x, y]: [number, number]): boolean => x >= 0 && x < width && y >= 0 && y < height
  if (![from, to].every(isInside)) problems.push(`shot "${shot.name}": the pointer leaves the picture`)
  return problems
}

function shotProblems(shot: CutShot, size: [number, number]): string[] {
  const problems: string[] = []
  checkUnknownKeys({ ...shot }, SHOT_KEYS, `shot "${shot.name}"`, problems)
  if (!shot.parts?.length) return [...problems, `shot "${shot.name}": has no parts`]
  return [
    ...problems,
    ...shot.parts.flatMap((part, index) => partProblems(shot, part, index)),
    ...pointerProblems(shot, size),
  ]
}

function timeProblems(plan: CutPlan): string[] {
  const placed = placeShots(plan)
  const problems = placed.flatMap((shot) => captionProblem(shot, plan.fps) ?? [])
  const frames = placed[placed.length - 1].end
  if (frames === framesOf(plan.seconds, plan.fps)) return problems
  return [...problems, `the shots add up to ${frames / plan.fps} s and not to ${plan.seconds} s`]
}

/** Checks a cut list as read from JSON; throws with every mistake found. */
export function readCutPlan(raw: unknown): CutPlan {
  if (!isPlainObject(raw)) throw new Error('the cut list must be a JSON object')
  const problems: string[] = []
  checkUnknownKeys(raw, PLAN_KEYS, '', problems)
  const missing = PLAN_KEYS.filter((key) => raw[key] === undefined)
  problems.push(...missing.map((key) => `${key}: is missing`))
  const plan = raw as unknown as CutPlan
  if (missing.length === 0) problems.push(...plan.shots.flatMap((shot) => shotProblems(shot, plan.size)))
  if (problems.length === 0) problems.push(...timeProblems(plan))
  if (problems.length > 0) throw new Error(`the cut list has mistakes:\n${problems.join('\n')}`)
  return plan
}
