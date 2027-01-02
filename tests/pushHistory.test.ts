// @vitest-environment node
/** Whose earlier samples a new window is sent, and what becomes of them in a window that has samples of its own. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AircraftMetadata, AircraftObservation, AircraftTimeline } from '@/types/aircraft-timeline'
import { flightSamples, type Leg, placeFrom } from '../scripts/dev/tugs/pushReplay'

vi.spyOn(console, 'log').mockImplementation(() => {})
// The persisted stores read the saved views as they load
vi.stubGlobal('window', { localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} } })
// vnasStore goes first: it resolves the store import cycle
await import('@/stores/vnasStore')
const { historiesOfPushes, mergeHistory } = await import('@/stores/timeline/pushHistory')
const { useAircraftTimelineStore } = await import('@/stores/aircraftTimelineStore')
const { stillRunStartAt } = await import('@/stores/timeline/vnasStillness')
const { resetRestingHeightsForTests, restingHeightSourceFor } = await import('@/utils/aircraft/restingHeight')

const CS = 'UAL1'
const STAND = { latitude: 37.618844, longitude: -122.392559, heading: 196 }
const METADATA: AircraftMetadata = { cid: 7, aircraftType: 'B738', transponder: '1200', departure: 'KSFO', arrival: null }
const ADSB_METADATA: AircraftMetadata = { ...METADATA, cid: 0, aircraftType: 'GLF5', departure: null }

/** The vNAS samples, one a second, of an aircraft that stands 10 s and then moves over the legs */
function moving(legs: Leg[], lengthS: number): AircraftObservation[] {
  return flightSamples({ callsign: CS, type: 'B738', ...STAND, legs }, lengthS)
}

const START = moving([], 0)[0].observedAt
const at = (second: number) => START + second * 1000
const from = (source: AircraftObservation['source'], sample: AircraftObservation): AircraftObservation => ({
  ...sample,
  source,
})

function timelineOf(observations: AircraftObservation[], rest: Partial<AircraftTimeline> = {}): AircraftTimeline {
  const newest = observations[observations.length - 1]
  return {
    callsign: CS,
    observations,
    metadata: METADATA,
    lastSource: newest.source,
    lastReceivedAt: newest.receivedAt,
    lastListedAt: null,
    ...rest,
  }
}

/** The callsigns sent when the main window draws every aircraft at a second */
const sentAt = (second: number, ...timelines: AircraftTimeline[]) =>
  historiesOfPushes(timelines, () => at(second)).map(({ callsign }) => callsign)

/** Moves back from second 10 to 30, so the tug is gone 51 s after that */
const PUSH: Leg[] = [{ seconds: 20, mps: -1.39 }]

describe('the aircraft whose history is sent', () => {
  it('are those being pushed, each with its whole list', () => {
    const observations = moving(PUSH, 25)

    const sent = historiesOfPushes([timelineOf(observations, { lastListedAt: 5 })], () => at(24))

    expect(sent).toEqual([
      { callsign: CS, observations, metadata: METADATA, metadataBySource: undefined, lastListedAt: 5 },
    ])
  })

  it('come without their ADS-B samples, and with what each source told of them', () => {
    const observations = moving(PUSH, 25)
    const metadataBySource = { adsb: ADSB_METADATA, others: METADATA }
    const mixed = observations.flatMap((sample) => [sample, from('adsb', sample)])

    const [sent] = historiesOfPushes([timelineOf(mixed, { metadataBySource })], () => at(24))

    expect(sent.observations).toEqual(observations)
    expect(sent.metadataBySource).toEqual(metadataBySource)
  })

  it('include one whose tug is letting go or driving off, until it is gone', () => {
    const pushed = timelineOf(moving(PUSH, 90))

    expect(sentAt(58, pushed)).toEqual([CS])
    expect(sentAt(80.9, pushed)).toEqual([CS])
    expect(sentAt(81, pushed)).toEqual([])
  })

  it('include one pushed back that is not drawn moving yet', () => {
    expect(sentAt(8, timelineOf(moving(PUSH, 14)))).toEqual([CS])
  })

  it('leave out one that taxis, one that is parked and one that is drawn nowhere', () => {
    const taxiing = timelineOf(moving([{ seconds: 30, mps: 6 }], 40))

    expect(sentAt(30, taxiing, timelineOf(moving([], 40)))).toEqual([])
    expect(historiesOfPushes([timelineOf(moving(PUSH, 25))], () => null)).toEqual([])
  })

  it('leave out one that has moved off forward, once its tug has faded', () => {
    const movedOff = timelineOf(moving([...PUSH, { seconds: 5 }, { seconds: 30, mps: 4 }], 60))

    expect(sentAt(35, movedOff)).toEqual([CS])
    expect(sentAt(37, movedOff)).toEqual([])
  })

  it('leave out a parked RealTraffic aircraft whose place jitters backward now and then', () => {
    const jittering = moving([], 60)
      .filter((_, second) => second % 2 === 0)
      .map((sample, i) => from('realtraffic', { ...sample, ...placeFrom(sample, 196, i % 3 === 1 ? -4 : 0) }))

    expect(sentAt(58, timelineOf(jittering))).toEqual([])
  })
})

