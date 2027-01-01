/**
 * The live updates, source drops and removals that come while a buffer replay is watched, held until playback is back in live: a
 * replay frame draws from the timeline store, so its timelines stay as they are until then. Each aircraft's are kept in
 * the order they came, since a drop or a removal takes out only what came before it.
 *
 * The module imports no store.
 */
import { silenceLimitMs } from '@/stores/timeline/silenceLimit'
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

/** The removal of an aircraft. */
export interface HeldRemoval {
  callsign: string
  /** When it came (ms, the clock of the page that holds it) */
  at: number
}

/** What to admit, then what to drop and remove, before the next round. No aircraft is both dropped and removed in one. */
export interface HeldRound {
  /** Of one aircraft, with no silence longer than its limit (`silenceLimitMs`) between them */
  updates: HeldUpdate[]
  /** By callsign, the newest sample the age limit took out of what was held, older than all updates of every round */
  trimmed: ReadonlyMap<string, AircraftObservation>
  drops: SourceDrop[]
  removals: HeldRemoval[]
}

/** An aircraft's updates in the order received, and the drop or the removal that ended them; both null while more can come */
interface HeldRun {
  updates: HeldUpdate[]
  drop: SourceDrop | null
  removal: HeldRemoval | null
}

const held = new Map<string, HeldRun[]>()

/** By callsign, the newest sample the age limit took out */
const trimmed = new Map<string, AircraftObservation>()

/** The aircraft's last run while more updates can come to it. */
function openRun(runs: HeldRun[]): HeldRun | undefined {
  const last = runs.at(-1)
  return last?.drop || last?.removal ? undefined : last
}

/**
 * The run whose first update is the aircraft's oldest, when that is past the age limit, `newest` having just been added.
 * The timeline's count limit is left to admission, which skips repeated deliveries of a sample before counting.
 */
function runWithTooOld(runs: HeldRun[], newest: HeldUpdate, maxAgeMs: number): HeldRun | null {
  // Two stay whatever their age, as in a timeline: a parked aircraft is silent for minutes
  const count = runs.reduce((sum, run) => sum + run.updates.length, 0)
  const oldest = runs.find((run) => run.updates.length > 0)
  if (!oldest || count <= 2) return null
  const ageMs = newest.observation.receivedAt - oldest.updates[0].observation.receivedAt
  return ageMs > maxAgeMs ? oldest : null
}

/**
 * Holds live updates, keeping each aircraft's within the age limit. A drop or a removal outlives the updates before it.
 *
 * Args:
 *   batch: The updates, in the order received.
 *   maxAgeMs: How long before an aircraft's newest update its others may have been received (ms).
 */
export function holdUpdates(batch: HeldUpdate[], maxAgeMs: number): void {
  for (const update of batch) {
    const runs = held.get(update.callsign) ?? []
    const open = openRun(runs)
    if (open) open.updates.push(update)
    else runs.push({ updates: [update], drop: null, removal: null })
    for (let run = runWithTooOld(runs, update, maxAgeMs); run; run = runWithTooOld(runs, update, maxAgeMs)) {
      const oldest = run.updates.shift()
      if (oldest) trimmed.set(update.callsign, oldest.observation)
    }
    held.set(update.callsign, runs)
  }
}

/**
 * Holds source drops, each after the updates its aircraft has by now. One that follows a drop of the same source with
 * no update between them is left out, and so is one that follows a removal, since it has nothing to take.
 */
export function holdDrops(drops: SourceDrop[]): void {
  for (const drop of drops) {
    const runs = held.get(drop.callsign) ?? []
    const open = openRun(runs)
    const last = runs.at(-1)
    if (open) open.drop = drop
    else if (!last?.removal && last?.drop?.source !== drop.source) runs.push({ updates: [], drop, removal: null })
    held.set(drop.callsign, runs)
  }
}

/** Holds a removal after what its aircraft has by now. One that follows a removal with nothing between is left out. */
export function holdRemoval(removal: HeldRemoval): void {
  const runs = held.get(removal.callsign) ?? []
  const open = openRun(runs)
  if (open) open.removal = removal
  else if (!runs.at(-1)?.removal) runs.push({ updates: [], drop: null, removal })
  held.set(removal.callsign, runs)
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
 * A run in parts, cut at each silence longer than a moving aircraft's limit (`silenceLimitMs`); its drop or removal ends the
 * last one. Whether the aircraft had left by a cut is judged there (`lapsesBefore`): a stopped one may have stayed.
 */
function cutAtSilences({ updates, drop, removal }: HeldRun): HeldRun[] {
  const parts: HeldRun[] = [{ updates: [], drop: null, removal: null }]
  let keptUntil = Number.POSITIVE_INFINITY
  for (const update of updates) {
    const { receivedAt } = update.observation
    if (receivedAt > keptUntil) parts.push({ updates: [], drop: null, removal: null })
    parts[parts.length - 1].updates.push(update)
    keptUntil = receivedAt + silenceLimitMs(update.observation, false)
  }
  Object.assign(parts[parts.length - 1], { drop, removal })
  return parts
}

/**
 * Returns:
 *   Everything held, to be applied round by round: round k has each aircraft's k-th run of updates, in the order
 *   received, and the drop or removal that ended it. A silence longer than the limit ends a run too. One round
 *   without any of these, none with nothing held. Nothing is held afterwards.
 */
export function takeHeldRounds(): HeldRound[] {
  const rounds: HeldRound[] = []
  const trimmedBefore = new Map(trimmed)
  for (const runs of held.values()) {
    for (const [k, { updates, drop, removal }] of runs.flatMap(cutAtSilences).entries()) {
      rounds[k] ??= { updates: [], trimmed: trimmedBefore, drops: [], removals: [] }
      for (const update of updates) rounds[k].updates.push(update)
      if (drop) rounds[k].drops.push(drop)
      if (removal) rounds[k].removals.push(removal)
    }
  }
  clearHeldUpdates()
  return rounds
}

/** Forgets every held update, drop and removal. */
export function clearHeldUpdates(): void {
  held.clear()
  trimmed.clear()
}
