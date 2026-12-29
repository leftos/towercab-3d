/**
 * The live updates and source drops that come while a buffer replay is watched, held until playback is back in live: a
 * replay frame draws from the timeline store, so its timelines stay as they are until then. Each aircraft's are kept in
 * the order they came, since a drop takes out only what came before it.
 *
 * The module imports no store.
 */
import { MAX_OBSERVATION_AGE_MS } from '@/constants/aircraft-timeline'
import type { AircraftDataSource, AircraftMetadata, AircraftObservation } from '@/types/aircraft-timeline'

/** One live update, as `addObservationBatch` takes it. */
export interface HeldUpdate {
  callsign: string
  observation: AircraftObservation
  metadata: AircraftMetadata
}

/** The end of one source's data for an aircraft. */
export interface SourceDrop {
  callsign: string
  source: AircraftDataSource
  /** The report the aircraft carries on from, from the VATSIM pilot list as it was at the drop; null when not listed */
  seed: HeldUpdate | null
  /** When the drop came (ms, the clock of the page that holds it) */
  at: number
}

/** What to admit, then what to drop, before the next round. */
export interface HeldRound {
  updates: HeldUpdate[]
  drops: SourceDrop[]
}

/** An aircraft's updates in the order received, and the drop that ended them; null while more can come */
interface HeldRun {
  updates: HeldUpdate[]
  drop: SourceDrop | null
}

const held = new Map<string, HeldRun[]>()

/**
 * The run whose first update is the aircraft's oldest, when that is past the timeline's age limit, `newest` having just
 * been added. The count limit is left to admission, which skips repeated deliveries of a sample before counting.
 */
function runWithTooOld(runs: HeldRun[], newest: HeldUpdate): HeldRun | null {
  // Two stay whatever their age, as in a timeline: a parked aircraft is silent for minutes
  const count = runs.reduce((sum, run) => sum + run.updates.length, 0)
  const oldest = runs.find((run) => run.updates.length > 0)
  if (!oldest || count <= 2) return null
  const ageMs = newest.observation.receivedAt - oldest.updates[0].observation.receivedAt
  return ageMs > MAX_OBSERVATION_AGE_MS ? oldest : null
}

/**
 * Holds live updates, keeping each aircraft's within the timeline's age limit. A drop outlives the updates before it.
 *
 * Args:
 *   batch: The updates, in the order received.
 */
export function holdUpdates(batch: HeldUpdate[]): void {
  for (const update of batch) {
    const runs = held.get(update.callsign) ?? []
    const last = runs.at(-1)
    if (last && !last.drop) last.updates.push(update)
    else runs.push({ updates: [update], drop: null })
    for (let run = runWithTooOld(runs, update); run; run = runWithTooOld(runs, update)) run.updates.shift()
    held.set(update.callsign, runs)
  }
}

/**
 * Holds source drops, each after the updates its aircraft has by now. One that follows a drop of the same source with
 * no update between them is left out, since it has nothing to take.
 */
export function holdDrops(drops: SourceDrop[]): void {
  for (const drop of drops) {
    const runs = held.get(drop.callsign) ?? []
    const last = runs.at(-1)
    if (last && !last.drop) last.drop = drop
    else if (last?.drop?.source !== drop.source) runs.push({ updates: [], drop })
    held.set(drop.callsign, runs)
  }
}

/**
 * Returns:
 *   The callsigns with a held update of the source, some of which may have no timeline yet.
 */
export function heldCallsigns(source: AircraftDataSource): string[] {
  const hasUpdate = (run: HeldRun) => run.updates.some((update) => update.observation.source === source)
  return [...held].filter(([, runs]) => runs.some(hasUpdate)).map(([callsign]) => callsign)
}

/**
 * Returns:
 *   Everything held, to be applied round by round: round k has each aircraft's k-th run of updates, in the order
 *   received, and the drop that ended it. One round without a drop, none with nothing held. Nothing is held afterwards.
 */
export function takeHeldRounds(): HeldRound[] {
  const rounds: HeldRound[] = []
  for (const runs of held.values()) {
    for (const [k, { updates, drop }] of runs.entries()) {
      rounds[k] ??= { updates: [], drops: [] }
      for (const update of updates) rounds[k].updates.push(update)
      if (drop) rounds[k].drops.push(drop)
    }
  }
  held.clear()
  return rounds
}

/** Forgets an aircraft's held updates and drops. */
export function forgetHeldUpdates(callsign: string): void {
  held.delete(callsign)
}

/** Forgets every held update and drop. */
export function clearHeldUpdates(): void {
  held.clear()
}
