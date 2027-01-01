// @vitest-environment node
/**
 * Saved files of a callsign that an ADS-B aircraft and another have: they hold what live wrote down of them, so that a file,
 * cut at any time, shows the one live drew where it drew it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReplayExportDataV2 } from '@/types/replay'
import {
  apply,
  at,
  between,
  drop,
  EXACT,
  faultsOf,
  inOrder,
  lists,
  liveOf,
  METADATA,
  NAME,
  observationOf,
  openFile,
  openReplay,
  playAt,
  playLive,
  type Row,
  type Shown,
  randomOf,
  reports,
  reset,
  type Story,
  type StoryEvent,
  savedText,
  storyOf,
  T0,
  useStories,
} from './adsbRig'

// The store graph loads cold at the top level, where collection runs it with no timeout (tests/setup/hookBudget.ts).
const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
const { drawnTrackOf } = await import('@/stores/drawnTrackLog')
const { stretchesOf } = await import('@/stores/recordedObservations')
const { useReplayStore } = await import('@/stores/replayStore')
const { useSettingsStore } = await import('@/stores/settingsStore')

useStories()

const { memory: defaultMemory } = useSettingsStore.getState()
afterEach(() => useSettingsStore.setState({ memory: defaultMemory }))

const store = () => useAircraftTimelineStore.getState()
const remove = (t: number): StoryEvent => ({ t, kind: 'remove' })
const vatsim = (t: number, ageS: number, kts = 0): StoryEvent => ({
  t,
  kind: 'report',
  source: 'vatsim',
  ageS,
  kts,
  eastM: 0,
})

/** Standing vNAS samples received each second, from a host whose clock is some seconds behind */
const vnasBehind = (behindS: number, fromS: number, toS: number) =>
  reports('vnas', [fromS - behindS, toS - behindS, 1], 0, behindS)

const ROWS: Row[] = [
  {
    name: 'a file cut before a removal has the adsb aircraft until then, though the other comes back with older reports',
    events: [...reports('adsb', [0, 100, 5]), remove(110), vatsim(125, 100), vatsim(140, 100)],
    live: [
      [60, 'adsb'],
      [109, 'adsb'],
      [111, null],
      [126, 'other'],
    ],
    endS: 145,
    cuts: [60, 105, 120, 130],
  },
  {
    name: 'a file cut just before a prune takes the adsb aircraft has the one that comes back, on a clock that is ahead',
    events: [
      vatsim(59.4, 8),
      ...at('adsb', 85, 1),
      ...at('adsb', 244, 1, 15),
      ...at('adsb', 255, 3, 15),
      ...lists(300, 315),
      ...lists(345, 360),
    ],
    live: [
      [100, 'adsb'],
      [280, 'adsb'],
      [295, null],
      [316, 'other'],
      [385, 'other'],
    ],
    endS: 395,
    cuts: [280, 289],
    clock: { errorS: 9.3, stepS: 14.6, stepAtS: 235 },
  },
  {
    name: 'an older vatsim report that comes before the vnas drop keeps its turn when adsb comes after that',
    events: [
      ...reports('vnas', [0, 50, 1], 15),
      { t: 53, kind: 'list', isListed: true, ageS: 30 },
      drop(56, 'vnas'),
      ...reports('adsb', [62, 120, 5]),
    ],
    live: [
      [57, 'other'],
      [63, 'other'],
      [82, 'other'],
      [90, 'adsb'],
    ],
    endS: 125,
    cuts: [54, 70, 100],
  },
  {
    name: 'an adsb aircraft that stands alone is gone at its drop, on a clock 13 s behind',
    events: [...reports('adsb', [0, 60, 5]), drop(90.5, 'adsb')],
    live: [
      [89, 'adsb'],
      [90, 'adsb'],
      [91, null],
      [110, null],
    ],
    endS: 115,
    cuts: [30, 80, 95],
    clock: { ...EXACT, errorS: -13 },
  },
  {
    name: 'an aircraft removed and back twice is still there three times after the clock is set back over all of that',
    events: [
      ...at('adsb', 21),
      remove(40),
      ...at('adsb', 50),
      remove(60),
      ...at('adsb', 70),
      ...at('adsb', 81),
      ...at('adsb', 90),
    ],
    live: [
      [30, 'adsb'],
      [45, null],
      [55, 'adsb'],
      [65, null],
      [75, 'adsb'],
      [95, 'adsb'],
    ],
    endS: 100,
    cuts: [25, 95],
    clock: { errorS: 0, stepS: -50, stepAtS: 80 },
  },
  {
    name: 'an aircraft removed twice is still gone twice after the clock is set back to between the two, in frames alone',
    events: [...reports('adsb', [0, 95, 5]), remove(100), ...at('vnas', 110), remove(120)],
    live: [
      [50, 'adsb'],
      [105, null],
      [115, 'other'],
      [130, null],
    ],
    endS: 150,
    cuts: [50, 90],
    clock: { errorS: 0, stepS: -16, stepAtS: 121 },
  },
  {
    name: "a presence that ended on a vnas sample keeps its adsb samples when the vNAS host's clock is set back in the next one",
    events: [
      ...reports('vnas', [0, 20, 1]),
      ...at('vnas', 101),
      ...reports('adsb', [0, 100, 5], 150),
      remove(110),
      ...reports('vnas', [200, 229, 1]),
      ...vnasBehind(60, 230, 240),
    ],
    live: [
      [60, 'adsb'],
      [95, 'adsb'],
      [105, 'other'],
      [120, null],
      [205, 'other'],
      [240, 'other'],
    ],
    endS: 250,
    cuts: [60, 150, 210],
  },
  {
    name: "a presence that ended on a vnas sample keeps its adsb samples when that clock is set back in it and in the next one",
    events: [
      ...reports('vnas', [0, 20, 1]),
      ...vnasBehind(20, 21, 25),
      ...vnasBehind(20, 90, 90),
      ...reports('adsb', [0, 68, 4], 150),
      remove(110),
      ...vnasBehind(20, 200, 229),
      ...vnasBehind(80, 230, 240),
      remove(245),
    ],
    live: [
      [40, 'other'],
      [60, 'adsb'],
      [105, 'other'],
      [120, null],
      [205, 'other'],
      [240, 'other'],
      [250, null],
    ],
    endS: 255,
    cuts: [60, 150, 210],
  },
]

