/** The picture side of the cut: which file each part comes from, and the ffmpeg filters that join them. */

import type { CutFrame, CutPlan, PlacedPart, PlacedShot } from './cutPlan.ts'
import { endCardStart, framesPerPart } from './cutPlan.ts'

/** Where a part's pictures come from: a filmed clip, or a picture the camera pushes in on. */
export interface PartSource {
  file: string
  kind: 'clip' | 'picture'
  /** Set for a picture that takes the place of a clip that is missing */
  isStandIn: boolean
}

/** How much of its width a stand-in picture loses to the push over its time. */
const STAND_IN_PUSH = 0.06

/** Seconds of the fade from black at the start and to black at the end. */
const FADE_S = 0.4

/** The logo of the end card, and its distance from the right and lower edges. */
const LOGO_WIDTH = 420
const EDGE_X = 128
const EDGE_Y = 120

const HD_COLOURS = 'scale=out_color_matrix=bt709:out_range=tv'

/**
 * The file a part is made from.
 *
 * @param has - Whether the folder of the takes holds a file of this name
 */
export function partSource({ take, still }: PlacedPart['part'], has: (file: string) => boolean): PartSource {
  const pick = [
    { file: still ?? '', kind: 'picture', isStandIn: false },
    { file: `${take}.mp4`, kind: 'clip', isStandIn: false },
    { file: `${take}-start.png`, kind: 'picture', isStandIn: true },
  ] as const
  const found = (still === undefined ? pick.slice(1) : pick.slice(0, 1)).find(({ file }) => has(file))
  if (!found)
    throw new Error(
      still === undefined ? `neither ${take}.mp4 nor ${take}-start.png is there` : `${still} is not there`,
    )
  return found
}

function standInPush([width, height]: [number, number]): { from: CutFrame; to: CutFrame } {
  const edge = (STAND_IN_PUSH * width) / 2
  return { from: { x: 0, y: 0, width }, to: { x: edge, y: (edge * height) / width, width: width - 2 * edge } }
}

/** Moves over a picture between two frames of it, to a fraction of a pixel, which zoompan rounds away. */
export function pushFilter(part: PlacedPart, size: [number, number]): string {
  const { from, to } = part.part.push ?? standInPush(size)
  const steps = Math.max(1, framesPerPart(part) - 1)
  // Slow at both ends, so that a push that stops in the middle of a shot does not jerk
  const share = `min(on/${steps}\\,1)`
  const between = (start: number, end: number): string =>
    `${start.toFixed(3)}+${(end - start).toFixed(3)}*${share}*${share}*(3-2*${share})`
  const shape = size[1] / size[0]
  const left = between(from.x, to.x)
  const right = between(from.x + from.width, to.x + to.width)
  const top = between(from.y, to.y)
  const bottom = between(from.y + from.width * shape, to.y + to.width * shape)
  const corners = [left, top, right, top, left, bottom, right, bottom].map(
    (value, index) => `${'xy'[index % 2]}${Math.floor(index / 2)}=${value}`,
  )
  return `perspective=${corners.join(':')}:interpolation=cubic:sense=source:eval=frame`
}

/** Repeats a picture, which ffmpeg reads as a video of one frame, for a number of frames. */
function heldPicture(frames: number, fps: number): string {
  return `loop=loop=${frames}:size=1:start=0,setpts=N/(${fps}*TB),fps=${fps}`
}

function partFilter(part: PlacedPart, source: PartSource, { size, fps, clipLeadSeconds }: CutPlan): string {
  const frames = framesPerPart(part)
  const [width, height] = size
  const end = `trim=end_frame=${frames},setpts=PTS-STARTPTS,setsar=1,format=yuv420p`
  if (source.kind === 'picture') {
    return `${HD_COLOURS},format=yuv444p,${heldPicture(frames, fps)},${pushFilter(part, size)},scale=${width}:${height},${end}`
  }
  const lead = Math.round(clipLeadSeconds * fps)
  return `fps=${fps},trim=start_frame=${lead},setpts=PTS-STARTPTS,scale=${width}:${height},tpad=stop_mode=clone:stop=3,${end}`
}

/** Joins the parts in order: a dissolve joins two parts to one stretch, and the stretches follow each other. */
function joinFilters(parts: readonly PlacedPart[], fps: number): string[] {
  const filters: string[] = []
  const stretches: string[] = []
  let length = 0
  parts.forEach((part, index) => {
    const label = `p${index}`
    if (part.dissolve === 0) {
      stretches.push(label)
      length = framesPerPart(part)
      return
    }
    const before = stretches.pop()
    const joined = `d${index}`
    length -= part.dissolve
    filters.push(
      `[${before}][${label}]xfade=transition=fade:duration=${part.dissolve / fps}:offset=${length / fps}[${joined}]`,
    )
    length += framesPerPart(part)
    stretches.push(joined)
  })
  return [...filters, `${stretches.map((label) => `[${label}]`).join('')}concat=n=${stretches.length}:v=1:a=0[joined]`]
}

/**
 * The filters of the whole picture, from one input per part and the logo of the end card as the last input, to [picture].
 * The titles are read from titles.ass and fonts/ in the folder ffmpeg runs in.
 */
export function pictureGraph(plan: CutPlan, shots: readonly PlacedShot[], sources: readonly PartSource[]): string {
  const { size, fps, seconds } = plan
  const parts = shots.flatMap((shot) => shot.parts)
  const card = endCardStart(plan) / fps
  const logo = `[${parts.length}:v]format=rgba,scale=${LOGO_WIDTH}:-1,${heldPicture(seconds * fps, fps)},fade=t=in:st=${card}:d=0.5:alpha=1[logo]`
  const place = `x=${size[0] - EDGE_X - LOGO_WIDTH}:y=${size[1] - EDGE_Y}-h:enable='gte(t\\,${card})'`
  const fades = `fade=t=in:d=${FADE_S},fade=t=out:st=${seconds - FADE_S}:d=${FADE_S}`
  return [
    ...parts.map((part, index) => `[${index}:v]${partFilter(part, sources[index], plan)}[p${index}]`),
    ...joinFilters(parts, fps),
    '[joined]ass=f=titles.ass:fontsdir=fonts[titled]',
    logo,
    `[titled][logo]overlay=${place}:eof_action=pass,${fades},format=yuv420p[picture]`,
  ].join(';\n')
}
