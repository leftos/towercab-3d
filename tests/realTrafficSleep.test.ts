/** What a sleep of the PC does to the round that RealTraffic reports carry, with one airport and with several. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PretendRealTraffic } from './pretendRealTraffic'
import { advance, pick, signIn, sleepPc, startRig, stopRig, WAIT, watchTimeline } from './realTrafficRig'
import type { WantedAirport } from '@/services/realTrafficConditions'
import { useAircraftTimelineStore } from '@/stores/aircraftTimelineStore'
import { keptUntil } from '@/stores/timeline/timelineSurvival'

/** The airports that are wanted beside the open one */
const { others } = vi.hoisted(() => ({ others: [] as WantedAirport[] }))
vi.mock('@/services/realTrafficConditions', async (importActual) => {
  const actual = await importActual<typeof import('@/services/realTrafficConditions')>()
  return { ...actual, wantedAirports: () => [...actual.wantedAirports(), ...others] }
})

let server: PretendRealTraffic
/** The round of each batch the timeline was given */
let rounds: (number | undefined)[]

beforeEach(() => {
  others.length = 0
  server = startRig()
  server.moving = [{ callsign: 'DAL1', lat: 40, lon: -74 }]
  rounds = []
  watchTimeline((batch) => rounds.push(batch[0].observation.roundMs))
})

afterEach(() => {
  expect(server.early).toEqual([])
  stopRig()
})

/** How long the prune keeps the aircraft after its last report (ms) */
function keptMs(): number {
  const timeline = useAircraftTimelineStore.getState().timelines.get('DAL1')
  if (!timeline) throw new Error('the aircraft is gone')
  return keptUntil(timeline, Date.now()) - timeline.lastReceivedAt
}

it.each([1, 4])('a sleep of 100 s is no round, with %i airports wanted', async (count) => {
  for (let i = 1; i < count; i++) others.push({ icao: `KOT${i}`, lat: 40 + i / 10, lon: -74 })
  const roundMs = count * WAIT
  await signIn()
  pick('KAAA')
  await advance(count * WAIT)
  expect(rounds.at(-1)).toBe(roundMs)
  rounds.length = 0
  sleepPc(100_000)
  for (let turn = 0; turn < count; turn++) {
    await advance(WAIT)
    expect(keptMs()).toBe(30_000)
  }
  await advance(WAIT)
  expect(rounds).toEqual([...Array<undefined>(count), roundMs])
})

it('a turn 4 s late is part of the round', async () => {
  await signIn()
  pick('KAAA')
  await advance(WAIT)
  sleepPc(4000)
  await advance(2 * WAIT)
  expect(rounds).toEqual([undefined, WAIT, WAIT + 4000, WAIT])
})