describe('a saved file of an adsb aircraft and another under one callsign', () => {
  it.each(ROWS)('$name', (row) => {
    const { events, endS, cuts, clock = EXACT } = row
    expect(liveOf(row)).toEqual(row.live)
    expect(faultsOf({ events, endS, clock }, cuts)).toEqual([])
  })

  it('has as many presences in its track as in its samples when the clock is set back over two removals', () => {
    const { events, endS, clock = EXACT } = ROWS[4]
    playLive({ events, endS, clock })
    const ends = drawnTrackOf(NAME).filter(({ source }) => source === null)
    const stretches = stretchesOf(store().getRecordedTimelines().get(NAME)?.observations ?? [])
    expect([ends.length, stretches.length]).toEqual([2, 3])
  })
})

describe('recordings of a hidden window', () => {
  it.each([1, 21, 41])('agree with each other, and with live around it, seeds from %d on', (firstSeed) => {
    const faults: string[] = []
    for (let seed = firstSeed; seed < firstSeed + 20; seed++) {
      const random = randomOf(-seed)
      const fromS = Math.round(between(random, 20, 300))
      const hidden: Story['hidden'] = [fromS, fromS + Math.round(between(random, 20, 150))]
      const found = faultsOf({ ...storyOf(seed), hidden }, [fromS - 10, fromS + 10, hidden[1] + 10])
      faults.push(...found.map((fault) => `seed ${seed}, hidden ${hidden}: ${fault}`))
    }
    expect(faults).toEqual([])
  })

  it('have a vnas aircraft stand until it moves though adsb is heard between its last reports', () => {
    const events = [
      ...reports('vnas', [0, 20, 1]),
      ...reports('adsb', [18.5, 30.5, 4]),
      ...at('vnas', 60).map((report) => ({ ...report, eastM: 300 })),
      ...at('vnas', 61).map((report) => ({ ...report, eastM: 300 })),
    ]
    const story: Story = { events, endS: 70, clock: EXACT, hidden: [24, 29] }
    const live = playLive(story)
    openReplay()
    const [replayed] = playAt([45])
    expect(live[45].drawn).toBe('other')
    expect(replayed).toMatchObject({ drawn: 'other', place: live[45].place })
  })
})

/** Meters in a degree of latitude, and at most in one of longitude */
const M_PER_DEG = 111_320

