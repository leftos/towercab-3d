// @vitest-environment node
/**
 * Which of two aircraft of one callsign is drawn, an ADS-B one and one of another source far from it: a buffer replay, a
 * saved file and a file cut at any time draw the one live drew. Random stories compare every frame, and each fault they
 * showed has a row of its own.
 */
import { describe, expect, it, vi } from 'vitest'
import {
  answeredLate,
  apply,
  between,
  drop,
  EXACT,
  faultsOf,
  lists,
  liveOf,
  openFile,
  playAt,
  playLive,
  printed,
  randomOf,
  type Row,
  reports,
  reset,
  STOPPED,
  storyOf,
  NAME,
  at,
  useStories,
} from './adsbRig'

// The store graph loads cold at the top level, where collection runs it with no timeout (tests/setup/hookBudget.ts).
const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
const { drawnTrackOf } = await import('@/stores/drawnTrackLog')
const { useReplayStore } = await import('@/stores/replayStore')
const { exportDiagnostic } = await import('@/services/DiagnosticService')

useStories()

/** A moving adsb aircraft that is dropped at 50.5 s, and a listed vnas one that was silent then */
const DROPPED = [
  ...reports('adsb', [0, 48, 2], 15),
  ...reports('vnas', [0, 10, 1]),
  ...lists(6, 120, -60),
  drop(50.5, 'adsb'),
]

/** What live draws of these */
const DROPPED_LIVE: Row['live'] = [
  [45, 'adsb'],
  [50, 'adsb'],
  [51, 'other'],
  [100, 'other'],
]

const ROWS: Row[] = [
  {
    name: 'a listed vnas aircraft stays drawn when the last adsb sample is pruned before its silence is over',
    events: [
      ...answeredLate(reports('adsb', [-1, 0, 1], 0, 0)),
      ...reports('vnas', [100, 310, 1]),
      ...lists(6, 400, -60),
    ],
    live: [
      [99, 'adsb'],
      [101, 'other'],
      [310, 'other'],
      [345, 'other'],
      [395, 'other'],
    ],
    endS: 400,
    cuts: [50, 200, 320],
    clock: { ...EXACT, errorS: 0.7 },
  },
  {
    name: 'adsb gives way at its drop when its last answer was late',
    events: answeredLate(DROPPED, 1.2),
    live: DROPPED_LIVE,
    endS: 120,
    cuts: [20, 49],
  },
  ...[10, -10].map((errorS) => ({
    name: `adsb gives way at its drop on a clock ahead by ${errorS} s`,
    events: answeredLate(DROPPED),
    live: DROPPED_LIVE,
    endS: 120,
    cuts: [20, 49],
    clock: { ...EXACT, errorS },
  })),
  {
    name: "adsb gives way at its drop when vnas's clock is set back by 20 s later",
    events: [...answeredLate(DROPPED), ...reports('vnas', [60, 70, 1]), ...reports('vnas', [51, 70, 1], 0, 20)],
    live: DROPPED_LIVE,
    endS: 120,
    cuts: [20, 49],
  },
  {
    name: 'a file cut while adsb is held has the listed vnas aircraft again when that is over',
    events: [...STOPPED, ...reports('vnas', [5, 20, 1]), ...lists(6, 400, -60)],
    live: [
      [40, 'other'],
      [200, 'adsb'],
      [299, 'adsb'],
      [310, 'other'],
      [395, 'other'],
    ],
    endS: 400,
    cuts: [30, 200, 290],
  },
  {
    name: 'a moving adsb aircraft that is dropped gives way at the drop',
    events: [
      ...reports('adsb', [0, 48, 2], 15),
      ...reports('vnas', [0, 10, 1]),
      ...lists(6, 120, -60),
      drop(50.5, 'adsb'),
    ],
    live: [
      [45, 'adsb'],
      [50, 'adsb'],
      [51, 'other'],
      [100, 'other'],
    ],
    endS: 120,
    cuts: [20, 49],
  },
  {
    name: 'adsb heard only while vnas reports is there once vnas is silent',
    events: [...reports('vnas', [0, 30, 1]), ...reports('adsb', [10, 25, 5])],
    live: [
      [59, 'other'],
      [61, 'adsb'],
      [320, 'adsb'],
      [340, null],
    ],
    endS: 345,
    cuts: [40, 100],
  },
  {
    name: 'a stopped adsb aircraft that is back with one report from before its removal is there',
    events: [
      ...reports('adsb', [0, 20, 5]),
      { t: 30.5, kind: 'remove' },
      ...reports('adsb', [28, 28, 1], 0, 5),
      ...reports('vnas', [100, 110, 1]),
    ],
    live: [
      [31, null],
      [60, 'adsb'],
      [99, 'adsb'],
      [105, 'other'],
      [150, 'adsb'],
    ],
    endS: 170,
    cuts: [15, 120],
  },
  {
    name: 'a moving vnas aircraft goes on to the end of its turn, not of its samples, when adsb follows',
    events: [...STOPPED, ...reports('vnas', [5, 20, 1], 15), { t: 200.5, kind: 'remove' }],
    live: [
      [45, 'other'],
      [55, 'adsb'],
      [199, 'adsb'],
      [205, null],
    ],
    endS: 215,
    cuts: [30, 100],
  },
  {
    name: 'the vatsim report a vnas drop adds counts from the drop, not from its receipt',
    events: [...STOPPED, ...reports('vnas', [5, 20, 1]), ...lists(6, 70, 10), drop(72.5, 'vnas')],
    live: [
      [60, 'adsb'],
      [71, 'adsb'],
      [80, 'other'],
      [95, 'other'],
      [100, 'adsb'],
      [280, 'adsb'],
    ],
    endS: 290,
    cuts: [55, 73],
  },
  {
    name: 'a vnas drop leaves the adsb samples newer than the vatsim report it adds',
    events: [...reports('adsb', [30, 60, 5]), ...reports('vnas', [40, 62, 1]), ...lists(6, 60, 5), drop(65.5, 'vnas')],
    live: [
      [70, 'other'],
      [85, 'adsb'],
      [350, 'adsb'],
      [375, null],
    ],
    endS: 380,
    cuts: [66, 200],
  },
  {
    name: 'a vatsim aircraft heard every 30 s is not interrupted by an older position',
    events: [
      ...STOPPED,
      { t: 5, kind: 'list', isListed: true, ageS: 8 },
      { t: 35, kind: 'list', isListed: true, ageS: 1 },
      { t: 64.9, kind: 'list', isListed: true, ageS: 8 },
    ],
    live: [
      [34, 'other'],
      [64, 'other'],
      [94, 'other'],
      [96, 'adsb'],
    ],
    endS: 120,
    cuts: [20],
  },
]

