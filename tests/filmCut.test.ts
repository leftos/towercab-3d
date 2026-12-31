import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { partSource, pictureGraph, pushFilter } from '../scripts/dev/film/cut/cutGraph'
import type { CutPlan, CutShot } from '../scripts/dev/film/cut/cutPlan'
import { airportSpans, clipSecondsNeeded, endCardStart, placeShots, readCutPlan } from '../scripts/dev/film/cut/cutPlan'
import { findGain, musicFilter, parseLoudness } from '../scripts/dev/film/cut/cutSound'
import { assTime, clockSpans, clockText, glide, titleScript } from '../scripts/dev/film/cut/cutTitles'

const FPS = 60

function shotOf(parts: CutShot['parts'], more: Partial<CutShot> = {}): CutShot {
  return { name: 'one', airport: 'KSFO', caption: 'Words', parts, ...more }
}

function planOf(shots: CutShot[], seconds: number): CutPlan {
  return {
    size: [2560, 1440],
    fps: FPS,
    seconds,
    clipLeadSeconds: 2,
    clipTailSeconds: 2,
    music: {
      file: 'music.mp3',
      fromSeconds: 11.4,
      fadeInSeconds: 0.3,
      fadeOutSeconds: 2,
      loudnessLufs: -14,
      peakDb: -1,
    },
    shots,
    end: { seconds: 2, title: 'Title', subtitle: 'Below', credits: ['One', 'Two'] },
  }
}

const problemsOf = (raw: unknown): string => {
  try {
    readCutPlan(raw)
  } catch (error) {
    return (error as Error).message
  }
  return ''
}

describe('placing shots', () => {
  it('puts parts and shots one after the other, holds included', () => {
    const [first, second] = placeShots(
      planOf(
        [
          shotOf([
            { take: 'a', seconds: 3 },
            { take: 'b', seconds: 2, hold: 1 },
          ]),
          shotOf([{ take: 'c', seconds: 4 }]),
        ],
        10,
      ),
    )
    expect(first.parts.map(({ start, end }) => [start, end])).toEqual([
      [0, 180],
      [180, 360],
    ])
    expect([second.start, second.end]).toEqual([360, 600])
  })

  it('lets a dissolve overlap the part before it, so that the shot gets shorter by it', () => {
    const [shot] = placeShots(
      planOf(
        [
          shotOf([
            { take: 'day', seconds: 2.75 },
            { take: 'night', seconds: 2.75, dissolve: 0.5 },
          ]),
        ],
        5,
      ),
    )
    expect(shot.parts.map(({ start, end, dissolve }) => [start, end, dissolve])).toEqual([
      [0, 165, 0],
      [135, 300, 30],
    ])
    expect(shot.end).toBe(300)
  })

  it('keeps a caption clear of both cuts, or takes it away when the list says so', () => {
    const [plain, early] = placeShots(
      planOf([shotOf([{ take: 'a', seconds: 6 }]), shotOf([{ take: 'b', seconds: 7 }], { captionLeaves: 3 })], 13),
    )
    expect(plain.caption).toEqual({ start: 15, end: 345 })
    expect(early.caption).toEqual({ start: 375, end: 540 })
  })

  it('names an airport once for neighbouring parts and anew where it changes', () => {
    const shots = placeShots(
      planOf(
        [
          shotOf([
            { take: 'a', seconds: 1 },
            { take: 'b', seconds: 1 },
            { take: 'c', seconds: 1, airport: 'KOAK' },
          ]),
        ],
        3,
      ),
    )
    expect(airportSpans(shots)).toEqual([
      { airport: 'KSFO', start: 0, end: 120 },
      { airport: 'KOAK', start: 120, end: 180 },
    ])
  })
})

