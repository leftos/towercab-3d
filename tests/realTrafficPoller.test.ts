import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOST_TIME_LIMIT_MS, type PretendRealTraffic } from './pretendRealTraffic'
import {
  AIRPORTS,
  advance,
  close,
  connect,
  elapsed,
  follow,
  join,
  landed,
  leave,
  openInset,
  pick,
  realTraffic,
  setClock,
  settle,
  signIn,
  sleepPc,
  startRig,
  stopRig,
  switchTo,
  WAIT,
  watchTimeline,
} from './realTrafficRig'
import { realTrafficService, type TrafficResult } from '@/services/RealTrafficService'
import { useVatsimStore } from '@/stores/vatsimStore'

const isTraffic = (command: string) => command === 'realtraffic_traffic'

let server: PretendRealTraffic

beforeEach(() => {
  server = startRig()
  server.moving = [{ callsign: 'DAL1', lat: 40, lon: -74 }]
})

afterEach(() => {
  expect(server.early).toEqual([])
  expect(server.mostAtOnce).toBeLessThanOrEqual(1)
  stopRig()
})

const isRunning = () => {
  const { isPolling, isLoading, pollingTimeout } = realTraffic()
  return isPolling && isLoading !== (pollingTimeout !== null)
}

/** Signs in and picks the airport, whose first request is held */
async function firstRequestHeld(): Promise<void> {
  server.holding = isTraffic
  await signIn()
  pick('KAAA')
  await settle()
  expect(server.inFlight).toBe(1)
}

/** Ends the held request and answers all that follow */
async function endFirst(): Promise<void> {
  server.holding = () => false
  server.endHeld()
  await settle()
}

describe('a request that fails', () => {
  it('goes on after a hung request, which the host ends', async () => {
    server.next('traffic', 'never')
    await signIn()
    pick('KAAA')
    await advance(HOST_TIME_LIMIT_MS)
    expect(landed('DAL1')).toBe(false)
    expect(realTraffic().error).not.toBeNull()

    await advance(WAIT)
    expect(landed('DAL1')).toBe(true)
    expect(realTraffic().error).toBeNull()
  })

  it.each([
    ['a request refused with 406', 406],
    ['a lost connection', 'lost'],
  ] as const)('shows %s and asks again once the wait is over', async (_name, fate) => {
    server.next('traffic', fate)
    await signIn()
    pick('KAAA')
    await settle()
    expect(realTraffic()).toMatchObject({ status: 'connected', isPolling: true })
    expect(realTraffic().error).not.toBeNull()

    await advance(WAIT)
    expect(server.of('traffic').map(({ at }) => at - server.of('traffic')[0].at)).toEqual([0, WAIT])
    expect(realTraffic().error).toBeNull()
    expect(landed('DAL1')).toBe(true)
  })

  it('goes on when the timeline throws at an answer', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    let isBroken = true
    watchTimeline(() => {
      if (isBroken) throw new Error('broken')
    })
    await signIn()
    pick('KAAA')
    await settle()
    expect(error).toHaveBeenCalledOnce()
    expect(isRunning()).toBe(true)

    isBroken = false
    await advance(WAIT)
    expect(landed('DAL1')).toBe(true)
  })

  it('signs in again when the session is gone, and goes on', async () => {
    await signIn()
    pick('KAAA')
    await settle()
    server.dropSession()
    await advance(WAIT)
    expect(server.of('auth')).toHaveLength(2)
    expect(realTraffic()).toMatchObject({ status: 'connected', error: null, isPolling: true })

    await advance(WAIT)
    expect(server.of('traffic')).toHaveLength(3)
    expect(realTraffic().lastUpdate).toBe(Date.now())
  })

  it('goes on after ten minutes of sleep', async () => {
    await signIn()
    pick('KAAA')
    await settle()
    sleepPc(600_000)
    await advance(WAIT)
    expect(server.of('auth')).toHaveLength(2)
    await advance(WAIT)
    expect(realTraffic()).toMatchObject({ status: 'connected', lastUpdate: Date.now() })
  })

})

