/** The sound side of the cut: the music's stretch, raised to its loudness with a light limiter. */

import type { CutMusic } from './cutPlan.ts'

export interface Loudness {
  lufs: number
  peakDb: number
}

/** Times the gain is corrected for what the limiter takes away. */
const CORRECTIONS = 4

/** How near the loudness must come, in LU. */
const NEAR_LU = 0.1

/** The filters of the music, which work at four times its rate so that peaks between two samples are caught. */
export function musicFilter(
  { fadeInSeconds, fadeOutSeconds, peakDb }: CutMusic,
  seconds: number,
  gainDb: number,
): string {
  const fades = `afade=t=in:d=${fadeInSeconds},afade=t=out:st=${seconds - fadeOutSeconds}:d=${fadeOutSeconds}`
  const limit = (10 ** (peakDb / 20)).toFixed(4)
  return `${fades},aresample=192000,volume=${gainDb.toFixed(2)}dB,alimiter=limit=${limit}:attack=5:release=100:level=false,aresample=48000`
}

/** Reads the summary the ebur128 filter prints at its end. */
export function parseLoudness(printed: string): Loudness {
  const summary = printed.slice(printed.lastIndexOf('Summary:'))
  const lufs = /I:\s+(-?[\d.]+) LUFS/.exec(summary)
  const peak = /Peak:\s+(-?[\d.]+) dBFS/.exec(summary)
  if (!lufs || !peak) throw new Error(`ffmpeg printed no loudness: ${printed.slice(-300)}`)
  return { lufs: Number(lufs[1]), peakDb: Number(peak[1]) }
}

/**
 * Finds the gain that brings the music to its loudness through the limiter.
 *
 * @param measure - Measures the music at a gain
 */
export async function findGain(
  music: CutMusic,
  measure: (gainDb: number) => Promise<Loudness>,
): Promise<{ gainDb: number; loudness: Loudness }> {
  let gainDb = 0
  let loudness = await measure(gainDb)
  for (let round = 0; round < CORRECTIONS && Math.abs(loudness.lufs - music.loudnessLufs) > NEAR_LU; round++) {
    gainDb += music.loudnessLufs - loudness.lufs
    loudness = await measure(gainDb)
  }
  if (Math.abs(loudness.lufs - music.loudnessLufs) <= NEAR_LU) return { gainDb, loudness }
  throw new Error(
    `the music comes to ${loudness.lufs} LUFS and not to ${music.loudnessLufs} under a peak of ${music.peakDb} dB`,
  )
}