describe('the length a clip must have', () => {
  const plan = planOf([], 0)

  it('asks for the standstill after the take, so that a clip of an older, shorter take is refused', () => {
    const needed = clipSecondsNeeded({ take: 'a', seconds: 2.75 }, plan)
    expect(6.5).toBeLessThan(needed)
    expect(6.75).toBeGreaterThanOrEqual(needed)
  })

  it('takes the hold where it is longer than the standstill, and the standstill where it is not', () => {
    expect(clipSecondsNeeded({ take: 'a', seconds: 3, hold: 3 }, plan)).toBeCloseTo(8 - 2 / FPS, 6)
    expect(clipSecondsNeeded({ take: 'a', seconds: 3, hold: 1 }, plan)).toBeCloseTo(7 - 2 / FPS, 6)
  })
})

describe('checking the cut list', () => {
  const good = planOf([shotOf([{ take: 'a', seconds: 6 }])], 6)

  it('takes the list of the showcase video, which runs 90 s', () => {
    const plan = readCutPlan(JSON.parse(readFileSync('scripts/dev/film/cut/showcase.json', 'utf8')))
    const shots = placeShots(plan)
    expect(shots).toHaveLength(15)
    expect(shots[14].end).toBe(90 * plan.fps)
  })

  it('names shots that do not add up to the length', () => {
    expect(problemsOf({ ...good, seconds: 7 })).toContain('add up to 6 s and not to 7 s')
  })

  it('refuses a caption nobody can read in its time', () => {
    const caption = 'A caption of many words that is gone before it is read'
    expect(problemsOf(planOf([shotOf([{ take: 'a', seconds: 2.5 }], { caption })], 2.5))).toContain('to be read')
  })

  it('names unknown and missing fields, and parts with no source', () => {
    const { end: _end, ...endless } = good
    expect(problemsOf(endless)).toContain('end: is missing')
    expect(problemsOf(planOf([shotOf([{ seconds: 6 }])], 6))).toContain('either a take or a still')
    expect(problemsOf({ ...good, colour: 1 })).toContain('colour: unknown field')
  })

  it('refuses a dissolve with nothing before it and a pointer that clicks outside the picture', () => {
    expect(problemsOf(planOf([shotOf([{ take: 'a', seconds: 6, dissolve: 1 }])], 6))).toContain('dissolve')
    const pointer = { from: [0, 0], to: [3000, 10], appears: 0, clicks: 1, leaves: 2 } as CutShot['pointer']
    expect(problemsOf(planOf([shotOf([{ take: 'a', seconds: 6 }], { pointer })], 6))).toContain('leaves the picture')
  })
})

describe('the titles', () => {
  it('writes times that are never after their frame', () => {
    expect(assTime(0, FPS)).toBe('0:00:00.00')
    expect(assTime(1, FPS)).toBe('0:00:00.01')
    expect(assTime(3690, FPS)).toBe('0:01:01.50')
  })

  it('reads the clock in steps of ten minutes, past midnight too', () => {
    expect(clockText(16.9)).toBe('16:50')
    expect(clockText(24)).toBe('00:00')
    expect(clockText(27)).toBe('03:00')
  })

  it('runs the clock over its time and holds the last hour to the end of the shot', () => {
    const clock = { fromHour: 22, toHour: 26, seconds: 8 }
    const [shot] = placeShots(planOf([shotOf([{ take: 'a', seconds: 8, hold: 1 }], { clock })], 9))
    const spans = clockSpans(shot, FPS)
    expect(spans[0]).toMatchObject({ text: '22:00', start: 0 })
    expect(spans[spans.length - 1]).toEqual({ text: '02:00', start: 480, end: 540 })
    spans.slice(1).forEach((span, index) => {
      expect(span.start).toBe(spans[index].end)
    })
  })

  it('glides the pointer without a gap from its start to its click', () => {
    const steps = glide({ from: [100, 900], to: [500, 300], appears: 0.5, clicks: 1.5, leaves: 2 }, 600, FPS)
    expect(steps[0]).toMatchObject({ start: 630, from: [100, 900] })
    expect(steps[steps.length - 1]).toMatchObject({ end: 690, to: [500, 300] })
    steps.slice(1).forEach((step, index) => {
      expect([step.start, step.from]).toEqual([steps[index].end, steps[index].to])
    })
  })

  it('takes the control characters of the script out of a text', () => {
    const plan = planOf([shotOf([{ take: 'a', seconds: 6 }], { caption: 'A {b} \\c' })], 6)
    expect(titleScript(plan, placeShots(plan))).toContain('}A (b) /c')
  })

  it('takes the airport code away when the end card comes up', () => {
    const plan = planOf([shotOf([{ take: 'a', seconds: 6 }])], 6)
    expect(titleScript(plan, placeShots(plan))).toMatch(/Dialogue: 1,0:00:00.00,0:00:04.00,Code,.*KSFO/)
  })

  it('shows the end card for the last seconds', () => {
    expect(endCardStart(planOf([], 90))).toBe(88 * FPS)
  })
})

