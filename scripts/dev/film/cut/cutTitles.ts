/**
 * Everything drawn over the pictures of the showcase video, as one subtitle script (ASS) that ffmpeg burns in:
 * captions, airport codes, the clock, the pointer with its click, and the end card. Sizes are for 2560x1440.
 */

import { pathHourAt } from '../filmPath.ts'
import type { CutPlan, CutPointer, PlacedShot, Span } from './cutPlan.ts'
import { airportSpans, endCardStart, framesOf } from './cutPlan.ts'

/** Pixels between the texts and the edge of the picture, so that no player's own buttons cover them. */
const MARGIN_X = 128
const MARGIN_Y = 120

const PLATE_PADDING = 24
const CAPTION_SIZE = 84
const CODE_SIZE = 60
const CLOCK_SIZE = 92

/** Colours as ASS writes them: blue, green, red. */
const WHITE = '&HFFFFFF&'
const BLACK = '&H000000&'
const ACCENT = '&HF7C34F&'

/** The clock moves on in steps of this many minutes: single minutes would be a blur. */
const CLOCK_STEP_MINUTES = 10

/** The pointer glides in this many straight stretches, slow at both ends. */
const GLIDE_STEPS = 12

/** An arrow whose tip is its top left corner, about 80 pixels tall. */
const ARROW = 'm 0 0 l 0 68 15 54 26 80 38 75 27 50 48 50'

/** A circle of 60 pixels radius. */
const RING = 'm 60 0 b 93 0 120 27 120 60 b 120 93 93 120 60 120 b 27 120 0 93 0 60 b 0 27 27 0 60 0'

/** Plates are drawn as the box behind a text (BorderStyle 3), dark enough for white letters over a bright sky. */
const STYLES = [
  ['Caption', 'Geist SemiBold', CAPTION_SIZE, 3, PLATE_PADDING, 1],
  ['Code', 'Geist Mono SemiBold', CODE_SIZE, 3, 16, 9],
  ['Clock', 'Geist Mono SemiBold', CLOCK_SIZE, 3, 18, 9],
  ['Title', 'Geist Bold', 230, 1, 0, 1],
  ['Subtitle', 'Geist Medium', 78, 1, 0, 1],
  ['Credit', 'Geist Medium', 46, 1, 0, 1],
  ['Shape', 'Geist Medium', 20, 1, 0, 7],
] as const

const STYLE_FORMAT =
  'Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ' +
  'ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding'

function styleLine([name, font, size, border, outline, alignment]: (typeof STYLES)[number]): string {
  return `Style: ${name},${font},${size},&H00FFFFFF,&H00FFFFFF,&H48000000,&H00000000,0,0,0,0,100,100,0,0,${border},${outline},0,${alignment},0,0,0,1`
}

/** A frame as an ASS time. It is rounded down, so that the text is there on that very frame. */
export function assTime(frame: number, fps: number): string {
  const hundredths = Math.floor((frame * 100) / fps + 1e-6)
  const two = (value: number): string => String(value).padStart(2, '0')
  const seconds = Math.floor(hundredths / 100)
  return `${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}.${two(hundredths % 100)}`
}

/** Text as ASS shows it whole: its own control characters are taken out of the way. */
function plain(text: string): string {
  return text.replaceAll('\\', '/').replaceAll('{', '(').replaceAll('}', ')')
}

/** Writes one event of the script. */
type Draw = (span: Span, style: string, text: string, layer?: number) => string

function drawer(fps: number): Draw {
  return ({ start, end }, style, text, layer = 1) =>
    `Dialogue: ${layer},${assTime(start, fps)},${assTime(end, fps)},${style},,0,0,0,,${text}`
}

function captionLines({ shot, caption }: PlacedShot, height: number, draw: Draw): string[] {
  const y = height - MARGIN_Y
  const top = y - CAPTION_SIZE - PLATE_PADDING
  const bar = `m 0 0 l 10 0 10 ${CAPTION_SIZE + 2 * PLATE_PADDING} 0 ${CAPTION_SIZE + 2 * PLATE_PADDING}`
  return [
    draw(caption, 'Caption', `{\\pos(${MARGIN_X + PLATE_PADDING},${y})\\fad(250,200)}${plain(shot.caption)}`),
    draw(caption, 'Shape', `{\\pos(${MARGIN_X - 10},${top})\\1c${ACCENT}\\fad(250,200)\\p1}${bar}`),
  ]
}

function codeLines(plan: CutPlan, shots: readonly PlacedShot[], draw: Draw): string[] {
  const at = `{\\pos(${plan.size[0] - MARGIN_X},${MARGIN_Y - 32})}`
  const last = endCardStart(plan)
  return airportSpans(shots).map(({ airport, start, end }) =>
    draw({ start, end: Math.min(end, last) }, 'Code', `${at}${plain(airport)}`),
  )
}

/** What the clock reads at an hour, which may pass 24. */
export function clockText(hour: number): string {
  const minutes = Math.floor((hour * 60 + 1e-6) / CLOCK_STEP_MINUTES) * CLOCK_STEP_MINUTES
  const two = (value: number): string => String(value).padStart(2, '0')
  return `${two(Math.floor(minutes / 60) % 24)}:${two(minutes % 60)}`
}

