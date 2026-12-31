import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Fate, PretendAircraft, PretendRealTraffic } from './pretendRealTraffic'
import {
  AIRPORTS,
  advance,
  close,
  closeInset,
  connect,
  follow,
  type Icao,
  join,
  leave,
  openInset,
  pick,
  RADIUS_NM,
  realTraffic,
  setClock,
  settle,
  startRig,
  stopRig,
  switchTo,
  watchTimeline,
} from './realTrafficRig'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'
import { useViewportStore } from '@/stores/viewportStore'
import { useVnasStore } from '@/stores/vnasStore'

const RUNS_PER_TEST = 20
const TESTS = 10
const EVENTS = 50

/** A small seeded generator (mulberry32), so that a failing run can be repeated from its seed */
function generator(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const isHeld = () => ['subscribing', 'connected'].includes(useVnasStore.getState().status.state)
const isSource = () => useGlobalSettingsStore.getState().realtraffic.dataSource === 'realtraffic'
const isFollowing = () => useViewportStore.getState().getMainViewport().cameraState.followingCallsign !== null

/** What can happen, as often as it is meant to: what stops the traffic is rarer than what brings it back */
const EVENT_WEIGHTS = {
  pick: 4,
  close: 1,
  follow: 1,
  unfollow: 1,
  openInset: 1,
  closeInset: 1,
  followInInset: 1,
  setClock: 2,
  toVatsim: 1,
  toRealTraffic: 5,
  join: 1,
  leave: 5,
  disconnect: 1,
  connect: 4,
  reconnect: 2,
  sleep: 7,
  endHeld: 7,
  fail: 1,
  holdRequests: 2,
  loseSession: 1,
  moveAircraft: 2,
}
type EventName = keyof typeof EVENT_WEIGHTS
const EVENT_NAMES = (Object.keys(EVENT_WEIGHTS) as EventName[]).flatMap((name) => Array<EventName>(EVENT_WEIGHTS[name]).fill(name))

/** One run: what a user, the server and the clock do, and what must hold after each of it */
class Run {
  log: string[] = []
  private open: Icao | null = null
  private closed: Icao | null = null
  private lastMoved = new Map<string, number>()
  private random: () => number

  constructor(
    private server: PretendRealTraffic,
    seed: number,
  ) {
    this.random = generator(seed)
    watchTimeline((batch) => this.checkBatch(batch))
  }

  private oneOf<T>(choices: readonly T[]): T {
    return choices[Math.floor(this.random() * choices.length)]
  }

  private wanted(): Icao | null {
    return this.open ?? (isFollowing() ? this.closed : null)
  }

  readonly events: Record<EventName, () => Promise<void> | void> = {
    pick: () => {
      this.open = this.oneOf(Object.keys(AIRPORTS) as Icao[])
      this.closed = null
      pick(this.open)
    },
    close: () => {
      if (this.open) this.closed = isFollowing() ? this.open : null
      this.open = null
      close()
    },
    follow: () => follow('main', 'DAL1'),
    unfollow: () => {
      follow('main', null)
      this.closed = null
    },
    // The insets close with the airport
    openInset: () => {
      if (this.open) openInset()
    },
    closeInset,
    followInInset: () => follow('insets', 'DAL1'),
    setClock: () => void setClock(this.oneOf([-3_600_000, 3_600_000])),
    toVatsim: async () => {
      if (isSource()) this.closed = null
      await switchTo('vatsim')
    },
    toRealTraffic: async () => {
      if (!isSource()) this.closed = null
      await switchTo('realtraffic')
    },
    join,
    leave,
    disconnect: () => realTraffic().disconnect(),
    // The panel offers it only when nothing is connected or under way
    connect: () => {
      const { status, isRetrying } = realTraffic()
      if (isSource() && !isRetrying && (status === 'disconnected' || status === 'error')) void connect()
    },
    reconnect: () => {
      if (!isSource() || realTraffic().status !== 'connected') return
      realTraffic().disconnect()
      void connect()
    },
    sleep: () => advance(this.oneOf([100, 1000, 3000, 3000, 10_000, 30_000, 130_000])),
    endHeld: () => {
      const { held } = this.server
      if (held.length === 0) return
      const fate = this.oneOf<Fate>(['answered', 'answered', 'answered', 'lost', 'answerLost', 406, 401])
      this.server.endHeld(fate, held.indexOf(this.oneOf(held)))
    },
    fail: () => this.server.next(this.oneOf(['auth', 'traffic', 'parked_traffic'] as const), this.oneOf<Fate>(['lost', 'answerLost', 401, 406])),
    holdRequests: () => {
      const held = ['auth', 'traffic', 'parked_traffic'].filter(() => this.random() < 0.3)
      this.server.holding = (command) => held.includes(command.replace('realtraffic_', ''))
    },
    loseSession: () => this.server.dropSession(),
    moveAircraft: () => this.moveAircraft(),
  }

  /**
   * Parks an aircraft of the traffic, which may stand there with its transponder on, or lets a parked one move; the
   * server's parked list can be behind
   */
  private moveAircraft(): void {
    const { moving, parked } = this.server
    if (this.random() < 0.5 && moving.length > 0) {
      const aircraft = this.oneOf(moving)
      const others = moving.filter((other) => other !== aircraft)
      const isStanding = aircraft.speed === 0
      this.server.moving = !isStanding && this.random() < 0.5 ? [...others, { ...aircraft, speed: 0 }] : others
      if (isStanding) return
      this.server.parked = [
        ...parked.filter(({ callsign }) => callsign !== aircraft.callsign),
        { ...aircraft, seenAt: this.server.now() },
      ]
    } else if (parked.length > 0) {
      const { callsign, lat, lon } = this.oneOf(parked)
      if (this.random() < 0.5) this.server.parked = parked.filter((other) => other.callsign !== callsign)
      this.server.moving = [...moving.filter((other) => other.callsign !== callsign), { callsign, lat, lon }]
    }
  }

  async step(): Promise<void> {
    const name = this.oneOf(EVENT_NAMES)
    this.log.push(name)
    const before = this.askedForAircraft()
    await this.events[name]()
    await settle()
    this.check(before)
  }

  private askedForAircraft(): number {
    return this.server.of('traffic').length + this.server.of('parked_traffic').length
  }

  private check(askedBefore: number): void {
    const { isPolling, isLoading, pollingTimeout, isRetrying, status } = realTraffic()
    const at = this.log.join(' ')
    expect(this.server.early, `asked too early: ${at}`).toEqual([])
    expect(this.server.mostAtOnce, `requests at once: ${at}`).toBeLessThanOrEqual(1)
    expect(isLoading, `isLoading: ${at}`).toBe(this.server.inFlight === 1)
    if (isHeld()) {
      expect(this.askedForAircraft(), `asked in a session: ${at}`).toBe(askedBefore)
      expect(pollingTimeout, `armed in a session: ${at}`).toBeNull()
      return
    }
    if (isSource() && status === 'connected') expect(isPolling, `switched on: ${at}`).toBe(true)
    if (!isPolling) return
    const isAsking = [isLoading, pollingTimeout !== null, isRetrying].filter(Boolean).length
    if (this.wanted()) expect(isAsking, `in flight or armed: ${at}`).toBe(1)
    else expect(pollingTimeout, `armed for nothing: ${at}`).toBeNull()
  }

  private checkBatch(batch: Parameters<Parameters<typeof watchTimeline>[0]>[0]): void {
    const at = this.log.join(' ')
    const icao = this.wanted()
    if (!icao || !isSource() || isHeld()) throw new Error(`An answer was taken that nobody wants: ${at}`)
    const { lat, lon } = AIRPORTS[icao]
    const halfLat = RADIUS_NM / 60
    const halfLon = halfLat / Math.cos((lat * Math.PI) / 180)
    expect(new Set(batch.map(({ callsign }) => callsign)).size, `drawn twice: ${at}`).toBe(batch.length)
    for (const { callsign, observation, metadata } of batch) {
      const isInside = Math.abs(observation.latitude - lat) <= halfLat && Math.abs(observation.longitude - lon) <= halfLon
      if (!isInside) throw new Error(`${callsign} is outside the box of ${icao}: ${at}`)
      if (!metadata.isParked && observation.groundspeed > 0) this.lastMoved.set(callsign, observation.observedAt)
    }
    for (const { callsign, observation, metadata } of batch) {
      const moved = this.lastMoved.get(callsign) ?? 0
      if (metadata.isParked && observation.observedAt < moved) throw new Error(`${callsign} moved after it was parked: ${at}`)
    }
  }

  /** Whatever happened, traffic comes again once the user wants it and the server answers */
  async expectTrafficAgain(): Promise<void> {
    leave()
    this.server.answerAll()
    if (!isSource()) await switchTo('realtraffic')
    this.open = 'KAAA'
    pick(this.open)
    await advance(300_000)
    if (realTraffic().status !== 'connected') await connect()
    await advance(300_000)
    expect(Date.now() - realTraffic().lastUpdate, `traffic again: ${this.log.join(' ')}`).toBeLessThanOrEqual(10_000)
  }
}

const place = (callsign: string, lat: number, lon: number, seenAt?: number): PretendAircraft => ({ callsign, lat, lon, seenAt })

/** Runs the events of one seed; gives how many requests for aircraft they brought about */
async function run(seed: number): Promise<number> {
  const server = startRig(3)
  const old = Date.now() - 3_600_000
  server.moving = [place('DAL1', 40, -74), place('BOTH', 40.5, -74), place('NEAR', 42.3, -74), place('FAR1', 10, 20)]
  server.parked = [place('PRKA', 39.9, -74, old), place('PRKB', 40.6, -74, old), place('PRKF', 10.1, 20, old)]
  const events = new Run(server, seed)
  await connect()
  await events.events.pick()
  // An error in taking an answer is caught and logged by the poller, so the log is read as well
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
  for (let event = 0; event < EVENTS; event += 1) {
    await events.step()
    expect(errors.mock.calls, `seed ${seed}: ${events.log.join(' ')}`).toEqual([])
  }
  const asked = server.of('traffic').length + server.of('parked_traffic').length
  await events.expectTrafficAgain()
  expect(errors.mock.calls, `seed ${seed}`).toEqual([])
  stopRig()
  return asked
}

describe('the poller through random events', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })
  afterEach(stopRig)

  it.each(Array.from({ length: TESTS }, (_, i) => i * RUNS_PER_TEST + 1))(
    'keeps its rules in twenty runs from seed %i on',
    async (first) => {
      let asked = 0
      for (let seed = first; seed < first + RUNS_PER_TEST; seed += 1) asked += await run(seed)
      // Runs in which the poller mostly stands still would prove little
      expect(asked).toBeGreaterThan(10 * RUNS_PER_TEST)
    },
  )
})