describe('a history put into the list a window has', () => {
  const observations = moving(PUSH, 25)
  const historyOf = (samples: AircraftObservation[], lastListedAt: number | null = null) => ({
    callsign: CS,
    observations: structuredClone(samples),
    metadata: METADATA,
    lastListedAt,
  })

  it('is the whole list of an aircraft the window does not have', () => {
    const { timeline, added } = mergeHistory(undefined, historyOf(observations, 5))

    expect(timeline).toEqual(timelineOf(observations, { lastListedAt: 5 }))
    expect(added).toEqual(observations)
  })

  it('gives every sample once, by observed time, with the window its own copy of one it holds', () => {
    const own = [observations[24], ...moving(PUSH, 27).slice(25)]

    const { timeline, added } = mergeHistory(timelineOf(own), historyOf(observations))

    expect(timeline.observations).toEqual(moving(PUSH, 27))
    expect(timeline.observations[24]).toBe(own[0])
    expect(timeline.observations[25]).toBe(own[1])
    expect(added).toEqual(observations.slice(0, 24))
  })

  it('leaves out an own VATSIM report the history was too new for, whose receipt tells that VATSIM lists it', () => {
    const stale = { ...from('vatsim', observations[12]), receivedAt: at(24) }

    const { timeline } = mergeHistory(timelineOf([stale]), historyOf(observations, at(9)))

    expect(timeline.observations).toEqual(observations)
    expect(timeline.lastListedAt).toBe(at(24))
  })

  it('keeps an own VATSIM report that is newer than the history, or that is in it', () => {
    const shared = from('vatsim', observations[3])
    const newer = from('vatsim', moving(PUSH, 26)[26])
    const sent = [...observations.slice(0, 4), shared, ...observations.slice(4)]

    const { timeline } = mergeHistory(timelineOf([shared, newer]), historyOf(sent))

    expect(timeline.observations.filter(({ source }) => source === 'vatsim')).toEqual([shared, newer])
    expect(timeline.lastListedAt).toBeNull()
    expect(timeline.lastSource).toBe('vatsim')
  })

  it('adds what the history tells of the aircraft, and nothing of ADS-B without samples of it', () => {
    const own = timelineOf([observations[24]], { metadata: { ...METADATA, cid: 0, departure: null } })
    const metadataBySource = { adsb: ADSB_METADATA, others: METADATA }

    const { timeline } = mergeHistory(own, { ...historyOf(observations), metadataBySource })

    expect(timeline.metadata).toEqual(METADATA)
    expect(timeline.metadataBySource).toBeUndefined()
  })

  it('leaves the window its own ADS-B samples, with what ADS-B told of them', () => {
    const adsb = from('adsb', observations[24])
    const own = timelineOf([adsb], {
      metadata: ADSB_METADATA,
      metadataBySource: { adsb: ADSB_METADATA, others: undefined },
    })

    const { timeline } = mergeHistory(own, historyOf(observations))

    expect(timeline.observations).toContain(adsb)
    expect(timeline.metadata).toEqual(METADATA)
    expect(timeline.metadataBySource).toEqual({ adsb: ADSB_METADATA, others: METADATA })
  })

  describe('through the store', () => {
    const store = () => useAircraftTimelineStore.getState()
    const stored = () => store().timelines.get(CS)?.observations ?? []
    const receive = (samples: AircraftObservation[]) => {
      for (const observation of samples)
        store().addObservationBatch([{ callsign: CS, observation, metadata: METADATA }])
    }
    const addHistory = (samples: AircraftObservation[]) =>
      store().addHistory({ sentAt: Date.now(), aircraft: [historyOf(samples)] })

    beforeEach(() => {
      store().clear()
      resetRestingHeightsForTests()
    })

    it('has the stops of the samples the window had decided again', () => {
      const samples = moving(PUSH, 40)
      receive(samples.slice(38))
      expect(stillRunStartAt(stored(), false)).toBe(Number.NEGATIVE_INFINITY)

      addHistory(samples)

      expect(stillRunStartAt(stored(), false)).toBe(at(30))
    })

    it('learns the resting height once from each sample the window did not have', () => {
      const samples = moving([], 9)
      receive(samples.slice(9))

      addHistory(samples.slice(8))
      expect(restingHeightSourceFor(CS, 'B738')).toBeNull()

      addHistory(samples.slice(7))
      expect(restingHeightSourceFor(CS, 'B738')?.source).toBe('own')
    })

    it('prunes the merged list', () => {
      const samples = moving(PUSH, 305)
      receive(samples.slice(305))

      addHistory(samples.slice(0, 305))

      expect(stored()[0].observedAt).toBe(at(6))
    })

    it('takes an aircraft removed just before out of the removed ones', () => {
      receive(moving(PUSH, 25))
      store().removeAircraft(CS)
      expect(store().recentlyRemoved.has(CS)).toBe(true)

      addHistory(moving(PUSH, 25))

      expect(store().recentlyRemoved.has(CS)).toBe(false)
    })
  })
})