/** The stretches of a shot in which its clock reads the same. */
export function clockSpans({ shot, start, end }: PlacedShot, fps: number): (Span & { text: string })[] {
  if (!shot.clock) return []
  const running = framesOf(shot.clock.seconds, fps)
  const spans: (Span & { text: string })[] = []
  for (let frame = start; frame < end; frame++) {
    const text = clockText(pathHourAt(shot.clock, (frame - start) / running))
    const last = spans[spans.length - 1]
    if (last?.text === text) last.end = frame + 1
    else spans.push({ text, start: frame, end: frame + 1 })
  }
  return spans
}

function clockLines(shot: PlacedShot, { size, fps }: CutPlan, draw: Draw): string[] {
  const at = `{\\pos(${size[0] - MARGIN_X},${MARGIN_Y + 78})}`
  return clockSpans(shot, fps).map((span) => draw(span, 'Clock', `${at}${span.text}`))
}

const smooth = (share: number): number => share * share * (3 - 2 * share)

/** The pointer's way to its click, as straight stretches that join. */
export function glide(
  { from, to, appears, clicks }: CutPointer,
  start: number,
  fps: number,
): (Span & { from: number[]; to: number[] })[] {
  const first = start + framesOf(appears, fps)
  const frames = start + framesOf(clicks, fps) - first
  const steps = Math.min(GLIDE_STEPS, frames)
  const place = (step: number): number[] =>
    from.map((value, axis) => Math.round((value + (to[axis] - value) * smooth(step / steps)) * 10) / 10)
  const frameAt = (step: number): number => first + Math.round((frames * step) / steps)
  return Array.from({ length: steps }, (_, step) => ({
    start: frameAt(step),
    end: frameAt(step + 1),
    from: place(step),
    to: place(step + 1),
  }))
}

function pointerLines({ shot, start }: PlacedShot, fps: number, draw: Draw): string[] {
  const { pointer } = shot
  if (!pointer) return []
  const look = `\\1c${WHITE}\\3c${BLACK}\\3a&H00&\\bord4\\p1`
  const way = glide(pointer, start, fps).map(({ from, to, ...span }, index) =>
    draw(
      span,
      'Shape',
      `{\\move(${[...from, ...to].join(',')})${index === 0 ? '\\fad(120,0)' : ''}${look}}${ARROW}`,
      4,
    ),
  )
  const clicked = { start: start + framesOf(pointer.clicks, fps), end: start + framesOf(pointer.leaves, fps) }
  const at = `\\pos(${pointer.to.join(',')})`
  const press = '\\t(0,90,\\fscx82\\fscy82)\\t(90,200,\\fscx100\\fscy100)\\fad(0,150)'
  const ring = `\\an5${at}\\1a&HFF&\\3c${WHITE}\\3a&H00&\\bord9\\fscx25\\fscy25\\t(0,450,\\fscx120\\fscy120\\3a&HFF&)\\p1`
  return [
    ...way,
    draw(clicked, 'Shape', `{${ring}}${RING}`, 3),
    draw(clicked, 'Shape', `{${at}${press}${look}}${ARROW}`, 4),
  ]
}

function endLines(plan: CutPlan, draw: Draw): string[] {
  const [width, height] = plan.size
  const { title, subtitle, credits } = plan.end
  const span = { start: endCardStart(plan), end: framesOf(plan.seconds, plan.fps) }
  const step = 62
  const creditsY = height - MARGIN_Y
  const lines = credits.map((text, index) =>
    draw(
      span,
      'Credit',
      `{\\pos(${MARGIN_X},${creditsY - (credits.length - 1 - index) * step})\\fad(500,0)}${plain(text)}`,
      6,
    ),
  )
  return [
    draw(
      span,
      'Shape',
      `{\\pos(0,0)\\1c${BLACK}\\1a&H50&\\fad(500,0)\\p1}m 0 0 l ${width} 0 ${width} ${height} 0 ${height}`,
      5,
    ),
    draw(span, 'Title', `{\\pos(${MARGIN_X - 10},560)\\fad(500,0)}${plain(title)}`, 6),
    draw(span, 'Subtitle', `{\\pos(${MARGIN_X},672)\\1c${ACCENT}\\fad(500,0)}${plain(subtitle)}`, 6),
    ...lines,
  ]
}

/** The whole script for a video whose shots have been placed. */
export function titleScript(plan: CutPlan, shots: readonly PlacedShot[]): string {
  const [width, height] = plan.size
  const draw = drawer(plan.fps)
  const events = [
    ...codeLines(plan, shots, draw),
    ...shots.flatMap((shot) => [
      ...captionLines(shot, height, draw),
      ...clockLines(shot, plan, draw),
      ...pointerLines(shot, plan.fps, draw),
    ]),
    ...endLines(plan, draw),
  ]
  const info = [
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'ScriptType: v4.00+',
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    'YCbCr Matrix: None',
  ]
  return [
    '[Script Info]',
    ...info,
    '',
    '[V4+ Styles]',
    `Format: ${STYLE_FORMAT}`,
    ...STYLES.map(styleLine),
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    ...events,
    '',
  ].join('\n')
}