describe('the pictures', () => {
  const has =
    (...files: string[]) =>
    (file: string) =>
      files.includes(file)

  it('takes the clip, else the test picture, and says which stands in', () => {
    const part = { take: 's01', seconds: 2 }
    expect(partSource(part, has('s01.mp4', 's01-start.png'))).toMatchObject({ file: 's01.mp4', isStandIn: false })
    expect(partSource(part, has('s01-start.png'))).toMatchObject({
      file: 's01-start.png',
      kind: 'picture',
      isStandIn: true,
    })
    expect(() => partSource(part, has())).toThrow('neither s01.mp4 nor s01-start.png')
    expect(() => partSource({ still: 'page.png', seconds: 2 }, has('s01.mp4'))).toThrow('page.png is not there')
  })

  it('ends a push on the last frame, at the frame of the picture the list names', () => {
    const push = { from: { x: 0, y: 0, width: 2560 }, to: { x: 256, y: 144, width: 2048 } }
    const [shot] = placeShots(planOf([shotOf([{ still: 'page.png', seconds: 1, push }])], 1))
    const filter = pushFilter(shot.parts[0], [2560, 1440])
    expect(filter).toContain('x0=0.000+256.000*min(on/59')
    expect(filter).toContain('x3=2560.000+-256.000*')
    expect(filter).toContain('y3=1440.000+-144.000*')
  })

  it('joins a dissolve at the frame it starts on, and counts the pair as one stretch', () => {
    const parts = [
      { take: 'a', seconds: 2 },
      { take: 'day', seconds: 2.75 },
      { take: 'night', seconds: 2.75, dissolve: 0.5 },
    ]
    const plan = planOf([shotOf(parts)], 7)
    const shots = placeShots(plan)
    const graph = pictureGraph(
      plan,
      shots,
      parts.map(({ take }) => ({ file: `${take}.mp4`, kind: 'clip', isStandIn: false }) as const),
    )
    expect(graph).toContain('[p1][p2]xfade=transition=fade:duration=0.5:offset=2.25[d2]')
    expect(graph).toContain('[p0][d2]concat=n=2:v=1:a=0[joined]')
  })
})

describe('the music', () => {
  const { music } = planOf([], 90)

  it('reads the loudness and the true peak ffmpeg prints at the end', () => {
    const printed =
      'I: -70.0 LUFS\nSummary:\n  Integrated loudness:\n    I:         -20.1 LUFS\n  True peak:\n    Peak:       -4.2 dBFS\n'
    expect(parseLoudness(printed)).toEqual({ lufs: -20.1, peakDb: -4.2 })
    expect(() => parseLoudness('no such file')).toThrow('printed no loudness')
  })

  it('corrects the gain for what the limiter takes away', async () => {
    const limited = async (gainDb: number) => ({ lufs: -20 + gainDb - Math.max(0, gainDb - 3) * 0.2, peakDb: -1 })
    const { gainDb, loudness } = await findGain(music, limited)
    expect(Math.abs(loudness.lufs + 14)).toBeLessThanOrEqual(0.1)
    expect(gainDb).toBeGreaterThan(6)
  })

  it('says so when the limiter does not let the music get that loud', async () => {
    await expect(findGain(music, async () => ({ lufs: -18, peakDb: -1 }))).rejects.toThrow('-18 LUFS')
  })

  it('ends the fade with the video', () => {
    expect(musicFilter(music, 90, 6)).toContain('afade=t=out:st=88:d=2')
  })
})
