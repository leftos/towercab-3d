import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearDrawnTracks,
  drawnTrackCallsigns,
  drawnTrackOf,
  drawnTracksRevision,
  hasDrawnTrack,
  noteDrawn,
  trimDrawnTracks,
} from '@/stores/drawnTrackLog'
import type { DrawnPoint } from '@/types/aircraft-timeline'

const CS = 'BOTH1'

type Note = [at: number, source: DrawnPoint['source']]

/** What is written down, as [at, source]. */
const written = () => drawnTrackOf(CS).map(({ at, source }) => [at, source])

beforeEach(clearDrawnTracks)

describe('what is written down of the aircraft live draws', () => {
  it('is a point only where the aircraft changes', () => {
    for (let at = 0; at < 100; at += 10) noteDrawn(CS, at, at < 50 ? 'other' : 'adsb')
    expect(written()).toEqual([
      [0, 'other'],
      [50, 'adsb'],
    ])
  })

  it('is nothing for a callsign that is only ever gone', () => {
    noteDrawn(CS, 10, null)
    expect(hasDrawnTrack(CS)).toBe(false)
    expect(written()).toEqual([])
  })

  it('has a presence end once, and start again', () => {
    noteDrawn(CS, 0, 'adsb')
    noteDrawn(CS, 10, null)
    noteDrawn(CS, 20, null)
    noteDrawn(CS, 30, 'other')
    expect(written()).toEqual([
      [0, 'adsb'],
      [10, null],
      [30, 'other'],
    ])
  })

  it('takes the later of two changes at one time', () => {
    noteDrawn(CS, 0, 'other')
    noteDrawn(CS, 10, 'adsb')
    noteDrawn(CS, 10, 'other')
    expect(written()).toEqual([[0, 'other']])
    noteDrawn(CS, 10, 'adsb')
    expect(written()).toEqual([
      [0, 'other'],
      [10, 'adsb'],
    ])
  })

  it('has the later pass over a time the clock was set back over', () => {
    noteDrawn(CS, 0, 'other')
    noteDrawn(CS, 50, 'adsb')
    noteDrawn(CS, 80, 'other')
    noteDrawn(CS, 40, 'other')
    noteDrawn(CS, 45, 'adsb')
    expect(written()).toEqual([
      [0, 'other'],
      [45, 'adsb'],
    ])
  })

  it('holds the last value over a clock set forward', () => {
    noteDrawn(CS, 0, 'adsb')
    noteDrawn(CS, 1_000_000, 'adsb')
    noteDrawn(CS, 1_000_010, 'other')
    expect(written()).toEqual([
      [0, 'adsb'],
      [1_000_010, 'other'],
    ])
  })

  it('keeps the end of a presence just before a return noted earlier', () => {
    noteDrawn(CS, 0, 'adsb')
    noteDrawn(CS, 100, null)
    noteDrawn(CS, 60, 'adsb')
    expect(written()).toEqual([
      [0, 'adsb'],
      [59, null],
      [60, 'adsb'],
    ])
  })

  it('keeps that end between the return and a point less than 1 ms before it', () => {
    noteDrawn(CS, 59.5, 'adsb')
    noteDrawn(CS, 100, null)
    noteDrawn(CS, 60, 'other')
    expect(written()).toEqual([
      [59.5, 'adsb'],
      [59.75, null],
      [60, 'other'],
    ])
  })

  it('starts anew at a return before all that is written down', () => {
    noteDrawn(CS, 50, 'adsb')
    noteDrawn(CS, 100, null)
    noteDrawn(CS, 40, 'other')
    expect(written()).toEqual([
      [39, null],
      [40, 'other'],
    ])
  })

  it('keeps each end of a presence that the clock was set back over, in order just before the return', () => {
    noteDrawn(CS, 0, 'adsb')
    noteDrawn(CS, 100, null)
    noteDrawn(CS, 110, 'other')
    noteDrawn(CS, 120, null)
    noteDrawn(CS, 130, 'adsb')
    noteDrawn(CS, 60, 'adsb')
    expect(written()).toEqual([
      [0, 'adsb'],
      [58, null],
      [59, null],
      [60, 'adsb'],
    ])
  })

  it('keeps several ends between the return and a point less than 1 ms before it', () => {
    noteDrawn(CS, 59.25, 'adsb')
    noteDrawn(CS, 100, null)
    noteDrawn(CS, 110, 'other')
    noteDrawn(CS, 120, null)
    noteDrawn(CS, 60, 'other')
    expect(written()).toEqual([
      [59.25, 'adsb'],
      [59.5, null],
      [59.75, null],
      [60, 'other'],
    ])
  })

  it('counts a callsign that is still gone after the clock was set back as gone once', () => {
    noteDrawn(CS, 0, 'adsb')
    noteDrawn(CS, 100, null)
    noteDrawn(CS, 110, 'other')
    noteDrawn(CS, 120, null)
    noteDrawn(CS, 60, null)
    expect(written()).toEqual([
      [0, 'adsb'],
      [59, null],
      [60, null],
    ])
  })

  it('counts a removal after the clock was set back beside those before it', () => {
    noteDrawn(CS, 0, 'adsb')
    noteDrawn(CS, 100, null)
    noteDrawn(CS, 110, 'other')
    noteDrawn(CS, 60, null)
    expect(written()).toEqual([
      [0, 'adsb'],
      [59, null],
      [60, null],
    ])
  })

  const A0: Note = [0, 'adsb']
  const N100: Note = [100, null]
  const O110: Note = [110, 'other']
  const N120: Note = [120, null]
  /** Ends side by side, as a clock set back over two removals leaves them */
  const TWO_ENDS: Note[] = [A0, N100, O110, N120]

  it.each<{ name: string; notes: Note[]; track: Note[] }>([
    { name: 'a removal at the return', notes: [A0, N100, O110, [110, null]], track: [A0, N100, [110, null]] },
    {
      name: 'a removal between the end and the return',
      notes: [A0, N100, O110, [105, null]],
      track: [A0, N100, [105, null]],
    },
    {
      name: 'a frame, still gone, at the last return',
      notes: [...TWO_ENDS, [110, null]],
      track: [A0, N100, [110, null]],
    },
    {
      name: 'a frame, still gone, between the first end and the last return',
      notes: [...TWO_ENDS, [105, null]],
      track: [A0, N100, [105, null]],
    },
    {
      name: 'a frame, still gone, at the second of two ends side by side',
      notes: [...TWO_ENDS, [60, null], [60, null]],
      track: [A0, [59, null], [60, null]],
    },
    {
      name: 'a removal at the return after two ends side by side',
      notes: [...TWO_ENDS, [60, 'other'], [60, null]],
      track: [A0, [58, null], [59, null], [60, null]],
    },
    {
      name: 'a return between an end and a later one',
      notes: [...TWO_ENDS, [105, 'other']],
      track: [A0, N100, [104, null], [105, 'other']],
    },
    { name: 'a frame, still gone, before the only end', notes: [A0, N100, [60, null]], track: [A0, [60, null]] },
  ])('has every end after $name', ({ notes, track }) => {
    for (const [at, source] of notes) noteDrawn(CS, at, source)
    expect(written()).toEqual(track)
  })

  it.each<{ name: string; notes: Note[]; track: Note[] }>([
    { name: 'a removal at the return', notes: [O110, [110, null]], track: [N100, [110, null]] },
    { name: 'a removal before the return', notes: [O110, [105, null]], track: [N100, [105, null]] },
    { name: 'a frame, still gone, at the return', notes: [O110, N120, [110, null]], track: [N100, [110, null]] },
    { name: 'a frame, still gone, before the return', notes: [O110, N120, [105, null]], track: [N100, [105, null]] },
  ])('has every end after $name, when it was trimmed to an end before that', ({ notes, track }) => {
    noteDrawn(CS, 0, 'adsb')
    noteDrawn(CS, 100, null)
    const [first, ...others] = notes
    noteDrawn(CS, ...first)
    trimDrawnTracks({ at: 205, maxAgeMs: 100 })
    for (const note of others) noteDrawn(CS, ...note)
    expect(written()).toEqual(track)
  })

  it('has an end for each removal at strictly increasing times, after any five notes', () => {
    const times = [0, 100, 105, 110]
    const notes = times.flatMap((at) => (['adsb', 'other', null] as const).map((source): Note => [at, source]))
    const wrong: string[] = []
    const check = (order: Note[]) => {
      clearDrawnTracks()
      let removals = 0
      let isThere = false
      for (const [at, source] of order) {
        if (source === null && isThere) removals++
        isThere = source !== null
        noteDrawn(CS, at, source)
      }
      const track = drawnTrackOf(CS)
      const isOrdered = track.every(({ at }, i) => i === 0 || at > track[i - 1].at)
      const ends = track.filter(({ source }) => source === null).length
      if (!isOrdered || ends !== removals) wrong.push(JSON.stringify(order))
    }
    const extend = (order: Note[]) => {
      if (order.length === 5) check(order)
      else for (const note of notes) extend([...order, note])
    }
    extend([])
    expect(wrong.slice(0, 5)).toEqual([])
  })

  it('is trimmed up to the one point still in force', () => {
    noteDrawn(CS, 0, 'other')
    noteDrawn(CS, 50, 'adsb')
    noteDrawn(CS, 200, 'other')
    trimDrawnTracks({ at: 160, maxAgeMs: 100 })
    expect(written()).toEqual([
      [50, 'adsb'],
      [200, 'other'],
    ])
    trimDrawnTracks({ at: 1000, maxAgeMs: 100 })
    expect(written()).toEqual([[200, 'other']])
  })

  it('is forgotten once the callsign is gone for longer than the limit', () => {
    noteDrawn(CS, 0, 'adsb')
    noteDrawn(CS, 100, null)
    trimDrawnTracks({ at: 200, maxAgeMs: 100 })
    expect(written()).toHaveLength(2)
    trimDrawnTracks({ at: 201, maxAgeMs: 100 })
    expect([...drawnTrackCallsigns()]).toEqual([])
  })

  it('has another revision after a change only', () => {
    noteDrawn(CS, 0, 'adsb')
    const before = drawnTracksRevision()
    noteDrawn(CS, 10, 'adsb')
    expect(drawnTracksRevision()).toBe(before)
    noteDrawn(CS, 20, 'other')
    expect(drawnTracksRevision()).not.toBe(before)
  })
})