/**
 * Live, at one frame a second, eases an aircraft to each new report by up to what it flies in a frame (m, here at 150 kt), taken
 * as if at the equator
 */
const ONE_FRAME_M = 100

/** How far north or east of each other two frames have an aircraft (degrees) */
const apartDeg = (a: Shown, b: Shown) =>
  a.place && b.place
    ? Math.max(Math.abs(a.place.longitude - b.place.longitude), Math.abs(a.place.latitude - b.place.latitude))
    : Number.POSITIVE_INFINITY

describe("recordings of a step of the vNAS host's clock back by 60 s", () => {
  const vnasUntil = (toS: number) => reports('vnas', [0, toS, 1])
  const adsb = reports('adsb', [10, 120, 10], 150)
  it.each([
    {
      name: 'and its drop within seconds',
      events: [...vnasUntil(60), ...vnasBehind(60, 61, 64), drop(65, 'vnas'), ...adsb],
      drawn: [66, 115],
    },
    {
      name: 'after frames that drew adsb',
      events: [...vnasUntil(30), ...vnasBehind(60, 85, 88), ...adsb],
      drawn: [62, 84],
    },
  ])('have the moving adsb aircraft where live had it: $name', ({ events, drawn: [fromS, toS] }) => {
    const live = playLive({ events, endS: 120, clock: EXACT })
    const seconds = Array.from({ length: toS - fromS + 1 }, (_, i) => fromS + i)
    expect(seconds.filter((t) => live[t].drawn !== 'adsb')).toEqual([])
    const text = savedText(-10)
    const farthestM = () => Math.max(...playAt(seconds).map((one, i) => apartDeg(one, live[seconds[i]]) * M_PER_DEG))
    openReplay()
    const replayM = farthestM()
    openFile(text)
    const fileM = farthestM()
    expect(replayM, 'the replay').toBeLessThan(ONE_FRAME_M)
    expect(fileM, 'the file').toBeLessThan(ONE_FRAME_M)
  })
})

/** The other aircraft first, both in turn, a removal and a return, and a second removal */
const TURNS: Story = {
  events: [
    ...reports('vnas', [0, 40, 1], 15),
    ...reports('adsb', [20, 200, 5]),
    ...reports('vnas', [100, 130, 1], 15),
    remove(205.5),
    ...reports('adsb', [240, 300, 2], 15),
    ...reports('vnas', [250, 260, 1]),
    remove(310.5),
  ],
  endS: 330,
  clock: EXACT,
}

describe('a file cut', () => {
  it.each([
    ['before anything is written down', 10],
    ["inside the other's first stretch", 30],
    ['inside an adsb stretch', 90],
    ["inside the other's stretch", 110],
    ['in a gap between presences', 220],
    ['in the last presence', 290],
    ['after the last presence', 320],
  ])('%s shows what live showed', (_, cutS) => {
    expect(faultsOf(TURNS, [cutS])).toEqual([])
  })

  it('out of a cut file is the same as one cut at once', () => {
    const tracksOf = (text: string) => {
      const [{ observations, lagTrack, drawnTrack }] = JSON.parse(text)
      return { observations, lagTrack, drawnTrack }
    }
    playLive(TURNS)
    const whole = tracksOf(savedText(220))
    openFile(savedText(50))
    expect(tracksOf(savedText(220))).toEqual(whole)
  })

  it('has only samples of the recording, as they were', () => {
    playLive(TURNS)
    const recorded = store().getRecordedTimelines().get(NAME)?.observations
    const [{ observations }] = JSON.parse(savedText(220))
    expect(recorded).toEqual(expect.arrayContaining(observations))
    expect(observations.length).toBeLessThan(recorded?.length ?? 0)
  })

  it.each([
    { where: 'the first of two presences', cutS: 150, presences: 2 },
    { where: 'the last presence', cutS: 290, presences: 1 },
  ])('keeps every sample of the presence it starts in, those from before the cut too: $where', ({ cutS, presences }) => {
    playLive(TURNS)
    const recorded = store().getRecordedTimelines().get(NAME)?.observations ?? []
    const wanted = stretchesOf(recorded).slice(-presences).flat()
    expect(wanted[0].receivedAt).toBeLessThan(T0 + (cutS - 40) * 1000)
    const [{ observations }] = JSON.parse(savedText(cutS))
    expect(observations).toEqual(JSON.parse(JSON.stringify(wanted)))
  })
})