describe('the wanted airport', () => {
  it('asks for nothing without an airport, and starts with one', async () => {
    await connect()
    await advance(60_000)
    expect(server.of('traffic')).toEqual([])
    expect(realTraffic()).toMatchObject({ isPolling: true, isLoading: false, pollingTimeout: null })

    pick('KAAA')
    await settle()
    expect(landed('DAL1')).toBe(true)
    expect(realTraffic().totalAircraftFromApi).toBe(1)
  })

  it('stops loading an airport that is closed, and counts no aircraft', async () => {
    await signIn()
    pick('KAAA')
    await settle()
    close()
    expect(realTraffic()).toMatchObject({ isPolling: true, pollingTimeout: null, totalAircraftFromApi: 0 })
    await advance(60_000)
    expect(server.of('traffic')).toHaveLength(1)
  })

  it('takes nothing for an airport closed during the request', async () => {
    await firstRequestHeld()
    close()
    await endFirst()
    expect(landed('DAL1')).toBe(false)
    expect(realTraffic()).toMatchObject({ isLoading: false, pollingTimeout: null, totalAircraftFromApi: 0 })

    pick('KAAA')
    await settle()
    expect(server.of('traffic')).toHaveLength(1)
    await advance(WAIT)
    expect(landed('DAL1')).toBe(true)
  })

  it.each([
    ['near, the aircraft in both boxes stay', 'KNEA', true],
    ['far, none stays', 'KFAR', false],
  ] as const)('when it changes during the request: %s', async (_name, other, stays) => {
    server.moving = [
      { callsign: 'BOTH', lat: 40.5, lon: -74 },
      { callsign: 'ONLYA', lat: 38.8, lon: -74 },
    ]
    await firstRequestHeld()
    pick(other)
    await endFirst()
    expect(landed('BOTH')).toBe(stays)
    expect(landed('ONLYA')).toBe(false)

    await advance(WAIT)
    expect(server.of('traffic').at(-1)?.lat).toBeCloseTo(AIRPORTS[other].lat)
  })

  it('waits its turn when it is picked 0.1 s after an answer', async () => {
    await signIn()
    pick('KAAA')
    await settle()
    await advance(100)
    pick('KFAR')
    await advance(WAIT - 101)
    expect(server.of('traffic')).toHaveLength(1)
    await advance(1)
    expect(server.of('traffic').at(-1)?.lat).toBeCloseTo(AIRPORTS.KFAR.lat)
  })

  it('stays wanted after it closed for as long as an aircraft is followed in orbit', async () => {
    await signIn()
    pick('KAAA')
    await settle()
    follow('main', 'DAL1')
    close()
    await advance(WAIT)
    expect(server.of('traffic')).toHaveLength(2)

    follow('main', null)
    expect(realTraffic()).toMatchObject({ pollingTimeout: null, totalAircraftFromApi: 0 })
    follow('main', 'DAL1')
    await advance(60_000)
    expect(server.of('traffic')).toHaveLength(2)
  })

  it('stays wanted while the main view follows, though an inset was active when it closed', async () => {
    await signIn()
    pick('KAAA')
    await settle()
    follow('main', 'DAL1')
    openInset()
    close()
    await advance(2 * WAIT)
    expect(server.of('traffic')).toHaveLength(3)

    follow('main', null)
    await advance(60_000)
    expect(server.of('traffic')).toHaveLength(3)
  })

  it('is not kept by a follow in an inset, which closes with it', async () => {
    await signIn()
    pick('KAAA')
    await settle()
    openInset()
    follow('insets', 'DAL1')
    close()
    await advance(60_000)
    expect(server.of('traffic')).toHaveLength(1)
  })
})

describe('the time before which nothing is asked', () => {
  it.each([
    [
      'the poller is stopped and started',
      async () => {
        realTraffic().stopPolling()
        realTraffic().startPolling()
      },
    ],
    [
      'the user signs out and in',
      async () => {
        realTraffic().disconnect()
        await connect()
      },
    ],
    ['the user presses Connect again', connect],
    [
      'a session is joined and left',
      async () => {
        join()
        leave()
      },
    ],
  ])('stays when %s', async (_name, change) => {
    await signIn()
    pick('KAAA')
    await settle()
    const first = elapsed()
    if (_name.includes('presses')) server.dropSession()
    await change()
    await advance(WAIT - 1)
    expect(server.of('traffic')).toHaveLength(1)
    await advance(1)
    expect(server.of('traffic')).toHaveLength(2)
    expect(elapsed()).toBe(first + WAIT)
  })

  it('starts anew with a sign-in', async () => {
    pick('KAAA')
    await connect()
    await advance(WAIT - 1)
    expect(server.of('traffic')).toEqual([])
    await advance(1)
    expect(server.of('traffic')).toHaveLength(1)
  })

  it.each([
    ['forward', 3_600_000],
    ['back', -3_600_000],
  ])('stays when the clock is set an hour %s', async (_name, by) => {
    await signIn()
    pick('KAAA')
    await settle()
    await advance(1000)
    setClock(by)
    pick('KNEA')
    await advance(WAIT - 1001)
    expect(server.of('traffic')).toHaveLength(1)
    await advance(1)
    expect(server.of('traffic')).toHaveLength(2)
  })

  it('is a second at least, whatever the server says', async () => {
    server.rrl = 200
    await signIn()
    pick('KAAA')
    await settle()
    await advance(999)
    expect(server.of('traffic')).toHaveLength(1)
    await advance(1)
    expect(server.of('traffic')).toHaveLength(2)
  })
})

