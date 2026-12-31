import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { PretendRealTraffic } from './pretendRealTraffic'
import {
  advance,
  connect,
  join,
  landed,
  leave,
  pick,
  realTraffic,
  settle,
  signIn,
  startRig,
  stopRig,
  switchTo,
  WAIT,
} from './realTrafficRig'
import { useRealTrafficStore } from '@/stores/realTrafficStore'

const TRYING = / The app keeps trying\.$/
const isSignIn = (command: string) => command === 'realtraffic_auth'
const isSignOut = (command: string) => command === 'realtraffic_deauth'

let server: PretendRealTraffic

beforeEach(() => {
  server = startRig()
  server.moving = [{ callsign: 'DAL1', lat: 40, lon: -74 }]
})

afterEach(() => {
  expect(server.early).toEqual([])
  stopRig()
})

/** Signed in with traffic, then the session is lost and the next requests to sign in meet these fates */
async function loseSession(...fates: Parameters<PretendRealTraffic['next']>[1][]): Promise<void> {
  await signIn()
  pick('KAAA')
  await settle()
  server.dropSession()
  server.next('auth', ...fates)
  await advance(WAIT)
}

const expectTrying = () => {
  expect(realTraffic()).toMatchObject({ status: 'error', isRetrying: true })
  expect(realTraffic().error).toMatch(TRYING)
}

const expectNoMoreTries = async () => {
  const before = server.of('auth').length
  await advance(600_000)
  expect(server.of('auth')).toHaveLength(before)
  expect(realTraffic().isRetrying).toBe(false)
}

describe('a server that cannot be reached', () => {
  it('is tried again after a failed start of the app, and traffic then starts by itself', async () => {
    server.next('auth', 'lost', 'lost')
    pick('KAAA')
    // What the loading screen does, which starts the poller only when this succeeds
    expect(await realTraffic().authenticate('key')).toBe(false)
    expectTrying()
    await advance(10_000)
    expectTrying()
    await advance(20_000)
    expect(realTraffic()).toMatchObject({ status: 'connected', error: null, isPolling: true, isRetrying: false })
    await advance(WAIT)
    expect(landed('DAL1')).toBe(true)
  })

  it('is tried again when it answers with a fault of its own', async () => {
    server.next('auth', 503)
    await connect()
    expectTrying()
    await advance(10_000)
    expect(realTraffic()).toMatchObject({ status: 'connected', error: null, isPolling: true, isRetrying: false })
  })

  it('is tried after 10 s, then after twice as long each time, up to 2 minutes', async () => {
    server.next('auth', ...Array<'lost'>(7).fill('lost'))
    await connect()
    await advance(400_000)
    const times = server.of('auth').map(({ at }) => at)
    expect(times.slice(1).map((at, i) => (at - times[i]) / 1000)).toEqual([10, 20, 40, 80, 120, 120])
  })

  it('is tried again while a lost session is replaced, without showing a sign-in under way', async () => {
    await connect()
    const seen = new Set<string>()
    const unsubscribe = useRealTrafficStore.subscribe(({ status }) => seen.add(status))
    await loseSessionAfterConnect()
    await advance(10_000 + 20_000)
    unsubscribe()
    expect(realTraffic()).toMatchObject({ status: 'connected', isPolling: true })
    expect(seen).not.toContain('connecting')
  })

  async function loseSessionAfterConnect(): Promise<void> {
    pick('KAAA')
    await settle()
    server.dropSession()
    server.next('auth', 'lost', 'never')
    await advance(WAIT)
    expectTrying()
    await advance(10_000)
    expectTrying()
    await advance(10_000)
    expectTrying()
  }

  it('is not tried again while another source is chosen', async () => {
    await switchTo('vatsim')
    server.next('auth', 'lost')
    await realTraffic().authenticate('key')
    expect(realTraffic()).toMatchObject({ status: 'error', isRetrying: false })
    expect(realTraffic().error).not.toMatch(TRYING)
    await expectNoMoreTries()
  })
})