/** The file the app saves, as read back */
function exported(): ReplayExportDataV2 {
  let parts: string[] = []
  vi.stubGlobal(
    'Blob',
    class {
      constructor(written: string[]) {
        parts = written
      }
    },
  )
  // Vite defines the app version at build time
  vi.stubGlobal('APP_VERSION', 'test')
  vi.stubGlobal('document', {
    createElement: () => ({ click: () => {} }),
    body: { appendChild: () => {}, removeChild: () => {} },
  })
  const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:replay')
  const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
  try {
    useReplayStore.getState().exportReplay()
  } finally {
    vi.unstubAllGlobals()
    createUrl.mockRestore()
    revokeUrl.mockRestore()
  }
  return JSON.parse(parts.join(''))
}

const HOUR_S = 3600

/** An aircraft that only vNAS has */
const ALONE = 'ALONE1'

describe('the app', () => {
  it('opens a file on a PC whose clock is an hour off as it was recorded', () => {
    const seconds = inOrder(playLive(TURNS)).map(({ pcS }) => pcS)
    const text = savedText(-HOUR_S)
    openReplay()
    const replay = playAt(seconds)
    openFile(text)
    expect(playAt(seconds, HOUR_S * 1000)).toEqual(replay)
    expect(playAt(seconds, -HOUR_S * 1000)).toEqual(replay)
  })

  it('plays a file over the times live drew it at, by the clock of the PC that recorded it', () => {
    playLive({ ...TURNS, clock: { ...EXACT, errorS: HOUR_S } })
    useReplayStore.getState().importReplay(exported())
    const { start, end } = useReplayStore.getState().importedTimeRange ?? {}
    expect([start, end]).toEqual([T0 + HOUR_S * 1000, T0 + (HOUR_S + 310.5) * 1000])
  })

  it('writes down for a file which aircraft live drew only where adsb has samples', () => {
    for (const event of reports('vnas', [0, 20, 1], 15)) {
      if (event.kind !== 'report') continue
      vi.setSystemTime(T0 + event.t * 1000)
      store().addObservationBatch([{ callsign: ALONE, observation: observationOf(event), metadata: METADATA }])
    }
    playLive({ ...TURNS, endS: 25 })
    const { timelines } = exported()
    const keysOf = (callsign: string) => Object.keys(timelines.find((one) => one.callsign === callsign) ?? {})
    expect(keysOf(NAME)).toEqual(expect.arrayContaining(['lagTrack', 'drawnTrack']))
    expect(keysOf(ALONE)).not.toEqual(expect.arrayContaining(['lagTrack']))
    expect(keysOf(ALONE)).not.toEqual(expect.arrayContaining(['drawnTrack']))
    useReplayStore.getState().importReplay(JSON.parse(JSON.stringify({ version: 2, timelines })))
    const alone = store().getTimeline(ALONE)
    expect([alone?.lagTrack, alone?.drawnTrack]).toEqual([undefined, undefined])
    expect(alone?.observations.every(({ observedAt, receivedAt }) => observedAt === receivedAt)).toBe(true)
  })

  it('saves the same file while a replay is open', () => {
    playLive(TURNS)
    const before = exported()
    openReplay()
    playAt([50, 150])
    vi.setSystemTime(before.exportDate)
    expect(exported()).toEqual(before)
  })

  it('saves an open file as it was opened', () => {
    playLive(TURNS)
    const { timelines } = exported()
    useReplayStore.getState().importReplay(JSON.parse(JSON.stringify({ version: 2, timelines })))
    const [again] = exported().timelines
    const { observations, lagTrack, drawnTrack } = timelines[0]
    expect(again).toMatchObject({ observations, lagTrack, drawnTrack })
  })

  it('has one point for an aircraft that was drawn all the time', () => {
    const story = { events: reports('adsb', [0, 60, 5]), endS: 70, clock: EXACT }
    expect(faultsOf(story, [20])).toEqual([])
    reset()
    playLive(story)
    expect(exported().timelines[0].drawnTrack).toEqual([{ at: T0 + 1000, source: 'adsb' }])
  })

  it('writes down a single moving report as left out, and leaves it out until the second', () => {
    const events = [...at('adsb', 10, 1, 15), ...reports('adsb', [30, 60, 2], 15)]
    const story: Story = { events, endS: 65, clock: EXACT }
    expect(faultsOf(story, [20])).toEqual([])
    reset()
    playLive(story)
    expect(exported().timelines[0].drawnTrack).toEqual([
      { at: T0 + 10_000, source: 'undrawn' },
      { at: T0 + 31_000, source: 'adsb' },
    ])
    openFile(savedText(-HOUR_S))
    expect(playAt([20, 30, 31, 60]).map(({ drawn }) => drawn)).toEqual([null, null, 'adsb', 'adsb'])
  })

  it('has an aircraft that was beyond the draw range all the time, for a camera that is near it', () => {
    const far = { latitude: 0, longitude: 0, radiusNM: 10, keepCallsigns: new Set<string>() }
    const drawnAfar: number[] = []
    for (const event of reports('adsb', [0, 60, 5])) {
      apply(event)
      if (store().getInterpolatedStates(Date.now(), far).size > 0) drawnAfar.push(event.t)
    }
    expect(drawnAfar).toEqual([])
    const { timelines } = exported()
    expect(timelines[0].drawnTrack).toEqual([{ at: T0 + 1000, source: 'adsb' }])
    openFile(JSON.stringify(timelines))
    expect(playAt([1, 30, 61]).map(({ drawn }) => drawn)).toEqual(['adsb', 'adsb', 'adsb'])
  })

  it('keeps the samples a silent adsb aircraft stands by in a short buffer while the other goes on reporting', () => {
    useSettingsStore.setState(({ memory }) => ({ memory: { ...memory, maxReplayDurationMinutes: 1 } }))
    const events = [
      ...reports('adsb', [-1, 0, 1]),
      ...reports('vnas', [100, 110, 1]),
      ...reports('vnas', [200, 210, 1]),
      ...reports('vnas', [290, 430, 1]),
    ]
    const live = playLive({ events, endS: 430, clock: EXACT })
    expect([live[260].drawn, live[289].drawn, live[300].drawn]).toEqual(['adsb', 'adsb', 'other'])
    openReplay()
    expect(playAt([260, 289, 300])).toMatchObject(
      [live[260], live[289], live[300]].map(({ drawn, place }) => ({ drawn, place })),
    )
  })
})

