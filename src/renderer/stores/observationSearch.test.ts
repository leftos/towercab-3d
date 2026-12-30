import { describe, expect, it } from 'vitest'
import {
  findBracketingObservations,
  indexOfObservation,
  lastHeightSampleBy,
  lastObservedBy,
  newestVnasSampleIn,
} from '@/stores/observationSearch'
import type { AircraftObservation } from '@/types/aircraft-timeline'

type Observations = AircraftObservation[]

/** The bracket by a pass from the oldest sample. */
function scannedBracket(observations: Observations, displayTime: number) {
  if (observations.length === 0) return [null, null]
  if (observations.length === 1) {
    const obs = observations[0]
    return displayTime >= obs.observedAt ? [obs, null] : [null, obs]
  }
  for (let i = 0; i < observations.length - 1; i++) {
    const before = observations[i]
    const after = observations[i + 1]
    if (before.observedAt <= displayTime && displayTime <= after.observedAt) return [before, after]
  }
  const first = observations[0]
  return displayTime < first.observedAt ? [null, first] : [observations[observations.length - 1], null]
}

/** The newest vNAS sample in a range by a pass over all samples. */
function scannedNewestVnas(observations: Observations, from: number, to: number): AircraftObservation | null {
  let newest: AircraftObservation | null = null
  for (const obs of observations) {
    const inRange = obs.source === 'vnas' && obs.observedAt >= from && obs.observedAt <= to
    if (inRange && (!newest || obs.observedAt > newest.observedAt)) newest = obs
  }
  return newest
}

/** Numbers from 0 to under 1, the same for one seed (mulberry32). */
function randomFrom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
}

/** A list by observed time of up to 40 samples of two sources, with several at one time and gaps of up to 50. */
function randomList(random: () => number): Observations {
  let observedAt = 100
  return Array.from({ length: Math.floor(random() * 41) }, (_, id) => {
    const step = random()
    if (step > 0.4) observedAt += step > 0.9 ? 50 : Math.ceil(step * 3)
    const source = random() < 0.6 ? 'vnas' : 'vatsim'
    const heightAboveGround = random() < 0.5 ? 3 : undefined
    // Only the times, the source and the height are read
    return { observedAt, source, receivedAt: id, heightAboveGround } as AircraftObservation
  })
}

/** Times around a list's: each half unit from before its first sample to after its last, and those without end. */
function timesAround(observations: Observations): number[] {
  const from = (observations[0]?.observedAt ?? 100) - 2
  const to = (observations.at(-1)?.observedAt ?? 100) + 2
  const within = Array.from({ length: (to - from) * 2 + 1 }, (_, i) => from + i / 2)
  return [Number.NEGATIVE_INFINITY, ...within, Number.POSITIVE_INFINITY, Number.NaN]
}

describe('the searches of a list of observations', () => {
  it('find what a pass over the whole list finds, in 500 random lists', () => {
    const differing: string[] = []
    for (let seed = 1; seed <= 500; seed++) {
      const random = randomFrom(seed)
      const list = randomList(random)
      for (const time of timesAround(list)) {
        const [before, after] = findBracketingObservations(list, time)
        const [scannedBefore, scannedAfter] = scannedBracket(list, time)
        if (before !== scannedBefore || after !== scannedAfter) differing.push(`bracket ${seed} ${time}`)
        const scannedLast = list.findLast((obs) => obs.observedAt <= time) ?? null
        if (lastObservedBy(list, time) !== scannedLast) differing.push(`last ${seed} ${time}`)
        const scannedHeight = list.findLast((obs) => obs.observedAt <= time && obs.heightAboveGround !== undefined)
        if (lastHeightSampleBy(list, time) !== (scannedHeight ?? null)) differing.push(`height ${seed} ${time}`)
        for (const from of [Number.NEGATIVE_INFINITY, time - 60, time - 3, time, time + 1, Number.NaN]) {
          const found = newestVnasSampleIn(list, from, time)
          if (found !== scannedNewestVnas(list, from, time)) differing.push(`vNAS ${seed} ${from} ${time}`)
        }
      }
      const indexes = list.map((obs) => indexOfObservation(list, obs))
      if (indexes.some((found, i) => found !== i)) differing.push(`index ${seed}`)
      if (list[0] && indexOfObservation(list, { ...list[0] }) !== -1) differing.push(`copy ${seed}`)
    }
    expect(differing).toEqual([])
  })
})
