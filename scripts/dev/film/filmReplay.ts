/**
 * The saved traffic of a take: its file, checked before the app starts, and the page functions that hand it to the
 * app's own import and hold its moment. Each page function is sent there as its own text, so it may use nothing of
 * this module but other functions of the lists filmScript sends.
 */

import type { TakePlan } from './filmPlan.ts'

/** The times a replay is played over, as epoch milliseconds */
export interface ReplayRange {
  start: number
  end: number
}

/** A replay file as the app exports it, as far as the script reads it; the app's import checks the rest. */
export interface ReplayFile {
  version: 2
  timelines: { observations: { observedAt: number }[]; lagTrack?: { at: number }[]; drawnTrack?: { at: number }[] }[]
}

/** The times of a track's points, or null when it has none or one without a time. */
function trackTimes(track: unknown): number[] | null {
  if (!Array.isArray(track) || track.length === 0) return null
  const times = track.map((point) => point?.at)
  return times.every(Number.isFinite) ? times : null
}

/**
 * The times an aircraft of a replay is played over, as the app counts them: those of the points of its two tracks where it
 * has both, else those its samples were observed at; null when a sample has none.
 */
function playedTimes({ observations, lagTrack, drawnTrack }: any): number[] | null {
  const lagTimes = trackTimes(lagTrack)
  const drawnTimes = trackTimes(drawnTrack)
  if (lagTimes && drawnTimes) return [...lagTimes, ...drawnTimes]
  const times = observations.map((sample: any) => sample?.observedAt)
  return times.every(Number.isFinite) ? times : null
}

/** The span a replay is played over, or null when it has no samples or is no list of timelines with times. */
function replayRange(timelines: unknown): ReplayRange | null {
  if (!Array.isArray(timelines)) return null
  const range = { start: Infinity, end: -Infinity }
  for (const timeline of timelines) {
    if (!Array.isArray(timeline?.observations)) return null
    const times = playedTimes(timeline)
    if (!times) return null
    for (const time of times) {
      range.start = Math.min(range.start, time)
      range.end = Math.max(range.end, time)
    }
  }
  return range.end >= range.start ? range : null
}

/** Reads the replay of one take; throws with what is wrong with it. */
function readReplay({ replay, seconds }: TakePlan, read: (file: string) => string): ReplayFile | null {
  if (!replay) return null
  const { file, fromSeconds } = replay
  let raw: any
  try {
    raw = JSON.parse(read(file))
  } catch (error) {
    throw new Error(`cannot read replay ${file}: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (raw?.version !== 2) throw new Error(`replay ${file} has version ${raw?.version ?? 'none'}, only version 2 can be filmed`)
  const range = replayRange(raw.timelines)
  if (!range) throw new Error(`replay ${file} holds no aircraft with timed samples`)
  const length = (range.end - range.start) / 1000
  if (fromSeconds + seconds > length) {
    throw new Error(`replay ${file} is ${length} s long, but the take runs from ${fromSeconds} s to ${fromSeconds + seconds} s of it`)
  }
  return raw
}

/**
 * Reads the replays of the takes a run films.
 *
 * @param read - Gives the text of a file named by a plan
 * @returns The replays by the names of their takes, or a line for each take whose replay cannot be filmed
 */
export function readReplays(
  takes: readonly TakePlan[],
  read: (file: string) => string,
): { replays: Map<string, ReplayFile> } | { errors: string[] } {
  const errors: string[] = []
  const replays = new Map<string, ReplayFile>()
  for (const take of takes) {
    try {
      const replay = readReplay(take, read)
      if (replay) replays.set(take.name, replay)
    } catch (error) {
      errors.push(`take "${take.name}": ${(error as Error).message}`)
    }
  }
  return errors.length > 0 ? { errors } : { replays }
}

/**
 * Where an imported replay stands at a moment of a take. The app keeps this as `segmentProgress`: for an imported
 * replay one share, 0 to 1, of the whole span it is played over, whatever lies between.
 */
export function filmReplayProgress(range: ReplayRange, fromSeconds: number, elapsedSeconds: number): number {
  const spanMs = range.end - range.start
  if (spanMs <= 0) return 0
  return Math.min(1, Math.max(0, ((fromSeconds + elapsedSeconds) * 1000) / spanMs))
}

/** Holds the app's imported replay at a moment, with the app's own playback paused. */
export function filmSetReplay(rt: any, fromSeconds: number, elapsedSeconds: number): void {
  const { playbackMode, importedTimeRange, segmentProgress: before, isPlaying } = rt.replayStore.getState()
  if (playbackMode !== 'imported' || !importedTimeRange) throw new Error("the take's replay is no longer shown")
  const segmentProgress = filmReplayProgress(importedTimeRange, fromSeconds, elapsedSeconds)
  if (segmentProgress !== before || isPlaying) rt.replayStore.setState({ segmentProgress, isPlaying: false })
}

/** What the app shows of a replay: its mode, and the span of an imported one. */
export function filmReplayShown(rt: any): any {
  const { playbackMode, importedTimeRange } = rt.replayStore.getState()
  return { playbackMode, importedTimeRange }
}

/** Loads a take's replay with the app's own import, and remembers what the first one of a run took the place of. */
export async function filmLoadReplay(film: any, data: any): Promise<void> {
  film.rt.replayStore = film.rt.app.stores.replay
  film.replayBefore ??= filmReplayShown(film.rt)
  film.hasReplay = true
  if (!film.rt.replayStore.getState().importReplay(data)) throw new Error("the app refused the take's replay")
}

/** Puts the replay at a share of the held take, as a jump: no aircraft glides there from where it was drawn. */
export async function filmJumpReplay(film: any): Promise<void> {
  const { replay, seconds } = film.take
  if (!replay) return
  film.io.setReplay(replay.fromSeconds, film.share * seconds)
  const timelines = film.rt.app.stores.aircraftTimeline
  timelines.getState().clearInterpolationState()
}

/** Takes a take's replay away again; the app then shows live traffic. */
export function filmUnloadReplay(film: any): void {
  if (!film.hasReplay) return
  film.rt.replayStore.getState().clearImportedReplay()
  film.hasReplay = false
}

/**
 * Throws when the app no longer shows the replay it showed before the takes' replays: an import drops the samples
 * of the one before, so that neither it nor the replay mode can be given back.
 */
export function filmCheckReplay(film: any): void {
  const before = film.replayBefore
  if (!before) return
  const now = filmReplayShown(film.rt)
  const isSame =
    now.playbackMode === before.playbackMode &&
    now.importedTimeRange?.start === before.importedTimeRange?.start &&
    now.importedTimeRange?.end === before.importedTimeRange?.end
  if (isSame) return
  const lost = before.importedTimeRange ? 'the replay imported before the run' : `the ${before.playbackMode} mode`
  throw new Error(`${lost} is gone, the app is in ${now.playbackMode} mode`)
}

/** Every page function of this module. */
export const REPLAY_FUNCTIONS = [
  filmReplayProgress,
  filmSetReplay,
  filmReplayShown,
  filmLoadReplay,
  filmJumpReplay,
  filmUnloadReplay,
  filmCheckReplay,
]