it('a file whose first adsb position is older than the samples live had before its first frame is not damaged', () => {
  const events = [...at('vnas', 0), ...at('vnas', 1), ...at('adsb', 5, 8), ...reports('adsb', [6, 40, 4])]
  const story: Story = { events, endS: 50, clock: EXACT, hidden: [0, 3] }
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const faults = faultsOf(story, [])
  const warnings = [...warn.mock.calls]
  warn.mockRestore()
  expect(warnings).toEqual([])
  expect(faults).toEqual([])
})

describe('a file with a damaged track', () => {
  const at0 = T0 + 1000
  it.each<[string, object]>([
    ['a time that is no number', { drawnTrack: [{ at: null, source: 'adsb' }] }],
    ['an aircraft it does not know', { drawnTrack: [{ at: at0, source: 'radar' }] }],
    [
      'a change that is not later than the one before',
      {
        drawnTrack: [
          { at: at0, source: 'adsb' },
          { at: at0, source: 'other' },
        ],
      },
    ],
    ['an entry that is none', { drawnTrack: [null] }],
    ['no entry', { drawnTrack: [] }],
    ['no list', { drawnTrack: 'adsb' }],
    ['no lag', { lagTrack: undefined }],
    ['a lag that is no number', { lagTrack: [{ at: at0, lagMs: null }] }],
    ['a lag at a time that is no number', { lagTrack: [{ at: 'noon', lagMs: 10 }] }],
    [
      'a lag earlier than the one before',
      {
        lagTrack: [
          { at: at0, lagMs: 10 },
          { at: at0 - 1, lagMs: 10 },
        ],
      },
    ],
    ['no lag entry', { lagTrack: [] }],
  ])('%s is played without it', (_, damage) => {
    playLive(TURNS)
    const [timeline] = JSON.parse(savedText(-HOUR_S))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    openFile(JSON.stringify([{ ...timeline, ...damage }]))
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
    const { lagTrack, drawnTrack } = store().getTimeline(NAME) ?? {}
    expect([lagTrack, drawnTrack]).toEqual([undefined, undefined])
    expect(playAt([10, 90, 150, 290]).map(({ drawn }) => drawn)).not.toContain(null)
  })
})