/** Stories with a clock that is set back, or with silences between lone reports */
const SPARSE_ROWS: Row[] = [
  {
    name: 'adsb dropped and heard once more just after the clock is set back gets its turn again',
    events: [...lists(79, 79, 37), ...at('adsb', 88, 6), drop(93.5, 'adsb'), ...at('adsb', 94, 8)],
    live: [
      [90, 'adsb'],
      [95, 'other'],
      [117, 'other'],
      [118, 'adsb'],
      [139, 'adsb'],
    ],
    endS: 140,
    cuts: [90, 120],
    clock: { errorS: 0, stepS: -9, stepAtS: 93 },
  },
  {
    name: 'adsb silent too long has its turn back when its next answer shows that the clock was set back',
    events: [...at('adsb', 78, 4), ...at('vnas', 282, 0, 15), ...reports('vnas', [330, 331, 1]), ...at('adsb', 388, 7)],
    live: [
      [100, 'adsb'],
      [290, 'other'],
      [320, 'adsb'],
      [340, 'other'],
      [374, 'other'],
      [375, 'adsb'],
      [399, 'adsb'],
    ],
    endS: 400,
    cuts: [200, 380],
    clock: { errorS: 0, stepS: -14, stepAtS: 346 },
  },
  {
    name: 'a vnas aircraft with silences, listed once in one of them, is there until its drop',
    events: [
      ...at('vnas', 43),
      ...lists(61, 61, 58),
      ...at('adsb', 89, 0),
      ...at('vnas', 117),
      ...at('vnas', 150),
      ...at('adsb', 310, 0, 15),
      ...[335, 369, 372, 408].flatMap((t) => at('vnas', t)),
      ...reports('vnas', [439, 441, 1]),
      drop(471.5, 'vnas'),
    ],
    live: [
      [60, 'other'],
      [100, 'adsb'],
      [120, 'other'],
      [200, 'adsb'],
      [340, 'other'],
      [445, 'other'],
      [471, 'other'],
      [472, 'adsb'],
      [481, null],
    ],
    endS: 482,
    cuts: [100, 450],
  },
  {
    name: 'a vatsim report that comes among those of a moving vnas aircraft on a clock set back keeps it there',
    events: [
      ...at('adsb', 85, 4, 15),
      ...at('vnas', 113),
      ...lists(150, 150, 147),
      ...at('vnas', 164),
      ...at('vnas', 192),
      ...lists(240, 240, 239),
      // It is 900 m from where it stood
      ...at('vnas', 240.3, 0, 15).map((report) => ({ ...report, eastM: 900 })),
    ],
    live: [
      [112, null],
      [113, 'other'],
      [240, 'other'],
      [279, 'other'],
      [281, null],
    ],
    endS: 282,
    cuts: [150, 260],
    clock: { errorS: 0, stepS: -20, stepAtS: 205 },
  },
]

