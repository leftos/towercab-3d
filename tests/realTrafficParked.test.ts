import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PretendRealTraffic } from './pretendRealTraffic'
import {
  AIRPORTS,
  advance,
  close,
  connect,
  join,
  landed,
  leave,
  pick,
  realTraffic,
  setClock,
  settle,
  signIn,
  sleepPc,
  startRig,
  stopRig,
  WAIT,
  watchTimeline,
} from './realTrafficRig'
import { useGlobalSettingsStore } from '@/stores/globalSettingsStore'

const HOUR = 3_600_000

let server: PretendRealTraffic

beforeEach(() => {
  server = startRig(2)
  server.moving = [{ callsign: 'DAL1', lat: 40, lon: -74 }]
  server.parked = [{ callsign: 'P1', lat: 40.01, lon: -74, seenAt: Date.now() - HOUR }]
})

afterEach(() => {
  expect(server.early).toEqual([])
  expect(server.mostAtOnce).toBeLessThanOrEqual(1)
  stopRig()
})

/** Signs in and picks the airport; its traffic has come, its parked aircraft have not been asked for */
async function firstTraffic(): Promise<void> {
  await signIn()
  pick('KAAA')
  await settle()
}

/** What the timeline is given from now on, one list of callsigns per answer */
function watchBatches(): string[][] {
  const batches: string[][] = []
  watchTimeline((batch) => batches.push(batch.map(({ callsign }) => callsign)))
  return batches
}

/** The callsigns of the parked aircraft the timeline is given from now on, one list per answer */
function watchParked(): string[][] {
  const batches: string[][] = []
  watchTimeline((batch) => {
    batches.push(batch.filter(({ metadata }) => metadata.isParked).map(({ callsign }) => callsign))
  })
  return batches
}

function limitParked(maxParkedAircraft: number): void {
  const { realtraffic } = useGlobalSettingsStore.getState()
  useGlobalSettingsStore.setState({ realtraffic: { ...realtraffic, maxParkedAircraft } })
}

const commands = () => server.requests.map(({ command }) => command.replace('realtraffic_', '')).filter((c) => c !== 'auth')

describe('the parked aircraft', () => {
  it('are asked for in a turn of their own after the traffic, once a minute', async () => {
    await firstTraffic()
    expect(commands()).toEqual(['traffic'])
    await advance(WAIT)
    expect(commands()).toEqual(['traffic', 'parked_traffic'])
    expect(landed('P1')).toBe(true)
    await advance(180_000)
    const times = server.of('parked_traffic').map(({ at }) => at)
    expect(times.length).toBeGreaterThanOrEqual(3)
    for (const [i, at] of times.slice(1).entries()) expect(at - times[i]).toBeGreaterThanOrEqual(60_000)
  })

  it('are never asked for with a limit of 0', async () => {
    limitParked(0)
    await firstTraffic()
    await advance(120_000)
    expect(server.of('parked_traffic')).toEqual([])
  })

  it('are the nearest to the airport, and come again with each traffic answer', async () => {
    const at = (callsign: string, lat: number) => ({ callsign, lat, lon: -74, seenAt: Date.now() - HOUR })
    server.parked = [at('FARTHEST', 40.9), at('NEAREST', 40.01), at('NEXT', 40.1)]
    await firstTraffic()
    const batches = watchBatches()
    await advance(3 * WAIT)
    expect(batches).toEqual([
      ['NEAREST', 'NEXT'],
      ['DAL1', 'NEAREST', 'NEXT'],
      ['DAL1', 'NEAREST', 'NEXT'],
    ])
    expect(realTraffic().totalAircraftFromApi).toBe(3)
  })

  it('stay as they were when a request for them fails, which is tried again a minute later', async () => {
    await firstTraffic()
    await advance(WAIT)
    server.next('parked_traffic', 406)
    server.parked = []
    const batches = watchBatches()
    await advance(63_000)
    expect(server.of('parked_traffic')).toHaveLength(2)
    await advance(2 * WAIT)
    expect(batches.at(-1)).toEqual(['DAL1', 'P1'])
    expect(server.of('parked_traffic')).toHaveLength(2)
    expect(realTraffic().error).toBeNull()
    await advance(60_000)
    expect(server.of('parked_traffic')).toHaveLength(3)
    expect(batches.at(-1)).toEqual(['DAL1'])
  })

  it('make the app sign in again when their request finds the session gone', async () => {
    await firstTraffic()
    server.dropSession()
    await advance(WAIT)
    expect(commands()).toEqual(['traffic', 'parked_traffic'])
    expect(server.of('auth')).toHaveLength(2)
    await advance(WAIT)
    expect(realTraffic()).toMatchObject({ status: 'connected', lastUpdate: Date.now() })
  })

  it('put off the next traffic by the wait their answer asks for', async () => {
    await firstTraffic()
    server.rrl = 9000
    await advance(WAIT)
    await advance(8999)
    expect(commands()).toEqual(['traffic', 'parked_traffic'])
    await advance(1)
    expect(commands()).toEqual(['traffic', 'parked_traffic', 'traffic'])
  })
})