describe('a server that refuses', () => {
  it('ends a first sign-in at once', async () => {
    server.next('auth', 403)
    await connect()
    expect(realTraffic()).toMatchObject({ status: 'error', error: 'Refused by the server', isRetrying: false })
    await expectNoMoreTries()
  })

  it('is tried three times, 60 s apart, after a lost session', async () => {
    await loseSession(403, 403, 403)
    expectTrying()
    await advance(59_999)
    expect(server.of('auth')).toHaveLength(2)
    await advance(1)
    expect(server.of('auth')).toHaveLength(3)
    expectTrying()
    await advance(60_000)
    expect(server.of('auth')).toHaveLength(4)
    expect(realTraffic()).toMatchObject({ status: 'error', isPolling: false, isRetrying: false })
    expect(realTraffic().error).not.toMatch(TRYING)
    await expectNoMoreTries()
  })

  it('lets the app in again once it has let go of the old session', async () => {
    await signIn()
    pick('KAAA')
    await settle()
    server.takeSessionElsewhere()
    await advance(WAIT + 120_000)
    expect(realTraffic()).toMatchObject({ status: 'connected', isPolling: true })
  })
})

describe('a refusal after a try whose answer was lost', () => {
  it('is tried again until the server lets go of the session it granted', async () => {
    server.next('auth', 'answerLost')
    await connect()
    expectTrying()
    await advance(10_000)
    expectTrying()
    expect(realTraffic().error).toMatch(/^License in use/)
    await advance(60_000)
    expectTrying()
    await advance(60_000)
    expect(server.of('auth')).toHaveLength(4)
    expect(realTraffic()).toMatchObject({ status: 'connected', error: null, isPolling: true })
  })

  it('ends the tries when it comes for the third time, with what the server says', async () => {
    server.next('auth', 'answerLost', 403, 403, 403)
    await connect()
    await advance(10_000 + 60_000)
    expect(server.of('auth')).toHaveLength(3)
    expectTrying()
    await advance(60_000)
    expect(server.of('auth')).toHaveLength(4)
    expect(realTraffic()).toMatchObject({ status: 'error', error: 'Refused by the server', isRetrying: false })
    await expectNoMoreTries()
  })

  it('is tried again as well when the user has signed in anew in between', async () => {
    server.next('auth', 'answerLost')
    await connect()
    realTraffic().disconnect()
    await connect()
    expectTrying()
    await advance(120_000)
    expect(realTraffic()).toMatchObject({ status: 'connected', isPolling: true })
  })
})

describe('a try whose answer is lost after refusals', () => {
  it('starts the count of refusals over when a lost session is replaced', async () => {
    await loseSession(403, 'answerLost')
    await advance(60_000)
    expect(server.of('auth')).toHaveLength(3)
    await advance(10_000 + 60_000 + 60_000)
    expect(server.of('auth')).toHaveLength(6)
    expect(realTraffic()).toMatchObject({ status: 'connected', error: null, isPolling: true, isRetrying: false })
    await advance(WAIT)
    expect(realTraffic().lastUpdate).toBe(Date.now())
  })

  it('starts the count of refusals over on a first sign-in', async () => {
    server.next('auth', 'answerLost', 403, 403, 'answerLost', 403, 403)
    await connect()
    for (const wait of [10_000, 60_000, 60_000, 10_000, 60_000]) {
      await advance(wait)
      expectTrying()
    }
    await advance(60_000)
    expect(server.of('auth')).toHaveLength(7)
    expect(realTraffic()).toMatchObject({ status: 'connected', error: null, isPolling: true, isRetrying: false })
  })

  it('no longer counts for a sign-in with the same key a day later', async () => {
    server.next('auth', 'answerLost', 403)
    await connect()
    realTraffic().disconnect()
    await advance(24 * 60 * 60_000)
    await connect()
    expect(realTraffic()).toMatchObject({ status: 'error', error: 'Refused by the server', isRetrying: false })
    await expectNoMoreTries()
  })
})

