import { beforeEach, describe, expect, it } from 'vitest'
import { ConversionFailures, HostPause } from '@/services/conversionFailures'

const MINUTE = 60_000

describe('ConversionFailures', () => {
  let time: number
  let failures: ConversionFailures

  beforeEach(() => {
    time = 1_000_000
    failures = new ConversionFailures(() => time)
  })

  /** Whether the key is blocked this long after now */
  function blockedAfter(ms: number, key = 'a'): boolean {
    const now = time
    time += ms
    const blocked = failures.blockedUntil(key) !== null
    time = now
    return blocked
  }

  it('blocks a first failure at 9:59 and frees it at 10:00', () => {
    failures.record('a')

    expect(failures.blockedUntil('a')).toBe(time + 10 * MINUTE)
    expect(blockedAfter(10 * MINUTE - 1000)).toBe(true)
    expect(blockedAfter(10 * MINUTE)).toBe(false)
    expect(failures.blockedUntil('b')).toBeNull()
  })

  it('blocks a second failure for 20 minutes and a third for 40', () => {
    failures.record('a')
    time += 10 * MINUTE

    failures.record('a')
    expect(failures.blockedUntil('a')).toBe(time + 20 * MINUTE)
    time += 20 * MINUTE

    failures.record('a')
    expect(failures.blockedUntil('a')).toBe(time + 40 * MINUTE)
  })

  it('forgets a key that succeeded', () => {
    failures.record('a')
    failures.record('a')

    failures.succeeded('a')

    expect(failures.blockedUntil('a')).toBeNull()
    failures.record('a')
    expect(failures.blockedUntil('a')).toBe(time + 10 * MINUTE)
  })

  it('forgets every key when cleared', () => {
    failures.record('a')
    failures.record('b')

    failures.clear()

    expect(failures.blockedUntil('a')).toBeNull()
    expect(failures.blockedUntil('b')).toBeNull()
  })
})

describe('HostPause', () => {
  let time: number
  let pause: HostPause

  beforeEach(() => {
    time = 1_000_000
    pause = new HostPause(() => time)
  })

  it('doubles from 30 seconds up to 5 minutes while the host is not reached', () => {
    for (const seconds of [30, 60, 120, 240, 300, 300]) {
      expect(pause.unreachable()).toBe(seconds)
      expect(pause.endsAt()).toBe(time + seconds * 1000)
      time += seconds * 1000
      expect(pause.endsAt()).toBeNull()
    }
  })

  it('starts over after an answer of the host', () => {
    pause.unreachable()
    pause.unreachable()
    pause.answered()
    time += MINUTE

    expect(pause.unreachable()).toBe(30)
  })

  it('pauses 5 minutes for a host that stayed busy', () => {
    pause.busy()

    expect(pause.endsAt()).toBe(time + 5 * MINUTE)
    time += 5 * MINUTE
    expect(pause.endsAt()).toBeNull()
  })
})