describe('the parked aircraft of an airport that closes', () => {
  it('are not asked for when their turn comes', async () => {
    await firstTraffic()
    await advance(1000)
    close()
    await advance(60_000)
    expect(server.of('parked_traffic')).toEqual([])
  })

  it('leave the turn to the traffic of the next airport', async () => {
    await firstTraffic()
    await advance(1000)
    pick('KFAR')
    await advance(2000)
    expect(commands()).toEqual(['traffic', 'traffic'])
    expect(server.requests.at(-1)?.lat).toBeCloseTo(AIRPORTS.KFAR.lat)
  })

  it('are forgotten, and asked for anew once it is picked again', async () => {
    await firstTraffic()
    await advance(WAIT)
    const batches = watchBatches()
    close()
    pick('KAAA')
    await advance(WAIT)
    expect(batches).toEqual([['DAL1']])
    await advance(WAIT)
    expect(batches).toEqual([['DAL1'], ['P1']])
    expect(server.of('parked_traffic')).toHaveLength(2)
  })

  it('are not taken from an answer that comes later', async () => {
    server.holding = (command) => command === 'realtraffic_parked_traffic'
    await firstTraffic()
    await advance(WAIT)
    close()
    server.endHeld()
    await settle()
    expect(landed('P1')).toBe(false)
    expect(realTraffic().isLoading).toBe(false)
  })
})

describe('the parked turns across a restart of the poller', () => {
  it('drop one that was due when the poller stopped', async () => {
    await firstTraffic()
    realTraffic().disconnect()
    await advance(HOUR)
    await connect()
    await advance(WAIT)
    expect(commands()).toEqual(['traffic', 'deauth', 'traffic'])
    await advance(WAIT)
    expect(commands()).toEqual(['traffic', 'deauth', 'traffic', 'parked_traffic'])
  })

  it('remember a request that is still in flight, whose answer is taken', async () => {
    server.holding = (command) => command === 'realtraffic_parked_traffic'
    await firstTraffic()
    await advance(WAIT)
    join()
    leave()
    server.holding = () => false
    server.endHeld()
    await settle()
    expect(landed('P1')).toBe(true)
    await advance(59_000 - WAIT)
    expect(server.of('parked_traffic')).toHaveLength(1)
  })
})

describe('the parked aircraft from before a pause', () => {
  it.each([
    [
      'a session',
      async () => {
        join()
        await advance(1000)
        leave()
      },
    ],
    [
      'Disconnect',
      async () => {
        realTraffic().disconnect()
        await connect()
      },
    ],
    [
      'a stop of the poller',
      async () => {
        realTraffic().stopPolling()
        realTraffic().startPolling()
      },
    ],
    ['a sleep of the computer', async () => sleepPc(70_000)],
  ])('do not come again after %s, but new ones do', async (_name, pause) => {
    await firstTraffic()
    await advance(WAIT)
    const batches = watchBatches()
    await pause()
    await advance(WAIT)
    expect(batches).toEqual([['DAL1']])
    await advance(WAIT)
    expect(batches).toEqual([['DAL1'], ['P1']])
  })
})