describe('an adsb aircraft and another under one callsign', () => {
  it.each([...ROWS, ...SPARSE_ROWS])('$name', (row) => {
    const { events, endS, cuts, clock = EXACT } = row
    expect(liveOf(row)).toEqual(row.live)
    expect(faultsOf({ events, endS, clock }, cuts)).toEqual([])
  })

  it('a diagnostic package has the listed vnas aircraft again once the silence of adsb is over', () => {
    const events = [...STOPPED, ...reports('vnas', [5, 20, 1]), ...lists(6, 340, -60)]
    const live = playLive({ events, endS: 340, clock: EXACT })
    // Vite defines the app version at build time
    vi.stubGlobal('APP_VERSION', 'test')
    try {
      openFile(JSON.stringify(exportDiagnostic().timelines))
    } finally {
      vi.unstubAllGlobals()
    }
    // The live timeline forgets samples after 5 minutes, but for those it still draws from
    const shown = playAt([295, 305, 340]).map(({ drawn }) => drawn)
    expect(shown).toEqual([live[295].drawn, live[305].drawn, live[340].drawn])
    expect(shown.slice(0, 2)).toEqual(['adsb', 'other'])
  })

  it('reports held for over 5 minutes during a replay are written down as live would have drawn them', () => {
    const events = [
      ...reports('vnas', [0, 5, 1]),
      ...reports('adsb', [0, 40, 2], 15),
      ...reports('adsb', [120, 140, 2], 15),
      ...reports('adsb', [640, 700, 2], 15),
      ...lists(6, 700, -60),
    ].sort((a, b) => a.t - b.t)
    for (const event of events) apply(event)
    const expected = drawnTrackOf(NAME)
    reset()
    for (const event of events.filter(({ t }) => t <= 50)) apply(event)
    useReplayStore.setState({ playbackMode: 'replay' })
    for (const event of events.filter(({ t }) => t > 50)) apply(event)
    useReplayStore.setState({ playbackMode: 'live' })
    useAircraftTimelineStore.getState().releaseHeldUpdates()
    expect(expected.length).toBeGreaterThan(3)
    expect(drawnTrackOf(NAME)).toEqual(expected)
  })
})

const STORIES = 240
const STORIES_PER_TEST = 20

describe('random stories of one callsign with an adsb aircraft and another', () => {
  const firstSeeds = Array.from({ length: STORIES / STORIES_PER_TEST }, (_, i) => 1 + i * STORIES_PER_TEST)

  it.each(firstSeeds)('every recording draws the aircraft live drew, seeds from %d on', (firstSeed) => {
    const faults: string[] = []
    for (let seed = firstSeed; seed < firstSeed + STORIES_PER_TEST; seed++) {
      const story = storyOf(seed)
      const random = randomOf(-seed)
      const cuts = [0, 0, 0].map(() => Math.round(between(random, 20, story.endS - 20)))
      const found = faultsOf(story, cuts)
      if (found.length > 0) faults.push(`seed ${seed}\n${found.join('\n')}\n${printed(story)}`)
    }
    expect(faults.join('\n\n')).toBe('')
  })
})