describe('the sign-out before an update, during a try', () => {
  /** Signs out while a try is in flight; tells whether the sign-out has ended */
  async function signOutDuringTry(): Promise<() => boolean> {
    await signIn()
    pick('KAAA')
    await settle()
    server.dropSession()
    server.holding = isSignIn
    await advance(WAIT)
    expect(server.held).toHaveLength(1)
    let isOver = false
    void realTraffic()
      .signOut()
      .then(() => {
        isOver = true
      })
    await settle()
    expect(isOver).toBe(false)
    return () => isOver
  }

  it('waits for a try that wins, and gives its session back', async () => {
    const isOver = await signOutDuringTry()
    server.endHeld()
    await settle()
    expect(isOver()).toBe(true)
    expect(server.released).toEqual(['GUID-2'])
    expect(server.hasSession()).toBe(false)
  })

  it('ends with a try that is refused', async () => {
    const isOver = await signOutDuringTry()
    server.endHeld(403)
    await settle()
    expect(isOver()).toBe(true)
    expect(server.released).toEqual([])
    await expectNoMoreTries()
  })

  it('waits 3 s at most for a try without an answer', async () => {
    const isOver = await signOutDuringTry()
    await advance(2999)
    expect(isOver()).toBe(false)
    await advance(1)
    expect(isOver()).toBe(true)
    expect(server.held).toHaveLength(1)
  })
})

describe('Disconnect and then Connect at once', () => {
  it('gives the session back before it signs in', async () => {
    await signIn()
    server.holding = isSignOut
    realTraffic().disconnect()
    const connecting = connect()
    await settle()
    expect(server.of('deauth')).toHaveLength(1)
    expect(server.of('auth')).toHaveLength(1)
    server.endHeld()
    await connecting
    expect(server.released).toEqual(['GUID-1'])
    expect(server.of('auth')).toHaveLength(2)
    expect(realTraffic()).toMatchObject({ status: 'connected', isPolling: true })
  })
})

describe('the end of the tries', () => {
  const ENDINGS = [
    ['Disconnect', async () => realTraffic().disconnect()],
    ['a switch of source', async () => switchTo('vatsim')],
    ['the sign-out before an update', async () => void (await realTraffic().signOut())],
  ] as const

  it.each(ENDINGS)('comes with %s during the wait', async (_name, end) => {
    await loseSession('lost')
    expectTrying()
    await end()
    expect(realTraffic()).toMatchObject({ status: 'disconnected', error: null })
    await expectNoMoreTries()
  })

  it.each(ENDINGS)('comes with %s while one is in flight, which gives its session back', async (_name, end) => {
    await signIn()
    pick('KAAA')
    await settle()
    server.dropSession()
    server.holding = isSignIn
    await advance(WAIT)
    expect(server.held).toHaveLength(1)
    const ending = end()
    await settle()
    server.endHeld()
    await ending
    await settle()
    expect(realTraffic()).toMatchObject({ status: 'disconnected', error: null, isPolling: false })
    expect(server.released).toContain('GUID-2')
    expect(server.hasSession()).toBe(false)
    await expectNoMoreTries()
  })

  it('tells an update that fails to start the traffic again', async () => {
    await loseSession('lost')
    expect(await realTraffic().signOut()).toEqual({ wasPolling: true })
  })

  it('comes with a press of Connect, which waits for the one in flight', async () => {
    server.next('auth', 'lost')
    await connect()
    server.holding = isSignIn
    await advance(10_000)
    expect(server.held).toHaveLength(1)
    const connecting = connect()
    server.holding = () => false
    server.endHeld()
    await connecting
    expect(realTraffic()).toMatchObject({ status: 'connected', isPolling: true })
    expect(server.released).toEqual(['GUID-1'])
    expect(server.hasSession()).toBe(true)
  })
})

describe('a vNAS session during the tries', () => {
  it('holds a try that comes due, which is made on leaving', async () => {
    await loseSession('lost')
    join()
    await advance(300_000)
    expect(server.of('auth')).toHaveLength(2)
    leave()
    await settle()
    expect(server.of('auth')).toHaveLength(3)
    expect(realTraffic()).toMatchObject({ status: 'connected', isPolling: true })
  })

  it('leaves the traffic off after a try in flight succeeds, until it is left', async () => {
    server.next('auth', 'lost')
    await connect()
    pick('KAAA')
    server.holding = isSignIn
    await advance(10_000)
    join()
    server.endHeld()
    await advance(30_000)
    expect(realTraffic()).toMatchObject({ status: 'connected', isPolling: false })
    expect(server.of('traffic')).toEqual([])
    leave()
    await settle()
    expect(server.of('traffic')).toHaveLength(1)
  })
})