describe('an aircraft that is parked, then moves, then is parked again', () => {
  const P1 = { callsign: 'P1', lat: 40.01, lon: -74 }

  it('leaves the list when it is seen active, and comes back with a newer parked report only', async () => {
    await firstTraffic()
    await advance(WAIT)
    server.moving = [{ ...P1, lat: 40.02 }]
    await advance(WAIT)
    const lastActive = Date.now()
    server.moving = []
    const batches = watchBatches()

    // The server still lists the report from before it moved
    await advance(66_000)
    expect(server.of('parked_traffic')).toHaveLength(2)
    expect(batches).toEqual([])

    server.parked = [{ ...P1, seenAt: lastActive + 1000 }]
    await advance(63_000)
    expect(server.of('parked_traffic')).toHaveLength(3)
    expect(batches[0]).toEqual(['P1'])
  })

  it('comes back when its parked report is its last active position', async () => {
    await firstTraffic()
    await advance(WAIT)
    server.moving = [P1]
    await advance(WAIT)
    server.moving = []
    server.parked = [{ ...P1, seenAt: Date.now() }]
    const batches = watchBatches()
    await advance(66_000)
    expect(batches[0]).toEqual(['P1'])
  })

  it('is known by its hex id when it is parked under its registration', async () => {
    await firstTraffic()
    await advance(WAIT)
    const batches = watchBatches()
    // The pretend server makes the hex id from the callsign's last four letters
    server.parked = [{ ...P1, callsign: 'N12345', seenAt: Date.now() - HOUR }]
    await advance(63_000)
    expect(batches.at(-1)).toContain('N12345')
    server.moving = [{ ...P1, callsign: 'XX2345' }]
    await advance(WAIT)
    expect(batches.at(-1)).toEqual(['XX2345'])
  })

  it('is shown once it is gone from the traffic, after standing at its gate with the transponder on', async () => {
    const stoppedAt = Date.now()
    server.moving = [{ ...P1, seenAt: stoppedAt }]
    server.parked = [{ ...P1, seenAt: stoppedAt }]
    await firstTraffic()
    server.moving = [{ ...P1, speed: 0 }]
    const parked = watchParked()
    await advance(180_000)
    expect(parked.flat()).toEqual([])

    server.moving = []
    await advance(2 * WAIT)
    expect(parked.at(-1)).toEqual(['P1'])
  })

  it('is not shown as parked under one callsign while it stands in the traffic under another', async () => {
    server.moving = [{ ...P1, callsign: 'DAL9', speed: 0, hex: 'C0FFEE' }]
    server.parked = [{ ...P1, callsign: 'N12345', hex: 'C0FFEE', seenAt: Date.now() - HOUR }]
    await firstTraffic()
    const parked = watchParked()
    await advance(2 * WAIT)
    expect(server.of('parked_traffic')).toHaveLength(1)
    expect(parked.flat()).toEqual([])
    server.moving = []
    await advance(WAIT)
    expect(parked.at(-1)).toEqual(['N12345'])
  })

  it('is not taken for another airframe of the same callsign', async () => {
    const crossing = { callsign: 'QFA128', lat: 40.3, lon: -74, hex: 'BBBBBB' }
    server.parked = [{ callsign: 'QFA128', lat: 40.01, lon: -74, hex: 'AAAAAA', seenAt: Date.now() - 10 * HOUR }]
    await firstTraffic()
    const parked = watchParked()
    await advance(WAIT)
    expect(parked.at(-1)).toEqual(['QFA128'])

    server.moving.push(crossing)
    await advance(WAIT)
    expect(parked.at(-1)).toEqual([])
    server.moving.pop()
    await advance(WAIT)
    expect(parked.at(-1)).toEqual(['QFA128'])
  })

  it('is drawn once when two parked airframes flew under one callsign', async () => {
    const at = (hex: string, lat: number) => ({ callsign: 'QFA128', lat, lon: -74, hex, seenAt: Date.now() - HOUR })
    server.parked = [at('AAAAAA', 40.01), at('BBBBBB', 40.02)]
    await firstTraffic()
    const parked = watchParked()
    await advance(2 * WAIT)
    expect(parked).toEqual([['QFA128'], ['QFA128']])
  })
})

describe('when an aircraft last moved', () => {
  const P1 = { callsign: 'P1', lat: 40.01, lon: -74 }

  /** P1 has moved and is gone from the traffic; the server still lists where it was parked before */
  async function movedAndGone(): Promise<void> {
    server.parked = [{ ...P1, seenAt: Date.now() - HOUR }]
    server.moving = [P1]
    await firstTraffic()
    server.moving = [{ callsign: 'DAL1', lat: 40, lon: -74 }]
  }

  it('is forgotten when traffic comes more than 24 hours later', async () => {
    await movedAndGone()
    const parked = watchParked()
    await advance(2 * WAIT)
    expect(parked.flat()).toEqual([])
    setClock(25 * HOUR)
    await advance(WAIT)
    setClock(-25 * HOUR)
    await advance(66_000)
    expect(parked.at(-1)).toEqual(['P1'])
  })

  it('is forgotten with a traffic answer while no parked aircraft are wanted', async () => {
    await movedAndGone()
    const parked = watchParked()
    await advance(2 * WAIT)
    expect(parked.flat()).toEqual([])
    limitParked(0)
    await advance(WAIT)
    limitParked(2)
    await advance(2 * WAIT)
    expect(parked.at(-1)).toEqual(['P1'])
  })

  it.each([
    ['with', 'without', 'ABC123', '0'],
    ['without', 'with', '0', 'ABC123'],
  ])('is matched by callsign from a report %s a hex id to a parked one %s', async (_moved, _parked, movedHex, parkedHex) => {
    server.parked = [{ ...P1, hex: parkedHex, seenAt: Date.now() - HOUR }]
    server.moving = [{ ...P1, hex: movedHex }]
    await firstTraffic()
    server.moving = []
    const parked = watchParked()
    await advance(3 * WAIT)
    expect(server.of('parked_traffic')).toHaveLength(1)
    expect(parked.flat()).toEqual([])
  })

  it('is not kept while no parked aircraft are wanted', async () => {
    limitParked(0)
    await movedAndGone()
    limitParked(2)
    const parked = watchParked()
    await advance(2 * WAIT)
    expect(parked.at(-1)).toEqual(['P1'])
  })
})