describe('an answer that comes after a change', () => {
  it('is dropped when RealTraffic is no longer the source', async () => {
    await firstRequestHeld()
    await switchTo('vatsim')
    await endFirst()
    expect(landed('DAL1')).toBe(false)
    expect(realTraffic()).toMatchObject({ isLoading: false, pollingTimeout: null })
  })

  it('is taken when the source was switched back under the same sign-in', async () => {
    await firstRequestHeld()
    await switchTo('vatsim')
    await switchTo('realtraffic')
    await endFirst()
    expect(landed('DAL1')).toBe(true)
    expect(isRunning()).toBe(true)
  })

  it('is dropped when the source was switched back under a new sign-in', async () => {
    let answer: (result: TrafficResult) => void = () => {}
    vi.spyOn(realTrafficService, 'fetchTraffic').mockReturnValueOnce(
      new Promise<TrafficResult>((resolve) => {
        answer = resolve
      }),
    )
    await signIn()
    pick('KAAA')
    realTraffic().disconnect()
    await switchTo('vatsim')
    await switchTo('realtraffic')
    await settle()
    expect(realTraffic().status).toBe('connected')
    const old = { callsign: 'OLD1', latitude: 40, longitude: -74, apiTimestamp: Date.now() / 1000 }
    answer({ success: true, aircraft: [old] as unknown as TrafficResult['aircraft'] })
    await settle()
    expect(landed('OLD1')).toBe(false)
    expect(isRunning()).toBe(true)
    await advance(WAIT)
    expect(landed('DAL1')).toBe(true)
  })

  it('costs no new sign-in when it says that an earlier session is gone', async () => {
    await firstRequestHeld()
    realTraffic().disconnect()
    await connect()
    await endFirst()
    expect(server.of('auth')).toHaveLength(2)
    expect(realTraffic()).toMatchObject({ status: 'connected', error: null })
    await advance(WAIT)
    expect(landed('DAL1')).toBe(true)
    expect(server.of('auth')).toHaveLength(2)
  })
})

describe('a vNAS session', () => {
  it('holds a waiting request until it is left', async () => {
    await signIn()
    pick('KAAA')
    await settle()
    join()
    await advance(30_000)
    expect(server.of('traffic')).toHaveLength(1)
    leave()
    await settle()
    expect(server.of('traffic')).toHaveLength(2)
  })
})

describe('the round its reports carry', () => {
  /** The round of each batch the timeline is given from now on */
  function watchRounds(): (number | undefined)[] {
    const rounds: (number | undefined)[] = []
    watchTimeline((batch) => rounds.push(batch[0].observation.roundMs))
    return rounds
  }

  it('is the time between two turns of an airport, and none before its second', async () => {
    const rounds = watchRounds()
    await signIn()
    pick('KAAA')
    await advance(2 * WAIT)
    expect(rounds).toEqual([undefined, WAIT, WAIT])
  })

  it('has the time of a turn for parked aircraft in it', async () => {
    stopRig()
    server = startRig(50)
    server.moving = [{ callsign: 'DAL1', lat: 40, lon: -74 }]
    const rounds = watchRounds()
    await signIn()
    pick('KAAA')
    await advance(3 * WAIT)
    expect(server.of('parked_traffic')).toHaveLength(1)
    expect(rounds).toEqual([undefined, 2 * WAIT, WAIT])
  })

  it('starts anew for an airport that left and came back', async () => {
    const rounds = watchRounds()
    await signIn()
    pick('KAAA')
    await advance(WAIT)
    pick('KNEA')
    await advance(2 * WAIT)
    pick('KAAA')
    await advance(2 * WAIT)
    expect(rounds).toEqual([undefined, WAIT, undefined, WAIT, undefined, WAIT])
  })

  it.each([
    [
      'the poller was off',
      async () => {
        realTraffic().stopPolling()
        await advance(60_000)
        realTraffic().startPolling()
      },
    ],
    [
      'a session held it',
      async () => {
        join()
        await advance(60_000)
        leave()
      },
    ],
    ['the computer slept until the sign-in was gone', async () => sleepPc(600_000)],
  ])('does not count the time in which %s', async (_name, pause) => {
    const rounds = watchRounds()
    await signIn()
    pick('KAAA')
    await advance(WAIT)
    await pause()
    await advance(4 * WAIT)
    const [first, second, afterPause, ...later] = rounds
    expect([first, second, afterPause]).toEqual([undefined, WAIT, undefined])
    expect(later.length).toBeGreaterThan(0)
    expect(new Set(later)).toEqual(new Set([WAIT]))
  })
})

describe('the VATSIM pilots of before', () => {
  it.each([
    ['realtraffic', false],
    ['vatsim', true],
  ] as const)('are added around a new place with the source %s: %s', async (source, isAdded) => {
    if (source === 'vatsim') await switchTo('vatsim')
    const pilot = { callsign: 'VAT1', cid: 1, latitude: 40, longitude: -74, altitude: 100, heading: 90, groundspeed: 10, transponder: '1200' }
    useVatsimStore.setState({ allPilots: [pilot] as never })
    useVatsimStore.getState().setReferencePosition(40, -74)
    expect(landed('VAT1')).toBe(isAdded)
    expect(useVatsimStore.getState().pilots).toHaveLength(1)
  })
})
